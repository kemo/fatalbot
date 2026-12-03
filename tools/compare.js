// Two sets of arena runs side by side (the `--json` files of tools/arena.js): the same maps, sides and seeds before
// and after a change.
// Usage: node tools/compare.js [--kind fatal] [--side T|CT] before/*.json -- after/*.json
// `--side` keeps only the matches in which the kind played that side.
// It prints the share of the rounds that the kind won, seed by seed, with the error of the difference (the spread
// of the differences by seed over the root of their number: the seeds are the same in both sets, so this error is
// smaller than the two errors added); the share of the rounds that the Ts won; the gate G3 and the stand spells of
// the kind by cause; and its longest spell of each cause.

import { readFileSync } from 'node:fs';
import { summarize } from '../hosts/csbih/arena.js';

const argv = process.argv.slice(2);
let kind = 'fatal';
let side = null;
const sets = [[], []];
let at = 0;
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--kind') kind = argv[++i];
  else if (argv[i] === '--side') side = argv[++i];
  else if (argv[i] === '--') at = 1;
  else sets[at].push(argv[i]);
}
if (!sets[0].length || !sets[1].length) {
  console.log('node tools/compare.js [--kind fatal] [--side T|CT] before/*.json -- after/*.json');
  process.exit(1);
}
const [before, after] = sets.map((files) => files.flatMap((f) => JSON.parse(readFileSync(f, 'utf8')).matches).filter((m) => !side || m.sides[side] === kind));
if (side) console.log(`Only the matches with ${kind} as the ${side}s`);
const pct = (n, of, digits = 1) => (of ? `${((n / of) * 100).toFixed(digits)}%` : '-');
const mean = (list) => list.reduce((t, v) => t + v, 0) / list.length;
const error = (list) => (list.length > 1 ? Math.sqrt(list.reduce((t, v) => t + (v - mean(list)) ** 2, 0) / (list.length - 1) / list.length) : NaN);

/** The share of the rounds of each seed that `won(round, match)` counts, in points: Map(seed -> share). */
function bySeed(matches, won) {
  const seeds = new Map();
  for (const m of matches) {
    const s = seeds.get(m.seed) ?? { rounds: 0, won: 0 };
    for (const r of m.rounds) {
      s.rounds++;
      if (won(r, m)) s.won++;
    }
    seeds.set(m.seed, s);
  }
  return new Map([...seeds].map(([seed, s]) => [seed, (s.won / s.rounds) * 100]));
}

/** One line for a share by seed, before and after: the two means with their errors, and the difference seed by seed. */
function shareLine(title, won) {
  const [a, b] = [bySeed(before, won), bySeed(after, won)];
  const seeds = [...a.keys()].filter((seed) => b.has(seed)).sort((x, y) => x - y);
  const diffs = seeds.map((seed) => b.get(seed) - a.get(seed));
  const [x, y] = [seeds.map((seed) => a.get(seed)), seeds.map((seed) => b.get(seed))];
  console.log(`${title}: before ${mean(x).toFixed(1)}% (error ${error(x).toFixed(1)}), after ${mean(y).toFixed(1)}% (error ${error(y).toFixed(1)}), difference by seed ${mean(diffs) >= 0 ? '+' : ''}${mean(diffs).toFixed(1)} points (error ${error(diffs).toFixed(1)}), lower in ${diffs.filter((d) => d < 0).length} of ${seeds.length} seeds`);
  console.log(`  by seed, before > after: ${seeds.map((seed) => `${seed}: ${a.get(seed).toFixed(0)} > ${b.get(seed).toFixed(0)}`).join(', ')}`);
}

