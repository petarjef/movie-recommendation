// Search by title. Works in the browser and in Node (for the tests).
function normalize(s) {
  return (s || "")
    .toLowerCase()
    .replace(/đ/g, "dj")
    .normalize("NFD")
    .replace(/\p{M}/gu, "") // drops accents: é -> e, č -> c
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

if (typeof module !== "undefined") module.exports = { normalize, search };
