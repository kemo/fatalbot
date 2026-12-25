// Regression tests for the marks on Dust II. Use the local level only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { csbihMissing, loadCore, loadLevel } from '../hosts/csbih/load.js';
import { csbihHost } from '../hosts/csbih/adapter.js';
import { flat } from '../src/geometry.js';
import { scanned } from '../src/scan.js';
import { gatesOf, siteInfo } from '../src/sites.js';
import { searchCount } from '../src/nav.js';
import { noiseAim } from '../src/watch.js';

const skip = csbihMissing('de_dust2') ?? false;
const core = skip ? null : await loadCore();

function session() {
  const level = loadLevel(core, 'de_dust2', { v16: false });
  const world = new core.world.World(level.hulls, { rules: level.rules, nav: level.nav });
  const host = csbihHost(core, world, level, { seed: 17 });
  return { world, host, brain: host.brain };
}

test('a sound below A comes from the incoming path, even with a shorter drop from A', { skip }, () => {
  const { brain } = session();
  for (const [origin, point] of [
    [[438, 2125, 132], [-409, 2203, -92]],
    [[718, 2515, 132], [-595, 2130, -92]],
  ]) {
    const s = { noise: { point, kind: 'step', at: 1, reactAt: 1, attends: true } };
    const view = noiseAim({ brain, s, me: { origin, eye: 17 }, team: brain.teams.CT, tick: 1, searchAt: searchCount(brain.nav), time: 1 });
    assert.ok(view && view.pitch >= 0 && view.pitch < 15);
  }
});

test('the last T dies, the CT runs at once, holds use and takes a nearby upgrade', { skip }, () => {
  const { world, host } = session();
  const controller = host.controller(1, { profile: { walkShare: 1, knifeRun: 0 } });
  const ct = world.addPlayer({ id: 1, team: 'CT', origin: [-1192, 2207, 36], yaw: -165, weapon: 'deagle', weapons: ['knife'], controller });
  const other = world.addPlayer({ id: 2, team: 'T', origin: [-2100, 1900, 36] });
  world.freezeUntil = 0;
  world.bomb = { state: 'planted', origin: [-1570, 2530, 0], explodeAt: 19.4, plantedAt: -15.6, busy: null };
  host.heard([{ type: 'planted', at: world.bomb.origin }]);
  world.step();
  other.alive = false;
  world.step();
  assert.equal(ct.lastCmd.weapon, 'knife');
  assert.ok(!ct.lastCmd.walk && !ct.lastCmd.reload);
  let started = null;
  while (world.time < 14 && world.bomb.state === 'planted') {
    world.step();
    if (world.bomb.busy) started ??= world.time;
    if (started) assert.ok(ct.lastCmd.use);
    else assert.ok(!ct.lastCmd.walk);
  }
  assert.ok(started && started < 3.2, String(started));
  assert.equal(world.bomb.state, 'defused');
  world.items.push({ id: 42, key: 'ak47', gun: { clip: 30, reserve: 0 }, pos: [-1580, 2444, 2], by: 2, t0: world.time });
  for (let i = 0; i < 480 && !ct.guns.has('ak47'); i++) world.step();
  assert.ok(ct.guns.has('ak47'));
});

test('a CT changes a full slot only at a visible upgrade with time left', { skip }, () => {
  for (const [name, seconds, swap] of [['ak47', 5, true], ['mac10', 5, false], ['ak47', 0.1, false]]) {
    const { world, host } = session();
    const controller = host.controller(1);
    const ct = world.addPlayer({ id: 1, team: 'CT', origin: [-1572, 2539, 36], yaw: -90, weapon: 'mp5', weapons: ['knife'], controller });
    world.freezeUntil = 0;
    world.bomb = { state: 'defused' };
    host.restartAt = () => seconds;
    world.items.push({ id: 42, key: name, gun: { clip: 30, reserve: 0 }, pos: [-1580, 2444, 2], by: 2, t0: 0 });
    for (let i = 0; i < seconds * 100 && !ct.guns.has(name); i++) world.step();
    assert.equal(ct.guns.has(name), swap);
    assert.equal(ct.guns.has('mp5'), !swap);
  }
});

