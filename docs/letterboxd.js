// Reads the ZIP file with somebody's ratings from Letterboxd and picks movies for them.
// Works in the browser and in Node (for the tests).
const NOT_AN_EXPORT = "This isn't the ZIP file from Letterboxd. It should have ratings.csv in it.";
const NO_RATINGS = "There are no ratings in this file. Rate a few movies on Letterboxd and export your data again.";

// Returns one object per line, with the names from the first line as keys
function parseCsv(text) {
  const lines = [[]];
  // a field is either in quotes, where "" means one quote, or goes to the next comma or line break
  for (const [, quoted, plain, end] of text.replace(/^\uFEFF/, "").matchAll(/(?:"((?:[^"]|"")*)"|([^,\r\n]*))(,|\r?\n|$)/g)) {
    lines.at(-1).push(quoted === undefined ? plain : quoted.replaceAll('""', '"'));
    if (end && end !== ",") lines.push([]);
  }
  const [names, ...rows] = lines.filter((fields) => fields.some(Boolean));
  return rows.map((fields) => Object.fromEntries(names.map((name, i) => [name, fields[i] ?? ""])));
}

// Returns a function that reads one file from the ZIP as text, or undefined when it isn't there
async function openZip(file) {
  const bytes = await file.arrayBuffer();
  const view = new DataView(bytes);
  let end = bytes.byteLength - 22; // the list of files is at the end, and a comment can follow it
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error(NOT_AN_EXPORT);

  const files = new Map();
  let at = view.getUint32(end + 16, true);
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    const [nameLength, extraLength, commentLength] = [28, 30, 32].map((i) => view.getUint16(at + i, true));
    const path = new TextDecoder().decode(new Uint8Array(bytes, at + 46, nameLength));
    files.set(path, { packed: view.getUint16(at + 10, true) !== 0, size: view.getUint32(at + 20, true), start: view.getUint32(at + 42, true) });
    at += 46 + nameLength + extraLength + commentLength;
  }
  return (path) => {
    const found = files.get(path);
    if (!found) return undefined;
    const { packed, size, start } = found;
    const data = new Blob([bytes]).slice(start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true)).slice(0, size);
    return new Response(packed ? data.stream().pipeThrough(new DecompressionStream("deflate-raw")) : data).text();
  };
}

// Takes the ZIP, or the CSV files from it, because some browsers unpack a ZIP on their own.
// Returns [{ name, year, rating }], where the rating is null for movies that were only watched.
async function readExport(files) {
  let read = (name) => files.find((f) => f.name === name)?.text();
  const zip = files.find((f) => /\.zip$/i.test(f.name));
  let ratings, watched;
  try {
    if (zip) read = await openZip(zip);
    ratings = parseCsv(await read("ratings.csv"));
    watched = parseCsv((await read("watched.csv")) ?? "Name");
  } catch {
    throw new Error(NOT_AN_EXPORT);
  }

  const films = new Map();
  for (const row of [...ratings, ...watched]) {
    const key = row.Name + "|" + row.Year;
    if (row.Name && !films.has(key)) films.set(key, { name: row.Name, year: Number(row.Year), rating: Number(row.Rating) || null });
  }
  if (ratings.length && !films.size) throw new Error(NOT_AN_EXPORT);
  if (![...films.values()].some((f) => f.rating)) throw new Error(NO_RATINGS);
  return [...films.values()];
}

// Every rated movie gives points to the movies on its list: more for a high rating and a place near
// the top, and minus points for a low rating. rated is [{ i, rating }], with places in movies.
// With a genre, all ratings still count, but only movies of that genre are returned.
function recommend(movies, rated, { genre = "", limit = 60 } = {}) {
  const ratings = rated.map((r) => r.rating).filter(Boolean);
  const average = ratings.reduce((a, b) => a + b, 0) / ratings.length;
  const middle = Math.min(average - 0.25, 3.25); // people mostly rate what they like, so 3.5 stars and an average rating are still a plus
  const seen = new Set(rated.map((r) => r.i));
  const scores = new Map();
  for (const { i, rating } of rated) {
    if (!rating) continue;
    movies[i].s.slice(0, 40).forEach((j, place) => {
      if (seen.has(j)) return;
      const points = (rating - middle) / Math.sqrt(place + 5);
      const score = scores.get(j) ?? { i: j, points: 0, from: [] };
      score.points += points;
      if (points > 0) score.from.push([points, i]);
      scores.set(j, score);
    });
  }
  return [...scores.values()]
    .filter((s) => s.points > 0 && (!genre || movies[s.i].g.includes(genre)))
    .sort((a, b) => b.points - a.points)
    .slice(0, limit)
    .map(({ i, from }) => ({ i, because: from.sort((a, b) => b[0] - a[0]).slice(0, 2).map(([, liked]) => liked) }));
}

if (typeof module !== "undefined") module.exports = { parseCsv, readExport, recommend };
