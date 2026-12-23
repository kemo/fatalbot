// The rush of the Ts (rush.js, plan.js): when the team calls it, and what the bots do in it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBrain } from '../src/brain.js';
import { rushChance, rushSite, situationOf } from '../src/rush.js';
import { flatMap, flatPorts, frameAt, player, twoFloors } from './support/flat-host.js';

const ids = [1, 2, 3, 4, 5];
const sites = [{ mins: [1200, -50, 0], maxs: [1300, 50, 72] }];
const even = { T: 0, CT: 0 };
const chance = (o) => rushChance(situationOf({ buy: 'buy', score: { T: 5, CT: 5 }, row: even, round: 8, ...o }));

test('the situation makes a rush more or less likely: the buy, the round, the score and the money of the CTs', () => {
  assert.ok(chance({ buy: 'save' }) > chance({ buy: 'force' }), 'a save');
  assert.ok(chance({ buy: 'force' }) > chance({}), 'a force buy');
  assert.equal(chance({ buy: 'save', round: 1 }), chance({ buy: 'buy', round: 1 }), 'in the first round of a half all have pistols');
  assert.ok(chance({ buy: 'save', round: 1 }) < chance({ buy: 'save' }), 'the first round of a half is no save');
  assert.ok(chance({ score: { T: 9, CT: 2 } }) > chance({}), 'a big lead');
  assert.ok(chance({ score: { T: 2, CT: 9 } }) < chance({}), 'far behind with a full buy');
  assert.ok(chance({ buy: 'save', row: { T: 3, CT: 0 } }) > chance({ buy: 'save', row: { T: 1, CT: 0 } }), 'three rounds lost in a row');
  assert.ok(chance({ row: { T: 0, CT: 1 } }) > chance({}), 'the CTs lost the last round and are short of money');
  for (const buy of ['save', 'force', 'buy']) for (const T of [0, 3, 6]) for (const CT of [0, 1]) assert.ok(chance({ buy, row: { T, CT }, score: { T: 9, CT: 0 } }) <= 0.75, 'never certain');
});

/** The brain of a T team at the start of a round, with the money and the guns of each bot. */
function start(seed, { money = 800, weapons = { glock18: { clip: 20, reserve: 40 } }, weapon = 'glock18', number = 1, score = { T: 0, CT: 0 }, retake = false, person = false } = {}) {
  const brain = createBrain({ map: flatMap({ sites, size: 96, spawns: [-1200, 1400], wall: 600 }), ports: flatPorts({ half: 600 }), seed, retake });
  for (const id of ids) brain.join(id, { profile: { walkShare: 0, jumpRate: 0 } });
  const bots = ids.map((id) => player(id, 'T', [-1200, id * 40, 36], { own: true, weapon }));
  for (const p of bots) Object.assign(p.own, { money, weapons: { ...weapons, knife: {} } });
  const all = person ? [...bots, player(8, 'T', [-1200, 0, 36])] : bots;
  const step = (tick, more = [], o = {}) => {
    brain.frame(frameAt(tick, [...all, ...more], { number, score, ...o }));
    return ids.map((id) => brain.think(id));
  };
  return { brain, bots, step };
}
/** The share of the rushes in `n` rounds of one team. */
function rushes(n, o) {
  const m = start(1, o);
  let count = 0;
  for (let number = 1; number <= n; number++) {
    m.step(number * 100, [], { number });
    if (m.brain.teams.T.plan.rush) count++;
  }
  return count / n;
}

test('a team of bots without guns rushes about half of its rounds, and one with rifles seldom', () => {
  const rifles = { money: 6000, weapon: 'ak47', weapons: { ak47: { clip: 30, reserve: 90 } }, score: { T: 1, CT: 1 } };
  const poor = { money: 1200, score: { T: 1, CT: 1 } };
  const save = rushes(300, poor);
  const full = rushes(300, rifles);
  assert.ok(save > 0.4 && save < 0.6, `a save: ${save}`);
  assert.ok(full > 0.06 && full < 0.18, `a full buy: ${full}`);
});

test('no rush on a retake server, and none in a team with a person', () => {
  assert.equal(rushes(40, { money: 1200, retake: true }), 0);
  assert.equal(rushes(40, { money: 1200, person: true }), 0);
});

/** A round of a team without guns with a rush (`rush`) or without one. */
function round(rush, from = 1) {
  for (let seed = from; seed < from + 60; seed++) {
    const m = start(seed, { money: 1200 });
    m.step(1);
    if (Boolean(m.brain.teams.T.plan.rush) === rush) return m;
  }
  throw new Error('no such round');
}

test('in a rush all of the bots go at once and nobody waits on a way; in another round they stage', () => {
  const goals = (m) => {
    for (let tick = 2; tick <= 20; tick++) m.step(tick);
    return ids.map((id) => m.brain.debug(id).goal);
  };
  assert.ok(!goals(round(true)).includes('stage'));
  assert.ok(goals(round(false)).includes('stage'));
});

