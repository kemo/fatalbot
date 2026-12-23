// What the teams know of a planted bomb that no event told (senses.js plantTold): the case of a retake server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { csbihMissing, loadCore, loadLevel } from '../hosts/csbih/load.js';
import { csbihHost } from '../hosts/csbih/adapter.js';

const skip = csbihMissing('de_dust2') ?? false;
const core = skip ? null : await loadCore();
const BOMB = [-1600, 2600, 0];

test('a bomb that the host puts down with no event (a retake server) is known at once, and its site only on such a server', { skip }, () => {
  for (const retake of [true, false]) {
    const level = loadLevel(core, 'de_dust2', { v16: false });
    const world = new core.world.World(level.hulls, { rules: level.rules, nav: level.nav, seed: 1 });
    const host = csbihHost(core, world, level, { seed: 1, retake });
    for (const [id, team, origin] of [[1, 'CT', [-448, 1856, -92]], [2, 'T', [-1572, 2539, 36]]]) world.addPlayer({ id, team, origin, yaw: 0, weapon: 'usp', weapons: ['knife'], controller: host.controller(id) });
    world.freezeUntil = 0;
    world.step();
    // The rules of retakes run after the step, and the caller clears the events: no bot gets one.
    world.bomb = { state: 'planted', origin: BOMB, explodeAt: 40, plantedAt: 0, busy: null };
    for (let i = 0; i < 60; i++) world.step();
    const { T, CT } = host.brain.teams;
    assert.equal(host.brain.debug(1).goal, 'search', 'the CT goes for the bomb');
    assert.equal(CT.bomb.point, null, 'nobody told the place');
    assert.equal(CT.bomb.site, retake ? T.bomb.site : null);
    assert.ok(Number.isInteger(T.bomb.site), 'the Ts know the site of their bomb');
  }
});
