// What a bot does now: the bomb first, then an enemy that it knows of, then its part of the team's plan. A goal is
// {kind: 'goto' | 'hold' | 'plant' | 'defuse', task, point, look, walk, duck, rest, near}. Ported from csbih-player
// (bot.js decide, tactics.js), with the bomb as the senses give it (senses.js bombFor): a CT that does not know
// where the bomb lies looks for it.

import { PI, abs, clamp, cos, distance, exp, eyeOf, flat, hypot, sin, toward, turn } from './geometry.js';
import { PLANT_RANGE, bombFor, carrierOf, nearestMate, seenDrops, teamPlayers } from './senses.js';
import { WEAPONS, bestGun, isPrimary, isPistol, isSniper } from './weapons.js';
import { distancesFrom, distancesTo, findPath, nearestNode, nodePoint, reaches, searchFree } from './nav.js';
import { approachPoint } from './watch.js';
import { placeAt, placesOf } from './places.js';
import { pointKey } from './walk.js';
import { GUARD, chooseLongPost, choosePost, guardSpot, inBombSite, nearestSite, postSpots, shelter, siteInfo, siteMid, siteWay, siteWays, spotsAbout, stageSpots, touches } from './sites.js';
import { leavePost, viewNow } from './angles.js';
import { campOf, leaveCorner } from './camp.js';
import { lineupGoal } from './grenades.js';
import { killLag, placeBeside } from './roles.js';
import { onRoute, routeGaveUp, routeGoal, routeHere } from './route.js';

// A defuser stops this near the bomb, from its body: the game takes the use key 64 from the player.
const DEFUSE_NEAR = 56;
// A rush is over this long (s) after the start of the round: the recorded ones are in the site after 15 to 25 s.
const RUSH_SECONDS = 30;
// The post of a guard: this far from the bomb (units), chosen among this many floors and again every GUARD_EVERY seconds, with its
// view to a call this fresh (s).
const GUARD_NEAR = 150;
const GUARD_FAR = 450;
const GUARD_TRIES = 40;
const GUARD_CALL = 10;
const GUARD_EVERY = 2;
// Two guards watch places this far apart (units).
const GUARD_VIEWS = 300;
// What a clear line to the watched place is worth in the choice of the floor (cover is 0 to 2).
const GUARD_SEES = 1;
// The seconds of a defuse.
const DEFUSE_TIME = { kit: 5, bare: 10 };
const DEFUSER_GAIN = 1;
// The shortest fight between two starts of a defuse (s).
const DEFUSE_FIGHT = 1;
// The time that a defuse needs over its seconds (s): the turn to the bomb, and the check of the host each 0.12 s.
const DEFUSE_START = 0.25;
// The least time of a search and the step to the bomb (s).
const SEARCH_LEAST = 0.5;
// So many bots of a team hunt one enemy: places within SAME_CONTACT units are one.
const HUNTERS = 2;
const SAME_CONTACT = 400;
// A gun on the floor: seen within this range (units), this long after the last enemy in sight, for at most this long,
// and with this much of the round's clock left (s). A bot takes the claim of a teammate that is this much further away.
const LOOT_RANGE = 500;
const LOOT_CALM = 0.7;
const LOOT_SECONDS = 6;
const LOOT_CLOCK = 30;
const LOOT_NEARER = 50;
// So many Ts go to the bomb on the sound of a defuse.
const STOPPERS = 2;
// A player with a sniper rifle takes its long post at the latest this long after the start of the round (s).
const LONG_POST_LATEST = 2;
// A way is longer than the straight line by this much.
const PATH_STRETCH = 1.3;
const RUN_SPEED = 240;
// No gun lets a player run faster than this (the Scout; the knife 250).
const FASTEST = 260;
// A place of a formation that a teammate stands on: this near it is there.
const NEAR_ENOUGH = 160;
// A T of a plan goes at the latest with this much of the round clock left over its way to the site (the plant and
// the fight for it).
const CLOCK_MARGIN = 30;
// The Ts go in with a person who carries the bomb while that person's way to the site is at most this much longer than
// their own.
const AHEAD = 400;
// The partner of a person looks this often where they are (s), and goes in when they run (units a second) and are this
// much nearer to the site than its place (units).
const BESIDE_EVERY = 2;
const WENT_SPEED = 100;
const WENT_PAST = 300;
// A dropped bomb is out of reach after this many seconds of tries from this near, on the same floor.
const GRAB_NEAR = 100;
const GRAB_RISE = 72;
const GRAB_SECONDS = 8;
// The players of a team leave their places within this many seconds of each other.
const GO_LAG = 2;
// With no defuse a T leaves the blast with this many seconds left, from within this range (YaPB).
const T_LEAVES = 13;
const T_LEAVES_RANGE = 964;
// A place out of the blast is this far from the bomb, or as far as the map allows.
const FLEE_DISTANCE = 1500;
// A CT on the way out of the blast stops fighting with this much more than its run out left (s).
const FLEE_SPARE = 1;
// The CT that gets the defuse waits for its cover until this much time is left over its way and the defuse (s).
const COVER_SPARE = 7;
// After a plant the CTs give the retake up by the count of players: the chance of that call with the sides level,
// with the Ts one ahead, and with the Ts two or more ahead. A CT this near the bomb plays on.
const SAVE = [0, 0.08, 0.22];
const SAVE_COMMITTED = 500;
const FLEE_TRIES = 200;
// The place of a CT that saves: a floor with this many ways off it, within SAVE_REACH; each of SAVE_RAYS level lines from it
// that is longer than SAVE_LINE costs as much as SAVE_OPEN units of way.
const SAVE_EDGES = 7;
const SAVE_REACH = 1500;
const SAVE_RAYS = 8;
const SAVE_LINE = 450;
const SAVE_OPEN = 200;
const EYE = 17;

// A sound or a sight still counts as a contact for this long; a teammate's call within this range and age.
const CONTACT_SECONDS = 6;
const CALL_RANGE = 1500;
const CALL_SECONDS = 5;
const IN_SIGHT = 0.3;
// The share of pushes of a middling player of the demos: it maps to a will of 0.5.
const AGGRESSION_MID = 0.2;
const HURT = 35;
// A chance of a third to wait for the enemy instead of going after it (the official CS bot).
const AMBUSH = 1 / 3;
const NEAR_POINT = 120;
const SNEAK = 700;
const COVER_REACH = 800;
const COVER_NEAR = 96;
const COVER_TRIES = 60;
// The death of a teammate (team.js fallen). A teammate this near the place of death turns to where the killer
// stood, after its reaction time, and watches for DEATH_WATCH seconds. The nearest free teammates within
// TRADE_REACH go for the trade: two Ts; one CT, from nearer, so that a site keeps its other posts. The recorded
// teams trade a death within about 800 units of way (roadmap D1). A trade is given up after TRADE_SECONDS.
const DEATH_REACH = 1200;
const DEATH_WATCH = [3, 6];
const TRADE_REACH = { T: 1000, CT: 700 };
const TRADERS = { T: 2, CT: 1 };
const TRADE_SECONDS = [5, 9];
// A bot that could not answer a death at once (it carried the bomb, it was on a route) does not answer it later.
const DEATH_FRESH = 2;
// With nothing known a bot waits at its place this long before it goes to look; a place is sought for at most SEEK_SECONDS.
// The carrier plants once no enemy was seen or heard within PLANT_RANGE (senses.js) of it for PLANT_QUIET seconds, and at
// once with less than PLANT_CLOCK seconds of the round left.
const PLANT_QUIET = 3;
const PLANT_CLOCK = 40;
const WAIT_MIN = 10;
const WAIT_MAX = 25;
const SEEK_SECONDS = 25;
const SEEK_NEAR = 128;
const STILL_RANGE = 96;
const SEEK_TRIES = 12;
// A player that holds a place stands this long on one floor of it, then steps to another: the middle (s) by side,
// the spread of its logarithm, and the ends of the draw. In the quiet part of a round the recorded CTs stand in
// 33% of the steps of 2 s and the Ts in 16%; a stand lasts 2 s in the middle and 14 s at the ninth tenth
// (docs/measures/2026-11-11-economy.md).
const STAND_MIDDLE = { CT: 1.2, T: 1.2 };
const STAND_SPREAD = 1.1;
const STAND_ENDS = [0.5, 30];
// With an enemy seen this fresh a player keeps its floor: its feet are the fight's. A shot that it hears does not
// hold it: once a round is hot the recorded players stand less, not more (18% of the steps of 2 s after the first
// death, 33% before it).
const SHIFT_CALM = 1.5;
// A player that waits for an enemy plants its feet when that enemy is about to come: a sign of it (a sight, a
// sound) in the last THREAT_FRESH seconds, within THREAT_NEAR units. With steps at every moment of a wait,
// fatalbot lost 19 of 474 rounds in the places of recorded CTs (docs/measures/2026-11-11-hold-and-route.md).
const THREAT_FRESH = 2;
const THREAT_NEAR = 700;
const THREAT_RISE = 72;
// Free time: a run to a floor this far off (units), for this long at most (s).
const FREE_REACH = [250, 800];
const FREE_SECONDS = [2, 6];
const FREE_TRIES = 8;
// The floors about a corner lie this near it (units; sites.js spotsAbout).
const CORNER_ABOUT = 200;

