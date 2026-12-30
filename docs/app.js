const form = document.querySelector(".board");
const query = document.getElementById("query");
const suggestions = document.getElementById("suggestions");
const tickets = document.getElementById("tickets");
const bar = document.getElementById("bar"); // the heading and the EXIT sign, stays in view above the tickets
const heading = document.getElementById("heading");
const genre = document.getElementById("genre"); // only next to the movies from account.js
const notice = document.getElementById("notice");
const about = document.getElementById("about");
const calm = matchMedia("(prefers-reduced-motion: reduce)");

let movies = [];
let found = [];
let active = -1;
let plots; // a promise with the plots of all movies, in the same order as movies

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

function showNotice(text) {
  notice.textContent = text;
  notice.hidden = !text;
}

function closeSuggestions() {
  suggestions.hidden = true;
  active = -1;
  query.setAttribute("aria-expanded", "false");
}

// Runs as soon as the finger is lifted. On an iPhone the keyboard closes first, and the click never comes.
function onTouch(element, run) {
  let start;
  element.addEventListener("touchstart", (e) => (start = e.touches.length === 1 ? e.touches[0] : null), { passive: true });
  element.addEventListener("touchend", (e) => {
    const end = e.changedTouches[0];
    const moved = !start || Math.hypot(end.clientX - start.clientX, end.clientY - start.clientY) > 10;
    if (moved || !e.cancelable) return; // the finger was scrolling the list
    e.preventDefault(); // no click after this, it would land on what is under the list
    run();
  });
}

function suggest() {
  found = search(movies, query.value);
  active = -1;
  suggestions.replaceChildren(
    ...found.map((i) => {
      const li = el("li");
      li.setAttribute("role", "option");
      li.append(el("span", "", movies[i].t), el("span", "", movies[i].y ?? ""));
      li.addEventListener("mousedown", (e) => e.preventDefault()); // or the field loses focus and the list closes before the click
      li.addEventListener("click", () => show(i));
      onTouch(li, () => show(i));
      return li;
    })
  );
  suggestions.hidden = found.length === 0;
  query.setAttribute("aria-expanded", String(!suggestions.hidden));
}

function noPoster() {
  return el("div", "poster no-poster", "🍿");
}

function poster(m, size = "w342") {
  if (!m.p) return noPoster();
  const img = el("img", "poster");
  img.src = `https://image.tmdb.org/t/p/${size}${m.p}`;
  img.alt = "";
  img.loading = "lazy";
  img.addEventListener("error", () => img.replaceWith(noPoster()));
  return img;
}

function facts(m, genres) {
  return [m.y, m.r ? "★ " + m.r.toFixed(1) : null, m.g.slice(0, genres).join(", ")].filter(Boolean).join(" · ");
}

function loadPlots() {
  plots ??= fetch("plots.json", { cache: "no-cache" })
    .then((r) => {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    })
    .catch(() => (plots = undefined)); // so the next click tries again
  return plots;
}

function link(text, url) {
  const a = el("a", "", text + " ↗");
  a.href = url;
  a.target = "_blank";
  a.rel = "noopener";
  return a;
}

// The window with more about one movie, and a button that finds movies similar to it
function openAbout(i) {
  const m = movies[i];
  window.record?.("open", { movie: m.i });
  const title = el("h3", "title", m.t);
  title.id = "about-title";
  const plot = el("p", "plot", "Loading…");
  loadPlots().then((all) => (plot.textContent = all ? all[i] || "This movie has no description." : "The description couldn't load."));

  const more = el("dl");
  const row = (label, content) => {
    const dd = el("dd");
    dd.append(content);
    more.append(el("dt", "", label), dd);
  };
  for (const [label, names] of [["Directed by", m.d], ["Starring", m.a], ["Themes", m.k.slice(0, 8)]]) {
    if (names.length) row(label, names.join(", "));
  }
  row("Trailer", m.v ? link("Watch on YouTube", "https://www.youtube.com/watch?v=" + encodeURIComponent(m.v)) : "N/A");
  row("Letterboxd", link("Rating and reviews", "https://letterboxd.com/tmdb/" + m.i));

  const similar = el("button", "action", "Find similar movies");
  similar.type = "button";
  similar.hidden = !m.s.length;
  similar.addEventListener("click", () => {
    about.close();
    show(i);
  });
  const close = el("button", "close", "✕");
  close.type = "button";
  close.setAttribute("aria-label", "Close");
  close.addEventListener("click", () => about.close());

  const text = el("div", "text");
  text.append(title, ...(m.o ? [el("p", "original", m.o)] : []), el("p", "facts", facts(m, 4)), plot, more, similar);
  about.replaceChildren(poster(m, "w500"), text, close);
  about.showModal();
  about.scrollTop = 0;
  similar.focus({ preventScroll: true });
}

// a click next to the window closes it (Escape works by itself)
about.addEventListener("click", (e) => e.target === about && about.close());

