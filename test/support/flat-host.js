// A host of the tests with no game behind it: a flat floor of nav nodes, one wall, and frames made by hand.
// The wall is the plane x = WALL_X for y from -WALL_HALF to WALL_HALF: a line that crosses it is blocked.

export const WALL_X = 320;
export const WALL_HALF = 200;
const STEP = 32;

/**
 * A flat map: `size` x `size` floors, STEP apart, around the origin, each joined to its eight neighbours. `spawns`
 * gives the x of the T and the CT spawn. `wall`: half the length of the wall of flatPorts; the graph then has no
 * way through it, as a built level has none through a wall.
 */
export function flatMap({ sites = [], size: SIZE = 24, spawns = [-300, 300], wall = null } = {}) {
  const count = SIZE * SIZE;
  const xyz = new Float32Array(count * 3);
  const edges = [];
  const at = (i, j) => i * SIZE + j;
  for (let i = 0; i < SIZE; i++) {
    for (let j = 0; j < SIZE; j++) {
      const n = at(i, j);
      xyz[n * 3] = (i - SIZE / 2) * STEP;
      xyz[n * 3 + 1] = (j - SIZE / 2) * STEP;
      xyz[n * 3 + 2] = 36;
      const list = [];
      for (let di = -1; di <= 1; di++) {
        for (let dj = -1; dj <= 1; dj++) {
          if (!(di || dj) || i + di < 0 || i + di >= SIZE || j + dj < 0 || j + dj >= SIZE) continue;
          const x = [(i - SIZE / 2) * STEP, (i + di - SIZE / 2) * STEP];
          const y = [(j - SIZE / 2) * STEP, (j + dj - SIZE / 2) * STEP];
          // A box of a player is 32 wide: a way that passes within a floor of the wall's line or its end is none.
          if (wall !== null && Math.min(...x) <= WALL_X && Math.max(...x) >= WALL_X && Math.min(Math.abs(y[0]), Math.abs(y[1])) <= wall) continue;
          list.push(at(i + di, j + dj));
        }
      }
      edges.push(list);
    }
  }
  const offsets = new Int32Array(count + 1);
  for (let n = 0; n < count; n++) offsets[n + 1] = offsets[n] + edges[n].length;
  const to = new Int32Array(edges.flat());
  return {
    name: 'flat',
    nav: { count, xyz, offsets, to, kinds: new Uint8Array(to.length) },
    bombSites: sites,
    buyZones: [],
    spawns: [{ team: 'T', origin: [spawns[0], 0, 36], yaw: 0 }, { team: 'CT', origin: [spawns[1], 0, 36], yaw: 180 }],
    ladders: [],
  };
}

/** A flat map with a second floor `rise` units over the first: the same floors and ways again, with no way between the two. */
export function twoFloors(map, rise) {
  const { count, xyz, offsets, to, kinds } = map.nav;
  const xyz2 = new Float32Array(count * 6);
  xyz2.set(xyz);
  for (let n = 0; n < count; n++) xyz2.set([xyz[n * 3], xyz[n * 3 + 1], xyz[n * 3 + 2] + rise], (count + n) * 3);
  const offsets2 = new Int32Array(count * 2 + 1);
  offsets2.set(offsets);
  for (let n = 1; n <= count; n++) offsets2[count + n] = offsets[count] + offsets[n];
  const to2 = new Int32Array(to.length * 2);
  to2.set(to);
  for (let e = 0; e < to.length; e++) to2[to.length + e] = to[e] + count;
  const kinds2 = new Uint8Array(kinds.length * 2);
  kinds2.set(kinds);
  kinds2.set(kinds, kinds.length);
  return { ...map, nav: { count: count * 2, xyz: xyz2, offsets: offsets2, to: to2, kinds: kinds2 } };
}

/**
 * The ports of the flat map: the wall stops a line and a box, and the floor stops a box that goes down. `half` is
 * half the wall's length; `floor(x, y)` says where the map has a floor (everywhere when absent).
 */
