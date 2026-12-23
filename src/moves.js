// How a player of CS 1.6 moves, past the plain walk: the jump on a run and the chain of bunny hops with its air
// strafe, and the side steps of a fight with the stop before the shots. The numbers of the game come from its
// movement code (pm_shared: air accelerate 10, the wish speed in the air capped at 30, the 1.2 speed limit of a
// jump); the habits come from the bot's profile.

import { PI, RAD, abs, atan2, clamp, cos, hypot, sin, turn } from './geometry.js';
import { WALK } from './nav.js';
import { isSniper, maxSpeedOf, stillSpeedOf } from './weapons.js';

// A jump on a run needs this much straight floor ahead; a hop after it needs this much more.
const JUMP_STRAIGHT = 220;
const HOP_STRAIGHT = 420;
// The floors of the run must be open ones: this many ways out of each (a floor by a wall or an edge has fewer).
const OPEN_WAYS = 7;
// The floors of the way that the straight run looks at, and how far off its line a floor still counts (degrees).
const LOOK_FLOORS = 20;
const ON_LINE = 10;
// A jump starts only while the run is this near the line of the way (degrees); a chain of hops only while the view
// is this near it too.
const ON_WAY = 10;
const ON_VIEW = 6;
// The box of the bot must pass this far along the way, and a little to each side of it.
const CLEAR_AHEAD = 220;
const CLEAR_SIDE = 20;
// In the air the view swings this far to each side of the way (degrees), over about this long (s): the velocity
// follows the view and grows.
const SWING = 8;
const AIR_SECONDS = 0.6;
// Over this part of the weapon's speed the air strafe lets go: the game cuts a jump over 1.2.
const AIR_FULL = 1.12;
// A hop starts only from a run this fast, as a part of the weapon's speed.
const RUN_FAST = 0.9;
// How a bot keeps to its profile's jumps a minute: each jump that it owes multiplies the chance of a start by
// HOP_EAGER more, between HOP_LAZY (ahead of its count) and HOP_KEEN times. The profile counts the real jumps of
// a player (about 3 a minute), and a bot can jump on a part of its way only: so a bot behind its count jumps at
// almost the first place that allows it.
const HOP_EAGER = 10;
const HOP_LAZY = 0.3;
const HOP_KEEN = 40;
// `hopChain` is the part of a player's flat jumps that follow another in a chain, over all its jumps. A bot can
// chain only where the floor and its view allow it: with a chance of 0.5 there, 8.5% of its flat jumps were in a
// chain (docs/measures/2026-11-13-feet.md). So the chance at such a place is the player's part times this.
const CHAIN_GAIN = 5.9;
const CHAIN_MOST = 0.95;
// The landing of a hop: the key comes this many ticks late at most (a perfect hop every time is no hand).
const LATE_TICKS = 2;
// A stand in a fight: over this speed the keys push against the run; under it the friction ends it.
const COUNTER_OVER = 40;
// A bot that waits jumps only from a stand (units a second), this long after the last sign of an enemy (s), with
// this much room over its head (a jump rises 45 units).
const IDLE_STILL = 20;
const IDLE_CALM = 5;
const JUMP_ROOM = 48;
// The tap of the duck lifts the feet this far (units) for about this long (s): 18 units fall in 0.21 s.
const TAP_LIFT = 18;
const TAP_AIR = 0.25;
// No tap this long after the last sign of an enemy (s).
const TAP_CALM = 3;
// How a bot keeps to its profile's taps a minute: as the hop keeps to its jumps (HOP_EAGER).
const TAP_EAGER = 3;
const TAP_LAZY = 0.3;
const TAP_KEEN = 12;
// A roll of the wheel: after each tap one more follows with this chance, up to TAP_ROLL taps. In the demos a tap
// has one more within 0.8 s in 34% of the cases (docs/measures/2026-11-13-feet.md).
const TAP_MORE = 0.34;
const TAP_ROLL = 5;
// A step of a fight keeps its side for this many seconds of steps, then takes the other: a draw about the
// profile's `strafeBeat` (the seconds of side steps for each change of the side; the middle player has 0.9). The
// factor BEAT_GAIN makes the arena's count of a default bot come out at its `strafeBeat`.
const BEAT_SPREAD = [0.7, 1.3];
const BEAT_GAIN = 0.9;
// A side is free when the box of the bot passes this far to it (units), a floor lies within DROP under the end,
// and the eye there still sees the enemy. The bot asks again each STEP_CHECK seconds.
const STEP_ROOM = 40;
const DROP = 36;
const STEP_CHECK = 0.1;
// The cover of a reload or of a hit: a place this far off (units), by this turn from the line to the threat
// (degrees: to a side, back to a side, straight back), and the bot is there within COVER_THERE units.
const COVER_REACH = [64, 128, 192];
const COVER_TURNS = [90, -90, 135, -135, 180];
const COVER_THERE = 12;
// A side step into a known angle: its lengths (units), from this near to this far from the place, its end, the time that
// the turn of the run takes on top of the way, and the wait for the next one (s).
const ANGLE_REACH = [40, 72];
const ANGLE_NEAR = 150;
const ANGLE_FAR = 1500;
const ANGLE_THERE = 10;
const ANGLE_SECONDS = 0.15;
const ANGLE_AGAIN = 1.5;
// With no cover a reload goes to a side and back: the part of the back key.
const BACK_KEY = 0.6;
// The stop before a shot: the keys against the run take off about STOP_RATE units a second each second, and the
// friction ends the last COUNTER_OVER units a second in STOP_REST seconds (pm_shared: accelerate 5, friction 4,
// stop speed 100). A step ends this long before the gun can fire again.
const STOP_RATE = 1700;
const STOP_REST = 0.13;

