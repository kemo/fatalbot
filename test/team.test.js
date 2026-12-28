// The team layer on the flat test map: the ways into a site, the posts, the anchors and the rotation.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBrain } from '../src/brain.js';
import { flat } from '../src/geometry.js';
import { siteOf } from '../src/senses.js';
import { huntersOf } from '../src/tactics.js';
import { choosePost, nearestSite, postSpots, siteInfo, stagePlaces, stageSpots } from '../src/sites.js';
import { flatMap, flatPorts, frameAt, player, twoFloors } from './support/flat-host.js';

// A wide floor with no wall in it: the Ts spawn in the west, two sites lie in the east.
const SITES = [{ mins: [450, 350, 0], maxs: [550, 450, 72] }, { mins: [450, -450, 0], maxs: [550, -350, 72] }];
const map = () => flatMap({ sites: SITES, size: 56, spawns: [-800, 600] });
const open = () => flatPorts({ half: -1 });
const fresh = (ids) => {
  const brain = createBrain({ map: map(), ports: open(), seed: 11 });
  for (const id of ids) brain.join(id);
  return brain;
};

// A place over the picture of every player on the floor: an enemy that nobody sees.
const ABOVE = [0, 0, 6000];

test('a site has a way in from the attackers and posts that watch it', () => {
  const brain = fresh([]);
  const info = siteInfo(brain, 0);
  assert.ok(info.entries.length >= 1, 'a way in');
  for (const e of info.entries) assert.ok(flat(e, info.mid) >= 600 && flat(e, info.mid) < 800, 'the way in is named at its distance from the site');
  assert.ok(info.posts.length >= 3, 'some posts');
  for (const p of info.posts) assert.ok(p.sees.some(Boolean) && flat(p.point, info.mid) <= 800);
});

test('the defenders of a site take posts apart from each other', () => {
  const brain = fresh([]);
  const taken = [];
  for (let i = 0; i < 3; i++) {
    const post = choosePost(brain, 0, taken, 0);
    assert.ok(post?.point && post.watch, 'a post with a way in to watch');
    for (const t of taken) assert.ok(flat(t, post.point) >= 120, 'not on a teammate');
    taken.push(post.point);
  }
});

const cts = () => [player(1, 'CT', [600, 100, 36], { own: true }), player(2, 'CT', [600, -100, 36], { own: true })];

test('each CT gets a post of its site, and holds it', () => {
  const brain = fresh([1, 2]);
  brain.frame(frameAt(1, [...cts(), player(9, 'T', [-800, 0, 36])]));
  const plan = brain.teams.CT.plan;
  assert.deepEqual([plan.posts.get(1).site, plan.posts.get(2).site], [0, 1]);
  brain.think(1);
  assert.equal(brain.debug(1).goal, 'site');
  assert.deepEqual(brain.debug(1).point, plan.posts.get(1).point);
});

test('a CT that hears steps far off keeps its post', () => {
  const brain = fresh([1, 2]);
  const runner = (tick) => {
    const e = player(9, 'T', [-300 + tick, 200, 36]);
    e.velocity = [250, 0, 0];
    return e;
  };
  let post = null;
  // The CT stands on its post and looks away; the T runs 800 units off, in the open, behind its back.
  for (let tick = 1; tick <= 200; tick++) {
    if (tick === 1) {
      brain.frame(frameAt(1, [...cts(), runner(1)]));
      post = brain.teams.CT.plan.posts.get(1).point;
    }
    const me = player(1, 'CT', post, { own: true, yaw: 0 });
    brain.frame(frameAt(tick + 1, [me, cts()[1], runner(tick)]));
    brain.think(1);
  }
  const d = brain.debug(1);
  assert.ok(d.goal === 'ambush' || d.goal === 'site', `it holds (${d.goal})`);
  // The post, or one of the floors about it that it steps between (within 176 units).
  assert.ok(d.point === null || flat(d.point, post) <= 176, 'at its post, not on a run at the enemy');
});

test('the CTs rotate to the site where the team sees the attack', () => {
  const brain = fresh([1, 2]);
  // Three Ts stand before site 0, in the view of the CT there.
  const ts = () => [player(7, 'T', [200, 380, 36]), player(8, 'T', [200, 420, 36]), player(9, 'T', [200, 460, 36])];
  for (let tick = 1; tick <= 300; tick++) {
    const a = player(1, 'CT', [500, 400, 36], { own: true, yaw: 180 });
    const b = player(2, 'CT', [500, -400, 36], { own: true, yaw: 180 });
    brain.frame(frameAt(tick, [a, b, ...ts()]));
    brain.think(1);
    brain.think(2);
  }
  assert.equal(brain.teams.CT.plan.rotate?.site, 0);
  // The CT of the other site goes to a post of the attacked one (on the call it watches the enemy on its way).
  const d = brain.debug(2);
  assert.ok(d.goal === 'rotate' || d.goal === 'ambush', d.goal);
  assert.ok(flat(d.point, siteInfo(brain, 0).mid) <= 800, 'to a post of the attacked site');
  assert.ok(flat(d.point, siteInfo(brain, 1).mid) > 400, 'away from its own site');
});

test('a rotation of the whole team ends: the CTs go to the other site when the attack shows there, and home when all is quiet', () => {
  const brain = fresh([1, 2, 3]);
  const at = { 1: [500, 400, 36], 2: [500, -400, 36], 3: [560, 330, 36] };
  const plan = () => brain.teams.CT.plan;
  const go = (from, to, ts) => {
    for (let tick = from; tick <= to; tick++) {
      brain.frame(frameAt(tick, [...[1, 2, 3].map((id) => player(id, 'CT', at[id], { own: true, yaw: 180 })), ...ts.map((p, i) => player(7 + i, 'T', p))]));
      for (const id of [1, 2, 3]) brain.think(id);
    }
  };
  const before = (k, i) => [siteInfo(brain, k).mid[0] - 300, siteInfo(brain, k).mid[1] + i * 60, 36];
  go(1, 300, [before(0, 0), before(0, 1), [1400, 0, 36]]);
  assert.equal(plan().rotate?.site, 0, 'the attack at site 0');
  go(301, 1300, [before(1, 0), before(1, 1), before(1, 2)]);
  assert.equal(plan().rotate?.site, 1, 'it was a fake: the attack is at site 1');
  const quiet = [[1400, 0, 36], [1400, 60, 36], [1400, 120, 36]];
  go(1301, 1300 + 1800, quiet);
  assert.equal(plan().rotate?.site, 1, 'not yet home after 18 s');
  go(1301 + 1800, 1300 + 2200, quiet);
  assert.equal(plan().rotate, null, 'nobody at site 1 for 20 s');
  for (const id of [1, 2, 3]) {
    assert.equal(brain.debug(id).goal, 'site');
    assert.ok(flat(brain.debug(id).point, siteInfo(brain, plan().posts.get(id).site).mid) <= 800, `CT ${id} is at its own site`);
  }
});

test('one T seen at a site brings a defender of the other site over, one stays, and it goes back when the site is quiet', () => {
  const brain = fresh([1, 2, 3]);
  const at = { 1: [500, 400, 36], 2: [500, -400, 36], 3: [560, 330, 36] };
  const frame = (tick, extra = []) => {
    brain.frame(frameAt(tick, [...[1, 2, 3].map((id) => player(id, 'CT', at[id], { own: true, yaw: 180 })), ...extra]));
    for (const id of [1, 2, 3]) brain.think(id);
  };
  frame(1);
  const plan = brain.teams.CT.plan;
  const home = (id) => plan.posts.get(id).site;
  const two = [1, 2, 3].filter((id) => home(id) === home(1));
  assert.equal(two.length, 2, 'two defenders at one site, one at the other');
  const other = 1 - home(1);
  const mid = siteInfo(brain, other).mid;
  // One T stands before the other site, in the view of the CTs.
  for (let tick = 2; tick <= 400; tick++) frame(tick, [player(7, 'T', [mid[0] - 300, mid[1], 36])]);
  assert.equal(plan.rotate, null, 'one T is no attack of the team');
  const gone = two.filter((id) => plan.leans.get(id)?.site === other);
  assert.equal(gone.length, 1, 'one of the two goes over, one stays');
  const d = brain.debug(gone[0]);
  assert.ok(d.goal === 'rotate' || d.goal === 'ambush', d.goal);
  assert.ok(flat(d.point, mid) <= 800, 'to a post of the site with the T');
  // The T is out of sight, behind their backs: LEAN_SECONDS later the defender has its own post again.
  for (let tick = 401; tick <= 400 + 30 * 100; tick++) frame(tick, [player(7, 'T', [1400, 0, 36])]);
  assert.equal(plan.leans.size, 0);
  assert.equal(brain.debug(gone[0]).goal, 'site');
  assert.ok(flat(brain.debug(gone[0]).point, siteInfo(brain, home(1)).mid) <= 800, 'back at its own site');
});

// de_nuke: one site lies over the other. Here the lower one is nearer on the level to every point of the test.
const RISE = 352;
const overMap = () => twoFloors(flatMap({ sites: [{ mins: [450, -50, 0], maxs: [550, 50, 72] }, { mins: [450, 82, RISE], maxs: [550, 182, RISE + 72] }], size: 56, spawns: [-800, 600] }), RISE);

test('with one site over the other, the site of a point is the one of its floor', () => {
  const brain = createBrain({ map: overMap(), ports: open(), seed: 11 });
  // In the box of the upper site, and beside it: the middle of the lower one is nearer on the level.
  for (const point of [[500, 84, RISE], [500, 40, RISE], [500, -100, RISE + 36]]) assert.equal(siteOf(brain, point), 1, `${point}`);
  for (const point of [[500, 40, 0], [500, 120, 0], [500, 300, 36]]) assert.equal(siteOf(brain, point), 0, `${point}`);
  assert.equal(nearestSite(brain, [500, 40, RISE + 36], (k) => k !== 1), 0, 'only of the sites that the caller takes');
  assert.equal(nearestSite(brain, [500, 40, RISE + 36], () => false), -1);
});

test('a site off the graph does not win by its level distance over a site with a way', () => {
  // Site 0 on the floor in the west; site 1 lies east of the floor's edge, out of reach of every floor.
  const sites = [{ mins: [-350, -50, 0], maxs: [-250, 50, 72] }, { mins: [560, -30, 0], maxs: [620, 30, 72] }];
  const brain = createBrain({ map: flatMap({ sites, size: 24 }), ports: open(), seed: 11 });
  assert.equal(nearestSite(brain, [340, 0, 36]), 0);
  assert.equal(nearestSite(brain, [340, 0, 36], (k) => k === 1), 1, 'the level distance when no taken site has a way');
});

