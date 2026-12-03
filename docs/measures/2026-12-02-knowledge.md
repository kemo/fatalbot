# 2026-12-02: what a bot knows of an enemy that it does not see

**Note of 2026-12-03.** The owner ruled the pre-aim offset out ("2 remove"). The commit `056541b` is reverted on
the branch `brain-2026-12-02`. The numbers of this record are as they were measured, with the offset. The record
docs/measures/2026-12-03-rulings.md has the tree without it.

Date: 2026-12-02 (the runs ended in the night to 2026-12-03). Branch `knowledge-2026-12-02`, base `f1e2b6a`.
The game core is csbih-player at `efa50be`.

The owner played against the bots and reported:

- "it feels like they weren't trained on real players' behaviour but rather feel like bots that look through walls
  and lock on the point where the head will come out"

The owner's rule for the death of a teammate:

- "when a bot's teammate dies, it's logical that they learn where they died and where the enemy that killed them
  was at that point in time"

## 1. The causes, read in the code at `f1e2b6a`

| No | Cause | Where |
|----|-------|-------|
| 1 | Each look gave the exact place of a seen enemy to the whole team, 20 times a second. | `senses.js:232`, read by `tactics.js:554`, `watch.js:112`, `plan.js:199` |
| 2 | A teammate then held the height of a standing eye (17 over the origin) at the furthest floor in its sight on the way to that exact place. The hand at rest drifts 1 degree. | `watch.js:39-70` |
| 3 | A heard place had an error of 8% of the distance on x and y, the true height, and no growth with its age. | `senses.js:172-185` |
| 4 | Two fallbacks turned the view to a hidden place itself. | `watch.js:51`, `watch.js:78` |
| 5 | A second sight of the same enemy within 1 s started no fight, so it had no reaction time. | `senses.js:253` |
| 6 | A kill gave the victim's team the exact place of the killer with no test, also for a kill by a grenade. | `senses.js:88-90` |
| 7 | The place of a death went into `Team.deaths`, and `deathsAt` had no caller. After a call half of the bots ignored it, a third waited, and a CT with a post only watched. | `team.js:66-70`, `tactics.js:600-603` |

Every line of the diagnosis that the branch started from matched the code. Three facts were not in it:

- A task keeps the place of its start (`tactics.js chooseTask` takes the array of that moment), and `restLook` reads
  the team's place again each 1.5 to 4 s. So a teammate did not follow a called enemy 20 times a second with its
  view: it took the exact place at the start of each task. The place itself was exact each time.
- `quietToPlant` (`tactics.js:119`) and `ctEntry` (`tactics.js:464`) also read the sightings of the team.
- The measure of section 5 does not show a lock of the crosshair in the kills of the bots: at the first sight of
  a victim the crosshair of a bot was further off than a player's before the change, not nearer.

## 2. The commits

| Commit | Step | Change | Behaviour |
|--------|------|--------|-----------|
| `8dd5ed6` | tool | `tools/arena.js --aim` prints the aim at the first sight of each kind; each run prints the view on a hidden enemy; `--sum` adds runs | none (the measure) |
| `a7e9d88` | 1 | A sighting reaches the team as a rough call, at most once a second, further off with its age | fair play |
| `bd69aa2` | 2 | A heard place has no exact height, its miss grows after the last sound, and no view goes to the hidden place | fair play |
| `056541b` | 3 | The crosshair that waits for a known enemy holds near the place where it comes out, not on it | the hand |
| `74f5d6a` | 4 | An enemy that comes back into sight within a second takes a short new reaction | the hand |
| `3680299` | 5 | The death of a teammate: the record, the trade, the watch, the danger of the place | the team |
| `785b68c` | 6 | Seven blindfold tests of gate G6 | none (tests) |
| `9ae9d84` | 5 | A trader with no way to the killer's place watches for it | the team |
| `f4bd700` | spec | The weapon of a kill event in spec 02 | none |

The numbers of each rule are in the code, each with its reason in a comment: `senses.js` (`CALL_ERROR`,
`NOISE_HEIGHT_ERROR`, `NOISE_DRIFT`, `SEEN_AGAIN`), `team.js` (`CALL_EVERY`, `CALL_DRIFT`), `watch.js` (`HOLD_SIDE`,
`HOLD_UP`, `HOLD_STALE`), `fight.js` (`AGAIN`), `tactics.js` (`DEATH_REACH`, `TRADE_REACH`, `TRADERS`),
`walk.js` (`DANGER_SECONDS`, `DANGER_STEP`).

## 3. The commands

Each run from `git archive` of its commit, one process a map, four at a time at most:

