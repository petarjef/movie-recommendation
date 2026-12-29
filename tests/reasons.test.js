const test = require("node:test");
const assert = require("node:assert");
const { reasons } = require("../docs/reasons.js");

const movie = (m) => ({ d: [], a: [], k: [], g: [], ...m });

test("same director and actors", () => {
  const a = movie({ d: ["Denis Villeneuve"], a: ["Zendaya", "Timothée Chalamet", "Josh Brolin"] });
  assert.strictEqual(reasons(a, a), "director: Denis Villeneuve; starring: Zendaya, Timothée Chalamet");
});

test("two reasons at most, genre comes last", () => {
  const a = movie({ d: ["X"], k: ["desert"], g: ["Drama"] });
  assert.strictEqual(reasons(a, a), "director: X; themes: desert");
});

test("themes and genres: three at most, genre in lower case", () => {
  const a = movie({ k: ["a", "b", "c", "d"], g: ["Science Fiction", "Drama"] });
  assert.strictEqual(reasons(a, a), "themes: a, b, c; genre: science fiction, drama");
});

test("nothing in common except the plot", () => {
  assert.strictEqual(reasons(movie({ d: ["X"] }), movie({ d: ["Y"] })), "similar plot");
});
