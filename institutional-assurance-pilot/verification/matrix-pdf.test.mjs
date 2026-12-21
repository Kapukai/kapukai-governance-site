import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { budget, extract, collect, pdfLines, scanPage } from "../public/pilot/evidence/matrix-read.js";

const base = fileURLToPath(new URL(".", import.meta.url));
const available = spawnSync("python", ["-c", "import fitz"]).status === 0;
const require = createRequire(import.meta.url);
let canvas;
try { canvas = require("@napi-rs/canvas"); } catch {}
for (const key of ["DOMMatrix", "ImageData", "Path2D"])
  globalThis[key] ??= canvas?.[key] ?? class {};
const fixture = name => readFileSync(new URL("../public/pilot/evidence/examples/" + name + ".pdf", import.meta.url));
const file = (...parts) => new File(parts, "fictional.PDF", {type: "application/pdf"});
const generated = (extra, output = "doc.tobytes(deflate=True)") => file(execFileSync("python", ["-c", [
    "import fitz,sys",
    "doc=fitz.open()",
    "p=doc.new_page(width=570,height=115)",
    "p.insert_text((10,14),'Filed 2025-06-01',fontsize=12)",
    extra,
    "sys.stdout.buffer.write(" + output + ")",
  ].join("\n")], {cwd:base}));

test("PDF words and identifiers split across nearby text runs stay together", () => {
  const run = (str,x,y) => ({str,dir:"ltr",transform:[10,0,0,10,x,y],width:str.length*6});
  const items=[run("Fi",1,55), run("led",13,55),run("July",35,55),run("5",62,55),
    run("Case\u00a0ID: ",1,35),run("AB-",55,35),run("123",73,35),run("\u200b",91,35)];
  assert.equal(pdfLines(items),"Filed July 5\nCase ID: AB-123");
});

test("BOM and print padding accepted, broken or non-PDF bytes rejected, page progress and original retained", async () => {
  const sample = file("\ufeff \n", fixture("notice"), "\x00 ".repeat(650));
  const progress = [];
  const parsed = await extract(sample, "S01", budget(), {
    ocr: true, pageProgress: (...args) => progress.push(args)
  });
  assert.match(parsed.pages[0], /Case ID: DEMO-42/);
  assert.deepEqual(progress, [[1,1,"Reading PDF text"]]);
  assert.equal(parsed.original,sample);
  assert.equal(new Uint8Array([0,1,255]).toHex(),"0001ff");
  const bad=await collect([], [file("not a valid PDF document"),file(fixture("ledger").subarray(0,-8))], {});
  assert.ok(bad.every(f=>f.blocked));
  assert.match(bad[0].issue,/PDF header/);
  assert.match(bad[1].issue,/incomplete/);
});

test("password-protected PDFs have their own diagnosis", {skip:!available},async()=>{
  const locked=generated("",'doc.tobytes(encryption=fitz.PDF_ENCRYPT_AES_256, owner_pw="example123", user_pw="test-only")');
  const [result]=await collect([], [locked],{ocr:true});
  assert.equal(result.blocked,true);
  assert.match(result.issue,/requires a password/);
});

