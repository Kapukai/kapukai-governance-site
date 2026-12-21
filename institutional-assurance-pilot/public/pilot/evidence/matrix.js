import { createConsent, receiptEnvelope } from "./matrix-consent.js";
import { accept } from "./formats.js";
import {
  preflight,
  recalc,
  annotate,
  decide,
  proofs,
  clearRecheck,
  stamp,
  isDue,
  names,
  next,
} from "./matrix-session.js";
import { topics } from "./matrix-review.js";
import { available, ask } from "./matrix-local.js";
import { collect, examples, courtFiles, fromText, scanPage } from "./matrix-read.js";

const $ = (id) => document.getElementById(id),
  body = $("body"),
  node = (tag, text, cls) => {
    const e = document.createElement(tag);
    if (text != null) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  },
  action = (text, fn, cls = "") => {
    const b = node("button", text, cls);
    b.type = "button";
    b.onclick = fn;
    return b;
  },
  panel = (title, cls = "") => {
    const d = node("details", null, cls);
    d.append(node("summary", title));
    return d;
  },
  summary = (name, value) => name + " " + value,
  views = ["matrix", "pages", "sources", "time", "remedy", "history"];
let readerJob=null, scanJob=null;
let consent=createConsent();
let epoch = 0,
  state,
  mode = "matrix",
  demo = false,
  received = false,
  busy = false,
  urls = [],
  focused,
  focusedPage = 0,
  limit = 40,
  dirty = false;
const today = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
};
const txt = (f) => f.pages?.some((t) => t.trim());
const issue = (f) =>
  f.blocked
    ? f.issue
    : f.duplicate
      ? "Identical copy · counted once"
      : !txt(f)
        ? f.kind === "audio"
          ? "Needs transcript"
          : "Needs manual text"
        : f.pages.some((t) => !t.trim())
          ? "Partial · check missing text"
          : f.origins.includes("OCR draft")
            ? "Check OCR against image"
            : f.kind === "audio"
              ? f.origins.includes("Sample transcript")
                ? "Supplied transcript · check audio"
                : "Excerpt only · check audio"
              : f.revision
                ? "Reviewer copy"
                : "Extracted text";
const gap = (f) =>
  !f.duplicate &&
  (f.blocked ||
    !txt(f) ||
    f.pages.some((t) => !t.trim()) ||
    f.origins.includes("OCR draft") ||
    f.kind === "audio");
