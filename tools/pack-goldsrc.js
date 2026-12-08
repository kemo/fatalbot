// The archive of the goldsrc service for a game server (gamerz-cs2 cs16/vendor): the brain, the goldsrc host, the
// map function of the csbih host, and the two modules of csbih-player that the service loads (hull.js, nav.js). No
// level, no demo and no file of Valve: the levels go to the server apart from any repository.
//
// Use: node tools/pack-goldsrc.js <output folder>   (prints the path of the archive)

import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { csbihRoot } from '../hosts/csbih/load.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(process.argv[2] ?? '.');
const commit = (dir) => execFileSync('git', ['-C', dir, 'rev-parse', '--short=7', 'HEAD'], { encoding: 'utf8' }).trim();
const clean = (dir) => !execFileSync('git', ['-C', dir, 'status', '--porcelain', '--', ...(dir === ROOT ? ['src', 'hosts'] : ['src/shared/game'])], { encoding: 'utf8' }).trim();

const csbih = csbihRoot();
for (const dir of [ROOT, csbih]) {
  if (!clean(dir)) {
    console.error(`${dir} has changes that are not committed: the archive names commits, so commit first.`);
    process.exit(1);
  }
}
const name = `fatalbot-goldsrc-${commit(ROOT)}-csbih-${commit(csbih)}`;
const stage = mkdtempSync(join(tmpdir(), 'fatalbot-pack-'));
const app = join(stage, 'app');
try {
  for (const part of ['src', 'hosts/goldsrc', 'hosts/csbih/adapter.js', 'package.json', 'LICENSE']) cpSync(join(ROOT, part), join(app, part), { recursive: true });
  mkdirSync(join(app, 'csbih', 'src', 'shared', 'game'), { recursive: true });
  for (const file of ['hull.js', 'nav.js']) cpSync(join(csbih, 'src', 'shared', 'game', file), join(app, 'csbih', 'src', 'shared', 'game', file));
  writeFileSync(join(app, 'VERSION'), `fatalbot ${commit(ROOT)}\ncsbih-player ${commit(csbih)}\n`);
  mkdirSync(out, { recursive: true });
  const file = join(out, `${name}.tar.gz`);
  // No owner and no time of the packing machine in the archive.
  execFileSync('tar', ['-czf', file, '--uid', '0', '--gid', '0', '-C', stage, 'app'], { env: { ...process.env, COPYFILE_DISABLE: '1' } });
  console.log(file);
} finally {
  rmSync(stage, { recursive: true, force: true });
}
