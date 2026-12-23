// The navigation graph of a level and the way through it: a floor every 32 units, the walks between floors, the
// drops off a ledge, the jumps up onto one and the ladders. Points are player origins (36 over the feet).
// Ported from csbih-player (src/shared/game/nav.js): the search and its tie order are the same, so both walk the
// same ways. The brain keeps its own index and caches; it writes nothing into the host's graph.

import { hypot, sqrt } from './geometry.js';

export const WALK = 0;
export const DROP = 1;
export const JUMP = 2;
export const LADDER = 3;
// A walk that only a ducked player fits: a window, a hole in a wall, the room under a wagon (duckLinks).
export const DUCK = 4;
const CELL = 32;
// What an edge of each kind costs over its length, in units of walk. A jump is dear: for 1.3 s after it the game
// slows the run (the jump stamina of pm_shared), which costs about 0.7 s, the time of 180 units. csbih-player's
// search prices it at 48 and so takes more jumps.
// A ducked walk goes at a third of the speed: over the 130 to 160 units of such a link it costs 1.2 s more.
const KIND_COST = [0, 16, 180, 32, 300];
// The ducked links: across up to DUCK_REACH units, up or down by DUCK_RISE at most, where the way round is longer
// than DUCK_ROUND. The search of a way round ends at DUCK_SEARCH floors: a longer one counts as none.
const DUCK_REACH = 160;
const DUCK_RISE = 40;
const DUCK_ROUND = 600;
const DUCK_SEARCH = 6000;
const STEP_UP = 18;
// A player stands on a floor with a normal of 0.7 at least (pm_shared): a rise of 1.02 for one unit of run. The graphs hold
// some walks up a steeper slope, at the side of a slanted wall, and a bot slides back down there: they are closed.
const STAND_NORMAL = 0.7;
const STEEP = 1.02;

/**
 * The graph of the brain from the arrays of the map (spec 02): {count, xyz, offsets, to, kinds}. The arrays are
 * shared with the host and never written. With `ports`, the graph gets the ducked links too.
 */
export function navOf(raw, ports = null) {
  // One graph for one level, however many brains play on it: what is worked out once (the places, the sites, the
  // floods) serves them all. The key is the host's own array.
  const known = graphs.get(raw.xyz);
  if (known) return known;
  let nav = index(raw);
  if (ports) {
    const steep = steepFloors(nav, ports);
    nav.steep = steep;
    const links = duckLinks(nav, ports);
    if (links.length) nav = Object.assign(index(withLinks(raw, links)), { steep });
  }
  graphs.set(raw.xyz, nav);
  return nav;
}

const graphs = new WeakMap();

function index(raw) {
  const { count, xyz, offsets, to, kinds } = raw;
  const cells = new Map();
  for (let i = 0; i < count; i++) {
    const key = cellKey(xyz[i * 3], xyz[i * 3 + 1]);
    const list = cells.get(key);
    if (list) list.push(i);
    else cells.set(key, [i]);
  }
  return { count, xyz, offsets, to, kinds, cells, steep: null, search: null, steps: null, floods: null, floodStack: null, parts: null, main: null, pits: null, dists: null, distsTo: null, runs: undefined, places: null, sites: null };
}

/** 1 for each floor of the graph on a slope that is too steep to stand on: a walk up to it slides back. */
function steepFloors(nav, ports) {
  const steep = new Uint8Array(nav.count);
  const out = { fraction: 1, startSolid: false, end: [0, 0, 0], normal: [0, 0, 1] };
  for (let i = 0; i < nav.count; i++) {
    const p = nodePoint(nav, i);
    if (ports.traceLine(p, [p[0], p[1], p[2] - 64], out) < 1 && out.normal[2] > 0 && out.normal[2] < STAND_NORMAL) steep[i] = 1;
  }
  return steep;
}

/**
 * The links that only a ducked player walks: [[from, to]]. From each floor at an edge of the graph the ducked box goes
 * straight along an axis, a step up at most, to the first floor beyond the gap. Only between floors of the main part of
 * the graph with a long way round, but one that is there: such a link opens a way of the map and not a shelf.
 */
