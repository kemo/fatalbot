// The scope of a sniper rifle in a fight (fight.js scopeReady), on frames made by hand (support/flat-host.js): no
// shot at a far enemy before the scope is up and the crosshair is at rest on it, a shot without the scope only
// near, the scope back before the next far shot, single shots of an automatic sniper rifle, and the pistol in the
// time of the bolt.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBrain, DEFAULT_PROFILE } from '../src/brain.js';
import { NO_SCOPE } from '../src/weapons.js';
import { csbihMissing, loadCore, loadLevel } from '../hosts/csbih/load.js';
import { csbihHost } from '../hosts/csbih/adapter.js';
import { longPosts } from '../src/sites.js';
import { flatMap, flatPorts, frameAt, player } from './support/flat-host.js';

const SEEDS = Array.from({ length: 12 }, (_, i) => i + 1);
// The seconds from one shot to the next, and the guns with a bolt, as the game has them.
const CYCLE = { awp: 1.45, scout: 1.25, g3sg1: 0.25, sg550: 0.25, usp: 0.15 };
const BOLT = new Set(['awp', 'scout']);
const SNIPERS = new Set(['awp', 'scout', 'g3sg1', 'sg550']);
const DT = 0.01;
const turn = (d) => ((((d + 540) % 360) + 360) % 360) - 180;
// The enemy stands in the middle of the bot's view until the bot notices it, and from then on this many degrees to
// the left: the hand has a way to go.
const BEARING = 12;

/**
 * A bot with the sniper rifle `gun` at the origin and an enemy `distance` units ahead, which takes no hit. The
 * loop plays the hand of the game: the right button turns the scope (0, 1, 2, 0), a shot takes a round, a shot of
 * a rifle with a bolt takes the scope off and the game brings it back after the bolt, a new weapon takes the draw
 * time. Returns the shots {tick, weapon, zoom, off (degrees from the view to the enemy)}, the tick of the first
 * sight (`saw`), the ticks with the right button down (`scope`), the scope and the view by tick, and the weapons
 * that the bot asked for.
 */
function duel(seed, { distance, gun = 'awp', ticks = 400 }) {
  const brain = createBrain({ map: flatMap({ size: 80, spawns: [-1100, 1100] }), ports: flatPorts({ half: -1 }), seed });
  brain.join(1);
  const guns = { knife: { clip: 0, reserve: 0 }, [gun]: { clip: 10, reserve: 30 }, usp: { clip: 12, reserve: 24 } };
  const out = { shots: [], scope: [], zoom: [], asked: [], views: [], saw: null };
  const moved = [Math.cos((BEARING * Math.PI) / 180) * distance, Math.sin((BEARING * Math.PI) / 180) * distance, 36];
  let [yaw, pitch, weapon, zoom, resume, nextAttack, nextSecondary] = [0, 0, gun, 0, 0, 0, 0];
  for (let tick = 1; tick <= ticks; tick++) {
    const time = tick * DT;
    const me = player(1, 'T', [0, 0, 36], { own: true, yaw, pitch, weapon });
    me.own.weapons = structuredClone(guns);
    me.own.zoom = zoom;
    brain.frame(frameAt(tick, [me, player(2, 'CT', out.saw ? moved : [distance, 0, 36], { yaw: 180 })]));
    const cmd = brain.think(1);
    if (brain.bots.get(1).s.target) out.saw ??= tick;
    // Until the bot notices the enemy its view stays: each fight starts with the same turn to make.
    if (out.saw) [yaw, pitch] = [cmd.yaw, cmd.pitch];
    out.zoom[tick] = zoom;
    out.views[tick] = yaw;
    if (cmd.attack2) out.scope.push(tick);
    if (cmd.weapon && cmd.weapon !== weapon) {
      out.asked.push({ tick, weapon: cmd.weapon });
      [weapon, zoom, resume, nextAttack] = [cmd.weapon, 0, 0, time + (BOLT.has(cmd.weapon) ? CYCLE[cmd.weapon] : 0.75)];
      nextSecondary = nextAttack;
      continue;
    }
    if (resume && time >= nextAttack) [zoom, resume] = [resume, 0];
    if (cmd.attack2 && SNIPERS.has(weapon) && time >= nextSecondary) {
      zoom = (zoom + 1) % 3;
      nextSecondary = time + 0.3;
    } else if (cmd.attack && time >= nextAttack && guns[weapon].clip > 0) {
      out.shots.push({ tick, weapon, zoom, off: Math.abs(turn(yaw - BEARING)) });
      guns[weapon].clip--;
      nextAttack = nextSecondary = time + CYCLE[weapon];
      if (BOLT.has(weapon) && zoom > 0) [resume, zoom] = [zoom, 0];
    }
  }
  return out;
}

