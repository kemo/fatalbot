// The arena's own rules, without a level: what a tool plays for a pairing of kinds.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addMeasures, commandPart, gauge, measureLine, ordersOf, standLines, summarize, timeCommand } from '../hosts/csbih/arena.js';

test('two kinds play each side on a seed, and one kind against itself plays the seed once', () => {
  assert.deepEqual(ordersOf('fatal', 'ref'), [['fatal', 'ref'], ['ref', 'fatal']]);
  assert.deepEqual(ordersOf('fatal', 'ref', false), [['fatal', 'ref']]);
  // The same kinds and the same seed give the same match: a second order would count each round two times.
  assert.deepEqual(ordersOf('fatal', 'fatal'), [['fatal', 'fatal']]);
});

test('the head share counts the kills with a gun only, and the plants of a kind count its rounds as the Ts', () => {
  const core = { hull: { HULL_POINT: 0, newTrace: () => ({}), traceBox: () => {} } };
  const players = new Map([1, 2, 3, 4].map((id) => [id, { id, team: id <= 2 ? 'T' : 'CT' }]));
  const g = gauge(core, { players, time: 0 }, (id) => (id <= 2 ? 'fatal' : 'ref'), ['fatal', 'ref']);
  g.events([
    { type: 'kill', killer: 1, victim: 3, weapon: 'ak47', headshot: true },
    { type: 'kill', killer: 1, victim: 4, weapon: 'deagle', headshot: true },
    { type: 'kill', killer: 2, victim: 3, weapon: 'knife', headshot: true },
    { type: 'kill', killer: 2, victim: 4, weapon: 'hegrenade', headshot: false },
  ]);
  assert.match(measureLine('fatal', g.measure.fatal), /kills 4 deaths 0 headshots 100\.0% of 2 gun kills/);

  const round = (planted) => ({ winner: 'T', reason: 'x', seconds: 60, planted, kills: { T: 0, CT: 0 } });
  const match = (T, CT, plants) => ({ sides: { T, CT }, rounds: [round(plants > 0), round(plants > 1), round(false), round(false)], measure: {}, ticks: 1, stepMs: 0 });
  const s = summarize([match('fatal', 'ref', 2), match('ref', 'fatal', 0)]);
  assert.match(measureLine('fatal', s.measure.fatal), /G4 plants as the Ts 50\.0% of 4 rounds/);
  assert.match(measureLine('ref', s.measure.ref), /G4 plants as the Ts 0\.0% of 4 rounds/);
});

test('the cost of the commands gives the p99 and the count of the slow ones, and two runs add up', () => {
  const core = { hull: { HULL_POINT: 0, newTrace: () => ({}), traceBox: () => {} } };
  const blank = () => gauge(core, { players: new Map(), time: 0 }, () => 'fatal', ['fatal']).measure.fatal;
  const [a, b] = [blank(), blank()];
  for (let i = 0; i < 490; i++) [a, b].forEach((m) => timeCommand(m, 0.1));
  for (let i = 0; i < 10; i++) [a, b].forEach((m) => timeCommand(m, 3));
  // 980 commands of 0.1 ms and 20 of 3 ms: the p99 lies in the bin of 3 ms (bins of 4.4%).
  const sum = addMeasures({}, { fatal: a });
  addMeasures(sum, { fatal: b });
  const m = sum.fatal;
  assert.equal(m.commands, 1000);
  assert.ok(commandPart(m, 0.99) >= 3 && commandPart(m, 0.99) < 3 * 1.05, `p99 ${commandPart(m, 0.99)}`);
  assert.ok(commandPart(m, 0.5) >= 0.1 && commandPart(m, 0.5) < 0.1 * 1.05);
  assert.match(measureLine('fatal', m), /p99 3\.\d+ ms, over 2 ms 20 of 1000, the longest 3\.0 ms/);
});

test('a stand spell is a living player within 48 units for 6 s or more, with its cause as a person sees it', () => {
  // A level whose box trace stops at once at a wall (model 0) for a player at x under 0, and at a door (a brush
  // model) for one at x over 500.
  const hull = { HULL_POINT: 0, HULL_STAND: 1, HULL_DUCK: 3, newTrace: () => ({ fraction: 1, model: -1, startSolid: false }) };
  hull.traceBox = (level, kind, from, to, tr) => {
    tr.fraction = kind !== 0 && (from[0] < 0 || from[0] > 500) ? 0 : 1;
    tr.model = tr.fraction < 1 ? (from[0] > 500 ? 7 : 0) : -1;
  };
  const player = (id, x, cmd, state = {}) => ({ id, team: 'T', alive: true, yaw: 0, pitch: 0, lastCmd: cmd, controller: { state }, body: { origin: [x, id * 100, 36], velocity: [0, 0, 0], eye: 17, onGround: true, onLadder: false, ducked: false } });
  const still = { forward: 0, side: 0 };
  const holder = player(1, 100, still, { lastGoal: 'site', walk: 'none' });
  const pusher = player(2, -100, { forward: 1, side: 0 }, { lastGoal: 'hunt', walk: 'way' });
  const atDoor = player(3, 600, { forward: 1, side: 0 }, { lastGoal: 'carry', walk: 'way' });
  const runner = player(4, 200, { forward: 1, side: 0 });
  const short = player(5, 300, still);
  const world = { players: new Map([holder, pusher, atDoor, runner, short].map((p) => [p.id, p])), time: 0, tickSeconds: 0.01, level: {} };
  const g = gauge({ hull }, world, () => 'fatal', ['fatal']);
  for (let tick = 1; tick <= 1000; tick++) {
    world.time = tick * 0.01;
    runner.body.origin[0] += 2;
    // This one stands 5 s, steps 60 units, and stands 5 s again: no spell of 6 s.
    if (tick === 500) short.body.origin[0] += 60;
    // The holder dies after 8 s: its spell ends there and counts.
    if (tick === 800) holder.alive = false;
    g.sample(true);
  }
  g.finish();
  const by = Object.fromEntries(g.stands.map((x) => [x.goal, x]));
  assert.equal(g.stands.length, 3);
  assert.equal(by.site.cause, 'hold');
  assert.equal(by.site.end, 'death');
  assert.ok(by.site.seconds > 7.5 && by.site.seconds < 8.5, `${by.site.seconds} s`);
  assert.equal(by.hunt.cause, 'stuck world');
  assert.equal(by.carry.cause, 'stuck model');
  assert.equal(by.carry.end, 'round');
  assert.deepEqual(by.carry.at, [600, 300, 36]);
  assert.ok(Math.abs(g.measure.fatal.stand - (by.site.seconds + by.hunt.seconds + by.carry.seconds)) < 1e-6);
  // The holder never moved its feet and never turned its view.
  assert.ok(by.site.still > 7.5 && by.site.turn === 0, `planted ${by.site.still} s, turn ${by.site.turn}`);
  const lines = standLines([{ map: 'flat', seed: 1, measure: g.measure, stands: g.stands }], 3);
  assert.match(lines[0], /^fatal +stand spells \(within 48 units for 6 s or more\): 3 spells, 28 s/);
  assert.ok(lines.some((l) => /stuck model +1 spells +10 s/.test(l)), lines.join('\n'));
  assert.ok(lines.some((l) => /^ +site +1 spells +8 s .*planted +1 spells +8 s/.test(l)), lines.join('\n'));
  assert.ok(lines.some((l) => /flat seed 1 round 1 from 0 s +T +at 600,300,36 +goal carry +walk way/.test(l)), lines.join('\n'));
});
