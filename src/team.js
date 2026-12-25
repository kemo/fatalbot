// What a team knows in a round: the facts that its players saw or heard, as a radio that every call reaches at
// once. A fact has a place and a time; an old one counts less. After the game state of the official CS bot
// (cs_gamestate.cpp) and team-knowledge.js of csbih-player. The team also holds the plan of the round (plan.js).
//
// An enemy that a player sees reaches the team as a call: a rough place, as a voice or the radar gives it, and
// never the coordinates of the enemy (senses.js callOut makes the place). The exact place stays with the eyes
// that see it.

// A sighting older than this is no longer where the enemy is.
export const SIGHTING_SECONDS = 15;
// A player that still sees an enemy says where it is again at most this often (s): a voice does not follow a run.
export const CALL_EVERY = 1;
// After a call the enemy moves on and nobody says where: the miss of the call grows by this much a second (units).
// A walk is 130 units a second and a run 250; a player that was seen moves less than that on average.
const CALL_DRIFT = 30;
// A place that a teammate stood in and saw no enemy is clear for this long.
const CLEAR_SECONDS = 20;

export class Team {
  /** `random`: the team's own stream, for the draws that a team makes as one (buy.js teamCall). */
  constructor(side, random = null) {
    this.side = side;
    this.random = random;
    // The tick of the last path search of a bot of the team (nav.js searchFree).
    this.searched = -1;
    // The bot that plays with the AWP, from round to round (buy.js buysAwp).
    this.awper = null;
    this.reset();
  }

  /** A new round: nothing known, no plan. */
  reset() {
    // enemy id -> {place, point, time, drift}: the last call of each enemy. `point` is the rough place of the call
    // and `drift` the direction of its miss (senses.js callOut); read the place of now with `where`.
    this.enemies = new Map();
    // place -> time of the last check that saw nobody.
    this.clear = new Map();
    // place -> [times] of the teammates who died there.
    this.deaths = new Map();
    // The deaths of the round as the team learned of them, the freshest last: [{id, victim, at, place, time, killer,
    // point, drift, traders, avenged}]. `at` is where the teammate died. `point` is the team's last estimate of
    // the killer's place, or null without a recent call. Use `where` to let it age from the time of death.
    // `traders` are the teammates that go for the trade (tactics.js tradersOf).
    this.fallen = [];
    // The bomb as the team knows it: {state, point, site, time}. `point` is null until a player saw or heard it;
    // `site` is the index of the bomb site, or null while the team does not know it.
    this.bomb = null;
    // The dropped bomb that the bots try to take: {key (its place), tried (seconds near it), by (the bot that gets it),
    // tick} (tactics.js fetcher, beyondReach).
    this.fetch = null;
    // The CTs about a dropped bomb: {key (its place), bomb, scan, at (the time of the choice), ids (of the CTs that come, in order),
    // posts (bot id -> post), left (the corners that a bot did not get to)} (camp.js).
    this.camp = null;
    // The Ts about a planted bomb: {key (its place), bomb, gates, points, scan, who, queue, next, guard, called,
    // left (the posts that a bot did not get to)} (angles.js).
    this.hold = null;
    // The sites that a CT checked after a plant and found empty.
    this.noBomb = new Set();
    this.plan = null;
    // The places that the bots of the team took, so that two do not take the same: kind -> Map(bot id -> point).
    this.taken = new Map();
    // The lineups of the map that a bot of the team took this round (grenades.js), by their index.
    this.thrown = new Set();
    // The throws on the run of the team: [{kind, point, at, why}] (throws.js).
    this.throws = [];
    // The flashbangs of the team in the air: [{point, until, by}] (grenades.js).
    this.flashes = [];
    // The teammates asked to make way: bot id -> {dir, until, to} (walk.js makeWay).
    this.way = new Map();
    // The call of the round's buy: 'buy', 'force' or 'save' (buy.js teamCall).
    this.buyCall = null;
    // The bot that buys the AWP of this round, null for none (buy.js awpBuyer).
    this.awp = null;
    // The bot that bought it, null before the buy.
    this.awpBought = null;
    // True once an enemy was alive in this round: with none alive after that, the round is the team's.
    this.enemiesLived = false;
    // The team's calls after a plant, by the players alive ("2v4" -> true: it gives the retake up; tactics.js).
    this.saves = new Map();
    this.pickups = new Map();
    // The time of the first kill of the round that the feed showed, or null.
    this.firstKill = null;
    // The defuse that runs: {by, since} (tactics.js defuseEnd).
    this.defuse = null;
    // The CT that gets the defuse: {key (the bomb's place), by, last (the last `by` that was not null), tick} (tactics.js
    // defuserOf).
    this.retake = null;
    // The ways of the CTs to a planted bomb: bot id -> {point, order, at, apart, first, floors} (walk.js splitWay).
    // `apart`: the CT comes by another way than the one before it. `first`: the CT whose short way it made room for.
    this.ways = new Map();
    this.waysMade = 0;
  }

