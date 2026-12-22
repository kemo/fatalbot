// Gate G6, the blindfold tests of what a bot knows of an enemy that it does not see (spec 01, section 4): the call
// of a teammate, a sound, the field of view and the last sight of a player.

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
const openFloor = (seed, options = {}) => {
  const brain = createBrain({ map: flatMap({ size: 120, spawns: [1500, -1500] }), ports: flatPorts({ half: -1 }), seed });
  brain.join(1, options);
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
const kill = (seed, killerAt, sees = false) => {
  const brain = walled(seed, [1, 2, 3, 4]);
  const commands = runAll(brain, [2, 3, 4], 600, (tick) => [
    player(1, 'T', DIED_AT, { own: true, yaw: sees ? -90 : 90, alive: tick < 50 }),
    ...Object.entries(MATES).map(([id, at]) => player(Number(id), 'T', at, { own: true, yaw: 180 })),
    player(9, 'CT', killerAt(tick)),
  ], (tick) => (tick === 50 ? { events: [{ type: 'kill', killer: 9, victim: 1, weapon: 'm4a1' }] } : {}), (tick) => {
    if (tick === 45) brain.think(1);
  });
  return { brain, commands };
};

test('G6: the feed gives the place of death but no place for an unseen killer', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const { brain, commands } = kill(seed, () => KILLER);
    const death = brain.teams.T.fallen[0];
    assert.deepEqual(death.at, DIED_AT);
    assert.equal(death.killer, 9);
    assert.equal(death.point, null);
    assert.deepEqual(death.traders, []);
    assert.equal(brain.teams.T.enemies.has(9), false);
    const moved = kill(seed, () => [WALL_X + 300, -50, 36]);
    assert.deepEqual(moved.commands, commands, `seed ${seed}: neither place was seen`);
  }
});

test('G6: a kill cannot update a recent call with the hidden position of the killer', () => {
  for (let seed = 1; seed <= 4; seed++) {
    const play = (y) => kill(seed, (tick) => tick <= 45 ? KILLER : [KILLER[0], y, 36], true);
    const stays = play(KILLER[1]);
    const goes = play(-50);
    assert.deepEqual(goes.commands, stays.commands, `seed ${seed}`);
    const team = stays.brain.teams.T;
    const call = team.enemies.get(9);
    assert.equal(call.time, 0.45);
    assert.ok(flat(call.point, KILLER) > 4);
    assert.deepEqual(team.fallen[0].point, team.where(call, 0.5));
    assert.ok(team.fallen[0].traders.length > 0, 'the teammates acted on the call');
  }
});

test('G6: a shot, reload or hit between looks does not follow a silent player', () => {
  for (const type of ['shot', 'reload', 'hurt']) {
    const play = (sign) => {
      const brain = walled(5, [2]);
      const commands = run(brain, 2, 180, (tick) => {
        const me = mate();
        if (type === 'hurt' && tick >= 12) me.own.hurt = { at: 0.12, by: 9 };
        const y = sign * Math.min(100, Math.max(0, tick - 12));
        return [me, player(9, 'CT', [520, y, 36])];
      }, (tick) => ({ events: tick === 12 ? [{ type, player: type === 'hurt' ? 2 : 9, by: 9, weapon: 'usp' }] : [] }));
      const noise = brain.bots.get(2).s.noise;
      assert.equal(noise?.kind, type === 'hurt' ? 'hit' : type);
      return { commands, noise };
    };
    assert.deepEqual(play(1), play(-1), type);
  }
});

test('G6: the last sight gives the same commands for two silent paths behind a wall', () => {
  const play = (side) => {
    const brain = walled(4, [1]);
    return run(brain, 1, 140, (tick) => [
      player(1, 'T', [100, 0, 36], { own: true }),
      player(9, 'CT', tick <= 100 ? [310, 0, 36] : [330, side * 90, 36]),
    ]);
  };
  const commands = play(1);
  assert.ok(commands.slice(0, 100).some((c) => c.attack));
  assert.deepEqual(commands, play(-1));
});