function duckLinks(nav, ports) {
  const { count, xyz, offsets } = nav;
  const parts = navParts(nav);
  const main = mainPart(nav);
  const links = [];
  for (let i = 0; i < count; i++) {
    if (parts[i] !== main || offsets[i + 1] - offsets[i] >= 8) continue;
    const [x, y, z] = nodePoint(nav, i);
    for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      for (let r = CELL * 2; r <= DUCK_REACH; r += CELL) {
        const list = nav.cells.get(cellKey(x + dx * r, y + dy * r));
        const next = list?.find((n) => parts[n] === main && Math.abs(xyz[n * 3 + 2] - z) <= DUCK_RISE && ducksOver(ports, [x, y, z], nodePoint(nav, n)));
        if (next === undefined) continue;
        // A crate behind a window can have no way up: then only the other direction has a way round.
        const round = wayRound(nav, i, next);
        if (round > DUCK_ROUND && (round < Infinity || wayRound(nav, next, i) < Infinity)) links.push([i, next]);
        break;
      }
    }
  }
  return links;
}

/** The heights of the middle of the ducked box at which a ducked link from the floor of `a` to that of `b` can be free. */
export const duckHeights = (a, b) => [2, STEP_UP].map((lift) => Math.max(a[2], b[2]) + lift - STEP_UP);

/** True when the ducked box goes straight from the floor of `a` to that of `b`, a step up at most, and a standing one does not. */
function ducksOver(ports, a, b) {
  const low = STEP_UP - 1;
  for (const height of duckHeights(a, b)) {
    const z = height + STEP_UP;
    const from = [a[0], a[1], height];
    const over = [b[0], b[1], height];
    if (z - a[2] > STEP_UP * 2 || ports.traceHull([a[0], a[1], a[2] - low], from, true) < 1 || ports.traceHull(from, over, true) < 1) continue;
    if (ports.traceHull(over, [b[0], b[1], b[2] - low], true) < 1) continue;
    return ports.traceHull([a[0], a[1], z], [b[0], b[1], z], false) < 1;
  }
  return false;
}

/** The length of the way of the graph between two floors, Infinity with none within DUCK_SEARCH floors. */
function wayRound(nav, from, to) {
  const path = findPath(nav, from, to, DUCK_SEARCH);
  if (!path) return Infinity;
  let length = 0;
  for (let i = 1; i < path.length; i++) length += hypot(...path[i].point.map((v, k) => v - path[i - 1].point[k]));
  return length;
}

/** The arrays of a graph with the ducked links added: new arrays, for the host's own stay as they are. */
function withLinks({ count, xyz, offsets, to, kinds }, links) {
  const more = new Map();
  for (const [from, next] of links) more.set(from, [...(more.get(from) ?? []), next]);
  const out = { count, xyz, offsets: new Int32Array(count + 1), to: new Int32Array(to.length + links.length), kinds: new Uint8Array(to.length + links.length) };
  let at = 0;
  for (let i = 0; i < count; i++) {
    for (let e = offsets[i]; e < offsets[i + 1]; e++, at++) [out.to[at], out.kinds[at]] = [to[e], kinds[e]];
    for (const next of more.get(i) ?? []) [out.to[at], out.kinds[at++]] = [next, DUCK];
    out.offsets[i + 1] = at;
  }
  return out;
}

const cellKey = (x, y) => Math.floor(x / CELL + 0.5) * 65536 + Math.floor(y / CELL + 0.5);
/** The floors of the graph in the cell that holds a level point. */
export const floorsAt = (nav, x, y) => nav.cells.get(cellKey(x, y)) ?? [];
export const nodePoint = (nav, i) => [nav.xyz[i * 3], nav.xyz[i * 3 + 1], nav.xyz[i * 3 + 2]];

/**
 * The node nearest a point: the cells around it, out to `reach` cells; height counts twice, and a node more than
 * `rise` above or below is no floor of that point. -1 when none.
 */
