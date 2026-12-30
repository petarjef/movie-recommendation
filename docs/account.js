// The cash register on the counter: movies based on everything somebody rated on Letterboxd.
// The ZIP file is read in the browser, and the list of movies from it is also saved only there.
(() => {
  const connect = document.getElementById("connect");
  const connected = document.getElementById("connected");
  const summary = connected.querySelector("dl");
  const input = connect.querySelector("input");
  const problem = connect.querySelector("[role=alert]");
  const KEY = "letterboxd";
  let films = null; // [{ name, year, rating }]
  let rated = []; // the same movies as [{ i, rating }], without those that aren't on our list
  let mine; // the heading above the tickets made here

  function setProblem(text) {
    problem.textContent = text;
    problem.hidden = !text;
  }

  function use(newFilms) {
    films = newFilms;
    const find = finder(movies);
    rated = (films ?? []).map((f) => ({ i: find(f.name, f.year), rating: f.rating })).filter((r) => r.i !== undefined);

    connected.hidden = !films;
    connect.classList.toggle("known", Boolean(films));
    const count = (list) => list.length.toLocaleString("en");
    const rows = films ? [["Movies you rated", films.filter((f) => f.rating)], ["Of those, on our list", rated.filter((r) => r.rating)]] : [];
    summary.replaceChildren(...rows.flatMap(([label, list]) => [el("dt", "", label), el("dd", "", count(list))]));

    // all genres, and those without a single movie for this person can't be chosen
    const names = [...new Set(movies.flatMap((m) => m.g))].sort((a, b) => a.localeCompare(b));
    genre.replaceChildren(new Option("All genres", ""), ...names.map((name) => new Option(name)));
    for (const option of genre.options) option.disabled = !recommend(movies, rated, { genre: option.value, limit: 1 }).length;
  }

  function showMine() {
    const found = recommend(movies, rated, { genre: genre.value });
    if (!found.length) return setProblem("None of the movies you rated are on our list, so there is nothing to recommend.");
    connect.close();
    query.value = "";
    showNotice("");
    mine = `${found.length} movies for you, based on ${rated.filter((r) => r.rating).length.toLocaleString("en")} ratings`;
    showList(mine, found.map(({ i, because }) => [i, "you liked: " + because.map((j) => movies[j].t).join(", ")]), true);
  }

  async function add(files) {
    setProblem("");
    try {
      const read = await readExport([...files]);
      await loaded;
      if (!movies.length) throw new Error("Movies couldn't load. Please refresh the page.");
      use(read);
      window.record?.("letterboxd");
    } catch (error) {
      return setProblem(error.message);
    }
    try {
      localStorage.setItem(KEY, JSON.stringify(films));
    } catch {} // no room or a private window: it works until the page is closed
    showMine();
  }

  document.getElementById("account").addEventListener("click", async () => {
    audio.register();
    setProblem("");
    connect.showModal();
    await loaded;
    if (!films) use(JSON.parse(localStorage.getItem(KEY)));
  });

  input.addEventListener("change", () => {
    if (input.files.length) add(input.files);
    input.value = ""; // so the same file can be chosen again
  });
  connect.addEventListener("dragover", (e) => {
    e.preventDefault();
    connect.classList.add("dragging");
  });
  connect.addEventListener("dragleave", () => connect.classList.remove("dragging"));
  connect.addEventListener("drop", (e) => {
    e.preventDefault();
    connect.classList.remove("dragging");
    if (e.dataTransfer.files.length) add(e.dataTransfer.files);
  });

  genre.addEventListener("change", showMine);
  document.getElementById("mine").addEventListener("click", () => {
    genre.value = "";
    window.record?.("letterboxd");
    showMine();
  });
  document.getElementById("forget").addEventListener("click", () => {
    localStorage.removeItem(KEY);
    use(null);
    if (heading.textContent === mine) {
      tickets.replaceChildren();
      bar.hidden = true;
    }
  });
  connect.querySelector(".close").addEventListener("click", () => connect.close());
  connect.addEventListener("click", (e) => e.target === connect && connect.close());
})();
