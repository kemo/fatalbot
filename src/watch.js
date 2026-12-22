// Where a bot looks when it does not see an enemy: the place where an enemy comes into sight (the approach points of
// the official CS bot), never a wall. The crosshair waits where the fight starts.

import { PI, abs, cos, eyeOf, hypot, sin, toward, turn } from './geometry.js';
import { distancesFrom, findPath, nearestNode, nodePoint, searchFree, wayBack } from './nav.js';
import { SIGHTING_SECONDS } from './team.js';

// How long a sound holds the bot's attention.
const NOISE_KEEP = 1.5;

// Looked for again when the point moved this far or the bot stepped this far, and at the latest after this long.
// The search of the way is the dear part of a bot's tick on a large level.
const APPROACH_EVERY = 1.5;
const APPROACH_MOVED = 64;
const APPROACH_STEPPED = 48;
// An aim that a corner hides now is looked for again at most this often.
const APPROACH_AGAIN = 0.15;
const APPROACH_KEPT = 4;
const APPROACH_NODES = 60;
// A point nearer than this is the wall at the bot's own shoulder, no place to watch.
const APPROACH_NEAR = 96;
const STANDING_EYE = 17;
// A view ray shorter than this looks at a wall or the floor at the bot's feet.
const VIEW_OPEN = 100;
// The directions that the open lines try and how far each looks.
const OPEN_TURNS = 16;
const OPEN_REACH = 1500;
// At rest a player looks from one angle to the next this often; the drift of a hand at rest, degrees.
const REST_MIN = 1.5;
const REST_MAX = 4;
const REST_DRIFT = 1;
const REST_MOVED = 64;
// On a run with no enemy known: the part of the spells in which the view is on the way of the enemy, the length of a
// spell and the time between two looks for that place (s), and how far off the run it lies (degrees). In 48% of the
// samples of recorded players it lies 15 to 100 degrees off, and there the view is on it to 16 degrees in the middle
// (docs/measures/2026-12-22-audit.md).
const WATCH_SHARE = 0.75;
const WATCH_SPELL = [1, 2.5];
const WATCH_EVERY = 0.3;
const WATCH_OFF = [12, 100];
// The run of an enemy (units a second), and the time that it can be early (s).
const ENEMY_RUN = 250;
const ENEMY_EARLY = 5;
// The angles kept for a place, and how far apart they lie.
const KEPT = 3;
const APART = 25;

/**
 * Where an enemy at `point`, out of sight, comes into the bot's view: the first point on the incoming path
 * that the bot's eye sees. The eye sees the point itself: that point. Null when the graph gives no way.
 */
export function approachPoint(c, eye, point) {
  const { s, time, me, brain } = c;
  const { nav, ports } = brain;
  // The answer holds while neither end moved: a bot that waits at an angle does not search its way again. One
  // answer for each point watched: the noise and the task of one tick ask for two points.
  const key = (Math.round(point[0] / APPROACH_MOVED) * 73856093) ^ (Math.round(point[1] / APPROACH_MOVED) * 19349663) ^ (Math.round(point[2] / APPROACH_MOVED) * 83492791);
  const answers = (s.approach ??= new Map());
  const cached = answers.get(key);
  if (cached && time < cached.until && hypot(cached.from[0] - me.origin[0], cached.from[1] - me.origin[1], cached.from[2] - me.origin[2]) < APPROACH_STEPPED &&
      // A short step can bring a corner between the eye and the aim.
      (!cached.aim || time - cached.at < APPROACH_AGAIN || ports.traceLine(eye, cached.aim) >= 1)) return cached.aim;
  const at = [point[0], point[1], point[2] + STANDING_EYE];
  const open = ports.traceLine(eye, at) >= 1;
  // After another search of this command: the old answer for a tick, and nothing kept. With no old answer there is
  // none: the caller keeps its view, and never turns it to the hidden point itself.
  if (!open && nav && !searchFree(c)) return cached?.aim ?? null;
  if (answers.size >= APPROACH_KEPT) answers.clear();
  let aim = null;
  if (open) aim = at;
  else if (nav) {
    const from = nearestNode(nav, me.origin, 3, 48);
    const to = nearestNode(nav, point, 4, 96);
    // A drop has only one direction. A path out can lead to a ledge that the other player cannot climb.
    const path = from >= 0 && to >= 0 ? findPath(nav, to, from, 8000) : null;
    if (path) {
      for (let i = Math.max(0, path.length - APPROACH_NODES); i < path.length && !aim; i++) {
        const p = path[i].point;
        if (hypot(p[0] - eye[0], p[1] - eye[1]) < APPROACH_NEAR) continue;
        const q = [p[0], p[1], p[2] + STANDING_EYE];
        if (ports.traceLine(eye, q) >= 1) aim = q;
      }
    }
  }
  answers.set(key, { from: [...me.origin], at: time, until: time + APPROACH_EVERY, aim });
  return aim;
}

