// How one kernel moves inside the machine. Coordinates are fractions of the glass: x left to right, y top to bottom.
const GRAVITY = 2.6;

// top edge of the pile: highest in the middle
function pileTop(x) {
  return 0.93 - 0.38 * Math.exp(-(((x - 0.5) / 0.28) ** 2));
}

function newKernel(random = Math.random) {
  const side = random() < 0.5 ? -1 : 1;
  const fromPile = random() < 0.25; // now and then one jumps out of the pile
  const x = 0.5 + side * (0.06 + random() * 0.14);
  return {
    x,
    y: fromPile ? pileTop(x) : 0.24 + random() * 0.05, // otherwise it flies over the edge of the kettle
    vx: side * (0.05 + random() * 0.5),
    vy: -(0.25 + random() * 0.75),
    angle: random() * 6.28,
    spin: (random() - 0.5) * 14,
    sprite: Math.floor(random() * 6),
    size: 0.8 + random() * 0.45,
    age: 0,
    resting: null, // seconds it has been lying on the pile
    opacity: 1,
  };
}

// the "pop": a grain turns into a full kernel in a fifth of a second, going slightly over its real size
function growth(k) {
  const t = k.age / 0.18;
  if (t >= 1) return 1;
  return t < 0.6 ? 0.3 + (t / 0.6) * 1.0 : 1.3 - ((t - 0.6) / 0.4) * 0.3;
}

// Moves the kernel by dt seconds. Returns false when it should be removed.
function move(k, dt) {
  k.age += dt;
  if (k.resting !== null) {
    k.resting += dt;
    k.opacity = Math.max(0, Math.min(1, (1.1 - k.resting) / 0.4));
    return k.resting < 1.1;
  }
  k.vy += GRAVITY * dt;
  k.x += k.vx * dt;
  k.y += k.vy * dt;
  k.angle += k.spin * dt;
  if (k.x < 0.06 || k.x > 0.94) { // bounces off the glass
    k.x = Math.min(0.94, Math.max(0.06, k.x));
    k.vx *= -0.6;
  }
  if (k.y < 0.04) {
    k.y = 0.04;
    k.vy *= -0.4;
  }
  const ground = pileTop(k.x);
  if (k.vy > 0 && k.y >= ground) {
    k.y = ground;
    k.resting = 0;
  }
  return true;
}

if (typeof module !== "undefined") module.exports = { newKernel, move, pileTop, growth };
