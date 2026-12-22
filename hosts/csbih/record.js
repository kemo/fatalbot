// A recorder that turns rounds played in a World into a timeline of csbih-player (its spec 02, version 8), so that
// the TV page of the player shows them as it shows a demo: the radar, the level in 3D, the first person, the kill
// feed and the scoreboard. tools/watch.js uses it for a recorded match with a fatalbot team, and tools/spectate.js
// for a match of two fatalbot teams. No Node API: the caller gives the player's animation helpers and a parsed player
// model (load.js loadAnim), which name the sequences of a body.

// A row of samples this often: 20 a second, as a good HLTV demo.
const SAMPLE_TICKS = 5;
// The weapon names of the game's events, where they differ from the game core's keys.
const EVENT_NAME = { mp5: 'mp5n' };
// A step of a run: its sounds, how often it falls and above which speed (pm_shared PM_UpdateStepSound).
const STEPS = ['player/pl_step1.wav', 'player/pl_step2.wav', 'player/pl_step3.wav', 'player/pl_step4.wav'];
const STEP_SECONDS = 0.3;
const STEP_SPEED = 150;
// What a player buys that a recording shows on no list of purchases.
const GEAR = new Set(['vest', 'vesthelm', 'defuser', 'nvg']);
// The field of view of each zoom level (SetFOV): the first level, and the second by the gun.
const ZOOM_FIRST = { aug: 55, sg552: 55 };
const ZOOM_SECOND = { awp: 10 };
const fovOf = (p) => (!p.zoom ? 90 : p.zoom === 1 ? ZOOM_FIRST[p.weapon] ?? 40 : ZOOM_SECOND[p.weapon] ?? 15);
const round2 = (v) => Math.round(v * 100) / 100;

export class Recorder {
  /**
   * `anim` is the module web/player-anim.js of csbih-player and `mdl` a parsed player model (web/mdl.js readMdl).
   * `v16` says which build of the level the rounds ran on, so the page loads the same one.
   */
  constructor({ map, title, v16 = false, anim, mdl }) {
    this.anim = anim;
    this.mdl = mdl;
    this.clock = 0;
    this.offset = 0;
    this.round = null;
    this.names = new Map();
    this.score = { T: 0, CT: 0 };
    this.frags = new Map();
    this.name = new Map();
    this.side = new Map();
    this.t = {
      version: 8,
      source: { file: 'fatalbot', bytes: 0, sha256: '', netProtocol: v16 ? 48 : 46, kind: 'hltv' },
      map, server: title, duration: 0, recorder: null, players: [],
      samples: [], kills: [], rounds: [], bombs: [], scores: [], cues: [], views: [], sprays: [], corpses: [], chat: [], board: [], pings: [],
      sides: [], names: [], attribs: [], loadouts: [], kits: [], decals: [], purchases: [], grenades: [], bombSpots: [], ground: [], skins: [],
      anims: [], soundNames: [...STEPS], sounds: [], shots: [], radio: [], effects: [], hp: [], fov: [],
    };
  }

  /**
   * A round starts in `world`. `seconds` is the round's clock; `names` gives the name of each player on the screen;
   * `note` is a chat line that says who plays what.
   */
  begin(world, { seconds, names, note = null }) {
    const t = round2(this.clock);
    this.offset = this.clock - world.time;
    this.round = { body: new Map(), weapon: new Map(), attrib: new Map(), anim: new Map(), hp: new Map(), fov: new Map(), stepAt: new Map(), grenades: new Set(), spots: [], ticks: 0 };
    this.t.rounds.push({ t, kind: 'start', seconds });
    for (const team of ['T', 'CT']) this.t.scores.push({ t, team, score: this.score[team] });
    let speaker = null;
    for (const p of world.players.values()) {
      if (p.team !== 'T' && p.team !== 'CT') continue;
      const name = names.get(p.id) ?? p.name ?? `#${p.id}`;
      if (this.name.get(p.id) !== name) {
        this.name.set(p.id, name);
        this.t.names.push([t, p.id, name]);
      }
      if (this.side.get(p.id) !== p.team) {
        this.side.set(p.id, p.team);
        this.t.sides.push([t, p.id, p.team]);
      }
      // Of the Ts too: a CT with a kit can come back as a T.
      this.t.kits.push([t, p.id, p.kit ? 1 : 0]);
      speaker ??= p;
    }
    if (note && speaker) this.t.chat.push({ t, entity: speaker.id, team: speaker.team, name: 'fatalbot', text: note, dead: false, spectator: true, teamOnly: false });
    this.sample(world);
  }

