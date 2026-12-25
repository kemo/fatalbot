// What a bot sees and hears. This is the only module that reads the raw state of an enemy from a frame (AGENTS.md,
// "Fair play"): every other module reads the percepts that it leaves in the bot's state, and what the team knows.
// The rules of sight and hearing are ported from csbih-player (bot.js look and hear, senses.js noiseOf): the view
// field, the line to the head or the chest, the smoke, the time to notice, the earshot of each sound.

import { RAD, abs, atan2, cos, distance, eyeOf, flat, hypot, max, min, sin, toward, turn, yawTo } from './geometry.js';
import { ENGAGE, bestGun, isGrenade } from './weapons.js';
import { placeAt } from './places.js';
import { distancesTo, nearestNode, nodePoint } from './nav.js';
import { nearestSite, touches } from './sites.js';

// What each sound carries (units). A step at a full run fades out at about 1250 (YaPB hears 1280); a shot carries
// much further; a silencer and a reload do not.
const STEP_EARSHOT = 1100;
const STEP_SPEED = 150;
const FULL_RUN = 250;
const SHOT_EARSHOT = 2000;
const SILENCED_EARSHOT = 500;
// A shot draws the eye to its maker for this long after the reaction to it (s).
const SHOT_FRESH = 0.5;
const RELOAD_EARSHOT = 500;
const LADDER_EARSHOT = 900;
const BOMB_EARSHOT = 900;
// The C4 beeps: this near, a CT knows where it is without a look.
const BEEP_EARSHOT = 1000;
// A CT sees a bomb on the floor this far away.
const BOMB_SIGHT = 1500;
// The bot that gets a dropped bomb changes when another one is this much nearer by its way (units). A bot with no way
// comes after every bot with one.
const CLOSER = 64;
const NO_WAY = 1e6;
// A T hears a defuse this far off (the official CS bot).
export const DEFUSE_HEARD = 2000;
// A defuse without a kit takes 10 s (csbih-player bomb.js). A T hears the start only.
const DEFUSE_SECONDS = 10;
// The field of view of each zoom level (csbih-player weapons.js ZOOM).
const ZOOM = { awp: [40, 10], scout: [40, 15], g3sg1: [40, 15], sg550: [40, 15], aug: [55], sg552: [55] };
// Half the height of the picture without a scope (degrees): 74 degrees for default_fov 90 at 4:3, and for the wider
// picture of a 16:9 screen.
const VIEW_UP = 37;
const BODY_HALF = 36;
const DUCKED_HALF = 18;
// The part of its distance that counts for the enemy of the running fight, in the choice of the nearest one.
const TARGET_KEEP = 0.75;
// A CT this near the middle of a site that hears no beep knows that no bomb lies there.
const SITE_CHECK = 400;