```sh
export CSBIH_PLAYER=<csbih-player efa50be>
# G1, for each <map> of de_dust2, de_inferno, de_nuke, de_train:
node tools/arena.js --a fatal --b ref --maps <map> --rounds 12 --seeds 1,2,3,4,5,6,7,8 --sides both --aim --json <label>-g1-<map>.json
# G2, the same maps:
node tools/arena.js --a fatal --b fatal --maps <map> --rounds 12 --seeds 1,2,3,4,5,6,7,8 --sides both --aim --json <label>-g2-<map>.json
# The sum of the four maps of a gate:
node tools/arena.js --sum <label>-g1-de_dust2.json,<label>-g1-de_inferno.json,<label>-g1-de_nuke.json,<label>-g1-de_train.json
# The players (gate G7), from the kept facts of 520 demos:
node tools/players.js
# The view of the recorded players on a hidden enemy: the rounds of 4 demos a map, with nobody replaced:
node tools/demo-arena.js --map <de_dust2 | de_inferno> --count 4 --rounds 10 --sides none
```

- G1 is 768 rounds a run (4 maps, 8 seeds, 2 side orders, 12 rounds). G2 is 384 rounds.
- The base is the tool commit `8dd5ed6`. It plays the same matches as `f1e2b6a`: the 32 score lines of G2 and the
  37 score lines of G1 that a run of `f1e2b6a` gave before it was stopped are the same, line for line.
- "After" is `9ae9d84`. `f4bd700` changes a spec and a comment of a type only.
- The error of a share is the spread of the 8 seeds over the root of 8. The error of a difference is that of the
  differences seed by seed (`compare.mjs` of the scratch folder of the session).
- Other sessions ran arenas on the machine at the same time (a load of 30 to 70 on 11 cores). The G5 numbers of
  these runs are no timings.
- One run of the base (de_nuke, G1) ended after 12 of its 16 matches with no error and no file, at the minute in
  which another session started its arena runs. The cause is not known. From then on each process ran through a
  file of one line that imports `tools/arena.js`, with the same arguments, so that its name differs from the runs
  of other sessions. The run that ended early was played again whole.

## 4. The gates, before and after

| Gate | Measure | Before `8dd5ed6` | After `9ae9d84` | Target |
|------|---------|------|------|------|
| G1 | Rounds that fatalbot wins against the reference bots, of 768 | 71.6% (error 0.5) | 70.6% (error 2.5) | over 50% |
| G1 | The difference by seed | | -1.0, error 2.1, lower in 5 of 8 seeds | |
| G1 | de_dust2, de_inferno, de_nuke, de_train (192 rounds each) | 55.7%, 85.4%, 73.4%, 71.9% | 67.2%, 76.0%, 66.7%, 72.4% | |
| G2 | Rounds that the Ts win, fatalbot against itself, of 384 | 55.2% (error 4.1) | 51.6% (error 2.7) | 39% to 54% |
| G2 | The difference by seed | | -3.6, error 3.7, lower in 5 of 8 seeds | |
| G2 | de_dust2, de_inferno, de_nuke, de_train (96 rounds each) | 75.0%, 47.9%, 36.5%, 61.5% | 69.8%, 44.8%, 34.4%, 57.3% | |
| G3 | Wall, stuck: fatalbot in the G1 run | 0.5%, 1.0% | 0.4%, 1.0% | not over the reference bots |
| G3 | Wall, stuck: the reference bots in the same run | 0.6%, 1.9% | 0.6%, 2.0% | |
| G3 | Wall, stuck: fatalbot in the G2 run | 0.4%, 0.9% | 0.3%, 1.0% | |
| G4 | Plants of fatalbot as the Ts: the G1 run, the G2 run | 75.5%, 60.7% | 75.8%, 57.0% | near the players' 44% |
| G4 | Rounds that end on the clock with no kill | 0 | 0 | none |
| G5 | Path searches for 100 commands: de_nuke, de_dust2 (seed 3, 3 rounds, fatalbot against itself) | 1.48, 0.84 | 1.21, 0.94 | (a timing: under 1 ms a tick) |
| G6 | The blindfold tests | the 4 of `test/brain.test.js` hold; the 7 new ones fail | all 11 hold | holds always |

- **G1 holds.** The difference of 1.0 point is half of its error. The maps move by more, in both directions: 192
  rounds a map with 8 seeds tell little about one map.
- **G2 moves into its range**, by one error of the difference. The trade did not give the Ts more rounds.
- **G3 and G4 hold.** Wall and stuck move by 0.1 point at most. The plants of fatalbot as the Ts move by 0.3
  points in the G1 run, and by 3.7 points toward the players in the G2 run.
