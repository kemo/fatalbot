# 2026-12-23. What the owner saw in the spectator, measured on recorded players

The owner watched match 4 of de_dust2 (seed 4, build `6118ff3`) and named four faults. The owner also asked for an own strategy
of the AWP player and for a rush as a decision by the situation. This document has the measure of the players for each point
first, then each build with its gates.

The players: HLTV recordings of de_dust2, de_inferno, de_nuke and de_train, five against five. The bots: 12 full matches of
`tools/spectate.js` on the same maps (seeds 1, 2 and 4), read by the same code, where the text says no other thing.

## The faults

| Seconds of the match | What the owner saw | What the code did |
| --- | --- | --- |
| 297, a CT | It looks at the C4 through four walls | The goal `save` turns the view to the bomb with no test of the line |
| 511, two CTs | Both come to B in one line through the doors, both die | Each CT takes the shortest way to the bomb |
| 591, a CT | It stands open and does not hide behind the corner | The worth of a post grows with each way in that it sees |
| the whole match | The aim is locked on the head | The wander of the hand is small beside its pursuit |

The replay of 500 s to 513 s shows two more faults. At the plant the CTs ran to A for 2.5 s, although the team had rotated to B
and saw the Ts there. They ran at B with the knife in the hand until 600 units from the bomb, with three Ts alive.

At 591 s the bot had a free view of 939 to 1,065 units and a clear line to the way in that it watched. The page draws the names
of the Ts through the walls, so it looks as if the bot sees them. The fault is the open place, not the view.

## A player that holds a post

Second 12 to 60 of the round, before the plant, no enemy in a line, the CT stands within 1,000 units of a site: 9,504 samples of
the players, 835 of the bots (self play, seeds 5 and 6).

| | Players | Bots |
| --- | ---: | ---: |
| No way in has a line to the place | 46% | 3% |
| One way in | 44% | 71% |
| Two or more | 10% | 26% |
| A wall within 50 units at the side | 43% | 19% |

The measure tests one floor for each way in, so it is a sign and not the full exposure.

## A retake of two or more CTs from outside

2,429 plants, 535 with two or more CTs that came to 700 units from the bomb.

| | 25% | middle | 75% |
| --- | ---: | ---: | ---: |
| The first CT is at 700 units, after the plant (s) | 4.8 | 7.8 | 12 |
| The second one after it (s) | 1.0 | 2.8 | 5.5 |
| The angle between the two, from the bomb (degrees) | 9 | 34 | 78 |
| From the first to the second at that moment (units) | 359 | 652 | 1,038 |

The CTs won 60% of 208 rounds with more than 45 degrees between the two, and 53% of 327 with less. On de_dust2 65% of 34
and 46% of 114. The difference is 1.6 errors. The CTs won by count: 1v1 49%, 2v1 72%, 2v2 41%, 3v2 66%, 2v3 12%, 3v3 32%, 3v4 13%.

## The AWP player

| The first second after a shot of the AWP at an enemy in a line | T, players | T, bots | CT, players | CT, bots |
| --- | ---: | ---: | ---: | ---: |
| The line to the enemy is gone after 0.5 s (miss, kill) | 53%, 52% | 0%, 2% | 47%, 53% | 0%, 0% |
| The same after 1 s | 66%, 60% | 0%, 12% | 68%, 70% | 5%, 9% |
| The way from the place of the shot after 1 s (units) | 81, 93 | 43, 49 | 96, 93 | 18, 25 |
| Dead within 2 s of a miss | 26% | 50% | 21% | 43% |

So the players fire from the edge of a corner and step back behind it, after a hit and after a miss. After a shot of a rifle the
line is gone after 1 s in 23% to 26% for the players and in 8% to 17% for the bots.

| Rounds with an AWP | T, players | T, bots | CT, players | CT, bots |
| --- | ---: | ---: | ---: | ---: |
| The nearest teammate of the AWP player (units, the middle) | 442 | 226 | 767 | 483 |
| The same for a rifle player | 343 | 226 | 647 | 554 |

The order of entry is no gap: the T with the AWP is the first at the site in 10% of the rounds of the players and 9% of the bots.

## When the Ts go in, by their buy

10,985 rounds. "Go" is the second at which a third T comes within 900 units of a site; about half of the rounds have one.

