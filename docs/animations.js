// The projector reels turn, popcorn jumps out of the kettle and the bell shakes when it is rung.
// Drawn on a canvas over the image.
(() => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const lobby = document.querySelector(".lobby");
  const picture = lobby.querySelector("img");
  const bell = document.getElementById("bell");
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
  let rungAt = -Infinity;
  bell.addEventListener("click", () => (rungAt = performance.now()));

  // For half a second the bell shakes and sends out two little waves on each side
  function drawBell(t, density) {
    const age = Math.max(0, (t - rungAt) / 500);
    if (age >= 1) return;
    const [x, y, w, h] = [bell.offsetLeft, bell.offsetTop, bell.offsetWidth, bell.offsetHeight].map((v) => v * density);
    const scale = picture.naturalWidth / canvas.width;
    ctx.save();
    ctx.translate(x + w / 2, y + h);

    ctx.save();
    ctx.rotate(0.09 * Math.sin(age * 45) * (1 - age));
    ctx.beginPath();
    ctx.ellipse(0, 0, w / 2, h * 1.02, 0, Math.PI, 0);
    ctx.clip();
    ctx.drawImage(picture, x * scale, y * scale, w * scale, h * scale, -w / 2, -h, w, h);
    ctx.restore();

    ctx.strokeStyle = `rgba(255, 214, 130, ${1 - age})`;
    ctx.lineWidth = w * 0.05;
    ctx.lineCap = "round";
    for (const radius of [0.65, 0.9]) {
      for (const direction of [0, Math.PI]) {
        ctx.beginPath();
        ctx.arc(0, -h * 0.5, w * (radius + age * 0.35), direction - 0.6, direction + 0.6);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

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
    drawBell(t, density);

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
