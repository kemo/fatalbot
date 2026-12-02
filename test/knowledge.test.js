// What a bot knows of an enemy that it does not see: the calls of its team, the sounds, and the death of a
// teammate. Each is rough, as a player has it, and none follows the enemy through a wall.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBrain } from '../src/brain.js';
import { eyeOf, flat, hypot, toward, turn } from '../src/geometry.js';
import { approachPoint, noiseAim } from '../src/watch.js';
import { checkMap } from '../src/contract.js';
import { WALL_X, flatMap, flatPorts, player, run, runAll, twoFloors } from './support/flat-host.js';

// The wall (x = 320, y from -200 to 200) with the graph cut at it. East of it bot 1 sees the enemy; west of it
// bot 2 has the wall between itself and the enemy.
const SITES = [{ mins: [-700, -50, 0], maxs: [-600, 50, 72] }];
const walled = (seed, ids = [1, 2]) => {
  const brain = createBrain({ map: flatMap({ sites: SITES, size: 56, spawns: [-700, 700], wall: 200 }), ports: flatPorts(), seed });
  for (const id of ids) brain.join(id);
  return brain;
};
const ENEMY = [WALL_X + 200, 10, 36];
const seer = () => player(1, 'T', [WALL_X + 200, 350, 36], { own: true, yaw: -90 });
const mate = () => player(2, 'T', [100, 0, 36], { own: true, yaw: 180 });

test('a sighting reaches the team as a call: a rough place, said again once a second at most, and further off with its age', () => {
  const brain = walled(3);
  const team = brain.teams.T;
  const points = new Set();
  // The enemy stands in the sight of bot 1 for 3.5 s. Then bot 1 is gone, and nobody sees the enemy.
  const misses = [];
  runAll(brain, [1, 2], 800, (tick) => [{ ...seer(), alive: tick <= 350 }, mate(), player(9, 'CT', ENEMY)], undefined, (tick) => {
    const call = team.enemies.get(9);
    if (!call) return;
    if (tick <= 350) {
      points.add(call.point.join());
      assert.ok(flat(call.point, ENEMY) > 4 && flat(call.point, ENEMY) < 450, `the place is rough (${flat(call.point, ENEMY).toFixed(0)} units off)`);
    } else if (tick % 100 === 0) misses.push(flat(team.where(call, tick * 0.01), ENEMY));
  });
  // 3.5 s in sight: a call at the first sight and one for each second after it.
  assert.ok(points.size >= 3 && points.size <= 4, `${points.size} calls in 3.5 s`);
  // Out of sight nobody calls: the place that the team holds lies further off with each second.
  assert.ok(misses.length >= 4);
  for (let i = 1; i < misses.length; i++) assert.ok(misses[i] > misses[i - 1] + 20, `the miss grows (${misses.map((m) => m.toFixed(0))})`);
});

test('the bot that sees an enemy keeps its own exact sight, and its teammate behind a wall has the call only', () => {
  const brain = walled(3);
  runAll(brain, [1, 2], 200, () => [seer(), mate(), player(9, 'CT', ENEMY)]);
  assert.deepEqual(brain.bots.get(1).s.lastSeen, ENEMY);
  assert.equal(brain.bots.get(2).s.lastSeen, null);
  assert.equal(brain.bots.get(2).s.target, null);
});

// A runner behind a long wall, heard and never seen, at the height `z`: the places that bot 1 heard, one for each step.
const heardPlaces = (brain, z, ticks = 200) => {
  const places = new Map();
  run(brain, 1, ticks, (tick) => {
    const e = player(2, 'CT', [WALL_X + 200, -300 + tick * 2.5, z]);
    e.velocity = [0, 250, 0];
    const n = brain.bots.get(1).s.noise;
    if (n?.heard) places.set(n.heard.join(), n.heard);
    return [player(1, 'T', [-300, 0, 36], { own: true, yaw: 180 }), e];
  });
  return [...places.values()];
};

test('a heard place lies on a floor of the graph near it: the ears do not tell the height of a sound', () => {
  const map = twoFloors(flatMap({ size: 56 }), 200);
  assert.deepEqual(checkMap(map), []);
  let upper = 0;
  let lower = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const brain = createBrain({ map, ports: flatPorts({ half: 5000 }), seed });
    brain.join(1);
    // The runner is on the upper floor (a floor's origin is 36 over it), 820 units off.
    for (const p of heardPlaces(brain, 236)) {
      assert.ok(p[2] === 36 || p[2] === 236, `the height ${p[2]} is a floor's`);
      if (p[2] === 236) upper++;
      else lower++;
    }
  }
  assert.ok(upper > lower && lower > 0, `on its own floor most of the time, not always (${upper} and ${lower})`);
});

