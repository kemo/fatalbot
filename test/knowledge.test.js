// What a bot knows of an enemy that it does not see: the calls of its team, the sounds, and the death of a
// teammate. Each is rough, as a player has it, and none follows the enemy through a wall.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBrain } from '../src/brain.js';
import { flat, turn, yawTo } from '../src/geometry.js';
import { noiseAim } from '../src/watch.js';
import { dangerOf } from '../src/walk.js';
import { findPath, nearestNode, searchCount } from '../src/nav.js';
import { placesOf } from '../src/places.js';
import { checkMap } from '../src/contract.js';
import { WALL_X, flatMap, flatPorts, frameAt, player, run, runAll, twoFloors } from './support/flat-host.js';

// The wall (x = 320, y from -200 to 200) with the graph cut at it. East of it bot 1 sees the enemy; west of it
// bot 2 has the wall between itself and the enemy.
const SITES = [{ mins: [-700, -50, 0], maxs: [-600, 50, 72] }];
const walled = (seed, ids = [1, 2]) => {
  const brain = createBrain({ map: flatMap({ sites: SITES, size: 56, spawns: [-700, 700], wall: 200 }), ports: flatPorts(), seed });
  for (const id of ids) brain.join(id);
  return brain;
};
const ENEMY = [WALL_X + 200, 10, 36];
const seer = () => player(1, 'T', [WALL_X + 200, 350, 36], { own: true, yaw: -90 });
const mate = () => player(2, 'T', [100, 0, 36], { own: true, yaw: 180 });

test('a sighting reaches the team as a call: a rough place, said again once a second at most, and further off with its age', () => {
  const brain = walled(3);
  const team = brain.teams.T;
  const points = new Set();
  // The enemy stands in the sight of bot 1 for 3.5 s. Then bot 1 is gone, and nobody sees the enemy.
  const misses = [];
  runAll(brain, [1, 2], 800, (tick) => [{ ...seer(), alive: tick <= 350 }, mate(), player(9, 'CT', ENEMY)], undefined, (tick) => {
    const call = team.enemies.get(9);
    if (!call) return;
    if (tick <= 350) {
      points.add(call.point.join());
      assert.ok(flat(call.point, ENEMY) > 4 && flat(call.point, ENEMY) < 450, `the place is rough (${flat(call.point, ENEMY).toFixed(0)} units off)`);
    } else if (tick % 100 === 0) misses.push(flat(team.where(call, tick * 0.01), ENEMY));
  });
  // 3.5 s in sight: a call at the first sight and one for each second after it.
  assert.ok(points.size >= 3 && points.size <= 4, `${points.size} calls in 3.5 s`);
  // Out of sight nobody calls: the place that the team holds lies further off with each second.
  assert.ok(misses.length >= 4);
  for (let i = 1; i < misses.length; i++) assert.ok(misses[i] > misses[i - 1] + 20, `the miss grows (${misses.map((m) => m.toFixed(0))})`);
});

test('the bot that sees an enemy keeps its own exact sight, and its teammate behind a wall has the call only', () => {
  const brain = walled(3);
  runAll(brain, [1, 2], 200, () => [seer(), mate(), player(9, 'CT', ENEMY)]);
  assert.deepEqual(brain.bots.get(1).s.lastSeen, ENEMY);
  assert.equal(brain.bots.get(2).s.lastSeen, null);
  assert.equal(brain.bots.get(2).s.target, null);
});

// A runner behind a long wall, heard and never seen, at the height `z`: the places that bot 1 heard, one for each step.
const heardPlaces = (brain, z, ticks = 200) => {
  const places = new Map();
  run(brain, 1, ticks, (tick) => {
    const e = player(2, 'CT', [WALL_X + 200, -300 + tick * 2.5, z]);
    e.velocity = [0, 250, 0];
    const n = brain.bots.get(1).s.noise;
    if (n?.heard) places.set(n.heard.join(), n.heard);
    return [player(1, 'T', [-300, 0, 36], { own: true, yaw: 180 }), e];
  });
  return [...places.values()];
};

