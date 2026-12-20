// Deterministic review leads, never a decision about an individual.
export const sample = [
  [
    "01 · Correction notice.txt",
    "Case ID: DEMO-42\n2026-03-01 | Status corrected to active.\nEffective date: 2026-03-01\nApproved amount: $850.00",
  ],
  [
    "02 · Payment ledger.txt",
    "Case ID: DEMO-42\n2026-03-09 | Payment still on hold.\nEffective date: 2026-03-08\nApproved amount: $580.00",
  ],
  [
    "03 · Transfer log.txt",
    "Case ID: DEMO-42\n2026-03-10 | Request sent to payment office.\nAcknowledgment: pending",
  ],
  [
    "04 · Separate account.txt",
    "Case ID: DEMO-18\n2026-03-01 | Payment received.\nApproved amount: $450.00",
  ],
];
const date = /\b(?:19|20)\d\d-\d\d-\d\d\b/g;
function valid(d) {
  const dt = new Date(d + "T00:00:00Z");
  return !isNaN(+dt) && dt.toISOString().slice(0, 10) === d;
}
const key =
  /\b(?:case|claim|incident|account|reference|matter|ticket|file|docket)\b(?:\s*(?:id|number|no\.?)\s*[:#=]?\s+|\s*(?:id|number|no\.?)?\s*[:#=]\s*)([a-z0-9][a-z0-9._/-]{0,58})/gi;
const field =
  /\b(effective date|date of birth|incident date|event date|service date|notice date|filing date|payment date|approved amount|amount due|payment amount|total due|recipient id|reference number|decision date|order date)\s*[:=]\s*([^;|\n]+)/gi;
const canonical = (type, value) => {
  if (type.includes("date") || type === "date of birth")
    return value.match(date)?.filter(valid)[0];
  if (/amount|due/.test(type)) {
    const n = value
      .trim()
      .match(
        /^(?:USD\s*|\$\s*)?([+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)(?=\s|$)/i,
      );
    if (n && !/\b(EUR|GBP|CAD|AUD)\b/i.test(value))
      return String(Number(n[1].replaceAll(",", "")));
  } else return value.trim().toUpperCase();
};
export function analyze(files) {
  const findings = [],
    events = [],
    groups = new Map(),
    seen = new Map();
  function add(kind, subject, title, why, next, rows) {
    if (findings.length >= 5000) throw Error("Split batch");
    findings.push({
      kind,
      subject,
      title,
      why,
      next,
      rows: [...new Set(rows)],
    });
  }
  for (const file of files) {
    file.duplicate = false;
    file.scope = "";
    file.linked = false;
    if (!file.pages?.length) continue;
    if (file.hash && seen.has(file.hash)) {
      const original = seen.get(file.hash);
      add(
        "Duplicate",
        "Batch",
        "Identical files",
        "Both copies have the same SHA-256 fingerprint.",
        "Count this source once. Preserve both originals.",
        [original, file].map((f) => ({
          file: f.name,
          sourceKey: f.id,
          loc: "Entire file",
          text: f.hash,
        })),
      );
      file.duplicate = true;
      continue;
    }
    if (file.hash) seen.set(file.hash, file);
    const rows = file.pages.flatMap((page, p) =>
      page
        .split(/\r?\n/)
        .map((text, i) => ({
          file: file.name,
          sourceKey: file.id,
          pageIndex: p,
          origin: file.origins?.[p],
          loc: file.locations?.[p]
            ? file.locations[p] + " · line " + (i + 1)
            : (file.pdf ? "p. " + (p + 1) + " · " : "") + "line " + (i + 1),
          text: text.trim(),
        }))
        .filter((r) => r.text),
    );
    if (rows.length > 30000) throw Error("Split batch");
    const ids = new Set(
      rows.flatMap((r) =>
        [...r.text.matchAll(key)].map(
          (m) =>
            m[0].match(/^\w+/)[0].toLowerCase() +
            " " +
            m[1].replace(/\.$/, "").toUpperCase(),
        ),
      ),
    );
    file.scope =
      ids.size === 1
        ? [...ids][0]
        : ids.size
          ? "Multiple IDs · review separately"
          : "No shared ID found";
    file.linked = ids.size === 1;
    const group = file.linked ? file.scope : Symbol();
    if (!groups.has(group)) groups.set(group, []);
    for (const r of rows) groups.get(group).push(r);
    for (const r of rows) {
      for (const d of new Set(r.text.match(date) || [])) {
        if (events.length + findings.length > 5000) throw Error("Split batch");
        if (valid(d)) events.push({ ...r, date: d, scope: file.scope });
        else
          add(
            "Date",
            file.name,
            "Calendar date needs review",
            d + " is not a valid calendar date.",
            "Check the original date and transcription.",
            [r],
          );
      }
    }
  }
  for (const [subject, rows] of groups) {
    if (typeof subject !== "string") continue;
    const fields = new Map();
    for (const r of rows)
      for (const m of r.text.matchAll(field)) {
        const type = m[1].toLowerCase(),
          v = canonical(type, m[2]);
        if (!v) continue;
        if (!fields.has(type)) fields.set(type, new Map());
        const values = fields.get(type);
        if (!values.has(v)) values.set(v, []);
        values.get(v).push(r);
      }
    for (const [type, values] of fields)
      if (values.size > 1) {
        const references = [...values.values()].flat();
        if (new Set(references.map((r) => r.file)).size < 2) continue;
        add(
          "Conflict",
          subject,
          type[0].toUpperCase() + type.slice(1) + " differs",
          values.size + " distinct values appear for the same label.",
          "Check whether these refer to the same event and whether a later record supersedes an earlier one.",
          references,
        );
      }
    const pick = (re) => rows.filter((r) => re.test(r.text));
    const corrected = pick(
      /\b(?:status|record|classification|entry) (?:has been |was |is )?corrected\b|\bcorrection (?:was )?confirmed\b/i,
    );
    const held = pick(
      /\b(?:payment|benefits?) (?:is |are |was |remains? )?(?:still )?(?:on hold|suspended|withheld|blocked|unpaid)\b/i,
    );
    const confirmed = pick(
      /^(?:\d{4}-\d\d-\d\d\s*\|\s*)?(?:payment (?:was )?received|benefits? (?:were )?restored)[.!]?$/i,
    );
    if (corrected.length && held.length)
      add(
        "Outcome",
        subject,
        "Correction and payment hold",
        confirmed.length
          ? "Payment receipt also appears. Verify the sequence."
          : "The records mention a correction and a hold. Payment receipt is unconfirmed.",
        "Check the dates and payment period. Seek a payment trace and confirmation from the recipient.",
        [
          ...corrected,
          ...held,
          ...confirmed.map((r) => ({ ...r, additionalReceipt: true })),
        ],
      );
    const sent = pick(
      /\b(?:request|referral|correction|notice) (?:was )?(?:sent|forwarded|transferred) to\b/i,
    );
    const pending = pick(
      /\backnowledg(?:e)?ment\s*[:=]\s*(?:pending|missing|unknown|not received)/i,
    );
    const ack = pick(
      /\backnowledg(?:e)?ment\s*[:=]\s*(?:received|confirmed)\b/i,
    );
    // A receipt for a different transfer must not discharge this one.
    // An unlabelled acknowledgment is usable only for one send in that same source.
    const handoffID = (r) =>
      r.text.match(/\btransfer id\s*[:=]\s*([\w-]+)/i)?.[1]?.toUpperCase();
    const confirmedIDs = new Set(ack.map(handoffID).filter(Boolean));
    const acknowledgedFiles = new Set(
      ack.filter((a) => !handoffID(a)).map((a) => a.file),
    );
    const sendCounts = new Map();
    for (const row of sent)
      sendCounts.set(row.file, (sendCounts.get(row.file) || 0) + 1);
    const unanswered = sent.filter((r) =>
      handoffID(r)
        ? !confirmedIDs.has(handoffID(r))
        : !acknowledgedFiles.has(r.file) || sendCounts.get(r.file) !== 1,
    );
    if (unanswered.length)
      add(
        "Handoff",
        subject,
        "Receipt needs confirmation",
        "A transfer is mentioned. No matching acknowledgment was recognized.",
        "Locate a receipt from the receiving office. A missing match alone cannot establish failure.",
        [...unanswered, ...pending],
      );
  }
  return {
    findings,
    events: events.sort((a, b) => a.date.localeCompare(b.date)),
  };
}
