// The admin page: logs in, gets the numbers from the server in stats/ and shows them.
// Everything that comes from the server is put on the page as text, because visitors typed some of it.
(() => {
  const TOKEN = "admin-token";
  const TOTALS = [["visit", "Visits"], ["unique", "Unique visitors"], ["search", "Searches"], ["letterboxd", "Letterboxd used"]];
  const LISTS = [
    ["search", "Most searched", movieName],
    ["open", "Most opened", movieName],
    ["missing", "Not found", (text) => `"${text}"`],
    ["referrer", "Came from", (name) => name || "Directly"],
    ["country", "Countries", countryName],
    ["device", "Devices", (name) => name],
  ];

  const login = document.getElementById("login");
  const password = document.getElementById("password");
  const wrong = login.querySelector("[role=alert]");
  const report = document.getElementById("report");
  const period = document.getElementById("period");
  const problem = document.getElementById("problem");
  const numbers = document.getElementById("numbers");
  const chart = document.getElementById("chart");
  const countries = new Intl.DisplayNames(["en"], { type: "region" });
  const number = (n) => n.toLocaleString("en-US");
  let titles; // a promise with the names of movies by their TMDB number
  let latest = 0; // so a slow answer for an old period doesn't replace a newer one

  function el(tag, className, ...content) {
    const e = document.createElement(tag);
    if (className) e.className = className;
    e.append(...content);
    return e;
  }

  function say(place, text) {
    place.textContent = text;
    place.hidden = !text;
  }

  function movieName(id, names) {
    return names.get(id) ?? `Movie ${id} on TMDB`;
  }

  function countryName(code) {
    return code ? countries.of(code) : "Unknown";
  }

  function loadTitles() {
    titles ??= fetch("../data.json", { cache: "no-cache" })
      .then((r) => r.json())
      .then((d) => new Map(d.movies.map((m) => [String(m.i), m.y ? `${m.t} (${m.y})` : m.t])))
      .catch(() => {
        titles = undefined; // so the next period tries again
        return new Map();
      });
    return titles;
  }

  const ask = (method, path, body) =>
    fetch(STATS_SERVER + path, { method, body, headers: { Authorization: "Bearer " + localStorage.getItem(TOKEN) } });

  function showLogin(text = "") {
    localStorage.removeItem(TOKEN);
    report.hidden = true;
    login.hidden = false;
    say(wrong, text);
    password.focus();
  }

  function showTotals(days) {
    document.getElementById("totals").replaceChildren(
      ...TOTALS.map(([kind, label]) => el("div", "", el("dt", "", label), el("dd", "", number(sum(days, kind)))))
    );
  }

  function showChart(list) {
    const section = document.getElementById("visits");
    section.hidden = list.length < 2; // one column says nothing more than the number above it
    section.querySelector("h2").textContent = /\d{4}$/.test(list[0].label) ? "Visits per month" : "Visits per day";

    const highest = Math.max(...list.map((c) => c.visit));
    const marks = scale(highest);
    const top = marks.at(-1);
    const lines = marks.map((n) => {
      const line = el("div", "line", el("span", "", number(n)));
      line.style.bottom = (n / top) * 100 + "%";
      return line;
    });

    const every = Math.ceil(list.length / Math.floor(chart.clientWidth / 60)); // so the dates under the chart don't run into each other
    const tip = el("div", "tip");
    tip.hidden = true;
    const columns = list.map((c, i) => {
      const bar = el("div", "bar");
      bar.style.height = (c.visit / top) * 100 + "%";
      if (highest && c.visit === highest && list.findIndex((d) => d.visit === highest) === i) bar.append(el("span", "top", number(highest)));
      const column = el("div", "column", bar);
      if ((list.length - 1 - i) % every === 0) column.append(el("span", "day", c.label));
      column.addEventListener("pointerenter", () => {
        const row = (name, n) => el("div", "", name + " ", el("b", "", number(n)));
        tip.replaceChildren(el("div", "", c.label), row("Visits", c.visit), row("Unique", c.unique), row("Searches", c.search));
        tip.hidden = false;
        const half = tip.offsetWidth / 2;
        const middle = column.offsetLeft + column.offsetWidth / 2;
        tip.style.left = Math.min(Math.max(middle, half - 30), chart.clientWidth - half) + "px";
      });
      return column;
    });
    const all = el("div", "columns", ...columns);
    all.addEventListener("pointerleave", () => (tip.hidden = true));
    chart.replaceChildren(...lines, all, tip);

    const row = (tag, values) => el("tr", "", ...values.map((v, i) => el(i ? tag : "th", "", v)));
    section.querySelector("table").replaceChildren(
      el("thead", "", row("th", ["", "Visits", "Unique", "Searches"])),
      el("tbody", "", ...list.toReversed().map((c) => row("td", [c.label, number(c.visit), number(c.unique), number(c.search)])))
    );
  }

  function showLists(lists, names) {
    document.getElementById("lists").replaceChildren(
      ...LISTS.map(([kind, title, nameOf]) => {
        const rows = lists[kind].map(({ name, n }) => {
          const bar = el("i");
          bar.style.width = (n / lists[kind][0].n) * 100 + "%";
          return el("li", "", el("span", "", nameOf(name, names)), el("b", "", number(n)), bar);
        });
        return el("section", "", el("h2", "", title), rows.length ? el("ol", "", ...rows) : el("p", "", "Nothing yet"));
      })
    );
  }

  async function show() {
    const mine = ++latest;
    say(problem, "");
    numbers.classList.add("loading");
    try {
      const days = period.querySelector(":checked").value;
      const [response, names] = await Promise.all([ask("GET", "/stats?days=" + days), loadTitles()]);
      if (mine !== latest) return;
      if (response.status === 401) return showLogin();
      if (!response.ok) throw new Error(response.status);
      const stats = await response.json();
      if (mine !== latest) return;
      showTotals(stats.days);
      login.hidden = true;
      report.hidden = false; // before the chart, which measures itself
      showChart(columns(stats));
      showLists(stats.lists, names);
    } catch {
      if (mine !== latest) return;
      login.hidden = true;
      report.hidden = false;
      say(problem, "The numbers couldn't load. Please try again in a while.");
    } finally {
      if (mine === latest) numbers.classList.remove("loading");
    }
  }

  login.addEventListener("submit", async (e) => {
    e.preventDefault();
    const button = login.querySelector("button");
    button.disabled = true;
    say(wrong, "");
    try {
      const response = await ask("POST", "/login", JSON.stringify({ password: password.value }));
      if (response.status === 401) return say(wrong, "Wrong password.");
      if (response.status === 429) return say(wrong, "Too many tries. Wait a minute.");
      if (!response.ok) throw new Error(response.status);
      localStorage.setItem(TOKEN, (await response.json()).token);
      localStorage.setItem(NOT_COUNTED, "yes");
      password.value = "";
      await show();
    } catch {
      say(wrong, "The server can't be reached. Please try again.");
    } finally {
      button.disabled = false;
    }
  });

  document.getElementById("logout").addEventListener("click", () => {
    ask("POST", "/logout").catch(() => {});
    showLogin();
  });
  period.addEventListener("change", show);

  if (!STATS_SERVER) showLogin("The server for the numbers isn't set up yet, see stats/README.md.");
  else if (localStorage.getItem(TOKEN)) show();
  else showLogin();
})();
