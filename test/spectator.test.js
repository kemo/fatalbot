// Regression tests for the marks on Dust II. Use the local level only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { csbihMissing, loadCore, loadLevel } from '../hosts/csbih/load.js';
import { csbihHost } from '../hosts/csbih/adapter.js';
import { searchCount } from '../src/nav.js';
import { noiseAim } from '../src/watch.js';

const skip = csbihMissing('de_dust2') ?? false;
const core = skip ? null : await loadCore();

function session() {
  const level = loadLevel(core, 'de_dust2', { v16: false });
  const world = new core.world.World(level.hulls, { rules: level.rules, nav: level.nav });
  const host = csbihHost(core, world, level, { seed: 17 });
  return { world, host, brain: host.brain };
}

test('a sound below A comes from the incoming path, even with a shorter drop from A', { skip }, () => {
  const { brain } = session();
  for (const [origin, point] of [
    [[438, 2125, 132], [-409, 2203, -92]],
    [[718, 2515, 132], [-595, 2130, -92]],
  ]) {
    const s = { noise: { point, kind: 'step', at: 1, reactAt: 1, attends: true } };
    brain.searchAt = searchCount(brain.nav);
    const view = noiseAim({ brain, s, me: { origin, eye: 17 }, searchAt: brain.searchAt, time: 1 });
    assert.ok(view && view.pitch >= 0 && view.pitch < 15);
  }
});

test('the last T dies, the CT runs at once, holds use and takes a nearby upgrade', { skip }, () => {
  const { world, host } = session();
  const controller = host.controller(1, { profile: { walkShare: 1, knifeRun: 0 } });
  const ct = world.addPlayer({ id: 1, team: 'CT', origin: [-1192, 2207, 36], yaw: -165, weapon: 'deagle', weapons: ['knife'], controller });
  const other = world.addPlayer({ id: 2, team: 'T', origin: [-2100, 1900, 36] });
  world.freezeUntil = 0;
  world.bomb = { state: 'planted', origin: [-1570, 2530, 0], explodeAt: 19.4, plantedAt: -15.6, busy: null };
  host.heard([{ type: 'planted', at: world.bomb.origin }]);
  world.step();
  other.alive = false;
  world.step();
  assert.equal(ct.lastCmd.weapon, 'knife');
  assert.ok(!ct.lastCmd.walk && !ct.lastCmd.reload);
  let started = null;
  while (world.time < 14 && world.bomb.state === 'planted') {
    world.step();
    if (world.bomb.busy) started ??= world.time;
    if (started) assert.ok(ct.lastCmd.use);
    else assert.ok(!ct.lastCmd.walk);
  }
  assert.ok(started && started < 3.2, String(started));
  assert.equal(world.bomb.state, 'defused');
  world.items.push({ id: 42, key: 'ak47', gun: { clip: 30, reserve: 0 }, pos: [-1580, 2444, 2], by: 2, t0: world.time });
  for (let i = 0; i < 480 && !ct.guns.has('ak47'); i++) world.step();
  assert.ok(ct.guns.has('ak47'));
});

test('a CT changes a full slot only at a visible upgrade with time left', { skip }, () => {
  for (const [name, seconds, swap] of [['ak47', 5, true], ['mac10', 5, false], ['ak47', 0.1, false]]) {
    const { world, host } = session();
    const controller = host.controller(1);
    const ct = world.addPlayer({ id: 1, team: 'CT', origin: [-1572, 2539, 36], yaw: -90, weapon: 'mp5', weapons: ['knife'], controller });
    world.freezeUntil = 0;
    world.bomb = { state: 'defused' };
    host.restartAt = () => seconds;
    world.items.push({ id: 42, key: name, gun: { clip: 30, reserve: 0 }, pos: [-1580, 2444, 2], by: 2, t0: 0 });
    for (let i = 0; i < seconds * 100 && !ct.guns.has(name); i++) world.step();
    assert.equal(ct.guns.has(name), swap);
    assert.equal(ct.guns.has('mp5'), !swap);
  }
});