| The buy of the Ts | 10% | 25% | middle | 75% |
| --- | ---: | ---: | ---: | ---: |
| The first round of a half | 16 | 22 | 31 | 48 |
| Pistols against a force buy | 16 | 18 | 23 | 32 |
| Pistols against a full buy | 16 | 17 | 21 | 32 |
| Force against a full buy | 18 | 21 | 32 | 54 |
| Full against a full buy | 18 | 25 | 42 | 64 |

- A low buy goes about 20 s sooner than a full buy.
- In a rush (go at most 6 s after the pure run) four Ts are near the site and come by one way.
- The flashbangs of a rush go off about 5 s before the go, 390 units from a way in. A low buy throws 1 to 1.5 flashbangs (pistols) or
  2 (force), and 0.3 to 0.8 smokes.
- The share of the rushes moves with the buy (6% full, 13% pistols against a full buy) and with the site (de_dust2 48% against 33%,
  de_inferno 46% against 9%). It moves little with the score or with the lost rounds in a row (4% to 13%, no order).
- This measure asks for three Ts at the site, so it cannot say how often a rush wins. The section of the build has that measure.

## The crosshair on an enemy

The last 1.2 s before a kill with a rifle, from the moment at which the crosshair is within 3 degrees, 250 to 1,500 units.

| | Still enemy, players | bots | Running enemy, players | bots |
| --- | ---: | ---: | ---: | ---: |
| The time on the head | 18% | 15% | 11% | 16% |
| On the chest and the stomach | 23% | 41% | 22% | 37% |
| Off the body | 59% | 44% | 67% | 46% |
| The spread to the side in a fight (degrees, the middle) | 0.74 | 0.45 | 0.98 | 0.74 |
| The spread of the height | 0.66 | 0.88 | 0.67 | 0.85 |
| The move of the error in 0.1 s (degrees, the middle) | 0.80 | 0.91 | 1.01 | 1.04 |

The hand of the bots is as fast as the players'. It is not locked on the head, but it stays on the body too well, and
its error to the side is too small.

## The builds

The measures of a build (all on de_dust2, de_inferno, de_nuke and de_train):

- **Recorded teams**: `node tools/demo-arena.js --map <map> --sides <side> --seed <1 to 4> --count 4 --rounds 12`.
- **Retakes**: 4 Ts against 5 CTs by the rules of the Retakes of csbih-player, 768 rounds, the Ts always the build `9c15b58`.
- **Halves with money**: 15 rounds from the pistol round on, seeds 1 to 8, 480 rounds, one build against another.

The error is the standard error of the difference or of the share.

### The faults and the retake

| Build | Recorded teams | Retakes, the CTs win |
| --- | --- | --- |
| Before (`9c15b58`) | 64.0% | 49.3% (1.8) |
| The hiding place of a save (`ebd3bdd`) | -0.1 (0.1) | |
| The step behind cover of the AWP, the ducked links (`61f2a09`) | +0.6 (0.7) | 54.6% (1.8) |
| A plant that no event told (`a779c90`) | | 57.9% (1.8) |
| Two ways to the bomb (`cc08d30`) | | 61.2% (1.8) |
| All of these and the rush (`bba94ff`) | +0.5 (1.4) against `61f2a09` | |

- The first two CTs come to the bomb from more than 45 degrees apart in 31% of the retakes; the recorded ones in 39%.
- These shares are against the Ts of fatalbot. Against the reference bots the CTs won 43% of 137 rounds with a plant before the last
  two of these builds and 36% of 146 after them (paired over all rounds of the CTs: -6.6, error 4.0). So the gain is not sure there.
- With two CTs against two Ts, more of the plants of a retake were found in time: 1 bomb of 480 exploded, before 64.

### The rush

Halves with money, the same build with the rush and with all of its chances at zero.

| | With the rush | Without |
| --- | ---: | ---: |
| The Ts win | 45% of 480 | 38% of 480 |
| de_dust2, de_inferno, de_nuke, de_train | 48%, 61%, 27%, 47% | 53%, 38%, 18%, 45% |

