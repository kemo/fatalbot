// The fight in the csbih host, on levels of boxes: what the bots fire at and how their feet go. Skips with no
// checkout of csbih-player (README, "Run"). Ported from csbih-player test/game-fatal.test.js.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { csbihMissing, csbihRoot, loadCore } from '../hosts/csbih/load.js';
import { csbihHost } from '../hosts/csbih/adapter.js';

const skip = csbihMissing() ?? false;
const core = skip ? null : await loadCore();
const { boxLevel } = skip ? {} : await import(pathToFileURL(join(csbihRoot(), 'test', 'support', 'boxes.js')).href);

const FLOOR = [[-4000, -4000, -64], [4000, 4000, 0]];
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
// A head and a body around the origin, as the hit boxes of the player model lie in the aim pose.
const BODY = [{ bone: 0, group: 1, min: [-6, -6, 20], max: [6, 6, 34] }, { bone: 0, group: 2, min: [-14, -14, -36], max: [14, 14, 20] }];

// A flat graph over the floor: a floor every 64 units, each joined to its eight neighbours by a walk.
function gridNav(half = 1536, step = 64) {
  const side = Math.floor((half * 2) / step) + 1;
  const count = side * side;
  const xyz = new Float32Array(count * 3);
  const edges = [];
  for (let i = 0; i < side; i++) {
    for (let j = 0; j < side; j++) {
      xyz.set([-half + i * step, -half + j * step, 36], (i * side + j) * 3);
      const list = [];
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) if ((di || dj) && i + di >= 0 && i + di < side && j + dj >= 0 && j + dj < side) list.push((i + di) * side + j + dj);
      edges.push(list);
    }
  }
  const offsets = new Int32Array(count + 1);
  edges.forEach((list, n) => { offsets[n + 1] = offsets[n] + list.length; });
  const to = new Int32Array(edges.flat());
  return { count, xyz, offsets, to, kinds: new Uint8Array(to.length), cells: new Map() };
}

/**
 * A world of boxes with a bot of fatalbot for each of `players` ({id, team, origin, yaw, weapon, bot}). `boxes`
 * false: the bodies take no hit. Returns {world, players, run(ticks, onShot)}.
 */
function arena(seed, walls, players, { profile, boxes = true }) {
  const nav = gridNav();
  const world = new core.world.World(boxLevel([FLOOR, ...walls]), { rules: { spawns: [] }, seed, nav });
  world.bodyOf = (p) => ({ x: p.body.origin[0], y: p.body.origin[1], z: p.body.origin[2], yaw: p.yaw, matrices: [IDENTITY], boxes: boxes ? BODY : [] });
  const host = csbihHost(core, world, { map: 'de_x', nav, rules: world.rules }, { seed });
  host.clock = () => 100;
  const made = players.map(({ id, team, origin, yaw, weapon, bot }) => {
    const p = world.addPlayer({ id, team, origin, yaw, weapon });
    if (bot) p.controller = host.controller(id, { profile });
    return p;
  });
  const run = (ticks, onShot) => {
    for (let i = 0; i < ticks && made.every((p) => p.alive); i++) {
      const from = world.events.length;
      world.step();
      for (const e of world.events.slice(from)) if (e.type === 'shot') onShot(e, world.players.get(e.player), i);
    }
  };
  return { world, players: made, run };
}

const STAND = { reaction: 0.25, moveInFight: 0, duckInFight: 0 };

// Two bots that stand in a fight across a wall's corner (x 300 to 340, y up to 0): the line between their eyes
// passes the corner's edge by a few units more for each step of `past`.
function cornerFight(seed, past) {
  const ctY = 199 + past * 3;
  const yaw = (Math.atan2(ctY + 100, 900) * 180) / Math.PI;
  const { run } = arena(seed, [[[300, -600, 0], [340, 0, 200]]], [
    { id: 1, team: 'T', origin: [0, -100, 37], yaw, weapon: 'ak47', bot: true },
    { id: 2, team: 'CT', origin: [900, ctY, 37], yaw: yaw + 180, weapon: 'm4a1', bot: true },
  ], { profile: STAND });
  const out = { shots: 0, corner: 0, hit: 0 };
  run(500, (e) => {
    const h = e.hits[0];
    out.shots++;
    if (h?.victim) out.hit++;
    else if (h?.wall && h.to[0] > 290 && h.to[0] < 350 && h.to[2] > 1) out.corner++;
  });
  return out;
}

