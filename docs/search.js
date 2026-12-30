// Search by title. Works in the browser and in Node (for the tests).

// Serbian Cyrillic, written the way normalize leaves the same letters in Latin (č as c, đ as dj).
const CYRILLIC = {
  а: "a", б: "b", в: "v", г: "g", д: "d", ђ: "dj", е: "e", ж: "z", з: "z", и: "i", ј: "j", к: "k", л: "l", љ: "lj", м: "m",
  н: "n", њ: "nj", о: "o", п: "p", р: "r", с: "s", т: "t", ћ: "c", у: "u", ф: "f", х: "h", ц: "c", ч: "c", џ: "dz", ш: "s",
};

function normalize(s) {
  return (s || "")
    .toLowerCase()
    .replace(/đ/g, "dj")
    .normalize("NFD")
    .replace(/\p{M}/gu, "") // drops accents, so é becomes e and č becomes c
    .replace(/[а-џ]/g, (letter) => CYRILLIC[letter] ?? letter)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

// Works out the titles of a movie only once, and not again for every letter typed.
const prepared = new WeakMap();
function titles(m) {
  if (!prepared.has(m)) prepared.set(m, [[m.t, m.o], m.l ?? []].map((list) => list.filter(Boolean).map(normalize)));
  return prepared.get(m);
}

// Returns indices: the exact title first, then titles that start with the query, then titles that contain it.
// In each of those the English and original titles go before the Serbian ones (l).
// Inside each group the order from the file stays (by number of votes).
function search(movies, query, limit = 8) {
  const q = normalize(query);
  if (!q) return [];
  const groups = [[], [], [], [], [], []];
  const match = (all) => {
    if (all.includes(q)) return 0;
    if (all.some((t) => t.startsWith(q))) return 2;
    return all.some((t) => t.includes(q)) ? 4 : Infinity;
  };
  movies.forEach((m, i) => {
    const [own, serbian] = titles(m);
    groups[Math.min(match(own), match(serbian) + 1)]?.push(i);
  });
  return groups.flat().slice(0, limit);
}

// Returns a function that finds one movie by its title and year. Lists on other sites sometimes
// have the year one off, so the years next to it are tried too.
function finder(movies) {
  const places = new Map();
  const add = (title, year, i) => {
    const key = normalize(title) + "|" + year;
    if (!places.has(key)) places.set(key, i); // better known movies come first in the file
  };
  movies.forEach((m, i) => add(m.t, m.y, i));
  movies.forEach((m, i) => m.o && add(m.o, m.y, i));
  return (title, year) => [year, year + 1, year - 1].map((y) => places.get(normalize(title) + "|" + y)).find((i) => i !== undefined);
}

if (typeof module !== "undefined") module.exports = { finder, normalize, search };
