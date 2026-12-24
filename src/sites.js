// What a team must know of a bomb site to defend it: the ways that the attackers come in by, and the posts that
// watch those ways from cover. Both come from the nav graph and the level's lines of sight, once a map. After the
// approach areas and the hiding spots of the official CS bot's nav mesh; the mined places of the demos can replace
// the posts later (spec 01, section 6).

import { PI, abs, cos, distance, flat, hypot, min, sin, yawTo, turn } from './geometry.js';
import { WALK, distancesFrom, distancesTo, findPath, nearestNode, nodePoint, pathLength, reaches } from './nav.js';

// A way in is named by the point of the attackers' path this far from the site's middle.
const ENTRY_DISTANCE = 650;
// At most this many ways in; another way counts when its point lies this far from the others, and its path is no
// longer than this many times the shortest.
const MAX_ENTRIES = 3;
const ENTRY_APART = 400;
const ENTRY_DETOUR = 2.2;
// The floors this near a found way in are closed for the next search, so that it finds another way.
const ENTRY_CLOSE = 320;
// The route of an attacker is kept as floors this far apart (waysIn).
const WAY_STEP = 100;
// A post lies within this of the site's middle; so many floors are tried; so many posts are kept, this far apart.
const POST_REACH = 800;
const POST_TRIES = 220;
const POSTS_KEPT = 14;
const POST_APART = 120;
// The best distance from a post to the way in that it watches, and the rays that measure how open a post stands.
const WATCH_BEST = 700;
const RAYS = 16;
const RAY_REACH = 1200;
const RAY_OPEN = 500;
const EYE = 17;
// A defender must stand at its post this long before the first attacker can see it there (s): the time to stop
// and to aim. A defender that still runs when the attackers come is shot in the open.
const POST_LEAD = 0.5;
// The run of a player with a rifle, units a second (tactics.js RUN_SPEED).
export const RUN = 240;
// An attacker counts for a post from this near; every so many floors are asked for a line to a post. A longer
// reach and a longer lead take away the forward posts of a site, and those posts keep the attackers out of it
// (docs/measures/2026-11-11-night.md).
const SIGHT_REACH = 1000;
const SIGHT_STEP = 3;
// A site with fewer posts in time than this takes posts further back too, out to BACK_REACH from its middle.
const POSTS_IN_TIME = 5;
const BACK_REACH = 1600;
// The attackers wait out of the sight of the posts within this distance, so many on each way in, this far apart.
const STAGE_SIGHT = 2000;
const STAGE_EACH = 3;
// A step about the place can bring a pair closer than this (docs/measures/2026-12-15-team-roles.md).
const STAGE_APART = 320;
const SOLO_APART = 90;

// A player that holds a place steps between floors this near it and at its height, so many of them, this far apart.
const SPOT_REACH = 176;
const SPOT_RISE = 24;
const SPOTS = 4;
const SPOT_APART = 48;

// A long post, for a sniper rifle: a post with a clear line of LONG_SIGHT units or more to the way of the attackers. A
// line longer than LONG_MOST counts for no more. The recorded CTs kill with the AWP at 1145 units (the middle), half of
// them between 788 and 1568 (docs/measures/2026-12-22-awp.md). The way is asked every LONG_STEP floors.
const LONG_SIGHT = 800;
const LONG_MOST = 1600;
const LONG_STEP = 3;

// The gates of a bomb: the floors at which a player comes within GATE_WAY of it by its way (units). Two gates lie GATE_APART or
// more from each other, or GATE_RISE in height. A gate whose way from the spawn is over GATE_DETOUR times the shortest is none.
const GATE_WAY = 800;
const GATE_APART = 250;
const GATE_RISE = 96;
const GATE_DETOUR = 2.5;
// A gate nearer than this to a player is no angle that it watches. A bit mask holds at most GATES_MOST gates.
const GATE_NEAR = 240;
const GATES_MOST = 30;
// So many places of a bomb are kept for a level and a side.
const GATES_KEPT = 32;

const eyeAt = (p) => [p[0], p[1], p[2] + EYE];

/**
 * The cover (0 to 2) of a standing player at `p` that looks at `watch`: behind it, and at its better side. A surface at the
 * shoulder counts more than one at the end of the 192 unit local move in mark 2.
 */
