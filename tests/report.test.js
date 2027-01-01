const test = require("node:test");
const assert = require("node:assert");
const { columns, dayAfter, dayName, scale, sum } = require("../docs/admin/report.js");

const NOTHING = { visit: 0, unique: 0, search: 0, open: 0, missing: 0, letterboxd: 0 };

test("days without visits are in the chart too", () => {
  const days = [{ day: "2026-12-29", kind: "visit", n: 4 }, { day: "2026-12-29", kind: "unique", n: 3 }, { day: "2026-12-31", kind: "visit", n: 1 }];
  assert.deepStrictEqual(columns({ from: "2026-12-29", to: "2027-01-01", days }), [
    { ...NOTHING, day: "2026-12-29", label: "Dec 29", visit: 4, unique: 3 },
    { ...NOTHING, day: "2026-12-30", label: "Dec 30" },
    { ...NOTHING, day: "2026-12-31", label: "Dec 31", visit: 1 },
    { ...NOTHING, day: "2027-01-01", label: "Jan 1" },
  ]);
});

test("every day has all the numbers", () => {
  const counted = { visit: 9, unique: 8, search: 7, open: 6, missing: 5, letterboxd: 4 };
  const days = Object.entries(counted).map(([kind, n]) => ({ day: "2026-12-29", kind, n }));
  assert.deepStrictEqual(columns({ from: "2026-12-29", to: "2026-12-29", days }), [{ day: "2026-12-29", label: "Dec 29", ...counted }]);
});

test("a long period is shown by month", () => {
  const days = [{ day: "2026-01-05", kind: "visit", n: 4 }, { day: "2026-01-31", kind: "visit", n: 2 }, { day: "2026-05-01", kind: "search", n: 7 }];
  const found = columns({ from: "2026-01-05", to: "2026-05-02", days });
  assert.deepStrictEqual(found.map((c) => c.label), ["Jan 2026", "Feb 2026", "Mar 2026", "Apr 2026", "May 2026"]);
  assert.deepStrictEqual([found[0].visit, found[1].visit, found[4].search], [6, 0, 7]);
  assert.ok(found.every((c) => c.day === undefined)); // a month can't be opened as a day
});

test("a long period can still be listed by day", () => {
  const days = [{ day: "2026-01-31", kind: "visit", n: 2 }];
  const found = columns({ from: "2026-01-05", to: "2026-05-02", days }, false);
  assert.strictEqual(found.length, 118);
  assert.deepStrictEqual(found.filter((c) => c.visit).map((c) => c.day), ["2026-01-31"]);
});

test("the day before and after go over the end of a month", () => {
  assert.strictEqual(dayAfter("2026-12-31", 1), "2027-01-01");
  assert.strictEqual(dayAfter("2027-03-01", -1), "2027-02-28");
});

test("a day has a full name", () => {
  assert.strictEqual(dayName("2026-12-31"), "Thursday, December 31, 2026");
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
