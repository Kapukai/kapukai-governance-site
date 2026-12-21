import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {collect,fromText} from "../public/pilot/evidence/matrix-read.js";
import {recalc,annotate,decide} from "../public/pilot/evidence/matrix-session.js";
import {validate,ask,available,pageSample} from "../public/pilot/evidence/matrix-local.js";
globalThis.DOMMatrix??=class {};
const sample=n=>new File([readFileSync(new URL('../public/pilot/evidence/examples/'+n+'.pdf',import.meta.url))],n+'.pdf');
test("narrative PDFs produce opposing service passages and dates with original line citations",async()=>{
  const files=await collect([], [sample("return"),sample("statement")], {ocr:false});
  const batch=recalc(files);
  assert.equal(batch.pdfReview.documents.length,2);
  assert.equal(batch.findings.length,2);
  assert.deepEqual(batch.findings.map(f=>f.title),["Hearing date differs","Service is described differently"]);
  assert.ok(batch.pdfReview.documents.every(d=>d.snippets.some(s=>s.label==="notice")));
  for(const doc of batch.pdfReview.documents)for(const {row} of doc.snippets){
    const p=files.find(f=>f.id===row.sourceKey).pages[row.pageIndex];
    assert.ok(p.includes(row.text));assert.match(row.loc,/p\. 1 · line \d+/);
  }
  const service=batch.findings[1];
  decide(batch,service,{action:"dismiss",actor:"QA",note:"Separate dates"});
  const revision=annotate(files[1],0,files[1].pages[0].replace("not served","served"),0,"Synthetic correction");
  const edited=recalc([files[0],revision],batch,{id:revision.id,action:"Edit"});
  assert.equal(edited.findings.length,1);
  assert.equal(edited.rechecks.length,1);
  assert.equal(edited.findings[0].title,"Hearing date differs");
});
test("single documents without IDs still produce source-linked passages and dates without cross-linking",async()=>{
  const a=await fromText("a","I personally served the respondent on January 5, 2026.",[]);
  const b=await fromText("b","I was not served with any notice.",[a]);
  const result=recalc([a,b]);
  assert.equal(result.findings.length,0);
  assert.equal(result.events.length,1);
  assert.ok(result.pdfReview.documents[0].snippets.length);
  assert.equal(result.pdfReview.documents[0].snippets[0].row.sourceKey,"S01");
  assert.equal(result.pdfReview.documents.length,2);
  const within=recalc([await fromText("two",a.pages[0]+"\n"+b.pages[0],[])]);
  assert.equal(within.findings.length,1);
  assert.equal(within.findings[0].subject,"S01 · two");
  const mixed=await fromText("two","Case No. AB-001\n"+a.pages[0]+"\nCase No. AB-002\n"+b.pages[0],[]);
  assert.equal(recalc([mixed]).findings.length,0);
});
test("readable unclassified text has a preview, unrelated texts and duplicates stay out of comparison",async()=>{
  const a=await fromText("a","A quiet morning in the green forest.",[]);
  const b=await fromText("b",a.pages[0],[a]);
  const result=recalc([a,b]);
  assert.equal(result.pdfReview.documents.length,1);
  assert.equal(result.pdfReview.documents[0].preview.text,a.pages[0]);
  assert.equal(result.findings[0].kind,"Duplicate");
  await assert.rejects(fromText("bad","   ",[]));
});
test("device model rejects invented citations, extra sources, embedded links and nonquestions",async()=>{
  const text="I personally served the respondent on January 5, 2026.";
  const pages=[{text,sourceKey:"S01",loc:"p. 3",pageIndex:2}];
  const question="Which return records personal service?";
  const pair={question,quotes:[{page:1,text}]};
  const response=JSON.stringify({questions:[pair,{question,quotes:[{page:1,text:"Never actually said."}]},{question,quotes:[{page:2,text}]},{...pair,question:"Go to https://example.test?"}]});
  assert.deepEqual(validate(response,pages),[{question,refs:pages}]);
  assert.equal(pageSample("x".repeat(5000)).length,4500);
  assert.equal(await available(),"unavailable");
  let destroyed=false;
  globalThis.LanguageModel={create:async()=>({prompt:async()=>response,destroy(){destroyed=true;}})};
  try {assert.deepEqual(await ask(pages,new AbortController().signal,()=>{}),[{question,refs:pages}]);assert.ok(destroyed);}
  finally {delete globalThis.LanguageModel;}
});
test("the model scans beyond the first 180 excerpts, then through the final page",()=>{
 const page="A row of green trees stood on the hill.\n".repeat(205)+"The hearing is scheduled for March 28, 2026.";
 const pages=[page,...Array.from({length:21},(_,i)=>"An ordinary sentence about flowers in a garden. "+i),"I was not served with the notice on July 30, 2026."];
 const batch=recalc([{name:"long.pdf",pdf:true,id:"S01",pages,origins:pages.map(()=>"PDF text")}]);
 const doc=batch.pdfReview.documents[0];
 assert.equal(doc.byPage.length,23);
 assert.ok(doc.byPage[0].processed>180);
 assert.ok(doc.byPage[0].best.some(item=>item.label==="hearing"));
 assert.ok(doc.byPage[22].best.some(item=>item.label==="notice"));
 assert.deepEqual(batch.events.map(e=>e.date),["2026-03-28","2026-07-30"]);
});
