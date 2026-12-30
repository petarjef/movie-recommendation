// The film movement for Safari, where the page crashes in the middle of a view transition, and for older browsers.
// It looks the same as the one in style.css, but the parts of the page are moved: the old frame goes out,
// the new one comes in, and the edges of the film (#film) come over them.
const FILM_TIME = 950; // the same as --time in style.css
let stopFilm; // ends the movement that is still going on

function moveByHand(change, back) {
  stopFilm?.();
  const lobby = document.querySelector(".lobby");
  const main = bar.parentElement;
  const film = document.getElementById("film");
  const height = innerHeight;
  const way = back ? 1 : -1; // down or up
  const top = (part) => part.getBoundingClientRect().top;
  const before = { lobby: top(lobby), main: top(main), bar: top(bar) };
  const hadTickets = tickets.children.length > 0;

  // too close to the top for a whole new frame
  if (back && before.main > height * 0.1) return scrollTo({ top: 0, behavior: "smooth" });

  // the old tickets are about to be replaced, so the old frame takes them with it
  let old;
  if (!back && hadTickets && before.main < height) {
    old = document.createElement("div");
    old.className = "old-frame";
    old.inert = true;
    const page = main.cloneNode(false);
    page.style.marginTop = before.main + "px";
    const oldBar = bar.cloneNode(true);
    oldBar.style.cssText = `position: relative; top: ${before.bar - before.main}px`;
    const list = tickets.cloneNode(false);
    list.append(...tickets.children);
    page.append(oldBar, list);
    old.append(page);
  }

  const root = document.documentElement;
  root.style.overflowAnchor = "none"; // or Safari scrolls the other way, to keep the moving tickets where they were
  change();
  if (bar.hidden) return (root.style.overflowAnchor = ""); // nothing was found, so there is no new frame
  if (old) document.body.append(old);

  const animations = [];
  const run = (part, frames) => {
    const steps = frames.map(([offset, y, easing = "linear"]) => ({ offset, easing, transform: `translateY(${y}px)` }));
    animations.push(part.animate(steps, { duration: FILM_TIME, fill: "backwards" }));
  };
  const ease = "cubic-bezier(0.6, 0, 0.3, 1)";
  const goOut = (part, from) => run(part, [[0, from], [0.2, from, ease], [0.66, from + way * 1.08 * height], [1, from + way * 1.08 * height]]);
  const comeIn = (part) =>
    run(part, [[0, way * -1.06 * height], [0.2, way * -1.06 * height, ease], [0.66, way * 0.02 * height], [0.73, way * -0.01 * height], [0.8, 0], [1, 0]]);

  // the page has already scrolled, so an old part first goes back to where it was on the screen
  if (back) {
    const shift = before.main - top(main);
    const stuck = before.bar - before.main - (top(bar) - top(main)); // the bar was held at the top of the screen
    main.style.clipPath = `inset(${-before.main}px -20px ${main.offsetHeight + before.main - height}px)`; // only what was on the screen
    comeIn(lobby);
    goOut(main, shift);
    run(bar, [[0, stuck], [1, stuck]]);
  } else {
    if (before.lobby > -lobby.offsetHeight) goOut(lobby, before.lobby - top(lobby));
    if (old) goOut(old, 0);
    comeIn(main);
  }
  film.classList.add("moving");
  lobby.classList.toggle("first", !hadTickets);
  audio.clack((0.66 * FILM_TIME) / 1000); // the frame lands at 66%

  stopFilm = () => {
    stopFilm = undefined;
    animations.forEach((a) => a.cancel());
    old?.remove();
    main.style.clipPath = root.style.overflowAnchor = "";
    film.classList.remove("moving");
    lobby.classList.remove("first");
  };
  const stop = stopFilm;
  animations[0].finished.then(() => stopFilm === stop && stop()).catch(() => {});
}