/** The first tick at which the frame showed the scope up, from `from` on. */
const scopeUp = (zoom, from = 1) => zoom.findIndex((z, tick) => tick >= from && z > 0);

test('a far enemy: no shot of a sniper rifle before the scope is up and the crosshair is at rest on the enemy', () => {
  // The least time of the eye through the scope: 0.8 of the reaction of the profile.
  const eye = Math.floor((DEFAULT_PROFILE.reaction * 0.8) / DT);
  for (const gun of ['awp', 'scout', 'g3sg1', 'sg550']) {
    for (const seed of SEEDS) {
      const { shots, zoom, views, saw } = duel(seed, { distance: 1000, gun });
      const first = shots[0];
      assert.ok(first, `${gun}, seed ${seed}: the bot fires`);
      assert.ok(shots.every((shot) => shot.zoom > 0), `${gun}, seed ${seed}: each shot goes through the scope`);
      const up = scopeUp(zoom);
      assert.ok(first.tick - up >= eye, `${gun}, seed ${seed}: the scope was up for ${first.tick - up} ticks before the shot, the eye needs ${eye}`);
      assert.ok(first.tick - saw <= 90, `${gun}, seed ${seed}: the first shot comes within 0.9 s of the first sight (${first.tick - saw} ticks)`);
      // The body is 0.8 degrees wide to each side at 1000 units, and the aim takes 0.5 degrees more. The point of the aim
      // lies up to 8 units (0.4 degrees) beside the middle.
      assert.ok(first.off <= 1.7, `${gun}, seed ${seed}: the crosshair is on the enemy at the shot (${first.off.toFixed(2)} degrees off)`);
      // At rest on the enemy: the crosshair lay on the body for the 0.08 s before the shot.
      const before = views.slice(first.tick - 8, first.tick + 1).map((view) => Math.abs(turn(view - BEARING)));
      assert.ok(Math.max(...before) <= 1.7, `${gun}, seed ${seed}: the crosshair lay on the enemy before the shot (${Math.max(...before).toFixed(2)} degrees off at most in 0.08 s)`);
    }
  }
});

test('a near enemy: a shot of a sniper rifle without the scope is allowed, and no time goes to the scope', () => {
  for (const seed of SEEDS) {
    const near = duel(seed, { distance: NO_SCOPE - 100, ticks: 150 });
    assert.ok(near.shots.length && near.shots[0].zoom === 0, `seed ${seed}: the shot leaves without the scope`);
    assert.equal(near.scope.length, 0, `seed ${seed}: no press of the scope`);
    const far = duel(seed, { distance: NO_SCOPE + 100, ticks: 150 });
    assert.ok(far.shots.length && far.shots.every((shot) => shot.weapon !== 'awp' || shot.zoom > 0), `seed ${seed}: a little further away the shot of the rifle goes through the scope`);
    assert.ok(near.shots[0].tick < far.shots[0].tick, `seed ${seed}: the shot without the scope comes sooner (tick ${near.shots[0].tick} against ${far.shots[0].tick})`);
  }
});

test('after a shot the scope comes back before the next far shot, and the next shot is aimed again', () => {
  const eye = Math.floor((DEFAULT_PROFILE.reaction * 0.8) / DT);
  for (const seed of SEEDS) {
    const { shots, zoom, scope } = duel(seed, { distance: 1000, ticks: 450 });
    assert.ok(shots.length >= 2, `seed ${seed}: two shots in 4.5 s`);
    const [first, second] = shots;
    assert.equal(zoom[first.tick + 1], 0, 'the game takes the scope off at the shot');
    const back = scopeUp(zoom, first.tick + 1);
    assert.ok(back > first.tick + 140, `seed ${seed}: the bolt brings the scope back (tick ${back})`);
    assert.ok(second.zoom > 0 && second.tick - back >= eye, `seed ${seed}: the second shot goes through the scope, ${second.tick - back} ticks after it came back`);
    // A press in the time of the bolt would turn the scope on to its second level when the game brings it back.
    assert.ok(!scope.some((tick) => tick > first.tick && tick <= back), `seed ${seed}: no press of the scope in the time of the bolt`);
  }
});

