// A round of a recorded match with fatalbot in the place of one side (the owner's first test of 2026-11-10: "against
// pro players recordings"). The other side plays its recording on the rails of csbih-player (rails.js): each of its
// players is where the demo had it, until it sees, hears or is hit by a player that the demo did not have there.
// From then on it plays as the reference bot with that player's own route and profile, as on the /igraj page.
// fatalbot starts where the demo's players started, with their weapons; there is no buy.

import { csbihHost, restLevel } from './adapter.js';
import { body, gauge } from './arena.js';

// A round goes on this long past its clock (a planted bomb), then counts as not ended.
const PAST_CLOCK = 60;
// The scope of a recorded player at a shot is read this long before it (s): the recording takes the scope of a
// bolt-action rifle off at the time of the shot itself. A scope that was up within ZOOM_KEPT seconds before the
// shot counts as up: a recording can show the weapon that a player takes after a shot a moment before the shot,
// and that row takes the scope off (14 of 872 sniper shots in 16 demos, docs/measures/2026-12-03-rulings.md).
const ZOOM_BEFORE = 0.03;
const ZOOM_KEPT = 0.4;
// The scope of the players of a recording (zoom.js zoomTimeline: from the sound of the scope), made once.
const zoomsOf = new WeakMap();

/**
 * Plays `round` (one of demoRounds(timeline)) with fatalbot as `side`. `profiles` are the demo's players by entity
 * (load.js loadProfiles); `mapData` is {views, lineups} for the route bots. `hands: 'demo'` gives each fatalbot the
 * motor profile of the player it replaces; `'default'` the default one. With no `side` nobody is replaced: the
 * round is the demo, and the measures are the players' own. `record` (record.js Recorder) takes the round
 * for the player's TV page: the round then runs `tail` seconds past its end, and `gap` seconds pass before the next.
 */
