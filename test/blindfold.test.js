// Gate G6, the blindfold tests of what a bot knows of an enemy that it does not see (spec 01, section 4): the call
// of a teammate, a sound, an enemy that comes back into sight, and the death of a teammate. Each of them failed
// before the change of 2026-12-02 that it holds (docs/measures/2026-12-02-knowledge.md).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBrain } from '../src/brain.js';
import { flat, turn } from '../src/geometry.js';
import { WALL_X, flatMap, flatPorts, frameAt, player, run, runAll, twoFloors } from './support/flat-host.js';

// The wall (x = 320, y from -200 to 200) with the graph cut at it. East of it T 1 sees the CT 9; west of it T 2
// has the wall between itself and that enemy.
const SITES = [{ mins: [-700, -50, 0], maxs: [-600, 50, 72] }];
const walled = (seed, ids = [1, 2]) => {
  const brain = createBrain({ map: flatMap({ sites: SITES, size: 56, spawns: [-700, 700], wall: 200 }), ports: flatPorts(), seed });
  for (const id of ids) brain.join(id);
  return brain;
};
// Two places of the enemy behind the wall: the way of T 2 to the first goes round the north end of the wall, to
// the second round the south end.
const ENEMY = [WALL_X + 200, 150, 36];
const ASIDE = [WALL_X + 200, -150, 36];
const seer = () => player(1, 'T', [WALL_X + 200, 350, 36], { own: true, yaw: -90 });
const mate = () => player(2, 'T', [100, 0, 36], { own: true, yaw: 180 });

test('G6: a teammate that does not see an enemy never holds its exact place', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const brain = walled(seed);
    let held = 0;
    runAll(brain, [1, 2], 400, (tick) => [seer(), mate(), player(9, 'CT', tick < 200 ? ENEMY : ASIDE)], undefined, (tick) => {
      const call = brain.teams.T.enemies.get(9);
      if (!call) return;
      held++;
      const exact = tick < 200 ? ENEMY : ASIDE;
      assert.ok(flat(call.point, exact) > 4, `seed ${seed}, tick ${tick}: the team holds the enemy's own place`);
      const { s } = brain.bots.get(2);
      assert.ok(!s.target && !s.lastSeen, 'the teammate has no sight of its own');
      for (const p of [s.task?.watch, s.task?.point]) assert.ok(!p || flat(p, exact) > 4, `seed ${seed}, tick ${tick}: the teammate's task holds the enemy's own place`);
    });
    assert.ok(held > 300, 'the team has a call of the enemy');
  }
});

// A floor with no wall; the Ts spawn in the east, so a CT at rest looks east (yaw 0).
const openFloor = (seed) => {
  const brain = createBrain({ map: flatMap({ size: 120, spawns: [1500, -1500] }), ports: flatPorts({ half: -1 }), seed });
  brain.join(1);
  return brain;
};

test('G6: an enemy that stands still out of the picture of a player is no target', () => {
  for (const [degrees, sees] of [[48, true], [60, false], [180, false]]) {
    const place = [1000 * Math.cos((degrees * Math.PI) / 180), 1000 * Math.sin((degrees * Math.PI) / 180), 36];
    for (let seed = 1; seed <= 6; seed++) {
      const brain = openFloor(seed);
      let target = false;
      // The view holds at yaw 0: the test asks what the eye takes in there, not where the bot looks next.
      for (let tick = 1; tick <= 300; tick++) {
        brain.frame(frameAt(tick, [player(1, 'CT', [0, 0, 36], { own: true }), player(9, 'T', place)]));
        brain.think(1);
        target ||= Boolean(brain.bots.get(1).s.target);
      }
      assert.equal(target, sees, `seed ${seed}: ${degrees} degrees`);
    }
  }
});

