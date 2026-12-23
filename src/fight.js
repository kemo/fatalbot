// The fight: the gun, the point of the aim, the trigger and the feet, with the reaction, the aim and the recoil
// control of the bot's profile. Ported from csbih-player (bot.js fight); the feet are new (moves.js fightStep).

import { PI, RAD, atan2, cos, exp, eyeOf, forwardOf, hypot, max, min, sin, toward } from './geometry.js';
import { hand, startHand } from './aim.js';
import { approachPoint } from './watch.js';
import { boltStep, dodge, fightStep, reloadStep } from './moves.js';
import { NO_SCOPE, WEAPONS, aimedRestOf, bestGun, cycleOf, drawOf, fightGun, isGun, isMelee, isPistol, isSniper, loadedPistol, reloadOf, stillSpeedOf } from './weapons.js';

// A bullet flies along the aim plus the punch this many times (contract.js Own.punch).
const PUNCHES = 2;
// At this range and beyond a rifle taps in bursts; nearer it sprays.
const TAP_RANGE = 700;
// The first shot of a fight goes at the end of the flick, before the view settles (the players' first shots missed
// the head by 2 degrees and more); later ones wait for the body.
const FIRST_SHOT_ROOM = 1.5;
// An enemy out of sight: the view leads its last seen run this far, in seconds, then holds there.
const LOST_LEAD = 0.3;
// The aim's point under the middle of the head for a player of no head aim (units), and the spreads of the point.
const AIM_LOW = 10;
const AIM_LOW_SPREAD = 10;
const AIM_SIDE_SPREAD = 4;
// The knife's reach from the eye to the target's middle: the stab and the slash; in stab reach the bot stands.
const KNIFE_STAB = 44;
const KNIFE_SLASH = 60;
const KNIFE_STAND = 36;
// The sight of the enemy this fresh keeps the trigger and the feet with the fight.
const IN_SIGHT = 0.15;
// The part of the strafing fights that a player fires on the run.
const RUN_GUN = 0.35;
// Nearer than this a gun that is not steady yet fires all the same.
const CLOSE_FIRE = 400;
// A pistol far away fires in taps as a rifle fires in bursts: this many shots, then the rest. Near, it fires on.
const PISTOL_TAPS = [2, 4];
// Nearer than this (units) a sniper with the pistol in the hand keeps it for the fight.
const PISTOL_NEAR = 600;
// A rifle with a bolt that just fired at an enemy within PISTOL_NEAR, which is still in sight: the pistol comes
// out when its draw ends this long (s) before the bolt does. A player does not wait for the bolt there.
const PISTOL_LEAD = 0.2;
// A shot through the scope (scopeReady) waits for the eye and for the hand. The eye finds the enemy again in the
// new picture: the scope is up for SCOPE_EYE times the profile's `reaction` before the shot (0.22 to 0.35 s for
// the default profile). The recorded players fire 3 of 100 scoped shots past 300 units within 0.2 s of the scope
// going up, and 17 of 100 within 0.4 s (docs/measures/2026-12-03-rulings.md). The crosshair lies on the body for
// SCOPE_REST seconds times the profile's `handTime` without a break. Each shot starts both again.
const SCOPE_EYE = [0.8, 1.25];
const SCOPE_REST = [0.08, 0.16];
// After the bolt the game brings the scope back itself. The bot presses for the scope only when the scope is
// still off this long (s) after the bolt: a press at the same moment turns the scope on to its second level.
const BOLT_BACK = 0.05;
// The step behind cover after a shot of a rifle with a bolt ends this long (s) before the bolt does: the way back.
const BOLT_PEEK = 0.35;
// The rest of an automatic sniper rifle between two aimed shots (weapons.js aimedRestOf), times this.
const AIMED_SPREAD = [1, 1.25];
// After its last shot at an enemy that fell or left its sight, a player steps out of the line of that fight for
// this long (s; brain.js).
const STEP_OUT = [0.4, 0.9];
// The part of the fights after which a player under fire jumps out of the line (moves.js jumpOut).
const JUMP_OUT = 0.1;
// The view this far off the enemy (degrees) is a turn: the feet step while it lasts, for TURN_STEP seconds at a time.
const TURN_OFF = 25;
const TURN_STEP = 0.3;
// The points of a body that a shot can go for: up from the eye and to the side (units). Sight needs one clear line
// (senses.js look), so the drawn point of the aim can lie behind the corner that hides the rest of the body.
const BODY_UP = [4, 0, -7, -17, -29];
const BODY_SIDE = [0, -7, 7];
// Fewer clear points than this: the bot sees a sliver of the enemy and steps WIDE_STEP to the side that shows more,
// for WIDE_SECONDS, as a player widens a peek. Two players that stand at a corner otherwise fire into it.
const WIDE_ENOUGH = 6;
const WIDE_STEP = 32;
const WIDE_SECONDS = 0.4;
// A wall this near the aim point stands behind the enemy, not in front of it.
const WALL_MARGIN = 16;
// An enemy that comes back into sight within a second: the reaction to it, as parts of the profile's `reaction`.
// The crosshair waits where the enemy went, so the eye needs less than at a first sight, and more than nothing:
// 0.08 to 0.14 s for the default profile. The first shot of the recorded players at an enemy within 10 degrees of
// the crosshair comes 0.10 s after the first sight at p10 (tools/players.js).
const AGAIN = [0.3, 0.5];