test('with one site over the other, the CTs rotate to the floor of the Ts that they see', () => {
  const brain = createBrain({ map: overMap(), ports: open(), seed: 11 });
  for (const id of [1, 2, 3, 4]) brain.join(id);
  const cts4 = [1, 2, 3, 4].map((id) => player(id, 'CT', [600, -300 + id * 100, RISE + 36], { own: true, yaw: 180 }));
  const ts = [7, 8, 9].map((id) => player(id, 'T', [400, -700 + id * 80, RISE + 36]));
  for (let tick = 1; tick <= 600 && !brain.teams.CT.plan?.rotate; tick++) {
    brain.frame(frameAt(tick, [...cts4, ...ts]));
    for (const id of [1, 2, 3, 4]) brain.think(id);
  }
  assert.equal(brain.teams.CT.plan.rotate?.site, 1);
});

test('a CT that comes into a round after its start takes a post at the site nearer to it', () => {
  // The bot of a replay: it takes over for a player in the middle of a round, with no post of the round's plan.
  const brain = createBrain({ map: map(), ports: flatPorts({ half: -1 }), seed: 5 });
  brain.join(1);
  const frame = (tick, list) => brain.frame(frameAt(tick, list));
  const first = player(1, 'CT', [600, 0, 36], { own: true });
  frame(1, [first, player(2, 'CT', [500, -300, 36]), player(9, 'T', [-800, 0, 36])]);
  brain.think(1);
  assert.equal(brain.teams.CT.plan.posts.has(2), false, 'the plan of the round knows only the bots of its start');
  brain.join(2);
  frame(300, [first, player(2, 'CT', [500, -300, 36], { own: true }), player(9, 'T', [-800, 0, 36])]);
  brain.think(2);
  const post = brain.teams.CT.plan.posts.get(2);
  assert.ok(post?.point, 'it has a post now');
  assert.equal(post.site, 1, 'at the site nearer to it');
  assert.equal(brain.debug(2).goal, 'site');
});

test('where the attackers come to a site first, the defenders take posts that they reach unseen', () => {
  // The site lies in the open, near the end of the wall (x = 320, y from -200 to 200). The CTs spawn behind the wall.
  const sites = [{ mins: [220, 410, 0], maxs: [300, 510, 72] }];
  const ports = flatPorts();
  const brain = createBrain({ map: flatMap({ sites, size: 40, spawns: [-600, 420] }), ports, seed: 3 });
  const info = siteInfo(brain, 0);
  const seenFromSpawn = (p) => ports.traceLine([-600, 0, 53], [p[0], p[1], p[2] + 17]) >= 1;
  const late = info.posts.filter((p) => p.late);
  const inTime = info.posts.filter((p) => !p.late);
  assert.ok(late.length >= 3 && late.every((p) => seenFromSpawn(p.point)), 'a post in the open is late: an attacker sees it from the spawn');
  assert.ok(inTime.length >= 2, 'posts in time');
  for (const p of inTime) {
    assert.ok(!seenFromSpawn(p.point), 'a post in time lies behind the wall');
    assert.ok(ports.traceLine([p.point[0], p.point[1], 53], [info.mid[0], info.mid[1], 53]) >= 1 || p.sees.some(Boolean), 'and sees the site or a way in');
  }
  const taken = [];
  for (let i = 0; i < 2; i++) {
    const post = choosePost(brain, 0, taken, 0.5, true);
    assert.ok(!seenFromSpawn(post.point) && post.watch, 'from their spawn the defenders take the posts in time');
    taken.push(post.point);
  }
  // Later in a round (a rotation, a bot that takes over) the race from the spawns is over: a post near the site.
  assert.ok(flat(choosePost(brain, 0, [], 0.5).point, info.mid) <= 800);
});

test('the carrier in the site plants once the site is quiet, and at once when it is alone or the clock is short', () => {
  // The site lies west of the wall (x = 320, y from -200 to 200). The carrier stands in it; a teammate stands
  // past the wall's end and sees the CT east of the wall. The carrier does not see that CT.
  const sites = [{ mins: [200, -50, 0], maxs: [300, 50, 72] }];
  const bomb = { state: 'carried', carrier: 1, origin: null, explodeAt: null, defuser: null, arming: null };
  const play = ({ enemy, mate = true, timeLeft = 100 }) => {
    const brain = createBrain({ map: flatMap({ sites, size: 40, spawns: [-600, 500] }), ports: flatPorts(), seed: 5 });
    brain.join(1);
    brain.join(2);
    for (let tick = 1; tick <= 300; tick++) {
      const list = [player(1, 'T', [250, 0, 36], { own: true, yaw: 90 }), player(9, 'CT', enemy)];
      if (mate) list.push(player(2, 'T', [250, 300, 36], { own: true, yaw: -30 }));
      const frame = frameAt(tick, list, { bomb });
      frame.round.timeLeft = timeLeft;
      brain.frame(frame);
      brain.think(1);
      if (mate) brain.think(2);
    }
    return brain.debug(1).goal;
  };
  const seenByMate = [500, 150, 36];
  const farAway = [500, -600, 36];
  assert.notEqual(play({ enemy: seenByMate }), 'plant', 'a teammate sees an enemy near the site: no plant yet');
  assert.equal(play({ enemy: farAway }), 'plant', 'nobody sees an enemy: the plant');
  assert.equal(play({ enemy: seenByMate, timeLeft: 30 }), 'plant', 'the clock is short: the plant');
  assert.equal(play({ enemy: seenByMate, mate: false }), 'plant', 'alone it plants: it does not see that enemy');
});

test('the Ts wait out of the sight of the posts on their way, and go at a second of the round', () => {
  // The site lies far east of the wall (x = 320, y from -600 to 600); the Ts come from the west, round its end.
  const sites = [{ mins: [1200, -50, 0], maxs: [1300, 50, 72] }];
  const ports = flatPorts({ half: 600 });
  const make = (seed) => {
    const brain = createBrain({ map: flatMap({ sites, size: 96, spawns: [-1200, 1400], wall: 600 }), ports, seed });
    brain.join(1);
    brain.join(2);
    return brain;
  };
  const brain = make(4);
  const info = siteInfo(brain, 0);
  const places = stagePlaces(brain, 0);
  const sees = (a, b) => ports.traceLine([a[0], a[1], 53], [b[0], b[1], 53]) >= 1;
  assert.ok(places.length >= 2, 'places to wait at');
  for (const p of places) {
    assert.ok(!sees(p, info.mid), 'a place does not see the site');
    assert.ok(info.posts.every((post) => !sees(post.point, p)), 'and no post sees it');
  }
  // Both Ts get a place, and the plan a second of the players' range.
  const ts = (at) => [player(1, 'T', at[0], { own: true }), player(2, 'T', at[1], { own: true }), player(9, 'CT', [1400, 0, 36])];
  brain.frame(frameAt(1, ts([[-1200, 0, 36], [-1200, 64, 36]])));
  const plan = brain.teams.T.plan;
  assert.ok(plan.te >= 18 && plan.te <= 75, `the second of the plan (${plan.te})`);
  assert.ok(plan.spots.get(1) && plan.spots.get(2));
  // At its place before the second, a T waits; after the second it goes to the site.
  const goalAt = (seconds) => {
    const b = make(4);
    let goal = null;
    for (let tick = 1; tick <= seconds * 100; tick += 10) {
      b.frame(frameAt(tick, ts([b.teams.T.plan?.spots.get(1) ?? [-1200, 0, 36], b.teams.T.plan?.spots.get(2) ?? [-1200, 64, 36]])));
      b.think(1);
      goal = b.debug(1).goal;
    }
    return goal;
  };
  assert.equal(goalAt(10), 'stage');
  assert.notEqual(goalAt(80), 'stage');
  // The first kill of the round ends the wait: a T goes within 8 s of it, long before the plan's second.
  const afterKill = (seconds) => {
    const b = make(4);
    let goal = null;
    for (let tick = 1; tick <= seconds * 100; tick += 10) {
      const events = tick === 501 ? [{ type: 'kill', victim: 8, killer: 2 }] : [];
      const players = [...ts([b.teams.T.plan?.spots.get(1) ?? [-1200, 0, 36], b.teams.T.plan?.spots.get(2) ?? [-1200, 64, 36]]), player(8, 'CT', [1400, 200, 36], { alive: tick < 501 })];
      b.frame(frameAt(tick, players, { events }));
      b.think(1);
      goal = b.debug(1).goal;
    }
    return goal;
  };
  assert.equal(afterKill(6), 'stage', 'it waits right after the kill');
  assert.notEqual(afterKill(14), 'stage', 'and goes within 8 s of it');
});

test('a CT that holds its post steps between the floors about it', () => {
  // A CT at its post for 60 s, with no enemy alive to see. Each frame puts it on the floor that it wants to stand on.
  const brain = fresh([1, 2]);
  const floors = [];
  let post = null;
  for (let tick = 1; tick <= 6000; tick++) {
    const at = brain.debug(1)?.point ?? [600, 100, 36];
    brain.frame(frameAt(tick, [player(1, 'CT', at, { own: true, yaw: 180 }), cts()[1], player(9, 'T', [-800, 0, 36], { alive: false })]));
    post ??= brain.teams.CT.plan.posts.get(1);
    brain.think(1);
    const point = brain.debug(1).point;
    if (tick > 300 && point && !floors.some((f) => flat(f, point) < 8)) floors.push(point);
  }
  const spots = postSpots(fresh([]), post.site, post.point);
  assert.ok(spots.length >= 2, 'floors about the post');
  assert.ok(floors.length >= 3, `it stood on ${floors.length} floors in 60 s`);
  for (const f of floors) assert.ok(flat(f, post.point) < 8 || spots.some((p) => flat(p, f) < 8), 'each is the post or a floor about it');
  for (const p of spots) assert.ok(flat(p, post.point) >= 48 && flat(p, post.point) <= 176);
});

test('the floors about a waiting place of the Ts are as hidden as the place', () => {
  const sites = [{ mins: [1200, -50, 0], maxs: [1300, 50, 72] }];
  const ports = flatPorts({ half: 600 });
  const brain = createBrain({ map: flatMap({ sites, size: 96, spawns: [-1200, 1400], wall: 600 }), ports, seed: 4 });
  const info = siteInfo(brain, 0);
  const sees = (a, b) => ports.traceLine([a[0], a[1], 53], [b[0], b[1], 53]) >= 1;
  let all = 0;
  for (const place of stagePlaces(brain, 0)) {
    for (const p of stageSpots(brain, 0, place)) {
      all++;
      assert.ok(!sees(p, info.mid) && info.posts.every((post) => !sees(post.point, p)), 'no post and no site sees the floor');
      assert.ok(flat(p, place) <= 176);
    }
  }
  assert.ok(all >= 2, 'some floors');
  assert.deepEqual(stageSpots(brain, 0, [0, 0, 36]), [], 'a place that is none of the level has none');
});

