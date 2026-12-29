const test = require("node:test");
const assert = require("node:assert");
const { search } = require("../docs/search.js");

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
