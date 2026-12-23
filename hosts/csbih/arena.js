// A match of bots in the csbih host, with the measures of spec 01, section 4. Five players a side on the spawns of
// the level; each side is driven by a "kind" of bot. The measures read the players from outside (place, view, last
// command, events), never the state of a bot, so they count the same for every kind.

import { burstSteps, groupOf, gunKill, shotsBy, shotsOfKill, turnsBySight } from './players.js';
import { samplePeek } from './peeks.js';
import { roundSampler } from './rounds.js';
import { restLevel } from './adapter.js';

const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
/**
 * The body of a player for a bullet with no model at hand, as tools/check-stuck.js of csbih-player builds it: a
 * head box and a body box. The head box is larger than the head of the model, so it takes more shots.
 */
const boxBody = (p) => ({
  x: p.body.origin[0], y: p.body.origin[1], z: p.body.origin[2], yaw: p.yaw, matrices: [ID],
  boxes: [
    { bone: 0, group: 1, min: [-6, -6, p.body.ducked ? 6 : 16], max: [6, 6, p.body.ducked ? 18 : 30] },
    { bone: 0, group: 2, min: [-14, -14, -36], max: [14, 14, p.body.ducked ? 6 : 16] },
  ],
});
let bodyOf = boxBody;
/** The body of a player for a bullet: the two boxes, or the hit boxes of the model once a tool gave them (useBody). */
export const body = (p) => bodyOf(p);
/** Takes the bodies of load.js loadBody for every match from now on; null goes back to the two boxes. */
export function useBody(fn) {
  bodyOf = fn ?? boxBody;
}

// G3 (spec 01): sampled this often; a spell counts from this length; a fight is a shot or a hurt this fresh.
const SAMPLE_TICKS = 10;
// The kills whose shots are measured: with a gun of these groups (a knife and a grenade have no burst).
const GUN_GROUPS = new Set(['rifle', 'pistol', 'sniper', 'other']);
const SPELL = 1.5;
const FIGHT_MEMORY = 2.5;
const WALL_GAP = 40;
const STUCK_CIRCLE = 16;
// A stand spell: a living player that stays within STAND_CIRCLE units for STAND_SECONDS or more, with or without a
// move key, in a fight or out of one. This is what a person who watches the player sees. Its cause is one of:
// fight (a shot or a hit in more than half of it), ladder (off the floor on a ladder), hold (no move key in more
// than half of it), stuck world / model / mate / enemy (a move key, and the level, a door or a body stops the
// box), pace (a move key and nothing in the way: steps about one place).
const STAND_CIRCLE = 48;
const STAND_SECONDS = 6;
// What stops a player that holds a move key: its box is moved this far along the keys, with the other players in
// the trace.
const BLOCK_PROBE = 16;
// The feet of a stand spell are planted while the player stays within this many units of one place.
const STILL_CIRCLE = 8;
// The report gives the stuck time by place, in cells of this many units.
const PLACE_CELL = 128;
// A round that runs this long after its clock is a round that cannot end.
const ROUND_LIMIT = 240;

const now = () => globalThis.performance.now();
const blank = () => ({
  alive: 0, wall: 0, stuck: 0, stand: 0, overlap: 0, ms: 0, msMax: 0, commands: 0, kills: 0, deaths: 0, headshots: 0, jumps: 0, hops: 0, shots: 0, shotsMoving: 0, rifleShots: 0, rifleShotsMoving: 0, throws: 0, blinded: 0,
  // The jumps by what they were: in a fight, up onto a ledge, down off one, or on the flat (a habit of the run).
  jumpsFight: 0, jumpsUp: 0, jumpsDown: 0, jumpsFlat: 0,
  // Of the jumps of a fight: those within a second of a hit taken, of an own shot, and from under SLOW units a second.
  jumpsFightHurt: 0, jumpsFightShot: 0, jumpsFightSlow: 0,
  // The jumps within a second of an own shot by the gun of that shot, and the shots of each group of guns.
  jumpsShotSniper: 0, jumpsShotRifle: 0, jumpsShotPistol: 0, shotsSniper: 0, shotsRifle: 0, shotsPistol: 0,
  // Of the jumps on the flat: those in the first EARLY seconds of a round, and those from under SLOW units a second.
  jumpsFlatEarly: 0, jumpsFlatSlow: 0, aliveEarly: 0,
  // Out of a fight: the time with an enemy in a clear line, and with one within NEAR_ENEMY; the flat jumps then.
  calm: 0, calmSeen: 0, calmNear: 0, jumpsFlatSeen: 0, jumpsFlatNear: 0,
  // The rifle shots by the distance to the nearest enemy (RANGES), and those of them fired on the run.
  rifleNear: 0, rifleMid: 0, rifleFar: 0, rifleRunNear: 0, rifleRunMid: 0, rifleRunFar: 0,
  // The rifle shots on the run by the speed of the shooter: 140 to 180, 180 to 220, and over 220 units a second.
  rifleRun180: 0, rifleRun220: 0, rifleRunFull: 0,
  // The taps of the duck (the duck on the mouse wheel: 18 units up at once, then the fall): in a fight, on a run
  // out of one, and from a stand out of one.
  taps: 0, tapsFight: 0, tapsRun: 0, tapsStand: 0,
  // The flat jumps whose top comes within CHAIN_SECONDS of the top of the flat jump before: a chain of hops.
  chained: 0,
  // The feet of a fight: the seconds with a step to a side, and the changes of that side.
  sideSeconds: 0, sideTurns: 0,
  peeks: 0, peekSide: 0, peekBack: 0, peekAgain: 0,
  // The body in a fight (roadmap C3). Here a fight is the FIGHT_MEMORY seconds after an own shot of a gun: a
  // recording has no hit taken. The seconds in a fight, on the floor, with a step to a side and ducked there, and the jumps
  // that start in one; the fights, and those with STEP_FIGHT seconds of side steps; the rests between two own
  // shots (GAP seconds), and those with a step; the seconds ducked of all the live time.
  fightSeconds: 0, fightGround: 0, fightSide: 0, fightDuck: 0, fightJumps: 0, duck: 0, fights: 0, fightsStep: 0, gaps: 0, gapsStep: 0,
  // A reload in a fight: its seconds, those over SIDE_SPEED, and the way that the feet went in them (units).
  reloadFight: 0, reloadFightMoving: 0, reloadFightWay: 0,
  // A hit taken out of a fight and at a stand: the count, and the way of the feet in the second after it (units).
  coldHits: 0, coldHitWay: 0,
  // The hand: the seconds with the knife out (no knife round), the deaths with it out, and of the runs out of a
  // fight of a player that carries a sniper rifle, the seconds with that rifle in the hand.
  handSeconds: 0, knife: 0, deathsKnife: 0, sniperRuns: 0, sniperRunsInHand: 0,
  // The same runs in the first EARLY seconds of a round.
  sniperRunsEarly: 0, sniperRunsInHandEarly: 0,
  // The scope of a sniper rifle (scopeLine), by the distance to the target of the shot (the bands of SCOPE_BANDS):
  // the shots with the scope and without it, those of them with the crosshair on the body, the kills, and the
  // shots that follow the shot before of the same rifle within ROW seconds.
  scopedShots: [0, 0, 0, 0], bareShots: [0, 0, 0, 0], scopedOn: [0, 0, 0, 0], bareOn: [0, 0, 0, 0], scopedKills: [0, 0, 0, 0], bareKills: [0, 0, 0, 0], rowShots: [0, 0, 0, 0],
  // The shots with no enemy in a clear line (with the scope, without it), the seconds in the scope before a shot
  // past the near band (the bins of SCOPE_TIMES), and the kills with a sniper rifle that no shot was found for.
  blindShots: [0, 0], scopeTimes: [0, 0, 0, 0, 0], sniperKillsNoShot: 0,
  // The kills with a gun, and those with a shot to the head: the share of the players has no knife and no grenade.
  gunKills: 0, gunHeads: 0,
  // The rounds that the kind played as the Ts, and those with a plant (summarize).
  roundsT: 0, plantsT: 0,
  // Out of a fight, with an enemy within HIDDEN_RANGE that the eye has no line to: the time, and the time with the
  // view within HIDDEN_ON degrees of the head of such an enemy (the view that follows an enemy through a wall).
  hid: 0, hidOn: 0, hidNear: 0,
  // The commands by their time (timeCommand), and those over SLOW_COMMAND.
  msBins: new Array(MS_BINS).fill(0), msSlow: 0,
});
// The bins of the time of a command: MS_PER_OCTAVE in each doubling from MS_FIRST, so that two runs add up.
const MS_FIRST = 0.001;
const MS_PER_OCTAVE = 16;
const MS_BINS = MS_PER_OCTAVE * 18;
// A command over this takes a fifth of a tick of 10 ms on its own (milliseconds).
const SLOW_COMMAND = 2;

/** Counts one command of `ms` milliseconds into the measures `m` of a kind. */
export function timeCommand(m, ms) {
  m.ms += ms;
  if (ms > m.msMax) m.msMax = ms;
  m.commands++;
  if (ms > SLOW_COMMAND) m.msSlow++;
  const bin = ms <= MS_FIRST ? 0 : Math.floor(Math.log2(ms / MS_FIRST) * MS_PER_OCTAVE);
  m.msBins[Math.min(MS_BINS - 1, bin)]++;
}

