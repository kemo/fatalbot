// The report of a set of arena matches: the gates of spec 01, section 4, and the spells. tools/arena.js prints it
// for its own matches, tools/sum.js for the matches of several runs.

import { aimLine, bodyLine, feetLine, hiddenLine, measureLine, scopeLines, sightLine, standLines, styleLine, summarize, turnLines } from '../hosts/csbih/arena.js';

const pct = (n, of) => (of ? `${((n / of) * 100).toFixed(1)}%` : '-');

/**
 * The lines of the report. `two` is true when two different kinds played (G1 has a meaning). `spells` lists that
 * many of the longest spells at a wall or stuck; `stands` gives the table of the stand spells with that many of
 * the longest; `aim` adds the aim at the first sight of each kind, from the engagements of the matches (`m.aim`).
 */
export function report(matches, { two = true, spells = 0, stands = 0, aim = false } = {}) {
  const s = summarize(matches);
  const lines = [];
  lines.push(`${s.matches} matches, ${s.rounds} rounds, ${(s.seconds / s.rounds).toFixed(0)} s a round, ${(s.stepMs / s.ticks).toFixed(3)} ms a tick`);
  lines.push(`G2 sides: T ${pct(s.bySide.T, s.rounds)}  CT ${pct(s.bySide.CT, s.rounds)}`);
  if (Object.keys(s.byKind).length > 1 || two) lines.push(`G1 kinds: ${Object.entries(s.byKind).map(([k, n]) => `${k} ${pct(n, s.rounds)}`).join('  ')}`);
  lines.push(`G4 rounds of both kinds (the plants of a kind as the Ts are in its line below): plants ${pct(s.plants, s.rounds)}; ${Object.entries(s.reasons).sort((x, y) => y[1] - x[1]).map(([k, n]) => `${k} ${n}`).join(', ')}; on the clock with no kill ${s.noKillTimeouts}`);
  for (const [kind, m] of Object.entries(s.measure)) lines.push(measureLine(kind, m));
  for (const [kind, m] of Object.entries(s.measure)) lines.push(feetLine(kind, m));
  for (const [kind, m] of Object.entries(s.measure)) lines.push(styleLine(kind, m));
  for (const [kind, m] of Object.entries(s.measure)) lines.push(hiddenLine(kind, m));
  for (const [kind, m] of Object.entries(s.measure)) lines.push(bodyLine(kind, m));
  for (const [kind, m] of Object.entries(s.measure)) lines.push(...scopeLines(kind, m));
  if (aim) {
    const byKind = {};
    for (const m of matches) for (const [kind, list] of Object.entries(m.aim ?? {})) (byKind[kind] ??= []).push(...list);
    for (const [kind, list] of Object.entries(byKind)) lines.push(aimLine(kind, list), sightLine(kind, list), turnLines(kind, list));
  }
  if (spells) {
    const all = matches.flatMap((m) => m.spells.map((x) => ({ ...x, map: m.map, seed: m.seed })));
    const byGoal = {};
    for (const x of all) byGoal[`${x.kind} ${x.type} ${x.goal}`] = (byGoal[`${x.kind} ${x.type} ${x.goal}`] ?? 0) + x.seconds;
    lines.push(`\nSpells by kind, type and goal (seconds): ${Object.entries(byGoal).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${v.toFixed(0)}`).join('; ')}`);
    for (const x of all.sort((p, q) => q.seconds - p.seconds).slice(0, spells)) lines.push(`  ${x.kind.padEnd(6)} ${x.type.padEnd(5)} ${x.seconds.toFixed(1).padStart(5)} s  ${x.map} seed ${x.seed}  ${x.team.padEnd(2)} at ${x.at.join(',')}  goal ${x.goal}`);
  }
  if (stands) lines.push('', ...standLines(matches, stands));
  return lines;
}

/** Leaves in the engagements of each match only the numbers that the report reads: a `--json` file stays small. */
export function trimAim(matches) {
  for (const m of matches) m.aim = Object.fromEntries(Object.entries(m.aim ?? {}).map(([kind, list]) => [kind, list.map((e) => ({ e0: e.e0, toShot: e.toShot, peak: e.peak, shotErr: e.shotErr }))]));
}