test('G6: a scope limits what a bot can see to the side and above it', () => {
  const sees = (zoom, at) => {
    const brain = openFloor(4);
    for (let tick = 1; tick <= 200; tick++) {
      const me = player(1, 'CT', [0, 0, 36], { own: true, weapon: 'awp' });
      me.own.zoom = zoom;
      me.own.weapons = { awp: { clip: 10, reserve: 30 } };
      brain.frame(frameAt(tick, [me, player(9, 'T', at)]));
      brain.think(1);
    }
    return brain.debug(1).target;
  };
  for (const at of [[500, 120, 36], [500, 0, 156]]) {
    assert.equal(sees(1, at), 9);
    assert.equal(sees(2, at), null);
  }
  assert.equal(sees(2, [500, 0, 36]), 9);
});

test('G6: the sound of a defuse starts a check after a delay and a silent stop does not end it', () => {
  const play = (release, showEmpty = false, ticks = 150) => {
    const brain = walled(7, [2]);
    const goals = [];
    const at = [520, 0, 0];
    const commands = runAll(brain, [2], ticks, (tick) => [
      showEmpty && tick >= 110 ? player(2, 'T', [470, 0, 36], { own: true }) : mate(),
      player(9, 'CT', showEmpty && tick >= 110 ? [100, 0, 36] : [520, 0, 36]),
    ], (tick) => ({
      bomb: { state: 'planted', origin: at, explodeAt: 35, defuser: tick >= 20 && tick < release ? 9 : null },
      events: tick === 1 ? [{ type: 'planted', at }] : tick === 20 ? [{ type: 'defusing', player: 9 }] : [],
    }), (tick) => { goals[tick] = brain.debug(2).goal; });
    return { commands, goals };
  };
  const held = play(Infinity);
  assert.deepEqual(held, play(60));
  assert.ok(held.goals.indexOf('stop-defuse') > 20);
  assert.equal(held.goals[150], 'stop-defuse');
  assert.notEqual(play(60, true).goals[150], 'stop-defuse');
  assert.notEqual(play(60, false, 1030).goals[1030], 'stop-defuse');
});

test('G6: a bot that comes into range late cannot hear an earlier sound', () => {
  for (const type of ['shot', 'reload', 'defusing']) {
    const play = (sound) => {
      const brain = walled(12, [2]);
      const at = [520, 0, 0];
      const goals = [];
      const commands = runAll(brain, [2], 130, (tick) => [
        player(2, 'T', tick <= 12 ? [-1600, 0, 36] : [100, 0, 36], { own: true, yaw: 180 }),
        player(9, 'CT', [520, 0, 36]),
      ], (tick) => ({
        bomb: type === 'defusing' ? { state: 'planted', origin: at, explodeAt: 35, defuser: sound && tick >= 12 ? 9 : null } : null,
        events: sound && tick === 12 ? [{ type, player: 9 }] : [],
      }), (tick) => { goals.push(brain.debug(2).goal); });
      return { commands, goals, noise: brain.bots.get(2).s.noise };
    };
    assert.deepEqual(play(true), play(false), type);
  }
});

test('G6: hidden enemies that look for their way do not delay the way of a bot', () => {
  // Two silent Ts behind the wall. The CT plays the same when this brain drives them and when it does not.
  const sites = [SITES[0], { mins: [900, -50, 0], maxs: [1000, 50, 72] }];
  const map = flatMap({ sites, size: 90, spawns: [1200, -1200], wall: 1000 });
  const play = (seed, driven) => {
    const brain = createBrain({ map, ports: flatPorts({ half: 1000 }), seed });
    for (const id of driven ? [9, 1, 2] : [9]) brain.join(id);
    let searches = 0;
    const commands = runAll(brain, driven ? [1, 2, 9] : [9], 60, () => [
      ...[1, 2].map((id) => player(id, 'T', [1200, id * 100, 36], { own: driven })), player(9, 'CT', [-1200, 0, 36], { own: true }),
    ], undefined, () => { searches = brain.nav.search.gen; });
    assert.equal(brain.bots.get(9).s.alertAt, undefined, 'the CT saw and heard nobody');
    assert.ok(brain.debug(9).path && searches > 0);
    return commands[9];
  };
  for (let seed = 1; seed <= 12; seed++) assert.deepEqual(play(seed, true), play(seed, false), `seed ${seed}`);
});