/** The time under which part `p` of the commands of `m` took (the top of its bin), in milliseconds. */
export function commandPart(m, p) {
  let n = 0;
  for (let i = 0; i < m.msBins.length; i++) {
    n += m.msBins[i];
    if (n >= p * m.commands) return MS_FIRST * 2 ** ((i + 1) / MS_PER_OCTAVE);
  }
  return NaN;
}
// A landing this much higher or lower than the take-off is a jump onto or off a ledge (units).
const LEDGE = 16;
const EARLY = 15;
const SLOW = 150;
const NEAR_ENEMY = 1000;
// The nearest enemy of a shot is near under the first of these distances, far over the second (units).
const RANGES = [400, 1000];
// The guns that spread wide over 140 units a second (the game's weapon code): a shot on the run with one is a choice.
const RIFLES = new Set(['ak47', 'm4a1', 'galil', 'famas', 'aug', 'sg552', 'm249']);
// A jump this soon after a landing is a hop of a chain (ticks).
const HOP_TICKS = 3;
// A tap of the duck lifts the feet 18 units (pm_shared PM_UnDuck: the hull of a stand goes back 18 higher) and a
// jump 45. A lift between these two, that lands on the level of its start within TAP_SECONDS, is a tap.
const TAP_LIFT = [10, 27];
const TAP_LEVEL = 6;
const TAP_SECONDS = 0.5;
// Two flat jumps of one chain have their tops this near in time: a jump is 0.67 s in the air.
const CHAIN_SECONDS = 0.9;
// A step to a side in a fight: this fast across the view (units a second).
const SIDE_SPEED = 60;
// The view on a hidden enemy: an enemy this near with no clear line from eye to eye, and the angles from the view
// to its head that count as on it and as near it (degrees).
const HIDDEN_RANGE = 1500;
const HIDDEN_ON = [3, 10];
// A rest between two own shots lasts this long (s): shorter is the gun's own cycle, longer is another fight.
const GAP = [0.25, 2];
// A rest with this many seconds of side steps has a step; a fight with this many has steps.
const STEP_GAP = 0.08;
const STEP_FIGHT = 0.2;
// A run: over this speed (units a second).
const RUN_SPEED = 150;
const SNIPERS = new Set(['awp', 'scout', 'g3sg1', 'sg550']);
// The scope (scopeLine). The distance from a shooter to the target of its shot is near under the first of these
// limits and far over the second (units).
export const SCOPE_BANDS = [300, 600, 1200];
// The seconds in the scope before a shot: under each of these, and longer.
const SCOPE_TIMES = [0.05, 0.1, 0.2, 0.4];
// The crosshair is on the enemy when the view passes this near the middle line of its body (units: half a body).
const ON_BODY = 16;
// A side of a body for a line of sight to it: this far from its middle line (units).
const BODY_SIDE = 12;
// A kill with a sniper rifle belongs to the last shot of its killer with one, when that shot is this fresh (s): a
// recording gives the shot and the kill their own times.
const KILL_AFTER = 0.3;
// A shot this soon after the shot before of the same rifle is one of a row, not an aimed shot (s).
const ROW = 0.6;
// The tracks of the aim measure: a sample this often (20 a second, as a good demo).
const AIM_TICKS = 5;

/**
 * The measures of a world by kind of bot. `kindOf(id)` names the kind of a player. Call `events(list)` with the
 * events of each step, `sample(live)` after each step, and `time(player)` once a controller is set.
 * `zoomOf(player)` gives the scope of a player whose `zoom` the world does not hold (a recording): {level, since},
 * or null for the world's own.
 */