/** A new enemy in sight: the reaction time starts, and this fight draws how it goes. */
export function startFight(c) {
  const { me, own, s, skill, time, random } = c;
  s.reactAt = time + skill.reaction * random(0.8, 1.25);
  startHand(c);
  // The point of this fight: about the head, low or high and to a side as each player's aim went.
  s.aimLow = (1 - skill.headAim) * AIM_LOW + random.gauss() * AIM_LOW_SPREAD;
  s.aimSide = random.gauss() * AIM_SIDE_SPREAD;
  s.burst = 0;
  s.burstShots = 0;
  s.shotGun = null;
  // How this fight goes, as the player's fights went: moving or still, ducked or standing.
  s.strafe = random() < skill.moveInFight;
  // Of the fights on the move, the part fought on the run with no care for the spread. The players of the demos
  // fire about 10 of 100 rifle shots over 140 units a second (docs/measures).
  s.runGun = s.strafe && random() < RUN_GUN;
  s.crouch = random() < skill.duckInFight;
  s.strafeTurn = 0;
  s.pistolRow = undefined;
  // A sniper that meets an enemy near with the pistol in the hand fights with the pistol: the draw of the rifle
  // takes longer than that fight.
  const t = s.target;
  s.keepPistol = isPistol(me.weapon) && isSniper(bestGun(own)) && hypot(t.origin[0] - me.origin[0], t.origin[1] - me.origin[1]) < PISTOL_NEAR ? me.weapon : null;
  s.stepOut = random(STEP_OUT[0], STEP_OUT[1]);
  s.jumpOut = random() < JUMP_OUT;
  s.aimFix = null;
  s.widen = null;
}

/**
 * The enemy of the fight is in sight again after a moment behind cover: the eye must find it again before the
 * trigger goes. The new reaction is a part of the profile's, and it never ends an earlier one sooner.
 */
export function seeAgain(c) {
  const { s, skill, time, random } = c;
  s.reactAt = max(s.reactAt, time + skill.reaction * random(AGAIN[0], AGAIN[1]));
}

// The share of the pauses after shots at an enemy in view in which the recorded players fill the clip again, by the part
// of the clip that is left (up to the first number), and the seconds from the last shot to that reload: the middle and
// the spread of its logarithm (docs/measures/2026-12-22-audit.md).
const REFILL = {
  sniper: [[1, 0.02]],
  pistol: [[0.2, 0.98], [0.6, 0.88], [0.8, 0.77], [1, 0.47]],
  gun: [[0.2, 0.68], [0.4, 0.62], [0.6, 0.5], [0.8, 0.2], [1, 0.15]],
};
const REFILL_DELAY = 0.5;
const REFILL_SPREAD = 0.9;
// Under half a clip a player fills it at the latest after so long with no enemy in sight (s).
const REFILL_LATEST = 4;

