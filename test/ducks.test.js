// The ducked links of the graph (nav.js duckLinks) and the walk over one (walk.js): the window of site B on de_dust2 and
// the room under a wagon of de_train. The recorded players use both (docs/measures/2026-12-23-situations.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { csbihMissing, loadCore, loadLevel } from '../hosts/csbih/load.js';
import { csbihHost } from '../hosts/csbih/adapter.js';
import { DUCK, nodePoint } from '../src/nav.js';

const skipOf = (map) => csbihMissing(map) ?? false;
const core = skipOf('de_dust2') ? null : await loadCore();

function session(map) {
  const level = loadLevel(core, map, { v16: false });
  const world = new core.world.World(level.hulls, { rules: level.rules, nav: level.nav });
  const host = csbihHost(core, world, level, { seed: 17 });
  return { level, world, host, nav: host.brain.nav };
}

function ducked(nav) {
  const links = [];
  for (let i = 0; i < nav.count; i++) for (let e = nav.offsets[i]; e < nav.offsets[i + 1]; e++) if (nav.kinds[e] === DUCK) links.push([nodePoint(nav, i), nodePoint(nav, nav.to[e])]);
  return links;
}

test('the graph gets a ducked link through the window of B, both ways, and the arrays of the host stay as they are', { skip: skipOf('de_dust2') }, () => {
  const { level, nav } = session('de_dust2');
  const links = ducked(nav);
  assert.ok(links.length >= 2 && links.length <= 8, `${links.length} links`);
  for (const link of links) for (const p of link) assert.ok(p[0] > -1420 && p[0] < -1210 && p[1] > 2620 && p[1] < 2720, `a link at ${p}`);
  assert.ok(links.some(([a, b]) => a[0] > b[0]) && links.some(([a, b]) => a[0] < b[0]), 'both ways');
  assert.equal(nav.to.length, level.nav.to.length + links.length);
  assert.ok(level.nav.kinds.every((k) => k < DUCK));
});

for (const [map, bomb, from, other, passes] of [
  ['de_dust2', [-1700, 2700, 0], [-1190, 2570, 170], [1200, 2600, 132], (o) => o[0] < -1300 && o[0] > -1360 && o[1] > 2620],
  ['de_train', [640, 700, -220], [640, 250, -188], [-1500, -1400, -250], (o) => o[1] > 470 && o[1] < 520],
]) {
  test(`a CT goes ducked over the link of ${map} and stands up behind it`, { skip: skipOf(map) }, () => {
    const { world, host } = session(map);
    const ct = world.addPlayer({ id: 1, team: 'CT', origin: from, yaw: 0, weapon: 'm4a1', weapons: ['knife'], kit: true, controller: host.controller(1) });
    world.addPlayer({ id: 2, team: 'T', origin: other });
    world.freezeUntil = 0;
    world.bomb = { state: 'planted', origin: bomb, explodeAt: 40, plantedAt: 5, busy: null };
    host.heard([{ type: 'planted', at: bomb }]);
    let through = null;
    let up = null;
    for (let i = 0; i < 700 && up === null; i++) {
      world.step();
      if (through === null && passes(ct.body.origin)) {
        through = i;
        assert.ok(ct.body.ducked, 'the box is ducked in the gap');
      }
      if (through !== null && !ct.body.ducked && !passes(ct.body.origin)) up = i;
    }
    assert.ok(through !== null && through < 450, `through the gap at tick ${through}`);
    assert.ok(up !== null, 'the bot stands up behind the gap');
  });
}