export function gauge(core, world, kindOf, names, aimStats = null, { zoomOf = null } = {}) {
  const { HULL_POINT, newTrace, traceBox } = core.hull;
  const tr = newTrace();
  const clear = (a, b) => {
    traceBox(world.level, HULL_POINT, a, b, tr);
    return tr.fraction >= 1;
  };
  const measure = Object.fromEntries(names.map((n) => [n, blank()]));
  const watch = new Map();
  const of = (id) => {
    let w = watch.get(id);
    if (!w) watch.set(id, (w = { fightAt: -Infinity, wallSince: null, wallGoal: null, stuckSince: null, stuckGoal: null, stuckAt: null, ground: true }));
    return w;
  };
  const timed = new WeakSet();
  let ticks = 0;
  let liveAt = 0;
  let wasLive = false;
  // For the aim measure (load.js loadAimStats): each player's track 20 times a second, the shots, and the kills
  // with the kind of the killer at that moment.
  const tracks = new Map();
  const shots = [];
  const kills = [];
  // The spells that counted, for a look at where a kind stands or stares: {kind, type, seconds, at, goal}.
  const spells = [];
  const end = (type, p, since, goal) => {
    if (since === null || since === undefined || world.time - since < SPELL) return;
    spells.push({ kind: kindOf(p.id), type, seconds: world.time - since, at: p.body.origin.map(Math.round), goal, team: p.team });
  };
  // The stand spells that counted (standOf, standRows), and the number of the round by its live starts.
  const stands = [];
  let round = 0;
  const count = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
  const most = (map) => [...map].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  /** What stops the box of a player that holds a move key: 'free', 'world', 'model' (a door), 'mate' or 'enemy'. */
  const blockOf = (p) => {
    const cmd = p.lastCmd;
    const o = p.body.origin;
    const yaw = (p.yaw * Math.PI) / 180;
    const f = cmd.forward ?? 0;
    const sd = cmd.side ?? 0;
    const n = Math.hypot(f, sd) || 1;
    const dir = [(Math.cos(yaw) * f + Math.sin(yaw) * sd) / n, (Math.sin(yaw) * f - Math.cos(yaw) * sd) / n];
    const level = world.level;
    if (!level) return 'free';
    // A trace meets the other players only for the player that moves (hull.js solidTo).
    const [self, selfTeam] = [level.self, level.selfTeam];
    level.self = p.id;
    level.selfTeam = p.team;
    traceBox(level, p.body.ducked ? core.hull.HULL_DUCK : core.hull.HULL_STAND, o, [o[0] + dir[0] * BLOCK_PROBE, o[1] + dir[1] * BLOCK_PROBE, o[2]], tr);
    level.self = self;
    level.selfTeam = selfTeam;
    if (!(tr.fraction < 1) && !tr.startSolid) return 'free';
    if (tr.model !== -2) return tr.model > 0 ? 'model' : 'world';
    // The body that the box met: the nearest player ahead.
    let best = null;
    let bestD = Infinity;
    for (const q of world.players.values()) {
      if (q === p || !q.alive) continue;
      const d = [q.body.origin[0] - o[0], q.body.origin[1] - o[1]];
      const gap = Math.hypot(d[0], d[1]);
      if (d[0] * dir[0] + d[1] * dir[1] > 0 && gap < bestD) [best, bestD] = [q, gap];
    }
    return best && best.team !== p.team ? 'enemy' : 'mate';
  };
  /**
   * One sample of the stand spell of a player. A spell ends when the player leaves the circle of its start, dies, or
   * the round ends; a spell of STAND_SECONDS or more is kept with what the player did in it.
   */
  const standOf = (p, m, w, live, dt) => {
    const o = p.body.origin;
    const st = w.stand;
    const on = live && p.alive;
    if (st && (!on || Math.hypot(o[0] - st.at[0], o[1] - st.at[1], o[2] - st.at[2]) > STAND_CIRCLE)) {
      const seconds = world.time - st.since;
      if (seconds >= STAND_SECONDS) {
        const share = (n) => Math.round((n / st.n) * 100) / 100;
        const block = Object.fromEntries([...st.blocks].map(([k, n]) => [k, share(n)]));
        const wants = share(st.wants);
        const top = most(st.blocks);
        // The cause, as a person sees it: a fight, a ladder, a wait with no move key, a move key that moves nothing
        // (by what stops it), or a move key with the level free: the player paces about one place.
        const cause = st.fight * 2 > st.n ? 'fight' : st.ladder * 2 > st.n ? 'ladder' : wants < 0.5 ? 'hold' : !top || top === 'free' ? 'pace' : `stuck ${top}`;
        stands.push({
          kind: kindOf(p.id), team: p.team, round, from: Math.round((st.since - liveAt) * 10) / 10, seconds: Math.round(seconds * 10) / 10, at: st.at.map(Math.round), cause,
          end: !p.alive ? 'death' : !live ? 'round' : 'moved', wants, fight: share(st.fight), ladder: share(st.ladder), block,
          // What moves in the spell: the longest time with the feet planted (s), and the turn of the view (degrees a second).
          still: Math.round(st.still * 10) / 10, turn: Math.round(st.turned / seconds),
          // The bot's own words for the time, where its controller tells them: the goal and the state of its walk.
          goal: most(st.goals), walk: most(st.walks), route: st.route,
        });
        m.stand += seconds;
      }
      w.stand = null;
    }
    if (!on) return;
    const s = (w.stand ??= { at: [...o], since: world.time, n: 0, wants: 0, fight: 0, ladder: 0, blocks: new Map(), goals: new Map(), walks: new Map(), route: null, stillAt: null, stillSince: 0, still: 0, yaw: p.yaw, turned: 0 });
    s.n++;
    if (!s.stillAt || Math.hypot(o[0] - s.stillAt[0], o[1] - s.stillAt[1], o[2] - s.stillAt[2]) > STILL_CIRCLE) {
      s.stillAt = [...o];
      s.stillSince = world.time;
    }
    s.still = Math.max(s.still, world.time - s.stillSince + dt);
    s.turned += Math.abs(((p.yaw - s.yaw + 540) % 360) - 180);
    s.yaw = p.yaw;
    if (world.time - w.fightAt < FIGHT_MEMORY) s.fight++;
    // On a ladder: off the floor. A player on a platform that touches a ladder stands.
    if (p.body.onLadder && !p.body.onGround) s.ladder++;
    const state = p.controller?.state;
    count(s.goals, state?.lastGoal ?? null);
    if (state?.walk !== undefined) count(s.walks, state.walk);
    // The route of a stand-in of fatalbot is a word; the reference bot keeps a function under the same name.
    if (typeof state?.route === 'string') s.route = state.route;
    if (p.lastCmd?.forward || p.lastCmd?.side) {
      s.wants++;
      count(s.blocks, blockOf(p));
    }
    // Two boxes inside each other by more than a unit (roadmap A4: the count must be 0).
    for (const q of world.players.values()) {
      if (q === p || !q.alive) continue;
      const qo = q.body.origin;
      const tall = (p.body.ducked ? 18 : 36) + (q.body.ducked ? 18 : 36) - 1;
      if (Math.abs(qo[0] - o[0]) < 31 && Math.abs(qo[1] - o[1]) < 31 && Math.abs(qo[2] - o[2]) < tall) {
        m.overlap += dt;
        break;
      }
    }
  };
  /**
   * The view of a shooter against the body of `q`: the distance between the two players, and how near the view
   * passes the middle line of the body, from the feet to the top of the head (units; Infinity behind the shooter).
   */
  const aimAt = (eye, forward, from, q) => {
    const o = q.body.origin;
    const [low, high] = q.body.ducked ? [-18, 18] : [-36, 30];
    let miss = Infinity;
    for (let k = 0; k <= 8; k++) {
      const d = [o[0] - eye[0], o[1] - eye[1], o[2] + low + ((high - low) * k) / 8 - eye[2]];
      const along = d[0] * forward[0] + d[1] * forward[1] + d[2] * forward[2];
      if (along > 0) miss = Math.min(miss, Math.hypot(d[0] - forward[0] * along, d[1] - forward[1] * along, d[2] - forward[2] * along));
    }
    return { distance: Math.hypot(o[0] - from[0], o[1] - from[1], o[2] - from[2]), miss };
  };
  /** The band of SCOPE_BANDS of a distance. */
  const bandOf = (distance) => SCOPE_BANDS.filter((limit) => distance >= limit).length;
  /** Counts a shot of a sniper rifle into the measures of its kind, or takes it out again (`sign` -1). */
  const scopeCount = (shot, sign) => {
    const m = shot.m;
    if (shot.band === null) {
      m.blindShots[shot.scoped ? 0 : 1] += sign;
      return;
    }
    const k = shot.scoped ? 'scoped' : 'bare';
    m[`${k}Shots`][shot.band] += sign;
    if (shot.on) m[`${k}On`][shot.band] += sign;
    if (shot.row) m.rowShots[shot.band] += sign;
    if (shot.scoped && shot.band > 0) m.scopeTimes[SCOPE_TIMES.filter((limit) => shot.inScope >= limit).length] += sign;
  };
  /** Sets the target of a shot: its band and whether the crosshair was on the body. */
  const aimShot = (shot, q) => {
    const a = aimAt(shot.eye, shot.forward, shot.from, q);
    shot.band = bandOf(a.distance);
    shot.on = a.miss <= ON_BODY;
  };
  /** A kill of a shot: the victim is the target of the shot, and the kill counts in the band of its distance. */
  const killOf = (shot, victim) => {
    if (!shot.killed) {
      scopeCount(shot, -1);
      aimShot(shot, victim);
      scopeCount(shot, 1);
      shot.killed = true;
    }
    const o = victim.body.origin;
    shot.m[shot.scoped ? 'scopedKills' : 'bareKills'][bandOf(Math.hypot(o[0] - shot.from[0], o[1] - shot.from[1], o[2] - shot.from[2]))]++;
  };
  /** The kills with a sniper rifle that wait for their shot (sniperKill): those too old have none. */
  const staleKills = (w) => {
    for (const k of w.sniperKills ?? []) if (world.time - k.at > KILL_AFTER) k.m.sniperKillsNoShot++;
    w.sniperKills = (w.sniperKills ?? []).filter((k) => world.time - k.at <= KILL_AFTER);
  };
  /**
   * A shot of a sniper rifle. Its target is the victim of its kill, else the enemy in a clear line that the view
   * passes nearest. The game tells the kill of a shot before the shot itself; a recording gives each its own time.
   */
  const sniperShot = (m, w, p, weapon) => {
    const o = p.body.origin;
    const eye = [o[0], o[1], o[2] + p.body.eye];
    const yaw = (p.yaw * Math.PI) / 180;
    const pitch = (p.pitch * Math.PI) / 180;
    const forward = [Math.cos(pitch) * Math.cos(yaw), Math.cos(pitch) * Math.sin(yaw), -Math.sin(pitch)];
    // The game takes the scope of a bolt-action rifle off at the shot and keeps its level for the bolt
    // (combat.js fire): the level after the step says nothing. A scope that came back in the tick of the shot
    // was up for no time.
    const own = zoomOf?.(p) ?? null;
    const resumed = (p.guns?.get(weapon)?.resumeZoom ?? 0) > 0;
    const scoped = own ? own.level > 0 : (p.zoom ?? 0) > 0 || resumed;
    const since = own ? own.since : (w.zoom ?? 0) > 0 ? w.zoomAt : world.time;
    const last = w.sniperShot;
    const shot = { m, at: world.time, eye, forward, from: [...o], scoped, inScope: scoped ? Math.max(0, world.time - since) : 0, row: Boolean(last && last.weapon === weapon && world.time - last.at < ROW), weapon, band: null, on: false, killed: false };
    let best = null;
    let least = Infinity;
    for (const q of world.players.values()) {
      if (!q.alive || q.team === p.team || (q.team !== 'T' && q.team !== 'CT')) continue;
      const qo = q.body.origin;
      // A clear line to the head, to the middle of the body, or to one of its two sides.
      const flat = Math.hypot(qo[0] - eye[0], qo[1] - eye[1]) || 1;
      const side = [(-(qo[1] - eye[1]) / flat) * BODY_SIDE, ((qo[0] - eye[0]) / flat) * BODY_SIDE];
      const points = [[qo[0], qo[1], qo[2] + q.body.eye], qo, [qo[0] + side[0], qo[1] + side[1], qo[2]], [qo[0] - side[0], qo[1] - side[1], qo[2]]];
      if (!points.some((point) => (traceBox(world.level, HULL_POINT, eye, point, tr), tr.fraction >= 1))) continue;
      const { miss } = aimAt(eye, forward, o, q);
      if (miss < least) [best, least] = [q, miss];
    }
    if (best) aimShot(shot, best);
    scopeCount(shot, 1);
    w.sniperShot = shot;
    staleKills(w);
    for (const k of w.sniperKills) killOf(shot, k.victim);
    w.sniperKills = [];
  };
  /** A kill with a sniper rifle: it belongs to the fresh last shot of the killer, or it waits for the shot. */
  const sniperKill = (killer, victim) => {
    const w = of(killer.id);
    const shot = w.sniperShot;
    const m = measure[kindOf(killer.id)];
    if (shot && world.time - shot.at <= KILL_AFTER) killOf(shot, victim);
    else if (m) (w.sniperKills ??= []).push({ victim, at: world.time, m });
  };
  /** The body and the hand of one living player at one tick (the rows of roadmap C3 that a world can tell). */
  const bodyTick = (m, w, p, live, fighting) => {
    if (!live) {
      w.cold = null;
      return;
    }
    const dt = world.tickSeconds;
    const speed = Math.hypot(p.body.velocity[0], p.body.velocity[1]);
    if (p.body.ducked) m.duck += dt;
    if (fighting) {
      m.fightSeconds += dt;
      if (p.body.onGround) {
        m.fightGround += dt;
        // A step across the view, as the steps of sideSeconds.
        const yaw = (p.yaw * Math.PI) / 180;
        if (Math.abs(p.body.velocity[0] * Math.sin(yaw) - p.body.velocity[1] * Math.cos(yaw)) > SIDE_SPEED) {
          m.fightSide += dt;
          w.fightSide += dt;
          w.gapSide = (w.gapSide ?? 0) + dt;
        }
      }
      if (p.body.ducked) m.fightDuck += dt;
      const reloadEnd = p.guns?.get(p.weapon)?.reloadEnd;
      if (reloadEnd !== null && reloadEnd !== undefined) {
        m.reloadFight += dt;
        m.reloadFightWay += speed * dt;
        if (speed > SIDE_SPEED) m.reloadFightMoving += dt;
      }
    }
    if (w.cold && world.time - w.cold.at >= 1) {
      m.coldHits++;
      m.coldHitWay += Math.hypot(p.body.origin[0] - w.cold.from[0], p.body.origin[1] - w.cold.from[1]);
      w.cold = null;
    }
    if (world.knifeRound) return;
    m.handSeconds += dt;
    w.hand = p.weapon;
    if (p.weapon === 'knife') m.knife += dt;
    if (!fighting && speed > RUN_SPEED && p.guns && [...p.guns.keys()].some((k) => SNIPERS.has(k))) {
      m.sniperRuns += dt;
      if (SNIPERS.has(p.weapon)) m.sniperRunsInHand += dt;
      if (world.time - liveAt < EARLY) {
        m.sniperRunsEarly += dt;
        if (SNIPERS.has(p.weapon)) m.sniperRunsInHandEarly += dt;
      }
    }
  };
  return {
    measure,
    spells,
    stands,
    /** Ends the open stand spells: call it after the last step of a match. */
    finish() {
      for (const p of world.players.values()) {
        const m = measure[kindOf(p.id)];
        if (m) standOf(p, m, of(p.id), false, 0);
      }
      // A kill with a sniper rifle that still waits for its shot has none.
      for (const w of watch.values()) for (const k of w.sniperKills ?? []) k.m.sniperKillsNoShot++;
    },
    time(player) {
      const c = player.controller;
      const m = measure[kindOf(player.id)];
      if (!c?.command || !m || timed.has(c)) return;
      timed.add(c);
      const command = c.command.bind(c);
      c.command = (w, me) => {
        const t = now();
        const cmd = command(w, me);
        timeCommand(m, now() - t);
        return cmd;
      };
    },
    events(events) {
      for (const e of events) {
        if (e.type === 'shot') {
          const ws = of(e.player);
          // A shot of a gun: the knife cuts the air on a run too, and that is no fight.
          if (!e.stab && e.weapon !== 'knife') {
            const rest = world.time - (ws.gunAt ?? -Infinity);
            if (measure[kindOf(e.player)] && rest >= GAP[0] && rest <= GAP[1]) {
              measure[kindOf(e.player)].gaps++;
              if ((ws.gapSide ?? 0) >= STEP_GAP) measure[kindOf(e.player)].gapsStep++;
            }
            ws.gapSide = 0;
            ws.gunAt = world.time;
          }
          ws.fightAt = world.time;
          ws.shotAt = world.time;
          ws.shotGroup = groupOf(e.weapon);
          if (aimStats) shots.push([world.time, e.player]);
          const p = world.players.get(e.player);
          const m = measure[kindOf(e.player)];
          if (p && m && !e.stab && e.weapon !== 'knife') {
            const moving = Math.hypot(p.body.velocity[0], p.body.velocity[1]) > 140;
            m.shots++;
            const g = groupOf(e.weapon);
            if (g === 'sniper') m.shotsSniper++;
            else if (g === 'rifle') m.shotsRifle++;
            else if (g === 'pistol') m.shotsPistol++;
            if (moving) m.shotsMoving++;
            if (SNIPERS.has(e.weapon)) sniperShot(m, ws, p, e.weapon);
            if (RIFLES.has(e.weapon)) {
              m.rifleShots++;
              if (moving) m.rifleShotsMoving++;
              let nearest = Infinity;
              for (const q of world.players.values()) {
                if (q.alive && q.team !== p.team && (q.team === 'T' || q.team === 'CT')) nearest = Math.min(nearest, Math.hypot(q.body.origin[0] - p.body.origin[0], q.body.origin[1] - p.body.origin[1], q.body.origin[2] - p.body.origin[2]));
              }
              const range = nearest < RANGES[0] ? 'Near' : nearest < RANGES[1] ? 'Mid' : 'Far';
              m[`rifle${range}`]++;
              if (moving) {
                m[`rifleRun${range}`]++;
                const speed = Math.hypot(p.body.velocity[0], p.body.velocity[1]);
                m[speed < 180 ? 'rifleRun180' : speed < 220 ? 'rifleRun220' : 'rifleRunFull']++;
              }
            }
          }
        } else if (e.type === 'zoom') {
          // A press of the scope: a shot of the same step comes after it in the events.
          const wz = of(e.player);
          if (e.zoom > 0 && !((wz.zoom ?? 0) > 0)) wz.zoomAt = world.time;
          wz.zoom = e.zoom;
        } else if (e.type === 'hurt') {
          const wh = of(e.player);
          const p = world.players.get(e.player);
          // Out of a fight and at a stand until this hit: where the feet are a second later says what the player did
          // about it.
          if (p?.alive && measure[kindOf(e.player)] && world.time - wh.fightAt >= FIGHT_MEMORY && Math.hypot(p.body.velocity[0], p.body.velocity[1]) < SIDE_SPEED) wh.cold = { at: world.time, from: [p.body.origin[0], p.body.origin[1]] };
          wh.fightAt = world.time;
          wh.hurtAt = world.time;
        }
        else if (e.type === 'throw') {
          if (measure[kindOf(e.player)]) measure[kindOf(e.player)].throws++;
        } else if (e.type === 'blind') {
          // A white-out of a second or more, of an enemy's flashbang.
          const by = world.players.get(e.by);
          const p = world.players.get(e.player);
          if (by && p && by.team !== p.team && e.hold >= 1 && measure[kindOf(by.id)]) measure[kindOf(by.id)].blinded++;
        }
        else if (e.type === 'kill') {
          const victim = world.players.get(e.victim);
          const killer = world.players.get(e.killer);
          if (aimStats && killer && victim && killer.team !== victim.team) kills.push({ t: world.time, killer: killer.id, victim: victim.id, kind: kindOf(killer.id), weapon: e.weapon, head: Boolean(e.headshot) });
          if (victim && measure[kindOf(victim.id)]) {
            measure[kindOf(victim.id)].deaths++;
            // The hand of the tick before: a dead player holds nothing.
            if (of(victim.id).hand === 'knife' && !world.knifeRound) measure[kindOf(victim.id)].deathsKnife++;
          }
          if (killer && victim && killer.team !== victim.team && measure[kindOf(killer.id)]) {
            const m = measure[kindOf(killer.id)];
            m.kills++;
            if (e.headshot) m.headshots++;
            if (gunKill(e.weapon)) {
              m.gunKills++;
              if (e.headshot) m.gunHeads++;
            }
            if (SNIPERS.has(e.weapon) && victim.body) sniperKill(killer, victim);
          }
        }
      }
    },
    /** The engagements of the kills so far, by the kind of the killer: {kind: [engagement]} (tools/aim-stats.js). */
    engagements() {
      const out = {};
      if (!aimStats) return out;
      for (const name of names) {
        const own = kills.filter((k) => k.kind === name && gunKill(k.weapon));
        if (own.length) out[name] = aimStats.engagements(world.level, tracks, shots, own);
      }
      return out;
    },
    /** The shots of the kills so far, by the kind of the killer: {kind: [{group, head, shots}]} (players.js). */
    bursts() {
      const out = {};
      if (!aimStats) return out;
      const byPlayer = shotsBy(shots);
      for (const k of kills) {
        if (!GUN_GROUPS.has(groupOf(k.weapon))) continue;
        const burst = shotsOfKill(tracks, byPlayer, k);
        if (burst.length) (out[k.kind] ??= []).push({ group: groupOf(k.weapon), head: k.head, shots: burst });
      }
      return out;
    },
    sample(live) {
      ticks++;
      // The start of the round's live time: the first live sample after a sample that was not live.
      if (live && !wasLive) {
        liveAt = world.time;
        round++;
      }
      if (!live && wasLive) for (const w of watch.values()) w.peeking = null;
      wasLive = live;
      if (aimStats && ticks % AIM_TICKS === 0) {
        for (const p of world.players.values()) {
          if (p.team !== 'T' && p.team !== 'CT') continue;
          const o = p.body.origin;
          let track = tracks.get(p.id);
          if (!track) tracks.set(p.id, (track = []));
          // The view with its punch, as a demo holds it.
          track.push([world.time, { x: o[0], y: o[1], z: o[2], yaw: p.yaw + p.punch[1], pitch: p.pitch + p.punch[0], dead: !p.alive, duck: Boolean(p.body.ducked) }]);
        }
      }
      for (const p of world.players.values()) {
        const m = measure[kindOf(p.id)];
        if (!m) continue;
        const w = of(p.id);
        const fighting = live && p.alive && world.time - (w.gunAt ?? -Infinity) < FIGHT_MEMORY;
        // The scope as the world holds it after this step, and since when it is up.
        const zoom = p.zoom ?? 0;
        if (zoom > 0 && !((w.zoom ?? 0) > 0)) w.zoomAt = world.time;
        w.zoom = zoom;
        // A fight ends with its memory, with the round's live time, or with the death.
        if (w.inFight && !fighting) {
          m.fights++;
          if (w.fightSide >= STEP_FIGHT) m.fightsStep++;
        }
        if (fighting && !w.inFight) w.fightSide = 0;
        w.inFight = fighting;
        if (!p.alive) {
          w.cold = null;
          continue;
        }
        bodyTick(m, w, p, live, fighting);
        if (live && world.time - liveAt < EARLY) m.aliveEarly += world.tickSeconds;
        // A jump right after a landing is a hop of a chain. A climb onto a ladder is no jump.
        // Off the floor: the lift of this time in the air says what it was (a jump, or a tap of the duck). The speed
        // of the rise does not: a recording of 17 frames a second holds the start of a jump too coarsely for it.
        if (live && w.ground && !p.body.onGround && !p.body.onLadder) {
          const fight = world.time - w.fightAt < FIGHT_MEMORY;
          w.air = { z: w.z ?? p.body.origin[2], at: world.time, peak: 0, top: world.time, fight, run: Math.hypot(p.body.velocity[0], p.body.velocity[1]) >= SLOW, ducked: Boolean(w.ducked) };
          w.air.jump = { hop: ticks - (w.landed ?? -Infinity) <= HOP_TICKS, z: w.air.z, fight: world.time - w.fightAt < FIGHT_MEMORY, shotFight: world.time - (w.gunAt ?? -Infinity) < FIGHT_MEMORY, hurt: world.time - (w.hurtAt ?? -Infinity) < 1, shot: world.time - (w.shotAt ?? -Infinity) < 1, gun: w.shotGroup, early: world.time - liveAt < EARLY, slow: Math.hypot(p.body.velocity[0], p.body.velocity[1]) < SLOW, seen: Boolean(w.seen), near: Boolean(w.near) };
        }
        if (w.air && !p.body.onGround) {
          const lift = p.body.origin[2] - w.air.z;
          if (lift > w.air.peak) {
            w.air.peak = lift;
            w.air.top = world.time;
          }
        }
        if (!w.ground && p.body.onGround) {
          w.landed = ticks;
          const air = w.air;
          w.air = null;
          // A tap of the duck: from a stand, a lift of about 18 units, and back on the level of its start.
          const tap = air && !air.ducked && air.peak >= TAP_LIFT[0] && air.peak <= TAP_LIFT[1] && Math.abs(p.body.origin[2] - air.z) <= TAP_LEVEL && world.time - air.at <= TAP_SECONDS;
          if (tap) {
            m.taps++;
            m[air.fight ? 'tapsFight' : air.run ? 'tapsRun' : 'tapsStand']++;
          }
          // A jump lifts the feet over the lift of a tap. A walk off an edge lifts nothing, and in a recording a
          // stand out of a duck lifts 18 units between two frames.
          w.jump = air && air.peak > TAP_LIFT[1] ? air.jump : null;
          if (w.jump) {
            m.jumps++;
            if (w.jump.shotFight) m.fightJumps++;
            if (w.jump.hop) m.hops++;
            const rise = p.body.origin[2] - w.jump.z;
            const what = w.jump.fight ? 'jumpsFight' : rise > LEDGE ? 'jumpsUp' : rise < -LEDGE ? 'jumpsDown' : 'jumpsFlat';
            m[what]++;
            if (what === 'jumpsFlat') {
              if (air && air.top - (w.flatTop ?? -Infinity) <= CHAIN_SECONDS) m.chained++;
              w.flatTop = air?.top ?? world.time;
            }
            if (what === 'jumpsFight' && w.jump.hurt) m.jumpsFightHurt++;
            if (what === 'jumpsFight' && w.jump.shot) {
              m.jumpsFightShot++;
              if (w.jump.gun === 'sniper') m.jumpsShotSniper++;
              else if (w.jump.gun === 'rifle') m.jumpsShotRifle++;
              else if (w.jump.gun === 'pistol') m.jumpsShotPistol++;
            }
            if (what === 'jumpsFight' && w.jump.slow) m.jumpsFightSlow++;
            if (what === 'jumpsFlat' && w.jump.early) m.jumpsFlatEarly++;
            if (what === 'jumpsFlat' && w.jump.slow) m.jumpsFlatSlow++;
            if (what === 'jumpsFlat' && w.jump.seen) m.jumpsFlatSeen++;
            if (what === 'jumpsFlat' && w.jump.near) m.jumpsFlatNear++;
            w.jump = null;
          }
        }
        w.ground = Boolean(p.body.onGround);
        if (w.ground) {
          w.z = p.body.origin[2];
          w.ducked = p.body.ducked;
        }
        // The feet of a fight: a step across the view, and each change of its side.
        if (live && world.time - w.fightAt < FIGHT_MEMORY && p.body.onGround) {
          const yaw = (p.yaw * Math.PI) / 180;
          const across = p.body.velocity[0] * Math.sin(yaw) - p.body.velocity[1] * Math.cos(yaw);
          const side = across > SIDE_SPEED ? 1 : across < -SIDE_SPEED ? -1 : 0;
          if (side) {
            m.sideSeconds += world.tickSeconds;
            if (w.side && side !== w.side && world.time - (w.sideAt ?? -Infinity) < 2) m.sideTurns++;
            w.side = side;
            w.sideAt = world.time;
          }
        } else if (world.time - w.fightAt >= FIGHT_MEMORY) w.side = 0;
      }
      if (ticks % SAMPLE_TICKS) return;
      const dt = SAMPLE_TICKS * world.tickSeconds;
      for (const p of world.players.values()) {
        const m = measure[kindOf(p.id)];
        if (!m) continue;
        const w = of(p.id);
        const goal = p.controller?.state?.lastGoal ?? null;
        standOf(p, m, w, live, dt);
        if (aimStats && live && p.alive) {
          if (w.peeking?.measure !== m) w.peeking = { measure: m };
          samplePeek(w.peeking, m, p, world, clear);
        } else w.peeking = null;
        if (!live || !p.alive || world.time - w.fightAt < FIGHT_MEMORY) {
          end('wall', p, w.wallSince, w.wallGoal);
          end('stuck', p, w.stuckSince, w.stuckGoal);
          w.wallSince = null;
          w.stuckSince = null;
          if (live && p.alive) m.alive += dt;
          continue;
        }
        m.alive += dt;
        const o = p.body.origin;
        const eye = [o[0], o[1], o[2] + p.body.eye];
        // The enemies of this moment: one within NEAR_ENEMY, and one with a clear line from eye to eye.
        w.seen = false;
        w.near = false;
        // The hidden enemies within HIDDEN_RANGE (no clear line from eye to eye), and the least angle from the view
        // to the head of one of them.
        let hidden = Infinity;
        for (const q of world.players.values()) {
          if (!q.alive || q.team === p.team || (q.team !== 'T' && q.team !== 'CT')) continue;
          const qo = q.body.origin;
          const gap = Math.hypot(qo[0] - o[0], qo[1] - o[1], qo[2] - o[2]);
          if (gap < NEAR_ENEMY) w.near = true;
          if (w.seen && gap >= HIDDEN_RANGE) continue;
          const head = [qo[0], qo[1], qo[2] + q.body.eye];
          traceBox(world.level, HULL_POINT, eye, head, tr);
          if (tr.fraction >= 1) w.seen = true;
          else if (gap < HIDDEN_RANGE) {
            const yaw = (Math.atan2(head[1] - eye[1], head[0] - eye[0]) * 180) / Math.PI;
            const pitch = (-Math.atan2(head[2] - eye[2], Math.hypot(head[0] - eye[0], head[1] - eye[1])) * 180) / Math.PI;
            hidden = Math.min(hidden, Math.hypot(((((yaw - p.yaw - p.punch[1] + 540) % 360) + 360) % 360) - 180, pitch - p.pitch - p.punch[0]));
          }
        }
        if (hidden < Infinity) {
          m.hid += dt;
          if (hidden < HIDDEN_ON[0]) m.hidOn += dt;
          if (hidden < HIDDEN_ON[1]) m.hidNear += dt;
        }
        m.calm += dt;
        if (w.seen) m.calmSeen += dt;
        if (w.near) m.calmNear += dt;
        const a = (p.yaw * Math.PI) / 180;
        traceBox(world.level, HULL_POINT, eye, [eye[0] + Math.cos(a) * WALL_GAP, eye[1] + Math.sin(a) * WALL_GAP, eye[2]], tr);
        if (tr.fraction >= 1) {
          end('wall', p, w.wallSince, w.wallGoal);
          w.wallSince = null;
        } else if (w.wallSince === null) [w.wallSince, w.wallGoal] = [world.time, goal];
        if (w.wallSince !== null) m.wall += spell(world.time - w.wallSince, dt);
        const wants = Boolean(p.lastCmd?.forward || p.lastCmd?.side);
        if (!wants || !w.stuckAt || Math.hypot(o[0] - w.stuckAt[0], o[1] - w.stuckAt[1], o[2] - w.stuckAt[2]) > STUCK_CIRCLE) {
          end('stuck', p, w.stuckSince, w.stuckGoal);
          w.stuckAt = [...o];
          w.stuckSince = wants ? world.time : null;
          w.stuckGoal = goal;
        }
        if (w.stuckSince !== null) m.stuck += spell(world.time - w.stuckSince, dt);
      }
    },
  };
}