// Noticing an enemy in sight: at once within NOTICE_SHARP degrees of the crosshair, then NOTICE_PER_DEGREE more a
// degree, NOTICE_FAR more for each 1000 units past NOTICE_NEAR; each exposure draws its own factor.
const NOTICE_SHARP = 10;
const NOTICE_PER_DEGREE = 0.02;
const NOTICE_NEAR = 800;
const NOTICE_FAR = 0.4;
// How long a sound holds the bot's attention (watch.js noiseAim); the error of where it seems to come from, a part
// of the distance.
const NOISE_KEEP = 1.5;
const NOISE_ERROR = 0.08;
// A run sounds a step each 0.3 s (pm_shared PM_UpdateStepSound): the bot learns a new place of a sound no more
// often, each with its own error, and keeps the last place between two.
const NOISE_EVERY = 0.3;
// Two ears tell the height of a sound worse than its side: the error of the height, a part of the distance. The
// heard place lies on the floor of the graph nearest to it, so a sound from the floor above can seem to come from
// the bot's own floor.
const NOISE_HEIGHT_ERROR = 0.15;
// After the last sound its maker moves on unheard: the miss of the heard place grows by this much a second
// (units), as the miss of a call does (team.js CALL_DRIFT).
const NOISE_DRIFT = 30;
// A shot further away than this is somebody else's fight: it brings the gun out, and no turn of the head.
const NOISE_TURN_SHOT = 1200;
// Two sounds this near to each other for the ear are one side (degrees). An enemy on another side takes the attention
// when its distance is under NOISE_NEARER of that of the first. Two places further apart in height than NOISE_FLOOR
// (units) are two floors.
const NOISE_SIDE = 30;
const NOISE_FLOOR = 72;
const NOISE_NEARER = 0.75;
// An enemy heard or called this near is a threat: the gun comes out for it. A shot further away brings it out for nobody.
export const THREAT_RANGE = 1200;
// A carrier plants with no enemy seen or heard this near (tactics.js quietToPlant).
export const PLANT_RANGE = 1000;
// A hit whose shot the bot did not hear tells the side it came from, not the place (the HUD lights the sides of the
// Damage message's origin: cl_dll health.cpp CalcDamageDirection). The error of that side (degrees), and the
// distance at which the bot puts the shooter. A grenade's hit tells no side of the thrower.
const HIT_SIDE_ERROR = 15;
const HIT_GUESS = 600;
// A line of sight passes a smoke cloud only while less than this part of its radius is in smoke.
const SMOKE_SEE_THROUGH = 0.7;
// The enemy of a fight that was out of sight for longer than this, and comes back before the fight is over, is seen
// again: the trigger let go of it after this long (fight.js IN_SIGHT), and takes a short new reaction.
const SEEN_AGAIN = 0.15;
// A call tells a place, not a coordinate: "at the door", a dot on the radar. Its miss on each level axis has this
// spread (units) for an enemy beside the caller, CALL_ERROR_FAR more for each unit between the two (a far enemy is
// harder to place), and CALL_ERROR_MOST at most. The mean miss is 1.25 spreads: 75 units near, 150 far. A player's
// box is 32 wide and a place of places.js 384.
const CALL_ERROR = 60;
const CALL_ERROR_FAR = 0.03;
const CALL_ERROR_MOST = 120;
// The rough place is the floor of the graph nearest to it, at most this far up or down from the enemy's height
// (a call names the level: "upper", "lower").
const CALL_RISE = 96;

/** The players of a frame by id and by team: {byId, T: {players, alive}, CT: {players, alive}}. */
export function census(frame) {
  const out = { byId: new Map(), T: { players: [], alive: 0 }, CT: { players: [], alive: 0 } };
  for (const p of frame.players) {
    out.byId.set(p.id, p);
    const side = out[p.team];
    if (!side) continue;
    side.players.push(p);
    if (p.alive) side.alive++;
  }
  return out;
}

/** The side that makes a plan can read its own team and the scoreboard. */
export const teamPlayers = (brain, side) => brain.census[side].players;
export const aliveCount = (brain, side) => brain.census[side].alive;

// A planted bomb this far from the one that the Ts know is another one (units). The C4 itself falls to the floor.
const NEW_PLANT = 100;

/**
 * The game tells every player that the bomb is planted. The Ts know where. The CTs hear that it is planted, not where; a
 * retake server announces the site of the round to all.
 */
function plantTold(brain, at, time) {
  const { T, CT } = brain.teams;
  const site = siteOf(brain, at);
  T.bomb = { state: 'planted', point: [...at], site, time };
  CT.bomb = { state: 'planted', point: null, site: brain.retake ? site : null, time };
  CT.noBomb.clear();
}

/**
 * Give each bot the sounds of this frame in earshot. Keep each estimate on the bot.
 * Also the facts that the game tells a whole team: a kill (the feed), a plant (the call to everybody), the bomb to
 * the Ts (their radar).
 */
