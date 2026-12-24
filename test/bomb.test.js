// The play about the bomb: the CTs that saw a dropped C4 (senses.js bombLook, camp.js), and the gates of a bomb (sites.js gatesOf).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBrain } from '../src/brain.js';
import { flat } from '../src/geometry.js';
import { scanned } from '../src/scan.js';
import { gatesOf } from '../src/sites.js';
import { forgetGoal } from '../src/tactics.js';
import { blankPlay, bombMeter } from '../hosts/csbih/bomb-play.js';
import { WALL_X, flatMap, flatPorts, frameAt, player, runAll } from './support/flat-host.js';

// The Ts come from the east round the two ends of a wall (x = 320, y from -500 to 500). The bomb lies west of it.
const HALF = 500;
const SITES = [{ mins: [-1000, 900, 0], maxs: [-900, 1000, 72] }, { mins: [-1000, -1000, 0], maxs: [-900, -900, 72] }];
const BOMB = [100, 0, 0];
const brainWith = (ids, seed = 3) => {
  const brain = createBrain({ map: flatMap({ size: 80, sites: SITES, spawns: [1100, -1100], wall: HALF }), ports: flatPorts({ half: HALF }), seed });
  for (const id of ids) brain.join(id);
  return brain;
};
const lies = (origin = BOMB) => ({ state: 'dropped', carrier: null, origin, explodeAt: null, defuser: null, arming: null });
const carried = { state: 'carried', carrier: 9, origin: null, explodeAt: null, defuser: null, arming: null };
const T = player(9, 'T', [1100, 0, 36]);
// The CTs move as their goals say: 2.4 units a tick on the straight line, and round the wall never (they stay west of it).
function play(brain, ids, ticks, starts, bomb, after = () => {}) {
  const at = new Map(ids.map((id, i) => [id, [...starts[i]]]));
  return runAll(brain, ids, ticks, () => [...ids.map((id) => player(id, 'CT', at.get(id), { own: true })), T], (tick) => ({ bomb: bomb(tick) }), (tick) => {
    for (const id of ids) {
      const { point } = brain.debug(id);
      const o = at.get(id);
      const d = point ? flat(point, o) : 0;
      if (d > 3) for (const k of [0, 1]) o[k] += ((point[k] - o[k]) / d) * 2.4;
    }
    after(tick, at);
  });
}

test('CTs that saw a dropped C4 take corners about it: each sees the bomb, out of the sight of the short ways of the Ts, and apart', () => {
  const ids = [1, 2, 3, 4, 5];
  const brain = brainWith(ids);
  let at = null;
  play(brain, ids, 1500, [[-300, 0, 36], [-900, 700, 36], [-900, -700, 36], [-1000, 0, 36], [-1000, 400, 36]], () => lies(), (_, places) => { at = places; });
  const campers = ids.filter((id) => brain.debug(id).goal === 'camp');
  assert.equal(campers.length, 3, 'two CTs of five keep the sites');
  const ways = gatesOf(brain, BOMB, 'T').map((g) => g.point);
  assert.ok(ways.length >= 2, 'a way round each end of the wall');
  const ports = flatPorts({ half: HALF });
  const eye = (p) => [p[0], p[1], 53];
  for (const id of campers) {
    const { point } = brain.debug(id);
    assert.ok(flat(at.get(id), brain.teams.CT.camp.posts.get(id).point) < 200, `CT ${id} is at its corner`);
    assert.ok(ports.traceLine(eye(point), [BOMB[0], BOMB[1], 8]) >= 1, 'it sees the bomb');
    assert.ok(flat(point, BOMB) >= 200 && flat(point, BOMB) <= 1100);
    // The flat map is open to the west: only the two short ways, round the ends of the wall, can be out of sight.
    for (const g of ways.slice(0, 2)) assert.ok(ports.traceLine(eye(g), eye(point)) < 1, `the way at ${g} does not see it`);
    for (const other of campers) if (other !== id) assert.ok(flat(brain.teams.CT.camp.posts.get(id).point, brain.teams.CT.camp.posts.get(other).point) >= 180);
  }
});

test('G6: a dropped C4 that no CT saw changes no command of a CT', () => {
  const hidden = [WALL_X + 200, 0, 0];
  const run = (bomb) => {
    const brain = brainWith([1, 2]);
    const commands = runAll(brain, [1, 2], 600, () => [player(1, 'CT', [-300, 0, 36], { own: true }), player(2, 'CT', [-400, 300, 36], { own: true }), T],
      (tick) => ({ bomb, events: tick === 5 && bomb.state === 'dropped' ? [{ type: 'dropped', at: hidden }] : [] }));
    assert.equal(brain.teams.CT.bomb, null);
    return commands;
  };
  assert.deepEqual(run(lies(hidden)), run(carried));
});