function clearURLs() {
  stopModel();
  scanJob?.abort(); scanJob=null;
  for (const u of urls) URL.revokeObjectURL(u);
  urls = [];
}
function canLeave() {
  return !dirty || confirm("Discard this unsaved entry?");
}
function move(to, id, page = 0) {
  focusedPage = page;
  if (busy || !canLeave()) return;
  mode = to;
  focused = id;
  limit = 40;
  render(true);
}
function message(text) {
  $("status").textContent = text;
}
function setBusy(value) {
  busy = value;
  for (const id of ["pick", "choose", "demo", "reset", "ocr", "receipt", "paste", "court", "pasteRead", "pasteCancel", "pasteName", "pasteValue", "force"])
    $(id).disabled = value || !consent.allows("fictional-intake");
  $("force").disabled = value || !consent.allows("fictional-intake") || !$("ocr").checked;
  $("output").inert = value;
  $("output").setAttribute("aria-busy", String(value));
}
function reset() {
  if (
    busy ||
    !confirm(
      "Clear this batch, all excerpts and the review history from this tab?",
    )
  )
    return;
  clearURLs();
  state = null;
  $("pick").value="";
  $("name").textContent=""; $("coverage").replaceChildren();
  pasteClose();
  demo = received = dirty = false;
  focused = null;
  mode = "matrix";
  limit = 40;
  $("pick").value = "";
  message("");
  render();
  $("choose").focus();
}
async function intake(files, kind = "input") {
  if (!consent.allows("fictional-intake")) {message("Accept the fictional-record pilot rules first.");return;}
  if (busy || !canLeave()) return;
  if (!$("textPanel").hidden && ($("pasteName").value || $("pasteValue").value)) {
    message("Analyze or cancel the pasted excerpt before choosing files.");
    return;
  }
  pasteClose();
  const runID = epoch;
  if (state && ((demo && kind === "input") || kind === "sample")) {
    message(
      "Clear this batch first. The sample stays separate from selected files.",
    );
    return;
  }
  if (kind === "receipt" && (!demo || received)) return;
  scanJob?.abort();scanJob=null;
  const reading=new AbortController();
  readerJob=reading;
  $("cancelRead").hidden=false;
  $("cancelRead").disabled=false;
  setBusy(true);
  try {
    message("Preparing local checks…");
    let demoClip;
    if (kind === "court") files=await courtFiles();
    else if (kind !== "input") {
      const data = await examples(kind === "receipt");
      files = data.files;
      demoClip = data.clip;
    }
    if (!files.length) {
      message("Select individual files.");
      return;
    }
    const existing = state?.files || [];
    preflight(existing, files);
    if (runID !== epoch) return;
    let currentFile;
    const result = await collect(existing, files, {
      demoClip,signal:reading.signal,
      ocr: $("ocr").checked,
      forceOCR: $("force").checked && $("ocr").checked,
      progress: (i,n) => {
        currentFile="File "+i+" of "+n;
        if(runID===epoch) message(currentFile+" · Opening…");
      },
      pageProgress:(i,n,stage)=> {
        if(runID===epoch) message(currentFile+" · "+stage+" · page "+i+" of "+n);
      },
    });
    if (runID !== epoch) return;
    if (reading.signal.aborted) throw Error("Stopped");
    const updated = recalc(result, state, {
      action: "Intake",
      note:
        files.length +
        " selected · " +
        result.slice(existing.length).filter((f) => f.blocked).length +
        " blocked",
    });
    state = updated;
    demo = kind !== "input";
    received = kind === "receipt" || kind === "court";
    mode = kind === "receipt" ? "remedy" : "matrix";
    focused = null;
    limit = 40;
    message(
      kind === "receipt"
        ? "Receipt added. Check the source and outcome before closing a follow-up."
        : "",
    );
    render(false);
    $("output").scrollIntoView({block:"start"});
  } catch (e) {
    if (runID !== epoch) return;
    if(reading.signal.aborted) {message("Stopped. Previous results kept.");return;}
    message(
      /^Use up to|^Text limit/.test(e.message)
        ? e.message
        : e.message === "Split batch"
          ? "Too many matches. Split the batch. Existing results kept."
          : "Could not finish. Previous results kept. Try a smaller batch or turn off recognition.",
    );
  } finally {
    if (runID === epoch) {setBusy(false);readerJob=null;$("cancelRead").hidden=true;}
  }
}
function formField(label, element) {
  const wrap = node("label", label, "field");
  wrap.append(element);
  return wrap;
}
function input(type = "text", max = 120, value = "") {
  const e = node("input");
  e.type = type;
  e.autocomplete = "off";
  e.maxLength = max;
  e.value = value;
  return e;
}
function area(value = "", max = 1500) {
  const e = node("textarea");
  e.rows = 4;
  e.maxLength = max;
  e.value = value;
  e.autocomplete = "off";
  e.spellcheck = false;
  return e;
}
function dropdown(entries) {
  const select = node("select");
  for (const [k, label] of entries) select.add(new Option(label, k));
  return select;
}
function formWithErrors(form, caption, submit) {
  const err = node("p");
  err.setAttribute("role", "alert");
  form.append(err, node("button", caption));
  form.autocomplete = "off";
  form.onsubmit = (e) => {
    e.preventDefault();
    if (busy) return;
    try {
      submit();
    } catch (error) {
      err.textContent =
        error.message === "Split batch"
          ? "Too many matches. Shorten the excerpt."
          : error.message;
    }
  };
  form.oninput = () => {
    dirty = true;
  };
}
function passage(r) {
  const q = node("blockquote");
  q.append(
    action(
      r.file + " · " + r.loc,
      () => move("sources", r.sourceKey, r.pageIndex),
      "link",
    ),
    node("div", r.text, "citation"),
  );
  if (r.origin) {
    const from = state.files.find((f) => f.id === r.sourceKey)
      ?.initialOrigins?.[r.pageIndex];
    q.append(
      node(
        "small",
        r.origin +
          (from && from !== r.origin ? " · initial reading: " + from : ""),
      ),
    );
  }
  return q;
}
function table(headings, rows, draw) {
  const table = node("table"),
    tr = table.createTHead().insertRow();
  for (const h of headings) tr.append(node("th", h));
  const tbody = table.createTBody();
  for (const [i, r] of rows.slice(0, limit).entries()) {
    const row = tbody.insertRow(),
      cells = headings.map((h) => {
        const cell = row.insertCell();
        cell.dataset.heading = h;
        return cell;
      });
    draw(r, cells, i);
  }
  body.append(table);
  if (rows.length > limit)
    body.append(
      action(
        "Show more · " + (rows.length - limit) + " remaining",
        () => {
          limit += 40;
          render();
        },
        "link",
      ),
    );
}
function references(target, f) {
  for (const r of f.rows.slice(0, 3)) target.append(passage(r));
  if (f.rows.length > 3) {
    const more = panel("More passages · " + (f.rows.length - 3));
    more.ontoggle = () => {
      if (more.open && more.childElementCount === 1)
        for (const r of f.rows.slice(3)) more.append(passage(r));
    };
    target.append(more);
  }
}
const label = (f) => (f.review ? names[f.review.action] : "Unreviewed");
// Optional, tab-local counts. Changing tabs or clearing the batch retires
// this panel even if the module is still loading. No source travels to the simulator.
function densityPanel(batch) {
  const box = panel(
    "PDF conflict flags per page and per 100 characters",
    "box",
  );
  const output = node("div");
  output.setAttribute("role", "status");
  box.append(output);
  let loading = false;
  box.ontoggle = async () => {
    if (!box.open || loading || output.childElementCount) return;
    loading = true;
    output.textContent = "Counting eligible PDF pages…";
    try {
      const { matrixQuality } = await import("../pools/density.js");
      if (!box.isConnected || state !== batch) return;
      const m = matrixQuality(batch);
      const number = (value) =>
        value.toLocaleString("en-US", { maximumFractionDigits: 5 });
      output.replaceChildren();
      if (m.pages) {
        output.append(
          node(
            "p",
            number(m.flags) +
              " candidate groups · " +
              number(m.reviewed) +
              " with a review entry",
          ),
          node(
            "strong",
            number(m.perPage) +
              " per page · " +
              number(m.per100) +
              " per 100 extracted characters",
          ),
          node(
            "p",
            number(m.pages) +
              " pages · " +
              number(m.chars) +
              " extracted characters · " +
              number(m.skipped) +
              " files excluded",
          ),
        );
      } else {
        output.append(
          node(
            "p",
            "No comparable set of PDFs. Rates are unavailable. Files excluded · " +
              number(m.skipped),
          ),
        );
      }
      output.append(
        node(
          "small",
          "Each case and field counts once when its values disagree, even if a reviewer explains the difference. These counts measure flags. Confirming an error requires checking the source and context.",
        ),
        node(
          "small",
          "A case needs at least two distinct PDFs with selectable text on every page. We exclude cases linked to other media, OCR or edited text. Duplicate files count once.",
        ),
        node(
          "small",
          "Characters are normalized Unicode code points, including punctuation and any extracted headers or footers. We omit whitespace, control and format characters. This estimate cannot isolate body text or count checkable claims.",
        ),
      );
    } catch {
      if (box.isConnected && state === batch)
        output.textContent =
          "PDF counts are unavailable. You can still review every finding. Close and reopen this panel to retry.";
    } finally {
      loading = false;
    }
  };
  return box;
}
let modelJob;
function stopModel() {
  modelJob?.abort();
  modelJob=null;
}
function localReading(files) {
  const target=panel("Read pages side by side or ask the browser model","box");
  target.ontoggle=async()=>{
    if(!target.open) return;
    if(target.childElementCount>1)return;
    const pages=files.flatMap(f=>f.pages.flatMap((raw,i)=>{
      const normalized=raw.replace(/\s+/g," ").trim();
      const parts=normalized.match(/[\s\S]{1,4500}/gu)||[];
      return parts.map((text,j)=>({file:f.name,sourceKey:f.id,pageIndex:i,
        loc:f.locations[i]+(parts.length>1?" · part "+(j+1)+" of "+parts.length:""),origin:f.origins[i],text}));
    }));
    const choices=pages.map((p,i)=>[String(i),p.file+" · "+p.loc]);
    const first=dropdown(choices),second=dropdown([["","No second page"],...choices]);
    const pair=node("div",null,"compare-grid");
    const a=node("div"), b=node("div"), l=node("pre"),r=node("pre");
    a.append(formField("First page",first),l);
    b.append(formField("Second page, optional",second),r);
    pair.append(a,b);
    const other=pages.findIndex(p=>p.sourceKey!==pages[0].sourceKey);
    if(other!==-1)second.value=String(other);
    else if(pages.length>1)second.value="1";
    const info=node("small","Checking on-device language model availability…");
    const report=node("div",null,"model-output");
    report.setAttribute("role","status");
    const start=action("Suggest review questions",run);
    const end=action("Stop",()=>{stopModel();report.textContent="Stopped. Your records are unchanged.";ready();},"link");
    const buttons=node("div",null,"row");
    buttons.append(start,end);
    start.hidden=end.hidden=true;
    target.append(node("p","Choose pages to inspect together. Confirm for yourself whether they describe the same event. This view never links files or changes the matrix."),pair,info,buttons,report);
    const current=()=>[pages[Number(first.value)],second.value!==""?pages[Number(second.value)]:null].filter(Boolean);
    function ready(){start.disabled=false;end.hidden=true;}
    function refresh(){
      stopModel();ready();report.replaceChildren();
      const [x,y]=current();l.textContent=x.text;r.textContent=y?.text||"";r.hidden=!y;
      if(y&&x===y){report.textContent="Select two different pages or choose no second page.";start.disabled=true;}
    }
    first.onchange=second.onchange=refresh;
    refresh();
    const level=await available();
    if(!target.isConnected)return;
    if(!["available","downloadable","downloading"].includes(level)) {
      info.textContent="This browser has no compatible on-device language model. You can still read both pages and use the automatic passage highlights.";
      return;
    }
    start.hidden=false;
    start.textContent=level==="downloadable"?"Download browser model and suggest questions":"Suggest review questions";
    info.textContent=(level==="available"?"":"The browser may download a large language model using your network and device storage. ")+
      "Optional on-device AI reviews the selected text. Long pages are divided into parts of up to 4,500 characters. Questions may be wrong. Only quotes that match the selected text are shown.";
    async function run(){
      if(!consent.allows("local-ai"))return;
      stopModel();
      const controller=new AbortController();
      modelJob=controller;
      start.disabled=true;end.hidden=false;
      report.textContent="Preparing an on-device review…";
      const timer=setTimeout(()=>{if(modelJob===controller){stopModel();ready();report.textContent="This took too long. The other review tools are still available.";}},180000);
      try{
        const results=await ask(current(),controller.signal,n=>{
          if(modelJob===controller)report.textContent=n===100?"Reviewing selected pages…":"Preparing browser model · "+n+"%";
        });
        if(modelJob!==controller||!target.isConnected)return;
        report.replaceChildren();
        if(!results.length)report.textContent="No question had usable matching quotes. Check the selected pages yourself.";
        for(const result of results) {
          report.append(node("p",result.question));
          for(const ref of result.refs)report.append(passage(ref));
        }
      }catch{
        if(modelJob===controller)report.textContent="The browser model could not finish a supported review. Try one shorter page. The automatic highlights are still available.";
      }finally{
        clearTimeout(timer);
        if(modelJob===controller){modelJob=null;ready();}
      }
    }
    target.addEventListener("toggle",()=>{
      if(!target.open&&modelJob){stopModel();ready();report.replaceChildren();}
    });
  };
  return target;
}
function readings(){
  const {documents,unavailable}=state.pdfReview;
  if(unavailable) {
    body.append(node("p","Passage classification could not run. Check the extracted text under Sources.","message"));
    return;
  }
  if(!documents.length) return;
  const section=node("section",null,"pdf-review");
  section.id="passages";
  section.tabIndex=-1;
  const count=documents.reduce((n,d)=>n+d.snippets.length,0);
  const pages=documents.reduce((n,d)=>n+d.read,0);
  const files=documents.map(d=>state.files.find(f=>f.id===d.id));
  section.append(node("h2","Passages to check"),
    node("small",pages ? "Local AI selected "+count+" excerpts by topic. These are reading suggestions. The matrix uses separate rules to flag possible discrepancies."
      : "No readable text reached the model. Review the page notes below."));
  for(const [i,doc] of documents.entries()) {
    const f=files[i];
    const d=panel(f.name,"doc");
    d.firstChild.append(node("small",[
      f.pdf?doc.read+" of "+f.pages.length+" pages with text":"Pasted text",
      doc.snippets.length+" highlights",f.scope].join(" · ")));
    d.open=files.length<=3||i===0;
    if(!f.linked)d.append(node("small","Automatic comparisons with other files are off for this source. Use the page comparison below to check it manually."));
    if(doc.read)d.append(node("small",doc.processed.toLocaleString("en-US")+" passages checked for topics. This summary shows the strongest match per topic. Open All pages for every page and its highlights."));
    if(!doc.read)d.append(node("p",f.notes[0]||"Try OCR or paste an excerpt.","warn"));
    const entries=doc.snippets.length?doc.snippets:doc.preview?[{label:"other",row:doc.preview}]:[];
    if(!entries.length)d.append(action("Inspect source",()=>move("sources",f.id),"link"));
    for(const item of entries){
      const line=node("div",null,"reading");
      const [title,check]=topics[item.label];
      line.append(node("strong",title),passage(item.row),node("small",check));
      d.append(line);
    }
    section.append(d);
  }
  if(pages)section.append(localReading(files));
  body.append(section);
}
function pasteClose() {
  $("textPanel").hidden=true;
  $("pasteName").value=$("pasteValue").value="";
}
async function pasteAnalyze(){
  if(!consent.allows("fictional-intake")||busy||demo||!canLeave())return;
  const ticket=epoch;
  setBusy(true);
  try{
    const record=await fromText($("pasteName").value,$("pasteValue").value,state?.files||[]);
    if(ticket!==epoch)return;
    preflight(state?.files||[],[record]);
    state=recalc([...(state?.files||[]),record],state,{action:"Excerpt added",title:record.name,note:"Pasted working text. Check it against the original."});
    pasteClose();mode="matrix";limit=40;focused=null;message("");render(false);
    $("output").scrollIntoView({block:"start"});
  }catch(e){message(e.message==="Split batch"?"Shorten the excerpt and try again.":e.message);}
  finally{if(ticket===epoch)setBusy(false);}
}