const over = (p) => [p[0], p[1], p[2] + 36];
const eyeAt = (p) => [p[0], p[1], p[2] + EYE];

/** 0 to 1: how much this player goes after a fight. */
export function will(skill) {
  return Math.max(0.1, Math.min(0.95, (skill.aggression / AGGRESSION_MID) * 0.5));
}

/**
 * True when the carrier in the site plants now: no enemy was seen or heard near it for PLANT_QUIET seconds, by
 * itself or by its team. Alone, or with little of the round's clock left, it plants at once. The players of the
 * recorded matches plant about 7 s after their first T stands in the site, with most of the CTs dead
 * (docs/measures/2026-11-11-night.md).
 */
function quietToPlant(c) {
  const { me, s, team, time, frame } = c;
  if (c.mateCount <= 1 || frame.round.timeLeft < PLANT_CLOCK) return true;
  // It arms the bomb and has not reacted to the sight yet.
  if (s.armAt != null && s.target && time < s.reactAt) return true;
  if (time - s.seenAt < PLANT_QUIET || (s.noise && time >= s.noise.reactAt && time - s.noise.at < PLANT_QUIET && flat(s.noise.point, me.origin) < PLANT_RANGE)) return false;
  if (s.close && time >= s.close.reactAt && time - s.close.at < PLANT_QUIET) return false;
  return !team.enemiesSeen(time, PLANT_QUIET).some((g) => flat(g.point, me.origin) < PLANT_RANGE);
}

/**
 * Free time: the round is the team's (no enemy is left alive, or its clock ran out) and nothing waits for this
 * player. It runs about, with the knife out and in hops (brain.js, moves.js hop), as players do: the recorded CTs
 * that are left after the last T died stand in 31% of the steps of 2 s (about the one at the bomb) and run in 36%.
 */
function freeGoal(c) {
  const { me, s, time, random, brain } = c;
  const { nav } = brain;
  const o = me.origin;
  if (!s.free || time >= s.free.until || (s.free.point && flat(s.free.point, o) < 48)) {
    const near = [];
    for (let i = 0; i < nav.count; i++) {
      const d = hypot(nav.xyz[i * 3] - o[0], nav.xyz[i * 3 + 1] - o[1]);
      if (d >= FREE_REACH[0] && d <= FREE_REACH[1] && abs(nav.xyz[i * 3 + 2] - o[2]) < 100) near.push(i);
    }
    let point = null;
    for (let t = 0; t < FREE_TRIES && near.length && !point; t++) {
      const p = nodePoint(nav, near.splice(Math.floor(random() * near.length), 1)[0]);
      if (reaches(nav, o, p)) point = p;
    }
    s.free = { point, until: time + random(FREE_SECONDS[0], FREE_SECONDS[1]) };
  }
  return s.free.point ? { kind: 'goto', task: 'free', point: s.free.point } : { kind: 'hold', task: 'free', point: null };
}

// A bot leaves a gun to a teammate with a weaker one that is within this range of it (units).
const NEEDY_RANGE = 450;

// Prefer a primary, then a rifle or sniper. Price breaks ties within a group.
// Use the touch limits of csbih-player items.js with room for one more movement tick.
function value(name) {
  if (isPistol(name)) return WEAPONS[name].price;
  if (!isPrimary(name)) return 0;
  return (['rifle', 'sniper'].includes(WEAPONS[name].kind) ? 12000 : 6000) + WEAPONS[name].price;
}

/** The bot that a gun on the floor helps most: the weakest gun in that slot, then the shortest way, of those that see it. */
function neediest({ me, mates, team, brain, time }, name, point, mine) {
  const slot = isPrimary(name) ? isPrimary : isPistol;
  let best = { id: me.id, has: mine, d: flat(me.origin, point) };
  for (const p of mates) {
    if (p.id === me.id || !p.alive || !p.own || p.own.blindUntil > time || team.pickups.has(p.id)) continue;
    const has = value(Object.keys(p.own.weapons).find(slot));
    const d = flat(p.origin, point);
    if (has > best.has || (has === best.has && d >= best.d) || d > NEEDY_RANGE) continue;
    const to = toward(eyeOf(p), point);
    if (abs(turn(to.yaw - p.yaw)) < 60 && brain.ports.traceLine(eyeOf(p), point) >= 1 && reaches(brain.nav, p.origin, over(point))) best = { id: p.id, has, d };
  }
  return best.id;
}

function upgrade(c) {
  const { me, s, own, time, frame, brain, team } = c;
  const left = frame.restartAt - time;
  const claims = team.pickups;
  claims.delete(me.id);
  // Compare the item to the floor under a jump. A normal jump rises about 45 units.
  const floor = [...me.origin];
  if (me.ducked) floor[2] += 18;
  if (!me.onGround) {
    const down = [floor[0], floor[1], floor[2] - 72];
    const fraction = brain.ports.traceHull(floor, down, false);
    if (fraction >= 1) {
      s.pickup = undefined;
      return null;
    }
    floor[2] -= 72 * fraction;
  }
  const held = Object.keys(own.weapons);
  let best = null;
  for (const item of seenDrops(c)) {
    const { name, point, id } = item;
    const same = isPrimary(name) ? isPrimary : isPistol;
    const swap = held.find(same);
    if (value(name) <= value(swap) || [...claims.values()].includes(id)) continue;
    const d = flat(me.origin, point);
    // At a shared touch the engine can award the item to another player first.
    if (swap && c.mates.some((m) => m.id !== me.id && m.alive && flat(m.origin, point) < 40)) continue;
    if (neediest(c, name, point, value(swap)) !== me.id) continue;
    const at = [point[0], point[1], point[2] + 34];
    if (left < 0.25 + d / 200 || abs(floor[2] - at[2]) > 18) continue;
    if (brain.ports.traceHull(floor, at, false) < 1 || !reaches(brain.nav, floor, at)) continue;
    const score = value(name) - d;
    if (!best || score > best.score) best = { id, score, swap, at, d };
  }
  s.pickup = best?.id;
  if (!best) return null;
  claims.set(me.id, best.id);
  const near = me.onGround && best.d <= 28;
  return { kind: 'goto', task: 'pickup', point: near ? null : best.at, swap: best.swap, near };
}

/**
 * A primary on the floor for a bot that has none: the nearest one that it sees, one bot for each gun. Recorded players
 * with only a pistol take one in 14% of their lives. The bot goes to the place that it saw, also when the gun is gone.
 * The bomb, a trade and a short clock come first (chooseGoal).
 */
function loot(c) {
  const { me, s, own, time, frame, brain, team } = c;
  const claims = team.pickups;
  const busy = s.target || time - s.seenAt < LOOT_CALM || frame.round.timeLeft < LOOT_CLOCK || frame.round.knives;
  // A teammate that is nearer took the claim over.
  if (s.loot && claims.get(me.id) !== s.loot.id) s.loot = null;
  if (s.loot && (flat(s.loot.at, me.origin) < 24 || time >= s.loot.until)) {
    (s.looted ??= new Set()).add(s.loot.id);
    s.loot = null;
  }
  if (busy || Object.keys(own.weapons).some(isPrimary)) s.loot = null;
  else if (!s.loot) {
    let best = LOOT_RANGE;
    for (const { id, name, point } of seenDrops(c, LOOT_RANGE)) {
      const at = over(point);
      const d = distance(me.origin, at);
      if (!isPrimary(name) || d >= best || s.looted?.has(id) || !reaches(brain.nav, me.origin, at)) continue;
      const [by] = [...claims].find(([mate, what]) => mate !== me.id && what === id) ?? [];
      const mate = by === undefined ? null : c.mates.find((p) => p.id === by && p.alive);
      if (mate && distance(mate.origin, at) < d + LOOT_NEARER) continue;
      if (mate) claims.delete(by);
      best = d;
      s.loot = { id, at, until: time + LOOT_SECONDS };
    }
  }
  if (!s.loot) {
    claims.delete(me.id);
    return null;
  }
  claims.set(me.id, s.loot.id);
  return { kind: 'goto', task: 'loot', point: s.loot.at };
}

/** True when the round is decided for the bot's team and the bomb asks for nothing: no enemy is left alive, or the clock ran out. */
function roundDone(c, bomb) {
  if (bomb?.state === 'planted') return false;
  return (c.team.enemiesLived && !c.enemyCount) || c.frame.round.phase === 'over';
}

