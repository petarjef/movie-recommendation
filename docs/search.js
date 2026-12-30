// Search by title. Works in the browser and in Node (for the tests).
function normalize(s) {
  return (s || "")
    .toLowerCase()
    .replace(/đ/g, "dj")
    .normalize("NFD")
    .replace(/\p{M}/gu, "") // drops accents, so é becomes e and č becomes c
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

// Returns indices: the exact title first, then titles that start with the query, then titles that contain it.
// Inside each group the order from the file stays (by number of votes).
function search(movies, query, limit = 8) {
  const q = normalize(query);
  if (!q) return [];
  const groups = [[], [], []];
  movies.forEach((m, i) => {
    const titles = [m.t, m.o].filter(Boolean).map(normalize);
    if (titles.includes(q)) groups[0].push(i);
    else if (titles.some((t) => t.startsWith(q))) groups[1].push(i);
    else if (titles.some((t) => t.includes(q))) groups[2].push(i);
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