- **G5 has no timing.** The path searches for a command, which do not depend on the load of the machine, did not
  grow: `work.mjs` of the scratch folder plays one match of 3 rounds from the tree of each commit and reads the
  count of the searches off the graph. In the loaded runs the mean of a command of fatalbot read 0.203 ms for ten
  bots before and 0.311 ms after, and that of the reference bots 0.555 ms and 0.654 ms. A timing on a quiet
  machine is open.
- **G6.** `test/blindfold.test.js` holds seven tests. Each fails on `8dd5ed6`. Six fail by the fact that they
  name. The seventh (what the killer does after the kill changes no command) holds there by its equal commands,
  and fails only because that commit keeps no record of a death. The test of the calls fails there by its equal
  commands on 2 of 8 seeds, and by the count of the calls on every seed.

### 4.1 Step 1 alone, and the steps after it

The same commands at `a7e9d88` (the calls only). Steps 2 to 5 have a measure only together: the difference
between step 1 and "after".

| Measure | Before `8dd5ed6` | Step 1 `a7e9d88` | After `9ae9d84` |
|---------|------|------|------|
| G1, of 768 rounds | 71.6% (error 0.5) | 73.7% (error 1.3) | 70.6% (error 2.5) |
| G1, the difference by seed to the column before | | +2.1, error 1.1, lower in 2 of 8 seeds | -3.1, error 2.2, lower in 5 of 8 seeds |
| G1: de_dust2, de_inferno, de_nuke, de_train | 55.7%, 85.4%, 73.4%, 71.9% | 70.8%, 82.8%, 70.8%, 70.3% | 67.2%, 76.0%, 66.7%, 72.4% |
| G2, the Ts win, of 384 rounds | 55.2% (error 4.1) | 49.7% (error 3.2) | 51.6% (error 2.7) |
| G2, the difference by seed to the column before | | -5.5, error 5.4 | +1.8, error 3.8 |
| G3 wall, stuck: fatalbot in the G1 run | 0.5%, 1.0% | 0.4%, 0.9% | 0.4%, 1.0% |
| G4 plants of fatalbot as the Ts: the G1 run, the G2 run | 75.5%, 60.7% | 79.4%, 56.8% | 75.8%, 57.0% |
| G7 crosshair error at the first sight, p10 / p50 / p90 (degrees) | 1.2 / 7.6 / 37.2 | 1.2 / 7.9 / 36.0 | 1.4 / 8.2 / 39.2 |
| G7 kills with the crosshair within 1 / 2 / 5 degrees at the first sight | 8.4% / 17.9% / 38.6% | 7.5% / 16.7% / 37.0% | 5.9% / 16.6% / 37.3% |
| G7 first sight to first shot, p10 / p50 / p90 (s) | 0.20 / 0.34 / 0.87 | 0.20 / 0.35 / 0.90 | 0.20 / 0.35 / 0.91 |
| G7 the view within 3 degrees of a hidden enemy | 4.4% | 4.1% | 4.1% |
| G7 kills with a shot to the head | 44.2% | 42.5% | 41.7% |

- **A team that holds rough places wins no fewer rounds than a team that holds exact ones.** Step 1 alone is 2.1
  points over the base, with an error of 1.1. On de_dust2 it is 15 points over it.
- **Steps 2 to 5 together cost 3.1 points of G1 after step 1,** with an error of 2.2. No run tells which of the four
  costs them: the sound (2), the hold (3), the second sight (4) or the answer to a death (5).

## 5. G7: the first sight, against the players

The players: `node tools/players.js`, 520 demos, 80,108 measured kills. "The players' range" is p10 to p90 of
the middles of the players with 15 measured kills or more. The bots: the kills of fatalbot in the G1 run.

