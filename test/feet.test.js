// The body of a bot under fire and its hand on a run, on frames made by hand (support/flat-host.js): the dodge of
// a fight, the feet of a reload, the hit of a shooter that it does not see, the knife and the sniper rifle.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBrain } from '../src/brain.js';
import { distance } from '../src/geometry.js';
import { openAngle } from '../src/moves.js';
import { flatMap, flatPorts, frameAt, player, run } from './support/flat-host.js';

const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1);

/** A brain of the flat map with one bot, the player 1. `wall`: half the length of the wall at x 320 (none when absent). */
function brainOf(seed, profile = {}, { wall = -1, ...map } = {}) {
  const brain = createBrain({ map: flatMap(map), ports: flatPorts({ half: wall }), seed });
  brain.join(1, { profile });
  return brain;
}

/** The bot at the origin and an enemy 600 units ahead of it; `change(me, tick)` sets what the frame of a tick tells. */
const duel = (change = () => {}) => (tick) => {
  const me = player(1, 'T', [0, 0, 36], { own: true });
  change(me, tick);
  return [me, player(2, 'CT', [600, 0, 36], { yaw: 180 })];
};

test('a bot that a shot hits in a fight ducks for a moment in a part of its fights, and not before the hit', () => {
  let ducked = 0;
  let stood = 0;
  for (const seed of SEEDS) {
    const hit = (me, tick) => {
      if (tick >= 100) me.own.hurt = { at: 1, by: 2 };
    };
    const commands = run(brainOf(seed, { duckInFight: 0.5 }), 1, 250, duel(hit));
    // A fight that is ducked from its start is not the dodge.
    if (commands.slice(0, 99).some((c) => c.duck)) continue;
    // The command at index i answers the frame of tick i + 1.
    const down = commands.map((c, i) => (c.duck ? i + 1 : -1)).filter((i) => i >= 0);
    if (!down.length) {
      stood++;
      continue;
    }
    ducked++;
    assert.ok(down[0] >= 100 && down[0] <= 106, `seed ${seed}: the duck starts with the hit (tick ${down[0]})`);
    assert.ok(down.at(-1) - down[0] <= 82, `seed ${seed}: the duck is short (${down.at(-1) - down[0]} ticks)`);
  }
  assert.ok(ducked >= 3 && stood >= 3, `${ducked} fights with a dodge and ${stood} without one`);
});

test('a bot that a shot hits jumps away only while its gun cannot fire', () => {
  const jumps = (reloading) => {
    let n = 0;
    for (const seed of SEEDS) {
      const hit = (me, tick) => {
        // A step to a side under way; a reload from 0.9 s on; the hit at 1 s.
        me.velocity = [0, 150, 0];
        if (reloading && tick >= 90) me.own.reloading = true;
        if (tick >= 100) me.own.hurt = { at: 1, by: 2 };
      };
      if (run(brainOf(seed, { duckInFight: 0 }), 1, 200, duel(hit)).some((c) => c.jump)) n++;
    }
    return n;
  };
  assert.equal(jumps(false), 0, 'no jump with the gun ready');
  const away = jumps(true);
  assert.ok(away >= 5 && away < SEEDS.length, `a jump away in ${away} of ${SEEDS.length} fights with a reload under way`);
});

/** The way that the keys of a command go, on the map: [x, y] of length 1 at a full key. */
function wayOf(cmd) {
  const yaw = (cmd.yaw * Math.PI) / 180;
  return [cmd.forward * Math.cos(yaw) + cmd.side * Math.sin(yaw), cmd.forward * Math.sin(yaw) - cmd.side * Math.cos(yaw)];
}

test('a bot whose clip runs out in a fight goes behind the nearest cover for the reload, and with none it goes to a side and back', () => {
  // The wall of the test host ends at y 200. The bot stands past its end and sees the enemy beyond it; a place
  // 130 units down the wall is out of the enemy's line.
  const at = [250, 230, 36];
  const enemy = [500, 300, 36];
  const players = (tick) => {
    const me = player(1, 'T', at, { own: true, yaw: 15 });
    if (tick >= 100) me.own.weapons.ak47.clip = 0;
    if (tick >= 103) me.own.reloading = true;
    return [me, player(2, 'CT', enemy, { yaw: 195 })];
  };
  for (const seed of [1, 2, 3, 4, 5]) {
    const covered = run(brainOf(seed, {}, { wall: 200 }), 1, 200, players);
    assert.ok(covered.slice(0, 99).some((c) => c.attack), `seed ${seed}: the bot fought`);
    const after = covered.slice(110, 200);
    assert.ok(covered.slice(99, 103).some((c) => c.reload), `seed ${seed}: the reload key`);
    assert.ok(after.every((c) => !c.attack), `seed ${seed}: no trigger in the reload`);
    // Down the wall (toward -y), not out into the open.
    const down = after.filter((c) => wayOf(c)[1] < -0.7).length;
    assert.ok(down > after.length * 0.9, `seed ${seed}: ${down} of ${after.length} commands go behind the wall`);
    // The same fight with no wall: to a side and back, for the whole reload.
    const open = run(brainOf(seed), 1, 200, players).slice(110, 200);
    const away = [at[0] - enemy[0], at[1] - enemy[1]];
    const moving = open.filter((c) => Math.hypot(...wayOf(c)) > 0.5).length;
    const back = open.filter((c) => wayOf(c)[0] * away[0] + wayOf(c)[1] * away[1] > 0).length;
    assert.ok(moving > open.length * 0.9, `seed ${seed}: on the move in ${moving} of ${open.length} commands of the reload`);
    assert.ok(back > open.length * 0.9, `seed ${seed}: away from the enemy in ${back} of ${open.length} commands`);
  }
});