test('G6: the CTs do not learn of a pick-up that none of them saw, and they do once a CT looks at the empty place', () => {
  const run = (taken) => {
    const brain = brainWith([1]);
    const known = [];
    // The CT sees the bomb, then stands behind the wall, where it sees nothing of the place.
    const commands = runAll(brain, [1], 700, (tick) => [player(1, 'CT', tick < 100 ? [-300, 0, 36] : [WALL_X + 100, 0, 36], { own: true }), player(9, 'T', [1100, 1100, 36])],
      (tick) => ({ bomb: taken && tick >= 200 ? carried : lies(), events: taken && tick === 200 ? [{ type: 'picked', player: 9 }] : [] }),
      () => known.push(brain.teams.CT.bomb?.state ?? null));
    return { commands, known };
  };
  const [a, b] = [run(true), run(false)];
  assert.deepEqual(a.commands, b.commands);
  assert.equal(a.known.at(-1), 'dropped');
  const brain = brainWith([1]);
  let forgot = null;
  runAll(brain, [1], 400, () => [player(1, 'CT', [-300, 0, 36], { own: true }), T], (tick) => ({ bomb: tick < 200 ? lies() : carried }), (tick) => {
    if (tick > 100 && forgot === null && !brain.teams.CT.bomb) forgot = tick;
  });
  assert.ok(forgot >= 200 && forgot < 320, `the CT saw the empty place at tick ${forgot}`);
});

test('a C4 that falls at another place in sight of a CT lies there for the team', () => {
  const brain = brainWith([1]);
  const next = [-100, 200, 0];
  runAll(brain, [1], 400, () => [player(1, 'CT', [-500, 0, 36], { own: true }), T], (tick) => ({ bomb: tick < 200 ? lies() : lies(next) }));
  assert.deepEqual(brain.teams.CT.bomb.point, next);
});

test('the gates of a bomb are every way to it, also the long one, and they lie apart', () => {
  const brain = brainWith([1]);
  const gates = gatesOf(brain, [600, 0, 0]).map((g) => g.point);
  assert.ok(gates.some((p) => p[1] > 200) && gates.some((p) => p[1] < -200), 'round both ends of the wall');
  for (const a of gates) for (const b of gates) assert.ok(a === b || flat(a, b) >= 250);
  assert.deepEqual(gatesOf(brain, [600, 0, 0]).map((g) => g.point), gates);
});

test('after a plant the Ts share the angles: one watches the bomb, no two take one gate, and their places cover most gates', () => {
  const at = [-200, 0, 0];
  const ids = [1, 2, 3, 4];
  const ports = flatPorts({ half: HALF });
  const brain = createBrain({ map: flatMap({ size: 80, sites: [{ mins: [-300, -100, 0], maxs: [-100, 100, 72] }], spawns: [-1100, 1100], wall: HALF }), ports, seed: 5 });
  for (const id of ids) brain.join(id);
  const places = new Map(ids.map((id) => [id, [-300 + id * 40, id * 40, 36]]));
  runAll(brain, ids, 1000, () => [...ids.map((id) => player(id, 'T', places.get(id), { own: true })), player(9, 'CT', [1200, 0, 36])],
    (tick) => ({ bomb: { state: 'planted', origin: at, explodeAt: 45, defuser: null }, events: tick === 1 ? [{ type: 'planted', at }] : [] }),
    () => {
      for (const id of ids) {
        const { point } = brain.debug(id);
        const o = places.get(id);
        const d = point ? flat(point, o) : 0;
        if (d > 3) for (const k of [0, 1]) o[k] += ((point[k] - o[k]) / d) * 2.4;
      }
    });
  const { taken } = brain.teams.T;
  assert.equal([...taken.get('watch').values()].filter((p) => flat(p, at) < 1).length, 1, 'one T watches the bomb');
  const claims = [...taken.get('angles').values()].flat();
  assert.equal(new Set(claims).size, claims.length, 'no gate has two Ts');
  const gates = gatesOf(brain, at).map((g) => g.point);
  const eye = (p) => [p[0], p[1], 53];
  const seen = gates.filter((g) => ids.some((id) => ports.traceLine(eye(places.get(id)), eye(g)) >= 1));
  assert.ok(seen.length >= gates.length * 0.9, `${seen.length} of ${gates.length} gates in line`);
});

