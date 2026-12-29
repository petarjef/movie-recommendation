// The sounds of the lobby, computed here so the site needs no audio files.
// Each function returns the samples of one sound. Works in the browser and in Node (for the tests).
const FRAMES_PER_SECOND = 16; // the same speed as the reels in animations.js

const noise = () => Math.random() * 2 - 1;

// Keeps only the part of the sound around one pitch
function bandpass(samples, rate, hz, q) {
  const w = (2 * Math.PI * hz) / rate;
  const a = Math.sin(w) / (2 * q);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  const pass = (x) => {
    const y = (a * (x - x2) + 2 * Math.cos(w) * y1 - (1 - a) * y2) / (1 + a);
    [x2, x1, y2, y1] = [x1, x, y1, y];
    return y;
  };
  samples.forEach(pass); // the first round only warms up the filter, so a loop has no seam
  return samples.map(pass);
}

function fullVolume(samples) {
  const peak = samples.reduce((max, s) => Math.max(max, Math.abs(s)), 0);
  return samples.map((s) => s / peak);
}

// One kernel popping: a short crack with a little thump under it
function popSound(rate) {
  const fade = 0.006 + Math.random() * 0.006;
  const length = Math.round(rate * 0.1);
  const crack = new Float32Array(length * 2).map((_, i) => (i < length ? 0 : noise() * Math.exp(-(i - length) / rate / fade)));
  const filtered = fullVolume(bandpass(crack, rate, 900 + Math.random() * 1100, 1.1).slice(length));
  const thump = 170 + Math.random() * 80;
  return fullVolume(filtered.map((s, i) => {
    const t = i / rate;
    return s + 0.5 * Math.sin(2 * Math.PI * thump * t) * Math.exp(-t / 0.012);
  }));
}

// The film gate closing on a new frame: a metal click, a second one right after it, and a low thud
function clackSound(rate) {
  const length = Math.round(rate * 0.2);
  const clicks = new Float32Array(length * 2);
  for (const [at, volume, fade] of [[0, 1, 0.004], [0.028, 0.45, 0.006]]) {
    const start = length + Math.round(at * rate);
    for (let i = 0; i < rate * 0.05; i++) clicks[start + i] += noise() * volume * Math.exp(-i / rate / fade);
  }
  const metal = fullVolume(bandpass(clicks, rate, 1500, 0.9).slice(length));
  return fullVolume(metal.map((s, i) => {
    const t = i / rate;
    return s + 0.8 * Math.sin(2 * Math.PI * 130 * t) * Math.exp(-t / 0.022);
  }));
}

// An old cash register, "ka-ching": the keys click, the bell rings, the drawer rolls out, hits its end and the coins jump
function registerSound(rate) {
  const length = Math.round(rate * 1.4);
  const bell = [[1975, 1, 0.3], [1983, 0.45, 0.27], [5350, 0.4, 0.13], [9900, 0.14, 0.05]]; // Hz, volume, seconds
  const [BELL, DRAWER, END] = [0.15, 0.2, 0.42]; // when each part starts, in seconds
  const coins = Array.from({ length: 9 }, () => [END + 0.01 + Math.random() * 0.22, 4200 + Math.random() * 4300, 0.04 + Math.random() * 0.07]);

  const hits = new Float32Array(length);
  for (const [at, volume, fade] of [[0, 0.7, 0.005], [0.06, 1, 0.012], [END, 0.9, 0.012]]) {
    for (let i = 0; i < rate * 0.08; i++) hits[Math.round(at * rate) + i] += noise() * volume * Math.exp(-i / rate / fade);
  }
  const metal = fullVolume(bandpass(hits, rate, 1300, 0.7));
  const wheels = fullVolume(bandpass(new Float32Array(length).map(noise), rate, 420, 0.8));

  const ring = (t, hz, fade) => (t < 0 ? 0 : Math.sin(2 * Math.PI * hz * t) * Math.exp(-t / fade) * Math.min(1, t / 0.0008));
  return fullVolume(metal.map((s, i) => {
    const t = i / rate;
    let sum = s * 0.55 + 0.6 * ring(t - END, 95, 0.045);
    if (t > DRAWER && t < END) sum += wheels[i] * 0.22 * ((t - DRAWER) / (END - DRAWER));
    for (const [hz, volume, fade] of bell) sum += 0.6 * volume * ring(t - BELL, hz, fade);
    for (const [at, hz, volume] of coins) sum += volume * ring(t - at, hz, 0.035);
    return sum;
  }));
}

// Two seconds of film running through a projector, made to be looped: the claw clicks twice per frame over a quiet motor
function projectorSound(rate) {
  const frame = rate / FRAMES_PER_SECOND;
  const length = rate * 2;
  const clicks = new Float32Array(length);
  for (let n = 0; n < length / frame; n++) {
    for (const [at, volume, fade] of [[0, 0.85 + Math.random() * 0.15, 0.005], [0.42, 0.35, 0.004]]) {
      const start = Math.round((n + at) * frame);
      for (let i = 0; i < rate * 0.03; i++) clicks[start + i] += noise() * volume * Math.exp(-i / rate / fade);
    }
  }
  const claw = fullVolume(bandpass(clicks, rate, 1900, 0.8));
  const air = fullVolume(bandpass(new Float32Array(length).map(noise), rate, 700, 0.6));
  return fullVolume(claw.map((s, i) => s + air[i] * 0.1 + 0.05 * Math.sin((2 * Math.PI * 96 * i) / rate)));
}

if (typeof module !== "undefined") module.exports = { clackSound, popSound, projectorSound, registerSound };
