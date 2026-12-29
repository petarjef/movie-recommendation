const form = document.querySelector(".board");
const query = document.getElementById("query");
const suggestions = document.getElementById("suggestions");
const tickets = document.getElementById("tickets");
const heading = document.getElementById("heading");
const notice = document.getElementById("notice");

let movies = [];
let found = [];
let active = -1;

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

function suggest() {
  found = search(movies, query.value);
  active = -1;
  suggestions.replaceChildren(
    ...found.map((i) => {
      const li = el("li");
      li.setAttribute("role", "option");
      li.append(el("span", "", movies[i].t), el("span", "", movies[i].y ?? ""));
      // pointerdown, so the click arrives before the field loses focus
      li.addEventListener("pointerdown", (e) => e.preventDefault());
      li.addEventListener("click", () => show(i));
      return li;
    })
  );
  suggestions.hidden = found.length === 0;
  query.setAttribute("aria-expanded", String(!suggestions.hidden));
}

function noPoster() {
  return el("div", "poster no-poster", "🍿");
}

function poster(m) {
  if (!m.p) return noPoster();
  const img = el("img", "poster");
  img.src = "https://image.tmdb.org/t/p/w342" + m.p;
  img.alt = "";
  img.loading = "lazy";
  img.addEventListener("error", () => img.replaceWith(noPoster()));
  return img;
}

function ticket(i, reason, number) {
  const m = movies[i];
  const button = el("button", "ticket");
  button.type = "button";
  button.title = "Find movies similar to this one";

  const facts = [m.y, m.r ? "★ " + m.r.toFixed(1) : null, m.g.slice(0, 2).join(", ")];
  const details = el("span", "details");
  details.append(
    el("span", "title", m.t),
    el("span", "facts", facts.filter(Boolean).join(" · ")),
    el("span", "reason", reason)
  );
  button.append(poster(m), details, el("span", "stub", "TICKET " + String(number).padStart(2, "0")));
  button.addEventListener("click", () => show(i));

  const li = el("li");
  li.style.animationDelay = Math.min(number, 12) * 0.05 + "s"; // so the last tickets aren't late
  li.append(button);
  return li;
}

// Changes the page like a projector changes the slide: the old one slides down and the new one
// comes in from above (the movement is in style.css). Older browsers just scroll to the tickets.
function changeSlide(update) {
  const slides = document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  tickets.classList.toggle("still", Boolean(slides));
  if (!slides) {
    update();
    heading.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  const transition = document.startViewTransition(() => {
    update();
    heading.scrollIntoView({ behavior: "instant", block: "start" });
  });
  transition.ready
    .then(() => {
      const frame = document.getAnimations().find((a) => a.animationName === "frame-in");
      audio.clack(0.66 * frame.effect.getTiming().duration / 1000); // the frame lands at 66%, see style.css
    })
    .catch(() => {}); // the browser skips the movement when the page is hidden
}

function show(i) {
  const m = movies[i];
  query.value = m.t;
  query.blur(); // hides the keyboard on a phone
  closeSuggestions();
  showNotice(m.s.length ? "" : "Not enough data for this movie.");
  changeSlide(() => {
    heading.textContent = `${m.s.length} movies like ${m.t}${m.y ? ` (${m.y})` : ""}`;
    heading.hidden = !m.s.length;
    tickets.replaceChildren(...m.s.map((j, n) => ticket(j, reasons(m, movies[j]), n + 1)));
  });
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
  closeSuggestions();
  tickets.replaceChildren();
  heading.hidden = true;
  showNotice("That movie isn't on the list. Check the spelling or try another one.");
});

fetch("data.json", { cache: "no-cache" }) // always asks for the newest list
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
