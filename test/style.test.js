// The measures of the style of the feet (hosts/csbih/arena.js gauge): a tap of the duck is told from a jump and from
// a stand out of a duck, for a body that the game moves and for the same body played back from a recording.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { body, gauge, scopeLines } from '../hosts/csbih/arena.js';
import { csbihMissing, loadCore, loadLevel } from '../hosts/csbih/load.js';

const skip = csbihMissing('de_dust2') ?? false;
const core = skip ? null : await loadCore();
const level = skip ? null : loadLevel(core, 'de_dust2');

// What the hands do, by tick: a tap of the duck from a stand, a run with a tap in it, two full ducks with the
// stand after each, and two jumps.
const SCRIPT = (tick) => ({
  forward: tick >= 200 && tick < 330 ? 1 : 0,
  duck: tick === 100 || tick === 260 || (tick >= 400 && tick < 480) || (tick >= 520 && tick < 600),
  jump: tick === 700 || tick === 850,
});
const TICKS = 1000;

function worldOf(controller, guns = {}) {
  const world = new core.world.World(level.hulls, { nav: level.nav, rules: level.rules });
  const spawn = level.rules.spawns.find((s) => s.side === 'T');
  // The run of the script needs free floor: the way out of the spawn with the most of it.
  const { HULL_STAND, newTrace, traceBox } = core.hull;
  const tr = newTrace();
  const free = (yaw) => {
    const to = [spawn.origin[0] + Math.cos((yaw * Math.PI) / 180) * 600, spawn.origin[1] + Math.sin((yaw * Math.PI) / 180) * 600, spawn.origin[2]];
    traceBox(world.level, HULL_STAND, spawn.origin, to, tr);
    return tr.fraction;
  };
  const yaw = [0, 45, 90, 135, 180, 225, 270, 315].sort((a, b) => free(b) - free(a))[0];
  world.addPlayer({ id: 1, team: 'T', origin: spawn.origin, yaw, controller, ...guns });
  world.freezeUntil = 0;
  return { world, yaw };
}

/** Runs the world with a gauge on it; `each(world, player, tick)` after each tick. Returns the measures. */
function measured(world, each = () => {}) {
  const g = gauge(core, world, () => 'x', ['x']);
  for (let tick = 0; tick < TICKS; tick++) {
    world.tick = tick;
    world.step();
    g.events(world.events);
    world.events.length = 0;
    g.sample(true);
    each(world, world.players.get(1), tick);
  }
  return g.measure.x;
}

test('a tap of the duck is no jump and a stand out of a duck is no tap: in the game, and from a recording of 17 frames a second', { skip }, () => {
  let tick = 0;
  const live = worldOf({ command: (world, me) => ({ ...SCRIPT(tick++), side: 0, yaw: me.yaw, pitch: 0 }) });
  const track = [];
  const m = measured(live.world, (world, p, t) => track.push({ t, x: p.body.origin[0], y: p.body.origin[1], z: p.body.origin[2], duck: Boolean(p.body.ducked) }));
  assert.deepEqual({ taps: m.taps, run: m.tapsRun, stand: m.tapsStand, fight: m.tapsFight, jumps: m.jumps, flat: m.jumpsFlat }, { taps: 2, run: 1, stand: 1, fight: 0, jumps: 2, flat: 2 });

  // The same feet as a demo holds them: every sixth tick, and a straight line between two of them (rails.js pose).
  const { HULL_STAND, HULL_DUCK, newTrace, traceBox } = core.hull;
  const tr = newTrace();
  for (const every of [6, 3]) {
    const frames = track.filter((f) => f.t % every === 0);
    let now = 0;
    let prev = null;
    const replay = worldOf({
      place: (world, me) => {
        const i = Math.min(frames.length - 2, Math.floor(now / every));
        const a = frames[i];
        const b = frames[i + 1];
        const k = Math.min(1, (now - a.t) / every);
        const at = [a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k];
        const dt = world.tickSeconds;
        me.body.velocity = prev ? [(at[0] - prev[0]) / dt, (at[1] - prev[1]) / dt, (at[2] - prev[2]) / dt] : [0, 0, 0];
        prev = at;
        me.body.origin = at;
        me.body.ducked = me.ducked = a.duck;
        traceBox(world.level, a.duck ? HULL_DUCK : HULL_STAND, at, [at[0], at[1], at[2] - 4], tr);
        me.body.onGround = tr.startSolid || tr.fraction < 1;
        now++;
      },
    });
    const r = measured(replay.world);
    assert.deepEqual({ taps: r.taps, run: r.tapsRun, stand: r.tapsStand, jumps: r.jumps, flat: r.jumpsFlat }, { taps: 2, run: 1, stand: 1, jumps: 2, flat: 2 }, `a frame each ${every} ticks`);
  }
});