In a rush of a full buy the Ts won 64% of 33 rounds, in another round of a full buy 54% of 212. With pistols against rifles the
rush wins no more than another round (6% and 8%). The third T is near the site 15 to 19 s after the start, before 22 to 32 s.
In the seeds 1 to 8 no first round of a half has a rush; over 400 seeds it is 27% of them.

The score and the lost rounds in a row move the recorded shares only a little. They are inputs because the owner asked for them.

### The drift of the crosshair

| The error to the side before a kill with a rifle, 600 to 1,000 units (degrees, the middle) | Players | Before | Now |
| --- | ---: | ---: | ---: |
| 0.9 s before the kill | 1.61 | 0.98 | 1.01 |
| 0.5 s | 1.11 | 0.67 | 0.83 |
| 0.05 s | 0.52 | 0.46 | 0.60 |
| Off the body, a still enemy and a running one | 59%, 67% | 44%, 46% | 51%, 56% |

It costs 9.3 points (1.6) against recorded teams: 56.6% of 748 rounds, before 65.9%. T -11.0 (2.4), CT -7.7 (1.9). The first form
kept the drift the same while the gun fired: it cost 18.7 points (1.3), and the error at the kill was 0.75 degrees.
The reference bots that play for a recorded player have no drift, so this gate now compares a hand with a drift to one without.

### The posts at a corner: tried and taken back

Three forms of the worth of a post, each with a wall beside the post as a gain. The CTs of the form played against the same Ts.
The Ts won 49% of 480 rounds against the posts of today.

| Form | The Ts win | de_inferno (before 45%) |
| --- | ---: | ---: |
| One way in, a corner, floors behind the corner, two spots | 58% of 435 | 67% |
| The same without the floors behind the corner | 54% of 330 | 65% |
| The worth of today and the corner | 56% of 345 | 64% |

The bots stood as the players do (a wall within 50 units in 41% of the holds, players 43%; two ways in or more in 8%, players 10%),
and they lost more. The players know when to look out from behind the corner; the bots step out by a drawn time. So the look
out of a corner must come first (on a sound, a call or a second of the round), and the place after it.

### The AWP player and the smoke

- The T with the AWP waits alone: its nearest teammate is at 263 units (210 before, players 442). 8 matches each (seeds 5 and 6).
  Halves with money on three maps: the Ts won 43% of 360 rounds, 47% without it: no sure change (error 3.7).
- A long post 600 units from the posts of the teammates did not move the CT with the AWP away (648 units, 700 before) and went
  back.
- After a miss with the AWP, by the build (T, CT; the count of misses):

| | Players | Before | `9bcee47` | The T alone, the long post | `4b78f90` |
| --- | ---: | ---: | ---: | ---: | ---: |
| The line is gone after 1 s | 66%, 68% | 0%, 5% | 28%, 33% | 27%, 25% | 25%, 39% |
| Dead within 2 s | 26%, 21% | 50%, 43% | 39%, 30% | 36%, 38% | 22%, 45% |
| Misses | 323, 437 | | 83, 33 | 80, 37 | 27, 33 |

  The line breaks more often than before. The deaths of the T fell; those of the CT did not fall for sure. The step needs cover
  within reach, and the bots stand further from a corner than the players.
- In self play 7 of 183 shots through the scope had no enemy in a clear line (2 of 353 before). Each came 0.01 to 0.12 s after the last
  clear line: a late shot, not one through a wall at a remembered place.
- The smoke of a rush: 0.5 smokes in a rush (96 rushes; the players 0.3 to 0.8 with a low buy), 7.0 s before the third T is at the
  site (the players 4.9 s with a low buy, 3.0 s with a full buy), and none in another round. Halves with money: the Ts won
  46% of 480 rounds, 47% of 480 without it. The smoke gains no rounds. It stays because the owner asked for it.

## The gates of the last build

`4b78f90` against `9c15b58`, the head of the spectator branch. Each gate of an arena has the same maps and seeds for both builds.