/** What the bot does now. */
export function decide(c) {
  const goal = chooseGoal(c);
  if (c.s.post && goal.task !== 'post') releasePost(c);
  if (c.s.guard && goal.task !== 'guard') {
    c.s.guard = null;
    c.team.take('guard', c.bot.id, null);
    c.team.take('guarded', c.bot.id, null);
  }
  return goal;
}

function chooseGoal(c) {
  const { me, team, brain } = c;
  const { map } = brain;
  const bomb = bombFor(c);
  c.post = null;
  if (me.team === 'CT' && !c.enemyCount && c.frame.restartAt != null) return upgrade(c) ?? freeGoal(c);
  if (roundDone(c, bomb)) return freeGoal(c);
  // A bot that plays on for a recorded player keeps that player's route while its own round is the recording's
  // (route.js). The bomb comes first, as for every bot.
  const route = routeGoal(c, bomb);
  if (bomb?.state === 'planted') return route ?? (me.team === 'CT' ? retake(c, bomb) : afterPlant(c, bomb));
  // The Ts' plan may hold them at their places until its second: the carrier waits with the team.
  const stage = me.team === 'T' && !route ? stageGoal(c) : null;
  if (route && bomb?.state === 'carried' && bomb.mine) {
    // The player planted where its route holds the C4 in a site.
    return routeHere(c)?.weapon === 'c4' && inBombSite(map, me.origin) ? { kind: 'plant' } : route;
  }
  if (bomb?.state === 'carried' && bomb.mine) {
    // The carrier plants in the site of the team's plan; in another site only when the plan has none.
    const site = team.plan?.site ?? null;
    if (inBombSite(map, me.origin) && (site === null || touches(map.bombSites[site], me.origin))) {
      // The plant comes once the site is quiet: until then the carrier fights for it with its team.
      if (quietToPlant(c)) return { kind: 'plant' };
      return contactTask(c) ?? { kind: 'hold', task: 'carry', point: null };
    }
    if (stage) return loot(c) ?? stage;
    if (site !== null) return { kind: 'goto', task: 'carry', point: siteSpot(c, site) ?? siteMid(map.bombSites[site]) };
    const near = nearestSite(brain, me.origin);
    return { kind: 'goto', task: 'carry', point: near >= 0 ? siteMid(map.bombSites[near]) : [...me.origin] };
  }
  if (bomb?.state === 'dropped' && me.team === 'T' && fetcher(c, bomb.point) === me.id && !beyondReach(c, bomb.point)) return { kind: 'goto', task: 'fetch', point: over(bomb.point) };
  if (route) return route;
  c.post = postOf(c, bomb);
  // A grenade of the map that is due about now and near: there, and the throw.
  const lineup = lineupGoal(c);
  if (lineup) return lineup;
  // An enemy known: hunt it, wait for it or fall back. Else the place of the plan before its second. Else a look
  // around when nothing happens. Else the plan.
  const contact = contactTask(c);
  return (contact?.task === 'trade' ? contact : loot(c)) ?? contact ?? stage ?? (c.post?.camp ? null : seek(c)) ?? objective(c);
}

/** The id of the bot that gets the dropped bomb: one answer a tick for the team. */
function fetcher(c, point) {
  const { team, brain, tick } = c;
  const key = pointKey(point);
  if (team.fetch?.key !== key) team.fetch = { key, tried: 0, by: null, tick: -1 };
  const f = team.fetch;
  if (f.tick !== tick) {
    f.tick = tick;
    f.by = nearestMate(brain.nav, c.mates, point, f.by)?.id ?? null;
  }
  return f.by;
}

/**
 * True once the bots of the team tried for GRAB_SECONDS, near the dropped bomb and out of a fight, and did not get it:
 * it lies where no player comes. In the demos of de_train 44 of 3864 bombs rest so (under a wagon), and 39 stay there.
 */
function beyondReach(c, point) {
  const { me, s, team, time, dt } = c;
  if (flat(me.origin, point) < GRAB_NEAR && abs(me.origin[2] - 36 - point[2]) < GRAB_RISE && time - s.seenAt > 2) team.fetch.tried += dt;
  return team.fetch.tried > GRAB_SECONDS;
}

/**
 * The stand of a player who holds the place `base`: {at (the floor that it stands on now: `base` or one of
 * `spots` about it), settled (it stood at the place once)}. It stands a drawn time, then takes another floor that
 * no teammate stands on. An enemy in its sight keeps it where it is, and so does `steady`.
 */
function restless(c, base, spots, steady = false) {
  const { me, s, time, random } = c;
  // Each place has its own stand: a T that waits for an enemy still has its place of the plan, and both ask.
  const key = pointKey(base);
  const shifts = (s.shifts ??= new Map());
  let shift = shifts.get(key);
  if (!shift) shifts.set(key, (shift = { at: base, until: null, settled: false }));
  if (!spots.length) return shift;
  const free = (p) => !c.mates.some((m) => m.id !== me.id && m.alive && flat(m.origin, p) < 40);
  const there = flat(shift.at, me.origin) < 24;
  // From its first stand on, the bot walks between the floors; the run to the place is a run.
  if (there) shift.settled = true;
  if (there) shift.until ??= time + clamp(STAND_MIDDLE[me.team] * exp(random.gauss() * STAND_SPREAD), STAND_ENDS[0], STAND_ENDS[1]);
  const calm = !steady && time - s.seenAt > SHIFT_CALM;
  if ((there && calm && time >= shift.until) || (!there && !free(shift.at))) {
    const others = [base, ...spots].filter((p) => flat(p, shift.at) > 8 && free(p));
    if (others.length) {
      shift.at = others[Math.floor(random() * others.length)];
      shift.until = null;
    }
  }
  return shift;
}

/**
 * A hold that steps: the goal of a player that holds `base` with the view `look` (or none), on the floor of its
 * stand of this moment. `spots` are the floors about the place that serve it as well. Once it stood there it
 * walks between them; the way to the place is a run.
 */
function steppingHold(c, task, base, spots, look, { steady = false, ...extra } = {}) {
  const stand = restless(c, base, spots, steady);
  const there = flat(stand.at, c.me.origin) < 40;
  const settled = there || stand.settled;
  return { kind: 'hold', task, point: stand.at, look: settled ? look : null, rest: there && !look, walk: settled && !there, ...extra };
}

/**
 * The post of a defender now: a corner about a dropped bomb (camp.js), its own of the plan, or one at the site that the team
 * rotates to. Null for an attacker and for a map with no post.
 */
function postOf(c, bomb) {
  const { me, bot, s, team, time, random, brain } = c;
  const plan = team.plan;
  if (me.team !== 'CT' || !plan?.posts) return null;
  let own = plan.posts.get(bot.id) ?? null;
  // A bot that came into the round after its start (it took over for a player) has no post of the plan. It takes
  // one now, at the site nearer to it.
  if (!own && brain.map.bombSites.length) {
    const site = nearestSite(brain, me.origin);
    own = choosePost(brain, site, team.takenBy('post', bot.id), random()) ?? { point: null, watch: null, site };
    plan.posts.set(bot.id, own);
    if (own.point) team.take('post', bot.id, own.point);
  }
  // A player with a sniper rifle starts the round at a post with a long line (sites.js longPosts). The plan came before
  // the buy, so the change comes after it. A post of a recorded setup stays.
  if (own && !s.placed && isSniper(bestGun(c.own)) && (s.liveAt === undefined || time - s.liveAt < LONG_POST_LATEST)) {
    s.placed = true;
    const long = own.yaw === null || own.yaw === undefined ? chooseLongPost(brain, own.site, team.takenBy('post', bot.id), random()) : null;
    if (long) {
      own = long;
      plan.posts.set(bot.id, own);
      team.take('post', bot.id, own.point);
    }
  }
  const camp = bomb?.state === 'dropped' ? campOf(c) : null;
  if (camp) {
    if (s.camp !== camp) team.take('post', bot.id, camp.point);
    s.camp = camp;
    s.rotate = null;
    return camp;
  }
  if (s.camp) {
    s.camp = null;
    team.take('post', bot.id, own?.point ?? null);
  }
  // The whole team rotates, or this bot goes over on the first sign of an attack (plan.js lean).
  const to = plan.rotate ?? plan.leans?.get(bot.id) ?? null;
  if (!to || !own || own.site === to.site) {
    if (s.rotate && own?.point) team.take('post', bot.id, own.point);
    s.rotate = null;
    return own;
  }
  if (s.rotate?.at !== to.at || s.rotate.site !== to.site) {
    const taken = team.takenBy('post', bot.id);
    const post = (isSniper(bestGun(c.own)) ? chooseLongPost(brain, to.site, taken, random()) : null) ?? choosePost(brain, to.site, taken, random());
    s.rotate = { at: to.at, site: to.site, post };
    team.take('post', bot.id, post?.point ?? null);
  }
  return s.rotate.post ?? own;
}