test('with no enemy left and a teammate at the bomb, a CT has free time: it runs about with the knife out', () => {
  const bombAt = [500, 400, 36];
  /** Runs 4 s; from second 1 on the T is dead and the bomb is down, with `defuser` at it. Returns the last command and goal of CT 1. */
  const play = (defuser, { tDies = true } = {}) => {
    const brain = fresh([1, 2]);
    let cmd = null;
    for (let tick = 1; tick <= 400; tick++) {
      const late = tick > 100;
      const players = [
        player(1, 'CT', [600, 100, 36], { own: true, yaw: 180 }), player(2, 'CT', [520, 400, 36], { own: true }),
        // The T stands behind the CTs' backs, far off, and then dies.
        player(9, 'T', [850, -800, 36], { alive: !(late && tDies) }),
      ];
      const bomb = late ? { state: 'planted', carrier: null, origin: bombAt, explodeAt: 40, defuser, arming: null } : null;
      brain.frame(frameAt(tick, players, { bomb, events: tick === 101 ? [{ type: 'planted', at: bombAt }] : [] }));
      cmd = brain.think(1);
      brain.think(2);
    }
    return { cmd, goal: brain.debug(1).goal, point: brain.debug(1).point };
  };
  const free = play(2);
  assert.equal(free.goal, 'free');
  assert.ok(free.point && flat(free.point, [600, 100, 36]) >= 250, 'a floor to run to');
  assert.ok(Math.hypot(free.cmd.forward, free.cmd.side) > 0.9, 'it runs');
  assert.equal(free.cmd.weapon, 'knife');
  // With the T alive the CT has no free time.
  assert.notEqual(play(2, { tDies: false }).goal, 'free');
  // The CT at the bomb goes on with it.
  assert.notEqual(play(1).goal, 'free');
});

test('after a plant the CTs give the retake up by the count of players: a team call, not a rule of the clock', () => {
  const bombAt = [500, 400, 36];
  /** One CT, 1300 units from a bomb that it saw planted, with 36 s left, against `ts` Ts. Returns its goal after 3 s. */
  const play = (seed, ts) => {
    const brain = createBrain({ map: map(), ports: open(), seed });
    brain.join(1);
    for (let tick = 1; tick <= 400; tick++) {
      const late = tick > 100;
      const players = [player(1, 'CT', [600, -900, 36], { own: true, yaw: 90 }), ...Array.from({ length: ts }, (_, i) => player(7 + i, 'T', [1400, 900 + 64 * i, 36]))];
      const bomb = late ? { state: 'planted', carrier: null, origin: bombAt, explodeAt: 40, defuser: null, arming: null } : null;
      brain.frame(frameAt(tick, players, { bomb, events: tick === 101 ? [{ type: 'planted', at: bombAt }] : [] }));
      brain.think(1);
    }
    return brain.debug(1);
  };
  const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const alone = seeds.map((seed) => play(seed, 3));
  const saved = alone.filter((d) => d.goal === 'save');
  assert.ok(saved.length >= 1 && saved.length < seeds.length, `against three Ts some teams save and some play on (${saved.length} of ${seeds.length})`);
  for (const d of saved) assert.ok(flat(d.point, bombAt) >= 1300, 'a saver goes away from the bomb, or stays where it is');
  // One against one is a round to play.
  for (const seed of seeds) assert.notEqual(play(seed, 1).goal, 'save');
});

test('a CT that saves and stands does not look at the bomb through a wall', () => {
  const bombAt = [-850, 0, 36];
  // A wall with no way round it: no floor shows an enemy that comes from the bomb.
  const ports = flatPorts({ half: 2000 });
  let stands = 0;
  let stares = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const brain = createBrain({ map: flatMap({ sites: SITES, size: 56, spawns: [-800, 600], wall: 2000 }), ports, seed });
    brain.join(1);
    const at = [700, 0, 36];
    let yaw = 90;
    let pitch = 0;
    for (let tick = 1; tick <= 900; tick++) {
      const late = tick > 100;
      const ts = [7, 8, 9].map((id, i) => player(id, 'T', [-1400, 900 + 64 * i, 6000]));
      const bomb = late ? { state: 'planted', carrier: null, origin: bombAt, explodeAt: 40, defuser: null, arming: null } : null;
      brain.frame(frameAt(tick, [player(1, 'CT', at, { own: true, yaw, pitch }), ...ts], { bomb, events: tick === 101 ? [{ type: 'planted', at: bombAt }] : [] }));
      const cmd = brain.think(1);
      ({ yaw, pitch } = cmd);
      // The body moves as the command says, at 250 units a second.
      const a = (yaw * Math.PI) / 180;
      at[0] += (Math.cos(a) * cmd.forward + Math.sin(a) * cmd.side) * 2.5;
      at[1] += (Math.sin(a) * cmd.forward - Math.cos(a) * cmd.side) * 2.5;
      if (tick < 300 || brain.debug(1).goal !== 'save' || Math.hypot(cmd.forward, cmd.side) > 0.1 || ports.traceLine(at, bombAt) >= 1) continue;
      stands++;
      const off = yaw - (Math.atan2(bombAt[1] - at[1], bombAt[0] - at[0]) * 180) / Math.PI;
      if (Math.abs(((off + 900) % 360) - 180) < 5) stares++;
    }
  }
  assert.ok(stands > 100, `some CTs save and stand (${stands} ticks)`);
  assert.ok(stares / stands < 0.05, `the view is on the hidden bomb in ${stares} of ${stands} ticks`);
});

test('in retakes a CT gives the round up only where no defuse can end in time: no save against three Ts, and a run from a lost bomb', () => {
  const bombAt = [500, 400, 36];
  /** One CT 1300 units from the bomb against `ts` Ts, the bomb `left` s from its blast. Returns its goal after 3 s. */
  const play = (seed, ts, left, retake) => {
    const brain = createBrain({ map: map(), ports: open(), seed, retake });
    brain.join(1);
    for (let tick = 1; tick <= 400; tick++) {
      const late = tick > 100;
      const players = [player(1, 'CT', [600, -900, 36], { own: true, yaw: 90 }), ...Array.from({ length: ts }, (_, i) => player(7 + i, 'T', [1400, 900 + 64 * i, 36]))];
      const bomb = late ? { state: 'planted', carrier: null, origin: bombAt, explodeAt: 1 + left, defuser: null, arming: null } : null;
      brain.frame(frameAt(tick, players, { bomb, events: tick === 101 ? [{ type: 'planted', at: bombAt }] : [] }));
      brain.think(1);
    }
    return brain.debug(1);
  };
  const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  assert.ok(seeds.some((seed) => play(seed, 3, 40, false).goal === 'save'), 'without the option some teams save');
  for (const seed of seeds) assert.notEqual(play(seed, 3, 40, true).goal, 'save');
  // 1300 units of a straight run and a defuse take 14.8 s. With 15.2 s left only the retake still tries it.
  assert.equal(play(1, 1, 18.2, false).goal, 'escape');
  assert.equal(play(1, 1, 18.2, true).goal, 'defuse');
  // With less than that nobody can end it.
  assert.equal(play(1, 1, 17, true).goal, 'escape');
  assert.equal(play(1, 1, 4, true).goal, 'escape');
});

test('a round that is over is free time, and a round with no enemy from its start is not', () => {
  const brain = fresh([1, 2]);
  const at = (tick, phase) => brain.frame(frameAt(tick, [...cts(), player(9, 'T', [850, -800, 36])], { phase }));
  for (let tick = 1; tick <= 50; tick++) { at(tick, 'live'); brain.think(1); }
  assert.notEqual(brain.debug(1).goal, 'free');
  for (let tick = 51; tick <= 100; tick++) { at(tick, 'over'); brain.think(1); }
  assert.equal(brain.debug(1).goal, 'free');
  // No enemy was ever alive (a level with nobody on the other side): the CT holds its post.
  const alone = fresh([1, 2]);
  for (let tick = 1; tick <= 50; tick++) {
    alone.frame(frameAt(tick, [...cts(), player(9, 'T', [-800, 0, 36], { alive: false })]));
    alone.think(1);
  }
  assert.equal(alone.debug(1).goal, 'site');
});

test('a player that waits for a known enemy steps between floors, and plants its feet when that enemy is close', () => {
  // A T with no post hears an enemy run behind the wall (x = 320, y from -600 to 600), and waits for it or goes
  // for it. `x`: where the enemy runs. Returns the floors of the first seed that draws a long wait.
  const sites = [{ mins: [1200, -50, 0], maxs: [1300, 50, 72] }];
  const flats = flatPorts({ half: 600 });
  // `up`: the enemy runs on a second floor, that high over the first. The slab between them stops a line.
  const wait = (x, up = 0) => {
    const ports = { ...flats, traceLine: (a, b, out) => ((a[2] - 150) * (b[2] - 150) < 0 ? 0.5 : flats.traceLine(a, b, out)) };
    const level = flatMap({ sites, size: 96, spawns: [-1200, 1400], wall: 600 });
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const brain = createBrain({ map: up ? twoFloors(level, up) : level, ports, seed });
      brain.join(1);
      const floors = [];
      let waited = 0;
      for (let tick = 1; tick <= 1200; tick++) {
        const at = brain.debug(1)?.goal === 'ambush' && brain.debug(1).point ? brain.debug(1).point : [0, 0, 36];
        const runner = player(9, 'CT', [x, -200 + (tick % 400), 36 + up]);
        runner.velocity = [0, 250, 0];
        brain.frame(frameAt(tick, [player(1, 'T', at, { own: true, yaw: 0 }), runner]));
        brain.think(1);
        const d = brain.debug(1);
        if (d.goal !== 'ambush') continue;
        waited++;
        if (d.point && !floors.some((f) => flat(f, d.point) < 8)) floors.push(d.point);
      }
      if (waited > 400) return floors;
    }
    return null;
  };
  // The enemy runs 900 units off: the bot steps between the floors about the place where it heard it.
  const far = wait(900);
  assert.ok(far, 'a seed drew a wait for the far enemy');
  assert.ok(far.length >= 2, `it stood on ${far.length} floors`);
  // Each floor is a step from one that it stood on (a new wait starts where the bot is), and none is a run at the enemy.
  far.forEach((f, i) => assert.ok(i === 0 || far.slice(0, i).some((g) => flat(f, g) <= 240), 'a step from a floor that it stood on'));
  for (const f of far) assert.ok(f[0] < 300, 'not on a run at the enemy');
  // The enemy runs 500 units off, heard all the time: the feet stay where they are.
  const near = wait(500);
  assert.ok(near, 'a seed drew a wait for the near enemy');
  assert.equal(near.length, 1);
  // As near, but on the floor over the bot: it comes by a long way, and the bot steps.
  const over = wait(500, 240);
  assert.ok(over, 'a seed drew a wait for the enemy over the bot');
  assert.ok(over.length >= 2, `it stood on ${over.length} floors`);
});

