// The walk of a bot to a point by the level's graph: the way pulled tight, the jump onto a ledge, the ladder, and
// what a bot does when it does not get on. Ported from csbih-player (bot.js walkTo, climb, stuckCheck, giveUp),
// which holds the fixes of many stuck bots; the traces go through the ports.

import { PI, RAD, abs, atan2, cos, hypot, max, min, sign, sin } from './geometry.js';
import { DUCK, duckHeights, JUMP, LADDER, WALK, findPath, floorsAt, navParts, nearestNode, nodePoint, pathLength, searchFree, waysTo } from './nav.js';
import { lookAt } from './aim.js';
import { restLook, runView } from './watch.js';
import { WEAPONS, bestGun, drawOf, maxSpeedOf } from './weapons.js';
import { runsOf } from './sites.js';
import { hop } from './moves.js';
import { placesOf } from './places.js';

// The look for a ledge: this far ahead, a step up, and the height a jump with the legs up clears.
const LEDGE_AHEAD = 24;
export const STEP = 18;
const JUMP_CLEARS = 54;
// A bot that wants to move and stays within this many units for STUCK_SECONDS is stuck (a ducked walk goes 21 in
// that time): it steps aside from a player, else jumps.
const STUCK_CIRCLE = 16;
const STUCK_SECONDS = 0.25;
// A stuck bot whose box is free this far ahead in the level, and that has moved no faster than BODY_HALT for
// STUCK_SECONDS, stands at a body: no trace sees a player (spec 02). A bot that is only slow (ducked, at the start
// of a walk, at a turn) moves faster, or is slow for a moment.
const BODY_PROBE = 24;
const BODY_HALT = 30;
// The step aside from a body goes to the side where the box has more room, measured this far.
const SIDE_ROOM = 32;
// A bot that wants to move and stays within JAM_CIRCLE for JAM_SECONDS is jammed: a body or a door holds it, and
// the step aside and the jump did not free it. It steps back for a moment, up to BACK_STEP units, where it has more
// than BACK_ROOM, and comes again. A second jam within JAM_HOME of the first shuts the step of its way for
// SHUT_SECONDS, and the third lets the goal go (giveUp).
const JAM_CIRCLE = 24;
const JAM_SECONDS = 1.2;
const JAM_HOME = 96;
const JAM_MEMORY = 10;
const BACK_STEP = 96;
const BACK_ROOM = 24;
const BACK_SECONDS = [0.5, 1];
const SHUT_SECONDS = 15;
// Held up this long by a teammate that stands and does not make way, a bot takes another way at once (the step is
// shut, as by a second jam). Held up again within BLOCKED_AGAIN, on the way to the same point or within JAM_HOME of
// that place, it is jammed. A bot near its point after its third jam stands BLOCKED_WAIT (giveUp).
const BLOCKED_SECONDS = 0.8;
const BLOCKED_NEAR = 400;
const BLOCKED_WAIT = 4;
const BLOCKED_AGAIN = 10;
// Held up this long by a teammate that stands, a bot asks it for the way. The teammate steps WAY_STEP aside where
// it has more than WAY_ROOM, and stays out of the way for WAY_SECONDS.
const WAY_ASK = 0.4;
const WAY_STEP = 72;
const WAY_ROOM = 40;
const WAY_SECONDS = 2.5;
// On a walk of the graph a ledge ahead counts once the bot has been slow for this long (s).
const HELD_UP = 0.08;
// A straight walk is looked for up to this many floors ahead; the view looks this far along the way.
const PULL = 10;
const LOOK_AHEAD = 480;
// The knife on a run (runHand). `knifeRun` of a profile is the part of a player's run time with the knife out.
// A bot keeps its own count over the rounds of a match (`bot.hand`), and takes the knife for a run once the
// profile owes it KNIFE_OWED seconds, with the run ahead counted in. The knife stays out for that run.
const KNIFE_OWED = 2;
// The gun comes back before the bot can meet an enemy: at the latest its draw and HAND_LEAD seconds of a run,
// and FIGHT_ROOM units, before the point of the run. A run with less than KNIFE_LEAST units of knife in it has none.
const HAND_LEAD = 0.3;
const FIGHT_ROOM = 150;
const KNIFE_LEAST = 250;
// No knife for this long (s) after a sign of an enemy near (brain.js `s.threatAt`).
const KNIFE_CALM = 8;
// The knife is for the bot's own part of the map only: where the run from the enemy's spawn is longer than the
// run from the bot's own by CONTACT_ROOM units and two draws of the gun at a run (975 units for a rifle). Both
// teams leave their spawns at the same time, so nearer to the middle an enemy can come into sight before the gun
// is out.
const CONTACT_ROOM = 600;
// The tasks with no time for a walk at the end of the way (`s.lastGoal`).
const NO_WALK = new Set(['defuse', 'search', 'escape', 'save', 'fetch', 'stop-defuse']);
// On the last floor of its way a bot that came no nearer to the point for this long is there. Where the level leaves
// the straight walk to the point free, it tries again after END_AGAIN: what stood in its way was a player.
const END_SECONDS = 0.5;
const END_AGAIN = 3;
// A goal that the bot cannot reach: it stayed within GIVE_UP_CIRCLE for GIVE_UP_SECONDS while the point lay further.
const GIVE_UP_CIRCLE = 48;
const GIVE_UP_RISE = 72;
const GIVE_UP_SECONDS = 5;
const GIVE_UP_GAP = 64;
// How far an island's bot looks for a floor of the part of the graph it wants to reach.
const ESCAPE_REACH = 640;
// That many of the nearest floors are asked for a way to the point.
const ESCAPE_TRIES = 32;
// An island's own floors are searched for a way out up to this many of them.
const ISLAND_FLOORS = 160;
// The origin of a ducked player lies this far under that of a standing one on the same floor.
const DUCK_DROP = 18;
// Off the ladder's line by more than this, the bot lines up this far in front of its face before it goes in.
const LADDER_LINE = 6;
const LADDER_FRONT = 48;
// The view on a ladder: 30 degrees up climbs at 200 x (cos + sin) = 273 a second, 60 down descends as fast.
const LADDER_UP_PITCH = -30;
const LADDER_DOWN_PITCH = 60;
// A bot further than this from a ladder's middle line, short of its side edge, steps back toward the middle.
const LADDER_EDGE = 8;
// A bot's origin this high over a ladder's lowest point stands at its foot.
const LADDER_FOOT = 48;
// A bot that hangs within this far over a ladder's foot line for this long jumps off it.
const FOOT_BAND = 16;
const FOOT_HANG = 0.5;
// The feet of a bot that steps off a ladder sideways are this far over the floor it steps onto.
const LADDER_CLEAR = 2;
// A bot left on a ladder climbs on toward a point this far up or down: past either end.
const LADDER_LEAVE = 400;

// A place where a teammate died in the last DANGER_SECONDS is dangerous: each floor of it costs a way DANGER_STEP
// units more for each death there. A place is 384 units wide, so a way round it that is up to 480 units longer is
// the cheaper one.
const DANGER_SECONDS = 10;
const DANGER_STEP = 40;

// The duck starts this far before a ducked link of the way: the box is down 0.4 s later, at the speed of a ducked walk.
const DUCK_LEAD = 40;

