// A match of two fatalbot teams as a timeline of csbih-player (hosts/csbih/teams.js, tools/spectate.js).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { csbihMissing, csbihRoot, loadAnim, loadCore, loadLevel } from '../hosts/csbih/load.js';
import { Recorder } from '../hosts/csbih/record.js';
import { TEAMS, teamMatch } from '../hosts/csbih/teams.js';

const skip = csbihMissing('de_dust2') ?? false;

test('a match of two fatalbot teams is one timeline: the freeze, the clock, the buys and the change of sides', { skip }, async () => {
  const core = await loadCore();
  const level = loadLevel(core, 'de_dust2');
  const { anim, mdl } = await loadAnim();
  const record = new Recorder({ map: 'de_dust2', title: 'test', v16: true, anim, mdl });
  const { score, halves } = teamMatch({ core, level, seed: 2, half: 2, record });
  const t = JSON.parse(JSON.stringify(record.timeline()));

  // The recorder only looks: the same seed gives the same match without it.
  const again = teamMatch({ core, level, seed: 2, half: 2 });
  assert.deepEqual(again.score, score);
  assert.deepEqual(again.halves.map((h) => h.rounds), halves.map((h) => h.rounds));

  // Each round: the freeze time, its own clock when the freeze ends, its end.
  const rounds = halves.flatMap((h) => h.rounds);
  assert.ok(rounds.length >= 3 && rounds.length <= 4);
  assert.deepEqual(t.rounds.map((r) => r.kind), rounds.flatMap(() => ['start', 'start', 'end']));
  assert.deepEqual(t.rounds.filter((r) => r.kind === 'end').map((r) => r.winner), rounds.map((r) => r.winner));
  t.rounds.forEach((r, i) => {
    if (i % 3 === 1) assert.ok(r.seconds === 105 && Math.abs(r.t - t.rounds[i - 1].t - t.rounds[i - 1].seconds) < 0.05, 'the clock starts when the freeze ends');
    if (i % 3 === 2) assert.ok(Math.abs(r.t - t.rounds[i - 1].t - rounds[(i - 2) / 3].seconds) < 0.05, 'a round is as long as it was played');
  });

  // The time goes on through the rounds and the halves, twenty rows a second.
  assert.ok(t.samples.every((row, i) => i === 0 || (row[0] >= t.samples[i - 1][0] && row[0] - t.samples[i - 1][0] < 1.5)));
  assert.ok(t.samples.length > t.duration * 18 && t.samples.length < t.duration * 22);

  // A team keeps its players and changes its side; the score starts at 0:0 again.
  assert.equal(t.players.length, 10);
  const half = t.rounds[halves[0].rounds.length * 3].t;
  const sideAt = (id, at) => t.sides.filter((s) => s[1] === id && s[0] <= at).at(-1)[2];
  for (const { entity, name } of t.players) {
    const start = name.startsWith(`${TEAMS[0]} | `) ? 'T' : 'CT';
    assert.ok(TEAMS.some((team) => name.startsWith(`${team} | `)));
    assert.equal(sideAt(entity, 0), start);
    assert.equal(sideAt(entity, half), start === 'T' ? 'CT' : 'T');
  }
  assert.deepEqual(t.scores.filter((s) => s.t === half).map((s) => s.score), [0, 0]);

  // What the page shows of a player: the buys by the money of the game, the health, the field of view.
  assert.ok(t.purchases.length > 5 && t.purchases.every((p) => p.kind === 'buy' && p.price > 0 && p.entity >= 1 && p.entity <= 10));
  for (const k of t.kills) assert.ok(t.hp.some(([at, id, hp]) => id === k.victim && hp === 0 && at >= k.t && at - k.t < 0.2), 'a dead player has no health');
  assert.ok(t.fov.every((r) => r[2] <= 90 && r[2] >= 10));
  for (const { entity } of t.players) assert.equal(t.kits.filter((k) => k[1] === entity && k[0] <= half).at(-1)[2], 0, 'a half starts with no kit');

  // The player's own server reads it, with both teams by name. So short a match gives it no order of the teams.
  const { indexEntry } = await import(`${csbihRoot()}/src/server.js`);
  assert.deepEqual(indexEntry('fatalbot-test', t).summary.teams.map((team) => team.tag).sort(), TEAMS);
});

test('a half has a whole number of rounds: with another value no match starts', { skip }, () => {
  for (const half of [NaN, Infinity, 0, -3, 2.5]) assert.throws(() => teamMatch({ core: null, level: null, half }), RangeError, String(half));
  const tool = fileURLToPath(new URL('../tools/spectate.js', import.meta.url));
  for (const more of [['--half', 'abc'], ['--half', '0'], ['--half', '2.5'], ['--half']]) {
    const { status, stderr } = spawnSync(process.execPath, [tool, '--no-serve', '--no-play', ...more], { encoding: 'utf8', timeout: 20000 });
    assert.equal(status, 1);
    assert.match(stderr, /--half takes a whole number/, more.join(' '));
  }
});