test('G6: a CT does not see the planted bomb through smoke, and hears its beep through smoke', () => {
  const knows = (x, smokes) => {
    const brain = createBrain({ map: flatMap({ size: 90, sites: SITES, spawns: [1000, -1200] }), ports: flatPorts({ half: -1 }), seed: 3 });
    brain.join(1);
    const at = [x, 0, 0];
    runAll(brain, [1], 60, () => [player(1, 'CT', [-600, 0, 36], { own: true }), player(9, 'T', [-1300, 600, 36])],
      (tick) => ({ bomb: { state: 'planted', origin: at, explodeAt: 35, defuser: null }, smokes, events: tick === 1 ? [{ type: 'planted', at }] : [] }));
    return Boolean(brain.teams.CT.bomb.point);
  };
  const smoke = [{ origin: [0, 0, 36], radius: 115 }];
  assert.equal(knows(600, []), true, '1200 units, a clear line');
  assert.equal(knows(600, smoke), false, '1200 units, smoke on the line');
  assert.equal(knows(200, smoke), true, '800 units: the beep');
});

test('G6: an enemy over or under the picture of a player is no target until the view comes to it', () => {
  // The enemy is 300 units ahead of a bot that is high over the floor. The view holds level, then on the enemy.
  for (const [rise, sees] of [[0, true], [200, true], [330, false], [564, false], [-330, false]]) {
    for (let seed = 1; seed <= 4; seed++) {
      const look = (pitch) => {
        const brain = openFloor(seed);
        for (let tick = 1; tick <= 300; tick++) {
          brain.frame(frameAt(tick, [player(1, 'CT', [0, 0, 636], { own: true, pitch }), player(9, 'T', [300, 0, 636 + rise])]));
          brain.think(1);
        }
        return Boolean(brain.bots.get(1).s.target);
      };
      assert.equal(look(0), sees, `seed ${seed}: ${rise} units up, a level view`);
      assert.equal(look((-Math.atan2(rise, 300) * 180) / Math.PI), true, `seed ${seed}: ${rise} units up, the view on it`);
    }
  }
});

test('G6: a player that looks down does not see a ducked enemy past the edge of its picture', () => {
  // The feet of the enemy, 120 units ahead on the same floor, lie 24 degrees under the eye.
  for (const [pitch, sees] of [[66, false], [55, true]]) {
    for (let seed = 1; seed <= 4; seed++) {
      const brain = openFloor(seed);
      for (let tick = 1; tick <= 200; tick++) {
        brain.frame(frameAt(tick, [player(1, 'CT', [0, 0, 36], { own: true, pitch }), player(9, 'T', [120, 0, 18], { ducked: true, eye: 12 })]));
        brain.think(1);
      }
      assert.equal(Boolean(brain.bots.get(1).s.target), sees, `seed ${seed}: ${pitch} degrees down`);
    }
  }
});

