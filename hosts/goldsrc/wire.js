// The wire between the server plugin (gamerz-cs2 cs16/plugins/gamerz_fatalbot.sma) and the service: one UDP
// datagram a frame each way, lines of words split by spaces. The plugin is Pawn, so the text stays simple: numbers,
// names without spaces, and "-" for none. No Node API: the tests read it without a socket.
//
// Plugin to service, one datagram a frame:
//   M <map> <session>                              the map, and a number that is new at each start of a map
//   F <time> <phase f|l|o> <timeLeft> <scoreT> <scoreCT> <c4Timer> <buyUntil> <humans> <zbots> [round]
//   P <id> <team 1|2> <alive> <x> <y> <z> <vx> <vy> <vz> <yaw> <pitch> <eye> <ducked> <onGround> <onLadder>
//     <health> <weapon> <silenced> <shots> <reloading>
//   O <id> <money> <armor> <helmet> <kit> <punchPitch> <punchYaw> <fov> <blindUntil> <stamina> <hurtAt> <hurtBy>
//     <weapons: name:clip:reserve,... or ->
//   B <state carried|dropped|planted|defused|exploded> <carrier> <x> <y> <z> <explodeAt> <defuser> <arming>
//   E <sequence> <round> <K, H, S or R line>       sent until the service answers A <sequence>
//   K <killer> <victim> <weapon>                   a kill of the feed since the frame before (killer 0: the world)
//   H <victim> <attacker> <weapon>                 a hit since the frame before
//   S <x> <y> <z>                                  a smoke grenade burst since the frame before
//   R <winner T|CT|-> <reason>                     the end of a round since the frame before
//
// Service to plugin, one datagram a frame:
//   C <id> <yaw> <pitch> <forward> <side> <buttons> <weapon|-> <drop 0|1> <buy,list|-> [round]

// The buttons of GoldSrc (in_buttons.h).
export const IN = { attack: 1, jump: 2, duck: 4, use: 32, attack2: 2048, reload: 8192, walk: 4096 };
// The move keys. The ladder reads only these bits, not the move speeds (pm_shared.cpp PM_LadderMove).
export const KEYS = { forward: 8, back: 16, left: 512, right: 1024 };
// A move part at or under this counts as no key (csbih-player pmove.js KEY_DOWN).
const KEY_DOWN = Math.sin(Math.PI / 8);

const TEAMS = { 1: 'T', 2: 'CT' };
const PHASES = { f: 'freeze', l: 'live', o: 'over' };

// The game's names of the weapons (weapon_<name>) that the brain names otherwise (src/weapons.js).
const FROM_GAME = { mp5navy: 'mp5' };
const TO_GAME = Object.fromEntries(Object.entries(FROM_GAME).map(([game, brain]) => [brain, game]));
export const weaponFromGame = (name) => FROM_GAME[name] ?? name;
export const weaponToGame = (name) => TO_GAME[name] ?? name;

// The buy aliases of the game (the client commands of the buy menu) by the brain's names.
const BUY = {
  glock18: 'glock', usp: 'usp', p228: 'p228', deagle: 'deagle', elite: 'elites', fiveseven: 'fn57',
  m3: 'm3', xm1014: 'xm1014', mac10: 'mac10', tmp: 'tmp', mp5: 'mp5', ump45: 'ump45', p90: 'p90',
  galil: 'galil', famas: 'famas', ak47: 'ak47', m4a1: 'm4a1', sg552: 'sg552', aug: 'aug',
  scout: 'scout', awp: 'awp', g3sg1: 'g3sg1', sg550: 'sg550', m249: 'm249',
  hegrenade: 'hegren', flashbang: 'flash', smokegrenade: 'sgren',
  vest: 'vest', vesthelm: 'vesthelm', defuser: 'defuser', primammo: 'primammo', secammo: 'secammo',
};
export const buyAlias = (key) => BUY[key] ?? null;

const num = Number;
const flag = (w) => w === '1';
const idOf = (w) => (w === '-' || w === '0' ? null : num(w));

/**
 * One datagram of the plugin as plain data: {map, frame, players, own, bomb, kills, hits, smokes, ends}.
 * `frame` is null when the datagram has no F line. Unknown lines are skipped, so the plugin can send more.
 */
