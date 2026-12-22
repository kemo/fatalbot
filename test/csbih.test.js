// The csbih host against the real game core of csbih-player. Skips when no built checkout is near (README, "Run").

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { checkCommand, checkFrame, checkMap } from '../src/contract.js';
import { csbihMissing, loadCore, loadLevel } from '../hosts/csbih/load.js';
import { csbihHost, mapOf, restLevel, sightOf } from '../hosts/csbih/adapter.js';
import { runMatch } from '../hosts/csbih/arena.js';
import { fatalKind } from '../hosts/csbih/kind.js';

const MAP = 'de_dust2';
const skip = csbihMissing(MAP) ?? false;
const core = skip ? null : await loadCore();
const level = skip ? null : loadLevel(core, MAP);

test('the map of a built level holds the contract', { skip }, () => {
  const map = mapOf(core, level);
  assert.deepEqual(checkMap(map), []);
  assert.equal(map.bombSites.length, 2);
  assert.ok(map.spawns.some((s) => s.team === 'T') && map.spawns.some((s) => s.team === 'CT'));
});

/** A kind of fatalbot that checks every frame and every command against the contract. */
function checkedKind() {
  const kind = fatalKind(core, level);
  const bad = new Set();
  const attach = kind.attach;
  kind.attach = (world, options) => {
    attach(world, options);
    const host = kind.host();
    const frame = host.frame.bind(host);
    host.frame = () => {
      const f = frame();
      for (const b of checkFrame(f)) bad.add(b);
      return f;
    };
    const controller = host.controller.bind(host);
    host.controller = (id, options2) => {
      const c = controller(id, options2);
      const command = c.command.bind(c);
      c.command = (w, me) => {
        const cmd = command(w, me);
        for (const b of checkCommand(cmd)) bad.add(b);
        return cmd;
      };
      return c;
    };
  };
  return { kind, bad };
}

test('a match of fatalbot on both sides: the frames and the commands hold the contract, and the rounds end', { skip }, () => {
  const { kind, bad } = checkedKind();
  const m = runMatch({ core, level, sides: { T: kind, CT: kind }, seed: 2, rounds: 3 });
  assert.deepEqual([...bad], []);
  assert.equal(m.rounds.length, 3);
  assert.equal(m.score.T + m.score.CT, 3);
  assert.ok(m.measure.fatal.kills > 0, 'the bots fight');
});

test('a match gives the places of its players in each round, as a recorded match gives them', { skip }, () => {
  const kind = fatalKind(core, level);
  const m = runMatch({ core, level, sides: { T: kind, CT: kind }, seed: 2, rounds: 2, facts: true });
  assert.equal(m.facts.length, 2);
  for (const r of m.facts) {
    assert.ok(r.winner === 'T' || r.winner === 'CT');
    assert.deepEqual([r.T.length, r.CT.length], [5, 5]);
    // A place every 2 s of the round, and every player alive at its start.
    assert.ok(Math.abs(r.T[0].length - r.seconds / 2) <= 1, `${r.T[0].length} places in ${r.seconds} s`);
    assert.ok([...r.T, ...r.CT].every((lane) => lane[0]?.length === 4));
    assert.ok(['pistol', 'force', 'full'].includes(r.buy.T) && ['pistol', 'force', 'full'].includes(r.buy.CT));
  }
});

test('the same seed gives the same commands, also after another match on the level', { skip }, () => {
  // A hash of every command of every bot, in the order of the ticks.
  const play = (seed) => {
    const kind = fatalKind(core, level);
    const hash = createHash('sha256');
    const round = kind.round.bind(kind);
    const hashed = new WeakSet();
    kind.round = (world, player, match) => {
      round(world, player, match);
      const c = player.controller;
      if (hashed.has(c)) return;
      hashed.add(c);
      const command = c.command.bind(c);
      c.command = (w, me) => {
        const cmd = command(w, me);
        hash.update(`${me.id} ${JSON.stringify(cmd)}\n`);
        return cmd;
      };
    };
    const m = runMatch({ core, level, sides: { T: kind, CT: kind }, seed, rounds: 2 });
    return { commands: hash.digest('hex'), score: m.score, ticks: m.ticks };
  };
  const first = play(5);
  const other = play(6);
  assert.deepEqual(play(5), first);
  assert.notEqual(other.commands, first.commands);
});

