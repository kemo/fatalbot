// The goldsrc host as the plugin of the server uses it: datagrams of text in, commands of text out (hosts/goldsrc).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IN, KEYS, commandLine, readDatagram } from '../hosts/goldsrc/wire.js';
import { goldsrcHost } from '../hosts/goldsrc/host.js';
import { bombSites } from '../hosts/goldsrc/sites.js';
import { checkFrame, checkCommand } from '../src/contract.js';
import { csbihMissing, loadCore, loadLevel } from '../hosts/csbih/load.js';

test('a datagram of the plugin reads into the parts of a frame', () => {
  const d = readDatagram([
    'M de_dust2 4711',
    'F 12.50 l 101.5 3 2 35 20.0 1 5',
    'P 3 1 1 10 20 30 1 2 3 90.0 -5.0 17 0 1 0 100 mp5navy 0 2 1',
    'O 3 800 100 1 0 -1.5 0.25 90 0 0 11.2 7 mp5navy:30:90,glock18:20:40,hegrenade:0:1',
    'B dropped - 1 2 3 - - -',
    'K 7 3 grenade',
    'H 3 7 ak47',
    'S 5 6 7',
    'R CT bomb_defused',
    'Z what the plugin may add later',
  ].join('\n'));
  assert.equal(d.map, 'de_dust2');
  assert.equal(d.session, '4711');
  assert.deepEqual(d.frame, { time: 12.5, phase: 'live', timeLeft: 101.5, score: { T: 3, CT: 2 }, c4Timer: 35, buyUntil: 20, humans: 1, zbots: 5 });
  const p = d.players[0];
  assert.equal(p.team, 'T');
  assert.equal(p.weapon, 'mp5');
  assert.deepEqual([p.shots, p.reloading, p.onGround, p.ducked], [2, true, true, false]);
  const own = d.own.get(3);
  assert.deepEqual(own.weapons.mp5, { clip: 30, reserve: 90 });
  assert.deepEqual(own.hurt, { at: 11.2, by: 7 });
  assert.deepEqual(d.bomb, { state: 'dropped', carrier: null, origin: [1, 2, 3], explodeAt: null, defuser: null, arming: null });
  assert.deepEqual(d.kills, [{ killer: 7, victim: 3, weapon: 'hegrenade' }]);
  assert.deepEqual(d.hits, [{ victim: 3, attacker: 7, weapon: 'ak47' }]);
  assert.deepEqual(d.ends, [{ winner: 'CT', reason: 'bomb_defused' }]);
});

test('a command turns into keys of the game: buttons, the speed of the weapon, the walk key and the buy aliases', () => {
  const cmd = { yaw: 45.123, pitch: -3, forward: 1, side: 0, jump: true, duck: false, walk: false, attack: true, attack2: false, use: false, reload: false, drop: false, weapon: 'mp5', buy: ['m4a1', 'vesthelm', 'flashbang', 'nothing'] };
  const w = commandLine(4, cmd, 230).split(' ');
  assert.deepEqual(w.slice(0, 6), ['C', '4', '45.12', '-3', '230', '0']);
  assert.equal(Number(w[6]), IN.jump | IN.attack | KEYS.forward);
  assert.deepEqual(w.slice(7), ['mp5navy', '0', 'm4a1,vesthelm,flash']);
  const walk = commandLine(4, { ...cmd, walk: true, forward: 0.5, side: 0, jump: false, attack: false, buy: [] }, 250).split(' ');
  assert.equal(Number(walk[4]), 104);
  assert.equal(Number(walk[6]), IN.walk | KEYS.forward);
  assert.equal(walk[9], '-');
});

test('a command sets the move keys, because a ladder reads only the keys', () => {
  const keys = (forward, side) => Number(commandLine(1, { yaw: 0, pitch: 0, forward, side }).split(' ')[6]);
  assert.equal(keys(1, 0), KEYS.forward);
  assert.equal(keys(-1, 0), KEYS.back);
  assert.equal(keys(0, 1), KEYS.right);
  assert.equal(keys(0.7, -0.7), KEYS.forward | KEYS.left);
  assert.equal(keys(0.2, -0.2), 0, 'a small part is no key');
});