/**
 * A T of a mined plan before its second: its place of the formation, held. The bot goes when its way to the site
 * takes as long as is left to the plan's second (so the team comes into the site together, from where each stood),
 * or when the round clock leaves no more time. Null once it goes, and for a plan with no places.
 */
function stageGoal(c) {
  const { me, bot, s, team, time, brain, frame } = c;
  const plan = team.plan;
  let spot = plan?.spots?.get(bot.id);
  if (!spot || plan.te === null || s.go || s.liveAt === undefined) return null;
  const partner = plan.roles?.get(me.id)?.partner;
  const person = c.mates.find((p) => p.id === partner && p.alive && !p.own);
  if (person && time >= (s.besideAt ?? 0)) {
    s.besideAt = time + BESIDE_EVERY;
    const next = placeBeside(brain, plan.site, new Map([...plan.spots].filter(([id]) => c.mates.some((p) => p.id === id && p.alive))), bot.id, person);
    if (next) {
      plan.spots.set(bot.id, (spot = next));
      s.eta = undefined;
    }
  }
  // Until the search has its turn (nav.js searchFree) the way is as long as its line says.
  let eta = s.eta;
  if (eta === undefined) {
    const { nav } = brain;
    const mid = siteMid(brain.map.bombSites[plan.site]);
    let length = flat(spot, mid) * PATH_STRETCH;
    const free = searchFree(c);
    const a = free ? nearestNode(nav, spot, 3, 64) : -1;
    const b = free ? nearestNode(nav, mid, 6, 200) : -1;
    const path = a >= 0 && b >= 0 ? findPath(nav, a, b, 60000) : null;
    if (path) {
      length = 0;
      for (let i = 1; i < path.length; i++) length += distance(path[i].point, path[i - 1].point);
    }
    eta = length / RUN_SPEED;
    if (free) s.eta = eta;
  }
  // A team does not go in on one tick: each player a moment after the call, the first at once.
  if (s.goLag === undefined) {
    const job = plan.roles?.get(me.id);
    const lead = job?.role === 'entry';
    const late = job?.role === 'lurker';
    s.goLag = lead ? c.random(0, 0.5) : late ? c.random(2, 4) : c.random(job ? 1 : 0, GO_LAG);
    s.killLag = killLag(c, job);
  }
  const fought = team.firstKill !== null && time >= team.firstKill + s.killLag;
  if (fought || withCarrier(c, plan) || (person && wentIn(brain, plan.site, spot, person)) || time - s.liveAt >= plan.te - eta + s.goLag || frame.round.timeLeft < eta + CLOCK_MARGIN) {
    s.go = true;
    return null;
  }
  // A place of the level has floors about it that are as hidden: the bot steps between them while it waits.
  const spots = stageSpots(brain, plan.site, spot);
  if (spots.length) {
    const stand = restless(c, spot, spots);
    const there = flat(stand.at, me.origin) < 40;
    return { kind: 'hold', task: 'stage', point: stand.at, look: null, rest: there, walk: !there && stand.settled };
  }
  // A teammate on the bot's place: near enough is there.
  const taken = flat(spot, me.origin) < NEAR_ENOUGH && c.mates.some((p) => p.id !== me.id && p.alive && flat(p.origin, spot) < 48);
  // At its place a T looks where the player of the formation looked (the fourth number of the place).
  const there = taken || flat(spot, me.origin) < 40;
  return { kind: 'hold', task: 'stage', point: taken ? null : spot, look: there && spot.length > 3 ? { yaw: spot[3], pitch: 0 } : null, rest: there };
}

/** True when the person whose partner this bot is goes past its waiting place to the site: the bot goes in with them. */
function wentIn(brain, site, spot, person) {
  const [vx, vy] = person.velocity;
  if (hypot(vx, vy) < WENT_SPEED) return false;
  const way = siteWay(brain, site, person.origin);
  const soon = siteWay(brain, site, [person.origin[0] + vx * 0.5, person.origin[1] + vy * 0.5, person.origin[2]]);
  return soon < way && way < siteWay(brain, site, spot) - WENT_PAST;
}

/** True when the bot goes in with a person who walks to the plan's site with the bomb: before they pass it. */
function withCarrier(c, plan) {
  if (!plan.led?.walks) return false;
  const n = nearestNode(c.brain.nav, c.me.origin, 4, 96);
  const own = n >= 0 ? siteWays(c.brain, plan.site)?.[n] ?? Infinity : Infinity;
  return plan.led.ways[plan.site] < own + AHEAD;
}

/** The bot's part of the team's plan when nothing else asks for it: its place, held. */
function objective(c) {
  const { me, team, time } = c;
  const plan = team.plan;
  if (!plan) return { kind: 'hold', point: null };
  if (me.team === 'CT') {
    const post = c.post;
    if (!post?.point) return { kind: 'hold', point: null };
    // A post of the level has floors about it that watch the same way in: the bot steps between them.
    let spots = post.camp ? post.spots : postSpots(c.brain, post.site, post.point);
    if (post.long) spots = post.spots ??= spots.filter((p) => c.brain.ports.traceLine(eyeAt(p), eyeAt(post.watch)) >= 1);
    const stand = restless(c, post.point, spots);
    const at = stand.at;
    const there = flat(at, me.origin) < 40;
    // Once at the post the view stays on the way in that it watches, also on a step to the next floor; the run
    // to the post looks along its own way. A post of a mined setup has the view of the player who stood there.
    const settled = there || stand.settled;
    const look = !settled ? null : post.yaw !== null && post.yaw !== undefined ? { yaw: post.yaw, pitch: 0 } : post.watch ? toward(eyeOf(me), eyeAt(post.watch)) : null;
    return { kind: 'hold', task: post.camp ? 'camp' : plan.posts.get(c.bot.id)?.site !== post.site ? 'rotate' : 'site', point: at, look, rest: there, walk: settled && !there };
  }
  const at = time >= plan.goAt ? siteSpot(c, plan.site) : null;
  if (at) return { kind: 'hold', task: 'site', point: at, look: null };
  return { kind: 'hold', point: null };
}

/**
 * The seconds that a CT with this way to the bomb (units) needs to the end of its defuse. At the bomb it is the defuse
 * alone: a CT tries each one that the game can accept (the owner's ruling of 2026-12-22).
 */
const defuseNeeds = (way, kit) => (kit ? DEFUSE_TIME.kit : DEFUSE_TIME.bare) + (way > DEFUSE_NEAR ? DEFUSE_START + (way - DEFUSE_NEAR) / RUN_SPEED : 0);

