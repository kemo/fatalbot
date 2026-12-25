// The play about the bomb, read from outside: the CTs once one of them saw a dropped C4, and the Ts once it is planted. The same
// meter reads recorded players, matches of bots and retakes, so their numbers compare.

import { distancesTo, nearestNode } from '../../src/nav.js';
import { gatesOf } from '../../src/sites.js';

// Call `sample` this often (s).
export const EVERY = 0.5;
// A CT sees a C4 on the floor within SIGHT units and HALF_VIEW degrees of its view (src/senses.js BOMB_SIGHT).
const SIGHT = 1500;
const HALF_VIEW = 45;
// The CTs are read this long after the first of them saw the dropped C4 (s).
export const AFTER = [5, 10, 20];
const CLOSE = 600;
const NEAR = 1000;
// The posts of the Ts are read from SETTLE seconds after the plant.
const SETTLE = 5;
// A CT comes to the planted bomb: its way was longer than COMES_FROM units, and is under COMES_TO now (src/sites.js GATE_WAY).
const COMES_FROM = 1000;
const COMES_TO = 800;

const flat = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const eye = (p) => [p.at[0], p.at[1], p.at[2] + (p.ducked ? 12 : 17)];
const off = (p, to) => Math.abs(((((Math.atan2(to[1] - p.at[1], to[0] - p.at[0]) * 180) / Math.PI - p.yaw) % 360) + 540) % 360 - 180);

export const blankPlay = () => ({
  drops: 0, seen: 0, taken: 0, held: 0, stays: 0, staysCT: 0, rounds: 0, roundsCT: 0, after: AFTER.map(() => ({ n: 0, cts: 0, close: 0, near: 0, line: 0, watched: 0 })),
  plants: 0, wonT: 0, gates: 0, by: Object.fromEntries(['1', '2', '3+'].map((k) => [k, { n: 0, gates: 0, line: 0, view: 0 }])),
  comes: 0, comesLine: 0, comesView: 0, deadT: 0, deadCT: 0,
});

/** Adds the counts of `b` to `a`. */
export function addPlay(a, b) {
  for (const [k, v] of Object.entries(b)) {
    if (typeof v === 'number') a[k] = (a[k] ?? 0) + v;
    else addPlay((a[k] ??= Array.isArray(v) ? [] : {}), v);
  }
  return a;
}

/**
 * The meter of one round. `brain` gives the graph and the spawns; `clear(a, b)` is a line of sight. `sample(time, players, bomb)`
 * takes [{id, team, alive, at, yaw, ducked}] and {state, at} each EVERY seconds; `end(winner)` closes the round into `play`.
 */
