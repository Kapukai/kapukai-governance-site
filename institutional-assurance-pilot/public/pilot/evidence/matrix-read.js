import { identify } from "./formats.js";
import { limits, stamp } from "./matrix-session.js";
import { readImage, disposeOCR } from "./ocr/ocr.js";

export const budget = () => ({
  pages: limits.pages,
  scans: limits.scans,
  text: limits.characters,
});
export const digest = async (data) =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", data)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
function checkText(txt, left) {
  if (txt.length > left.text || txt.split("\n").length > 15000)
    throw Error("Text limit exceeded. Use fewer or shorter files.");
  left.text -= txt.length;
  return txt;
}
function audioDuration(blob) {
  return new Promise((resolve) => {
    const a = document.createElement("audio"),
      url = URL.createObjectURL(blob);
    const finish = (value) => {
      clearTimeout(timer);
      a.onloadedmetadata = a.onerror = null;
      a.removeAttribute("src");
      URL.revokeObjectURL(url);
      resolve(value);
    };
    const timer = setTimeout(() => finish(0), 8000);
    a.preload = "metadata";
    a.onloadedmetadata = () =>
      finish(a.duration > 0 && isFinite(a.duration) ? a.duration : 0);
    a.onerror = () => finish(0);
    a.src = url;
  });
}
// Respect explicit whitespace and line breaks. PDF.js can also split a
// continuous word, amount or date into adjacent text runs with no space.
export function pdfLines(items, remaining = limits.characters) {
  const lines = [];
  let line = "", prev, count = 0;
  function flush() {
    const value = line.trim().replace(/[ \t]+/g, " ");
    if (value) lines.push(value);
    prev = undefined;
    line = "";
  }
  for (const item of items) {
    if (typeof item.str !== "string") continue;
    const piece = item.str.replace(/[\u00a0\u2007\u202f]/g, " ")
      .replace(/[\u200b\ufeff\x00]/g, "");
    count += piece.length;
    if (count > remaining * 2 + 32768 || lines.length > 15000)
      throw Error("Text limit exceeded. Use fewer or shorter files.");
    if (piece && prev && line && !/\s$/.test(line) && !/^\s/.test(piece)) {
      const a = prev.transform, b = item.transform;
      if (a && b && a[0] > 0 && b[0] > 0 && !a[1] && !b[1] &&
          prev.dir === "ltr" && item.dir === "ltr") {
        const em = Math.max(1, Math.min(a[0], b[0]));
        const gap = b[4] - (a[4] + prev.width);
        if (Math.abs(b[5] - a[5]) > em * 0.6) flush();
        else if (gap > em * 0.12 || gap < -em * 0.4) line += " ";
      } else line += " ";
    }
    line += piece;
    if (item.hasEOL) flush();
    else if (piece) prev = item;
  }
  flush();
  return lines.join("\n");
}

function damaged(text) {
  const bad = text.match(/[\ufffd\ue000-\uf8ff\x01-\x08\x0e-\x1f]/g)?.length || 0;
  return bad > 1 && bad * 10 > text.length;
}

function checkCancel(signal) {
  if (signal?.aborted) throw new DOMException("Reading stopped.", "AbortError");
}

