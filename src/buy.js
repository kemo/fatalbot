// What a bot buys at the start of a round, as the players of the time bought: the side's rifle, armor and grenades
// with the money for it, a pistol round of armor or a better pistol, and a save below that. A team buys together,
// forces a buy together or saves together (teamCall). The host sells; this only makes the list (the order of
// csbih-player's economy.js botBuy). 'primammo' and 'secammo' fill the ammo.

import { EQUIPMENT, WEAPONS, isPrimary } from './weapons.js';
import { grenadesOf } from './grenades.js';
import { THROWN } from './throws.js';

const RIFLE = { T: 'ak47', CT: 'm4a1' };
const LESSER = { T: 'galil', CT: 'famas' };
const SMG = 'mp5';
const FULL_BUY = { T: 2500 + 1000, CT: 3100 + 1000 };
// The guns that a player keeps: with a lesser primary and the money of a full buy, a bot takes the side's rifle.
const KEPT = new Set(['ak47', 'm4a1', 'aug', 'sg552', 'awp', 'g3sg1', 'sg550', 'm249']);
// A grenade kind's most in the pocket.
const CARRY = { flashbang: 2, hegrenade: 1, smokegrenade: 1 };
// What a fill of the ammo of a gun costs at most, for the count of the money.
const AMMO_FILL = 240;
// The ammo of an AWP: three packs of 125 dollars.
const AWP_FILL = 375;
// A team that is short of the money after a lost round forces a buy with this chance, else it saves. The recorded
// teams have a force buy in 16 to 23% of their rounds (docs/measures/2026-11-11-economy.md).
const FORCE = 0.4;
// The chance that a bot with no gun buys a flashbang for a rush: the recorded teams throw 1.3 to 1.5 of them in a rush of a
// save, and 0.5 in one of the first round of a half (docs/measures/2026-12-23-situations.md).
const RUSH_FLASH = 0.3;
const RUSH_FLASH_FIRST = 0.1;
// The chance that a bot buys a smoke for a rush: 0.3 to 0.8 of them in a rush of a recorded team with a low buy.
const RUSH_SMOKE = 0.25;

/** The money for a gun with its ammo and a vest. */
const kit = (key) => WEAPONS[key].price + AMMO_FILL + EQUIPMENT.vest;

/**
 * The call of a team for the buy of this round, made by its first bot that buys from what the bots of the team
 * have. 'buy': all of them but one at most hold a gun to keep or have the money of a full buy. Else 'force' (each
 * takes the best that its money gives) after a round that the team won, and by chance after one that it lost;
 * else 'save'. The bots say what they have, as players do before a round. A teammate that no brain drives says
 * nothing and counts for nothing: a bot alone among people buys by its own money.
 */
export function teamCall(c) {
  const { me, team, brain } = c;
  if (team.buyCall) return team.buyCall;
  const bots = c.mates.filter((p) => p.alive && p.own);
  const ready = bots.filter((p) => p.own.money >= FULL_BUY[me.team] || Object.keys(p.own.weapons).some((key) => KEPT.has(key))).length;
  if (ready >= Math.max(1, bots.length - 1)) team.buyCall = 'buy';
  else if (brain.lastWinner === me.team || (team.random ?? c.random)() < FORCE) team.buyCall = 'force';
  else team.buyCall = 'save';
  return team.buyCall;
}

const hasAwp = (p) => (p.own ? 'awp' in p.own.weapons : p.weapon === 'awp');

/** The bot of the team with the AWP in this round: the one that has it, else the one that will buy it; null for none. */
export const awpPlayer = (c) => c.mates.find((p) => p.alive && p.own && hasAwp(p))?.id ?? awpBuyer(c);

/** True when this bot buys the AWP of its team. */
const buysAwp = (c) => awpBuyer(c) === c.me.id;

/**
 * The bot that buys the AWP of its team in this round, or null: the owner's default for each round of a full buy
 * (2026-12-22). A team has one AWP: no bot buys it while a teammate has one. The same bot stays the AWP player while it can
 * pay (the recorded holder of a round has the AWP again in 91% of the next ones); else the bot with the most money takes
 * over. A bot with a gun to keep does not change it.
 */