export function nearestNode(nav, p, reach = 4, rise = Infinity) {
  const cx = Math.floor(p[0] / CELL + 0.5);
  const cy = Math.floor(p[1] / CELL + 0.5);
  let best = -1;
  let bestD = Infinity;
  for (let r = 0; r <= reach; r++) {
    for (let dx = -r; dx <= r; dx++) {
      for (let dy = -r; dy <= r; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const list = nav.cells.get((cx + dx) * 65536 + cy + dy);
        if (!list) continue;
        for (const i of list) {
          const o = i * 3;
          if (Math.abs(nav.xyz[o + 2] - p[2]) > rise) continue;
          const d = (nav.xyz[o] - p[0]) ** 2 + (nav.xyz[o + 1] - p[1]) ** 2 + ((nav.xyz[o + 2] - p[2]) * 2) ** 2;
          if (d < bestD) {
            bestD = d;
            best = i;
          }
        }
      }
    }
    // A node found in this ring is as near as any further out can be, near enough.
    if (best >= 0 && r >= 1) break;
  }
  return best;
}

/** The number of path searches made on the graph so far. */
export const searchCount = (nav) => nav?.search?.gen ?? 0;

/**
 * True while the bot of the context `c` made no path search in its command of this tick, and no teammate made one in
 * this tick (brain.js sets `searchAt` of the bot and `searched` of the team). A search that can wait asks first, and
 * waits a tick on false. The bots of a team get a goal in the same tick (a round's start, a plant) and look for the
 * way again at the same seconds after it. Each team has its own turn: a shared one told a bot of a hidden enemy (G6).
 */
export const searchFree = (c) => searchCount(c.brain.nav) === c.searchAt && c.team.searched !== c.tick;

/** The search arrays of a graph, allocated once: a node's slot counts for a search only while its stamp is that search's number. */
function searchOf(nav) {
  return nav.search ??= {
    gen: 0,
    stamp: new Uint32Array(nav.count),
    closed: new Uint32Array(nav.count),
    g: new Float64Array(nav.count),
    parent: new Int32Array(nav.count),
    kind: new Uint8Array(nav.count),
    prio: new Float64Array(1024),
    node: new Int32Array(1024),
    size: 0,
  };
}

function heapPush(s, value, priority) {
  if (s.size === s.node.length) {
    const prio = new Float64Array(s.size * 2);
    prio.set(s.prio);
    s.prio = prio;
    const node = new Int32Array(s.size * 2);
    node.set(s.node);
    s.node = node;
  }
  const { prio, node } = s;
  let i = s.size++;
  prio[i] = priority;
  node[i] = value;
  while (i > 0) {
    const up = (i - 1) >> 1;
    if (prio[up] <= prio[i]) break;
    const p = prio[up];
    const n = node[up];
    prio[up] = prio[i];
    node[up] = node[i];
    prio[i] = p;
    node[i] = n;
    i = up;
  }
}

function heapPop(s) {
  const { prio, node } = s;
  const top = node[0];
  const last = --s.size;
  if (last > 0) {
    prio[0] = prio[last];
    node[0] = node[last];
    let i = 0;
    for (;;) {
      const l = i * 2 + 1;
      const r = l + 1;
      let m = i;
      if (l < last && prio[l] < prio[m]) m = l;
      if (r < last && prio[r] < prio[m]) m = r;
      if (m === i) break;
      const p = prio[m];
      const n = node[m];
      prio[m] = prio[i];
      node[m] = node[i];
      prio[i] = p;
      node[i] = n;
      i = m;
    }
  }
  return top;
}

// The start nodes whose floods stay cached: a few KB each.
const FLOODS = 2048;
// So many targets keep their set of the floors with a way to them (waysTo).
const WAYS_TO = 16;

/** True when the graph has a way from one node to another. One flood per start node serves every target. */
export function canReach(nav, from, to) {
  const floods = (nav.floods ??= new Map());
  let bits = floods.get(from);
  if (!bits) {
    if (floods.size >= FLOODS) floods.clear();
    bits = new Uint8Array((nav.count >> 3) + 1);
    const stack = (nav.floodStack ??= new Int32Array(nav.count));
    let top = 0;
    stack[top++] = from;
    bits[from >> 3] |= 1 << (from & 7);
    while (top) {
      const at = stack[--top];
      for (let e = nav.offsets[at]; e < nav.offsets[at + 1]; e++) {
        const next = nav.to[e];
        if (bits[next >> 3] & (1 << (next & 7))) continue;
        bits[next >> 3] |= 1 << (next & 7);
        stack[top++] = next;
      }
    }
    floods.set(from, bits);
  }
  return Boolean(bits[to >> 3] & (1 << (to & 7)));
}

