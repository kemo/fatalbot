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