// The ways of the CTs to a planted bomb part: over the last SPLIT_LAST units of the way (but for the SPLIT_FREE at its
// end), each floor within SPLIT_WIDE units of the way of the first group costs SPLIT_STEP more for the second one. A way that
// is SPLIT_MOST units longer than the shortest one is too late: the recorded second CT comes 2.8 s after the first.
const SPLIT_LAST = 1000;
const SPLIT_FREE = 200;
const SPLIT_WIDE = 128;
const SPLIT_STEP = 40;
const SPLIT_MOST = 900;
const SPLIT_GOALS = new Set(['defuse', 'search', 'guard']);
// A CT nearer than this makes no choice any more, and a choice that is SPLIT_OLD seconds old counts no more.
const SPLIT_NEAR = 500;
const SPLIT_OLD = 6;
// After another CT gets the defuse, the ways part again this soon after the last search (s).
const SPLIT_AGAIN = 0.2;
// Two points this near are one: the bomb, and the floors of its site that the CTs search first.
const SPLIT_SAME = 600;

const fits = (ports, origin, ducked) => ports.traceHull(origin, origin, ducked) >= 1;
const tr = { fraction: 1, startSolid: false, end: [0, 0, 0] };

/** A whole number for a point, the same for points within a cell of 32 units. */
export function pointKey(p) {
  return (Math.round(p[0] / 32) * 73856093) ^ (Math.round(p[1] / 32) * 19349663) ^ (Math.round(p[2] / 32) * 83492791);
}

/**
 * Walks to a point by the graph: the way is found again when the point moves, every few seconds, or when stuck.
 * Without a graph it walks straight. `facing` turns the view along the way. Returns true while it walks, false
 * when the bot is there.
 */
export function walkTo(c, cmd, point, facing, share = false) {
  const { me, own, s, skill, time, random, brain } = c;
  const { nav, ports } = brain;
  const o = me.origin;
  const left = hypot(point[0] - o[0], point[1] - o[1]);
  // There: at the point, at its height (a ladder's top is right over its foot).
  if (left < 24 && abs(point[2] - o[2]) < 20) {
    s.stood = c.tick;
    if (facing) rest(c, cmd);
    return false;
  }
  const key = pointKey(point);
  // Jammed near its point: this is as near as the bot gets for now (giveUp).
  if (s.blocked?.key === key && time < s.blocked.until && left < BLOCKED_NEAR && !me.onLadder && abs(point[2] - o[2]) < 40) {
    s.waited = c.tick;
    if (facing) rest(c, cmd);
    return false;
  }
  const resumed = s.walked !== c.tick - 1;
  s.walked = c.tick;
  // The player's habit on the way: the walk near the end of it. A run with a clock has no time for it.
  if (s.walkFor !== key) {
    s.walkFor = key;
    s.walkNear = random() < skill.walkShare * 2;
  }
  if (s.walkNear && left < 500 && !NO_WALK.has(s.lastGoal)) cmd.walk = true;
  // With no enemy left (free time) every run is a calm one.
  const calm = c.free || (time - s.seenAt > 5 && time - (s.alertAt ?? -Infinity) > 5);
  // At the island's floor with the way out: the way from there is found at once.
  if (s.islandWay && s.path) {
    const end = s.path[s.path.length - 1].point;
    if (hypot(end[0] - o[0], end[1] - o[1]) < 24 && abs(end[2] - o[2]) < 40) s.pathAt = -Infinity;
  }
  // On a ladder the way holds: its floors lie far below and above, and a new search would pick a wrong one. After
  // another search of this command the way waits a tick (nav.js searchFree).
  // In a window or under a wagon the way holds too: the floors near the bot lie before the gap and behind it.
  const inGap = s.path?.[s.pathIndex]?.kind === DUCK && s.pathKey === key && s.stuckSince === null;
  if (nav && !me.onLadder && !inGap && (s.pathKey !== key || time - s.pathAt > 4 || (s.stuckSince !== null && time - s.stuckSince > 1) || (time - s.pathAt > SPLIT_AGAIN && splitsAgain(c))) && searchFree(c)) findWay(c, point, key);
  // Off the island: the way is found again at once.
  if (s.escape && hypot(s.escape[0] - o[0], s.escape[1] - o[1]) < 24) {
    s.escape = null;
    s.pathAt = -Infinity;
  }
  let target = s.escape ?? point;
  let kind = null;
  const path = s.path;
  if (path) {
    const reached = (n) => hypot(n.point[0] - o[0], n.point[1] - o[1]) < 24 && abs(n.point[2] - o[2]) < 40;
    while (s.pathIndex < path.length - 1 && reached(path[s.pathIndex])) s.pathIndex++;
    // The straight line to the pulled floor passes the floors between at a distance, so they are never reached: a
    // floor further from the pulled one than the bot is lies behind the bot.
    const pull = min(s.pullTo ?? 0, path.length - 1);
    if (pull > s.pathIndex) {
      const p = path[pull].point;
      const gap = hypot(p[0] - o[0], p[1] - o[1]);
      while (s.pathIndex < pull && hypot(p[0] - path[s.pathIndex].point[0], p[1] - path[s.pathIndex].point[1]) > gap) s.pathIndex++;
    }
    // The way pulled tight: the furthest of the next floors that a straight walk reaches on the same level, so the
    // bot runs a line and not the steps of the grid. On the ground only: in the air the line to a floor is no walk.
    if (s.pullTo === undefined || s.pullTo < s.pathIndex || (c.every(0.04) && me.onGround)) s.pullTo = pullTight(c, path, s.pathIndex);
    const i = max(s.pathIndex, min(s.pullTo, path.length - 1));
    target = path[i].point;
    kind = path[s.pathIndex].kind;
    // On the last floor of the way, or on the way to it: where the bot comes no nearer to the point for a moment
    // is as near as it gets, and it stands there. The point can lie off the graph (a spot between two floors), or
    // a teammate can stand on it (a place of a team's formation holds two players a step apart). A thing to take
    // needs the bot at it: it goes on.
    if (s.pathIndex === path.length - 1 && !c.grab && !s.escape && me.onGround && !me.onLadder) {
      const gap = hypot(left, point[2] - o[2]);
      // A walk that goes on after a fight is a new one.
      if (s.endKey !== key || resumed || gap < s.endBest - 1) {
        s.endKey = key;
        s.endBest = gap;
        s.endAt = time;
      } else if (time - s.endAt > END_SECONDS && left <= GIVE_UP_GAP) {
        // A stand must not last for the round: a bot does not come nearer while it stands. With the level free to
        // the point, the bot walks at it again for a moment.
        const again = time - s.endAt > END_SECONDS + END_AGAIN && c.every(0.1) && ports.traceHull(o, [point[0], point[1], o[2]], me.ducked) >= 1;
        if (!again) {
          s.stood = c.tick;
          s.haltSince = null;
          if (facing) rest(c, cmd);
          return false;
        }
        s.endBest = gap;
        s.endAt = time;
      }
      if (reached(path[s.pathIndex])) target = point;
    } else if (c.grab && s.pathIndex === path.length - 1 && reached(path[s.pathIndex])) target = point;
  }
  // A ladder: face it and hold forward, the view up to climb and down to descend.
  if ((kind === LADDER || (me.onLadder && !me.onGround)) && climb(c, cmd, target)) return true;
  const dx = target[0] - o[0];
  const dy = target[1] - o[1];
  const distance = hypot(dx, dy) || 1;
  const run = (atan2(dy, dx) * 180) / PI;
  // The view looks along the way a little ahead, not at the next floor of the grid: a player looks where they go.
  if (facing) {
    const view = c.free ? null : runView(c, run);
    const ahead = view ? null : lookAhead(path, s.pathIndex, o) ?? target;
    lookAt(c, cmd, view?.yaw ?? (atan2(ahead[1] - o[1], ahead[0] - o[0]) * 180) / PI, view?.pitch ?? 0);
  }
  const rel = (run - cmd.yaw) * RAD;
  cmd.forward = cos(rel);
  cmd.side = -sin(rel);
  // The hand on a run: the knife out far from a fight, the gun back before one.
  if (facing && !c.free && cmd.weapon === undefined) runHand(c, cmd, left, path?.[s.pathIndex]?.node ?? -1);
  // A jammed bot steps back first (jam).
  if (stepBack(c, cmd)) return true;
  if (share && kind === WALK && left > 100 && me.onGround && !me.onLadder && !s.escape && !s.hop &&
      spread(c, cmd, dx / distance, dy / distance)) return true;
  // A window, or the room under a wagon: ducked from a little before it to the far side.
  const gap = path ? path.findIndex((n, i) => i >= s.pathIndex && i <= s.pathIndex + 4 && n.kind === DUCK) : -1;
  if (gap >= 0 && (gap === s.pathIndex || hypot(path[gap - 1].point[0] - o[0], path[gap - 1].point[1] - o[1]) < DUCK_LEAD)) {
    cmd.duck = true;
    cmd.walk = false;
    // A sill that a step does not climb holds the ducked box up: a jump takes it over, at a height at which the gap is free.
    const lifts = duckHeights(path[max(0, gap - 1)].point, path[gap].point).map((z) => z - o[2]).filter((z) => z > STEP);
    if (me.onGround && me.ducked && own.stamina <= 0 && slowFor(c, cmd) > HELD_UP && ledgeAhead(c, dx / distance, dy / distance, lifts)) cmd.jump = true;
    // The landing on the sill slows the box for a second: it is not stuck.
    if (own.stamina > 0) s.stuckSince = null;
    else stuckCheck(c, cmd, false, dx / distance, dy / distance);
    return true;
  }
  // A long straight run with nothing to fear: a jump, or a chain of bunny hops, as the player's habit has it.
  if (facing && calm && !cmd.walk && hop(c, cmd, path, target, run, distance, kind)) return true;
  if (!me.onGround) {
    // In the air toward a higher place: the legs come up (the duck jump), as players cleared a crate. Not while the bot waits for
    // its way: then the target is the far end of it.
    if (target[2] > o[2] + 10 && !(nav && s.pathKey !== key)) cmd.duck = true;
    return true;
  }
  const fresh = own.stamina <= 0;
  // A jump where the way has a jump, or at a ledge that a step does not climb. On a walk of the graph the movement
  // climbs the steps itself, so there a ledge counts only once it holds the bot up: a jump at full speed (the
  // reference bot's, on any stairs) slows the run for a second and can carry the bot off the stairs.
  const held = kind === null || slowFor(c, cmd) > HELD_UP;
  if (fresh && ((kind === JUMP && distance < 48) || (held && ledgeAhead(c, dx / distance, dy / distance)))) cmd.jump = true;
  stuckCheck(c, cmd, fresh, dx / distance, dy / distance);
  return true;
}