export function listen(brain, frame) {
  const { time } = frame;
  const { nav, map, teams } = brain;
  for (const e of frame.events) {
    if (e.type === 'shot' || e.type === 'reload') {
      const source = brain.census.byId.get(e.player);
      if (!source) continue;
      const radius = e.type === 'reload' ? RELOAD_EARSHOT : e.silenced ? SILENCED_EARSHOT : SHOT_EARSHOT;
      // A sound happens once. Each listener in range gets its own estimate in this frame.
      for (const bot of brain.bots.values()) {
        const me = brain.census.byId.get(bot.id);
        if (!me?.alive || me.team === source.team) continue;
        const d = distance(eyeOf(me), source.origin);
        if (d <= radius) hear(bot, source, { kind: e.type, radius }, d);
      }
    } else if (e.type === 'defusing' && frame.bomb?.state === 'planted') {
      for (const me of brain.census.T.players) {
        const bot = brain.bots.get(me.id);
        if (!me.alive || !bot || !frame.bomb.origin || flat(me.origin, frame.bomb.origin) >= DEFUSE_HEARD) continue;
        bot.s.defuse = { reactAt: time + bot.skill.reaction * bot.random(0.7, 1.3), until: time + DEFUSE_SECONDS };
      }
    } else if (e.type === 'hurt') brain.hits.set(e.player, e.weapon ?? null);
    else if (e.type === 'kill') {
      const victim = brain.census.byId.get(e.victim);
      if (!victim) continue;
      const own = teams[victim.team];
      const other = teams[victim.team === 'T' ? 'CT' : 'T'];
      for (const team of [own, other]) if (team) team.firstKill ??= time;
      // The feed names the killer. Only a recent sighting gives the team a place for a trade.
      const death = { victim: e.victim, at: [...victim.origin], place: placeAt(nav, map, victim.origin), time, killer: null, point: null, drift: [0, 0], traders: null, avenged: false };
      const killer = brain.census.byId.get(e.killer);
      if (own && killer && killer.alive && killer.team !== victim.team && !isGrenade(e.weapon)) {
        death.killer = killer.id;
        if (own.calledLately(killer.id, time)) {
          const call = own.enemies.get(killer.id);
          death.point = own.where(call, time);
          death.drift = [...call.drift];
        }
      }
      own?.died(death.place, time, death);
      own?.free(e.victim);
      other?.lost(e.victim);
    } else if (e.type === 'planted') {
      plantTold(brain, e.at, time);
    } else if (e.type === 'dropped') teams.T.bomb = { state: 'dropped', point: [...e.at], site: null, time };
    else if (e.type === 'picked') teams.T.bomb = { state: 'carried', point: null, site: null, time };
  }
  // A plant that no event told: a retake server puts the bomb down itself, and the bomb of the last round can lie there
  // until this one starts, or for some frames more.
  const { bomb } = frame;
  if (bomb?.state === 'planted' && frame.round.phase === 'live') {
    // Another place, or a later end: another bomb.
    const known = teams.T.bomb?.state === 'planted';
    if (!known || distance(bomb.origin, teams.T.bomb.point) > NEW_PLANT || bomb.explodeAt > (brain.bombEnds ?? Infinity) + 0.1) plantTold(brain, bomb.origin, time);
    // It falls from the hand of the planter to the floor. The Ts see that.
    else if (distance(bomb.origin, teams.T.bomb.point) > 0) teams.T.bomb.point = [...bomb.origin];
    brain.bombEnds = bomb.explodeAt;
  } else brain.bombEnds = null;
  // The HUD gives a direction at the hit, even between looks. Keep that direction once.
  for (const { id, s } of brain.bots.values()) {
    const me = brain.census.byId.get(id);
    const hurt = me?.own?.hurt;
    if (!hurt || hurt.at === s.hitAt || time - hurt.at > frame.dt * 1.5) continue;
    s.hitAt = hurt.at;
    const source = brain.census.byId.get(hurt.by);
    if (source && source.team !== me.team && !isGrenade(brain.hits.get(id))) {
      s.hit = { at: hurt.at, id: source.id, yaw: toward(eyeOf(me), source.origin).yaw };
    }
  }
}

/**
 * A player at `from` calls the enemy `other` to its team: the place of the call is rough (CALL_ERROR), and it is a
 * floor of the graph where one is near. The team keeps no exact place of an enemy. The miss comes from the team's
 * own stream, so a call is the same whatever its caller drew for its own hand.
 */
function callOut(brain, team, other, from, time) {
  const { nav, map } = brain;
  const random = team.random ?? brain.random;
  const o = other.origin;
  const spread = min(CALL_ERROR_MOST, CALL_ERROR + hypot(o[0] - from[0], o[1] - from[1]) * CALL_ERROR_FAR);
  const off = [random.gauss() * spread, random.gauss() * spread];
  const miss = hypot(off[0], off[1]);
  let point = null;
  // A miss that lands far from every floor (in a wall, off the map) is halved until a floor is near.
  for (let k = 1; k >= 0.25 && !point; k /= 2) {
    const rough = [o[0] + off[0] * k, o[1] + off[1] * k, o[2]];
    const n = nav ? nearestNode(nav, rough, 2, CALL_RISE) : -1;
    if (n >= 0) point = nodePoint(nav, n);
    else if (k === 0.25 || !nav) point = rough;
  }
  const drift = miss > 0 ? [off[0] / miss, off[1] / miss] : [0, 0];
  team.call(other.id, point, placeAt(nav, map, point), time, drift);
}

