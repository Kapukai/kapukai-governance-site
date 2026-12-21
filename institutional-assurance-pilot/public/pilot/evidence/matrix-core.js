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
// Use full dates only, independent of the browser locale.
const months = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const month = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";
const day = "(\\d{1,2})(?:st|nd|rd|th)?";
const year = "((?:19|20)\\d\\d)";
const datePattern = new RegExp(
  "\\b(?:" + [
    year + "-(\\d\\d)-(\\d\\d)",
    "(\\d{1,2})\\s*([/-])\\s*(\\d{1,2})\\s*\\5\\s*" + year,
    month + "\\s+" + day + "(?:\\s*,\\s*|\\s+)" + year,
    day + "\\s+(?:day\\s+of\\s+)?" + month + "(?:\\s*,\\s*|\\s+)" + year,
  ].join("|") + ")\\b", "gi"
);
function* dates(text) {
  for (const m of text.matchAll(datePattern)) {
    const yr = m[1] || m[7] || m[10] || m[13];
    const mon = m[2] || m[4] ||
      months.indexOf((m[8] || m[12]).slice(0, 3).toLowerCase()) + 1;
    const d = m[3] || m[6] || m[9] || m[11];
    const date = [yr, String(mon).padStart(2,"0"), d.padStart(2,"0")].join("-");
    const dt = new Date(date + "T00:00:00Z");
    const valid = !isNaN(+dt) && dt.toISOString().slice(0, 10) === date;
    const dateBasis = m[4] ? "U.S. month/day/year" : "";
    yield {date, dateText:m[0], dateBasis, valid, index:m.index};
  }
}
// Keep namespaces, district prefixes, case suffixes and punctuation distinct.
// Treat bare "No." as a case caption only for recognizable court number forms.
const key = /\b(case|claim|incident|account|reference|matter|ticket|file|docket)\b\s*(?:(?:id|number|no\.?)\s*[:#=]\s*|(?:id|number|no\.?)\s+|no\.(?=\d)|[:#=]\s*)([a-z0-9]+(?:[._/:-][a-z0-9]+)*)(?![\w/:-])/gi;
const caption = /^\s*\(?\s*no\.\s*((?:\d{1,2}:)?\d{2,4}-?[a-z]{2,6}-?\d{2,10}(?:-[a-z0-9]+)*|[a-z]{2,6}-\d{2,4}-\d{1,10}(?:-[a-z0-9]+)*)(?![\w.\/:-])/i;
function* identifiers(text) {
  const normalized = text
    .replace(/[‐‑‒–—−]/g, "-")
    .replace(/(\d)\s*:\s*(?=\d{2,4}-[a-z])/gi, "$1:")
    .replace(/([a-z0-9])\s*-\s*(?=[a-z0-9])/gi,"$1-");
  for (const m of normalized.matchAll(key)) {
    const id = m[2];
    if (id.length > 60 || /^(?:unknown|none|pending|n\/a|tbd|unassigned|not|no|number|longer|further|id|sealed|redacted)$/i.test(id)) continue;
    const rest = normalized.slice(m.index + m[0].length, m.index + m[0].length + 90);
    // Reject a party name, e.g. “Case: Jones v. Smith”, as an identifier.
    if (!/\d/.test(id) && (/^\s+\w/.test(rest) || id !== id.toUpperCase())) continue;
    const prefix = m[1].toLowerCase() + " ";
    yield prefix + id.toUpperCase();
    const other = rest.match(/^\s*(?:and|&|,)\s+((?=[\w:-]*\d)[a-z0-9:-]{4,60})\b/i);
    if (other && /[a-z:-]/i.test(other[1])) yield prefix + other[1].toUpperCase();
  }
  const bare = normalized.match(caption);
  if (bare) yield "case " + bare[1].toUpperCase();
}
const field =
  /\b(effective date|date of birth|incident date|event date|service date|notice date|filing date|payment date|approved amount|amount due|payment amount|total due|recipient id|reference number|decision date|order date|hearing date|date of (?:hearing|service|filing|order|notice|payment))\b\s*(?:[:=]\s*|(?:is|was|of)\s+|(?=\$|\d))/gi;
const phrases = [
  ["hearing date", /\bhearing\s+(?:(?:is|was|has been)\s+)?(?:set|scheduled|rescheduled)\s+(?:on|for)\s+/gi],
  ["service date", /\b(?:service\s+(?:was\s+)?(?:completed|made|effected)|I served (?:the )?(?:respondent|petitioner|defendant|plaintiff)|(?:respondent|petitioner|defendant|plaintiff) was served)\s+on\s+/gi],
  ["order date", /\border\s+(?:(?:was|is)\s+)?dated\s+/gi],
  ["approved amount", /\b(?:amount approved|approved (?:a )?payment of|approved (?:the )?amount of)(?:\s*[:=]\s*|\s+(?:(?:was|is)\s+)?)/gi],
];
function* fieldsIn(text) {
  for (const [name,pattern] of [[null,field], ...phrases]) {
    for (const m of text.matchAll(pattern)) {
      if (/\b(?:no|not|proposed|requested|possible|tentative|if|whether|would|may)\s+(?:the\s+)?$/i.test(text.slice(Math.max(0,m.index-24),m.index))) continue;
      const type = name || m[1].toLowerCase().replace(/^date of (?!birth)(\w+)$/, "$1 date");
      const pos = m.index + m[0].length;
      const value = text.slice(pos,pos+128).split(/[;|]/,1)[0].trim();
      if (type.includes("date")) {
        const d = dates(value).next().value;
        if (d?.valid && d.index===0) yield [type, d.date];
      } else if (/amount|due/.test(type)) {
        const n = value.match(/^(?:USD\s*|\$\s*)?([+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)(?=\s|[.,](?:\s|$)|$)/i);
        if (n && !/\b(EUR|GBP|CAD|AUD)\b/i.test(value)) {
          const dollars = n[1].replaceAll(",", "");
          if (dollars.length <= 15) yield [type, String(Number(dollars))];
        }
      } else if (/^[\w./-]+[.]?$/.test(value)) {
        yield [type, value.replace(/\.$/,"").toUpperCase()];
      }
    }
  }
}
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
    const ids = new Set();
    for (const r of rows) {
      for (const id of identifiers(r.text)) ids.add(id);
      if (ids.size > 1) break;
    }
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
      const seenDates = new Set();
      for (const {date, dateBasis, dateText, valid} of dates(r.text)) {
        if (seenDates.has(date)) continue;
        seenDates.add(date);
        if (events.length + findings.length > 5000) throw Error("Split batch");
        if (valid) events.push({ ...r, date, dateBasis, dateText, scope: file.scope });
        else
          add(
            "Date",
            file.name,
            "Calendar date needs review",
            dateText + (dateBasis ? " is invalid in U.S. month/day/year format." : " is not a valid calendar date."),
            "Check the original date, format and transcription.",
            [r],
          );
      }
    }
  }
  for (const [subject, rows] of groups) {
    if (typeof subject !== "string") continue;
    const fields = new Map();
    for (const r of rows)
      for (const [type, v] of fieldsIn(r.text)) {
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
          values.size + " distinct values appear for this field.",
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
