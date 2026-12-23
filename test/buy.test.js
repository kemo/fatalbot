// The buy of a round: what the bots of a team take for their money, read from their commands as a host reads them.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBrain } from '../src/brain.js';
import { flatMap, flatPorts, frameAt, player } from './support/flat-host.js';

const KNIFE = { clip: 0, reserve: 0 };
const PISTOL = { T: 'glock18', CT: 'usp' };

/**
 * The buy lists of a team of bots in the freeze time of a round: `bots` are [{money, weapons (names beside the knife
 * and the pistol)}], one for each bot; `people` more teammates that no brain drives, with `held` in the hand. `won`: the team won (true) or
 * lost (false) the round before, by the score of the frames. Returns the lists in the order of `bots`, with the
 * team's call as `call`.
 */
function buysOf(side, bots, { seed = 1, people = 0, held = null, lineups = [], won = null } = {}) {
  const brain = createBrain({ map: { ...flatMap({ sites: [{ mins: [-64, 200, 0], maxs: [64, 328, 72] }] }), lineups }, ports: flatPorts(), seed });
  const ids = bots.map((_, i) => i + 1);
  ids.forEach((id) => brain.join(id));
  const other = side === 'T' ? 'CT' : 'T';
  const team = (canBuy) => {
    const players = bots.map((b, i) => {
      const p = player(ids[i], side, [side === 'T' ? -300 : 300, i * 40, 36], { own: true, weapon: PISTOL[side] });
      p.own.money = b.money;
      p.own.canBuy = canBuy;
      p.own.weapons = { knife: { ...KNIFE }, [PISTOL[side]]: { clip: 12, reserve: 24 }, ...Object.fromEntries((b.weapons ?? []).map((w) => [w, { clip: 30, reserve: 90 }])) };
      return p;
    });
    for (let k = 0; k < people; k++) players.push(player(50 + k, side, [side === 'T' ? -300 : 300, -40 * (k + 1), 36], { weapon: held ?? PISTOL[side] }));
    players.push(player(99, other, [side === 'T' ? 300 : -300, 0, 36]));
    return players;
  };
  // The round before, as the scoreboard had it at its end.
  if (won !== null) brain.frame(frameAt(0, team(false), { phase: 'over', number: 1, score: { T: 3, CT: 3 } }));
  const score = won === null ? null : { T: 3, CT: 3, ...(won ? { [side]: 4 } : { [other]: 4 }) };
  const lists = new Map();
  for (let tick = 1; tick <= 320; tick++) {
    brain.frame(frameAt(tick, team(true), { phase: 'freeze', number: 2, score }));
    for (const id of ids) {
      const cmd = brain.think(id);
      if (cmd.buy) lists.set(id, cmd.buy);
    }
  }
  const out = ids.map((id) => lists.get(id) ?? null);
  out.call = brain.teams[side].buyCall;
  return out;
}

test('a bot with the money of a full buy takes the rifle of its side, armor and a kit', () => {
  const [ct] = buysOf('CT', [{ money: 5000 }]);
  assert.deepEqual(ct, ['m4a1', 'primammo', 'vesthelm', 'defuser', 'flashbang', 'flashbang', 'secammo']);
  const [t] = buysOf('T', [{ money: 5000 }]);
  assert.deepEqual(t.slice(0, 3), ['ak47', 'primammo', 'vesthelm']);
  assert.ok(!t.includes('defuser'));
});

test('a bot that holds a lesser primary changes it for the rifle once it has the money of a full buy', () => {
  for (const seed of [1, 2, 3]) {
    assert.equal(buysOf('CT', [{ money: 5000, weapons: ['famas'] }], { seed })[0][0], 'm4a1');
    assert.equal(buysOf('T', [{ money: 5000, weapons: ['mp5'] }], { seed })[0][0], 'ak47');
    // Under that money it keeps its gun and fills it.
    assert.equal(buysOf('CT', [{ money: 3000, weapons: ['famas'] }], { seed })[0][0], 'primammo');
    // A rifle or a sniper rifle stays, whatever the money: a CT keeps the AK-47 that it picked up.
    assert.equal(buysOf('CT', [{ money: 9000, weapons: ['ak47'] }], { seed })[0][0], 'primammo');
    assert.equal(buysOf('T', [{ money: 9000, weapons: ['awp'] }], { seed })[0][0], 'primammo');
  }
});