/**
 * The straight level run that the way gives from the bot along `run` (degrees), in units: the distance to the
 * furthest of the next floors that lies on that line, on the bot's level, with the bot's box free all the way to
 * it; with `open`, over open floors only (a chain of hops swings to each side). A way on the grid goes in steps to each side of its line, so a floor off the line is passed
 * over, not an end.
 */
export function straightAhead(c, path, from, run, open = true) {
  if (!path) return 0;
  const { me, brain } = c;
  const { nav, ports } = brain;
  const o = me.origin;
  let far = 0;
  for (let i = from; i < Math.min(path.length, from + LOOK_FLOORS); i++) {
    const n = path[i];
    if (n.kind !== WALK || abs(n.point[2] - o[2]) > 18) break;
    if (open && nav.offsets[n.node + 1] - nav.offsets[n.node] < OPEN_WAYS) break;
    const dx = n.point[0] - o[0];
    const dy = n.point[1] - o[1];
    const d = hypot(dx, dy);
    if (d <= far || d < 48 || abs(turn((atan2(dy, dx) * 180) / PI - run)) > ON_LINE) continue;
    if (ports.traceHull(o, [n.point[0], n.point[1], o[2]], false) >= 1) far = d;
  }
  return far;
}

/** True when the bot's box passes CLEAR_AHEAD units along `run` (degrees), on its line and beside it. */
function corridor(c, run) {
  const { me, brain } = c;
  const o = me.origin;
  const dx = cos(run * RAD);
  const dy = sin(run * RAD);
  for (const side of [0, CLEAR_SIDE, -CLEAR_SIDE]) {
    const from = [o[0] - dy * side, o[1] + dx * side, o[2]];
    if (brain.ports.traceHull(from, [from[0] + dx * CLEAR_AHEAD, from[1] + dy * CLEAR_AHEAD, from[2]], false) < 1) return false;
  }
  return true;
}

/**
 * A jump on a calm run, and the bunny hops after it: in the air the forward key is up, a strafe key is down and the
 * view turns to that side, so the speed grows as a player's does; on the landing the jump comes again, and the view
 * swings back across the way. True while the hop holds the keys of this tick.
 *
 * A jump is a habit, not a gain: the game slows the run for 1.3 s after the last landing. So a bot in a hurry
 * (`c.hurry`) never hops.
 */