/**
 * The view toward the place where an enemy heard and not seen comes into sight, once the bot reacted, or null.
 * With no such place (the graph has no way to the sound) the bot keeps the view that this sound gave it before,
 * else its own: it does not look at the hidden place through the wall. A hit is no place: the view turns to its side.
 */
export function noiseAim(c) {
  const { me, s, time } = c;
  const n = s.noise;
  if (!n || !n.attends || time < n.reactAt || time - n.at > NOISE_KEEP) return null;
  const eye = eyeOf(me);
  const aim = approachPoint(c, eye, n.point);
  if (aim) n.view = toward(eye, aim);
  // A hit tells its side and no place (senses.js look): with no place to watch, the view turns to that side.
  else if (n.kind === 'hit') n.view ??= toward(eye, [n.point[0], n.point[1], eye[2]]);
  return n.view ?? null;
}

/**
 * The furthest floor in the bot's view on the way of the enemy from its spawn to the bot, or null. With `s.liveAt` known,
 * only a floor that the enemy can have reached by now.
 */
function enemyWay(c) {
  const { me, s, time, brain } = c;
  const { nav, ports } = brain;
  const start = brain.spawnMid[me.team === 'T' ? 'CT' : 'T'];
  if (!nav || !start) return null;
  const from = nearestNode(nav, start, 8, 200);
  const to = nearestNode(nav, me.origin, 3, 48);
  if (from < 0 || to < 0) return null;
  const eye = eyeOf(me);
  const reach = (time - (s.liveAt ?? time) + ENEMY_EARLY) * ENEMY_RUN;
  const dist = distancesFrom(nav, from);
  const way = wayBack(nav, from, to, APPROACH_NODES);
  for (let i = way.length - 1; i >= 0; i -= 2) {
    if (dist[way[i]] > reach) continue;
    const p = nodePoint(nav, way[i]);
    if (hypot(p[0] - eye[0], p[1] - eye[1]) < APPROACH_NEAR) return null;
    p[2] += STANDING_EYE;
    if (ports.traceLine(eye, p) >= 1) return p;
  }
  return null;
}

/**
 * The view of a bot that runs along `run` (degrees) and knows of no enemy: for most of the time the place where the way
 * of the enemy comes into its sight, when that lies to a side. Null: the view goes along the run.
 */
export function runView(c, run) {
  const { me, s, time, random } = c;
  if (!s.runView || time >= s.runView.until) s.runView = { until: time + random(WATCH_SPELL[0], WATCH_SPELL[1]), watches: random() < WATCH_SHARE, at: -Infinity, aim: null };
  const v = s.runView;
  if (!v.watches) return null;
  if (time - v.at >= WATCH_EVERY) {
    v.at = time;
    v.aim = enemyWay(c);
  }
  if (!v.aim) return null;
  const view = toward(eyeOf(me), v.aim);
  const off = abs(turn(view.yaw - run));
  return off >= WATCH_OFF[0] && off <= WATCH_OFF[1] ? view : null;
}