/** The seconds that a spell adds at one sample: nothing before SPELL, all of it when it reaches SPELL, then the step. */
function spell(length, dt) {
  if (length < SPELL) return 0;
  return length - dt < SPELL ? length : dt;
}

/**
 * The reference bots: the bots of csbih-player with no route and no player's profile. `views` and `lineups` are the
 * map's data of all demos (load.js loadMapData), or null and [].
 */
export function referenceKind(core, { views = null, lineups = [] } = {}) {
  return {
    name: 'ref',
    round(world, player) {
      player.controller = core.bot.botController({ profile: {}, spots: [], views, lineups });
      core.economy.botBuy(world, player, { guns: [] });
    },
  };
}

/**
 * Plays one match and returns its rounds and measures. `sides` gives the kind of each side: {T: kind, CT: kind}; a
 * kind is {name, round(world, player, match), attach?(world, {seed})}. `facts: true` also returns the places of
 * the players in each round, as strategies.js roundFacts gives them for a recorded match (`facts`). `aimStats`
 * (load.js loadAimStats) also returns the engagements of the kills by kind (`aim`); the measure reads the players
 * from outside, so the match is the same with it and without it. `record` (record.js Recorder) takes the match as a
 * timeline, also from outside. `first` gives the id of the first player of each side: a team that changes sides
 * between two matches keeps its ids. `until(score)` ends the match after a round, before `rounds` are played.
 */
