// The brain: one for a match, for every bot of both teams that it drives. A host gives it the map once, a frame
// each tick, and takes a command for each bot (spec 02). The order of a tick follows the bot of csbih-player
// (bot.js command): look, decide, fight or look about, walk, the hand's small rules, the bomb.

import { planPosts } from './angles.js';
import { planCamp } from './camp.js';
import { abs, eyeOf, forwardOf, hypot, max, turn, yawTo } from './geometry.js';
import { seeded } from './random.js';
import { navOf, searchCount } from './nav.js';
import { placesOf } from './places.js';
import { Team } from './team.js';
import { THREAT_RANGE, census, listen, look, track } from './senses.js';
import { lookAt } from './aim.js';
import { noiseAim, restLook, viewOpen } from './watch.js';
import { giveUp, leaveLadder, makeWay, restStuck, walkTo } from './walk.js';
import { boltCover, countShots, fight, refills, scopeClock, seeAgain, startFight } from './fight.js';
import { duckTap, flinch, idleJump, jumpOut, openAngle, sideStep } from './moves.js';
import { decide, forgetGoal, tradersOf } from './tactics.js';
import { buyList } from './buy.js';
import { flashToAvoid, lineupThrow } from './grenades.js';
import { dropThrow, runThrow, waitsForBurst } from './throws.js';
import { giveRoom, initiative, linksOf } from './roles.js';
import { planRound, updatePlan } from './plan.js';
import { steerRoute } from './route.js';
import { longPosts, siteWays, stagePlaces } from './sites.js';
import { idleCommand } from './contract.js';
import { bestGun, drawOf, isGrenade, isMelee, isPistol, isPrimary, isSniper } from './weapons.js';

/** A player of no special skill: the motor profile of the reference bots (csbih-player bot.js DEFAULT_PROFILE). */
export const DEFAULT_PROFILE = {
  // Seconds from the first sight of an enemy to the first shot.
  reaction: 0.28,
  // Degrees a second the view turns at most; the spring of looking about.
  turnSpeed: 900,
  lookSpring: 60,
  // The hand in a fight (aim.js hand): its tremor in degrees, and a factor on the time of its moves.
  tremor: 0.15,
  handTime: 1,
  // A factor on the slow drift of the crosshair to the side in a fight (aim.js). 1 is nearer to the players and costs rounds: the
  // owner chose half (docs/measures/2026-12-23-situations.md).
  drift: 0.5,
  // The part of the recoil that the bot pulls back down, 0 to 1.
  recoilControl: 0.6,
  // The part of the aim that goes to the head and not the chest.
  headAim: 0.3,
  // Degrees each side of the view in which the bot notices an enemy: the sides of a 16:9 picture of the Player (a 4:3
  // one shows 45). The distance at which a run draws its eye at once (four times as far a shot).
  fov: 53,
  hearing: 350,
  // The share of the contacts that the player pushes: 0.2 is a middling player of the demos (tactics.js will).
  aggression: 0.2,
  // Shots in a burst far away and near; the part of the fights fought moving and ducked.
  burstFar: 3,
  burstNear: 8,
  moveInFight: 0.25,
  duckInFight: 0.2,
  // On a way: the part of the time walked (shift), the part of the run time with the knife out, the jumps a
  // minute of the live play, and the part of the flat jumps that follow another in a chain of bunny hops. The
  // last three, and the two after them, are the middle of the players of the demos
  // (docs/measures/2026-11-13-feet.md; the knife: docs/measures/2026-12-02-feet-and-knife.md).
  walkShare: 0.2,
  knifeRun: 0.32,
  jumpRate: 2.9,
  hopChain: 0.17,
  // The taps of the duck a minute out of a fight (the duck on the mouse wheel, moves.js duckTap).
  duckTaps: 1.3,
  // The seconds of side steps in a fight for each change of the side (moves.js fightStep).
  strafeBeat: 0.9,
};