// Local spacing on a shared walk. Mark 4 showed four players within 140 units on one line.
// Look one bend ahead (12 grid steps). Leave at least one player's width between lines.
function spread(c, cmd, dx, dy) {
  const { s, time, me, mates, brain } = c;
  const o = me.origin;
  const { ports } = brain;
  if (s.space?.until > time && s.space.path === s.path) {
    if (s.space.to) keysAlong(cmd, s.space.to[0] - o[0], s.space.to[1] - o[1]);
    return s.space.to !== null;
  }
  s.space = { path: s.path, until: time + 0.08, to: null };
  let lead = null;
  let gap = 160;
  let side = 0;
  for (const p of mates) {
    if (p === me || !p.alive || !p.onGround || p.onLadder || abs(p.origin[2] - o[2]) > 48) continue;
    const x = p.origin[0] - o[0];
    const y = p.origin[1] - o[1];
    const ahead = x * dx + y * dy;
    const off = x * dy - y * dx;
    if (ahead < 16 || ahead >= gap || abs(off) > 42 || p.velocity[0] * dx + p.velocity[1] * dy < 60) continue;
    if (ports.traceLine([o[0], o[1], o[2] + me.eye], [p.origin[0], p.origin[1], p.origin[2] + p.eye]) < 1) continue;
    gap = ahead;
    lead = p;
    side = off;
  }
  if (!lead) return false;
  const eye = [o[0], o[1], o[2] + me.eye];
  const next = s.path[min(s.path.length - 1, s.pathIndex + 12)].point;
  if (ports.traceLine(eye, [next[0], next[1], next[2] + 17]) >= 1 &&
      ports.traceLine(eye, [eye[0] + 224 * dx, eye[1] + 224 * dy, eye[2]]) >= 1) return false;
  // Prefer the side away from the player ahead. Count the step another bot has already chosen.
  const first = side > 0 ? -1 : 1;
  for (const k of [first, -first]) {
    const to = [o[0] + dx * 32 + dy * k * 44, o[1] + dy * 32 - dx * k * 44, o[2]];
    if (abs(side - k * 44) < 36) continue;
    // Lift the hull one step for a ramp. Check the floor halfway across and at the end.
    const up = [to[0], to[1], to[2] + STEP];
    if (ports.traceHull(o, up, me.ducked) < 1) continue;
    if (ports.traceHull(up, [to[0], to[1], to[2] - STEP], me.ducked) >= 1) continue;
    const mid = [(o[0] + to[0]) / 2, (o[1] + to[1]) / 2, up[2]];
    if (ports.traceHull(mid, [mid[0], mid[1], o[2] - STEP], me.ducked) >= 1) continue;
    if (mates.some((p) => {
      if (p === me || !p.alive || abs(p.origin[2] - o[2]) > 48) return false;
      const other = brain.bots.get(p.id)?.s.space;
      const at = other?.until > time && other.to ? other.to : p.origin;
      return hypot(at[0] - to[0], at[1] - to[1]) < 44;
    })) continue;
    s.space.to = to;
    keysAlong(cmd, to[0] - o[0], to[1] - o[1]);
    return true;
  }
  // A narrow entrance. Leave a short gap as long as the lead moves. A stopped lead uses normal jam recovery.
  if (gap > 96) return false;
  cmd.forward = cmd.side = 0;
  s.space.until = time;
  s.stuckSince = null;
  s.jamAt = null;
  return true;
}

/** Sets the move keys of a command for a walk along the level direction (x, y), with the view that the command has. */
function keysAlong(cmd, x, y) {
  const rel = atan2(y, x) - cmd.yaw * RAD;
  cmd.forward = cos(rel);
  cmd.side = -sin(rel);
}

/**
 * The hand of a bot on a run to a point `left` units away, at the floor `node` of its way. The knife comes out
 * when the profile owes it (KNIFE_OWED) and nothing speaks against it: a sign of an enemy near in the last
 * KNIFE_CALM seconds, a place out of the bot's own part of the map, a clip to fill, or a point too near. It goes away when one of
 * these comes true: the gun is back before the bot can meet an enemy. `s.knifeTick` tells the brain that the walk
 * holds the knife in this tick. A sniper rifle has no rule of its own: its long draw brings it back sooner
 * (587 units before the point for an AWP).
 */
function runHand(c, cmd, left, node) {
  const { me, own, s, skill, time, bot, brain } = c;
  const gun = bestGun(own);
  if (gun === 'knife' || !own.weapons.knife || c.frame.round.knives) return;
  const back = maxSpeedOf('knife') * (drawOf(gun) + HAND_LEAD) + FIGHT_ROOM;
  const runs = node >= 0 ? runsOf(brain) : null;
  const other = me.team === 'T' ? 'CT' : 'T';
  const ownPart = !runs || runs[me.team][node] + CONTACT_ROOM + 2 * maxSpeedOf('knife') * drawOf(gun) <= runs[other][node];
  const safe = time - (s.threatAt ?? -Infinity) > KNIFE_CALM && ownPart;
  // A clip to fill: the quiet reload of the brain needs the gun in the hand.
  const held = own.weapons[gun];
  const full = WEAPONS[gun]?.clip ?? 0;
  const low = own.reloading || (held.reserve > 0 && (held.clip < full / 2 || (held.clip < full && s.refill?.weapon === gun && s.refill.after < Infinity)));
  if (me.weapon === 'knife') {
    if (safe && left > back) s.knifeTick = c.tick;
    else cmd.weapon = gun;
    return;
  }
  if (!safe || left < back + KNIFE_LEAST || low) return;
  const ahead = (left - back) / maxSpeedOf('knife');
  if (skill.knifeRun * (bot.hand.run + ahead) - bot.hand.knife < KNIFE_OWED) return;
  cmd.weapon = 'knife';
  s.knifeTick = c.tick;
}