export function hop(c, cmd, path, target, run, distance, kind) {
  const { me, own, s, skill, random, dt } = c;
  const speed = hypot(me.velocity[0], me.velocity[1]);
  const top = maxSpeedOf(cmd.weapon ?? me.weapon);
  let h = s.hop;
  if (!h) {
    if (c.hurry || !me.onGround || me.onLadder || me.ducked || own.stamina > 0 || kind !== WALK || speed < top * RUN_FAST) return false;
    // The run must already go along the way: a jump out of a bend flies on along the old line, into the wall.
    if (abs(turn(run - (atan2(me.velocity[1], me.velocity[0]) * 180) / PI)) > ON_WAY) return false;
    // The profile counts a player's jumps over all its time, and a bot can hop on a part of its time only. So it
    // jumps the more readily the further its count of the round lies behind the profile's.
    // In free time nothing keeps the count: a run that can hop, hops.
    const owed = (skill.jumpRate * (c.time - (s.liveAt ?? c.time))) / 60 - (s.jumps ?? 0);
    if (!c.free && random() >= (skill.jumpRate / 60) * clamp(1 + owed * HOP_EAGER, HOP_LAZY, HOP_KEEN) * dt) return false;
    // One jump needs a free corridor; the floors by a wall will do.
    if (straightAhead(c, path, s.pathIndex, run, false) < JUMP_STRAIGHT || !corridor(c, run)) return false;
    // How many hops follow the first jump: each one by the player's habit, and only from a view that lies on the
    // way (the air strafe of a chain swings the view across it).
    let more = 0;
    if (abs(turn(run - me.yaw)) <= ON_VIEW) while (more < 6 && (c.free || random() < Math.min(CHAIN_MOST, skill.hopChain * CHAIN_GAIN))) more++;
    h = s.hop = { more, swing: more > 0, dir: random() < 0.5 ? 1 : -1, rate: SWING / AIR_SECONDS, air: false, late: 0, tick: c.tick };
    cmd.jump = true;
    return false;
  }
  // The hop is over when the walk did not call it for a while (a fight, a hold, another goal).
  if (c.tick - h.tick > 2) {
    s.hop = null;
    return false;
  }
  h.tick = c.tick;
  if (!me.onGround) {
    h.air = true;
    // One jump alone flies on with the keys of the walk.
    if (!h.swing) return false;
    // The air strafe: no forward key, the strafe key, and the view turning the same way. A right strafe turns right.
    cmd.forward = 0;
    cmd.side = speed < top * AIR_FULL ? h.dir : 0;
    cmd.yaw = turn(me.yaw - h.dir * h.rate * dt);
    cmd.pitch = me.pitch;
    return true;
  }
  if (!h.air) return false;
  // Landed. The next hop, when the habit, the floor ahead and the speed allow it; the key a moment late now and then.
  h.air = false;
  if (h.more <= 0 || c.hurry || me.ducked || straightAhead(c, path, s.pathIndex, run) < HOP_STRAIGHT || !corridor(c, run)) {
    s.hop = null;
    return false;
  }
  if (h.late === 0) h.late = 1 + Math.floor(random() * (LATE_TICKS + 1));
  if (--h.late > 0) {
    h.air = true;
    return false;
  }
  h.more--;
  // The view swings back across the way: left of it, the next strafe turns right, as far past the way as SWING.
  const off = turn(run - me.yaw);
  h.dir = off > 0 ? -1 : 1;
  h.rate = (abs(off) + SWING) / AIR_SECONDS;
  cmd.jump = true;
  return false;
}

/**
 * The jump of a player that waits at a place: a habit too. Half of the players' jumps on the flat start from a
 * stand (docs/measures/2026-11-11-night.md). True when the bot jumps now: it stands, it saw and heard no enemy
 * for a while, and it has room over its head. The jumps come by chance at the rate of its profile and never to
 * catch up with its count: jumps that come together at the second when the enemies arrive lose the first fight.
 */