test('a point bomb site is a box round the point', () => {
  assert.deepEqual(bombSites({ bombPoints: [[0, 0, 0]] }), [{ mins: [-128, -128, -64], maxs: [128, 128, 64] }]);
});

const skip = csbihMissing('de_dust2') ?? false;

test('the host plays five bots of the plugin on de_dust2 through a round, and records its end', { skip }, async () => {
  const csbih = await loadCore();
  const core = { hull: csbih.hull, nav: csbih.nav, bomb: { bombSites } };
  const rounds = [];
  const host = goldsrcHost(core, loadLevel(csbih, 'de_dust2'), { seed: 7, onRound: (r) => rounds.push(r) });
  // Every frame that the brain takes must keep the contract.
  const frame = host.brain.frame.bind(host.brain);
  host.brain.frame = (f) => {
    assert.deepEqual(checkFrame(f), []);
    frame(f);
  };
  const spawns = (team) => host.map.spawns.filter((s) => s.team === team);
  const players = [...spawns('T').slice(0, 5).map((s, i) => ({ id: i + 1, team: 1, o: s.origin })), ...spawns('CT').slice(0, 5).map((s, i) => ({ id: i + 11, team: 2, o: s.origin }))];
  const bought = new Set();
  let moved = 0;
  for (let tick = 0; tick < 1200; tick++) {
    const time = 1 + tick * 0.01;
    const phase = time < 4 ? 'f' : 'l';
    const lines = ['M de_dust2', `F ${time.toFixed(2)} ${phase} ${(115 - time).toFixed(1)} 0 0 35 ${(4 + 15).toFixed(1)} 0 5`];
    for (const p of players) {
      lines.push(`P ${p.id} ${p.team} 1 ${p.o.join(' ')} 0 0 0 0 0 17 0 1 0 100 ${p.team === 1 ? 'glock18' : 'usp'} 0 0 0`);
      if (p.team === 1) lines.push(`O ${p.id} 800 0 0 0 0 0 90 0 0 0 - ${'glock18:20:40,knife:0:0'}`);
    }
    if (tick === 1199) lines.push('R CT target_saved');
    const reply = host.take(lines.join('\n'));
    const cmds = reply.split('\n').filter(Boolean);
    assert.equal(cmds.length, 5);
    for (const c of cmds) {
      const w = c.split(' ');
      assert.equal(w[0], 'C');
      assert.ok([1, 2, 3, 4, 5].includes(Number(w[1])));
      if (w[9] !== '-') bought.add(w[1]);
      if (Number(w[4]) !== 0 || Number(w[5]) !== 0) moved++;
    }
  }
  assert.ok(bought.size > 0, 'some bot buys in the buy time');
  assert.ok(moved > 0, 'the bots move after the freeze');
  assert.equal(rounds.length, 1);
  assert.deepEqual([rounds[0].side, rounds[0].winner, rounds[0].won, rounds[0].bots], ['T', 'CT', false, 5]);
});

test('a command of the brain keeps the contract in the words of the wire', () => {
  const cmd = { yaw: 0, pitch: 0, forward: 0, side: 0, jump: false, duck: false, walk: false, attack: false, attack2: false, use: false, reload: false, drop: false };
  assert.deepEqual(checkCommand(cmd), []);
  assert.equal(commandLine(1, cmd), 'C 1 0 0 0 0 0 - 0 -');
});

