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