export function shelter(ports, p, watch) {
  const eye = eyeAt(p);
  const scale = 192 / (flat(p, watch) || 1);
  const x = (watch[0] - p[0]) * scale;
  const y = (watch[1] - p[1]) * scale;
  const cover = (dx, dy) => 1 - ports.traceLine(eye, [p[0] + dx, p[1] + dy, eye[2]]);
  return cover(-x, -y) + Math.max(cover(y, -x), cover(-y, x));
}

/** The middle of a bomb site, at the height of a player on its floor. */
export const siteMid = (site) => [(site.mins[0] + site.maxs[0]) / 2, (site.mins[1] + site.maxs[1]) / 2, site.mins[2] + 36];

/** The units of the way from site `k` to each floor, or null for a site off the graph. */
export function siteWays(brain, k) {
  const ways = (brain.nav.siteWays ??= []);
  if (ways[k] === undefined) {
    const n = nearestNode(brain.nav, siteMid(brain.map.bombSites[k]), 6, 200);
    ways[k] = n >= 0 ? distancesFrom(brain.nav, n) : null;
  }
  return ways[k];
}

/**
 * The units of the way from site `k` to a point, and not the level distance: the sites of de_nuke lie one over the
 * other. Off the graph it is the level distance and two times the height.
 */
export function siteWay(brain, k, point, node = nearestNode(brain.nav, point, 4, 96)) {
  const way = node < 0 ? Infinity : (siteWays(brain, k)?.[node] ?? Infinity);
  if (way < Infinity) return way;
  const mid = siteMid(brain.map.bombSites[k]);
  return flat(mid, point) + 2 * abs(mid[2] - point[2]);
}

/**
 * The index of the bomb site with the shortest way to a point, of those that `open` takes; -1 with none. The level
 * distance counts only when no such site has a way: a site off the graph would win by it over a way round a wall.
 */
export function nearestSite(brain, point, open = () => true) {
  const node = nearestNode(brain.nav, point, 4, 96);
  const taken = brain.map.bombSites.flatMap((site, k) => (open(k, site) ? [k] : []));
  const byWay = node < 0 ? [] : taken.filter((k) => (siteWays(brain, k)?.[node] ?? Infinity) < Infinity);
  let best = -1;
  let bestWay = Infinity;
  for (const k of byWay.length ? byWay : taken) {
    const way = siteWay(brain, k, point, node);
    if (way < bestWay) [best, bestWay] = [k, way];
  }
  return best;
}

/** True when the box of a player at `origin` touches the box of a site. */
export function touches(site, origin) {
  const [x, y, z] = origin;
  return Boolean(site) && x + 16 > site.mins[0] && x - 16 < site.maxs[0] && y + 16 > site.mins[1] && y - 16 < site.maxs[1] && z + 36 > site.mins[2] && z - 36 < site.maxs[2];
}

/** True when the box of a player at `origin` touches a bomb site of the map. */
export const inBombSite = (map, origin) => map.bombSites.some((site) => touches(site, origin));

/** The ways in and the posts of site `k` (cached on the brain): {mid, entries, retake, posts, outer}. */
export function siteInfo(brain, k) {
  const cache = (brain.nav.sites ??= []);
  if (cache[k]) return cache[k];
  const site = brain.map.bombSites[k];
  const mid = siteMid(site);
  const ways = [];
  const entries = entriesOf(brain, mid, brain.spawnMid.T, ways);
  const retake = entriesOf(brain, mid, brain.spawnMid.CT);
  cache[k] = { mid, entries, retake, ways, ...postsOf(brain, mid, entries) };
  return cache[k];
}

/**
 * The routes of an attacker from its spawn to the site by each way in: [{floors, front}]. `floors` lie WAY_STEP apart:
 * [{point, at}], with the second of the run at which the attacker is there. `front` is the second at which the attacker
 * gets to the first floor that a defender can hold before it: there the teams meet.
 */
export const waysIn = (brain, k) => siteInfo(brain, k).ways;

function timedWay(brain, path) {
  const runs = runsOf(brain);
  const floors = [];
  let front = null;
  let run = 0;
  let next = 0;
  for (let i = 0; i < path.length; i++) {
    if (i) run += distance(path[i - 1].point, path[i].point);
    if (run < next) continue;
    const node = nearestNode(brain.nav, path[i].point, 4, 96);
    if (front === null && runs && node >= 0 && runs.CT[node] <= run) front = run / RUN;
    floors.push({ point: path[i].point, at: run / RUN });
    next = run + WAY_STEP;
  }
  return { floors, front: front ?? run / RUN };
}

