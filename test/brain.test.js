import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBrain } from '../src/brain.js';
import { refills } from '../src/fight.js';
import { JUMP, WALK, canReach, distancesFrom, distancesTo, navOf, nearestNode, noWayBack, reaches, wayBack, waysTo } from '../src/nav.js';
import { checkCommand, checkFrame, checkMap } from '../src/contract.js';
import { turn } from '../src/geometry.js';
import { WALL_X, flatMap, flatPorts, frameAt, player, run, twoFloors } from './support/flat-host.js';

/** The walks up onto a raised part of a flat map become jumps: the graph closes a walk that no player can go. */
function jumpUp({ count, xyz, offsets, to, kinds }) {
  for (let i = 0; i < count; i++) for (let e = offsets[i]; e < offsets[i + 1]; e++) if (kinds[e] === WALK && xyz[to[e] * 3 + 2] - xyz[i * 3 + 2] > 45) kinds[e] = JUMP;
}

const fresh = (seed = 7, wall = {}) => {
  const brain = createBrain({ map: flatMap(), ports: flatPorts(wall), seed });
  brain.join(1);
  return brain;
};
// The bot at the origin looks along x; the enemy stands in the open, 200 units ahead.
const duel = (enemyAt) => () => [player(1, 'T', [0, 0, 36], { own: true }), player(2, 'CT', enemyAt)];

test('the map and the frames of the test host hold the contract', () => {
  assert.deepEqual(checkMap(flatMap()), []);
  assert.deepEqual(checkFrame(frameAt(1, duel([200, 0, 36])())), []);
});

test('every command holds the contract', () => {
  for (const cmd of run(fresh(), 1, 300, duel([200, 60, 36]))) assert.deepEqual(checkCommand(cmd), []);
});

test('the same frames and the same seed give the same commands', () => {
  const a = run(fresh(3), 1, 400, duel([200, 60, 36]));
  const b = run(fresh(3), 1, 400, duel([200, 60, 36]));
  assert.deepEqual(a, b);
  const other = run(fresh(4), 1, 400, duel([200, 60, 36]));
  assert.notDeepEqual(a, other, 'another seed plays another hand');
});

test('a bot fires at an enemy before its crosshair, after its reaction time and not before', () => {
  const commands = run(fresh(), 1, 300, duel([200, 0, 36]));
  const first = commands.findIndex((c) => c.attack);
  assert.ok(first >= 0, 'it fires');
  // The default reaction is 0.28 s, drawn 0.8 to 1.25 times: no shot in the first 0.2 s.
  assert.ok(first * 0.01 >= 0.2, `the first shot at ${first * 0.01} s is too early`);
  assert.ok(Math.abs(turn(commands[first].yaw)) < 6, 'the view is on the enemy at the first shot');
});

test('a bot turns to an enemy that runs up at its side, and fires', () => {
  // 80 degrees to the left, out of the view field of 70: the steps turn the head.
  const runner = () => {
    const e = player(2, 'CT', [35, 200, 36]);
    e.velocity = [0, -250, 0];
    return [player(1, 'T', [0, 0, 36], { own: true }), e];
  };
  const commands = run(fresh(), 1, 300, runner);
  const first = commands.findIndex((c) => c.attack);
  assert.ok(first >= 0, 'it fires');
  assert.ok(Math.abs(turn(commands[first].yaw - 80)) < 8, `the view came round to the enemy (yaw ${commands[first].yaw.toFixed(0)})`);
});

test('a bot does not fire at a teammate', () => {
  const commands = run(fresh(), 1, 300, () => [player(1, 'T', [0, 0, 36], { own: true }), player(2, 'T', [200, 0, 36])]);
  assert.ok(commands.every((c) => !c.attack));
});

test('G6: an enemy that a bot cannot see or hear changes no command', () => {
  // Behind the wall, standing: no line of sight, no sound. Two places there give the same play.
  const behind = (y) => () => [player(1, 'T', [0, 0, 36], { own: true }), player(2, 'CT', [WALL_X + 200, y, 36])];
  const a = run(fresh(5), 1, 600, behind(-80));
  const b = run(fresh(5), 1, 600, behind(120));
  assert.deepEqual(a, b);
  assert.ok(a.every((c) => !c.attack), 'and it never fires through the wall');
});

test('G6: a slow enemy behind the wall is not heard; a running one turns the head', () => {
  const moving = (speed) => (tick) => {
    const e = player(2, 'CT', [WALL_X + 150, -150 + tick * speed * 0.01, 36]);
    e.velocity = [0, speed, 0];
    return [player(1, 'T', [0, 0, 36], { own: true, yaw: 180 }), e];
  };
  // A long wall: the enemy stays behind it all the way.
  const long = { half: 5000 };
  const still = run(fresh(9, long), 1, 300, () => [player(1, 'T', [0, 0, 36], { own: true, yaw: 180 }), player(2, 'CT', [WALL_X + 150, 0, 36])]);
  const walk = run(fresh(9, long), 1, 300, moving(120));
  assert.deepEqual(walk, still, 'a walk makes no sound');
  const ran = run(fresh(9, long), 1, 300, moving(250));
  // The bot looked away from the wall; the steps bring its view round toward them.
  const last = ran[ran.length - 1];
  assert.ok(Math.abs(turn(last.yaw)) < 60, `the view turned to the steps (yaw ${last.yaw.toFixed(0)})`);
  assert.ok(ran.every((c) => !c.attack), 'heard is not seen: no shot');
});

test('a dead bot and an unknown bot get an idle command', () => {
  const brain = fresh();
  const dead = player(1, 'T', [0, 0, 36], { own: true });
  dead.alive = false;
  brain.frame(frameAt(1, [dead, player(2, 'CT', [200, 0, 36])]));
  assert.deepEqual(checkCommand(brain.think(1)), []);
  assert.equal(brain.think(1).attack, false);
  assert.deepEqual(checkCommand(brain.think(99)), []);
});

test('a bot that hangs at the foot of a ladder on its way down jumps off, also when its point lies higher', () => {
  // A ladder out of a pit. The bot hangs a step over the pit's floor; its way goes to the floor above the foot
  // and under the ladder's middle, so the climb sends it down and it comes no lower.
  const sites = [{ mins: [-350, 150, 0], maxs: [-250, 250, 72] }];
  const map = { ...flatMap({ sites }), ladders: [{ mins: [-204, -16, -40], maxs: [-200, 16, 400], normal: [1, 0, 0] }] };
  const brain = createBrain({ map, ports: flatPorts({ half: 5000 }), seed: 7 });
  brain.join(1);
  const hang = () => [player(1, 'T', [-183, 0, 0], { own: true, onLadder: true, onGround: false }), player(2, 'CT', [600, 0, 36])];
  const commands = run(brain, 1, 120, hang);
  assert.ok(!commands.slice(0, 40).some((c) => c.jump), 'not at once: first it tries the ladder');
  assert.ok(commands.some((c) => c.jump), 'after a moment it jumps off');
});