/** True when the bot fills its clip in a pause of the fight. Drawn once for each pause: `s.refill.after` is Infinity without one. */
export function refills({ me, own, s, time, random }) {
  const held = own.weapons[me.weapon];
  const full = WEAPONS[me.weapon]?.clip ?? 0;
  if (!full || !held || held.clip >= full || !(held.reserve > 0) || own.reloading) return false;
  const quiet = time - max(s.firedAt ?? 0, s.seenAt);
  // The clip too: the shot of a kill ends the fight before the fight counts it.
  if (s.refill?.weapon !== me.weapon || s.refill.shot !== s.firedAt || s.refill.clip !== held.clip) {
    const table = isSniper(me.weapon) ? REFILL.sniper : isPistol(me.weapon) ? REFILL.pistol : REFILL.gun;
    const [, share] = table.find(([part]) => held.clip / full <= part);
    s.refill = { shot: s.firedAt, weapon: me.weapon, clip: held.clip, after: random() < share ? REFILL_DELAY * exp(random.gauss() * REFILL_SPREAD) : Infinity };
  }
  return quiet >= s.refill.after || (held.clip < full / 2 && quiet > REFILL_LATEST);
}

/** The shots of the gun in the hand since the last tick, read off its clip. */
function countShots(c) {
  const { me, own, s, time } = c;
  const clip = own.weapons[me.weapon]?.clip ?? 0;
  if (s.shotGun !== me.weapon) {
    s.shotGun = me.weapon;
    s.boltUntil = 0;
  } else if (clip < s.shotClip) {
    s.burst += s.shotClip - clip;
    s.burstShots += s.shotClip - clip;
    s.firedAt = time;
    // The bolt of an AWP or a Scout (the game brings the scope back itself after it), the pump of a shotgun.
    if (cycleOf(me.weapon)) s.boltUntil = time + cycleOf(me.weapon);
    // The next shot through the scope is aimed again (scopeReady).
    s.scopeAt = null;
    s.settleAt = null;
  }
  s.shotClip = clip;
}

/** True when the shot along the view would meet a teammate before the target. */
function mateInLine(c, cmd, reach) {
  const { me, mates } = c;
  const eye = eyeOf(me);
  const f = forwardOf(cmd.pitch, cmd.yaw);
  for (const p of mates) {
    if (p === me || !p.alive) continue;
    const d = [p.origin[0] - eye[0], p.origin[1] - eye[1], p.origin[2] - eye[2]];
    const along = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
    if (along <= 0 || along >= reach) continue;
    if (hypot(d[0] - f[0] * along, d[1] - f[1] * along) < 20 && Math.abs(d[2] - f[2] * along) < 40) return true;
  }
  return false;
}

/** True when the line of the shot (the view and two punches) meets the level within `reach` less WALL_MARGIN. */
function wallInLine(c, eye, cmd, reach) {
  const f = forwardOf(cmd.pitch + PUNCHES * c.own.punch[0], cmd.yaw + PUNCHES * c.own.punch[1]);
  const d = max(0, reach - WALL_MARGIN);
  return c.brain.ports.traceLine(eye, [eye[0] + f[0] * d, eye[1] + f[1] * d, eye[2] + f[2] * d]) < 1;
}

/**
 * The clock of the scope, one tick with a sniper rifle in the hand, in a fight or at an angle (brain.js): since when the scope is up (`s.scopeAt`), and
 * the times of the eye and of the hand for the next shot through it (SCOPE_EYE, SCOPE_REST), drawn once a shot.
 */
export function scopeClock(c) {
  const { own, s, skill, time, random } = c;
  if (own.zoom === 0) {
    s.scopeAt = null;
    s.settleAt = null;
  } else if (s.scopeAt === null || s.scopeAt === undefined) {
    s.scopeAt = time;
    s.scopeEye = skill.reaction * random(SCOPE_EYE[0], SCOPE_EYE[1]);
    s.scopeRest = skill.handTime * random(SCOPE_REST[0], SCOPE_REST[1]);
  }
}

/**
 * A shot through the scope, one tick: true once the scope was up for the eye's time and the crosshair lay on the
 * body (`onBody`) for the hand's time. No scope, or a crosshair off the body: no shot.
 */
function scopeReady(c, onBody) {
  const { own, s, time } = c;
  if (own.zoom === 0) return false;
  if (!onBody) s.settleAt = null;
  else s.settleAt ??= time;
  return time - s.scopeAt >= s.scopeEye && s.settleAt !== null && time - s.settleAt >= s.scopeRest;
}

/**
 * One tick of the fight with `s.target`. Writes the view, the trigger and, once the bot has reacted and while it
 * sees the enemy, the feet. Returns true when the feet are the fight's: the walk does not take the keys back.
 */
