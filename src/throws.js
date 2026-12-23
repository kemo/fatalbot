// The throw on the run: when, where and how a bot throws an HE grenade or a flashbang with no lineup of the map. All
// constants come from the throws of recorded players (docs/measures/2026-12-22-grenades.md).
//
// A bot throws for one of two reasons. It answers a call of its team: an enemy that went out of sight a moment ago. Or
// it meets the enemy: before the first contact, the place where the enemy's run is at the second of the burst. Its way
// does not change for a throw: the grenade comes out, the view turns, the run goes on.

import { PI, abs, atan2, cos, distance, eyeOf, flat, hypot, sin, turn, RAD } from './geometry.js';
import { FUSE, NEAR_MATE, WEAPON_OF, flight, throwOf } from './grenades.js';
import { RUN, nearestSite, runsOf, siteInfo, waysIn } from './sites.js';
import { drawOf } from './weapons.js';

/** The kinds that a bot throws on its run, the first choice first. A smoke is for a rush only (smokeAim). */
const KINDS = ['he', 'flash'];
/** The same as weapons: what a bot buys for these throws (buy.js). A smoke is bought for a rush. */
export const THROWN = new Set(KINDS.map((kind) => WEAPON_OF[kind]));
// A throw goes this far (units, level): the players' 10th to 90th part.
const LEAST = 480;
const MOST = 1350;
// No throw with an enemy called within this distance of the bot in the last NEAR_SECONDS, or seen by it in the last CALM.
const NEAR = 600;
const NEAR_SECONDS = 5;
const CALM = 1.5;
// The answer to a call: the call is this old at most. The players' middle is 2 s, and 6.5 s the 90th part.
const ANSWER = 5;
// The burst comes this long after the enemy's run gets to the place: the earliest and the best. The CTs' HE before the
// first contact: 25% before -0.5 s, the middle 1.4, 25% after 6.5. Their flashbangs: the middle -0.2. The last two: this
// long after the enemy's run gets to the front, before the first contact and after it.
const MEET = { he: [-0.5, 1.4, 6, 16], flash: [-2, 0, 6, 16] };
// The attackers wait this far behind the front (s of their run), and the places lie this far about that (s).
const BEHIND = 0.7;
const SPREAD = 1.5;
// From the first tick of a throw to the release (s), without the draw: the pin, and the turn of the view.
const PIN = 0.5;
const PRESS = 0.15;
// With the pin out, the bot waits this long for its view, then puts the grenade away.
const PIN_LONGEST = 1.2;
// An HE goes off this near the place at most. A flashbang goes off in sight of the place, this near it at most.
const HE_REACH = 200;
const FLASH_REACH = 800;
// A flashbang that goes off this near a teammate in its sight blinds it for 0.7 s or more (hold = (4 - d / 375) / 1.5).
const FLASH_MATE = 1100;
// The throw from the bot's place at the release may go off this far from the burst that it chose (units).
const DRIFT = 160;
// A grenade that passes this near the middle of a teammate's box strikes it and falls short (units, level and up).
const STRIKES = [24, 40];
// Two throws of one kind of a team go to places this far apart, or this long apart (s).
const APART = 350;
const AGAIN = 6;
// A bot looks for a throw each LOOK_EVERY s, with a fan of throws toward one of the first PLACES places, and rests after
// a throw or a failed one.
const LOOK_EVERY = 0.4;
const PLACES = 12;
const FAN_YAW = [-9, 0, 9];
const FAN_PITCH = [-52, -42, -33, -25, -17, -9, -1, 8];
// The smoke of a rush lies on the line between a post and a way in, SMOKE_POST units from the post, and cuts each line that passes
// it within SMOKE_CUTS. The recorded ones: 260 units from a post and 291 from a way in, 5 s before the Ts are at the site
// (docs/measures/2026-12-23-situations.md).
const SMOKE_POST = 260;
const SMOKE_CUTS = 100;
// Later than this in the round (s) the Ts of a rush are in the site.
const SMOKE_LATEST = 18;
const REST = 1.5;
const REST_FAILED = 3;
// The count of the grenades shows a throw this long after the key went up at most (s): a real server answers some frames later.
const LET_SECONDS = 0.3;
// The view turns to the throw at most this fast (degrees a second), and lets go this close to it (degrees).
const TURN = 300;
const ON_VIEW = 1.5;
// The flights of a search take a longer step than the engine: four times the speed, some units of error.
const COARSE = 0.04;
// A bot slower than this at the pin throws from a stand: its feet wait for the throw (units a second).
const SLOW = 60;
// The seconds between two corrections of the view while the pin is out.
const CORRECT = 0.1;
// A bot looks this far along its run for the burst of an HE of its team (s).
const WAIT_AHEAD = 0.3;
const EYE = 17;

