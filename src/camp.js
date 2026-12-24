// The CTs about a dropped bomb that one of them saw (the owner's rule of 2026-12-24). The Ts must come for it, so the CTs wait
// around the corners: at floors that see the bomb and that the ways of the Ts to it do not see.

import { PI, abs, atan2, flat, hypot, turn } from './geometry.js';
import { distancesFrom, distancesTo, nearestNode, nodePoint, reaches } from './nav.js';
import { gatesOf, nearestSite, shelter, spotsAbout } from './sites.js';
import { pointKey } from './walk.js';

// A CT with a way of up to CAMP_WAY to the bomb comes (units), and this part of the living CTs at most: 5 to 20 s after the sight
// 50% to 60% of the recorded CTs are within 1,000 units of the bomb (docs/measures/2026-12-24-bomb.md). The others keep the sites.
const CAMP_WAY = 2500;
const CAMP_PART = 0.6;
// The CTs that come are chosen this often (s). One that comes already keeps its part while another is up to CAMP_KEEP nearer.
const CAMP_EVERY = 1;
const CAMP_KEEP = 400;
// The corner: this far from the bomb and from the floors where the Ts come (units), chosen among this many floors.
const CAMP_NEAR = 200;
const CAMP_FAR = 900;
const CAMP_RISE = 160;
const CAMP_TRIES = 160;
const CAMP_CLEAR = 250;
// Two CTs stand this far apart (units), better with this angle between their views of the bomb (degrees).
const CAMP_APART = 180;
const CROSSFIRE = 35;
// What counts in the choice of a corner: out of the sight of the Ts' ways, the angle to a teammate, a floor past the bomb, the way.
const HIDDEN = 2;
const CROSSED = 0.7;
const PAST = 1.5;
const WAY = 1 / 800;
const EYE = 17;

const eyeAt = (p) => [p[0], p[1], p[2] + EYE];

/** The CTs of this brain that come to the bomb, the nearest first: one answer a CAMP_EVERY for the team. */
function camping({ team, brain, mates, mateCount, time }, bomb) {
  const key = pointKey(bomb);
  if (team.camp?.key !== key) team.camp = { key, at: -Infinity, ids: new Set(), posts: new Map(), left: [], tick: -1 };
  const camp = team.camp;
  if (time - camp.at < CAMP_EVERY) return camp;
  camp.at = time;
  const { nav } = brain;
  const to = nearestNode(nav, [bomb[0], bomb[1], bomb[2] + 36], 4, 96);
  const ways = to >= 0 ? distancesTo(nav, to) : null;
  const near = [];
  for (const p of mates) {
    if (!p.alive || !p.own) continue;
    const n = ways ? nearestNode(nav, p.origin, 3, 48) : -1;
    const way = n >= 0 ? ways[n] : Infinity;
    if (way <= CAMP_WAY) near.push([way - (camp.ids.has(p.id) ? CAMP_KEEP : 0), p.id]);
  }
  near.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  camp.ids = new Set(near.slice(0, Math.ceil(mateCount * CAMP_PART)).map((x) => x[1]));
  for (const id of camp.posts.keys()) if (!camp.ids.has(id)) camp.posts.delete(id);
  return camp;
}

/** The post of this CT about a dropped bomb: {point, watch, site, spots, camp: true}, or null when it stays where the plan has it. */
export function campOf(c, bomb) {
  const { bot, brain, tick } = c;
  const camp = camping(c, bomb);
  if (!camp.ids.has(bot.id)) return null;
  if (!camp.posts.has(bot.id)) {
    // One choice a tick for the team: it costs a few hundred traces.
    if (camp.tick === tick) return null;
    camp.tick = tick;
    camp.posts.set(bot.id, corner(c, bomb, [...camp.posts.values()].filter(Boolean).map((p) => p.point), camp.left));
  }
  const post = camp.posts.get(bot.id);
  if (post) post.site ??= nearestSite(brain, bomb);
  return post;
}

/** A CT did not get to its corner: nobody of the team goes there for this bomb. */
export function leaveCorner({ team, bot }) {
  const post = team.camp?.posts.get(bot.id);
  if (!post) return;
  team.camp.left.push(post.point);
  team.camp.posts.delete(bot.id);
}

function corner({ me, brain }, bomb, taken, left) {
  const { nav, ports } = brain;
  const o = me.origin;
  const top = [bomb[0], bomb[1], bomb[2] + 8];
  // A gate counts by its way from the T spawn: the Ts come by the short ways most of the time.
  const ways = gatesOf(brain, bomb, 'T');
  const gates = ways.map((g) => g.point);
  const worth = ways.map((g) => 1 / Math.max(1, g.way));
  const all = worth.reduce((n, w) => n + w, 0) || 1;
  const start = brain.spawnMid.T ? nearestNode(nav, brain.spawnMid.T, 8, 200) : -1;
  const runs = start >= 0 ? distancesFrom(nav, start) : null;
  const at = nearestNode(nav, [bomb[0], bomb[1], bomb[2] + 36], 4, 96);
  const side = (p) => (atan2(p[1] - bomb[1], p[0] - bomb[0]) * 180) / PI;
  const hidden = (p) => gates.reduce((n, g, i) => n + (ports.traceLine(eyeAt(g), eyeAt(p)) < 1 ? worth[i] : 0), 0) / all;
  const near = [];
  for (let i = 0; i < nav.count; i++) {
    const d = hypot(nav.xyz[i * 3] - bomb[0], nav.xyz[i * 3 + 1] - bomb[1]);
    if (d >= CAMP_NEAR && d <= CAMP_FAR && abs(nav.xyz[i * 3 + 2] - bomb[2] - 36) < CAMP_RISE && nav.offsets[i + 1] - nav.offsets[i] >= 5) near.push(i);
  }
  let best = null;
  const step = Math.max(1, Math.floor(near.length / CAMP_TRIES));
  for (let k = 0; k < near.length; k += step) {
    const p = nodePoint(nav, near[k]);
    if (taken.some((t) => flat(t, p) < CAMP_APART) || left.some((t) => flat(t, p) < CAMP_APART / 2) || gates.some((g) => flat(g, p) < CAMP_CLEAR) || ports.traceLine(eyeAt(p), top) < 1) continue;
    const covered = hidden(p);
    let score = HIDDEN * covered + shelter(ports, p, bomb) - flat(p, o) * WAY;
    if (taken.length && taken.every((t) => abs(turn(side(t) - side(p))) > CROSSFIRE)) score += CROSSED;
    if (runs && at >= 0 && runs[near[k]] < runs[at]) score -= PAST;
    if ((!best || score > best.score) && reaches(nav, o, p)) best = { point: p, score, covered };
  }
  if (!best) return null;
  const spots = spotsAbout(brain, best.point, (p) => flat(p, bomb) >= CAMP_NEAR && ports.traceLine(eyeAt(p), top) >= 1 && hidden(p) >= best.covered);
  return { point: best.point, watch: [bomb[0], bomb[1], bomb[2]], site: null, spots, camp: true };
}