/** The player that carries the bomb, as the radar of the Ts shows it to them, or null. */
export function carrierOf(brain) {
  const bomb = brain.now?.bomb;
  return bomb?.state === 'carried' ? bomb.carrier ?? null : null;
}

/** The index of the bomb site that holds a point, else of the nearest one; null on a map with none. */
export function siteOf(brain, point) {
  const { bombSites } = brain.map;
  if (!bombSites.length) return null;
  const inside = bombSites.findIndex((site) => touches(site, point));
  return inside >= 0 ? inside : nearestSite(brain, point);
}

/** A step or the sound of a plant. The other sounds come from events in listen. */
function noiseOf(c, other) {
  const v = other.velocity;
  const speed = hypot(v[0], v[1]);
  let radius = 0;
  if (other.onGround && !other.ducked && speed > STEP_SPEED) radius = STEP_EARSHOT * min(1, speed / FULL_RUN);
  if (other.onLadder && abs(v[2]) > 50) radius = max(radius, LADDER_EARSHOT);
  if (c.frame.bomb?.arming === other.id && radius < BOMB_EARSHOT) return { radius: BOMB_EARSHOT, kind: 'bomb' };
  return radius ? { radius, kind: 'step' } : null;
}

/**
 * The picture has a width and a height, and a scope makes both smaller. `half` is half the height of the thing (units):
 * near the edge of the picture a part of it is enough.
 */
function inView(c, dir, top = dir.pitch, foot = dir.pitch) {
  const yaw = abs(turn(dir.yaw - c.me.yaw));
  if (yaw > c.skill.fov) return false;
  const fov = ZOOM[c.me.weapon]?.[c.own.zoom - 1];
  return fov ? hypot(yaw, dir.pitch - c.me.pitch) <= fov / 2 : top <= c.me.pitch + VIEW_UP && foot >= c.me.pitch - VIEW_UP;
}

/**
 * True when smoke stands between two points: the lengths of the line inside the clouds add up to too much. Each
 * cloud adds its chord on the line, clipped to the two points.
 */
function smoked(smokes, a, b) {
  if (!smokes.length) return false;
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const length = hypot(ab[0], ab[1], ab[2]);
  if (length === 0) return false;
  const dir = [ab[0] / length, ab[1] / length, ab[2] / length];
  let sum = 0;
  let limit = Infinity;
  for (const { origin: o, radius } of smokes) {
    limit = min(limit, radius * SMOKE_SEE_THROUGH);
    const to = [o[0] - a[0], o[1] - a[1], o[2] - a[2]];
    const along = to[0] * dir[0] + to[1] * dir[1] + to[2] * dir[2];
    const near2 = to[0] * to[0] + to[1] * to[1] + to[2] * to[2] - along * along;
    if (near2 >= radius * radius) continue;
    const half = Math.sqrt(radius * radius - near2);
    const inside = min(length, along + half) - max(0, along - half);
    if (inside > 0) sum += inside;
  }
  return sum > limit;
}

/** The seconds a bot takes to notice an enemy that came into sight `off` degrees from its crosshair. */
function noticeDelay(off, distance, drawn, random) {
  if (drawn) return 0;
  const base = Math.max(0, off - NOTICE_SHARP) * NOTICE_PER_DEGREE + (Math.max(0, distance - NOTICE_NEAR) / 1000) * NOTICE_FAR;
  return base * random(0.6, 1.4);
}

/**
 * An enemy within earshot. The first near sound of a row starts the alarm (`s.alarm`): one reaction later the gun comes
 * out, whoever makes the next sounds. The nearest maker holds the attention (`s.noise`): the view and the tasks go there.
 */