const count = (own, key) => own.weapons[key]?.count ?? (own.weapons[key] ? 1 : 0);

/** Where a throw of `kind` from `eye` with the run `run` and this view goes off. */
function burstOf(ports, kind, eye, run, yaw, pitch) {
  const t = throwOf(eye, yaw, pitch, run);
  return flight(ports, kind, t.from, t.velocity, COARSE).point;
}

/** The view near `view` whose throw goes off nearest `point`: {yaw, pitch, miss}. `spans`: the steps of the search. */
function correct(ports, kind, eye, run, point, view, spans) {
  let best = { ...view, miss: Infinity };
  const tryAt = (yaw, pitch) => {
    const miss = distance(burstOf(ports, kind, eye, run, yaw, pitch), point);
    if (miss < best.miss) best = { yaw, pitch, miss };
  };
  tryAt(view.yaw, view.pitch);
  for (const span of spans) {
    const { yaw, pitch } = best;
    for (const [dy, dp] of [[span, 0], [-span, 0], [0, span], [0, -span]]) tryAt(yaw + dy, pitch + dp);
  }
  return best;
}

/** The yaw of a throw to `point` that takes the bot's own run out of the way of the grenade (at about 600 units a second). */
function yawFor(eye, run, point) {
  const to = [point[0] - eye[0], point[1] - eye[1]];
  const across = (to[0] * run[1] - to[1] * run[0]) / (hypot(to[0], to[1]) || 1);
  return ((atan2(to[1], to[0]) - across / 600) * 180) / PI;
}

/**
 * The places of the enemy that a bot at `o` can throw `kind` at, the best first: [{point, why}]. `o` is the bot's place
 * at the release, `lead` seconds from now.
 */
function placesFor(c, kind, o, lead) {
  const { me, team, time, brain, s } = c;
  const inReach = (p) => flat(p, o) > LEAST && flat(p, o) < MOST;
  const out = [];
  for (const g of team.enemiesSeen(time, ANSWER)) if (inReach(g.point)) out.push({ point: g.point, why: 'answer' });
  // With the bomb down the enemy is not on its way in any more.
  if (out.length || team.bomb?.state === 'planted') return out;
  const contact = team.firstKill !== null || team.enemies.size > 0;
  const burst = time - s.liveAt + lead + FUSE;
  const [early, best, last, later] = MEET[kind];
  const late = contact ? later : last;
  const meet = [];
  if (me.team === 'CT') {
    brain.map.bombSites.forEach((_, k) => {
      for (const { floors, front } of waysIn(brain, k)) {
        // The attackers run to the front and wait behind it.
        const there = Math.min(burst - best, front - BEHIND);
        for (const f of floors) if (burst - f.at > early && burst - front < late && abs(f.at - there) < SPREAD && inReach(f.point)) meet.push({ point: f.point, why: 'meet', off: abs(f.at - there) });
      }
    });
  } else {
    // A T throws at the posts of the site that its team goes to, once the defenders are there.
    const site = team.plan?.site ?? nearestSite(brain, o);
    const runs = runsOf(brain);
    if (site < 0 || !runs) return out;
    for (const post of siteInfo(brain, site).posts) if (!post.late && burst > runs.CT[post.node] / RUN && inReach(post.point)) meet.push({ point: post.point, why: 'meet', off: abs(flat(post.point, o) - 950) });
  }
  return meet.sort((a, b) => a.off - b.off).slice(0, PLACES);
}

/** True when a burst of `kind` at `point` hurts no teammate and repeats no throw of the team. */
function fits(c, kind, point) {
  const { me, team, time, mates } = c;
  const { ports } = c.brain;
  const harms = (o) => {
    const d = distance(o, point);
    return d < NEAR_MATE[kind] || (kind === 'flash' && d < FLASH_MATE && ports.traceLine([point[0], point[1], point[2] + 2], [o[0], o[1], o[2] + EYE]) >= 1);
  };
  // A teammate counts where it stands and where its run takes it until the burst.
  const ahead = (p) => [p.origin[0] + p.velocity[0] * FUSE, p.origin[1] + p.velocity[1] * FUSE, p.origin[2]];
  if (mates.some((p) => p.alive && p.id !== me.id && (harms(p.origin) || harms(ahead(p))))) return false;
  return !team.throws.some((t) => t.kind === kind && time - t.at < AGAIN && flat(t.point, point) < APART);
}

