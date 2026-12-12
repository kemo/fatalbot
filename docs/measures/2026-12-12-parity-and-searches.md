# 2026-12-12: the second punch, the parity batch of the core, the searches of a tick, and a person with the bomb

Branch `parity-2026-12-12`, base `c6a6871`. The audit of csbih-player of the same day
(`docs/audits/2026-12-12-game-parity-and-play.md` there) found the faults. csbih-player is a frozen tree of the commit
that each run names.

| Commit | What | Effect on play |
|--------|------|----------------|
| `b79e0c8` | The bullet takes the punch two times (WP9): the hand takes one punch more back | none wanted |
| `e281a14` | The contract takes the roll of the punch (MV10) | none |
| `551d4f2` | The price of each edge is worked out once | none: 1600 ways are the same |
| `65c2e6d` | The bots of one tick share two searches | a way can come some ticks later |
| `0a16bee`, `e5e6447`, `7407c28` | The Ts go with a person who carries the bomb | only with a person |
| `e923e9b` | The bot goes the whole way to a dropped bomb, and leaves one that it cannot reach | see section 4 |

## 1. The arena

```sh
CSBIH_PLAYER=<tree> node tools/arena.js --a fatal --b ref --maps de_dust2,de_inferno,de_nuke,de_train --rounds 12 \
  --seeds <1 to 32> --sides both --aim --json <file>
node tools/compare.js before/*.json -- after/*.json
```

32 seeds, 256 matches, 3,072 rounds a run. The error is of the difference seed by seed.

| Run | fatalbot | csbih-player | G1, fatal wins | against the run before | G2, Ts win | G3 stuck | G4, plants as the Ts |
|-----|----------|--------------|----------------|------------------------|------------|----------|----------------------|
| base | `c6a6871` | `f0a291c` | 72.3% (error 1.1) | | 55.8% | 0.34% | 76.4% |
| the second punch | `b79e0c8` | `ce20929` | 74.7% (0.9) | +2.4, error 1.3 | 53.1% | 0.40% | 75.5% |
| the parity batch | `e281a14` | `ae046dd` | 73.6% (1.0) | -1.1, error 1.4 | 53.8% | 0.35% | 77.6% |
| the searches of a tick | `e5e6447` | `ae046dd` | 72.6% (1.1) | -0.9, error 1.4 | 56.0% | 0.36% | 76.9% |
| the way to the bomb | `e923e9b` | `ae046dd` | 72.3% (1.1) | -0.3, error 0.2 | 55.7% | 0.35% | 76.8% |

The aim of fatalbot (G7), p50 over about 12,000 kills a run: the target of the second punch was that no gate moves.

| Run | Error at the first sight | Sight to the first shot | Error at the first shot |
|-----|--------------------------|-------------------------|-------------------------|
| base | 8.4 deg | 0.35 s | 2.3 deg |
| the second punch | 8.4 deg | 0.35 s | 2.2 deg |
| the parity batch | 8.4 deg | 0.35 s | 2.3 deg |
| the searches of a tick | 8.2 deg | 0.35 s | 2.2 deg |
| the way to the bomb | 8.2 deg | 0.35 s | 2.2 deg |

- The reference bot (`bot.js`) takes the second punch back by the same rule, so G1 compares like with like. Its share
  of headshots goes from 37.7% to 35.0%, that of fatalbot from 41.6% to 39.7%: a spray that nobody holds climbs twice
  as far, so both hit less with their later shots.
- The profiles stay. `recoilControl` comes from the views of demos, and such a view holds one punch. Players pull down
  0.58 of a punch in HLTV demos (8,674 sprays) and 0.32 in POV demos (4,870).
- No step moves G1 or G2 by two errors, and the last run equals the base: G1 +0.0 (error 1.5), G2 -0.1 (error 1.5).
- By map, base against the last run: de_dust2 +4.9 (error 2.4), de_inferno -5.5 (2.9), de_nuke +0.4 (2.7), de_train +0.3
  (3.0). Two of four maps near two errors, one up and one down: to look at again with the next change of the bots.
