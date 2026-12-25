// The CTs about a dropped bomb that one of them saw (the owner's rule of 2026-12-24). The Ts must come for it, so the CTs wait
// around the corners: at floors that see the bomb and that the ways of the Ts to it do not see. The team makes the choice in the
// frame, before any bot thinks, so that the order of the commands does not count.

import { PI, abs, atan2, flat, max, round, turn } from './geometry.js';
import { distancesFrom, distancesTo, nearestNode, reaches } from './nav.js';
import { onRoute } from './route.js';
import { linesFrom, scanOn, scanned, startScan } from './scan.js';
import { aliveCount, teamPlayers } from './senses.js';
import { gatesOf, nearestSite, shelter, spotsAbout } from './sites.js';
import { pointKey } from './walk.js';

// A CT with a way of up to CAMP_WAY to the bomb comes (units), and this part of the living CTs: 5 to 20 s after the sight 51% to 58%
// of the recorded CTs are within 1,000 units of the bomb (docs/measures/2026-12-24-bomb.md). The others keep the sites.
const CAMP_WAY = 2500;
const CAMP_PART = 0.6;
// The CTs that come are chosen this often (s). One that comes already keeps its part while another is up to CAMP_KEPT nearer.
const CAMP_EVERY = 1;
const CAMP_KEPT = 400;
// The corner: this far from the bomb and from the floors where the Ts come (units).
const CAMP_NEAR = 200;
const CAMP_FAR = 900;
const CAMP_RISE = 160;
const CAMP_EDGES = 5;
const GATE_ROOM = 250;
// Two CTs stand this far apart (units), better with this angle between their views of the bomb (degrees). A corner that a CT did not
// get to is closed for the floors this near it.
const MATE_ROOM = 180;
const CROSSFIRE = 35;
const LEFT_ROOM = 90;
// What counts in the choice of a corner: out of the sight of the Ts' ways first, then the angle to a teammate, the cover (0 to 2), a
// floor on the side of the Ts, and the way there.
const HIDDEN = 4;
const CROSSED = 1;
const PAST = 1.5;
const WAY = 1 / 800;

/** The corners of the CTs, one step of the work for each frame (brain.js frame). */
export function planCamp(brain) {
  const team = brain.teams.CT;
  const { time } = brain.now;
  // A bomb that was only seen in its flight has no place yet.
  if (team.bomb?.state !== 'dropped' || !team.bomb.rests) {
    team.camp = null;
    return;
  }
  const { point } = team.bomb;
  const key = pointKey(point);
  if (team.camp?.key !== key) {
    // A gate counts by its way from the T spawn: the Ts come by the short ways most of the time.
    const gates = gatesOf(brain, point, 'T');
    const worth = gates.map((g) => 1 / max(1, g.way));
    const all = worth.reduce((n, w) => n + w, 0) || 1;
    team.camp = {
      key, bomb: [...point], worth: worth.map((w) => w / all), at: -Infinity, ids: [], posts: new Map(), left: [],
      scan: startScan(brain, point, gates.map((g) => g.point), { near: CAMP_NEAR, far: CAMP_FAR, rise: CAMP_RISE, edges: CAMP_EDGES, seeing: true }),
    };
  }
  const { camp } = team;
  if (time - camp.at >= CAMP_EVERY) {
    camp.at = time;
    camp.ids = campers(brain, camp);
    for (const id of camp.posts.keys()) if (!camp.ids.includes(id)) camp.posts.delete(id);
  }
  if (!camp.ids.length) return;
  scanOn(brain, camp.scan);
  if (!scanned(camp.scan)) return;
  const id = camp.ids.find((x) => !camp.posts.has(x));
  const p = id === undefined ? null : teamPlayers(brain, 'CT').find((x) => x.id === id && x.alive);
  if (p) camp.posts.set(id, corner(brain, camp, p));
}