test('the place of a sound that is over lies further off with each second', () => {
  const brain = createBrain({ map: flatMap({ size: 56 }), ports: flatPorts({ half: 5000 }), seed: 9 });
  brain.join(1);
  const off = [];
  // The enemy runs for a second behind the wall, then stands: no sound.
  run(brain, 1, 500, (tick) => {
    const e = player(2, 'CT', [WALL_X + 300, -300 + Math.min(tick, 100) * 2.5, 36]);
    e.velocity = [0, tick <= 100 ? 250 : 0, 0];
    const n = brain.bots.get(1).s.noise;
    if (n?.heard && tick > 150 && tick % 100 === 0) off.push(flat(n.point, n.heard));
    return [player(1, 'T', [0, 0, 36], { own: true, yaw: 180 }), e];
  });
  assert.ok(off.length >= 3);
  for (let i = 1; i < off.length; i++) assert.ok(off[i] > off[i - 1] + 20, `the miss grows (${off.map((m) => m.toFixed(0))})`);
});

test('a bot with no way to a heard enemy keeps its view: the sound does not turn it to the hidden place', () => {
  // The wall cuts the graph in two: no way leads to the runner behind it.
  const brain = createBrain({ map: flatMap({ size: 56, wall: 5000 }), ports: flatPorts({ half: 5000 }), seed: 9 });
  brain.join(1);
  let asked = 0;
  run(brain, 1, 200, (tick) => {
    const e = player(2, 'CT', [WALL_X + 150, -150 + tick * 2.5, 36]);
    e.velocity = [0, 250, 0];
    const { s, c } = brain.bots.get(1);
    if (tick > 1 && s.noise?.attends && c.time >= s.noise.reactAt) {
      asked++;
      assert.equal(noiseAim(c), null);
    }
    return [player(1, 'T', [0, 0, 36], { own: true, yaw: 180 }), e];
  });
  assert.ok(asked > 50, `the bot heard the runner and reacted (${asked} ticks)`);
});

test('the crosshair that waits for an enemy holds near the place where it comes out, not on it, and wider for an older sign', () => {
  // The enemy's place lies behind the wall: the way to it goes round the wall's end, and the eye sees a part of it.
  const point = [WALL_X + 200, 0, 36];
  const off = (seed, stale) => {
    const brain = walled(seed, [1]);
    run(brain, 1, 2, () => [player(1, 'T', [100, 0, 36], { own: true }), player(9, 'CT', [-800, 800, 36])]);
    const { c, s } = brain.bots.get(1);
    const eye = eyeOf(c.me);
    const held = approachPoint(c, eye, point, stale);
    const exact = [...s.approach.values()][0].aim;
    assert.ok(held && exact, 'the graph gives a place where the enemy comes into sight');
    assert.deepEqual(approachPoint(c, eye, point, stale + 5), held, 'one hold has one point');
    const [a, b] = [toward(eye, held), toward(eye, exact)];
    return hypot(turn(a.yaw - b.yaw), a.pitch - b.pitch);
  };
  const seeds = Array.from({ length: 40 }, (_, i) => i + 1);
  const fresh = seeds.map((seed) => off(seed, 0));
  const old = seeds.map((seed) => off(seed, 8));
  const mean = (list) => list.reduce((n, v) => n + v, 0) / list.length;
  assert.ok(fresh.every((d) => d > 0.01), 'never the exact place');
  assert.ok(fresh.every((d) => d < 6), `near it (${Math.max(...fresh).toFixed(1)} degrees at most)`);
  assert.ok(mean(fresh) > 0.6 && mean(fresh) < 2.5, `about a degree off (${mean(fresh).toFixed(2)})`);
  assert.ok(mean(old) > mean(fresh) * 1.8, `wider for a sign of 8 s (${mean(old).toFixed(2)} against ${mean(fresh).toFixed(2)})`);
});

test('an enemy that comes back into sight within a second gets a short new reaction: a part of the first one, never none', () => {
  // The enemy stands before the bot, is behind the wall for `gap` ticks from tick 200, and stands there again.
  const back = (seed, gap) => {
    const brain = createBrain({ map: flatMap(), ports: flatPorts(), seed });
    brain.join(1);
    const commands = run(brain, 1, 200 + gap + 100, (tick) => [player(1, 'T', [0, 0, 36], { own: true }), player(2, 'CT', tick > 200 && tick <= 200 + gap ? [WALL_X + 100, 0, 36] : [200, 0, 36])]);
    const first = commands.findIndex((c) => c.attack);
    const again = commands.findIndex((c, i) => i >= 200 + gap && c.attack);
    assert.ok(first >= 0 && again >= 0, 'it fires at the first sight and at the second');
    return { first: (first + 1) * 0.01, again: (again + 1 - (200 + gap)) * 0.01 };
  };
  for (let seed = 1; seed <= 12; seed++) {
    const { first, again } = back(seed, 50);
    // The default reaction is 0.28 s: 0.3 to 0.5 of it is 0.084 to 0.14 s, from the look that sees the enemy again.
    assert.ok(again >= 0.08, `seed ${seed}: the shot ${again.toFixed(2)} s after the enemy came back is too early`);
    assert.ok(again <= 0.3 && again < first, `seed ${seed}: a short reaction (${again.toFixed(2)} s; the first took ${first.toFixed(2)} s)`);
  }
  // Out of sight for under 0.15 s is no new sight: the fight goes on.
  assert.ok(back(1, 8).again < 0.08, 'a blink of the line of sight costs no reaction');
});