test('two bots at a corner fire at the part of the body in sight, and hold fire while the corner is in front of the sight', { skip }, () => {
  const sum = { shots: 0, corner: 0, hit: 0 };
  for (const past of [1, 3, 6]) {
    for (let seed = 1; seed <= 10; seed++) {
      const r = cornerFight(seed, past);
      for (const k in sum) sum[k] += r[k];
    }
  }
  assert.ok(sum.shots > 50, `the bots fought: ${JSON.stringify(sum)}`);
  assert.ok(sum.corner / sum.shots < 0.15, `few shots go into the corner: ${JSON.stringify(sum)}`);
});

// A bot at 800 units from an enemy that takes no hit: the fight goes on for many bursts.
function longFight(profile, ticks, onShot, weapon = 'm4a1') {
  const { players, run } = arena(5, [], [
    { id: 1, team: 'CT', origin: [0, 0, 37], yaw: 0, weapon, bot: true },
    { id: 2, team: 'T', origin: [800, 0, 37], yaw: 180, weapon: 'ak47', bot: false },
  ], { profile, boxes: false });
  run(ticks, (e, p, i) => e.player === 1 && onShot(p, i));
  return players[0];
}

test('a bot whose clip is empty in a fight reloads on the move and fires on: it does not pull the trigger of an empty gun', { skip }, () => {
  // A pistol at 400 units from an enemy that takes no hit: the fight is longer than one clip.
  const { world, players, run } = arena(5, [], [
    { id: 1, team: 'CT', origin: [0, 0, 37], yaw: 0, weapon: 'usp', bot: true },
    { id: 2, team: 'T', origin: [400, 0, 37], yaw: 180, weapon: 'glock18', bot: false },
  ], { profile: STAND, boxes: false });
  let shots = 0;
  let dry = 0;
  // The feet in the reloads: the ticks of them, and the way that the bot went in them.
  let ticks = 0;
  let way = 0;
  const gun = players[0].guns.get('usp');
  const clip = gun.clip;
  for (let i = 0; i < 2500; i++) {
    run(1, (e) => { if (e.player === 1) shots++; });
    if (i % 100 === 99 && gun.clip === 0 && gun.reloadEnd === null) dry++;
    if (gun.reloadEnd !== null) {
      ticks++;
      way += Math.hypot(players[0].body.velocity[0], players[0].body.velocity[1]) * world.tickSeconds;
    }
  }
  const reloads = world.events.filter((e) => e.type === 'reload' && e.player === 1).length;
  assert.ok(reloads >= 2, `the bot reloaded ${reloads} times in 25 s`);
  assert.ok(shots > clip * 2, `the bot fired ${shots} shots of a clip of ${clip}`);
  assert.ok(dry <= 1, `the bot held an empty gun at ${dry} of 25 looks`);
  // In the open with no cover: on the move through each reload.
  assert.ok(way / (ticks * world.tickSeconds) > 120, `the feet went ${(way / (ticks * world.tickSeconds)).toFixed(0)} units a second in the reloads`);
});

test('a bot with no round left takes the knife and goes at the enemy', { skip }, () => {
  const { players, run } = arena(5, [], [
    { id: 1, team: 'CT', origin: [0, 0, 37], yaw: 0, weapon: 'usp', bot: true },
    { id: 2, team: 'T', origin: [400, 0, 37], yaw: 180, weapon: 'glock18', bot: false },
  ], { profile: STAND, boxes: false });
  Object.assign(players[0].guns.get('usp'), { clip: 0, reserve: 0 });
  let shots = 0;
  run(300, (e) => { if (e.player === 1 && e.weapon !== 'knife') shots++; });
  assert.equal(players[0].weapon, 'knife');
  assert.equal(shots, 0);
  assert.ok(players[0].body.origin[0] > 150, `the bot went ${players[0].body.origin[0].toFixed(0)} units toward the enemy`);
});

test('a bot that fights from a stand steps to a side between bursts, and stands still for each shot far away', { skip }, () => {
  let shots = 0;
  let fast = 0;
  let side = 0;
  const bot = longFight(STAND, 400, (p) => {
    shots++;
    side = Math.max(side, Math.abs(p.body.origin[1]));
    if (Math.hypot(p.body.velocity[0], p.body.velocity[1]) > 140) fast++;
  });
  assert.ok(bot.alive);
  assert.ok(shots >= 10, `the bot fired bursts: ${shots}`);
  assert.ok(side > 10, `the bot stepped to a side: ${side.toFixed(1)}`);
  assert.equal(fast, 0, 'no shot on the run at 800 units');
});

