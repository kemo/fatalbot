// The Ts after a plant: positions that cover as many angles as possible (the owner's rule of 2026-12-24). An angle is a gate of the
// bomb (sites.js gatesOf). The team makes the choice in the frame, before any bot thinks, so that the order of the commands does not
// count: first the T that watches the bomb, then the others by their way to it, one in a tick.

import { abs, distance, eyeOf, flat, round, turn, yawTo } from './geometry.js';
import { distancesTo, findPath, nearestNode, reaches } from './nav.js';
import { onRoute } from './route.js';
import { linesFrom, scanOn, scanned, startScan } from './scan.js';
import { aliveCount, teamPlayers } from './senses.js';
import { gatesOf, guardSpot, shelter, spotsAbout } from './sites.js';

// A post lies between POST_NEAR and POST_FAR units from the bomb, up to POST_RISE over or under it. The posts are chosen again every
// POST_EVERY seconds, the first time after FIRST_FLOORS floors of the scan and once more after the last one.
const POST_NEAR = 300;
const POST_FAR = 1200;
const POST_RISE = 160;
const POST_EVERY = 2;
const FIRST_FLOORS = 160;
// A T leaves its post only for one that is worth this much more.
const POST_KEPT = 1;
// Another T watches the bomb when its way to it is this much shorter (units).
const GUARD_KEPT = 400;
// The room to a gate, to the post of a teammate, and to its next step (units).
const GATE_ROOM = 300;
const MATE_ROOM = 250;
const STEP_ROOM = 180;
// A post that a T did not get to is closed for the floors this near it (units).
const LEFT_ROOM = 90;
// A gate that no teammate covers is worth ANGLE, times the part that its way from the CT spawn has of the shortest; one that a
// teammate covers, COVERED of that. The gate where the team expects the CTs counts CALLED more. A hurt or lone T has HURT_ANGLE of it: each angle that it sees also sees it, and its cover comes first.
const ANGLE = 0.8;
const COVERED = 0.05;
const CALLED = 1;
const HURT_ANGLE = 0.4;
// A view holds the gates within this many degrees of it. A gate at the side or the back of a T sees it and it does not look there:
// it costs EXPOSED of what it is worth in the view. The team covers many angles by a share for each T, and not by open places.
const VIEW_HOLDS = 40;
const EXPOSED = 0.3;
// A line to the bomb is worth this much for a T that does not watch it: the CTs must come to it.
const BOMB_LINE = 0.8;
// The middle of the distance to the bomb that the Ts prefer, and the units that cost one (units).
const MIDDLE = 450;
const OFF_MIDDLE = 400;
// What the cover (0 to 2) is worth, for a T and for a hurt or lone one. A step needs this much cover when the post has more.
const COVER = 1.2;
const COVER_HURT = 3;
const STEP_COVER = 0.8;
// So many posts without a step a T leaves for one bomb, and what such a post loses in the choice.
const TIGHT_TRIES = 4;
const TIGHT_WORTH = 3;
// A T turns from one view to the next: the main one for this long (s), each other one for this long.
const TURN_MAIN = [1.5, 3];
const TURN_SIDE = [0.6, 1.4];
// The CTs are expected where a call of this age (s) comes to within CALL_WAY units of the bomb.
const CALL_AGE = 20;
const CALL_WAY = 550;
const HURT = 30;
// The tasks of a T that needs no post now.
const AWAY = new Set(['stop-defuse', 'escape', 'free']);
const EYE = 17;

const eyeAt = (p) => [p[0], p[1], p[2] + EYE];

