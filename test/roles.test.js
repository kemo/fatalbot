// The jobs of a team on a level with two ways round a wall.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBrain } from '../src/brain.js';
import { distance } from '../src/geometry.js';
import { pairPlaces } from '../src/roles.js';
import { siteInfo } from '../src/sites.js';
import { tradersOf } from '../src/tactics.js';
import { flatMap, flatPorts, frameAt, player, twoFloors } from './support/flat-host.js';

const ids = [1, 2, 3, 4, 5];
const sites = [{ mins: [1200, -50, 0], maxs: [1300, 50, 72] }];
const make = (bots = ids, plans = null) => {
  const map = flatMap({ sites, size: 96, spawns: [-1200, 1400], wall: 600 });
  const brain = createBrain({ map: { ...map, plans }, ports: flatPorts({ half: 600 }), seed: 4 });
  for (const id of bots) brain.join(id, { profile: { walkShare: 0, jumpRate: 0 } });
  return brain;
};
const ts = () => ids.map((id) => player(id, 'T', [-1200, id * 40, 36], { own: true }));

test('two pairs take different ways, each with room for the second player, and one T comes late', () => {
  const brain = make();
  brain.frame(frameAt(1, ts()));
  for (const id of ids) brain.think(id);
  const { spots } = brain.teams.T.plan;
  assert.equal(new Set(spots.values()).size, 5);
  const leads = ids.filter((i) => brain.debug(i).role === 'entry');
  assert.equal(leads.length, 2);
  assert.ok(spots.get(leads[0])[1] * spots.get(leads[1])[1] < 0, 'one pair at each end of the wall');
  for (const id of leads) {
    const mate = brain.debug(id).partner;
    assert.equal(brain.debug(mate).role, 'support');
    assert.equal(brain.debug(mate).partner, id);
    const gap = distance(spots.get(id), spots.get(mate));
    assert.ok(gap >= 240 && gap < 400);
    assert.ok(brain.bots.get(id).s.goLag < brain.bots.get(mate).s.goLag);
  }
  const last = ids.find((i) => brain.debug(i).role === 'lurker');
  assert.equal(brain.debug(last).partner, null);
  assert.ok(brain.bots.get(last).s.goLag >= 2);
});

test('after the first kill the second player of a pair goes in after the first one, also with the bomb', () => {
  for (let round = 1; round <= ids.length; round++) {
    const brain = make();
    const left = new Map();
    const bomb = { state: 'carried', carrier: ids[round % ids.length] };
    for (let tick = 1; tick <= 1000 && left.size < ids.length; tick++) {
      brain.frame(frameAt(tick, [...ts(), player(8, 'CT', [1400, 0, 36], { alive: tick < 100 }), player(9, 'CT', [1400, 200, 36])],
        { number: round, bomb, events: tick === 100 ? [{ type: 'kill', killer: 1, victim: 8, weapon: 'ak47' }] : [] }));
      // The order of the commands changes nothing.
      for (const id of round % 2 ? ids : [...ids].reverse()) {
        brain.think(id);
        if (brain.bots.get(id).s.go && !left.has(id)) left.set(id, tick / 100);
      }
    }
    for (const id of ids) {
      const d = brain.debug(id);
      if (d.role !== 'support') continue;
      const wait = left.get(id) - left.get(d.partner);
      assert.ok(wait >= 0.35 && wait <= 0.85, `round ${round}: T ${id} goes ${wait.toFixed(2)} s after its partner`);
    }
  }
});

test('the two places of a pair have a short way between them, not only a short line', () => {
  const map = twoFloors(flatMap({ sites, size: 96, spawns: [-1200, 1400], wall: 600 }), 200);
  const brain = createBrain({ map, ports: flatPorts({ half: 600 }), seed: 4 });
  brain.frame(frameAt(1, ts()));
  // The place on the floor over the first one is at the best distance, and no way leads to it.
  const places = [[-600, 0, 36], [-600, 275, 236], [-900, 200, 36]];
  const roles = new Map([[1, { role: 'entry', partner: 2 }], [2, { role: 'support', partner: 1 }]]);
  const spots = pairPlaces(brain, 0, roles, places);
  assert.equal(spots.get(1)[2], spots.get(2)[2], 'one floor for the pair');
});