function planted(origins, health, origin = [-1571, 2521, 0]) {
  const { world, host, brain } = session();
  world.bomb = { state: 'planted', origin, explodeAt: 35, plantedAt: 0, busy: null };
  world.freezeUntil = 0;
  const players = origins.map((origin, id) => {
    const player = world.addPlayer({ id, team: 'T', origin, controller: host.controller(id) });
    player.health = health;
    return player;
  });
  host.heard([{ type: 'planted', at: world.bomb.origin }]);
  // The team gives its posts over some ticks (angles.js planPosts).
  const waits = () => {
    const { hold } = brain.teams.T;
    return !hold || !scanned(hold.scan) || hold.queue.length || origins.some((_, id) => !brain.bots.get(id).s.post);
  };
  for (let i = 0; i < 200 && (!i || waits()); i++) world.step();
  return { world, host, brain, players };
}

test('a lone wounded T keeps cover with a view of the plant', { skip }, () => {
  const { world, brain, host } = planted([[-1570, 2530, 36]], 10, [-1570, 2530, 0]);
  const post = brain.bots.get(0).s.post;
  assert.equal(host.ports.traceLine([post.spot[0], post.spot[1], post.spot[2] + 17], [-1570, 2530, 8]), 1);
  assert.ok(post.cover > 1);
  for (let i = 0; i < 700; i++) {
    world.step();
    assert.deepEqual(brain.debug(0).point, post.spot);
  }
  const [x, y, z] = world.players.get(0).body.origin;
  assert.ok(Math.hypot(x - post.spot[0], y - post.spot[1]) < 32);
  const radians = world.players.get(0).yaw * Math.PI / 180;
  const rays = [Math.PI, -Math.PI / 2, Math.PI / 2].map((turn) =>
    192 * host.ports.traceLine([x, y, z + 17], [x + 192 * Math.cos(radians + turn), y + 192 * Math.sin(radians + turn), z + 17]));
  assert.ok(rays[0] < 150 && Math.min(rays[1], rays[2]) < 150);
});

test('five Ts share the plant and both entrances and keep their steps apart', { skip }, () => {
  const { world, brain, players } = planted([[-1571, 2521, 36], [-1617, 2722, 36], [-580, 2174, -92], [-1530, 2491, 36], [-509, 2110, -92]], 100);
  for (let tick = 0; tick < 1000; tick++) {
    if (tick % 25 === 0) {
      const posts = players.map((p) => brain.bots.get(p.id).s.post);
      const views = new Set(posts.map((p) => p.watch.join()));
      assert.ok(views.has(world.bomb.origin.join()) && views.size >= 3);
      const points = players.map((p) => brain.debug(p.id).point);
      for (const [i, a] of points.entries()) for (const b of points.slice(i + 1)) {
        assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) >= 180, String(tick));
      }
    }
    world.step();
  }
});

test('a group on the B ramp spreads before the bend and keeps moving', { skip }, () => {
  const { world, host, brain } = session();
  const starts = [[-1275, 2202, 36], [-1222, 2208, 36], [-1176, 2209, 36], [-1135, 2209, 30]];
  const points = [[-1977, 1545, 68], [-2080, 2112, 36], [-2115, 2852, 68], [-2091, 2095, 36]];
  const group = starts.map((origin, id) => {
    const p = world.addPlayer({ id, team: 'T', origin, controller: host.controller(id), weapon: 'ak47', yaw: -174 });
    p.body.velocity = [-221, 0, 0];
    p.body.onGround = true;
    return p;
  });
  world.addPlayer({ id: 9, team: 'CT', origin: [1200, 2600, 132] });
  world.freezeUntil = 0;
  world.bomb = { state: 'dropped', origin: [-1977, 1545, 32], busy: null };
  brain.frame(host.frame());
  for (const [i, point] of points.entries()) brain.bots.get(i).s.task = { kind: 'hunt', point, watch: point, until: 20 };
  let width = 0;
  for (let i = 0; i < 240; i++) {
    world.step();
    // The lead has already started the turn. Measure only the three followers.
    const ys = group.slice(1).map((p) => p.body.origin[1]);
    if (i < 35) width = Math.max(width, Math.max(...ys) - Math.min(...ys));
    if (i === 10) assert.deepEqual(group.map((p) => p.controller.state.lastGoal), ['fetch', 'hunt', 'hunt', 'hunt']);
  }
  assert.ok(width >= 42, String(width));
  assert.ok(group.every((p) => p.body.origin[0] < -1340));
});

