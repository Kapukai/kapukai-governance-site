import { reviewPDFs } from "./matrix-review.js";
import { analyze } from "./matrix-core.js";
export const limits = {
  files: 30,
  bytes: 40 * 1024 ** 2,
  characters: 2000000,
  pages: 160,
  scans: 160,
};
export function preflight(existing, incoming) {
  if (
    existing.length + incoming.length > limits.files ||
    [...existing, ...incoming].reduce((n, f) => n + f.size, 0) > limits.bytes
  )
    throw Error(
      "Use up to 30 files and 40 MiB total. Your previous results are unchanged.",
    );
}
export function stamp(seconds) {
  return (
    Math.floor(seconds / 60) +
    ":" +
    String(Math.floor(seconds % 60)).padStart(2, "0")
  );
}
export function annotate(file, page, text, seconds, reason) {
  if (
    !file.pages ||
    file.duplicate ||
    file.blocked ||
    !Number.isInteger(page) ||
    page < 0 ||
    (page >= file.pages.length &&
      !(file.kind === "audio" && page === file.pages.length))
  )
    throw Error("Choose an original, readable source.");
  if (!text.trim() || !reason.trim())
    throw Error("Enter the text you checked and a short reason.");
  if (text.length > 60000 || text.split("\n").length > 15000)
    throw Error("Use a shorter excerpt.");
  const audio = file.kind === "audio";
  if (
    audio &&
    (!Number.isFinite(seconds) ||
      seconds < 0 ||
      !Number.isFinite(file.duration) ||
      seconds >= file.duration)
  )
    throw Error("Use a time within the recording.");
  const f = {
    ...file,
    pages: [...file.pages],
    origins: [...file.origins],
    locations: [...file.locations],
    times: [...(file.times || [])],
    revision: (file.revision || 0) + 1,
  };
  if (audio) {
    f.times[page] = seconds;
    f.locations[page] = stamp(seconds);
  }
  f.pages[page] = text.trim();
  f.origins[page] = audio ? "Entered excerpt" : "Reviewer copy";
  return f;
}
const fingerprint = (f) =>
  JSON.stringify([
    f.subject,
    f.kind,
    f.title,
    f.rows
      .filter((r) => !r.additionalReceipt)
      .map((r) => [r.sourceKey, r.loc, r.text, r.origin]),
  ]);
export function recalc(sources, previous, change) {
  const files = sources.map((f) => ({ ...f }));
  if (
    files.reduce(
      (n, f) => n + (f.pages || []).reduce((n, x) => n + x.length, 0),
      0,
    ) > limits.characters
  )
    throw Error("Text limit exceeded. Split this batch.");
  const { findings, events } = analyze(files);
  let pdfReview;
  try {
    pdfReview = reviewPDFs(files);
    findings.push(...pdfReview.leads);
  } catch {
    pdfReview = { unavailable: true, documents: [], leads: [] };
  }
  const history = [...(previous?.history || [])];
  const rechecks = [...(previous?.rechecks || [])];
  const keyMap = new Map(
    (previous?.findings || [])
      .filter((f) => f.review)
      .map((f) => [fingerprint(f), f]),
  );
  for (const f of findings) {
    const prior = keyMap.get(fingerprint(f));
    if (!prior) continue;
    if (
      change?.id &&
      (change.id === prior.review.proof ||
        f.rows.some((r) => r.sourceKey === change.id))
    )
      continue;
    f.review = prior.review;
    keyMap.delete(fingerprint(f));
  }
  const at = new Date().toISOString();
  if (change) history.push({ ...change, at });
  for (const f of keyMap.values()) {
    const item = {
      at,
      action: "Recheck needed after source change",
      title: f.title,
      subject: f.subject,
      owner: f.review.owner,
      due: f.review.due,
      note:
        "Review the current sources again. Prior status was " +
        names[f.review.action] +
        ".",
    };
    history.push(item);
    rechecks.push(item);
  }
  return { files, findings, events, history, rechecks, pdfReview };
}
export const names = {
  open: "Assigned",
  uncertain: "Need more evidence",
  dismiss: "Explained",
  ack: "Acknowledged",
  fix: "Correction reported",
  verified: "Outcome checked",
  reopen: "Reopened",
};
export const next = {
  new: ["open", "uncertain", "dismiss"],
  open: ["ack", "uncertain", "dismiss"],
  uncertain: ["open", "dismiss"],
  ack: ["fix", "uncertain", "dismiss"],
  fix: ["verified", "uncertain", "dismiss"],
  dismiss: ["reopen"],
  verified: ["reopen"],
  reopen: ["open", "uncertain", "dismiss"],
};
export function proofs(batch, finding) {
  return batch.files.filter(
    (f) =>
      (finding.kind !== "Outcome" ||
        finding.rows.some(
          (r) => r.sourceKey === f.id && r.additionalReceipt,
        )) &&
      f.linked &&
      f.scope === finding.subject &&
      !f.duplicate &&
      !f.blocked &&
      !f.pages.some((p) => !p.trim()) &&
      !finding.rows.some((r) => r.sourceKey === f.id && !r.additionalReceipt) &&
      !!f.hash,
  );
}
export function isDue(f, today) {
  const r = f.review;
  return !!(
    r?.due &&
    !["verified", "dismiss"].includes(r.action) &&
    r.due < today
  );
}
export function decide(batch, f, input) {
  const { action, actor, note, owner, due, proof, confirm, location } = input;
  if (
    !batch.findings.includes(f) ||
    !next[f.review?.action || "new"].includes(action)
  )
    throw Error("Review the current step first.");
  if (!actor?.trim() || !note?.trim())
    throw Error("Add reviewer initials and your reason or observation.");
  const assigned = ["open", "uncertain"].includes(action);
  if (
    assigned &&
    (!owner?.trim() ||
      !/^\d{4}-\d\d-\d\d$/.test(due) ||
      Number.isNaN(Date.parse(due)) ||
      new Date(due).toISOString().slice(0, 10) !== due)
  )
    throw Error("Assign a follow-up owner and a valid check date.");
  const state = {
    action,
    actor: actor.trim(),
    note: note.trim(),
    at: new Date().toISOString(),
  };
  if (assigned) {
    state.owner = owner.trim();
    state.due = due;
  } else if (!["reopen", "dismiss"].includes(action)) {
    state.owner = f.review?.owner;
    state.due = f.review?.due;
  }
  if (action === "verified") {
    const independent = proofs(batch, f).find((x) => x.id === proof);
    if (!independent || !confirm || !location?.trim())
      throw Error(
        "Check the outcome in a separate same-case source, cite the passage or time and confirm personally.",
      );
    state.proof = proof;
    state.location = location.trim();
    state.source = independent.name;
  }
  f.review = state;
  batch.history.push({
    ...state,
    title: f.title,
    subject: f.subject,
    refs: f.rows.map((r) => r.sourceKey + " · " + r.loc).slice(0, 12),
  });
  return state;
}

export function clearRecheck(state, item, actor, note) {
  const i = state.rechecks.indexOf(item);
  if (i < 0 || !actor.trim() || !note.trim())
    throw Error("Record who checked the change and how it was reconciled.");
  state.rechecks.splice(i, 1);
  state.history.push({
    ...item,
    action: "Source change reviewed",
    at: new Date().toISOString(),
    actor: actor.trim(),
    note: note.trim(),
  });
}
