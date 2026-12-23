// The throws on the run (throws.js) in the real game core, on de_dust2: the front of the ways in, the answer to a call,
// the gun that comes back for a fight, and a team that keeps out of its own HE.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { csbihMissing, loadCore, loadLevel } from '../hosts/csbih/load.js';
import { csbihHost } from '../hosts/csbih/adapter.js';
import { runMatch, referenceKind } from '../hosts/csbih/arena.js';
import { fatalKind } from '../hosts/csbih/kind.js';
import { siteInfo, waysIn } from '../src/sites.js';
import { nearestNode, nodePoint } from '../src/nav.js';
import { solveThrow } from '../src/grenades.js';
import { yawTo } from '../src/geometry.js';

const MAP = 'de_dust2';
const skip = csbihMissing(MAP) ?? false;
const core = skip ? null : await loadCore();
const level = skip ? null : loadLevel(core, MAP);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const EYE = 17;

/** Posts with a place out of their sight that a throw from a stand reaches: [{post, place}]. */
function standsOf() {
  const { brain } = csbihHost(core, new core.world.World(level.hulls, { seed: 1, nav: level.nav, rules: level.rules }), level, { seed: 1 });
  const { nav, ports } = brain;
  const out = [];
  for (const k of [0, 1]) {
    const { posts, ways } = siteInfo(brain, k);
    for (const { point: post } of posts.filter((p) => !p.late)) {
      const eye = [post[0], post[1], post[2] + EYE];
      const place = ways.flatMap((w) => w.floors.map((f) => f.point)).find((p) => {
        const d = Math.hypot(p[0] - post[0], p[1] - post[1]);
        return d > 650 && d < 1000 && ports.traceLine(eye, [p[0], p[1], p[2] + EYE]) < 1 && solveThrow(ports, 'he', eye, p, yawTo(eye, p)).miss < 120;
      });
      if (place) out.push({ post, place: nodePoint(nav, nearestNode(nav, place, 4, 96)) });
    }
  }
  return out;
}
const stands = skip ? [] : standsOf();

/**
 * A CT with an M4A1 and `nades` at a post, and an enemy that a teammate calls behind a corner. `at` puts
 * more players into the world: (place of the call) -> [{id, team, origin, bot (true for one of the brain)}]. Runs `seconds`; `each(world, bot, enemy, ports, host)` sees
 * each tick. `throws`: what the bot told its team of its throws. `lag`: the commands of the bot get to the game so many ticks
 * late, as on a real server.
 */
function answer({ seed, nades, seconds = 6, at = () => [], each = () => {}, lag = 0 }) {
  const world = new core.world.World(level.hulls, { seed, nav: level.nav, rules: level.rules });
  const host = csbihHost(core, world, level, { seed });
  const { ports } = host.brain;
  const { post, place } = stands[seed % stands.length];
  const think = host.brain.think.bind(host.brain);
  const late = [];
  host.brain.think = (id) => {
    const cmd = think(id);
    if (id !== 1 || !lag) return cmd;
    late.push(cmd);
    return late.length > lag ? late.shift() : { ...cmd, attack: false, forward: 0, side: 0 };
  };
  world.addPlayer({ id: 1, team: 'CT', origin: post, yaw: 0, weapon: 'm4a1', weapons: ['knife', 'm4a1', 'usp', ...nades], controller: host.controller(1) });
  // An enemy far away keeps the round alive.
  world.addPlayer({ id: 9, team: 'T', origin: level.rules.spawns.find((s) => s.side === 'T').origin, controller: null });
  for (const { bot = false, ...p } of at(place)) world.addPlayer({ controller: bot ? host.controller(p.id) : null, ...p });
  const bursts = [];
  const spare = world.players.get(9);
  for (let i = 0; i < seconds * 100; i++) {
    if (i % 50 === 0) host.brain.teams.CT.call(9, place, 0, world.time);
    world.step();
    each(world, world.players.get(1), spare, ports, host);
    for (const e of world.events) if (e.type === 'burst') bursts.push(e);
    world.events.length = 0;
  }
  return { bursts, place, bot: world.players.get(1), world, throws: host.brain.teams.CT.throws, flashes: host.brain.teams.CT.flashes };
}