test('a heard place lies on a floor of the graph near it: the ears do not tell the height of a sound', () => {
  const map = twoFloors(flatMap({ size: 56 }), 200);
  assert.deepEqual(checkMap(map), []);
  let upper = 0;
  let lower = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const brain = createBrain({ map, ports: flatPorts({ half: 5000 }), seed });
    brain.join(1);
    // The runner is on the upper floor (a floor's origin is 36 over it), 820 units off.
    for (const p of heardPlaces(brain, 236)) {
      assert.ok(p[2] === 36 || p[2] === 236, `the height ${p[2]} is a floor's`);
      if (p[2] === 236) upper++;
      else lower++;
    }
  }
  assert.ok(upper > lower && lower > 0, `on its own floor most of the time, not always (${upper} and ${lower})`);
});

test('the place of a sound that is over lies further off with each second', () => {
  const brain = createBrain({ map: flatMap({ size: 56 }), ports: flatPorts({ half: 5000 }), seed: 9 });
  brain.join(1);
  const off = [];
  // The enemy runs for a second behind the wall, then stands: no sound.
  run(brain, 1, 500, (tick) => {
    const e = player(2, 'CT', [WALL_X + 300, -300 + Math.min(tick, 100) * 2.5, 36]);
    e.velocity = [0, tick <= 100 ? 250 : 0, 0];
    const n = brain.bots.get(1).s.noise;
    if (n?.heard && tick > 150 && tick % 100 === 0) off.push(flat(n.point, n.heard));
    return [player(1, 'T', [0, 0, 36], { own: true, yaw: 180 }), e];
  });
  assert.ok(off.length >= 3);
  for (let i = 1; i < off.length; i++) assert.ok(off[i] > off[i - 1] + 20, `the miss grows (${off.map((m) => m.toFixed(0))})`);
});

test('a bot with no way to a heard enemy keeps its view: the sound does not turn it to the hidden place', () => {
  // The wall cuts the graph in two: no way leads to the runner behind it.
  const brain = createBrain({ map: flatMap({ size: 56, wall: 5000 }), ports: flatPorts({ half: 5000 }), seed: 9 });
  brain.join(1);
  let asked = 0;
  run(brain, 1, 200, (tick) => {
    const e = player(2, 'CT', [WALL_X + 150, -150 + tick * 2.5, 36]);
    e.velocity = [0, 250, 0];
    const { s, c } = brain.bots.get(1);
    if (tick > 1 && s.noise?.attends && c.time >= s.noise.reactAt) {
      asked++;
      assert.equal(noiseAim(c), null);
    }
    return [player(1, 'T', [0, 0, 36], { own: true, yaw: 180 }), e];
  });
  assert.ok(asked > 50, `the bot heard the runner and reacted (${asked} ticks)`);
});

test('a hit by a shooter behind a wall, with no way to it, turns the view to the side of the hit: a hit tells a side, no place', () => {
  // The wall cuts the graph in two, as above. The shooter stands still and makes no sound: the hit is the only sign.
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const brain = createBrain({ map: flatMap({ size: 56, wall: 5000 }), ports: flatPorts({ half: 5000 }), seed });
    brain.join(1);
    const commands = run(brain, 1, 200, (tick) => {
      const me = player(1, 'T', [0, 0, 36], { own: true, yaw: 180 });
      if (tick >= 100) me.own.hurt = { at: 1, by: 2 };
      return [me, player(2, 'CT', [WALL_X + 150, 0, 36])];
    });
    assert.ok(Math.abs(commands[199].yaw) < 60, `seed ${seed}: the view came round to the side of the hit (yaw ${commands[199].yaw.toFixed(0)})`);
    assert.ok(commands.every((c) => !c.attack), `seed ${seed}: no shot at the wall`);
  }
});