test('a bot at the top of a ladder beside its floor keeps its face to the ladder, then steps off sideways', () => {
  // The ladder hangs on a wall that faces +x; the bot's way goes on to the open side of the face (+x) and to +y.
  const sites = [{ mins: [-150, 150, 0], maxs: [-50, 250, 72] }];
  const map = { ...flatMap({ sites }), ladders: [{ mins: [-204, -16, -400], maxs: [-200, 16, 80], normal: [1, 0, 0] }] };
  const hang = (z) => () => [player(1, 'T', [-183, 0, z], { own: true, onLadder: true, onGround: false }), player(2, 'CT', [600, 0, 36])];
  const play = (z) => {
    const brain = createBrain({ map, ports: flatPorts({ half: 5000 }), seed: 7 });
    brain.join(1);
    return run(brain, 1, 60, hang(z)).slice(20);
  };
  // Under the floor's height (a floor's origin is at 36): it climbs on. A view turned to the floor would send it down.
  for (const c of play(20)) {
    assert.ok(Math.abs(turn(c.yaw - 180)) < 1, `the view stays on the ladder (yaw ${c.yaw.toFixed(0)})`);
    assert.ok(c.forward > 0.9 && c.pitch < 0 && !c.side && !c.jump, 'it climbs');
  }
  // Its feet over the floor: it steps to the floor's side with no climb. Facing -x, +y is to its right.
  for (const c of play(40)) {
    assert.ok(Math.abs(turn(c.yaw - 180)) < 1, 'the view stays on the ladder');
    assert.ok(c.forward === 0 && c.side === 1 && !c.jump, 'it steps off to the right');
  }
});

test('a bot at the top of a ladder with its floor straight behind it jumps off the ladder', () => {
  // A site as narrow as one row of floors, in line with the ladder.
  const sites = [{ mins: [150, -10, 0], maxs: [250, 10, 72] }];
  const map = { ...flatMap({ sites }), ladders: [{ mins: [-204, -16, -400], maxs: [-200, 16, 80], normal: [1, 0, 0] }] };
  const brain = createBrain({ map, ports: flatPorts({ half: 5000 }), seed: 7 });
  brain.join(1);
  const commands = run(brain, 1, 60, () => [player(1, 'T', [-183, 0, 40], { own: true, onLadder: true, onGround: false }), player(2, 'CT', [600, 0, 36])]);
  assert.ok(commands.slice(20).every((c) => c.jump && c.forward === 0), 'the jump takes it off the face');
});

/**
 * The flat map with its ways chosen again: `kind(a, b)` gives the kind of the way from floor a to floor b (each
 * [x, y]), or null for no way.
 */
function rewired(kind, options) {
  const map = flatMap(options);
  const { count, xyz, offsets, to } = map.nav;
  const at = (n) => [xyz[n * 3], xyz[n * 3 + 1]];
  const edges = [];
  for (let n = 0; n < count; n++) edges.push([...to.subarray(offsets[n], offsets[n + 1])].map((k) => [k, kind(at(n), at(k))]).filter((e) => e[1] !== null));
  const next = new Int32Array(count + 1);
  for (let n = 0; n < count; n++) next[n + 1] = next[n] + edges[n].length;
  return { ...map, nav: { count, xyz, offsets: next, to: new Int32Array(edges.flat().map((e) => e[0])), kinds: new Uint8Array(edges.flat().map((e) => e[1])) } };
}

/** The flat map with the floors that `lone(x, y)` picks cut off: no way leaves them and none comes to them. */
const withIsland = (lone, options) => rewired((a, b) => (lone(...a) || lone(...b) ? null : 0), options);

test('a bot on an island of the graph starts its way from the joined floor that it stands at', () => {
  // The floor nearest to the bot (32, 0) is of the island; the joined floor (64, 0) is within a step of it.
  const sites = [{ mins: [-350, -50, 0], maxs: [-250, 50, 72] }];
  const map = withIsland((x, y) => Math.abs(x) <= 32 && Math.abs(y) <= 96, { sites });
  const brain = createBrain({ map, ports: flatPorts({ half: 5000 }), seed: 7 });
  brain.join(1);
  run(brain, 1, 30, () => [player(1, 'T', [45, 0, 36], { own: true }), player(2, 'CT', [600, 0, 36])]);
  const d = brain.debug(1);
  assert.equal(d.escape, null, 'it is off the island');
  assert.deepEqual(d.path?.[0], [64, 0, 36], 'its way starts at the joined floor');
});

test('a bot on an island of the graph leaves it toward a floor that a straight walk reaches, not one behind a wall', () => {
  // The wall is the plane x = 320. The joined floor (352, 0) is the nearest and lies behind it; (256, 0) is open.
  const sites = [{ mins: [-350, -50, 0], maxs: [-250, 50, 72] }];
  const map = withIsland((x, y) => (x === 288 || x === 320) && Math.abs(y) <= 64, { sites });
  const brain = createBrain({ map, ports: flatPorts(), seed: 7 });
  brain.join(1);
  run(brain, 1, 30, () => [player(1, 'T', [310, 0, 36], { own: true }), player(2, 'CT', [-600, 0, 36])]);
  assert.deepEqual(brain.debug(1).escape, [256, 0, 36]);
});

test('the floors with a way to a point, from one search, are those that each reach it by its own search', () => {
  // The ways across x = 0 go east only (a drop): the west reaches the east, the east never the west. An island at
  // the far east has no way in and none out.
  const map = rewired((a, b) => (a[0] >= 320 || b[0] >= 320 ? (a[0] >= 320 && b[0] >= 320 ? 0 : null) : a[0] >= 0 && b[0] < 0 ? null : 0));
  const { nav } = map;
  const at = (x, y) => Array.from({ length: nav.count }, (_, n) => n).find((n) => nav.xyz[n * 3] === x && nav.xyz[n * 3 + 1] === y);
  for (const to of [at(-128, 0), at(128, 0), at(352, 0)]) {
    const bits = waysTo(nav, to);
    let joined = 0;
    for (let n = 0; n < nav.count; n++) {
      const bit = Boolean(bits[n >> 3] & (1 << (n & 7)));
      assert.equal(bit, canReach(nav, n, to), `floor ${n} to ${to}`);
      if (bit) joined++;
    }
    assert.ok(joined > 1 && joined < nav.count, 'some floors have a way, some have none');
  }
});

test('a bot on an island finds a floor further off that a straight walk reaches, when the nearest ones lie behind a wall', () => {
  // Everything east of the wall (x = 320, y from -200 to 200) is an island. The 32 nearest joined floors lie behind
  // the wall; a straight walk passes the wall's end to a floor further off.
  const sites = [{ mins: [-350, -50, 0], maxs: [-250, 50, 72] }];
  const map = withIsland((x) => x >= 320, { sites, size: 56 });
  const ports = flatPorts();
  const brain = createBrain({ map, ports, seed: 7 });
  brain.join(1);
  run(brain, 1, 30, () => [player(1, 'T', [360, 0, 36], { own: true }), player(2, 'CT', [-600, 0, 36])]);
  const out = brain.debug(1).escape;
  assert.ok(out && out[0] < 320 && Math.abs(out[1]) > 300, `past the wall's end (${out})`);
  assert.equal(ports.traceHull([360, 0, 36], out, false), 1, 'a straight walk reaches it');
});