// A recorded match: csbih-player's timelines hold the play of real people and are never part of this repository.
const { loadMapData, loadProfiles, loadTimeline, timelineIds } = await import('../hosts/csbih/load.js');
const { playDemoRound } = await import('../hosts/csbih/demo.js');
const demoId = skip ? null : timelineIds().find((id) => id.includes('de-dust2')) ?? null;
const skipDemo = skip || (demoId ? false : 'no built timeline of de_dust2 in csbih-player');

test('fatalbot takes a side of a recorded round: the round ends, and the same seed gives the same round', { skip: skipDemo }, () => {
  const timeline = loadTimeline(demoId);
  const demoLevel = loadLevel(core, timeline.map, { v16: (timeline.source?.netProtocol ?? 0) >= 47 });
  const round = core.demoRound.demoRounds(timeline).find((r) => !r.empty && r.winner);
  const play = (side, seed) => playDemoRound({ core, level: demoLevel, timeline, round, side, seed, profiles: loadProfiles(demoId), mapData: loadMapData(timeline.map) });
  for (const side of ['T', 'CT']) {
    const r = play(side, 3);
    assert.ok(r.winner === 'T' || r.winner === 'CT', `the round ends (${r.reason})`);
    assert.ok(r.measure.fatal.commands > 0 && r.measure.rails.alive + r.measure.standin.alive > 0);
    const again = play(side, 3);
    assert.deepEqual({ ...again, measure: null }, { ...r, measure: null });
  }
});

// The recorder: a played round as a timeline that the player's own server and TV page read (tools/watch.js).
const { loadAnim, csbihRoot } = await import('../hosts/csbih/load.js');
const { Recorder } = await import('../hosts/csbih/record.js');

test('a recorded round is a timeline of the player, with the fatalbot team named', { skip: skipDemo }, async () => {
  const timeline = loadTimeline(demoId);
  const v16 = (timeline.source?.netProtocol ?? 0) >= 47;
  const demoLevel = loadLevel(core, timeline.map, { v16 });
  const rounds = core.demoRound.demoRounds(timeline).filter((r) => !r.empty && r.winner).slice(0, 2);
  const { anim, mdl } = await loadAnim();
  const record = new Recorder({ map: timeline.map, title: 'test', v16, anim, mdl });
  const played = rounds.map((round) => playDemoRound({ core, level: demoLevel, timeline, round, side: 'T', seed: 3, profiles: loadProfiles(demoId), mapData: loadMapData(timeline.map), record, tail: 2, gap: 1 }));
  const t = JSON.parse(JSON.stringify(record.timeline()));
  assert.equal(t.version, 8);
  assert.equal(t.map, timeline.map);
  assert.deepEqual(t.rounds.map((r) => r.kind), ['start', 'end', 'start', 'end']);
  assert.deepEqual(t.rounds.filter((r) => r.kind === 'end').map((r) => r.winner), played.map((r) => r.winner));
  // Twenty rows a second, each with every player: [t, (entity, x, y, z, yaw, flags) ...].
  assert.ok(t.samples.length > t.duration * 15);
  for (const row of t.samples) assert.equal((row.length - 1) % 6, 0);
  assert.ok(t.samples.every((row, i) => i === 0 || row[0] >= t.samples[i - 1][0]), 'the rows go on in time');
  const fatal = t.players.filter((p) => p.name.startsWith('FatalBot | '));
  assert.equal(fatal.length, 5);
  assert.ok(t.anims.length > 20 && t.anims.every((a) => a[2] >= 0 && a[2] < mdl.sequences.length && a[3] >= 0 && a[3] < mdl.sequences.length));
  assert.ok(t.shots.length > 0 && t.loadouts.length >= 10 && t.sounds.length > 0);
  assert.ok(t.kills.every((k) => k.t <= t.duration && k.victim));
  // The player's own server reads it, and takes "FatalBot" as the tag of that team.
  const { indexEntry } = await import(`${csbihRoot()}/src/server.js`);
  const entry = indexEntry('fatalbot-test', t);
  assert.equal(entry.info.kind, 'hltv');
  assert.equal(entry.summary.rounds, 2);
  assert.ok(entry.summary.teams.some((team) => team.tag === 'FatalBot' && team.players.length === 5));
});