export function runMatch({ core, level, sides, seed = 1, rounds = 12, options = {}, facts = false, aimStats = null, record = null, first = { T: 1, CT: 6 }, until = null }) {
  const { World } = core.world;
  const { Match } = core.match;
  // The doors of the level where its file has them: a match does not depend on the matches before it.
  restLevel(level);
  const world = new World(level.hulls, { seed, nav: level.nav, rules: level.rules });
  world.bodyOf = body;
  const kindOf = new Map();
  for (const side of ['T', 'CT']) {
    const spawns = level.rules.spawns.filter((s) => s.side === side);
    if (spawns.length < 5) throw new Error(`${level.map} has ${spawns.length} spawns for ${side}.`);
    for (let i = 0; i < 5; i++) {
      const id = first[side] + i;
      world.addPlayer({ id, name: `${side}${i + 1}`, team: side, origin: spawns[i].origin, yaw: spawns[i].yaw ?? 0 });
      kindOf.set(id, sides[side]);
    }
  }
  const kinds = [...new Set(Object.values(sides))];
  for (const kind of kinds) kind.attach?.(world, { seed });
  const g = gauge(core, world, (pid) => kindOf.get(pid).name, kinds.map((k) => k.name), aimStats);
  const match = new Match(world, { ...options, last: rounds }, {
    newRound: () => {
      for (const p of world.players.values()) {
        kindOf.get(p.id).round(world, p, match);
        g.time(p);
      }
    },
  });
  const played = [];
  const sampler = facts ? roundSampler(world) : null;
  let round = null;
  let ticks = 0;
  let stepMs = 0;
  while (!match.over) {
    const from = world.events.length;
    const t = now();
    world.step();
    match.tick();
    stepMs += now() - t;
    ticks++;
    const events = world.events.slice(from);
    g.events(events);
    sampler?.events(events);
    record?.tick(world, events, match.options.roundTime);
    for (const e of events) {
      if (e.type === 'round' && e.phase === 'start') round = { number: e.number, planted: false, kills: { T: 0, CT: 0 } };
      else if (e.type === 'round' && e.phase === 'end') played.push({ number: e.number, winner: e.winner, reason: e.reason, seconds: world.time - match.liveAt, planted: round.planted, kills: round.kills });
      else if (e.type === 'planted') round.planted = true;
      else if (e.type === 'kill') {
        const killer = world.players.get(e.killer);
        const victim = world.players.get(e.victim);
        if (killer && victim && killer.team !== victim.team) round.kills[killer.team]++;
      }
    }
    world.events.length = 0;
    if (until && match.result && until(match.score)) match.options.last = match.number;
    g.sample(match.result === null && world.time >= world.freezeUntil);
    sampler?.sample(match.result === null && world.time >= world.freezeUntil);
    if (match.result === null && world.time - match.liveAt > (match.options.roundTime ?? 105) + ROUND_LIMIT) throw new Error(`Round ${match.number} on ${level.map} (seed ${seed}) does not end.`);
  }
  g.finish();
  record?.close(world, 1);
  return { map: level.map, seed, sides: { T: sides.T.name, CT: sides.CT.name }, score: { ...match.score }, rounds: played, measure: g.measure, spells: g.spells, stands: g.stands, ticks, stepMs, ...(sampler ? { facts: sampler.rounds } : {}), ...(aimStats ? { aim: g.engagements() } : {}) };
}