/**
 * The gates of a bomb at `point` for the players of `side`: [{point, way}], every angle from which they can come to it, the shortest
 * way from their spawn first (`way`, units). The search goes out from the bomb and not in from the spawn, so it finds also the ways
 * that no shortest path takes. A floor that only a way past the bomb leads to is no gate.
 */
export function gatesOf(brain, point, side = 'CT') {
  const { nav } = brain;
  const bomb = nearestNode(nav, [point[0], point[1], point[2] + 36], 4, 96);
  const start = brain.spawnMid[side] ? nearestNode(nav, brain.spawnMid[side], 8, 200) : -1;
  if (bomb < 0 || start < 0) return [];
  const known = ((nav.gates ??= {})[side] ??= new Map());
  if (known.has(bomb)) return known.get(bomb);
  const ways = distancesTo(nav, bomb);
  const from = distancesFrom(nav, start);
  const inside = (i) => ways[i] < GATE_WAY;
  // From the spawn over the floors outside: a spawn within the reach of the bomb starts at the nearest floor out of it.
  let first = start;
  if (inside(start)) {
    first = -1;
    for (let i = 0; i < nav.count; i++) if (!inside(i) && ways[i] < Infinity && from[i] < Infinity && (first < 0 || from[i] < from[first])) first = i;
  }
  const rim = [];
  if (first >= 0) {
    const seen = new Uint8Array(nav.count);
    seen[first] = 1;
    for (const stack = [first]; stack.length; ) {
      const at = stack.pop();
      let edge = false;
      for (let e = nav.offsets[at]; e < nav.offsets[at + 1]; e++) {
        const next = nav.to[e];
        if (inside(next)) edge = true;
        else if (!seen[next]) {
          seen[next] = 1;
          stack.push(next);
        }
      }
      if (edge) rim.push(at);
    }
  }
  rim.sort((a, b) => from[a] - from[b] || a - b);
  const gates = [];
  for (const i of rim) {
    if (gates.length === GATES_MOST || from[i] > from[rim[0]] * GATE_DETOUR + GATE_WAY) break;
    const p = nodePoint(nav, i);
    if (!gates.some((g) => flat(g.point, p) < GATE_APART && abs(g.point[2] - p[2]) < GATE_RISE)) gates.push({ point: p, way: from[i] });
  }
  if (known.size >= GATES_KEPT) known.clear();
  known.set(bomb, gates);
  return gates;
}

/** The gates that a player at the floor `node` has a clear line to, as a bit mask (bit k for gate k). Found once for each floor. */
export function gatesSeen(brain, gates, node) {
  const { nav, ports } = brain;
  const seen = (gates.seen ??= new Map());
  let mask = seen.get(node);
  if (mask === undefined) {
    const p = nodePoint(nav, node);
    mask = 0;
    gates.forEach((g, k) => {
      if (flat(g.point, p) >= GATE_NEAR && ports.traceLine(eyeAt(p), eyeAt(g.point)) >= 1) mask |= 1 << k;
    });
    seen.set(node, mask);
  }
  return mask;
}

/** Where the routes from one team's spawn come within ENTRY_DISTANCE of the site. `ways` takes the route of each. */
function entriesOf(brain, mid, start, ways = null) {
  const { nav } = brain;
  if (!start) return [];
  const from = nearestNode(nav, start, 8, 200);
  const to = nearestNode(nav, mid, 8, 200);
  if (from < 0 || to < 0) return [];
  // A found way in is closed for the next search: with no other way, that search ends without one.
  const closed = new Uint8Array(nav.count);
  const cost = (node) => (closed[node] ? Infinity : 0);
  const found = [];
  let shortest = Infinity;
  for (let tries = 0; tries < MAX_ENTRIES + 2 && found.length < MAX_ENTRIES; tries++) {
    const path = findPath(nav, from, to, nav.count + 1, null, cost);
    if (!path) break;
    const length = pathLength(path);
    shortest = Math.min(shortest, length);
    if (length > shortest * ENTRY_DETOUR) break;
    let entry = null;
    for (let i = path.length - 1; i >= 0 && !entry; i--) if (flat(path[i].point, mid) >= ENTRY_DISTANCE) entry = path[i].point;
    if (!entry) break;
    if (!found.some((e) => flat(e, entry) < ENTRY_APART)) {
      found.push(entry);
      ways?.push(timedWay(brain, path));
    }
    for (let i = 0; i < nav.count; i++) {
      if (hypot(nav.xyz[i * 3] - entry[0], nav.xyz[i * 3 + 1] - entry[1]) < ENTRY_CLOSE && abs(nav.xyz[i * 3 + 2] - entry[2]) < 160) closed[i] = 1;
    }
  }
  return found;
}

