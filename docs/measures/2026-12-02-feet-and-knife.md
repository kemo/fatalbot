# 2026-12-02: the feet of a fight, the dodge, the reload, the knife and the sniper rifle

The owner played against the bots and reported: "they don't strafe or jump / duck when trying to avoid being
killed or while they're reloading, they don't take the knife out when rushing somewhere but rather walk around with
an AWP in their hands".

The runs of this record were made on 2026-12-02 and 2026-12-03, on one machine, with `CSBIH_PLAYER` at a checkout
of csbih-player `efa50be`.

## 1. The causes, as the code had them at `f1e2b6a`

| Fault | Where | Cause |
|-------|-------|-------|
| No step in most fights | `fight.js startFight`, `moves.js fightStep` | One draw for a fight (`moveInFight`, 0.25) chose a fight on the move. The profile field is the part of the SHOTS that left on the move, so it says nothing of the steps between two bursts. A fight from a stand had a step of 24 units in the rest of an automatic gun only. |
| No duck or jump as a dodge | `fight.js` | The duck was a draw for a whole fight (`duckInFight`). No rule made a bot jump in a fight. |
| A stand through a reload | `fight.js` | The reload of an empty clip came after the feet of the fight, and a fight from a stand stood. Out of the enemy's sight the reload rule was not reached, and the walk of the task took the bot on. |
| A stand under the fire of a shooter that the bot does not see | `tactics.js contactTask` | The hit gives a contact at a guessed 600 units (`senses.js HIT_GUESS`). That is under `THREAT_NEAR` (700), so a bot that waits took it for an enemy about to come and kept its floor for 2 s. |
| The knife out 5% of the time | `walk.js walkTo`, `brain.js command` | `knifeRun` is the part of the RUN TIME with the knife out. The bot read it as a chance for each point of a run, needed 1,200 units to go, and lost the knife for 8 s at each enemy sound in earshot, a shot 2,000 units away too. |
| An AWP in the hand on a run | `weapons.js` | The speed of each gun was known (the AWP runs at 210). No rule read it for the hand. |

The arena gives no bot a sniper rifle (`buy.js` buys none). So only a demo match, where a bot takes the guns of
its player, shows the last fault.

## 2. The measure

Roadmap C3 said that no gate measures the feet in a fight. `hosts/csbih/arena.js gauge` now counts these, for each
kind of bots and for a recording, and `tools/arena.js` and `tools/demo-arena.js` print them in a line "G9 body"
(commit `4aff5ba`, no change of a match):

- A fight is the 2.5 s after an own shot of a gun. A recording has no hit taken, so the shots alone must tell.
- **Fights with side steps**: the fights with 0.2 s or more of a step across the view (over 60 units a second).
- **Rests with a step**: the rests of 0.25 to 2 s between two own shots, with 0.08 s or more of such a step.
- **Side steps**: the part of the fight time on the floor with such a step.
- **Jumps a minute of fight time**: the jumps that start in a fight (a lift of more than 27 units).
- **Ducked**: the part of the fight time, and of all the live time, with the full duck.
- **A reload in a fight**: the mean speed of the feet in it, and the part of it over 60 units a second. Bots only: a
  recording has no reload.
- **A hit at a stand out of a fight**: the way of the feet in the second after it. Bots only: a recording has no hit.
- **The knife out**: the part of the live time (no knife round), and the deaths with it out.
- **A run with the sniper rifle in the hand**: of the time over 150 units a second out of a fight of a player that
  carries a sniper rifle, the part with that rifle in the hand.

`test/style.test.js` holds the counts against a body of the game with a script of keys.

`tools/players.js` prints the aim of the players only. So the players' numbers of the feet come from the same
gauge over their recordings, `tools/demo-arena.js --sides none`. That gives one number for a heap of rounds, not
the spread of the players (p10 to p90). The spread below is the spread of four maps.

## 3. The players

`node tools/demo-arena.js --map <map> --count 4 --rounds 99 --sides none --seed 1` (four HLTV demos of each map,
every round, nobody replaced):