test('the post of a dead CT is free: a CT that chooses a post later can take its place', () => {
  // Seed 1: CT 1 holds a post of site A and dies; CT 3 comes into the round after it (a replay's takeover) near
  // site A and chooses a post there.
  const brain = createBrain({ map: map(), ports: open(), seed: 1 });
  brain.join(1);
  brain.join(2);
  const list = (tick) => [player(1, 'CT', [600, 100, 36], { own: true, alive: tick < 50 }), player(2, 'CT', [600, -100, 36], { own: true }), player(3, 'CT', [600, 300, 36], { own: true }), player(9, 'T', [-800, 0, 36])];
  let dead = null;
  for (let tick = 1; tick <= 70; tick++) {
    if (tick === 60) brain.join(3);
    brain.frame(frameAt(tick, list(tick), { events: tick === 50 ? [{ type: 'kill', killer: 9, victim: 1 }] : [] }));
    for (const id of [1, 2, 3]) if (brain.bots.has(id)) brain.think(id);
    if (tick === 1) dead = brain.teams.CT.plan.posts.get(1).point;
  }
  const plan = brain.teams.CT.plan;
  assert.ok(!brain.teams.CT.takenBy('post', 3).some((p) => flat(p, dead) < 1), 'the dead CT holds no post');
  // Two posts closer than 180 units are never both taken (sites.js choosePost).
  assert.equal(plan.posts.get(3).site, 0);
  assert.ok(flat(plan.posts.get(3).point, dead) < 180, `a post near the one of the dead CT (${plan.posts.get(3).point} and ${dead})`);
});

test('the CT that would end the defuse first gets it, by its way and its kit, and the others guard', () => {
  const play = (kits, dead = null) => {
    const brain = fresh([1, 2]);
    const at = { 1: [500, 200, 36], 2: [500, -60, 36] };
    const goals = { 1: [], 2: [] };
    for (let tick = 1; tick <= 150; tick++) {
      const cts = [1, 2].map((id) => player(id, 'CT', at[id], { own: true, alive: !(dead === id && tick > 60) }));
      cts.forEach((p) => (p.own.kit = kits.includes(p.id)));
      // Too little time to wait for a cover (waitsForCover).
      const bomb = { state: 'planted', origin: [500, 400, 0], explodeAt: 16, defuser: null };
      brain.frame(frameAt(tick, [...cts, player(9, 'T', [-1200, -1200, 36])], { bomb, events: tick === 1 ? [{ type: 'planted', at: bomb.origin }] : [] }));
      // The far CT asks first: the order of the commands changes nothing.
      for (const id of [2, 1]) {
        brain.think(id);
        goals[id][tick] = brain.debug(id).goal;
      }
    }
    return [goals[1].slice(20), goals[2].slice(20)];
  };
  const all = (list, goal) => list.every((g) => g === goal);
  const [near, far] = play([2]);
  assert.ok(all(near, 'guard') && all(far, 'defuse'), 'the kit is worth more than 260 units of way');
  const [one, two] = play([]);
  assert.ok(all(one, 'defuse') && all(two, 'guard'), 'with no kit the nearer CT');
  const [left] = play([2], 2);
  assert.ok(all(left.slice(45), 'defuse'), 'the guard takes over when the defuser dies');
});

test('the CT that gets the defuse waits near the bomb for its cover while there is time', () => {
  // CT 1 stands beside the bomb with a kit, CT 2 `far` units off or at its guard post. A T lives, and nobody knows where.
  const play = ({ left = 35, posted = false, mate = true, ts = 1 }) => {
    const brain = fresh([1, 2]);
    let goal = null;
    for (let tick = 1; tick <= 120; tick++) {
      const post = posted ? brain.bots.get(2)?.s?.guard?.at : null;
      const cts = [player(1, 'CT', [500, 340, 36], { own: true }), player(2, 'CT', post ? [...post] : posted ? [500, 100, 36] : [500, -900, 36], { own: true, alive: mate })];
      cts[0].own.kit = true;
      const bomb = { state: 'planted', origin: [500, 400, 0], explodeAt: left, defuser: null };
      brain.frame(frameAt(tick, [...cts, player(9, 'T', [-1200, -1200, 36], { alive: ts > 0 || tick < 10 })], { bomb, events: tick === 1 ? [{ type: 'planted', at: bomb.origin }] : [] }));
      for (const id of [1, 2]) if (id === 1 || mate) brain.think(id);
      goal = brain.debug(1).goal;
    }
    return goal;
  };
  assert.equal(play({}), 'guard', 'the teammate is on its way');
  assert.equal(play({ posted: true }), 'defuse', 'the teammate stands at its post');
  assert.equal(play({ left: 13 }), 'defuse', 'no time to wait');
  assert.equal(play({ mate: false }), 'defuse', 'nobody can cover it');
  assert.equal(play({ ts: 0 }), 'defuse', 'no T is left');
});

test('two guards of a defuse take floors apart from each other, near the bomb, with cover from the last call', () => {
  // The wall (x = 320) lies between the bomb and nobody: the call of the T comes from the west of it.
  const ports = flatPorts({ half: 200 });
  for (let seed = 1; seed <= 4; seed++) {
    const brain = createBrain({ map: flatMap({ sites: SITES, size: 56, spawns: [-800, 600], wall: 200 }), ports, seed });
    for (const id of [1, 2, 3]) brain.join(id);
    const at = { 1: [460, 0, 36], 2: [560, 40, 36], 3: [600, -40, 36] };
    const bomb = { state: 'planted', origin: [500, 0, 0], explodeAt: 35, defuser: 1 };
    for (let tick = 1; tick <= 40; tick++) {
      brain.frame(frameAt(tick, [...[1, 2, 3].map((id) => player(id, 'CT', at[id], { own: true })), player(9, 'T', [-900, 300, 36])], { bomb, events: tick === 1 ? [{ type: 'planted', at: bomb.origin }] : [] }));
      if (tick === 1) brain.teams.CT.call(9, [-100, 0, 36], 0, 0.01);
      for (const id of [1, 2, 3]) brain.think(id);
    }
    const [a, b] = [2, 3].map((id) => brain.debug(id));
    assert.deepEqual([a.goal, b.goal], ['guard', 'guard']);
    assert.ok(flat(a.point, b.point) >= 180, `seed ${seed}: apart (${flat(a.point, b.point).toFixed(0)})`);
    const [one, two] = [2, 3].map((id) => brain.bots.get(id).s.guard.watch);
    assert.ok(flat(one, two) > 300, `seed ${seed}: each watches another place`);
    for (const g of [a, b]) {
      assert.ok(flat(g.point, bomb.origin) >= 150 && flat(g.point, bomb.origin) <= 450);
      assert.ok(ports.traceLine([g.point[0], g.point[1], 64], [500, 0, 8]) >= 1, 'a line to the defuser');
    }
    for (const id of [2, 3]) {
      const { at: from, watch } = brain.bots.get(id).s.guard;
      assert.ok(ports.traceLine([from[0], from[1], 53], [watch[0], watch[1], 53]) >= 1, `seed ${seed}: guard ${id} sees the place that it watches`);
    }
  }
});

test('a moment of sight does not end a defuse: the key stays down through the reaction, and comes back after the enemy', () => {
  // CT 1 defuses in the open. A T stands behind the bomb, in the picture of the CT, from tick `from` for `ticks` ticks.
  const play = (seed, from, ticks, kit = false) => {
    const brain = createBrain({ map: map(), ports: open(), seed });
    brain.join(1);
    let since = null;
    let yaw = 180;
    let pitch = 0;
    const use = [];
    let reacts = null;
    for (let tick = 1; tick <= 700; tick++) {
      const me = player(1, 'CT', [500, 400, 36], { own: true, yaw, pitch });
      me.own.kit = kit;
      const bomb = { state: 'planted', origin: [460, 400, 0], explodeAt: 35, defuser: since === null ? null : 1 };
      const seen = tick >= from && tick < from + ticks;
      brain.frame(frameAt(tick, [me, player(9, 'T', seen ? [390, 400, 36] : ABOVE)], { bomb, events: tick === 1 ? [{ type: 'planted', at: bomb.origin }] : [] }));
      const cmd = brain.think(1);
      use[tick] = cmd.use;
      const { s } = brain.bots.get(1);
      if (seen && s.target) reacts ??= Math.ceil(s.reactAt * 100);
      yaw = cmd.yaw;
      pitch = cmd.pitch;
      since = cmd.use ? since ?? tick : null;
    }
    return { use, reacts };
  };
  for (let seed = 1; seed <= 6; seed++) {
    const { use } = play(seed, 200, 8);
    assert.ok(use.slice(150).every(Boolean), `seed ${seed}: 0.08 s of sight are under the reaction`);
    const long = play(seed, 200, 250);
    assert.ok(long.reacts > 220 && long.reacts < 420, `seed ${seed}: it sees the T`);
    assert.ok(long.use.slice(150, long.reacts).every(Boolean), `seed ${seed}: the key stays down until it reacts`);
    assert.ok(long.use.slice(long.reacts, 450).some((u) => !u), `seed ${seed}: then it fights`);
    assert.ok(long.use.slice(450 + 45).every(Boolean), `seed ${seed}: and goes back to the bomb`);
    const last = play(seed, 415, 90, true);
    assert.ok(last.use.slice(150, 500).every(Boolean), `seed ${seed}: with under a second left it ends the defuse`);
  }
});

test('a guard stays with a defuser that can end in time, and leaves one that cannot', () => {
  const play = (left, kit) => {
    const brain = fresh([1, 2]);
    // CT 2 defuses. CT 1 has no kit, and its own defuse would be too late.
    const defuser = player(2, 'CT', [500, 400, 36], { own: true });
    defuser.own.kit = kit;
    const goals = [];
    for (let tick = 1; tick <= 200; tick++) {
      const bomb = { state: 'planted', origin: [500, 400, 0], explodeAt: left, defuser: tick > 10 ? 2 : null };
      brain.frame(frameAt(tick, [player(1, 'CT', [500, 100, 36], { own: true }), defuser, player(9, 'T', [-1200, -1200, 36])], { bomb, events: tick === 1 ? [{ type: 'planted', at: bomb.origin }] : [] }));
      brain.think(2);
      brain.think(1);
      goals.push(brain.debug(1).goal);
    }
    return goals;
  };
  assert.ok(play(8, true).slice(20).every((g) => g === 'guard'), 'the kit ends the defuse at second 5.1 of 8');
  assert.ok(play(8, false).slice(20).every((g) => g === 'escape'), 'without a kit it needs 10 s of the 8');
  assert.ok(play(10.5, false).slice(20).every((g) => g === 'guard'), 'and has them here');
});