/** True when the view (yaw, pitch) runs at least VIEW_OPEN units from the eye. */
export function viewOpen(c, eye, yaw, pitch) {
  const a = (yaw * PI) / 180;
  const e = (pitch * PI) / 180;
  return c.brain.ports.traceLine(eye, [eye[0] + cos(a) * cos(e) * VIEW_OPEN, eye[1] + sin(a) * cos(e) * VIEW_OPEN, eye[2] - sin(e) * VIEW_OPEN]) >= 1;
}

/** The yaws of the longest level lines from the eye, the longest first: [{yaw, pitch, w}], each apart from the others. */
function openLines(c, eye) {
  const lines = [];
  for (let k = 0; k < OPEN_TURNS; k++) {
    const a = (k / OPEN_TURNS) * PI * 2;
    const f = c.brain.ports.traceLine(eye, [eye[0] + cos(a) * OPEN_REACH, eye[1] + sin(a) * OPEN_REACH, eye[2]]);
    lines.push({ yaw: turn((a * 180) / PI), pitch: 0, w: f });
  }
  lines.sort((x, y) => y.w - x.w || x.yaw - y.yaw);
  const kept = [];
  for (const l of lines) {
    if (kept.length === KEPT) break;
    if (kept.some((k) => Math.abs(turn(k.yaw - l.yaw)) < APART)) continue;
    kept.push(l);
  }
  return kept;
}

/**
 * Where the enemy is expected from: the freshest sighting of the team, else the bomb that the enemy must come to,
 * else the middle of the enemy's spawns.
 */
export function threatPoint(c) {
  const { team, time, brain, me } = c;
  const seen = team.enemiesSeen(time, SIGHTING_SECONDS)[0];
  if (seen) return seen.point;
  if (team.bomb?.state === 'planted' && team.bomb.point && me.team === 'CT') return team.bomb.point;
  return brain.spawnMid[me.team === 'T' ? 'CT' : 'T'];
}

/**
 * Where a bot at rest looks: the place where an enemy comes into sight most of the time, the long lines of the
 * place for a moment, never a wall. `base` is a view that the task itself wants (a post's angle); it comes first.
 */
export function restLook(c, base = null) {
  const { s, time, me, random } = c;
  const o = me.origin;
  const r = s.rest;
  if (!r || time >= r.until || hypot(r.at[0] - o[0], r.at[1] - o[1]) > REST_MOVED) {
    const eye = eyeOf(me);
    const list = [];
    if (base && viewOpen(c, eye, base.yaw, base.pitch)) list.push({ yaw: base.yaw, pitch: base.pitch, w: 0, main: true });
    const threat = threatPoint(c);
    const aim = threat ? approachPoint(c, eye, threat) : null;
    if (aim) {
      const v = toward(eye, aim);
      if (!list.some((a) => Math.abs(turn(a.yaw - v.yaw)) < APART)) list.push({ yaw: v.yaw, pitch: v.pitch, w: 0, main: !list.length });
    }
    for (const l of openLines(c, eye)) if (!list.some((a) => Math.abs(turn(a.yaw - l.yaw)) < APART)) list.push(l);
    // The main view takes twice the time of all the others together.
    const others = list.reduce((n, a) => n + (a.main ? 0 : a.w), 0);
    for (const a of list) if (a.main) a.w = Math.max(1, others * 2);
    let view = list[0] ?? { yaw: me.yaw, pitch: 0 };
    let pick = random(0, list.reduce((n, a) => n + a.w, 0));
    for (const a of list) {
      pick -= a.w;
      if (pick <= 0) {
        view = a;
        break;
      }
    }
    s.rest = { until: time + random(REST_MIN, REST_MAX), at: [...o], view };
  }
  const phase = c.bot.index * 37;
  const v = s.rest.view;
  return { yaw: v.yaw + REST_DRIFT * sin(time * 1.3 + phase), pitch: v.pitch + REST_DRIFT * 0.5 * sin(time * 0.9 + phase * 2) };
}
