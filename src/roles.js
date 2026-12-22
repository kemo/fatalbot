// The jobs of the players in a round with no recorded formation. A player's preference stays with its id
// across rounds and changes of controller. It uses a separate stream so it does not change the hand or the map.
import { abs, distance, eyeOf, flat } from './geometry.js';
import { carrierOf } from './senses.js';
import { findPath, nearestNode, pathLength } from './nav.js';
import { siteWay } from './sites.js';

// The median distance to the nearest teammate for a T at second 16 in the demos (tools/rounds.js).
const GAP = 275;
// Two places further apart than LINK_FAR are no pair. A way that is LINK_WORST too long is as bad as none (units).
const LINK_FAR = 1000;
const LINK_WORST = 1200;
const LINK_SEARCH = 60000;

export function initiative(brain, id, skill) {
  // Both hosts can use numbers or strings for ids. Keep the draw independent of the order of joins.
  let key = 17;
  for (const ch of String(id)) key = (Math.imul(key, 31) + ch.codePointAt(0)) | 0;
  return skill.aggression + brain.random.fork(key)(-0.08, 0.08);
}

const eagerFirst = (a, b) => b.initiative - a.initiative;
const eye = (p) => [p[0], p[1], p[2] + 17];

/** The players who like to go first take the lead. A carrier stays with a partner. */
export function attackRoles(brain, bots) {
  const roles = new Map();
  const carrier = carrierOf(brain);
  // The carrier is the first support player, even with an odd number of bots.
  const free = [...bots].sort((a, b) => Number(a.id === carrier) - Number(b.id === carrier) || eagerFirst(a, b));
  const people = brain.census.T.players.filter((p) => p.alive && !p.own);
  // A person chooses their own way. Give one bot the job of keeping room for them when their ways meet.
  for (const person of people) {
    if (!free.length) break;
    const second = free.pop();
    roles.set(second.id, { role: 'support', partner: person.id });
  }
  while (free.length >= 2) {
    const lead = free.shift();
    const second = free.pop();
    roles.set(lead.id, { role: 'entry', partner: second.id });
    roles.set(second.id, { role: 'support', partner: lead.id });
  }
  if (free.length) roles.set(free[0].id, { role: 'lurker', partner: null });
  return roles;
}

/** The length of the way from each place to each other one, as [from][to] (cached for the list of places). */
function linksOf(brain, places) {
  let links = known.get(places);
  if (links) return links;
  const { nav } = brain;
  const nodes = places.map((p) => nearestNode(nav, p, 3, 64));
  links = places.map(() => []);
  nodes.forEach((to, j) => {
    nodes.forEach((from, i) => {
      const near = from >= 0 && to >= 0 && flat(places[i], places[j]) <= LINK_FAR;
      const path = near ? findPath(nav, from, to, LINK_SEARCH) : null;
      links[i][j] = path ? pathLength(path) : Infinity;
    });
  });
  known.set(places, links);
  return links;
}

const known = new WeakMap();

/**
 * Spread the pairs across the ways in. The two places of a pair are chosen together: the second player stands behind
 * the first, in its sight, a short way from it.
 */
export function pairPlaces(brain, site, roles, places) {
  const links = linksOf(brain, places);
  const free = places.map((p, i) => ({ p, i, way: siteWay(brain, site, p) }));
  const spots = new Map();
  const take = (id, at) => {
    if (!at) return;
    spots.set(id, at.p);
    free.splice(free.indexOf(at), 1);
  };
  const best = (score) => free.reduce((b, at) => (b && score(b) >= score(at) ? b : at), null);
  const room = (p) => Math.min(1600, ...[...spots.values()].map((q) => distance(p, q)));
  const behind = (lead, { p, i, way }) => {
    const link = links[i][lead.i];
    const clear = brain.ports.traceLine(eye(p), eye(lead.p)) >= 1;
    return -Math.min(LINK_WORST, abs(link - GAP)) - (way < lead.way ? GAP : 0) - (clear ? 0 : GAP);
  };
  for (const [id, job] of roles) {
    if (job.role !== 'entry') continue;
    const second = (lead) => Math.max(-LINK_WORST, ...free.filter((at) => at !== lead).map((at) => behind(lead, at)));
    const lead = best((at) => room(at.p) - at.way * 0.25 + second(at));
    if (!lead) break;
    take(id, lead);
    take(job.partner, best((at) => behind(lead, at)));
  }
  for (const id of roles.keys()) if (!spots.has(id)) take(id, best(({ p }) => room(p)));
  return spots;
}

/** Slow down only while the partner is moving ahead along the same way. Never wait for a missing player. */
export function giveRoom(c, goal) {
  if (goal.task !== 'stage' && goal.task !== 'site') return false;
  const job = c.team.plan?.roles?.get(c.me.id);
  if (job?.role !== 'support' || c.hurry || c.me.onLadder || !c.me.onGround) return false;
  const mate = c.mates.find((p) => p.id === job.partner);
  if (!mate?.alive || mate.onLadder || !mate.onGround) return false;
  const o = c.me.origin;
  const p = mate.origin;
  if (abs(p[2] - o[2]) > 48 || flat(o, p) > 160 || flat(p, goal.point) + 32 > flat(o, goal.point)) return false;
  const [vx, vy] = mate.velocity;
  return vx * (p[0] - o[0]) + vy * (p[1] - o[1]) > 80 * flat(o, p) && c.brain.ports.traceLine(eyeOf(c.me), eyeOf(mate)) >= 1;
}