test('a bot on an island with no way out from its place walks inside the island to the floor that has one', () => {
  // The wall is 1400 long, and the island is a strip of two floors along its east side: no joined floor within
  // reach of the bot has a straight walk to it. The strip's floors near the wall's end have one.
  const sites = [{ mins: [-350, -50, 0], maxs: [-250, 50, 72] }];
  const part = (x) => (x <= 288 ? 'joined' : x === 352 || x === 384 ? 'strip' : null);
  const map = rewired((a, b) => (part(a[0]) && part(a[0]) === part(b[0]) ? 0 : null), { sites, size: 56 });
  const brain = createBrain({ map, ports: flatPorts({ half: 700 }), seed: 7 });
  brain.join(1);
  run(brain, 1, 30, () => [player(1, 'T', [360, 0, 36], { own: true }), player(2, 'CT', [-600, 0, 36])]);
  const d = brain.debug(1);
  assert.equal(d.escape, null, 'no straight walk from here');
  const end = d.path?.at(-1);
  assert.ok(end && end[0] >= 352 && Math.abs(end[1]) >= 500, `its way leads along the wall, inside the island (${end})`);
  // At that floor the straight walk off the island starts.
  run(brain, 1, 30, () => [player(1, 'T', end, { own: true }), player(2, 'CT', [-600, 0, 36])]);
  const out = brain.debug(1).escape;
  assert.ok(out && out[0] < 320, `a floor of the joined part (${out})`);
});

test('a bot that gives up at a ladder that it cannot take finds a way without that ladder', () => {
  // Two halves of the map, the east one 100 units higher. A ladder joins them at y = 0, a walk far to the north.
  const LADDER = 3;
  const cross = (a, b) => a[0] < 0 !== b[0] < 0;
  const map = rewired((a, b) => (!cross(a, b) ? 0 : a[1] === 0 && b[1] === 0 ? LADDER : Math.min(a[1], b[1]) >= 288 ? 0 : null), { sites: [{ mins: [200, -50, 100], maxs: [300, 50, 172] }] });
  for (let n = 0; n < map.nav.count; n++) if (map.nav.xyz[n * 3] >= 0) map.nav.xyz[n * 3 + 2] = 136;
  jumpUp(map.nav);
  map.ladders = [{ mins: [-20, -16, -400], maxs: [-16, 16, 150], normal: [-1, 0, 0] }];
  const brain = createBrain({ map, ports: flatPorts({ half: 5000 }), seed: 7 });
  brain.join(1);
  // The frames hold the bot at the ladder's foot: it does not get up the ladder.
  const stand = () => [player(1, 'T', [-32, 0, 36], { own: true }), player(2, 'CT', [600, 0, 36])];
  const overLadder = () => (brain.debug(1).path ?? []).some((p, i, path) => i > 0 && p[0] === 0 && p[1] === 0 && path[i - 1][0] === -32 && path[i - 1][1] === 0);
  const players = (tick) => {
    if (tick === 200) assert.ok(overLadder(), 'first its way goes up the ladder');
    return stand();
  };
  run(brain, 1, 700, players);
  assert.ok(brain.debug(1).path?.length > 0 && !overLadder(), 'after it gave up, its way leaves the ladder out');
});

test('a bot that waits at its place jumps now and then, by the count of its profile, and never with an enemy near', () => {
  // A CT holds a post of the site; its player jumped 12 times a minute. The long wall (x = 320) hides the enemy.
  const map = () => flatMap({ sites: [{ mins: [450, 350, 0], maxs: [550, 450, 72] }], size: 56, spawns: [-800, 600] });
  const wait = (seed, enemyAt, phase = 'live', jumpRate = 12) => {
    const brain = createBrain({ map: map(), ports: flatPorts({ half: 5000 }), seed });
    brain.join(1, { profile: { jumpRate } });
    brain.frame(frameAt(1, [player(1, 'CT', [600, 0, 36], { own: true }), player(2, 'T', [-800, 0, 36])]));
    brain.think(1);
    const { point: post, watch } = brain.teams.CT.plan.posts.get(1);
    const enemy = enemyAt(post, watch);
    // The bot stands on the floor of its post that it wants to stand on (it steps between them, tactics.js restless).
    return run(brain, 1, 3000, () => [player(1, 'CT', brain.debug(1).point ?? post, { own: true }), player(2, 'T', enemy)], () => ({ phase }));
  };
  // On the other side of the wall from the post.
  const hidden = (post) => [post[0] < WALL_X ? WALL_X + 300 : WALL_X - 300, post[1], 36];
  let jumps = 0;
  for (const seed of [1, 2, 3, 4]) jumps += wait(seed, hidden).filter((c) => c.jump).length;
  // 30 s at 12 a minute are 6 jumps of each bot, by chance: no burst of jumps to catch up with the count.
  assert.ok(jumps > 4 && jumps < 60, `it jumps at about its rate (${jumps} jumps of four bots in 30 s each)`);
  assert.ok(wait(1, hidden, 'live', 0).every((c) => !c.jump), 'a player that never jumped does not');
  assert.ok(wait(1, hidden, 'freeze').every((c) => !c.jump), 'not in the freeze time');
  // An enemy on its own side of the wall, a quarter of the way to the place that it watches: a fight, no jump of a habit.
  const fought = wait(1, (post, watch) => [post[0] + (watch[0] - post[0]) / 4, post[1] + (watch[1] - post[1]) / 4, 36]);
  assert.ok(fought.some((c) => c.attack) && fought.every((c) => !c.jump), 'not with an enemy in sight');
});

test('a bot taps the duck on its wait and on its run at the rate of its profile, one tick each, and never with an enemy near', () => {
  const map = () => flatMap({ sites: [{ mins: [450, 350, 0], maxs: [550, 450, 72] }], size: 56, spawns: [-800, 600] });
  const wait = (seed, enemyAt, phase = 'live', duckTaps = 12, ports = { half: 5000 }) => {
    const brain = createBrain({ map: map(), ports: flatPorts(ports), seed });
    // No ducked fight (fight.js startFight draws one by `duckInFight`): a duck key here is a tap.
    brain.join(1, { profile: { duckTaps, jumpRate: 0, duckInFight: 0 } });
    brain.frame(frameAt(1, [player(1, 'CT', [600, 0, 36], { own: true }), player(2, 'T', [-800, 0, 36])]));
    brain.think(1);
    const { point: post, watch } = brain.teams.CT.plan.posts.get(1);
    const enemy = enemyAt(post, watch);
    return run(brain, 1, 3000, () => [player(1, 'CT', brain.debug(1).point ?? post, { own: true }), player(2, 'T', enemy)], () => ({ phase }));
  };
  const hidden = (post) => [post[0] < WALL_X ? WALL_X + 300 : WALL_X - 300, post[1], 36];
  let taps = 0;
  for (const seed of [1, 2, 3, 4]) {
    const commands = wait(seed, hidden);
    taps += commands.filter((c) => c.duck).length;
    // The key is down for one tick, and the next tap of a roll waits for the fall of this one.
    assert.ok(commands.every((c, i) => !c.duck || commands.slice(i + 1, i + 25).every((d) => !d.duck)), 'no held duck, and no tap in the air');
  }
  // 30 s at 12 a minute are 6 taps of each bot.
  assert.ok(taps > 8 && taps < 60, `it taps at about its rate (${taps} taps of four bots in 30 s each)`);
  assert.ok(wait(1, hidden, 'live', 0).every((c) => !c.duck), 'a player that never tapped does not');
  assert.ok(wait(1, hidden, 'freeze').every((c) => !c.duck), 'not in the freeze time');
  const fought = wait(1, (post, watch) => [post[0] + (watch[0] - post[0]) / 4, post[1] + (watch[1] - post[1]) / 4, 36]);
  assert.ok(fought.some((c) => c.attack) && fought.every((c) => !c.duck), 'not with an enemy in sight');
});