test("mixed PDF with a filing stamp and image goes through PDF.js and the real local OCR engine",
  {skip:!available || !canvas}, async () => {
    const sample=generated('p.insert_image(fitz.Rect(10,25,560,105),filename="sample.png")');
    const native=await extract(sample,"S01",budget(),{ocr:false});
    assert.deepEqual(native.pages,["Filed 2025-06-01"]);
    assert.ok(native.notes.some(n=>n.includes("recognition switched off")));
    const capped=await extract(sample,"S01",{...budget(),scans:0},{ocr:true});
    assert.deepEqual(capped.pages,native.pages);
    assert.ok(capped.notes.some(n=>n.includes("limit reached")));
    // Reuse the offline worker adapter and existing Tesseract control fixtures.
    await import("./matrix-ocr.test.mjs");
    globalThis.document={createElement:()=> {
      const c=canvas.createCanvas(2,2);
      c.toBlob=cb=>cb(new Blob([c.toBuffer("image/png")],{type:"image/png"}));
      return c;
    }};
    const progress=[];
    const [scan]=await collect([], [sample], {ocr:true,pageProgress:(...args)=>progress.push(args)});
    assert.deepEqual(scan.origins,["OCR draft"]);
    assert.deepEqual(scan.pdfText,native.pages);
    assert.match(scan.pages[0],/Payment date 2025-07-15/);
    assert.equal(scan.scans,1);
    assert.match(await scanPage(native,0),/Payment date 2025-07-15/);
    assert.deepEqual(native.pages,["Filed 2025-06-01"]);
    await assert.rejects(scanPage(native,1), /Select a readable/);
    assert.deepEqual(progress,[[1,1,"Reading PDF text"],[1,1,"Reading scan"]]);
    const forced=await extract(file(fixture("ledger")),"S01",budget(),{
      ocr:true, forceOCR:true, recognize:()=>"Replacement example",
    });
    assert.equal(forced.pages[0],"Replacement example");
    assert.match(forced.pdfText[0],/DEMO-42/);
    const failed=await extract(sample,"S01",budget(),{ocr:true,recognize:()=>{throw Error("timeout")}});
    assert.deepEqual(failed.pages,native.pages);
    assert.ok(failed.notes.some(n=>n.includes("recognition unavailable")));
  });

test("160 PDF pages are supported, remaining batch capacity is enforced", {skip:!available},async()=>{
  const many=generated('for i in range(159): doc.new_page(width=400, height=500)');
  const result=await extract(many,"S01",budget(),{ocr:false});
  assert.equal(result.pages.length,160);
  await assert.rejects(extract(many,"S01",{...budget(), pages:159},{ocr:false}),/Page limit/);
});

test("cancellation stops a batch before the next page or file and interrupts OCR", async()=>{
  const sample=file(fixture("ledger"));
  const a=new AbortController();
  a.abort("stop");
  await assert.rejects(collect([], [sample],{signal:a.signal}),{name:"AbortError"});
  const b=new AbortController();
  await assert.rejects(collect([], [sample,sample],{signal:b.signal,
    pageProgress:()=>b.abort("stop")}),{name:"AbortError"});
  const c=new AbortController();
  const image=new File([readFileSync(base+"sample.png")],"page.png");
  await assert.rejects(collect([], [image],{signal:c.signal,ocr:true,
    recognize:()=>new Promise(()=>queueMicrotask(()=>c.abort()))}),{name:"AbortError"});
});

test("scan placement is checked even after a long opening paragraph, but small logos and full layers are skipped",
  {skip:!available || !canvas},async()=>{
    const longHeader="p.insert_text((10,20),'Filing stamp '*34,fontsize=2)\n";
    const image='p.insert_image(fitz.Rect(10,25,560,105),filename="sample.png")';
    const native=generated(longHeader+image);
    const alt=await extract(native,"S01",budget(),{ocr:true,recognize:()=>"Payment date 2025-07-15. The document was filed and received by the clerk on Tuesday. The office confirmed the receipt and returned the certified copy."});
    assert.ok(alt.pdfText[0].length>360);
    assert.equal(alt.origins[0],"OCR draft");
    assert.match(alt.pages[0],/Payment date/);
    const weak=await extract(native,"S01",budget(),{ocr:true,recognize:()=>"12"});
    assert.equal(weak.origins[0],"PDF text");
    assert.equal(weak.ocrText[0],"12");
    const logo=generated('p.insert_image(fitz.Rect(10,25,70,35),filename="sample.png")');
    const layer=generated('for i in range(8): p.insert_text((10,26+i*10),"A distributed hidden text layer is already present. "*2,fontsize=6,render_mode=3)\n'+image);
    let runs=0;
    for(const f of [logo,layer]) {
      const parsed=await extract(f,"S01",budget(),{ocr:true,recognize:()=>{runs++;return ""}});
      assert.equal(parsed.origins[0],"PDF text");
    }
    assert.equal(runs,0);
  });
