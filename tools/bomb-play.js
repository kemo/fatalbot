// The play about the bomb (hosts/csbih/bomb-play.js): the CTs that saw a dropped C4, and the angles that the Ts cover after a plant.
// Usage: node tools/bomb-play.js [--who players|bots|retakes] [--map de_dust2] [--skip 0] [--count 8] [--seeds 1,2] [--rounds 12]
//                                [--t <tree>] [--ct <tree>] [--json file]
//        node tools/bomb-play.js --sum a.json b.json ...
// `players` reads `count` recordings after the first `skip`. `bots` plays matches of this brain against itself; `retakes` plays four
// Ts against five CTs by the rules of csbih-player (src/shared/game/retake.js). `--t` and `--ct` give a side the brain of another tree
// of this repository. Each JSON adds up with `--sum`. A report names no player.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { csbihHost } from '../hosts/csbih/adapter.js';
import { body, runMatch, useBody } from '../hosts/csbih/arena.js';
import { EVERY, addPlay, blankPlay, bombMeter, playLines, worldBomb, worldPlayers } from '../hosts/csbih/bomb-play.js';
import { csbihMissing, csbihRoot, levelFor, loadBody, loadCore, loadLevel, loadTimeline, timelineIds } from '../hosts/csbih/load.js';
import { fitRounds } from '../hosts/csbih/strategies.js';

const argv = process.argv.slice(2);
if (argv[0] === '--sum') {
  const by = new Map();
  for (const f of argv.slice(1)) {
    const run = JSON.parse(readFileSync(f, 'utf8'));
    for (const key of [`${run.who} ${run.map}`, `${run.who} all`]) by.set(key, addPlay(by.get(key) ?? blankPlay(), run.play));
  }
  for (const [key, play] of [...by].sort(([a], [b]) => (a < b ? -1 : 1))) console.log(playLines(key, play).join('\n'));
  process.exit(0);
}
const args = { who: 'bots', map: 'de_dust2', skip: '0', count: '8', seeds: '1', rounds: '12', t: '.', ct: '.', json: null };
for (let i = 0; i < argv.length; i += 2) {
  const key = argv[i].replace(/^--/, '');
  if (!(key in args)) {
    console.log('node tools/bomb-play.js [--who players|bots|retakes] [--map de_dust2] [--skip 0] [--count 8] [--seeds 1,2] [--rounds 12] [--t tree] [--ct tree] [--json file] | --sum files');
    process.exit(key === 'help' ? 0 : 1);
  }
  args[key] = argv[i + 1];
}
const missing = csbihMissing(args.map);
if (missing) {
  console.error(`The measure needs csbih-player: ${missing}.`);
  process.exit(1);
}
const core = await loadCore();
useBody(await loadBody());
const play = blankPlay();
const seeds = args.seeds.split(',').map(Number);
const ROUNDS = Number(args.rounds);

/** The graph, the spawns and the lines of a level. */
function placeOf(level) {
  const world = new core.world.World(level.hulls, { seed: 1, rules: level.rules, nav: level.nav });
  const { brain } = csbihHost(core, world, level);
  return { brain, clear: (a, b) => brain.ports.traceLine(a, b) >= 1 };
}

/** Reads a world in play: call `start()` when a round goes live, `step()` after each step and `end(winner)` at the end. */
function reader(world, place) {
  const every = Math.round(EVERY / world.tickSeconds);
  let meter = bombMeter(place.brain, place.clear, play);
  let ticks = 0;
  // Between the end of a round and the next start the old bomb still lies there.
  let live = false;
  return {
    start() {
      live = true;
    },
    step() {
      if (live && ticks++ % every === 0) meter.sample(world.time, worldPlayers(world), worldBomb(world));
    },
    /** A kill of the world, between two teams. */
    kill(world, e) {
      const [killer, victim] = [world.players.get(e.killer), world.players.get(e.victim)];
      if (live && killer && victim && killer.team !== victim.team) meter.killed(victim.team);
    },
    end(winner) {
      meter.end(winner);
      meter = bombMeter(place.brain, place.clear, play);
      live = false;
    },
  };
}

/** The kills, the start and the end of a round of a match for a reader. */
function rounds(read, world, e) {
  if (e.type === 'kill') read.kill(world, e);
  if (e.type !== 'round') return;
  if (e.phase === 'live') read.start();
  else if (e.phase === 'end') read.end(e.winner);
}

