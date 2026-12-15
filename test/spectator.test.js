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
