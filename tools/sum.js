// Adds the matches of several arena runs (the `--json` files of tools/arena.js) and prints one report: a run of
// many seeds goes over several processes, one file each.
// Usage: node tools/sum.js [--spells 20] [--stands 20] [--by-seed] a.json b.json ...
// `--by-seed` also prints, for each seed, the share of the rounds that each kind won: two runs of the same seeds
// are compared seed by seed.

import { readFileSync } from 'node:fs';
import { report } from './report.js';

const opts = { spells: 0, stands: 0, bySeed: false };
const files = [];
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--spells') opts.spells = Number(argv[++i]);
  else if (argv[i] === '--stands') opts.stands = Number(argv[++i]);
  else if (argv[i] === '--by-seed') opts.bySeed = true;
  else files.push(argv[i]);
}
if (!files.length) {
  console.log('node tools/sum.js [--spells n] [--stands n] [--by-seed] a.json b.json ...');
  process.exit(1);
}
const runs = files.map((f) => JSON.parse(readFileSync(f, 'utf8')));
const matches = runs.flatMap((r) => r.matches);
const two = runs.some((r) => r.args.a !== r.args.b);
console.log(report(matches, { two, spells: opts.spells, stands: opts.stands, aim: matches.some((m) => m.aim) }).join('\n'));
if (opts.bySeed) {
  const seeds = new Map();
  for (const m of matches) {
    const s = seeds.get(m.seed) ?? { rounds: 0, wins: {}, T: 0 };
    for (const r of m.rounds) {
      s.rounds++;
      if (r.winner === 'T') s.T++;
      if (r.winner) s.wins[m.sides[r.winner]] = (s.wins[m.sides[r.winner]] ?? 0) + 1;
    }
    seeds.set(m.seed, s);
  }
  console.log('\nBy seed: the rounds, the share that the Ts won, and the share that each kind won');
  for (const [seed, s] of [...seeds].sort((x, y) => x[0] - y[0])) {
    console.log(`  seed ${String(seed).padStart(3)}  ${String(s.rounds).padStart(4)} rounds  T ${((s.T / s.rounds) * 100).toFixed(1)}%  ${Object.entries(s.wins).map(([k, n]) => `${k} ${((n / s.rounds) * 100).toFixed(1)}%`).join('  ')}`);
  }
}
