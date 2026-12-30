const test = require("node:test");
const assert = require("node:assert");
const { finder, search } = require("../docs/search.js");

const MOVIES = [{ t: "Dune: Part Two" }, { t: "Amélie", o: "Le Fabuleux Destin d'Amélie Poulain" }, { t: "Dune" }, { t: "The Dunes" }];

test("exact title, then titles that start with it, then titles that contain it", () => {
  assert.deepStrictEqual(search(MOVIES, "dune"), [2, 0, 3]);
});

test("accents and capital letters don't matter", () => {
  assert.deepStrictEqual(search(MOVIES, "AMELIE"), [1]);
});

test("finds a movie by its original title too", () => {
  assert.deepStrictEqual(search(MOVIES, "fabuleux"), [1]);
});

test("unknown or empty query", () => {
  assert.deepStrictEqual(search(MOVIES, "xyz"), []);
  assert.deepStrictEqual(search(MOVIES, "  "), []);
});

test("punctuation doesn't matter", () => {
  assert.deepStrictEqual(search(MOVIES, "dune part two"), [0]);
});

const SERBIAN = [
  { t: "The Godfather", l: ["Kum"] }, { t: "Dune", l: ["Dina"] }, { t: "Kumiko" }, { t: "Dinah" },
  { t: "The Shawshank Redemption", l: ["Bekstvo iz Šošenka", "Iskupljenje u Shawshanku"] }, { t: "Kum" }, { t: "Joker", l: ["Džoker"] },
];

test("finds a movie by any of its Serbian titles", () => {
  assert.strictEqual(search(SERBIAN, "dina")[0], 1);
  assert.deepStrictEqual(search(SERBIAN, "bekstvo iz sosenka"), [4]);
  assert.deepStrictEqual(search(SERBIAN, "iskupljenje"), [4]);
});

test("Serbian titles can be typed in Cyrillic", () => {
  assert.strictEqual(search(SERBIAN, "Дина")[0], 1);
  assert.deepStrictEqual(search(SERBIAN, "бекство из шошенка"), [4]);
  assert.deepStrictEqual(search(SERBIAN, "џокер"), [6]);
});

test("a Serbian title comes right after an English one that matches equally well", () => {
  assert.deepStrictEqual(search(SERBIAN, "kum"), [5, 0, 2]);
  assert.deepStrictEqual(search(SERBIAN, "din"), [3, 1]);
});

const REMAKES = [
  { t: "Dune", y: 2021 }, { t: "Dune", y: 1984 }, { t: "Amélie", o: "Le Fabuleux Destin d'Amélie Poulain", y: 2001 },
  { t: "Up", y: 2009 }, { t: "Up", y: 2009 }, { t: "Dune", y: 1985 },
];

test("the year tells apart movies with the same title", () => {
  const find = finder(REMAKES);
  assert.deepStrictEqual([find("Dune", 1984), find("Dune", 2021)], [1, 0]);
});

test("the title can be the original one, and its spelling doesn't matter", () => {
  const find = finder(REMAKES);
  assert.strictEqual(find("AMELIE", 2001), 2);
  assert.strictEqual(find("Le fabuleux destin d'Amélie Poulain", 2001), 2);
});

test("the year can be one off, but not more", () => {
  const find = finder(REMAKES);
  assert.strictEqual(find("Amélie", 2002), 2);
  assert.strictEqual(find("Dune", 2020), 0);
  assert.strictEqual(find("Dune", 2000), undefined);
});

test("two movies with the same title and year: the better known one, which is first", () => {
  assert.strictEqual(finder(REMAKES)("Up", 2009), 3);
});

test("a movie that isn't on the list", () => {
  assert.strictEqual(finder(REMAKES)("Unknown", 2001), undefined);
});