// How often a team looks at its plan again, in seconds.
const PLAN_EVERY = 1;
// How often a bot looks for enemies, in seconds; how long it remembers one it no longer sees.
const LOOK_EVERY = 0.05;
const MEMORY = 2.5;
// The same for a player at the bomb with the use key: an enemy that went out of sight does not keep it from the
// defuse. With less than DEFUSE_LAST seconds of the defuse left, it does not let go of the key for a fight.
const DEFUSE_MEMORY = 0.3;
const DEFUSE_LAST = 1;
// With less of the round's clock left (s) a plant that stops cannot start again: the plant, and the fight. A plant that
// the clock ends first is no reason to leave a fight.
const PLANT_LAST = 5;
const PLANT_SECONDS = 3;
const PLANT_START = 0.05;
// Seconds without an enemy after which a pistol drawn in a fight goes back for the rifle.
const RIFLE_BACK = 2;
// A sniper holds its scope this long (s) after the last sight of an enemy, and with the feet not in a fight.
const SCOPE_HOLD = 1;
// A player that holds an angle with a sniper rifle looks through the scope: the recorded players have it up in 76% of
// the first second of a stand and in 90% after 4 s (docs/measures/2026-12-22-awp.md). The line of the view is this
// long at least (units), the view this near to it (degrees), and the feet are this slow (units a second).
const ANGLE_LINE = 600;
const ANGLE_VIEW = 3;
const ANGLE_STILL = 15;
// A call of the team within this many seconds counts as a sign of an enemy near (senses.js THREAT_RANGE).
const THREAT_CALL = 5;
// A run: over this speed (units a second), as a profile counts the run time of its player. A bot starts a match
// with this many seconds of run on its count, as if it came from a round before: the knife can come out in its
// first round.
const RUN_SPEED = 150;
const RUN_BEFORE = 15;
// On the route of a player a bot holds the knife as that player did, but not this soon after a sign of an enemy near.
const ALERT_SECONDS = 8;
// The tasks that the round waits for, and the seconds of the round clock under which every run is one.
const HURRY = new Set(['fetch', 'search', 'escape', 'stop-defuse', 'guard', 'lineup', 'pickup', 'loot']);
const HURRY_CLOCK = 30;
// The tasks with no throw on the run: the hands or the seconds are for something else.
const NO_THROW = new Set(['escape', 'trade', 'fetch', 'loot', 'stop-defuse']);
// The tasks that go for the place of an enemy.
const ANGLED = new Set(['hunt', 'trade']);
// A bot buys this long after the round's start, as a hand goes through the menu.
const BUY_AFTER = [0.4, 2.5];
// The money of the first round of a half (dollars).
const START_MONEY = 800;

function midOf(spawns, team) {
  const own = spawns.filter((s) => s.team === team);
  if (!own.length) return null;
  return [0, 1, 2].map((k) => own.reduce((n, s) => n + s.origin[k], 0) / own.length);
}

/**
 * Counts the round of the half and the lost rounds in a row, for the call of a rush. In the first round of a half no bot has more
 * than the start money. Only the Ts count: they do not know the money of the CTs.
 */
function countRound(brain) {
  const { half } = brain;
  const own = brain.census.T.players.filter((p) => p.own);
  if (own.length && own.every((p) => p.own.money <= START_MONEY && !Object.keys(p.own.weapons).some(isPrimary))) brain.half = { round: 1, row: { T: 0, CT: 0 }, won: null };
  else {
    const { won } = half;
    const row = won ? { T: won === 'T' ? 0 : half.row.T + 1, CT: won === 'CT' ? 0 : half.row.CT + 1 } : half.row;
    brain.half = { round: half.round + 1, row, won: null };
  }
}

/**
 * Makes a brain for a map. `ports` are the host's queries (spec 02); `seed` gives the random of every bot; `retake`
 * a retake server, where a CT plays on while a defuse can end in time.
 * Use: `join(id)` for each bot, then each tick `frame(f)` once and `think(id)` for each bot.
 */