test('an enemy that comes back into sight within a second gets a short new reaction: a part of the first one, never none', () => {
  // The enemy stands before the bot, is behind the wall for `gap` ticks from tick 200, and stands there again.
  const back = (seed, gap) => {
    const brain = createBrain({ map: flatMap(), ports: flatPorts(), seed });
    brain.join(1);
    const commands = run(brain, 1, 200 + gap + 100, (tick) => [player(1, 'T', [0, 0, 36], { own: true }), player(2, 'CT', tick > 200 && tick <= 200 + gap ? [WALL_X + 100, 0, 36] : [200, 0, 36])]);
    const first = commands.findIndex((c) => c.attack);
    const again = commands.findIndex((c, i) => i >= 200 + gap && c.attack);
    assert.ok(first >= 0 && again >= 0, 'it fires at the first sight and at the second');
    return { first: (first + 1) * 0.01, again: (again + 1 - (200 + gap)) * 0.01 };
  };
  for (let seed = 1; seed <= 12; seed++) {
    const { first, again } = back(seed, 50);
    // The default reaction is 0.28 s: 0.3 to 0.5 of it is 0.084 to 0.14 s, from the look that sees the enemy again.
    assert.ok(again >= 0.08, `seed ${seed}: the shot ${again.toFixed(2)} s after the enemy came back is too early`);
    assert.ok(again <= 0.3 && again < first, `seed ${seed}: a short reaction (${again.toFixed(2)} s; the first took ${first.toFixed(2)} s)`);
  }
  // Out of sight for under 0.15 s is no new sight: the fight goes on.
  assert.ok(back(1, 8).again < 0.08, 'a blink of the line of sight costs no reaction');
});

// T 1 sees CT 9 on its last look before it dies at tick 50. The Ts 2 to 5
// stand west of the wall, with no line to the killer: 420, 557, 873 and 1561 units from the place of death.
const DIED_AT = [WALL_X + 200, 100, 36];
const KILLER = [WALL_X + 200, -150, 36];
const MATES = { 2: [100, 0, 36], 3: [0, 300, 36], 4: [-300, -200, 36], 5: [-850, 850, 36] };
const killBehindWall = (seed, { ticks = 400, killerAt = () => KILLER, seen = null } = {}) => {
  const brain = walled(seed, [1, 2, 3, 4, 5]);
  const commands = runAll(brain, [2, 3, 4, 5], ticks, (tick) => [
    player(1, 'T', DIED_AT, { own: true, yaw: -90, alive: tick < 50 }),
    ...Object.entries(MATES).map(([id, at]) => player(Number(id), 'T', at, { own: true, yaw: 180 })),
    player(9, 'CT', killerAt(tick)),
  ], (tick) => (tick === 50 ? { events: [{ type: 'kill', killer: 9, victim: 1, weapon: 'm4a1' }] } : {}), (tick) => {
    if (tick === 45) brain.think(1);
    seen?.(brain, tick);
  });
  return { brain, commands };
};

test('a teammate dies: the team keeps the place of death and its last call of the killer', () => {
  const places = [];
  // After the kill the killer walks away behind the wall, with no sound.
  const { brain } = killBehindWall(4, { killerAt: (tick) => [KILLER[0] + Math.max(0, tick - 50), KILLER[1] - Math.max(0, tick - 50), 36], seen: (b, tick) => {
    const death = b.teams.T.fallen[0];
    assert.equal(Boolean(death), tick >= 50, 'the team learns of the death in the frame of the kill');
    if (death) places.push(death.point.join());
  } });
  const team = brain.teams.T;
  const death = team.fallen[0];
  assert.deepEqual(death.at, DIED_AT);
  assert.equal(death.killer, 9);
  const miss = flat(death.point, KILLER);
  assert.ok(miss > 4 && miss < 450, `the killer's place is a call, not its coordinates (${miss.toFixed(0)} units off)`);
  assert.equal(new Set(places).size, 1, 'one place for the death: it does not follow the killer');
  // The place that the team holds ages as a call does.
  assert.ok(flat(team.where(death, 4), death.point) > flat(team.where(death, 1), death.point) + 60);
  assert.equal(team.deathsAt(death.place, 4), 1);
});

