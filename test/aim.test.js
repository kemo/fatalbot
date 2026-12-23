// The hand in a fight (aim.js hand): the crosshair wanders about its point as the recorded players' does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PROFILE } from '../src/brain.js';
import { hand, startHand } from '../src/aim.js';
import { seeded } from '../src/random.js';

/** The error of the view to the side (degrees) in each tick of a fight of `seconds` with an enemy that stands. */
function fightWith({ distance = 750, drift = DEFAULT_PROFILE.drift, zoom = 0, fires = false, seconds = 60, seed = 1 } = {}) {
  const me = { yaw: 20, pitch: 5, velocity: [0, 0, 0], onGround: true };
  const c = { me, own: { zoom }, s: {}, skill: { ...DEFAULT_PROFILE, drift }, time: 0, dt: 0.01, random: seeded(seed) };
  startHand(c);
  const errors = [];
  for (let i = 0; i < seconds * 100; i++) {
    c.time = i / 100;
    if (fires) c.s.firedAt = c.time;
    const cmd = {};
    const off = hand(c, cmd, 0, 0, distance);
    assert.ok(off >= Math.abs(cmd.yaw) - 1e-9, 'the bot sees the whole error');
    me.yaw = cmd.yaw;
    me.pitch = cmd.pitch;
    if (c.time > 1) errors.push(cmd.yaw);
  }
  return errors;
}
const spread = (a) => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length);
const step = (a, n) => spread(a.slice(n).map((x, i) => x - a[i]));

test('the crosshair drifts about an enemy that stands, on and off its body, and is never locked', () => {
  const errors = fightWith();
  const s = spread(errors);
  assert.ok(s > 0.35 && s < 0.75, `the spread to the side: ${s.toFixed(2)}`);
  assert.ok(spread(fightWith({ drift: 0 })) < 0.5 * s, 'the drift makes the most of it');
  // Half of a second in one place would be a lock.
  let longest = 0;
  for (let a = 0, b = 0; b < errors.length; b++) {
    while (Math.max(...errors.slice(a, b + 1)) - Math.min(...errors.slice(a, b + 1)) > 0.35) a++;
    longest = Math.max(longest, b - a);
  }
  assert.ok(longest < 100, `the longest rest: ${longest} ticks`);
});

test('the drift is slow: a wander, no shake', () => {
  const errors = fightWith();
  assert.ok(step(errors, 40) > 3 * step(errors, 5), `${step(errors, 5).toFixed(2)} in 0.05 s, ${step(errors, 40).toFixed(2)} in 0.4 s`);
});

test('the drift is smaller on a far enemy and through a scope', () => {
  assert.ok(spread(fightWith({ distance: 300 })) > 1.3 * spread(fightWith({ distance: 750 })));
  assert.ok(spread(fightWith({ distance: 1500 })) < 0.85 * spread(fightWith({ distance: 750 })));
  assert.ok(spread(fightWith({ zoom: 1 })) < 0.75 * spread(fightWith()));
});

test('the hand holds on while the gun fires: the drift is about half', () => {
  assert.ok(spread(fightWith({ fires: true })) < 0.65 * spread(fightWith()));
});