test('at a frame step of 0.02 s a bot sees an enemy and fires after its reaction time', () => {
  const commands = run(fresh(), 1, 150, duel([200, 0, 36]), () => ({ dt: 0.02 }));
  const first = commands.findIndex((c) => c.attack);
  assert.ok(first >= 0, 'it fires');
  assert.ok((first + 1) * 0.02 >= 0.2, `the first shot at ${(first + 1) * 0.02} s is too early`);
  assert.ok(Math.abs(turn(commands[first].yaw)) < 6, 'the view is on the enemy at the first shot');
});

test('a smoke cloud between a bot and an enemy hides the enemy; a cloud beside the line does not', () => {
  const smoked = (origin) => run(fresh(), 1, 300, duel([300, 0, 36]), () => ({ smokes: [{ origin, radius: 115 }] }));
  assert.ok(smoked([150, 0, 46]).every((c) => !c.attack), 'no shot through the cloud');
  assert.ok(smoked([150, 300, 46]).some((c) => c.attack), 'a shot past the cloud');
});

test('two brains on one level play as each brain alone, side by side and one after the other', () => {
  const sites = [{ mins: [-500, -50, 0], maxs: [-400, 50, 72] }];
  const brainOn = (map, seed) => {
    const brain = createBrain({ map, ports: flatPorts(), seed });
    brain.join(1);
    return brain;
  };
  const players = (at) => () => [player(1, 'T', at, { own: true }), player(2, 'CT', [WALL_X + 200, 0, 36])];
  const alone = (seed, at) => run(brainOn(flatMap({ sites }), seed), 1, 400, players(at));
  const a = alone(3, [300, -200, 36]);
  const b = alone(4, [100, 250, 36]);
  // Side by side: the two brains take their ticks in turn on one map (one graph, nav.js navOf).
  const map = flatMap({ sites });
  const [ba, bb] = [brainOn(map, 3), brainOn(map, 4)];
  const [ca, cb] = [[], []];
  const view = { a: null, b: null };
  for (let tick = 1; tick <= 400; tick++) {
    for (const [brain, at, out, k] of [[ba, [300, -200, 36], ca, 'a'], [bb, [100, 250, 36], cb, 'b']]) {
      const list = players(at)();
      if (view[k]) [list[0].yaw, list[0].pitch] = [view[k].yaw, view[k].pitch];
      brain.frame(frameAt(tick, list));
      const cmd = brain.think(1);
      view[k] = cmd;
      out.push(cmd);
    }
  }
  assert.deepEqual(ca, a);
  assert.deepEqual(cb, b);
  // One after the other: a later brain on a level that another brain used.
  const used = flatMap({ sites });
  run(brainOn(used, 3), 1, 400, players([300, -200, 36]));
  assert.deepEqual(run(brainOn(used, 4), 1, 400, players([100, 250, 36])), b);
});

test('a bot fetches the dropped C4 while a teammate that the brain does not drive is nearer to it', () => {
  const fetchers = (person) => {
    const brain = createBrain({ map: flatMap({ size: 60, sites: [{ mins: [500, -50, 0], maxs: [600, 50, 72] }] }), ports: flatPorts({ half: 0 }), seed: 3 });
    brain.join(1);
    brain.join(2);
    const goals = new Set();
    const bomb = { state: 'dropped', carrier: null, origin: [0, 0, 0], explodeAt: null, defuser: null, arming: null };
    for (let tick = 1; tick <= 300; tick++) {
      const list = [player(1, 'T', [-300, 0, 36], { own: true }), player(2, 'T', [-300, 64, 36], { own: true }), player(9, 'CT', [800, 800, 36])];
      // A person 90 units from the bomb, who does not take it.
      if (person) list.push(player(3, 'T', [-80, 40, 36]));
      brain.frame(frameAt(tick, list, { bomb, events: tick === 1 ? [{ type: 'dropped', at: [0, 0, 0] }] : [] }));
      for (const id of [1, 2]) {
        brain.think(id);
        if (brain.debug(id).goal === 'fetch') goals.add(id);
      }
    }
    return [...goals];
  };
  assert.deepEqual(fetchers(false), [1]);
  assert.deepEqual(fetchers(true), [1]);
});

test('the exit of an island is the same for a bot alone and for a bot after others on the level, and a straight walk reaches it', () => {
  // The island of the test before. Bots A and B have the same nearest floor; B's own straight walk to A's exit meets
  // the wall, and the graph of a level (nav.js navOf) is shared by every brain on it.
  const sites = [{ mins: [-350, -50, 0], maxs: [-250, 50, 72] }];
  const mapOf = () => withIsland((x) => x >= 320, { sites, size: 56 });
  const [A, B] = [[366, -14, 36], [338, 10, 36]];
  const ports = flatPorts();
  const play = (brain, id, at) => ({ commands: run(brain, id, 30, () => [player(id, 'T', at, { own: true }), player(9, 'CT', [-600, 0, 36])]), escape: brain.debug(id).escape });
  const brainOf = (map, ...ids) => {
    const brain = createBrain({ map, ports, seed: 7 });
    for (const id of ids) brain.join(id);
    return brain;
  };
  const alone = play(brainOf(mapOf(), 2), 2, B);
  const map = mapOf();
  const first = play(brainOf(map, 1), 1, A);
  assert.deepEqual(play(brainOf(map, 2), 2, B), alone, 'a later brain on the level');
  const one = brainOf(mapOf(), 1, 2);
  play(one, 1, A);
  assert.deepEqual(play(one, 2, B), alone, 'a later bot of one brain');
  for (const [at, { escape }] of [[A, first], [B, alone]]) assert.equal(ports.traceHull(at, escape, false), 1, `a straight walk from ${at} to ${escape}`);
});

test('G6: a hit whose shot the bot did not hear tells the side, not the place; a grenade tells not even the side', () => {
  // The shooter stands behind a long wall, silent and out of earshot of a silencer (500 units), and hits the bot.
  const hit = (at, weapon) => run(fresh(5, { half: 5000 }), 1, 150, (tick) => {
    const me = player(1, 'T', [0, 0, 36], { own: true, yaw: 180 });
    if (tick >= 21) me.own.hurt = { at: 0.21, by: 2 };
    return [me, player(2, 'CT', at)];
  }, (tick) => {
    if (tick === 20 && weapon !== 'hegrenade') return { events: [{ type: 'shot', player: 2, weapon, silenced: true }] };
    return tick === 21 ? { events: [{ type: 'hurt', player: 1, by: 2, weapon }] } : {};
  });
  // One bearing, two distances: the same play.
  const near = hit([WALL_X + 400, -300, 36], 'm4a1');
  assert.deepEqual(hit([2 * (WALL_X + 400), -600, 36], 'm4a1'), near);
  assert.ok(near.slice(30).some((c) => Math.abs(turn(c.yaw - 180)) > 30), 'the eyes go to the side of the hit');
  // An HE grenade: two places of the thrower, the same play.
  assert.deepEqual(hit([WALL_X + 400, -300, 36], 'hegrenade'), hit([WALL_X + 400, 300, 36], 'hegrenade'));
});