test('a shot behind a bot ends its plant and its recorded route after its reaction, not at once', () => {
  const site = [{ mins: [-80, -80, 0], maxs: [80, 80, 72] }];
  for (const goal of ['plant', 'route']) {
    let heard = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const brain = createBrain({ map: flatMap({ sites: site, size: 56, spawns: [-700, 700] }), ports: flatPorts({ half: -1 }), seed });
      brain.join(1, goal === 'route' ? { route: () => ({ x: 0, y: 0, z: 36, yaw: 0, pitch: 0, duck: false, weapon: 'ak47', bomb: false }) } : {});
      brain.join(2);
      const goals = [];
      let reactAt = null;
      for (let tick = 1; tick <= 120; tick++) {
        brain.frame(frameAt(tick, [player(1, 'T', [0, 0, 36], { own: true }), player(2, 'T', [-800, -800, 36], { own: true, yaw: 180 }), player(9, 'CT', [-300, 0, 36])],
          { bomb: { state: 'carried', carrier: goal === 'plant' ? 1 : 2 }, events: tick === 20 ? [{ type: 'shot', player: 9, weapon: 'm4a1' }] : [] }));
        brain.think(1);
        goals[tick] = brain.debug(1).goal;
        reactAt ??= brain.bots.get(1).s.noise?.reactAt ?? null;
      }
      if (reactAt === null) continue;
      heard++;
      const until = Math.floor(reactAt * 100 - 1e-6);
      assert.ok(until > 25);
      assert.ok(goals.slice(5, until).every((g) => g === goal), `seed ${seed}: ${goal} until tick ${until}`);
      assert.notEqual(goals[until + 5], goal, `seed ${seed}: then it answers`);
    }
    assert.ok(heard >= 4);
  }
});

test('a shot behind a bot with the knife on its recorded route draws its gun after its reaction, not at once', () => {
  let heard = 0;
  for (let seed = 1; seed <= 8; seed++) {
    const brain = openFloor(seed, { route: () => ({ x: 0, y: 0, z: 36, yaw: 0, pitch: 0, duck: false, weapon: 'knife', bomb: false }) });
    let reactAt = null;
    let drawn = null;
    for (let tick = 1; tick <= 120; tick++) {
      brain.frame(frameAt(tick, [player(1, 'CT', [0, 0, 36], { own: true, weapon: 'knife' }), player(9, 'T', [-700, 0, 36])], { events: tick === 20 ? [{ type: 'shot', player: 9, weapon: 'ak47' }] : [] }));
      const { weapon } = brain.think(1);
      if (tick > 5 && weapon && weapon !== 'knife') drawn ??= tick;
      reactAt ??= brain.bots.get(1).s.noise?.reactAt ?? null;
    }
    if (reactAt === null) continue;
    heard++;
    assert.ok(drawn === null || drawn >= Math.floor(reactAt * 100 - 1e-6), `seed ${seed}: drawn at ${drawn}, reaction at ${reactAt}`);
  }
  assert.ok(heard >= 5);
});

test('a sound changes no command before the reaction time of the bot ends', () => {
  let answered = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const play = (shot) => {
      const brain = walled(seed, [2]);
      let reactAt = null;
      let task = null;
      const commands = runAll(brain, [2], 120, () => [mate(), player(9, 'CT', [520, 0, 36])],
        (tick) => ({ events: shot && tick === 20 ? [{ type: 'shot', player: 9, weapon: 'ak47' }] : [] }), (tick) => {
          const { s } = brain.bots.get(2);
          reactAt ??= s.noise?.attends ? s.noise.reactAt : null;
          if (s.task) task ??= tick;
        });
      return { commands: commands[2], reactAt, task };
    };
    const shot = play(true);
    const quiet = play(false);
    if (shot.reactAt === null) continue;
    answered++;
    const until = Math.floor(shot.reactAt / 0.01 - 1e-6);
    assert.ok(until > 25, 'the reaction takes some ticks');
    const moves = (list) => list.slice(0, until).map((c) => [c.yaw, c.pitch, c.forward, c.side, c.walk]);
    assert.deepEqual(moves(shot.commands), moves(quiet.commands), `seed ${seed}`);
    assert.ok(shot.task > until && shot.task <= until + 12, `seed ${seed}: the task starts after the reaction (tick ${shot.task}, reaction ${until})`);
  }
  assert.ok(answered >= 8, `${answered} seeds heard the shot`);
});