export function playDemoRound({ core, level, timeline, round, side, seed = 1, profiles = {}, mapData = {}, hands = 'demo', record = null, tail = 0, gap = 0, aimStats = null, nades = false, plans = null, standins = 'ref' }) {
  const { World } = core.world;
  const { Rails, railsFor } = core.rails;
  const scenario = core.demoRound.demoRound(timeline, round, { spawns: level.rules.spawns ?? null });
  // The doors of the level where its file has them: a round does not depend on the rounds before it.
  restLevel(level);
  const world = new World(level.hulls, { nav: level.nav, rules: level.rules, seed });
  world.plan = core.match.planFor(world, scenario.plantedAt);
  world.knifeRound = scenario.knives;
  world.bodyOf = body;
  // fatalbot takes the map's grenade lineups only with `nades` (they cost rounds until a team plan times them).
  const host = csbihHost(core, world, level, { seed, lineups: nades ? mapData.lineups ?? [] : [], plans });
  host.clock = () => round.seconds - world.time;
  const story = core.demoMatch.demoStory(scenario);
  const routeBots = new Map();
  // The bot that plays on for a player who left its recording: the reference bot with that player's route, as the
  // replay page of csbih-player has it, or fatalbot with that player's hand (`standins: 'fatal'`), and with that
  // player's route too (`'fatal-route'`).
  const routes = new Map();
  const handoff = (me) => {
    if (standins === 'ref') return routeBots.get(me.id)(world.time);
    const profile = hands === 'demo' && profiles[me.id]?.profile ? motorOf(profiles[me.id].profile) : {};
    return host.controller(me.id, { profile, person: true, route: standins === 'fatal-route' ? routes.get(me.id) : null });
  };
  const rails = new Rails(world, { timeline, scenario, handoff });
  world.rails = rails;
  const kind = new Map();
  for (const p of scenario.players) {
    const own = profiles[p.id];
    if (p.team === side) {
      kind.set(p.id, 'fatal');
      // The motor numbers only: the places and the guns of a profile belong to the route bots.
      const profile = hands === 'demo' && own?.profile ? motorOf(own.profile) : {};
      world.addPlayer({ ...p, controller: host.controller(p.id, { profile, person: true }) });
      continue;
    }
    kind.set(p.id, 'demo');
    const track = scenario.track(p.id);
    const route = (s) => {
      const at = track(s);
      return at && !at.dead ? at : null;
    };
    routes.set(p.id, route);
    const make = (start) => core.bot.botController({ route, start, profile: own?.profile, spots: own?.spots ?? [], throws: scenario.throws(p.id), views: mapData.views ?? null, lineups: mapData.lineups ?? [], story });
    routeBots.set(p.id, make);
    const bot = make(0);
    world.addPlayer({ ...p, controller: railsFor(timeline, p) ? rails.controller(p, bot.skill) : bot });
  }
  if (!world.bomb && scenario.bombAt) world.bomb = { state: 'dropped', carrier: null, busy: null, origin: [...scenario.bombAt] };
  if (record) {
    // On the screen the bots of fatalbot carry its name, in the order of the demo's players; the others their own.
    const names = new Map();
    let n = 0;
    for (const p of scenario.players) names.set(p.id, p.team === side ? `FatalBot | ${++n}` : p.name);
    record.begin(world, { seconds: round.seconds, names, note: `Round ${round.number} of the demo: FatalBot plays the ${side}s. In the demo the ${round.winner}s won it.` });
  }
  // The other side counts apart while it is its recording ('rails': the players themselves) and once it plays on
  // as the reference bot ('standin').
  const kindNow = (id) => (kind.get(id) === 'fatal' ? 'fatal' : world.players.get(id)?.controller?.rails ? 'rails' : 'standin');
  // The world holds no scope for a player on its recording. The recording does.
  if (core.zoom && !zoomsOf.has(timeline)) zoomsOf.set(timeline, core.zoom.zoomTimeline(timeline));
  const zooms = zoomsOf.get(timeline) ?? null;
  const zoomOf = (p) => {
    if (!zooms || !p.controller?.rails) return null;
    const t = round.t0 + world.time - rails.offset - ZOOM_BEFORE;
    let level = 0;
    let since = t;
    // The last level over 0, and when the scope went off after it.
    let kept = 0;
    let off = -Infinity;
    for (const [at, value] of zooms.get(p.id) ?? []) {
      if (at > t) break;
      if (value > 0 && level === 0) since = at;
      if (value > 0) kept = value;
      else if (level > 0) off = at;
      level = value;
    }
    if (level === 0 && kept > 0 && t - off <= ZOOM_KEPT) level = kept;
    return { level, since: since - round.t0 + rails.offset };
  };
  const g = gauge(core, world, kindNow, ['fatal', 'rails', 'standin'], aimStats, { zoomOf });
  for (const p of world.players.values()) g.time(p);
  const timed = new Set([...world.players.values()].map((p) => p.controller));
  let result = null;
  let planted = false;
  // The stand-ins of fatalbot with a route: their seconds alive, the seconds of those on their route, why each left
  // it, and when (`left`: {t, team, why}), to see how many leave together.
  const routed = { seconds: 0, on: 0, why: {}, left: [] };
  const left = new Set();
  const limit = (round.seconds + PAST_CLOCK) / world.tickSeconds;
  for (let i = 0; i < limit && !result; i++) {
    const from = world.events.length;
    world.step();
    const events = world.events.slice(from);
    g.events(events);
    record?.step(world, events);
    if (events.some((e) => e.type === 'planted')) planted = true;
    world.events.length = 0;
    // A player that left the rails has another controller: its time counts too.
    for (const p of world.players.values()) {
      if (!timed.has(p.controller)) {
        timed.add(p.controller);
        g.time(p);
      }
    }
    g.sample(true);
    for (const p of world.players.values()) {
      const state = p.alive && p.controller?.fatal ? p.controller.state.route : null;
      if (!state) continue;
      routed.seconds += world.tickSeconds;
      if (state === 'on') routed.on += world.tickSeconds;
      else if (!left.has(p.id)) {
        left.add(p.id);
        routed.why[state] = (routed.why[state] ?? 0) + 1;
        routed.left.push({ t: world.time, team: p.team, why: state });
      }
    }
    result = core.round.roundResult(world, round.seconds);
  }
  const alive = (team) => [...world.players.values()].filter((p) => p.team === team && p.alive).length;
  const ended = { seconds: world.time, T: alive('T'), CT: alive('CT') };
  // The stand spells that the end of the round cuts count too.
  g.finish();
  if (record) {
    record.end(world, result);
    for (let i = 0; i < tail / world.tickSeconds; i++) {
      const from = world.events.length;
      world.step();
      record.step(world, world.events.slice(from));
      world.events.length = 0;
    }
    record.close(world, gap);
  }
  return {
    number: round.number, side, winner: result?.winner ?? null, reason: result?.reason ?? 'no end', seconds: ended.seconds, planted,
    demo: { winner: round.winner, reason: round.reason, seconds: round.end - round.t0 },
    alive: { T: ended.T, CT: ended.CT }, derails: rails.derails.length, firstDerail: rails.derails[0]?.t ?? null, why: whyOf(rails.derails), routed, measure: g.measure, stands: g.stands, aim: g.engagements(), bursts: g.bursts(),
  };
}

/** Why the players left their recording, counted by the reason of rails.js. */
function whyOf(derails) {
  const out = {};
  for (const d of derails) out[d.why] = (out[d.why] ?? 0) + 1;
  return out;
}

// The numbers of a hand and an eye that both bots read under the same names.
const MOTOR = ['reaction', 'turnSpeed', 'lookSpring', 'tremor', 'drift', 'handTime', 'recoilControl', 'headAim', 'fov', 'hearing', 'aggression', 'burstFar', 'burstNear', 'moveInFight', 'duckInFight', 'walkShare', 'knifeRun', 'jumpRate', 'hopChain', 'duckTaps', 'strafeBeat'];

function motorOf(profile) {
  const out = {};
  for (const key of MOTOR) if (typeof profile[key] === 'number') out[key] = profile[key];
  return out;
}
