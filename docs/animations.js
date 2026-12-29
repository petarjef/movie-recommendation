// The projector reels turn and popcorn jumps out of the kettle. Drawn on a canvas over the image.
(() => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const lobby = document.querySelector(".lobby");
  const picture = lobby.querySelector("img");
  const canvas = document.createElement("canvas");
  canvas.className = "motion";
  canvas.setAttribute("aria-hidden", "true");
  lobby.querySelector("picture").after(canvas);
  const ctx = canvas.getContext("2d");

  const tall = matchMedia("(max-aspect-ratio: 9/10)"); // the same breakpoint as in <picture>
  const version = new URL(document.currentScript.src).search; // ?v=... from index.html
  const load = (src) => Object.assign(new Image(), { src: src + version });
  const ready = (image) => image.complete && image.naturalWidth > 0;
  const sprites = load("popcorn.png");
  const strips = {};
  let places;
  let kernels = [];
  let visible = true;
  let last = 0;
  let untilNext = 0;

  function frame(t) {
    requestAnimationFrame(frame);
    const dt = Math.min((t - last) / 1000, 0.05);
    last = t;
    if (!visible) return;

    const view = tall.matches ? "tall" : "wide";
    const { reels, popcorn: machine } = places[view];
    const density = Math.min(window.devicePixelRatio || 1, 2);
    const W = Math.round(picture.clientWidth * density);
    const H = Math.round(picture.clientHeight * density);
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    ctx.clearRect(0, 0, W, H);

    const strip = strips[view];
    if (ready(strip)) {
      const width = strip.naturalWidth / reels.frames;
      const n = Math.floor(t / 62.5) % reels.frames; // 16 frames a second
      ctx.drawImage(strip, n * width, 0, width, strip.naturalHeight,
        reels.x * W, reels.y * H, reels.w * W, reels.h * H);
    }

    if (!ready(sprites)) return;
    untilNext -= dt;
    while (untilNext <= 0) {
      kernels.push(newKernel());
      if (Math.random() < 0.6) audio.pop();
      untilNext += 0.03 + Math.random() * 0.15;
    }
    kernels = kernels.filter((k) => move(k, dt));
    const size = machine.w * W * (view === "tall" ? 0.17 : 0.13);
    for (const k of kernels) {
      const s = size * k.size * growth(k);
      ctx.save();
      ctx.globalAlpha = k.opacity;
      ctx.translate((machine.x + k.x * machine.w) * W, (machine.y + k.y * machine.h) * H);
      ctx.rotate(k.angle);
      ctx.drawImage(sprites, k.sprite * 64, 0, 64, 64, -s / 2, -s / 2, s, s);
      ctx.restore();
    }
  }

  // nothing is drawn once the image is scrolled off the screen (saves battery)
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    audio.setLevel(entry.intersectionRatio); // quieter as it scrolls away
  }, { threshold: [0, 0.02, 0.2, 0.4, 0.6, 0.8, 1] }).observe(lobby);

  fetch("animations.json" + version)
    .then((r) => r.json())
    .then((d) => {
      places = d;
      for (const view in d) strips[view] = load(d[view].reels.image);
      requestAnimationFrame(frame);
    })
    .catch(() => {}); // the site still works without the animation
})();
