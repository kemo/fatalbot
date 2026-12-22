// The end of the tools that show rounds of fatalbot (watch.js, spectate.js): a folder of timelines under out/ of this
// repository, and the player's own server on it. csbih-player is only read.

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, constants } from 'node:zlib';
import { csbihRoot } from '../hosts/csbih/load.js';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'out');
// The highest level takes longer than the match itself, for a file that never leaves this computer.
const QUALITY = 5;

/** The folder out/<name>, ready for the server: {dir, channels}. `title` names its one channel, of all its timelines. */
export function showFolder(name, title) {
  const dir = join(OUT, name);
  mkdirSync(dir, { recursive: true });
  // Beside the folder, not in it: the server takes every JSON file of the folder for a timeline.
  const channels = join(OUT, `${name}-channels.json`);
  writeFileSync(channels, JSON.stringify({ channels: [{ id: 'fatalbot', title, epoch: '2026-11-10T00:00:00Z', items: '*' }] }, null, 1));
  // The radar's floor of each map lies beside the player's own timelines.
  const maps = join(csbihRoot(), 'out', 'maps');
  if (existsSync(maps) && !existsSync(join(dir, 'maps'))) symlinkSync(maps, join(dir, 'maps'));
  return { dir, channels };
}

/** Writes one timeline (record.js Recorder timeline()) into the folder. */
export function saveTimeline({ dir }, id, timeline) {
  writeFileSync(join(dir, `${id}.json.br`), brotliCompressSync(JSON.stringify(timeline), { params: { [constants.BROTLI_PARAM_QUALITY]: QUALITY } }));
}

/** The arguments of node that start the player's server on the folder. */
export const serverArgs = ({ dir, channels }, port) => [join(csbihRoot(), 'src', 'server.js'), '--port', String(port), '--timelines', dir, '--channels', channels];

/** Starts the server on the folder; this process ends with it. */
export function serve(folder, port) {
  const server = spawn(process.execPath, serverArgs(folder, port), { stdio: 'inherit' });
  server.on('exit', (code) => process.exit(code ?? 0));
}