function hear(bot, other, sound, distance) {
  const { s, skill, random } = bot;
  const { brain } = bot.c;
  const { nav } = brain;
  const { time } = brain.now;
  if (sound.kind === 'shot' && distance <= skill.hearing * (sound.radius === SHOT_EARSHOT ? 4 : 1)) {
    (s.shots ??= new Map()).set(other.id, time);
  }
  s.alertAt = time;
  if (distance < THREAT_RANGE) {
    if (!s.alarm || time - s.alarm.at >= NOISE_KEEP) s.alarm = { since: time, at: time, reactAt: time + skill.reaction * random(0.7, 1.3) };
    s.alarm.at = time;
    // A sound further away can take the attention from this one: the plant waits for both (tactics.js quietToPlant).
    if (distance < PLANT_RANGE) s.close = { at: time, reactAt: s.alarm.reactAt };
  }
  const n = s.noise;
  const live = n && time - n.at < NOISE_KEEP;
  const from = brain.census.byId.get(bot.id).origin;
  const to = other.origin;
  // The ear knows no names. A sound from where the last maker can be by now is the same runner. One from the same side
  // goes on with the same reaction.
  const same = live && hypot(to[0] - n.point[0], to[1] - n.point[1], to[2] - n.point[2]) < 3 * NOISE_ERROR * distance + FULL_RUN * (time - (n.heardAt ?? n.at));
  const beside = same || (live && abs(turn(yawTo(from, to) - yawTo(from, n.point))) < NOISE_SIDE);
  // The next steps of a runner go with the step before. A shot counts anew when the bot let the sound before pass.
  if (same && time - n.heardAt < NOISE_EVERY && distance > n.distance * NOISE_NEARER && (n.attends || sound.kind === 'step')) {
    n.at = time;
    return;
  }
  // Another maker takes the attention when it is nearer: clearly nearer when it is on another side. Else two that come
  // nearer in turns start the reaction again and again. A sound that the bot let pass holds no attention.
  const nearer = !live || same || distance < n.distance * (beside || !n.attends ? 1 : NOISE_NEARER);
  if (!nearer && n.attends) return;
  // The further off, the likelier it goes past (the official bot's chance); a shot far off never turns the head.
  const attends = sound.kind === 'shot' ? distance < NOISE_TURN_SHOT : random() < 1.25 - distance / sound.radius;
  if (!nearer && !attends) return;
  const spread = distance * NOISE_ERROR;
  const off = [random.gauss() * spread, random.gauss() * spread];
  const o = other.origin;
  const point = [o[0] + off[0], o[1] + off[1], o[2] + random.gauss() * distance * NOISE_HEIGHT_ERROR];
  // The height of the heard place is that of a floor: the nearest one to the place with its errors. With no floor
  // near (the place lies in a wall) the height keeps its error.
  const floor = nav ? nearestNode(nav, point, 4) : -1;
  if (floor >= 0) point[2] = nav.xyz[floor * 3 + 2];
  const miss = hypot(off[0], off[1]);
  s.noise = {
    id: other.id, at: time, heardAt: time, distance, point, kind: sound.kind,
    // The place as it was heard, and the direction of its miss: the place of now grows from them (ageNoise).
    heard: [...point], drift: miss > 0 ? [off[0] / miss, off[1] / miss] : [0, 0],
    reactAt: beside && (n.attends || !attends) ? n.reactAt : s.alarm?.since === time ? s.alarm.reactAt : time + skill.reaction * random(0.7, 1.3),
    attends: (beside && n.attends) || attends,
    // The view that the sound turned the bot to (watch.js noiseAim).
    view: same && abs(to[2] - n.point[2]) < NOISE_FLOOR ? n.view ?? null : null,
  };
}

/** The place of a sound that is over lies further off with each second since the last sound (NOISE_DRIFT). */
function ageNoise(c) {
  const { s, time } = c;
  const n = s.noise;
  if (!n?.heard) return;
  const grown = max(0, time - n.at) * NOISE_DRIFT;
  if (grown === (n.grown ?? 0)) return;
  n.grown = grown;
  // A new array: a task that watches the place keeps the place of its start.
  n.point = [n.heard[0] + n.drift[0] * grown, n.heard[1] + n.drift[1] * grown, n.heard[2]];
}

/**
 * One look: the enemies in sight and in earshot, into the bot's state and the team's knowledge.
 * Leaves `s.target` (a copy of the nearest noticed enemy: {id, origin, velocity, eye, ducked}), `s.seenAt`,
 * `s.lastSeen`, `s.noise`, `s.alertAt`, `s.fresh` when the target is new, and `s.again` when the target of the
 * fight comes back into sight.
 */
