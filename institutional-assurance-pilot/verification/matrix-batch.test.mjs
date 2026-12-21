import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { collect, budget, extract } from "../public/pilot/evidence/matrix-read.js";
import {
  preflight,
  recalc,
  annotate,
  decide,
  clearRecheck,
  proofs,
  isDue,
} from "../public/pilot/evidence/matrix-session.js";
import { analyze } from "../public/pilot/evidence/matrix-core.js";
// Browser PDF.js text pass only. No simulated canvas rendering in this suite.
globalThis.DOMMatrix ??= class {};
Uint8Array.prototype.toHex ??= function () {
  return Buffer.from(this).toString("hex");
};
const read = (n) =>
  fs.readFileSync(new URL("../public/pilot/evidence/" + n, import.meta.url));
const file = (n) => new File([read(n)], n.split("/").pop());
const pdf = (n) => file("examples/" + n + ".pdf"),
  png = () => file("examples/separate.png"),
  clip = JSON.parse(read("fictional-audio.json"));
const demo = [
  pdf("notice"),
  pdf("ledger"),
  pdf("transfer"),
  png(),
  file("sample.mp3"),
];
const options = { duration: () => 29.7015, demoClip: clip };
const draft = () => collect([], demo, options).then((f) => recalc(f));
const answer = (s, f, action, extra = {}) =>
  decide(s, f, { actor: "QA", note: "Fictional check", action, ...extra });