test('the body in a fight: a step in a rest between two shots, the duck, the reload and the knife are counted', { skip }, () => {
  // Three bursts with the rifle: a step to a side in the first rest and none in the second. Then a duck, a reload
  // with a step back to the other side, and the knife out for 2 s.
  const HANDS = (tick) => ({
    attack: (tick >= 100 && tick < 110) || (tick >= 180 && tick < 190) || (tick >= 260 && tick < 270),
    side: tick >= 115 && tick < 150 ? 1 : tick >= 400 && tick < 460 ? -1 : 0,
    duck: tick >= 300 && tick < 380,
    reload: tick === 400,
    weapon: tick === 700 ? 'knife' : tick === 900 ? 'ak47' : undefined,
  });
  let tick = 0;
  const { world } = worldOf({ command: (w, me) => ({ forward: 0, jump: false, ...HANDS(tick++), yaw: me.yaw, pitch: 0 }) }, { weapon: 'ak47', weapons: ['knife'] });
  const m = measured(world);
  assert.deepEqual({ gaps: m.gaps, step: m.gapsStep, fights: m.fights, withSteps: m.fightsStep }, { gaps: 2, step: 1, fights: 1, withSteps: 1 });
  assert.ok(m.fightDuck > 0.3 && m.fightDuck < 0.9, `ducked in the fight for ${m.fightDuck.toFixed(2)} s`);
  assert.ok(m.reloadFight > 0.5 && m.reloadFightMoving > 0.3 && m.reloadFightMoving < m.reloadFight, `a reload of ${m.reloadFight.toFixed(2)} s, ${m.reloadFightMoving.toFixed(2)} s of it on the move`);
  assert.ok(Math.abs(m.knife - 2) < 0.05, `the knife out for ${m.knife.toFixed(2)} s`);
  assert.ok(Math.abs(m.handSeconds - TICKS * world.tickSeconds) < 0.05);
});

test('the scope of a sniper rifle at a shot: the game takes the scope off at the shot, and the gauge still counts it', { skip }, () => {
  // An AWP and an enemy 450 units ahead. A shot 0.5 s after the scope goes up kills the enemy. A second shot comes
  // with the trigger held, in the tick in which the bolt brings the scope back. Then the scope goes off (two
  // presses), and a third shot leaves without it.
  const HANDS = (tick) => ({ attack2: tick === 100 || tick === 500 || tick === 540, attack: tick === 150 || (tick >= 280 && tick < 300) || tick === 700 });
  let tick = 0;
  // The view goes to the middle of the enemy's body: the floor is not level.
  const pitchTo = (w, me) => {
    const [a, b] = [me.body.origin, w.players.get(2)?.body.origin ?? me.body.origin];
    return (-Math.atan2(b[2] - a[2] - me.body.eye, Math.hypot(b[0] - a[0], b[1] - a[1]) || 1) * 180) / Math.PI;
  };
  const { world, yaw } = worldOf({ command: (w, me) => ({ forward: 0, side: 0, jump: false, duck: false, ...HANDS(tick++), yaw: me.yaw, pitch: pitchTo(w, me) }) }, { weapon: 'awp', weapons: ['knife'] });
  world.bodyOf = body;
  const me = world.players.get(1);
  const ahead = [me.body.origin[0] + Math.cos((yaw * Math.PI) / 180) * 450, me.body.origin[1] + Math.sin((yaw * Math.PI) / 180) * 450, me.body.origin[2]];
  world.addPlayer({ id: 2, team: 'CT', origin: ahead, yaw: 0, controller: { command: (w, p) => ({ forward: 0, side: 0, yaw: p.yaw, pitch: 0 }) } });
  const levels = [];
  const m = measured(world, (w, p, t) => {
    if (t === 149 || t === 150 || t === 699) levels.push(p.zoom);
  });
  assert.deepEqual(levels, [1, 0, 0], 'the scope is up before the first shot, and the world shows none after it');
  assert.deepEqual(m.scopedShots, [0, 1, 0, 0], 'the first shot left through the scope, at an enemy 450 units away');
  assert.deepEqual(m.scopedOn, [0, 1, 0, 0], 'with the crosshair on its body');
  assert.deepEqual(m.scopedKills, [0, 1, 0, 0]);
  assert.deepEqual(m.blindShots, [1, 1], 'the second shot through the scope and the third without it, with no enemy left');
  // 0.5 s in the scope before the first shot. The second shot has no target, so its time is not counted.
  assert.deepEqual(m.scopeTimes, [0, 0, 0, 0, 1]);
  assert.equal(m.sniperKillsNoShot, 0);
  assert.match(scopeLines('x', m).join(' '), /with the scope 0 \/ 1 \/ 0 \/ 0; without it 0 \/ 0 \/ 0 \/ 0; with no enemy in a clear line 1 with the scope and 1 without/);
});