test('a bot buys the grenades that it throws on its run, and a smoke only for a lineup of its side', () => {
  const nades = (list) => list.filter((key) => ['flashbang', 'hegrenade', 'smokegrenade'].includes(key)).sort();
  assert.deepEqual(nades(buysOf('CT', [{ money: 5600 }])[0]), ['flashbang', 'flashbang', 'hegrenade']);
  assert.deepEqual(nades(buysOf('T', [{ money: 5600 }])[0]), ['flashbang', 'flashbang', 'hegrenade']);
  // The rifle and the armor come first: with little money left there is no grenade.
  assert.deepEqual(nades(buysOf('CT', [{ money: 4300 }])[0]), []);
  // One kind in the pocket is not bought twice.
  assert.deepEqual(nades(buysOf('T', [{ money: 5600, weapons: ['ak47', 'hegrenade'] }])[0]), ['flashbang', 'flashbang']);
  const lineups = [{ team: 'T', kind: 'smoke', from: [-300, 0, 100], velocity: [600, 0, 100], at: 10 }];
  assert.ok(nades(buysOf('T', [{ money: 5600 }], { lineups })[0]).includes('smokegrenade'));
  assert.ok(!nades(buysOf('CT', [{ money: 5600 }], { lineups })[0]).includes('smokegrenade'));
});

const GUNS = ['m4a1', 'famas', 'ak47', 'galil', 'awp', 'mp5'];
const gunOf = (list) => list.find((key) => GUNS.includes(key)) ?? null;
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

test('a team buys together: with one player short of the money the others buy, and that one takes a lesser gun', () => {
  for (const seed of [1, 2, 3]) {
    const lists = buysOf('CT', [{ money: 5000 }, { money: 4200 }, { money: 6000 }, { money: 3200 }, { money: 4500 }], { seed });
    assert.equal(lists.call, 'buy');
    assert.deepEqual(lists.map(gunOf), ['m4a1', 'm4a1', 'awp', 'famas', 'm4a1'], `seed ${seed}`);
    assert.ok(lists[3].includes('vest'), 'the lesser rifle comes with a vest');
    // Less money: a submachine gun with a vest; still less: a vest and a better pistol.
    const poor = buysOf('T', [{ money: 5000 }, { money: 4200 }, { money: 6000 }, { money: 2500 }, { money: 4500 }], { seed })[3];
    assert.deepEqual(poor.slice(0, 3), ['mp5', 'primammo', 'vest']);
    assert.deepEqual(buysOf('T', [{ money: 5000 }, { money: 4200 }, { money: 6000 }, { money: 1400 }, { money: 4500 }], { seed })[3], ['vest', 'deagle', 'secammo']);
  }
});

test('one bot of a team buys the AWP in a full buy, with its ammo and a vest', () => {
  const RICH = [{ money: 9000 }, { money: 7000 }, { money: 16000 }, { money: 8000 }, { money: 6000 }];
  for (const side of ['T', 'CT']) {
    for (const seed of SEEDS) {
      const lists = buysOf(side, RICH, { seed });
      assert.deepEqual(lists.map(gunOf).filter((gun) => gun === 'awp').length, 1, `${side}, seed ${seed}: one AWP`);
      assert.deepEqual(lists[2].slice(0, 3), ['awp', 'primammo', 'vesthelm'], `${side}, seed ${seed}: the bot with the most money`);
    }
    // 4750 for the gun, 375 for its ammo and 650 for the vest: with less no bot takes it.
    assert.deepEqual(buysOf(side, [{ money: 5775 }, { money: 5000 }])[0], ['awp', 'primammo', 'vest', 'secammo'], `${side}: just enough`);
    assert.ok(!buysOf(side, [{ money: 5774 }, { money: 5000 }]).map(gunOf).includes('awp'), `${side}: one dollar short`);
  }
});

test('no AWP on a force or a save, and none beside the AWP of a teammate', () => {
  const calls = new Set();
  for (const seed of SEEDS) {
    // Two of three are short: no full buy.
    const lists = buysOf('CT', [{ money: 12000 }, { money: 2000 }, { money: 2000 }], { seed, won: false });
    calls.add(lists.call);
    assert.notEqual(gunOf(lists[0]), 'awp', `seed ${seed}, ${lists.call}`);
    assert.deepEqual(buysOf('CT', [{ money: 9000 }, { money: 300, weapons: ['awp'] }, { money: 9000 }], { seed }).map(gunOf), ['m4a1', null, 'm4a1'], `seed ${seed}: a bot kept one`);
    assert.deepEqual(buysOf('T', [{ money: 9000 }, { money: 9000 }], { seed, people: 1, held: 'awp' }).map(gunOf), ['ak47', 'ak47'], `seed ${seed}: a person has one in the hand`);
    // A gun to keep stays, whatever the money.
    assert.deepEqual(buysOf('T', [{ money: 16000, weapons: ['ak47'] }, { money: 9000 }], { seed }).map(gunOf), [null, 'awp'], `seed ${seed}: the other one buys it`);
  }
  assert.deepEqual([...calls].sort(), ['force', 'save']);
});