const owner = { owner: "Desk", due: "2026-04-17" };
test("actual synthetic PDFs plus OCR blocked and timed sample transcript • same four control candidates", async () => {
  const s = await draft();
  assert.deepEqual(
    s.findings.map((f) => f.kind),
    ["Conflict", "Conflict", "Outcome", "Handoff"],
  );
  assert.equal(s.events.length, 5);
  assert.ok(s.findings.every((f) => f.subject === "case DEMO-42"));
  assert.deepEqual(s.files[3].origins, ["No text"]);
  assert.equal(s.files[4].locations[2], "0:09");
  assert.equal(s.files[4].linked, false);
  assert.ok(s.files.every((f) => f.hash.length === 64));
  assert.equal(s.findings[0].rows[0].loc, "p. 1 · line 4");
});
test("recognition disabled, malformed, unavailable or timed out returns a visible gap", async () => {
  for (const o of [
    { ocr: false, recognize: () => assert.fail("must not run") },
    { ocr: true, recognize: () => ({}) },
    {
      ocr: true,
      recognize: () => {
        throw Error("timeout");
      },
    },
  ]) {
    const f = await extract(png(), "S01", budget(), o);
    assert.equal(f.pages[0], "");
    assert.ok(f.notes.length);
  }
  const f = await extract(png(), "S01", budget(), {
    ocr: true,
    recognize: () => "Case ID: DEMO-18\nApproved amount: $450.00",
  });
  assert.equal(f.origins[0], "OCR draft");
  assert.equal(
    recalc([...(await draft()).files.slice(0, 3), f]).findings.length,
    4,
  );
});
test("untranscribed audio is never silently linked, edits cite seconds and do not overwrite originals", async () => {
  const f = await extract(file("sample.mp3"), "S02", budget(), {
    duration: () => 29.7,
    demoClip: { ...clip, sha256: "different" },
  });
  assert.deepEqual(f.pages, [""]);
  assert.throws(() => annotate(f, 0, "a", 30, "x"));
  const text = "Case ID: DEMO-42\nApproved amount: $600.00";
  const a = annotate(f, 0, text, 6.1, "Listened"),
    b = annotate(a, 1, "2026-03-03", 13, "Listened");
  const s = recalc([(await draft()).files[0], b]);
  assert.equal(f.pages[0], "");
  assert.equal(b.initial[0], "");
  assert.equal(b.original, f.original);
  assert.equal(s.findings[0].rows[1].loc, "0:06 · line 2");
  assert.equal(s.events.at(-1).loc, "0:13 · line 1");
});
test("blocked, duplicate and oversize files stay outside comparisons", async () => {
  const s = recalc(
    await collect(
      [],
      [
        demo[0],
        demo[0],
        new File(["Example content 1234567"], "bad.txt"),
        new File(["Example content 1234567"], "bad.pdf"),
      ],
      {},
    ),
  );
  assert.equal(s.files.length, 4);
  assert.equal(s.files.filter((f) => f.blocked).length, 2);
  assert.ok(s.files[1].duplicate);
  assert.equal(s.findings.length, 1);
  assert.throws(() => preflight(demo, Array(26).fill(demo[0])));
  assert.throws(() => preflight([], [{ size: 40 * 1024 ** 2 + 1 }]));
});
test("an unrelated transfer receipt cannot discharge a different same-case transfer", () => {
  const doc = (name, line) => ({ name, pages: ["Case ID: Z1\n" + line] });
  const sent = doc("a", "Request sent to office | Transfer ID: K-1");
  for (const ack of ["", " | Transfer ID: K-2", " | Transfer ID: K-1"]) {
    const f = analyze([
      sent,
      doc("b", "Acknowledgment: received" + ack),
    ]).findings;
    assert.equal(f.length, ack.endsWith("K-1") ? 0 : 1);
  }
});
test("receipt needs distinct same-case original, ordered steps, location and an explicit human outcome check", async () => {
  let s = await draft(),
    f = s.findings[2];
  assert.throws(() => answer(s, f, "open"));
  answer(s, f, "open", owner);
  assert.ok(isDue(f, "2026-04-18"));
  assert.throws(() => answer(s, f, "verified"));
  answer(s, f, "ack");
  assert.equal(f.review.action, "ack");
  answer(s, f, "fix");
  s = recalc(await collect(s.files, [pdf("receipt"), pdf("receipt")], {}), s, {
    action: "Intake",
  });
  f = s.findings.find((x) => x.kind === "Outcome");
  assert.equal(f.review.action, "fix");
  assert.equal(s.rechecks.length, 0);
  for (const proof of ["S01", "S03", "S04", "S05", "S07"])
    assert.throws(() =>
      answer(s, f, "verified", { proof, location: "p. 1", confirm: true }),
    );
  assert.ok(proofs(s, f).some((p) => p.id === "S06"));
  assert.throws(() =>
    answer(s, f, "verified", {
      proof: "S06",
      location: "p. 1",
      confirm: false,
    }),
  );
  assert.throws(() =>
    answer(s, f, "verified", { proof: "S06", confirm: true }),
  );
  answer(s, f, "verified", { proof: "S06", location: "p. 1", confirm: true });
  assert.equal(isDue(f, "2026-04-18"), false);
  const edited = annotate(
    s.files[5],
    0,
    "Case ID: DEMO-42\nReceipt recanted",
    0,
    "Rechecked",
  );
  const newer = recalc(
    [...s.files.slice(0, 5), edited, ...s.files.slice(6)],
    s,
    { action: "Edit", id: "S06" },
  );
  assert.ok(!newer.findings.find((x) => x.kind === "Outcome").review);
  assert.equal(newer.rechecks.length, 1);
  assert.ok(newer.history.some((x) => x.action === "verified"));
  assert.throws(() => clearRecheck(newer, newer.rechecks[0], "QA", ""));
  clearRecheck(newer, newer.rechecks[0], "QA", "Asked for a new receipt");
  assert.equal(newer.rechecks.length, 0);
});
test("correcting a working page keeps the initial extraction and opens a recheck when a conflict disappears", async () => {
  const s = await draft(),
    f = s.files[1];
  answer(s, s.findings[1], "open", owner);
  const g = annotate(
    f,
    0,
    f.pages[0].replace("580", "850"),
    0,
    "Corrected reading",
  );
  const r = recalc(
    s.files.map((x) => (x === f ? g : x)),
    s,
    { action: "Edit", id: g.id },
  );
  assert.equal(r.findings.length, 3);
  assert.match(g.initial[0], /580/);
  assert.equal(f.hash, g.hash);
  assert.equal(r.rechecks[0].owner, owner.owner);
});
test("no persistence, executable user markup or remote upload in the matrix implementation", () => {
  for (const n of [
    "matrix.js",
    "matrix-core.js",
    "matrix-session.js",
    "matrix-read.js",
    "formats.js",
  ])
    assert.doesNotMatch(
      read(n).toString(),
      /localStorage|sessionStorage|indexedDB|sendBeacon|\.innerHTML|postMessage\(|new WebSocket|XMLHttpRequest|https?:\/\//,
    );
  assert.ok(!read("matrix.js").toString().includes("fetch("));
  assert.ok(read("index.html").toString().includes("form-action 'none'"));
});
