// The way of the CTs to a planted bomb (tactics.js retake, walk.js splitWay) on de_dust2: two ways in, and the site of the
// attack for a plant that nobody saw.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { csbihMissing, loadCore, loadLevel } from '../hosts/csbih/load.js';
import { csbihHost } from '../hosts/csbih/adapter.js';

const skip = csbihMissing('de_dust2') ?? false;
const core = skip ? null : await loadCore();
const BOMB = [-1600, 2600, 0];

function session(seed, cts) {
  const level = loadLevel(core, 'de_dust2', { v16: false });
  const world = new core.world.World(level.hulls, { rules: level.rules, nav: level.nav, seed });
  const host = csbihHost(core, world, level, { seed });
  const players = cts.map((origin, i) => world.addPlayer({ id: i + 1, team: 'CT', origin, yaw: 180, weapon: 'm4a1', weapons: ['knife', 'usp'], controller: host.controller(i + 1) }));
  // A T far away that stands: the round goes on.
  world.addPlayer({ id: 9, team: 'T', origin: [-600, -700, 200] });
  world.freezeUntil = 0;
  return { world, host, brain: host.brain, players };
}

test('two CTs that come from mid to a bomb at B part: one through the doors, the other through the window', { skip }, () => {
  for (let seed = 1; seed <= 4; seed++) {
    const { world, host, players } = session(seed, [[-620, 2150, -92], [-540, 2110, -92]]);
    world.bomb = { state: 'planted', origin: BOMB, explodeAt: 40, plantedAt: 5, busy: null };
    host.heard([{ type: 'planted', at: BOMB }]);
    const by = new Map();
    for (let i = 0; i < 1000 && by.size < 2; i++) {
      world.step();
      for (const p of players) {
        const [x, y] = p.body.origin;
        if (!by.has(p.id) && x < -1310) by.set(p.id, y > 2600 ? 'window' : 'doors');
      }
    }
    assert.deepEqual([...by.values()].sort(), ['doors', 'window'], `seed ${seed}`);
  }
});

test('one CT alone takes the short way', { skip }, () => {
  const { world, host, players } = session(1, [[-620, 2150, -92]]);
  world.bomb = { state: 'planted', origin: BOMB, explodeAt: 40, plantedAt: 5, busy: null };
  host.heard([{ type: 'planted', at: BOMB }]);
  for (let i = 0; i < 600 && players[0].body.origin[0] > -1310; i++) world.step();
  assert.ok(players[0].body.origin[0] <= -1310 && players[0].body.origin[1] < 2400, String(players[0].body.origin));
});

test('after a plant that nobody saw, a CT goes to the site of the attack, not to the nearest one', { skip }, () => {
  for (const [rotate, side] of [[1, 'far'], [null, 'near']]) {
    const { world, brain, players } = session(3, [[448, 2112, -92]]);
    world.bomb = { state: 'planted', origin: [9000, 9000, 9000], explodeAt: 40, plantedAt: 5, busy: null };
    world.step();
    const { bombSites } = brain.map;
    const mid = (k) => [0, 1].map((i) => (bombSites[k].mins[i] + bombSites[k].maxs[i]) / 2);
    const gap = (k) => Math.hypot(mid(k)[0] - players[0].body.origin[0], mid(k)[1] - players[0].body.origin[1]);
    const [near, far] = gap(0) < gap(1) ? [0, 1] : [1, 0];
    const team = brain.teams.CT;
    team.bomb = { state: 'planted', point: null, site: null, time: world.time };
    team.plan = { ...(team.plan ?? {}), posts: team.plan?.posts ?? new Map(), leans: new Map(), rotate: rotate === null ? null : { site: far, at: world.time, seen: world.time } };
    world.step();
    const { goal, point } = brain.debug(1);
    assert.equal(goal, 'search');
    const want = mid(side === 'far' ? far : near);
    assert.ok(Math.hypot(point[0] - want[0], point[1] - want[1]) < 500, `${side}: ${point}`);
  }
});