/**
 * The runs of both teams from their spawns, for the posts' timing: {T, CT (prices to every floor), order (the
 * floors from the nearest to the T spawn on, every SIGHT_STEP-th)}. Null when a spawn is off the graph.
 */
export function runsOf(brain) {
  const { nav } = brain;
  if (nav.runs !== undefined) return nav.runs;
  const t = brain.spawnMid.T ? nearestNode(nav, brain.spawnMid.T, 8, 200) : -1;
  const ct = brain.spawnMid.CT ? nearestNode(nav, brain.spawnMid.CT, 8, 200) : -1;
  nav.runs = null;
  if (t < 0 || ct < 0) return null;
  const T = distancesFrom(nav, t);
  const order = [];
  for (let i = 0; i < nav.count; i += SIGHT_STEP) if (T[i] < Infinity) order.push(i);
  order.sort((a, b) => T[a] - T[b] || a - b);
  nav.runs = { T, CT: distancesFrom(nav, ct), order };
  return nav.runs;
}

/**
 * True when a defender stands at the floor `node` POST_LEAD seconds before the first attacker can see it there:
 * both run from their spawns, the attacker to the first floor with a line to the post. `step` asks only every
 * so many of the attackers' floors.
 */
function inTime(brain, runs, node, step = 1) {
  const { nav, ports } = brain;
  const p = nodePoint(nav, node);
  const eye = eyeAt(p);
  // The attackers must not see the post before this price of their run.
  const safe = runs.CT[node] + POST_LEAD * RUN;
  for (let k = 0; k < runs.order.length; k += step) {
    const i = runs.order[k];
    if (runs.T[i] >= safe) return true;
    const o = i * 3;
    if (hypot(nav.xyz[o] - p[0], nav.xyz[o + 1] - p[1]) > SIGHT_REACH) continue;
    if (ports.traceLine([nav.xyz[o], nav.xyz[o + 1], nav.xyz[o + 2] + EYE], eye) >= 1) return false;
  }
  return true;
}

/**
 * The floors near the site that watch a way in from cover, the best first. Each says whether a defender is there
 * in time (`late`); where few are, floors further back on the defenders' side follow, which are.
 */