test('a CT that is too late itself covers a teammate with the time for a defuse, and runs when nobody has it', () => {
  // CT 1 has no kit and 8 s: too late. CT 2 stands 400 units from the bomb: with a kit it needs about 7 s.
  const play = (kit, at = [500, 0, 36]) => {
    const brain = fresh([1, 2]);
    const mate = player(2, 'CT', at, { own: true });
    mate.own.kit = kit;
    const goals = [];
    for (let tick = 1; tick <= 40; tick++) {
      const bomb = { state: 'planted', origin: [500, 400, 0], explodeAt: 8, defuser: null };
      brain.frame(frameAt(tick, [player(1, 'CT', [500, 100, 36], { own: true }), mate, player(9, 'T', [-1200, -1200, 36])], { bomb, events: tick === 1 ? [{ type: 'planted', at: bomb.origin }] : [] }));
      brain.think(2);
      brain.think(1);
      goals.push(brain.debug(1).goal);
    }
    return goals.slice(20);
  };
  assert.ok(play(true).every((g) => g === 'guard'), 'the teammate has a kit');
  assert.ok(play(false).every((g) => g === 'escape'), 'nobody can end a defuse');
  assert.ok(play(true, [500, -1000, 36]).every((g) => g === 'escape'), 'the kit comes too late');
});

test('after a plant one T keeps a line to the bomb, and the others watch the ways in with no need of one', () => {
  const sites = [{ mins: [450, -80, 0], maxs: [600, 80, 72] }];
  const bomb = { state: 'planted', origin: [520, 0, 0], explodeAt: 35, defuser: null };
  const at = [520, 0, 8];
  let hidden = 0;
  for (let seed = 1; seed <= 6; seed++) {
    // A second wall, north of the bomb: the floors behind it have a line to the northern way in and none to the bomb.
    const flats = flatPorts({ half: 300 });
    const ports = { ...flats, traceLine: (a, b, out) => {
      const t = (420 - a[1]) / (b[1] - a[1]);
      const x = a[0] + (b[0] - a[0]) * t;
      return t > 0 && t < 1 && x > 340 && x < 1100 ? t : flats.traceLine(a, b, out);
    } };
    const brain = createBrain({ map: flatMap({ sites, size: 96, spawns: [1400, -1400], wall: 300 }), ports, seed });
    for (const id of [1, 2, 3]) brain.join(id);
    const players = [player(1, 'T', [600, 60, 36], { own: true }), player(2, 'T', [560, -300, 36], { own: true }), player(3, 'T', [560, 620, 36], { own: true }), player(9, 'CT', [-1200, 0, 36])];
    for (let tick = 1; tick <= 20; tick++) {
      brain.frame(frameAt(tick, players, { bomb, events: tick === 1 ? [{ type: 'planted', at: bomb.origin }] : [] }));
      for (const id of [1, 2, 3]) brain.think(id);
    }
    const posts = [1, 2, 3].map((id) => brain.bots.get(id).s.post);
    const line = (p) => ports.traceLine([p.spot[0], p.spot[1], p.spot[2] + 28], at) >= 1;
    const guards = posts.filter((p) => flat(p.watch, bomb.origin) < 200);
    assert.ok(guards.length >= 1 && guards.every(line), `seed ${seed}: the guard of the bomb sees it`);
    hidden += posts.filter((p) => !line(p)).length;
  }
  assert.ok(hidden > 0, 'a T holds a way in from a place with no line to the bomb');
});

test('a bot with only a pistol takes a rifle that it sees on the floor, one bot for each gun', () => {
  const play = ({ guns = {}, yaw = 0, ticks = 60, enemy = [-1400, -1400, 36], drops = [{ id: 7, name: 'ak47', point: [300, 0, 0] }], gone = Infinity }) => {
    const brain = fresh([1, 2]);
    const pistol = { knife: { clip: 0, reserve: 0 }, usp: { clip: 12, reserve: 24 } };
    const at = { 1: [0, 0, 36], 2: [0, 150, 36] };
    for (let tick = 1; tick <= ticks; tick++) {
      const cts = [1, 2].map((id) => player(id, 'CT', at[id], { own: true, yaw, weapon: 'usp' }));
      cts.forEach((p) => (p.own.weapons = guns[p.id] ?? pistol));
      brain.frame({ ...frameAt(tick, [...cts, player(9, 'T', enemy)]), drops: tick < gone ? drops : [] });
      for (const id of [1, 2]) brain.think(id);
    }
    return [1, 2].map((id) => brain.debug(id).goal === 'loot');
  };
  const rifle = { knife: { clip: 0, reserve: 0 }, m4a1: { clip: 30, reserve: 90 } };
  assert.deepEqual(play({}), [true, false], 'the first one claims it');
  assert.deepEqual(play({ guns: { 1: rifle } }), [false, true], 'a rifle in the hand: the other one takes it');
  assert.deepEqual(play({ yaw: 180 }), [false, false], 'behind the back nobody knows it');
  assert.deepEqual(play({ drops: [{ id: 7, name: 'glock18', point: [300, 0, 0] }] }), [false, false], 'a pistol is no gain');
  assert.deepEqual(play({ enemy: [500, 0, 36] }), [false, false], 'an enemy in sight comes first');
  assert.deepEqual(play({ gone: 40 }), [true, false], 'it does not know that the gun is gone');
});

test('a rotation that starts on old calls ends 20 s after those calls', () => {
  const brain = fresh([1, 2, 3]);
  const at = { 1: [500, 400, 36], 2: [500, -400, 36], 3: [560, 330, 36] };
  let started = null;
  let ended = null;
  for (let tick = 1; tick <= 2600; tick++) {
    const cts = [1, 2, 3].map((id) => player(id, 'CT', at[id], { own: true, yaw: 180 }));
    // Of four Ts two die at second 5: then the two calls of the first second are enough.
    brain.frame(frameAt(tick, [...cts, ...[6, 7, 8, 9].map((id) => player(id, 'T', ABOVE, { alive: id > 7 || tick < 500 }))]));
    const mid = siteInfo(brain, 0).mid;
    if (tick === 100) for (const id of [8, 9]) brain.teams.CT.call(id, [mid[0] - 200, mid[1] + id * 10, 36], 0, 1);
    for (const id of [1, 2, 3]) brain.think(id);
    const { rotate } = brain.teams.CT.plan;
    if (rotate) started ??= tick;
    else if (started) ended ??= tick;
  }
  assert.ok(started >= 500 && started < 700, `started at ${started}`);
  assert.ok(ended >= 2050 && ended <= 2250, `ended at ${ended}`);
});

test('a T that looks at the bomb goes on with its check while smoke can hide the defuser', () => {
  const play = (smokes, ct) => {
    const brain = createBrain({ map: flatMap({ sites: [{ mins: [-80, -80, 0], maxs: [80, 80, 72] }], size: 48, spawns: [-700, 700] }), ports: open(), seed: 2 });
    brain.join(1);
    const bomb = { state: 'planted', origin: [0, 0, 0], explodeAt: 35, defuser: null };
    for (let tick = 1; tick <= 150; tick++) {
      const events = tick === 1 ? [{ type: 'planted', at: bomb.origin }] : tick === 2 ? [{ type: 'defusing', player: 9 }] : [];
      const me = player(1, 'T', [0, 400, 36], { own: true, yaw: -90, pitch: 5 });
      brain.frame({ ...frameAt(tick, [me, player(9, 'CT', ct)], { bomb, events }), smokes });
      brain.think(1);
    }
    return Boolean(brain.bots.get(1).s.defuse);
  };
  assert.equal(play([{ origin: [60, 0, 40], radius: 50 }], [44, 0, 36]), true, 'the smoke is over the side of the CT');
  assert.equal(play([], [-700, -700, 36]), false, 'a clear look at a place with nobody');
});

test('two bots that go for a gun do not take the places of a hunt', () => {
  const brain = fresh([1, 2, 3]);
  const hunts = [];
  const pistol = { knife: { clip: 0, reserve: 0 }, usp: { clip: 12, reserve: 24 } };
  const drops = [{ id: 7, name: 'ak47', point: [160, -60, 0] }, { id: 8, name: 'ak47', point: [160, 60, 0] }];
  for (let tick = 1; tick <= 20; tick++) {
    const cts = [1, 2, 3].map((id) => player(id, 'CT', [0, id * 60 - 120, 36], { own: true }));
    for (const id of [1, 2]) cts[id - 1].own.weapons = pistol;
    brain.frame({ ...frameAt(tick, [...cts, player(9, 'T', [-1400, -1400, 36])]), drops });
    for (const id of [1, 2, 3]) {
      brain.think(id);
      const { s } = brain.bots.get(id);
      if (id < 3) s.task = { kind: 'hunt', point: [600, 0, 36], watch: [600, 0, 36], until: 99 };
    }
  }
  assert.deepEqual([1, 2].map((id) => brain.debug(id).goal), ['loot', 'loot']);
  const c = { me: { id: 3 }, brain, time: 0.2 };
  assert.equal(huntersOf(c, [600, 0, 36]), 0);
  brain.bots.get(1).s.loot = null;
  assert.equal(huntersOf(c, [600, 0, 36]), 1);
});

test('after a defuse the CT with the weaker gun gets the rifle on the floor, in each order of the commands', () => {
  const guns = { 1: 'mp5', 2: 'usp' };
  for (const order of [[1, 2], [2, 1]]) {
    for (const [yaw, taker, blindUntil] of [[0, 2, 0], [180, 1, 0], [0, 1, 9]]) {
      const brain = fresh([1, 2]);
      for (let tick = 1; tick <= 20; tick++) {
        const cts = [1, 2].map((id) => player(id, 'CT', [0, id * 60, 36], { own: true, yaw: id === 2 ? yaw : 0, weapon: guns[id] }));
        cts.forEach((p) => (p.own.weapons = { knife: { clip: 0, reserve: 0 }, usp: { clip: 12, reserve: 24 }, [guns[p.id]]: { clip: 12, reserve: 24 } }));
        cts[1].own.blindUntil = blindUntil;
        const frame = { ...frameAt(tick, [...cts, player(9, 'T', [-1400, -1400, 36], { alive: false })], { bomb: { state: 'defused' } }), drops: [{ id: 7, name: 'm4a1', point: [200, 60, 2] }], restartAt: 5 };
        brain.frame(frame);
        for (const id of order) brain.think(id);
      }
      assert.deepEqual([1, 2].filter((id) => brain.debug(id).goal === 'pickup'), [taker], `order ${order}, view ${yaw}, blind until ${blindUntil}`);
    }
  }
});

