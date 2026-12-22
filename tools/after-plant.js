// The feet and the view of the Ts after a plant: the recorded players against fatalbot, on the same recorded rounds.
// Usage: node tools/after-plant.js [--map de_dust2] [--skip 0] [--count 4] [--rounds 10] [--side none|T] [--seed 1] [--json file]
//        node tools/after-plant.js --sum a.json b.json ...
// `--side none` replaces nobody: only the players on their own recording count. `--side T` puts fatalbot in the place
// of the Ts. The time runs from SETTLE seconds after the plant, while a CT lives. The JSON of two runs adds up with
// `--sum`, so the maps and the demos can run side by side. A report names no player.

import { readFileSync, writeFileSync } from 'node:fs';
import { csbihMissing, levelFor, loadBody, loadCore, loadMapData, loadProfiles, loadTimeline, timelineIds } from '../hosts/csbih/load.js';
import { useBody } from '../hosts/csbih/arena.js';
import { playDemoRound } from '../hosts/csbih/demo.js';
import { fitRounds } from '../hosts/csbih/strategies.js';

const SETTLE = 5;
// A stand: a player that stays within CIRCLE units of one place for STAND seconds or more. All of its time counts.
const CIRCLE = 24;
const STAND = 1;

/** The report of runs: the plants, the time of the Ts, the share of it in stands of some lengths, and the turn of the view. */
function report(runs) {
  const by = new Map();
  for (const r of runs) for (const key of [`${r.side} ${r.map}`, `${r.side} all`]) {
    const s = by.get(key) ?? { plants: 0, time: 0, turned: 0, stands: [] };
    by.set(key, { plants: s.plants + r.plants, time: s.time + r.time, turned: s.turned + r.turned, stands: [...s.stands, ...r.stands] });
  }
  for (const [key, s] of [...by].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const share = (least) => `${((100 * s.stands.reduce((n, x) => n + (x >= least ? x : 0), 0)) / (s.time || 1)).toFixed(1)}%`;
    const all = s.stands.reduce((n, x) => n + x, 0);
    console.log(`${key.padEnd(16)} plants ${String(s.plants).padStart(4)}  time ${s.time.toFixed(0).padStart(6)} s  in stands ${share(STAND).padStart(6)}  of 6 s or more ${share(6).padStart(6)}  of 10 s or more ${share(10).padStart(6)}  the view turns ${(s.turned / (all || 1)).toFixed(0)} degrees a second in them`);
  }
}

const argv = process.argv.slice(2);
if (argv[0] === '--sum') {
  report(argv.slice(1).map((f) => JSON.parse(readFileSync(f, 'utf8'))));
  process.exit(0);
}
const args = { map: 'de_dust2', skip: '0', count: '4', rounds: '10', side: 'none', seed: '1', json: null };
for (let i = 0; i < argv.length; i += 2) {
  const key = argv[i].replace(/^--/, '');
  if (!(key in args)) {
    console.log('node tools/after-plant.js [--map de_dust2] [--skip 0] [--count 4] [--rounds 10] [--side none|T] [--seed 1] [--json file] | --sum files');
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

const run = { map: args.map, side: args.side, plants: 0, time: 0, turned: 0, stands: [] };

/** Reads the Ts of one round, as the recorder of playDemoRound. */
function meter() {
  let planted = null;
  const open = new Map();
  const close = (id, time) => {
    const s = open.get(id);
    if (s && time - s.since >= STAND) {
      run.stands.push(time - s.since);
      run.turned += s.turned;
    }
    open.delete(id);
  };
  const closeAll = (time) => [...open.keys()].forEach((id) => close(id, time));
  return {
    begin() {},
    step(world) {
      const { time, bomb } = world;
      if (bomb?.state !== 'planted') return closeAll(time);
      if (planted === null) {
        planted = time;
        run.plants++;
      }
      const players = [...world.players.values()];
      if (time - planted < SETTLE || !players.some((p) => p.team === 'CT' && p.alive)) return closeAll(time);
      for (const p of players) {
        if (p.team !== 'T') continue;
        // Of a recording only the player itself counts, not the bot that plays on for it.
        if (!p.alive || (args.side === 'none' && !p.controller?.rails)) {
          close(p.id, time);
          continue;
        }
        run.time += world.tickSeconds;
        const [x, y] = p.body.origin;
        const s = open.get(p.id);
        if (s && Math.hypot(x - s.x, y - s.y) <= CIRCLE) {
          s.turned += Math.abs(((((p.yaw - s.yaw) % 360) + 540) % 360) - 180);
          s.yaw = p.yaw;
          continue;
        }
        close(p.id, time);
        open.set(p.id, { x, y, since: time, yaw: p.yaw, turned: 0 });
      }
    },
    end(world) {
      closeAll(world.time);
    },
    close() {},
  };
}

// The same shuffle of the demos as tools/demo-arena.js.
const seed = Number(args.seed);
const hash = (s) => [...s].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 2654435761) >>> 0, seed);
let seen = 0;
for (const id of timelineIds().sort((a, b) => hash(a) - hash(b))) {
  if (seen >= Number(args.skip) + Number(args.count)) break;
  let timeline;
  try {
    timeline = loadTimeline(id);
  } catch {
    continue;
  }
  if (timeline.map !== args.map || timeline.source?.kind === 'pov') continue;
  const { level } = levelFor(core, timeline);
  const whole = core.demoRound.demoRounds(timeline).filter((r) => !r.empty && (r.winner === 'T' || r.winner === 'CT'));
  const rounds = fitRounds(core, level, timeline, whole).slice(0, Number(args.rounds));
  if (rounds.length < 3 || ++seen <= Number(args.skip)) continue;
  const profiles = loadProfiles(id);
  const mapData = loadMapData(timeline.map);
  for (const round of rounds) playDemoRound({ core, level, timeline, round, side: args.side === 'none' ? null : args.side, seed, profiles, mapData, record: meter() });
}
report([run]);
if (args.json) writeFileSync(args.json, JSON.stringify(run));