| Measure | de_dust2 | de_inferno | de_nuke | de_train |
|---------|----------|------------|---------|----------|
| Rounds | 141 | 116 | 140 | 105 |
| Fights with side steps | 83.4% of 2,223 | 83.3% of 2,086 | 81.2% of 2,410 | 78.3% of 1,290 |
| Rests with a step | 67.7% | 54.1% | 56.3% | 48.7% |
| Side steps, part of the fight time | 43.9% | 40.4% | 37.4% | 37.8% |
| Jumps a minute of fight time | 3.40 | 2.89 | 3.20 | 3.53 |
| Ducked, part of the fight time | 8.0% | 11.8% | 18.6% | 19.0% |
| Ducked, part of all the live time | 7.6% | 10.2% | 12.2% | 15.5% |
| Seconds of side steps for each change of side | 0.89 | 0.85 | 0.91 | 0.79 |
| Jumps a minute, all | 3.4 | 2.8 | 2.5 | 2.8 |
| Rifle shots on the run (over 140 units a second) | 12.3% | 10.9% | 8.2% | 7.7% |
| The knife out, part of the live time | 17.9% | 17.1% | 20.6% | 18.0% |
| Deaths with the knife out | 4.2% of 889 | 2.8% of 777 | 4.2% of 928 | 3.2% of 653 |
| A run with the sniper rifle in the hand | 56.5% of 2,095 s | 38.9% of 1,759 s | 40.2% of 305 s | 36.5% of 1,695 s |

- The players step to a side in four fights of five, and in about four tenths of the fight time.
- They jump about three times in a minute of fight time. A fight is 10% to 15% of their live time, so that is 0.3 to
  0.5 jumps a minute of play. The "once a minute" of the records of 2026-11-11 came from the old count of a jump.
- A player with a sniper rifle has it in the hand in 36% to 57% of its runs out of a fight.

`knifeRun` over the 5,824 profiles of csbih-player (`out/profiles`, read on 2026-12-03, no player named): p10 0.18,
p50 0.32, p90 0.43. The default of the brain is now that middle. `moveInFight` has p10 0.17, p50 0.25, p90 0.35.

## 4. The changes

| Commit | Change |
|--------|--------|
| `4aff5ba` | The gauge of section 2. |
| `a503766` | Step 1. A bot steps to a side while its gun waits: the rest between two bursts, the bolt, the pump, the draw, a reload, a wide turn. It stops in time for the next shot. A pistol far away fires rows of 2 to 4 taps. After its last shot a bot steps out of the line. |
| `e83095d` | Step 2. A hit, or the shots of the enemy in sight: a short duck, or a jump away while the gun cannot fire. A jump on the step out of the line, for a bot under fire. |
| `6e02148` | Step 3. The feet of a reload in a fight: to the nearest cover that one straight walk reaches, else to a side and back. |
| `21d6110` | Step 4. The hit of a shooter that the bot does not see: off the line of the shot for 0.5 to 0.9 s. `tactics.js` does not set `steady` for that hit. |
| `91db451` | Step 5. `knifeRun` as the part of the run time. The gun back before the point, at a sign of an enemy near, and on the enemy's half of the map (a first rule: see `1114663`). The default `knifeRun` is 0.32 (it was 0.2). |
| `0922a72` | Step 6. A bot with a sniper rifle runs with the knife, or with the pistol where an enemy may be near. |
| `495bd03` | After the first measure: the step lasts the whole wait within 400 units, a longer step out, fewer jumps on it, more ducks on a hit. |
| `797d367` | After the second measure: still fewer jumps (on the step out, and in the reflex of an unseen hit), still more ducks on a hit. Not measured alone. |
| `1114663` | The knife only in the bot's own part of the map: where the run from the enemy's spawn is longer than the run from its own by 600 units and two draws of the gun. The final commit of the measures. |
| `26b91cc` | A fault found after the measures: the count of the run time took the sum of the speeds along the two axes for the speed, and the range of a team call was a square. Both use the length now. |

The behaviour is in spec 03, sections 3 and 4.

## 5. The bots before and after

Each run from `git archive` of its commit. One process for two seeds, four at a time:

```sh
for seeds in 1,2 3,4 5,6 7,8; do
  node tools/arena.js --a fatal --b ref --maps de_dust2,de_inferno,de_nuke,de_train --rounds 12 --seeds $seeds --sides both --json g-ref-$seeds.json &
done   # G1 and the feet: 768 rounds
for seeds in 1,2 3,4 5,6 7,8; do
  node tools/arena.js --a fatal --b fatal --maps de_dust2,de_inferno,de_nuke,de_train --rounds 12 --seeds $seeds --sides both --json g-fatal-$seeds.json &
done   # G2: 384 rounds
```

The numbers are the sums over the four files of a run (`arena.js summarize` over their matches).

