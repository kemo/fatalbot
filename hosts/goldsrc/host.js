// The goldsrc host: the brain on a real CS 1.6 server. The plugin of the server (gamerz-cs2
// cs16/plugins/gamerz_fatalbot.sma) sends the state of each frame (wire.js); this host makes the frame of spec 02,
// answers the ports with the traces of the level that csbih-player built from the same BSP, and gives back a command
// for each bot of the plugin. No Node API: service.js owns the socket.

import { createBrain } from '../../src/brain.js';
import { isGrenade, maxSpeedOf } from '../../src/weapons.js';
import { mapOf, restLevel, sightOf } from '../csbih/adapter.js';
import { commandLine, readDatagram } from './wire.js';

// The smoke cloud (csbih-player grenade.js SMOKE_RADIUS) and its life from the burst (csbih-player grenades.js).
export const SMOKE_RADIUS = 115;
export const SMOKE_SECONDS = 21.1;
// The step of a frame when the plugin sent no frame before.
const FIRST_DT = 0.01;
// The view of a scope: the game's field of view of each zoom level.
const zoomOf = (fov) => (fov > 0 && fov <= 15 ? 2 : fov > 0 && fov < 90 ? 1 : 0);

const inBox = (p, b) => p[0] >= b.mins[0] && p[0] <= b.maxs[0] && p[1] >= b.mins[1] && p[1] <= b.maxs[1] && p[2] >= b.mins[2] && p[2] <= b.maxs[2];

/**
 * The host of one map. `core` holds the modules of csbih-player that it needs ({hull, bomb: {bombSites}}); `level`
 * is {map, hulls, nav, rules}. Use: `take(text)` for each datagram of the plugin; it returns the datagram of the
 * commands ('' when no bot plays). `onRound(record)` hears the end of each round (service.js logs it).
 */
