// Matches of bots in the csbih host, with the measures of the gates (spec 01, section 4).
// Usage: node tools/arena.js [--a fatal] [--b ref] [--maps de_dust2,de_inferno] [--rounds 12] [--seeds 1,2,3]
//                            [--sides both] [--json file] [--spells 20] [--stands 20]
// `--spells n` lists the n longest spells at a wall or stuck, with the place and the goal of the bot.
// `--stands n` gives the table of the stand spells (a living bot within 48 units for 6 s or more, with or without
// a move key) by cause, and the n longest of them. tools/sum.js adds the `--json` files of several runs.
// Team A plays T then CT on each map and seed (`--sides both`), so a side's bias and a team's strength come apart.
// One kind against itself plays each seed once: the other order is the same match again.
// Kinds: `ref` (the bots of csbih-player, with the map's view field and lineups; `ref-bare` without them) and
// `fatal` (this repository's brain). `fatal-plans` gives it the strategies of the map that tools/strategies.js mined
// from the demos; `fatal-nades` the map's grenade lineups; `fatal-plans-nades` both.

import { writeFileSync } from 'node:fs';
import { csbihMissing, loadBody, loadCore, loadLevel, loadMapData, loadPlans } from '../hosts/csbih/load.js';
import { ordersOf, referenceKind, runMatch, summarize, useBody } from '../hosts/csbih/arena.js';
import { report } from './report.js';

const args = { a: 'fatal', b: 'ref', maps: 'de_dust2', rounds: '12', seeds: '1', sides: 'both', json: null, spells: '0', stands: '0' };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const key = argv[i].replace(/^--/, '');
  if (key === 'help' || !(key in args)) {
    console.log('node tools/arena.js [--a fatal] [--b ref] [--maps de_dust2,de_inferno] [--rounds 12] [--seeds 1,2,3] [--sides both|once] [--json file] [--spells n] [--stands n]');
    process.exit(key === 'help' ? 0 : 1);
  }
  args[key] = argv[++i];
}

const missing = csbihMissing();
if (missing) {
  console.error(`The arena needs csbih-player: ${missing}.`);
  process.exit(1);
}
const core = await loadCore();
// The bullets meet the hit boxes of the player model, as in the real game.
useBody(await loadBody());

/** The kind of bots named `name` for a level; each match gets its own. */
async function kindFor(name, level) {
  if (name === 'ref') return referenceKind(core, loadMapData(level.map));
  if (name === 'ref-bare') return { ...referenceKind(core), name: 'ref-bare' };
  if (/^fatal(-plans)?(-nades)?$/.test(name)) {
    const { fatalKind } = await import('../hosts/csbih/kind.js');
    return fatalKind(core, level, { name, lineups: name.includes('-nades') ? loadMapData(level.map).lineups : [], plans: name.includes('-plans') ? loadPlans(level.map) : null });
  }
  throw new Error(`Unknown kind of bots: ${name}.`);
}

const matches = [];
for (const map of args.maps.split(',')) {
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
      const m = runMatch({ core, level, sides, seed, rounds: Number(args.rounds) });
      matches.push(m);
      console.log(`${map.padEnd(12)} seed ${String(seed).padStart(2)}  T ${m.sides.T.padEnd(8)} ${String(m.score.T).padStart(2)} : ${String(m.score.CT).padEnd(2)} ${m.sides.CT.padEnd(8)} CT  plants ${m.rounds.filter((r) => r.planted).length}  ${(m.stepMs / m.ticks).toFixed(3)} ms a tick`);
    }
  }
}
if (!matches.length) process.exit(1);

console.log(`\n${report(matches, { two: args.a !== args.b, spells: Number(args.spells), stands: Number(args.stands) }).join('\n')}`);
if (args.json) writeFileSync(args.json, JSON.stringify({ args, summary: summarize(matches), matches }, null, 1));