| Measure | Base `4aff5ba` | Steps 1 to 4 `21d6110` | Steps 1 to 6 `0922a72` | `495bd03` | Final `1114663` | The players, four maps |
|---------|------|------|------|------|------|------|
| G1, 768 rounds | 71.6% | 75.3% | 69.3% | 70.6% | 71.0% |  |
| G1 by seed, 96 rounds each | 70.8 71.9 69.8 71.9 70.8 75.0 71.9 70.8 | 78.1 77.1 77.1 71.9 77.1 72.9 72.9 75.0 | 70.8 63.5 72.9 62.5 66.7 72.9 70.8 74.0 | 69.8 79.2 74.0 66.7 72.9 75.0 58.3 68.8 | 80.2 72.9 66.7 77.1 60.4 71.9 62.5 76.0 |  |
| G1 by map | dust2 55.7, inferno 85.4, nuke 73.4, train 71.9 | dust2 71.9, inferno 79.2, nuke 79.2, train 70.8 | dust2 63.5, inferno 75.0, nuke 69.3, train 69.3 | dust2 66.1, inferno 81.3, nuke 66.1, train 68.8 | dust2 69.3, inferno 71.9, nuke 72.4, train 70.3 |  |
| G2, the Ts' rounds, fatal against fatal (384 rounds) | 55.2% | 53.9% | 52.1% | 53.4% | 55.2% |  |
| Plants, fatal against fatal | 60.7% | 58.3% | 58.6% | 60.2% | 58.9% |  |
| G3 wall, stuck | 0.5% 1.0% | 0.4% 1.1% | 0.5% 0.9% | 0.4% 0.9% | 0.6% 0.9% |  |
| Kills with a shot to the head | 44.2% | 42.9% | 42.2% | 43.1% | 43.6% |  |
| Fights with side steps | 47.9% | 62.4% | 63.3% | 63.1% | 63.4% | 78.3% to 83.4% |
| Rests with a step | 45.1% | 54.2% | 54.1% | 52.5% | 52.2% | 48.7% to 67.7% |
| Side steps, part of the fight time | 20.2% | 28.7% | 28.9% | 30.9% | 31.4% | 37.4% to 43.9% |
| Jumps a minute of fight time | 1.34 | 4.22 | 4.32 | 4.19 | 3.13 | 2.89 to 3.53 |
| Ducked, part of the fight time | 4.7% | 5.1% | 4.8% | 5.9% | 6.6% | 8.0% to 19.0% |
| Ducked, part of all the live time | 1.5% | 1.5% | 1.4% | 1.4% | 1.6% | 7.6% to 15.5% |
| Seconds of side steps for each change of side | 0.94 | 0.89 | 0.84 | 0.87 | 0.91 | 0.79 to 0.91 |
| Jumps a minute, all | 2.7 | 3.0 | 3.1 | 3.0 | 2.9 | 2.5 to 3.4 |
| Rifle shots on the run | 5.8% | 5.7% | 6.2% | 6.1% | 6.1% | 7.7% to 12.3% |
| A reload in a fight: units a second; part over 60 | 66; 36.4% | 88; 49.9% | 91; 51.4% | 90; 50.8% | 96; 54.4% |  |
| A hit at a stand out of a fight: units in the second after | 53 (312 hits) | 74 (324 hits) | 70 (332 hits) | 69 (335 hits) | 78 (349 hits) |  |
| The knife out, part of the live time | 5.7% | 5.4% | 22.0% | 21.7% | 21.1% | 17.1% to 20.6% |
| Deaths with the knife out | 0.0% of 2080 | 0.1% of 1941 | 0.0% of 2064 | 0.0% of 2144 | 0.0% of 2097 | 2.8% to 4.2% |

The same measures of the body when fatalbot plays fatalbot (384 rounds):

| Measure, fatal against fatal | Base | Steps 1 to 4 | Steps 1 to 6 | `495bd03` | Final |
|---------|------|------|------|------|------|
| Fights with side steps | 46.5% | 60.7% | 61.5% | 60.9% | 61.5% |
| Rests with a step | 49.3% | 55.9% | 56.2% | 53.8% | 51.8% |
| Side steps, part of the fight time | 20.6% | 28.6% | 29.4% | 31.2% | 30.5% |
| Jumps a minute of fight time | 1.51 | 4.55 | 4.37 | 4.57 | 3.48 |
| Ducked, part of the fight time | 5.0% | 6.0% | 6.1% | 6.9% | 7.3% |
| A reload in a fight: units a second; part over 60 | 63; 35.1% | 92; 52.0% | 99; 55.7% | 97; 54.7% | 89; 51.1% |
| A hit at a stand out of a fight: units in the second after | 72 (266 hits) | 65 (264 hits) | 76 (217 hits) | 63 (232 hits) | 64 (244 hits) |
| The knife out, part of the live time | 5.0% | 4.7% | 20.1% | 20.0% | 19.3% |