  /**
   * A player of the team calls an enemy. `point` is the rough place of the call, `drift` the level direction of its
   * miss ([x, y] of length 1, or [0, 0]) and `place` the place that the call names.
   */
  call(id, point, place, time, drift = [0, 0]) {
    this.enemies.set(id, { place, point: [...point], time, drift: [...drift] });
  }

  /** True when the team holds a call of this enemy that is younger than CALL_EVERY: the caller says nothing new yet. */
  calledLately(id, time) {
    const s = this.enemies.get(id);
    return Boolean(s) && time - s.time < CALL_EVERY;
  }

  /** Where the team puts the enemy of a call now: the place of the call, further off for each second of its age. */
  where(s, time) {
    const grown = Math.max(0, time - s.time) * CALL_DRIFT;
    return [s.point[0] + s.drift[0] * grown, s.point[1] + s.drift[1] * grown, s.point[2]];
  }

  /** An enemy died: no sighting of it counts, and the teammates that it killed are avenged. */
  lost(id) {
    this.enemies.delete(id);
    for (const death of this.fallen) if (death.killer === id) death.avenged = true;
  }

  /** A teammate stands in a place and sees no enemy: the place is clear now. */
  cleared(place, time) {
    if (place >= 0) this.clear.set(place, time);
  }

  /** A teammate died in a place. `death` is what the team learned of it (`fallen`), when a host's event told. */
  died(place, time, death = null) {
    const list = this.deaths.get(place);
    if (list) list.push(time);
    else this.deaths.set(place, [time]);
    if (death) {
      death.id = this.fallen.length + 1;
      this.fallen.push(death);
    }
  }

  /**
   * The enemies called in the last `seconds`, by place: [{place, count, point, time, ids}], the freshest first.
   * `point` is where the team puts the freshest call of the place now (`where`).
   */
  enemiesSeen(time, seconds = SIGHTING_SECONDS) {
    const byPlace = new Map();
    for (const [id, s] of this.enemies) {
      if (time - s.time > seconds) continue;
      let g = byPlace.get(s.place);
      if (!g) byPlace.set(s.place, (g = { place: s.place, count: 0, point: null, time: -Infinity, ids: [] }));
      g.count++;
      g.ids.push(id);
      if (s.time > g.time) [g.time, g.point] = [s.time, this.where(s, time)];
    }
    return [...byPlace.values()].sort((a, b) => b.time - a.time || a.place - b.place);
  }

  /** True when the place was checked in the last CLEAR_SECONDS and no enemy was seen there since. */
  isClear(place, time) {
    const at = this.clear.get(place);
    if (at === undefined || time - at > CLEAR_SECONDS) return false;
    for (const s of this.enemies.values()) if (s.place === place && s.time > at) return false;
    return true;
  }

  /** The teammates who died in a place in the last `seconds`. */
  deathsAt(place, time, seconds = SIGHTING_SECONDS) {
    let n = 0;
    for (const t of this.deaths.get(place) ?? []) if (time - t <= seconds) n++;
    return n;
  }

  /** The points that the other bots of the team took for `kind`. */
  takenBy(kind, except) {
    const out = [];
    for (const [id, point] of this.taken.get(kind) ?? []) if (id !== except) out.push(point);
    return out;
  }

  take(kind, id, point) {
    let map = this.taken.get(kind);
    if (!map) this.taken.set(kind, (map = new Map()));
    if (point) map.set(id, point);
    else map.delete(id);
  }

  /** A player of the team died or left: the places that it took are free for a teammate that chooses later. */
  free(id) {
    this.pickups.delete(id);
    for (const map of this.taken.values()) map.delete(id);
    this.camp?.posts.delete(id);
  }
}
