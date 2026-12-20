// The viewer accepts aggregate tables only. Keep APIs, session and user state outside the feed.
const keys = (v, allowed) =>
  v &&
  typeof v === "object" &&
  Object.keys(v).sort().join("|") === allowed.split(" ").sort().join("|");
const expect = (x, m) => {
  if (!x) throw Error(m);
};
const counts = (a, n) =>
  Array.isArray(a) &&
  a.length === n &&
  a.every((x) => Number.isSafeInteger(x) && x >= 0 && x <= 1e9);
const total = (a, k) => a.reduce((s, r) => s + r[k], 0);
export const locations =
  "AK AL AR AZ CA CO CT DC DE FL GA GU HI IA ID IL IN KS KY LA MA MD ME MI MN MO MS MT NC ND NE NH NJ NM NMI NV NY OH OK OR PA PR RI SC SD TN TX UT VA VI VT WA WI WV WY".split(
    " ",
  );
export const territories = ["GU", "NMI", "PR", "VI"];
export const directory =
  "https://www.uscourts.gov/data-table-report-names/judicial-business";
export function validate(d) {
  expect(
    keys(d, "years files outlines district all"),
    "Unexpected data fields",
  );
  const { years, files, outlines, district, all } = d,
    n = years.length;
  expect(
    n >= 2 &&
      n <= 40 &&
      counts(years, n) &&
      years[0] >= 1900 &&
      years.every((y, i) => y === years[0] + i && y <= 2100),
    "Reporting years",
  );
  expect(Array.isArray(all) && all.length === n, "National coverage");
  expect(keys(files, "C C2 C3"), "Source list");
  for (const [key, v] of Object.entries(files)) {
    const match = new RegExp(
      "^https://www\\.uscourts\\.gov/sites/default/files/(?:document|data_tables|[0-9]{4}-[0-9]{2})/jb_" +
        key.toLowerCase() +
        "_0930\\.([0-9]{4})\\.pdf$",
    );
    expect(
      Array.isArray(v) &&
        v.length > 0 &&
        v.every((x) => typeof x === "string" && match.test(x)),
      "Source URL",
    );
    const filed = v.map((x) => +x.match(match)[1]);
    expect(
      filed.at(-1) === years.at(-1) &&
        years.every(
          (y) => filed.includes(y) || (key === "C" && filed.includes(y + 1)),
        ),
      "Missing annual source",
    );
  }
  const courtIDs = Object.keys(district),
    codes = [...new Set(courtIDs.map((c) => c.split(",")[0]))].sort();
  expect(
    courtIDs.length === 94 &&
      codes.join() === locations.join() &&
      courtIDs.every(
        (c) =>
          /^(?:[A-Z]{2}|NMI)(?:,[NSEWMC])?$/.test(c) &&
          (!c.includes(",") || !Object.hasOwn(district, c.split(",")[0])),
      ),
    "District coverage",
  );
  expect(
    Array.isArray(outlines) &&
      outlines
        .map((o) => o.id)
        .sort()
        .join() === locations.filter((k) => !territories.includes(k)).join(),
    "Map coverage",
  );
  for (const o of outlines)
    expect(
      keys(o, "id d x y") &&
        typeof o.d === "string" &&
        /^M[0-9., MZ-]+Z$/.test(o.d) &&
        o.d.length < 70000 &&
        Number.isFinite(o.x) &&
        Number.isFinite(o.y),
      "Map geometry",
    );
  for (const r of Object.values(district))
    expect(Array.isArray(r) && r.length === n, "District years");
  // national [filed, 463, rights, SSA, US plaintiff, US defendant]
  // district [filed, 463, rights, US as party, SSA]
  for (let i = 0; i < n; i++) {
    const a = all[i],
      rows = Object.values(district).map((r) => r[i]);
    expect(
      counts(a, 6) &&
        a[0] > 0 &&
        a[4] + a[5] <= a[0] &&
        a[1] <= a[5] &&
        a[1] + a[2] + a[3] <= a[0],
      "National figures",
    );
    expect(
      rows.every(
        (r) =>
          counts(r, 5) &&
          r[3] <= r[0] &&
          r[1] + r[4] <= r[3] &&
          r[1] + r[2] + r[4] <= r[0],
      ),
      "District figures",
    );
    expect(
      [0, 1, 2].every((k) => total(rows, k) === a[k]) &&
        total(rows, 3) === a[4] + a[5] &&
        total(rows, 4) === a[3],
      "District reconciliation",
    );
  }
  return d;
}
const digest = /^[a-f0-9]{64}$/;
export function checkIndex(m) {
  expect(
    keys(m, "version published data view style") &&
      Number.isSafeInteger(m.version) &&
      m.version >= 15 &&
      /^\d{4}-\d{2}-\d{2}$/.test(m.published) &&
      [m.data, m.view, m.style].every(
        (x) => typeof x === "string" && digest.test(x),
      ),
    "Edition format",
  );
  return m;
}
export async function sha(bytes) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
// Hand over a complete checked edition in one transition. A failed check leaves the old edition mounted.
export function receiver(load) {
  let mounted,
    pending,
    busy = false,
    problem = false,
    checkedAt,
    consecutive = 0;
  return {
    get state() {
      return { mounted, pending, busy, problem, checkedAt, consecutive };
    },
    async check() {
      if (busy) return false;
      busy = true;
      try {
        const next = await load(mounted?.index, pending?.index);
        if (next !== undefined) pending = next;
        problem = false;
        consecutive = 0;
        checkedAt = Date.now();
        return true;
      } catch {
        pending = undefined;
        problem = true;
        consecutive++;
        return false;
      } finally {
        busy = false;
      }
    },
    cut(apply) {
      if (!pending || problem) return false;
      try {
        apply(pending);
        mounted = pending;
        pending = undefined;
        return true;
      } catch {
        pending = undefined;
        problem = true;
        consecutive++;
        return false;
      }
    },
  };
}
export function nextIndex(i, dir, n) {
  return (i + dir + n) % n;
}
export function canAdvance({ running, reading, hidden, ready }) {
  return running && !reading && !hidden && ready;
}