function postsOf(brain, mid, entries) {
  const { nav, ports } = brain;
  const kept = [];
  const outer = [];
  const result = { posts: kept, outer };
  if (!entries.length) return result;
  const home = brain.spawnMid.CT ?? mid;
  /** The value of a floor as a post, or null: {node, point, sees, score}. `back`: a floor that sees the site counts too. */
  const rate = (node, back) => {
    const p = nodePoint(nav, node);
    // A floor by a wall or on an edge is no place to stand a round.
    if (nav.offsets[node + 1] - nav.offsets[node] < 5) return null;
    const eye = eyeAt(p);
    const sees = entries.map((e) => ports.traceLine(eye, eyeAt(e)) >= 1);
    if (!sees.some(Boolean) && !(back && ports.traceLine(eye, eyeAt(mid)) >= 1)) return null;
    let watch = 0;
    sees.forEach((yes, i) => {
      if (yes) watch = Math.max(watch, 1 - Math.min(1, abs(flat(p, entries[i]) - WATCH_BEST) / WATCH_BEST));
    });
    // On the attackers' side of a way in, the post is in their path, not behind cover.
    if (entries.some((e) => flat(p, e) < 250)) return null;
    let open = 0;
    for (let r = 0; r < RAYS; r++) {
      const a = (r / RAYS) * PI * 2;
      if (ports.traceLine(eye, [eye[0] + cos(a) * RAY_REACH, eye[1] + sin(a) * RAY_REACH, eye[2]]) * RAY_REACH > RAY_OPEN) open++;
    }
    if (!reaches(nav, home, p)) return null;
    return { node, point: p, sees, score: sees.filter(Boolean).length * 0.5 + watch + (1 - open / RAYS) * 1.2 };
  };
  const byScore = (a, b) => b.score - a.score || a.point[0] - b.point[0] || a.point[1] - b.point[1];
  const near = [];
  for (let i = 0; i < nav.count; i++) {
    if (hypot(nav.xyz[i * 3] - mid[0], nav.xyz[i * 3 + 1] - mid[1]) <= POST_REACH && abs(nav.xyz[i * 3 + 2] - mid[2]) < 220) near.push(i);
  }
  const step = Math.max(1, Math.floor(near.length / POST_TRIES));
  const scored = [];
  for (let k = 0; k < near.length; k += step) {
    const post = rate(near[k], false);
    if (post) scored.push(post);
  }
  scored.sort(byScore);
  for (const s of scored) {
    if (kept.length === POSTS_KEPT) break;
    if (!kept.some((q) => flat(q.point, s.point) < POST_APART)) kept.push(s);
  }
  const runs = runsOf(brain);
  if (!runs) return result;
  // A rotator can watch a way in from outside the site. Keep the same checks for cover, timing and reach.
  const mids = brain.map.bombSites.map(siteMid);
  const wide = [];
  const stride = Math.max(1, Math.floor(nav.count / 800));
  for (let i = 0; i < nav.count; i += stride) {
    const p = nodePoint(nav, i);
    if (abs(p[2] - mid[2]) > 160 || flat(p, mid) > 1400 || mids.some((m) => flat(p, m) < 900)) continue;
    if (runs.CT[i] + POST_LEAD * RUN > runs.T[i]) continue;
    const post = rate(i, false);
    if (post) wide.push(post);
  }
  wide.sort(byScore);
  for (const post of wide.slice(0, POSTS_KEPT)) {
    if (outer.length >= 4) break;
    if (inTime(brain, runs, post.node)) outer.push(post);
  }
  for (const post of kept) post.late = !inTime(brain, runs, post.node);
  let found = kept.filter((p) => !p.late).length;
  if (found >= POSTS_IN_TIME) return result;
  // Too few in time: the floors out to BACK_REACH that are no further from the defenders' spawn than the site is,
  // and that see a way in or the site itself. Of those in time, the nearer to the site is the better.
  const midNode = nearestNode(nav, mid, 8, 200);
  const back = [];
  for (let i = 0; i < nav.count; i++) {
    if (hypot(nav.xyz[i * 3] - mid[0], nav.xyz[i * 3 + 1] - mid[1]) <= BACK_REACH && abs(nav.xyz[i * 3 + 2] - mid[2]) < 300 && (midNode < 0 || runs.CT[i] <= runs.CT[midNode])) back.push(i);
  }
  const more = [];
  for (const node of back) {
    // An attacker that stands on a floor sees it: where the attackers are first, no line needs a trace.
    // A coarse look first: most floors fail it, and each look costs many traces.
    if (runs.T[node] < runs.CT[node] + POST_LEAD * RUN || !inTime(brain, runs, node, 4)) continue;
    const post = rate(node, true);
    if (!post || !inTime(brain, runs, node)) continue;
    post.score += 1 - flat(post.point, mid) / BACK_REACH;
    post.late = false;
    post.back = true;
    more.push(post);
  }
  more.sort(byScore);
  for (const s of more) {
    if (found >= POSTS_IN_TIME) break;
    // As far apart as two defenders stand (choosePost), so that each of these posts can hold one.
    if (kept.some((q) => !q.late && flat(q.point, s.point) < POST_APART * 1.5)) continue;
    kept.push(s);
    found++;
  }
  return result;
}

/**
 * The floors about `point` that a player who holds it steps to: within SPOT_REACH by plain steps of the graph, at
 * the height of the point, not by a wall or on an edge, with a free straight walk from the point, and good by
 * `good(floor)`. At most SPOTS, the furthest first, SPOT_APART from the point and from each other.
 */
export function spotsAbout(brain, point, good = () => true) {
  const { nav, ports } = brain;
  const start = nearestNode(nav, point, 2, 40);
  if (start < 0) return [];
  const seen = new Set([start]);
  const found = [];
  for (const queue = [start]; queue.length; ) {
    const at = queue.shift();
    for (let e = nav.offsets[at]; e < nav.offsets[at + 1]; e++) {
      const next = nav.to[e];
      if (nav.kinds[e] !== WALK || seen.has(next)) continue;
      seen.add(next);
      const p = nodePoint(nav, next);
      if (flat(p, point) > SPOT_REACH || abs(p[2] - point[2]) > SPOT_RISE) continue;
      queue.push(next);
      // A floor by a wall or on an edge is no place to stand (as for a post).
      if (nav.offsets[next + 1] - nav.offsets[next] < 5) continue;
      if (flat(p, point) >= SPOT_APART && ports.traceHull(point, p, false) >= 1 && good(p)) found.push(p);
    }
  }
  found.sort((a, b) => flat(b, point) - flat(a, point) || a[0] - b[0] || a[1] - b[1]);
  const kept = [];
  for (const p of found) {
    if (kept.length === SPOTS) break;
    if (!kept.some((q) => flat(q, p) < SPOT_APART)) kept.push(p);
  }
  return kept;
}