test('a line of sight passes a window and a grate, and stops at a wall, a crate and a window that only a trigger breaks', () => {
  // A level along x: the world's wall at 500, and breakables at 100 (a window), 200 (a crate), 300 (armoured glass).
  const at = [500, 100, 200, 300];
  const hulls = { models: at.map(() => ({})) };
  const hull = {
    HULL_POINT: 0,
    traceBox(h, kind, from, to, tr) {
      const met = at.map((x, i) => [x, i]).filter(([x, i]) => !h.models[i].gone && x >= from[0] && x <= to[0]).sort((a, b) => a[0] - b[0])[0];
      tr.model = met ? met[1] : -1;
      tr.fraction = met ? (met[0] - from[0]) / (to[0] - from[0]) : 1;
      return tr;
    },
  };
  const rules = { breakables: [{ hull: 1, flags: 0, see: true }, { hull: 2, flags: 0 }, { hull: 3, flags: 1, see: true }] };
  const sight = sightOf(hull, hulls, rules);
  const free = (from, to) => sight([from, 0, 0], [to, 0, 0], {}).fraction;
  assert.equal(free(0, 190), 1, 'through the window');
  assert.equal(free(0, 400), 0.5, 'to the crate behind it');
  assert.equal(free(210, 310), 0.9, 'to the armoured glass');
  assert.equal(free(400, 600), 0.5, 'to the wall');
  assert.deepEqual(hulls.models.map((m) => Boolean(m.gone)), [false, false, false, false], 'each whole again for a bullet');
  hulls.models[1].gone = true;
  free(0, 400);
  assert.equal(hulls.models[1].gone, true, 'a broken window stays broken');
});

const NUKE = csbihMissing('de_nuke') ?? false;
test('on de_nuke the brain sees through each window, and no body passes one', { skip: NUKE }, () => {
  const nuke = loadLevel(core, 'de_nuke');
  const world = new core.world.World(nuke.hulls, { seed: 1, rules: nuke.rules, nav: nuke.nav });
  const { ports } = csbihHost(core, world, nuke);
  const windows = nuke.rules.breakables.filter((b) => b.see);
  assert.ok(windows.length >= 9);
  let passed = 0;
  for (const b of windows) {
    const mid = b.mins.map((v, k) => (v + b.maxs[k]) / 2);
    const thin = b.maxs[0] - b.mins[0] < b.maxs[1] - b.mins[1] ? 0 : 1;
    const [from, to] = [-1, 1].map((side) => mid.map((v, k) => (k === thin ? v + side * ((b.maxs[k] - b.mins[k]) / 2 + 20) : v)));
    if (ports.traceLine(from, to) >= 1) passed++;
    assert.ok(ports.traceHull(from, to, false) < 1);
  }
  assert.ok(passed >= 7, `${passed} of ${windows.length} windows are free to the eye`);
});

test('the host gives the option of a retake server to the brain, and the default is a normal match', { skip }, () => {
  const world = new core.world.World(level.hulls, { seed: 1, rules: level.rules, nav: level.nav });
  assert.equal(csbihHost(core, world, level, { retake: true }).brain.retake, true);
  assert.equal(csbihHost(core, world, level).brain.retake, false);
});