/** Sums matches into one table: rounds, wins by side and by kind, the reasons, and the measures by kind. */
export function summarize(matches) {
  const out = { matches: matches.length, rounds: 0, bySide: { T: 0, CT: 0 }, byKind: {}, reasons: {}, plants: 0, seconds: 0, noKillTimeouts: 0, measure: {}, ticks: 0, stepMs: 0 };
  for (const m of matches) {
    out.ticks += m.ticks;
    out.stepMs += m.stepMs;
    for (const r of m.rounds) {
      out.rounds++;
      out.seconds += r.seconds;
      if (r.planted) out.plants++;
      const t = (out.measure[m.sides.T] ??= blank());
      t.roundsT++;
      if (r.planted) t.plantsT++;
      out.reasons[r.reason] = (out.reasons[r.reason] ?? 0) + 1;
      if (r.reason === 'Target_Saved' && r.kills.T + r.kills.CT === 0) out.noKillTimeouts++;
      if (!r.winner) continue;
      out.bySide[r.winner]++;
      const kind = m.sides[r.winner];
      out.byKind[kind] = (out.byKind[kind] ?? 0) + 1;
    }
    addMeasures(out.measure, m.measure);
  }
  return out;
}

/** Adds the measures of one run (by kind) into a sum. */
export function addMeasures(sum, measure) {
  for (const [kind, v] of Object.entries(measure)) {
    const s = (sum[kind] ??= blank());
    for (const k of Object.keys(s)) {
      if (Array.isArray(s[k])) s[k].forEach((n, i) => (s[k][i] = n + (v[k]?.[i] ?? 0)));
      else s[k] = k === 'msMax' ? Math.max(s[k], v[k] ?? 0) : s[k] + (v[k] ?? 0);
    }
  }
  return sum;
}

const pct = (n, of) => (of ? `${((n / of) * 100).toFixed(1)}%` : '-');

/**
 * The stand spells of matches (gauge, standOf) as lines for a tool's report. For each kind: the count, the seconds,
 * the share of its living time and the longest spell by cause, with the goals of the bots in each cause; then the
 * `n` longest spells with their place. A match is {map, seed, measure, stands}.
 */
export function standLines(matches, n = 20) {
  const all = matches.flatMap((m) => (m.stands ?? []).map((x) => ({ ...x, map: m.map, seed: m.seed })));
  const alive = {};
  for (const m of matches) for (const [kind, v] of Object.entries(m.measure)) alive[kind] = (alive[kind] ?? 0) + v.alive;
  const lines = [];
  for (const kind of Object.keys(alive)) {
    const own = all.filter((x) => x.kind === kind);
    const sum = (list) => list.reduce((t, x) => t + x.seconds, 0);
    lines.push(`${kind.padEnd(8)} stand spells (within ${STAND_CIRCLE} units for ${STAND_SECONDS} s or more): ${own.length} spells, ${sum(own).toFixed(0)} s, ${pct(sum(own), alive[kind])} of ${alive[kind].toFixed(0)} s alive`);
    const causes = new Map();
    for (const x of own) causes.set(x.cause, [...(causes.get(x.cause) ?? []), x]);
    for (const [cause, list] of [...causes].sort((a, b) => sum(b[1]) - sum(a[1]))) {
      const by = (key) => {
        const parts = new Map();
        for (const x of list) parts.set(x[key] ?? '-', (parts.get(x[key] ?? '-') ?? 0) + x.seconds);
        return [...parts].sort((a, b) => b[1] - a[1]).map(([g, t]) => `${g} ${t.toFixed(0)}`).join(', ');
      };
      lines.push(`  ${cause.padEnd(13)} ${String(list.length).padStart(5)} spells ${sum(list).toFixed(0).padStart(6)} s ${pct(sum(list), alive[kind]).padStart(6)}  the longest ${Math.max(...list.map((x) => x.seconds)).toFixed(1).padStart(5)} s  by goal (s): ${by('goal')}  |  by walk (s): ${by('walk')}`);
    }
    // The holds by the goal of the bot: what a person sees of each. The feet are planted in a spell when they stay
    // within STILL_CIRCLE units for STAND_SECONDS or more of it.
    const holds = own.filter((x) => x.cause === 'hold');
    const goals = new Map();
    for (const x of holds) goals.set(x.goal, [...(goals.get(x.goal) ?? []), x]);
    if (holds.length) lines.push(`  the holds of ${kind} by goal: spells, seconds, share of the time alive, the longest; the spells with the feet planted for ${STAND_SECONDS} s or more, and the turn of the view in them`);
    for (const [goal, list] of [...goals].sort((a, b) => sum(b[1]) - sum(a[1]))) {
      const planted = list.filter((x) => (x.still ?? 0) >= STAND_SECONDS);
      const turn = planted.length ? planted.reduce((t, x) => t + x.turn * x.seconds, 0) / sum(planted) : 0;
      lines.push(`    ${String(goal).padEnd(8)} ${String(list.length).padStart(5)} spells ${sum(list).toFixed(0).padStart(6)} s ${pct(sum(list), alive[kind]).padStart(6)}  the longest ${Math.max(...list.map((x) => x.seconds)).toFixed(1).padStart(5)} s  |  planted ${String(planted.length).padStart(4)} spells ${sum(planted).toFixed(0).padStart(6)} s ${pct(sum(planted), alive[kind]).padStart(6)}, the longest ${planted.length ? Math.max(...planted.map((x) => x.still)).toFixed(1) : '-'} s, the view turns ${turn.toFixed(0)} degrees a second`);
    }
  }
  // Where the bots are stuck: the spells with a move key (and those on a ladder) by map and place, in cells of
  // PLACE_CELL units.
  const places = new Map();
  for (const x of all) {
    if (!x.cause.startsWith('stuck') && x.cause !== 'ladder') continue;
    const key = `${x.kind} ${x.map} about ${x.at.map((v) => Math.round(v / PLACE_CELL) * PLACE_CELL).join(',')}`;
    const p = places.get(key) ?? { seconds: 0, count: 0, causes: new Map() };
    p.seconds += x.seconds;
    p.count++;
    p.causes.set(x.cause, (p.causes.get(x.cause) ?? 0) + x.seconds);
    places.set(key, p);
  }
  if (places.size) lines.push(`The places with the most stuck time (cells of ${PLACE_CELL} units):`);
  for (const [key, p] of [...places].sort((a, b) => b[1].seconds - a[1].seconds).slice(0, n)) {
    lines.push(`  ${key.padEnd(44)} ${String(p.count).padStart(3)} spells ${p.seconds.toFixed(0).padStart(5)} s  (${[...p.causes].sort((a, b) => b[1] - a[1]).map(([c, t]) => `${c} ${t.toFixed(0)}`).join(', ')})`);
  }
  lines.push('The longest spells:');
  for (const x of all.sort((p, q) => q.seconds - p.seconds).slice(0, n)) {
    const block = Object.entries(x.block).map(([k, v]) => `${k} ${v}`).join(' ');
    lines.push(`  ${x.kind.padEnd(6)} ${x.cause.padEnd(13)} ${x.seconds.toFixed(1).padStart(5)} s  ${x.map} seed ${x.seed} round ${x.round} from ${x.from.toFixed(0)} s  ${x.team.padEnd(2)} at ${x.at.join(',')}  goal ${x.goal}  walk ${x.walk ?? '-'}  keys ${x.wants}${block ? ` (${block})` : ''}  fight ${x.fight}  feet planted ${x.still ?? '-'} s  ends by ${x.end}`);
  }
  return lines;
}