test('the ways of the attackers have a front, where a defender is as early as the attacker', { skip }, () => {
  const { brain } = csbihHost(core, new core.world.World(level.hulls, { seed: 1, nav: level.nav, rules: level.rules }), level, { seed: 1 });
  for (const k of [0, 1]) {
    const ways = waysIn(brain, k);
    assert.equal(ways.length, siteInfo(brain, k).entries.length);
    for (const { floors, front } of ways) {
      assert.ok(front > 5 && front < floors[floors.length - 1].at, `front at ${front.toFixed(1)} s`);
      for (let i = 1; i < floors.length; i++) assert.ok(floors[i].at > floors[i - 1].at);
    }
  }
});

test('a bot answers a call with an HE that goes off near the place, and its rifle comes back', { skip }, () => {
  let thrown = 0;
  let near = 0;
  for (let seed = 1; seed <= 16; seed++) {
    const { bursts, place, bot } = answer({ seed, nades: ['hegrenade'], seconds: 9 });
    if (!bursts.length) continue;
    thrown++;
    assert.equal(bursts[0].kind, 'he');
    if (dist(bursts[0].at, place) < 300) near++;
    assert.equal(bot.weapon, 'm4a1');
  }
  assert.ok(thrown >= 3, `${thrown} of 16 throw`);
  // A bounce off an edge can take one far away.
  assert.ok(near >= thrown * 0.6, `${near} of ${thrown} go off near the call`);
});

test('no HE goes to a place where a teammate stands', { skip }, () => {
  for (let seed = 1; seed <= 16; seed++) {
    const { bursts } = answer({ seed, nades: ['hegrenade'], seconds: 9, at: (place) => [{ id: 2, team: 'CT', origin: place }] });
    assert.equal(bursts.length, 0, `seed ${seed}`);
  }
});

test('no flashbang goes off in sight of a teammate near it', { skip }, () => {
  const { brain } = csbihHost(core, new core.world.World(level.hulls, { seed: 1, nav: level.nav, rules: level.rules }), level, { seed: 1 });
  const line = (a, b) => brain.ports.traceLine([a[0], a[1], a[2] + 2], [b[0], b[1], b[2] + EYE]) >= 1;
  const floors = [0, 1].flatMap((k) => siteInfo(brain, k).ways.flatMap((w) => w.floors.map((f) => f.point)));
  // A teammate in sight of the place, too far away for the rule of the distance alone.
  const mateOf = (place) => floors.find((p) => dist(p, place) > 550 && dist(p, place) < 750 && line(place, p));
  const blinds = (e, mate) => dist(e.at, mate) < 1000 && line(e.at, mate);
  let alone = 0;
  let beside = 0;
  for (let seed = 1; seed <= 32; seed++) {
    const free = answer({ seed, nades: ['flashbang'], seconds: 6 });
    const mate = mateOf(free.place);
    if (!mate) continue;
    alone += free.bursts.filter((e) => blinds(e, mate)).length;
    beside += answer({ seed, nades: ['flashbang'], seconds: 6, at: () => [{ id: 2, team: 'CT', origin: mate }] }).bursts.filter((e) => blinds(e, mate)).length;
  }
  assert.ok(alone >= 3, `${alone} flashbangs go off in sight of the empty place`);
  assert.ok(beside <= alone * 0.4, `${beside} of ${alone} with a teammate there`);
});