test('G6: a runner heard behind a wall is placed at each step with a new error, and not tracked between steps', () => {
  const brain = fresh(9, { half: 5000 });
  const at = (tick) => [WALL_X + 300, -400 + tick * 2.5, 36];
  const heard = [];
  run(brain, 1, 200, (tick) => {
    const e = player(2, 'CT', at(tick));
    e.velocity = [0, 250, 0];
    const n = brain.bots.get(1).s.noise;
    if (n && tick > 20) heard.push({ point: n.point, off: [n.point[0] - at(tick - 1)[0], n.point[1] - at(tick - 1)[1]] });
    return [player(1, 'T', [0, 0, 36], { own: true, yaw: 180 }), e];
  });
  const places = new Set(heard.map((h) => h.point.join()));
  // A step each 0.3 s: about 6 places in 1.8 s, each with its own error against the true place.
  assert.ok(places.size >= 4 && places.size <= 8, `${places.size} places`);
  const offs = new Set(heard.map((h) => h.off.map(Math.round).join()));
  assert.ok(offs.size > places.size, 'the place stays while the runner moves on');
});

test('smoke hides by the length of the line inside the cloud: an enemy at its near edge is seen, one deep in it is not', () => {
  const play = (smokes) => run(fresh(), 1, 300, duel([300, 0, 36]), () => ({ smokes }));
  const clear = play([]);
  // A cloud of radius 115 hides behind 80.5 units of smoke on the line. The enemy 35 units inside its near edge, and
  // the bot 35 units inside the edge of a cloud behind it: 35 units of smoke, so the same play as with none.
  assert.deepEqual(play([{ origin: [380, 0, 46], radius: 115 }]), clear);
  assert.deepEqual(play([{ origin: [-80, 0, 50], radius: 115 }]), clear);
  // The enemy 35 units inside the far edge: the line crosses most of the cloud.
  assert.ok(play([{ origin: [220, 0, 46], radius: 115 }]).every((c) => !c.attack));
});

test('one command of a bot makes one path search at most: a second one waits a tick', () => {
  // A runner heard behind a wall, a site to walk to: the noise, the contact and the way each ask for a search.
  let most = 0;
  let searches = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const brain = createBrain({ map: flatMap({ size: 40, sites: [{ mins: [-500, -50, 0], maxs: [-400, 50, 72] }], wall: 200 }), ports: flatPorts(), seed });
    brain.join(1);
    let yaw = 0;
    for (let tick = 1; tick <= 400; tick++) {
      const e = player(2, 'CT', [WALL_X + 150, -150 + tick * 1.5, 36]);
      e.velocity = [0, 250, 0];
      brain.frame(frameAt(tick, [player(1, 'T', [100, 0, 36], { own: true, yaw }), e]));
      const gen = brain.nav.search?.gen ?? 0;
      yaw = brain.think(1).yaw;
      most = Math.max(most, brain.nav.search.gen - gen);
      searches += brain.nav.search.gen - gen;
    }
  }
  assert.equal(most, 1);
  assert.ok(searches > 50, `the searches still happen (${searches})`);
});

test('each team makes one search a tick, and each bot has its way a few ticks later', () => {
  // Ten bots with a plan of the round, all far from their goals: at the round's start each asks in the same tick.
  const brain = createBrain({ map: flatMap({ size: 40, sites: [{ mins: [-500, -50, 0], maxs: [-400, 50, 72] }] }), ports: flatPorts({ half: 0 }), seed: 3 });
  const players = Array.from({ length: 10 }, (_, k) => player(k + 1, k < 5 ? 'T' : 'CT', [k < 5 ? 400 : 560, -500 + 40 * k, 36], { own: true }));
  for (const p of players) brain.join(p.id);
  const per = [];
  for (let tick = 1; tick <= 20; tick++) {
    brain.frame(frameAt(tick, players));
    const gen = brain.nav.search?.gen ?? 0;
    for (const p of players) brain.think(p.id);
    per.push((brain.nav.search?.gen ?? 0) - gen);
  }
  assert.ok(Math.max(...per) <= 2, per.join());
  const ways = players.filter((p) => brain.debug(p.id).path).length;
  assert.ok(ways >= 5 && per.reduce((a, b) => a + b, 0) >= ways, `${ways} ways, searches a tick: ${per.join()}`);
});

// A T with the bomb walks east to the site; the frames hold it where it stands, as a body in its way does. The
// long wall hides the enemy.
const SITE = { mins: [200, -50, 0], maxs: [300, 50, 72] };
const CARRIED = { state: 'carried', carrier: 1, origin: null, explodeAt: null, defuser: null, arming: null };
const held = (at, mates = [], ticks = 110, seed = 7, each = null) => {
  const brain = createBrain({ map: flatMap({ sites: [SITE] }), ports: flatPorts(), seed });
  brain.join(1);
  const players = (tick) => {
    each?.(tick, brain);
    return [player(1, 'T', at, { own: true }), ...mates.map((m, i) => player(10 + i, 'T', m)), player(2, 'CT', [600, 0, 36])];
  };
  return { brain, commands: run(brain, 1, ticks, players, () => ({ bomb: CARRIED })) };
};
// The level direction of the keys of a command: [east, north].
const wish = (c) => {
  const yaw = (c.yaw * Math.PI) / 180;
  return [Math.cos(yaw) * c.forward + Math.sin(yaw) * c.side, Math.sin(yaw) * c.forward - Math.cos(yaw) * c.side];
};

test('a teammate at the back of a bot that is held up is no reason to stand: the bot does not wait for it', () => {
  // The teammate stands 32 units behind the bot. The old rule took any teammate within 48 units for the one in the
  // way, and the bot stood for 4 s again and again.
  const { commands } = held([-100, 0, 36], [[-132, 0, 36]], 600);
  assert.ok(commands.slice(40).every((c) => Math.hypot(c.forward, c.side) > 0.9), 'it keeps its feet on the way');
});

test('a bot that a body it does not know holds up steps aside and on, to the side with room, and does not jump', () => {
  // Nobody of its team is near and the level is free ahead: what holds it is a body (no trace sees a player).
  const open = held([-100, 0, 36]);
  assert.ok(open.commands.every((c) => !c.jump), 'no jump onto a head');
  // In the first second (then comes the step back of a jam): straight on for a moment, then to its right and on.
  for (const c of open.commands.slice(40, 100)) assert.ok(wish(c)[0] > 0.5 && wish(c)[1] < -0.5, `to its right and on (${wish(c).map((v) => v.toFixed(2))})`);
  // With a wall at its right hand (the plane x = 320, the bot walks south along it): to the left.
  const wall = { mins: [250, -500, 0], maxs: [310, -400, 72] };
  const brain = createBrain({ map: flatMap({ sites: [wall] }), ports: flatPorts({ half: 5000 }), seed: 7 });
  brain.join(1);
  const commands = run(brain, 1, 110, () => [player(1, 'T', [300, -100, 36], { own: true }), player(2, 'CT', [600, 0, 36])], () => ({ bomb: CARRIED }));
  for (const c of commands.slice(40, 100)) assert.ok(wish(c)[0] < -0.4 && wish(c)[1] < -0.4, `away from the wall and on (${wish(c).map((v) => v.toFixed(2))})`);
});

test('a bot steps aside from a teammate ahead to the side away from it, and asks it for the way', () => {
  // The teammate stands ahead and a little to the right: the step goes to the left.
  const { brain, commands } = held([-100, 0, 36], [[-68, -12, 36]]);
  const [east, north] = wish(commands[45]);
  assert.ok(east > 0.5 && north > 0.5, `to its left and on (${east.toFixed(2)}, ${north.toFixed(2)})`);
  assert.ok(brain.teams.T.way.get(10), 'the teammate hears the call');
});

