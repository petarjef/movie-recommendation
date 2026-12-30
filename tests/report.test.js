const test = require("node:test");
const assert = require("node:assert");
const { columns, scale, sum } = require("../docs/admin/report.js");

test("days without visits are in the chart too", () => {
  const days = [{ day: "2026-12-29", kind: "visit", n: 4 }, { day: "2026-12-29", kind: "unique", n: 3 }, { day: "2026-12-31", kind: "visit", n: 1 }];
  assert.deepStrictEqual(columns({ from: "2026-12-29", to: "2027-01-01", days }), [
    { label: "Dec 29", visit: 4, unique: 3, search: 0 },
    { label: "Dec 30", visit: 0, unique: 0, search: 0 },
    { label: "Dec 31", visit: 1, unique: 0, search: 0 },
    { label: "Jan 1", visit: 0, unique: 0, search: 0 },
  ]);
});

test("a long period is shown by month", () => {
  const days = [{ day: "2026-01-05", kind: "visit", n: 4 }, { day: "2026-01-31", kind: "visit", n: 2 }, { day: "2026-05-01", kind: "search", n: 7 }];
  const found = columns({ from: "2026-01-05", to: "2026-05-02", days });
  assert.deepStrictEqual(found.map((c) => c.label), ["Jan 2026", "Feb 2026", "Mar 2026", "Apr 2026", "May 2026"]);
  assert.deepStrictEqual([found[0].visit, found[1].visit, found[4].search], [6, 0, 7]);
});

test("the numbers next to the chart are round and cover the highest column", () => {
  assert.deepStrictEqual(scale(0), [0, 1]);
  assert.deepStrictEqual(scale(3), [0, 1, 2, 3]);
  assert.deepStrictEqual(scale(41), [0, 20, 40, 60]);
  assert.deepStrictEqual(scale(100), [0, 50, 100]);
  assert.deepStrictEqual(scale(1234), [0, 500, 1000, 1500]);
});

test("adds up one kind", () => {
  assert.strictEqual(sum([{ kind: "visit", n: 2 }, { kind: "search", n: 9 }, { kind: "visit", n: 3 }], "visit"), 5);
  assert.strictEqual(sum([], "visit"), 0);
});