/** The posts of the Ts, one step of the work for each frame (brain.js frame). */
export function planPosts(brain) {
  const team = brain.teams.T;
  const { time } = brain.now;
  if (team.bomb?.state !== 'planted' || !team.bomb.point) {
    team.hold = null;
    return;
  }
  const alive = aliveCount(brain, 'T');
  const ts = teamPlayers(brain, 'T').flatMap((p) => {
    const bot = p.alive && p.own ? brain.bots.get(p.id) : null;
    if (!bot || AWAY.has(bot.s.lastGoal) || onRoute({ bot, s: bot.s, frame: brain.now })) return [];
    // The recorded Ts step as often when they are hurt or alone. Only the last T with little health keeps still.
    return [{ p, bot, hurt: p.health <= HURT || alive === 1, still: p.health <= HURT && alive === 1 }];
  });
  if (!ts.length) {
    if (team.hold) team.hold.who = null;
    return;
  }
  const key = team.bomb.point.map(round).join();
  if (team.hold?.key !== key) {
    const gates = gatesOf(brain, team.bomb.point);
    const points = gates.map((g) => g.point);
    team.hold = { key, bomb: [...team.bomb.point], gates, points, scan: startScan(brain, team.bomb.point, points, { near: POST_NEAR, far: POST_FAR, rise: POST_RISE }), who: null, queue: [], next: -Infinity, guard: null, called: null, left: [] };
  }
  const { hold } = team;
  scanOn(brain, hold.scan);
  if (!scanned(hold.scan, FIRST_FLOORS)) return;
  // A death, a T that comes back from another task, one that is hurt and the end of the scan change the plan at once.
  const who = `${scanned(hold.scan)} ${ts.map((t) => `${t.p.id}${t.hurt ? 'h' : ''}${t.still ? 's' : ''}`).sort().join()}`;
  if (who !== hold.who || (time >= hold.next && !hold.queue.length)) {
    hold.who = who;
    hold.next = time + POST_EVERY;
    hold.queue = inOrder(brain, hold, ts);
    hold.called = calledGate(brain, hold);
  }
  // A T without a post comes before one that has a post already, and the one that watches the bomb before all.
  const bare = ts.filter((t) => t.bot.s.post?.key !== hold.key).map((t) => t.p.id);
  if (bare.length) hold.queue = [...new Set([...bare.filter((x) => x === hold.guard), ...hold.queue.filter((x) => bare.includes(x)), ...bare, ...hold.queue])];
  const id = hold.queue.shift();
  const t = id === undefined ? null : ts.find((x) => x.p.id === id);
  if (t && !choose(brain, hold, t)) hold.queue.push(id);
}

/** A T did not get to its post: nobody of the team goes there for this bomb. */
export function leavePost({ s, team }) {
  if (s.post && team.hold?.key === s.post.key) team.hold.left.push(s.post.spot);
}

/** The ids of the Ts in the order of their choice: the one that watches the bomb, then by the way to the bomb. */
function inOrder(brain, hold, ts) {
  const { nav } = brain;
  const to = nearestNode(nav, [hold.bomb[0], hold.bomb[1], hold.bomb[2] + 36], 4, 96);
  const ways = to >= 0 ? distancesTo(nav, to) : null;
  const list = ts.map(({ p }) => {
    const n = ways ? nearestNode(nav, p.origin, 3, 48) : -1;
    return { id: p.id, way: (n >= 0 && ways[n] < Infinity ? ways[n] : 1e6 + flat(p.origin, hold.bomb)) - (p.id === hold.guard ? GUARD_KEPT : 0) };
  });
  list.sort((a, b) => a.way - b.way || (a.id < b.id ? -1 : 1));
  hold.guard = list[0]?.id ?? null;
  return list.map((x) => x.id);
}

/** The gate where the team expects the CTs: on the way of the freshest call to the bomb, else the one nearest to the CT spawn. */
function calledGate(brain, hold) {
  const { nav, teams, now } = brain;
  const from = teams.T.enemiesSeen(now.time, CALL_AGE)[0]?.point;
  if (!from || !hold.points.length) return hold.points[0] ?? null;
  const a = nearestNode(nav, from, 4, 96);
  const b = nearestNode(nav, hold.bomb, 4, 96);
  const path = a >= 0 && b >= 0 ? findPath(nav, a, b, 20000) : null;
  let entry = from;
  for (let i = (path?.length ?? 0) - 1; i >= 0; i--) {
    if (flat(path[i].point, hold.bomb) < CALL_WAY) continue;
    entry = path[i].point;
    break;
  }
  return hold.points.reduce((x, p) => (flat(p, entry) < flat(x, entry) ? p : x));
}