  /**
   * A half of a match starts: the score starts at 0:0, as the restart of a server at the change of sides sets it.
   * `names` gives the name of each player by its id.
   */
  half(names) {
    this.names = names;
    this.score = { T: 0, CT: 0 };
  }

  /**
   * After each tick of a match (match.js Match) in `world`, with the events of that tick: the rounds begin and end
   * by its `round` events. As a server sends it, a round has two starts: the freeze time, then its own clock of
   * `roundTime` seconds.
   */
  tick(world, events, roundTime) {
    const at = events.findIndex((e) => e.type === 'round' && e.phase === 'start');
    if (at >= 0) {
      if (this.round) {
        this.step(world, events.slice(0, at));
        this.close(world);
      }
      this.begin(world, { seconds: events[at].freeze, names: this.names });
      events = events.slice(at + 1);
    }
    for (const e of events) {
      if (e.type !== 'round') continue;
      if (e.phase === 'live') this.t.rounds.push({ t: round2(this.offset + world.time), kind: 'start', seconds: roundTime });
      else if (e.phase === 'end') this.end(world, e);
    }
    this.step(world, events);
  }

  /** After each step of the world, with the events of that step. */
  step(world, events) {
    const t = round2(this.offset + world.time);
    const { anim, mdl, round } = this;
    const bodyOf = (id) => round.body.get(id) ?? round.body.set(id, anim.newBodyAnim()).get(id);
    for (const e of events) {
      const p = world.players.get(e.player);
      if (e.type === 'shot' && p) {
        const key = EVENT_NAME[e.weapon] ?? e.weapon;
        this.t.shots.push([t, e.player, key, e.silenced ? 1 : 0, null, null, 0, 0]);
        anim.startAction(bodyOf(e.player), p, 'shoot', world.time, e.weapon);
      } else if (e.type === 'reload' && p) anim.startAction(bodyOf(e.player), p, 'reload', world.time, e.weapon);
      else if (e.type === 'throw' && p) anim.startAction(bodyOf(e.player), p, 'shoot', world.time, 'hegrenade');
      else if (e.type === 'kill') this.kill(world, e, t);
      else if (e.type === 'buy' && p) this.buy(p, e, t);
      else if (e.type === 'planted') {
        this.t.bombs.push({ t, kind: 'planted' });
        this.spot('planted', t, e.at);
      } else if (e.type === 'defused' || e.type === 'exploded') {
        this.t.bombs.push({ t, kind: e.type });
        this.closeSpots(t);
      } else if (e.type === 'dropped') this.spot('dropped', t, e.at);
      else if (e.type === 'picked') this.closeSpots(t);
    }
    for (const g of world.grenades) round.grenades.add(g);
    if (++round.ticks % SAMPLE_TICKS === 0) this.sample(world);
    this.clock = this.offset + world.time;
  }

  /** The round is over; `result` is {winner, reason}. */
  end(world, result) {
    const t = round2(this.offset + world.time);
    if (result?.winner) this.score[result.winner]++;
    this.t.rounds.push({ t, kind: 'end', reason: result?.reason ?? 'Round_Draw', winner: result?.winner ?? null });
    for (const team of ['T', 'CT']) this.t.scores.push({ t, team, score: this.score[team] });
  }

  /** Closes the round's open rows; `gap` seconds pass before the next round. */
  close(world, gap = 0) {
    const t = round2(this.offset + world.time);
    this.closeSpots(t);
    for (const g of this.round.grenades) {
      if (g.burst === null && !g.rest) continue;
      const at = (s) => round2(this.offset + s);
      const end = g.until ?? g.burst ?? world.time;
      this.t.grenades.push({
        kind: g.kind, owner: g.owner, t0: at(g.t0), burst: at(g.burst ?? end), t1: at(Math.min(end, world.time)),
        x: Math.round(g.pos[0]), y: Math.round(g.pos[1]), z: Math.round(g.pos[2]), path: g.path.map(([s, x, y, z]) => [at(s), Math.round(x), Math.round(y), Math.round(z)]),
      });
    }
    this.clock = this.offset + world.time + gap;
    this.round = null;
  }

  /** The timeline of every round so far. */
  timeline() {
    this.t.duration = round2(this.clock);
    this.t.players = [...this.name].map(([entity, name]) => ({ entity, name }));
    this.t.grenades.sort((a, b) => a.t0 - b.t0);
    return this.t;
  }

  buy(p, e, t) {
    if (e.item === 'defuser') this.t.kits.push([t, p.id, 1]);
    // A recording names no armor and no kit among the purchases.
    if (!GEAR.has(e.item)) this.t.purchases.push({ t, entity: p.id, item: e.item, kind: 'buy', price: e.price, x: Math.round(p.body.origin[0]), y: Math.round(p.body.origin[1]) });
  }

