// Eagle Eyes · Document measurements 01. No imports, writes or transmitted text.
// There are two different measurement populations. Never pool their counts.
//
// 1. Simulated documents. Each captured report contributes a synthetic packet
//    of pages, body characters and distinct checkable assertions. At most one
//    contradiction flag per checked assertion. Each flag is provisionally
//    confirmed, dismissed or pending by simulated adjudication. Neither
//    service validity nor the case's payment/outcome is used for adjudication.
// 2. Local matrix. Only extraction coverage and groups of candidate conflicts
//    are observable. The matrix has no assertion inventory or ground truth.
//    Its rates use flags (including explained flags) rather than confirmations.

const blank = () => ({
  pages: 0,
  chars: 0,
  claims: 0,
  checked: 0,
  flags: 0,
  confirmed: 0,
  dismissed: 0,
  pending: 0,
});
const fields = Object.keys(blank());
const ratio = (a, b) => (b > 0 ? a / b : null);

// Policy for pre-segmented body text. Count Unicode code points after NFC,
// excluding whitespace, control and format code points. Keep punctuation,
// numbers, and letter case. Mirrors this policy page by page when full PDF
// text is the only source. Headers and footers cannot be reliably segmented.
// This is neither a glyph count nor a language-independent content measure.
export function countBody(text) {
  if (typeof text !== "string") throw new TypeError("Expected a text string");
  const clean = text
    .normalize("NFC")
    .replace(/[\p{White_Space}\p{Cc}\p{Cf}]/gu, "");
  let n = 0;
  for (const _ of clean) n++;
  return n;
}

// Deterministic illustrative stream, separate from EE-SIM-01's event generator.
// Independent draws by trace keep exposure stable under filtering and ordering.
export function quality(row) {
  if (!/^EE-[0-9]{5}$/.test(row?.id ?? ""))
    throw new TypeError("Expected an EE-SIM-01 trace");
  const d = blank();
  if (row.capture == null) return d;
  let x = Number(row.id.slice(3)) ^ 0x514c3031;
  const draw = () => {
    x = (x + 0x6d2b79f5) | 0;
    let n = Math.imul(x ^ (x >>> 15), 1 | x);
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
  d.pages = 1 + Math.floor(draw() * 12);
  d.chars = d.pages * (480 + Math.floor(draw() * 1720));
  d.claims = Math.max(1, Math.floor(d.chars / (100 + draw() * 360)));
  // Use a packet-specific sampling fraction to demonstrate uneven coverage.
  const checkedProbability = 0.4 + 0.6 * draw();
  for (let i = 0; i < d.claims; i++) {
    if (draw() >= checkedProbability) continue;
    d.checked++;
    if (draw() >= 0.085) continue;
    d.flags++;
    const result = draw();
    if (result < 0.55) d.confirmed++;
    else if (result < 0.8) d.dismissed++;
    else d.pending++;
  }
  return d;
}

// Always pool raw counts first. Coverage is the inspected share of claims.
// Precision is the confirmation share of resolved flags, dependent on the
// verification sample. Neither measure estimates missed flags or recall.
export function density(rows) {
  const total = blank();
  let included = 0,
    skipped = 0;
  const seen = new Set();
  for (const row of rows) {
    if (seen.has(row.id)) {
      skipped++;
      continue;
    }
    const d = quality(row);
    seen.add(row.id);
    if (!d.pages) {
      skipped++;
      continue;
    }
    included++;
    for (const k of fields) total[k] += d[k];
  }
  const { chars, pages, claims, checked, flags, confirmed, dismissed } = total;
  return {
    ...total,
    included,
    skipped,
    per100: ratio(100 * confirmed, chars),
    perPage: ratio(confirmed, pages),
    perClaim: ratio(100 * confirmed, checked),
    flagPer100: ratio(100 * flags, chars),
    flagPerPage: ratio(flags, pages),
    flagPerClaim: ratio(100 * flags, checked),
    coverage: ratio(checked, claims),
    precision: ratio(confirmed, confirmed + dismissed),
  };
}

// Per current matrix session. A linked scope qualifies only if it contains
// >=2 distinct fully native-text PDFs and no linked alternative media, OCR,
// skipped pages or reviewer copies. First identical file wins. Report the
// excluded file count alongside results, without exporting any source IDs.
// Claims, causation and legal merit remain outside these extraction metrics.
export function matrixQuality(state) {
  const files = state?.files ?? [];
  const scopes = new Map();
  const hashes = new Set();
  for (const f of files) {
    if (f.duplicate || (f.hash && hashes.has(f.hash))) continue;
    if (f.hash) hashes.add(f.hash);
    if (!f.linked || !f.scope) continue;
    if (!scopes.has(f.scope))
      scopes.set(f.scope, {
        ids: new Set(),
        pages: 0,
        chars: 0,
        invalid: false,
      });
    const scope = scopes.get(f.scope);
    if (
      f.blocked ||
      f.kind !== "pdf" ||
      !f.id ||
      !f.hash ||
      scope.ids.has(f.id) ||
      !f.pages?.length ||
      f.origins?.length !== f.pages.length ||
      f.origins.some((origin) => origin !== "PDF text")
    ) {
      scope.invalid = true;
      continue;
    }
    scope.ids.add(f.id);
    for (const page of f.pages) {
      const length = typeof page === "string" ? countBody(page) : 0;
      if (!length) scope.invalid = true;
      scope.pages++;
      scope.chars += length;
    }
  }

  let pages = 0,
    chars = 0,
    included = 0;
  for (const [subject, scope] of scopes) {
    if (scope.invalid || scope.ids.size < 2) {
      scopes.delete(subject);
      continue;
    }
    pages += scope.pages;
    chars += scope.chars;
    included += scope.ids.size;
  }
  const seen = new Set(),
    reviews = new Set();
  for (const f of state?.findings ?? []) {
    if (f.kind !== "Conflict" || !f.title) continue;
    const scope = scopes.get(f.subject);
    if (
      !scope ||
      !f.rows?.length ||
      !f.rows.every((r) => scope.ids.has(r.sourceKey))
    )
      continue;
    if (new Set(f.rows.map((r) => r.sourceKey)).size < 2) continue;
    const key = JSON.stringify([f.subject, f.title]);
    seen.add(key);
    if (f.review?.action) reviews.add(key);
  }
  const flags = seen.size;
  return {
    chars,
    pages,
    flags,
    per100: ratio(100 * flags, chars),
    perPage: ratio(flags, pages),
    skipped: files.length - included,
    reviewed: reviews.size,
  };
}
