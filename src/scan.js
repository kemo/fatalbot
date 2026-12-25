// The floors about a bomb, with the lines that a player there has to the bomb and to the ways to it. A team reads them once for all
// of its bots, a part in each tick: the best place is one of a thousand or more, and a sample of them misses it.

import { abs, flat, hypot, max, min, yawTo } from './geometry.js';
import { nodePoint } from './nav.js';

// So many lines are read for each second of the game, so a host with long ticks is as soon at the end: 250 in a tick of 10 ms,
// about half a millisecond. A tick reads LINES_MOST at most.
const LINES = 25000;
const LINES_MOST = 1000;
// The floors come in steps of STRIDE, each pass between the floors of the passes before it: a part of the scan covers the whole area.
const STRIDE = 16;
const PASSES = [0, 8, 4, 12, 2, 10, 6, 14, 1, 9, 5, 13, 3, 11, 7, 15];
// A gate nearer than this to a player is no angle that it watches (units).
const GATE_NEAR = 240;
const EYE = 17;

/**
 * A scan of the floors `near` to `far` units from `bomb` and up to `rise` over or under it. `gates` are the points of the ways to the
 * bomb. `edges`: the least number of ways off a floor. `seeing`: only floors with a line to the bomb.
 */
export function startScan({ nav }, bomb, gates, { near, far, rise, edges = 0, seeing = false }) {
  const list = [];
  for (let i = 0; i < nav.count; i++) {
    const d = hypot(nav.xyz[i * 3] - bomb[0], nav.xyz[i * 3 + 1] - bomb[1]);
    if (d >= near && d <= far && abs(nav.xyz[i * 3 + 2] - bomb[2] - 36) <= rise && nav.offsets[i + 1] - nav.offsets[i] >= edges) list.push(i);
  }
  const nodes = [];
  for (const pass of PASSES) for (let k = pass; k < list.length; k += STRIDE) nodes.push(list[k]);
  return { bomb: [...bomb], gates, nodes, at: 0, floors: [], seeing };
}

/** True once the scan has read all of its floors, or at least `least` of them. */
export const scanned = (scan, least = Infinity) => scan.at >= scan.nodes.length || scan.at >= least;

/**
 * What a player at `point` has a clear line to: {sees (the bomb), mask (bit k for gate k), yaw (to the bomb), yaws (to each gate in
 * line, by its index)}.
 */
export function linesFrom({ ports }, scan, point) {
  const eye = [point[0], point[1], point[2] + EYE];
  const { bomb, gates } = scan;
  const sees = ports.traceLine(eye, [bomb[0], bomb[1], bomb[2] + 8]) >= 1;
  const out = { sees, mask: 0, yaw: yawTo(point, bomb), yaws: [] };
  if (!sees && scan.seeing) return out;
  gates.forEach((g, k) => {
    if (flat(g, point) < GATE_NEAR || ports.traceLine(eye, [g[0], g[1], g[2] + EYE]) < 1) return;
    out.mask |= 1 << k;
    out.yaws[k] = yawTo(point, g);
  });
  return out;
}

/** Reads on for one tick. `floors` gets {node, point, sees, mask, yaw, yaws} for each floor with a line to the bomb or to a gate. */
export function scanOn(brain, scan) {
  const floor = 1 + scan.gates.length;
  for (let left = max(floor, min(LINES_MOST, LINES * brain.now.dt)); left >= floor && scan.at < scan.nodes.length; ) {
    const node = scan.nodes[scan.at++];
    const point = nodePoint(brain.nav, node);
    const lines = linesFrom(brain, scan, point);
    left -= lines.sees || !scan.seeing ? floor : 1;
    if (scan.seeing ? lines.sees : lines.sees || lines.mask) scan.floors.push({ node, point, ...lines });
  }
}