export function fight(c, cmd) {
  const { me, own, s, skill, time, random } = c;
  const target = s.target;
  const gun = s.keepPistol && own.weapons[s.keepPistol]?.clip > 0 ? s.keepPistol : fightGun(own);
  if (me.weapon !== gun) cmd.weapon = gun;
  countShots(c);
  // After a shot of a rifle with a bolt at an enemy near, which a look after the shot still sees: the pistol for
  // this fight when it fires sooner than the bolt lets the rifle.
  if (!s.keepPistol && me.weapon === gun && isSniper(gun) && time < (s.boltUntil ?? 0) && s.seenAt >= (s.firedAt ?? Infinity) && hypot(target.origin[0] - me.origin[0], target.origin[1] - me.origin[1]) < PISTOL_NEAR) {
    const pistol = loadedPistol(own);
    if (pistol && s.boltUntil - time > drawOf(pistol) + PISTOL_LEAD) s.keepPistol = pistol;
  }
  const eye = eyeOf(me);
  // Out of sight (the last look did not see it) the bot aims where the enemy was, carried on its way for at most
  // LOST_LEAD seconds: it knows no more, and a wall does not show where the enemy went.
  const lost = time - s.seenAt > c.lookEvery * 1.5 && s.lastSeen;
  const lead = lost ? min(LOST_LEAD, time - s.seenAt) : 0;
  const o = lost ? [s.lastSeen[0] + (s.lastSeenVel?.[0] ?? 0) * lead, s.lastSeen[1] + (s.lastSeenVel?.[1] ?? 0) * lead, s.lastSeen[2]] : target.origin;
  // Behind a wall now: the view holds the place where the enemy comes into sight, not the enemy through the wall.
  const peek = lost ? approachPoint(c, eye, o) : null;
  const headZ = o[2] + (lost ? s.lastSeenEye ?? target.eye : target.eye) + 4;
  const side = atan2(o[1] - eye[1], o[0] - eye[0]) + PI / 2;
  const drawn = [o[0] + cos(side) * s.aimSide, o[1] + sin(side) * s.aimSide, headZ - s.aimLow];
  // At each look the aim goes to a point of the body that the eye sees; the feet widen a narrow view.
  if (!lost && s.seenAt === time) exposure(c, eye, o, drawn, side);
  const fix = lost ? null : s.aimFix;
  const point = peek ?? (fix ? [o[0] + cos(side) * fix[1], o[1] + sin(side) * fix[1], o[2] + target.eye + fix[0]] : drawn);
  const want = toward(eye, point);
  // The recoil it pulls down. The control of a profile comes from the view of a demo, which holds one punch.
  const pull = PUNCHES - 1 + skill.recoilControl;
  const off = hand(c, cmd, want.yaw - own.punch[1] * pull, want.pitch - own.punch[0] * pull, want.distance);
  // A sniper rifle fires without the scope only at an enemy within NO_SCOPE units; further away the shot goes
  // through the scope, aimed (scopeReady). The distance is the enemy's, not that of the point that the view holds.
  const sniper = isSniper(me.weapon);
  const scopeShot = sniper && hypot(o[0] - me.origin[0], o[1] - me.origin[1], o[2] - me.origin[2]) >= NO_SCOPE;
  if (sniper) scopeClock(c);
  // The scope goes up with the first move of the hand, at an enemy in sight. After a shot the game brings the scope
  // back itself once the bolt is worked: no press then (BOLT_BACK).
  if (scopeShot && me.weapon === gun && own.zoom === 0 && time >= (s.boltUntil ?? 0) + BOLT_BACK && !own.reloading && time >= (s.moveAt ?? 0) && time - s.seenAt <= IN_SIGHT) cmd.attack2 = true;
  if (time < s.reactAt) return false;
  // An empty clip with no pistol to take, or a reload under way: the gun cannot fire for seconds. The player
  // presses the reload key and leaves the trigger alone: the game starts its own reload only with no button down
  // and 0.2 s after the last pull, so a hand that goes on pulling never reloads (weapons.cpp ItemPostFrame, the dry
  // fire of each gun). The feet leave the line of the enemy for the reload (moves.js reloadStep), in its sight or
  // out of it: the walk of the bot's task would bring it back into the line.
  const held = own.weapons[me.weapon];
  if (me.weapon === gun && isGun(gun) && (held?.clip === 0 || own.reloading)) {
    if (held.clip === 0 && held.reserve > 0 && !own.reloading) cmd.reload = true;
    reloadStep(c, cmd, [o[0], o[1], headZ]);
    const left = own.reloading ? (s.reloadAt ?? time) + reloadOf(gun) - time : reloadOf(gun);
    if (dodge(c, cmd, left)) cmd.jump = true;
    return true;
  }
  if (boltCover(c, cmd, [o[0], o[1], headZ])) return true;
  if (time - s.seenAt > IN_SIGHT) return false;
  if (isMelee(gun)) return knifeFight(c, cmd, gun, want, off);
  // The body's half width at that distance, in degrees: aim inside it and fire.
  const room = atan2(14, want.distance) / RAD + 0.5;
  const scoped = !scopeShot || scopeReady(c, off <= room);
  // A burst of the player's own length, near and far, then a rest while the accuracy comes back.
  const far = want.distance > TAP_RANGE;
  const w = WEAPONS[me.weapon];
  let resting = time < (s.restUntil ?? 0);
  // The taps of a pistol far away: drawn for each row of taps.
  if (!w?.auto && far && isPistol(me.weapon)) s.pistolRow ??= PISTOL_TAPS[0] + Math.floor(random() * (PISTOL_TAPS[1] - PISTOL_TAPS[0] + 1));
  // An automatic sniper rifle through the scope: one aimed shot, then the rest in which its accuracy comes back.
  const aimed = scopeShot ? aimedRestOf(me.weapon) : 0;
  const burst = aimed ? 1 : w?.auto ? (sniper || cycleOf(me.weapon) ? Infinity : max(1, Math.round(far ? skill.burstFar : skill.burstNear))) : far && isPistol(me.weapon) ? s.pistolRow : Infinity;
  if (!resting && s.burstShots >= burst) {
    s.restUntil = time + (aimed ? aimed * random(AIMED_SPREAD[0], AIMED_SPREAD[1]) : far ? random(0.3, 0.5) : random(0.15, 0.3));
    s.burstShots = 0;
    s.pistolRow = undefined;
    resting = true;
  }
  const onAim = off <= room * (s.burst === 0 ? FIRST_SHOT_ROOM : 1);
  // No point of the body in sight: no shot into the wall.
  const ready = me.weapon === gun && scoped && onAim && !resting && s.aimFix !== false;
  // How long the gun cannot fire, as the bot knows it: the rest of its burst, the bolt or the pump, the draw of
  // the gun (from the change of the hand, brain.js) and a reload that runs. A wide turn of the view counts as a
  // short wait while it lasts.
  const inHand = me.weapon === gun;
  const gunWait = max(
    (s.boltUntil ?? 0) - time,
    inHand ? (s.handAt ?? -Infinity) + drawOf(gun) - time : drawOf(gun),
    own.reloading ? (s.reloadAt ?? time) + reloadOf(gun) - time : 0,
  );
  const wait = max(gunWait, resting ? s.restUntil - time : 0, off > TURN_OFF ? TURN_STEP : 0);
  // The feet: a step to a side while the gun waits, and through the shots as the player strafed; a stand for the
  // shots else. Slow enough for the gun, or no shot.
  const steady = !sniper && time < (s.widen?.until ?? 0) ? widenStep(c, cmd, ready) : fightStep(c, cmd, ready && wait <= 0, wait, want.distance <= CLOSE_FIRE && !sniper);
  // A ducked fight holds the key from the reaction on: the game takes 0.4 s to duck, longer than a short burst.
  if (s.crouch) cmd.duck = true;
  // A hit, or the shots of the enemy: a short duck, or a jump away while the gun cannot fire (moves.js dodge).
  else if (dodge(c, cmd, gunWait)) cmd.jump = true;
  // Close in, a player fires at once and stops while the shots go: the first ones leave on the run. The players of
  // the demos fire 5 to 8 of 100 rifle shots over 140 units a second (docs/measures).
  if (!ready || (!steady && (want.distance > CLOSE_FIRE || scopeShot))) return true;
  // A teammate in the line of the shot: no shot, as a player holds fire.
  if (mateInLine(c, cmd, want.distance)) return true;
  // The view, with its recoil, meets a wall before the enemy: no shot. A player sees the corner in front of the sight.
  if (wallInLine(c, eye, cmd, want.distance)) return true;
  cmd.attack = w?.auto ? true : c.tick % 2 === 0;
  return true;
}