/** The seconds that the bot has run at under half the speed that its keys ask for. */
function slowFor(c, cmd) {
  const { me, s, time } = c;
  const want = maxSpeedOf(cmd.weapon ?? me.weapon) * (cmd.walk ? 0.52 : 1) * (me.ducked ? 0.34 : 1);
  if (hypot(me.velocity[0], me.velocity[1]) >= want * 0.5) s.slowSince = null;
  else s.slowSince ??= time;
  return s.slowSince === null ? 0 : time - s.slowSince;
}

/** At the point with no view of its own to keep: the bot looks where an enemy comes from, never at the wall. */
function rest(c, cmd) {
  const v = restLook(c);
  lookAt(c, cmd, v.yaw, v.pitch);
}

/**
 * The price of the floors of the places where a teammate died a moment ago, for nav.js findPath: null when the
 * team has no such place, or when the bot's run does not mind the danger (brain.js sets `c.wary`).
 */
export function dangerOf(c) {
  const { team, time, brain } = c;
  if (!c.wary || !team.deaths.size) return null;
  const hot = new Map();
  for (const place of team.deaths.keys()) {
    const n = place >= 0 ? team.deathsAt(place, time, DANGER_SECONDS) : 0;
    if (n) hot.set(place, n * DANGER_STEP);
  }
  if (!hot.size) return null;
  const { of } = placesOf(brain.nav, brain.map);
  return (node) => hot.get(of[node]) ?? 0;
}

/** Finds the way to a point again: `s.path`, or `s.escape` for a bot on an island of the graph. */
function findWay(c, point, key) {
  const { me, s, time, brain, mates } = c;
  const nav = brain.nav;
  const o = me.origin;
  const stuck = s.stuckSince !== null && time - s.stuckSince > 1;
  if (stuck) failedStep(c);
  const avoid = avoidOf(s, time);
  const to = nearestNode(nav, point, 4, 64);
  // From a floor at the bot's own height: a ledge narrower than the grid has none, and the bot walks straight
  // until it reaches the graph (the floor below a catwalk is not its way).
  const from = nearestNode(nav, o, 3, 48);
  // A stuck bot with no floor near it, or with a nearest floor that no straight walk takes it to, stands off the
  // graph: in a gap beside a wagon the nearest floors are the wagon's top and the floor behind the wagon. Its way
  // starts at the nearest floor with a way to the point that a straight walk reaches.
  let out = -1;
  const lost = stuck && to >= 0 && (from < 0 || !walkReaches(c, from));
  if (lost) out = exitFrom(c, o, to, ESCAPE_TRIES * 2, me.ducked, me.ducked ? DUCK_DROP : 0).clear;
  const danger = dangerOf(c);
  s.path = from < 0 || out >= 0 ? null : findPath(nav, from, to, 20000, avoid, danger);
  if (s.path && !stuck) s.path = splitWay(c, point, s.path, (cost) => findPath(nav, from, to, 20000, avoid, (n) => cost(n) + (danger?.(n) ?? 0)));
  // No way from the nearest floor (a box top with no way down in the graph): from the nearest one no higher than a step.
  if (!s.path && out < 0) {
    const low = nearestNode(nav, o, 8, STEP);
    if (low >= 0 && low !== from) s.path = findPath(nav, low, to, 20000, avoid, danger);
  }
  // Still none: the bot stands on an island of the graph. Straight to the nearest floor that has a way to the
  // point, and on by the graph from there. At that floor already, the way starts from it: the floor nearest to
  // the bot can still be one of the island.
  if (!s.path && out < 0 && from >= 0 && to >= 0) out = escapeNode(c, to);
  s.escape = null;
  s.islandWay = false;
  if (out >= 0) {
    const p = nodePoint(nav, out);
    const parts = navParts(nav);
    if (!lost && parts[out] === parts[from]) {
      // A floor of the island itself, with a way out from it: there by the island's ways.
      s.path = findPath(nav, from, out, 20000, null);
      s.islandWay = Boolean(s.path);
    } else if (hypot(p[0] - o[0], p[1] - o[1]) < 24 && abs(p[2] - o[2]) < 40) s.path = findPath(nav, out, to, 20000, avoid);
    if (!s.path) s.escape = p;
  }
  s.pathKey = key;
  s.pathAt = time;
  s.pathIndex = 0;
  // A new way from inside a window: on to its far side, not back to the floor before it.
  const [first, next] = s.path ?? [];
  if (me.ducked && next?.kind === DUCK && hypot(next.point[0] - o[0], next.point[1] - o[1]) < hypot(next.point[0] - first.point[0], next.point[1] - first.point[1])) s.pathIndex = 1;
  s.pullTo = undefined;
  s.stuckSince = null;
}

/** The CT that gets the defuse (tactics.js defuserOf) once it has a way to the bomb, else null. */
function firstWay({ team, mates }) {
  const id = team.retake?.last ?? null;
  return id !== null && team.ways.has(id) && mates.some((p) => p.id === id && p.alive) ? id : null;
}

/** True when the way of this CT to the bomb was chosen before the team knew who gets the defuse. */
function splitsAgain(c) {
  const mine = c.team.ways.get(c.bot.id);
  if (!mine || c.team.bomb?.state !== 'planted') return false;
  const first = firstWay(c);
  return first !== null && mine.first !== first && (first !== c.bot.id || mine.apart);
}

/**
 * The way of a CT to a planted bomb with Ts alive: `path`, or another one where teammates come by the same last part. The CT
 * that gets the defuse has the short way: a kit on the long one comes too late. The CTs that chose before the others keep their
 * ways (`team.ways`). `find` gives the way for a price of the floors.
 */
function splitWay(c, point, path, find) {
  const { me, team, bot, time, mates, brain } = c;
  if (me.team !== 'CT' || team.bomb?.state !== 'planted' || !c.enemyCount || !SPLIT_GOALS.has(c.s.lastGoal)) return path;
  const mine = team.ways.get(bot.id);
  if (!mine?.apart && hypot(point[0] - me.origin[0], point[1] - me.origin[1]) < SPLIT_NEAR) {
    // At the end of its way: the way stays taken while the CT lives.
    if (mine) mine.at = time;
    return path;
  }
  const same = (way) => way && time - way.at < SPLIT_OLD && hypot(way.point[0] - point[0], way.point[1] - point[1]) < SPLIT_SAME;
  const order = same(mine) ? mine.order : (team.waysMade += 1);
  const first = team.retake?.last === bot.id ? bot.id : firstWay(c);
  // Two groups: a CT leaves the short way only while more of the CTs before it are on that way than off it.
  const taken = new Set();
  let more = 0;
  for (const [id, way] of team.ways) {
    if (id === bot.id || first === bot.id || !same(way) || (way.order >= order && id !== first) || !mates.some((p) => p.id === id && p.alive)) continue;
    more += way.apart ? -1 : 1;
    if (!way.apart) for (const n of way.floors) taken.add(n);
  }
  let best = path;
  if (more > 0 && taken.size) {
    const other = find((n) => (taken.has(n) ? SPLIT_STEP : 0));
    if (other && pathLength(other) <= pathLength(path) + SPLIT_MOST) best = other;
  }
  team.ways.set(bot.id, { point, order, at: time, apart: best !== path, first, floors: floorsBeside(brain.nav, best, point) });
  return best;
}

