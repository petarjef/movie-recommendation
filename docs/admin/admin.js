// The admin page: logs in, gets the numbers from the server in stats/ and shows them.
// Everything that comes from the server is put on the page as text, because visitors typed some of it.
(() => {
  const TOKEN = "admin-token";
  const SHORT_LIST = 10; // the rest of a list opens with a click
  const TOTALS = [
    ["visit", "Visits"],
    ["unique", "Unique visitors"],
    ["search", "Searches"],
    ["open", "Tickets opened"],
    ["missing", "Not found"],
    ["letterboxd", "Letterboxd used"],
  ];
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
  const dayField = document.getElementById("day");
  const before = document.getElementById("before");
  const after = document.getElementById("after");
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

  // The dates above the numbers, and the day in the field when only one is shown
  function showPeriod({ from, to, first, today }) {
    const oneDay = from === to;
    document.getElementById("shown").textContent = oneDay ? dayName(to) : `${dayName(from, "short")} – ${dayName(to, "short")}`;
    dayField.min = first;
    dayField.max = today;
    dayField.value = oneDay ? to : "";
    before.disabled = !oneDay || to <= first;
    after.disabled = !oneDay || to >= today;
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
      if (c.day) {
        column.classList.add("opens");
        column.addEventListener("click", () => openDay(c.day));
      }
      if ((list.length - 1 - i) % every === 0) column.append(el("span", "day", c.label));
      column.addEventListener("pointerenter", () => {
        const row = (name, n) => el("div", "", name + " ", el("b", "", number(n)));
        tip.replaceChildren(el("div", "", c.label), row("Visits", c.visit), row("Unique", c.unique), row("Searches", c.search), row("Letterboxd", c.letterboxd));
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
  }

  // All the numbers for every day, the newest first
  function showDays(list) {
    const section = document.getElementById("days");
    section.hidden = list.length < 2;
    const row = (tag, values) => el("tr", "", ...values.map((v, i) => el(i ? tag : "th", "", v)));
    section.querySelector("table").replaceChildren(
      el("thead", "", row("th", ["Day", "Visits", "Unique", "Searches", "Opened", "Not found", "Letterboxd"])),
      el("tbody", "", ...list.toReversed().map((c) => {
        const open = el("button", "", dayName(c.day, "short"));
        open.type = "button";
        open.addEventListener("click", () => openDay(c.day));
        return row("td", [open, ...TOTALS.map(([kind]) => number(c[kind]))]);
      }))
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
        const section = el("section", "", el("h2", "", title), rows.length ? el("ol", "", ...rows.slice(0, SHORT_LIST)) : el("p", "", "Nothing"));
        const more = rows.slice(SHORT_LIST);
        if (more.length) section.append(el("details", "", el("summary", "", `${number(more.length)} more`), el("ol", "", ...more)));
        return section;
      })
    );
  }

  async function show() {
    const mine = ++latest;
    say(problem, "");
    numbers.classList.add("loading");
    try {
      const days = period.querySelector(":checked")?.value;
      const [response, names] = await Promise.all([ask("GET", days ? "/stats?days=" + days : "/stats?day=" + dayField.value), loadTitles()]);
      if (mine !== latest) return;
      if (response.status === 401) return showLogin();
      if (!response.ok) throw new Error(response.status);
      const stats = await response.json();
      if (mine !== latest) return;
      showPeriod(stats);
      showTotals(stats.days);
      login.hidden = true;
      report.hidden = false; // before the chart, which measures itself
      showChart(columns(stats));
      showDays(columns(stats, false));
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

  function openDay(day) {
    for (const radio of period.querySelectorAll("[type=radio]")) radio.checked = radio.value === "1" && day === dayField.max;
    dayField.value = day;
    show();
    period.scrollIntoView({ block: "nearest" }); // the table with the days is lower on the page
  }

  // The buttons next to the field, also when they are clicked faster than the server answers
  function moveDay(n) {
    const day = dayAfter(dayField.value, n);
    if (day >= dayField.min && day <= dayField.max) openDay(day);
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
  period.addEventListener("change", (e) => {
    if (e.target !== dayField) show();
    else if (dayField.value && dayField.validity.valid) openDay(dayField.value); // not while a date is still being typed
  });
  before.addEventListener("click", () => moveDay(-1));
  after.addEventListener("click", () => moveDay(1));

  if (!STATS_SERVER) showLogin("The server for the numbers isn't set up yet, see stats/README.md.");
  else if (localStorage.getItem(TOKEN)) show();
  else showLogin();
})();