test('a T whose angles need more than one view turns from one to the next, and its main one has most of the time', () => {
  const at = [-200, 0, 0];
  const brain = createBrain({ map: flatMap({ size: 80, sites: [{ mins: [-300, -100, 0], maxs: [-100, 100, 72] }], spawns: [-1100, 1100], wall: HALF }), ports: flatPorts({ half: HALF }), seed: 5 });
  brain.join(1);
  const looks = new Map();
  let longest = 0;
  let same = null;
  runAll(brain, [1], 2400, () => [player(1, 'T', brain.bots.get(1).s?.post?.spot ?? [-200, 200, 36], { own: true }), player(9, 'CT', [1200, 0, 36])],
    (tick) => ({ bomb: { state: 'planted', origin: at, explodeAt: 60, defuser: null }, events: tick === 1 ? [{ type: 'planted', at }] : [] }),
    () => {
      const v = brain.bots.get(1).s.postView;
      if (!v) return;
      looks.set(v.at.join(), (looks.get(v.at.join()) ?? 0) + 1);
      same = same?.at === v.at.join() ? { at: same.at, n: same.n + 1 } : { at: v.at.join(), n: 1 };
      longest = Math.max(longest, same.n);
    });
  const main = looks.get(at.join()) ?? 0;
  const all = [...looks.values()].reduce((n, x) => n + x, 0);
  assert.ok(looks.size >= 2, `${looks.size} views`);
  assert.ok(main > all * 0.5 && main < all * 0.9, `the bomb has ${main} of ${all} looks`);
  // Two spells on the main view follow each other when the bot takes a new post.
  assert.ok(longest <= 620, `one view for ${longest / 100} s`);
});

test('the views of a post and the side step of moves.js openAngle have their own states', () => {
  const at = [-200, 0, 0];
  for (let seed = 1; seed <= 4; seed++) {
    const brain = createBrain({ map: flatMap({ size: 80, sites: [{ mins: [-300, -100, 0], maxs: [-100, 100, 72] }], spawns: [-1100, 1100], wall: HALF }), ports: flatPorts({ half: HALF }), seed });
    brain.join(1);
    let place = [-200, 200, 36];
    let turns = 0;
    // A CT runs behind the wall, then it dies: the T is free and runs about.
    runAll(brain, [1], 1500, (tick) => {
      place = brain.bots.get(1).s?.post?.spot ?? place;
      return [player(1, 'T', place, { own: true }), player(9, 'CT', [500, 100 - (tick % 40) * 2.5, 36], { velocity: [0, -250, 0], alive: tick < 900 })];
    }, (tick) => ({ bomb: { state: 'planted', origin: at, explodeAt: 60, defuser: null }, events: tick === 1 ? [{ type: 'planted', at }] : [] }), () => {
      const { angle, postView } = brain.bots.get(1).s;
      if (postView && flat(postView.at, at) > 1) turns++;
      if (angle) assert.ok(Array.isArray(angle.to), `seed ${seed}: the state of the side step`);
    });
    assert.ok(turns > 0, `seed ${seed}: the T turned from the bomb`);
  }
});

const PLANT = [-200, 0, 0];
const plantMap = () => flatMap({ size: 80, sites: [{ mins: [-300, -100, 0], maxs: [-100, 100, 72] }], spawns: [-1100, 1100], wall: HALF });
const plantAt = (tick) => ({ bomb: { state: 'planted', origin: PLANT, explodeAt: 60, defuser: null }, events: tick === 1 ? [{ type: 'planted', at: PLANT }] : [] });
/** Runs the bots `ids` from their places for `ticks` in the order `order` of their commands: each stands still. */
function stand(brain, order, places, ticks, extra, from = 1, others = []) {
  for (let tick = from; tick < from + ticks; tick++) {
    brain.frame(frameAt(tick, [...[...places].map(([id, [team, at]]) => player(id, team, at, { own: true })), ...others], extra(tick)));
    for (const id of order) brain.think(id);
  }
}