/** What a burst of `kind` at `point` is worth against an enemy at `place`: 0 for nothing, 1 for the most. */
function worth(ports, kind, point, place) {
  const d = distance(point, place);
  if (kind === 'he') return Math.max(0, 1 - d / HE_REACH);
  return d < FLASH_REACH && ports.traceLine([point[0], point[1], point[2] + 2], [place[0], place[1], place[2] + EYE]) >= 1 ? 1 - d / (FLASH_REACH * 1.2) : 0;
}

/**
 * The best throw of `kind` with the release in `lead` seconds: {point (of the burst), yaw, pitch, why}, or null. A fan of
 * throws toward one of the places, and the burst that is worth the most.
 */
function aimFor(c, kind, lead) {
  if (kind === 'smoke') return smokeAim(c, lead);
  const { me, brain, random } = c;
  const { ports } = brain;
  const eye = eyeOf(me);
  const run = [me.velocity[0], me.velocity[1], 0];
  const ahead = [eye[0] + run[0] * lead, eye[1] + run[1] * lead, eye[2]];
  // The run turns before a wall: then the throw is tried from here.
  const from = ports.traceLine(eye, ahead) >= 1 ? ahead : eye;
  // The place of a call that is in sight and empty needs no grenade.
  const places = placesFor(c, kind, from, lead).filter((p) => p.why !== 'answer' || ports.traceLine(eye, [p.point[0], p.point[1], p.point[2] + EYE]) < 1);
  if (!places.length) return null;
  const yaw = yawFor(from, run, places[Math.floor(random() ** 2 * places.length)].point);
  let best = null;
  for (const dy of FAN_YAW) {
    for (const pitch of FAN_PITCH) {
      const point = burstOf(ports, kind, from, run, yaw + dy, pitch);
      let value = 0;
      let why = null;
      for (const p of places) {
        const v = worth(ports, kind, point, p.point);
        if (v > value) [value, why] = [v, p.why];
      }
      if (value <= (best?.value ?? 0) || !fits(c, kind, point)) continue;
      // The bot must not look into its own flashbang, nor stand in the burst of its own HE.
      if (kind === 'flash' ? ports.traceLine(from, point) >= 1 : distance(from, point) < NEAR_MATE.he) continue;
      best = { value, why, point: [...point], yaw: yaw + dy, pitch };
    }
  }
  return best;
}

/** The lines from the posts of site `k` to the ways in that they watch: [{a, b, point (of a smoke that cuts it)}]. */
function linesOf(brain, k) {
  const info = siteInfo(brain, k);
  return (info.lines ??= info.posts.flatMap((post) => info.entries.filter((_, i) => post.sees[i]).map((b) => {
    const a = post.point;
    const part = Math.min(0.5, SMOKE_POST / (flat(a, b) || 1));
    return { a, b, point: a.map((v, i) => v + (b[i] - v) * part) };
  })));
}

/** How far the level point `p` lies from the line a - b. */
function offLine(p, { a, b }) {
  const [x, y] = [b[0] - a[0], b[1] - a[1]];
  const part = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1)));
  return hypot(a[0] + x * part - p[0], a[1] + y * part - p[1]);
}

/** The throw of a smoke in a rush: the one that cuts the most lines of the posts to the ways in. As aimFor. */
function smokeAim(c, lead) {
  const { me, team, brain, random } = c;
  const eye = eyeOf(me);
  const run = [me.velocity[0], me.velocity[1], 0];
  const ahead = [eye[0] + run[0] * lead, eye[1] + run[1] * lead, eye[2]];
  const from = brain.ports.traceLine(eye, ahead) >= 1 ? ahead : eye;
  const lines = linesOf(brain, team.plan.site);
  const near = lines.filter(({ point }) => flat(point, from) > LEAST && flat(point, from) < MOST);
  if (!near.length) return null;
  const yaw = yawFor(from, run, near[Math.floor(random() * near.length)].point);
  let best = null;
  for (const dy of FAN_YAW) {
    for (const pitch of FAN_PITCH) {
      const point = burstOf(brain.ports, 'smoke', from, run, yaw + dy, pitch);
      const value = lines.filter((line) => abs(line.a[2] - point[2]) < 150 && offLine(point, line) < SMOKE_CUTS).length;
      if (value > (best?.value ?? 0) && fits(c, 'smoke', point)) best = { value, why: 'rush', point: [...point], yaw: yaw + dy, pitch };
    }
  }
  return best;
}

/** True with an enemy near or a moment ago, or in the white of a flashbang: the gun stays in the hand. */
function danger({ me, own, s, team, time }) {
  if (time - s.seenAt < CALM || time - (own.hurt?.at ?? -Infinity) < CALM || own.blindUntil > time) return true;
  if (s.noise && time - s.noise.at < NEAR_SECONDS && flat(s.noise.point, me.origin) < NEAR) return true;
  return team.enemiesSeen(time, NEAR_SECONDS).some((g) => flat(g.point, me.origin) < NEAR);
}