export function idleJump(c, cmd) {
  const { me, own, s, skill, time, random, dt, brain } = c;
  if (c.frame.round.phase !== 'live' || c.hurry || cmd.forward || cmd.side || cmd.duck || !me.onGround || me.onLadder || me.ducked || own.stamina > 0) return false;
  if (hypot(me.velocity[0], me.velocity[1]) > IDLE_STILL) return false;
  if (time - s.seenAt < IDLE_CALM || time - (s.alertAt ?? -Infinity) < IDLE_CALM) return false;
  const owed = (skill.jumpRate * (time - (s.liveAt ?? time))) / 60 - (s.jumps ?? 0);
  if (owed <= 0 || random() >= (skill.jumpRate / 60) * dt) return false;
  const o = me.origin;
  return brain.ports.traceHull(o, [o[0], o[1], o[2] + JUMP_ROOM], false) >= 1;
}

/**
 * The tap of the duck, the duck on the mouse wheel: a habit of the run and of the wait, as the jump is. The key is
 * down for one tick; the game stands the player up from the started duck 18 units higher (pm_shared PM_UnDuck) and
 * they fall back. The run keeps its speed, and the feet make no step in the air. A roll of the wheel gives one tap
 * or a few in a row. True when the duck key goes down now.
 *
 * The taps come by chance at the rate of the profile (`duckTaps` a minute out of a fight), the more readily the
 * further the count of the round lies behind it. Never in a fight, in a hop, on a walk (shift) or with no room.
 */
export function duckTap(c, cmd) {
  const { me, s, skill, time, random, dt, brain } = c;
  if (!(skill.duckTaps > 0) || c.frame.round.phase !== 'live' || s.hop || cmd.duck || cmd.jump || cmd.walk || !me.onGround || me.onLadder || me.ducked) return false;
  // The enemy near, by the eye or the ear: the feet stay on the floor for the first shot.
  if (time - s.seenAt < TAP_CALM || time - (s.alertAt ?? -Infinity) < TAP_CALM) {
    s.roll = 0;
    return false;
  }
  // The next tap of a roll comes when the feet are back on the floor.
  if (time - (s.tapAt ?? -Infinity) < TAP_AIR) return false;
  if (!(s.roll > 0)) {
    const owed = (skill.duckTaps * (time - (s.liveAt ?? time))) / 60 - (s.taps ?? 0);
    if (random() >= (skill.duckTaps / 60) * clamp(1 + owed * TAP_EAGER, TAP_LAZY, TAP_KEEN) * dt) return false;
    s.roll = 1;
    while (s.roll < TAP_ROLL && random() < TAP_MORE) s.roll++;
  }
  // Room for the body 18 units up, and along the way that it flies in that time.
  const o = me.origin;
  const up = [o[0], o[1], o[2] + TAP_LIFT + 2];
  const on = [up[0] + me.velocity[0] * TAP_AIR, up[1] + me.velocity[1] * TAP_AIR, up[2]];
  if (brain.ports.traceHull(o, up, false) < 1 || brain.ports.traceHull(up, on, false) < 1) {
    s.roll = 0;
    return false;
  }
  s.roll--;
  s.tapAt = time;
  s.taps = (s.taps ?? 0) + 1;
  return true;
}

// The body answers a hit, and the shots of the enemy in its sight: a short duck, or a jump away.
// A duck comes with DUCK_GAIN times the player's part of ducked shots (`duckInFight`) for each hit, DUCK_MOST at
// most, for DUCK_SECONDS. A jump comes with the chance JUMP_AWAY, only while the gun cannot fire for JUMP_AIR seconds (a
// jump is 0.67 s in the air), from a step of JUMP_FROM units a second or more, within JUMP_WINDOW seconds of the
// hit. Shots that miss count half, and draw again each UNDER_FIRE seconds.
const DUCK_GAIN = 3;
const DUCK_MOST = 0.6;
const DUCK_SECONDS = [0.35, 0.8];
const JUMP_AWAY = 0.5;
const JUMP_AIR = 0.7;
const JUMP_FROM = 100;
const JUMP_WINDOW = 0.5;
const UNDER_FIRE = 0.6;
const UNDER_THREAT = 3;
// The reflex of a hit by a shooter that the bot does not see holds the feet this long (s), and has a jump in it
// with this chance.
const FLINCH = [0.5, 0.9];
const FLINCH_JUMP = 0.3;
// A hit this fresh (s) is a new one for the body.
const HIT_FRESH = 0.3;