test('G6: a C4 that a T takes and drops again out of sight is gone for the CTs, also when it lies near the old place', () => {
  // The wall ends at y = 200. The first place is in sight of the CT past its end, the second one 20 units off lies behind it.
  const run = (second) => {
    const brain = createBrain({ map: flatMap({ size: 80, sites: SITES, spawns: [1100, -1100], wall: 200 }), ports: flatPorts({ half: 200 }), seed: 3 });
    brain.join(1);
    const commands = [];
    const known = [];
    for (let tick = 1; tick <= 400; tick++) {
      const away = tick > 100 && tick < 250;
      const bomb = tick < 150 ? lies([390, 210, 0]) : second && tick >= 200 ? lies([390, 190, 0]) : carried;
      brain.frame(frameAt(tick, [player(1, 'CT', [-100, 150, 36], { own: true, yaw: away ? 180 : 7 }), T], { bomb }));
      commands.push(brain.think(1));
      known.push(brain.teams.CT.bomb?.state ?? null);
    }
    return { commands, known };
  };
  const [taken, moved] = [run(false), run(true)];
  assert.equal(taken.known[240], 'dropped', 'nobody looked yet');
  assert.equal(taken.known.at(-1), null, 'the CT saw the empty place');
  assert.deepEqual(moved.known, taken.known);
  assert.deepEqual(moved.commands, taken.commands);
});

test('the CTs start their camp when the C4 lies still, not in its flight', () => {
  const brain = brainWith([1]);
  const flight = (tick) => lies([Math.min(100, -100 + tick * 4), 0, Math.max(0, 60 - tick)]);
  let camp = null;
  // The CT keeps its eyes on the flight.
  for (let tick = 1; tick <= 200; tick++) {
    brain.frame(frameAt(tick, [player(1, 'CT', [-500, 0, 36], { own: true }), T], { bomb: flight(tick) }));
    brain.think(1);
    if (camp === null && brain.teams.CT.camp) camp = tick;
  }
  assert.ok(camp > 60, `the camp starts at tick ${camp}`);
  assert.deepEqual(brain.teams.CT.camp.bomb, BOMB);
});

test('up to 60% of the CTs camp, and with two or more one keeps the sites', () => {
  const count = (n) => {
    const ids = Array.from({ length: n }, (_, i) => i + 1);
    const brain = brainWith(ids);
    play(brain, ids, 300, ids.map((id) => [-300, id * 60, 36]), () => lies());
    return ids.filter((id) => brain.debug(id).goal === 'camp').length;
  };
  assert.deepEqual([1, 2, 3, 4, 5].map(count), [1, 1, 2, 2, 3]);
});

test('the order of the commands does not change the corners of the CTs, the posts of the Ts or the T at the bomb', () => {
  const orders = [[1, 2, 3], [1, 3, 2], [2, 1, 3], [2, 3, 1], [3, 1, 2], [3, 2, 1]];
  const plan = (side, order) => {
    const brain = side === 'T' ? createBrain({ map: plantMap(), ports: flatPorts({ half: HALF }), seed: 5 }) : brainWith([]);
    for (const id of [1, 2, 3]) brain.join(id);
    const places = new Map([[1, [side, [-240, 60, 36]]], [2, [side, [-160, -60, 36]]], [3, [side, [-800, 700, 36]]]]);
    const other = player(9, side === 'T' ? 'CT' : 'T', [1200, 0, 36]);
    stand(brain, order, places, 120, side === 'T' ? plantAt : () => ({ bomb: lies() }), 1, [other]);
    return side === 'T' ? [brain.teams.T.hold.guard, [1, 2, 3].map((id) => brain.bots.get(id).s.post.spot)] : [...brain.teams.CT.camp.posts].map(([id, p]) => [id, p.point]);
  };
  for (const side of ['T', 'CT']) for (const order of orders) assert.deepEqual(plan(side, order), plan(side, orders[0]), `${side} ${order}`);
});

test('a T that leaves the game leaves no place, no gate and no bomb behind, and a teammate takes the bomb at once', () => {
  const brain = createBrain({ map: plantMap(), ports: flatPorts({ half: HALF }), seed: 5 });
  brain.join(1);
  brain.join(2);
  const places = new Map([[1, ['T', [-240, 60, 36]]], [2, ['T', [-160, -60, 36]]]]);
  const ct = player(9, 'CT', [1200, 0, 36]);
  stand(brain, [1, 2], places, 200, plantAt, 1, [ct]);
  const { guard } = brain.teams.T.hold;
  brain.leave(guard);
  places.delete(guard);
  const [left] = places.keys();
  stand(brain, [left], places, 5, plantAt, 201, [ct]);
  for (const [kind, taken] of brain.teams.T.taken) assert.ok(!taken.has(guard), kind);
  assert.equal(brain.teams.T.hold.guard, left);
  assert.ok(flat(brain.teams.T.taken.get('watch').get(left), PLANT) < 1);
});