export function look(c) {
  const { me, own, s, skill, time, frame, brain, team, random } = c;
  const { ports, nav, map } = brain;
  // A flashbang's white-out takes the sight and not the ears.
  const blind = own.blindUntil > time;
  const eye = eyeOf(me);
  const clear = (a, b) => ports.traceLine(a, b) >= 1;
  const reach = ENGAGE[bestGun(own)] ?? Infinity;
  const exposed = (s.exposed ??= new Map());
  const visible = (s.visible ??= new Set());
  visible.clear();
  let best = null;
  let bestD = Infinity;
  let kept = null;
  let keptD = Infinity;
  const check = s.defuse && time >= s.defuse.reactAt && time < s.defuse.until && frame.bomb?.state === 'planted' ? frame.bomb.origin : null;
  let occupied = false;
  for (const other of frame.players) {
    if (!other.alive || other.team === me.team || !brain.teams[other.team]) continue;
    const chest = [other.origin[0], other.origin[1], other.origin[2] + (other.ducked ? 4 : 10)];
    const dir = toward(eye, chest);
    const sound = noiseOf(c, other);
    if (sound && dir.distance <= sound.radius) hear(c.bot, other, sound, dir.distance);
    if (blind) continue;
    // A sound this near draws the eye: in the view field its maker is noticed at once. Out of it the sound turns the
    // view (s.noise, watch.js noiseAim) and gives no target: a player does not see what is behind them.
    const heard = (sound?.kind === 'step' && dir.distance <= min(sound.radius, skill.hearing)) || time - (s.shots?.get(other.id) ?? -Infinity) < SHOT_FRESH + skill.reaction;
    const half = other.ducked ? DUCKED_HALF : BODY_HALF;
    const at = (z) => toward(eye, [other.origin[0], other.origin[1], other.origin[2] + z]).pitch;
    if (!inView(c, dir, at(half), at(-half))) continue;
    const hitBy = own.hurt?.by === other.id && time - own.hurt.at < 3;
    if (!clear(eye, eyeOf(other)) && !clear(eye, chest)) continue;
    if (smoked(frame.smokes, eye, chest)) continue;
    visible.add(other.id);
    if (check && distance(other.origin, check) <= 96) occupied = true;
    s.alertAt = time;
    // Seen is not noticed: an enemy near the crosshair at once, one at the edge of the view later.
    let seen = exposed.get(other.id);
    if (!seen) {
      const off = hypot(turn(dir.yaw - me.yaw), dir.pitch - me.pitch);
      const drawn = heard || hitBy || (s.target?.id === other.id && time - s.seenAt < 1);
      seen = { since: time, need: noticeDelay(off, dir.distance, drawn, random) };
      exposed.set(other.id, seen);
    }
    if (time - seen.since < seen.need) continue;
    // The team gets a call, at most each CALL_EVERY seconds: the exact place stays with this bot (`s.target`).
    if (!team.calledLately(other.id, time)) callOut(brain, team, other, me.origin, time);
    (s.firstSeen ??= new Map()).has(other.id) || s.firstSeen.set(other.id, time);
    // Beyond the reach of its weapon a bot calls the enemy and opens no fight, unless that enemy hit it a moment ago.
    if (dir.distance > reach && !hitBy) continue;
    if (dir.distance < bestD) [best, bestD] = [other, dir.distance];
    if (s.target?.id === other.id && time - s.seenAt < 1) [kept, keptD] = [other, dir.distance];
  }
  // The fight stays with its enemy until another one is clearly nearer: each change starts the reaction and the aim anew.
  if (kept && keptD * TARGET_KEEP < bestD) best = kept;
  for (const id of exposed.keys()) if (!visible.has(id)) exposed.delete(id);
  ageNoise(c);
  if (blind) {
    if (me.team === 'CT') bombLook(c, eye, clear, true);
    return;
  }
  // Hit by an enemy it does not see or hear: the eyes go to the side of the hit at once.
  const hit = s.hit;
  s.hit = null;
  if (hit && time - hit.at < 0.5 && !visible.has(hit.id) && (s.noise?.id !== hit.id || time - s.noise.at > 0.5)) {
    s.alertAt = time;
    const yaw = (hit.yaw + random.gauss() * HIT_SIDE_ERROR) * RAD;
    const point = [me.origin[0] + cos(yaw) * HIT_GUESS, me.origin[1] + sin(yaw) * HIT_GUESS, me.origin[2]];
    s.noise = { id: hit.id, at: time, distance: HIT_GUESS, point, kind: 'hit', reactAt: time + skill.reaction * 0.5, attends: true };
  }
  // End a check when the bot sees an empty place at the bomb. The release of the use key makes no sound.
  if (check && !occupied) {
    const at = [check[0], check[1], check[2] + 18];
    // A CT defuses from any side: smoke over one of them can hide it.
    const hides = [[0, 0], [48, 0], [-48, 0], [0, 48], [0, -48]].some(([x, y]) => smoked(frame.smokes, eye, [at[0] + x, at[1] + y, at[2]]));
    if (inView(c, toward(eye, at)) && clear(eye, at) && !hides) s.defuse = null;
  }
  if (me.team === 'CT') bombLook(c, eye, clear);
  if (!best) {
    // A look with nobody in it: the bot's place is clear for the team.
    if (c.every(0.5)) team.cleared(placeAt(nav, map, me.origin), time);
    return;
  }
  s.fresh = s.target?.id !== best.id || time - s.seenAt > 1;
  // The same enemy again within that second: no new fight, and a short new reaction (fight.js seeAgain).
  if (!s.fresh && time - s.seenAt > SEEN_AGAIN) s.again = true;
  s.target = { id: best.id, origin: [...best.origin], velocity: [...best.velocity], eye: best.eye, ducked: best.ducked };
  s.seenAt = time;
  s.lastSeen = [...best.origin];
  s.lastSeenVel = [...best.velocity];
  s.lastSeenEye = best.eye;
}