/** The floors within SPLIT_WIDE units of the last part of a way to `point`. */
function floorsBeside(nav, path, point) {
  const floors = new Set();
  const r = SPLIT_WIDE / 32;
  // The floors of a way lie 32 units apart: each second one is enough.
  for (let k = 0; k < path.length; k += 2) {
    const p = path[k].point;
    const d = hypot(p[0] - point[0], p[1] - point[1]);
    if (d > SPLIT_LAST || d < SPLIT_FREE) continue;
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) for (const n of floorsAt(nav, p[0] + i * 32, p[1] + j * 32)) if (abs(nav.xyz[n * 3 + 2] - p[2]) < 60) floors.add(n);
  }
  return floors;
}

/** True when a straight walk takes the box of the bot to the floor `node`. */
function walkReaches(c, node) {
  const { me, brain } = c;
  const { nav, ports } = brain;
  const o = me.origin;
  return ports.traceHull(o, [nav.xyz[node * 3], nav.xyz[node * 3 + 1], max(o[2], nav.xyz[node * 3 + 2] - (me.ducked ? DUCK_DROP : 0))], me.ducked) >= 1;
}

/**
 * Stuck on the way with nobody in it: the step of the way that the bot is on is one it cannot take (a jump too high
 * for it, a ladder in a hatch that it does not fit). The next ways leave it out, or the bot tries it again and again.
 */
function failedStep(c) {
  const { me, s, mates, brain } = c;
  const o = me.origin;
  const at = s.path?.[s.pathIndex];
  const before = s.path?.[s.pathIndex - 1];
  if (!at || !before || mates.some((p) => p !== me && p.alive && hypot(p.origin[0] - o[0], p.origin[1] - o[1]) < 64)) return;
  // A body or a door held the bot up: that step is free again later (jam shuts it for a time).
  if (s.heldBy) return;
  (s.avoid ??= new Set()).add(before.node * brain.nav.count + at.node);
}

/**
 * The steps that the ways of a bot leave out now, for findPath: those that failed for good (failedStep) and those
 * that a jam shut for a time (jam). Null when there is none.
 */
function avoidOf(s, time) {
  if (s.shut) for (const [step, until] of s.shut) if (until <= time) s.shut.delete(step);
  if (!s.shut?.size) return s.avoid ?? null;
  return { has: (step) => s.shut.has(step) || Boolean(s.avoid?.has(step)) };
}

/**
 * What holds a stuck bot on the flat that is no wall of the level: 'body' when it stands and its box is free ahead
 * in the level (no trace sees a player, spec 02), 'door' when the level stops a walk step of its way that the
 * graph has (the graph was built with the way free, so a part of the level moved into it). Else null.
 */
function heldBy(c, dx, dy) {
  const { me, s, brain } = c;
  const o = me.origin;
  // On a ladder a bot goes up or down with no speed on the level: that is no body.
  const halted = !me.onLadder && s.haltSince !== null && c.time - s.haltSince >= STUCK_SECONDS;
  if (halted && brain.ports.traceHull(o, [o[0] + dx * BODY_PROBE, o[1] + dy * BODY_PROBE, o[2]], me.ducked) >= 1) return 'body';
  const at = s.path?.[s.pathIndex];
  const before = s.path?.[s.pathIndex - 1];
  if (at && before && at.kind === WALK && abs(at.point[2] - before.point[2]) < 1 && brain.ports.traceHull(before.point, at.point, false) < 1) return 'door';
  return null;
}

/**
 * A jam (stuckCheck): the bot steps back from what holds it, as a person steps back from a door that swings
 * toward them or from a player in a doorway. The step goes away from the walk (dx, dy): straight back, else back
 * to a side, else to a side; where the level leaves the most room, with a floor under its end and no teammate in it.
 */
function jam(c, dx, dy) {
  const { me, s, time, random, mates, brain } = c;
  const { ports } = brain;
  const o = me.origin;
  if (!s.jamHome || hypot(o[0] - s.jamHome[0], o[1] - s.jamHome[1]) > JAM_HOME || time - s.jamLast > JAM_MEMORY) {
    s.jamHome = [o[0], o[1]];
    s.jams = 0;
  }
  s.jams++;
  s.jamLast = time;
  s.jamAt = null;
  if (s.jams >= 2) shutStep(c);
  if (s.jams >= 3) {
    s.jamGive = true;
    s.jamHome = null;
  }
  let best = null;
  let most = BACK_ROOM;
  for (const [f, r] of [[-1, 0], [-1, 1], [-1, -1], [0, 1], [0, -1]]) {
    const n = hypot(f, r);
    const v = [(dx * f + dy * r) / n, (dy * f - dx * r) / n];
    let room = ports.traceHull(o, [o[0] + v[0] * BACK_STEP, o[1] + v[1] * BACK_STEP, o[2]], me.ducked) * BACK_STEP;
    // No step off a ledge: the floor lies under the end of the step.
    const end = [o[0] + v[0] * room, o[1] + v[1] * room, o[2]];
    if (ports.traceHull(end, [end[0], end[1], end[2] - STEP * 2], me.ducked) >= 1) continue;
    // A teammate in the step: the room ends at its box.
    for (const p of mates) {
      if (p === me || !p.alive || abs(p.origin[2] - o[2]) >= 60) continue;
      const along = (p.origin[0] - o[0]) * v[0] + (p.origin[1] - o[1]) * v[1];
      const across = abs((p.origin[0] - o[0]) * v[1] - (p.origin[1] - o[1]) * v[0]);
      if (along > 0 && across < 32) room = min(room, along - 32);
    }
    if (room > most) [best, most] = [v, room];
  }
  if (best) s.back = { dir: best, from: [o[0], o[1]], room: most, until: time + random(BACK_SECONDS[0], BACK_SECONDS[1]) };
}

/** Shuts the next step of the bot's way for SHUT_SECONDS: the next search finds another way, where the level has one. */
function shutStep(c) {
  const { s, time, brain } = c;
  const i = max(1, s.pathIndex);
  const at = s.path?.[i];
  const before = s.path?.[i - 1];
  if (at && before) (s.shut ??= new Map()).set(before.node * brain.nav.count + at.node, time + SHUT_SECONDS);
  s.pathAt = -Infinity;
}

/** The step back of a jammed bot (jam): the keys of the command while the step lasts. True while it steps. */
function stepBack(c, cmd) {
  const { me, s, time } = c;
  const b = s.back;
  if (!b) return false;
  const o = me.origin;
  if (time >= b.until || !me.onGround || me.onLadder || hypot(o[0] - b.from[0], o[1] - b.from[1]) > b.room - 4) {
    s.back = null;
    return false;
  }
  keysAlong(cmd, b.dir[0], b.dir[1]);
  cmd.jump = false;
  // The walk that steps back is not stuck: no edge of its way counts as failed.
  s.stuckSince = null;
  s.stuckAt = null;
  s.stuckFor = 0;
  s.jamAt = null;
  return true;
}

/**
 * The nearest floor with a way to `to`, when the bot's own floor is in another part of the graph; else -1. Of the
 * nearest floors of the part of `to`, the first that a straight walk reaches (the nearest of all can lie behind a
 * wall); else the nearest. A drop joins two floors one way only, so each is asked for its way.
 */