/**
 * The floors that have a way to `to`, as a bit set (bit n of byte n >> 3): one search against the ways, kept for
 * the last targets. The same answer as canReach(nav, n, to) for every n, at the price of one search.
 */
export function waysTo(nav, to) {
  const known = (nav.waysTo ??= new Map());
  let bits = known.get(to);
  if (bits) return bits;
  if (known.size >= WAYS_TO) known.clear();
  bits = flood(nav, to, backOf(nav));
  known.set(to, bits);
  return bits;
}

/** The ways of the graph turned round, as {offsets, ends, edges} (cached). `edges` gives the edge of each way. */
function backOf(nav) {
  if (nav.back) return nav.back;
  const offsets = new Int32Array(nav.count + 1);
  for (let e = 0; e < nav.to.length; e++) offsets[nav.to[e] + 1]++;
  for (let n = 0; n < nav.count; n++) offsets[n + 1] += offsets[n];
  const ends = new Int32Array(nav.to.length);
  const edges = new Int32Array(nav.to.length);
  const fill = offsets.slice(0, nav.count);
  for (let a = 0; a < nav.count; a++) {
    for (let e = nav.offsets[a]; e < nav.offsets[a + 1]; e++) {
      const at = fill[nav.to[e]]++;
      ends[at] = a;
      edges[at] = e;
    }
  }
  return (nav.back = { offsets, ends, edges });
}

/** The floors that the ways {offsets, ends} lead to from `start`, as a bit set (bit n of byte n >> 3). */
function flood(nav, start, { offsets, ends }) {
  const bits = new Uint8Array((nav.count >> 3) + 1);
  const stack = (nav.floodStack ??= new Int32Array(nav.count));
  let top = 0;
  stack[top++] = start;
  bits[start >> 3] |= 1 << (start & 7);
  while (top) {
    const at = stack[--top];
    for (let e = offsets[at]; e < offsets[at + 1]; e++) {
      const next = ends[e];
      if (bits[next >> 3] & (1 << (next & 7))) continue;
      bits[next >> 3] |= 1 << (next & 7);
      stack[top++] = next;
    }
  }
  return bits;
}

/**
 * The price of each edge without its kind (cached): its length, dearer onto a floor with fewer ways out. Such a floor
 * lies by a wall: the way keeps to the middle of a passage.
 */
function stepsOf(nav) {
  if (nav.steps) return nav.steps;
  const { xyz, offsets, to, count } = nav;
  const steps = new Float64Array(to.length);
  for (let a = 0; a < count; a++) {
    for (let e = offsets[a]; e < offsets[a + 1]; e++) {
      const b = to[e];
      const narrow = 8 - (offsets[b + 1] - offsets[b]);
      const run = hypot(xyz[a * 3] - xyz[b * 3], xyz[a * 3 + 1] - xyz[b * 3 + 1]);
      const rise = xyz[b * 3 + 2] - xyz[a * 3 + 2];
      steps[e] = nav.kinds[e] === WALK && (rise > run * STEEP || (rise > 1 && nav.steep?.[b])) ? Infinity : hypot(run, rise) * (1 + Math.max(0, narrow) * 0.08);
    }
  }
  return (nav.steps = steps);
}

/**
 * The shortest way between two nodes (A*): [{point, kind, node}] from the first to the last; null when none.
 * `avoid` holds edges to leave out, as `from * nav.count + to`. `cost(node)` adds to the price of a step onto a
 * node (a place of danger; Infinity closes it). The order of the heap decides ties: keep it when this changes.
 */