test('a teammate dies: the nearest free teammates go for the trade, the others within reach turn and watch, after their reaction', () => {
  let counted = 0;
  for (const seed of [4, 5, 6, 7, 8]) {
    const goals = { 2: [], 3: [], 4: [], 5: [] };
    const { brain, commands } = killBehindWall(seed, { ticks: 300, seen: (b, tick) => {
      for (const id of [2, 3, 4, 5]) goals[id][tick] = b.debug(id).goal;
    } });
    // By their draws T 4 and T 5 can answer the call of the killer before the kill already.
    if ([4, 5].some((id) => goals[id].slice(0, 72).includes('ambush'))) continue;
    counted++;
    const death = brain.teams.T.fallen[0];
    assert.deepEqual(death.traders, [2, 3], 'the two nearest Ts');
    for (const id of [2, 3]) {
      const from = goals[id].indexOf('trade');
      // The default reaction is 0.28 s, drawn 0.8 to 1.25 times, from the kill at tick 50.
      assert.ok(from >= 50 + 22 && from <= 50 + 36, `seed ${seed}: T ${id} goes for the trade after its reaction (tick ${from})`);
      assert.ok(flat(brain.debug(id).point, death.point) < 250, 'toward the place where the killer stood');
    }
    const watch = goals[4].indexOf('ambush');
    assert.ok(watch >= 50 + 22 && watch <= 50 + 36, `seed ${seed}: T 4 turns to watch after its reaction (tick ${watch})`);
    assert.ok(!goals[4].includes('trade') && !goals[5].includes('trade') && !goals[5].slice(0, 200).includes('ambush'), 'the third T watches, and the T out of reach goes on');
    // T 4 looked west. Its view comes round to the side of the wall, where the killer comes into sight.
    const last = commands[4][commands[4].length - 1];
    assert.ok(Math.abs(turn(last.yaw - yawTo(MATES[4], death.point))) < 60, `seed ${seed}: the view of T 4 turned to the killer's side (yaw ${last.yaw.toFixed(0)})`);
  }
  assert.ok(counted >= 3);
});

test('the trade and the watch of a death end when the killer dies', () => {
  for (const seed of [4, 5, 6]) {
    const brain = walled(seed, [1, 2, 3, 4]);
    const goals = { 2: [], 3: [], 4: [] };
    runAll(brain, [2, 3, 4], 200, (tick) => [
      player(1, 'T', DIED_AT, { own: true, yaw: -90, alive: tick < 50 }),
      ...[2, 3, 4].map((id) => player(id, 'T', MATES[id], { own: true, yaw: 180 })),
      player(9, 'CT', KILLER, { alive: tick < 120 }),
      player(8, 'CT', [1500, -1500, 36]),
    ], (tick) => ({ events: tick === 50 ? [{ type: 'kill', killer: 9, victim: 1, weapon: 'm4a1' }] : tick === 120 ? [{ type: 'kill', killer: 2, victim: 9, weapon: 'ak47' }] : [] }), (tick) => {
      if (tick === 45) brain.think(1);
      for (const id of [2, 3, 4]) goals[id][tick] = brain.debug(id).goal;
    });
    assert.deepEqual([goals[2][119], goals[3][119], goals[4][119]], ['trade', 'trade', 'ambush'], `seed ${seed}: before`);
    for (const id of [2, 3, 4]) assert.ok(!goals[id].slice(121).some((g) => g === 'trade' || g === 'ambush'), `seed ${seed}: T ${id} goes on (${goals[id][121]})`);
  }
});

