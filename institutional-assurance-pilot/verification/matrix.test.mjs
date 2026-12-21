import { analyze, sample } from "../public/pilot/evidence/matrix-core.js";
import test from "node:test";
import assert from "node:assert/strict";
const demo = () => sample.map(([name, text]) => ({ name, pages: [text] }));
test("two conflicts, a hold and a handoff with exact sources", () => {
  const { events, findings: f } = analyze(demo());
  assert.deepEqual(
    f.map((x) => x.kind),
    ["Conflict", "Conflict", "Outcome", "Handoff"],
  );
  assert.equal(f[0].rows[1].loc, "line 3");
  assert.equal(events.at(-1).date, "2026-03-10");
  assert.ok(f.every((x) => x.subject === "case DEMO-42"));
});
test("different cases, missing IDs and normalized values do not conflict", () => {
  const files = demo();
  assert.equal(analyze([files[0], files[3]]).findings.length, 0);
  for (const id of ["", "Case ID: A\nCase ID: B\n", "Case ID: DEMO-42\n"])
    assert.equal(
      analyze([
        files[0],
        {
          name: "other",
          pages: [
            id +
              "Approved amount: " +
              (id === "Case ID: DEMO-42\n" ? "850" : "980"),
          ],
        },
      ]).findings.length,
      0,
    );
});
test("duplicates, skipped files and impossible dates", () => {
  let x = analyze([
    { name: "scan" },
    { name: "a", hash: "x", pages: ["2026-02-30"] },
    { name: "b", hash: "x", pages: ["2026-02-30"] },
  ]);
  assert.deepEqual(
    x.findings.map((f) => f.kind),
    ["Date", "Duplicate"],
  );
  assert.equal(x.events.length, 0);
});
test("observed acknowledgment removes pending flag", () => {
  let f = demo()[2];
  f.pages[0] = f.pages[0].replace("pending", "received");
  assert.equal(analyze([f]).findings.length, 0);
});
test("recognizes a spaced case number across text and a PDF page", () => {
  const f = analyze([
    { name: "a", pages: ["Case no. 12A\nOrder date: 2026-11-11"] },
    { name: "b", pdf: true, pages: ["", "Case #12A\nOrder date: 2026-12-01"] },
  ]).findings;
  assert.equal(f.length, 1);
  assert.equal(f[0].rows[1].loc, "p. 2 · line 2");
});