test('a rush does not stop for a contact, and it ends after 30 s', () => {
  const tasks = (from) => {
    const m = round(true);
    for (let tick = 2; tick < from; tick += 5) m.step(tick);
    // A CT that shoots near them, behind the wall.
    for (const p of m.bots) p.origin[0] = -300;
    for (let tick = from; tick < from + 60; tick++) m.step(tick, [player(9, 'CT', [450, 100, 36])], { events: [{ type: 'shot', player: 9, weapon: 'm4a1', silenced: false }] });
    return ids.map((id) => m.brain.bots.get(id).s.task?.kind ?? null).filter(Boolean);
  };
  const early = tasks(100);
  assert.ok(early.length > 0 && early.every((k) => k === 'pass'), `after 1 s: ${early}`);
  const late = tasks(3200);
  assert.ok(late.some((k) => k !== 'pass'), `after 32 s: ${late}`);
});

test('a team with pistols brings more flashbangs to a rush than to another round', () => {
  const rounds = { true: 0, false: 0 };
  const flashes = { true: 0, false: 0 };
  for (let seed = 1; seed <= 40; seed++) {
    const m = start(seed, { money: 1200 });
    for (const p of m.bots) p.own.canBuy = true;
    let n = 0;
    for (let tick = 1; tick <= 320; tick += 4) for (const cmd of m.step(tick, [], { phase: 'freeze' })) if (cmd.buy?.includes('flashbang')) n++;
    const rush = Boolean(m.brain.teams.T.plan.rush);
    rounds[rush]++;
    flashes[rush] += n;
  }
  const [more, less] = [flashes.true / rounds.true, flashes.false / rounds.false];
  assert.ok(more > less + 0.5, `${more} in a rush, ${less} in another round`);
});

test('the first round of a half is known by the money, also after the sides change', () => {
  const m = start(1, { money: 800 });
  m.step(1);
  assert.equal(m.brain.half.round, 1);
  for (const p of m.bots) p.own.money = 3000;
  m.step(100, [], { number: 2, score: { T: 0, CT: 1 } });
  assert.deepEqual([m.brain.half.round, m.brain.half.row.T], [2, 1], 'the lost round counts');
  for (const p of m.bots) p.own.money = 800;
  m.step(200, [], { number: 16, score: { T: 5, CT: 10 } });
  assert.deepEqual([m.brain.half.round, m.brain.half.row.T], [1, 0]);
});

test('the Ts do not know the money of the CTs: with one brain for both teams it changes nothing for them', () => {
  const plays = (money) => {
    const m = start(1, { money: 800 });
    m.brain.join(6);
    const ct = player(6, 'CT', [1400, 0, 36], { own: true, weapon: 'usp' });
    Object.assign(ct.own, { money, weapons: { usp: { clip: 12, reserve: 24 }, knife: {} } });
    const out = [];
    for (let number = 1; number <= 8; number++) out.push(JSON.stringify([m.step(number * 100, [ct], { number, score: { T: 0, CT: number - 1 } }), m.brain.half, m.brain.teams.T.plan.rush ?? null]));
    return out;
  };
  assert.deepEqual(plays(900), plays(800));
});

test('a rush goes to a site that the Ts can reach', () => {
  // The upper floor has no way up.
  const low = { mins: [-300, -50, 0], maxs: [-200, 50, 72] };
  const high = { mins: [-700, -50, 256], maxs: [-600, 50, 328] };
  for (const order of [[low, high], [high, low]]) {
    const brain = createBrain({ map: twoFloors(flatMap({ sites: order, size: 96, spawns: [-1200, 1400] }), 256), ports: flatPorts(), seed: 1 });
    for (const pick of [0, 0.3, 0.7, 0.99]) assert.equal(rushSite(brain, () => pick), order.indexOf(low), `pick ${pick}`);
  }
  // With no spawn of the CTs on the graph too.
  for (const order of [[low, high], [high, low]]) {
    const map = twoFloors(flatMap({ sites: order, size: 96, spawns: [-1200, 1400] }), 256);
    map.spawns = map.spawns.filter((s) => s.team === 'T');
    const brain = createBrain({ map, ports: flatPorts(), seed: 1 });
    for (const pick of [0, 0.3, 0.7, 0.99]) assert.equal(rushSite(brain, () => pick), order.indexOf(low), `no CT spawn, pick ${pick}`);
  }
  const none = createBrain({ map: twoFloors(flatMap({ sites: [high], size: 96, spawns: [-1200, 1400] }), 256), ports: flatPorts(), seed: 1 });
  assert.equal(rushSite(none, () => 0.5), -1);
});