/** Behind cover while the bolt of the rifle works, from `threat` or from the enemy of the last shot (moves.js boltStep). */
export function boltCover(c, cmd, threat = null) {
  const { me, s, time } = c;
  if (threat) s.boltFrom = threat;
  if (!isSniper(me.weapon) || !s.boltFrom || time >= (s.boltUntil ?? 0) - BOLT_PEEK) return false;
  return boltStep(c, cmd, s.boltFrom);
}

/** The points of the body at `o` (offsets of BODY_UP and BODY_SIDE) with a clear line from `eye`. */
function clearPoints(c, eye, o, eyeZ, side) {
  const out = [];
  for (const up of BODY_UP) {
    for (const by of BODY_SIDE) {
      const q = [o[0] + cos(side) * by, o[1] + sin(side) * by, o[2] + eyeZ + up];
      if (c.brain.ports.traceLine(eye, q) >= 1) out.push([up, by, q]);
    }
  }
  return out;
}

/**
 * One look at the target's body. Sets `s.aimFix`: null when the drawn point is in sight, else the offsets [up, side]
 * of the nearest point in sight, or false when no point is. Sets `s.widen` when the view is narrow and a step to
 * a side shows more of the body.
 */
function exposure(c, eye, o, drawn, side) {
  const { me, s, time } = c;
  const eyeZ = s.target.eye;
  const seen = clearPoints(c, eye, o, eyeZ, side);
  if (c.brain.ports.traceLine(eye, drawn) >= 1) s.aimFix = null;
  else if (!seen.length) s.aimFix = false;
  else {
    let best = seen[0];
    for (const p of seen) if (hypot(p[2][0] - drawn[0], p[2][1] - drawn[1], p[2][2] - drawn[2]) < hypot(best[2][0] - drawn[0], best[2][1] - drawn[1], best[2][2] - drawn[2])) best = p;
    s.aimFix = [best[0], best[1]];
  }
  if (seen.length >= WIDE_ENOUGH) {
    s.widen = null;
    return;
  }
  if (time < (s.widen?.until ?? 0)) return;
  // The right of a view toward the enemy: a side key of +1 moves that way.
  const yaw = atan2(o[1] - eye[1], o[0] - eye[0]);
  const right = [sin(yaw), -cos(yaw)];
  let best = null;
  let most = seen.length;
  for (const k of [1, -1]) {
    const to = [me.origin[0] + right[0] * k * WIDE_STEP, me.origin[1] + right[1] * k * WIDE_STEP, me.origin[2]];
    if (c.brain.ports.traceHull(me.origin, to, me.ducked) < 1) continue;
    const n = clearPoints(c, [to[0], to[1], eye[2]], o, eyeZ, side).length;
    if (n > most) [best, most] = [k, n];
  }
  s.widen = best ? { side: best, until: time + WIDE_SECONDS } : null;
}