test('an enemy in sight takes the grenade out of the hand', { skip }, () => {
  let seen = 0;
  for (let seed = 1; seed <= 12; seed++) {
    let since = null;
    let back = null;
    const { bursts } = answer({
      seed, nades: ['hegrenade'], seconds: 7,
      each(world, bot, enemy, ports) {
        const yaw = (bot.yaw * Math.PI) / 180;
        const o = bot.body.origin;
        // The enemy comes into the middle of the bot's view, where no wall is.
        if (since === null && bot.weapon === 'hegrenade' && ports.traceLine([o[0], o[1], o[2] + EYE], [o[0] + Math.cos(yaw) * 230, o[1] + Math.sin(yaw) * 230, o[2] + 2]) >= 1) {
          enemy.body.origin = [o[0] + Math.cos(yaw) * 200, o[1] + Math.sin(yaw) * 200, o[2] + 2];
          enemy.health = 10000;
          since = world.time;
        }
        if (since !== null && back === null && bot.weapon === 'm4a1') back = world.time - since;
      },
    });
    if (since === null) continue;
    seen++;
    assert.ok(back !== null && back < 1.2, `seed ${seed}: the rifle is back after ${back?.toFixed(2)} s`);
    assert.equal(bursts.length, 0, `seed ${seed}: no throw`);
  }
  assert.ok(seen >= 3, `${seen} of 12 had the grenade in the hand`);
});

/** Runs `answer` for seeds 1 to `most`, with `act(world, bot, enemy, host)` once: at the first tick with the grenade in the hand, or where `when(bot, world)` says. */
function during(most, options, act, when = (bot) => bot.weapon === 'hegrenade' || bot.weapon === 'flashbang') {
  const out = [];
  for (let seed = 1; seed <= most; seed++) {
    let at = null;
    let gun = null;
    const r = answer({
      nades: ['hegrenade'], ...options, seed,
      each(world, bot, enemy, ports, host) {
        if (at === null && when(bot, world)) {
          act(world, bot, enemy, host);
          at = world.time;
        } else if (at !== null && gun === null && bot.weapon === 'm4a1') gun = world.time - at;
        // Later the bot looks for a new throw.
        if (at !== null && world.time - at > 2) options.stop?.(bot);
      },
    });
    if (at !== null) out.push({ seed, at, gun, ...r });
  }
  assert.ok(out.length >= 3, `${out.length} of ${most} had the grenade in the hand`);
  return out;
}
const pinOut = (bot) => (bot.guns.get('hegrenade')?.pin ?? null) !== null;
const stop = (bot) => bot.guns.delete('hegrenade');

test('danger during the draw brings the gun back before the pin comes out', { skip }, () => {
  const dangers = {
    call: (world, bot, enemy, host) => host.brain.teams.CT.call(8, bot.body.origin.map((v, i) => (i === 0 ? v + 200 : v)), 0, world.time),
    hit: (world, bot) => { bot.lastHurt = { at: world.time, by: 9 }; },
    flash: (world, bot) => { bot.blind = { blindUntil: world.time + 2 }; },
  };
  for (const [name, act] of Object.entries(dangers)) {
    for (const { seed, gun, throws } of during(10, { seconds: 7, stop }, act)) {
      assert.equal(throws.length, 0, `${name}, seed ${seed}: no throw`);
      assert.ok(gun !== null && gun < 0.5, `${name}, seed ${seed}: the rifle is back after ${gun?.toFixed(2)} s`);
    }
  }
});

test('the team hears of a throw when a fight starts at once after it', { skip }, () => {
  const fight = (world, bot, enemy, host) => {
    const { s } = host.brain.bots.get(1);
    s.target = { id: 9, origin: [...enemy.body.origin], velocity: [0, 0, 0], eye: EYE, ducked: false };
    s.lastSeen = [...enemy.body.origin];
    s.seenAt = world.time;
  };
  for (const { seed, throws } of during(12, { seconds: 9 }, fight, (bot, world) => world.events.some((e) => e.type === 'throw'))) assert.equal(throws.length, 1, `seed ${seed}`);
});

test('a grenade that is gone without a throw is no throw of the team', { skip }, () => {
  for (const nade of ['hegrenade', 'flashbang']) {
    const gone = (world, bot) => {
      bot.guns.delete(nade);
      bot.weapon = 'm4a1';
    };
    for (const { seed, throws, flashes } of during(12, { seconds: 7, nades: [nade] }, gone)) assert.deepEqual([throws, flashes], [[], []], `${nade}, seed ${seed}`);
  }
});