function awpBuyer(c) {
  const { me, team, mates, brain } = c;
  const alive = mates.filter((p) => p.alive);
  const bought = (p) => p.id !== me.id && Boolean(brain.bots.get(p.id)?.s.bought);
  // The bot of the choice took the AWP: the frame shows it later.
  if (team.awpBought !== null && alive.some((p) => p.id === team.awpBought)) return team.awpBought;
  team.awp = null;
  // A person can take one at each moment, so each bot looks again when it buys.
  if (teamCall(c) !== 'buy' || alive.some(hasAwp)) return null;
  const pays = (p) => p.own && p.own.money >= WEAPONS.awp.price + AWP_FILL + (p.own.armor >= 100 ? 0 : EQUIPMENT.vest) && !Object.keys(p.own.weapons).some((key) => KEPT.has(key));
  const able = alive.filter((p) => pays(p) && !bought(p));
  const ready = able.filter((p) => p.own.canBuy);
  const list = ready.length ? ready : able;
  const richer = (a, b) => a.own.money > b.own.money || (a.own.money === b.own.money && a.id < b.id);
  team.awp = list.find((p) => p.id === team.awper)?.id ?? list.reduce((best, p) => (best && richer(best, p) ? best : p), null)?.id ?? null;
  if (team.awp !== null) team.awper = team.awp;
  return team.awp;
}

/** The items that the bot buys now, in order. */
export function buyList(c) {
  const { me, own, random, brain } = c;
  const side = me.team;
  let money = own.money;
  let armor = own.armor;
  let helmet = own.helmet;
  const pocket = {};
  const list = [];
  // A grenade is bought for a throw: the kinds that a bot throws on its run, and those of the lineups of its side.
  const throws = new Set([...THROWN, ...grenadesOf(brain, side)]);
  const smokes = Boolean(c.team.plan?.rush) && random() < RUSH_SMOKE;
  const price = (key) => {
    if (key === 'vest') return armor >= 100 ? null : EQUIPMENT.vest;
    if (key === 'vesthelm') return armor >= 100 ? (helmet ? null : 350) : helmet ? EQUIPMENT.vest : EQUIPMENT.vesthelm;
    if (key === 'defuser') return own.kit || side !== 'CT' || !brain.map.bombSites.length ? null : EQUIPMENT.defuser;
    const w = WEAPONS[key];
    if (!w || (w.team && w.team !== side)) return null;
    if (CARRY[key]) return (own.weapons[key]?.count ?? (own.weapons[key] ? 1 : 0)) + (pocket[key] ?? 0) >= CARRY[key] ? null : w.price;
    return own.weapons[key] ? null : w.price;
  };
  const buy = (key) => {
    const p = price(key);
    if (p === null || money < p) return false;
    money -= p;
    list.push(key);
    if (key === 'vest' || key === 'vesthelm') armor = 100;
    if (key === 'vesthelm') helmet = true;
    if (CARRY[key]) pocket[key] = (pocket[key] ?? 0) + 1;
    return true;
  };
  const held = Object.keys(own.weapons).filter(isPrimary);
  const keeps = held.some((key) => KEPT.has(key));
  let armed = held.length > 0;
  // In a save a bot spends when it holds a gun to keep, or has the money of this buy and of the next one.
  const spends = teamCall(c) !== 'save' || keeps || money >= FULL_BUY[side] * 2;
  if (spends && !keeps) {
    if (buysAwp(c) && buy('awp')) {
      armed = true;
      c.team.awpBought = me.id;
    }
    else if (money >= FULL_BUY[side]) armed = buy(RIFLE[side]) || armed;
    // Short of that money: the lesser rifle, or a submachine gun, each with a vest.
    else if (!armed && money >= kit(LESSER[side])) armed = buy(LESSER[side]);
    else if (!armed && money >= kit(SMG)) armed = buy(SMG);
  }
  if (armed) {
    list.push('primammo');
    money -= Math.min(money, list.includes('awp') ? AWP_FILL : AMMO_FILL);
    if (spends) {
      if (money >= 1000) buy('vesthelm');
      else buy('vest');
      buy('defuser');
      for (const nade of ['flashbang', 'hegrenade', 'smokegrenade', 'flashbang']) if (throws.has(nade)) buy(nade);
      if (smokes) buy('smokegrenade');
    }
    list.push('secammo');
    return list;
  }
  // No gun. In a rush some of the team bring a flashbang before all else.
  if (c.team.plan?.rush && throws.has('flashbang') && random() < (c.brain.half.round === 1 ? RUSH_FLASH_FIRST : RUSH_FLASH)) buy('flashbang');
  if (smokes) buy('smokegrenade');
  // With the money for both in a round that is no save: a vest and a better pistol.
  if (spends && money >= EQUIPMENT.vest + WEAPONS.deagle.price) {
    buy('vest');
    buy('deagle');
  } else if (money >= 650 && money < 1500) {
    // A pistol round or a save: armor, or a better pistol and a flash, as the money gives.
    const pick = random();
    if (pick < 0.5 || (pick >= 0.8 && !throws.has('hegrenade'))) buy('vest');
    else if (pick < 0.8) {
      buy('deagle');
      if (throws.has('flashbang')) buy('flashbang');
    } else {
      buy('hegrenade');
      if (throws.has('flashbang')) buy('flashbang');
    }
  }
  list.push('secammo');
  return list;
}
