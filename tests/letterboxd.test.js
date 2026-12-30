const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { parseCsv, readExport, recommend } = require("../docs/letterboxd.js");

const HEAD = "Date,Name,Year,Letterboxd URI,Rating\n";
const csv = (name, text) => new File([text], name);
const EXPORT = new File([fs.readFileSync(path.join(__dirname, "letterboxd-export.zip"))], "letterboxd-example.zip");

test("a CSV with commas, quotes and line breaks inside a field", () => {
  const text = '\uFEFFName,Year\r\n"Crazy, Stupid, Love.",2011\r\n"The ""Burbs""",1989\r\n"Two\nlines",2000\r\n';
  assert.deepStrictEqual(parseCsv(text), [
    { Name: "Crazy, Stupid, Love.", Year: "2011" },
    { Name: 'The "Burbs"', Year: "1989" },
    { Name: "Two\nlines", Year: "2000" },
  ]);
});

test("a CSV whose last line has no line break", () => {
  assert.deepStrictEqual(parseCsv("Name,Year\nDune,2021"), [{ Name: "Dune", Year: "2021" }]);
});

test("a ZIP gives rated movies and movies that were only watched, without deleted ones", async () => {
  assert.deepStrictEqual(await readExport([EXPORT]), [
    { name: "Dune", year: 2021, rating: 4.5 },
    { name: "Crazy, Stupid, Love.", year: 2011, rating: 2 },
    { name: "Amélie", year: 2001, rating: null },
  ]);
});

test("the CSV files work without the ZIP too, because some browsers unpack it", async () => {
  const files = [csv("ratings.csv", HEAD + "2024-01-02,Dune,2021,https://boxd.it/a,4.5\n")];
  assert.deepStrictEqual(await readExport(files), [{ name: "Dune", year: 2021, rating: 4.5 }]);
});

test("a file that isn't a Letterboxd export", async () => {
  await assert.rejects(readExport([csv("notes.txt", "hello")]), /ZIP file from Letterboxd/);
  await assert.rejects(readExport([csv("broken.zip", "PK, but nothing else")]), /ZIP file from Letterboxd/);
  await assert.rejects(readExport([csv("ratings.csv", "a,b\n1,2\n")]), /ZIP file from Letterboxd/);
});

test("an export without a single rating", async () => {
  await assert.rejects(readExport([csv("ratings.csv", HEAD)]), /no ratings/);
});

// 0 and 1 are similar to 2 and 3, 4 is similar to 5 and 3
const LISTS = [{ s: [2, 3] }, { s: [3, 2] }, { s: [] }, { s: [] }, { s: [5, 3] }, { s: [] }].map((m, i) => ({ t: "Movie " + i, ...m }));
const places = (rated) => recommend(LISTS, rated).map(({ i }) => i);

test("movies similar to a liked one come in the order of its list", () => {
  assert.deepStrictEqual(places([{ i: 0, rating: 5 }]), [2, 3]);
});

test("a higher rating gives more points than a lower one", () => {
  const order = (first, second) => places([{ i: 0, rating: first }, { i: 4, rating: second }]).filter((i) => i !== 3);
  assert.deepStrictEqual(order(5, 3.5), [2, 5]);
  assert.deepStrictEqual(order(3.5, 5), [5, 2]);
});

test("a movie similar to two liked ones comes before those similar to one", () => {
  assert.strictEqual(places([{ i: 0, rating: 5 }, { i: 4, rating: 5 }])[0], 3);
});

test("a low rating takes points from similar movies", () => {
  assert.strictEqual(places([{ i: 1, rating: 5 }])[0], 3);
  assert.strictEqual(places([{ i: 1, rating: 5 }, { i: 4, rating: 0.5 }])[0], 2);
});

test("watched movies aren't recommended, with a rating or without it", () => {
  assert.deepStrictEqual(places([{ i: 0, rating: 5 }, { i: 2, rating: null }]), [3]);
  assert.deepStrictEqual(places([{ i: 0, rating: 5 }, { i: 3, rating: 4 }]), [2]);
});

test("someone who rates everything low still gets movies similar to the best ones", () => {
  assert.deepStrictEqual(places([{ i: 0, rating: 3 }, { i: 4, rating: 1 }])[0], 2);
});

test("someone who gives every movie the same rating", () => {
  assert.deepStrictEqual(places([{ i: 0, rating: 2 }, { i: 2, rating: 2 }]), [3]);
});

test("every movie says which liked movies brought it, the strongest first", () => {
  const found = recommend(LISTS, [{ i: 0, rating: 4 }, { i: 1, rating: 5 }, { i: 4, rating: 0.5 }]);
  assert.deepStrictEqual(found.find(({ i }) => i === 3).because, [1, 0]);
});

// a liked movie with five similar ones; every other one of them is a comedy
const MANY = [{ g: ["Drama"], s: [1, 2, 3, 4, 5] }, ...[1, 2, 3, 4, 5].map((n) => ({ g: n % 2 ? ["Drama"] : ["Drama", "Comedy"], s: [] }))];
const found = (options) => recommend(MANY, [{ i: 0, rating: 5 }], options).map(({ i }) => i);

test("the list has a limit", () => {
  assert.deepStrictEqual(found({ limit: 3 }), [1, 2, 3]);
});

test("only movies of the chosen genre, and the ratings of all genres still count", () => {
  assert.deepStrictEqual(found({ genre: "Comedy" }), [2, 4]);
  assert.deepStrictEqual(found({ genre: "Western" }), []);
  assert.deepStrictEqual(found({ genre: "" }), [1, 2, 3, 4, 5]);
});

test("the genre is chosen before the limit, so its list is as long as it can be", () => {
  assert.deepStrictEqual(found({ genre: "Comedy", limit: 2 }), [2, 4]);
});