test('two enemies that run side by side make one alarm: the bot answers after one reaction, not when they stop', () => {
  // The nearest of the two changes on nearly each tick: they come nearer in turns.
  const pair = (tick) => [0, 1].map((i) => player(8 + i, 'T', [-1100 + tick * 2.5 + (i === tick % 2 ? 3 : 0), i ? 40 : -40, 36], { velocity: [250, 0, 0] }));
  for (let seed = 1; seed <= 8; seed++) {
    const brain = openFloor(seed, { route: () => ({ x: 0, y: 0, z: 36, yaw: 0, pitch: 0, duck: false, weapon: 'knife', bomb: false }) });
    let heardAt = null;
    let drawn = null;
    for (let tick = 1; tick <= 200; tick++) {
      brain.frame(frameAt(tick, [player(1, 'CT', [0, 0, 36], { own: true, weapon: 'knife' }), ...pair(tick)]));
      const { weapon } = brain.think(1);
      const { s } = brain.bots.get(1);
      if (s.noise?.distance < 900) heardAt ??= tick;
      if (heardAt !== null && weapon && weapon !== 'knife') drawn ??= tick;
    }
    assert.ok(heardAt !== null, `seed ${seed}: it hears them`);
    assert.ok(drawn !== null && drawn - heardAt <= 45, `seed ${seed}: heard at ${heardAt}, the gun at ${drawn}`);
  }
});

test('a bot answers an enemy far away in its picture; with a shotgun it calls the enemy and opens no fight', () => {
  for (const [weapon, fires] of [['m4a1', true], ['usp', true], ['m3', false]]) {
    for (let seed = 1; seed <= 4; seed++) {
      const brain = openFloor(seed);
      let shots = 0;
      let targets = 0;
      let view = { yaw: 0, pitch: 0 };
      for (let tick = 1; tick <= 250; tick++) {
        const me = player(1, 'CT', [0, 0, 36], { own: true, weapon, ...view });
        me.own.weapons = { knife: { clip: 0, reserve: 0 }, [weapon]: { clip: 8, reserve: 30 } };
        brain.frame(frameAt(tick, [me, player(9, 'T', [2100, 0, 36])]));
        const cmd = brain.think(1);
        // The view holds still until the bot has its target.
        if (brain.bots.get(1).s.target) {
          view = { yaw: cmd.yaw, pitch: cmd.pitch };
          targets++;
        }
        if (cmd.attack) shots++;
      }
      assert.ok(brain.teams.CT.enemies.has(9), `${weapon}, seed ${seed}: the team has a call`);
      assert.equal(targets > 100, fires, `${weapon}, seed ${seed}: ${targets} ticks with a target`);
      assert.equal(shots > 0, fires, `${weapon}, seed ${seed}: ${shots} shots`);
    }
  }
});

test('two enemies in sight that come nearer in turns: the bot stays with one and fires', () => {
  // 1,600 units is the limit of an urgent run (senses.js FAR_FIGHT). Here there is none.
  for (const away of [500, 1600]) for (let seed = 1; seed <= 8; seed++) {
    const brain = openFloor(seed);
    let view = { yaw: 0, pitch: 0 };
    let first = null;
    for (let tick = 1; tick <= 200; tick++) {
      const turn = Math.floor(tick / 15) % 2 ? 4 : -4;
      brain.frame(frameAt(tick, [player(1, 'CT', [0, 0, 36], { own: true, ...view }), player(8, 'T', [away + turn, 40, 36]), player(9, 'T', [away - turn, -40, 36])]));
      const cmd = brain.think(1);
      // The view holds still until the bot has a target: at rest it can turn away before.
      if (brain.bots.get(1).s.target) view = { yaw: cmd.yaw, pitch: cmd.pitch };
      if (cmd.attack) first ??= tick;
    }
    assert.ok(first !== null && first < 120, `${away} units, seed ${seed}: the first shot at tick ${first}`);
  }
});

