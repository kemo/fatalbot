# 2026-12-23. The repairs after the review of Codex

Codex read PRs 7 to 10 and named 17 faults, then it read the repairs six times. The branch `fix/codex-review-2026-12-23` holds the
repairs on top of `9f0ef47`, the build that is live. This document has the measures of the group, not of each commit: most of the
faults are rare, and one of them alone does not move a gate. The repairs of the brain have tests.

## The commands

- **Reference bots**: `node tools/arena.js --a fatal --b ref --maps <map> --rounds 8 --seeds <1 to 16> --sides both --aim`.
- **Recorded teams**: `node tools/demo-arena.js --map <map> --sides <side> --seed <1 to 4> --count 4 --rounds 12`.
- **Self play**: `node tools/arena.js --a fatal --b fatal --maps <map> --rounds 12 --seeds <1 to 8>`.
- **Retakes**: 4 Ts against 5 CTs by the rules of the server (`src/shared/game/retake.js` of csbih-player), 24 rounds for each map and
  seed. The script is not in the repository.

The maps are de_dust2, de_inferno, de_nuke and de_train. An error is the standard error of the paired difference by map and seed.

## The gates

| | `9f0ef47` | Repaired | Difference (error) |
| --- | ---: | ---: | ---: |
| Recorded teams, 1,482 rounds (`10e6de7`) | 61.3% | 63.4% | 2.2 (1.3) |
| As the Ts there | 60.7% | 64.9% | 4.2 (1.9) |
| As the CTs there | 61.8% | 61.9% | 0.2 (1.6) |
| Reference bots, 1,024 rounds (`10e6de7`) | 65.1% | 61.6% | -3.5 (2.8) |
| As the Ts there | 70.7% | 65.4% | -5.3 (4.1) |
| As the CTs there | 59.6% | 57.8% | -1.8 (3.8) |
| G2, the Ts in self play, 384 rounds (`0eaa639`) | 53.9% | 47.9% | |

The two arenas point in opposite directions, and no difference is sure. G2 moves from its upper limit (54%) to the middle.

## Which repairs cost rounds against the reference bots

| Build | Rounds won | Difference from `9f0ef47` (error) | Throws of a T side in a match |
| --- | ---: | ---: | ---: |
| `9f0ef47` | 65.1% | | 17.8 |
| `2b12ce3`, the first four repairs of the retake and the senses | 64.4% | -0.8 (1.6) | 17.8 |
| `99e326e`, with the first four repairs of the throws | 61.7% | -3.4 (2.2) | 16.2 |
| `0eaa639`, with the rest | 61.4% | -3.7 (2.9) | 15.4 |

If the loss is real, it comes from the repairs of the throws: no HE beside its thrower, no draw in danger or while the gun loads. They stay:
they repair faults, and the build with them does not lose against the recorded teams.

## Retakes

New seeds (17 to 32), 1,536 rounds each, `599ae6d` against `9f0ef47`:

| Ts | CTs | The CTs win | Difference (error) |
| --- | --- | ---: | ---: |
| `9f0ef47` | `9f0ef47` | 58.6% | |
| `9f0ef47` | `599ae6d` | 60.9% | 2.3 (1.6) |
| `599ae6d` | `9f0ef47` | 60.5% | 2.0 (1.4) |

On de_inferno the CTs win 50.5% before and 52.3% after. A first run with the seeds 1 to 16 and four repairs gave a loss there (49.2% to 42.7%); it did
not come back.

## The end of a defuse with all Ts dead

The owner's rule of 2026-12-23: the other CTs are free, and they run from a bomb that can go off. The first forms of it gave defuses up
that a CT could end. Two searches with random places in the sites of the four maps, with and without a kit:

- One CT with 0.08 s more than it needs (`b51d64b`): no defuse given up in 4,260 cases. The form of `599ae6d` gave up 23 of 144.
- Two CTs with little time (0.1 s to 5.1 s more than the CT with the kit needs, or the bare one with no kit), the last rule against
  `9f0ef47`, 812 cases for each row:

| Kits | Defused before | Defused now | Won | Lost |
| --- | ---: | ---: | ---: | ---: |
| One of the two | 75% | 96% | 169 | 1 |
| Both | 98% | 98% | 4 | 0 |
| None | 99% | 99% | 2 | 0 |

Not repaired: two CTs that push against each other at the ledge of site A (de_dust2), where neither gets to the bomb in time.

## The money of the CTs in the call of a rush

The Ts guess it from the rounds that the CTs won and lost (`rush.js`). In three matches of bots: in the 11 rounds that the Ts call poor, at most three CTs can
buy a rifle in 82%; in the 45 other rounds in 36%.

## Open

- A lone CT starts its defuse more than 5 s late in 3% of the runs on de_dust2, 7% on de_train, 2% on de_nuke and under 1% on de_inferno: it
  stops at a ledge or takes a wrong step on the way. `9f0ef47` has the same share on de_dust2 and de_inferno.
- A bomb on a crate with no way in the graph is not defused.
- A CT that saves walks between a few places until the bomb goes off. The owner saw it in match 5 of de_dust2 (second 250 to 285). First
  measure how the recorded players save.
- With three or four frames of delay of a server an HE takes 5 health from its thrower in one of about 40 throws.