function postAt(info, point) {
  const near = (p) => flat(p.point, point) < 8 && abs(p.point[2] - point[2]) < 8;
  return info.posts.find(near) ?? info.outer.find(near);
}

/**
 * The floors about a post of site `k` that watch what the post watches: a way in that it sees, or the site for a
 * post further back. Found once for each post; empty for a place that is no post of the site.
 */
export function postSpots(brain, k, point) {
  const info = siteInfo(brain, k);
  const post = postAt(info, point);
  if (!post) return [];
  if (post.spots) return post.spots;
  const { ports } = brain;
  const watched = info.entries.filter((_, i) => post.sees[i]);
  post.spots = spotsAbout(brain, post.point, (p) => {
    if (info.entries.some((e) => flat(p, e) < 250)) return false;
    const eye = eyeAt(p);
    return watched.length ? watched.some((e) => ports.traceLine(eye, eyeAt(e)) >= 1) : ports.traceLine(eye, eyeAt(info.mid)) >= 1;
  });
  return post.spots;
}

/**
 * The posts of site `k` with a long line to a way of the attackers, the longest line first: [{post, watch (the floor at
 * the far end), far (units)}]. Found once a map, for the players with a sniper rifle.
 */
export function longPosts(brain, k) {
  const info = siteInfo(brain, k);
  if (info.long) return info.long;
  const { nav, ports } = brain;
  info.long = [];
  const from = brain.spawnMid.T ? nearestNode(nav, brain.spawnMid.T, 8, 200) : -1;
  if (from < 0) return info.long;
  const ways = info.entries.flatMap((entry) => {
    const path = findPath(nav, from, nearestNode(nav, entry, 4, 64), nav.count + 1) ?? [];
    return path.filter((_, i) => i % LONG_STEP === 0).map((n) => n.point);
  });
  for (const post of [...info.posts, ...info.outer]) {
    if (post.back) continue;
    const eye = eyeAt(post.point);
    let best = null;
    for (const p of ways) {
      const far = flat(p, post.point);
      if (far < LONG_SIGHT || (best && min(far, LONG_MOST) <= best.far) || ports.traceLine(eye, eyeAt(p)) < 1) continue;
      best = { post, watch: p, far: min(far, LONG_MOST) };
    }
    if (best) info.long.push(best);
  }
  info.long.sort((a, b) => b.far - a.far || b.post.score - a.post.score);
  return info.long;
}

/** The post of a defender with a sniper rifle at site `k`, as choosePost gives one; null when the site has no long line. */
export function chooseLongPost(brain, k, taken, pick) {
  const free = longPosts(brain, k).filter(({ post }) => !taken.some((t) => flat(t, post.point) < POST_APART * 1.5));
  const inTime = free.filter(({ post }) => !post.late);
  const best = (inTime.length ? inTime : free).slice(0, 3);
  if (!best.length) return null;
  const { post, watch } = best[Math.min(best.length - 1, Math.floor(pick * best.length))];
  return { point: post.point, watch, site: k, long: true };
}

/** True when no post of the site sees the floor `p` within STAGE_SIGHT, and `p` does not see the site. */
function hiddenFrom(brain, info, p) {
  const { ports } = brain;
  if (ports.traceLine(eyeAt(info.mid), eyeAt(p)) >= 1) return false;
  return !info.posts.some((post) => !post.back && flat(post.point, p) < STAGE_SIGHT && ports.traceLine(eyeAt(post.point), eyeAt(p)) >= 1);
}

/** The floors about a waiting place of the attackers of site `k` that are as hidden as it. Found once for each place. */
export function stageSpots(brain, k, place) {
  const info = siteInfo(brain, k);
  if (!info.stage?.includes(place) && !info.solo?.includes(place)) return [];
  const known = (info.stageSpots ??= new Map());
  if (!known.has(place)) known.set(place, spotsAbout(brain, place, (p) => hiddenFrom(brain, info, p)));
  return known.get(place);
}