// A bot that looks away from the wall of the test host, and an enemy on the other side of that wall, 300 units
// behind the bot's back: the bot cannot see it. At 1 s a bullet of that enemy hits the bot (the frames are made by
// hand: here a wall stops no bullet).
const shotInTheBack = (tick) => {
  const me = player(1, 'T', [200, 0, 36], { own: true, yaw: 180 });
  if (tick >= 100) me.own.hurt = { at: 1, by: 2 };
  return [me, player(2, 'CT', [500, 0, 36])];
};

test('a bot hit by a shooter that it does not see moves across the line of the shot at once, and turns to its side', () => {
  let across = 0;
  for (const seed of SEEDS.slice(0, 10)) {
    const commands = run(brainOf(seed, {}, { wall: 200 }), 1, 200, shotInTheBack);
    assert.ok(commands.slice(0, 99).every((c) => !c.forward && !c.side), `seed ${seed}: the bot stood before the hit`);
    const reflex = commands.slice(101, 150);
    assert.ok(reflex.every((c) => Math.hypot(...wayOf(c)) > 0.9), `seed ${seed}: the feet go from the tick of the hit on`);
    // The line of the shot lies along x, and the hit tells its side within some degrees: the feet go along y.
    if (reflex.every((c) => Math.abs(wayOf(c)[1]) > 0.8)) across++;
    assert.ok(Math.abs(commands[199].yaw) < 60, `seed ${seed}: the view came round to the side of the hit (yaw ${commands[199].yaw.toFixed(0)})`);
    assert.ok(commands.every((c) => !c.attack), `seed ${seed}: no shot at an enemy that it does not see`);
  }
  assert.ok(across >= 8, `across the line of the shot in ${across} of 10 cases`);
});

test('a bot that waits does not plant its feet for the hit of a shooter that it does not see', () => {
  // The hit gives a contact 600 units away. For a sight or a sound that near, a bot that waits keeps its floor
  // for 2 s (tactics.js THREAT_FRESH). After the reflex of the hit it steps between its floors as before.
  let stepped = 0;
  for (const seed of SEEDS) if (run(brainOf(seed, {}, { wall: 200 }), 1, 295, shotInTheBack).slice(195).some((c) => c.forward || c.side)) stepped++;
  assert.ok(stepped >= 5, `${stepped} of ${SEEDS.length} bots took a step in the second after the reflex`);
});

// A long flat map with a bomb site at its far end: a T with the bomb runs 2000 units to it from its spawn.
const LONG = { size: 80, spawns: [-1100, 1100], sites: [{ mins: [900, -100, 0], maxs: [1100, 100, 100] }] };

/**
 * Plays the bot 1 (a T at `at`) for `ticks` and puts the weapon that it asks for into its hand. `frame(tick)` adds
 * to a tick: {enemy: a player, events, own: fields of the bot's own state}. Returns the weapon in the hand by tick.
 */
function hands(brain, at, ticks, frame = () => ({}), weapon = 'ak47', guns = null) {
  const out = [];
  let yaw = 0;
  for (let tick = 1; tick <= ticks; tick++) {
    const { enemy = player(2, 'CT', [1100, 900, 6000]), events = [] } = frame(tick);
    const me = player(1, 'T', at, { own: true, yaw, weapon });
    if (guns) me.own.weapons = { knife: { clip: 0, reserve: 0 }, ...structuredClone(guns) };
    me.own.weapons.c4 = { clip: 0, reserve: 0 };
    brain.frame(frameAt(tick, [me, enemy], { events }));
    const cmd = brain.think(1);
    yaw = cmd.yaw;
    if (cmd.weapon) weapon = cmd.weapon;
    out.push(weapon);
  }
  return out;
}