- **G1 by seed**, the final commit against the base: 0.7 points lower in the mean, with an error of 2.5 points over
  the 8 seeds, and lower in 4 of the 8.
- **G5** was not read alone on the processor in these runs: up to six processes ran at the same time, so the
  milliseconds of two runs do not compare. Side by side at the same time (`--a fatal --b fatal --maps
  de_dust2,de_nuke --rounds 6 --seeds 1`): the base 0.140 ms for ten bots a tick (p99 of one command 0.103 ms, the
  longest 10.0 ms), the final commit 0.113 ms (0.064 ms, 8.5 ms).
- The final column was run at the tree of `20f78d2`. The commit `1114663` differs from it in one comment of
  `walk.js`.

### 5.1 G1 over 16 seeds, the control with no knife, and the last commit

The same command against the reference bots with the seeds 9 to 16 (`--seeds 9,10`, `11,12`, `13,14`, `15,16`).
The control is the tree of the final commit with one edit, `DEFAULT_PROFILE.knifeRun` 0 in `brain.js`: that bot
never takes the knife for a run. The last commit `26b91cc` came after the measures of section 5 (a fault of the
count of the run time, section 4), so it has its own runs here.

| Run | G1, seeds 1 to 8 (768 rounds) | G1, seeds 9 to 16 (768 rounds) | G1, 16 seeds (1,536 rounds) | By seed against the base: mean, error, seeds lower | The knife out |
|-----|------|------|------|------|------|
| Base `4aff5ba` | 71.6% | 70.1% | 70.8% | | 5.6% |
| Final `1114663` | 71.0% | 70.1% | 70.5% | -0.3, 1.6, 8 of 16 | 21.1% |
| The control: final with `knifeRun` 0 | 72.0% | 70.4% | 71.2% | +0.4, 1.1, 4 of 16 | 7.2% |
| The last commit `26b91cc` | 75.3% | 70.1% | 72.7% | +1.8, 1.1, 5 of 16 | 19.2% |

The final commit against the control, by seed over the 16 seeds: 0.7 points lower, with an error of 1.4, and lower
in 8 seeds. The knife of the control (7.2%) is the knife of the free time and of a bot with no round left.

The body over the 16 seeds (1,536 rounds each, against the reference bots):

| Measure | Base `4aff5ba` | Final `1114663` | The last commit `26b91cc` | The players, four maps |
|---------|------|------|------|------|
| G1 by map: de_dust2, de_inferno, de_nuke, de_train | 60.7 81.8 70.3 70.6 | 64.3 73.7 74.0 70.1 | 65.6 78.6 70.8 75.5 | |
| Rounds won as the Ts, as the CTs | 74.9% 66.8% | 73.0% 68.0% | 75.9% 69.4% | |
| G3 wall, stuck | 0.5% 0.9% | 0.6% 0.9% | 0.6% 1.0% | |
| Kills with a shot to the head | 44.3% | 43.0% | 42.3% | |
| Fights with side steps | 47.9% | 63.2% | 64.3% | 78.3% to 83.4% |
| Rests with a step | 45.0% | 51.8% | 51.7% | 48.7% to 67.7% |
| Side steps, part of the fight time | 20.2% | 31.1% | 31.5% | 37.4% to 43.9% |
| Jumps a minute of fight time | 1.40 | 3.17 | 3.23 | 2.89 to 3.53 |
| Ducked, part of the fight time | 4.8% | 6.8% | 6.6% | 8.0% to 19.0% |
| Ducked, part of all the live time | 1.4% | 1.7% | 1.6% | 7.6% to 15.5% |
| Seconds of side steps for each change of side | 0.94 | 0.89 | 0.90 | 0.79 to 0.91 |
| Jumps a minute, all | 2.7 | 2.9 | 2.9 | 2.5 to 3.4 |
| Rifle shots on the run | 6.0% | 6.0% | 5.7% | 7.7% to 12.3% |
| A reload in a fight: units a second; part over 60 | 62; 34.4% | 94; 53.7% | 93; 52.4% | no number |
| A hit at a stand out of a fight: units in the second after | 57 (613 hits) | 78 (650 hits) | 74 (644 hits) | no number |
| The knife out, part of the live time | 5.6% | 21.1% | 19.2% | 17.1% to 20.6% |
| Deaths with the knife out | 0.0% of 4,151 | 0.0% of 4,180 | 0.1% of 4,022 | 2.8% to 4.2% |