/** A CT after the plant: to the bomb and defuse it, guard the defuser, look for the bomb, or run when it is too late. */
function retake(c, bomb) {
  const { me, own, s, time, brain } = c;
  const o = me.origin;
  const left = (bomb.explodeAt ?? Infinity) - time;
  const seconds = own.kit ? DEFUSE_TIME.kit : DEFUSE_TIME.bare;
  // The least time that the defuse needs from here: the fastest straight run. With less no way ends it.
  const least = bomb.point && seconds + Math.max(0, flat(o, bomb.point) - DEFUSE_NEAR) / FASTEST;
  // Asked in each tick: a defuse that stops and starts again has a new end.
  const ends = defuseEnd(c, bomb);
  // With no T left alive there is nobody to guard the bomb from (the owner's rule of 2026-12-23): while a teammate defuses in time,
  // the time of the others is free. From a bomb that can go off they run.
  const alone = c.team.enemiesLived && !c.enemyCount;
  if (alone && bomb.defuser !== me.id) {
    const helped = bomb.defuser !== null;
    // A bot gives its own defuse up only where the fastest straight run comes too late. The graph can be longer than the real way: it
    // counts a jump to a bomb that a CT reaches from below. On a long way round the straight run comes too late in time to turn back.
    const late = bomb.point && (helped ? defuseEnd(c, bomb, true) > bomb.explodeAt : left < least);
    if (late) return fleeGoal(c, bomb, left);
    if (helped) return freeGoal(c);
  }
  // In retakes there is no next round to save a gun for: the CTs play the retake while a defuse can end in time (brain.retake).
  if (!bomb.point && bomb.defuser === null && left < seconds + SEARCH_LEAST) return saveGoal(c, bomb);
  if (!brain.retake && bomb.defuser === null && (!bomb.point || flat(o, bomb.point) > SAVE_COMMITTED) && saves(c)) return saveGoal(c, bomb);
  // The ways to the bomb part behind the CT that gets the defuse (walk.js splitWay): it is chosen from far away too.
  const known = bomb.point ?? (bomb.site === null ? null : siteMid(brain.map.bombSites[bomb.site]));
  const first = known && defuserOf(c, known, left);
  if (!bomb.point) {
    // Not seen yet: to the site that the team knows, else to the one that the attack was at, else the nearest one that
    // nobody found empty.
    const open = (k) => !c.team.noBomb.has(k);
    const pick = bomb.site === null ? attackedSite(c, open) ?? nearestSite(brain, o, open) : open(bomb.site) ? bomb.site : -1;
    // To a floor inside the site: its middle can lie in a crate.
    const at = pick >= 0 ? siteSpot(c, pick) ?? siteMid(brain.map.bombSites[pick]) : null;
    return at ? { kind: 'goto', task: 'search', point: at } : { kind: 'hold', point: null };
  }
  const toBomb = flat(o, bomb.point);
  const mine = bomb.defuser === me.id;
  const near = mine || distance(o, bomb.point) <= DEFUSE_NEAR;
  // A guard stays while the defuse beside it can end in time: that defuse counts, not its own.
  const guards = ends !== null && !mine && toBomb < GUARD * 2;
  const tight = left < (brain.retake ? least : defuseNeeds(near ? 0 : toBomb * PATH_STRETCH, own.kit));
  // One CT gets the defuse. The others near the bomb guard its way.
  // One that comes by a way of its own (walk.js splitWay) ends that way first. A guard keeps the wide limit: its post can lie
  // GUARD_FAR from the bomb.
  const nearBy = GUARD * (c.team.ways.get(c.bot.id)?.apart && !s.guard ? 1 : 2);
  // Too late itself, a CT near the bomb still guards a teammate that can end a defuse. The kit of a person is not known.
  const covers = tight && !alone && toBomb < nearBy && c.mates.some((p) => p.id !== me.id && p.alive && left > defuseNeeds(flat(p.origin, bomb.point) * PATH_STRETCH, p.own?.kit ?? true));
  if (!mine && !alone && !(guards && ends <= bomb.explodeAt) && tight && !covers) return fleeGoal(c, bomb, left);
  if (first === me.id && bomb.defuser === null && !alone && waitsForCover(c, bomb, left - seconds)) return guardGoal(c, bomb);
  const other = bomb.defuser === null && ![null, me.id].includes(first);
  // With no T left all CTs run for the bomb. But one with no kit that may come too late does not take it from one with a kit: at the
  // bomb too it counts the turn to it.
  if (alone && other && !own.kit && c.mates.some((p) => p.id === first && p.own?.kit) && left < defuseNeeds(near ? 0 : toBomb * PATH_STRETCH, false) + (near ? DEFUSE_START : 0)) return freeGoal(c);
  const waits = other && !alone && toBomb < nearBy;
  if ((guards && toBomb < nearBy) || waits || covers) {
    return guardGoal(c, bomb);
  }
  // With no time for a fight and a new start, this defuse is the last one, when it can end in time.
  const last = near && left < seconds + DEFUSE_FIGHT && (mine ? ends <= bomb.explodeAt : left > seconds + Math.max(0, DEFUSE_START - (time - (s.useAt ?? time))));
  s.useAt = last && !mine ? s.useAt ?? time : null;
  return { kind: 'defuse', point: near ? null : over(bomb.point), near, last, ends: mine ? ends : Infinity, look: near ? toward(eyeOf(me), bomb.point) : null };
}

/** To the guard post of this CT, and the watch from there. */
function guardGoal(c, bomb) {
  const { me } = c;
  const { at, watch } = guardPost(c, bomb.point);
  const there = flat(at, me.origin) < 32;
  if (there && watch) return { kind: 'hold', task: 'guard', point: at, look: toward(eyeOf(me), eyeAt(watch)) };
  return { kind: 'hold', task: 'guard', point: at, look: there ? { yaw: me.yaw, pitch: 0 } : null, rest: true };
}

/**
 * True while the CT that gets the defuse waits near the bomb for a teammate at its guard post: a defuse with a T alive and nobody
 * to cover it ends with a dead defuser. `spare`: the seconds to the blast less those of the defuse. A person near the bomb
 * counts as cover.
 */
function waitsForCover({ me, mates, brain }, { point }, spare) {
  const way = flat(me.origin, point);
  if (way >= GUARD * 2 || spare < COVER_SPARE + (way * PATH_STRETCH) / RUN_SPEED) return false;
  const others = mates.filter((p) => p.alive && p.id !== me.id);
  return others.length > 0 && !others.some((p) => {
    const post = brain.bots.get(p.id)?.s?.guard?.at;
    return p.own ? post && flat(post, p.origin) < 48 : flat(p.origin, point) < GUARD * 2;
  });
}

/** The site where the team last knew the attack (plan.js rotate, lean), for a plant that nobody saw; null for none. */
function attackedSite(c, open) {
  const { plan } = c.team;
  const sites = [plan?.rotate?.site, ...[...(plan?.leans?.values() ?? [])].sort((a, b) => b.at - a.at).map((to) => to.site)];
  return sites.find((k) => k !== undefined && open(k)) ?? null;
}

/**
 * The CT of this brain that gets the defuse: the one that would end it first, by its way and its kit. One answer a
 * tick for the team. It stays until another CT would end the defuse DEFUSER_GAIN seconds sooner.
 */
function defuserOf(c, point, left) {
  const { team, brain, tick, mates } = c;
  const { nav } = brain;
  const key = pointKey(point);
  if (team.retake?.key !== key) team.retake = { key, by: null, last: team.retake?.last ?? null, tick: -1 };
  const r = team.retake;
  if (r.tick === tick) return r.by;
  const to = nearestNode(nav, over(point), 4, 96);
  const ways = to >= 0 ? distancesTo(nav, to) : null;
  let best = null;
  let bestAt = Infinity;
  for (const p of mates) {
    const s = p.alive && p.own ? brain.bots.get(p.id)?.s : null;
    // Only a CT that can start: not one in a fight, and not one that saves its gun or runs from the blast.
    if (!s || s.target || s.lastGoal === 'save' || s.lastGoal === 'escape') continue;
    const n = ways ? nearestNode(nav, p.origin, 3, 48) : -1;
    const way = n >= 0 ? ways[n] : flat(p.origin, point) * PATH_STRETCH;
    if (defuseNeeds(brain.retake ? flat(p.origin, point) : way, p.own.kit) > left) continue;
    const at = way / RUN_SPEED + (p.own.kit ? DEFUSE_TIME.kit : DEFUSE_TIME.bare) - (p.id === r.by ? DEFUSER_GAIN : 0);
    if (at < bestAt) [best, bestAt] = [p.id, at];
  }
  r.tick = tick;
  r.last = best ?? r.last;
  return (r.by = best);
}

/**
 * The time at which the defuse that runs now ends, or null with none. The team counts from its start. A person's kit
 * is not known: the count then takes the short defuse, or the long one with `sure`.
 */
function defuseEnd({ team, time, mates }, { defuser }, sure = false) {
  if (defuser === null) return (team.defuse = null);
  if (team.defuse?.by !== defuser) team.defuse = { by: defuser, since: time };
  const kit = mates.find((m) => m.id === defuser)?.own?.kit ?? !sure;
  return team.defuse.since + (kit ? DEFUSE_TIME.kit : DEFUSE_TIME.bare);
}

/**
 * True when the CTs give the retake up: a call of the team for the players alive now, drawn once for each count
 * (the recorded teams decide by the count: docs/measures/2026-11-12-night.md).
 */
function saves(c) {
  const { team } = c;
  const lead = c.enemyCount - c.mateCount;
  if (lead < 0 || !c.enemyCount) return false;
  const key = `${c.mateCount}v${c.enemyCount}`;
  if (!team.saves.has(key)) team.saves.set(key, (team.random ?? c.random)() < SAVE[Math.min(lead, SAVE.length - 1)]);
  return team.saves.get(key);
}

/**
 * A CT that keeps its gun for the next round: it hides out of the blast (savePlace), and steps about there. It looks at the
 * bomb with a clear line to it, else where an enemy comes into sight (watch.js restLook), never at the bomb through a wall.
 */
function saveGoal(c, bomb) {
  const { me, s, brain } = c;
  const from = bomb.point ?? (bomb.site !== null ? siteMid(brain.map.bombSites[bomb.site]) : null);
  const key = from ? pointKey(from) : 'none';
  if (s.saveAt?.key !== key) {
    const at = savePlace(c, from);
    s.saveAt = { key, at, spots: spotsAbout(brain, at), there: false };
  }
  const place = s.saveAt;
  if (flat(me.origin, place.at) < 40) place.there = true;
  if (!place.there) return { kind: 'goto', task: 'save', point: place.at };
  const sees = from && brain.ports.traceLine(eyeOf(me), eyeAt(from)) >= 1;
  return steppingHold(c, 'save', place.at, place.spots, sees ? toward(eyeOf(me), eyeAt(from)) : null);
}

/**
 * The place to hide from the blast at `from`: near, on open floor (no doorway, no ledge) and with few long lines to it.
 * The own place with no better one.
 */