/** The worth of the gates in the view along `yaw`, less the cost of the others that the floor sees (`risk`). */
function held(floor, worth, risk, yaw) {
  let n = 0;
  floor.yaws.forEach((y, k) => {
    if (abs(turn(y - yaw)) <= VIEW_HOLDS) n += worth[k];
    else n -= EXPOSED * risk[k];
  });
  return n;
}

/** Gives a T its post (`s.post`) and takes its places for the team. False when it must choose once more. */
function choose(brain, hold, { p, bot, hurt, still }) {
  const { nav, ports, teams: { T: team } } = brain;
  const { s } = bot;
  const { gates, points, bomb, scan, left } = hold;
  const guard = hold.guard === p.id;
  const o = p.origin;
  const before = s.post?.key === hold.key ? s.post : null;
  const tight = before?.tight ?? new Set();
  const taken = [...team.takenBy('post', p.id), ...team.takenBy('shift', p.id)];
  const covered = new Set(team.takenBy('angles', p.id).flat());
  const risk = gates.map((g) => ANGLE * (gates[0].way / Math.max(1, g.way) + (g.point === hold.called ? CALLED : 0)));
  const worth = gates.map((g, k) => risk[k] * (hurt ? HURT_ANGLE : 1) * (covered.has(g.point) ? COVERED : 1));
  const cover = hurt ? COVER_HURT : COVER;
  const rated = [];
  for (const floor of scan.floors) {
    const n = floor.point;
    if ((guard ? !floor.sees : !floor.mask) || left.some((t) => flat(t, n) < LEFT_ROOM)) continue;
    // Keep at least the spacing of a step. Then clear the ways in and prefer the full spacing.
    const gap = taken.reduce((d, t) => Math.min(d, flat(n, t)), Infinity);
    const room = points.reduce((d, g) => Math.min(d, flat(n, g)), GATE_ROOM);
    const rank = (gap >= STEP_ROOM ? 4 : 0) + (room >= GATE_ROOM ? 2 : 0) + (gap >= MATE_ROOM ? 1 : 0);
    let angles = 0;
    let most = -Infinity;
    let main = -1;
    if (guard) angles = held(floor, worth, risk, floor.yaw);
    else {
      floor.yaws.forEach((y, k) => {
        const v = held(floor, worth, risk, y);
        if (v + worth[k] > most) [main, angles, most] = [k, v, v + worth[k]];
      });
      if (floor.sees) angles += BOMB_LINE;
    }
    // If every floor is close to a gate, prefer the one further from it.
    const base = -2 * (1 - room / GATE_ROOM) - abs(flat(n, bomb) - MIDDLE) / OFF_MIDDLE - flat(n, o) / (hurt ? 600 : 1600);
    rated.push({ floor, main, rank, least: base + angles + (floor.node === before?.node ? POST_KEPT : 0) - (!still && tight.has(floor.node) ? TIGHT_WORTH : 0) });
  }
  rated.sort((a, b) => b.rank - a.rank || b.least - a.least || a.floor.node - b.floor.node);
  let best = null;
  for (const r of rated) {
    // The cover is 2 at most: no floor from here on can win.
    if (best && (r.rank < best.rank || r.least + 2 * cover <= best.score)) break;
    const watch = guard ? bomb : points[r.main];
    const score = r.least + cover * shelter(ports, r.floor.point, watch);
    if ((!best || score > best.score) && reaches(nav, o, r.floor.point)) best = { ...r, score };
  }
  // A door can move after the scan: read the lines of the winner again.
  if (best) {
    const now = linesFrom(brain, scan, best.floor.point);
    if (now.mask !== best.floor.mask || now.sees !== best.floor.sees) {
      Object.assign(best.floor, now);
      return false;
    }
  }
  const node = best?.floor.node ?? -1;
  const spot = best ? (before?.node === node ? before.spot : best.floor.point) : guardSpot(brain, o, bomb);
  // The gates that no teammate has: two Ts with one gate would each leave it to the other.
  const open = points.flatMap((_, k) => (best && best.floor.mask & (1 << k) && !covered.has(points[k]) ? [k] : []));
  const plant = before && distance(before.watch, bomb) < 1 ? before.watch : [...bomb];
  const views = viewsOver(spot, open.map((k) => points[k]), open.map((k) => worth[k]), guard || !best ? plant : null);
  const watch = guard || !best ? plant : views.shift() ?? points[best.main];
  // It claims those in its main view. At the others it looks by turns until a teammate has them.
  const own = open.map((k) => points[k]).filter((g) => abs(turn(yawTo(spot, g) - yawTo(spot, watch))) <= VIEW_HOLDS);
  const post = { key: hold.key, node, spot, watch, views, own, hurt, still, tight, cover: best ? shelter(ports, spot, watch) : 0 };
  if (before && before.node === node && before.watch === watch && before.still === still && before.views.join() === views.join() && before.own.length === own.length && own.every((g) => before.own.includes(g))) {
    post.spots = before.spots;
    post.claims = before.claims;
  } else stepsOf(brain, hold, post, guard);
  s.post = post;
  team.take('post', p.id, spot);
  team.take('watch', p.id, watch);
  team.take('angles', p.id, own);
  // From a post with no floor about it a T does not move: it looks for another one, a few times for a bomb.
  if (still || post.spots.length || !best || tight.has(node) || tight.size >= TIGHT_TRIES) return true;
  tight.add(node);
  return false;
}