test('a pit that a drop leads into and nothing leads out of is no place to go to', () => {
  // The floors east of x = 350 lie in a pit: a drop leads in from the west, and no way leads back.
  const DROP = 1;
  const pit = (x) => x > 350;
  const site = { mins: [280, -50, 0], maxs: [420, 50, 72] };
  const map = rewired((a, b) => (pit(a[0]) === pit(b[0]) ? 0 : pit(b[0]) ? DROP : null), { sites: [site] });
  const nav = navOf(map.nav);
  const pits = noWayBack(nav);
  const inPit = (p) => {
    const n = nearestNode(nav, p);
    return Boolean(pits[n >> 3] & (1 << (n & 7)));
  };
  assert.ok(inPit([384, 0, 36]) && inPit([352, -200, 36]), 'the floors of the pit have no way back');
  assert.ok(!inPit([320, 0, 36]) && !inPit([-300, 0, 36]), 'the floors of the level have one');
  assert.equal(reaches(nav, [0, 0, 36], [384, 0, 36]), false, 'from the level, the pit is no place to go to');
  assert.equal(reaches(nav, [0, 0, 36], [320, 0, 36]), true);
  assert.equal(reaches(nav, [384, 0, 36], [352, 32, 36]), true, 'a player in the pit moves about it');
  assert.equal(reaches(nav, [384, 0, 36], [0, 0, 36]), false);
  // The site lies half in the pit: the carrier of each seed takes a floor of the half outside.
  for (let seed = 1; seed <= 12; seed++) {
    const brain = createBrain({ map, ports: flatPorts({ half: 0 }), seed });
    brain.join(1);
    run(brain, 1, 5, () => [player(1, 'T', [-100, 0, 36], { own: true }), player(2, 'CT', [-600, 300, 36])], () => ({ bomb: CARRIED }));
    const point = brain.debug(1).point;
    assert.ok(point && !pit(point[0]), `seed ${seed}: the carrier goes to ${point}`);
  }
});

test('a bot that stays jammed steps back for a moment and comes again; the second jam shuts the step, the third lets the goal go', () => {
  // The frames hold the bot for 6 s, as a body in a doorway or a door in its swing does.
  let first = null;
  const { brain, commands } = held([-96, 0, 36], [], 600, 7, (tick, b) => {
    if (tick === 100) first = b.bots.get(1).s.siteSpot;
  });
  const east = commands.map((c) => wish(c)[0]);
  // Back: the keys go against the walk, for half a second to a second, with no jump.
  const backs = [];
  east.forEach((v, t) => {
    if (v < -0.9 && !(east[t - 1] < -0.9)) backs.push({ from: t, ticks: 0 });
    if (v < -0.9) backs.at(-1).ticks++;
  });
  assert.equal(backs.length, 3, `three steps back in 6 s (${backs.map((b) => b.from)})`);
  assert.ok(backs[0].from > 115 && backs[0].from < 135, `the first after 1.2 s of no way on (tick ${backs[0].from})`);
  for (const b of backs) assert.ok(b.ticks >= 45 && b.ticks <= 105, `a step back of ${b.ticks} ticks`);
  assert.ok(commands.every((c) => !c.jump), 'no jump at a body');
  // After each step back the bot comes again.
  assert.ok(east.slice(backs[0].from + backs[0].ticks, backs[1].from).every((v) => v > 0.5), 'it walks on between two steps back');
  // The step of its way that it stood before is shut: the new way starts round it.
  const way = brain.debug(1).path;
  assert.ok(way && way[1] && way[1][1] !== 0, `the way leaves the straight step out (${way?.[1]})`);
  // The third jam let the goal go: the carrier chose its floor of the site again. The draw can give the same floor.
  assert.ok(first, 'the carrier had a floor of the site');
  assert.notEqual(brain.bots.get(1).s.siteSpot, first);
});

test('a jammed bot steps back to where the level and its team leave room, and stays where there is none', () => {
  // A teammate right behind the bot, in the way of a step back and of a step back to a side: the step goes to a side.
  const queue = held([-96, 0, 36], [[-128, 0, 36]], 200);
  const off = queue.commands.map(wish).filter((w) => w[0] < 0.3);
  assert.ok(off.length > 40, 'it steps out of its way');
  assert.ok(off.every((w) => Math.abs(w[1]) > 0.9), `to a side, not into the teammate behind it (${off[0]?.map((v) => v.toFixed(2))})`);
  // Teammates behind it and at both sides: no room for a step, the bot stays on its way.
  const boxed = held([-96, 0, 36], [[-128, 0, 36], [-128, 32, 36], [-128, -32, 36], [-96, 32, 36], [-96, -32, 36]], 200);
  assert.ok(boxed.commands.map(wish).every((w) => w[0] > 0.3), 'it does not step into its team');
});

test('a bot that stands short of its point tries again after a moment, where the level leaves the walk free', () => {
  // The carrier is held 40 units short of its floor of the site, as by a teammate that stands on it: it stands
  // there after half a second. The old rule let it stand for the rest of the round.
  const stands = (commands) => commands.map((c) => Math.hypot(c.forward, c.side) < 0.1);
  const tries = (still) => still.filter((v, t) => t > 100 && !v && still[t - 1]).length;
  const site = { mins: [240, -16, 0], maxs: [272, 16, 72] };
  const brain = createBrain({ map: flatMap({ sites: [site] }), ports: flatPorts(), seed: 7 });
  brain.join(1);
  const open = stands(run(brain, 1, 1200, () => [player(1, 'T', [216, 0, 36], { own: true }), player(2, 'CT', [600, 0, 36])], () => ({ bomb: CARRIED })));
  assert.deepEqual(brain.debug(1).point, [256, 0, 36]);
  assert.ok(open.slice(80, 300).every(Boolean), 'it stands where it comes no nearer');
  assert.ok(tries(open) >= 2 && tries(open) <= 4, `it walks at its point again every few seconds (${tries(open)} times in 12 s)`);
  // The same with the wall of the level between the bot and its point (x = 320): this is as near as it gets. A
  // teammate beside it keeps the step from the list of the failed ones, so the way stays the same.
  const far = { mins: [336, -16, 0], maxs: [368, 16, 72] };
  const walled = createBrain({ map: flatMap({ sites: [far] }), ports: flatPorts(), seed: 7 });
  walled.join(1);
  const shut = stands(run(walled, 1, 1200, () => [player(1, 'T', [312, 0, 36], { own: true }), player(3, 'T', [300, -44, 36]), player(2, 'CT', [600, 300, 36])], () => ({ bomb: CARRIED })));
  assert.deepEqual(walled.debug(1).point, [352, 0, 36]);
  assert.ok(shut.slice(100).every(Boolean), 'it stands for good at a wall');
});

