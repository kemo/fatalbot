// What the CTs do after a plant by the time that they have to spare: the recorded players against fatalbot.
// Usage: node tools/late-bomb.js [--who players|bots|duel] [--map de_dust2] [--skip 0] [--count 20] [--seeds 1,2] [--rounds 12] [--ct <tree>] [--json file]
//        node tools/late-bomb.js --who duel [--left 9] [--kit 1] [--retake 1] [--count 60] [--ct <tree>]
//        node tools/late-bomb.js --sum a.json b.json ...
// `duel` puts one CT within 500 units of a bomb with `left` s to the blast, and a T in its sight that stands and cannot die: it counts
// the CTs that live through the blast.
// The spare time of a CT: the seconds to the blast, less its run to the bomb and its defuse. Under 0 it comes too late. Each sample
// is one CT with a T alive: over the next STEP seconds it goes to the bomb, away from it, or neither. At the blast the tool counts
// the CTs that live, and those that the blast kills. A report names no player.

import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { csbihHost } from '../hosts/csbih/adapter.js';
import { runMatch, useBody } from '../hosts/csbih/arena.js';
import { csbihMissing, levelFor, loadBody, loadCore, loadLevel, loadTimeline, timelineIds } from '../hosts/csbih/load.js';
import { fitRounds } from '../hosts/csbih/strategies.js';
import { distancesTo, nearestNode, nodePoint } from '../src/nav.js';

const EVERY = 0.5;
const STEP = 2;
const MOVED = 150;
const RUN = 250;
const DEFUSE = { kit: 5, bare: 10 };
// A CT nearer than this is at the bomb: neither way tells anything (units).
const AT_BOMB = 200;
// The bins of the spare time (s): under each of these, and more.
const SPARE = [-5, 0, 2, 5, 10, 20];
const names = ['under -5', '-5 to 0', '0 to 2', '2 to 5', '5 to 10', '10 to 20', 'over 20'];

const blank = () => ({ plants: 0, blasts: 0, defused: 0, alive: 0, killed: 0, near: 0, bins: names.map(() => ({ n: 0, to: 0, away: 0 })), alone: names.map(() => ({ n: 0, to: 0, away: 0 })) });
function add(a, b) {
  for (const k of ['plants', 'blasts', 'defused', 'alive', 'killed', 'near']) a[k] += b[k];
  for (const k of ['bins', 'alone']) b[k].forEach((x, i) => { for (const f of ['n', 'to', 'away']) a[k][i][f] += x[f]; });
  return a;
}
const share = (n, of) => `${((100 * n) / (of || 1)).toFixed(0)}%`;
function lines(key, s) {
  const row = (label, bins) => `  ${label.padEnd(12)}${bins.map((b) => `${share(b.to, b.n)}/${share(b.away, b.n)} (${b.n})`.padStart(17)).join('')}`;
  return [
    `${key}: plants ${s.plants}, blasts ${s.blasts}, defused ${s.defused}. CTs alive at the blast ${s.alive} (${(s.alive / (s.blasts || 1)).toFixed(2)} a blast), within 1000 units ${s.near}, killed by it ${s.killed} (${share(s.killed, s.alive)})`,
    `  to the bomb/away${names.map((n) => n.padStart(17)).join('').slice(6)}`, row('all', s.bins), row('one T left', s.alone)].join('\n');
}