export function bombMeter(brain, clear, play) {
  let drop = null;
  let plant = null;
  // A CT saw a drop in this round.
  let saw = false;
  const closeDrop = (taken) => {
    if (drop?.seenAt != null) {
      play.held += drop.last - drop.seenAt;
      if (taken) play.taken++;
    }
    drop = null;
  };
  function dropped(time, cts, ts, at) {
    if (!drop || flat(drop.at, at) > 32) {
      closeDrop(false);
      drop = { at: [...at], seenAt: null, last: time, read: 0 };
      play.drops++;
    }
    const top = [at[0], at[1], at[2] + 4];
    const lines = cts.map((p) => clear(eye(p), top));
    if (drop.seenAt === null) {
      if (!cts.some((p, i) => lines[i] && flat(p.at, at) < SIGHT && off(p, at) < HALF_VIEW)) return;
      drop.seenAt = time;
      play.seen++;
      saw = true;
    }
    drop.last = time;
    if (!ts.length || !cts.length || drop.read >= AFTER.length || time - drop.seenAt < AFTER[drop.read]) return;
    const row = play.after[drop.read++];
    row.n++;
    row.cts += cts.length;
    row.close += cts.filter((p) => flat(p.at, at) < CLOSE).length;
    row.near += cts.filter((p) => flat(p.at, at) < NEAR).length;
    row.line += lines.filter(Boolean).length;
    if (lines.some(Boolean)) row.watched++;
  }
  function planted(time, cts, ts, at) {
    if (!plant) {
      plant = { at: [...at], since: time, gates: gatesOf(brain, at).map((g) => [g.point[0], g.point[1], g.point[2] + 17]), far: new Set(), ways: null };
      const node = nearestNode(brain.nav, [at[0], at[1], at[2] + 36], 4, 96);
      if (node >= 0) plant.ways = distancesTo(brain.nav, node);
      play.plants++;
      play.gates += plant.gates.length;
    }
    for (const p of cts) {
      const node = plant.ways ? nearestNode(brain.nav, p.at, 3, 48) : -1;
      if (node < 0) continue;
      const d = plant.ways[node];
      if (d > COMES_FROM) plant.far.add(p.id);
      else if (d < COMES_TO && plant.far.delete(p.id) && ts.length) {
        const see = ts.filter((t) => clear(eye(t), eye(p)));
        play.comes++;
        if (see.length) play.comesLine++;
        if (see.some((t) => off(t, p.at) < HALF_VIEW)) play.comesView++;
      }
    }
    if (time - plant.since < SETTLE || !cts.length || !ts.length) return;
    const row = play.by[ts.length > 2 ? '3+' : String(ts.length)];
    row.n++;
    for (const gate of plant.gates) {
      const see = ts.filter((t) => clear(eye(t), gate));
      row.gates++;
      if (see.length) row.line++;
      if (see.some((t) => off(t, gate) < HALF_VIEW)) row.view++;
    }
  }
  return {
    sample(time, players, bomb) {
      const side = (team) => players.filter((p) => p.alive && p.team === team);
      if (bomb?.state !== 'dropped') closeDrop(bomb?.state === 'carried');
      if (bomb?.at && bomb.state === 'dropped') dropped(time, side('CT'), side('T'), bomb.at);
      if (bomb?.at && bomb.state === 'planted') planted(time, side('CT'), side('T'), bomb.at);
    },
    /** A player of `team` was killed by the other team. */
    killed(team) {
      if (plant) play[team === 'T' ? 'deadT' : 'deadCT']++;
    },
    end(winner) {
      if (saw) {
        play.rounds++;
        if (winner === 'CT') play.roundsCT++;
      }
      if (drop?.seenAt != null) {
        play.stays++;
        if (winner === 'CT') play.staysCT++;
      }
      saw = false;
      closeDrop(false);
      if (plant && winner === 'T') play.wonT++;
      plant = null;
    },
  };
}

/** The players and the bomb of a world, as `sample` takes them. */
export const worldPlayers = (world) => [...world.players.values()].map((p) => ({ id: p.id, team: p.team, alive: Boolean(p.alive), at: p.body.origin, yaw: p.yaw, ducked: Boolean(p.body.ducked) }));
export const worldBomb = (world) => (world.bomb ? { state: world.bomb.state, at: world.bomb.origin ?? null } : null);

const pct = (n, of) => (of ? `${((100 * n) / of).toFixed(0)}%` : '-').padStart(4);

/** The lines of a report. */
export function playLines(name, play) {
  const lines = [`${name}: ${play.drops} drops, ${play.seen} seen by a CT; each lay ${(play.held / (play.seen || 1)).toFixed(1)} s after that; a T took ${pct(play.taken, play.seen)}; the CTs won ${pct(play.roundsCT, play.rounds)} of the ${play.rounds} rounds with a seen drop, and ${pct(play.staysCT, play.stays)} of the ${play.stays} that ended with it on the floor`];
  AFTER.forEach((s, i) => {
    const r = play.after[i];
    lines.push(`  ${String(s).padStart(2)} s after the sight (${String(r.n).padStart(4)}): CTs within ${CLOSE} ${pct(r.close, r.cts)}, within ${NEAR} ${pct(r.near, r.cts)}, with a line to the C4 ${pct(r.line, r.cts)}; a CT has a line in ${pct(r.watched, r.n)}`);
  });
  lines.push(`  ${play.plants} plants, ${(play.gates / (play.plants || 1)).toFixed(1)} gates each, the Ts won ${pct(play.wonT, play.plants)}`);
  for (const [k, r] of Object.entries(play.by)) lines.push(`  Ts alive ${k.padEnd(2)} (${String(r.n).padStart(5)} looks): gates with a line of a T ${pct(r.line, r.gates)}, in the view of a T ${pct(r.view, r.gates)}`);
  if (play.deadT) lines.push(`  after the plant ${play.deadCT} CTs and ${play.deadT} Ts were killed by the other team: ${(play.deadCT / play.deadT).toFixed(2)} CTs for each T`);
  lines.push(`  ${play.comes} CTs came to the bomb: a T had a line to ${pct(play.comesLine, play.comes)}, and its view on ${pct(play.comesView, play.comes)}`);
  return lines;
}