// The OCR worker can still be recognizing a previous page when Stop is clicked.
async function interruptible(work, signal, stop) {
  checkCancel(signal);
  if (!signal) return work();
  let onAbort;
  const interrupted = new Promise((_, reject) => {
    onAbort = () => {
      reject(new DOMException("Reading stopped.", "AbortError"));
      stop?.();
    };
    signal.addEventListener("abort", onAbort, {once: true});
  });
  try {
    return await Promise.race([work(), interrupted]);
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}

function coversPage(page, items, text) {
  // A long first paragraph, line numbers and a footer do not establish that
  // the middle of a page was read. Check distributed body text separately.
  const [, y0, , y1] = page.view;
  const bands = new Array(12).fill(0);
  for (const item of items) {
    const band = Math.floor(12 * (item.transform?.[5]-y0) / (y1-y0));
    if (band >= 0 && band < 12) bands[band] += item.str?.trim().length || 0;
  }
  return text.length >= 620 && bands.slice(1,-1).filter(n => n >= 34).length >= 5;
}

async function shouldReadScan(page, lib, text, items, force) {
  if (force || !text || damaged(text)) return true;
  if (coversPage(page, items, text)) return false;
  try {
    const {fnArray, argsArray} = await page.getOperatorList();
    const O = lib.OPS;
    const [x0,y0,x1,y1] = page.view;
    const area = Math.abs((x1-x0)*(y1-y0));
    const stack = [];
    let scale = 1, painted = 0;
    // PDF images are drawn into a unit square. Track their printed area
    // rather than pixel count so a high-resolution letterhead stays small.
    const determinant = m => Math.abs(m[0]*m[3] - m[1]*m[2]);
    for (let i=0; i<fnArray.length; i++) {
      const op = fnArray[i], args = argsArray[i] || [];
      if (op === O.save || op === O.paintFormXObjectBegin) {
        stack.push(scale);
        if (op === O.paintFormXObjectBegin && args[0]) scale *= determinant(args[0]);
      } else if (op === O.restore || op === O.paintFormXObjectEnd) {
        scale = stack.pop() ?? 1;
      } else if (op === O.transform) scale *= determinant(args);
      else if (op === O.paintImageXObject || op === O.paintInlineImageXObject) {
        painted += scale;
      } else if (op === O.paintImageXObjectRepeat) {
        painted += scale * Math.abs(args[1]*args[2]) * (args[3]?.length || 0)/2;
      } else if (op === O.paintInlineImageXObjectGroup) {
        for (const part of args[1] || []) if (part.transform) painted += scale*determinant(part.transform);
      }
      if (painted >= area * 0.12) return true;
    }
    return false;
  } catch {
    return text.length < 100;
  }
}

function contentScore(text) {
  // Prefer a fuller reading, without rewarding repeated stamps or lone noise.
  const words = text.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || [];
  return new Set(words).size + 0.15 * Math.min(250, words.length);
}

async function renderScan(page, canvas, signal) {
  checkCancel(signal);
  const dims = page.getViewport({scale: 1});
  const scale = Math.min(3, 2400 / Math.max(dims.width, dims.height));
  const viewport = page.getViewport({scale});
  const width = Math.ceil(viewport.width), height = Math.ceil(viewport.height);
  if (!(width > 0 && height > 0 && width <= 2401 && height <= 2401))
    throw Error("Unsupported page size");
  canvas.width = width;
  canvas.height = height;
  const task = page.render({canvasContext: canvas.getContext("2d"), viewport});
  await interruptible(() => task.promise, signal, () => task.cancel());
}

async function openPDF(data) {
  await import("./matrix-pdf-compat.js");
  const lib = await import("./pdf.min.js");
  lib.GlobalWorkerOptions.workerSrc = new URL("./matrix-pdf-worker.js", import.meta.url).href;
  const task = lib.getDocument({
    data, disableFontFace: true, isEvalSupported: false, useWasm: false,
    enableXfa: false, stopAtErrors: true, maxImageSize: 20000000,
  });
  return {lib,task};
}

export async function scanPage(file, pageIndex, {signal} = {}) {
  checkCancel(signal);
  if (!file?.pdf || !file.original || !Number.isInteger(pageIndex) ||
      pageIndex < 0 || pageIndex >= file.pages?.length || pageIndex >= limits.pages)
    throw Error("Select a readable PDF page.");
  const data = new Uint8Array(await file.original.arrayBuffer());
  checkCancel(signal);
  const {task} = await openPDF(data);
  let page, canvas;
  try {
    const doc = await interruptible(() => task.promise, signal);
    page = await interruptible(() => doc.getPage(pageIndex+1), signal);
    canvas = document.createElement("canvas");
    await renderScan(page, canvas, signal);
    const text = (await interruptible(() => readImage(canvas), signal, disposeOCR)).trim();
    checkCancel(signal);
    if (!text) throw Error("No printed English text recognized on this page.");
    if (text.length > 60000 || text.split("\n").length > 15000)
      throw Error("This reading is too long. Enter a shorter excerpt.");
    return text;
  } catch (error) {
    checkCancel(signal);
    throw error;
  } finally {
    disposeOCR();
    if (canvas) canvas.height = canvas.width = 0;
    page?.cleanup();
    await task.destroy();
  }
}

export async function extract(original, id, left, options = {}) {
  const {signal} = options;
  checkCancel(signal);
  const name = id + " · " + original.name,
    data = new Uint8Array(await original.arrayBuffer());
  checkCancel(signal);
  const hash = await digest(data);
  checkCancel(signal);
  const type = identify(original.name, data);
  const { kind, mime } = type;
  const file = {
    name,
    id,
    hash,
    size: original.size,
    ...type,
    pdf: kind === "pdf",
    pages: [],
    locations: [],
    origins: [],
    times: [],
    notes: [],
    original,
  };
  const blob = original.slice(0, original.size, mime);
  function add(text, loc, origin) {
    file.pages.push(checkText(text, left));
    file.locations.push(loc);
    file.origins.push(origin);
  }
  async function recognize(value, loc) {
    let txt = "";
    if (!options.ocr) file.notes.push(loc + " · recognition switched off");
    else if (left.scans <= 0) file.notes.push(loc + " · scan limit reached");
    else {
      left.scans--;
      try {
        const result = await interruptible(() => (options.recognize || readImage)(value), signal, disposeOCR);
        if (typeof result === "string") txt = result.trim();
        if (!txt) file.notes.push(loc + " · no text recognized");
      } catch (error) {
        checkCancel(signal);
        if (error.name === "AbortError") throw error;
        file.notes.push(loc + " · recognition unavailable");
        disposeOCR();
      }
    }
    return txt;
  }
  if (kind === "image") {
    const txt = await recognize(blob, "Image");
    add(txt, "Image", txt ? "OCR draft" : "No text");
  } else if (kind === "audio") {
    file.duration = await interruptible(() => (options.duration || audioDuration)(blob), signal);
    if (!file.duration)
      file.notes.push(
        "Audio duration unavailable. Try a playable copy with a known length.",
      );
    if (
      options.demoClip &&
      options.demoClip.sha256 === hash &&
      file.duration > 29.6
    ) {
      for (const seg of options.demoClip.segments) {
        add(seg.text, stamp(seg.start), "Sample transcript");
        file.times.push(seg.start);
      }
    } else {
      add("", "0:00", "Awaiting transcript");
      file.times.push(0);
    }
  } else {
    const {lib,task} = await openPDF(data);
    file.ocrText = [];
    file.pdfText = [];
    try {
      const doc = await interruptible(() => task.promise, signal);
      if (doc.numPages > limits.pages || doc.numPages > left.pages)
        throw Error(
          "Page limit exceeded. Use up to " + limits.pages + " pages per batch. Pages remaining: " + left.pages + ".",
        );
      left.pages -= doc.numPages;
      for (let i = 1; i <= doc.numPages; i++) {
        const loc = "p. " + i;
        let p, text = "", canvas, items = [];
        checkCancel(signal);
        options.pageProgress?.(i, doc.numPages, "Reading PDF text");
        try {
          try {
            p = await interruptible(() => doc.getPage(i), signal);
            items = (await interruptible(() => p.getTextContent(), signal)).items;
            text = pdfLines(items, left.text);
          } catch (e) {
            checkCancel(signal);
            if (e.name === "AbortError" || e.message?.startsWith("Text limit")) throw e;
            file.notes.push(loc + " · could not read the PDF text layer");
          }
          if (text.length > left.text)
            throw Error("Text limit exceeded. Use fewer or shorter files.");
          file.pdfText.push(text);
          const scan = p && await interruptible(() => shouldReadScan(p, lib, text, items, options.ocr && options.forceOCR), signal);
          checkCancel(signal);
          let result = "";
          if (scan) {
            if (options.ocr && left.scans > 0) {
              options.pageProgress?.(i, doc.numPages, "Reading scan");
              try {
                canvas = document.createElement("canvas");
                await renderScan(p, canvas, signal);
                result = await recognize(canvas, loc);
              } catch (error) {
                checkCancel(signal);
                if (error.name === "AbortError") throw error;
                file.notes.push(loc + " · could not render this scan. Try a clear PNG of the page.");
              }
            } else {
              file.notes.push(loc + (options.ocr ? " · scan limit reached. Try a smaller batch." :
                " · recognition switched off. Enable it to check image text."));
            }
          }
          checkCancel(signal);
          file.ocrText.push(result);
          // Analyze a single reading per page. Combining both could count the
          // same assertion twice or invent a conflict with an OCR error.
          if (result && (!text || options.forceOCR || damaged(text) || (!damaged(result) && contentScore(result) > contentScore(text)))) {
            if (text) {
              file.notes.push(loc + " · OCR used in place of the PDF text layer. Compare both with the original.");
              checkText(text, left);
            }
            add(result, loc, "OCR draft");
          } else {
            if (result && result !== text) checkText(result, left);
            if (text && scan) file.notes.push(loc + " · retained selectable text. Check for missing image text.");
            add(text, loc, text ? "PDF text" : "No text");
          }
        } finally {
          if (canvas) canvas.height = canvas.width = 0;
          p?.cleanup();
        }
      }
    } catch (e) {
      checkCancel(signal);
      if (e.name === "PasswordException") throw Error(
        "PDF requires a password. Use an authorized, readable copy. This tool does not accept passwords.",
      );
      if (e.name === "InvalidPDFException") throw Error(
        "PDF structure could not be read. Download the complete original or export a fresh copy.",
      );
      throw e;
    } finally {
      await task.destroy();
    }
  }
  checkCancel(signal);
  file.initial = [...file.pages];
  file.initialOrigins = [...file.origins];
  file.initialLocations = [...file.locations];
  return file;
}
export async function collect(existing, batch, options = {}) {
  checkCancel(options.signal);
  const files = [...existing],
    left = budget();
  for (const f of files) {
    if (f.pdf) left.pages -= f.pages.length;
    left.text -= f.pages?.join("").length || 0;
    left.scans -= f.scans || 0;
    f.pdfText?.forEach((text, i) => {
      if (text && f.initialOrigins[i] === "OCR draft") left.text -= text.length;
      else if (f.ocrText?.[i] && f.ocrText[i] !== text) left.text -= f.ocrText[i].length;
    });
  }
  try {
    for (const [i, item] of batch.entries()) {
      checkCancel(options.signal);
      const id = "S" + String(files.length + 1).padStart(2, "0"),
        scans = left.scans;
      options.progress?.(i + 1, batch.length);
      try {
        const f = await extract(item, id, left, options);
        f.scans = scans - left.scans;
        files.push(f);
      } catch (e) {
        checkCancel(options.signal);
        if (e.name === "AbortError") throw e;
        files.push({
          id,
          name: id + " · " + item.name,
          size: item.size,
          blocked: true,
          issue:
            /^(Choose|File contents|Use a |Text limit|Page limit|Image |Only |Unsupported|PDF requires|PDF structure)/.test(
              e.message,
            )
              ? e.message
              : /\.pdf$/i.test(item.name)
                ? "PDF reader could not open this file. Try a current browser or export a new PDF from a copy."
                : "Unreadable or protected. Check the original separately.",
        });
      }
    }
  } finally {
    disposeOCR();
  }
  checkCancel(options.signal);
  return files;
}
const exampleNames = [
  "examples/notice.pdf",
  "examples/ledger.pdf",
  "examples/transfer.pdf",
  "examples/separate.png",
  "sample.mp3",
];
async function asset(name) {
  const r = await fetch(new URL(name, import.meta.url), { redirect: "error" });
  if (!r.ok) throw Error("Sample could not load. Retry later.");
  return r;
}
export async function examples(receipt = false) {
  const list = receipt ? ["examples/receipt.pdf"] : exampleNames;
  const files = await Promise.all(
    list.map(
      async (n) =>
        new File([await (await asset(n)).blob()], n.split("/").pop()),
    ),
  );
  return {
    files,
    clip: receipt ? null : await (await asset("fictional-audio.json")).json(),
  };
}

// Public, fictional court example goes through the same reader as local files.
export async function courtFiles() {
  return Promise.all(["return.pdf","statement.pdf"].map(async name =>
    new File([await (await asset("examples/"+name)).blob()],name,{type:"application/pdf"})));
}
export async function fromText(name, value, existing) {
  const text=value.trim();
  if(!text || text.length>60000 || text.split("\n").length>15000)
    throw Error("Paste a nonempty excerpt of up to 60,000 characters and 15,000 lines.");
  const bytes=new TextEncoder().encode(text);
  const id="S"+String(existing.length+1).padStart(2,"0");
  const loc="Excerpt";
  return {id,name:id+" · "+(name.trim().slice(0,100)||"Pasted excerpt"),kind:"text",
    size:bytes.length,hash:await digest(bytes),pages:[text],initial:[text],origins:["Pasted text"],
    initialOrigins:["Pasted text"],locations:[loc],initialLocations:[loc],times:[],notes:[]};
}