export function findPath(nav, from, to, limit = 20000, avoid = null, cost = null) {
  if (from < 0 || to < 0) return null;
  const { xyz, offsets } = nav;
  const steps = stepsOf(nav);
  const [x, y, z] = [xyz[to * 3], xyz[to * 3 + 1], xyz[to * 3 + 2]];
  const left = (a) => {
    const [dx, dy, dz] = [xyz[a * 3] - x, xyz[a * 3 + 1] - y, xyz[a * 3 + 2] - z];
    return sqrt(dx * dx + dy * dy + dz * dz);
  };
  const s = searchOf(nav);
  if (++s.gen === 0xffffffff) {
    s.stamp.fill(0);
    s.closed.fill(0);
    s.gen = 1;
  }
  const { gen, stamp, closed, g, parent, kind } = s;
  s.size = 0;
  stamp[from] = gen;
  g[from] = 0;
  parent[from] = -1;
  kind[from] = WALK;
  heapPush(s, from, left(from));
  let done = 0;
  while (s.size && done < limit) {
    const at = heapPop(s);
    if (at === to) {
      const path = [];
      for (let k = at; k !== -1; k = parent[k]) path.push({ point: nodePoint(nav, k), kind: kind[k], node: k });
      return path.reverse();
    }
    if (closed[at] === gen) continue;
    closed[at] = gen;
    done++;
    for (let e = offsets[at]; e < offsets[at + 1]; e++) {
      const next = nav.to[e];
      if (avoid?.has(at * nav.count + next)) continue;
      const step = g[at] + steps[e] + KIND_COST[nav.kinds[e]] + (cost ? cost(next) : 0);
      // An infinite price closes a floor.
      if (step === Infinity) continue;
      if (stamp[next] !== gen || step < g[next]) {
        stamp[next] = gen;
        g[next] = step;
        parent[next] = at;
        kind[next] = nav.kinds[e];
        heapPush(s, next, step + left(next));
      }
    }
  }
  return null;
}

/**
 * The price of the cheapest way from `from` to every node, in units of walk (Infinity where no way leads): one
 * flood with the prices of findPath, kept for the last few starts.
 */
export function distancesFrom(nav, from) {
  const steps = stepsOf(nav);
  return distances(nav, (nav.dists ??= new Map()), from, nav.offsets, nav.to, (e) => steps[e] + KIND_COST[nav.kinds[e]]);
}

/** The last `most` nodes of the shortest way from node `from` to node `to`, from `to` back, by one search for a start. */
export function wayBack(nav, from, to, most) {
  const dist = distancesFrom(nav, from);
  const steps = stepsOf(nav);
  const { offsets, ends, edges } = backOf(nav);
  const out = [];
  let n = to;
  while (out.length < most && n !== from && dist[n] < Infinity) {
    let best = -1;
    let least = Infinity;
    for (let e = offsets[n]; e < offsets[n + 1]; e++) {
      const d = dist[ends[e]] + steps[edges[e]] + KIND_COST[nav.kinds[edges[e]]];
      if (d < least) [best, least] = [ends[e], d];
    }
    out.push((n = best));
  }
  return out;
}

/** The length of the shortest way from every node to `to`, Infinity with none: distancesFrom against the ways. */
export function distancesTo(nav, to) {
  const steps = stepsOf(nav);
  const back = backOf(nav);
  return distances(nav, (nav.distsTo ??= new Map()), to, back.offsets, back.ends, (e) => steps[back.edges[e]] + KIND_COST[nav.kinds[back.edges[e]]]);
}

// So many distance fields of a graph are kept: 75 kB each on a level of 9,400 floors.
const FIELDS = 32;

function distances(nav, kept, start, offsets, ends, price) {
  let out = kept.get(start);
  if (out) return out;
  out = new Float64Array(nav.count).fill(Infinity);
  const heap = { prio: new Float64Array(1024), node: new Int32Array(1024), size: 0 };
  out[start] = 0;
  heapPush(heap, start, 0);
  while (heap.size) {
    const d = heap.prio[0];
    const at = heapPop(heap);
    if (d > out[at]) continue;
    for (let e = offsets[at]; e < offsets[at + 1]; e++) {
      const next = ends[e];
      const step = d + price(e);
      if (step < out[next]) {
        out[next] = step;
        heapPush(heap, next, step);
      }
    }
  }
  if (kept.size >= FIELDS) kept.clear();
  kept.set(start, out);
  return out;
}