test('a second death does not take away the answer to the first, and a trade goes on over the watch of another death', () => {
  // T 5 dies `after` ticks later: far from the others, or near them by an enemy that T 5 called.
  const play = (seed, at, after, killer) => {
    const brain = walled(seed, [1, 2, 3, 4, 5]);
    const goals = { 2: [], 3: [], 4: [] };
    runAll(brain, [2, 3, 4], 160, (tick) => [
      player(1, 'T', DIED_AT, { own: true, yaw: -90, alive: tick < 50 }),
      ...[2, 3, 4].map((id) => player(id, 'T', MATES[id], { own: true, yaw: 180 })),
      player(5, 'T', at, { own: true, yaw: yawTo(at, killer), alive: tick < 50 + after }),
      player(9, 'CT', KILLER),
      player(8, 'CT', killer),
    ], (tick) => ({ events: tick === 50 ? [{ type: 'kill', killer: 9, victim: 1, weapon: 'm4a1' }] : tick === 50 + after ? [{ type: 'kill', killer: 8, victim: 5, weapon: 'm4a1' }] : [] }), (tick) => {
      if (tick === 45) brain.think(1);
      if (tick < 50 + after) brain.think(5);
      for (const id of [2, 3, 4]) goals[id][tick] = brain.debug(id).goal;
    });
    return { goals, second: brain.teams.T.fallen[1] };
  };
  for (const seed of [4, 5, 6]) {
    const far = play(seed, [-1100, 1100, 36], 10, [-1100, 1400, 36]);
    assert.ok(far.goals[2].includes('trade') && far.goals[3].includes('trade') && far.goals[4].includes('ambush'), `seed ${seed}: each answers the first death`);
    const near = play(seed, [WALL_X + 200, -450, 36], 60, [WALL_X + 450, -100, 36]);
    assert.deepEqual(near.second.traders, [2, 4], 'T 3 is no trader of the second death');
    assert.ok(near.goals[3].slice(90).every((g) => g === 'trade'), `seed ${seed}: T 3 goes on with its trade`);
    assert.equal(near.goals[4].at(-1), 'trade', `seed ${seed}: T 4 leaves its watch for the trade`);
  }
});

test('a teammate dies and nobody called the killer: the teammates near turn to the place of death, and none goes for a trade', () => {
  for (const seed of [4, 5, 6]) {
    const play = (weapon) => {
      const brain = walled(seed, [1, 2, 3, 4, 5]);
      const goals = { 2: [], 3: [], 4: [], 5: [] };
      const commands = runAll(brain, [2, 3, 4, 5], 250, (tick) => [
        player(1, 'T', DIED_AT, { own: true, yaw: 90, alive: tick < 50 }),
        ...Object.entries(MATES).map(([id, at]) => player(Number(id), 'T', at, { own: true, yaw: 180 })),
        player(9, 'CT', KILLER),
      ], (tick) => (tick === 50 ? { events: [{ type: 'kill', killer: 9, victim: 1, weapon }] } : {}), (tick) => {
        for (const id of [2, 3, 4, 5]) goals[id][tick] = brain.debug(id).goal;
      });
      return { brain, goals, commands };
    };
    const { brain, goals, commands } = play('m4a1');
    assert.equal(brain.teams.T.fallen[0].point, null, 'nobody saw the killer');
    for (const id of [2, 3, 4]) {
      const from = goals[id].indexOf('ambush');
      assert.ok(from >= 50 + 22 && from <= 50 + 36, `seed ${seed}: T ${id} watches after its reaction (tick ${from})`);
      const off = Math.abs(turn(commands[id].at(-1).yaw - yawTo(MATES[id], DIED_AT)));
      assert.ok(off < 60, `seed ${seed}: the view of T ${id} is at the way to the place of death (${off.toFixed(0)} degrees off)`);
    }
    assert.ok(!Object.values(goals).flat().includes('trade') && !goals[5].includes('ambush'), 'no trade, and the T out of reach goes on');
    assert.ok(!Object.values(play('hegrenade').goals).flat().includes('ambush'), 'a grenade leaves nobody to look for');
  }
});