const two = before.some((m) => m.sides.T !== m.sides.CT);
console.log(`${before.length} matches and ${before.reduce((n, m) => n + m.rounds.length, 0)} rounds before, ${after.length} matches and ${after.reduce((n, m) => n + m.rounds.length, 0)} rounds after`);
if (two) shareLine(`G1, the rounds that ${kind} won`, (r, m) => r.winner && m.sides[r.winner] === kind);
shareLine('G2, the rounds that the Ts won', (r) => r.winner === 'T');
if (two) {
  for (const map of [...new Set(before.map((m) => m.map))]) {
    const share = (matches) => {
      const own = matches.filter((m) => m.map === map);
      const rounds = own.flatMap((m) => m.rounds.map((r) => r.winner && m.sides[r.winner] === kind));
      return pct(rounds.filter(Boolean).length, rounds.length);
    };
    console.log(`  ${map.padEnd(11)} ${kind} won ${share(before)} before, ${share(after)} after`);
  }
}

const sums = [summarize(before), summarize(after)];
const ms = sums.map((s) => s.measure[kind]);
if (!ms[0] || !ms[1]) process.exit(0);
console.log(`\n${kind}: the time alive ${ms[0].alive.toFixed(0)} s before, ${ms[1].alive.toFixed(0)} s after`);
console.log(`G3 at a wall:  ${pct(ms[0].wall, ms[0].alive, 2)} > ${pct(ms[1].wall, ms[1].alive, 2)}`);
console.log(`G3 stuck:      ${pct(ms[0].stuck, ms[0].alive, 2)} > ${pct(ms[1].stuck, ms[1].alive, 2)}`);
console.log(`stand spells:  ${pct(ms[0].stand, ms[0].alive, 2)} > ${pct(ms[1].stand, ms[1].alive, 2)}`);
console.log(`G4 plants as the Ts: ${pct(ms[0].plantsT, ms[0].roundsT)} > ${pct(ms[1].plantsT, ms[1].roundsT)};  rounds that end on the clock (Target_Saved): ${sums[0].reasons.Target_Saved ?? 0} > ${sums[1].reasons.Target_Saved ?? 0}`);
const stands = [before, after].map((matches) => matches.flatMap((m) => (m.stands ?? []).filter((x) => x.kind === kind).map((x) => ({ ...x, map: m.map, seed: m.seed }))));
const causes = [...new Set(stands.flat().map((x) => x.cause))];
const of = (list, cause) => list.filter((x) => x.cause === cause);
const seconds = (list) => list.reduce((t, x) => t + x.seconds, 0);
console.log(`\nThe stand spells of ${kind} by cause: spells, seconds, share of the time alive, the longest; before > after`);
for (const cause of causes.sort((x, y) => seconds(of(stands[0], y)) - seconds(of(stands[0], x)))) {
  const cell = (k) => {
    const list = of(stands[k], cause);
    return `${String(list.length).padStart(5)} ${seconds(list).toFixed(0).padStart(6)} s ${pct(seconds(list), ms[k].alive, 2).padStart(6)} ${(list.length ? Math.max(...list.map((x) => x.seconds)) : 0).toFixed(1).padStart(5)} s`;
  };
  console.log(`  ${cause.padEnd(13)} ${cell(0)}  >  ${cell(1)}`);
}
const stuck = (list) => list.filter((x) => x.cause.startsWith('stuck') || x.cause === 'ladder');
console.log(`  ${'all stuck'.padEnd(13)} ${String(stuck(stands[0]).length).padStart(5)} ${seconds(stuck(stands[0])).toFixed(0).padStart(6)} s ${pct(seconds(stuck(stands[0])), ms[0].alive, 2).padStart(6)}          >  ${String(stuck(stands[1]).length).padStart(5)} ${seconds(stuck(stands[1])).toFixed(0).padStart(6)} s ${pct(seconds(stuck(stands[1])), ms[1].alive, 2).padStart(6)}   (stuck world, model, mate, enemy, and ladder)`);
for (const k of [0, 1]) {
  console.log(`\nThe longest spells with a move key ${k ? 'after' : 'before'}:`);
  for (const x of stuck(stands[k]).sort((p, q) => q.seconds - p.seconds).slice(0, 8)) console.log(`  ${x.cause.padEnd(13)} ${x.seconds.toFixed(1).padStart(5)} s  ${x.map} seed ${x.seed} round ${x.round}  ${x.team.padEnd(2)} at ${x.at.join(',')}  goal ${x.goal}  walk ${x.walk ?? '-'}`);
}