function escapeNode(c, to) {
  const { nav } = c.brain;
  const o = c.me.origin;
  const parts = navParts(nav);
  const from = nearestNode(nav, o, 3, 48);
  if (from >= 0 && parts[from] === parts[to]) return -1;
  const { first, clear } = exitFrom(c, o, to, ESCAPE_TRIES);
  if (clear >= 0 || from < 0) return clear >= 0 ? clear : first;
  // The nearest floors lie behind a wall: any floor of that part in reach that a straight walk reaches, found once
  // for a floor of the island. Brains of a level share the graph, so the answer is the floor's (floorBox), never
  // a bot's.
  const known = (nav.exits ??= new Map());
  const key = from * nav.count + to;
  if (!known.has(key)) known.set(key, exitFrom(c, nodePoint(nav, from), to, Infinity, floorBox(c, from)).clear);
  const exit = known.get(key);
  if (exit >= 0) {
    if (c.brain.ports.traceHull(o, [nav.xyz[exit * 3], nav.xyz[exit * 3 + 1], max(o[2], nav.xyz[exit * 3 + 2])], c.me.ducked) >= 1) return exit;
    // From the bot's own place the floor's exit lies behind a wall: its own search, which no other bot keeps.
    const own = exitFrom(c, o, to, Infinity).clear;
    if (own >= 0) return own;
  }
  // None from here: to the floor of the island that has such a way out, by the island's own ways.
  const via = islandExit(c, from, to);
  return via >= 0 ? via : first;
}

/** The box of a player on the floor `node`: a standing box, else the ducked box where a standing one sticks. */
function floorBox(c, node) {
  const p = nodePoint(c.brain.nav, node);
  const tr = { fraction: 1, startSolid: false, end: [0, 0, 0] };
  c.brain.ports.traceHull(p, p, false, tr);
  return tr.startSolid;
}

/**
 * The floors of the part of `to` near `at`, the nearest `tries` of them: {first: the nearest with a way to `to`,
 * clear: the nearest of those that a straight walk from `at` reaches, with the box `ducked`}; -1 for none. `drop`
 * is how far the origin of the box lies under that of a standing player on the same floor (a ducked bot: DUCK_DROP).
 */
function exitFrom(c, at, to, tries, ducked = c.me.ducked, drop = 0) {
  const { nav, ports } = c.brain;
  const parts = navParts(nav);
  const near = [];
  for (let i = 0; i < nav.count; i++) {
    if (parts[i] !== parts[to]) continue;
    const dz = nav.xyz[i * 3 + 2] - at[2];
    if (dz > STEP * 3 || dz < -200) continue;
    const d = (nav.xyz[i * 3] - at[0]) ** 2 + (nav.xyz[i * 3 + 1] - at[1]) ** 2 + dz * dz;
    if (d < ESCAPE_REACH ** 2) near.push([d, i]);
  }
  near.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  // One search tells every floor with a way to the point: a search from each floor took 96 ms on de_nuke.
  const joined = waysTo(nav, to);
  let first = -1;
  for (const [, i] of near.slice(0, tries)) {
    if (!(joined[i >> 3] & (1 << (i & 7)))) continue;
    if (first < 0) first = i;
    if (ports.traceHull(at, [nav.xyz[i * 3], nav.xyz[i * 3 + 1], max(at[2], nav.xyz[i * 3 + 2] - drop)], ducked) >= 1) return { first, clear: i };
  }
  return { first, clear: -1 };
}

/**
 * The floor of the bot's island nearest to `from` by the island's ways that has a straight walk to a floor with a
 * way to `to`; -1 for none. Found once for a floor and a part of the graph (nav.islandExits), as escapeNode keeps
 * its answers.
 */
