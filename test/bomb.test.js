// The play about the bomb: the gates of a bomb (sites.js gatesOf).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBrain } from '../src/brain.js';
import { flat } from '../src/geometry.js';
import { gatesOf } from '../src/sites.js';
import { WALL_X, flatMap, flatPorts, frameAt, player, runAll } from './support/flat-host.js';

// The Ts come from the east round the two ends of a wall (x = 320, y from -500 to 500). The bomb lies west of it.
const HALF = 500;
const SITES = [{ mins: [-1000, 900, 0], maxs: [-900, 1000, 72] }, { mins: [-1000, -1000, 0], maxs: [-900, -900, 72] }];
const BOMB = [100, 0, 0];
const brainWith = (ids, seed = 3) => {
  const brain = createBrain({ map: flatMap({ size: 80, sites: SITES, spawns: [1100, -1100], wall: HALF }), ports: flatPorts({ half: HALF }), seed });
  for (const id of ids) brain.join(id);
  return brain;
};
const lies = (origin = BOMB) => ({ state: 'dropped', carrier: null, origin, explodeAt: null, defuser: null, arming: null });
const carried = { state: 'carried', carrier: 9, origin: null, explodeAt: null, defuser: null, arming: null };
const T = player(9, 'T', [1100, 0, 36]);
// The CTs move as their goals say: 2.4 units a tick on the straight line, and round the wall never (they stay west of it).
function play(brain, ids, ticks, starts, bomb, after = () => {}) {
  const at = new Map(ids.map((id, i) => [id, [...starts[i]]]));
  return runAll(brain, ids, ticks, () => [...ids.map((id) => player(id, 'CT', at.get(id), { own: true })), T], (tick) => ({ bomb: bomb(tick) }), (tick) => {
    for (const id of ids) {
      const { point } = brain.debug(id);
      const o = at.get(id);
      const d = point ? flat(point, o) : 0;
      if (d > 3) for (const k of [0, 1]) o[k] += ((point[k] - o[k]) / d) * 2.4;
    }
    after(tick, at);
  });
}

test('the gates of a bomb are every way to it, also the long one, and they lie apart', () => {
  const brain = brainWith([1]);
  const gates = gatesOf(brain, [600, 0, 0]).map((g) => g.point);
  assert.ok(gates.some((p) => p[1] > 200) && gates.some((p) => p[1] < -200), 'round both ends of the wall');
  for (const a of gates) for (const b of gates) assert.ok(a === b || flat(a, b) >= 250);
  assert.deepEqual(gatesOf(brain, [600, 0, 0]).map((g) => g.point), gates);
});