/** The post of this CT about a dropped bomb: {point, watch, site, spots, camp: true}, or null when it stays where the plan has it. */
export const campOf = ({ team, bot }) => team.camp?.posts.get(bot.id) ?? null;

/** A CT did not get to its corner: nobody of the team goes there for this bomb. */
export function leaveCorner({ team, bot }) {
  const post = team.camp?.posts.get(bot.id);
  if (!post) return;
  team.camp.left.push(post.point);
  team.camp.posts.delete(bot.id);
}

/** The ids of the CTs that come to the bomb, the nearest by its way first. With two CTs or more one keeps the sites at least. */
function campers(brain, camp) {
  const { nav } = brain;
  const to = nearestNode(nav, [camp.bomb[0], camp.bomb[1], camp.bomb[2] + 36], 4, 96);
  const ways = to >= 0 ? distancesTo(nav, to) : null;
  const near = [];
  for (const p of teamPlayers(brain, 'CT')) {
    const bot = p.alive && p.own ? brain.bots.get(p.id) : null;
    // A bot on the route of its player does not come.
    if (!bot || onRoute({ bot, s: bot.s, frame: brain.now })) continue;
    const n = ways ? nearestNode(nav, p.origin, 3, 48) : -1;
    const way = n >= 0 ? ways[n] : Infinity;
    if (way <= CAMP_WAY) near.push({ id: p.id, way: way - (camp.ids.includes(p.id) ? CAMP_KEPT : 0) });
  }
  near.sort((a, b) => a.way - b.way || (a.id < b.id ? -1 : 1));
  return near.slice(0, max(1, round(aliveCount(brain, 'CT') * CAMP_PART))).map((x) => x.id);
}

/** The best corner for the CT `p`, of all floors that see the bomb; null with none. */
function corner(brain, camp, p) {
  const { nav, ports } = brain;
  const { bomb, scan, worth, left } = camp;
  const { gates } = scan;
  const o = p.origin;
  const taken = [...camp.posts.values()].filter(Boolean).map((x) => x.point);
  const start = brain.spawnMid.T ? nearestNode(nav, brain.spawnMid.T, 8, 200) : -1;
  const runs = start >= 0 ? distancesFrom(nav, start) : null;
  const at = nearestNode(nav, [bomb[0], bomb[1], bomb[2] + 36], 4, 96);
  const side = (x) => (atan2(x[1] - bomb[1], x[0] - bomb[0]) * 180) / PI;
  const hidden = (mask) => worth.reduce((n, w, k) => n + (mask & (1 << k) ? 0 : w), 0);
  const rated = [];
  for (const floor of scan.floors) {
    const n = floor.point;
    if (taken.some((t) => flat(t, n) < MATE_ROOM) || left.some((t) => flat(t, n) < LEFT_ROOM) || gates.some((g) => flat(g, n) < GATE_ROOM)) continue;
    let least = HIDDEN * hidden(floor.mask) - flat(n, o) * WAY;
    if (taken.length && taken.every((t) => abs(turn(side(t) - side(n))) > CROSSFIRE)) least += CROSSED;
    if (runs && at >= 0 && runs[floor.node] < runs[at]) least -= PAST;
    rated.push({ floor, least });
  }
  rated.sort((a, b) => b.least - a.least || a.floor.node - b.floor.node);
  let best = null;
  for (const r of rated) {
    // The cover is 2 at most: no floor from here on can win.
    if (best && r.least + 2 <= best.score) break;
    const score = r.least + shelter(ports, r.floor.point, bomb);
    if ((!best || score > best.score) && reaches(nav, o, r.floor.point)) best = { ...r, score };
  }
  if (!best) return null;
  const { point, mask } = best.floor;
  const spots = spotsAbout(brain, point, (x) => {
    if (flat(x, bomb) < CAMP_NEAR) return false;
    const lines = linesFrom(brain, scan, x);
    return lines.sees && hidden(lines.mask) >= hidden(mask);
  });
  return { point, watch: [...bomb], site: nearestSite(brain, bomb), spots, camp: true };
}