- Not measured: the real server. Its game adds the second punch too, and the bots there took none of it back before.

## 2. The cost of a tick

Six rounds of fatal against fatal, seed 1, three runs; the least time of each command is its cost. The part of the
brain in one tick (the frame and ten commands), in ms. The script is `slow-arena.mjs` in
`.cache/agent-scripts/parity-2026-12-12/` of csbih-player, outside git.

| Map | p99.9, before > after | the worst | ticks over 5 ms | the worst command |
|-----|-----------------------|-----------|-----------------|-------------------|
| de_dust2 | 2.16 > 1.31 | 9.70 > 3.57 | 18 > 0 | 2.21 > 2.52 |
| de_train | 2.13 > 1.26 | 8.14 > 4.10 | 19 > 0 | 2.02 > 1.27 |
| de_inferno | 2.40 > 2.19 | 6.73 > 4.44 | 9 > 0 | 1.91 > 2.58 |
| de_nuke | 4.88 > 1.89 | 15.36 > 4.62 | 53 > 0 | 2.90 > 2.02 |

One search costs 0.25 to 0.61 ms on the four maps, 0.48 to 1.26 before (`paths.mjs`, 400 pairs of floors a map). The
matches differ after the change, so the two columns do not hold the same commands.

## 3. A person with the bomb

Free play as the page and a room have it: nine bots, a person on the side of the Ts who has the bomb. From second 3 the
person walks at 250 units a second to the site that the plan does not have, and does not fire. 40 rounds a map.

```sh
REPO=<csbih-player> node person.mjs <map> 40 walk
```

| Map | Plants, before > after | Rounds for the Ts |
|-----|------------------------|-------------------|
| de_dust2 | 0 > 6 | 8 > 7 |
| de_inferno | 4 > 13 | 3 > 10 |
| de_nuke | 3 > 11 | 2 > 2 |

- **A script without bodies.** The audit said that the first kill of such a round comes at 44 s. Its script made a
  world without `bodyOf`, so no gun hit anybody. With the bodies of the models the first kill comes at 17 s at the
  median, 31 s at p90, with no change of the brain.
- **Tried and taken out (`0a16bee` > `e5e6447`): a second of the plan of 30 at most with a person on the side.** With
  a person who stands still the Ts won 47 of 240 rounds before and 50 after (three maps, the bomb on the person or on
  a bot). It brought nothing that the noise does not.

## 4. A dropped bomb past the last floor of the graph

The parity batch throws the bomb from the hand of its carrier (RL2). It lay at the feet before, so on a floor of the
graph. The stand spells of the arena showed the fault: a T with the goal "fetch" that stands to the end of the round.

| Run | Spells with the goal "fetch" over 12 s | the longest |
|-----|-----------------------------------------|-------------|
| base | 0 | 10.3 s |
| the parity batch | 2 | 60.0 s |
| the searches | 4 | 80.3 s |
| the way to the bomb | 0 | 10.7 s |

- **Behind a step (de_dust2).** At the last floor of its way a bot that comes no nearer for 0.5 s is there. It tries
  again only with a level line free to the point, and a step of 16 units blocks that line for good. For the bomb, which
  is taken by touch, that rule does not hold now.
- **Under a wagon (de_train).** No player comes there: in the demos 44 of 3,864 bombs of de_train rest out of the reach
  of a standing player, and players took 5 of them. After 8 s of tries near it and out of a fight the team goes on.
- **The throw is right.** 16,948 drops of HLTV demos on the four maps, thrown again by the core from the carrier's place
  and view: the bomb rests 11 to 13 units from the real place at the median.

## 5. A check on fresh seeds

With the search budget de_inferno fell from 79.9% to 73.3% (error 2.9), one of twelve steps of a map in this record. On
the seeds 33 to 64 (768 rounds a run) the same step went from 80.5% to 81.8% (error 1.7): that fall was chance. The base
did not play the fresh seeds.