test('a trader with no way to the place where the killer stood watches for it', () => {
  // The wall cuts the graph in two: T 2 is chosen for the trade, and the graph has no way to the killer's side.
  const brain = createBrain({ map: flatMap({ sites: SITES, size: 56, spawns: [-700, 700], wall: 5000 }), ports: flatPorts(), seed: 4 });
  for (const id of [1, 2]) brain.join(id);
  runAll(brain, [2], 200, (tick) => [player(1, 'T', DIED_AT, { own: true, yaw: -90, alive: tick < 50 }), player(2, 'T', MATES[2], { own: true, yaw: 180 }), player(9, 'CT', KILLER)],
    (tick) => (tick === 50 ? { events: [{ type: 'kill', killer: 9, victim: 1, weapon: 'm4a1' }] } : {}), (tick) => { if (tick === 45) brain.think(1); });
  assert.deepEqual(brain.teams.T.fallen[0].traders, [2]);
  assert.equal(brain.debug(2).goal, 'ambush');
});

test('a CT dies: one near CT leaves its post for the trade, and the others watch from their posts', () => {
  // Two sites west of the wall, the Ts come from the east. CT 1 dies at the wall by a T behind it.
  const sites = [{ mins: [-500, 300, 0], maxs: [-400, 400, 72] }, { mins: [-500, -400, 0], maxs: [-400, -300, 72] }];
  const brain = createBrain({ map: flatMap({ sites, size: 56, spawns: [700, -700], wall: 200 }), ports: flatPorts(), seed: 4 });
  for (const id of [1, 2, 3]) brain.join(id);
  const at = { 1: [360, 0, 36], 2: [100, 100, 36], 3: [-200, -100, 36] };
  runAll(brain, [2, 3], 200, (tick) => [
    ...[1, 2, 3].map((id) => player(id, 'CT', at[id], { own: true, yaw: id === 1 ? 0 : 180, alive: id !== 1 || tick < 50 })),
    player(9, 'T', [WALL_X + 200, 0, 36]),
  ], (tick) => (tick === 50 ? { events: [{ type: 'kill', killer: 9, victim: 1, weapon: 'ak47' }] } : {}), (tick) => { if (tick === 45) brain.think(1); });
  const death = brain.teams.CT.fallen[0];
  assert.deepEqual(death.traders, [2], 'one CT, the nearest');
  assert.equal(brain.debug(2).goal, 'trade');
  assert.ok(flat(brain.debug(2).point, death.point) < 250, 'CT 2 goes for the place where the killer stood');
  const post = brain.teams.CT.plan.posts.get(3).point;
  assert.equal(brain.debug(3).goal, 'ambush');
  assert.ok(brain.debug(3).point === null || flat(brain.debug(3).point, post) <= 176, 'CT 3 keeps its post, and watches');
});

test('the place where a teammate died is dangerous for some seconds: a way goes round it, but not a run that the round waits for', () => {
  const { brain } = killBehindWall(4, { ticks: 100 });
  const { nav, map } = brain;
  const { of } = placesOf(nav, map);
  const death = brain.teams.T.fallen[0];
  const c = brain.bots.get(2).c;
  // A way from the south to the north, east of the wall, straight through the place of death.
  const from = nearestNode(nav, [DIED_AT[0], DIED_AT[1] - 500, 36]);
  const to = nearestNode(nav, [DIED_AT[0], DIED_AT[1] + 500, 36]);
  const through = (path) => path.filter((n) => of[n.node] === death.place).length;
  c.wary = false;
  assert.equal(dangerOf(c), null);
  assert.ok(through(findPath(nav, from, to)) > 3, 'the straight way crosses the place');
  c.wary = true;
  assert.equal(through(findPath(nav, from, to, 20000, null, dangerOf(c))), 0, 'the way of a wary bot goes round it');
  // 10 s later the place is as any other.
  c.time += 11;
  assert.equal(dangerOf(c), null);
});

