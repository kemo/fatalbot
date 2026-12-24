// The play about the bomb: the CTs that saw a dropped C4 (senses.js bombLook, camp.js), and the gates of a bomb (sites.js gatesOf).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBrain } from '../src/brain.js';
import { flat } from '../src/geometry.js';
import { gatesOf } from '../src/sites.js';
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
    assert.ok(flat(at.get(id), point) < 60, `CT ${id} is at its corner`);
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
  assert.ok(looks.size >= 3, `${looks.size} views`);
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