/** True while the gun in the hand has no round to fire or loads: a grenade would end the reload. */
const loads = ({ me, own }) => own.reloading || (own.weapons[me.weapon]?.clip === 0 && own.weapons[me.weapon].reserve > 0);

/** A throw to make now, or null: {kind, key (its weapon), aim (aimFor), since, pin, letAt (the key went up), count (in the pocket)}. */
function choose(c) {
  const { own, s, team, time, random } = c;
  if (time < (s.throwAt ?? 0) || !c.every(LOOK_EVERY)) return null;
  const kinds = [...KINDS, ...(team.plan?.rush && time - s.liveAt < SMOKE_LATEST ? ['smoke'] : [])].filter((kind) => count(own, WEAPON_OF[kind]) > 0);
  if (!kinds.length || loads(c) || danger(c)) return null;
  const kind = kinds[Math.floor(random() * kinds.length)];
  const key = WEAPON_OF[kind];
  const aim = aimFor(c, kind, drawOf(key) + PIN);
  return aim && { kind, key, aim, since: time, pin: null, letAt: null, count: count(own, key) };
}

/**
 * True when the keys of this bot take it into the burst of an HE of its team, its own too: it waits for the burst, as on
 * the call. The keys count and not the speed: a bot that stands would start again at once.
 */
export function waitsForBurst({ me, team, time }, cmd) {
  const o = me.origin;
  const way = cmd.yaw * RAD + atan2(-cmd.side, cmd.forward);
  const ahead = hypot(cmd.forward, cmd.side) * RUN * WAIT_AHEAD;
  const next = [o[0] + cos(way) * ahead, o[1] + sin(way) * ahead, o[2]];
  return team.throws.some((t) => t.kind === 'he' && time - t.at <= FUSE && distance(next, t.point) < Math.min(NEAR_MATE.he, distance(o, t.point)));
}

/** Tells the team of a grenade that the bot `id` let go at `time`, or that fell from its hand: it goes off at `point`. */
function tell(team, id, { kind, aim }, point, time) {
  team.throws.push({ kind, point, at: time, why: aim.why });
  if (kind === 'flash') team.flashes.push({ point, until: time + FUSE + 0.2, by: id });
}

const justLet = (t, time) => t.letAt !== null && time - t.letAt <= LET_SECONDS;

/** The key went up a moment ago: true once the count shows the throw, and the team hears of it. In a fight too. */
function flew({ me, own, s, team, time, dt, bot, brain }) {
  const t = s.throw;
  if (!justLet(t, time) || count(own, t.key) >= t.count) return false;
  // A server that answered late threw from a place further on: the bot looks again where it goes.
  if (time - t.letAt > dt * 1.5) {
    const eye = eyeOf(me);
    const now = throwOf([eye[0] - me.velocity[0] * dt, eye[1] - me.velocity[1] * dt, eye[2]], me.yaw, me.pitch, me.velocity);
    t.aim.point = [...flight(brain.ports, t.kind, now.from, now.velocity).point];
  }
  tell(team, bot.id, t, t.aim.point, time);
  return true;
}

/**
 * A bot that dies with the pin out drops the grenade live: the team hears of it. When the key went up a moment ago, nobody
 * knows whether the game had the throw before the death: the team hears of both places.
 */
export function dropThrow(bot, team, origin, time) {
  const t = bot.s.throw;
  if (t && t.pin !== null) {
    tell(team, bot.id, t, [...origin], time);
    if (justLet(t, time)) tell(team, bot.id, t, t.aim.point, time);
  }
  bot.s.throw = null;
}

/** The end of a throw: the gun comes back (brain.js), and the bot looks for no other one for `rest` seconds. */
function end(c, rest) {
  c.s.throw = null;
  c.s.throwAt = c.time + rest;
  return false;
}

/** Turns the view of the command to (yaw, pitch) and keeps the way of the feet: the keys follow the view. */
function turnView(me, cmd, yaw, pitch, dt) {
  const way = cmd.yaw * RAD + atan2(-cmd.side, cmd.forward);
  const speed = hypot(cmd.forward, cmd.side);
  const dy = turn(yaw - me.yaw);
  const dp = pitch - me.pitch;
  const off = hypot(dy, dp);
  const k = off > TURN * dt ? (TURN * dt) / off : 1;
  cmd.yaw = turn(me.yaw + dy * k);
  cmd.pitch = me.pitch + dp * k;
  if (speed > 0) {
    cmd.forward = cos(way - cmd.yaw * RAD) * speed;
    cmd.side = -sin(way - cmd.yaw * RAD) * speed;
  }
  return off * (1 - k);
}

