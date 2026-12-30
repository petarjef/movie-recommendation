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

// How a thing sounds when it is hit: every [Hz, volume, seconds] is one tone that it rings with
function ringing(hits, rate, tones) {
  const sound = new Float32Array(hits.length);
  for (const [hz, volume, seconds] of tones) {
    const w = (2 * Math.PI * hz) / rate;
    const keep = Math.exp(-1 / (seconds * rate));
    let y1 = 0, y2 = 0;
    for (let i = 0; i < hits.length; i++) {
      const y = hits[i] * Math.sin(w) + 2 * keep * Math.cos(w) * y1 - keep * keep * y2;
      [y2, y1] = [y1, y];
      sound[i] += volume * y;
    }
  }
  return fullVolume(sound);
}

// Adds one hit. It rises and falls over some time, so it has no sharp edge, and a longer one sounds softer
function addHit(hits, rate, at, volume, seconds) {
  const start = Math.round(at * rate);
  const length = Math.round(seconds * rate);
  for (let i = 0; i < length; i++) hits[start + i] += (volume / length) * Math.sin((Math.PI * i) / length) ** 2;
}

// The echo of the lobby: four delays that repeat, where the high tones fade first, and two that blur them
function addEcho(samples, rate, volume, seconds) {
  const echo = new Float32Array(samples.length);
  for (const delay of [0.0297, 0.0371, 0.0411, 0.0437]) {
    const d = Math.round(delay * rate);
    const keep = 0.001 ** (delay / seconds);
    const line = new Float32Array(samples.length);
    let soft = 0;
    for (let i = 0; i < samples.length; i++) {
      const old = i < d ? 0 : line[i - d];
      soft += 0.35 * (old - soft);
      line[i] = samples[i] + keep * soft;
      echo[i] += old / 4;
    }
  }
  for (const delay of [0.005, 0.0017]) {
    const d = Math.round(delay * rate);
    const line = new Float32Array(samples.length);
    for (let i = 0; i < samples.length; i++) {
      const old = i < d ? 0 : line[i - d];
      line[i] = echo[i] + 0.7 * old;
      echo[i] = old - 0.7 * line[i];
    }
  }
  return samples.map((s, i) => s + volume * echo[i]);
}

// The staff door, a heavy one: the handle clicks quietly, the hinges creak while it opens,
// the door moves some air, and it stops with a soft thud
function doorSound(rate) {
  const length = Math.round(rate * 1.45);
  const [MOVE, STOP] = [0.2, 1.05]; // seconds, the same as the opening of #door in style.css
  const wood = [[118, 0.35, 0.045], [186, 0.6, 0.035], [274, 0.9, 0.028], [402, 1, 0.022], [590, 1, 0.017],
    [845, 0.8, 0.012], [1230, 0.55, 0.008], [1790, 0.3, 0.006], [2600, 0.12, 0.004]];
  const handle = [[210, 0.35, 0.012], [365, 0.8, 0.01], [640, 1, 0.007], [1090, 0.8, 0.0045], [1870, 0.4, 0.0028]]; // too short to ring
  const floor = [[64, 0.8, 0.08], [104, 0.9, 0.06], [172, 0.9, 0.04], [290, 0.6, 0.025], [470, 0.35, 0.015], [820, 0.15, 0.008]];

  const clicks = new Float32Array(length);
  addHit(clicks, rate, 0, 0.35, 0.0011);
  addHit(clicks, rate, 0.095, 1, 0.0009);

  // a hinge sticks and slips many times a second, and faster while the door moves faster
  const slips = new Float32Array(length);
  let drift = 0, grip = 1;
  for (let t = MOVE; t < STOP - 0.03; ) {
    const speed = Math.sin(Math.PI * ((t - MOVE) / (STOP - MOVE)) ** 0.8);
    drift = 0.85 * drift + 0.15 * noise();
    grip = 0.8 * grip + 0.2 * (0.4 + Math.random() * 1.2);
    addHit(slips, rate, t, speed ** 0.7 * grip * (0.85 + Math.random() * 0.3), 0.0009);
    t += (1 + noise() * 0.035) / ((22 + 62 * speed) * (1 + 0.5 * drift));
  }

  const air = new Float32Array(length);
  let a = 0, b = 0, low = 0;
  for (let i = 0; i < length; i++) {
    const share = (i / rate - MOVE) / 0.95;
    const speed = share > 0 && share < 1 ? Math.sin(Math.PI * share) ** 2 : 0;
    a += (0.04 + 0.09 * speed) * (noise() - a);
    b += (0.04 + 0.09 * speed) * (a - b);
    low += 0.004 * (b - low);
    air[i] = (b - low) * speed;
  }

  const stop = new Float32Array(length);
  addHit(stop, rate, STOP, 1, 0.003);
  addHit(stop, rate, STOP + 0.04, 0.25, 0.002);

  const parts = [[ringing(clicks, rate, handle), 0.3], [ringing(slips, rate, wood), 0.42], [fullVolume(air), 0.2], [ringing(stop, rate, floor), 0.8]];
  const door = new Float32Array(length).map((_, i) => parts.reduce((sum, [samples, volume]) => sum + volume * samples[i], 0));
  const fade = 0.2 * rate;
  return fullVolume(addEcho(door, rate, 0.55, 0.9).map((s, i) => s * Math.min(1, (length - i) / fade) ** 2));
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

if (typeof module !== "undefined") module.exports = { clackSound, doorSound, popSound, projectorSound, registerSound };