test('with a pistol, an AWP or a pump shotgun too, a bot steps while its gun waits and stands for each shot', { skip }, () => {
  for (const [weapon, least] of [['usp', 6], ['awp', 3], ['scout', 3]]) {
    const at = [];
    let fast = 0;
    const bot = longFight(STAND, 600, (p) => {
      at.push(p.body.origin[1]);
      if (Math.hypot(p.body.velocity[0], p.body.velocity[1]) > 10) fast++;
    }, weapon);
    assert.ok(bot.alive);
    assert.ok(at.length >= least, `${weapon}: the bot fired ${at.length} shots`);
    assert.equal(fast, 0, `${weapon}: every shot leaves from a stand`);
    // The shots leave from more than one place: the feet went between them.
    assert.ok(Math.max(...at) - Math.min(...at) > 30, `${weapon}: the shots left from places ${(Math.max(...at) - Math.min(...at)).toFixed(0)} units apart`);
  }
});

test('a bot that fights ducked is down for most of its shots, not only from the end of its first burst', { skip }, () => {
  let shots = 0;
  let ducked = 0;
  longFight({ ...STAND, duckInFight: 1 }, 300, (p) => {
    shots++;
    if (p.body.ducked) ducked++;
  });
  assert.ok(shots >= 6, `the bot fired: ${shots}`);
  assert.ok(ducked / shots > 0.7, `ducked shots: ${ducked} of ${shots}`);
});

// An AWP bot and an enemy `far` units away: the trace of the scope, a level a tick. At tick `hideAt` the enemy goes
// behind a wall (x 380 to 420) and stays there.
// The longest run of ticks at the second level of the scope.
const secondLevel = (zoom) => zoom.reduce(([run, most], z) => (z === 2 ? [run + 1, Math.max(most, run + 1)] : [0, most]), [0, 0])[1];

function sniperTrace(seed, { hideAt = Infinity, ticks = 600, far = 800 } = {}) {
  const { world, players } = arena(seed, [[[380, 200, 0], [420, 1200, 200]]], [
    { id: 1, team: 'CT', origin: [0, 0, 37], yaw: 0, weapon: 'awp', bot: true },
    { id: 2, team: 'T', origin: [far, 0, 37], yaw: 180, weapon: 'ak47', bot: false },
  ], { profile: STAND });
  const [bot, enemy] = players;
  const zoom = [];
  let shot = null;
  for (let i = 0; i < ticks; i++) {
    if (i === hideAt && enemy.alive) enemy.body.origin = [800, 700, 37];
    const from = world.events.length;
    world.step();
    if (shot === null && world.events.slice(from).some((e) => e.type === 'shot' && e.player === 1)) shot = i;
    zoom.push(bot.zoom);
  }
  return { zoom, shot, killed: !enemy.alive };
}

test('an AWP bot takes the scope off after it loses the enemy, and passes the second level only on the way off', { skip }, () => {
  for (let seed = 1; seed <= 6; seed++) {
    const kill = sniperTrace(seed);
    assert.ok(kill.shot !== null && kill.killed, `seed ${seed}: the bot fired and killed`);
    assert.ok(kill.zoom.includes(1), `seed ${seed}: the bot fired through the scope`);
    assert.ok(secondLevel(kill.zoom) <= 31, `seed ${seed}: the second level only on the way off`);
    // The enemy hides before the shot: the scope stays a moment on the place, then comes off.
    const lost = sniperTrace(seed, { hideAt: kill.shot - 5 });
    assert.ok(secondLevel(lost.zoom) <= 31, `seed ${seed}: the second level only on the way off after the loss`);
    assert.equal(lost.zoom.at(-1), 0, `seed ${seed}: the scope is off after the loss`);
  }
  // Near, a bot fights without the scope; a scope that it takes off goes through the second level for a moment, and
  // the bot does not walk on through it when the enemy hides.
  const near = sniperTrace(1, { far: 250, hideAt: 20, ticks: 400 });
  assert.equal(near.zoom.at(-1), 0, 'the scope is off after a near loss');
  assert.ok(secondLevel(near.zoom) <= 31, 'the second level only on the way off, near');
});