test('an automatic sniper rifle fires single aimed shots through the scope far away, and a row of shots near', () => {
  for (const seed of SEEDS) {
    for (const [gun, rest] of [['g3sg1', 100], ['sg550', 70]]) {
      const { shots } = duel(seed, { distance: 1000, gun, ticks: 500 });
      assert.ok(shots.length >= 2 && shots.every((shot) => shot.zoom > 0), `${gun}, seed ${seed}: shots through the scope`);
      const gaps = shots.slice(1).map((shot, i) => shot.tick - shots[i].tick);
      assert.ok(Math.min(...gaps) >= rest, `${gun}, seed ${seed}: ${Math.min(...gaps)} ticks between two shots at the least, the accuracy needs ${rest}`);
    }
    const near = duel(seed, { distance: 200, gun: 'g3sg1', ticks: 200 });
    const gaps = near.shots.slice(1).map((shot, i) => shot.tick - near.shots[i].tick);
    assert.ok(near.shots.length >= 4 && Math.min(...gaps) <= 30, `seed ${seed}: near, the trigger stays down (${near.shots.length} shots)`);
  }
});

test('with the bolt at work and the enemy near and in sight, a sniper takes the pistol; far away it waits for the bolt', () => {
  for (const seed of SEEDS) {
    const near = duel(seed, { distance: 450, ticks: 300 });
    const shot = near.shots[0];
    assert.ok(shot && shot.weapon === 'awp' && shot.zoom > 0, `seed ${seed}: the first shot is the rifle's, through the scope`);
    const asked = near.asked[0];
    assert.ok(asked && asked.weapon === 'usp' && asked.tick > shot.tick && asked.tick <= shot.tick + 10, `seed ${seed}: the pistol comes out after the shot (${asked?.weapon} at tick ${asked?.tick}, the shot at ${shot.tick})`);
    assert.ok(near.shots.some((s) => s.weapon === 'usp' && s.tick < shot.tick + 145), `seed ${seed}: the pistol fires before the bolt is worked`);
    const far = duel(seed, { distance: 1000, ticks: 300 });
    assert.equal(far.asked.length, 0, `seed ${seed}: at 1000 units the rifle stays in the hand`);
  }
});

const skip = csbihMissing('de_dust2') ?? false;

/** A CT with the gun alone on de_dust2 from its spawn on, with one T that stands at its own spawn: the CT by tick. */
async function defend(weapon, seed, seconds) {
  const core = await loadCore();
  const level = loadLevel(core, 'de_dust2');
  const world = new core.world.World(level.hulls, { nav: level.nav, rules: level.rules, seed });
  const host = csbihHost(core, world, level, { seed });
  const spawn = (side) => level.rules.spawns.find((s) => s.side === side);
  const still = { command: (_, p) => ({ forward: 0, side: 0, jump: false, duck: false, walk: false, attack: false, use: false, yaw: p.yaw, pitch: p.pitch }) };
  world.addPlayer({ id: 9, name: 't', team: 'T', origin: [...spawn('T').origin], controller: still });
  const ct = world.addPlayer({ id: 1, name: 'ct', team: 'CT', origin: [...spawn('CT').origin], yaw: 0, weapon, weapons: ['usp', 'knife'], controller: host.controller(1) });
  const rows = [];
  for (let i = 0; i < seconds * 100; i++) {
    world.step();
    world.events.length = 0;
    rows.push({ zoom: ct.zoom, speed: Math.hypot(ct.body.velocity[0], ct.body.velocity[1]), weapon: ct.weapon, at: [...ct.body.origin] });
  }
  return { rows, brain: host.brain };
}

test('a CT with an AWP takes a post with a long line, looks through the scope there and runs without it', { skip }, async () => {
  for (const seed of [1, 2, 3]) {
    const { rows, brain } = await defend('awp', seed, 40);
    const post = brain.teams.CT.plan.posts.get(1);
    assert.ok(post.long, `seed ${seed}: a long post`);
    assert.ok(longPosts(brain, post.site).some((l) => l.post.point === post.point && l.far >= 800), `seed ${seed}: the line of the post is long`);
    // The ticks after the first second of each stand at the post.
    let still = 0;
    const rest = rows.slice(1500).filter((r) => (still = r.speed < 5 ? still + 1 : 0) > 100);
    const up = rest.filter((r) => r.zoom === 1).length;
    assert.ok(rest.length > 100, `seed ${seed}: it stands at the post (${rest.length} ticks)`);
    assert.ok(up > rest.length * 0.9, `seed ${seed}: the scope is up while it stands (${up} of ${rest.length} ticks)`);
    assert.equal(rows.filter((r) => r.speed > 160 && r.zoom > 0).length, 0, `seed ${seed}: no run with the scope up`);
  }
});

test('a CT with a rifle keeps the post of the plan', { skip }, async () => {
  const { brain } = await defend('m4a1', 1, 5);
  assert.ok(!brain.teams.CT.plan.posts.get(1).long);
});