/** True when the bot can leave the floor now: on its feet, rested from the last jump, with room over its head. */
function canJump(c) {
  const { me, own, brain } = c;
  if (!me.onGround || me.onLadder || me.ducked || own.stamina > 0) return false;
  const o = me.origin;
  return brain.ports.traceHull(o, [o[0], o[1], o[2] + JUMP_ROOM], false) >= 1;
}

/**
 * The dodge of a fight. Holds the duck key for a short duck, and returns true when the bot jumps away now.
 * `gunWait`: the seconds that the gun cannot fire. A bot whose gun is about to fire never jumps.
 */
export function dodge(c, cmd, gunWait) {
  const { me, own, s, skill, time, random } = c;
  const hurt = own.hurt;
  let weight = 0;
  if (hurt && hurt.by !== null && hurt.at !== s.dodgedHit && time - hurt.at < HIT_FRESH) {
    s.dodgedHit = hurt.at;
    weight = 1;
  } else {
    const n = s.noise;
    if (n?.kind === 'shot' && n.id === s.target?.id && time - n.at <= c.lookEvery * 1.5 && time - (s.dodgedShot ?? -Infinity) >= UNDER_FIRE) {
      s.dodgedShot = time;
      weight = 0.5;
    }
  }
  if (weight) {
    const duck = Math.min(DUCK_MOST, skill.duckInFight * DUCK_GAIN) * weight;
    const r = random();
    if (r < duck) s.duckUntil = time + random(DUCK_SECONDS[0], DUCK_SECONDS[1]);
    else if (r < duck + JUMP_AWAY * weight) s.jumpAway = time + JUMP_WINDOW;
  }
  if (time < (s.duckUntil ?? 0)) cmd.duck = true;
  if (time >= (s.jumpAway ?? 0) || cmd.duck || gunWait < JUMP_AIR || hypot(me.velocity[0], me.velocity[1]) < JUMP_FROM || !canJump(c)) return false;
  s.jumpAway = 0;
  return true;
}

/**
 * The jump out of the line after the last shot of a fight (brain.js): once for a fight that drew it (`s.jumpOut`),
 * for a bot that the enemy hit in the last UNDER_THREAT seconds or fired near a second ago. True when it jumps now.
 */
export function jumpOut(c) {
  const { me, own, s, time } = c;
  if (!s.jumpOut || hypot(me.velocity[0], me.velocity[1]) < JUMP_FROM) return false;
  const under = time - (own.hurt?.at ?? -Infinity) < UNDER_THREAT || (s.noise?.kind === 'shot' && time - s.noise.at < 1);
  if (!under || !canJump(c)) return false;
  s.jumpOut = false;
  return true;
}

/** True when the side `k` (+1 right of the view `yaw`, in degrees) is free for a step, with the enemy still in sight. */
function stepFree(c, yaw, k, sight) {
  const { me, s, brain } = c;
  const { ports } = brain;
  const o = me.origin;
  const r = yaw * RAD;
  const to = [o[0] + sin(r) * k * STEP_ROOM, o[1] - cos(r) * k * STEP_ROOM, o[2]];
  if (ports.traceHull(o, to, me.ducked) < 1) return false;
  // No step off a ledge.
  if (ports.traceHull(to, [to[0], to[1], to[2] - DROP], me.ducked) >= 1) return false;
  const t = sight ? s.target : null;
  return !t || ports.traceLine([to[0], to[1], to[2] + me.eye], [t.origin[0], t.origin[1], t.origin[2] + t.eye]) >= 1;
}

/**
 * A step to a side of the view: the side holds over the steps of a fight and changes at the beat of the player
 * (`strafeBeat`), or at once where the way to it ends. With `sight` a side that hides the enemy is not taken.
 * True when the bot steps; false when no side is free.
 */