/**
 * The orders of a pairing of kinds `a` and `b`, as [kind of T, kind of CT]. With `both` each kind plays each side
 * on the same seed. One kind against itself has one order: the other order is the same match a second time.
 */
export function ordersOf(a, b, both = true) {
  return both && a !== b ? [[a, b], [b, a]] : [[a, b]];
}

/** One line of the measures of a kind, for a tool's report. */
export function measureLine(kind, m) {
  const minutes = Math.max(1, m.alive / 60);
  return `${kind.padEnd(8)} G3 wall ${pct(m.wall, m.alive)}  stuck ${pct(m.stuck, m.alive)}  stand ${pct(m.stand, m.alive)}  boxes in each other ${m.overlap.toFixed(1)} s  |  G5 ${((m.ms / Math.max(1, m.commands)) * 10).toFixed(3)} ms for ten bots a tick (one command of one bot: p99 ${Number.isFinite(commandPart(m, 0.99)) ? commandPart(m, 0.99).toFixed(3) : '-'} ms, over ${SLOW_COMMAND} ms ${m.msSlow} of ${m.commands}, the longest ${m.msMax.toFixed(1)} ms)  |  kills ${m.kills} deaths ${m.deaths} headshots ${pct(m.gunHeads, m.gunKills)} of ${m.gunKills} gun kills  |  G4 plants as the Ts ${pct(m.plantsT, m.roundsT)} of ${m.roundsT} rounds  |  G7 jumps a minute ${(m.jumps / minutes).toFixed(1)} (in a chain ${(m.hops / minutes).toFixed(2)})  shots on the run ${pct(m.shotsMoving, m.shots)} (rifles ${pct(m.rifleShotsMoving, m.rifleShots)})  grenades a minute ${(m.throws / minutes).toFixed(2)} (enemies blinded ${m.blinded})`;
}

/** One line of the feet of a kind: its jumps a minute by what they were, and its rifle shots on the run by the range. */
export function feetLine(kind, m) {
  const minutes = Math.max(1, m.alive / 60);
  const rate = (n) => (n / minutes).toFixed(2);
  const run = (range) => `${pct(m[`rifleRun${range}`], m[`rifle${range}`])} of ${m[`rifle${range}`]}`;
  const speeds = `by the speed: 140 to 180 ${pct(m.rifleRun180, m.rifleShots)}, to 220 ${pct(m.rifleRun220, m.rifleShots)}, over 220 ${pct(m.rifleRunFull, m.rifleShots)} of all rifle shots`;
  const early = m.aliveEarly > 0 ? (m.jumpsFlatEarly / (m.aliveEarly / 60)).toFixed(2) : '-';
  const late = m.alive - m.aliveEarly > 0 ? ((m.jumpsFlat - m.jumpsFlatEarly) / ((m.alive - m.aliveEarly) / 60)).toFixed(2) : '-';
  const per = (n, seconds) => (seconds > 0 ? (n / (seconds / 60)).toFixed(2) : '-');
  const where = `with an enemy in a clear line ${per(m.jumpsFlatSeen, m.calmSeen)} (${pct(m.calmSeen, m.calm)} of the time), with none ${per(m.jumpsFlat - m.jumpsFlatSeen, m.calm - m.calmSeen)}; with an enemy within ${NEAR_ENEMY} units ${per(m.jumpsFlatNear, m.calmNear)} (${pct(m.calmNear, m.calm)} of the time), with none ${per(m.jumpsFlat - m.jumpsFlatNear, m.calm - m.calmNear)}`;
  const per100 = (jumps, shots) => (shots ? ((jumps / shots) * 100).toFixed(1) : '-');
  const fights = `(${pct(m.jumpsFightHurt, m.jumpsFight)} within a second of a hit taken, ${pct(m.jumpsFightShot, m.jumpsFight)} of an own shot, ${pct(m.jumpsFightSlow, m.jumpsFight)} from under ${SLOW} units a second; jumps after 100 shots: sniper ${per100(m.jumpsShotSniper, m.shotsSniper)}, rifle ${per100(m.jumpsShotRifle, m.shotsRifle)}, pistol ${per100(m.jumpsShotPistol, m.shotsPistol)}; ${m.jumpsShotSniper} / ${m.jumpsShotRifle} / ${m.jumpsShotPistol} jumps)`;
  return `${kind.padEnd(8)} G7 jumps a minute: in a fight ${rate(m.jumpsFight)} ${fights}, up a ledge ${rate(m.jumpsUp)}, down a ledge ${rate(m.jumpsDown)}, on the flat ${rate(m.jumpsFlat)} (in the first ${EARLY} s ${early}, later ${late}; from under ${SLOW} units a second ${pct(m.jumpsFlatSlow, m.jumpsFlat)}; ${where})  |  rifle shots on the run, the nearest enemy under ${RANGES[0]}: ${run('Near')}, to ${RANGES[1]}: ${run('Mid')}, further: ${run('Far')}; ${speeds}`;
}

/** One line of the style of the feet of a kind: its taps of the duck a minute, its chains of hops, and the steps of its fights. */
export function styleLine(kind, m) {
  const minutes = Math.max(1, m.alive / 60);
  const rate = (n) => (n / minutes).toFixed(2);
  const beat = m.sideTurns ? `${(m.sideSeconds / m.sideTurns).toFixed(2)} s of side steps for each change of side (${m.sideTurns} changes)` : 'no change of side';
  const peek = m.peeks ? `  |  ${m.peeks} openings, ${pct(m.peekSide, m.peeks)} with a side step, ${pct(m.peekBack, m.peeks)} back in cover by 0.6 s, ${pct(m.peekAgain, m.peeks)} out again by 1.5 s` : '';
  return `${kind.padEnd(8)} G7 taps of the duck a minute: ${rate(m.taps)} (on a run ${rate(m.tapsRun)}, from a stand ${rate(m.tapsStand)}, in a fight ${rate(m.tapsFight)}); flat jumps in a chain: ${pct(m.chained, m.jumpsFlat)} of ${m.jumpsFlat}; in a fight: ${beat}${peek}`;
}

/**
 * One line of the body of a kind in a fight and of its hand (roadmap C3): the steps of its fights and of the rests
 * between its shots, its duck, its feet in a reload and after a hit at a stand out of a fight, the knife and the sniper rifle.
 */