export function createBrain({ map, ports, seed = 1, retake = false }) {
  const nav = navOf(map.nav, ports);
  const brain = {
    map, ports, nav, seed,
    // Retakes: every round starts with the bomb planted and nobody buys, so a CT gives the round up only where no
    // defuse can end in time (tactics.js retake).
    retake,
    random: seeded(seed),
    teams: { T: new Team('T', seeded(seed).fork(-1)), CT: new Team('CT', seeded(seed).fork(-2)) },
    bots: new Map(),
    joined: 0,
    tick: 0,
    round: null,
    // The score as the last frame had it, and the side that won the last round (null while no frame told).
    score: null,
    lastWinner: null,
    // The half: its round, the rounds that each side lost in a row, the winner of the round that runs (rush.js).
    // A brain that starts in the middle of a half is not in its first round.
    half: { round: 1, row: { T: 0, CT: 0 }, won: null },
    now: null,
    census: null,
    // The weapon of the last hit that each player took: a bot reads its own (senses.js listen).
    hits: new Map(),
    spawnMid: { T: midOf(map.spawns, 'T'), CT: midOf(map.spawns, 'CT') },

    /**
     * A bot takes the player `id`. `profile` overrides DEFAULT_PROFILE. `route(seconds)` is the route of a recorded
     * player that the bot plays on for, on the clock of the frames, for the round of the join (route.js).
     */
    join(id, { profile = {}, route = null, hand = null } = {}) {
      const index = brain.joined++;
      // `hand`: the seconds of the bot's runs in this match, and those of them with the knife out (walk.js runHand). A
      // host whose bots leave and join again in a match gives the old one back.
      const bot = { id, index, side: null, skill: { ...DEFAULT_PROFILE, ...profile }, random: seeded(seed).fork(index + 1), s: newState(), c: null, route, routeRound: null, hand: hand ?? { run: RUN_BEFORE, knife: 0 } };
      bot.initiative = initiative(brain, id, bot.skill);
      bot.c = { brain, bot, skill: bot.skill, random: bot.random, every: (seconds) => (brain.tick + index) % Math.max(1, Math.round(seconds / brain.now.dt)) === 0 };
      brain.bots.set(id, bot);
      return bot;
    },

    leave(id) {
      brain.bots.delete(id);
      for (const team of Object.values(brain.teams)) team.free(id);
    },

    /** The frame of this tick, before any think: the round, the sounds and what the game tells a whole team. */
    frame(frame) {
      brain.tick++;
      brain.now = frame;
      brain.census = census(frame);
      for (const bot of brain.bots.values()) bot.side = brain.census.byId.get(bot.id)?.team ?? bot.side;
      const score = frame.round.score ?? null;
      if (score) {
        if (brain.score) for (const side of ['T', 'CT']) if (score[side] > brain.score[side]) brain.lastWinner = brain.half.won = side;
        brain.score = { T: score.T, CT: score.CT };
      }
      if (frame.round.number !== brain.round) {
        brain.round = frame.round.number;
        countRound(brain);
        brain.hits.clear();
        // Before the plan: it asks who can still buy (buy.js awpBuyer).
        for (const bot of brain.bots.values()) {
          bot.s = newState();
          bot.s.buyAt = frame.time + bot.random(BUY_AFTER[0], BUY_AFTER[1]);
        }
        for (const side of ['T', 'CT']) {
          brain.teams[side].reset();
          brain.teams[side].plan = planRound(brain, side, frame.time);
        }
      }
        for (const side of ['T', 'CT']) if (brain.census[side === 'T' ? 'CT' : 'T'].alive > 0) brain.teams[side].enemiesLived = true;
      for (const bot of brain.bots.values()) {
        const me = bot.s.throw ? brain.census.byId.get(bot.id) : null;
        if (me && !me.alive) dropThrow(bot, brain.teams[me.team], me.origin, frame.time);
      }
      listen(brain, frame);
      // The teammates that go for the trade of a new death are chosen once (tactics.js tradersOf).
      for (const side of ['T', 'CT']) for (const death of brain.teams[side].fallen) death.traders ??= tradersOf(brain, side, death);
  if (brain.tick % Math.max(1, Math.round(PLAN_EVERY / frame.dt)) === 0) updatePlan(brain, frame.time);
      // The places about the bomb, before any bot thinks: the order of the commands does not count.
      planPosts(brain);
      planCamp(brain);
    },

    /** The command of the bot `id` for this tick. */
    think(id) {
      const bot = brain.bots.get(id);
      const frame = brain.now;
      const me = brain.census?.byId.get(id);
      if (!bot || !me || !me.alive || !me.own || !brain.teams[me.team]) return idleCommand(me?.yaw ?? 0, me?.pitch ?? 0);
      const c = bot.c;
      const other = me.team === 'T' ? 'CT' : 'T';
      c.frame = frame;
      c.time = frame.time;
      c.dt = frame.dt;
      c.tick = brain.tick;
      c.me = me;
      c.own = me.own;
      c.s = bot.s;
      c.team = brain.teams[me.team];
      c.mates = brain.census[me.team].players;
      c.mateCount = brain.census[me.team].alive;
      c.enemyCount = brain.census[other].alive;
      c.lookEvery = Math.max(1, Math.round(LOOK_EVERY / frame.dt)) * frame.dt;
      const cmd = command(c);
      if (searchCount(nav) !== c.searchAt) c.team.searched = c.tick;
      return cmd;
    },

    /**
     * What a bot is doing, for a tool or a log: {role, partner, goal, point, target, stuckFor, path (its floors), escape, route
     * (null with none, 'on', or why the bot left it)}.
     */
    debug(id) {
      const bot = brain.bots.get(id);
      const s = bot?.s;
      const job = brain.teams[bot?.side]?.plan?.roles?.get(id);
      return s ? { role: job?.role ?? null, partner: job?.partner ?? null, route: bot.route ? s.routeOff ?? 'on' : null, goal: s.lastGoal ?? null, point: s.lastPoint ?? null, target: s.target?.id ?? null, stuckFor: s.stuckFor ?? 0, path: s.path ? s.path.map((n) => n.point) : null, escape: s.escape ?? null } : null;
    },
  };
  // The places are cut once a map, not in a tick of a round. So are the posts of each site with their timing and
  // the places where the attackers wait: on a large level they take a quarter of a second.
  placesOf(nav, map);
  map.bombSites.forEach((_, k) => {
    longPosts(brain, k);
    linksOf(brain, stagePlaces(brain, k));
    siteWays(brain, k);
  });
  return brain;
}