export function sideStep(c, cmd, sight = true) {
  const { me, s, skill, time, dt, random } = c;
  const beat = () => random(BEAT_SPREAD[0], BEAT_SPREAD[1]) * skill.strafeBeat * BEAT_GAIN;
  // In the air the key of the take-off stays down.
  if (me.onGround && time >= (s.sideCheck ?? 0)) {
    s.sideCheck = time + STEP_CHECK;
    let side = s.sideWas ?? (random() < 0.5 ? 1 : -1);
    if (s.sideLeft === undefined) s.sideLeft = beat();
    else if (s.sideLeft <= 0) {
      side = -side;
      s.sideLeft = beat();
    }
    if (!stepFree(c, cmd.yaw, side, sight)) {
      side = -side;
      s.sideLeft = beat();
      if (!stepFree(c, cmd.yaw, side, sight)) side = 0;
    }
    s.side = side;
    if (side) s.sideWas = side;
  }
  if (!s.side) return false;
  s.sideLeft -= dt;
  cmd.forward = 0;
  cmd.side = s.side;
  return true;
}

/**
 * A place out of the line of `threat` (a point at the height of an eye) that one straight walk reaches: the
 * nearest of the places COVER_REACH units to a side, back to a side and straight back that has a floor and that
 * the threat does not see. Null for none. One look takes up to 60 traces: ask once for a need, not each tick.
 */
function coverNear(c, threat) {
  const { me, s, brain } = c;
  const { ports } = brain;
  const o = me.origin;
  const to = (atan2(threat[1] - o[1], threat[0] - o[0]) * 180) / PI;
  // The side of the last step first: the feet go that way already.
  const k = s.sideWas === 1 ? -1 : 1;
  for (const reach of COVER_REACH) {
    for (const off of COVER_TURNS) {
      const dir = (to + off * k) * RAD;
      const p = [o[0] + cos(dir) * reach, o[1] + sin(dir) * reach, o[2]];
      if (ports.traceHull(o, p, me.ducked) < 1) continue;
      if (ports.traceHull(p, [p[0], p[1], p[2] - DROP], me.ducked) >= 1) continue;
      if (ports.traceLine(threat, [p[0], p[1], p[2] + me.eye]) >= 1 || ports.traceLine(threat, p) >= 1) continue;
      return p;
    }
  }
  return null;
}

/** Walks straight to `to`; within COVER_THERE units of it the bot stands. */
function stepTo(c, cmd, to) {
  const o = c.me.origin;
  const dx = to[0] - o[0];
  const dy = to[1] - o[1];
  if (hypot(dx, dy) < COVER_THERE) return standStill(c, cmd);
  const rel = ((atan2(dy, dx) * 180) / PI - cmd.yaw) * RAD;
  cmd.forward = cos(rel);
  cmd.side = -sin(rel);
}

/** True when the box of the bot passes STEP_ROOM units along `yaw` (degrees), with a floor under the end. */
function wayFree(c, yaw) {
  const { me, brain } = c;
  const o = me.origin;
  const to = [o[0] + cos(yaw * RAD) * STEP_ROOM, o[1] + sin(yaw * RAD) * STEP_ROOM, o[2]];
  return brain.ports.traceHull(o, to, me.ducked) >= 1 && brain.ports.traceHull(to, [to[0], to[1], to[2] - DROP], me.ducked) < 1;
}

/**
 * The feet of a reload in a fight: out of the line of the enemy at `threat` (a point at the height of its eye).
 * To the nearest cover that one straight walk reaches, and a stand there; with none, to a side and back, on the
 * move for the whole reload. The cover is looked for once for a reload.
 */