function savePlace(c, from) {
  const { me, brain } = c;
  const { nav, ports } = brain;
  const o = me.origin;
  let at = null;
  let best = Infinity;
  const step = Math.max(1, Math.floor(nav.count / FLEE_TRIES));
  for (let i = 0; i < nav.count; i += step) {
    if (nav.offsets[i + 1] - nav.offsets[i] < SAVE_EDGES) continue;
    const p = nodePoint(nav, i);
    const way = flat(p, o);
    if (way >= best || way > SAVE_REACH || (from && flat(p, from) < FLEE_DISTANCE)) continue;
    let cost = way;
    const eye = eyeAt(p);
    for (let r = 0; r < SAVE_RAYS && cost < best; r++) {
      const a = (r / SAVE_RAYS) * PI * 2;
      if (ports.traceLine(eye, [eye[0] + cos(a) * SAVE_LINE, eye[1] + sin(a) * SAVE_LINE, eye[2]]) >= 1) cost += SAVE_OPEN;
    }
    if (cost < best && reaches(nav, o, p)) [at, best] = [p, cost];
  }
  if (at) return at;
  return from && flat(o, from) < FLEE_DISTANCE ? fleeSpot(c, { point: from }) : [...o];
}

/** Whether this T is one of the STOPPERS bots with the shortest way to the bomb. */
function stopsDefuse({ me, mates, brain }, point) {
  // A bot on its recorded route does not go.
  let left = mates.filter((p) => {
    const bot = brain.bots.get(p.id);
    return p.id === me.id || (bot && !onRoute({ bot, s: bot.s, frame: brain.now }));
  });
  for (let i = 0; i < STOPPERS; i++) {
    const next = nearestMate(brain.nav, left, point);
    if (!next || next.id === me.id) return true;
    left = left.filter((p) => p !== next);
  }
  return false;
}

/** A T after the plant: to a CT that defuses, away from the blast at the end, else a post that sees the bomb. */
function afterPlant(c, bomb) {
  const { me, s, time } = c;
  const o = me.origin;
  const left = (bomb.explodeAt ?? Infinity) - time;
  const toBomb = flat(o, bomb.point);
  // Check a defuse that this bot heard, even if the CT could have stopped it. The Ts further away hold their posts.
  if (bomb.defuseHeard && stopsDefuse(c, bomb.point)) return { kind: 'goto', task: 'stop-defuse', point: over(bomb.point) };
  // Once on the run from this bomb, a T stays on it: out of the range it took a post again and walked back in.
  if (left < T_LEAVES && (toBomb < T_LEAVES_RANGE || s.flee?.key === pointKey(bomb.point))) return { kind: 'goto', task: 'escape', point: fleeSpot(c, bomb) };
  // No CT is left to defuse it: the round is the Ts'.
  if (c.team.enemiesLived && !c.enemyCount) return freeGoal(c);
  // The team gives each T its post (angles.js planPosts), one in a tick. Until then the T waits where it stands.
  const { post } = s;
  if (!post) return { kind: 'hold', task: 'post', point: null };
  const { spot } = post;
  let point = spot;
  if (flat(spot, o) < 200 && post.spots.length) {
    const taken = [...c.team.takenBy('post', me.id), ...c.team.takenBy('shift', me.id)];
    const free = (p) => taken.every((q) => flat(p, q) >= 180);
    const stand = restless(c, spot, post.spots.filter(free));
    if (stand.at !== spot && (!post.spots.includes(stand.at) || !free(stand.at))) {
      stand.at = spot;
      stand.until = null;
    }
    point = stand.at;
  }
  c.team.take('shift', me.id, point);
  // A gate that this floor does not see is free for a teammate.
  c.team.take('angles', me.id, post.claims.get(point) ?? post.own);
  const close = flat(spot, o) < 200;
  return { kind: 'hold', task: 'post', point, look: close ? toward(eyeOf(me), eyeAt(viewNow(c, post))) : null, walk: close && point !== spot };
}

/**
 * A CT that leaves a bomb: {run} once its time is only enough for the way out of the blast. Then it runs, also with an enemy in
 * sight (brain.js), and it does not turn back into the fight.
 */
function fleeGoal(c, bomb, left) {
  const point = fleeSpot(c, bomb);
  const { me, s, brain } = c;
  if (flat(me.origin, bomb.point) >= FLEE_DISTANCE) s.flee.run = false;
  else if (!s.flee.run) {
    const n = nearestNode(brain.nav, me.origin, 3, 48);
    const end = nearestNode(brain.nav, point, 2, 48);
    const way = n >= 0 && end >= 0 ? distancesTo(brain.nav, end)[n] : Infinity;
    s.flee.run = left < (way < Infinity ? way : flat(me.origin, point) * PATH_STRETCH) / RUN_SPEED + FLEE_SPARE;
  }
  return { kind: 'goto', task: 'escape', point, run: s.flee.run };
}

/** The floor out of the blast with the shortest way to it, or the one furthest from the bomb where the map has none; chosen once a bomb. */
function fleeSpot(c, bomb) {
  const { me, s, brain } = c;
  const key = pointKey(bomb.point);
  if (s.flee?.key === key) return s.flee.at;
  const { nav } = brain;
  const o = me.origin;
  let best = null;
  let bestD = Infinity;
  let far = null;
  let farD = flat(o, bomb.point);
  const step = Math.max(1, Math.floor(nav.count / FLEE_TRIES));
  const from = nearestNode(nav, o, 3, 48);
  const ways = from >= 0 ? distancesFrom(nav, from) : null;
  for (let i = 0; i < nav.count; i += step) {
    const p = nodePoint(nav, i);
    const d = ways ? ways[i] : reaches(nav, o, p) ? flat(p, o) : Infinity;
    if (d === Infinity) continue;
    const gap = flat(p, bomb.point);
    if (gap > farD) [far, farD] = [p, gap];
    if (gap >= FLEE_DISTANCE && d < bestD) [best, bestD] = [p, d];
  }
  const away = flat(o, bomb.point) || 1;
  const at = best ?? far ?? [o[0] + ((o[0] - bomb.point[0]) / away) * FLEE_DISTANCE, o[1] + ((o[1] - bomb.point[1]) / away) * FLEE_DISTANCE, o[2]];
  s.flee = { key, at };
  return at;
}

/**
 * The post of a CT that guards a defuse: {at, watch}. A floor GUARD_NEAR to GUARD_FAR units from the bomb with a line
 * to it, with cover from where the Ts come from (`watch`: a fresh call or a way in, another one for each guard), away
 * from the other guards. Chosen again every GUARD_EVERY seconds.
 */
function guardPost(c, bomb) {
  const { me, bot, s, time, team, brain } = c;
  const { nav, ports } = brain;
  const o = me.origin;
  const key = pointKey(bomb);
  if (s.guard?.key === key && time < s.guard.until) return s.guard;
  // A guard watches a call or a way in that no other guard watches.
  const site = nearestSite(brain, bomb);
  const views = [...team.enemiesSeen(time, GUARD_CALL).map((g) => g.point), ...(site >= 0 ? siteInfo(brain, site).entries : [])];
  const watched = team.takenBy('guarded', bot.id);
  const free = views.filter((p) => watched.every((q) => flat(p, q) > GUARD_VIEWS));
  const open = free.length ? free : views;
  let watch = open[0] ?? null;
  const taken = team.takenBy('guard', bot.id);
  const plant = [bomb[0], bomb[1], bomb[2] + 8];
  const near = [];
  for (let i = 0; i < nav.count; i++) {
    const d = hypot(nav.xyz[i * 3] - bomb[0], nav.xyz[i * 3 + 1] - bomb[1]);
    if (d >= GUARD_NEAR && d <= GUARD_FAR && abs(nav.xyz[i * 3 + 2] - bomb[2]) < 160) near.push(i);
  }
  let at = null;
  let best = -Infinity;
  const step = Math.max(1, Math.floor(near.length / GUARD_TRIES));
  for (let k = 0; k < near.length; k += step) {
    const n = nodePoint(nav, near[k]);
    if (taken.some((t) => flat(t, n) < 180) || !reaches(nav, o, n) || ports.traceLine(eyeAt(n), plant) < 1) continue;
    const kept = s.guard?.key === key && flat(s.guard.at, n) < 1 ? 0.5 : 0;
    const seen = open.find((p) => ports.traceLine(eyeAt(n), eyeAt(p)) >= 1);
    const view = seen ?? open[0] ?? null;
    const score = kept - flat(n, o) / 300 + (view ? shelter(ports, n, view) : 0) + (seen ? GUARD_SEES : 0);
    if (score > best) [at, watch, best] = [n, view, score];
  }
  at ??= guardSpot(brain, o, bomb);
  team.take('guard', bot.id, at);
  team.take('guarded', bot.id, watch);
  s.guard = { key, at, watch, until: time + GUARD_EVERY };
  return s.guard;
}