test('a T claims only the gates that the floor of its step sees', () => {
  const ids = [1, 2];
  const ports = flatPorts({ half: HALF });
  const brain = createBrain({ map: plantMap(), ports, seed: 5 });
  for (const id of ids) brain.join(id);
  const at = new Map(ids.map((id) => [id, [-300, id * 60, 36]]));
  const eye = (p) => [p[0], p[1], 53];
  runAll(brain, ids, 2500, () => [...ids.map((id) => player(id, 'T', at.get(id), { own: true })), player(9, 'CT', [1200, 0, 36])], plantAt, () => {
    for (const id of ids) {
      const { post } = brain.bots.get(id).s;
      const { point } = brain.debug(id);
      const o = at.get(id);
      const d = point ? flat(point, o) : 0;
      if (d > 3) for (const k of [0, 1]) o[k] += ((point[k] - o[k]) / d) * 2.4;
      if (post && point) for (const g of brain.teams.T.taken.get('angles').get(id) ?? []) assert.ok(ports.traceLine(eye(point), eye(g)) >= 1, `T ${id} at ${point}: the gate ${g}`);
    }
  });
});

test('a CT that gives up the way to its corner in an ambush leaves that corner for this bomb', () => {
  const brain = brainWith([1]);
  runAll(brain, [1], 150, () => [player(1, 'CT', [-900, 0, 36], { own: true }), T], () => ({ bomb: lies() }));
  const { camp } = brain.teams.CT;
  const { c } = brain.bots.get(1);
  const { point } = camp.posts.get(1);
  forgetGoal(c, { kind: 'hold', task: 'ambush', point });
  assert.ok(!camp.posts.has(1));
  runAll(brain, [1], 20, () => [player(1, 'CT', [-900, 0, 36], { own: true }), T], () => ({ bomb: lies() }));
  assert.ok(flat(brain.teams.CT.camp.posts.get(1).point, point) >= 90);
});

test('the meter counts the rounds with a seen drop, and those that end with it on the floor', () => {
  const brain = brainWith([]);
  const total = blankPlay();
  const meter = bombMeter(brain, () => true, total);
  const list = [{ id: 1, team: 'CT', alive: true, at: [-300, 0, 36], yaw: 0, ducked: false }, { id: 9, team: 'T', alive: true, at: [900, 0, 36], yaw: 180, ducked: false }];
  for (let k = 0; k < 10; k++) meter.sample(k / 2, list, { state: 'dropped', at: BOMB });
  meter.sample(5, list, { state: 'carried', at: null });
  for (let k = 11; k < 20; k++) meter.sample(k / 2, list, { state: 'dropped', at: [200, 200, 0] });
  meter.end('CT');
  assert.deepEqual([total.drops, total.seen, total.taken, total.rounds, total.roundsCT, total.stays, total.staysCT], [2, 2, 1, 1, 1, 1, 1]);
});

test('the Ts guard the C4 where it lies after its fall from the hand of the planter', () => {
  const brain = createBrain({ map: plantMap(), ports: flatPorts({ half: HALF }), seed: 5 });
  brain.join(1);
  const extra = (tick) => {
    const origin = [PLANT[0], PLANT[1], Math.max(0, 36 - tick * 2)];
    return { bomb: { state: 'planted', origin, explodeAt: 60, defuser: null }, events: tick === 1 ? [{ type: 'planted', at: origin }] : [] };
  };
  stand(brain, [1], new Map([[1, ['T', [-240, 60, 36]]]]), 80, extra, 1, [player(9, 'CT', [1200, 0, 36])]);
  assert.deepEqual(brain.teams.T.bomb.point, PLANT);
  assert.deepEqual(brain.teams.T.hold.bomb, PLANT);
  assert.deepEqual(brain.bots.get(1).s.post.watch, PLANT);
});

test('the last T with little health has a post at once, also at 50 ticks a second, and the scan takes the same time as at 100', () => {
  const ends = [0.01, 0.02].map((dt) => {
    const brain = createBrain({ map: plantMap(), ports: flatPorts({ half: HALF }), seed: 5 });
    brain.join(1);
    let post = null;
    let end = null;
    for (let tick = 1; tick * dt <= 5 && end === null; tick++) {
      brain.frame(frameAt(tick, [player(1, 'T', [-240, 60, 36], { own: true, health: 25 }), player(9, 'CT', [1200, 0, 36])], { dt, ...plantAt(tick) }));
      brain.think(1);
      if (post === null && brain.bots.get(1).s.post) post = tick * dt;
      if (scanned(brain.teams.T.hold.scan)) end = tick * dt;
    }
    assert.ok(post !== null && post <= 0.2, `a post after ${post} s`);
    return end;
  });
  assert.ok(ends[0] !== null && Math.abs(ends[0] - ends[1]) < 0.1, `the scan ends after ${ends} s`);
});