const argv = process.argv.slice(2);
if (argv[0] === '--sum') {
  const by = new Map();
  for (const f of argv.slice(1)) {
    const run = JSON.parse(readFileSync(f, 'utf8'));
    for (const key of [`${run.who} ${run.map}`, `${run.who} all`]) by.set(key, add(by.get(key) ?? blank(), run.sum));
  }
  for (const [key, s] of [...by].sort(([a], [b]) => (a < b ? -1 : 1))) console.log(lines(key, s));
  process.exit(0);
}
const args = { who: 'bots', map: 'de_dust2', skip: '0', count: '20', seeds: '1', rounds: '12', ct: '.', left: '9', kit: '0', retake: '0', json: null };
for (let i = 0; i < argv.length; i += 2) {
  const key = argv[i].replace(/^--/, '');
  if (!(key in args)) {
    console.log('node tools/late-bomb.js [--who players|bots|duel] [--map de_dust2] [--skip 0] [--count 20] [--seeds 1,2] [--rounds 12] [--ct tree] [--left 9] [--kit 1] [--retake 1] [--json file] | --sum files');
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
const sum = blank();
const navOf = (level) => csbihHost(core, new core.world.World(level.hulls, { seed: 1, rules: level.rules, nav: level.nav }), level).brain.nav;

/** Reads one planted bomb. `sample(left, cts, ts)` each EVERY seconds; `end(blast, dead)` once. A CT is {id, at, kit}. */
function bombOf(nav, bomb) {
  const to = nearestNode(nav, [bomb[0], bomb[1], bomb[2] + 36], 6, 128);
  const ways = to >= 0 ? distancesTo(nav, to) : null;
  const wayOf = (at) => {
    const n = nearestNode(nav, at, 3, 72);
    return n >= 0 && Number.isFinite(ways[n]) ? ways[n] : Math.hypot(at[0] - bomb[0], at[1] - bomb[1]);
  };
  const open = [];
  sum.plants++;
  return {
    sample(left, cts, ts) {
      if (!ways) return;
      const now = new Map(cts.map((p) => [p.id, wayOf(p.at)]));
      while (open.length && open[0].left - left >= STEP - 0.01) {
        for (const x of open.shift().list) {
          const way = now.get(x.id);
          if (way === undefined) continue;
          for (const bins of x.alone ? [sum.bins, sum.alone] : [sum.bins]) {
            bins[x.bin].n++;
            if (way < x.way - MOVED) bins[x.bin].to++;
            else if (way > x.way + MOVED) bins[x.bin].away++;
          }
        }
      }
      if (!ts) return;
      open.push({ left, list: cts.filter((p) => now.get(p.id) > AT_BOMB).map((p) => {
        const spare = left - (p.kit ? DEFUSE.kit : DEFUSE.bare) - now.get(p.id) / RUN;
        const bin = SPARE.findIndex((top) => spare < top);
        return { id: p.id, way: now.get(p.id), alone: ts === 1, bin: bin < 0 ? SPARE.length : bin };
      }) });
    },
    blast(cts, killed) {
      sum.blasts++;
      sum.alive += cts.length;
      sum.killed += killed;
      sum.near += cts.filter((p) => Math.hypot(p.at[0] - bomb[0], p.at[1] - bomb[1]) < 1000).length;
    },
  };
}

function players() {
  // The shuffle of the demos of tools/demo-arena.js with seed 1.
  const hash = (s) => [...s].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 2654435761) >>> 0, 1);
  const navs = new Map();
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
    if (!navs.has(level)) navs.set(level, navOf(level));
    for (const round of fitRounds(core, level, timeline, core.demoRound.demoRounds(timeline).filter((r) => !r.empty && r.winner))) {
      const inRound = (b) => b.t >= round.t0 && b.t <= round.end + 1;
      const plant = (timeline.bombs ?? []).find((b) => b.kind === 'planted' && inRound(b));
      const spot = (timeline.bombSpots ?? []).find((b) => b.kind === 'planted' && b.t0 >= round.t0 && b.t0 <= round.end);
      if (!plant || !spot) continue;
      const blown = timeline.bombs.find((b) => b.kind === 'exploded' && inRound(b));
      const defused = timeline.bombs.find((b) => b.kind === 'defused' && inRound(b));
      const scenario = core.demoRound.demoRound(timeline, round);
      if (scenario.knives) continue;
      // The fuse of the server: the blast of this round, else the one of another round of the demo.
      const fuse = blown ? blown.t - plant.t : fuseOf(timeline);
      if (!fuse) continue;
      const read = bombOf(navs.get(level), [spot.x, spot.y, spot.z]);
      const tracks = scenario.players.map((p) => [p, scenario.track(p.id)]);
      const living = (s, team) => tracks.flatMap(([p, track]) => {
        const a = p.team === team && track(s);
        return a && !a.dead ? [{ id: p.id, at: [a.x, a.y, a.z], kit: Boolean(p.kit) }] : [];
      });
      const from = plant.t - round.t0;
      const to = (blown ?? defused ?? { t: round.end }).t - round.t0;
      for (let s = from; s < to; s += EVERY) read.sample(fuse - (s - from), living(s, 'CT'), living(s, 'T').length);
      if (defused) sum.defused++;
      if (blown) {
        const cts = living(to - 0.1, 'CT');
        const killed = (timeline.kills ?? []).filter((k) => Math.abs(k.t - blown.t) < 0.4 && /c4|bomb|world/i.test(k.weapon ?? '') && cts.some((p) => p.id === k.victim)).length;
        read.blast(cts, killed);
      }
    }
  }
}

