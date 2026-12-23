// The rush of the Ts: the call of the team, by its situation, to go in together at once and not to wait on its ways. The
// shares come from recorded teams (docs/measures/2026-12-23-situations.md): the part of the rounds in which the third T is
// near the site at most 6 s after the pure run to it. The owner asked for the call by the buy, the round and the score.

import { RUN, runsOf, siteMid } from './sites.js';
import { distancesFrom, nearestNode } from './nav.js';
import { exp } from './geometry.js';

// By the buy: a round of pistols in the middle of a half, the first round of a half, a force buy, a full buy.
const SHARE = { save: 0.5, pistols: 0.27, force: 0.3, buy: 0.12 };
// A CT side without money: 9% of the rounds of a full buy are rushes, 6% against a full buy.
const FOE_POOR = 1.4;
// A big lead gives room for a risk with a full buy (8% of the rounds at 4 or more ahead, 4% at 4 or more behind). With
// pistols, a team that lost three rounds in a row has nothing to lose (18% against 11%).
const LEAD = 4;
const AHEAD = 1.3;
const BEHIND = 0.7;
const DESPERATE = 1.4;
const MOST = 0.75;
// The site of a rush: the one where the Ts are the least late after the CTs. A gap of this many seconds makes a site
// 2.7 times as likely (the recorded rushes go to one site of a map in 63 to 95%).
const LATE = 3;

/**
 * What the team knows of the situation: {buy ('save', 'pistols', 'force', 'buy'), foePoor, lead, lost (rounds in a row)}.
 * `row` counts the rounds that each side lost in a row in this half, `round` the round of the half.
 */
export function situationOf({ buy, score, row, round }) {
  return {
    buy: round === 1 ? 'pistols' : buy,
    // The CTs lost the last round: after the first one of a loss their money is short, and in the first rounds of a half.
    foePoor: round > 1 && (row.CT === 1 || (row.CT > 0 && round <= 3)),
    lead: score ? score.T - score.CT : 0,
    lost: row.T,
  };
}

/** The chance of a rush in a situation. */
export function rushChance({ buy, foePoor, lead, lost }) {
  let p = SHARE[buy];
  if (foePoor) p *= FOE_POOR;
  if (buy === 'buy') p *= lead >= LEAD ? AHEAD : lead <= -LEAD ? BEHIND : 1;
  if (buy === 'save' && lost >= 3) p *= DESPERATE;
  return Math.min(MOST, p);
}

/** The site of a rush, drawn by how late the Ts are there after the CTs, or -1 when the Ts can reach none. */
export function rushSite(brain, random) {
  const { nav, spawnMid } = brain;
  const runs = runsOf(brain);
  // With no floor at the spawn of the CTs there are no runs: the Ts still need a way of their own.
  const from = !runs && spawnMid.T ? nearestNode(nav, spawnMid.T, 8, 200) : -1;
  const ways = from >= 0 ? distancesFrom(nav, from) : runs?.T;
  const late = brain.map.bombSites.map((site) => {
    const n = ways ? nearestNode(nav, siteMid(site), 8, 200) : -1;
    if (n < 0) return 0;
    if (ways[n] === Infinity) return null;
    return !runs || runs.CT[n] === Infinity ? 0 : (runs.T[n] - runs.CT[n]) / RUN;
  });
  const least = Math.min(...late.filter((x) => x !== null));
  const weights = late.map((x) => (x === null ? 0 : exp(-(x - least) / LATE)));
  let pick = random() * weights.reduce((a, b) => a + b, 0);
  for (let k = 0; k < weights.length; k++) if ((pick -= weights[k]) < 0) return k;
  return late.findLastIndex((x) => x !== null);
}