/** The feet of a widened peek (`s.widen`): a side step, at a walk while the shots go. True when the gun is steady. */
function widenStep(c, cmd, firing) {
  const { me, s } = c;
  const limit = stillSpeedOf(cmd.weapon ?? me.weapon);
  cmd.forward = 0;
  cmd.side = s.widen.side;
  if (firing && limit < Infinity) cmd.walk = true;
  return hypot(me.velocity[0], me.velocity[1]) <= limit;
}

/** With the knife a player runs at the enemy, from side to side, and strikes in reach: the stab close, the slash a little further. */
function knifeFight(c, cmd, gun, want, off) {
  const { me, s, time, random } = c;
  // Run in; in stab reach stand and strike. Pushing on against the other's box, both slid round each other.
  cmd.forward = want.distance < KNIFE_STAND ? 0 : 1;
  cmd.side = 0;
  if (s.strafe) {
    if (time >= (s.strafeTurn ?? 0)) {
      s.strafeSide = s.strafeSide === 1 ? -1 : 1;
      s.strafeTurn = time + random(0.3, 0.6);
    }
    cmd.side = want.distance > 120 ? s.strafeSide : 0;
  }
  // Close, the body is wide in the view: a blow inside its half width hits.
  const wide = max(25, (atan2(16, want.distance) / RAD) * 1.3);
  if (me.weapon === gun && off < wide) {
    if (want.distance < KNIFE_STAB) cmd.attack2 = true;
    else if (want.distance < KNIFE_SLASH) cmd.attack = true;
  }
  return true;
}
