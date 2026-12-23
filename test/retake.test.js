// The way of the CTs to a planted bomb (tactics.js retake, walk.js splitWay) on de_dust2: two ways in, and the site of the
// attack for a plant that nobody saw.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { csbihMissing, csbihRoot, loadCore, loadLevel } from '../hosts/csbih/load.js';
import { csbihHost } from '../hosts/csbih/adapter.js';
import { flatMap } from './support/flat-host.js';

const skip = csbihMissing('de_dust2') ?? false;
const core = skip ? null : await loadCore();
const BOMB = [-1600, 2600, 0];

// `cts`: the place of each CT. `ids`: their numbers, in the order in which the host asks for the commands.
function session(seed, cts, { ids = cts.map((_, i) => i + 1), retake = false, nades = [] } = {}) {
  const level = loadLevel(core, 'de_dust2', { v16: false });
  const world = new core.world.World(level.hulls, { rules: level.rules, nav: level.nav, seed });
  const host = csbihHost(core, world, level, { seed, retake });
  const players = cts.map((origin, i) => world.addPlayer({ id: ids[i], team: 'CT', origin, yaw: 180, weapon: 'm4a1', weapons: ['knife', 'usp', ...(nades[i] ?? [])], controller: host.controller(ids[i]) }));
  // A T far away that stands: the round goes on.
  world.addPlayer({ id: 9, team: 'T', origin: [-600, -700, 200] });
  world.freezeUntil = 0;
  return { world, host, brain: host.brain, players };
}

test('two CTs that come from mid to a bomb at B part: one through the doors, the other through the window', { skip }, () => {
  for (let seed = 1; seed <= 4; seed++) {
    const { world, host, players } = session(seed, [[-620, 2150, -92], [-540, 2110, -92]]);
    world.bomb = { state: 'planted', origin: BOMB, explodeAt: 40, plantedAt: 5, busy: null };
    host.heard([{ type: 'planted', at: BOMB }]);
    const by = new Map();
    for (let i = 0; i < 1000 && by.size < 2; i++) {
      world.step();
      for (const p of players) {
        const [x, y] = p.body.origin;
        if (!by.has(p.id) && x < -1310) by.set(p.id, y > 2600 ? 'window' : 'doors');
      }
    }
    assert.deepEqual([...by.values()].sort(), ['doors', 'window'], `seed ${seed}`);
  }
});

/** Steps the world for `seconds` or to the end of the bomb. Returns the names of the bomb's events; `each(i)` runs after each step. */
function play(world, seconds, each = () => {}) {
  const told = [];
  for (let i = 0; i < seconds * 100 && !['defused', 'exploded'].includes(told.at(-1)); i++) {
    world.step();
    for (const e of world.events) if (['defusing', 'defuse-stop', 'defused', 'exploded', 'throw'].includes(e.type)) told.push(e.type);
    world.events.length = 0;
    each(i);
  }
  return told;
}

test('with the time for one try the CT with the kit has the short way, whoever moves first', { skip }, () => {
  const [a, b] = [[-620, 2150, -92], [-540, 2110, -92]];
  for (const kit of [1, 2]) {
    for (const ids of [[1, 2], [2, 1]]) {
      const { world, host } = session(1, ids[0] === 1 ? [a, b] : [b, a], { ids });
      world.players.get(kit).kit = true;
      world.bomb = { state: 'planted', origin: BOMB, explodeAt: 12, plantedAt: 0, busy: null };
      host.heard([{ type: 'planted', at: BOMB }]);
      assert.equal(play(world, 13).at(-1), 'defused', `kit ${kit}, order ${ids}`);
    }
  }
});

test('the order of the commands does not change the end of a retake', { skip }, () => {
  const [a, b] = [[-284, 2150, -92], [-204, 2110, -92]];
  const ends = [[1, 2], [2, 1]].map((ids) => {
    const { world, host } = session(1, ids[0] === 1 ? [a, b] : [b, a], { ids, retake: true });
    world.players.get(1).kit = true;
    world.bomb = { state: 'planted', origin: BOMB, explodeAt: 12, plantedAt: 0, busy: null };
    host.heard([{ type: 'planted', at: BOMB }]);
    return [play(world, 13).at(-1), world.time.toFixed(2)];
  });
  assert.equal(ends[0][0], 'defused');
  assert.deepEqual(ends[0], ends[1]);
});