/**
 * The places where the attackers of site `k` wait before they go in (cached): on each of their ways to it, the
 * floors short of the way in that no post of the site sees and that do not see the site, STAGE_EACH a way,
 * STAGE_APART from each other. Empty when the site has no way in or no such floor.
 */
export function stagePlaces(brain, k, solo = false) {
  const info = siteInfo(brain, k);
  const places = solo ? info.solo : info.stage;
  if (places) return places;
  const { nav } = brain;
  info.stage = [];
  info.solo = [];
  const from = brain.spawnMid.T ? nearestNode(nav, brain.spawnMid.T, 8, 200) : -1;
  // A lone T can wait near the way in. Only a team needs room for a second player.
  const add = (list, p, apart) => {
    if (list.some((q) => flat(q, p) < apart)) return;
    list.push(p);
  };
  if (from < 0) return solo ? info.solo : info.stage;
  for (const entry of info.entries) {
    const path = findPath(nav, from, nearestNode(nav, entry, 4, 64), nav.count + 1);
    if (!path) continue;
    const groupEnd = info.stage.length + STAGE_EACH;
    const soloEnd = info.solo.length + STAGE_EACH;
    for (let i = path.length - 1; i > 0; i--) {
      if (info.stage.length === groupEnd && info.solo.length === soloEnd) break;
      const p = path[i].point;
      if (!hiddenFrom(brain, info, p)) continue;
      if (info.stage.length < groupEnd) add(info.stage, p, STAGE_APART);
      if (info.solo.length < soloEnd) add(info.solo, p, SOLO_APART);
    }
  }
  return solo ? info.solo : info.stage;
}

/**
 * A post of site `k` for a defender: the best one that no teammate holds (`taken`: points), by the ways in that are
 * not watched yet and by the angle to the teammates that watch the same way (a crossfire). `pick` is a number in
 * [0, 1) that chooses among the best few, so a team does not stand the same every round. Null when the site has none.
 * `wide`: prefer a post outside all sites for a rotator.
 * `fromSpawn`: the defender runs there from its spawn at the round's start, so the post must be one in time.
 */
export function choosePost(brain, k, taken, pick, fromSpawn = false, wide = false) {
  const info = siteInfo(brain, k);
  const mates = taken.map((t) => postAt(info, t)).filter(Boolean);
  // The posts further back are for the round's start only: later in a round nobody races for a post.
  const free = info.posts.filter((post) => (fromSpawn || !post.back) && !taken.some((t) => flat(t, post.point) < POST_APART * 1.5));
  // A post that the attackers see before a defender gets there is taken only when no other is left.
  const inTime = fromSpawn ? free.filter((post) => !post.late) : [];
  // Keep a teammate within reach. The middle distance of the CTs in the demos is about 600 units.
  const outer = wide ? info.outer.filter((p) => {
    const gap = Math.min(...taken.map((q) => distance(p.point, q)));
    return gap >= 240 && gap <= 960;
  }) : [];
  const rated = [];
  for (const post of outer.length ? outer : inTime.length ? inTime : free) {
    let bonus = 0;
    post.sees.forEach((yes, i) => {
      if (!yes) return;
      const others = mates.filter((m) => m.sees[i]);
      // A way in that nobody watches yet counts most; one watched from another side counts as a crossfire.
      if (!others.length) bonus += 1;
      else if (others.every((m) => abs(turn(yawTo(info.entries[i], m.point) - yawTo(info.entries[i], post.point))) > 35)) bonus += 0.5;
    });
    rated.push({ post, value: post.score + bonus });
  }
  if (!rated.length) return null;
  rated.sort((a, b) => b.value - a.value);
  const best = rated.slice(0, 3);
  const chosen = best[Math.min(best.length - 1, Math.floor(pick * best.length))].post;
  // It watches the way in that it sees and the fewest teammates watch.
  let watch = null;
  let fewest = Infinity;
  chosen.sees.forEach((yes, i) => {
    const n = mates.filter((m) => m.sees[i]).length;
    if (yes && n < fewest) [watch, fewest] = [info.entries[i], n];
  });
  // A post further back that sees no way in watches the site itself.
  return { point: chosen.point, watch: watch ?? info.mid, site: k };
}
