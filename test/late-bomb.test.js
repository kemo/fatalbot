// A CT that is too late for the defuse, on de_dust2: it runs from the blast in time, also from an enemy that it sees.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { csbihMissing, loadCore, loadLevel } from '../hosts/csbih/load.js';
import { csbihHost } from '../hosts/csbih/adapter.js';
import { distancesTo, nearestNode, nodePoint } from '../src/nav.js';

const skip = csbihMissing('de_dust2') ?? false;
const core = skip ? null : await loadCore();
const BOMB = [-1600, 2600, 0];
const flat = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** One CT near the bomb with `left` s to the blast, and a T in its sight that stands and cannot die. Null with no such T place. */
function play({ left, kit = false, retake = false, seed = 1 }) {
  const level = loadLevel(core, 'de_dust2', { v16: false });
  const world = new core.world.World(level.hulls, { rules: level.rules, nav: level.nav, seed });
  const host = csbihHost(core, world, level, { seed, retake });
  const { nav, ports } = host.brain;
  const ways = distancesTo(nav, nearestNode(nav, [BOMB[0], BOMB[1], 36], 6));
  const about = Array.from({ length: nav.count }, (_, i) => i).filter((i) => ways[i] > 60 && ways[i] < 500).map((i) => nodePoint(nav, i));
  const at = about[(seed * 7919) % about.length];
  const seen = about.filter((p) => flat(p, at) > 200 && ports.traceLine([at[0], at[1], at[2] + 17], [p[0], p[1], p[2] + 17]) >= 1);
  if (!seen.length) return null;
  const to = seen[(seed * 104729) % seen.length];
  const ct = world.addPlayer({ id: 1, team: 'CT', origin: at, yaw: (Math.atan2(to[1] - at[1], to[0] - at[0]) * 180) / Math.PI, weapon: 'm4a1', weapons: ['knife', 'usp'], controller: host.controller(1) });
  ct.kit = kit;
  const t = world.addPlayer({ id: 9, team: 'T', origin: to });
  world.freezeUntil = 0;
  world.bomb = { state: 'planted', origin: BOMB, explodeAt: left, plantedAt: 0, busy: null };
  host.heard([{ type: 'planted', at: BOMB }]);
  let shots = 0;
  while (world.bomb.state === 'planted') {
    t.health = 100;
    world.step();
    for (const e of world.events) if (e.type === 'shot' && e.player === 1) shots++;
    world.events.length = 0;
  }
  return { ct, shots };
}

test('a CT with no time for a defuse gets out of the blast with an enemy in its sight', { skip }, () => {
  for (const retake of [false, true]) {
    const runs = Array.from({ length: 12 }, (_, i) => play({ left: 9, retake, seed: i + 1 })).filter(Boolean);
    assert.ok(runs.length >= 10);
    const alive = runs.filter((r) => r.ct.alive).length;
    // The T that stands in the way can stop one or two of them. With the fight before the run nobody lived.
    assert.ok(alive >= runs.length * 0.8, `retake ${retake}: ${alive} of ${runs.length} CTs live`);
    // The seconds that the run does not need are for the fight.
    assert.ok(runs.some((r) => r.shots > 0), 'some of them fire before they run');
  }
});