test('a post with no floor to step to is taken after a few tries, not chosen again in each frame', () => {
  const ports = flatPorts({ half: HALF });
  // No box moves on this level: no floor about a post is a step.
  const brain = createBrain({ map: plantMap(), ports: { ...ports, traceHull: () => 0 }, seed: 5 });
  brain.join(1);
  const posts = new Set();
  const places = new Map([[1, ['T', [-240, 60, 36]]]]);
  for (let tick = 1; tick <= 200; tick++) {
    stand(brain, [1], places, 1, plantAt, tick, [player(9, 'CT', [1200, 0, 36])]);
    if (brain.bots.get(1).s.post) posts.add(brain.bots.get(1).s.post);
  }
  assert.ok(posts.size >= 1 && posts.size <= 8, `${posts.size} choices in 2 s`);
  assert.equal(brain.teams.T.hold.queue.length, 0);
});

test('a CT on the route of its player takes no place of the camp', () => {
  const brain = brainWith([]);
  brain.join(1, { route: () => ({ x: -300, y: 0, z: 36, yaw: 0, pitch: 0, duck: false, weapon: 'ak47', bomb: false }) });
  brain.join(2);
  const places = new Map([[1, ['CT', [-300, 0, 36]]], [2, ['CT', [-600, 100, 36]]]]);
  stand(brain, [1, 2], places, 150, () => ({ bomb: lies() }), 1, [T]);
  assert.equal(brain.debug(1).route, 'on');
  assert.deepEqual([...brain.teams.CT.camp.posts.keys()], [2]);
});

test('no CT camps about a place where the C4 was only seen in its flight', () => {
  const brain = brainWith([1]);
  for (let tick = 1; tick <= 300; tick++) {
    const bomb = lies([Math.min(100, -200 + tick * 4), 0, Math.max(0, 60 - tick)]);
    brain.frame(frameAt(tick, [player(1, 'CT', [-500, 0, 36], { own: true, yaw: tick < 30 ? 0 : 180 }), T], { bomb }));
    brain.think(1);
  }
  assert.equal(brain.teams.CT.bomb.state, 'dropped');
  assert.equal(brain.teams.CT.camp, null);
});

test('a brain without a T reads no floors for the posts of the Ts', () => {
  const brain = createBrain({ map: plantMap(), ports: flatPorts({ half: HALF }), seed: 5 });
  brain.join(9);
  stand(brain, [9], new Map([[9, ['CT', [1000, 0, 36]]]]), 50, plantAt, 1, [player(1, 'T', [-240, 60, 36])]);
  assert.equal(brain.teams.T.hold, null);
});

test('a T that comes back from a defuse or gives up the way to its post has a new post in the next frame', () => {
  const brain = createBrain({ map: plantMap(), ports: flatPorts({ half: HALF }), seed: 5 });
  brain.join(1);
  const places = new Map([[1, ['T', [-240, 60, 36]]]]);
  const others = [player(9, 'CT', [1200, 0, 36])];
  const s = () => brain.bots.get(1).s;
  // Until the scan is over and nothing waits.
  let tick = 1;
  const run = (n, extra = plantAt) => {
    stand(brain, [1], places, n, extra, tick, others);
    tick += n;
  };
  run(700);
  assert.ok(s().post && scanned(brain.teams.T.hold.scan));
  run(1, (t) => ({ ...plantAt(t), events: [{ type: 'defusing', player: 9 }] }));
  for (let k = 0; k < 100 && s().lastGoal !== 'stop-defuse'; k++) run(1);
  assert.equal(s().lastGoal, 'stop-defuse');
  for (let k = 0; k < 1500 && s().lastGoal === 'stop-defuse'; k++) run(1);
  run(1);
  assert.ok(s().post, 'back from the defuse');
  // The way to the post is blocked.
  const { spot } = s().post;
  forgetGoal(brain.bots.get(1).c, { kind: 'hold', task: 'post', point: spot });
  assert.equal(s().post, null);
  run(1);
  assert.ok(s().post, 'after the give-up');
  assert.ok(flat(s().post.spot, spot) >= 90, 'another post');
});