/**
 * The throw of this bot: it chooses one, draws the grenade, turns the view and lets go, all on the bot's way. True while
 * the grenade holds the bot's hand. `free`: no fight, no bomb and no other task has the hands.
 */
export function runThrow(c, cmd, free) {
  const { me, own, s, time, dt, brain, mates } = c;
  if (s.throw && flew(c)) return end(c, REST);
  // A fight takes the hand at once. A key that went up a moment ago can still be a throw.
  if (s.throw && !free) return justLet(s.throw, time) ? false : end(c, REST_FAILED);
  if (!free || s.liveAt === undefined) return false;
  s.throw ??= choose(c);
  const t = s.throw;
  if (!t) return false;
  // The key went up and the game did not answer yet: nothing takes this throw back, and the view stays on it (flew).
  if (t.letAt !== null) {
    if (!justLet(t, time)) return end(c, REST_FAILED);
    cmd.attack = cmd.attack2 = cmd.reload = false;
    if (t.stands) cmd.forward = cmd.side = 0;
    turnView(me, cmd, t.aim.yaw, t.aim.pitch, dt);
    return true;
  }
  // The grenade is gone and the bot did not let it go, or an enemy came near before the pin was out.
  if (count(own, t.key) < t.count || (t.pin === null && danger(c))) return end(c, REST_FAILED);
  cmd.attack = cmd.attack2 = cmd.reload = false;
  if (me.weapon !== t.key) {
    cmd.weapon = t.key;
    t.inHand = null;
    return time - t.since > 2 ? end(c, REST_FAILED) : true;
  }
  cmd.weapon = undefined;
  t.inHand ??= time;
  if (time - t.inHand < drawOf(t.key)) return true;
  if (t.pin === null) {
    // The run may have turned since the choice: the throw is chosen again from here.
    t.aim = aimFor(c, t.kind, PIN);
    if (!t.aim) return end(c, REST_FAILED);
    t.pin = t.fixed = time;
    t.miss = 0;
    t.stands = hypot(me.velocity[0], me.velocity[1]) < SLOW;
  }
  const held = time - t.pin;
  if (held > PIN_LONGEST) return end(c, REST_FAILED);
  if (time - t.fixed >= CORRECT) {
    const lead = Math.max(0, PIN - held);
    const eye = eyeOf(me);
    const run = [me.velocity[0], me.velocity[1], me.onGround ? 0 : me.velocity[2]];
    const view = correct(brain.ports, t.kind, [eye[0] + run[0] * lead, eye[1] + run[1] * lead, eye[2]], run, t.aim.point, t.aim, t.miss > DRIFT ? [12, 6, 3] : [2.5]);
    [t.aim.yaw, t.aim.pitch, t.miss, t.fixed] = [view.yaw, view.pitch, view.miss, time];
  }
  if (t.stands) cmd.forward = cmd.side = 0;
  const off = turnView(me, cmd, t.aim.yaw, t.aim.pitch, dt);
  // The key stays down until the view is on the throw: the game throws when it comes up, half a second after the pin.
  let ready = held >= PIN && off < ON_VIEW && me.onGround && t.miss <= DRIFT;
  if (ready) {
    // The search flies with coarse steps, and an edge can turn the real flight away. The last look takes the step of the engine.
    const now = throwOf(eyeOf(me), me.yaw, me.pitch, me.velocity);
    let struck = false;
    const strikes = (at) => { struck ||= mates.some((p) => p.alive && p.id !== me.id && flat(p.origin, at) < STRIKES[0] && abs(p.origin[2] - at[2]) < STRIKES[1]); };
    const { point } = flight(brain.ports, t.kind, now.from, now.velocity, undefined, strikes);
    // The bot stops before its own burst (waitsForBurst): the place where it can stand counts too.
    const stop = [me.origin[0] + me.velocity[0] * WAIT_AHEAD, me.origin[1] + me.velocity[1] * WAIT_AHEAD, me.origin[2]];
    ready = !struck && distance(point, t.aim.point) <= DRIFT && (t.kind !== 'he' || Math.min(distance(point, me.origin), distance(point, stop)) >= NEAR_MATE.he);
    if (ready) {
      t.aim.point = [...point];
      if (!fits(c, t.kind, point)) return end(c, REST_FAILED);
    }
  }
  cmd.attack = held < PRESS || !ready;
  if (!cmd.attack) t.letAt = time;
  return true;
}