function players() {
  // The shuffle of the demos of tools/demo-arena.js with seed 1.
  const hash = (s) => [...s].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 2654435761) >>> 0, 1);
  const places = new Map();
  let used = 0;
  for (const id of timelineIds().sort((a, b) => hash(a) - hash(b))) {
    if (used >= Number(args.skip) + Number(args.count)) break;
    let timeline;
    try {
      timeline = loadTimeline(id);
    } catch {
      continue;
    }
    if (timeline.map !== args.map || timeline.source?.kind === 'pov') continue;
    if (used++ < Number(args.skip)) continue;
    const { level } = levelFor(core, timeline);
    if (!places.has(level)) places.set(level, placeOf(level));
    const place = places.get(level);
    const whole = core.demoRound.demoRounds(timeline).filter((r) => !r.empty && (r.winner === 'T' || r.winner === 'CT'));
    for (const round of fitRounds(core, level, timeline, whole)) {
      const scenario = core.demoRound.demoRound(timeline, round);
      if (scenario.knives) continue;
      const tracks = scenario.players.map((p) => [p, scenario.track(p.id)]);
      const spots = (timeline.bombSpots ?? []).filter((b) => (b.t1 ?? Infinity) >= round.t0 && b.t0 <= round.end);
      const meter = bombMeter(place.brain, place.clear, play);
      for (let s = 0; s <= round.end - round.t0; s += EVERY) {
        const now = round.t0 + s;
        const spot = spots.find((b) => b.kind === 'planted' && b.t0 <= now) ?? spots.find((b) => b.kind === 'dropped' && b.t0 <= now && (b.t1 ?? Infinity) > now);
        const list = tracks.flatMap(([p, track]) => {
          const a = track(s);
          return a ? [{ id: p.id, team: p.team, alive: !a.dead, at: [a.x, a.y, a.z], yaw: a.yaw, ducked: Boolean(a.duck) }] : [];
        });
        meter.sample(s, list, spot ? { state: spot.kind, at: [spot.x, spot.y, spot.z] } : { state: 'carried', at: null });
      }
      meter.end(round.winner);
    }
  }
}

const treeOf = (tree, file) => import(pathToFileURL(join(resolve(tree), file)).href);

async function bots() {
  const level = loadLevel(core, args.map);
  const place = placeOf(level);
  const kinds = {};
  for (const [side, tree] of [['T', args.t], ['CT', args.ct]]) kinds[side] = (await treeOf(tree, 'hosts/csbih/kind.js')).fatalKind(core, level, { name: side });
  for (const seed of seeds) {
    let read = null;
    const record = {
      tick(world, events) {
        read ??= reader(world, place);
        for (const e of events) rounds(read, world, e);
        read.step();
      },
      close() {},
    };
    runMatch({ core, level, sides: kinds, seed, rounds: ROUNDS, record });
  }
}

async function retakes() {
  const root = csbihRoot();
  const file = join(root, 'out', 'profiles', `retake-${args.map}.json`);
  if (!existsSync(file)) throw new Error(`No retake places for ${args.map}.`);
  const { sites } = JSON.parse(readFileSync(file, 'utf8'));
  const { Retake } = await import(pathToFileURL(join(root, 'src', 'shared', 'game', 'retake.js')).href);
  const hosts = { T: (await treeOf(args.t, 'hosts/csbih/adapter.js')).csbihHost, CT: (await treeOf(args.ct, 'hosts/csbih/adapter.js')).csbihHost };
  for (const seed of seeds) {
    const level = loadLevel(core, args.map);
    const place = placeOf(level);
    const world = new core.world.World(level.hulls, { seed, rules: level.rules, nav: level.nav, economy: true });
    world.bodyOf = body;
    for (let i = 0; i < 9; i++) world.addPlayer({ id: 1 + i, name: `b${i}`, team: i < 4 ? 'T' : 'CT', origin: [0, 0, 100] });
    const own = { T: hosts.T(core, world, level, { seed, retake: true }), CT: hosts.CT(core, world, level, { seed: seed + 77, retake: true }) };
    const retake = new Retake(world, sites, {
      prefsOf: () => ({ T: { primary: 0, pistol: 0 }, CT: { primary: 0, pistol: 0 }, awp: 'sometimes' }),
      newRound: (m) => {
        for (const team of ['T', 'CT']) {
          own[team].round = m.number;
          for (const p of world.players.values()) if (p.team === team) p.controller = own[team].controller(p.id);
        }
      },
    });
    retake.beforeRound = () => {};
    const { match } = retake;
    match.options.last = ROUNDS;
    for (const h of Object.values(own)) {
      h.clock = () => match.timeLeft?.() ?? Math.max(0, (match.liveAt ?? 0) + 75 - world.time);
      h.over = () => Boolean(match.result);
    }
    const read = reader(world, place);
    for (let ticks = 0; !match.over && ticks < 100 * 120 * ROUNDS; ticks++) {
      world.step();
      match.tick();
      retake.tick();
      for (const e of world.events) rounds(read, world, e);
      world.events.length = 0;
      read.step();
    }
  }
}

if (args.who === 'players') players();
else if (args.who === 'retakes') await retakes();
else await bots();
console.log(playLines(`${args.who} ${args.map}`, play).join('\n'));
if (args.json) writeFileSync(args.json, JSON.stringify({ who: args.who, map: args.map, args, play }));