/** A place of the graph inside a site, one per bot and round, so the team spreads over it. */
export function siteSpot(c, k) {
  const { me, s, brain, frame, random } = c;
  const { nav, map } = brain;
  const site = map.bombSites[k];
  if (!site) return null;
  const key = k * 1000 + frame.round.number;
  if (s.siteSpot?.key === key) return s.siteSpot.at;
  const inside = [];
  for (let i = 0; i < nav.count; i++) {
    const x = nav.xyz[i * 3];
    const y = nav.xyz[i * 3 + 1];
    const z = nav.xyz[i * 3 + 2];
    if (x > site.mins[0] && x < site.maxs[0] && y > site.mins[1] && y < site.maxs[1] && z > site.mins[2] - 36 && z < site.maxs[2] + 72) inside.push(i);
  }
  // One the graph reaches from the bot: a box top in a site can be a floor with no way up to it.
  let at = inside.length ? null : siteMid(site);
  for (let tries = 0; tries < 8 && inside.length && !at; tries++) {
    const pick = nodePoint(nav, inside.splice(Math.floor(random() * inside.length), 1)[0]);
    if (reaches(nav, me.origin, pick)) at = pick;
  }
  s.siteSpot = { key, at };
  return at;
}

/**
 * The freshest enemy that the bot knows of and does not see: {point, at, kind}, or null. `calls: false` leaves the
 * calls of the team out: the bot has not taken in yet what its team said (deathToAnswer).
 */
function contactOf(c, calls = true) {
  const { me, s, time, team } = c;
  let best = null;
  const n = s.noise;
  if (n?.attends && time >= n.reactAt && time - n.at < CONTACT_SECONDS) best = { point: n.point, at: n.at, kind: 'noise' };
  // In sight now it is a fight, no task.
  if (time - s.seenAt < IN_SIGHT) return null;
  if (s.lastSeen && time - s.seenAt < CONTACT_SECONDS && (!best || s.seenAt >= best.at)) best = { point: s.lastSeen, at: s.seenAt, kind: 'seen' };
  if (!best && calls) {
    for (const g of team.enemiesSeen(time, CALL_SECONDS)) {
      if (flat(g.point, me.origin) < CALL_RANGE) {
        best = { point: g.point, at: g.time, kind: 'call' };
        break;
      }
    }
  }
  return best;
}

/**
 * The teammates that go for the trade of a death, the nearest to it first: living bots of this brain within
 * TRADE_REACH of the place of death, not the bomb carrier, not hurt, not on a route, and not in a fight of their own. Chosen once,
 * at the death: a choice made again each tick would change as the bots move.
 */
export function tradersOf(brain, side, death) {
  if (!death.point) return [];
  const carrier = side === 'T' ? carrierOf(brain) : null;
  const near = [];
  for (const p of teamPlayers(brain, side)) {
    if (!p.alive || !p.own || p.id === death.victim || p.id === carrier || p.health < HURT) continue;
    const bot = brain.bots.get(p.id);
    const s = bot?.s;
    // A bot on the route of its player keeps the route.
    if (!s || onRoute({ bot, s, frame: brain.now }) || (s.target && death.time - s.seenAt < IN_SIGHT)) continue;
    const d = flat(p.origin, death.at);
    if (d <= TRADE_REACH[side]) near.push([d, p.id]);
  }
  // A partner gets first choice when the difference is less than a second of travel.
  const cost = ([d, id]) => d - (brain.teams[side].plan?.roles?.get(id)?.partner === death.victim ? RUN_SPEED : 0);
  near.sort((a, b) => cost(a) - cost(b) || a[1] - b[1]);
  return near.slice(0, TRADERS[side]).map((x) => x[1]);
}

/**
 * The death of a teammate that this bot answers now, or null. A bot learns of a death at once, and answers it
 * after its reaction time: once for each death, within DEATH_REACH of it, while the killer lives. From the moment
 * that it learns of the death the bot is on its guard, and it finds its way again (walk.js dangerOf). Each death
 * has its own reaction (`s.deaths`), so a second death does not take away the answer to the first. `task` is the
 * task that runs.
 */
function deathToAnswer(c, task) {
  const { me, s, skill, team, time, random } = c;
  for (; s.deathsSeen < team.fallen.length; s.deathsSeen++) {
    const death = team.fallen[s.deathsSeen];
    if (time - death.time > DEATH_FRESH || flat(me.origin, death.at) > DEATH_REACH) continue;
    s.alertAt = time;
    s.pathAt = -Infinity;
    // A grenade or a fall leaves no enemy to look for.
    if (death.killer !== null) s.deaths.push({ death, reactAt: time + skill.reaction * random(0.8, 1.25) });
  }
  const due = s.deaths.filter((d) => time >= d.reactAt);
  if (!due.length) return null;
  s.deaths = s.deaths.filter((d) => time < d.reactAt);
  // The bot fights an enemy that it sees: nothing to answer.
  if (time - s.seenAt < IN_SIGHT) return null;
  const open = due.map((d) => d.death).filter((d) => !d.avenged);
  const mine = open.find((d) => d.traders?.includes(me.id));
  // A trade that runs goes on: the bot does not leave it to watch the place of another death.
  return mine ?? (task?.kind === 'trade' ? null : open.pop() ?? null);
}

/**
 * The task that answers the death of a teammate. A hurt bot takes cover from the killer's place. A trader goes for
 * that place when the graph has a way to it. Every other bot turns to it and watches: a CT with a post from its post.
 * With no call of the killer the team knows only where the teammate died: the bots watch the way to that place.
 */
function deathTask(c, death) {
  const { me, team, time, random } = c;
  const point = death.point ? team.where(death, time) : death.at;
  if (me.health < HURT) {
    const spot = coverFrom(c, point);
    if (spot) return { kind: 'cover', point: spot, watch: point, until: time + random(3, 8) };
  }
  // A trader with no way to the killer's place watches for it, as the others do.
  if (death.traders?.includes(me.id) && reaches(c.brain.nav, me.origin, point)) return { kind: 'trade', point, watch: point, until: time + random(TRADE_SECONDS[0], TRADE_SECONDS[1]) };
  return { kind: 'ambush', point: null, anchor: Boolean(c.post?.point), watch: point, until: time + random(DEATH_WATCH[0], DEATH_WATCH[1]) };
}

/** A floor near the bot that the enemy at `threat` does not see, nearer to the bot than to the enemy; or null. */
function coverFrom(c, threat) {
  const { me, brain } = c;
  const { nav, ports } = brain;
  const o = me.origin;
  const from = eyeAt(threat);
  const near = [];
  for (let i = 0; i < nav.count; i++) {
    const dx = nav.xyz[i * 3] - o[0];
    const dy = nav.xyz[i * 3 + 1] - o[1];
    const d = dx * dx + dy * dy;
    if (d >= COVER_NEAR * COVER_NEAR && d <= COVER_REACH * COVER_REACH && abs(nav.xyz[i * 3 + 2] - o[2]) < 96) near.push([d, i]);
  }
  near.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const step = Math.max(1, Math.floor(near.length / COVER_TRIES));
  for (let k = 0; k < near.length; k += step) {
    const p = nodePoint(nav, near[k][1]);
    if (flat(p, threat) < Math.sqrt(near[k][0])) continue;
    if (ports.traceLine(from, eyeAt(p)) >= 1) continue;
    if (reaches(nav, o, p)) return p;
  }
  return null;
}

function chooseTask(c, contact) {
  const { me, s, skill, time, random, brain } = c;
  const o = me.origin;
  const courage = will(skill);
  const friends = c.mateCount - 1;
  const outnumbered = friends < c.enemyCount - 1;
  if (me.health < HURT || (outnumbered && random() > courage)) {
    const spot = coverFrom(c, contact.point);
    if (spot) return { kind: 'cover', point: spot, watch: contact.point, until: time + random(3, 8) };
  }
  // A defender with a post holds it: the enemy comes to the site, and a lone run at it gives the site away. The
  // call of the contact is the team's (plan.js rotates on it).
  if (c.post?.point) return { kind: 'ambush', point: null, anchor: true, watch: contact.point, until: time + random(3, 6) };
  // A rush does not stop for a contact: it goes on into the site, and fights what it sees on its way.
  if (rushes(c)) return { kind: 'pass', point: null, until: time + random(1, 2) };
  // A call from afar is somebody else's fight as often as not.
  if (contact.kind === 'call' && random() > 0.5) return { kind: 'pass', point: null, until: time + random(2, 5) };
  if (random() < AMBUSH) return { kind: 'ambush', point: null, watch: contact.point, until: time + random(3, 3 + 9 * (1 - courage)) };
  // A place with no way to it: the bot waits for the enemy to come.
  if (!reaches(brain.nav, o, contact.point)) return { kind: 'ambush', point: null, watch: contact.point, until: time + random(3, 8) };
  // Two of a team go for one enemy. The others watch where it comes from.
  if (huntersOf(c, contact.point) >= HUNTERS) return { kind: 'ambush', point: null, watch: contact.point, until: time + random(3, 8) };
  return { kind: 'hunt', point: [...contact.point], watch: contact.point, walk: flat(contact.point, o) < SNEAK || friends <= 1, until: time + random(8, 14) };
}

