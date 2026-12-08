// The rounds of fatalbot against the bots of a real server, from the round records of the goldsrc service
// (FATALBOT_ROUNDS, one JSON line a round): the rounds that fatalbot won, by map and by side. A round with a human
// in it, a round with no winner (the game's start, a draw) and a round of fewer than five bots a side do not count.
//
// Use: node tools/server-rounds.js <rounds.jsonl> [--since 2026-12-08T20:00] [--json]

import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

/** The rounds that count, from the text of a rounds file. */
export function countedRounds(text, { since = null } = {}) {
  const rounds = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    let r;
    try {
      r = JSON.parse(line);
    } catch {
      continue;
    }
    if (since && r.at < since) continue;
    if (!r.winner || !r.side || r.humans > 0 || r.bots < 5 || r.zbots < 5) continue;
    rounds.push(r);
  }
  return rounds;
}

/** Wins and rounds by map and side, and in all: {rows: [{map, side, rounds, won, share, error}], all}. */
export function summary(rounds) {
  const groups = new Map();
  const add = (key, r) => {
    const g = groups.get(key) ?? { rounds: 0, won: 0 };
    g.rounds++;
    if (r.won) g.won++;
    groups.set(key, g);
  };
  for (const r of rounds) {
    add(`${r.map} ${r.side}`, r);
    add(`${r.map} all`, r);
    add(`all ${r.side}`, r);
    add('all all', r);
  }
  const rows = [...groups].map(([key, g]) => {
    const [map, side] = key.split(' ');
    const share = g.won / g.rounds;
    return { map, side, rounds: g.rounds, won: g.won, share, error: Math.sqrt((share * (1 - share)) / g.rounds) };
  });
  rows.sort((a, b) => (a.map === 'all') - (b.map === 'all') || a.map.localeCompare(b.map) || a.side.localeCompare(b.side));
  return rows;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { since: { type: 'string' }, json: { type: 'boolean', default: false } } });
  if (!positionals[0]) {
    console.error('Use: node tools/server-rounds.js <rounds.jsonl> [--since <ISO time>] [--json]');
    process.exit(2);
  }
  const rows = summary(countedRounds(readFileSync(positionals[0], 'utf8'), { since: values.since ?? null }));
  if (values.json) console.log(JSON.stringify(rows, null, 1));
  else {
    console.log('map           side  rounds  fatalbot won');
    for (const r of rows) console.log(`${r.map.padEnd(13)} ${r.side.padEnd(5)} ${String(r.rounds).padStart(6)}  ${(r.share * 100).toFixed(1)}% (error ${(r.error * 100).toFixed(1)})`);
  }
}