  kill(world, e, t) {
    const killer = world.players.get(e.killer);
    const victim = world.players.get(e.victim);
    this.t.kills.push({
      t, killer: e.killer ?? 0, victim: e.victim, headshot: Boolean(e.headshot), weapon: e.weapon, killerTeam: killer?.team ?? null, victimTeam: victim?.team ?? null,
      killerName: killer ? this.name.get(killer.id) ?? '' : '', victimName: victim ? this.name.get(victim.id) ?? '' : '',
    });
    const add = (id, k, d) => {
      const f = this.frags.get(id) ?? [0, 0];
      this.frags.set(id, [f[0] + k, f[1] + d]);
      this.t.board.push([t, id, f[0] + k, f[1] + d]);
    };
    if (killer && victim && killer.id !== victim.id) add(killer.id, killer.team === victim.team ? -1 : 1, 0);
    if (victim) {
      add(victim.id, 0, 1);
      // The fall of the body: the death that the game drew for the hit (csbih-player death.js startDeath).
      const sequence = this.anim.deathSequenceOf(this.mdl, e.death ?? victim.death);
      if (sequence >= 0) {
        this.t.anims.push([t, victim.id, sequence, 0]);
        this.round.anim.set(victim.id, `${sequence},0`);
      }
    }
  }

  spot(kind, t, at) {
    this.closeSpots(t);
    this.round.spots.push({ kind, t0: t, t1: null, x: Math.round(at[0]), y: Math.round(at[1]), z: Math.round(at[2]) });
  }

  closeSpots(t) {
    for (const s of this.round.spots) {
      s.t1 = t;
      this.t.bombSpots.push(s);
    }
    this.round.spots = [];
  }

  sample(world) {
    const t = round2(this.offset + world.time);
    const { anim, mdl, round } = this;
    const row = [t];
    for (const p of world.players.values()) {
      if (p.team !== 'T' && p.team !== 'CT') continue;
      const o = p.body.origin;
      const carrier = world.bomb?.state === 'carried' && world.bomb.carrier === p.id;
      // The view with its punch, as a server sends it.
      const pitch = Math.max(-900, Math.min(900, Math.round((p.pitch + p.punch[0]) * 10)));
      const flags = (p.alive ? 0 : 1) | (carrier ? 2 : 0) | (p.team === 'CT' ? 4 : 0) | (p.body.ducked ? 8 : 0) | ((pitch + 900) << 4);
      row.push(p.id, Math.round(o[0]), Math.round(o[1]), Math.round(o[2]), ((Math.round((p.yaw + p.punch[1]) * 10) % 3600) + 3600) % 3600, flags);
      const attrib = (p.alive ? 0 : 1) | (carrier ? 2 : 0);
      if (round.attrib.get(p.id) !== attrib) {
        round.attrib.set(p.id, attrib);
        this.t.attribs.push([t, p.id, attrib]);
      }
      const told = (rows, map, value) => {
        if (map.get(p.id) !== value) rows.push([t, p.id, value]);
        map.set(p.id, value);
      };
      told(this.t.hp, round.hp, p.alive ? Math.max(1, Math.round(p.health)) : 0);
      told(this.t.fov, round.fov, p.alive ? fovOf(p) : 90);
      if (!p.alive) continue;
      if (round.weapon.get(p.id) !== p.weapon) {
        round.weapon.set(p.id, p.weapon);
        this.t.loadouts.push([t, p.id, p.weapon]);
      }
      const state = round.body.get(p.id) ?? round.body.set(p.id, anim.newBodyAnim()).get(p.id);
      const now = anim.animOfPlayer(mdl, p, state, world.time).anim;
      const key = `${now[0]},${now[1]}`;
      if (round.anim.get(p.id) !== key) {
        round.anim.set(p.id, key);
        this.t.anims.push([t, p.id, now[0], now[1]]);
      }
      // The steps of a run, as the server sends them to the other players.
      const speed = Math.hypot(p.body.velocity[0], p.body.velocity[1]);
      if (p.body.onGround && !p.body.ducked && speed > STEP_SPEED && world.time - (round.stepAt.get(p.id) ?? -1) >= STEP_SECONDS) {
        round.stepAt.set(p.id, world.time);
        this.t.sounds.push([t, (p.id + Math.round(world.time / STEP_SECONDS)) % STEPS.length, p.id, Math.round(o[0]), Math.round(o[1]), Math.round(o[2]), 127, 80, 4]);
      }
    }
    this.t.samples.push(row);
  }
}