test('the bomb comes before a gun on the floor, and the nearest bot gets the gun in each order of the commands', () => {
  const pistol = { knife: { clip: 0, reserve: 0 }, usp: { clip: 12, reserve: 24 } };
  const armed = (p) => {
    p.own.weapons = { ...pistol };
    return p;
  };
  const drops = [{ id: 7, name: 'ak47', point: [300, 0, 0] }];
  // The carrier in the site with a short clock.
  const site = [{ mins: [-80, -80, 0], maxs: [80, 80, 72] }];
  const solo = createBrain({ map: flatMap({ sites: site, size: 56, spawns: [-800, 600] }), ports: open(), seed: 2 });
  solo.join(1);
  for (let tick = 1; tick <= 60; tick++) {
    const me = armed(player(1, 'T', [0, 0, 36], { own: true }));
    const frame = { ...frameAt(tick, [me, player(9, 'CT', [-800, 800, 36])], { bomb: { state: 'carried', carrier: 1 } }), drops };
    frame.round.timeLeft = 4;
    solo.frame(frame);
    solo.think(1);
    assert.equal(solo.debug(1).goal, 'plant');
  }
  for (const order of [[1, 2], [2, 1]]) {
    const brain = fresh([1, 2]);
    for (let tick = 1; tick <= 40; tick++) {
      brain.frame({ ...frameAt(tick, [armed(player(1, 'CT', [0, 0, 36], { own: true })), armed(player(2, 'CT', [180, 0, 36], { own: true })), player(9, 'T', [-1400, -1400, 36])]), drops });
      for (const id of order) brain.think(id);
    }
    assert.deepEqual([1, 2].map((id) => brain.debug(id).goal === 'loot'), [false, true], `order ${order}`);
  }
});

test('the defuse goes to a CT that can start it: not to one in a fight, and not to one with too little time', () => {
  // CT 1 is at the bomb with no kit. CT 2 has a kit, some way off.
  const play = (left, fights) => {
    const brain = fresh([1, 2]);
    const goals = [];
    for (let tick = 1; tick <= 120; tick++) {
      const cts = [player(1, 'CT', [500, 340, 36], { own: true }), player(2, 'CT', [500, -300, 36], { own: true, yaw: 180 })];
      cts[1].own.kit = true;
      const bomb = { state: 'planted', origin: [500, 400, 0], explodeAt: left, defuser: null };
      const ts = [player(9, 'T', fights ? [200, -300, 36] : ABOVE)];
      brain.frame(frameAt(tick, [...cts, ...ts], { bomb, events: tick === 1 ? [{ type: 'planted', at: bomb.origin }] : [] }));
      for (const id of [1, 2]) brain.think(id);
      goals[tick] = brain.debug(1).goal;
    }
    return goals.slice(60);
  };
  assert.ok(play(35, false).every((g) => g === 'guard'), 'the kit is there sooner than 10 s');
  // With no time to wait for a cover (waitsForCover).
  assert.ok(play(17, true).every((g) => g === 'defuse'), 'the CT with the kit fights');
});

test('a guard that takes the defuse over gives its place free', () => {
  const brain = fresh([1, 2]);
  for (let tick = 1; tick <= 100; tick++) {
    const cts = [1, 2].map((id) => player(id, 'CT', id === 1 ? [500, 200, 36] : [500, 340, 36], { own: true, alive: id === 1 || tick < 50 }));
    const bomb = { state: 'planted', origin: [500, 400, 0], explodeAt: 35, defuser: tick < 50 ? 2 : null };
    brain.frame(frameAt(tick, [...cts, player(9, 'T', [-1200, -1200, 36])], { bomb, events: tick === 1 ? [{ type: 'planted', at: bomb.origin }] : [] }));
    for (const id of [1, 2]) if (id === 1 || tick < 50) brain.think(id);
    if (tick === 40) assert.ok(brain.teams.CT.taken.get('guard').has(1));
  }
  assert.equal(brain.debug(1).goal, 'defuse');
  assert.ok(!brain.teams.CT.taken.get('guard').has(1));
});

test('a T at a post with the best cover has floors to step to: they need good cover, not the same', () => {
  let corners = 0;
  for (let k = 0; k < 12; k++) {
    // One floor in 61 stands in a corner (cover 1.9 of 2), 250 units from the next one. The others have a cover of 0.9.
    const corner = (p) => (Math.round(p[0] / 32) + 11 * Math.round(p[1] / 32) + 6100) % 61 === k;
    const near = (a, b) => a[2] === b[2] && Math.abs(Math.hypot(b[0] - a[0], b[1] - a[1]) - 192) < 0.01;
    const ports = { ...open(), traceLine: (a, b) => (near(a, b) ? (corner(a) ? 0.05 : 0.55) : 1) };
    const brain = createBrain({ map: flatMap({ sites: [{ mins: [-80, -80, 0], maxs: [80, 80, 72] }], size: 36, spawns: [-500, 500] }), ports, seed: 3 });
    brain.join(1);
    brain.join(2);
    const at = { 1: [0, 200, 36], 2: [-200, 0, 36] };
    const bomb = { state: 'planted', origin: [0, 0, 0], explodeAt: 35, defuser: null };
    for (let tick = 1; tick <= 40; tick++) {
      brain.frame(frameAt(tick, [...[1, 2].map((id) => player(id, 'T', at[id], { own: true })), player(9, 'CT', [-560, -560, 36])], { bomb, events: tick === 1 ? [{ type: 'planted', at: bomb.origin }] : [] }));
      for (const id of [1, 2]) {
        brain.think(id);
        const { post } = brain.bots.get(id).s;
        if (post) at[id] = [post.spot[0], post.spot[1], 36];
      }
    }
    for (const id of [1, 2]) {
      const { post } = brain.bots.get(id).s;
      if (!corner(post.spot)) continue;
      corners++;
      assert.ok(post.spots.length > 0, `pattern ${k}: the post at ${post.spot} has a floor to step to`);
    }
  }
  assert.ok(corners >= 3, `${corners} posts in a corner`);
});

test('a T leaves a post with no floor to step to for another one, and it steps also when it is hurt or alone', () => {
  // South of the bomb only one floor in 61 has cover, so no step from it has any. In the north each floor has some.
  const near = (a, b) => a[2] === b[2] && Math.abs(Math.hypot(b[0] - a[0], b[1] - a[1]) - 192) < 0.01;
  const corner = (p) => (Math.round(p[0] / 32) + 11 * Math.round(p[1] / 32) + 6100) % 61 < 2;
  const ports = { ...open(), traceLine: (a, b) => (near(a, b) ? (corner(a) ? 0.05 : a[1] > 0 ? 0.5 : 0.9) : 1) };
  const play = (health, mates, y = 420) => {
    const brain = createBrain({ map: flatMap({ sites: [{ mins: [-80, -80, 0], maxs: [80, 80, 72] }], size: 36, spawns: [-500, 500] }), ports, seed: 3 });
    const ids = mates ? [1, 2] : [1];
    for (const id of ids) brain.join(id);
    const at = { 1: [0, y, 36], 2: [420, 0, 36] };
    const bomb = { state: 'planted', origin: [0, 0, 0], explodeAt: 35, defuser: null };
    for (let tick = 1; tick <= 40; tick++) {
      brain.frame(frameAt(tick, [...ids.map((id) => player(id, 'T', at[id], { own: true, health: id === 1 ? health : 100 })), player(9, 'CT', [-560, -560, 36])], { bomb, events: tick === 1 ? [{ type: 'planted', at: bomb.origin }] : [] }));
      for (const id of ids) brain.think(id);
    }
    return brain.bots.get(1).s.post;
  };
  for (const [health, mates, y] of [[100, true, -420], [20, true], [100, false]]) {
    const post = play(health, mates, y);
    assert.ok(post.spots.length > 0, `health ${health}, a mate ${mates}: the post at ${post.spot} has a floor to step to`);
  }
  assert.equal(play(20, false).spots.length, 0, 'the last T with little health keeps still');
});

test('the sound of a defuse sends the two nearest Ts to the bomb, and the others hold their posts', () => {
  const brain = createBrain({ map: flatMap({ sites: [{ mins: [-80, -80, 0], maxs: [80, 80, 72] }], size: 48, spawns: [-700, 700] }), ports: open() });
  const at = { 1: [420, 0, 36], 2: [0, 300, 36], 3: [-200, 0, 36], 4: [0, -520, 36] };
  const ids = Object.keys(at).map(Number);
  for (const id of ids) brain.join(id);
  const bomb = { state: 'planted', origin: [0, 0, 0], explodeAt: 35, defuser: null };
  const step = (tick, events) => {
    // No T has the bomb in its picture: a look at it with no CT there ends the check.
    brain.frame(frameAt(tick, [...ids.map((id) => player(id, 'T', at[id], { own: true, yaw: id === 3 ? 180 : 0 })), player(9, 'CT', [-700, -700, 36])], { bomb, events }));
    for (const id of ids) brain.think(id);
  };
  step(1, [{ type: 'planted', at: bomb.origin }]);
  step(2, [{ type: 'defusing', player: 9 }]);
  for (let tick = 3; tick <= 80; tick++) step(tick, []);
  assert.deepEqual(ids.filter((id) => brain.debug(id).goal === 'stop-defuse'), [2, 3]);
});

test('a T on its recorded route does not take the place of one that goes to a defuse', () => {
  const at = { 1: [0, 300, 36], 2: [-200, 0, 36], 3: [420, 0, 36] };
  const brain = createBrain({ map: flatMap({ sites: [{ mins: [-80, -80, 0], maxs: [80, 80, 72] }], size: 48, spawns: [-700, 700] }), ports: open() });
  for (const id of [1, 2]) brain.join(id, { route: () => ({ x: at[id][0], y: at[id][1], z: 36, yaw: id === 2 ? 180 : 0, pitch: 0, duck: false, weapon: 'ak47', bomb: false }) });
  brain.join(3);
  const bomb = { state: 'planted', origin: [0, 0, 0], explodeAt: 35, defuser: null };
  for (let tick = 1; tick <= 80; tick++) {
    brain.frame(frameAt(tick, [...[1, 2, 3].map((id) => player(id, 'T', at[id], { own: true, yaw: id === 2 ? 180 : 0 })), player(9, 'CT', [-700, -700, 36])],
      { bomb, events: tick === 1 ? [{ type: 'planted', at: bomb.origin }] : tick === 2 ? [{ type: 'defusing', player: 9 }] : [] }));
    for (const id of [1, 2, 3]) brain.think(id);
  }
  assert.deepEqual([1, 2, 3].map((id) => brain.debug(id).goal), ['route', 'route', 'stop-defuse']);
});