/**
 * A CT learns of the bomb by its eyes and ears: where it lies, or that a site holds none. A dropped bomb that a CT saw lies
 * there for the team until a CT looks at the place and it is gone: no message tells the CTs of a pick-up. `rests`: two looks saw it
 * at that place, so it is not in its flight.
 */
function bombLook(c, eye, clear, blind = false) {
  const { me, frame, team, time, brain } = c;
  const bomb = frame.bomb;
  const sees = (at) => {
    const to = toward(eye, at);
    return !blind && to.distance < BOMB_SIGHT && inView(c, to) && clear(eye, [at[0], at[1], at[2] + 4]) && !smoked(frame.smokes, eye, at);
  };
  // The eyes come first: the place of a bomb that no CT sees must not tell that the old place is empty, or that it is not.
  if (bomb?.state === 'dropped' && sees(bomb.origin)) {
    const known = team.bomb?.state === 'dropped' ? team.bomb.point : null;
    if (!known || distance(known, bomb.origin) > 0) team.bomb = { state: 'dropped', point: [...bomb.origin], site: null, time, rests: false };
    else if (time > team.bomb.time) team.bomb.rests = true;
    return;
  }
  if (team.bomb?.state === 'dropped' && sees(team.bomb.point)) team.bomb = null;
  if (bomb?.state !== 'planted' || (team.bomb?.state === 'planted' && team.bomb.point)) return;
  if (sees(bomb.origin) || distance(eye, bomb.origin) < BEEP_EARSHOT) {
    team.bomb = { state: 'planted', point: [...bomb.origin], site: siteOf(brain, bomb.origin), time };
    return;
  }
  if (team.bomb?.state !== 'planted') return;
  // In a site with no bomb in sight or earshot: not this one (the beep carries over a whole site). With one site
  // left, it is that one.
  brain.map.bombSites.forEach((site, k) => {
    const mid = [(site.mins[0] + site.maxs[0]) / 2, (site.mins[1] + site.maxs[1]) / 2, site.mins[2] + 36];
    if (hypot(mid[0] - me.origin[0], mid[1] - me.origin[1]) < SITE_CHECK && abs(mid[2] - me.origin[2]) < 200) team.noBomb.add(k);
  });
  const open = brain.map.bombSites.map((_, k) => k).filter((k) => !team.noBomb.has(k));
  if (open.length === 1) team.bomb.site = open[0];
}