test('with all Ts dead the others keep away from a bomb that goes off, and are free beside a defuse in time', { skip }, () => {
  const at = [1152, 2600, 96];
  for (const retake of [false, true]) {
    for (const [kit, explodeAt, end] of [[true, 12, 'defused'], [false, 9, 'exploded']]) {
      const { world, brain, players } = session(1, [[1152, 2640, 132], [1216, 2304, 164]], { retake });
      const [person, bot] = players;
      // A person at the bomb: the brain does not know the kit of a person.
      person.controller = { command: () => ({ yaw: -90, pitch: 70, forward: 0, side: 0, jump: false, duck: false, attack: false, use: true }) };
      person.kit = kit;
      bot.kit = false;
      world.bomb = { state: 'planted', origin: at, explodeAt, plantedAt: 0, busy: null };
      const goals = new Set();
      let far = 0;
      const told = play(world, 13, (i) => {
        if (i === 20) Object.assign(world.players.get(9), { alive: false, health: 0, diedAt: world.time });
        if (i < 60) return;
        goals.add(brain.debug(2).goal);
        far = Math.max(far, Math.hypot(bot.body.origin[0] - at[0], bot.body.origin[1] - at[1]));
      });
      const name = `retake ${retake}, ${end}`;
      assert.equal(told.at(-1), end, name);
      assert.deepEqual([...goals], [end === 'defused' ? 'free' : 'escape'], name);
      if (end === 'exploded') assert.ok(far > 1000, `${name}: ${far.toFixed(0)} units from the bomb`);
    }
  }
});

test('with all Ts dead a CT does not give up a defuse that a run with the knife ends in time', { skip }, async () => {
  const { boxLevel } = await import(pathToFileURL(`${csbihRoot()}/test/support/boxes.js`).href);
  const { nav } = flatMap({ size: 102 });
  const rules = { spawns: [], bombTargets: [{ mins: [1400, -100, 0], maxs: [1580, 100, 72] }] };
  const world = new core.world.World(boxLevel([[[-4000, -4000, -64], [4000, 4000, 0]]]), { rules, seed: 1, nav });
  const host = csbihHost(core, world, { map: 'de_x', nav, rules }, { seed: 1, retake: true });
  const ct = world.addPlayer({ id: 1, team: 'CT', origin: [-1500, 0, 36.03125], yaw: 0, weapon: 'knife', weapons: ['knife', 'm4a1'], controller: host.controller(1, { profile: { jumpRate: 0 } }) });
  // A teammate that sees the bomb, and the last T: both die at once.
  const others = [world.addPlayer({ id: 2, team: 'CT', origin: [1500, 500, 36], weapon: 'm4a1', controller: host.controller(2) }), world.addPlayer({ id: 9, team: 'T', origin: [-1550, 1000, 36] })];
  ct.kit = true;
  ct.body.velocity = [250, 0, 0];
  ct.body.onGround = true;
  world.freezeUntil = 0;
  world.bomb = { state: 'planted', origin: [1500, 0, 0], explodeAt: 17.25, plantedAt: 0, busy: null };
  const told = play(world, 18, (i) => { if (i === 8) for (const p of others) Object.assign(p, { alive: false, health: 0, diedAt: world.time }); });
  assert.equal(told.at(-1), 'defused');
});

test('with all Ts dead a CT near the bomb starts a defuse that just ends in time', { skip }, () => {
  // At site B, and under a ledge of site A, where the graph has a jump that a defuse does not need.
  const LEDGE = [1216, 2304, 128.03125];
  for (const retake of [false, true]) {
    for (const [from, bomb, explodeAt, run] of [[[-1600, 2320, 36], BOMB, 6.55, 0], [[1216, 2336, 132], LEDGE, 5.4, 0], [[1216, 2400, 132], LEDGE, 5.6, 230]]) {
      const { world, host, brain, players } = session(1, [from], { retake });
      players[0].kit = true;
      players[0].body.velocity = [0, -run, 0];
      world.bomb = { state: 'planted', origin: bomb, explodeAt, plantedAt: 0, busy: null };
      host.heard([{ type: 'planted', at: bomb }]);
      const goals = new Set();
      const told = play(world, 7, (i) => {
        if (i === 0) Object.assign(world.players.get(9), { alive: false, health: 0, diedAt: world.time });
        goals.add(brain.debug(1).goal);
      });
      assert.equal(told.at(-1), 'defused', `retake ${retake}, from ${from}: ${[...goals]}`);
    }
  }
});