/** The floors about a post that a T steps to (`spots`), and the gates of its own that each of them sees (`claims`). */
function stepsOf(brain, hold, post, guard) {
  const { ports } = brain;
  const { bomb, points, scan } = hold;
  post.claims = new Map();
  post.spots = post.still ? [] : spotsAbout(brain, post.spot, (p) => {
    if (flat(p, bomb) < POST_NEAR || points.some((g) => flat(p, g) < GATE_ROOM)) return false;
    if (ports.traceLine(eyeAt(p), eyeAt(post.watch)) < 1 || shelter(ports, p, post.watch) < Math.min(post.cover - 0.15, STEP_COVER)) return false;
    return !guard || ports.traceLine(eyeAt(p), [bomb[0], bomb[1], bomb[2] + 8]) >= 1;
  });
  for (const p of post.spots) {
    const { mask } = linesFrom(brain, scan, p);
    post.claims.set(p, post.own.filter((g) => mask & (1 << points.indexOf(g))));
  }
  // Floors that keep all gates of the T come alone, when there are any.
  const whole = post.spots.filter((p) => post.claims.get(p).length === post.own.length);
  if (whole.length) post.spots = whole;
}

/**
 * The views from the floor `from` that hold all of `points` (with their worth in `weights`), the one that holds the most first: each
 * view is one of the points, and its own worth counts twice, for there the crosshair rests. `first`: a view that the bot has in any case.
 */
function viewsOver(from, points, weights, first = null) {
  const yaws = points.map((p) => yawTo(from, p));
  const holds = (yaw, k) => abs(turn(yaws[k] - yaw)) <= VIEW_HOLDS;
  let left = points.map((_, k) => k).filter((k) => !first || !holds(yawTo(from, first), k));
  const views = [];
  while (left.length) {
    const worth = (k) => left.reduce((n, j) => n + (holds(yaws[k], j) ? weights[j] : 0), weights[k]);
    const best = left.reduce((a, k) => (worth(k) > worth(a) ? k : a));
    views.push(points[best]);
    left = left.filter((k) => !holds(yaws[best], k));
  }
  return views;
}

/** The view of its post that a T has now: the main one most of the time, and by turns the others that are in line from here. */
export function viewNow({ me, s, time, random, brain }, post) {
  if (!post.views.length) return post.watch;
  const v = s.postView;
  if (v && time < v.until && v.key === post.key && [post.watch, ...post.views].includes(v.at)) return v.at;
  const eye = eyeOf(me);
  const sees = post.views.filter((p) => brain.ports.traceLine(eye, eyeAt(p)) >= 1);
  const main = !sees.length || v?.at !== post.watch;
  const at = main ? post.watch : sees[Math.floor(random() * sees.length)];
  const [least, most] = main ? TURN_MAIN : TURN_SIDE;
  s.postView = { key: post.key, at, until: time + random(least, most) };
  return at;
}
