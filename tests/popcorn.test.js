const test = require("node:test");
const assert = require("node:assert");
const { newKernel, move, pileTop, growth } = require("../docs/popcorn.js");

// a repeatable "random" sequence, so the test always does the same thing
function sequence(seed) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

test("a kernel stays in the machine, lands on the pile and disappears", () => {
  const random = sequence(42);
  for (let n = 0; n < 300; n++) {
    const k = newKernel(random);
    let alive = true;
    let landed = false;
    for (let i = 0; i < 600 && alive; i++) {
      alive = move(k, 1 / 60);
      assert.ok(k.x >= 0 && k.x <= 1, "x " + k.x);
      assert.ok(k.y >= 0 && k.y <= 1, "y " + k.y);
      if (k.resting !== null) landed = true;
    }
    assert.ok(landed);
    assert.ok(!alive);
  }
});

test("the pile is highest in the middle", () => {
  assert.ok(pileTop(0.5) < pileTop(0.1)); // y grows downwards
});

test("a kernel pops: it starts tiny and grows right away", () => {
  const k = newKernel(sequence(7));
  assert.ok(growth(k) < 0.5);
  for (let i = 0; i < 15; i++) move(k, 1 / 60);
  assert.strictEqual(growth(k), 1);
});