export function bodyLine(kind, m) {
  const minutes = Math.max(1, m.alive / 60);
  const reload = m.reloadFight > 0 ? `${(m.reloadFightWay / m.reloadFight).toFixed(0)} units a second, ${pct(m.reloadFightMoving, m.reloadFight)} over ${SIDE_SPEED} (${m.reloadFight.toFixed(0)} s)` : 'none';
  const cold = m.coldHits ? `${(m.coldHitWay / m.coldHits).toFixed(0)} units in the second after (${m.coldHits} hits)` : 'none';
  const late = m.sniperRuns - m.sniperRunsEarly;
  const sniper = m.sniperRuns > 0 ? `${pct(m.sniperRunsInHand, m.sniperRuns)} of ${m.sniperRuns.toFixed(0)} s (in the first ${EARLY} s of a round ${pct(m.sniperRunsInHandEarly, m.sniperRunsEarly)} of ${m.sniperRunsEarly.toFixed(0)} s, later ${pct(m.sniperRunsInHand - m.sniperRunsInHandEarly, late)} of ${late.toFixed(0)} s)` : 'no sniper rifle';
  return `${kind.padEnd(8)} G9 body (a fight: ${FIGHT_MEMORY} s after an own shot of a gun): fights with side steps ${pct(m.fightsStep, m.fights)} of ${m.fights}; rests between own shots with a step ${pct(m.gapsStep, m.gaps)} of ${m.gaps}; side steps ${pct(m.fightSide, m.fightGround)} of the fight time; jumps a minute of fight time ${m.fightSeconds > 0 ? (m.fightJumps / (m.fightSeconds / 60)).toFixed(2) : '-'} (${m.fightJumps} jumps; in a fight ${pct(m.fightSeconds, m.handSeconds)} of the time); ducked ${pct(m.fightDuck, m.fightSeconds)} of the fight time, ${pct(m.duck, m.handSeconds)} of all; a reload in a fight: ${reload}; a hit at a stand out of a fight: ${cold}  |  the knife out ${pct(m.knife, m.handSeconds)} of the time, ${(m.knife / minutes).toFixed(1)} s a minute, deaths with it out ${pct(m.deathsKnife, m.deaths)} of ${m.deaths}; a run with the sniper rifle in the hand: ${sniper}`;
}

/**
 * The lines of the scope of a kind: its shots and kills with a sniper rifle, with the scope and without it, by the
 * distance to the target. Empty for a kind that fired no sniper rifle.
 */
export function scopeLines(kind, m) {
  const sum = (list) => list.reduce((t, n) => t + n, 0);
  const shots = sum(m.scopedShots) + sum(m.bareShots);
  if (!shots && !sum(m.blindShots)) return [];
  const row = (list) => list.join(' / ');
  const far = (list) => list[2] + list[3];
  const past = (list) => list[1] + list[2] + list[3];
  const bareKills = sum(m.bareKills);
  const times = m.scopeTimes.map((n, i) => `${i < SCOPE_TIMES.length ? `under ${SCOPE_TIMES[i]} s` : 'longer'} ${n}`).join(', ');
  const pad = ''.padEnd(10);
  return [
    `${kind.padEnd(8)} G9 scope, the shots of a sniper rifle by the distance to their target (under ${SCOPE_BANDS[0]} / to ${SCOPE_BANDS[1]} / to ${SCOPE_BANDS[2]} / further, units): with the scope ${row(m.scopedShots)}; without it ${row(m.bareShots)}; with no enemy in a clear line ${m.blindShots[0]} with the scope and ${m.blindShots[1]} without`,
    `${pad}kills with the scope ${row(m.scopedKills)}; without it ${row(m.bareKills)} (near ${pct(m.bareKills[0], bareKills)} of ${bareKills}); kills that no shot was found for ${m.sniperKillsNoShot}`,
    `${pad}shots over ${SCOPE_BANDS[1]} units without the scope: ${pct(far(m.bareShots), far(m.bareShots) + far(m.scopedShots))} of ${far(m.bareShots) + far(m.scopedShots)}; over ${SCOPE_BANDS[0]} units: ${pct(past(m.bareShots), past(m.bareShots) + past(m.scopedShots))} of ${past(m.bareShots) + past(m.scopedShots)}`,
    `${pad}the crosshair on the body at a shot over ${SCOPE_BANDS[1]} units: with the scope ${pct(far(m.scopedOn), far(m.scopedShots))}, without it ${pct(far(m.bareOn), far(m.bareShots))}; under ${SCOPE_BANDS[0]} units: ${pct(m.scopedOn[0], m.scopedShots[0])} and ${pct(m.bareOn[0], m.bareShots[0])}`,
    `${pad}the seconds in the scope before a shot over ${SCOPE_BANDS[0]} units: ${times}; shots over ${SCOPE_BANDS[1]} units within ${ROW} s of the shot before: ${far(m.rowShots)}`,
  ];
}

const quantile = (list, p) => {
  const v = list.filter((x) => x !== null && Number.isFinite(x)).sort((a, b) => a - b);
  return v.length ? v[Math.min(v.length - 1, Math.floor(v.length * p))] : NaN;
};

/**
 * One line of the view of a kind on the enemies that it has no line to: a bot that knows too much looks at an enemy
 * through the wall.
 */
export function hiddenLine(kind, m) {
  return `${kind.padEnd(8)} G7 the view on a hidden enemy (no clear line, within ${HIDDEN_RANGE} units, out of a fight): within ${HIDDEN_ON[0]} degrees of its head ${pct(m.hidOn, m.hid)}, within ${HIDDEN_ON[1]} degrees ${pct(m.hidNear, m.hid)} of ${m.hid.toFixed(0)} s`;
}

/** One line of the aim of a kind, from its engagements (tools/aim-stats.js of csbih-player). */
export function aimLine(kind, list) {
  const f = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '-');
  const col = (pick, d) => `${f(quantile(list.map(pick), 0.5), d)} / ${f(quantile(list.map(pick), 0.9), d)}`;
  return `${kind.padEnd(8)} G7 aim, p50 / p90 of ${String(list.length).padStart(4)} kills:  error at first sight ${col((e) => e.e0)} deg  |  sight to first shot ${col((e) => e.toShot, 2)} s  |  peak turn ${col((e) => e.peak, 0)} deg/s  |  error at first shot ${col((e) => e.shotErr)} deg`;
}

/**
 * One line of the first sight of a kind over every kill, as tools/players.js prints it for the players: the low end
 * shows a crosshair that waits on the enemy, and a shot that comes too soon.
 */
export function sightLine(kind, list) {
  const f = (v, d) => (Number.isFinite(v) ? v.toFixed(d) : '-');
  const row = (pick, d) => [0.1, 0.25, 0.5, 0.75, 0.9].map((p) => f(quantile(list.map(pick), p), d)).join(' / ');
  const within = (deg) => (list.length ? `${((list.filter((e) => e.e0 < deg).length / list.length) * 100).toFixed(1)}%` : '-');
  return `${kind.padEnd(8)} G7 first sight, p10 / p25 / p50 / p75 / p90 of ${list.length} kills:  error at first sight ${row((e) => e.e0, 1)} deg  |  sight to first shot ${row((e) => e.toShot, 2)} s  |  kills with the crosshair within 1 / 2 / 5 degrees at the first sight: ${within(1)} / ${within(2)} / ${within(5)}`;
}

/**
 * The shots of the kills of a kind with one group of guns, by their number: the middle of the crosshair's place
 * under the head (units; p10 to p90), and the share of those kills with a shot to the head.
 */
export function burstLines(kind, bursts, group = 'rifle') {
  const own = bursts.filter((b) => b.group === group);
  if (own.length < 20) return `${kind.padEnd(8)} G7 shots of a kill with a ${group}: ${own.length} kills, too few`;
  const steps = burstSteps(own).filter((b) => b.n >= 20);
  const head = own.filter((b) => b.head).length / own.length;
  return [`${kind.padEnd(8)} G7 shots of ${own.length} kills with a ${group} (${(head * 100).toFixed(1)}% to the head): the crosshair under the head, the middle (p10 to p90), and its error, p50 / p90`, ...steps.map((b) => `${''.padEnd(10)}${b.title.padEnd(14)} ${b.low.p50.toFixed(1).padStart(6)} (${b.low.p10.toFixed(0)} to ${b.low.p90.toFixed(0)}) units   ${b.error.p50.toFixed(2)} / ${b.error.p90.toFixed(1)} deg   n ${b.n}`)].join('\n');
}

/** The hand of a kind by the size of the turn that a kill needed (players.js turnsBySight), as tools/players.js prints it. */
export function turnLines(kind, list) {
  const f = (v, d) => (Number.isFinite(v) ? v.toFixed(d) : '-');
  return [`${kind.padEnd(8)} G7 the hand by the error at the first sight: kills (share), sight to first shot p10 / p50 / p90, peak turn p50 / p90, error at the first shot p10 / p50 / p90`, ...turnsBySight(list).map((b) => `${''.padEnd(10)}${b.title.padEnd(9)} ${String(b.n).padStart(5)} (${f(b.share * 100, 0)}%)   ${f(b.toShot.p10, 2)} / ${f(b.toShot.p50, 2)} / ${f(b.toShot.p90, 2)} s   ${f(b.peak.p50, 0)} / ${f(b.peak.p90, 0)} deg/s   ${f(b.shotErr.p10, 1)} / ${f(b.shotErr.p50, 1)} / ${f(b.shotErr.p90, 1)} deg`)].join('\n');
}