test('a T takes the vacant plant view before the next refresh when the watcher leaves', () => {
  const sites = [{ mins: [700, -80, 0], maxs: [900, 80, 72] }];
  const brain = createBrain({ map: flatMap({ sites, size: 96, spawns: [1400, -1200] }), ports: open() });
  brain.join(1);
  brain.join(2);
  const players = [
    player(1, 'T', [600, 0, 36], { own: true }),
    player(2, 'T', [-1400, 0, 36], { own: true }),
    player(9, 'CT', [-800, 1400, 36]),
  ];
  const bomb = { state: 'planted', origin: [800, 0, 0], explodeAt: 35, defuser: null };
  function step(tick, events) {
    brain.frame(frameAt(tick, players, { bomb, events }));
    brain.think(1);
    brain.think(2);
    return brain.teams.T.taken.get('watch');
  }
  step(1, [{ type: 'planted', at: bomb.origin }]);
  // The team gives its posts over some ticks, then again 2 s later (angles.js planPosts).
  let views = null;
  for (let tick = 2; tick <= 60; tick++) views = step(tick, []);
  assert.deepEqual(views.get(1), bomb.origin);
  // Together they have the way of the CTs, and the second T has a gate that the first one has not.
  const claims = brain.teams.T.taken.get('angles');
  assert.ok([1, 2].some((id) => claims.get(id).includes(brain.teams.T.hold.points[0])), 'a T has the short way of the CTs');
  assert.ok(claims.get(2).length && claims.get(2).every((g) => !claims.get(1).includes(g)));
  // Only the first bot is close enough to hear the event.
  step(61, [{ type: 'defusing', player: 9 }]);
  let tick = 62;
  for (; tick <= 140 && brain.debug(1).goal !== 'stop-defuse'; tick++) step(tick, []);
  assert.equal(brain.debug(1).goal, 'stop-defuse');
  // The next frame gives the bomb to the second T.
  step(tick, []);
  assert.ok(!views.has(1));
  assert.deepEqual(views.get(2), bomb.origin);
});

test('a CT with no time to finish stops searching and keeps an active defuse', () => {
  const brain = fresh([1]);
  const players = [player(1, 'CT', [500, 400, 36], { own: true }), player(9, 'T', [-800, -800, 36])];
  const bomb = { state: 'planted', origin: [500, 400, 0], explodeAt: 3, defuser: null };
  brain.frame(frameAt(1, players, { bomb, events: [{ type: 'planted', at: bomb.origin }] }));
  brain.think(1);
  players[1].alive = false;
  for (let i = 2; i <= 10; i++) {
    brain.frame(frameAt(i, players, { bomb }));
    assert.ok(!brain.think(1).use);
    assert.notEqual(brain.debug(1).goal, 'search');
  }
  assert.equal(brain.debug(1).goal, 'escape');
  // A host can also join a CT that is already holding use, with only its last second left.
  brain.frame(frameAt(11, players, { bomb: { ...bomb, defuser: 1 } }));
  assert.ok(brain.think(1).use);
});

test('a sight stops a plant after the reaction, and no sight stops a plant or a defuse that cannot start again', () => {
  const site = [{ mins: [-80, -80, 0], maxs: [80, 80, 72] }];
  const plants = (seed, timeLeft) => {
    const brain = createBrain({ map: flatMap({ sites: site, size: 56, spawns: [-800, 600] }), ports: open(), seed });
    brain.join(1);
    const arms = [];
    let reacts = null;
    let yaw = 0;
    for (let tick = 1; tick <= 150; tick++) {
      const me = player(1, 'T', [0, 0, 36], { own: true, yaw, weapon: 'c4' });
      me.own.weapons.c4 = { clip: 0, reserve: 0 };
      const frame = frameAt(tick, [me, player(9, 'CT', tick < 60 ? ABOVE : [600, 0, 36])], { bomb: { state: 'carried', carrier: 1 } });
      frame.round.timeLeft = timeLeft;
      brain.frame(frame);
      const cmd = brain.think(1);
      const { s } = brain.bots.get(1);
      if (s.target) reacts ??= Math.ceil(s.reactAt * 100);
      else if (tick < 60) yaw = 0;
      arms[tick] = Boolean(cmd.attack) && cmd.weapon === undefined;
    }
    return { arms, reacts };
  };
  for (let seed = 1; seed <= 6; seed++) {
    const { arms, reacts } = plants(seed, 60);
    assert.ok(reacts > 65, `seed ${seed}: it sees the CT`);
    assert.ok(arms.slice(20, reacts).every(Boolean), `seed ${seed}: it plants until it reacts`);
    assert.ok(!arms[reacts + 1], `seed ${seed}: then it fights`);
    assert.ok(plants(seed, 4).arms.slice(20).every(Boolean), `seed ${seed}: with 4 s left it plants to the end`);
  }
  // CT 1 defuses with a kit, and a T comes into its sight. `left`: the seconds to the blast at that time.
  const defuses = (seed, left) => {
    const brain = createBrain({ map: map(), ports: open(), seed });
    brain.join(1);
    let since = null;
    let yaw = 180;
    const use = [];
    for (let tick = 1; tick <= 380; tick++) {
      const me = player(1, 'CT', [500, 400, 36], { own: true, yaw });
      me.own.kit = true;
      const bomb = { state: 'planted', origin: [460, 400, 24], explodeAt: 2 + left, defuser: since === null ? null : 1 };
      brain.frame(frameAt(tick, [me, player(9, 'T', tick < 200 ? ABOVE : [100, 400, 36])], { bomb, events: tick === 1 ? [{ type: 'planted', at: bomb.origin }] : [] }));
      const cmd = brain.think(1);
      use[tick] = cmd.use;
      yaw = cmd.yaw;
      since = cmd.use ? since ?? tick : null;
    }
    return use;
  };
  for (let seed = 1; seed <= 6; seed++) {
    assert.ok(defuses(seed, 12).slice(200).some((u) => !u), `seed ${seed}: with 12 s left it fights`);
    assert.ok(defuses(seed, 5).slice(150).every(Boolean), `seed ${seed}: with 5 s left it holds the key`);
  }
});

test('a plant with a teammate stops after the reaction, and a plant that the clock ends first starts no plant in a fight', () => {
  const site = [{ mins: [-80, -80, 0], maxs: [80, 80, 72] }];
  const play = (seed, { mate = false, clock = 60, from = 60, hand = 'c4' }) => {
    const brain = createBrain({ map: flatMap({ sites: site, size: 56, spawns: [-800, 600] }), ports: open(), seed });
    brain.join(1);
    if (mate) brain.join(2);
    const out = [];
    let reacts = null;
    let weapon = hand;
    for (let tick = 1; tick <= 200; tick++) {
      const me = player(1, 'T', [0, 0, 36], { own: true, yaw: 0, weapon });
      me.own.weapons.c4 = { clip: 0, reserve: 0 };
      const list = [me, player(9, 'CT', tick < from ? ABOVE : [600, 0, 36])];
      if (mate) list.push(player(2, 'T', [-700, -700, 36], { own: true, yaw: 180 }));
      const frame = frameAt(tick, list, { bomb: { state: 'carried', carrier: 1 } });
      frame.round.timeLeft = clock - tick / 100;
      brain.frame(frame);
      const cmd = brain.think(1);
      if (mate) brain.think(2);
      weapon = cmd.weapon ?? weapon;
      const { s } = brain.bots.get(1);
      if (s.target) reacts ??= Math.ceil(s.reactAt * 100);
      out[tick] = { arms: Boolean(cmd.attack) && weapon === 'c4', weapon };
    }
    return { out, reacts };
  };
  for (let seed = 1; seed <= 6; seed++) {
    const { out, reacts } = play(seed, { mate: true, clock: 60 });
    assert.ok(reacts > 65, `seed ${seed}: it sees the CT`);
    assert.ok(out.slice(20, reacts).every((o) => o.arms), `seed ${seed}: with a teammate it plants until it reacts`);
    assert.ok(!out[reacts + 1].arms, `seed ${seed}: then it fights`);
    // The fight runs, and under 3 s of the round are left.
    const late = play(seed, { clock: 2.5, from: 1, hand: 'ak47' });
    assert.ok(late.out.slice(late.reacts + 5).every((o) => o.weapon !== 'c4'), `seed ${seed}: no plant that cannot end`);
  }
});

test('a CT at the bomb that fights starts the last defuse that can end in time', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const brain = createBrain({ map: map(), ports: open(), seed });
    brain.join(1);
    let since = null;
    let first = null;
    let yaw = 180;
    for (let tick = 1; tick <= 200; tick++) {
      const me = player(1, 'CT', [500, 400, 36], { own: true, yaw });
      me.own.kit = true;
      // 7 s to the blast at the start, and a T in the sight of the CT all the time.
      const bomb = { state: 'planted', origin: [460, 400, 24], explodeAt: 7, defuser: since === null ? null : 1 };
      brain.frame(frameAt(tick, [me, player(9, 'T', [100, 400, 36])], { bomb, events: tick === 1 ? [{ type: 'planted', at: bomb.origin }] : [] }));
      const cmd = brain.think(1);
      yaw = cmd.yaw;
      if (cmd.use && tick > 60) first ??= tick;
      since = cmd.use ? since ?? tick : null;
    }
    assert.ok(first !== null && first <= 200 && since !== null && since < 200, `seed ${seed}: the key at tick ${first}, held since ${since}`);
  }
});

test('a CT at the place where it saves its gun fires at an enemy far away', () => {
  let fired = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const brain = createBrain({ map: map(), ports: open(), seed });
    brain.join(1);
    let yaw = 0;
    let saves = false;
    let shots = 0;
    for (let tick = 1; tick <= 250; tick++) {
      const bomb = { state: 'planted', origin: [-1700, 0, 0], explodeAt: 9, defuser: null };
      const ts = [9, 10, 11].map((id) => player(id, 'T', id === 9 && tick > 40 ? [2300, 0, 36] : ABOVE));
      brain.frame(frameAt(tick, [player(1, 'CT', [0, 0, 36], { own: true, yaw }), ...ts], { bomb, events: tick === 1 ? [{ type: 'planted', at: bomb.origin }] : [] }));
      const cmd = brain.think(1);
      saves ||= brain.debug(1).goal === 'save';
      if (brain.bots.get(1).s.target) yaw = cmd.yaw;
      if (cmd.attack) shots++;
    }
    if (saves && shots) fired++;
    if (saves) assert.ok(shots > 0, `seed ${seed}: it saves its gun and fires`);
  }
  assert.ok(fired >= 3, `${fired} seeds save and fire`);
});