test('G6: a shot from behind turns the view, and its maker is a target once it is in the picture', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const brain = openFloor(seed);
    let yaw = 0;
    let seen = null;
    for (let tick = 1; tick <= 300 && !seen; tick++) {
      const events = tick === 50 ? [{ type: 'shot', player: 9, weapon: 'ak47', silenced: false }] : [];
      brain.frame(frameAt(tick, [player(1, 'CT', [0, 0, 36], { own: true, yaw }), player(9, 'T', [-1000, 0, 36])], { events }));
      const cmd = brain.think(1);
      if (brain.bots.get(1).s.target) seen = { after: tick - 50, off: Math.abs(turn(180 - yaw)) };
      yaw = cmd.yaw;
    }
    assert.ok(seen && seen.after > 0 && seen.after < 100, `seed ${seed}: a target ${seen?.after} ticks after the shot`);
    assert.ok(seen.off <= 53, `seed ${seed}: the target was ${seen.off} degrees off the view`);
  }
});

test('G6: a call does not follow the enemy: what the enemy does between two calls changes no command of a teammate that does not see it', () => {
  let tasks = 0;
  for (let seed = 1; seed <= 8; seed++) {
    // The enemy stands. The ticks of the calls: the team holds a new one.
    const calls = [];
    const still = walled(seed);
    let last = null;
    const a = runAll(still, [1, 2], 1200, () => [seer(), mate(), player(9, 'CT', ENEMY)], undefined, (tick) => {
      const call = still.teams.T.enemies.get(9);
      if (call && call.time !== last) calls.push(tick);
      last = call?.time ?? null;
      if (still.bots.get(2).s.task) tasks++;
    });
    // The enemy stands 300 units aside for 0.7 s of each second, in the sight of T 1 and with no sound, and is back
    // for the call of each second (a call comes at the first look after a full second: 0.05 to 0.15 s into it).
    const moved = walled(seed);
    const b = runAll(moved, [1, 2], 1200, (tick) => [seer(), mate(), player(9, 'CT', tick % 100 < 30 ? ENEMY : ASIDE)]);
    assert.deepEqual(b[2], a[2], `seed ${seed}: the teammate plays the same`);
    assert.ok(calls.length >= 10 && calls.length <= 13 && calls.every((tick) => tick % 100 < 20), `a call each second (${calls})`);
  }
  assert.ok(tasks > 800, 'the teammate acted on the calls');
});

test('G6: the ears do not tell the height of a sound: a runner between two floors is heard on a floor of the graph', () => {
  const map = twoFloors(flatMap({ size: 56 }), 200);
  let heard = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const brain = createBrain({ map, ports: flatPorts({ half: 5000 }), seed });
    brain.join(1);
    // The runner is on a box that the graph does not have, 114 units over the lower floor, behind the wall.
    run(brain, 1, 200, (tick) => {
      const e = player(2, 'CT', [WALL_X + 200, -300 + tick * 2.5, 150]);
      e.velocity = [0, 250, 0];
      const n = brain.bots.get(1).s.noise;
      if (n) {
        heard++;
        assert.ok(n.point[2] === 36 || n.point[2] === 236, `seed ${seed}: the bot knows the height ${n.point[2]} of the runner`);
      }
      return [player(1, 'T', [-300, 0, 36], { own: true, yaw: 180 }), e];
    });
  }
  assert.ok(heard > 600, 'the bot heard the runner');
});

test('G6: a bot with no way to a heard enemy does not turn its view to the hidden place', () => {
  // The wall cuts the graph in two, and the bot looks away from it: every open line and the enemy's spawn lie west.
  for (let seed = 1; seed <= 6; seed++) {
    const brain = createBrain({ map: flatMap({ size: 56, spawns: [-300, -600], wall: 5000 }), ports: flatPorts({ half: 5000 }), seed });
    brain.join(1);
    let attended = 0;
    const commands = run(brain, 1, 300, (tick) => {
      const e = player(2, 'CT', [WALL_X + 150, -150 + tick, 36]);
      e.velocity = [0, 250, 0];
      if (brain.bots.get(1).s.noise?.attends) attended++;
      return [player(1, 'T', [0, 0, 36], { own: true, yaw: 180 }), e];
    });
    if (!attended) continue;
    for (const c of commands) assert.ok(Math.abs(turn(c.yaw - 180)) < 100, `seed ${seed}: the view went to the runner behind the wall (yaw ${c.yaw.toFixed(0)})`);
  }
});

