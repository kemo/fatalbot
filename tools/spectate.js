// Watch matches of two fatalbot teams, in the TV page of csbih-player, at the speed of the game.
// Each run plays one new match on each map, all maps side by side (about a minute), and starts the player's own
// server on every match that the folder holds. A match has two halves with a change of sides, the money of the game
// from the pistol round on, and ends once a team cannot be reached (hosts/csbih/teams.js).
//
// Usage: node tools/spectate.js [--maps de_dust2,de_inferno,de_nuke,de_train] [--half 15] [--seed n] [--port 3038]
//                               [--no-play] [--no-serve]
// `--one-map` is for the tool itself: it plays the match of one map in this process and starts no server.
// Each run takes the next number, which is also its seed; `--seed` plays the match of another seed under that number (a
// browser keeps a recording for an hour, so a number is never used again). `--no-play` shows the matches at hand.
// With `--half` 15 or 12 the first page and the list of rounds of the player count both halves. With another number they show one
// half only: the player knows no such match. The match itself plays to its end.
// The timelines go to out/spectate/ of this repository (git-ignored).

import { spawn } from 'node:child_process';
import { readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { csbihMissing, loadAnim, loadBody, loadCore, loadLevel } from '../hosts/csbih/load.js';
import { useBody } from '../hosts/csbih/arena.js';
import { Recorder } from '../hosts/csbih/record.js';
import { TEAMS, teamMatch } from '../hosts/csbih/teams.js';
import { saveTimeline, serve, serverArgs, showFolder } from './show.js';

const args = { maps: 'de_dust2,de_inferno,de_nuke,de_train', half: '15', seed: null, number: null, port: '3038', 'no-play': false, 'no-serve': false, 'one-map': false };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const key = argv[i].replace(/^--/, '');
  if (key === 'help' || !(key in args)) {
    console.log('node tools/spectate.js [--maps de_dust2,de_inferno] [--half 15] [--seed n] [--port 3038] [--no-play] [--no-serve]');
    console.log('  --half: the rounds of a half. Take 15 or 12: with another number the first page shows the score of one half only.');
    process.exit(key === 'help' ? 0 : 1);
  }
  args[key] = typeof args[key] === 'boolean' ? true : argv[++i];
}
if (!/^[1-9]\d*$/.test(args.half ?? '')) {
  console.error(`--half takes a whole number of rounds, 1 or more, and not "${args.half}".`);
  process.exit(1);
}
const missing = csbihMissing();
if (missing) {
  console.error(`The spectator needs csbih-player: ${missing}.`);
  process.exit(1);
}
const folder = showFolder('spectate', `FatalBot: ${TEAMS.join(' - ')}`);
const maps = args.maps.split(',');
const idOf = (map, number) => `fatalbot-${map}-${number}`;

/** Plays the match of one map and writes its timeline. */
async function play(map, number, seed) {
  const core = await loadCore();
  useBody(await loadBody());
  const { anim, mdl } = await loadAnim();
  const level = loadLevel(core, map);
  const record = new Recorder({ map, title: `FatalBot: ${TEAMS.join(' - ')}, seed ${seed}`, v16: true, anim, mdl });
  const { score, halves } = teamMatch({ core, level, seed, half: Number(args.half), record });
  saveTimeline(folder, idOf(map, number), record.timeline());
  const plants = halves.flatMap((h) => h.rounds).filter((r) => r.planted).length;
  console.log(`  ${map.padEnd(12)} ${TEAMS[0]} ${String(score[0]).padStart(2)} : ${String(score[1]).padEnd(2)} ${TEAMS[1]}   ${Math.round(record.clock / 60)} minutes, ${plants} plants`);
}

/** Whether nothing listens on the port: told before the matches are played, not after them. */
const portFree = (port) => new Promise((done) => {
  const probe = createServer().once('error', () => done(false)).once('listening', () => probe.close(() => done(true)));
  probe.listen(port, '127.0.0.1');
});

if (args['one-map']) {
  await play(maps[0], Number(args.number), Number(args.seed));
} else {
  if (!args['no-serve'] && !await portFree(Number(args.port))) {
    console.error(`Port ${args.port} is in use, perhaps by this tool in another window. Stop that one, or give --port.`);
    process.exit(1);
  }
  const numberOf = (id) => Number(id.match(/\d+$/)[0]);
  const atHand = () => readdirSync(folder.dir).map((f) => f.match(/^(fatalbot-.+-\d+)\.json\.br$/)?.[1]).filter(Boolean);
  let ids = atHand();
  if (!args['no-play']) {
    const number = Math.max(0, ...ids.map(numberOf)) + 1;
    const seed = args.seed ?? String(number);
    const ready = maps.filter((map) => {
      const gone = csbihMissing(map);
      if (gone) console.error(`Skipped ${map}: ${gone}.`);
      return !gone;
    });
    console.log(`Match ${number}, seed ${seed}: ${TEAMS.join(' against ')}, two teams of fatalbot, on ${ready.join(', ')}. This takes about a minute.`);
    const played = await Promise.all(ready.map((map) => new Promise((done) => {
      spawn(process.execPath, [fileURLToPath(import.meta.url), '--one-map', '--maps', map, '--number', String(number), '--seed', seed, '--half', args.half], { stdio: 'inherit' }).on('exit', (code) => done(code === 0 ? idOf(map, number) : null));
    })));
    ids = played.filter(Boolean);
  }
  if (!ids.length) {
    console.error('No match to show.');
    process.exit(1);
  }
  // The first page of the server lists the recordings by their event: one for each run of this tool.
  writeFileSync(join(folder.dir, 'demos.json'), JSON.stringify(Object.fromEntries(atHand().map((id) => [id, { event: `Meč ${String(numberOf(id)).padStart(2, '0')}` }]))));
  const base = `http://localhost:${args.port}`;
  const pages = `${ids.map((id) => `  ${base}/tv?demo=${id}&pogled=all`).join('\n')}\n  ${base}/ lists every match that you have.\n  &pogled=3d, &pogled=fps or &pogled=radar changes the view, &t=<seconds> the start. Press ? on the page for the keys.`;
  if (args['no-serve']) {
    console.log(`\nStart the player on this folder, then open one of these:\n  node ${serverArgs(folder, args.port).join(' ')}\n${pages}`);
  } else {
    console.log(`\nThe player runs on port ${args.port}. Open one of these, and stop it with Ctrl+C:\n${pages}\n`);
    serve(folder, args.port);
  }
}