G2 and the demo arena were not run for the last commit.

## 6. The sniper rifle

The rule of step 6 has two measures.

**Unit tests on frames made by hand** (`test/feet.test.js`, no game behind them): a bot with an AWP takes the knife
on a calm run from its spawn, whatever its profile; out of its own part of the map it takes the pistol, and with
no pistol it keeps the rifle; 350 units before its point the rifle is back; with the pistol in the hand it fights
an enemy at 300 units with the pistol, and at 1,000 units it takes the rifle.

**The demo arena.** fatalbot takes the place of one side of a recorded round, with the guns and the motor profile
of each player. Four HLTV demos of each map, 12 rounds of each, both sides (384 rounds), before and after:

```sh
node tools/demo-arena.js --map <map> --count 4 --rounds 12 --sides both --seed 1   # de_dust2, de_inferno, de_nuke, de_train
```

| Measure, fatalbot in the place of the players | Base `4aff5ba` | Final `1114663` | The players, four maps (section 3) |
|---------|------|------|------|
| A run with the sniper rifle in the hand | 90.0% of 2,415 s | 24.2% of 2,179 s | 36.5% to 56.5% |
| By map: de_dust2, de_inferno, de_nuke, de_train | 87.4% 94.0% 91.6% 88.7% | 24.9% 20.9% 25.6% 26.7% | 56.5% 38.9% 40.2% 36.5% |
| The knife out, part of the live time | 4.7% | 24.2% | 17.1% to 20.6% |
| Deaths with the knife out | 0.2% of 1,058 | 0.5% of 1,064 | 2.8% to 4.2% |
| Fights with side steps | 50.6% | 68.1% | 78.3% to 83.4% |
| Rests with a step | 51.6% | 53.2% | 48.7% to 67.7% |
| Side steps, part of the fight time | 19.7% | 32.0% | 37.4% to 43.9% |
| Jumps a minute of fight time | 1.31 | 2.66 | 2.89 to 3.53 |
| Ducked, part of the fight time; of all the live time | 5.9%; 1.3% | 8.4%; 1.6% | 8.0% to 19.0%; 7.6% to 15.5% |
| A reload in a fight: units a second; part over 60 | 44; 25.4% | 94; 53.3% | no number |
| Rounds that fatalbot won as the Ts (the players in those places won 109 of 192) | 130 | 136 | |
| Rounds that fatalbot won as the CTs (the players in those places won 83 of 192) | 125 | 114 | |

- Before, a bot with a sniper rifle had it in the hand in nine tenths of its runs. Now it has it in a quarter of
  them. That is under the players' share: a player runs with the rifle in the hand more often than the rule
  allows a bot.
- The rounds won are 255 before and 250 after, of 384. The demo arena has no measure of its noise yet; the Ts
  won 6 more and the CTs 11 fewer.

## 7. What the numbers mean

**The feet in a fight moved toward the players.** Three numbers are inside the players' numbers of the four maps:
the rests with a step (45.1% to 52.2%; the players 48.7% to 67.7%), the jumps a minute of fight time (1.34 to 3.13;
2.89 to 3.53) and the seconds of side steps for each change of side (0.94 to 0.91; 0.79 to 0.91). Three are nearer
and still outside: the fights with side steps (47.9% to 63.4%; 78.3% to 83.4%), the part of the fight time with
a side step (20.2% to 31.4%; 37.4% to 43.9%) and the part of the fight time ducked (4.7% to 6.6%; 8.0% to 19.0%).

Why not further: a bot stands for each shot past 400 units, as before, and its rests are short (0.15 to 0.3 s
within 700 units). More steps need longer rests, or more shots on the move. Both are changes of the hand, and the
profiles say that the middle player fires three shots of four from a stand (`moveInFight` 0.25). The players
also fire more of their rifle shots on the run than the bots (7.7% to 12.3% against 6.1%).