test('the last kill cannot make a late defuse possible, but a kit can', { skip }, () => {
  for (const [seconds, kit, goal] of [[3, false, 'escape'], [3, true, 'escape'], [8, false, 'escape'], [8, true, 'defuse']]) {
    const { world, host, brain } = session();
    const ct = world.addPlayer({ id: 1, team: 'CT', origin: [-1570, 2360, 36], yaw: 90, kit, controller: host.controller(1) });
    const t = world.addPlayer({ id: 2, team: 'T', origin: [1200, 2600, 132] });
    world.freezeUntil = 0;
    world.bomb = { state: 'planted', origin: [-1570, 2530, 0], explodeAt: seconds + 0.1, plantedAt: seconds - 34.9, busy: null };
    host.heard([{ type: 'planted', at: world.bomb.origin }]);
    for (let i = 0; i < 10; i++) world.step();
    t.alive = false;
    world.step();
    assert.equal(brain.debug(1).goal, goal);
    while (world.bomb.state === 'planted' && world.time < seconds + 1) {
      if (goal === 'escape') assert.ok(!ct.lastCmd.use);
      world.step();
    }
    assert.equal(world.bomb.state, goal === 'escape' ? 'exploded' : 'defused');
  }
});

test('a CT keeps a visible item reserved through a jump and changes slots only on the ground', { skip }, () => {
  const { world, host, brain } = session();
  const controller = host.controller(1);
  const ct = world.addPlayer({ id: 1, team: 'CT', origin: [-1572, 2539, 36], yaw: -90, weapon: 'mp5', weapons: ['knife'], controller });
  world.freezeUntil = 0;
  world.bomb = { state: 'defused' };
  world.items.push({ id: 42, key: 'ak47', gun: { clip: 30, reserve: 0 }, pos: [-1580, 2444, 2], by: 2, t0: 0 });
  // Carry the last jump from free time into the pickup.
  const command = controller.command.bind(controller);
  let jumped = false;
  controller.command = (w, me) => {
    const cmd = command(w, me);
    if (!jumped && me.body.onGround) jumped = cmd.jump = true;
    return cmd;
  };
  let peak = 0;
  for (let i = 0; i < 200 && !ct.guns.has('ak47'); i++) {
    world.step();
    peak = Math.max(peak, ct.body.origin[2]);
    assert.equal(brain.debug(1).goal, 'pickup');
    assert.equal(brain.teams.CT.pickups.get(1), 42);
    if (!ct.body.onGround) assert.ok(!ct.lastCmd.drop);
  }
  assert.ok(peak > 60);
  assert.ok(ct.guns.has('ak47'));
  world.step();
  assert.ok(!brain.teams.CT.pickups.has(1));
});

test('two Ts keep a plant watcher when they refresh their posts', { skip }, () => {
  const { world, brain } = planted([[-1571, 2521, 36], [-1617, 2722, 36]], 100, [-1712, 2704, 0]);
  for (let i = 0; i < 500; i++) {
    const views = brain.teams.T.takenBy('watch');
    assert.ok(views.some((p) => flat(p, world.bomb.origin) < 1), String(world.time));
    world.step();
  }
});

test('a T watching the plant leaves each way of the CTs clear', { skip }, () => {
  const { world, brain } = planted([[-1571, 2521, 36], [-1617, 2722, 36]], 100, [-1648, 2704, 0]);
  for (let i = 0; i < 500; i++) {
    const guard = [...brain.bots.values()].find((bot) => flat(bot.s.post.watch, world.bomb.origin) < 1);
    assert.ok(guard);
    for (const g of brain.teams.T.hold.points) assert.ok(flat(guard.s.lastPoint, g) >= 300, `${guard.s.lastPoint} at the gate ${g}`);
    world.step();
  }
});

test('post views use the CT routes, while the original site entries still start on the T side', { skip }, () => {
  const { brain } = planted([[-1571, 2521, 36], [-1617, 2722, 36], [-580, 2174, -92]], 100);
  const site = siteInfo(brain, brain.teams.T.bomb.site);
  assert.ok(site.entries.some((p) => flat(p, [-1792, 2080]) < 1));
  const views = brain.teams.T.takenBy('watch');
  // Each view is the bomb or a gate of the CTs (sites.js gatesOf), and the short way of the CTs has a T.
  const gates = gatesOf(brain, [-1571, 2521, 0]).map((g) => g.point);
  assert.ok(views.every((p) => gates.includes(p) || flat(p, [-1571, 2521]) < 1));
  assert.ok(views.includes(gates[0]));
  assert.ok(views.every((p) => flat(p, [-1792, 2080]) > 1));
});

