# 2026-12-15. What the bots can see and hear

Base `1049b8b`. The csbih host used csbih-player `b9e3d55` with the built maps and the player model.
The change is for G6, fair play. Both runs used the same motor profiles.

## G6

I ran the same version of `test/blindfold.test.js` on both trees. Seven of 14 tests failed on the base.
All 14 passed after the change. Each row below was a failure on the base.

| Test | Result after the change |
|---|---|
| An unseen enemy kills a teammate | The team knows where its teammate died. It gets no place for a trade. |
| The team saw the killer before the kill | A trade uses the last call with its original time and error. |
| A player moves in silence after a shot, reload or hit | The bot gets the same sound or direction and gives the same commands on both paths. |
| A player goes behind a wall between looks | Two paths give the same commands. |
| An enemy stands to the side or above the bot | The second zoom level can hide a player that the first level shows. |
| A CT stops a defuse out of sight | A T that heard the start checks after a delay. It stops the check at an empty bomb in sight or after 10 s. |
| A bot comes into earshot after a sound | The bot missed the sound. |

To repeat from the new tree, use an empty directory in `base` for a copy of the old code.

```sh
base=$(mktemp -d)
git archive 1049b8b src test package.json | tar -x -C "$base"
cp test/blindfold.test.js "$base/test/"
node --test "$base/test/blindfold.test.js"
node --test test/blindfold.test.js
npm test
```

## Arena

Run these commands on each tree with the same `CSBIH_PLAYER` directory.
Use a different output directory for each tree. The first set has 128 rounds per tree.
The extra seeds on de_nuke add 64 rounds per tree.

```sh
for map in de_dust2 de_inferno de_nuke de_train; do
  node tools/arena.js --a fatal --b ref --maps "$map" --rounds 8 --seeds 1,2 --sides both --aim --json "$out/$map.json"
done
for seed in 3 4 5 6; do
  node tools/arena.js --a fatal --b ref --maps de_nuke --rounds 8 --seeds "$seed" --sides both --aim --json "$out/extra-$seed.json"
done
node tools/compare.js "$before"/de_*.json -- "$after"/de_*.json
node tools/compare.js "$before"/de_nuke.json "$before"/extra-*.json -- "$after"/de_nuke.json "$after"/extra-*.json
```

### First set, seeds 1 and 2

| Measure | Before | After |
|---|---:|---:|
| G1 wins on de_dust2 | 19/32 | 20/32 |
| G1 wins on de_inferno | 23/32 | 23/32 |
| G1 wins on de_nuke | 24/32 | 18/32 |
| G1 wins on de_train | 23/32 | 22/32 |
| G1 wins on all four maps | 89/128 (69.5%) | 83/128 (64.8%) |
| G3 at a wall | 0.23% | 0.26% |
| G3 stuck | 0.39% | 0.29% |
| G4 plants by fatalbot on T | 78.1% | 81.3% |
| G4 time ran out with no kill | 0 | 0 |
| G7 median time from sight to first shot | 0.33 s | 0.35 s |
| G7 median error at the first shot | 2.3 degrees | 2.3 degrees |

The tests used the csbih host and test frames. I did not run a live GoldSrc server.
Several maps ran at the same time, so I did not compare CPU times.

### Check on de_nuke, seeds 1 to 6

The first two seeds lost six wins on de_nuke. The next four gained two.
Over all six seeds, fatalbot won 73/96 (76.0%) before and 69/96 (71.9%) after.
Three seeds improved and three got worse. The difference was -4.2 percentage points.
The standard error of the paired differences was 7.9 points. This sample cannot establish
how much the change affects strength.

Keep the change for G6. The seven cases now pass. All 191 tests passed with the built maps.
The scope and fake defuse cases have direct tests. The arena does not test how real players
respond to the bots.