function islandExit(c, from, to) {
  const { nav } = c.brain;
  const parts = navParts(nav);
  const known = (nav.islandExits ??= new Map());
  const key = `${from}>${parts[to]}`;
  if (known.has(key)) return known.get(key);
  let found = -1;
  const seen = new Set([from]);
  for (const queue = [from]; queue.length && found < 0 && seen.size <= ISLAND_FLOORS; ) {
    const at = queue.shift();
    if (at !== from && exitFrom(c, nodePoint(nav, at), to, ESCAPE_TRIES, floorBox(c, at)).clear >= 0) found = at;
    for (let e = nav.offsets[at]; e < nav.offsets[at + 1]; e++) {
      const next = nav.to[e];
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  known.set(key, found);
  return found;
}

/** The furthest floor of the next PULL that the bot's box reaches in a straight line on its own level. */
function pullTight(c, path, from) {
  const { me, brain } = c;
  const o = me.origin;
  let best = from;
  for (let i = from + 1; i < min(path.length, from + PULL); i++) {
    const n = path[i];
    if (n.kind !== WALK || abs(n.point[2] - o[2]) > 18) break;
    if (brain.ports.traceHull(o, [n.point[0], n.point[1], o[2]], me.ducked) < 1) continue;
    best = i;
  }
  return best;
}

/** The point of the way LOOK_AHEAD units on from the bot. */
export function lookAhead(path, from, o) {
  if (!path) return null;
  let left = LOOK_AHEAD;
  let at = o;
  for (let i = from; i < path.length; i++) {
    const p = path[i].point;
    const d = hypot(p[0] - at[0], p[1] - at[1]);
    if (d >= left) return [at[0] + ((p[0] - at[0]) * left) / d, at[1] + ((p[1] - at[1]) * left) / d, p[2]];
    left -= d;
    at = p;
  }
  return at;
}

/**
 * True when the box of the bot, lifted a step, is still blocked a little ahead (dx, dy), and lifted a jump is not:
 * a ledge that the movement does not climb by itself.
 */
function ledgeAhead(c, dx, dy, lifts = [JUMP_CLEARS]) {
  const { me, brain } = c;
  const { ports } = brain;
  const o = me.origin;
  const at = (z) => {
    ports.traceHull(o, [o[0], o[1], o[2] + z], me.ducked, tr);
    if (tr.startSolid || tr.fraction < 1) return false;
    const top = [tr.end[0], tr.end[1], tr.end[2]];
    return ports.traceHull(top, [top[0] + dx * LEDGE_AHEAD, top[1] + dy * LEDGE_AHEAD, top[2]], me.ducked) >= 1;
  };
  return !at(STEP) && lifts.some(at);
}

/**
 * Counts the time a bot that wants to move along (dx, dy) does not, and steps aside from a body or jumps when it
 * has stood too long.
 */
function stuckCheck(c, cmd, fresh, dx, dy) {
  const { me, s, time, frame, mates, brain } = c;
  // Held by the freeze time, a bot is not stuck: no jump, no edge marked as failed.
  if (frame.round.phase === 'freeze') {
    s.stuckSince = null;
    s.stuckAt = null;
    s.stuckFor = 0;
    s.jamAt = null;
    s.haltSince = null;
    return;
  }
  // Stuck is staying in a small circle, not a low speed of the moment: a bot that shakes against a wall or a
  // teammate moves fast now and then and goes nowhere.
  const o = me.origin;
  if (!s.stuckAt || hypot(o[0] - s.stuckAt[0], o[1] - s.stuckAt[1]) > STUCK_CIRCLE || s.stuckSince === null) {
    s.stuckAt = [o[0], o[1]];
    s.stuckSince = time;
  }
  s.stuckFor = time - s.stuckSince;
  // How long the bot has stood: a body halts it, a turn or the start of a walk slows it for a moment (heldBy).
  if (hypot(me.velocity[0], me.velocity[1]) >= BODY_HALT) s.haltSince = null;
  else s.haltSince ??= time;
  // The jam has its own clock: a new way starts the stuck clock again (findWay), once a second. Its circle has a
  // height, and a ladder stops the clock: a bot that goes up or down stays in one place on the level.
  if (!s.jamAt || me.onLadder || hypot(o[0] - s.jamAt[0], o[1] - s.jamAt[1], o[2] - s.jamAt[2]) > JAM_CIRCLE) {
    s.jamAt = [o[0], o[1], o[2]];
    s.jamSince = time;
    s.heldBy = null;
  }
  if (time - s.jamSince > JAM_SECONDS) {
    jam(c, dx, dy);
    return;
  }
  if (s.stuckFor <= STUCK_SECONDS) return;
  // Held up by another player: a step aside, as players do, not a jump onto their head. A teammate holds the bot up
  // when it stands ahead on the walk: one at the bot's back pushes too, and is no reason to stand. Any other body
  // shows by the level alone, as a person feels it: the box is free ahead and does not move.
  const blocker = mates.find((p) => p !== me && p.alive && hypot(p.origin[0] - o[0], p.origin[1] - o[1]) < 48 && abs(p.origin[2] - o[2]) < 60 && (p.origin[0] - o[0]) * dx + (p.origin[1] - o[1]) * dy > 0);
  s.heldBy = blocker ? 'body' : heldBy(c, dx, dy);
  if (s.heldBy === 'body') {
    // Across the walk and on along it, round the body: to the side away from a teammate, else to the side with more
    // room in the level, else to the right, so that two bots that meet head on pass each other.
    const room = (k) => brain.ports.traceHull(o, [o[0] + dy * k * SIDE_ROOM, o[1] - dx * k * SIDE_ROOM, o[2]], me.ducked);
    const [right, left] = [room(1), room(-1)];
    const off = blocker ? (blocker.origin[0] - o[0]) * dy - (blocker.origin[1] - o[1]) * dx : 0;
    const k = abs(right - left) > 0.25 ? (right > left ? 1 : -1) : off > 4 ? -1 : 1;
    keysAlong(cmd, dx + dy * k, dy - dx * k);
    if (!blocker) return;
    // A teammate that stands in the way hears "make way" (makeWay).
    if (s.stuckFor > WAY_ASK && hypot(blocker.velocity[0], blocker.velocity[1]) < 30 && !(c.team.way.get(blocker.id)?.until > time)) {
      c.team.way.set(blocker.id, { dir: [blocker.origin[0] - o[0], blocker.origin[1] - o[1]], until: time + WAY_SECONDS, to: null });
    }
    // A teammate that stands and does not make way (it holds its own place): another way at once, not a wait.
    // Held up again soon after, the jam clock runs: the bot steps back and comes again.
    const b = s.rerouted;
    const again = b && time - b.at < BLOCKED_AGAIN && (b.key === s.walkFor || hypot(o[0] - b.place[0], o[1] - b.place[1]) < JAM_HOME);
    if (!again && s.stuckFor > BLOCKED_SECONDS && hypot(blocker.velocity[0], blocker.velocity[1]) < 30) {
      s.rerouted = { key: s.walkFor, at: time, place: [o[0], o[1]] };
      shutStep(c);
    }
    return;
  }
  // A door in its swing: no jump at it.
  if (fresh && s.heldBy !== 'door' && Math.floor(s.stuckFor * 4) % 3 === 0) cmd.jump = true;
}

/**
 * Lets go of a goal that the bot has not come nearer to in GIVE_UP_SECONDS (a ladder it fell off, a point with no
 * way there). A player gives up too; a bot that tried forever stood at a wall for the rest of the round. True when
 * it gave up: the caller forgets what brought the goal.
 */
export function giveUp(c, fighting) {
  const { me, s, time, frame } = c;
  const o = me.origin;
  const wants = s.lastPoint;
  if (fighting || !wants || frame.round.phase === 'freeze') {
    s.goneFrom = null;
    s.jamGive = false;
    return false;
  }
  const far = hypot(wants[0] - o[0], wants[1] - o[1]) > GIVE_UP_GAP || abs(wants[2] - o[2]) > GIVE_UP_CIRCLE;
  // The third jam at one place (jam): the step back takes the bot out of the circle below, so the jams count. As
  // below, a point that lies near is not let go: a bot that steps about its place keeps what it knows of the round.
  if (s.jamGive) {
    s.jamGive = false;
    if (far) {
      s.path = null;
      s.pathKey = null;
      s.goneFrom = null;
      return true;
    }
    // Near its point it stands for a while, as behind a teammate that holds the way (walkTo), then tries again.
    s.blocked = { key: s.walkFor, until: time + BLOCKED_WAIT, at: [o[0], o[1]] };
  }
  // Level only, with a jump's height allowed for: the jumps of a stuck bot must not count as progress.
  if (!s.goneFrom || hypot(o[0] - s.goneFrom[0], o[1] - s.goneFrom[1]) > GIVE_UP_CIRCLE || abs(o[2] - s.goneFrom[2]) > GIVE_UP_RISE) {
    s.goneFrom = [...o];
    s.goneSince = time;
  }
  if (!far || time - s.goneSince < GIVE_UP_SECONDS) return false;
  // A ladder holds no stuck clock (climb), so a ladder that the bot cannot take shows only here.
  failedStep(c);
  s.path = null;
  s.pathKey = null;
  s.goneFrom = null;
  // The jams of this place led here: the next goal starts its own count.
  s.jamHome = null;
  return true;
}

/** The ladder of the level within 96 units of a point, or null. */
export function ladderNear(map, o) {
  for (const l of map.ladders) {
    const x = max(l.mins[0], min(l.maxs[0], o[0]));
    const y = max(l.mins[1], min(l.maxs[1], o[1]));
    if (hypot(x - o[0], y - o[1]) < 96 && o[2] > l.mins[2] - 60 && o[2] < l.maxs[2] + 80) return l;
  }
  return null;
}

/** True at the foot of a ladder: a bot there stands on the floor. */
function atLadderFoot(map, o) {
  const ladder = ladderNear(map, o);
  return Boolean(ladder) && o[2] < ladder.mins[2] + LADDER_FOOT;
}

/**
 * On or at a ladder toward `target`: faces it and holds forward, the view up to climb and down to descend. False
 * when no ladder is near.
 */
export function climb(c, cmd, target) {
  const { me, s, time, brain } = c;
  const { ports, map } = brain;
  const o = me.origin;
  const ladder = ladderNear(map, o);
  if (!ladder) return false;
  // Up when the floor it goes to lies over the ladder's middle: at the top that floor is level with the bot.
  const up = target[2] > (ladder.mins[2] + ladder.maxs[2]) / 2;
  // On the ladder a step over the floor, with nowhere higher to go or on its way down: below the foot's line the
  // walk keys climb again, above it the climb sends the bot back down. After a moment of that a jump takes it off
  // the ladder.
  const low = me.onLadder && !me.onGround && o[2] < ladder.mins[2] + LADDER_FOOT + FOOT_BAND && (!up || target[2] < o[2] + 32);
  if (!low) s.footSince = null;
  else if ((s.footSince ??= time) < time - FOOT_HANG) {
    cmd.forward = 0;
    cmd.side = 0;
    cmd.jump = true;
    s.footSince = null;
    return true;
  }
  // At the foot or the top already, level with the target: a walk, not a climb.
  const foot = o[2] < ladder.mins[2] + LADDER_FOOT;
  if ((me.onGround || foot) && abs(target[2] - o[2]) < 32) return false;
  s.climbUp = up;
  s.climbTick = c.tick;
  // To the ladder's open face first, then facing it (its normal points out of the face).
  const n = ladder.normal;
  const mid = [(ladder.mins[0] + ladder.maxs[0]) / 2, (ladder.mins[1] + ladder.maxs[1]) / 2];
  let face = [mid[0] + n[0] * 17, mid[1] + n[1] * 17];
  // A ladder in a shaft as wide as a player: from the side the box catches on the shaft's frame. Off its line, the
  // bot first goes out in front of the face, in line with the ladder, then straight in.
  if (!me.onLadder) {
    const along = (o[0] - mid[0]) * -n[1] + (o[1] - mid[1]) * n[0];
    const out = (o[0] - mid[0]) * n[0] + (o[1] - mid[1]) * n[1];
    if (abs(along) > LADDER_LINE && out < LADDER_FRONT) face = [mid[0] + n[0] * LADDER_FRONT, mid[1] + n[1] * LADDER_FRONT];
  }
  // On the ladder, as players climbed in 1.6: up facing the ladder with the view raised, down facing away from it
  // with the view lowered. Off the ladder, to its open face first.
  const away = up ? -1 : 1;
  const yaw = me.onLadder ? (atan2(n[1] * away, n[0] * away) * 180) / PI : (atan2(face[1] - o[1], face[0] - o[0]) * 180) / PI;
  // At the top: toward the floor it climbs to. Out of the ladder's volume the climb's speed carries the feet over
  // the edge and the forward key moves the bot onto the floor.
  const top = up && (o[2] >= target[2] - 24 || o[2] > ladder.maxs[2] - 8);
  // A floor on the open side of the face (a ladder beside its platform): a view turned to it turns the climb into
  // a descent, because the game moves along the view.
  const beside = me.onLadder && top && (target[0] - o[0]) * n[0] + (target[1] - o[1]) * n[1] > 0;
  cmd.yaw = me.onLadder && top && !beside ? (atan2(target[1] - o[1], target[0] - o[0]) * 180) / PI : yaw;
  cmd.pitch = up ? LADDER_UP_PITCH : LADDER_DOWN_PITCH;
  cmd.forward = 1;
  cmd.side = 0;
  // So it climbs on with its face to the ladder until its feet clear that floor, then steps off to the floor's
  // side; a floor straight behind its back takes a jump off the ladder.
  if (beside && o[2] >= target[2] + LADDER_CLEAR) {
    const yr = cmd.yaw * RAD;
    const along = (target[0] - o[0]) * sin(yr) - (target[1] - o[1]) * cos(yr);
    cmd.forward = 0;
    if (abs(along) > LADDER_EDGE) cmd.side = sign(along);
    else cmd.jump = true;
  }
  // Near a side edge of the ladder the box catches on the frame above it: back toward the middle.
  if (me.onLadder && !top) {
    const across = [-n[1], n[0]];
    const offset = (o[0] - mid[0]) * across[0] + (o[1] - mid[1]) * across[1];
    const half = abs((ladder.maxs[0] - ladder.mins[0]) * across[0] + (ladder.maxs[1] - ladder.mins[1]) * across[1]) / 2;
    if (abs(offset) > max(0, half - LADDER_EDGE)) {
      const yr = cmd.yaw * RAD;
      const right = [sin(yr), -cos(yr)];
      cmd.side = sign(-(offset > 0 ? 1 : -1) * (across[0] * right[0] + across[1] * right[1]));
    }
  }
  cmd.duck = false;
  // A vent at the ladder's top: where a standing box does not fit a step on toward the target but a ducked one
  // does, the bot ducks, as players went into the vents of de_nuke.
  if (me.onLadder || me.ducked) {
    const dx = target[0] - o[0];
    const dy = target[1] - o[1];
    const d = hypot(dx, dy) || 1;
    const step = min(24, d);
    const ahead = [o[0] + (dx / d) * step, o[1] + (dy / d) * step, o[2] + (up ? 8 : -8)];
    if (!fits(ports, ahead, false) && fits(ports, [ahead[0], ahead[1], ahead[2] - 18], true)) cmd.duck = true;
    else if (!fits(ports, o, false) && me.ducked) cmd.duck = true;
  }
  s.stuckSince = null;
  return true;
}

/**
 * On a ladder there is no gravity: a bot whose task does not move it (a hold, a fight) would hang there. It
 * finishes the climb the way it last went, onto the floor at that end.
 */
export function leaveLadder(c, cmd) {
  const { me, s, brain } = c;
  if (!me.onLadder || me.onGround || s.climbTick === c.tick || atLadderFoot(brain.map, me.origin)) return;
  const o = me.origin;
  climb(c, cmd, [o[0], o[1], o[2] + (s.climbUp === false ? -LADDER_LEAVE : LADDER_LEAVE)]);
}

/**
 * A teammate that this bot held up asked for the way (stuckCheck). A bot that stands steps out of it: to the side
 * with room, else on ahead of the teammate. Its goal brings it back after WAY_SECONDS. True while it steps.
 */
export function makeWay(c, cmd) {
  const { me, s, time, team, brain } = c;
  const ask = team.way.get(me.id);
  if (!ask || time > ask.until || !me.onGround || me.onLadder) return false;
  const o = me.origin;
  if (!ask.to) {
    const d = hypot(ask.dir[0], ask.dir[1]) || 1;
    const along = [ask.dir[0] / d, ask.dir[1] / d];
    let best = null;
    let room = WAY_ROOM;
    for (const v of [[-along[1], along[0]], [along[1], -along[0]], along]) {
      const far = brain.ports.traceHull(o, [o[0] + v[0] * WAY_STEP, o[1] + v[1] * WAY_STEP, o[2]], me.ducked) * WAY_STEP;
      if (far <= room) continue;
      // No step off a ledge: the floor lies under the end of the step.
      const end = [o[0] + v[0] * far, o[1] + v[1] * far, o[2]];
      if (brain.ports.traceHull(end, [end[0], end[1], end[2] - STEP * 2], me.ducked) >= 1) continue;
      [best, room] = [v, far];
    }
    if (!best) {
      team.way.delete(me.id);
      return false;
    }
    ask.to = [o[0] + best[0] * room, o[1] + best[1] * room];
  }
  const dx = ask.to[0] - o[0];
  const dy = ask.to[1] - o[1];
  // Out of the way it stands, whatever its goal wants of its feet, until the call ends.
  const there = hypot(dx, dy) < 8;
  const rel = ((atan2(dy, dx) * 180) / PI - cmd.yaw) * RAD;
  cmd.forward = there ? 0 : cos(rel);
  cmd.side = there ? 0 : -sin(rel);
  cmd.jump = false;
  // The walk that the call holds up is not stuck: no edge of its way counts as failed.
  s.stuckSince = null;
  s.stuckAt = null;
  s.stuckFor = 0;
  s.jamAt = null;
  s.back = null;
  return true;
}

/**
 * The walk of a bot at the tick `tick`, for a tool or a log: 'none' (no walk), 'there' (at its point, or as near
 * as it gets), 'wait' (a teammate stands in the way, near the point), 'back' (the step back of a jam), 'ladder',
 * 'island' (on the way to a floor that a straight walk reaches: off an island of the graph, or back onto the
 * graph), 'way' (on a way of the graph) or 'straight' (no way: straight to the point).
 */
export function walkNote(s, tick) {
  if (s.stood === tick) return 'there';
  if (s.waited === tick) return 'wait';
  if (s.walked !== tick) return 'none';
  if (s.back) return 'back';
  if (s.climbTick === tick) return 'ladder';
  if (s.escape || s.islandWay) return 'island';
  return s.path ? 'way' : 'straight';
}

/** A tick with no walk (a stand, a hold, a fight) ends the stuck spell: the next walk starts its own. */
export function restStuck(c) {
  const { s } = c;
  if (s.walked !== undefined && s.walked < c.tick - 1) {
    s.stuckSince = null;
    s.stuckFor = 0;
    s.jamAt = null;
    s.back = null;
    s.haltSince = null;
  }
}