test('a bot that leaves the brain at a round and joins again keeps the count of its runs with the knife', { skip }, () => {
  const world = new core.world.World(level.hulls, { seed: 1, rules: level.rules, nav: level.nav });
  const host = csbihHost(core, world, level);
  host.controller(3);
  Object.assign(host.brain.bots.get(3).hand, { run: 90, knife: 20 });
  host.release();
  assert.equal(host.brain.bots.size, 0);
  host.controller(3);
  host.controller(4);
  assert.deepEqual(host.brain.bots.get(3).hand, { run: 90, knife: 20 });
  assert.equal(host.brain.bots.get(4).hand.knife, 0, 'another player has its own');
});

test('the doors of a level go back to the places of its file before a new world', () => {
  // A level of two hull models: the second is a door that a world slid and turned.
  const level = { hulls: { models: [{ origin: [0, 0, 0] }, { origin: [10, 20, 30] }, { origin: [5, 5, 5], rot: 0 }] } };
  restLevel(level);
  level.hulls.models[1].origin[0] = 74;
  level.hulls.models[1].rot = 90;
  level.hulls.models[2].rot = -45;
  restLevel(level);
  assert.deepEqual(level.hulls.models[1], { origin: [10, 20, 30] }, 'the slide and the turn are gone');
  assert.deepEqual(level.hulls.models[2], { origin: [5, 5, 5], rot: 0 });
});

test('the level of a recording is a build of its map, and most of its rounds start at that build\'s spawns', { skip: skipDemo }, async () => {
  const { levelFor } = await import('../hosts/csbih/load.js');
  const { fitRounds } = await import('../hosts/csbih/strategies.js');
  const timeline = loadTimeline(demoId);
  const { level, v16 } = levelFor(core, timeline);
  assert.equal(level.map, timeline.map);
  assert.equal(typeof v16, 'boolean');
  const rounds = core.demoRound.demoRounds(timeline).filter((r) => !r.empty && (r.winner === 'T' || r.winner === 'CT'));
  assert.ok(fitRounds(core, level, timeline, rounds).length * 2 > rounds.length);
});

test('a bot that joins late does not get the shots of the time before it: only where the bomb is', { skip }, async () => {
  const { csbihHost } = await import('../hosts/csbih/adapter.js');
  restLevel(level);
  const world = new core.world.World(level.hulls, { nav: level.nav, rules: level.rules, seed: 1 });
  const host = csbihHost(core, world, level);
  // A player that no brain drives fires in each step, as the game tells it: inside the step. In one step the bomb is planted.
  let plant = false;
  const spawn = level.rules.spawns.find((s) => s.side === 'T');
  world.addPlayer({
    id: 7, name: 'x', team: 'T', origin: spawn.origin,
    controller: { command: (w, me) => {
      w.events.push({ type: 'shot', player: me.id });
      if (plant) w.events.push({ type: 'planted', at: [0, 0, 0] });
      plant = false;
      return { forward: 0, side: 0, jump: false, duck: false, walk: false, attack: false, use: false, yaw: me.yaw, pitch: me.pitch };
    } },
  });
  // No bot plays, so no frame is made: 300 steps with a shot each.
  for (let i = 0; i < 300; i++) {
    plant = i === 100;
    world.step();
    world.events.length = 0;
  }
  // The first frame: where the bomb is, and the shot of the last step. Not the 299 shots before it.
  assert.deepEqual(host.frame().events.map((e) => e.type), ['planted', 'shot']);
  // With a frame after each step, a frame holds the events of that step.
  for (let i = 0; i < 3; i++) {
    world.step();
    world.events.length = 0;
    assert.deepEqual(host.frame().events.map((e) => e.type), ['shot']);
  }
  // A release forgets the bots and what waits for a frame.
  host.controller(5);
  world.step();
  world.events.length = 0;
  host.release();
  assert.equal(host.brain.bots.size, 0);
  assert.deepEqual(host.frame().events, []);
});
