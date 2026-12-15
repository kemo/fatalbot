// The shape of a round: the first death, the plant and the numbers at it, the Ts in a site.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buyTable, shapeOf, shapeTable } from '../hosts/csbih/rounds.js';
import { STEP } from '../hosts/csbih/strategies.js';

// Two sites; the Ts walk east to site 0. A lane is a player's place each STEP seconds, null once dead.
const zones = { sites: [{ mid: [1000, 0, 36], mins: [900, -100, 0], maxs: [1100, 100, 72] }, { mid: [-1000, 0, 36], mins: [-1100, -100, 0], maxs: [-900, 100, 72] }], spawn: { T: [0, -2000, 36], CT: [0, 2000, 36] } };
const lane = (from, to, steps, dieAt = Infinity) => Array.from({ length: steps }, (_, i) => (i >= dieAt ? null : [from[0] + ((to[0] - from[0]) * i) / (steps - 1), from[1] + ((to[1] - from[1]) * i) / (steps - 1), 36, 0]));
/** A round of 60 s: `tDie` and `ctDie` give the step at which each player of a side dies. */
const round = (winner, plant, tDie = [], ctDie = []) => ({
  seconds: 60, winner, plant, buy: { T: 'full', CT: 'full' },
  T: [0, 1, 2, 3, 4].map((i) => lane([i * 40, -2000], [1000 + i * 30, 0], 31, tDie[i])),
  CT: [0, 1, 2, 3, 4].map((i) => lane([i * 40, 2000], [1000 + i * 30, 300], 31, ctDie[i])),
});

test('the shape of a round: the first death, the numbers at the plant, the Ts in the site', () => {
  // A CT dies at step 5 (10 s), a T at step 10, a second CT at step 12. The plant is at 50 s (step 25).
  const s = shapeOf(zones, round('T', { t: 50, at: [1010, 5, 0] }, [10], [5, 12]));
  assert.deepEqual(s.first, { side: 'CT', t: 5 * STEP });
  assert.deepEqual(s.plant, { t: 50, T: 4, CT: 3 });
  assert.equal(s.site, 0);
  // At second 16 the CTs are on their way: 1700 units and more from the site that they run to.
  assert.equal(s.ctOut, 1);
  assert.ok(s.te > 20 && s.te <= 60, 'a T stood in the site');
  assert.equal(s.entry.T, 4);
  assert.ok(s.entry.tAtSite >= 1 && s.later.tAtSite >= s.entry.tAtSite, 'more Ts are in the site 10 s later');
  // The Ts win after the plant; a round with no count of the players left at its end tells no save.
  assert.equal(s.saved, null);
  assert.equal(shapeOf(zones, { ...round('T', { t: 50, at: [1010, 5, 0] }, [10], [5, 12]), left: { T: 4, CT: 2 } }).saved, 2);
  assert.equal(s.tsAtBomb, null);
  // A plant at 30 s: 10 s later (step 20) four Ts live, at 1000 units and more from a bomb at the other site.
  const far = shapeOf(zones, round('CT', { t: 30, at: [-1000, 0, 0] }, [10], [5, 12]));
  assert.equal(far.saved, null);
  assert.deepEqual(far.tsAtBomb, [0, 4]);
  // A T and a CT die in one step: no side died first.
  assert.equal(shapeOf(zones, round('T', null, [5], [5])).first.side, 'both');
  // No death before second 10: the round has no quiet part from second 16 on.
  assert.deepEqual(s.quiet, { T: [0, 0, 0], CT: [0, 0, 0] });
  // With the first death at second 24, each player walks four steps of 2 s from second 16 on (the CT that dies
  // then three), each of 65 to 75 units: no stand, all small steps.
  const walked = shapeOf(zones, round('T', null, [], [12, 13])).quiet;
  assert.deepEqual(walked, { T: [20, 0, 20], CT: [19, 0, 19] });
  // After that death the round goes on to its end at step 30: the steps of the living players count apart.
  const after = shapeOf(zones, round('T', null, [], [12, 13])).loud;
  assert.deepEqual(after, { T: [90, 0, 90], CT: [54, 0, 54] });
  // Two CTs dead at second 24 with one T dead: no side is two ahead before the plant.
  assert.equal(s.ahead, null);
  // Three Ts die at steps 4 to 7 (before second 20): the CTs are two ahead when the state is first read.
  assert.equal(shapeOf(zones, round('CT', { t: 50, at: [1010, 5, 0] }, [4, 6, 7], [20])).ahead, 'CT');
  assert.equal(shapeOf(zones, round('T', null, [], [12, 13])).ahead, 'T');
  // The Ts die on the way: no plant, no site.
  const stopped = shapeOf(zones, round('CT', null, [8, 8, 8, 8, 8]));
  assert.deepEqual([stopped.plant, stopped.site, stopped.entry], [null, null, null]);
});