/** The seconds from a plant to its blast on the server of a demo, or null. */
function fuseOf(timeline) {
  let plant = null;
  const all = [];
  for (const b of timeline.bombs ?? []) {
    if (b.kind === 'planted') plant = b.t;
    else if (b.kind === 'exploded' && plant !== null) all.push(b.t - plant);
    if (b.kind !== 'planted') plant = null;
  }
  return all.sort((a, b) => a - b)[all.length >> 1] ?? null;
}

async function bots() {
  const level = loadLevel(core, args.map);
  const nav = navOf(level);
  const kindOf = async (tree, name) => (await import(pathToFileURL(join(resolve(tree), 'hosts/csbih/kind.js')).href)).fatalKind(core, level, { name });
  for (const seed of args.seeds.split(',').map(Number)) {
    // Each match gets its own bots: a kind keeps the controllers of its first world.
    const kinds = { T: await kindOf('.', 'T'), CT: await kindOf(args.ct, 'CT') };
    let read = null;
    let origin = null;
    let next = 0;
    let cts = [];
    runMatch({ core, level, sides: kinds, seed, rounds: Number(args.rounds), record: {
      tick(world, events) {
        const { bomb } = world;
        for (const e of events) if (e.type === 'defused') sum.defused++;
        const living = (team) => [...world.players.values()].filter((p) => p.team === team && p.alive).map((p) => ({ id: p.id, at: [...p.body.origin], kit: Boolean(p.kit) }));
        if (bomb?.state === 'planted') {
          if (bomb.origin !== origin) [origin, read, next] = [bomb.origin, bombOf(nav, bomb.origin), 0];
          cts = living('CT');
          if (world.time >= next) {
            next = world.time + EVERY;
            read.sample(bomb.explodeAt - world.time, cts, living('T').length);
          }
        } else if (read) {
          if (bomb?.state === 'exploded') read.blast(cts, cts.filter((p) => !world.players.get(p.id).alive).length);
          read = null;
        }
      },
      close() {},
    } });
  }
}

/** One CT for each of `count` seeds against a T in its sight. Prints the CTs that live. */
async function duel() {
  const host = (await import(pathToFileURL(join(resolve(args.ct), 'hosts/csbih/adapter.js')).href)).csbihHost;
  let runs = 0;
  let lives = 0;
  for (let seed = 1; seed <= Number(args.count); seed++) {
    const level = loadLevel(core, args.map);
    const world = new core.world.World(level.hulls, { rules: level.rules, nav: level.nav, seed });
    const bots = host(core, world, level, { seed, retake: args.retake === '1' });
    const { nav, ports, map } = bots.brain;
    const site = map.bombSites[seed % map.bombSites.length];
    const n = nearestNode(nav, site.mins.map((v, i) => (v + site.maxs[i]) / 2), 8);
    const floor = nodePoint(nav, n);
    const origin = [floor[0], floor[1], floor[2] - 36];
    const ways = distancesTo(nav, n);
    const about = Array.from({ length: nav.count }, (_, i) => i).filter((i) => ways[i] > 60 && ways[i] < 500).map((i) => nodePoint(nav, i));
    const at = about[(seed * 7919) % about.length];
    const seen = about.filter((p) => Math.hypot(p[0] - at[0], p[1] - at[1]) > 200 && ports.traceLine([at[0], at[1], at[2] + 17], [p[0], p[1], p[2] + 17]) >= 1);
    if (!seen.length) continue;
    const to = seen[(seed * 104729) % seen.length];
    const ct = world.addPlayer({ id: 1, team: 'CT', origin: at, yaw: (Math.atan2(to[1] - at[1], to[0] - at[0]) * 180) / Math.PI, weapon: 'm4a1', weapons: ['knife', 'usp'], controller: bots.controller(1) });
    ct.kit = args.kit === '1';
    const t = world.addPlayer({ id: 9, team: 'T', origin: to });
    world.freezeUntil = 0;
    world.bomb = { state: 'planted', origin, explodeAt: Number(args.left), plantedAt: 0, busy: null };
    bots.heard([{ type: 'planted', at: origin }]);
    while (world.bomb.state === 'planted') {
      t.health = 100;
      world.step();
      world.events.length = 0;
    }
    runs++;
    if (ct.alive) lives++;
  }
  console.log(`${args.map}, ${args.left} s, ${args.kit === '1' ? 'a kit' : 'no kit'}${args.retake === '1' ? ', a retake server' : ''}: ${lives} of ${runs} CTs live`);
}

if (args.who === 'duel') {
  await duel();
  process.exit(0);
}
if (args.who === 'players') players();
else await bots();
console.log(lines(`${args.who} ${args.map}`, sum));
if (args.json) writeFileSync(args.json, JSON.stringify({ who: args.who, map: args.map, args, sum }));
