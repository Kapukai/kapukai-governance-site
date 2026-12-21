// All statements remain attributed to a source. Topic scores select excerpts,
// never the truth of the statements. No text leaves the browser.
import { classify } from "./matrix-model.js";
export const topics = {
  notice: ["Notice or service", "Compare who received which document, when and by what method. Look for the return or receipt."],
  hearing: ["Hearing or appearance", "Check the scheduled date against later notices, the calendar and any record of attendance."],
  decision: ["Decision or order", "Compare the wording with the signed order, its entry date and any later amendment."],
  correction: ["Dispute or correction", "Find the original entry and confirm who received the revision."],
  payment: ["Payment", "Match the amount, period and recipient against a separate payment record."],
  filing: ["Filing or entry", "Compare the filed copy and its timestamp with the docket entry."],
  other: ["Text preview", "Read the full page and check the original. The model did not identify a clear topic here."],
};
const threshold = 0.62;
const rules = [
  ["notice","Service is described differently",
    /\b(?:personally served|served (?:the|a|an|upon)|(?:was|were|has been) (?:personally |duly )?served)\b/i,
    /\b(?:(?:not|never) (?:been |personally |properly |duly )?served|service (?:was |is )?(?:not (?:completed|made|effected)|unsuccessful)|unable to serve|did not serve|failed to serve)\b/i],
  ["notice","Check whether notice reached the recipient",
    /\b(?:received (?:(?:the|a|written|this) ){0,3}(?:notice|summons)|notice (?:was |is )?received)\b/i,
    /\b(?:(?:did not|never|didn't) receive(?:d)? (?:(?:any|a|the|written|this) ){0,3}(?:notice|summons)|received no notice|no notice (?:was )?received|notice (?:was )?(?:not|never) received)\b/i],
  ["hearing","Check the attendance record",
    /\b(?:appeared (?:at|for|before|in)|(?:was|were) present (?:at|for)|attended the hearing)\b/i,
    /\b(?:failed to appear|did not appear|didn't appear|was absent|did not attend|was not present|failure to appear)\b/i],
  ["decision","Compare the rulings",
    /\b(?:motion|petition|application|request)\b.{0,64}\b(?:granted|approved)\b|\b(?:granted|approved) the (?:motion|petition|request|application)\b/i,
    /\b(?:motion|petition|application|request)\b.{0,64}\b(?:denied|rejected)\b|\b(?:denied|rejected) the (?:motion|petition|request|application)\b/i],
  ["filing","Check whether the filing was recorded",
    /\b(?:was filed|accepted for filing|entered on the docket|clerk filed|filed with the court)\b/i,
    /\b(?:not filed|never filed|rejected for filing|refused to file|not (?:entered|recorded) on the docket)\b/i],
];
function* excerpts(page) {
  // Keep a literal substring, including original line breaks. Compact only the
  // string supplied to the classifier. Cap long unpunctuated OCR fragments.
  const parts = /[^\n]{1,640}?(?:[.!?]+(?=\s|$)|(?=\n|$))|[^\n]{1,640}/g;
  let line = 1, before = 0, pending = null;
  const breaks = s => (s.match(/\n/g)||[]).length;
  for (const m of page.matchAll(parts)) {
    line += breaks(page.slice(before,m.index));
    before = m.index;
    const trimmed = m[0].trim();
    if (!trimmed) continue;
    const start = m.index+m[0].indexOf(trimmed);
    if (pending && !/[.!?]$/.test(pending.text) && trimmed.length>1 &&
       !/^(?:case|claim|docket|account|reference|matter|file)\s+(?:no|id|#)/i.test(pending.text) &&
       (pending.text.length>=34 || /^[a-z]/.test(trimmed)) &&
       start+trimmed.length-pending.start<=640 && line-pending.line<=5) {
      pending.text=page.slice(pending.start,start+trimmed.length);
    } else {
      if (pending) yield pending;
      pending = {text:trimmed,line,start};
    }
  }
  if (pending) yield pending;
}
export function reviewPDFs(files) {
  const documents=[], leads=[], matches=new Map();
  const record = (scope, index, side, row) => {
    if (!matches.has(scope)) matches.set(scope,new Map());
    const groups=matches.get(scope);
    if (!groups.has(index)) groups.set(index,[[],[]]);
    const bucket=groups.get(index)[side];
    if (bucket.length<10) bucket.push(row);
  };
  for (const f of files) {
    if (f.blocked || f.duplicate || (!f.pdf && f.kind!=="text")) continue;
    const pages=f.pages, snippets=[], best=new Map();
    let preview=null, processed=0;
    const byPage=[];
    for (const [p, page] of pages.entries()) {
      const here={processed:0,best:[]},pageBest=new Map();
      byPage.push(here);
      if (!page.trim()) continue;
      for (const {text,line} of excerpts(page)) {
        if (!/[a-zA-Z]{2}/.test(text) || text.length<6) continue;

        const clean=text.replace(/\s+/g," ");
        const row={sourceKey:f.id,file:f.name,pageIndex:p,origin:f.origins?.[p],loc:(f.locations?.[p] || "p. "+(p+1))+" · line "+line,text};
        if (!preview || (preview.text.length<35 && clean.length>=35)) preview=row;
        const prediction=classify(clean);
        processed++;here.processed++;
        const label=prediction.score>=threshold ? prediction.label : "other";
        if (label!=="other" && Object.hasOwn(topics,label)) {
          const item={label,score:prediction.score,row};
          if (!pageBest.has(label)||pageBest.get(label).score<item.score) pageBest.set(label,item);
          if (!best.has(label) || best.get(label).score<item.score) best.set(label,item);
        }
        // Keep unlinked records isolated even when subject words look alike.
        if (!f.linked && /multiple/i.test(f.scope||"")) continue;
        const scope=f.linked ? f.scope : f;
        for (const [index,[kind,,positive,negative]] of rules.entries()) {
          const minus=negative.test(clean), plus=positive.test(clean);
          if (minus===plus) continue;
          if (plus && /\b(?:not|never|no|unable|without|if|unless|may|should|must)\b/i.test(clean)) continue;
          record(scope,index,minus?1:0,{...row,topicMatch:label===kind});
        }
      }
      here.best=[...pageBest.values()];
    }
    for(const item of best.values()) snippets.push(item);
    snippets.sort((a,b)=>b.score-a.score);
    if (!snippets.length && !preview) {
      const p=pages.findIndex(s=>s.trim());
      if(p>=0) preview={sourceKey:f.id,file:f.name,pageIndex:p,origin:f.origins?.[p],loc:f.locations?.[p] || "p. "+(p+1),text:pages[p].trim().slice(0,380)};
    }
    documents.push({id:f.id,processed,byPage,snippets,preview,read:pages.filter(x=>x.trim()).length});
  }
  for(const [scope, groups] of matches) for (const [index,[a,b]] of groups) {
    if (!a.length || !b.length) continue;
    const [label,title]=rules[index];
    const rows=[a[0],b.find(row=>row.sourceKey!==a[0].sourceKey)||b[0]];
    const subject=typeof scope==="string"?scope:scope.name;
    leads.push({kind:"Review",subject,title,rows,
      why:"These statements may describe different people, events or versions. Check whether they refer to the same one.",
      next:topics[label][1]});
  }
  return {documents,leads};
}