export function readDatagram(text, received = 0) {
  const out = { map: null, session: null, frame: null, players: [], own: new Map(), bomb: null, kills: [], hits: [], smokes: [], ends: [] };
  for (const line of text.split('\n')) {
    let w = line.trim().split(/\s+/);
    let eventRound;
    if (w[0] === 'E') {
      const id = num(w[1]);
      if (!Number.isSafeInteger(id) || id <= 0 || !['K', 'H', 'S', 'R'].includes(w[3])) continue;
      // Repeat an acknowledgement lost on the return path without replaying the event.
      if (id <= received) {
        out.received = received;
        continue;
      }
      out.received = received = id;
      // An old round end may still close its record. Its hits and grenades must not enter the new round.
      eventRound = num(w[2]);
      if (eventRound !== out.frame?.round && w[3] !== 'R') continue;
      w = w.slice(3);
    }
    switch (w[0]) {
      case 'M':
        out.map = w[1];
        out.session = w[2] ?? null;
        break;
      case 'F':
        out.frame = {
          time: num(w[1]), phase: PHASES[w[2]] ?? 'live', timeLeft: num(w[3]), score: { T: num(w[4]), CT: num(w[5]) },
          c4Timer: num(w[6]), buyUntil: num(w[7]), humans: num(w[8]), zbots: num(w[9]),
          ...(w[10] !== undefined && { round: num(w[10]) }),
        };
        break;
      case 'P':
        if (!TEAMS[w[2]]) break;
        out.players.push({
          id: num(w[1]), team: TEAMS[w[2]], alive: flag(w[3]), origin: [num(w[4]), num(w[5]), num(w[6])],
          velocity: [num(w[7]), num(w[8]), num(w[9])], yaw: num(w[10]), pitch: num(w[11]), eye: num(w[12]),
          ducked: flag(w[13]), onGround: flag(w[14]), onLadder: flag(w[15]), health: num(w[16]),
          weapon: weaponFromGame(w[17] === '-' ? '' : w[17]), silenced: flag(w[18]), shots: num(w[19]), reloading: flag(w[20]),
        });
        break;
      case 'O': {
        const weapons = {};
        if (w[13] && w[13] !== '-') {
          for (const item of w[13].split(',')) {
            const [name, clip, reserve] = item.split(':');
            weapons[weaponFromGame(name)] = { clip: num(clip), reserve: num(reserve) };
          }
        }
        out.own.set(num(w[1]), {
          money: num(w[2]), armor: num(w[3]), helmet: flag(w[4]), kit: flag(w[5]), punch: [num(w[6]), num(w[7])],
          fov: num(w[8]), blindUntil: num(w[9]), stamina: num(w[10]),
          hurt: num(w[11]) > 0 ? { at: num(w[11]), by: idOf(w[12]) } : null, weapons,
        });
        break;
      }
      case 'B':
        out.bomb = {
          state: w[1], carrier: idOf(w[2]), origin: w[3] === '-' ? null : [num(w[3]), num(w[4]), num(w[5])],
          explodeAt: w[6] === '-' ? null : num(w[6]), defuser: idOf(w[7]), arming: idOf(w[8]),
        };
        break;
      case 'K':
        out.kills.push({ killer: idOf(w[1]), victim: num(w[2]), weapon: killWeapon(w[3]) });
        break;
      case 'H':
        out.hits.push({ victim: num(w[1]), attacker: idOf(w[2]), weapon: killWeapon(w[3]) });
        break;
      case 'S':
        out.smokes.push([num(w[1]), num(w[2]), num(w[3])]);
        break;
      case 'R':
        out.ends.push({ ...(eventRound !== undefined && { round: eventRound }), winner: w[1] === 'T' || w[1] === 'CT' ? w[1] : null, reason: w[2] ?? '' });
        break;
      default:
        break;
    }
  }
  return out;
}

// The kill feed names an HE grenade "grenade" (DeathMsg).
function killWeapon(name) {
  if (!name || name === '-') return null;
  return name === 'grenade' ? 'hegrenade' : weaponFromGame(name);
}

const fixed = (n, places) => (Number.isFinite(n) ? Number(n.toFixed(places)) : 0);

// The key speed of the client (cl_forwardspeed, cl_sidespeed): the move keys ask this much, cut to the weapon's speed.
const KEY_SPEED = 400;

/**
 * The C line of a bot's command (spec 02, section 6). The client cuts the keys to the weapon's speed and then
 * slows them for the walk key (csbih-player pmove.js wish); a fake client has no client, so this does it.
 */
export function commandLine(id, cmd, maxSpeed = 250) {
  let buttons = 0;
  for (const [key, bit] of Object.entries(IN)) if (cmd[key]) buttons |= bit;
  if (cmd.forward > KEY_DOWN) buttons |= KEYS.forward;
  if (cmd.forward < -KEY_DOWN) buttons |= KEYS.back;
  if (cmd.side > KEY_DOWN) buttons |= KEYS.right;
  if (cmd.side < -KEY_DOWN) buttons |= KEYS.left;
  let forward = cmd.forward * KEY_SPEED;
  let side = cmd.side * KEY_SPEED;
  const keys = Math.hypot(forward, side);
  if (keys > maxSpeed) {
    forward *= maxSpeed / keys;
    side *= maxSpeed / keys;
  }
  if (cmd.walk) {
    forward *= 0.52;
    side *= 0.52;
  }
  const buy = (cmd.buy ?? []).map(buyAlias).filter(Boolean);
  return [
    'C', id, fixed(cmd.yaw, 2), fixed(cmd.pitch, 2), fixed(forward, 1), fixed(side, 1), buttons,
    cmd.weapon ? weaponToGame(cmd.weapon) : '-', cmd.drop ? 1 : 0, buy.length ? buy.join(',') : '-',
  ].join(' ');
}