test('G6: an enemy that comes back into sight is not shot in the look that sees it again', () => {
  for (const gap of [20, 50, 90]) {
    for (let seed = 1; seed <= 8; seed++) {
      const brain = createBrain({ map: flatMap(), ports: flatPorts(), seed });
      brain.join(1);
      // The enemy stands before the bot, is behind the wall for `gap` ticks from tick 200, and stands there again.
      const commands = run(brain, 1, 200 + gap + 60, (tick) => [player(1, 'T', [0, 0, 36], { own: true }), player(2, 'CT', tick > 200 && tick <= 200 + gap ? [WALL_X + 100, 0, 36] : [200, 0, 36])]);
      assert.ok(commands.slice(0, 200).some((c) => c.attack), 'it fired at the first sight');
      const again = commands.findIndex((c, i) => i >= 200 + gap && c.attack);
      assert.ok(again >= 0, 'it fires again');
      // 0.3 of the default reaction of 0.28 s is 0.084 s, from the look that sees the enemy again.
      assert.ok(again + 1 - (200 + gap) >= 8, `seed ${seed}, ${gap} ticks out of sight: a shot ${again + 1 - (200 + gap)} ticks after the enemy came back`);
    }
  }
});

// A kill behind the wall: T 1 dies east of it at tick 50, by the CT 9 that stands there with no sound. The Ts 2
// to 4 stand west of the wall, with no line to the killer.
const DIED_AT = [WALL_X + 200, 100, 36];
const KILLER = [WALL_X + 200, -150, 36];
const MATES = { 2: [100, 0, 36], 3: [0, 300, 36], 4: [-300, -200, 36] };
const kill = (seed, killerAt, seen = null) => {
  const brain = walled(seed, [1, 2, 3, 4]);
  const commands = runAll(brain, [2, 3, 4], 600, (tick) => [
    player(1, 'T', DIED_AT, { own: true, alive: tick < 50 }),
    ...Object.entries(MATES).map(([id, at]) => player(Number(id), 'T', at, { own: true, yaw: 180 })),
    player(9, 'CT', killerAt(tick)),
  ], (tick) => (tick === 50 ? { events: [{ type: 'kill', killer: 9, victim: 1, weapon: 'm4a1' }] } : {}), seen ? (tick) => seen(brain, tick) : null);
  return { brain, commands };
};

test('G6: the death of a teammate gives no teammate the exact place of the killer', () => {
  for (let seed = 1; seed <= 6; seed++) {
    let held = 0;
    kill(seed, () => KILLER, (brain, tick) => {
      const call = brain.teams.T.enemies.get(9);
      if (tick < 50) return assert.equal(call, undefined, 'nobody saw the killer before');
      held++;
      assert.ok(flat(call.point, KILLER) > 4, `seed ${seed}: the team holds the killer's own place`);
      for (const id of [2, 3, 4]) {
        const { s } = brain.bots.get(id);
        for (const p of [s.task?.watch, s.task?.point]) assert.ok(!p || flat(p, KILLER) > 4, `seed ${seed}: the task of T ${id} holds the killer's own place`);
      }
    });
    assert.ok(held > 500);
  }
});

test('G6: what the killer does after the kill, unseen and unheard, changes no command of a teammate', () => {
  for (let seed = 1; seed <= 4; seed++) {
    const stays = kill(seed, () => KILLER);
    // The killer walks off to the east, in the shadow of the wall, at 100 units a second: no step sounds.
    const goes = kill(seed, (tick) => [KILLER[0] + Math.min(300, Math.max(0, tick - 50)), KILLER[1], 36]);
    assert.deepEqual(goes.commands, stays.commands, `seed ${seed}`);
    assert.ok(stays.brain.teams.T.fallen[0].traders.length > 0, 'and the teammates acted on the death');
  }
});
