// Matches of bots in the csbih host, with the measures of the gates (spec 01, section 4).
// Usage: node tools/arena.js [--a fatal] [--b ref] [--maps de_dust2,de_inferno] [--rounds 12] [--seeds 1,2,3]
//                            [--sides both] [--json file] [--spells 20] [--stands 20] [--aim] [--sum file,file]
// `--spells n` lists the n longest spells at a wall or stuck, with the place and the goal of the bot.
// `--stands n` gives the table of the stand spells (a living bot within 48 units for 6 s or more, with or without
// a move key) by cause, and the n longest of them. tools/sum.js adds the `--json` files of several runs.
// `--aim` prints the aim of each kind as tools/players.js measures the players: the crosshair error at the first
// sight of the victim and the time to the first shot (gate G7). It also counts steps out of cover and back
// (hosts/csbih/peeks.js and docs/measures/2026-12-15-movement.md).
// `--sum a.json,b.json` plays nothing: it prints the sum of the runs that wrote those files with `--json`, so the
// maps of one measure can run as processes side by side.
// Team A plays T then CT on each map and seed (`--sides both`), so a side's bias and a team's strength come apart.
// One kind against itself plays each seed once: the other order is the same match again.
// Kinds: `ref` (the bots of csbih-player, with the map's view field and lineups; `ref-bare` without them) and
// `fatal` (this repository's brain). `fatal-plans` gives it the strategies of the map that tools/strategies.js mined
// from the demos; `fatal-nades` the map's grenade lineups; `fatal-plans-nades` both. `name@folder` is the brain of
// another tree of this repository (its `hosts/csbih/kind.js`), under the name `name`: two brains in one match.

import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { csbihMissing, loadAimStats, loadBody, loadCore, loadLevel, loadMapData, loadPlans } from '../hosts/csbih/load.js';
import { ordersOf, referenceKind, runMatch, summarize, useBody } from '../hosts/csbih/arena.js';
import { report, trimAim } from './report.js';

const args = { a: 'fatal', b: 'ref', maps: 'de_dust2', rounds: '12', seeds: '1', sides: 'both', json: null, spells: '0', stands: '0', aim: false, sum: null };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const key = argv[i].replace(/^--/, '');
  if (key === 'help' || !(key in args)) {
    console.log('node tools/arena.js [--a fatal] [--b ref] [--maps de_dust2,de_inferno] [--rounds 12] [--seeds 1,2,3] [--sides both|once] [--json file] [--spells n] [--stands n] [--aim] [--sum file,file]');
    process.exit(key === 'help' ? 0 : 1);
  }
  args[key] = typeof args[key] === 'boolean' ? true : argv[++i];
}

const missing = args.sum ? null : csbihMissing();
if (missing) {
  console.error(`The arena needs csbih-player: ${missing}.`);
  process.exit(1);
}
const core = args.sum ? null : await loadCore();
// The bullets meet the hit boxes of the player model, as in the real game.
if (core) useBody(await loadBody());
let aimStats = args.aim && core ? await loadAimStats() : null;

/** The kind of bots named `name` for a level; each match gets its own. */
async function kindFor(name, level) {
  if (name === 'ref') return referenceKind(core, loadMapData(level.map));
  if (name === 'ref-bare') return { ...referenceKind(core), name: 'ref-bare' };
  if (/^fatal(-plans)?(-nades)?$/.test(name)) {
    const { fatalKind } = await import('../hosts/csbih/kind.js');
    return fatalKind(core, level, { name, lineups: name.includes('-nades') ? loadMapData(level.map).lineups : [], plans: name.includes('-plans') ? loadPlans(level.map) : null });
  }
  if (name.includes('@')) {
    const [own, folder] = name.split('@');
    const { fatalKind } = await import(pathToFileURL(join(resolve(folder), 'hosts', 'csbih', 'kind.js')).href);
    return fatalKind(core, level, { name: own });
  }
  throw new Error(`Unknown kind of bots: ${name}.`);
}

const matches = [];
// Two different kinds played: G1 has a meaning.
let two = args.a !== args.b;
if (args.sum) {
  const runs = args.sum.split(',').map((file) => JSON.parse(readFileSync(file, 'utf8')));
  for (const run of runs) matches.push(...run.matches);
  two = runs.some((run) => run.args.a !== run.args.b);
  aimStats = matches.some((m) => m.aim);
}
for (const map of args.sum ? [] : args.maps.split(',')) {
  const gone = csbihMissing(map);
  if (gone) {
    console.error(`Skipped ${map}: ${gone}.`);
    continue;
  }
  const level = loadLevel(core, map);
  for (const seed of args.seeds.split(',').map(Number)) {
    for (const [t, ct] of ordersOf(args.a, args.b, args.sides === 'both')) {
      const sides = { T: await kindFor(t, level), CT: await kindFor(ct, level) };
      // One kind against itself: both sides share one name, and one set of measures.
      if (sides.T.name === sides.CT.name) sides.CT = sides.T;
      const m = runMatch({ core, level, sides, seed, rounds: Number(args.rounds), aimStats });
      matches.push(m);
      console.log(`${map.padEnd(12)} seed ${String(seed).padStart(2)}  T ${m.sides.T.padEnd(8)} ${String(m.score.T).padStart(2)} : ${String(m.score.CT).padEnd(2)} ${m.sides.CT.padEnd(8)} CT  plants ${m.rounds.filter((r) => r.planted).length}  ${(m.stepMs / m.ticks).toFixed(3)} ms a tick`);
    }
  }
}
if (!matches.length) process.exit(1);

console.log(`\n${report(matches, { two, spells: Number(args.spells), stands: Number(args.stands), aim: Boolean(aimStats) }).join('\n')}`);
// The engagements are large and the report holds their sum: a --json file keeps the numbers of the report only.
if (aimStats) trimAim(matches);
if (args.json) writeFileSync(args.json, JSON.stringify({ args, summary: summarize(matches), matches }, null, 1));