test('the support bot of a person waits on the way that this person takes, and goes in with them', () => {
  const run = (y, seed) => {
    const brain = createBrain({ map: flatMap({ sites, size: 96, spawns: [-1200, 1400], wall: 600 }), ports: flatPorts({ half: 600 }), seed });
    for (const id of [1, 2, 3]) brain.join(id, { profile: { walkShare: 0, jumpRate: 0 } });
    const bots = [1, 2, 3].map((id) => player(id, 'T', [-1200, id * 40, 36], { own: true }));
    const at = (origin, vx = 0) => player(8, 'T', origin, { velocity: [vx, 0, 0] });
    const step = (tick, person) => {
      brain.frame(frameAt(tick, [...bots, person]));
      for (const id of [1, 2, 3]) brain.think(id);
    };
    step(1, at([-1200, 0, 36]));
    const mate = [1, 2, 3].find((id) => brain.debug(id).partner === 8);
    const places = siteInfo(brain, 0).stage;
    const near = places.filter((p) => p[1] * y > 0).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0];
    for (let tick = 2; tick <= 450; tick++) step(tick, at(near));
    assert.equal(brain.debug(mate).goal, 'stage');
    const { spots } = brain.teams.T.plan;
    assert.equal(new Set(spots.values()).size, 3, 'each bot has its own place');
    const spot = spots.get(mate);
    step(451, at([1000, near[1], 36], -240));
    assert.equal(brain.debug(mate).goal, 'stage', 'a person who comes back from the site does not go in');
    step(452, at([1000, near[1], 36], 240));
    assert.notEqual(brain.debug(mate).goal, 'stage', 'the person goes in');
    return spot[1];
  };
  for (let seed = 1; seed <= 4; seed++) for (const y of [1, -1]) assert.ok(run(y, seed) * y > 0, `seed ${seed}: the end of the wall at the side ${y}`);
});

test('two places with no way between them are no pair: the second player shares the first place', () => {
  const map = twoFloors(flatMap({ sites, size: 96, spawns: [-1200, 1400], wall: 600 }), 200);
  const brain = createBrain({ map, ports: flatPorts({ half: 600 }), seed: 4 });
  brain.frame(frameAt(1, ts()));
  const roles = new Map([[1, { role: 'entry', partner: 2 }], [2, { role: 'support', partner: 1 }]]);
  const spots = pairPlaces(brain, 0, roles, [[-600, 0, 36], [-600, 275, 236]]);
  assert.equal(spots.get(1), spots.get(2));
});

test('preferences stay with a player across joins and rounds, but the carrier always gets support duty', () => {
  const brain = make();
  brain.frame(frameAt(1, ts()));
  const first = brain.teams.T.plan.roles;
  for (const id of ids) brain.leave(id);
  for (const id of [...ids].reverse()) brain.join(id);
  brain.frame(frameAt(2, ts(), { number: 2 }));
  assert.deepEqual(brain.teams.T.plan.roles, first);
  for (const carrier of ids) {
    brain.frame(frameAt(10 + carrier, ts(), { number: 10 + carrier, bomb: { state: 'carried', carrier } }));
    assert.equal(brain.debug(carrier).role, 'support');
    assert.equal(brain.debug(brain.debug(carrier).partner).role, 'entry');
  }
});

test('a support player walks behind a running person and never waits for them', () => {
  const brain = make([1]);
  const step = (tick, x, vx, alive = true, left = 100) => {
    const person = player(8, 'T', [x, 0, 36], { velocity: [vx, 0, 0], alive });
    const frame = frameAt(tick, [player(1, 'T', [-1200, 0, 36], { own: true }), person]);
    frame.round.timeLeft = left;
    brain.frame(frame);
    return !!brain.think(1).walk;
  };
  assert.equal(step(1, -1120, 240), true);
  assert.equal(brain.debug(1).partner, 8);
  assert.equal(step(2, -1120, 0), false);
  assert.equal(step(3, -1120, -240), false);
  assert.equal(step(4, -880, 240), false);
  assert.equal(step(5, -1120, 240, true, 10), false);
  assert.equal(step(6, -1120, 240, false), false);
});

test('a partner has first choice for a close trade only with a call and within reach', () => {
  const brain = make();
  const players = ts();
  brain.frame(frameAt(1, players));
  const victim = ids.find((id) => brain.debug(id).role === 'entry');
  const mate = brain.debug(victim).partner;
  const death = { victim, at: [-1200, 0, 36], time: 1, point: null };
  const second = players.find((p) => p.id === mate);
  second.origin = [-1200, 220, 36];
  brain.frame(frameAt(100, players));
  assert.deepEqual(tradersOf(brain, 'T', death), []);
  death.point = [-1000, 20, 36];
  assert.equal(tradersOf(brain, 'T', death)[0], mate);
  second.origin = [-1200, 1100, 36];
  brain.frame(frameAt(101, players));
  assert.ok(!tradersOf(brain, 'T', death).includes(mate));
});

test('one CT keeps the site, one takes a wider post within reach, and a dead CT takes no post', () => {
  const brain = make([1, 2, 3]);
  const cts = [1, 2, 3].map((id) => player(id, 'CT', [1400, id * 50, 36], { own: true, alive: id !== 3 }));
  brain.frame(frameAt(1, cts));
  const posts = brain.teams.CT.plan.posts;
  assert.equal(posts.size, 2);
  const anchor = [1, 2].find((id) => brain.debug(id).role === 'anchor');
  const rotate = 3 - anchor;
  assert.equal(brain.debug(rotate).role, 'rotator');
  assert.ok(siteInfo(brain, 0).outer.some((p) => p.point === posts.get(rotate).point));
  assert.ok(distance(posts.get(anchor).point, posts.get(rotate).point) <= 960);
  brain.think(rotate);
  assert.deepEqual(brain.debug(rotate).point, posts.get(rotate).point);
});