/** Floor items in view within `range`. Keep a known item in view at the feet during the last step. */
export function seenDrops(c, range = 450) {
  const { me, own, frame, time, brain, s } = c;
  if (own.blindUntil > time || !frame.drops?.length) return [];
  const eye = eyeOf(me);
  return frame.drops.filter(({ point, id }) => {
    const dir = toward(eye, point);
    // A glance down at an item near the feet is no turn of the head: 50 degrees in place of the picture's height.
    if (dir.distance > range || abs(dir.pitch - me.pitch) > 50 || !inView(c, dir, -Infinity, Infinity)) {
      if (s.pickup !== id || flat(me.origin, point) > 64) return false;
    }
    return brain.ports.traceLine(eye, point) >= 1 && !smoked(frame.smokes, eye, point);
  });
}

/** Between looks, use only the last velocity in sight. The feed tells when the target dies. */
export function track(c) {
  const { s, time, brain } = c;
  if (!s.target) return;
  if (!brain.census.byId.get(s.target.id)?.alive) {
    s.target = null;
    s.lastSeen = null;
    return;
  }
  const age = time - s.seenAt;
  if (!s.lastSeen || age <= 0 || age > c.lookEvery * 1.5) return;
  for (let k = 0; k < 3; k++) s.target.origin[k] = s.lastSeen[k] + s.target.velocity[k] * age;
}

/**
 * What this bot knows of the bomb: {state, point, site, mine, carrier, explodeAt, defuser, defuseHeard}, or null.
 * A T knows its team's bomb (the radar shows it). A CT knows a plant from the call, and the place only once the
 * team saw or heard it. It knows a dropped bomb from the sight of a CT, and not that a T took it since (bombLook).
 * Every player can count the bomb's seconds from the call.
 */
export function bombFor(c) {
  const { me, frame, team } = c;
  const bomb = frame.bomb;
  if (!bomb) return null;
  if (me.team === 'T') {
    if (bomb.state !== 'carried' && bomb.state !== 'dropped' && bomb.state !== 'planted') return null;
    const check = c.s.defuse;
    const defuseHeard = Boolean(check && bomb.state === 'planted' && c.enemyCount && c.time >= check.reactAt && c.time < check.until);
    return {
      state: bomb.state, point: bomb.origin, site: bomb.state === 'planted' ? team.bomb?.site ?? null : null, mine: bomb.carrier === me.id,
      carrier: bomb.carrier, explodeAt: bomb.explodeAt ?? null, defuser: null, defuseHeard,
    };
  }
  const known = team.bomb;
  if (!known || (known.state !== bomb.state && known.state !== 'dropped')) return null;
  const planted = known.state === 'planted';
  return {
    state: known.state, point: known.point, site: known.site, mine: false, carrier: null,
    explodeAt: planted ? bomb.explodeAt : null, defuser: planted ? bomb.defuser ?? null : null, defuseHeard: false,
  };
}

/** The T that has the bomb and that the brain does not drive (a person), or null. The Ts see both on their radar. */
export function personWithBomb(brain) {
  const bomb = brain.now.bomb;
  const p = bomb?.state === 'carried' ? brain.census.T.players.find((q) => q.id === bomb.carrier) : null;
  return p?.alive && !p.own ? p : null;
}

/**
 * The bot of this brain with the shortest way to a point (the Ts see each other and their bomb on the radar), or
 * null. A teammate that the brain does not drive (a person) may never go there, so it does not count. `before` is
 * the last answer: it stays until another bot is CLOSER units nearer.
 */
export function nearestMate(nav, mates, point, before = null) {
  const to = nearestNode(nav, [point[0], point[1], point[2] + 36], 4, 96);
  const ways = to >= 0 ? distancesTo(nav, to) : null;
  let best = null;
  let bestD = Infinity;
  for (const p of mates) {
    if (!p.alive || !p.own) continue;
    const n = ways ? nearestNode(nav, p.origin, 3, 48) : -1;
    // With no floor or no way the straight line counts, after every bot with a way.
    const d = (n >= 0 && ways[n] < Infinity ? ways[n] : NO_WAY + distance(p.origin, point)) - (p.id === before ? CLOSER : 0);
    if (d < bestD) [best, bestD] = [p, d];
  }
  return best;
}