export function flatPorts({ half = WALL_HALF, floor = () => true } = {}) {
  const blocked = (a, b) => {
    if ((a[0] - WALL_X) * (b[0] - WALL_X) >= 0) return false;
    const t = (WALL_X - a[0]) / (b[0] - a[0]);
    return Math.abs(a[1] + (b[1] - a[1]) * t) <= half;
  };
  // A line also stops at the floor (z = 0) and takes the hit's normal: enough for a grenade to fly and bounce.
  const line = (a, b, out) => {
    let fraction = 1;
    let normal = [0, 0, 0];
    if (blocked(a, b)) {
      fraction = (WALL_X - a[0]) / (b[0] - a[0]);
      normal = [a[0] < WALL_X ? -1 : 1, 0, 0];
    }
    if (a[2] > 0 && b[2] < 0) {
      const f = a[2] / (a[2] - b[2]);
      if (f < fraction) [fraction, normal] = [f, [0, 0, 1]];
    }
    if (out) {
      out.fraction = fraction;
      out.startSolid = false;
      out.normal = normal;
      for (let k = 0; k < 3; k++) out.end[k] = a[k] + (b[k] - a[k]) * fraction;
    }
    return fraction;
  };
  return {
    traceLine: line,
    traceHull(a, b, ducked, out) {
      let fraction = blocked(a, b) ? 0.5 : 1;
      // A standing box rests with its origin 36 over the floor.
      if (a[2] >= 36 && b[2] < 36 && floor(b[0], b[1])) fraction = Math.min(fraction, (a[2] - 36) / (a[2] - b[2]));
      if (out) {
        out.fraction = fraction;
        out.startSolid = false;
        for (let k = 0; k < 3; k++) out.end[k] = a[k] + (b[k] - a[k]) * fraction;
      }
      return fraction;
    },
  };
}

const OWN = () => ({
  money: 800, armor: 0, helmet: false, kit: false, weapons: { knife: { clip: 0, reserve: 0 }, ak47: { clip: 30, reserve: 90 } }, punch: [0, 0], zoom: 0,
  blindUntil: 0, stamina: 0, reloading: false, hurt: null, canBuy: false,
});

/** A player of a frame; `own: true` for a player that the brain drives. */
export function player(id, team, origin, { yaw = 0, own = false, ...rest } = {}) {
  return {
    id, team, alive: true, origin: [...origin], velocity: [0, 0, 0], yaw, pitch: 0, eye: 17, ducked: false, onGround: true, onLadder: false, health: 100,
    weapon: 'ak47', silenced: false, own: own ? OWN() : null, ...rest,
  };
}

/** A frame at `tick` of a clock of `dt` seconds (10 ms when absent); `number` and `score` are the round's. */
export function frameAt(tick, players, { bomb = null, events = [], phase = 'live', number = 1, score = null, dt = 0.01, smokes = [] } = {}) {
  return { time: tick * dt, dt, round: { number, phase, timeLeft: 100, c4Timer: 35, knives: false, score }, players, bomb, smokes, events };
}

/**
 * Runs the bot `id` for `ticks` against frames of standing players and applies only its view: enough to see what
 * it decides. `players(tick)` gives the players of a tick; the bot's own yaw and pitch follow its commands.
 */
export function run(brain, id, ticks, players, extra = () => ({})) {
  const commands = [];
  let yaw = null;
  let pitch = 0;
  for (let tick = 1; tick <= ticks; tick++) {
    const list = players(tick);
    const me = list.find((p) => p.id === id);
    if (yaw !== null) {
      me.yaw = yaw;
      me.pitch = pitch;
    }
    brain.frame(frameAt(tick, list, extra(tick)));
    const cmd = brain.think(id);
    yaw = cmd.yaw;
    pitch = cmd.pitch;
    commands.push(cmd);
  }
  return commands;
}

/**
 * Runs the bots `ids` for `ticks` as `run` runs one: `players(tick)` gives the players of a tick, and each bot's
 * own view follows its commands. `seen(tick)` is called after the thinks of each tick. Returns {id: [command]}.
 */
export function runAll(brain, ids, ticks, players, extra = () => ({}), seen = null) {
  const commands = Object.fromEntries(ids.map((id) => [id, []]));
  const view = new Map();
  for (let tick = 1; tick <= ticks; tick++) {
    const list = players(tick);
    for (const p of list) {
      const v = view.get(p.id);
      if (v) [p.yaw, p.pitch] = v;
    }
    brain.frame(frameAt(tick, list, extra(tick)));
    for (const id of ids) {
      if (!list.some((p) => p.id === id && p.alive)) continue;
      const cmd = brain.think(id);
      view.set(id, [cmd.yaw, cmd.pitch]);
      commands[id].push(cmd);
    }
    seen?.(tick);
  }
  return commands;
}
