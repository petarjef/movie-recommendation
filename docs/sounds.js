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

// A small brass desk bell: a few pure tones, the high ones die out first
function bellSound(rate) {
  const tones = [[2350, 1, 0.5], [2358, 0.5, 0.45], [6370, 0.35, 0.2], [11980, 0.12, 0.08]]; // Hz, volume, seconds
  const samples = new Float32Array(rate * 2.5).map((_, i) => {
    const t = i / rate;
    const hit = noise() * 0.4 * Math.exp(-t / 0.002);
    const ring = tones.reduce((sum, [hz, volume, fade]) => sum + volume * Math.sin(2 * Math.PI * hz * t) * Math.exp(-t / fade), 0);
    return hit + ring * Math.min(1, t / 0.001);
  });
  return fullVolume(samples);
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

if (typeof module !== "undefined") module.exports = { bellSound, clackSound, popSound, projectorSound };