test('on a long calm run a bot takes the knife as its profile has it, and a shot far away does not take it back', () => {
  for (const seed of [1, 2, 3]) {
    const calm = hands(brainOf(seed, {}, LONG), [-1100, 0, 36], 300);
    assert.equal(calm[10], 'knife', `seed ${seed}: the knife is out on the run`);
    assert.ok(calm.slice(10).every((w) => w === 'knife'), `seed ${seed}: the knife stays out`);
    assert.ok(hands(brainOf(seed, { knifeRun: 0 }, LONG), [-1100, 0, 36], 300).every((w) => w === 'ak47'), `seed ${seed}: a player of no knife runs with the gun`);
    // A fight 1900 units away, on a floor over the picture: the bot hears the shots, and they are somebody else's.
    const far = hands(brainOf(seed, {}, LONG), [-1100, 0, 36], 300, (tick) => ({ enemy: player(2, 'CT', [400, 0, 1250]), events: tick >= 100 && tick % 10 === 0 ? [{ type: 'shot', player: 2 }] : [] }));
    assert.ok(far.slice(10).every((w) => w === 'knife'), `seed ${seed}: the knife stays out under shots far away`);
  }
});

test('the gun is back in the hand at a sign of an enemy near, and before the bot reaches the point of its run', () => {
  for (const seed of [1, 2, 3]) {
    // Shots 1100 units ahead of the bot, behind the wall of the test host, from 1 s on for 1 s: an enemy that the
    // bot does not see.
    const shooter = (tick) => ({ enemy: player(2, 'CT', [400, 0, 36]), events: tick >= 100 && tick < 200 && tick % 10 === 0 ? [{ type: 'shot', player: 2 }] : [] });
    const near = hands(brainOf(seed, {}, { ...LONG, wall: 300 }), [-700, 0, 36], 2500, shooter);
    assert.equal(near[98], 'knife', `seed ${seed}: the knife is out before the shots`);
    assert.equal(near[110], 'knife', `seed ${seed}: no answer before a reaction`);
    assert.ok(near.slice(160, 950).every((w) => w === 'ak47'), `seed ${seed}: the gun is out from the reaction to the first shot on, and for 8 s after the last`);
    // The shots gave the bot a task for some seconds. Then it runs on, and it is calm again.
    assert.ok(near.slice(1000).includes('knife'), `seed ${seed}: the knife comes back on a later calm run`);
    // 350 units before the bomb site with the knife in the hand: the draw of the rifle takes 0.75 s of that run.
    const close = hands(brainOf(seed, {}, LONG), [600, 0, 36], 100, () => ({}), 'knife');
    assert.ok(close.slice(5).every((w) => w === 'ak47'), `seed ${seed}: the gun is back before the site`);
  }
});

const SNIPER = { awp: { clip: 10, reserve: 30 }, usp: { clip: 12, reserve: 24 } };

// An enemy behind the back of a bot that runs to the bomb site: an AWP reaches across the whole test map, and a
// bot that sees an enemy is not calm.
const BEHIND = () => ({ enemy: player(2, 'CT', [-1250, 1200, 36]) });

test('a bot with a sniper rifle takes the knife as its profile has it, as with every gun, and has the rifle back before its point', () => {
  for (const seed of [1, 2, 3]) {
    // No rule of its own for the rifle: a player of no knife runs with it from its spawn.
    const none = hands(brainOf(seed, { knifeRun: 0 }, LONG), [-1100, 0, 36], 200, BEHIND, 'awp', SNIPER);
    assert.ok(none.every((w) => w === 'awp'), `seed ${seed}: a player of no knife runs with the rifle`);
    // The middle player takes the knife on a long calm run.
    const calm = hands(brainOf(seed, {}, LONG), [-1100, 0, 36], 200, BEHIND, 'awp', SNIPER);
    assert.ok(calm.slice(10).every((w) => w === 'knife'), `seed ${seed}: the knife on a calm run, by the profile`);
    // Out of its own part of the map the rifle stays in the hand: no knife there, and no pistol.
    const there = hands(brainOf(seed, {}, LONG), [500, 900, 36], 200, BEHIND, 'awp', SNIPER);
    assert.ok(there.every((w) => w === 'awp'), `seed ${seed}: the rifle out of its own part of the map (${there[100]})`);
    // 350 units before its point with the knife in the hand: the rifle, whose draw takes 1.45 s.
    const close = hands(brainOf(seed, {}, LONG), [600, 0, 36], 100, BEHIND, 'knife', SNIPER);
    assert.ok(close.slice(5).every((w) => w === 'awp'), `seed ${seed}: the rifle is back before the point`);
  }
});