function ticket(i, reason, number) {
  const m = movies[i];
  const button = el("button", "ticket");
  button.type = "button";
  button.title = "More about this movie";

  const details = el("span", "details");
  details.append(
    el("span", "title", m.t),
    el("span", "facts", facts(m, 2)),
    el("span", "reason", reason)
  );
  button.append(poster(m), details, el("span", "stub", "TICKET " + String(number).padStart(2, "0")));
  button.addEventListener("click", () => openAbout(i));

  const li = el("li");
  li.style.animationDelay = Math.min(number, 12) * 0.05 + "s"; // so the last tickets aren't late
  li.append(button);
  return li;
}

function showTickets(behavior) {
  // the bar is sticky, so it can't be the thing to scroll to
  if (!bar.hidden) bar.parentElement.scrollIntoView({ behavior, block: "start" });
}

// Changes the page like a projector changes the slide (the movement is in style.css). The tickets
// are below the box office, so they come in from below, and going back brings it in from above.
function moveFilm(change, back = false) {
  document.documentElement.classList.toggle("back", back);
  const transition = document.startViewTransition(change);
  transition.ready
    .then(() => {
      const frame = document.getAnimations().find((a) => a.animationName === "frame-in");
      audio.clack(0.66 * frame.effect.getTiming().duration / 1000); // the frame lands at 66%, see style.css
    })
    .catch(() => {}); // the browser skips the movement when the page is hidden
}

// Runs when the keyboard of a phone has closed. Before that the page is half covered, so on Android the
// film started over an empty screen.
function whenKeyboardCloses(run) {
  const view = window.visualViewport; // the part of the page above the keyboard
  const covered = () => view && document.documentElement.clientHeight - view.height * view.scale > 120; // more than the address bar
  if (!covered()) return run();
  const done = () => {
    view.removeEventListener("resize", check);
    clearTimeout(timer);
    requestAnimationFrame(() => requestAnimationFrame(run)); // the whole page is drawn once first
  };
  const check = () => covered() || done();
  const timer = setTimeout(done, 700); // in case it stays open
  view.addEventListener("resize", check);
}

// Older browsers just scroll, and so does Safari, where the page crashed in the middle of the movement.
// Every browser on an iPhone is Safari inside, and they all say Apple here.
const safari = navigator.vendor.startsWith("Apple");
const filmMoves = () => Boolean(document.startViewTransition) && !safari && !calm.matches;

function changeTickets(update) {
  const moves = filmMoves();
  tickets.classList.toggle("still", moves);
  if (moves) {
    moveFilm(() => {
      update();
      showTickets("instant");
    });
  } else {
    update();
    showTickets("smooth");
  }
}

document.getElementById("exit").addEventListener("click", () => {
  if (filmMoves()) moveFilm(() => scrollTo({ top: 0, behavior: "instant" }), true);
  else scrollTo({ top: 0, behavior: calm.matches ? "instant" : "smooth" });
});

// Puts a new list of tickets on the page. list is [[place in movies, reason], ...]
function showList(text, list, withGenres = false) {
  changeTickets(() => {
    heading.textContent = text;
    genre.hidden = !withGenres;
    bar.hidden = !list.length;
    tickets.replaceChildren(...list.map(([i, reason], n) => ticket(i, reason, n + 1)));
  });
  loadPlots(); // so they are ready when a ticket is clicked
}

function show(i) {
  const m = movies[i];
  window.record?.("search", { movie: m.i });
  query.value = m.t;
  query.blur(); // hides the keyboard on a phone
  closeSuggestions();
  showNotice(m.s.length ? "" : "Not enough data for this movie.");
  const text = `${m.s.length} movies like ${m.t}${m.y ? ` (${m.y})` : ""}`;
  whenKeyboardCloses(() => showList(text, m.s.map((j) => [j, reasons(m, movies[j])])));
}

query.addEventListener("input", () => {
  showNotice("");
  suggest();
});
query.addEventListener("focus", () => {
  query.select();
});
query.addEventListener("blur", closeSuggestions);

query.addEventListener("keydown", (e) => {
  if (e.key === "Escape") return closeSuggestions();
  if ((e.key !== "ArrowDown" && e.key !== "ArrowUp") || suggestions.hidden) return;
  e.preventDefault();
  const n = found.length;
  if (e.key === "ArrowDown") active = (active + 1) % n;
  else active = active <= 0 ? n - 1 : active - 1;
  [...suggestions.children].forEach((li, k) => li.setAttribute("aria-selected", String(k === active)));
  suggestions.children[active].scrollIntoView({ block: "nearest" });
});

form.addEventListener("submit", (e) => {
  e.preventDefault();
  if (!movies.length || !query.value.trim()) return;
  const choice = search(movies, query.value)[Math.max(active, 0)];
  if (choice !== undefined) return show(choice);
  window.record?.("missing", { text: query.value });
  closeSuggestions();
  tickets.replaceChildren();
  bar.hidden = true;
  showNotice("That movie isn't on the list. Check the spelling or try another one.");
});

const loaded = fetch("data.json", { cache: "no-cache" }) // always asks for the newest list
  .then((r) => {
    if (!r.ok) throw new Error(r.status);
    return r.json();
  })
  .then((d) => {
    movies = d.movies;
    document.getElementById("tmdb").hidden = d.demo;
    if (query.value) suggest();
  })
  .catch(() => showNotice("Movies couldn't load. Please refresh the page."));

window.recordVisit?.();