test('with all Ts dead a CT with no kit leaves the bomb to one with a kit when its own defuse can come too late', { skip }, () => {
  const CASES = [
    { cts: [[-1824, 2464, 68], [-1216, 2368, 44]], bomb: [-1568, 2752, 0.03], explodeAt: 12.15, retake: false },
    { cts: [[-1504, 2336, 36], [-864, 2112, -60]], bomb: [-1536, 2560, 0.03], explodeAt: 10.82, retake: true },
    // The CT with no kit is at the bomb when the last T dies.
    { cts: [[1216, 2400, 132], [1152, 2432, 132]], runs: [[0, -230, 0], [103, -206, 0]], yaws: [-90, -60], bomb: [1216, 2304, 128.03125], explodeAt: 10.5, dies: 30, retake: false },
  ];
  for (const { cts, runs = [], yaws = [], bomb, explodeAt, dies = 0, retake } of CASES) {
    const { world, host, brain, players } = session(1, cts, { retake });
    players[1].kit = true;
    for (const [i, p] of players.entries()) {
      p.yaw = yaws[i] ?? p.yaw;
      p.body.velocity = runs[i] ?? p.body.velocity;
    }
    world.bomb = { state: 'planted', origin: bomb, explodeAt, plantedAt: 0, busy: null };
    host.heard([{ type: 'planted', at: bomb }]);
    let defuser = null;
    const told = play(world, 13, (i) => {
      if (i === dies) Object.assign(world.players.get(9), { alive: false, health: 0, diedAt: world.time });
      defuser = brain.now.bomb?.defuser ?? defuser;
    });
    assert.deepEqual([told.at(-1), defuser], ['defused', 2], `${explodeAt} s`);
  }
});

test('with all Ts dead a CT that looks at the bomb does not leave it to one with the same kit', { skip }, () => {
  const bomb = [-1671, 2683, 0.03125];
  for (const retake of [false, true]) {
    const { world, host, players } = session(1, [[-1671, 2647, 36], [-1671, 2699, 36]], { retake });
    for (const p of players) Object.assign(p, { kit: true, yaw: 90 });
    players[0].pitch = 55;
    world.bomb = { state: 'planted', origin: bomb, explodeAt: 5.2, plantedAt: 0, busy: null };
    host.heard([{ type: 'planted', at: bomb }]);
    const told = play(world, 6, (i) => {
      if (i === 0) Object.assign(world.players.get(9), { alive: false, health: 0, diedAt: world.time });
    });
    assert.equal(told.at(-1), 'defused', `retake ${retake}`);
  }
});

test('with all Ts dead a defuse that stops and starts again too late sends the others away', { skip }, () => {
  const at = [1152, 2600, 96];
  const { world, brain, players } = session(1, [[1152, 2640, 132], [1216, 2304, 164]], { retake: true });
  const [person, bot] = players;
  let use = true;
  person.controller = { command: () => ({ yaw: -90, pitch: 70, forward: 0, side: 0, jump: false, duck: false, attack: false, use }) };
  person.kit = false;
  bot.kit = false;
  world.bomb = { state: 'planted', origin: at, explodeAt: 11.8, plantedAt: 0, busy: null };
  let goal = null;
  const told = play(world, 11, (i) => {
    if (i === 8) Object.assign(world.players.get(9), { alive: false, health: 0, diedAt: world.time });
    use = i < 200 || i > 330;
    if (i > 400) goal = brain.debug(2).goal;
  });
  assert.deepEqual(told, ['defusing', 'defuse-stop', 'defusing']);
  assert.equal(goal, 'escape');
  assert.ok(Math.hypot(bot.body.origin[0] - at[0], bot.body.origin[1] - at[1]) > 1000);
});

test('the CT that guards a defuse keeps to it on the way to its post', { skip }, () => {
  const at = [-1664, 2752, 0];
  for (let seed = 1; seed <= 3; seed++) {
    const { world, host, brain } = session(seed, [[-620, 2150, -92], [-540, 2110, -92]]);
    world.players.get(1).kit = true;
    world.bomb = { state: 'planted', origin: at, explodeAt: 30, plantedAt: 0, busy: null };
    host.heard([{ type: 'planted', at }]);
    const goals = [];
    play(world, 31, () => {
      const { goal } = brain.debug(2);
      if (goals.at(-1) !== goal) goals.push(goal);
    });
    assert.ok(goals.includes('guard'), `seed ${seed}: ${goals}`);
    assert.ok(goals.length <= 4, `seed ${seed}: ${goals.length} tasks`);
  }
});