**A reload in a fight.** The feet go 96 units a second in it (66 before), and they are on the move in 54% of it
(36% before). In cover a bot stands, so the number is not higher.

**The hit of a shooter that the bot does not see.** The gauge cannot tell a shooter that a bot sees from one that
it does not: it reads the world, not the bot. Its number (a hit at a stand out of a fight) went from 53 to 78 units
against the reference bots, and from 72 to 64 units when fatalbot plays fatalbot. So the arena does not show this
change. The tests of `test/feet.test.js` hold it: the feet go across the line of the shot from the tick of the
hit on, and a bot that waits takes a step in the second after the reflex (none did before).

**The knife.** It was out 5.7% of the live time, and the players have 17.1% to 20.6%. In the final commit it is
out 21.1%, and 19.2% in the last commit, whose count of the run time is right. In a check of 96 rounds, nine
tenths of that time lay in the first 15 s of a round. A bot dies with the knife out in 0.0% to 0.1% of its deaths
(the players 2.8% to 4.2%). With the players' own profiles in the demo arena the bots of the final commit have
24.2%: over the players. The knife stays out for a whole run once it is out, and the count of the profile holds
only the run time.

**G1 is not lower.** Over 16 seeds (section 5.1) the last commit wins 72.7% of 1,536 rounds and the base 70.8%:
1.8 points higher by seed, with an error of 1.1, and lower in 5 seeds of 16. The final commit of section 5, which
differs from it only in the count of the run time, wins 70.5%: 0.3 points lower than the base, with an error of
1.6. So the two ends of one behaviour lie 2.2 points apart, and neither is a clear change of G1.

**The noise is larger than the error by seed tells.** On the seeds 1 to 8 the states of this branch won 75.3%,
69.3%, 70.6%, 71.0%, 72.0% (the control) and 75.3% (the last commit), and the base 71.6%. The last commit and the
final commit have the same rules, and they are 4.3 points apart on these seeds and equal (70.1%) on the seeds 9 to
16. A small change of the code plays other rounds from the same seeds. So no step of this branch shows a gain or
a loss of G1 that these runs can hold: not the 3.6 points over the base after the steps 1 to 4, and not the 6
points under that after the steps 5 and 6.

**What the knife costs.** The arena has no sniper rifle, so of the steps 5 and 6 these runs see the knife only.
With `knifeRun` 0 the final commit wins 71.2% of the 16 seeds, and with the knife 70.5%: 0.7 points lower by seed,
with an error of 1.4. That is inside the noise. A check of two maps (96 rounds, de_dust2 and de_nuke, seeds 1 and
2) found 4 deaths within 2 s after the knife went away, of about 260, with the first rule of the knife and with
the stricter one: the bots are not shot at the draw.

**G2** is 55.2% before and after (the target is 39% to 54%; the final commit). **G3** did not move. **G5** is no
higher.

## 8. Not measured, and open

- **The players' spread.** The players' numbers are the heap of four demos of a map. The spread of the players
  themselves (p10 to p90) needs these counts in `profile.js feetOf` of csbih-player, for each player.
- **No number of the players** for the feet in a reload and for the hit of a shooter that the player does not
  see: a recording has no reload and no hit taken.
- **The commits between the base and the final one have 8 seeds each.** The record of 2026-11-13 says that a
  difference under 5 points needs 16 seeds or more for each side. Only the base, the final commit, the control
  with no knife and the last commit have 16. The last commit has no run of G2 and none in the demo arena.
- **Shot at.** A bot reads "shot at" from the sound of a shot of the enemy in its sight. A bullet that passes it
  from an enemy that it does not see gives no sign: the frame has no such event. That needs a field of the frame
  (spec 02) and a rule in `senses.js`.
- **In cover a bot stands** for the rest of its reload. With no cover it is on the move for the whole reload.
- **The reload of a quiet moment** still starts anywhere (`brain.js`), also with an enemy heard near (roadmap E5).
- **The time ducked of all the live time** did not move (1.4% against 7.6% to 15.5% of the players). That is the
  duck at a post and on the move (roadmap E3, items 2 and 3), not the dodge of a fight.
- **The jumps of a sniper.** The players jump 8 times after 100 shots with a sniper rifle. A bot with an AWP steps
  to a side after the shot, and jumps only by the rules of section 4.
- **A bot on the route of a recorded player** (`--standins fatal-route`) has no reflex of this record, and holds
  what its player held.
- No run on the GoldSrc host (not built).