export function goldsrcHost(core, level, { seed = 1, onRound = () => {}, retake = false } = {}) {
  const { HULL_STAND, HULL_DUCK, newTrace, traceBox } = core.hull;
  restLevel(level);
  const hulls = level.hulls;
  const tr = newTrace();
  const sight = sightOf(core.hull, hulls, level.rules);
  const copyTrace = (out, all) => {
    const fraction = tr.startSolid ? 0 : tr.fraction;
    if (out) {
      out.fraction = fraction;
      out.startSolid = tr.startSolid;
      for (let k = 0; k < 3; k++) {
        out.end[k] = tr.end[k];
        if (all) out.normal[k] = tr.normal[k];
      }
    }
    return fraction;
  };
  const ports = {
    traceLine(from, to, out) {
      sight(from, to, tr);
      return copyTrace(out, true);
    },
    traceHull(from, to, ducked, out) {
      traceBox(hulls, ducked ? HULL_DUCK : HULL_STAND, from, to, tr);
      return copyTrace(out, false);
    },
  };
  const map = mapOf(core, level);
  const brain = createBrain({ map, ports, seed, retake });
  const mine = new Set();
  const reloading = new Map();
  let smokes = [];
  let lastTime = null;
  let lastPhase = null;
  let round = 0;
  let received = 0;
  const buys = new Map();
  let bombBefore = null;
  // The round now, for the record of its end: its start, the side of the bots, and the most humans in it.
  let record = null;

  function events(d, time) {
    const out = [];
    for (const p of d.players) {
      if (p.shots > 0) out.push({ type: 'shot', player: p.id, silenced: p.silenced });
      if (p.reloading && !reloading.get(p.id)) out.push({ type: 'reload', player: p.id });
      reloading.set(p.id, p.reloading);
    }
    for (const h of d.hits) out.push({ type: 'hurt', player: h.victim, by: h.attacker, weapon: h.weapon });
    for (const k of d.kills) out.push({ type: 'kill', killer: k.killer, victim: k.victim, weapon: k.weapon });
    const b = d.bomb;
    const was = bombBefore;
    if (b && was && b.state !== was.state) {
      if (b.state === 'dropped' && was.state === 'carried') out.push({ type: 'dropped', player: was.carrier, at: [...b.origin] });
      else if (b.state === 'carried' && was.state === 'dropped') out.push({ type: 'picked', player: b.carrier });
      else if (b.state === 'planted') out.push({ type: 'planted', player: was.arming ?? was.carrier, at: [...b.origin] });
      else if (b.state === 'defused') out.push({ type: 'defused', player: was.defuser });
      else if (b.state === 'exploded') out.push({ type: 'exploded', at: [...b.origin] });
    }
    if (b?.defuser && !was?.defuser) out.push({ type: 'defusing', player: b.defuser });
    bombBefore = b;
    for (const at of d.smokes) smokes.push({ origin: at, until: time + SMOKE_SECONDS });
    return out;
  }

  function ownOf(p, own, f) {
    const weapons = {};
    for (const [name, w] of Object.entries(own.weapons)) weapons[name] = isGrenade(name) ? { clip: 0, reserve: w.reserve, count: w.reserve } : { clip: w.clip, reserve: w.reserve };
    const team = p.team;
    const zone = map.buyZones.some((z) => (z.team === null || z.team === team) && inBox(p.origin, z));
    return {
      money: own.money, armor: own.armor, helmet: own.helmet, kit: own.kit, weapons, punch: own.punch, zoom: zoomOf(own.fov),
      blindUntil: own.blindUntil, stamina: own.stamina, reloading: p.reloading, hurt: own.hurt,
      canBuy: p.alive && zone && f.time < f.buyUntil,
    };
  }

  function roundBook(d, f, phase) {
    const numbered = f.round !== undefined;
    const changed = numbered ? round !== f.round : phase === 'freeze' && lastPhase !== 'freeze';
    if (record) {
      record.humans = Math.max(record.humans, f.humans);
      record.zbots = Math.max(record.zbots, f.zbots);
    }
    for (const end of d.ends) {
      if (!record || (end.round !== undefined && record.round !== end.round)) continue;
      onRound({ ...record, end: f.time, winner: end.winner, reason: end.reason, won: end.winner && record.side ? end.winner === record.side : null, score: f.score });
      record = null;
    }
    if (changed || (lastPhase === null && phase === 'freeze')) {
      round = numbered ? f.round : round + 1;
      smokes = [];
      bombBefore = null;
      buys.clear();
      reloading.clear();
      const side = d.players.find((p) => d.own.has(p.id))?.team ?? null;
      record = { map: level.map, round, start: f.time, side, bots: d.own.size, zbots: f.zbots, humans: f.humans };
    }
    lastPhase = phase;
  }

  return {
    brain,
    ports,
    map,
    get round() {
      return round;
    },

    /** One datagram of the plugin; returns the datagram of the commands. */
    take(text) {
      const d = readDatagram(text, received);
      const f = d.frame;
      if (!f) return '';
      const time = f.time;
      if (f.round !== undefined && (f.round < round || (lastTime !== null && time <= lastTime))) return '';
      const ack = d.received ? `A ${d.received}` : '';
      const dt = lastTime === null || time <= lastTime ? FIRST_DT : time - lastTime;
      lastTime = time;
      roundBook(d, f, f.phase);
      const evs = events(d, time);
      smokes = smokes.filter((s) => s.until > time);
      // The bots of the plugin: a new one joins the brain, one that is gone leaves it.
      for (const id of d.own.keys()) if (!mine.has(id)) {
        mine.add(id);
        brain.join(id, {});
      }
      for (const id of [...mine]) if (!d.own.has(id)) {
        mine.delete(id);
        buys.delete(id);
        brain.leave(id);
      }
      if (!mine.size) {
        received = d.received ?? received;
        return ack;
      }
      const players = d.players.map((p) => ({
        id: p.id, team: p.team, alive: p.alive, origin: p.origin, velocity: p.velocity, yaw: p.yaw, pitch: p.pitch, eye: p.eye,
        ducked: p.ducked, onGround: p.onGround, onLadder: p.onLadder, health: p.health, weapon: p.weapon, silenced: p.silenced,
        own: d.own.has(p.id) ? ownOf(p, d.own.get(p.id), f) : null,
      }));
      const b = d.bomb;
      brain.frame({
        time,
        dt,
        round: { number: round, phase: f.phase, timeLeft: Math.max(0, f.timeLeft), c4Timer: f.c4Timer, knives: false, score: f.score },
        players,
        bomb: b && b.state ? { state: b.state, carrier: b.carrier, origin: b.origin, explodeAt: b.explodeAt, defuser: b.defuser, arming: b.arming } : null,
        smokes: smokes.map((s) => ({ origin: s.origin, radius: SMOKE_RADIUS })),
        events: evs,
      });
      const lines = ack ? [ack] : [];
      for (const p of players) {
        if (!mine.has(p.id)) continue;
        const cmd = brain.think(p.id);
        // A numbered plugin applies a buy only once per bot and round. Retry two lost replies.
        if (f.round !== undefined) {
          if (cmd.buy?.length) buys.set(p.id, { list: cmd.buy, left: 3 });
          const buy = buys.get(p.id);
          if (buy) {
            if (p.own.canBuy) cmd.buy = buy.list;
            if (--buy.left === 0 || !p.own.canBuy) buys.delete(p.id);
          }
        }
        const line = commandLine(p.id, cmd, maxSpeedOf(cmd.weapon ?? p.weapon));
        lines.push(f.round === undefined ? line : `${line} ${round}`);
      }
      received = d.received ?? received;
      return lines.join('\n');
    },
  };
}