function newState() {
  return { target: null, seenAt: -Infinity, lastSeen: null, reactAt: Infinity, burst: 0, burstShots: 0, restUntil: 0, path: null, pathKey: null, pathAt: -Infinity, pathIndex: 0, stuckSince: null, stuckFor: 0, bought: false, deaths: [], deathsSeen: 0 };
}

/** True when the bot stands at the place of its goal with a sniper rifle in the hand and a long line to watch. */
function holdsAngle(c, goal) {
  const { me } = c;
  if (goal.kind !== 'hold' || !goal.rest || !goal.look || !isSniper(me.weapon) || hypot(me.velocity[0], me.velocity[1]) > ANGLE_STILL) return false;
  const eye = eyeOf(me);
  const f = forwardOf(goal.look.pitch, goal.look.yaw);
  return c.brain.ports.traceLine(eye, eye.map((v, i) => v + f[i] * ANGLE_LINE)) >= 1;
}

/** One tick of one bot. */
function command(c) {
  const { me, own, s, time, frame } = c;
  c.searchAt = searchCount(c.brain.nav);
  restStuck(c);
  countShots(c);
  if (c.every(LOOK_EVERY)) look(c);
  track(c);
  if (s.fresh) {
    s.fresh = false;
    if (s.target) startFight(c);
  }
  if (s.again) {
    s.again = false;
    if (s.target) seeAgain(c);
  }
  // What the hand holds, since when, and since when a reload runs: the fight knows how long its gun waits.
  if (s.hand !== me.weapon) [s.hand, s.handAt] = [me.weapon, s.hand === undefined ? -Infinity : time];
  if (!own.reloading) s.reloadAt = null;
  else s.reloadAt ??= time;
  // The last sign of an enemy near: a sight, a hit, a sound within THREAT_RANGE, or a call of the team about a
  // place that near. A shot far away is none.
  if (s.alarm && time >= s.alarm.reactAt) s.threatAt = Math.max(s.threatAt ?? -Infinity, s.alarm.at);
  s.threatAt = Math.max(s.threatAt ?? -Infinity, s.seenAt, own.hurt?.at ?? -Infinity);
  if (c.every(0.25) && c.team.enemiesSeen(time, THREAT_CALL).some((g) => hypot(g.point[0] - me.origin[0], g.point[1] - me.origin[1]) < THREAT_RANGE)) s.threatAt = time;
  // The run time of the bot in this match, and the part of it with the knife out.
  if (frame.round.phase === 'live' && !frame.round.knives && me.onGround && hypot(me.velocity[0], me.velocity[1]) > RUN_SPEED) {
    c.bot.hand.run += frame.dt;
    if (me.weapon === 'knife') c.bot.hand.knife += frame.dt;
  }
  // The bot's own jumps of the round, from the round's live start: the hop keeps its count to the profile's.
  if (frame.round.phase !== 'freeze') s.liveAt ??= time;
  if (s.onGround && !me.onGround && !me.onLadder && me.velocity[2] > 200) s.jumps = (s.jumps ?? 0) + 1;
  s.onGround = me.onGround;
  const cmd = idleCommand(me.yaw, me.pitch);
  if (!s.bought && own.canBuy && time >= (s.buyAt ?? 0)) {
    s.bought = true;
    cmd.buy = buyList(c);
  }
  const goal = decide(c);
  s.lastGoal = goal.task ?? goal.kind;
  s.lastPoint = goal.point ?? null;
  // Where the bot goes when no grenade asks for a step aside (grenades.js lineupGoal).
  if (goal.task !== 'lineup' && goal.point) s.goingTo = goal.point;
  const rush = me.team === 'CT' && c.team.enemiesLived && !c.enemyCount && (goal.kind === 'defuse' || goal.task === 'search');
  const pickup = goal.task === 'pickup';
  if (pickup) s.hop = null;
  // Out of the blast with no time for a fight (tactics.js fleeGoal): the enemy in sight stays the target, and the feet run.
  const flees = Boolean(goal.run);
  // A bot at the bomb holds the key until it has reacted to a sight, and a defuser comes back to it when that enemy is out
  // of sight. With the defuse about to end, or with no time to start again, it holds the key to the end.
  const defuses = goal.kind === 'defuse' && goal.near;
  const { timeLeft } = frame.round;
  if (goal.kind !== 'plant') s.armAt = null;
  const last = defuses ? goal.last || goal.ends - time < DEFUSE_LAST
    : timeLeft < PLANT_LAST && timeLeft > PLANT_SECONDS + (s.armAt == null ? PLANT_START : s.armAt - time);
  const holds = (defuses || goal.kind === 'plant') && Boolean(s.target) && (time < s.reactAt || last);
  const fighting = !rush && !pickup && !flees && !holds && Boolean(s.target) && time - s.seenAt < (defuses ? DEFUSE_MEMORY : MEMORY);
  if (giveUp(c, fighting)) {
    forgetGoal(c, goal);
    s.lastPoint = null;
  }
  let feet = false;
  let heard = null;
  let angle = false;
  if (fighting) feet = fight(c, cmd);
  else {
    if (!holds && !(flees && time - s.seenAt < MEMORY)) s.target = null;
    // An enemy heard and not seen: the eyes go where it will come from, whatever the goal wants of them.
    heard = rush || pickup || flees || goal.kind === 'plant' || (goal.kind === 'defuse' && goal.near) ? null : noiseAim(c);
    angle = !heard && holdsAngle(c, goal);
    if (isSniper(me.weapon)) scopeClock(c);
    if (heard) lookAt(c, cmd, heard.yaw, heard.pitch);
    else if (angle) {
      lookAt(c, cmd, goal.look.yaw, goal.look.pitch);
      // The first level only: the picture of the second one is too narrow for a way in.
      if (own.zoom !== 1 && !own.reloading && time >= max(s.boltUntil ?? 0, s.handAt + drawOf(me.weapon)) && abs(turn(goal.look.yaw - me.yaw)) < ANGLE_VIEW) cmd.attack2 = true;
    } else if (goal.look) {
      // The view of a defuser stays on the bomb at its feet, and the view of a route is the player's own; any
      // other view that ends in a wall is replaced.
      const rest = goal.rest || (goal.kind !== 'defuse' && goal.kind !== 'route' && !viewOpen(c, eyeOf(me), goal.look.yaw, goal.look.pitch));
      const view = rest ? restLook(c, goal.look) : goal.look;
      lookAt(c, cmd, view.yaw, view.pitch);
    } else if (!goal.point && goal.kind === 'hold') {
      const view = restLook(c);
      lookAt(c, cmd, view.yaw, view.pitch);
    }
    if (me.weapon === 'c4' && goal.kind !== 'plant') cmd.weapon = bestGun(own);
    // The pistol of a fight goes back for the rifle once it is quiet.
    else if (isPistol(me.weapon) && bestGun(own) !== me.weapon && time - s.seenAt > RIFLE_BACK) cmd.weapon = bestGun(own);
  }
  // The scope comes off once the fight has no sight and no angle is held: a player does not walk about through it. The
  // bolt brings the scope back after a shot (fight.js countShots), so the key waits for the bolt. From the first level
  // the key goes through the second, as the game cycles it.
  if (!feet && !angle && own.zoom > 0 && isSniper(me.weapon) && time - s.seenAt > SCOPE_HOLD && time >= (s.boltUntil ?? 0)) cmd.attack2 = true;
  // Free time (tactics.js freeGoal): nothing waits, and the player hops as it likes.
  c.free = goal.task === 'free';
  // No hop on a run that the round waits for (moves.js hop).
  c.hurry = !c.free && (HURRY.has(goal.task) || goal.kind === 'defuse' || c.team.bomb?.state === 'planted' || frame.round.timeLeft < HURRY_CLOCK);
  // A way keeps off the places where a teammate just died (walk.js dangerOf), but not a run that the round waits
  // for, the run of a trade, or the route of a recorded player.
  c.wary = !c.hurry && goal.task !== 'trade' && goal.task !== 'route';
  // The dropped bomb is taken by touch: near it is not there (walk.js walkTo).
  c.grab = goal.task === 'fetch' || pickup;
  // The hands or the feet have a task that no reflex of the body takes: the bomb, a ladder, a recorded route.
  const bound = rush || pickup || flees || goal.kind === 'plant' || goal.kind === 'defuse' || goal.kind === 'route' || me.onLadder || frame.round.phase !== 'live';
  // Hit by a shooter that it does not see: off the line of the shot at once (moves.js flinch).
  if (!feet && !bound && flinch(c, cmd)) feet = true;
  // The shot of a rifle with a bolt ended the fight: behind cover until the bolt has worked.
  if (!feet && !bound && boltCover(c, cmd)) feet = true;
  // After its last shot at an enemy that fell or left its sight, a player steps out of the line of that fight.
  if (!feet && !bound && time - (s.firedAt ?? -Infinity) < (s.stepOut ?? 0) && sideStep(c, cmd, false)) {
    feet = true;
    // Under fire, now and then with a jump (moves.js jumpOut).
    if (jumpOut(c)) cmd.jump = true;
  }
  // The line to the place of an enemy that the bot goes for or hears opens with a side step (moves.js openAngle).
  if (!feet && !bound && !fighting && !c.hurry && goal.kind === 'goto') {
    if (goal.walk) cmd.walk = true;
    if (openAngle(c, cmd, heard ? s.noise.point : ANGLED.has(goal.task) ? s.task?.watch : null)) feet = true;
  }
  if (!feet && goal.point) {
    const share = !fighting && !rush && !pickup && !c.free && c.enemyCount > 0 && goal.task !== 'escape' && goal.kind !== 'defuse';
    walkTo(c, cmd, goal.point, !fighting && !goal.look && !heard, share);
    if (!fighting && (goal.walk || (!cmd.jump && giveRoom(c, goal)))) cmd.walk = true;
  }
  // On the route of its player: that player's steps, and the gun that it held (no C4 before the site).
  if (!feet && goal.kind === 'route') {
    steerRoute(c, cmd);
    if (!fighting && goal.weapon && goal.weapon !== 'c4' && goal.weapon !== me.weapon && own.weapons[goal.weapon]) cmd.weapon = goal.weapon;
  }
  if (goal.duck) cmd.duck = true;
  // A player that waits at a place jumps now and then (moves.js idleJump).
  if (!fighting && !feet && goal.kind === 'hold' && idleJump(c, cmd)) cmd.jump = true;
  // The duck on the mouse wheel: a habit of the run and of the wait (moves.js duckTap).
  if (!rush && !pickup && !flees && !fighting && !feet && goal.kind !== 'plant' && goal.kind !== 'defuse' && duckTap(c, cmd)) cmd.duck = true;
  // The knife is in the hand only while the walk holds it there (walk.js runHand), or on the route of a player.
  const knives = frame.round.knives;
  if (!fighting && !flees && !knives && !c.free && goal.kind !== 'plant' && isMelee(cmd.weapon ?? me.weapon) && bestGun(own) !== 'knife' && !(s.knifeTick === c.tick || (goal.kind === 'route' && time - s.threatAt > ALERT_SECONDS))) cmd.weapon = bestGun(own);
  // In free time the knife is out: a player runs fastest with it.
  if (c.free && !fighting && own.weapons.knife && me.weapon !== 'knife') cmd.weapon = 'knife';
  if (!fighting && refills(c)) cmd.reload = true;
  if (rush || pickup || flees) {
    cmd.walk = cmd.attack2 = cmd.reload = false;
    // Do not change hands during use. Drop only at the item, with its slot in hand.
    cmd.weapon = undefined;
    if (pickup && goal.near && goal.swap) {
      if (me.weapon === goal.swap) cmd.drop = true;
      else cmd.weapon = goal.swap;
    } else if (!goal.near && own.weapons.knife && me.weapon !== 'knife') cmd.weapon = 'knife';
  }
  // The bomb: armed with the C4 out and the attack held, defused with use held, both standing still.
  if (fighting) s.armAt = null;
  if (goal.kind === 'plant' && !fighting) {
    cmd.weapon = 'c4';
    if (me.weapon !== 'c4') s.armAt = null;
    else {
      s.armAt ??= time;
      cmd.weapon = undefined;
      cmd.attack = true;
      cmd.forward = 0;
      cmd.side = 0;
      cmd.jump = false;
    }
  }
  if (goal.kind === 'defuse' && goal.near && !fighting) {
    cmd.use = true;
    cmd.attack = false;
    cmd.forward = 0;
    cmd.side = 0;
    cmd.jump = false;
  }
  // At the place of a lineup the throw takes the keys and the view.
  if (!fighting && !bound && waitsForBurst(c, cmd)) cmd.forward = cmd.side = 0;
  const free = !fighting && !bound && !angle && !c.free && !knives && !NO_THROW.has(goal.task);
  const throwing = goal.task === 'lineup' ? !fighting && lineupThrow(c, cmd) : runThrow(c, cmd, free);
  // A grenade in the hand with no throw to make: back to the gun.
  if (!throwing && !fighting && goal.kind !== 'plant' && isGrenade(cmd.weapon ?? me.weapon)) cmd.weapon = bestGun(own);
  // A flashbang of the team is in the air and the eye sees where it goes off: the view turns away from it, as a
  // player turns on the call. A fight goes on: there the enemy is the nearer danger. A defuse goes on too: the game ends it
  // when the view leaves the bomb.
  if (!rush && !pickup && !flees && !throwing && !fighting && !defuses) {
    const eye = eyeOf(me);
    const flash = flashToAvoid(c, eye);
    if (flash) lookAt(c, cmd, yawTo(flash, eye), 0);
  }
  // A bot that waits at its place (a T in the formation, a CT at its post) makes way for a teammate that it holds
  // up. At a post of a fight (after the plant, an ambush, a cover) a bot keeps its cover.
  const waits = goal.kind === 'hold' && (goal.task === 'stage' || (me.team === 'CT' && (goal.task === 'site' || goal.task === 'rotate')));
  if (!fighting && waits) makeWay(c, cmd);
  leaveLadder(c, cmd);
  if (cmd.weapon === undefined) delete cmd.weapon;
  return cmd;
}