test('the AWP player of a team stays the same bot while it can pay', () => {
  const brain = createBrain({ map: flatMap({ sites: [{ mins: [-64, 200, 0], maxs: [64, 328, 72] }] }), ports: flatPorts(), seed: 3 });
  [1, 2, 3].forEach((id) => brain.join(id));
  let tick = 0;
  const round = (number, money) => {
    const buys = {};
    for (let i = 0; i < 320; i++) {
      const players = money.map((m, k) => {
        const p = player(k + 1, 'CT', [300, k * 40, 36], { own: true, weapon: 'usp' });
        Object.assign(p.own, { money: m, canBuy: true, weapons: { knife: { ...KNIFE }, usp: { clip: 12, reserve: 24 } } });
        return p;
      });
      brain.frame(frameAt(++tick, [...players, player(9, 'T', [-300, 0, 36])], { phase: 'freeze', number }));
      for (const id of [1, 2, 3]) buys[id] = brain.think(id).buy ?? buys[id];
    }
    return [1, 2, 3].filter((id) => buys[id].includes('awp'));
  };
  assert.deepEqual(round(1, [7000, 9000, 8000]), [2], 'the richest');
  assert.deepEqual(round(2, [16000, 6000, 8000]), [2], 'the same bot, not the richest');
  assert.deepEqual(round(3, [7000, 4500, 8000]), [3], 'it cannot pay: the richest of the others');
  assert.deepEqual(round(4, [9000, 9000, 6000]), [3], 'the new one stays');
});

/**
 * The bots of a CT team that buy the AWP in one freeze time. `people`: [{id, money, canBuy, bot}] in the order of the frame. `each(tick,
 * players, buys)` can change them. `ask`: the order of the commands.
 */
function awpsOf(people, { seed = 3, each = () => {}, ask = people.filter((p) => p.bot !== false).map((p) => p.id) } = {}) {
  const brain = createBrain({ map: flatMap({ sites: [{ mins: [-64, 200, 0], maxs: [64, 328, 72] }] }), ports: flatPorts(), seed });
  for (const id of people.filter((p) => p.bot !== false).map((p) => p.id).sort()) brain.join(id);
  const buys = [];
  const players = people.map(({ id, money, canBuy = true, bot = true }) => {
    const p = player(id, 'CT', [300, id * 40, 36], { own: bot, weapon: 'usp' });
    if (bot) Object.assign(p.own, { money, canBuy, weapons: { knife: { ...KNIFE }, usp: { clip: 12, reserve: 24 } } });
    return p;
  });
  for (let tick = 1; tick <= 320; tick++) {
    each(tick, players, buys);
    brain.frame(frameAt(tick, [...players, player(9, 'T', [-300, 0, 36])], { phase: 'freeze', number: 1 }));
    for (const id of ask) {
      const { buy } = brain.think(id);
      if (buy) buys.push({ id, tick, awp: buy.includes('awp') });
      if (buy?.includes('awp')) players.find((p) => p.id === id).own.weapons.awp = { clip: 10, reserve: 30 };
    }
  }
  return { awps: buys.filter((b) => b.awp).map((b) => b.id), buys };
}

test('a bot that cannot buy leaves the AWP to the next one', () => {
  for (const seed of SEEDS) assert.deepEqual(awpsOf([{ id: 1, money: 8000 }, { id: 2, money: 9000, canBuy: false }], { seed }).awps, [1], `seed ${seed}`);
});

test('no bot buys an AWP after a person took one', () => {
  let between = 0;
  for (const seed of SEEDS) {
    const { awps, buys } = awpsOf([{ id: 1, money: 7000 }, { id: 2, money: 9000 }, { id: 3, bot: false }], {
      seed,
      // The person has it after the first bot bought a rifle.
      each: (tick, players, done) => { if (done.length === 1 && !done[0].awp) players[2].weapon = 'awp'; },
    });
    if (buys[0].id === 2) continue;
    between++;
    assert.deepEqual(awps, [], `seed ${seed}`);
  }
  assert.ok(between >= 3, `${between} seeds with the richest bot last`);
});

test('a chosen bot that gets a rifle before its buy leaves the AWP to the next one', () => {
  let between = 0;
  for (const seed of SEEDS) {
    const { awps, buys } = awpsOf([1, 2, 3].map((id) => ({ id, money: 8000 })), {
      seed,
      // The first bot to buy left the AWP to bot 1.
      each: (tick, players, done) => { if (done.length === 1 && done[0].id !== 1) players[0].own.weapons.m4a1 = { clip: 30, reserve: 90 }; },
    });
    if (buys[1].id !== 1) continue;
    between++;
    assert.deepEqual(awps, [buys[2].id], `seed ${seed}`);
  }
  assert.ok(between >= 2, `${between} seeds with bot 1 in the middle`);
});