test('the clocks of the bomb: a plant with 3.5 s left starts in a fight, and a defuse with 5.1 s left does not', () => {
  const site = [{ mins: [-80, -80, 0], maxs: [80, 80, 72] }];
  for (let seed = 1; seed <= 6; seed++) {
    const brain = createBrain({ map: flatMap({ sites: site, size: 56, spawns: [-800, 600] }), ports: open(), seed });
    brain.join(1);
    let draws = false;
    for (let tick = 1; tick <= 5; tick++) {
      const me = player(1, 'T', [0, 0, 36], { own: true, yaw: 0 });
      me.own.weapons.c4 = { clip: 0, reserve: 0 };
      const frame = frameAt(tick, [me, player(9, 'CT', [600, 0, 36])], { bomb: { state: 'carried', carrier: 1 } });
      frame.round.timeLeft = 3.5 - tick / 100;
      brain.frame(frame);
      draws ||= brain.think(1).weapon === 'c4';
    }
    assert.ok(draws, `seed ${seed}: the C4 for a plant that can end`);
    // In retakes a CT never runs from the blast: with no time for the defuse it fights. It comes to the bomb with 5.1 s left.
    const retake = createBrain({ map: map(), ports: open(), seed, retake: true });
    retake.join(1);
    let uses = 0;
    let yaw = 180;
    for (let tick = 1; tick <= 200; tick++) {
      const me = player(1, 'CT', tick < 60 ? [700, 400, 36] : [500, 400, 36], { own: true, yaw });
      me.own.kit = true;
      const bomb = { state: 'planted', origin: [460, 400, 24], explodeAt: 5.7, defuser: null };
      retake.frame(frameAt(tick, [me, player(9, 'T', [100, 400, 36])], { bomb, events: tick === 1 ? [{ type: 'planted', at: bomb.origin }] : [] }));
      const cmd = retake.think(1);
      yaw = cmd.yaw;
      if (retake.bots.get(1).s.target && cmd.use) uses++;
    }
    assert.equal(uses, 0, `seed ${seed}: no key for a defuse that the blast ends`);
  }
});

test('a plant and a defuse that started in time go on to their end', () => {
  const site = [{ mins: [-80, -80, 0], maxs: [80, 80, 72] }];
  for (let seed = 1; seed <= 6; seed++) {
    // The C4 in the hand, 3.04 s left. A CT comes into sight in the plant.
    const brain = createBrain({ map: flatMap({ sites: site, size: 56, spawns: [-800, 600] }), ports: open(), seed });
    brain.join(1);
    let arms = 0;
    for (let tick = 1; tick <= 300; tick++) {
      const me = player(1, 'T', [0, 0, 36], { own: true, yaw: 0, weapon: 'c4' });
      me.own.weapons.c4 = { clip: 0, reserve: 0 };
      const frame = frameAt(tick, [me, player(9, 'CT', tick < 60 ? ABOVE : [600, 0, 36])], { bomb: { state: 'carried', carrier: 1 } });
      frame.round.timeLeft = 3.04 - (tick - 1) / 100;
      brain.frame(frame);
      const cmd = brain.think(1);
      if (cmd.attack && cmd.weapon === undefined) arms++;
    }
    assert.ok(arms >= 299, `seed ${seed}: the plant holds for ${arms} ticks`);
    // A CT in a fight, 5.27 s left. The host takes the key 0.1 s later, after the turn to the bomb.
    const retake = createBrain({ map: map(), ports: open(), seed, retake: true });
    retake.join(1);
    let since = null;
    let yaw = 180;
    const use = [];
    for (let tick = 1; tick <= 500; tick++) {
      const me = player(1, 'CT', tick < 100 ? [700, 400, 36] : [500, 400, 36], { own: true, yaw });
      me.own.kit = true;
      const bomb = { state: 'planted', origin: [460, 400, 24], explodeAt: 1 + 5.27, defuser: since !== null && tick - since >= 10 ? 1 : null };
      retake.frame(frameAt(tick, [me, player(9, 'T', [100, 400, 36])], { bomb, events: tick === 1 ? [{ type: 'planted', at: bomb.origin }] : [] }));
      const cmd = retake.think(1);
      yaw = cmd.yaw;
      use[tick] = cmd.use;
      since = cmd.use ? since ?? tick : null;
    }
    assert.ok(use.slice(101).every(Boolean), `seed ${seed}: the key goes up at tick ${use.findIndex((u, i) => i > 100 && !u)}`);
  }
});

test('a shot further away does not make a site quiet: the plant waits for the enemy near it', () => {
  const site = [{ mins: [-80, -80, 0], maxs: [80, 80, 72] }];
  const plants = (seed, shots) => {
    const brain = createBrain({ map: flatMap({ sites: site, size: 56, spawns: [-800, 600] }), ports: open(), seed });
    for (const id of [1, 2]) brain.join(id);
    const out = [];
    for (let tick = 1; tick <= 200; tick++) {
      const now = shots.filter(([at]) => at === tick);
      const me = player(1, 'T', [0, 0, 36], { own: true, yaw: 0 });
      me.own.weapons.c4 = { clip: 0, reserve: 0 };
      const cts = [8, 9].map((id) => player(id, 'CT', now.find(([, by]) => by === id)?.[2] ?? ABOVE));
      brain.frame(frameAt(tick, [me, player(2, 'T', [900, 900, 36], { own: true }), ...cts], { bomb: { state: 'carried', carrier: 1 }, events: now.map(([, id]) => ({ type: 'shot', player: id, weapon: 'm4a1' })) }));
      out[tick] = brain.think(1).weapon === 'c4' || brain.debug(1).goal === 'plant';
      brain.think(2);
    }
    return out;
  };
  for (let seed = 1; seed <= 12; seed++) {
    const out = plants(seed, [[50, 8, [-950, 0, 36]], [165, 9, [-1600, 0, 36]]]);
    assert.ok(!out.slice(100, 200).some(Boolean), `seed ${seed}: it plants at tick ${out.findIndex((x, i) => i >= 100 && x)}`);
  }
});

test('a CT on its way to the bomb fires at an enemy far away, with much time and with little', () => {
  // The CT stands 1,500 units from the bomb and the T 1,900 units from the CT, as in a round of retakes.
  const fires = (seed, left) => {
    const brain = createBrain({ map: flatMap({ size: 90, sites: [{ mins: [-100, -100, 0], maxs: [100, 100, 72] }], spawns: [1500, -1500] }), ports: open(), seed, retake: true });
    brain.join(1);
    let yaw = 0;
    let shots = 0;
    const goals = new Set();
    for (let tick = 1; tick <= 250; tick++) {
      const bomb = { state: 'planted', origin: [0, 0, 0], explodeAt: left, defuser: null };
      const me = player(1, 'CT', [-1500, 0, 36], { own: true, yaw });
      me.own.kit = true;
      brain.frame(frameAt(tick, [me, player(9, 'T', [400, 0, 36])], { bomb, events: tick === 1 ? [{ type: 'planted', at: bomb.origin }] : [] }));
      const cmd = brain.think(1);
      yaw = cmd.yaw;
      goals.add(brain.debug(1).goal);
      if (cmd.attack) shots++;
    }
    assert.deepEqual([...goals], ['search'], `seed ${seed}`);
    return shots > 0;
  };
  for (let seed = 1; seed <= 8; seed++) {
    for (const left of [40, 15.9, 10]) assert.ok(fires(seed, left), `seed ${seed}, ${left} s left: a fight`);
  }
});

test('a bot that likes to walk at the end of a way runs to a bomb that lies planted', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const brain = createBrain({ map: flatMap({ size: 90, sites: [{ mins: [-100, -100, 0], maxs: [100, 100, 72] }], spawns: [1500, -1500] }), ports: open(), seed });
    brain.join(1, { profile: { walkShare: 1 } });
    let moves = 0;
    for (let tick = 1; tick <= 100; tick++) {
      const bomb = { state: 'planted', origin: [0, 0, 0], explodeAt: 30, defuser: null };
      brain.frame(frameAt(tick, [player(1, 'CT', [-400 + 2.5 * tick, 0, 36], { own: true, yaw: 0, velocity: [250, 0, 0] }), player(9, 'T', ABOVE)], { bomb, events: tick === 1 ? [{ type: 'planted', at: bomb.origin }] : [] }));
      const cmd = brain.think(1);
      if (Math.hypot(cmd.forward, cmd.side) > 0.5) moves++;
      assert.ok(!cmd.walk, `seed ${seed}: it walks at tick ${tick}`);
    }
    assert.ok(moves > 80, `seed ${seed}: ${moves} ticks on the move`);
  }
});

test('a CT that fought a step from the bomb goes on to it at once', () => {
  let slow = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const brain = createBrain({ map: flatMap({ size: 90, sites: [{ mins: [-100, -100, 0], maxs: [100, 100, 72] }], spawns: [1500, -1500] }), ports: open(), seed });
    brain.join(1, { profile: { moveInFight: 0, walkShare: 0 } });
    // The host here: the keys move the bot at once, but not in the fight.
    const at = [-300, 0, 36];
    let [yaw, near, fought, used] = [0, null, null, null];
    for (let tick = 1; tick <= 1000 && used === null; tick++) {
      const seen = near !== null && tick < near + 90;
      const me = player(1, 'CT', [...at], { own: true, yaw });
      me.own.kit = true;
      const bomb = { state: 'planted', origin: [0, 0, 0], explodeAt: 30, defuser: null };
      brain.frame(frameAt(tick, [me, player(9, 'T', seen ? [900, 0, 36] : ABOVE)], { bomb, events: tick === 1 ? [{ type: 'planted', at: bomb.origin }] : [] }));
      const cmd = brain.think(1);
      yaw = cmd.yaw;
      if (cmd.use) used = tick;
      if (seen) continue;
      if (near !== null) fought ??= tick;
      const [sin, cos] = [Math.sin((yaw * Math.PI) / 180), Math.cos((yaw * Math.PI) / 180)];
      at[0] += (cos * cmd.forward + sin * cmd.side) * 2.5;
      at[1] += (sin * cmd.forward - cos * cmd.side) * 2.5;
      if (Math.hypot(at[0], at[1]) < 52) near ??= tick;
    }
    assert.ok(used !== null, `seed ${seed}: the key`);
    slow = Math.max(slow, used - fought);
  }
  assert.ok(slow < 60, `the key ${slow} ticks after the fight`);
});

test('a CT at the bomb tries each defuse that the game can still accept', () => {
  // The CT stands at the bomb and looks at it for 0.5 s with much time. Then `left` s stay to the blast.
  const goal = (kit, left, from = [540, 400, 36]) => {
    const brain = fresh([1]);
    let last = null;
    for (let tick = 1; tick <= 60; tick++) {
      const me = player(1, 'CT', from, { own: true, yaw: 180, pitch: 45 });
      me.own.kit = kit;
      const bomb = { state: 'planted', origin: [500, 400, 6], explodeAt: tick < 50 ? 40 : 0.6 + left, defuser: null };
      brain.frame(frameAt(tick, [me, player(9, 'T', ABOVE)], { bomb, events: tick === 1 ? [{ type: 'planted', at: bomb.origin }] : [] }));
      last = brain.think(1);
    }
    return [brain.debug(1).goal, last.use];
  };
  assert.deepEqual(goal(true, 5.15), ['defuse', true]);
  assert.deepEqual(goal(false, 10.15), ['defuse', true]);
  // Too late for the defuse alone, and too late with the way: out of the blast.
  assert.equal(goal(true, 4.9)[0], 'escape');
  assert.equal(goal(false, 9.9)[0], 'escape');
  assert.equal(goal(true, 5.9, [700, 400, 36])[0], 'escape');
  assert.equal(goal(true, 6.4, [700, 400, 36])[0], 'defuse');
});
