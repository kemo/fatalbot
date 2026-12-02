// The body of a bot under fire and its hand on a run, on frames made by hand (support/flat-host.js): the dodge of
// a fight, the feet of a reload, the hit of a shooter that it does not see, the knife and the sniper rifle.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBrain } from '../src/brain.js';
import { flatMap, flatPorts, player, run } from './support/flat-host.js';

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