test('leaving a post releases the position, next step and view together', { skip }, () => {
  for (const task of ['escape', 'stop-defuse', 'free']) {
    const { world, brain, host } = planted([[-1571, 2521, 36], [-1617, 2722, 36]], 100);
    const ct = world.addPlayer({ id: 9, team: 'CT', origin: [1300, 2600, 132] });
    world.step();
    const team = brain.teams.T;
    const claims = () => ['post', 'shift', 'watch'].filter((k) => team.taken.get(k)?.has(0));
    assert.equal(claims().length, 3);
    if (task === 'escape') world.bomb.explodeAt = world.time + 10;
    if (task === 'free') ct.alive = false;
    if (task === 'stop-defuse') host.heard([{ type: 'defusing', player: 9 }]);
    for (let i = 0; i < 100 && brain.debug(0).goal === 'post'; i++) world.step();
    assert.equal(brain.debug(0).goal, task);
    assert.deepEqual(claims(), []);
    assert.equal(brain.bots.get(0).s.post, null);
  }
});

test('at B two Ts claim only the gates that the floor of their step sees', { skip }, () => {
  const { world, brain, host } = planted([[-1571, 2521, 36], [-1617, 2722, 36]], 100);
  const eye = (p) => [p[0], p[1], p[2] + 17];
  for (let i = 0; i < 1500; i++) {
    world.step();
    for (const id of [0, 1]) {
      const { point } = brain.debug(id);
      const claims = brain.teams.T.taken.get('angles')?.get(id) ?? [];
      if (!point || !brain.bots.get(id).s.post) continue;
      for (const g of claims) assert.ok(host.ports.traceLine(eye(point), eye(g)) >= 1, `T ${id}, tick ${i}: from ${point} no line to the gate ${g}`);
    }
  }
});

test('a CT at a C4 in the middle of Dust II takes a corner that no way of the Ts sees', { skip }, () => {
  const { world, host, brain } = session();
  const at = [-416, 1856, -128];
  world.addPlayer({ id: 1, team: 'CT', origin: [-580, 2174, -92], yaw: -62, controller: host.controller(1) });
  world.addPlayer({ id: 9, team: 'T', origin: brain.spawnMid.T, yaw: 90 });
  world.bomb = { state: 'dropped', origin: at, carrier: null, busy: null };
  world.freezeUntil = 0;
  for (let i = 0; i < 200 && !brain.teams.CT.camp?.posts.get(1); i++) world.step();
  const { point } = brain.teams.CT.camp.posts.get(1);
  const line = (to) => host.ports.traceLine([point[0], point[1], point[2] + 17], to) >= 1;
  assert.ok(line([at[0], at[1], at[2] + 8]), 'it sees the C4');
  for (const g of gatesOf(brain, at, 'T')) assert.ok(!line([g.point[0], g.point[1], g.point[2] + 17]), `${point} is in sight of ${g.point}`);
});

test('the work for the posts after a plant is spread over the ticks', { skip }, () => {
  const { world, brain } = session();
  let lines = 0;
  const { traceLine } = brain.ports;
  brain.ports.traceLine = (...args) => {
    lines++;
    return traceLine(...args);
  };
  brain.join(1);
  brain.join(2);
  const at = [-1571, 2521, 0];
  const own = { money: 0, armor: 0, helmet: false, kit: false, weapons: { knife: { clip: 0, reserve: 0 }, ak47: { clip: 30, reserve: 90 } }, punch: [0, 0], zoom: 0, blindUntil: 0, stamina: 0, reloading: false, hurt: null, canBuy: false };
  const p = (id, team, origin, mine) => ({ id, team, alive: true, origin, velocity: [0, 0, 0], yaw: 0, pitch: 0, eye: 17, ducked: false, onGround: true, onLadder: false, health: 100, weapon: 'ak47', silenced: false, own: mine });
  const most = [];
  for (let tick = 1; tick <= 300; tick++) {
    lines = 0;
    brain.frame({ time: tick / 100, dt: 0.01, round: { number: 1, phase: 'live', timeLeft: 60, c4Timer: 35, knives: false, score: null }, smokes: [], players: [p(1, 'T', [-1571, 2521, 36], own), p(2, 'T', [-1617, 2722, 36], own), p(9, 'CT', brain.spawnMid.CT, null)],
      bomb: tick < 5 ? null : { state: 'planted', origin: at, carrier: null, explodeAt: 40, defuser: null, arming: null }, events: tick === 5 ? [{ type: 'planted', player: 1, at }] : [] });
    most.push(lines);
  }
  assert.ok(brain.bots.get(1).s.post && brain.bots.get(2).s.post);
  // The scan has 250 lines a tick. The choice of one T and its steps come on top.
  assert.ok(Math.max(...most) < 700, `${Math.max(...most)} lines in one tick`);
});