| Gate | Command | Before | Now |
| --- | --- | ---: | ---: |
| G1, recorded teams | `tools/demo-arena.js`, as above, 1,482 rounds | 64.0% | 55.9%: -8.0 (1.5) |
| T, CT | | 65.9%, 62.1% | 57.4%, 54.5% |
| G1, reference bots | `tools/arena.js --a fatal --b ref --maps <map> --rounds 8 --seeds <1 to 8> --sides both`, 512 rounds | 71.3% | 52.7%: -18.6 (3.5) |
| T, CT | | 73.8%, 68.8% | 61.3%, 44.1% |
| G2, the Ts in self play | `tools/arena.js --a fatal --b fatal --maps <map> --rounds 12 --seeds <1 to 4>`, 192 rounds | 44.3% | 49.5% |
| G3, at a wall and stuck | the same | 0.1%, 0.2% | 0.2%, 0.2% |
| G4, the plants | the same | 49.0% | 51.0% (players 44%) |
| G5, ten bots a tick | the same | 0.27 ms | 0.16 ms (the load of the computer differs) |

G1 against the reference bots is only 1.2 errors over its limit of 50%, and as the CTs fatalbot loses to them. The numbers of "before" come
from the same brain with the arena of PR 8 (`src/` is equal, and the arena plays the same match). The parts of its loss, paired by map and seed:

| Step | All | T | CT |
| --- | ---: | ---: | ---: |
| The save, the step behind cover, the ducked links (`61f2a09`) | -0.8 (2.5) | -1.2 (2.5) | -0.4 (4.1) |
| The plant that no event told, two ways to the bomb (`cc08d30`) | -2.9 (3.2) | 0.8 (4.3) | -6.6 (4.0) |
| The rush: the same build with its chances at zero, then with them | -0.8 (1.5) | -1.6 (3.1) | 0.0 |
| The drift of the crosshair, the AWP without a partner, the smoke (`4b78f90`) | -11.9 (4.3) | -6.3 (6.2) | -17.6 (5.7) |

The build with the drift alone (`9bcee47`) has 50.4% of 256 rounds, the build before it 64.5% on the same seeds. So the drift is the
one sure loss. The reference bots have no drift.

### Half of the drift

The number `drift` of the profile (`src/brain.js`) scales it. With 0.5 for 1 in the last build:

| | No drift (`bba94ff`) | 0.5 | 1 | Players |
| --- | ---: | ---: | ---: | ---: |
| Recorded teams, 1,482 rounds | 65.0% | 61.3% | 55.9% | |
| Reference bots, seeds 1 to 8, 512 rounds (error 2.2) | 64.6% | 68.0% | 52.7% | |
| As the CTs there | 61.7% | 62.1% | 44.1% | |
| The move of the error in 0.4 s, 600 to 900 units (degrees) | 0.68 | 0.76 | 0.89 | 1.17 |
| The error to the side 0.5 s before a kill, 600 to 1,000 units | 0.67 | 0.73 | 0.83 | 1.11 |
| The same 0.05 s before the kill | 0.46 | 0.48 | 0.60 | 0.52 |

So the loss against the reference bots comes with the second half of the drift (-15.2, error 4.0).
The owner chose half on 2026-12-23. The crosshair still never rests: in a fight of 60 s its longest rest within 0.35 degrees is
0.8 to 0.9 s (0.6 to 0.7 s with 1, 11 to 15 s with none; `test/aim.test.js`, three seeds).

The other gates with half (`724d83d`):

| Gate | Command | 1 | 0.5 |
| --- | --- | ---: | ---: |
| G2, the Ts in self play | `tools/arena.js --a fatal --b fatal --maps <map> --rounds 12 --seeds <1 to 8>`; 1 has the seeds 1 to 4 | 49.5% (6.1) | 53.9% (2.9) |
| G3, at a wall and stuck | the same | 0.2%, 0.2% | 0.1%, 0.2% |
| G4, the plants | the same | 51.0% | 52.6% (players 44%) |
| G5, ten bots a tick | the same, with other work on the computer | 0.16 ms | 0.25 ms |

G2 is at its upper limit of 54%.

Retakes, 4 Ts of `9c15b58` against 5 CTs, 768 rounds (seeds 1 to 8 on four maps): the CTs of `9c15b58` win 49.3%, the CTs with half
54.9%: +5.6 (error 2.5, 32 pairs). The bomb explodes in 5 rounds, before in 47. The 61.2% of the table of the retakes above is a
build with no drift, so a part of that gain went to the drift. The other way (the new Ts against the CTs of `9c15b58`): the CTs win
53.6% of 192 rounds, +2.1 (error 5.7): no sure change.