test('the team hears of the grenade that falls from a bot that dies with the pin out, and only of that one', { skip }, () => {
  const die = (world, bot) => {
    bot.alive = false;
    bot.health = 0;
    bot.diedAt = world.time;
  };
  // Another bot of the team lives on, far away: the brain hears of the round through it.
  const at = () => [{ id: 2, team: 'CT', origin: level.rules.spawns.find((s) => s.side === 'CT').origin, bot: true }];
  for (const { seed, throws, bot } of during(12, { seconds: 7, at }, die, pinOut)) {
    assert.equal(throws.length, 1, `seed ${seed}`);
    assert.ok(dist(throws[0].point, bot.body.origin) < 60, `seed ${seed}: beside the body`);
  }
  for (const { seed, throws } of during(12, { seconds: 7, at }, die)) assert.equal(throws.length, 0, `seed ${seed}: the pin was in`);
});

test('a bot fills its empty rifle before it draws a grenade', { skip }, () => {
  let thrown = 0;
  for (let seed = 1; seed <= 20; seed++) {
    let empty = false;
    const { throws } = answer({
      seed, nades: ['hegrenade'], seconds: 9,
      each(world, bot) {
        const rifle = bot.guns.get('m4a1');
        if (world.time < 0.015) rifle.clip = 0;
        if (bot.weapon === 'hegrenade' && rifle.clip === 0) empty = true;
      },
    });
    assert.ok(!empty, `seed ${seed}`);
    thrown += throws.length;
  }
  assert.ok(thrown >= 3, `${thrown} throws after the reload`);
});

test('no HE leaves the hand for a place where it hurts its thrower', { skip }, () => {
  let thrown = 0;
  for (let seed = 1; seed <= 48; seed++) {
    let from = null;
    const { throws, bursts } = answer({
      seed, nades: ['hegrenade'], seconds: 9,
      each(world, bot) {
        if (world.events.some((e) => e.type === 'throw')) from = [...bot.body.origin];
      },
    });
    if (!throws.length) continue;
    thrown++;
    assert.ok(dist(throws[0].point, from) > 350, `seed ${seed}: ${dist(throws[0].point, from).toFixed(0)} units from the thrower`);
    assert.ok(dist(bursts[0].at, throws[0].point) < 120, `seed ${seed}: the burst is ${dist(bursts[0].at, throws[0].point).toFixed(0)} units from the place that the team knows`);
  }
  assert.ok(thrown >= 9, `${thrown} of 48 throw`);
});

test('a server that answers late: the team hears of each throw, and the thrower keeps out of its own burst', { skip }, () => {
  let thrown = 0;
  let wrong = 0;
  for (const lag of [3, 4]) {
    for (let seed = 1; seed <= 56; seed++) {
      const { throws, bursts, bot } = answer({ seed, nades: ['hegrenade'], seconds: 7, lag, at: () => (seed === 23 ? [{ id: 2, team: 'CT', origin: [-1664, 2048, 36] }] : []) });
      // A throw near the end of the time has no burst yet.
      const done = throws.filter((t) => t.at < 5);
      assert.equal(done.length, bursts.length, `seed ${seed}, lag ${lag}`);
      if (!bursts.length) continue;
      thrown++;
      // The bot runs on until the server answers, so an edge can turn a few grenades away.
      if (dist(bursts[0].at, throws[0].point) > 200) wrong++;
      assert.ok(bot.health > 85, `seed ${seed}, lag ${lag}: ${bot.health} health left`);
    }
  }
  assert.ok(thrown >= 12, `${thrown} throws`);
  assert.ok(wrong <= thrown * 0.1, `${wrong} of ${thrown} throws went to another place than the team knows`);
});

test('a bot that dies just after the key went up: the team hears of the place of the throw and of the body', { skip }, () => {
  let died = 0;
  for (let seed = 1; seed <= 24; seed++) {
    let body = null;
    const { throws } = answer({
      seed, nades: ['hegrenade'], seconds: 7, lag: 3,
      at: () => [{ id: 2, team: 'CT', origin: level.rules.spawns.find((s) => s.side === 'CT').origin, bot: true }],
      each(world, bot, enemy, ports, host) {
        if (body || (host.brain.bots.get(1).s.throw?.letAt ?? null) === null) return;
        bot.alive = false;
        bot.health = 0;
        bot.diedAt = world.time;
        body = [...bot.body.origin];
      },
    });
    if (!body) continue;
    died++;
    assert.equal(throws.length, 2, `seed ${seed}`);
    assert.ok(throws.some((t) => dist(t.point, body) < 60), `seed ${seed}: beside the body`);
  }
  assert.ok(died >= 4, `${died} died`);
});

