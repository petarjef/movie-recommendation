// Grain like on 35 mm film: a tile of noise over the whole page that moves 24 times a second.
(() => {
  const N = 220;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = N;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const image = ctx.createImageData(N, N);
  const d = image.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.random() + Math.random() - 1; // from -1 to 1, mostly close to zero
    d[i] = d[i + 1] = d[i + 2] = v > 0 ? 255 : 0; // a light or a dark grain
    d[i + 3] = Math.abs(v) * 255;
  }
  ctx.putImageData(image, 0, 0);

  const layer = document.createElement("div");
  layer.className = "grain";
  layer.setAttribute("aria-hidden", "true");
  layer.style.backgroundImage = `url(${canvas.toDataURL()})`;
  document.body.append(layer);
})();