test('a recorded formation keeps its own places and timing', () => {
  const points = [[-640, 0, 36, 90], [-640, 96, 36, 180]];
  const brain = make([1, 2], { T: [{ points, site: 0, share: 1, won: 1, te: 50 }] });
  brain.frame(frameAt(1, ts().slice(0, 2)));
  assert.equal(brain.debug(1).role, null);
  assert.equal(brain.teams.T.plan.te, 50);
  assert.deepEqual(new Set(brain.teams.T.plan.spots.values()), new Set(points));
});

test('the more aggressive profile takes the lead, and rotates first when the two ways are close', () => {
  const sites = [{ mins: [450, 350, 0], maxs: [550, 450, 72] }, { mins: [450, -450, 0], maxs: [550, -350, 72] }];
  const brain = createBrain({ map: flatMap({ sites, size: 56, spawns: [-800, 600] }), ports: flatPorts({ half: -1 }) });
  const attack = make([]);
  for (const [id, aggression] of [[1, 0], [2, 0.3], [3, 0.6]]) {
    brain.join(id, { profile: { aggression } });
    attack.join(id, { profile: { aggression } });
  }
  attack.frame(frameAt(1, ts().slice(0, 3)));
  assert.equal(attack.debug(3).role, 'entry');
  const players = [[500, 350, 36], [500, -400, 36], [500, 450, 36]].map((p, i) => player(i + 1, 'CT', p, { own: true, yaw: 180 }));
  for (let tick = 1; tick <= 200; tick++) {
    brain.frame(frameAt(tick, [...players, player(9, 'T', [200, -400, 36])]));
    for (const p of players) brain.think(p.id);
  }
  assert.equal(brain.debug(1).role, 'anchor');
  assert.equal(brain.debug(3).role, 'rotator');
  assert.equal(brain.teams.CT.plan.leans.get(3)?.site, 1);
  assert.equal(brain.teams.CT.plan.leans.has(1), false);
});

test('a follower with no floor beside the path leaves a gap and resumes when the leader clears', () => {
  const brain = createBrain({
    map: flatMap({ size: 64, wall: 64 }),
    ports: flatPorts({ half: 64, floor: (x, y) => Math.abs(y) < 24 }),
  });
  brain.join(1);
  const step = (tick, x, speed) => {
    const players = [
      player(1, 'T', [128, 0, 36], { own: true }),
      player(2, 'T', [x, 0, 36], { velocity: [speed, 0, 0] }),
      player(3, 'CT', [800, 0, 36]),
    ];
    brain.frame(frameAt(tick, players));
    const point = [768, 0, 36];
    brain.bots.get(1).s.task = { kind: 'hunt', point, watch: point, until: 10 };
    const cmd = brain.think(1);
    return Math.hypot(cmd.forward, cmd.side);
  };
  for (let i = 1; i <= 3; i++) step(i, 180, 200);
  assert.equal(step(4, 180, 200), 0);
  assert.ok(step(5, 268, 200) > 0.9);
  assert.ok(step(20, 180, 0) > 0.9);
});

test('the T with the AWP has no partner: it waits alone and goes in late', () => {
  for (const awp of ids) {
    const brain = make();
    const team = ts();
    team.find((p) => p.id === awp).own.weapons = { knife: {}, awp: { clip: 10, reserve: 30 } };
    brain.frame(frameAt(1, team));
    for (const id of ids) brain.think(id);
    const { spots } = brain.teams.T.plan;
    if (brain.teams.T.plan.rush) continue;
    assert.equal(brain.debug(awp).role, 'lurker');
    assert.equal(brain.debug(awp).partner, null);
    assert.equal(ids.filter((id) => brain.debug(id).role === 'entry').length, 2, 'the other four form two pairs');
    assert.ok(ids.every((id) => id === awp || distance(spots.get(id), spots.get(awp)) >= 200), 'its place is away from the others');
  }
});

test('the T that will buy the AWP waits alone in each round, not only in the first one', () => {
  const brain = make();
  let seen = 0;
  for (let number = 1; number <= 8; number++) {
    const team = ts();
    for (const p of team) Object.assign(p.own, { money: p.id === 3 ? 12000 : 9000, canBuy: true, weapons: { knife: {}, glock18: { clip: 20, reserve: 40 } } });
    for (let tick = 0; tick < 300; tick += 20) {
      brain.frame(frameAt(number * 1000 + tick, team, { number, phase: 'freeze' }));
      for (const id of ids) brain.think(id);
    }
    if (brain.teams.T.plan.rush) continue;
    assert.equal(brain.debug(3).role, 'lurker', `round ${number}`);
    seen++;
  }
  assert.ok(seen >= 5, `${seen} rounds with no rush`);
});
