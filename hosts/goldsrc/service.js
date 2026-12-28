// The service of the goldsrc host: a UDP socket on the machine of the game server. The plugin sends one datagram a
// frame; the service answers with the commands of its bots (wire.js, host.js). Node only.
//
// Settings (environment):
//   FATALBOT_ADDRESS  the address to listen on (default 127.0.0.1)
//   FATALBOT_PORT     the UDP port (default 27600)
//   CSBIH_PLAYER      a folder with csbih-player's src/shared/game/hull.js and nav.js (default ../csbih-player)
//   FATALBOT_LEVELS   a folder with the built levels in levels16/ and levels/ (default $CSBIH_PLAYER/assets)
//   FATALBOT_ROUNDS   a file that takes one JSON line for each round (default: none)
//   FATALBOT_SKIP     maps on which the bots do not play, split by commas (default cs_assault: the brain has no
//                     hostages)
//   FATALBOT_RETAKE   1 for a retake server: every round starts with the bomb planted, and a CT gives the
//                     round up only where no defuse can end in time (default 0)
//
// Use: node hosts/goldsrc/service.js

import dgram from 'node:dgram';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { goldsrcHost } from './host.js';
import { bombSites } from './sites.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ADDRESS = process.env.FATALBOT_ADDRESS ?? '127.0.0.1';
const PORT = Number(process.env.FATALBOT_PORT ?? 27600);
const CSBIH = resolve(process.env.CSBIH_PLAYER ?? join(HERE, '..', '..', '..', 'csbih-player'));
const LEVELS = resolve(process.env.FATALBOT_LEVELS ?? join(CSBIH, 'assets'));
const ROUNDS = process.env.FATALBOT_ROUNDS ?? null;
const RETAKE = process.env.FATALBOT_RETAKE === '1';
const SKIP = new Set((process.env.FATALBOT_SKIP ?? 'cs_assault').split(',').map((m) => m.trim()).filter(Boolean));
// FATALBOT_TRACE=<id>: prints the state and the command of that player each 0.1 s, to find a fault of the wire.
const TRACE = process.env.FATALBOT_TRACE ? Number(process.env.FATALBOT_TRACE) : null;
let traced = 0;

const game = join(CSBIH, 'src', 'shared', 'game');
const core = {
  hull: await import(pathToFileURL(join(game, 'hull.js')).href),
  nav: await import(pathToFileURL(join(game, 'nav.js')).href),
  bomb: { bombSites },
};

const buffer = (file) => {
  const b = readFileSync(file);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
};

/** The level of a map, the 1.6 build first (the server is 1.6); null when none is built. */
export function loadLevel(map) {
  if (!/^[\w.-]+$/.test(map)) return null;
  for (const dir of ['levels16', 'levels'].map((d) => join(LEVELS, d))) {
    const file = (kind) => join(dir, `${map}.${kind}`);
    if (!['hull.bin', 'nav.bin', 'play.json'].every((k) => existsSync(file(k)))) continue;
    const rules = JSON.parse(readFileSync(file('play.json'), 'utf8'));
    return { map, hulls: core.hull.readHulls(buffer(file('hull.bin'))), nav: core.nav.readNav(buffer(file('nav.bin'))), rules };
  }
  return null;
}

const log = (text) => console.log(`${new Date().toISOString()} ${text}`);
const socket = dgram.createSocket('udp4');
let host = null;
let mapName = null;

function onRound(record) {
  log(`round ${record.map} ${record.round}: bots ${record.side} winner ${record.winner ?? '-'} (${record.reason}), humans ${record.humans}`);
  if (ROUNDS) appendFileSync(ROUNDS, `${JSON.stringify({ at: new Date().toISOString(), ...record })}\n`);
}

socket.on('message', (msg, from) => {
  const text = msg.toString('latin1');
  const [, map, session = ''] = /^M (\S+) ?(\S*)/m.exec(text) ?? [];
  // A new start of a map, also of the same map, is a new game: a new brain and a new count of the rounds.
  if (map && `${map} ${session}` !== mapName) {
    mapName = `${map} ${session}`;
    const level = SKIP.has(map) ? null : loadLevel(map);
    host = level ? goldsrcHost(core, level, { seed: Date.now() & 0xffff, onRound, retake: RETAKE }) : null;
    log(level ? `map ${map}: level loaded` : `map ${map}: ${SKIP.has(map) ? 'skipped' : 'no level'}, the bots leave it to the server's bots`);
  }
  if (!host) {
    if (map) socket.send(`X nolevel ${map}`, from.port, from.address);
    return;
  }
  let reply = '';
  try {
    reply = host.take(text);
  } catch (e) {
    // A bad frame must not stop the service: the bots keep their last command for one frame.
    log(`frame failed: ${e.stack ?? e}`);
  }
  if (reply) socket.send(reply, from.port, from.address);
  if (TRACE !== null && ++traced % 10 === 0) {
    const state = new RegExp(`^P ${TRACE} .*$`, 'm').exec(text)?.[0];
    const cmd = new RegExp(`^C ${TRACE} .*$`, 'm').exec(reply)?.[0];
    const debug = host.brain.debug?.(TRACE);
    if (state) log(`trace ${state} | ${cmd ?? '-'} | ${debug ? JSON.stringify({ goal: debug.goal, target: debug.target }) : ''}`);
  }
});

socket.on('error', (e) => {
  log(`socket: ${e.message}`);
  process.exit(1);
});
socket.bind(PORT, ADDRESS, () => log(`fatalbot service on ${ADDRESS}:${PORT}, levels ${LEVELS}${RETAKE ? ', retakes' : ''}`));