test('a stuck bot off the graph starts its way at a floor that a straight walk reaches, not at the nearest one', () => {
  // A platform 100 units up over x from 200 to 400, and the bot on the ground under it, where the graph has no
  // floor at its height. The nearest floor of the ground lies east, behind the wall (x = 320); the next one west.
  const map = flatMap({ size: 32, sites: [{ mins: [-250, -330, 0], maxs: [-150, -270, 72] }] });
  for (let n = 0; n < map.nav.count; n++) if (map.nav.xyz[n * 3] >= 200 && map.nav.xyz[n * 3] <= 400) map.nav.xyz[n * 3 + 2] = 136;
  jumpUp(map.nav);
  const brain = createBrain({ map, ports: flatPorts(), seed: 7 });
  brain.join(1);
  const commands = run(brain, 1, 118, () => [player(1, 'T', [316, 0, 36], { own: true }), player(2, 'CT', [600, 300, 36])], () => ({ bomb: CARRIED }));
  // In the first second the bot walks at the nearest floor of the ground, into the wall.
  assert.ok(wish(commands[50])[0] > 0.5, 'first to the east');
  // Stuck for a second: its way starts at the floor in the west.
  const out = brain.debug(1).escape;
  assert.ok(out && out[0] < 200 && out[2] === 36, `a floor of the ground that it can walk to (${out})`);
  assert.ok(wish(commands[115])[0] < -0.5, 'and it walks there');
});

test('a bot that is slow for a moment (a turn) does not step aside as from a body', () => {
  // The frames hold the bot, with the speed of a run but for 5 ticks in 30: no body halts it for a quarter of a
  // second. It does not step aside; held by the level or by its own turn, it jumps as before.
  const brain = createBrain({ map: flatMap({ sites: [SITE] }), ports: flatPorts(), seed: 7 });
  brain.join(1);
  const players = (tick) => [player(1, 'T', [-100, 0, 36], { own: true, velocity: tick % 30 < 5 ? [0, 0, 0] : [200, 0, 0] }), player(2, 'CT', [600, 0, 36])];
  const commands = run(brain, 1, 110, players, () => ({ bomb: CARRIED }));
  for (const c of commands.slice(5)) assert.ok(Math.abs(wish(c)[1]) < 0.2 && wish(c)[0] > 0.9, `straight on (${wish(c).map((v) => v.toFixed(2))})`);
});

test('a bot that is only slow (ducked, at the start of a walk) does not step aside as from a body', () => {
  // The frames move the bot east at 40 units a second, under the 16 units in a quarter of a second of the stuck
  // rule. The level is free ahead, and nothing holds it: it keeps its line.
  const brain = createBrain({ map: flatMap({ sites: [SITE] }), ports: flatPorts(), seed: 7 });
  brain.join(1);
  const players = (tick) => [player(1, 'T', [-100 + tick * 0.4, 0, 36], { own: true, velocity: [40, 0, 0], ducked: true }), player(2, 'CT', [600, 0, 36])];
  const commands = run(brain, 1, 110, players, () => ({ bomb: CARRIED }));
  for (const c of commands.slice(5)) assert.ok(Math.abs(wish(c)[1]) < 0.2 && wish(c)[0] > 0.9, `straight on (${wish(c).map((v) => v.toFixed(2))})`);
});

test('a bot that a standing teammate holds up does not stand and wait: it takes another way at once', () => {
  // The teammate stands 32 units ahead and does not make way (no brain drives it). The old rule let the bot stand
  // 4 s first (owner, 2026-12-10: bots stood after a collision).
  for (const seed of [1, 2, 3, 7]) {
    const { commands } = held([100, 0, 36], [[132, 0, 36]], 1000, seed);
    let run = 0;
    let longest = 0;
    for (const c of commands.slice(50)) {
      run = Math.hypot(c.forward, c.side) < 0.1 ? run + 1 : 0;
      longest = Math.max(longest, run);
    }
    assert.ok(longest < 100, `no stand of a second or more (seed ${seed}: ${longest} ticks)`);
    assert.ok(commands.slice(100, 1000).some((c) => wish(c)[0] < -0.3 || Math.abs(wish(c)[1]) > 0.5), `it goes round (seed ${seed})`);
  }
});

test('a bot at a ladder is not jammed and not at a body: it goes up or down in one place of the level', () => {
  // The frames hold the bot on the level and move it down 2 units a tick, with its feet and the ladder both
  // counted, as the game counts a player at the top of a ladder. No step back, and no step aside.
  const brain = createBrain({ map: flatMap({ sites: [SITE] }), ports: flatPorts(), seed: 7 });
  brain.join(1);
  const players = (tick) => [player(1, 'T', [-96, 0, 600 - tick * 2], { own: true, onLadder: true }), player(2, 'CT', [600, 0, 36])];
  const commands = run(brain, 1, 280, players, () => ({ bomb: CARRIED }));
  for (const c of commands.slice(5)) assert.ok(wish(c)[0] > 0.9 && Math.abs(wish(c)[1]) < 0.2, `it keeps its line (${wish(c).map((v) => v.toFixed(2))})`);
});

test('a bot does not jump at a door in its way and does not strike the step from its ways: it steps back and comes again', () => {
  // A door of the level across the step from x = 320 to x = 352, which the graph has: a box that crosses x = 336
  // stops there. The floor stops a box that goes down, as in flatPorts.
  const flat = flatPorts({ half: 0 });
  const ports = {
    ...flat,
    traceHull(a, b, ducked, out) {
      let fraction = (a[0] - 336) * (b[0] - 336) < 0 ? 0 : 1;
      if (a[2] >= 36 && b[2] < 36) fraction = Math.min(fraction, (a[2] - 36) / (a[2] - b[2]));
      if (out) {
        out.fraction = fraction;
        out.startSolid = false;
        for (let k = 0; k < 3; k++) out.end[k] = a[k] + (b[k] - a[k]) * fraction;
      }
      return fraction;
    },
  };
  const brain = createBrain({ map: flatMap({ size: 32, sites: [{ mins: [370, -16, 0], maxs: [430, 16, 72] }] }), ports, seed: 7 });
  brain.join(1);
  const through = () => (brain.debug(1).path ?? []).some((p) => p[0] === 352 && p[1] === 0);
  const players = (tick) => {
    if (tick === 115) assert.ok(through(), 'after a second at the door its way still goes through the door');
    return [player(1, 'T', [316, 0, 36], { own: true }), player(2, 'CT', [-400, 300, 36])];
  };
  const commands = run(brain, 1, 200, players, () => ({ bomb: CARRIED }));
  assert.ok(commands.every((c) => !c.jump), 'no jump at the door');
  assert.ok(commands.slice(125, 170).every((c) => wish(c)[0] < -0.3), 'after 1.2 s it steps back from the door');
});

test('a jam near the point of a bot does not let its goal go: after three jams the bot stands a while, then tries again', () => {
  // The carrier is held 60 units from its floor of the site, on the way to it and not on its last floor.
  const site = { mins: [240, -16, 0], maxs: [272, 16, 72] };
  const brain = createBrain({ map: flatMap({ sites: [site] }), ports: flatPorts(), seed: 7 });
  brain.join(1);
  const gone = [];
  const players = (tick) => {
    if (tick > 1 && brain.debug(1).point === null) gone.push(tick);
    return [player(1, 'T', [196, 0, 36], { own: true }), player(2, 'CT', [600, 0, 36])];
  };
  const commands = run(brain, 1, 1100, players, () => ({ bomb: CARRIED }));
  assert.ok(commands.filter((c) => wish(c)[0] < -0.5).length > 100, 'it steps back from the jam, three times');
  assert.deepEqual(gone, [], 'its goal keeps its point');
  // After the third jam it stands for 4 s, then it tries again.
  const still = commands.map((c) => Math.hypot(c.forward, c.side) < 0.1);
  const first = still.indexOf(true);
  assert.ok(first > 400 && still.slice(first, first + 390).every(Boolean), `it stands 4 s after the third jam (from tick ${first})`);
  assert.ok(still.slice(first + 410).some((v) => !v), 'then it walks again');
});