export function reloadStep(c, cmd, threat) {
  const { s } = c;
  // The view is on the enemy: back is away from it.
  if (!s.cover || s.cover.tick < c.tick - 1) {
    const to = coverNear(c, threat);
    s.cover = { to, back: !to && wayFree(c, cmd.yaw + 180) };
  }
  s.cover.tick = c.tick;
  if (s.cover.to) return stepTo(c, cmd, s.cover.to);
  const side = sideStep(c, cmd, false);
  if (c.every(STEP_CHECK)) s.cover.back = wayFree(c, cmd.yaw + 180);
  if (s.cover.back) cmd.forward = side ? -BACK_KEY : -1;
  else if (!side) standStill(c, cmd);
}

/**
 * The feet of a rifle with a bolt after its shot, a hit or a miss: behind the nearest cover from the enemy at `threat` until
 * the bolt has nearly worked (fight.js BOLT_PEEK). The recorded AWP players break the line within 0.5 s in half of their
 * shots (docs/measures/2026-12-23-situations.md). False with no cover near: the feet stay with the fight.
 */
export function boltStep(c, cmd, threat) {
  const { s, me } = c;
  if (s.boltCover?.shot !== s.firedAt) s.boltCover = { shot: s.firedAt, to: me.onGround ? coverNear(c, threat) : null };
  const { to } = s.boltCover;
  if (!to) return false;
  stepTo(c, cmd, to);
  return true;
}

/**
 * The reflex of a bot that a shot hits while its feet are not in a fight: a shooter that it does not see. It moves
 * off the line of the shot at once, for FLINCH seconds: behind the nearest cover from the side that the hit gave
 * (`s.noise`, senses.js), else across that line; with no side known, across its view. In a part of the hits
 * (FLINCH_JUMP) with a jump: its gun has nothing to fire at. True while the reflex holds the feet.
 */
export function flinch(c, cmd) {
  const { me, own, s, time, random } = c;
  const hurt = own.hurt;
  if (hurt && hurt.by !== null && hurt.at !== s.flinchedHit && time - hurt.at < HIT_FRESH) {
    s.flinchedHit = hurt.at;
    // A teammate's bullet is no shooter to run from.
    if (!c.mates.some((p) => p.id === hurt.by)) {
      // The side of the hit, or the place of the shot that the bot heard.
      const n = s.noise;
      const from = n && time - n.at < HIT_FRESH && (n.kind === 'hit' || n.id === hurt.by) ? [n.point[0], n.point[1], n.point[2] + me.eye] : null;
      const o = me.origin;
      const line = from ? (atan2(from[1] - o[1], from[0] - o[0]) * 180) / PI : me.yaw;
      const first = random() < 0.5 ? 1 : -1;
      const across = [first, -first].map((k) => line + 90 * k).find((yaw) => wayFree(c, yaw));
      s.flinch = { until: time + random(FLINCH[0], FLINCH[1]), to: from ? coverNear(c, from) : null, yaw: across ?? null, jump: random() < FLINCH_JUMP };
    }
  }
  const f = s.flinch;
  if (!f || time >= f.until) return false;
  if (f.to) stepTo(c, cmd, f.to);
  else if (f.yaw !== null) {
    const rel = (f.yaw - cmd.yaw) * RAD;
    cmd.forward = cos(rel);
    cmd.side = -sin(rel);
  } else return false;
  if (f.jump && hypot(me.velocity[0], me.velocity[1]) >= JUMP_FROM && canJump(c)) {
    f.jump = false;
    cmd.jump = true;
  }
  return true;
}

/**
 * A side step into a known angle. A player opens the line to an enemy's place across that line, with the view on it:
 * recorded players run 70 degrees off it (docs/measures/2026-12-22-audit.md). When a step to a side opens the line to
 * `place`, the bot takes that step before it goes on. True while the step holds the feet.
 */