test('a flashbang of a teammate does not turn a defuser away from the bomb', { skip }, () => {
  const at = [1152, 2600, 96];
  let thrown = 0;
  for (let seed = 1; seed <= 16; seed++) {
    const { world, brain, players } = session(seed, [[1152, 2600, 132], [1216, 2304, 164]], { retake: true, nades: [[], ['flashbang']] });
    players[0].kit = true;
    // The time for one defuse with the kit, and for no second one.
    world.bomb = { state: 'planted', origin: at, explodeAt: 5.5, plantedAt: 0, busy: null };
    const told = play(world, 6, (i) => { if (i % 50 === 0) brain.teams.CT.call(9, [1536, 1280, 36], 0, world.time); });
    if (told.includes('throw')) thrown++;
    assert.equal(told.at(-1), 'defused', `seed ${seed}: ${told}`);
    assert.ok(!told.includes('defuse-stop'), `seed ${seed}: ${told}`);
  }
  assert.ok(thrown >= 8, `${thrown} of 16 throw`);
});

test('a new bomb near the old one is a new one too: it goes off later', { skip }, () => {
  const { world, brain } = session(1, [[448, 2112, -92]], { retake: true });
  const plant = (origin, explodeAt) => { world.bomb = { state: 'planted', origin, explodeAt, plantedAt: 0, busy: null }; };
  plant(BOMB, 20);
  const told = play(world, 38, (i) => {
    if (i === 10) plant([BOMB[0], BOMB[1] + 90, BOMB[2]], 37);
    if (i === 12) assert.deepEqual(brain.teams.T.bomb.point, [BOMB[0], BOMB[1] + 90, BOMB[2]]);
  });
  assert.equal(told.at(-1), 'defused');
});

test('a new bomb takes the place of an old one that no event took away', { skip }, () => {
  const { world, brain } = session(1, [[448, 2112, -92]], { retake: true });
  const plant = (origin, explodeAt) => { world.bomb = { state: 'planted', origin, explodeAt, plantedAt: 0, busy: null }; };
  plant([1120, 2464, 96], 20);
  const told = play(world, 38, (i) => {
    if (i === 10) plant(BOMB, 37);
    // The CT hears the new site, and not the place of the bomb.
    if (i === 12) assert.deepEqual([brain.teams.CT.bomb.point, brain.teams.CT.bomb.site], [null, brain.teams.T.bomb.site]);
  });
  assert.equal(told.at(-1), 'defused');
});

test('one CT alone takes the short way', { skip }, () => {
  const { world, host, players } = session(1, [[-620, 2150, -92]]);
  world.bomb = { state: 'planted', origin: BOMB, explodeAt: 40, plantedAt: 5, busy: null };
  host.heard([{ type: 'planted', at: BOMB }]);
  for (let i = 0; i < 600 && players[0].body.origin[0] > -1310; i++) world.step();
  assert.ok(players[0].body.origin[0] <= -1310 && players[0].body.origin[1] < 2400, String(players[0].body.origin));
});

test('after a plant that nobody saw, a CT goes to the site of the attack, not to the nearest one', { skip }, () => {
  for (const [rotate, side] of [[1, 'far'], [null, 'near']]) {
    const { world, brain, players } = session(3, [[448, 2112, -92]]);
    world.bomb = { state: 'planted', origin: [9000, 9000, 9000], explodeAt: 40, plantedAt: 5, busy: null };
    world.step();
    const { bombSites } = brain.map;
    const mid = (k) => [0, 1].map((i) => (bombSites[k].mins[i] + bombSites[k].maxs[i]) / 2);
    const gap = (k) => Math.hypot(mid(k)[0] - players[0].body.origin[0], mid(k)[1] - players[0].body.origin[1]);
    const [near, far] = gap(0) < gap(1) ? [0, 1] : [1, 0];
    const team = brain.teams.CT;
    team.bomb = { state: 'planted', point: null, site: null, time: world.time };
    team.plan = { ...(team.plan ?? {}), posts: team.plan?.posts ?? new Map(), leans: new Map(), rotate: rotate === null ? null : { site: far, at: world.time, seen: world.time } };
    world.step();
    const { goal, point } = brain.debug(1);
    assert.equal(goal, 'search');
    const want = mid(side === 'far' ? far : near);
    assert.ok(Math.hypot(point[0] - want[0], point[1] - want[1]) < 500, `${side}: ${point}`);
  }
});