/** True for a T while the rush of its team runs (plan.js, rush.js). */
const rushes = ({ me, s, team, time }) => me.team === 'T' && Boolean(team.plan?.rush) && team.bomb?.state !== 'planted' && s.liveAt !== undefined && time - s.liveAt < RUSH_SECONDS;

/** So many teammates hunt an enemy near `point`. One that goes for a gun first hunts nobody. */
export function huntersOf({ me, brain, time }, point) {
  let n = 0;
  for (const [id, bot] of brain.bots) {
    const { task, loot } = bot.s ?? {};
    if (id === me.id || bot.side !== brain.bots.get(me.id).side || loot || task?.kind !== 'hunt' || time >= task.until) continue;
    if (teamPlayers(brain, bot.side).some((p) => p.id === id && p.alive) && distance(task.point, point) < SAME_CONTACT) n++;
  }
  return n;
}

/**
 * A contact (an enemy seen, heard or called) starts a task that holds until it ends: hunt it, wait for it at an
 * angle, or fall back to cover. The death of a teammate starts one over the task that runs: the trade, or a watch
 * of the killer's place. A goal, or null when no contact asks for anything.
 */
function contactTask(c) {
  const { me, s, team, time } = c;
  const o = me.origin;
  let task = s.task;
  if ((task?.kind === 'hunt' || task?.kind === 'trade') && flat(task.point, o) < NEAR_POINT) {
    // Nobody there: this contact is spent.
    s.lastSeen = null;
    s.noise = null;
    task = null;
  }
  if (task && time >= task.until) task = null;
  // The killer died: its death asks for nothing more.
  if (task?.death && team.fallen[task.death - 1]?.avenged) task = null;
  // The death of a teammate stands over the task that runs: a bot does not finish its wait first.
  const death = deathToAnswer(c, task);
  if (death) task = { ...deathTask(c, death), death: death.id };
  if (!task) {
    // Until the bot has taken the death in (its reaction time), the call of the killer starts no task either.
    const contact = contactOf(c, !s.deaths.length);
    if (contact) task = chooseTask(c, contact);
  }
  s.task = task ?? null;
  if (!task || task.kind === 'pass') return null;
  const eye = eyeOf(me);
  const aim = approachPoint(c, eye, task.watch);
  const look = aim ? toward(eye, aim) : null;
  // A player that waits for an enemy does not stand on one floor: it steps between the floors about its place,
  // with its view where the enemy comes into sight. With the enemy about to come, it plants its feet.
  const sign = Math.max(s.seenAt, s.noise?.at ?? -Infinity);
  // A hit by a shooter that it does not see gives a side, not a place: no reason to stand in that shooter's line.
  // An enemy on another floor comes by a long way, unless the bot sees its place.
  const near = flat(task.watch, o) < THREAT_NEAR && (abs(task.watch[2] - o[2]) < THREAT_RISE || c.brain.ports.traceLine(eye, eyeAt(task.watch)) >= 1);
  const steady = time - sign < THREAT_FRESH && near && !(s.noise?.kind === 'hit' && s.noise.at === sign);
  if (task.kind === 'ambush') {
    // An anchor waits at its post of this moment: a rotation moves it while it watches.
    const post = task.anchor ? c.post?.point ?? null : null;
    if (post) return steppingHold(c, 'ambush', post, c.post.camp ? c.post.spots : postSpots(c.brain, c.post.site, post), look, { steady });
    // With no post: about the place where the contact found it.
    task.at ??= [...o];
    task.spots ??= spotsAbout(c.brain, task.at);
    if (flat(task.at, o) < 240) return steppingHold(c, 'ambush', task.at, task.spots, look, { steady });
    return { kind: 'hold', task: 'ambush', point: null, look };
  }
  if (task.kind === 'cover') {
    // About its cover: the floors that the enemy's place does not see.
    if (task.spots === undefined) {
      const { ports } = c.brain;
      const from = eyeAt(task.watch);
      task.spots = spotsAbout(c.brain, task.point, (p) => ports.traceLine(from, eyeAt(p)) < 1);
    }
    if (flat(task.point, o) < 200 && task.spots.length) return steppingHold(c, 'cover', task.point, task.spots, look, { steady });
    return { kind: 'hold', task: 'cover', point: task.point, look: flat(task.point, o) < 32 ? look : null };
  }
  if (task.kind === 'trade') {
    // With a line to the killer's place the bot has its angle on it, and holds it. Else it runs for the place.
    if (c.brain.ports.traceLine(eye, eyeAt(task.watch)) >= 1) return { kind: 'hold', task: 'trade', point: null, look };
    return { kind: 'goto', task: 'trade', point: task.point, look: look && flat(aim, o) > 96 ? look : null };
  }
  return { kind: 'goto', task: 'hunt', point: task.point, look: look && flat(aim, o) > 96 ? look : null, walk: task.walk };
}

/** The nearest places that nobody of the team has checked lately, the nearest more often: a floor in one, or null. */
function placeToCheck(c) {
  const { me, team, time, random, brain } = c;
  const { nav, map } = brain;
  const { regions } = placesOf(nav, map);
  const here = placeAt(nav, map, me.origin);
  const o = me.origin;
  const open = regions.filter((r) => r.id !== here && !team.isClear(r.id, time)).map((r) => ({ id: r.id, at: r.center, d: flat(r.center, o) })).sort((a, b) => a.d - b.d || a.id - b.id);
  for (let t = 0; t < SEEK_TRIES && open.length; t++) {
    const pick = open.splice(Math.floor(random() ** 2 * Math.min(open.length, 6)), 1)[0];
    const n = nearestNode(nav, pick.at, 8, 200);
    if (n < 0) continue;
    const p = nodePoint(nav, n);
    if (reaches(nav, o, p)) return p;
  }
  return null;
}

/**
 * A bot with nothing to do does not stand for the rest of the round: after a wait it goes to a place of the map that
 * its team has not checked (the official bot's hunt). The Ts must make something happen, the last of a side and the
 * brave ones too; a CT is content to hold while the clock runs for it. A goal, or null.
 */
function seek(c) {
  const { me, s, skill, time, random } = c;
  const o = me.origin;
  if (s.seek && (time >= s.seek.until || flat(s.seek.point, o) < SEEK_NEAR)) s.seek = null;
  if (s.seek) return { kind: 'goto', task: 'seek', point: s.seek.point };
  const friends = c.mateCount - 1;
  if (!c.enemyCount || !(me.team === 'T' || friends === 0 || will(skill) > 0.6)) return null;
  const w = s.waiting;
  if (!w || flat(w.at, o) > STILL_RANGE) {
    s.waiting = { at: [...o], until: time + random(WAIT_MIN, WAIT_MAX) };
    return null;
  }
  if (time < w.until) return null;
  s.waiting = null;
  const point = placeToCheck(c);
  if (!point) return null;
  s.seek = { point, until: time + SEEK_SECONDS };
  return { kind: 'goto', task: 'seek', point };
}

/** What a give-up forgets: every choice that would bring the same goal back. */
export function forgetGoal(c, goal = null) {
  const { s, team, bot, me } = c;
  if (goal?.task === 'route') routeGaveUp(c);
  // A place of the formation that the bot did not get to: it takes the place of the nearest teammate elsewhere.
  const spots = team.plan?.spots;
  const spot = goal?.task === 'stage' ? spots?.get(bot.id) : null;
  if (spot) {
    let next = null;
    for (const p of new Set(spots.values())) if (flat(p, spot) > NEAR_ENOUGH && (!next || flat(p, me.origin) < flat(next, me.origin))) next = p;
    if (next) spots.set(bot.id, next);
    else spots.delete(bot.id);
    s.eta = undefined;
  }
  s.lastSeen = null;
  s.siteSpot = null;
  s.shifts = null;
  s.task = null;
  s.seek = null;
  s.flee = null;
  if (goal?.task === 'post') leavePost(c);
  // The way to a corner about a dropped bomb, also in the ambush of a CT that holds it.
  if (s.camp && (goal?.task === 'camp' || goal?.task === 'ambush') && goal.point && flat(goal.point, s.camp.point) < CORNER_ABOUT) leaveCorner(c);
  releasePost(c);
}

function releasePost({ s, team, bot }) {
  if (s.post) s.shifts?.delete(pointKey(s.post.spot));
  s.post = null;
  team.take('post', bot.id, null);
  team.take('shift', bot.id, null);
  team.take('watch', bot.id, null);
  team.take('angles', bot.id, null);
}
