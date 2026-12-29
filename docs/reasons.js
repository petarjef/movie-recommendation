// What two movies share, shown on the ticket. Works in the browser and in Node (for the tests).
function reasons(a, b) {
  const shared = (field) => a[field].filter((x) => b[field].includes(x));
  const [directors, actors, keywords, genres] = ["d", "a", "k", "g"].map(shared);

  const out = [];
  if (directors.length) out.push("director: " + directors[0]);
  if (actors.length) out.push("starring: " + actors.slice(0, 2).join(", "));
  if (keywords.length) out.push("themes: " + keywords.slice(0, 3).join(", "));
  if (genres.length) out.push("genre: " + genres.slice(0, 3).join(", ").toLowerCase());
  return out.slice(0, 2).join("; ") || "similar plot";
}

if (typeof module !== "undefined") module.exports = { reasons };