test('no HE leaves the hand while a teammate stands in its way', { skip }, () => {
  const at = () => [{ id: 2, team: 'CT', origin: [-1664, 2048, 36] }];
  let thrown = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const { bursts, world } = answer({ seed, nades: ['hegrenade'], seconds: 7, at });
    if (!bursts.length) continue;
    thrown++;
    assert.equal(world.players.get(2).health, 100, `seed ${seed}`);
  }
  assert.ok(thrown >= 5, `${thrown} throws`);
});

test('a thrower that runs after its own HE stops before the burst', { skip }, () => {
  const { bursts, bot } = answer({ seed: 54, nades: ['hegrenade'], seconds: 7, lag: 3 });
  assert.equal(bursts.length, 1);
  assert.ok(bot.health > 85, `${bot.health} health left`);
});

test('in a match the bots buy grenades and throw them, most of them on the move', { skip }, () => {
  const m = runMatch({ core, level, sides: { T: fatalKind(core, level), CT: referenceKind(core) }, seed: 3, rounds: 6 });
  assert.ok(m.measure.fatal.throws >= 6, `${m.measure.fatal.throws} throws in 6 rounds`);
});

test('in a rush a T throws its smoke between a post and a way in of the site, and in no other round', { skip }, () => {
  /** The smokes of four Ts, each with one, in the first 20 s: [{point (where it lies), t}]. */
  const smokesOf = (seed, rush) => {
    const world = new core.world.World(level.hulls, { seed, nav: level.nav, rules: level.rules });
    const host = csbihHost(core, world, level, { seed });
    const [ts, cts] = ['T', 'CT'].map((side) => level.rules.spawns.filter((s) => s.side === side));
    for (let id = 1; id <= 4; id++) world.addPlayer({ id, team: 'T', origin: ts[id].origin, yaw: 0, weapon: 'glock18', weapons: ['knife', 'glock18', 'smokegrenade'], controller: host.controller(id) });
    world.addPlayer({ id: 9, team: 'CT', origin: cts[0].origin, controller: null });
    world.freezeUntil = 0;
    const smokes = new Map();
    for (let i = 0; i < 2000; i++) {
      world.step();
      // The call of the team is not the matter here.
      if (i === 0) host.brain.teams.T.plan = { site: 1, goAt: 0, te: null, spots: null, rush };
      for (const g of world.grenades) if (g.kind === 'smoke' && g.burst !== null) smokes.set(g, { point: [...g.pos], t: world.time });
    }
    return { smokes: [...smokes.values()], info: siteInfo(host.brain, 1) };
  };
  let thrown = 0;
  let cuts = 0;
  for (let seed = 1; seed <= 5; seed++) {
    const { smokes, info } = smokesOf(seed, true);
    for (const { point } of smokes) {
      thrown++;
      // The nearest line from a post to a way in that it watches.
      const off = Math.min(...info.posts.flatMap((post) => info.entries.filter((_, i) => post.sees[i]).map((b) => {
        const a = post.point;
        const [x, y] = [b[0] - a[0], b[1] - a[1]];
        const part = Math.max(0, Math.min(1, ((point[0] - a[0]) * x + (point[1] - a[1]) * y) / (x * x + y * y)));
        return Math.hypot(a[0] + x * part - point[0], a[1] + y * part - point[1]);
      })));
      if (off < 140) cuts++;
    }
  }
  assert.ok(thrown >= 4, `${thrown} smokes in 5 rushes`);
  assert.ok(cuts >= 0.8 * thrown, `${cuts} of ${thrown} smokes cut a line`);
  assert.equal(smokesOf(1, false).smokes.length, 0);
});