export function openAngle(c, cmd, place) {
  const { me, s, time, brain } = c;
  const { ports } = brain;
  const o = me.origin;
  const a = s.angle;
  if (a && time < a.until) {
    // The step ends at its end or past it, when the line is open, and when nobody asks for the place any more.
    const left = (a.to[0] - o[0]) * a.x + (a.to[1] - o[1]) * a.y;
    if (place && left > ANGLE_THERE && ports.traceLine([o[0], o[1], o[2] + me.eye], a.at) < 1) {
      stepTo(c, cmd, a.to);
      return true;
    }
    a.until = time;
  }
  if (!place || !me.onGround || time < (a?.next ?? -Infinity) || !c.every(STEP_CHECK)) return false;
  const x = place[0] - o[0];
  const y = place[1] - o[1];
  const d = hypot(x, y);
  if (d < ANGLE_NEAR || d > ANGLE_FAR) return false;
  const at = [place[0], place[1], place[2] + me.eye];
  if (ports.traceLine([o[0], o[1], o[2] + me.eye], at) >= 1) return false;
  // The side of the run first.
  const first = me.velocity[0] * y - me.velocity[1] * x >= 0 ? 1 : -1;
  for (const reach of ANGLE_REACH) {
    for (const k of [first, -first]) {
      const to = [o[0] + (y / d) * k * reach, o[1] - (x / d) * k * reach, o[2]];
      if (ports.traceLine([to[0], to[1], to[2] + me.eye], at) < 1 || ports.traceHull(o, to, me.ducked) < 1) continue;
      if (ports.traceHull(to, [to[0], to[1], to[2] - DROP], me.ducked) >= 1) continue;
      s.angle = { to, at, x: (y / d) * k, y: (-x / d) * k, until: time + ANGLE_SECONDS + reach / (cmd.walk ? 120 : 240), next: time + ANGLE_AGAIN };
      stepTo(c, cmd, to);
      return true;
    }
  }
  return false;
}

/** The seconds that the bot needs from its speed of now to a stand (the counter-strafe, then the friction). */
export function stopSeconds(c) {
  const speed = hypot(c.me.velocity[0], c.me.velocity[1]);
  return Math.max(0, speed - COUNTER_OVER) / STOP_RATE + STOP_REST;
}

/** A stand: the keys against the run stop the feet in a few ticks (the counter-strafe), then nothing is held. */
export function standStill(c, cmd) {
  const { me } = c;
  const speed = hypot(me.velocity[0], me.velocity[1]);
  if (speed > COUNTER_OVER && me.onGround) {
    const yaw = cmd.yaw * RAD;
    cmd.forward = -(me.velocity[0] * cos(yaw) + me.velocity[1] * sin(yaw)) / speed;
    cmd.side = -(me.velocity[0] * sin(yaw) - me.velocity[1] * cos(yaw)) / speed;
  }
}

/**
 * The feet in a fight, as players of 1.6 fought. While the gun waits (`wait` seconds: the rest between two bursts,
 * the bolt, the draw, a turn of the view) the bot steps to a side, and it stands again before the gun can fire.
 * A fight on the move (`s.strafe`: the part of a player's shots that left on the move) steps through the shots
 * too, a rifle at a walk. `firing` is true when the trigger is about to be down. With `near` (an enemy so near
 * that the gun fires at once, fight.js CLOSE_FIRE) the step lasts the whole wait, and the stop comes while the
 * first shots go. Returns true when the gun is steady enough to fire now.
 */
export function fightStep(c, cmd, firing, wait = 0, near = false) {
  const { me, s } = c;
  const gun = cmd.weapon ?? me.weapon;
  const limit = stillSpeedOf(gun);
  const speed = hypot(me.velocity[0], me.velocity[1]);
  // In the air no gun is steady, and the keys of the take-off stay.
  if (!me.onGround) {
    if (s.side) sideStep(c, cmd);
    return false;
  }
  if (s.strafe && !isSniper(gun)) {
    if (!sideStep(c, cmd)) standStill(c, cmd);
    // A rifle spreads wide on the run: while the shots go the step is a walk, between them it is a run. In some
    // fights a player does not care and fires on the run (`s.runGun`, fight.js).
    if (s.runGun) return true;
    if (firing && limit < Infinity) cmd.walk = true;
    return speed <= limit;
  }
  // A fight from a stand: a step while the gun waits, and the stop in time for the next shot.
  if (!firing && wait > (near ? 0 : stopSeconds(c)) && sideStep(c, cmd)) return speed <= limit;
  standStill(c, cmd);
  return speed <= limit;
}