test('the table of many shapes: shares of the wins by the first death and by the plant', () => {
  const shapes = [
    shapeOf(zones, round('T', { t: 50, at: [1010, 5, 0] }, [], [5, 12])),
    shapeOf(zones, round('T', { t: 50, at: [1010, 5, 0] }, [10], [5])),
    shapeOf(zones, round('CT', { t: 50, at: [1010, 5, 0] }, [4, 6, 7], [20])),
    shapeOf(zones, round('CT', null, [8, 8, 8, 8, 8])),
  ];
  const table = Object.fromEntries(shapeTable(shapes).map(([title, value]) => [title, value]));
  assert.equal(table.Rounds, 4);
  assert.equal(table['The Ts win'], 0.5);
  assert.equal(table['The first death is a CT'], 0.5);
  assert.equal(table['The Ts win after a CT died first'], 1);
  assert.equal(table['The Ts win after a T died first'], 0);
  assert.equal(table['Rounds with a plant'], 0.75);
  assert.equal(table['The Ts win with no plant'], 0);
  // At the three plants: 5 against 3, 4 against 4, 2 against 4.
  assert.ok(Math.abs(table['Plants with two or more Ts ahead'] - 1 / 3) < 1e-9);
  assert.ok(Math.abs(table['Plants with the sides level'] - 1 / 3) < 1e-9);
  assert.equal(table['The Ts win a plant with the CTs ahead'], 0);
  assert.equal(table['Rounds in which no T stood in a site'], 0.25);
  assert.equal(table['At second 16: the CTs further than 800 units from every site'], 1);
  // One round of the four has the CTs two ahead before its plant, and the CTs win it.
  assert.equal(table['Rounds in which the CTs were first 2 players ahead before a plant'], 0.25);
  assert.equal(table['A plant follows when the CTs were first 2 players ahead before a plant'], 1);
  assert.equal(table['The Ts win when the CTs were first 2 players ahead before a plant'], 0);
});

test('the buys of a side: by the result of the round before, and a new half starts the count again', () => {
  const r = (winner, T, CT) => ({ winner, buy: { T, CT } });
  // A half of five rounds, then a half that starts on pistols.
  const match = [r('T', 'pistol', 'pistol'), r('T', 'force', 'pistol'), r('CT', 'full', 'pistol'), r('T', 'full', 'full'), r('T', 'full', 'force'), r('CT', 'pistol', 'pistol'), r('CT', 'pistol', 'force')];
  const table = buyTable([match]);
  const row = (side, when) => table.find((x) => x.side === side && x.when === when);
  assert.equal(row('CT', 'all').rounds, 7);
  assert.ok(Math.abs(row('CT', 'all').pistol - 4 / 7) < 1e-9);
  // The CTs lost rounds 1 and 2, won round 3, lost round 4: their buys of rounds 2, 3, 4 and 5.
  assert.deepEqual([row('CT', 'after 1 loss').rounds, row('CT', 'after 1 loss').pistol, row('CT', 'after 1 loss').force], [2, 0.5, 0.5]);
  assert.deepEqual([row('CT', 'after 2 losses').rounds, row('CT', 'after 2 losses').pistol], [1, 1]);
  // Round 6 starts a half: it counts for no row but 'all'. Round 7 follows a win of the CTs, as round 4 does.
  assert.deepEqual([row('CT', 'after a win').rounds, row('CT', 'after a win').full, row('CT', 'after a win').force], [2, 0.5, 0.5]);
  assert.equal(row('CT', 'after 3 losses or more').rounds, 0);
  // The Ts lost rounds 3 and 6: their buys of rounds 4 and 7.
  assert.deepEqual([row('T', 'after 1 loss').rounds, row('T', 'after 1 loss').full, row('T', 'after 1 loss').pistol], [2, 0.5, 0.5]);
  assert.equal(row('T', 'after a win').rounds, 3);
});

test('the nearest teammate at second 16 counts height and needs all five players', () => {
  const r = round('T', null, [], [5]);
  const points = [[0, 0, 36], [300, 0, 436], [800, 0, 436], [900, 0, 436], [1200, 0, 436]];
  r.T.forEach((lane, i) => { lane[16 / STEP] = points[i]; });
  const shape = shapeOf(zones, r);
  assert.deepEqual(shape.spacing, { T: [500, 500, 100, 100, 300], CT: [] });
  const table = Object.fromEntries(shapeTable([shape]));
  assert.equal(table['At second 16: T with five alive, median distance to nearest teammate'], 300);
  assert.equal(table['At second 16: T with five alive, teammate within 400 units'], 0.6);
  assert.equal(table['At second 16: CT with five alive, rounds'], 0);
});
