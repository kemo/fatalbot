// The ducked links of the graph (nav.js duckLinks) and the walk over one (walk.js): the window of site B on de_dust2 and
// the room under a wagon of de_train. The recorded players use both (docs/measures/2026-12-23-situations.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { csbihMissing, loadCore, loadLevel } from '../hosts/csbih/load.js';
import { csbihHost } from '../hosts/csbih/adapter.js';
import { pathToFileURL } from 'node:url';
import { csbihRoot } from '../hosts/csbih/load.js';
import { flatMap } from './support/flat-host.js';
import { DUCK, JUMP, WALK, findPath, nearestNode, nodePoint } from '../src/nav.js';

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

test('a walk up a slope that is too steep to stand on is closed: the way to the ledge of the window goes over the jump', { skip: skipOf('de_dust2') }, () => {
  const { nav, host } = session('de_dust2');
  const out = { fraction: 1, startSolid: false, end: [0, 0, 0], normal: [0, 0, 0] };
  const path = findPath(nav, nearestNode(nav, [-1000, 2300, 0], 8, 200), nearestNode(nav, [-1248, 2656, 180], 2, 30), nav.count);
  assert.ok(path, 'a way up');
  for (const [i, { point: [x, y, z], kind }] of path.entries()) {
    host.ports.traceLine([x, y, z], [x, y, z - 64], out);
    const up = i > 0 && kind === WALK && z > path[i - 1].point[2] + 1;
    assert.ok(!up || out.normal[2] <= 0 || out.normal[2] >= 0.7, `a walk up onto a steep floor at ${x},${y},${z}`);
  }
  assert.ok(path.some((n) => n.kind === JUMP));
});

test('a bot goes out of B through the window too: it jumps over the sill that a ducked walk does not climb', { skip: skipOf('de_dust2') }, () => {
  for (const from of [[-1376, 2656, 164], [-1376, 2688, 164]]) {
    const { world, host, nav } = session('de_dust2');
    const ct = world.addPlayer({ id: 1, team: 'CT', origin: from, yaw: 0, weapon: 'm4a1', weapons: ['knife'], controller: host.controller(1) });
    world.addPlayer({ id: 2, team: 'T', origin: [-600, -700, 200] });
    world.freezeUntil = 0;
    const post = { point: nodePoint(nav, nearestNode(nav, [-1216, 2656, 180], 2, 30)), site: 0, watch: null };
    let out = null;
    for (let i = 0; i < 500 && out === null; i++) {
      host.brain.teams.CT.plan?.posts.set(1, post);
      world.step();
      if (ct.body.origin[0] > -1280) out = world.time;
    }
    assert.ok(out !== null && ct.body.origin[1] > 2600, `from ${from}: at ${ct.body.origin.map(Math.round)}`);
    assert.ok(out < 4, `from ${from}: outside after ${out.toFixed(1)} s`);
  }
});

test('one jump takes the ducked box over a high sill below a low ceiling', { skip: skipOf('de_dust2') }, async () => {
  const { boxLevel } = await import(pathToFileURL(`${csbihRoot()}/test/support/boxes.js`).href);
  for (const [sill, ceiling] of [[32, 80], [32, 72], [32, 70], [24, 62]]) {
    // A wall with a gap in it; behind the wall the floor lies as high as the sill.
    const { nav } = flatMap({ size: 64, wall: 490 });
    for (let i = 0; i < nav.count; i++) if (nav.xyz[i * 3] >= 320) nav.xyz[i * 3 + 2] = 36 + sill;
    for (let i = 0; i < nav.count; i++) for (let e = nav.offsets[i]; e < nav.offsets[i + 1]; e++) if (nav.xyz[i * 3 + 2] < nav.xyz[nav.to[e] * 3 + 2]) nav.kinds[e] = JUMP;
    const boxes = [[[-4000, -4000, -64], [4000, 4000, 0]], [[306, -3000, 0], [2500, 3000, sill]], [[306, -490, ceiling], [333, 490, 256]]];
    const world = new core.world.World(boxLevel(boxes), { rules: { spawns: [] }, seed: 1, nav });
    const host = csbihHost(core, world, { map: 'de_x', nav, rules: world.rules }, { seed: 1, retake: true });
    assert.ok(ducked(host.brain.nav).length > 0, `sill ${sill}, ceiling ${ceiling}: a ducked link`);
    const ct = world.addPlayer({ id: 1, team: 'CT', origin: [64, 0, 37], yaw: 0, weapon: 'm4a1', weapons: ['knife'], kit: true, controller: host.controller(1, { profile: { jumpRate: 0 } }) });
    world.freezeUntil = 0;
    world.bomb = { state: 'planted', origin: [700, 0, sill], explodeAt: 35, plantedAt: 0, busy: null };
    let jumps = 0;
    for (let i = 0; i < 1500 && world.bomb.state === 'planted'; i++) {
      world.step();
      if (ct.lastCmd?.jump) jumps++;
    }
    assert.equal(world.bomb.state, 'defused', `sill ${sill}, ceiling ${ceiling}: at ${ct.body.origin.map(Math.round)}`);
    assert.ok(jumps <= 2, `sill ${sill}, ceiling ${ceiling}: ${jumps} jumps`);
  }
});