// The bullet takes the punch two times (contract.js Own.punch), and the control of a profile is the part that the view
// of a demo takes back, with one punch in it: 1 keeps a spray on its place, and 0 lets it climb by one punch.
test('a spray climbs by the part of one punch that the profile does not take back', { skip }, () => {
  const climb = (recoilControl) => {
    const off = [];
    for (const seed of [3, 4, 5, 6]) {
      const { players, run } = arena(seed, [], [
        { id: 1, team: 'CT', origin: [0, 0, 37], yaw: 0, weapon: 'ak47', bot: true },
        { id: 2, team: 'T', origin: [300, 0, 37], yaw: 180, weapon: 'glock18', bot: false },
      ], { profile: { ...STAND, recoilControl, headAim: 1, tremor: 0, drift: 0, burstNear: 12 }, boxes: false });
      const [me, enemy] = players;
      run(400, (e, p) => {
        if (e.player !== 1 || e.weapon !== 'ak47') return;
        const { from, to } = e.hits[0];
        const pitch = (-Math.atan2(to[2] - from[2], Math.hypot(to[0] - from[0], to[1] - from[1])) * 180) / Math.PI;
        const want = (-Math.atan2(enemy.body.origin[2] + 21 - from[2], Math.hypot(enemy.body.origin[0] - from[0], enemy.body.origin[1] - from[1])) * 180) / Math.PI;
        if (p.punch[0] < -3) off.push((pitch - want) / p.punch[0]);
      });
      assert.ok(me.alive);
    }
    assert.ok(off.length > 10, `${off.length} shots with a punch`);
    return off.reduce((a, b) => a + b, 0) / off.length;
  };
  const [none, half, all] = [0, 0.5, 1].map(climb);
  assert.ok(Math.abs(all) < 0.25, `all taken back: ${all.toFixed(2)} of a punch`);
  assert.ok(none > 0.6 && none < 1.2, `nothing taken back: ${none.toFixed(2)} of a punch`);
  assert.ok(half > all && half < none);
});

test('after a shot of the AWP the bot steps behind the corner beside it for the bolt, and comes back to its angle', { skip }, () => {
  let shots = 0;
  let gone = 0;
  let back = 0;
  for (let seed = 1; seed <= 8; seed++) {
    // A wall in front of the bot whose edge is 24 units to its left: one step to that side breaks the line.
    const { world, players } = arena(seed, [[[60, 24, 0], [100, 400, 200]]], [
      { id: 1, team: 'CT', origin: [0, 0, 37], yaw: 0, weapon: 'awp', bot: true },
      { id: 2, team: 'T', origin: [900, -10, 37], yaw: 180, weapon: 'ak47', bot: false },
    ], { profile: STAND, boxes: false });
    const [bot, enemy] = players;
    const eye = (p) => p.body.origin.map((v, i) => (i === 2 ? v + 17 : v));
    const trace = core.hull.newTrace();
    const line = () => {
      core.hull.traceBox(world.level, core.hull.HULL_POINT, eye(bot), eye(enemy), trace);
      return trace.fraction >= 1;
    };
    let at = null;
    let hidden = false;
    for (let i = 0; i < 700; i++) {
      const from = world.events.length;
      world.step();
      if (at === null && world.events.slice(from).some((e) => e.type === 'shot' && e.player === 1)) {
        at = i;
        shots++;
      }
      if (at !== null && i === at + 80 && !line()) {
        hidden = true;
        gone++;
      }
      if (hidden && i > at + 110 && line()) {
        back++;
        break;
      }
    }
  }
  assert.ok(shots >= 7, `the bots fire (${shots})`);
  assert.ok(gone >= shots - 1, `the line is gone 0.8 s after ${gone} of ${shots} shots`);
  assert.ok(back >= gone - 2, `the bot comes back to its angle after ${back} of ${gone}`);
});

test('the bolt of a shot that kills keeps the bot behind cover too, with another enemy alive', { skip }, () => {
  for (const weapon of ['awp', 'scout']) {
    let kills = 0;
    let gone = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const { world, players } = arena(seed, [[[60, 24, 0], [100, 400, 200]]], [
        { id: 1, team: 'CT', origin: [0, 0, 37], yaw: 0, weapon, bot: true },
        { id: 2, team: 'T', origin: [900, -10, 37], yaw: 180, weapon: 'ak47', bot: false },
        { id: 3, team: 'T', origin: [-1400, -1400, 37], yaw: 180, weapon: 'ak47', bot: false },
      ], { profile: STAND });
      const [bot, enemy] = players;
      // One hit kills, wherever it lands.
      enemy.health = 1;
      const at = [900, -10, 54];
      const trace = core.hull.newTrace();
      let killed = null;
      for (let i = 0; i < 700 && killed === null; i++) {
        world.step();
        if (!enemy.alive) killed = i;
      }
      if (killed === null) continue;
      kills++;
      for (let i = 0; i < 70; i++) world.step();
      const { origin, eye } = bot.body;
      core.hull.traceBox(world.level, core.hull.HULL_POINT, [origin[0], origin[1], origin[2] + eye], at, trace);
      if (trace.fraction < 1) gone++;
    }
    assert.ok(kills >= 4, `${weapon}: ${kills} kills`);
    assert.ok(gone >= kills - 1, `${weapon}: the line is gone 0.7 s after ${gone} of ${kills} kills`);
  }
});