test('the summary of the server rounds counts only the rounds of five bots a side with no human and a winner', async () => {
  const { countedRounds, summary } = await import('../tools/server-rounds.js');
  const line = (o) => JSON.stringify({ at: '2026-12-08T20:00:00Z', map: 'de_dust2', side: 'T', bots: 5, zbots: 5, humans: 0, winner: 'T', won: true, ...o });
  const text = [
    line({}), line({ winner: 'CT', won: false }), line({ side: 'CT', winner: 'CT', won: true }),
    line({ humans: 1 }), line({ winner: null, won: null }), line({ zbots: 4 }), 'not json', '',
  ].join('\n');
  const rounds = countedRounds(text);
  assert.equal(rounds.length, 3);
  const rows = summary(rounds);
  const row = (map, side) => rows.find((r) => r.map === map && r.side === side);
  assert.deepEqual([row('de_dust2', 'T').rounds, row('de_dust2', 'T').won], [2, 1]);
  assert.deepEqual([row('all', 'all').rounds, row('all', 'all').won], [3, 2]);
  assert.equal(rows.at(-1).map, 'all');
});

test('a lost event packet and a lost reply recover without a second hit, smoke or round end', { skip }, async () => {
  const csbih = await loadCore();
  const rounds = [];
  const host = goldsrcHost({ hull: csbih.hull, nav: csbih.nav, bomb: { bombSites } }, loadLevel(csbih, 'de_dust2'), { onRound: (r) => rounds.push(r) });
  const frame = (time, round) => `F ${time} l 70 0 0 35 15 0 5 ${round}\n`;
  host.take(frame(1, 6));
  // Frame 1.01 is lost. The next two frames carry the same events until the answer arrives.
  const events = 'E 1 6 H 2 1 ak47\nE 2 6 K 1 2 ak47\nE 3 6 S 1 2 3\nE 4 6 R T bomb';
  const d = readDatagram(frame(1.02, 6) + events);
  assert.deepEqual([d.hits.length, d.kills.length, d.smokes.length, d.ends.length], [1, 1, 1, 1]);
  const repeat = readDatagram(frame(1.03, 6) + events, d.received);
  assert.deepEqual([repeat.hits.length, repeat.kills.length, repeat.smokes.length, repeat.ends.length], [0, 0, 0, 0]);
  assert.equal(host.take(frame(1.02, 6) + events), 'A 4');
  assert.equal(host.take(frame(1.03, 6) + events), 'A 4');
  assert.equal(rounds.length, 1);
  assert.equal(rounds[0].round, 6);
  const fresh = readDatagram(frame(1.04, 7) + events);
  assert.equal(fresh.smokes.length, 0);
  host.take(frame(1.04, 7));
  assert.equal(host.round, 7);
  assert.equal(host.take(frame(1.01, 6) + events), '');
  assert.equal(host.round, 7);
});

test('a service start during play gives the next round a new buy, also without a freeze', { skip }, async () => {
  const csbih = await loadCore();
  for (const numbered of [false, true]) {
    const core = { hull: csbih.hull, nav: csbih.nav, bomb: { bombSites } };
    const host = goldsrcHost(core, loadLevel(csbih, 'de_dust2'), { seed: 7 });
    const spawn = host.map.spawns.find((s) => s.team === 'CT');
    const frame = (t, phase, round) => [
      `F ${t} ${phase} 100 0 0 35 ${round === 1 ? 0 : 50} 0 5${numbered ? ' ' + round : ''}`,
      `P 1 2 1 ${spawn.origin.join(' ')} 0 0 0 0 0 17 0 1 0 100 usp 0 0 0`,
      'O 1 16000 0 0 0 0 0 90 0 0 0 - usp:12:24,knife:0:0',
    ].join('\n');
    host.take(frame(1, 'l', 1));
    host.take(frame(2, 'o', 1));
    const before = host.brain.round;
    const buys = [];
    for (let i = 0; i < 300; i++) {
      const reply = host.take(frame(3 + i / 100, numbered ? 'l' : 'f', 2));
      const list = reply.split(' ')[9];
      if (list !== '-') buys.push(list);
    }
    assert.notEqual(host.brain.round, before);
    assert.equal(buys.length, numbered ? 3 : 1);
    assert.ok(buys.every((list) => list === buys[0] && list.includes('secammo')));
  }
});