function matrix() {
  const pdfs=state.pdfReview.documents;
  if (state.findings.length && pdfs.length) {
    body.append(action("See AI highlights and compare pages",()=> {
      const dest=$("passages"); if(dest){dest.focus();dest.scrollIntoView({block:"start"});}
    },"link"));
  }
  if (!state.findings.length) {
    const readable=state.files.some(f=>!f.duplicate && !f.blocked && txt(f));
    body.append(node("p",!readable?
      "No text was available for comparison. Check the file messages above or paste a short excerpt.":
      "No discrepancy rule matched. This does not establish that the records agree. Check coverage, dates and source wording.","message"));
    readings();
    body.append(action("Check sources",()=>move("sources")));
    if(pdfs.length)body.append(densityPanel(state));
    return;
  }
  body.append(
    node(
      "small",
      "These are questions for review. Select a source to see how the passage was obtained.",
    ),
  );
  table(
    ["Possible discrepancy", "Source passages", "Next check"],
    state.findings,
    (f, [a, b, c], i) => {
      a.append(
        node("span", f.kind, "tag"),
        node("b", f.title),
        node("small", f.subject),
        node("p", f.why),
      );
      references(b, f);
      c.append(
        node("small", label(f), isDue(f, today()) ? "warn" : ""),
        node("p", f.next),
        action(f.review ? "Review follow-up" : "Review finding", () =>
          openReview(i),
        ),
      );
    },
  );
  readings();
  body.append(densityPanel(state));
}
function openReview(i) {
  if (!canLeave()) return;
  dirty = false;
  clearURLs();
  body.replaceChildren();
  const f = state.findings[i],
    box = node("div", null, "box");
  box.append(
    action(
      "← Back to " + (mode === "matrix" ? "matrix" : "follow-ups"),
      () => move(mode),
      "link",
    ),
    node("div", f.subject + "  /  " + label(f), "tag"),
    node("h2", f.title),
    node("p", f.next),
  );
  references(box, f);
  const r = f.review;
  if (r)
    box.append(
      node(
        "p",
        [r.note, r.owner, r.due, r.source, r.location]
          .filter(Boolean)
          .join(" · "),
        "message",
      ),
    );
  const form = node("form"),
    choice = dropdown([
      ["", "Select a decision"],
      ...next[r?.action || "new"].map((k) => [
        k,
        {
          open: "Support concern and assign",
          uncertain: "Need more evidence",
          dismiss: "Explain or dismiss",
          ack: "Record acknowledgment",
          fix: "Record reported correction",
          verified: "Check recipient outcome",
          reopen: "Reopen for review",
        }[k],
      ]),
    ]);
  const actor = input(),
    owner = input("text", 120, r?.owner),
    due = input("date", 12, r?.due),
    note = area();
  const assign = node("div", null, "row");
  assign.append(
    formField("Follow-up owner", owner),
    formField("Check by", due),
  );
  const proofList = proofs(state, f),
    evidence = dropdown([
      ["", "Choose the separate source"],
      ...proofList.map((x) => [x.id, x.name]),
    ]),
    location = input(),
    check = input("checkbox"),
    verification = node("div");
  const verifyLabel = node(
    "label",
    "I compared the cited original and checked the outcome for this person and period.",
    "check",
  );
  verifyLabel.prepend(check);
  verification.append(
    node(
      "p",
      "A signature, acknowledgment or claimed fix alone cannot establish delivery. Check a distinct source for this same case.",
    ),
    formField("Outcome evidence", evidence),
    formField("Page, line or playback time", location),
    verifyLabel,
  );
  if (!proofList.length)
    verification.append(
      node(
        "p",
        demo
          ? "Add the sample receipt above, then return to this step."
          : f.kind === "Outcome"
            ? "Add a separate same-case record of payment received or benefits restored. This pilot recognizes only those narrow receipt phrases."
            : "Add another same-case file above. A duplicate cannot serve as proof.",
        "warn",
      ),
    );
  choice.onchange = () => {
    assign.hidden = !["open", "uncertain"].includes(choice.value);
    verification.hidden = choice.value !== "verified";
  };
  choice.onchange();
  form.append(
    formField("Your assessment", choice),
    assign,
    verification,
    formField("Reviewer initials or alias", actor),
    formField("Observation and reason", note),
  );
  formWithErrors(form, "Record review", () => {
    if (!choice.value) throw Error("Choose a decision.");
    decide(state, f, {
      action: choice.value,
      owner: owner.value,
      due: due.value,
      actor: actor.value,
      note: note.value,
      proof: evidence.value,
      confirm: check.checked,
      location: location.value,
    });
    message("Review recorded in this tab. No request or message was sent.");
    dirty = false;
    move("remedy");
  });
  box.append(
    form,
    node(
      "small",
      "Self-recorded practice only. The app cannot authenticate reviewers or confirm delivery independently.",
    ),
  );
  body.append(box);
  body.focus();
}
function editor(f, idx, player, append = false) {
  const audio = f.kind === "audio",
    form = node("form"),
    reason = input("text", 300),
    text = area(append ? "" : f.pages[idx], 60000);
  const seconds = input("number", 12, append ? "0" : String(f.times[idx] || 0));
  seconds.min = "0";
  seconds.step = "any";
  if (audio) {
    form.append(
      formField("Excerpt starts at (seconds)", seconds),
      action(
        "Use player position",
        () => {
          seconds.value = player.currentTime.toFixed(2);
          dirty = true;
        },
        "link",
      ),
    );
    text.placeholder =
      "Enter the words at this time. Include a case ID only if present in the source.";
  }
  form.append(
    formField(
      audio ? "Transcript excerpt" : "Working text for this page",
      text,
    ),
    formField("What did you check or correct?", reason),
    node(
      "small",
      "Preserves the original and rechecks affected findings. Earlier decisions remain in History.",
    ),
  );
  formWithErrors(
    form,
    audio ? "Apply excerpt and recheck" : "Apply working copy and recheck",
    () => {
      if (audio && seconds.value === "")
        throw Error("A start time is required.");
      const updated = annotate(
        f,
        idx,
        text.value,
        Number(seconds.value),
        reason.value,
      );
      const revised = recalc(
        state.files.map((x) => (x === f ? updated : x)),
        state,
        {
          action: audio ? "Transcript entry" : "Working copy",
          title: f.name,
          id: f.id,
          note:
            reason.value +
            " · " +
            updated.locations[idx] +
            " · revision " +
            updated.revision,
          prior: f.pages[idx],
          replacement: updated.pages[idx],
          origin: f.origins[idx] || "New excerpt",
        },
      );
      state = revised;
      message(
        "Rechecked the batch. Original bytes unchanged. See History for prior entries.",
      );
      dirty = false;
      move("matrix");
    },
  );
  return form;
}
function pages() {
  const docs=state.files.filter(f=>!f.blocked&&!f.duplicate&&(f.pdf||f.kind==="text"));
  const readings=docs.flatMap(f=>f.pages.map((text,i)=>({f,i,text,words:wordsIn(text),
    reading:state.pdfReview.documents.find(d=>d.id===f.id)?.byPage?.[i]})));
  const total=readings.length;
  const count=readings.filter(p=>p.words>0).length;
  const summary=node("section",null,"page-summary box");
  summary.append(node("h2","Full text · "+count+" of "+total+" pages with text"),
    node("p","Every page is listed in file order. A page with a readable heading can still have missing content. Check short or unexpected readings against the original."));
  const tools=node("div",null,"row"), query=input("search",120);
  query.placeholder="Find a word or phrase";
  query.spellcheck=false;
  const select=dropdown(readings.map(({f,i},n)=>[String(n),f.name+" · "+f.locations[i]]));
  tools.append(formField("Search all pages",query),formField("Jump to a page",select));
  const matches=node("small");matches.setAttribute("role","status");
  summary.append(tools,matches);body.append(summary);
  const list=[];
  function jump(n) {
    const t=list[n];
    if(!t)return;
    if(t.hidden){query.value="";filter();}
    select.value=String(n);t.focus({preventScroll:true});t.scrollIntoView({block:"start"});
  }
  const simplify=s=>s.toLowerCase().replace(/\s+/g," ").trim();
  function filter(){
    const phrase=simplify(query.value);
    let hits=0;
    list.forEach((el,n)=>{
      const match=!phrase||simplify(readings[n].text).includes(phrase);
      el.hidden=!match;if(match)hits++;
    });
    matches.textContent=phrase?hits+" of "+total+" pages match your search. Clear the search to see every page.":"";
  }
  query.oninput=filter;
  select.onchange=()=>jump(+select.value);
  const bar=node("div",null,"row");
  bar.append(action("Go to page",()=>jump(+select.value),"link"));
  if(total>1)bar.append(action("Last page",()=>jump(total-1),"link"));
  summary.append(bar);
  for (const [n,{f,i,text,words,reading}] of readings.entries()) {
    const el=node("article",null,"box whole-page");
    el.tabIndex=-1;list.push(el);
    const marker=node("div",null,"row");
    marker.append(node("strong",f.name+" · "+f.locations[i]),action("Check or reread",()=>move("sources",f.id,i),"link"));
    el.append(marker,node("small",[f.origins[i],words.toLocaleString("en-US")+" words",
      reading?reading.processed+" passages checked for topics":"Topic review unavailable"].join(" · ")));
    if(!words || (f.pdf&&words<20))el.append(node("small",words?"Short reading. Check whether the page contains more than its heading.":"No words extracted. Check the page image or paste a transcription.","warn"));
    if(reading?.best.length) {
      const themes=panel("AI highlights · "+reading.best.map(x=>topics[x.label][0]).join(" / "));
      for(const item of reading.best)themes.append(node("strong",topics[item.label][0]),passage(item.row));
      el.append(themes);
    }
    el.append(node("pre",text||"No readable text on this page."));
    el.append(action("Back to page search",()=>{summary.scrollIntoView({block:"start"});query.focus({preventScroll:true});},"link"));
    body.append(el);
  }
}
function wordsIn(text){return (text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)||[]).length;}
function pageOCR(f,idx,form,edit){
  const box=node("div",null,"scan-box");
  const msg=node("small");
  msg.setAttribute("role","status");
  const retry=action("Reread this page with OCR",async()=>{
    if(!consent.allows("fictional-review")||scanJob||busy)return;
    const run=new AbortController();scanJob=run;retry.disabled=true;
    msg.textContent="Reading the printed page image on this device…";result.replaceChildren();
    try {
      const text=await scanPage(f,idx,{signal:run.signal});
      if(run.signal.aborted||!box.isConnected)return;
      msg.textContent="OCR draft · compare with the original before using it. The current reading is unchanged.";
      result.append(node("pre",text),action("Use draft in editor",()=>{
        if(dirty&&!canLeave())return;
        const field=form.querySelector("textarea");
        field.value=text;dirty=true;edit.open=true;field.focus();
      },"link"));
    }catch{
      if(run===scanJob)msg.textContent="No usable scan returned. Try a clear image or paste the text from the original.";
    }finally{
      retry.disabled=false;
      if(scanJob===run)scanJob=null;
    }
  },"light");
  const result=node("div");
  box.append(retry,msg,result);
  return box;
}