test('a sniper that meets an enemy near with the pistol in its hand fights with the pistol; far away it takes the rifle', () => {
  for (const seed of [1, 2, 3]) {
    // The enemy comes into the sight of the bot at 1 s. Until then the bot has the pistol in the hand, as after a fight with it.
    const meet = (distance) => {
      const brain = brainOf(seed, {}, LONG);
      const asked = [];
      let fired = false;
      let yaw = -65;
      let weapon = 'usp';
      for (let tick = 1; tick <= 250; tick++) {
        const me = player(1, 'T', [500, 900, 36], { own: true, yaw, weapon });
        me.own.weapons = { knife: { clip: 0, reserve: 0 }, ...structuredClone(SNIPER) };
        const at = tick < 100 ? [-1250, 1200, 36] : [500 + distance * 0.43, 900 - distance * 0.9, 36];
        brain.frame(frameAt(tick, [me, player(2, 'CT', at)]));
        const cmd = brain.think(1);
        yaw = cmd.yaw;
        // Until the fight starts the test holds the pistol in the bot's hand, as in the 2 s after a fight with it:
        // out of a fight the brain takes the rifle back.
        if (cmd.weapon && brain.bots.get(1).s.target) {
          weapon = cmd.weapon;
          asked.push(cmd.weapon);
        }
        fired ||= cmd.attack && weapon === 'usp';
      }
      return { asked, fired };
    };
    const near = meet(300);
    assert.ok(!near.asked.includes('awp') && near.fired, `seed ${seed}: at 300 units the pistol fires (asked for ${near.asked[0] ?? 'nothing'})`);
    assert.equal(meet(1000).asked[0], 'awp', `seed ${seed}: at 1000 units the rifle comes out`);
  }
});

test('the line to a known place opens with a side step: to the side that opens it, once, and never off a ledge', () => {
  const place = [600, 0, 36];
  const c = (y, over = {}) => ({ me: player(1, 'T', [200, y, 36], { velocity: [250, 0, 0] }), s: {}, time: 1, tick: 100, every: () => true, brain: { ports: flatPorts({ half: 200 }) }, ...over });
  const step = (ctx) => {
    const cmd = { yaw: 0, forward: 0, side: 0 };
    return openAngle(ctx, cmd, place) ? cmd : null;
  };
  // The end of the wall is at y = 200. With the eye at y = 270 a step of 40 opens the line, at y = 220 one of 72.
  for (const [y, reach] of [[270, 40], [220, 72]]) {
    const ctx = c(y);
    const cmd = step(ctx);
    assert.ok(cmd && cmd.side < -0.8, `y ${y}: across the line`);
    assert.ok(Math.abs(distance(ctx.s.angle.to, ctx.me.origin) - reach) < 1, `y ${y}: ${reach} units`);
    // Past the end of the step, and with nobody to ask for the place: no step back.
    const { to } = ctx.s.angle;
    const from = ctx.me.origin;
    ctx.time += 0.1;
    ctx.me.origin = [0, 1, 2].map((i) => to[i] + (to[i] - from[i]) * 14 / reach);
    assert.equal(step(ctx), null, 'the step is done');
    ctx.me.origin = from;
    ctx.time += 0.7;
    assert.equal(step(ctx), null, 'no second step at once');
  }
  assert.equal(step(c(0)), null, 'too deep behind the wall for one step');
  assert.equal(step(c(400)), null, 'the line is open');
  assert.equal(step(c(270, { brain: { ports: flatPorts({ half: 200, floor: (x, y) => y < 290 }) } })), null, 'no floor at the end of the step');
});

test('a bot that runs with no enemy known looks at the way of the enemy for most of the time, and keeps its course', () => {
  let watched = 0;
  let all = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const sites = [{ mins: [-60, 1200, 0], maxs: [60, 1300, 72] }];
    const brain = createBrain({ map: flatMap({ sites, size: 90, spawns: [0, 900] }), ports: flatPorts({ half: -1 }), seed });
    brain.join(1);
    // The spawn of the CTs lies to the right of the run to the north.
    const at = [0, -600, 36];
    let view = { yaw: 90, pitch: 0 };
    for (let tick = 1; tick <= 400; tick++) {
      brain.frame(frameAt(tick, [player(1, 'T', at, { own: true, ...view, velocity: [0, 250, 0] }), player(9, 'CT', [1400, -1400, 36])]));
      const cmd = brain.think(1);
      view = { yaw: cmd.yaw, pitch: cmd.pitch };
      if (brain.debug(1).goal !== 'carry' && brain.debug(1).goal !== 'site') continue;
      const course = cmd.yaw + Math.atan2(-cmd.side, cmd.forward) * 180 / Math.PI;
      assert.ok(Math.abs(course - 90) < 20, `seed ${seed}: it runs north (${course.toFixed(0)})`);
      at[1] += 2.5;
      const spawn = Math.atan2(-at[1], 900 - at[0]) * 180 / Math.PI;
      all++;
      if (Math.abs(cmd.yaw - spawn) < 15) watched++;
    }
  }
  assert.ok(all > 1000 && watched / all > 0.5 && watched / all < 0.95, `${watched} of ${all} ticks`);
});