| Measure | The players, all kills | The players' range | Before | After |
|---------|------|------|------|------|
| Crosshair error at the first sight, p10 / p25 / p50 / p75 / p90 (degrees) | 1.0 / 2.0 / 4.6 / 10.8 / 23.6 | the middle: 2.9 to 7.9 | 1.2 / 2.9 / 7.6 / 18.9 / 37.2 | 1.4 / 3.0 / 8.2 / 20.2 / 39.2 |
| Kills with the crosshair within 1 / 2 / 5 degrees at the first sight | 10.1% / 24.3% / 52.4% | | 8.4% / 17.9% / 38.6% | 5.9% / 16.6% / 37.3% |
| Kills with the crosshair within 10 degrees at the first sight | 73.0% | | 58% | 56% |
| First sight to first shot, p10 / p25 / p50 / p75 / p90 (s) | 0.12 / 0.25 / 0.38 / 0.59 / 0.91 | the middle: 0.29 to 0.50 | 0.20 / 0.26 / 0.34 / 0.55 / 0.87 | 0.20 / 0.26 / 0.35 / 0.57 / 0.91 |
| The same for the kills within 10 degrees, p10 / p50 / p90 (s) | 0.10 / 0.35 / 0.80 | | 0.18 / 0.30 / 0.55 | 0.17 / 0.30 / 0.54 |
| Crosshair error at the first shot, p50 / p90 (degrees) | 2.0 / 8.9 | the middle: 1.3 to 3.3 | 2.3 / 8.8 | 2.2 / 8.7 |
| Kills with a shot to the head | 42.1% | 27.3% to 58.6% | 44.2% of 3,204 | 41.7% of 3,169 |
| The view within 3 degrees of the head of a hidden enemy, of the calm time with one within 1,500 units | 3.7% (the rounds of 8 demos) | | 4.4% | 4.1% |
| The same within 10 degrees | 18.0% and 18.9% (de_dust2, de_inferno) | | 18.1% | 17.2% |

The same measures of fatalbot in the G2 run (2,419 and 2,456 kills): the crosshair error 1.2 / 3.1 / 9.8 / 23.7 /
47.2 before and 1.6 / 3.8 / 10.9 / 26.0 / 49.5 after; within 1 / 2 / 5 degrees 8.4% / 17.4% / 34.0% and 5.1% / 13.4%
/ 30.9%; the first shot after 0.37 s and 0.38 s in the middle; the view within 3 degrees of a hidden enemy 2.9% and
2.8%.

## 6. What the numbers mean

- **The measure does not show the lock that the owner felt, before or after.** Before the change the crosshair of
  a bot was within 1 degree of its victim at the first sight in 8.4% of its kills. A recorded player has it there
  in 10.1%. In the middle the bot was 7.6 degrees off and a player 4.6. The players place the crosshair better than
  the bots did with exact knowledge.
- **The crosshair error moved away from the players, not toward them.** The middle went from 7.6 to 8.2 degrees:
  from inside the players' range (2.9 to 7.9) to just outside it. The kills that start within 1 degree fell from
  8.4% to 5.9%. This was the aim of the change for a bot that waits on a call, and it is the wrong direction for the
  gate. The bots know less and place the crosshair no better. The roadmap names the view on a way (E1) as the
  cause of a crosshair that lies far from the enemy at the first sight. This branch did not measure that cause and
  does not change it.
- **The time to the first shot moved a little toward the players:** 0.34 s to 0.35 s in the middle (the players
  0.38 s), 0.87 s to 0.91 s at p90 (0.91 s). It is inside the players' range before and after. The low end did not
  move: 0.20 s at p10 against the players' 0.12 s. The bots are not too fast there.
- **The view on a hidden enemy moved a little toward the players:** 4.4% to 4.1% of the calm time (the players
  3.7%). The bots were near the players before.
- **The kills with a shot to the head** went from 44.2% to 41.7%. The players have 42.1%.
- **Strength.** G1 lost 1.0 point with an error of 2.1. The step of the calls alone gained 2.1 points (error
  1.1), and the four steps after it lost 3.1 points together (error 2.2). A run of each of them alone is open.
- **What the change is, then.** It is a change of fair play (gate G6), not of the numbers of G7. Each of the seven
  blindfold tests shows knowledge that a player in the bot's place cannot have, and that the bots had: the exact
  place of an enemy that a teammate sees, the exact height of a sound, the place of a killer, a shot with no
  reaction at a second sight. The arena plays bots against bots: it does not measure what a person meets at a
  corner.
- **By the rule of AGENTS.md** a change that moves no gate toward its target goes back. G6 moves (7 tests), and G2
  moves into its range. G1, G3 and G4 hold. G7 moves both ways. The owner decides whether steps 3 and 4 stay on the
  owner's word, as the step between bursts did on 2026-11-13: they are the two steps that change the hand and not
  the knowledge.

## 7. Not measured

- No run on the GoldSrc host (not built), and no demo arena with fatalbot in it.
- No gate measures a trade: the traded share of the deaths and its delay (G8 of the roadmap) have no tool yet.
- No run of step 2, 3, 4 or 5 alone (section 4.1).
- No measure of a person against the bots. The owner's report came from such play.
- G5 has no timing from these runs (section 3). The changes add one draw and one nearest floor to a heard step,
  one nearest floor to a call, and a price of the floors to a path search while a death is under 10 s old.