function sourceContents(d, f) {
  if (f.blocked) {
    d.append(
      node("p", "Excluded from checks. Select a supported, readable original."),
    );
    return;
  }
  d.append(node("code", "SHA-256 · " + f.hash));
  if (f.duplicate) {
    d.append(node("p", "Both originals stay intact. Review the first file."));
    return;
  }
  if(f.pdf && f.notes.length) {
    const notes=panel("All page reading notes · "+f.notes.length);
    for (const n of f.notes)notes.append(node("small",n));
    d.append(notes);
  } else for(const n of f.notes)d.append(node("small",n));
  const audio = f.kind === "audio";
  let player;
  if (audio || f.kind === "image") {
    const media = node(audio ? "audio" : "img"),
      url = URL.createObjectURL(f.original.slice(0, f.size, f.mime));
    urls.push(url);
    if (audio) {
      player = media;
      media.controls = true;
      media.preload = "metadata";
      media.setAttribute("aria-label", f.name);
    } else media.alt = f.name;
    media.onerror = () =>
      d.append(
        node(
          "small",
          "This browser cannot preview this source. Check the original separately.",
          "warn",
        ),
      );
    media.src = url;
    d.append(media);
  }
  if (f.pdf)
    d.append(
      node(
        "small",
        "Text extraction can omit layout and images. Check the original PDF separately.",
      ),
    );
  const pages = node("div");
  d.append(pages);
  const pick = dropdown(
    f.pages.map((p, i) => [i, f.locations[i] + " · " + f.origins[i]]),
  );
  const previous=action("Previous page",()=>step(-1),"link");
  const forward=action("Next page",()=>step(1),"link");
  function step(delta) {
    if (busy || active+delta<0 || active+delta>=f.pages.length) return;
    pick.value=String(active+delta);pick.onchange();
  }
  if (f.pages.length > 1){
    const options=node("div",null,"row");
    options.append(formField(audio ? "Excerpt" : "Page",pick));
    if(f.pdf) options.append(previous,forward,action("Read all pages",()=>move("pages"),"link"));
    d.insertBefore(options,pages);
  }
  function draw(i) {
    previous.hidden=i===0;
    forward.hidden=i===f.pages.length-1;
    scanJob?.abort();scanJob=null;
    pages.replaceChildren();
    pages.append(node("h3", f.locations[i] + (f.pdf ? " of "+f.pages.length:"") + " · " + f.origins[i]));
    if(f.pdf)for(const n of f.notes) {
      const prefix=f.locations[i]+" · ";
      if(n.startsWith(prefix))pages.append(node("small",n.slice(prefix.length)));
    }
    if (audio && f.duration)
      pages.append(
        action(
          "Go to " + f.locations[i],
          () => {
            player.currentTime = f.times[i];
          },
          "link",
        ),
      );
    pages.append(node("pre", f.pages[i] || "No text checked yet."));
    if(f.pdfText?.[i] && f.initialOrigins[i]==="OCR draft") {
      const native = panel("Compare the selectable PDF text");
      native.append(node("pre", f.pdfText[i]));
      pages.append(native);
    }
    if(f.ocrText?.[i] && f.initialOrigins[i]!=="OCR draft"){
      const alternate=panel("Compare the alternate OCR draft");
      alternate.append(node("pre",f.ocrText[i]));pages.append(alternate);
    }
    if (f.initial[i] !== undefined && f.initialOrigins[i] !== f.origins[i]) {
      const initial = panel("First reading · " + f.initialOrigins[i]);
      initial.append(node("pre", f.initial[i] || "No text"));
      pages.append(initial);
    }
    if (!audio || f.duration) {
      const edit = panel(
        audio ? "Enter or correct an excerpt" : "Check or correct working text",
      );
      edit.open = !f.pages[i];
      const form=editor(f,i,player);
      edit.append(form);
      if (f.pdf) pages.append(pageOCR(f,i,form,edit));
      pages.append(edit);
      if (audio && txt(f)) {
        const add = panel("Add another timed excerpt");
        add.append(editor(f, f.pages.length, player, true));
        pages.append(add);
      }
    }
  }
  let active = 0;
  pick.onchange = () => {
    if (!canLeave()) {
      pick.value = String(active);
      return;
    }
    dirty = false;
    active = Number(pick.value);
    draw(active);
  };
  active = focused === f.id ? focusedPage : 0;
  pick.value = String(active);
  draw(active);
}
function sources() {
  body.append(
    node(
      "p",
      "Open a source to check its text, playback time or fingerprint. Empty pages and untranscribed audio do not contribute text.",
    ),
  );
  for (const f of state.files) {
    const d = panel(f.name, "source");
    d.firstChild.append(
      node(
        "small",
        [issue(f), f.scope].filter(Boolean).join("  ·  "),
        gap(f) ? "warn" : "",
      ),
    );
    const load = () => {
      if (d.open && d.childElementCount === 1) sourceContents(d, f);
    };
    d.ontoggle = load;
    body.append(d);
    if (focused === f.id) {
      d.open = true;
      load();
      d.firstChild.focus();
    }
  }
}
function timeline() {
  body.append(
    node(
      "p",
      "Dates mentioned in readable text, in calendar order. Each entry retains its own source and case. A date can refer to an earlier event.",
    ),
  );
  if (!state.events.length) {
    body.append(node("p", "No complete calendar dates recognized. Check the text in Sources.", "message"));
    return;
  }
  table(
    ["Date mentioned", "Passage", "Record scope"],
    state.events,
    (e, [a, b, c]) => {
      a.append(node("b", e.date));
      if(e.dateBasis) a.append(node("small",e.dateBasis));
      b.append(passage(e));
      c.textContent = e.scope;
    },
  );
}
function remedies() {
  const reviewed = state.findings.filter((f) => f.review);
  body.append(
    node(
      "p",
      "Assign a check, record acknowledgment and a reported correction, then check the recipient’s outcome against another source. Due dates are checked when you view this tab.",
    ),
  );
  for (const item of state.rechecks) {
    const box = panel("Recheck · " + item.subject + " · " + item.title, "box");
    box.append(
      node("p", [item.note, item.owner, item.due].filter(Boolean).join(" · ")),
    );
    const form = node("form"),
      actor = input(),
      reason = area();
    form.append(
      formField("Reviewer initials or alias", actor),
      formField(
        "What changed? Record the new check or explain why it is no longer needed.",
        reason,
      ),
    );
    formWithErrors(form, "Record source check", () => {
      clearRecheck(state, item, actor.value, reason.value);
      render(true);
    });
    box.append(form);
    body.append(box);
  }
  if (!reviewed.length && state.rechecks.length) return;
  if (!reviewed.length) {
    body.append(
      node("p", "Review a finding to start a follow-up.", "message"),
      action("Open matrix", () => move("matrix")),
    );
    return;
  }
  table(
    ["Finding", "Review and follow-up", "Next step"],
    reviewed,
    (f, [a, b, c]) => {
      const r = f.review;
      a.append(node("b", f.title), node("small", f.subject));
      b.append(
        node("strong", label(f)),
        node("p", r.note),
        node(
          "small",
          [r.owner, r.due, r.source, r.location].filter(Boolean).join(" · "),
        ),
      );
      if (isDue(f, today())) b.append(node("span", "Past check date", "warn"));
      c.append(
        action(
          ["verified", "dismiss"].includes(r.action)
            ? "Revisit"
            : "Update follow-up",
          () => openReview(state.findings.indexOf(f)),
        ),
      );
    },
  );
}
function history() {
  body.append(
    node(
      "p",
      "Local review history · cleared when this tab is cleared or reloaded.",
    ),
  );
  for (const r of [...state.history].reverse()) {
    const d = node("div", null, "box");
    d.append(
      node(
        "small",
        [new Date(r.at).toLocaleString(), r.actor, r.subject, r.title]
          .filter(Boolean)
          .join(" · "),
      ),
      node("strong", names[r.action] || r.action),
      node("p", r.note),
      node(
        "small",
        [r.owner, r.due, r.source, r.location, ...(r.refs || [])]
          .filter(Boolean)
          .join(" · "),
      ),
    );
    if (r.replacement) {
      const more = panel("Compare versions");
      more.append(
        node("small", r.origin),
        node("pre", r.prior || "No earlier text"),
        node("strong", "Revision"),
        node("pre", r.replacement),
      );
      d.append(more);
    }
    body.append(d);
  }
}
function render(focus = false) {
  clearURLs();
  body.replaceChildren();
  dirty = false;
  $("output").hidden = !state;
  $("empty").hidden = !!state;
  $("demo").hidden = !!state;
  $("court").hidden = !!state;
  $("alternates").hidden = demo;
  $("paste").hidden=demo;
  $("forceWrap").hidden=demo;
  $("receipt").hidden = !demo || received;
  $("choose").hidden = demo;
  $("choose").textContent = state ? "Add files" : "Choose files";
  $("dropTitle").textContent = demo
    ? "Fictional sample · separate from your files"
    : state
      ? "Drop more fictional records into this batch"
      : "Drop fictional records here";
  if (!state) return;
  const { files, findings, events, history: log } = state,
    count = files.filter(gap).length;
  $("name").textContent =
    (demo ? "Sample" : "Batch") +
    " · " +
    files.length +
    " files · " +
    files.filter((f) => !f.duplicate && !f.blocked && txt(f)).length +
    " unique sources with text";
  const coverage = $("coverage");
  coverage.replaceChildren(
    node(
      "span",
      files.filter((f) => f.blocked).length +
        " blocked · " +
        files.filter((f) => f.duplicate).length +
        " duplicates · " +
        files.filter((f) => !f.linked && !f.duplicate && !f.blocked).length +
        " without one clear ID",
    ),
  );
  if (state.rechecks.length)
    coverage.append(
      action(
        "Recheck required · " + state.rechecks.length,
        () => move("remedy"),
        "link",
      ),
    );
  if (count)
    coverage.append(
      action("Check coverage · " + count, () => move("sources"), "link"),
    );
  const textPages=files.filter(f=>!f.duplicate&&!f.blocked&&(f.pdf||f.kind==="text")).flatMap(f=>f.pages);
  const allCount=textPages.length;
  $("pages").hidden=!allCount;
  if(allCount) {
    const lengths=textPages.map(wordsIn), sparse=lengths.filter(n=>n>0&&n<20).length;
    const read=lengths.filter(n=>n>0).length, words=lengths.reduce((a,b)=>a+b,0);
    const banner=node("div",null,"reading-total row");
    const button=action("Read all pages",()=>move("pages"));
    banner.append(node("strong",read+" of "+allCount+" pages with words · "+words.toLocaleString("en-US")+" words"),button);
    if(sparse||read<allCount)banner.append(node("small",sparse+" short · "+(allCount-read)+" empty. Check for missing text.","warn"));
    coverage.append(banner);
  }
  for(const f of files) {
    if(f.duplicate)continue;
    if(f.blocked) {
      coverage.append(node("p",f.name+" · "+f.issue,"bad-file"));
    } else if(f.pdf) {
      const read=f.pages.filter(v=>v.trim()).length;
      const ocr=f.origins.filter(v=>v==="OCR draft").length;
      const status=f.name+" · "+read+"/"+f.pages.length+" pages with text"+(ocr?" · "+ocr+(ocr===1?" OCR draft":" OCR drafts"):"");
      coverage.append(action(status,()=>move("sources",f.id),"link file-status"));
      const note=f.notes.find(n=>!/OCR used in place/.test(n));
      if(read<f.pages.length||note)coverage.append(node("small",note||"Some pages could not be read. Check Sources.","warn"));
    }
  }
  if(!demo && files.some(f=>f.blocked||(!f.duplicate&&!txt(f)))) coverage.append(action("Paste text instead",openPaste,"link"));
  const labels = ["Matrix", "All pages", "Sources", "Timeline", "Follow-up", "History"],
    counts = [
      findings.length,
      allCount,
      files.length,
      events.length,
      findings.filter(
        (f) => f.review && !["dismiss", "verified"].includes(f.review.action),
      ).length + state.rechecks.length,
      log.length,
    ];
  views.forEach((id, i) => {
    $(id).textContent = summary(labels[i], counts[i]);
    $(id).setAttribute("aria-pressed", String(mode === id));
  });
  if (focus) body.focus();
  ({ matrix, pages, sources, time: timeline, remedy: remedies, history })[mode]();
}
for (const id of views) $(id).onclick = () => move(id);
$("pick").accept = accept;
$("choose").onclick = () => {if(consent.allows("fictional-intake")) $("pick").click();};
$("pick").onchange = (e) => {
  const files = [...e.target.files];
  e.target.value = "";
  intake(files);
};
$("cancelRead").onclick=()=>{
  readerJob?.abort();
  $("cancelRead").disabled=true;
  message("Stopping after the current operation…");
};
$("reset").onclick = reset;
$("demo").onclick = () => intake([], "sample");
$("court").onclick = () => intake([], "court");
$("ocr").onchange = () => {
  $("force").disabled=!$("ocr").checked;
  if(!$("ocr").checked)$("force").checked=false;
};
function openPaste() {
  if(!consent.allows("fictional-intake")||busy||demo)return;
  $("textPanel").hidden=false;
  $("pasteName").focus();
}
$("paste").onclick=openPaste;
$("pasteCancel").onclick=()=>{pasteClose();message("");$("paste").focus();};
$("pasteRead").onclick=pasteAnalyze;
$("receipt").onclick = () => intake([], "receipt");
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => e.preventDefault());
$("drop").ondragover = (e) => {
  e.preventDefault();
  $("drop").classList.add("over");
};
$("drop").ondragleave = () => $("drop").classList.remove("over");
$("drop").ondrop = (e) => {
  e.preventDefault();
  $("drop").classList.remove("over");
  intake([...e.dataTransfer.files]);
};
function forgetAll(){
  consent=createConsent();
  epoch++;
  readerJob?.abort();readerJob=null;$("cancelRead").hidden=true;
  setBusy(false);
  clearURLs();
  state = null;
  $("pick").value="";
  $("name").textContent=""; $("coverage").replaceChildren();
  pasteClose();
  demo = received = dirty = false;
  mode = "matrix";
  message("");
  render();
  updateConsent();
}
function updateConsent(){
  const {accepted,preference}=consent.status();
  $("pilotAccept").disabled=accepted;
  $("pilotAccept").textContent=accepted?"Pilot rules accepted":"I’m 18 or older. I accept the pilot rules and will use fictional records only.";
  $("consentStatus").textContent=accepted?"Pilot accepted · Learning preference "+(preference?"opted in":"off")+" · No data contributed.":"Waiting for acknowledgement.";
  $("learnGrant").disabled=!accepted||preference;
  $("learnRevoke").disabled=!preference;
  $("consentReceipt").disabled=!accepted;
  $("forgetConsent").disabled=!accepted;
  setBusy(busy);
}
$("pilotAccept").onclick=()=>{consent.accept();updateConsent();$("demo").focus();};
$("learnGrant").onclick=()=>{consent.grant();updateConsent();};
$("learnRevoke").onclick=()=>{consent.revoke();updateConsent();};
$("forgetConsent").onclick=()=>{if(confirm("Forget permissions and clear all records and review history in this tab? Downloaded receipts will remain on your device.")){forgetAll();$("receiptStatus").textContent="Local session cleared."; $("pilotAccept").focus();}};
$("consentReceipt").onclick=async()=>{
  const source=consent;
  try{
    const envelope=await receiptEnvelope(source.receipt());
    if(source!==consent)return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(envelope,null,2)],{type:"application/json"}));
    const link=node("a");link.href=url;link.download="Kapukai-consent-KCLP-0.1.json";document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    $("receiptStatus").textContent="Local receipt downloaded. It has no independent signature or server record.";
  }catch{$("receiptStatus").textContent="Receipt unavailable in this browser.";}
};
window.addEventListener("pagehide",forgetAll);
updateConsent();
message("");