test('with the same money one bot buys the AWP, whatever the order of the players and of the commands', () => {
  const people = [1, 2, 3].map((id) => ({ id, money: 8000 }));
  for (const seed of SEEDS) for (const list of [people, [...people].reverse()]) for (const ask of [[1, 2, 3], [3, 2, 1]]) assert.deepEqual(awpsOf(list, { seed, ask }).awps, [1], `seed ${seed}, ${ask}`);
});

test('a team short of the money after a lost round saves together, or forces a buy together by chance', () => {
  const calls = new Set();
  for (const seed of SEEDS) {
    const lists = buysOf('CT', [{ money: 5000 }, { money: 4200 }, { money: 2000 }, { money: 3300 }, { money: 2600 }], { seed, won: false });
    calls.add(lists.call);
    if (lists.call === 'save') {
      assert.deepEqual(lists.map(gunOf), [null, null, null, null, null], `seed ${seed}`);
      assert.ok(lists.every((list) => !list.includes('vest') && !list.includes('vesthelm')), 'a save keeps the money');
    } else {
      assert.equal(lists.call, 'force');
      assert.deepEqual(lists.map(gunOf), ['m4a1', 'm4a1', null, 'famas', 'mp5'], `seed ${seed}`);
      assert.deepEqual(lists[2], ['vest', 'deagle', 'secammo']);
    }
  }
  assert.deepEqual([...calls].sort(), ['force', 'save'], 'both calls come over twelve seeds');
});

test('a team that won the last round does not save', () => {
  for (const seed of SEEDS) {
    const lists = buysOf('T', [{ money: 3400 }, { money: 3300 }, { money: 3450 }, { money: 5000 }, { money: 2500 }], { seed, won: true });
    assert.equal(lists.call, 'force', `seed ${seed}`);
    assert.deepEqual(lists.map(gunOf), ['galil', 'galil', 'galil', 'ak47', 'mp5']);
  }
});

test('in a save a bot spends only with a gun to keep or with the money of two buys', () => {
  const seed = SEEDS.find((n) => buysOf('CT', [{ money: 2000 }, { money: 2000 }], { seed: n, won: false }).call === 'save');
  // The money of this buy and of the next one: that player buys.
  assert.deepEqual(buysOf('CT', [{ money: 9000 }, { money: 4200 }, { money: 2000 }, { money: 3000 }, { money: 1500 }], { seed, won: false }).map(gunOf), ['m4a1', null, null, null, null]);
  // A player with a rifle from the last round fills it and takes armor; the others save.
  const kept = buysOf('CT', [{ money: 1500, weapons: ['m4a1'] }, { money: 2200 }, { money: 2000 }, { money: 3000 }, { money: 1500 }], { seed, won: false });
  assert.equal(kept.call, 'save');
  assert.deepEqual(kept.map(gunOf), [null, null, null, null, null]);
  assert.deepEqual(kept[0].slice(0, 2), ['primammo', 'vesthelm']);
  // A lesser gun from the last round is filled, and no more.
  assert.deepEqual(buysOf('CT', [{ money: 2500, weapons: ['famas'] }, { money: 2200 }, { money: 2000 }, { money: 3000 }, { money: 1500 }], { seed, won: false })[0], ['primammo', 'secammo']);
});

test('players with rifles from the last round count for the call of a buy', () => {
  const lists = buysOf('T', [{ money: 300, weapons: ['ak47'] }, { money: 200, weapons: ['awp'] }, { money: 100, weapons: ['ak47'] }, { money: 3600 }, { money: 1000 }]);
  assert.equal(lists.call, 'buy');
  assert.deepEqual(lists.map(gunOf), [null, null, null, 'ak47', null]);
});

test('a pistol round: armor, a better pistol or an HE, and no gun', () => {
  for (const seed of [1, 2, 3, 4]) {
    for (const list of buysOf('T', [{ money: 800 }, { money: 800 }, { money: 800 }, { money: 800 }, { money: 800 }], { seed })) {
      assert.equal(gunOf(list), null);
      assert.ok(list.includes('vest') || list.includes('deagle') || list.includes('hegrenade'), `seed ${seed}: ${list}`);
    }
  }
});

test('a bot alone among people buys by its own money', () => {
  assert.equal(gunOf(buysOf('CT', [{ money: 5000 }], { people: 4 })[0]), 'm4a1');
  // Short of the money it saves or forces by its own draw; it never waits for the people of its team.
  const calls = new Set(SEEDS.map((seed) => buysOf('CT', [{ money: 3500 }], { people: 4, seed, won: false }).call));
  assert.deepEqual([...calls].sort(), ['force', 'save']);
});