test('two bots of a team hunt one runner that all of them hear, and the others watch for it', () => {
  let hunted = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const ids = [1, 2, 3, 4, 5];
    const brain = createBrain({ map: flatMap({ sites: SITES, size: 80, spawns: [-900, 900], wall: 300 }), ports: flatPorts({ half: 300 }), seed });
    for (const id of ids) brain.join(id);
    let most = 0;
    runAll(brain, ids, 200, (tick) => ids.map((id) => player(id, 'T', [-100 - id * 40, (id - 3) * 120, 36], { own: true })).concat({ ...player(9, 'CT', [500, -200 + tick, 36]), velocity: [0, 250, 0] }),
      undefined, () => { most = Math.max(most, ids.filter((id) => brain.debug(id).goal === 'hunt').length); });
    assert.ok(most <= 2, `seed ${seed}: ${most} hunt`);
    if (most) hunted++;
  }
  assert.ok(hunted >= 6, 'it is a hunt in most of the seeds');
});

test('a blind bot hears: the steps of a runner and the beep of the bomb, and it sees nobody', () => {
  const blinded = (p) => {
    p.own.blindUntil = 10;
    return p;
  };
  for (let seed = 1; seed <= 4; seed++) {
    const brain = createBrain({ map: flatMap({ sites: SITES, size: 90, spawns: [1000, -1200] }), ports: flatPorts({ half: -1 }), seed });
    brain.join(1);
    let heard = 0;
    runAll(brain, [1], 200, (tick) => {
      const e = player(9, 'T', [-100, -250 + tick * 2.5, 36]);
      e.velocity = [0, 250, 0];
      return [blinded(player(1, 'CT', [-600, 0, 36], { own: true })), e];
    }, (tick) => ({ bomb: { state: 'planted', origin: [-300, 0, 0], explodeAt: 35, defuser: null }, events: tick === 1 ? [{ type: 'planted', at: [-300, 0, 0] }] : [] }), () => {
      const { s } = brain.bots.get(1);
      assert.equal(s.target, null, 'a blind bot has no target');
      if (s.noise?.kind === 'step') heard++;
    });
    assert.ok(heard > 100, `seed ${seed}: the steps`);
    assert.deepEqual(brain.teams.CT.bomb.point, [-300, 0, 0], `seed ${seed}: the beep`);
    assert.equal(brain.teams.CT.enemies.size, 0, 'no call of an enemy that nobody sees');
    assert.equal(brain.teams.CT.clear.size, 0, 'a blind bot calls no place clear');
  }
});

test('the view leaves a sound that a corner hides after a short step of the bot', () => {
  // The bot steps along the end of the wall. From y = 260 its eye has a line to the sound, from y = 240 the wall is in it.
  const ports = flatPorts();
  const brain = createBrain({ map: flatMap({ sites: SITES, size: 56, spawns: [-700, 700], wall: 200 }), ports, seed: 3 });
  brain.join(1);
  const s = { noise: { point: [450, 150, 36], kind: 'step', at: 1, reactAt: 1, attends: true } };
  const at = (y, time) => {
    brain.frame({ ...frameAt(Math.round(time * 100), [player(1, 'T', [200, y, 36], { own: true })]) });
    const me = { origin: [200, y, 36], eye: 17 };
    noiseAim({ brain, s, me, team: { searched: -1 }, tick: brain.tick, searchAt: searchCount(brain.nav), time });
    return [...s.approach.values()].at(-1).aim;
  };
  const eye = (y) => [200, y, 53];
  assert.deepEqual(at(260, 1), [450, 150, 53], 'the place of the sound itself');
  assert.ok(ports.traceLine(eye(240), [450, 150, 53]) < 1, 'the corner hides it 20 units on');
  const aim = at(240, 1.2);
  assert.ok(aim && ports.traceLine(eye(240), aim) >= 1, `a place that the eye sees (${aim})`);
});