/** The length of a way of findPath, in units. */
export function pathLength(path) {
  let sum = 0;
  for (let i = 1; i < path.length; i++) sum += hypot(path[i].point[0] - path[i - 1].point[0], path[i].point[1] - path[i - 1].point[1], path[i].point[2] - path[i - 1].point[2]);
  return sum;
}

/** The parts of the graph that edges join, either way (cached): Int32Array node -> part id. */
export function navParts(nav) {
  if (nav.parts) return nav.parts;
  const back = Array.from({ length: nav.count }, () => []);
  for (let a = 0; a < nav.count; a++) for (let e = nav.offsets[a]; e < nav.offsets[a + 1]; e++) back[nav.to[e]].push(a);
  const parts = new Int32Array(nav.count).fill(-1);
  for (let s = 0, id = 0; s < nav.count; s++, id++) {
    if (parts[s] >= 0) continue;
    const stack = [s];
    parts[s] = id;
    while (stack.length) {
      const a = stack.pop();
      for (let e = nav.offsets[a]; e < nav.offsets[a + 1]; e++) {
        const b = nav.to[e];
        if (parts[b] < 0) {
          parts[b] = id;
          stack.push(b);
        }
      }
      for (const b of back[a]) {
        if (parts[b] < 0) {
          parts[b] = id;
          stack.push(b);
        }
      }
    }
  }
  nav.parts = parts;
  return parts;
}

/** The id of the largest part of the graph: the level itself, beside the islands that no way leaves (cached). */
export function mainPart(nav) {
  if (nav.main !== undefined && nav.main !== null) return nav.main;
  const sizes = new Map();
  let best = -1;
  for (const id of navParts(nav)) {
    const n = (sizes.get(id) ?? 0) + 1;
    sizes.set(id, n);
    if (best < 0 || n > sizes.get(best)) best = id;
  }
  nav.main = best;
  return best;
}

// The core of a level is looked for from this many floors, spread over the level.
const CORE_TRIES = 16;

/**
 * The floors of the level itself with no way back, as a bit set (bit n of byte n >> 3; cached): a pit that a drop
 * leads into and that no walk, jump or ladder leaves. A floor has a way back when it has a way to the core of the
 * level: the largest set of floors that all have ways to each other. Empty when the level has no such core.
 */
export function noWayBack(nav) {
  if (nav.pits) return nav.pits;
  const pits = (nav.pits = new Uint8Array((nav.count >> 3) + 1));
  const parts = navParts(nav);
  const main = mainPart(nav);
  const floors = [];
  for (let i = 0; i < nav.count; i++) if (parts[i] === main) floors.push(i);
  const has = (bits, i) => bits[i >> 3] & (1 << (i & 7));
  for (let t = 0; t < CORE_TRIES && floors.length; t++) {
    // A floor of the core has ways to and from most of the level.
    const at = floors[Math.floor((floors.length * (t * 2 + 1)) / (CORE_TRIES * 2))];
    const back = flood(nav, at, backOf(nav));
    const on = flood(nav, at, { offsets: nav.offsets, ends: nav.to });
    let size = 0;
    for (const i of floors) if (has(back, i) && has(on, i)) size++;
    if (size * 2 <= floors.length) continue;
    for (const i of floors) if (!has(back, i)) pits[i >> 3] |= 1 << (i & 7);
    break;
  }
  return pits;
}

/**
 * Whether the graph has a way from a player's floor to a point. Off the graph it cannot tell, and says yes: a bot
 * sent to a box top with no edge up to it walks into the box. A player on an island of the graph (a floor that no
 * way leaves) gets off it by a straight walk (walk.js), so it reaches a point of the level itself. A floor with no
 * way back (noWayBack) is no place to go to: a bot that drops into such a pit stays there for the round.
 */
export function reaches(nav, origin, point) {
  if (!nav) return true;
  const from = nearestNode(nav, origin, 3, 48);
  const to = nearestNode(nav, point, 4, 64);
  if (from < 0) return true;
  if (to < 0) return false;
  const parts = navParts(nav);
  if (parts[from] !== parts[to]) return parts[to] === mainPart(nav);
  const pits = noWayBack(nav);
  if (pits[to >> 3] & (1 << (to & 7)) && !(pits[from >> 3] & (1 << (from & 7)))) return false;
  return canReach(nav, from, to);
}