// The commands of a CT at rest that hears shots behind it, and its state at the end. `shots`: [tick, id, place] each,
// with 'step' as a fourth for one step of a run.
const listens = (seed, shots, ticks = 160) => {
  const brain = openFloor(seed);
  const commands = [];
  let view = { yaw: 0, pitch: 0 };
  for (let tick = 1; tick <= ticks; tick++) {
    const now = shots.filter(([at]) => at === tick);
    // Out of the frame of its shot each T is over the picture: the bot sees nobody.
    const ts = [8, 9].map((id) => {
      const [, , place, kind] = now.find(([, by]) => by === id) ?? [0, id, [0, 0, 6000]];
      return player(id, 'T', place, kind === 'step' ? { velocity: [250, 0, 0] } : {});
    });
    const events = now.filter(([, , , kind]) => kind !== 'step').map(([, id]) => ({ type: 'shot', player: id, weapon: 'ak47' }));
    brain.frame(frameAt(tick, [player(1, 'CT', [0, 0, 36], { own: true, ...view }), ...ts], { events }));
    const cmd = brain.think(1);
    view = { yaw: cmd.yaw, pitch: cmd.pitch };
    commands.push([cmd.yaw.toFixed(3), cmd.pitch.toFixed(3), cmd.forward, cmd.side, cmd.weapon ?? null]);
  }
  return { commands, s: brain.bots.get(1).s };
};

test('G6: who made a sound that the bot does not see changes no command', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const shots = (second) => [[5, 8, [-181, 0, 36]], [120, second, [-60, 154, 36]]];
    assert.deepEqual(listens(seed, shots(8)).commands, listens(seed, shots(9)).commands, `seed ${seed}`);
  }
});

test('a shot far away that the bot lets pass gives no answer without a reaction to a new one near', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const { s } = listens(seed, [[5, 8, [-1600, 0, 36]], [100, 9, [-200, 0, 36]]], 101);
    assert.ok(s.noise.attends && s.noise.distance < 300, `seed ${seed}: it hears the shot near it`);
    assert.ok(s.noise.reactAt >= 1 + 0.28 * 0.7 && s.alarm.reactAt >= 1 + 0.28 * 0.7, `seed ${seed}: a new reaction`);
    // Another side: the sound that went past holds no attention.
    const aside = listens(seed, [[5, 8, [-1400, 0, 36]], [20, 9, [0, -1150, 36]]], 21).s;
    assert.ok(aside.noise.attends && Math.abs(aside.noise.distance - 1150) < 5, `seed ${seed}: the shot that counts`);
  }
});

test('a step that the bot lets pass hides no shot of another enemy on the same side', () => {
  let passed = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const at = [-1000, 0, 36];
    const step = listens(seed, [[5, 8, at, 'step']], 6).s.noise;
    if (!step || step.attends) continue;
    passed++;
    const { s } = listens(seed, [[5, 8, at, 'step'], [10, 9, [-900, 40, 36]]], 11);
    assert.ok(s.noise.attends && s.noise.kind === 'shot', `seed ${seed}: the shot holds the attention`);
    assert.ok(s.noise.reactAt >= 0.1 + 0.28 * 0.7, `seed ${seed}: after its own reaction`);
  }
  assert.ok(passed >= 3, `${passed} seeds let the step pass`);
});

test('a shot on the other side, too far for the runner of the first one, gets its own reaction', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const { s } = listens(seed, [[5, 8, [-20, 130, 36]], [50, 9, [-20, -90, 36]]], 51);
    if (s.noise.heardAt < 0.5) continue;
    assert.ok(s.noise.reactAt >= 0.5 + 0.28 * 0.7, `seed ${seed}: the reaction ends at ${s.noise.reactAt}`);
  }
});

test('a sound from another floor drops the view of the sound before', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const { s } = listens(seed, [[5, 8, [-700, 0, 36]], [100, 9, [-380, 120, 236]]], 101);
    assert.ok(s.noise.distance < 500, `seed ${seed}: it hears the second shot`);
    const first = listens(seed, [[5, 8, [-700, 0, 36]]], 101).s.noise.view;
    if (first) assert.notEqual(s.noise.view?.yaw, first.yaw, `seed ${seed}: the view of the first`);
  }
});