test('a fight does not clear the count of the duck taps of the round', () => {
  const brain = createBrain({ map: flatMap(), ports: flatPorts(), seed: 2 });
  brain.join(1, { profile: { duckInFight: 0 } });
  run(brain, 1, 10, () => [player(1, 'T', [0, 0, 36], { own: true }), player(2, 'CT', [WALL_X + 100, 0, 36])]);
  const { s } = brain.bots.get(1);
  s.taps = 3;
  for (let tick = 11; tick <= 100; tick++) {
    brain.frame(frameAt(tick, [player(1, 'T', [0, 0, 36], { own: true }), player(2, 'CT', [250, 0, 36])]));
    brain.think(1);
  }
  assert.ok(s.target, 'a fight runs');
  assert.equal(s.taps, 3);
});

test('the bot with the shortest way gets the dropped bomb, not the one on the floor over it', () => {
  const map = twoFloors(flatMap({ size: 60, sites: [{ mins: [500, -50, 0], maxs: [600, 50, 72] }] }), 200);
  const brain = createBrain({ map, ports: flatPorts({ half: 0 }), seed: 3 });
  for (const id of [1, 2, 3]) brain.join(id);
  const bomb = { state: 'dropped', carrier: null, origin: [0, 0, 0], explodeAt: null, defuser: null, arming: null };
  for (let tick = 1; tick <= 1200; tick++) {
    brain.frame(frameAt(tick, [player(1, 'T', [0, 0, 236], { own: true }), player(2, 'T', [-400, 0, 36], { own: true }), player(3, 'T', [-600, 0, 36], { own: true }), player(9, 'CT', [800, 800, 36])],
      { bomb, events: tick === 1 ? [{ type: 'dropped', at: [0, 0, 0] }] : [] }));
    for (const id of [1, 2, 3]) brain.think(id);
    // 12 s of T 1 over the bomb are no try to take it.
    assert.deepEqual([1, 2, 3].filter((id) => brain.debug(id).goal === 'fetch'), [2], `tick ${tick}`);
  }
});

test('in a pause of the fight a bot fills its clip as often as the players do: more often the emptier it is', () => {
  // The share of 60 seeds with a reload in the 4 s after the last sight of an enemy that then dies, and its first tick.
  const play = (weapon, clip) => {
    const firsts = [];
    for (let seed = 1; seed <= 60; seed++) {
      const brain = createBrain({ map: flatMap({ size: 40 }), ports: flatPorts({ half: -1 }), seed });
      brain.join(1);
      let first = null;
      for (let tick = 1; tick <= 440; tick++) {
        const me = player(1, 'CT', [0, 0, 36], { own: true, weapon });
        me.own.weapons = { knife: { clip: 0, reserve: 0 }, [weapon]: { clip, reserve: 60 } };
        brain.frame(frameAt(tick, [me, player(9, 'T', [500, 0, 36], { alive: tick <= 40 })]));
        const cmd = brain.think(1);
        if (tick > 40 && cmd.reload) first ??= tick - 40;
      }
      if (first !== null) firsts.push(first);
    }
    firsts.sort((a, b) => a - b);
    return { share: firsts.length / 60, middle: firsts[Math.floor(firsts.length / 2)] / 100 };
  };
  const rifle = play('ak47', 20);
  assert.ok(rifle.share > 0.08 && rifle.share < 0.35, `a rifle with 20 of 30: ${rifle.share}`);
  assert.ok(rifle.middle > 0.2 && rifle.middle < 1.2, `the middle delay is ${rifle.middle} s`);
  assert.ok(play('ak47', 29).share < 0.35, 'one shot out of the clip');
  assert.ok(play('ak47', 14).share > rifle.share + 0.1, 'a clip at half');
  assert.ok(play('ak47', 5).share > 0.5, 'a clip that is nearly empty');
  assert.ok(play('usp', 8).share > 0.65, 'a pistol');
  assert.ok(play('awp', 8).share < 0.15, 'a sniper rifle');
});

test('each pause has its own draw for the reload, also when the shot of a kill was not counted', () => {
  const random = Object.assign(() => 0.99, { gauss: () => 0 });
  const c = { me: { weapon: 'ak47' }, own: { weapons: { ak47: { clip: 29, reserve: 90 } }, reloading: false }, s: { seenAt: 0, firedAt: 0 }, time: 1, random };
  assert.equal(refills(c), false);
  // The clip falls with no count of the shots. The next draw says yes.
  Object.assign(c, { time: 3, random: Object.assign(() => 0, { gauss: () => 0 }) });
  c.s.seenAt = 2;
  assert.equal(refills(c), false, 'the draw of the pause stays');
  c.own.weapons.ak47.clip = 20;
  assert.equal(refills(c), true);
});

test('wayBack follows the shortest way, with the cost of a jump', () => {
  // Floor 0 is the start. Floor 3 has a jump from floor 1 and a walk from floor 2.
  const nav = navOf({ count: 4, xyz: new Float32Array([0, 0, 36, 40, 0, 36, 40, 40, 36, 80, 0, 36]), offsets: new Int32Array([0, 2, 3, 4, 4]), to: new Int32Array([1, 2, 3, 3]), kinds: new Uint8Array([0, 0, 2, 0]) });
  assert.ok(distancesFrom(nav, 0)[1] < distancesFrom(nav, 0)[2]);
  assert.deepEqual(wayBack(nav, 0, 3, 10), [2, 0]);
});

test('distancesTo gives the length of the way from each floor, also where a way goes in one direction', () => {
  // 0 > 1 > 2, and back only from 1 to 0.
  const nav = navOf({ count: 3, xyz: new Float32Array([0, 0, 0, 24, 0, 0, 48, 0, 0]), offsets: new Int32Array([0, 1, 3, 3]), to: new Int32Array([1, 0, 2]), kinds: new Uint8Array(3) });
  const to = distancesTo(nav, 2);
  assert.ok(to[2] === 0 && to[1] > 0 && to[0] > to[1]);
  assert.equal(to[0], distancesFrom(nav, 0)[2]);
  assert.deepEqual([...distancesTo(nav, 0)].map(Number.isFinite), [true, true, false]);
});

test('a bot goes on to a dropped bomb that something holds it from, and leaves one that it does not get', () => {
  const brain = createBrain({ map: flatMap({ size: 40, sites: [{ mins: [-500, -50, 0], maxs: [-400, 50, 72] }] }), ports: flatPorts({ half: 0 }), seed: 5 });
  brain.join(1);
  const bomb = { state: 'dropped', carrier: null, origin: [650, 0, 0], explodeAt: null, defuser: null, arming: null };
  // The last floor of the graph lies 42 units from the bomb, and the level holds the bot there.
  let stands = 0;
  let left = null;
  for (let tick = 1; tick <= 1500 && left === null; tick++) {
    brain.frame(frameAt(tick, [player(1, 'T', [606, 0, 36], { own: true }), player(2, 'CT', [-600, 500, 36])], { bomb }));
    const cmd = brain.think(1);
    if (brain.debug(1).goal !== 'fetch') left = tick / 100;
    else if (tick > 100 && !cmd.forward && !cmd.side) stands++;
  }
  assert.ok(stands < 400, `it stood for ${stands / 100} s`);
  assert.ok(left > 7 && left < 11, `it left the bomb at second ${left}`);
});
