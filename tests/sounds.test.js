const test = require("node:test");
const assert = require("node:assert");
const { bellSound, clackSound, popSound, projectorSound } = require("../docs/sounds.js");

const RATE = 44100;
const peak = (samples, from = 0, to = samples.length) => {
  let max = 0;
  for (let i = from; i < to; i++) max = Math.max(max, Math.abs(samples[i]));
  return max;
};
// how strong one frequency is in the sound
const strength = (samples, hz) => {
  let re = 0, im = 0;
  samples.forEach((s, i) => {
    re += s * Math.cos((2 * Math.PI * hz * i) / RATE);
    im += s * Math.sin((2 * Math.PI * hz * i) / RATE);
  });
  return Math.hypot(re, im);
};

test("every sound uses the full volume without distorting", () => {
  for (const sound of [bellSound(RATE), clackSound(RATE), popSound(RATE), projectorSound(RATE)]) {
    assert.ok(Math.abs(peak(sound) - 1) < 1e-6);
  }
});

test("bell rings at one clear pitch and slowly dies out", () => {
  const bell = bellSound(RATE);
  assert.ok(strength(bell, 2350) > 5 * strength(bell, 1800));
  assert.ok(peak(bell, RATE * 0.5, RATE * 0.6) > 0.1);
  assert.ok(peak(bell, bell.length - 400) < 0.01);
});

test("pop is short and starts at once", () => {
  const pop = popSound(RATE);
  assert.ok(pop.length < RATE * 0.12);
  assert.ok(peak(pop, 0, RATE * 0.01) > 0.5);
  assert.ok(peak(pop, pop.length - 50) < 0.01);
});

test("clack is a sharp hit with a low thud, not a ringing tone", () => {
  const clack = clackSound(RATE);
  assert.ok(clack.length <= RATE * 0.2);
  assert.ok(peak(clack, 0, RATE * 0.01) > 0.5);
  assert.ok(peak(clack, RATE * 0.12) < 0.05);
  assert.ok(strength(clack, 130) > 3 * strength(clack, 400));
});

test("no two pops are the same", () => {
  assert.notDeepStrictEqual(popSound(RATE), popSound(RATE));
});

test("projector clicks once for every frame of the film", () => {
  const film = projectorSound(RATE);
  const frame = RATE / 16;
  assert.strictEqual(film.length % frame < 1, true);
  for (let n = 0; n < film.length / frame - 1; n++) {
    const start = Math.round(n * frame);
    const click = peak(film, start, start + RATE * 0.008);
    const rest = peak(film, start + Math.round(frame * 0.8), start + Math.round(frame * 0.98));
    assert.ok(click > 2 * rest, `frame ${n}: click ${click}, rest ${rest}`);
  }
});
