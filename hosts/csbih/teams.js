// A match of two fatalbot teams as people play it: two halves with a change of sides, and a win at the first score
// that the other team cannot reach. tools/spectate.js shows it. No Node API.

import { runMatch } from './arena.js';
import { fatalKind } from './kind.js';

/** The teams. The page takes the first word of a player's name as the name of the team. */
export const TEAMS = ['Alfa', 'Bravo'];

/**
 * Plays one match: the first team of TEAMS starts as the Ts. A half has `half` rounds and starts at 0:0 with the first money, as after
 * the restart of a server; the match ends once a team has won more than `half` rounds. `record` (record.js Recorder)
 * takes it all as one timeline. `told(a, b)` hears the score of the teams after each half. Returns {score: [a, b],
 * halves}, a half being the result of runMatch.
 */
export function teamMatch({ core, level, seed = 1, half = 15, record = null, told = null }) {
  if (!Number.isInteger(half) || half < 1) throw new RangeError(`A half has a whole number of rounds, 1 or more: ${half}`);
  const score = [0, 0];
  const halves = [];
  for (const teamT of [0, 1]) {
    const first = { T: 1 + teamT * 5, CT: 6 - teamT * 5 };
    record?.half(new Map(TEAMS.flatMap((team, t) => [1, 2, 3, 4, 5].map((n) => [t * 5 + n, `${team} | ${n}`]))));
    const kind = fatalKind(core, level);
    const base = [...score];
    const now = (s) => [base[0] + s[teamT ? 'CT' : 'T'], base[1] + s[teamT ? 'T' : 'CT']];
    // The second half has its own seed: with that of the first, both would draw the same spawns and plans.
    const played = runMatch({ core, level, sides: { T: kind, CT: kind }, seed: seed * 2 + teamT, rounds: half, record, first, until: (s) => Math.max(...now(s)) > half });
    [score[0], score[1]] = now(played.score);
    halves.push(played);
    told?.(...score);
  }
  return { score, halves };
}
