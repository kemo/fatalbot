// What a bot knows of an enemy that it does not see: the calls of its team, the sounds, and the death of a
// teammate. Each is rough, as a player has it, and none follows the enemy through a wall.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBrain } from '../src/brain.js';
import { flat } from '../src/geometry.js';
import { WALL_X, flatMap, flatPorts, player, runAll } from './support/flat-host.js';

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
