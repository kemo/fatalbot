# Roadmap: bots that play and look like a team of players

Date: 2026-11-13. State: a proposal. An item that was built since has the mark **Done** with its
date; the rest is not built. Section 1a gives what changed on 2026-11-13 and 2026-11-14 after the reviews, and
sections 1d, 1e and 1f the three changes of 2026-12-02: the stuck bots, what a bot knows of a hidden enemy, and
the feet of a fight. Section 1g has the measure of the three together, and section 1h the owner's rulings of
2026-12-03 on it.

The owner's aim (2026-11-13): the bots must play as real teams played CS 1.6 in 5 on 5 matches. They trade
kills. They do not stand in the open in the middle of the map. They hear a call ("one died at A") and they
rotate. They duck and tap the duck key on the run as players did. A player cannot walk through another player.

This document gives the work of fatalbot in order. Some items also need a change in csbih-player, the game core that the
bots play in (`src/shared/game/`). The work on the game core alone is in the documents of csbih-player, which is a private
repository.

## 1. How this was made

Five reviews read the code and the documents of both repositories on 2026-11-13:

1. the game core against CS 1.6 (movement, players as solid bodies, combat, grenades, rules, sound);
2. the demo match (the rails), the handover to a bot, and the page `/igraj`;
3. the brain of fatalbot, module by module;
4. all records in `docs/measures/` and the specs;
5. the demo data and the mining tools of csbih-player.

Each fact below has one of these marks:

- **(run)**: a simulation showed it on 2026-11-13.
- **(read)**: the code says it, at the file and line that is given.
- **(docs)**: a record in `docs/measures/` gives the number. "x against y" is the bots against the recorded players.

**Limit.** No arena and no mining tool ran for this document.

## 1a. What changed after the reviews (2026-11-13 and 2026-11-14)

The reviews read fatalbot at `8212a30` and csbih-player at `1bd4500`. Since then:

- **The tap of the duck is built** (fatalbot `7581a76`, csbih-player PR #21): `duckTap` in `moves.js`, at the
  `duckTaps` a minute of the profile. The record is `docs/measures/2026-11-13-feet.md`. Items E3 (item 1), C3 (the
  taps) and C4 (the jump count) below have their new state.
- **A profile has the real jumps.** The old `jumpRate` counted each fast rise as a jump: a tap of the duck, a stand
  out of a duck, and the freeze time too. The middle player has 2.9 jumps a minute, not 9. A profile also has
  `hopChain`, `duckTaps` and `strafeBeat` now, from `profile.js feetOf`.
- **G1 over 32 seeds, and a smaller run of G2**, are in section 2.1.

## 1b. What changed on 2026-11-15 and 2026-11-16

The owner played a demo match of de_train and reported four faults. Two of them were faults of the brain. Both are
fixed (`6815595`, `d5ba04c`):

- **A bot with an empty clip reloads** (`2026-11-15-empty-clip.md`). Before, a bot in a fight pulled the trigger
  of an empty gun and never reloaded.
- **E5, the scope.** A sniper takes the scope off 1 s after the last sight of an enemy
  (`2026-11-16-scope-off.md`). Before, it walked on through the scope, also at the second level.

## 1c. The review of 2026-11-16

A review of both repositories read the brain, the csbih host, the arena and the tests at `69e95d4`. The whole
report is `docs/review-2026-11-16.md` of csbih-player. Fixed here on that day: the arena played one kind against
itself two times, two kinds of fatalbot shared the grenades of the first, and the rule tests let a leak pass
(`docs/measures/2026-11-16-review.md`). The findings, with the mark of the review, and their state after the
branch `fix-all-2026-11-16` (`docs/measures/2026-11-16-fixes.md`; G1 against the run of the commit before, 32
seeds):

| No | Fault | Mark | Where | State |
|----|-------|------|-------|-------|
| F1 | No bot fetches the dropped C4 while a teammate that no brain drives (a person in a room) is nearest to it. | run | `tactics.js:182`, `senses.js:323-332` | Fixed (`6b066bb`): the arena output is the same. Since 2026-12-12 (`0a16bee`) the Ts also go with a person who carries the C4. |
| F2 | A hit whose shot the bot did not hear gives the exact place of the shooter; for an HE, the thrower's place of now. | run | `senses.js:229-232` | Fixed (`16ab9fe`): G1 +0.5 (error 1.4). |
| F3 | A heard runner is tracked through a wall with a constant error. | run | `senses.js:166-176` | Fixed (`2863604`): G1 -1.5 (error 1.2). The fair play rule keeps it. |
| F4 | The island exit cache holds one bot's answer for all later bots of the process. | run | `walk.js:268-271` | Fixed (`539f8b5`): the arena output is the same on 47 matches of seeds 1 to 16. |
| F5 | The post of a dead bot stays taken. | read | `team.js:101-113` | Fixed (`1e65c90`): G1 +0.2 (error 0.9). |
| F6 | Single commands take more than a tick (14.4 ms on de_nuke); G5 prints the mean only. | run | `watch.js:39-66`, `nav.js:222-268` | G5 prints the p99 and the count over 2 ms (`eb66bc4`). One path search a command (`4f37070`): no command makes two or three searches; on de_nuke the commands over 2 ms go from 52 to 32 in 100,000. The longest command stays near 5 to 7 ms: one search of a large level. Since 2026-12-12 (`551d4f2`, `65c2e6d`) the bots of one tick share two searches, and a search costs half: the brain in one tick takes 4.6 ms at most on de_nuke (15.4 before), one command 2.0 ms (docs/measures/2026-12-12-parity-and-searches.md). |
| F7 | `smoked()` hides each player within 82 units of a cloud's middle from every direction. | run | `senses.js:135-147` | Fixed (`226a636`): G1 +0.6 (error 0.5). |
| F8 | The head shot share of the bots counts knife and grenade kills; "G4 plants" divides by the rounds of both kinds. | read | `hosts/csbih/arena.js:185-200,455` | Fixed (`4546dd6`). The line "G4 plants" of `sum.mjs` (csbih-player `.cache/arena`) still divides by both kinds: read "G4 plants as the Ts" of each kind. |

The spec lines that no longer matched the code are fixed (`fe8869b`). The determinism test of a match compares a
hash of every command, and new tests cover a frame step of 0.02 s, smoke, and two brains on one level (`97a91d8`).

Two facts of csbih-player that change what the measures here mean: the profiles of the players come from a biased
sample (`profile.js keep`; the median `lookSpring` of the shipped profiles is 400, the top of its clamp), and G2
has no run of 36 seeds since the fight changes.

## 1d. The bots that stand (2026-12-02)

The owner played against the bots: "they get 'stuck' in position now and then". The branch `stuck-2026-12-02`
measured where a bot stands and fixed the causes of the true stuck. The record is
`docs/measures/2026-12-02-stuck.md`; the numbers are of 1,536 rounds against the reference bots (16 seeds).

| No | Cause | Stuck time before | After | State |
|----|-------|-------------------|-------|-------|
| S1 | The door of de_nuke: a bot in the swing of a door stops the door, and waits for it. | 903 s at the door | 26 s | Fixed (`526c029`): the jam. The door of the game core is item F of csbih-player. |
| S2 | A teammate at the back of a bot counted as the player in its way; the bot waited 4 s again and again. | 877 s held by a teammate; 578 s of waits | 74 s; 355 s | Fixed (`c4ba587`, `7f9bf43`). |
| S3 | The stand at the end of a way had no end: a carrier one floor short of its place did not plant. | 639 s (the longest 79 s); 9 rounds on the clock as the Ts | 123 s (20 s); 0 rounds | Fixed (`d361791`). |
| S4 | A pit of de_inferno with no way back was a post of the CTs. | 277 s | 0 s | Fixed (`b2418e8`): `nav.js noWayBack`. |
| S5 | A bot off the graph (a gap beside a wagon of de_train) started its way at a floor behind the wagon. | 79 s | 0 s | Fixed (`07b4312`). |
| S6 | A carrier at the edge of its site walks out to hunt and back in to plant (`tactics.js:173-180`). | 404 s of pace | 31 s | Not fixed: the jam ends each spell. The fix belongs in `tactics.js`. |
| S7 | A CT whose post touches a ladder hangs on its foot. | 33 s | 38 s | Not fixed (`walk.js leaveLadder`). |

- The true stuck (a move key, and no way on, for 6 s or more) went from 0.86% of the time alive to 0.11%, the
  longest spell from 89.6 s to 21.2 s, and G3 stuck from 0.93% to 0.35%.
- G1 is not resolved: 70.8% before, 69.5% after, a difference of -1.3 points with an error of 1.4 seed by seed.
  The lean is on the CT side (-2.6, error 2.1). The cause, if the lean is real, is open.
- Items A4 and C4 below have their new state.

## 1e. What changed on 2026-12-02: what a bot knows of an enemy that it does not see

The owner played against the bots and reported: "it feels like they weren't trained on real players' behaviour
but rather feel like bots that look through walls and lock on the point where the head will come out". The
owner's rule: "when a bot's teammate dies, it's logical that they learn where they died and where the enemy that
killed them was at that point in time". The branch `knowledge-2026-12-02` answers both. The measures and what
they mean are in `docs/measures/2026-12-02-knowledge.md`.

- **D2, in part.** A sighting reaches the team as a call: a rough place (a mean miss of 75 to 150 units), said
  again at most once a second, further off with its age. Exact coordinates come only from a bot's own eyes. Not
  built: the delay of a call, its count and its kind, and the pressure of a site.
- **E4, in part.** A heard place has no exact height, and its miss grows after the last sound. No view goes to a
  hidden place itself.
- **E1 and E8, in part.** An enemy that comes back into sight within a second takes a short new reaction. The
  view on a way (E1) is not changed. The crosshair that waits for a known enemy held near the place where it
  comes into sight, not on it (`056541b`): the owner ruled this out on 2026-12-03, and the commit is reverted
  (section 1h).
- **D1, in part.** The death of a teammate gives the team the place of death and one call of where the killer
  stood. The nearest free teammates go for the trade (two Ts, one CT), the others within reach turn and watch,
  and a way keeps off the place of death for 10 s. `Team.deathsAt` has a reader. Not built: the pairs, the entry
  order, the swing of a trade (E2), and G8.
- The arena prints the aim at the first sight of each kind (`--aim`) and the view on a hidden enemy.
- The gates: G1 71.6% to 70.6% of 768 rounds (the error of the difference is 2.1), G2 55.2% to 51.6% of 384 rounds
  (error 3.7), G3 and G4 hold, seven new blindfold tests for G6. G7 does not show the lock that the owner felt, and
  the crosshair error at the first sight moved away from the players (7.6 to 8.2 degrees in the middle; the
  players 4.6). E1, the view on a way, is the item that brings the crosshair nearer.

## 1f. What changed on 2026-12-02: the feet of a fight, the knife and the sniper rifle

The owner played against the bots and reported that they do not strafe, jump or duck under fire or in a reload,
and that they run with the AWP in the hand and never with the knife. The record is
`docs/measures/2026-12-02-feet-and-knife.md`; the behaviour is in spec 03, sections 3 and 4.

- **C3: a gauge of the body in a fight and of the hand** (`arena.js gauge`, the line "G9 body" of the arenas).
- **E3, item 4, and E5:** the steps of a fight while the gun waits, the dodge of a hit, the feet of a reload, the
  reflex of a hit by a shooter that the bot does not see, the knife on a run by the share of the run time, and
  the knife or the pistol on the runs of a bot with a sniper rifle.

## 1g. The three branches of 2026-12-02 together (2026-12-03)

The branch `brain-2026-12-02` joins the three branches of sections 1d, 1e and 1f. The record is
`docs/measures/2026-12-02-joined.md`: the joined brain against the brain of `f1e2b6a`, 16 seeds.

- G1 holds: 70.8% > 70.9% of 1,536 rounds. As the Ts 74.9% > 79.4%, as the CTs 66.8% > 62.4% (-4.4, error 2.7:
  not resolved). No rule alone brings the CT rounds back (the sniper rule, the pit rule, the jam, the death
  reaction, each off in its own run). The gain as the Ts is not there without the pre-aim offset.
- In one match the joined brain wins 47.2% of 1,536 rounds against the old brain (error 1.8). Alone, the stuck
  branch wins 51.8%, the knowledge branch 47.5% and the feet branch 46.9%.
- The true stuck is 0.86% > 0.12% of the time alive, the longest stuck spell 89.6 s > 21.3 s, and the clock ends
  no round of the brain as the Ts (9 > 0).
- The body: fights with side steps 47.9% > 64.7% (the players 78.3% to 83.4%), the knife out 5.6% > 18.9%
  (17.1% to 20.6%).
- G7 at the first sight moved away from the players: the middle of the crosshair error 7.4 > 8.5 degrees (4.6).
  Without the pre-aim offset (`056541b`) the kills that start within 1 degree are 8.2%, with it 5.3% (the players
  10.1%); the middle is the same. G1 without it is 69.0% (-1.9 against the joined brain, error 1.9).
- The sniper rule goes past the players: the rifle is in the hand in 28.6% of the runs (36.5% to 56.5%). With the
  knife rule alone it is 48.8%.
- Two faults showed at the merges and are fixed: a bot waited again and again for a teammate after a give-up
  (`55a609f`), and a hit did not turn the view when its guessed place had no way to it (`dccfe8f`).

## 1h. The owner's rulings of 2026-12-03: the offset, the sniper rifle and its scope

The owner read the record of section 1g and ruled: "2 remove", and "3 players level but snipers have to stop
shooting so often in the distance without even zooming and aiming at the enemy - no scope kills should 90% be
nearby kills". The record is `docs/measures/2026-12-03-rulings.md`.

- **The pre-aim offset is gone** (the revert of `056541b`). G1 is 69.0% of 1,536 rounds: -1.9 against the joined
  brain (error 1.9) and -1.8 against the old brain (error 1.6, lower in 11 of 16 seeds). Neither is resolved. As
  the Ts 75.1% (79.4% with the offset), as the CTs 62.9%. The kills that start within 1 degree are 8.2% again
  (the players 10.1%).
- **The sniper rule of the hand is gone** (`0922a72`). The knife rule of every gun holds for the sniper rifle:
  it is in the hand in 47.5% of the runs (the players 36.5% to 56.5%). In the first 15 s of a round 23% (the
  players 32%), later 83% (54%). **Open:** the rifle late in a round.
- **E5 and E8, the scope.** New gauge: the lines "G9 scope" of both arenas. Before, no bot fired a sniper rifle
  without the scope past 600 units, but 56 of 100 shots through the scope left within 0.05 s of it (the players:
  3 of 100 within 0.2 s), one in six with the crosshair off the body, and 29 of 100 kills without the scope were
  over 300 units away. Now a shot without the scope goes only within 300 units, and a shot through the scope
  waits for the eye (the profile's `reaction`) and for the hand (`handTime`). An automatic sniper rifle fires
  single shots through the scope. With the bolt at work and an enemy near, the pistol comes out: the fast change
  of weapon after an AWP shot, in part. In the demo arena all 16 kills without the scope are near, and the rounds
  do not fall (697 > 718 of 1,118).
- **Open:** a bot that holds an angle through the scope; an arena match with sniper rifles (`buy.js` buys
  none); the copy of fatalbot in csbih-player is older than all of this.

## 1i. The audit of 2026-12-22

Claude Code and Codex read the whole brain against `602b892` (docs/audit-2026-12-22.md). The branch `audit-2026-12-22`
repairs the faults of fair play, the trade, the pair, the retake, the rotation and the hand. The measures are in
docs/measures/2026-12-22-audit.md. The largest changes that a person sees:

- A T after the plant steps about. Its time in stands of 6 s or more fell from 28.9% to 8.9% (the players 10.5%).
- A bot opens a corner with a side step in 62% of the cases (53% before, the players 90%).
- A bot fills its clip after a fight as often as the players do, and takes a gun from the floor.
- A bot answers an enemy at every distance. Before, a rifle saw nobody past the reach of most kills: the "nearsighted"
  bot.
- Two enemies side by side, heard or in sight, do not start the reaction of a bot again and again.
- A carrier and a defuser hold the key when a stop loses the round, and only then.
- A CT at the bomb tries each defuse that the game can still accept (the ruling of the owner, 2026-12-22).
- The support bot of a person waits on the way of that person and goes in with them.

The rulings of the owner of the same day: one AWP player in each team as the default of a full buy, and grenades that go as
the recorded players throw them (section 11 of the audit). The AWP is done: one bot of each team buys it in a full buy,
looks through the scope at rest, and holds a long line as a CT (docs/measures/2026-12-22-awp.md). The HE and the
flashbang are done too: the bots throw them on the run, at a call or where the teams meet
(docs/measures/2026-12-22-grenades.md).

The strength stays: 62.0% of the rounds against the recorded players before and 62.2% after (2,240 rounds each).

## 2. The state today

### 2.1 What is good (docs)

- G1: fatalbot wins 71.2% of 3,072 rounds against the reference bots, with the same motor profile (seeds 1 to
  32, feet record, section 7). The 74.9% of the fight record is the seeds 1 to 8 of that run. With the tap of the
  duck and the players' jumps it is 69.6%, a difference of 1.6 points with an error of 1.6.
- G2: the Ts win 50.1% of 2,592 rounds of fatalbot against fatalbot (36 seeds, night of 2026-11-12, at `4cea0ab`
  before the fight changes). A run of 4 seeds at `8212a30` gave 38.0% of 192 rounds, and 42.2% with the tap of
  the duck and the players' jumps (feet record, section 7; the record counted each round two times, see its
  correction of 2026-11-16). Four seeds do not replace 36: G2 after the fight
  changes needs a run of the first size.
- The share of kills with a shot to the head, the time to the first shot, the turn and the crosshair errors lie
  inside the spread of the players.
- The first T stands in a site at second 34 (the players: 34). A round takes 57 s (59).
- The fight: the aim at the part of the body in sight, the step between bursts, the duck of a ducked fight.

### 2.2 What breaks the picture, most visible first

| No | Fault | Mark | Where |
|----|-------|------|-------|
| 3 | No trade. A bot with a post only watches when a teammate dies; half of the others ignore the call. **Done** 2026-12-22 (pairs 2026-12-15, the trade T3 to T5 of the audit). Before, 2026-12-02: the nearest free teammates go for the trade, the others turn and watch (section 1e). No pairs yet. | read | `tactics.js deathToAnswer` |
| 4 | The CTs rotate late and never go back. A teammate's death at a site is not an input. **Done in part** 2026-12-22: a rotation ends. A death is still no input. | read | `plan.js:16-23`, `plan.js:190-212` |
| 5 | The CTs stand too near the enemy and do not move: under 500 units from an enemy 57% against 19%. | docs | night of 2026-11-12, section 1 |
| 6 | The view on a way looks 480 units along the path, level. No corner is checked. **Done in part** 2026-12-22: a runner looks at the way of the enemy (`watch.js runView`). | read | `walk.js:162-164` |
| 7 | No peek. A bot runs round a corner on the shortest path. **Done in part** 2026-12-22: a side step opens 62% of the angles (53% before), the players' 90%. | read | spec 03, section 4 |
| 8 | Ten bots are one player: one profile, no role, no AWP, no radio, no drop of a gun. | read | `hosts/csbih/kind.js:22`, `buy.js` |
| 9 | No grenade in a default match, and none at all on the page. **Done in part** 2026-12-22: the HE and the flashbang on the run need no lineup, so they work in each host. | read | csbih-player `fatal.js:25-28` |
| 10 | Time ducked: 1.0% and 1.7% against 9.3% and 12.7%. The duck tap on the run: **Done** 2026-11-13 (1.35 a minute; the middle player 1.3). | docs | night of 2026-11-12, section 8; feet record |
| 11 | A blind bot walks on, and it is deaf too. An enemy flashbang is not in the frame. **The ear: done** 2026-12-22. | read | `senses.js:188` |

Rows 1, 2 and 12 were faults of the game core. They are in csbih-player (`docs/fatalbot-roadmap-game-core.md`).

## 3. The order

The rule of the order: first the faults that a test proves with no measure, then the measures, then the team,
then the body. Stage E can run beside stage D: the two touch different modules.

| No | Item | Repository | Size |
|----|------|------------|------|
| A4 | The brain walks round bodies | fatalbot | middle |
| B2 | The handover: memory, pop, the killer that fires at nobody | both | middle |
| C1 | The data of the arenas | owner | small |
| C2 | The measures of a team | fatalbot tools | middle |
| C3 | The measures of a body | fatalbot tools | middle |
| C4 | Two new gates, and a log of fatalbot on the page | both | small |
| D1 | Pairs and trades | fatalbot | middle |
| D2 | Calls: what a team knows, and when | fatalbot | middle |
| D3 | The rotation on calls | fatalbot | middle |
| D4 | Posts: where a CT stands and how it holds | both | large |
| D5 | Roles, and five different players | both | large |
| D6 | The Ts' round: default, execute, after the plant | fatalbot | large |
| D7 | The retake together, and the save | fatalbot | middle |
| D8 | The economy of a team: drops, the AWP, grenades | both | middle |
| D9 | The radio: bots speak, and bots obey the human | both | middle |
| E1 | The view on a way | fatalbot | middle |
| E2 | The peek | fatalbot | large |
| E3 | The duck: the tap on the run, the duck at a post | fatalbot | middle |
| E4 | Sound: the ears and the quiet feet | both | middle |
| E5 | The hands: reload, knife, scope, freeze time | fatalbot | small |
| E6 | Flashbang, smoke, and a blind bot | both | middle |
| E7 | Grenades with a purpose | both | large |
| E8 | The aim: what is left | fatalbot | middle |
| E9 | The spread of skill, and a difficulty | both | small |
| G | The goldsrc host | owner decision | large |

Items A1 to A3, B1, B3, F and H are work on the game core and its page. They are in csbih-player (`docs/fatalbot-roadmap-game-core.md`).

Each item below has four parts: **Today**, **Do**, **Measure**, **Risk**.

## 4. Stage A: a solid world

Items A1 to A3 (solid players in the game core) are in csbih-player (`docs/fatalbot-roadmap-game-core.md`). A player is solid from the
moment that it acts on its own.

### A4. The brain walks round bodies

**Today (read).**

- "Players are never in a trace" (`contract.js:25`).
- A bot looks for a blocker among its teammates only, after 0.25 s of no move, and steps to a side by the order
  of the ids. An enemy's box makes it jump (`walk.js:397-409`).
- Only a T at a stage place and a CT at a post make way (`brain.js:299`). To let every bot that stands make way
  lost 12 of 240 rounds (docs: plans and feel, section 8).
- No queue at a ladder or a door.

**Do.**

1. Before the bodies touch: a body within 96 units on the next part of the path moves the walk line to the free
   side.
2. One player at a time through a door and on a ladder. The others wait out of the way, not in the door.
3. No post, no stage place and no wait on a floor that is the only way of a teammate's path.
4. The same rules for the human's body. A bot does not stand in a door that the human runs at.

**Measure.** G3 with solid bodies, not over the value of today (0.28% stuck). A new count of the arena: the
seconds that two boxes overlap, which must be 0.

**State (2026-12-02).** Built: the recovery, not the queue (`docs/measures/2026-12-02-stuck.md`).

- A bot looks for the player in its way ahead on its walk only. Any body that is no teammate shows by the level
  alone (the bot stands, and its box is free ahead). The step aside goes to the side with room.
- The jam: after 1.2 s within 24 units a bot steps back, the second time it takes another way, the third time
  it lets a far goal go. A door in its swing counts as a jam, and the bot does not jump at it.
- The arena counts the seconds that two boxes lie in each other: 0.0 s in 1,536 rounds before and after.
- G3 stuck with solid bodies: 0.93% before, 0.35% after. The value of 0.28% above is older; this record did not
  check why the base had more (the solid bodies of A1 are a guess).
- Not built: items 1 to 4 above. A bot still learns of a body by touch, two bots still meet in a door, and a
  post can lie on the only way of a teammate.

## 5. Stage B: an honest demo match

Items B1 and B3 are in csbih-player (`docs/fatalbot-roadmap-game-core.md`).

### B2. The handover

**Today (read).**

- A bot that takes over has an empty memory. The events of the steps before it joined are lost
  (`hosts/csbih/adapter.js:218-221`). It must see the enemy again and wait its reaction time.
- The position can jump by 32 units to a side and 18 up (`rails.js:524`).
- A recorded enemy that the human kills with one shot keeps its place in the story: its demo killer stays on the
  rails and fires at nobody (`rails.js:180-182`).
- A whole team leaves the rails in one tick on "mate-died" (`rails.js:310-320`).
- A fatalbot stand-in on a route leaves it only by its own contact (`src/route.js:1-5`). After a death that the
  demo did not have, it replays the walk and the view of the demo.

**Do.**

1. The adapter keeps the events of the last 6 s, and gives them to a brain that joins.
2. The new brain starts with the enemies that the recorded player had in its sight at that tick.
3. The killer of a victim that is dead leaves the rails at the death.
4. The players of a team leave at their own reaction times, not in one tick.
5. A route ends on a call that concerns the bot (D2): a teammate died near it, or the bomb is seen.

**Measure.** The time from a handover to the first shot at an enemy in sight, against the player's reaction time.

## 6. Stage C: the measures first

AGENTS.md: "A change that does not move a gate of spec 01 toward its target goes back." No gate measures a
trade, a rotation, the view on a way or the duck on the run. So each of them needs a measure before its change.

### 6.1 C1. The data of the arenas

The arenas need three things of csbih-player:

| Thing | Files | Where it comes from |
|-------|-------|---------------------|
| The levels | `assets/levels/<map>.hull.bin`, `.nav.bin`, `.play.json` | built from the BSPs: `tools/fetch-assets.sh`, then `build-hulls.js`, `build-nav.js` |
| The timelines | `out/<id>.json.br` | built from the archived demos: `tools/import-demos.js <folder>` |
| The profiles | `out/profiles/` | `tools/build-profiles.js` |

The fast way: a copy of the built `out/` and `assets/` folders of csbih-player gives all three. No demo file is
necessary for it.

`tools/arena.js` against the reference bots needs the levels only. The demo arena and all mining need the
timelines.

### C2. The measures of a team

New rows of `tools/rounds.js`, for the recorded players and for the bots:

| Row | From |
|-----|------|
| Share of the deaths that are traded in 5 s, and the delay | kills. csbih-player `src/shared/roster.js:279` marks them already |
| Distance to the nearest teammate at the first contact | kills and samples |
| Seconds from the first death at a site to the first CT of the other site within 800 units | kills and samples |
| CTs within 800 units of the attacked site 5, 10 and 15 s after the first contact there | samples |
| CTs that go back after a fake | samples |
| Share of 10 s windows with a travel of 200 units and more | a session count of 2026-11-12, not a tool yet |
| Share of the time under 500 units from an enemy | the same |
| Survivors of a lost round, and where they went | kills and samples |
| Radio and chat lines a round, by code | `radio` and `chat` of a timeline |
| Ts at the other site before the plant | measured by hand on 2026-11-11 (0% against 13%) |

### C3. The measures of a body

| Row | From | Limit |
|-----|------|-------|
| The view against the heading on a run | samples | none |
| The angle from the view to the nearest point where enemies appear | `view-<map>.json` of `build-profiles.js` | none |
| Speed bands in the 5 s before the first sight | samples | none |
| Time ducked on the move | the duck flag and the speed | the flag is the full duck only |
| Duck taps a minute. **Done** 2026-11-13: `arena.js gauge` and csbih-player `profile.js feetOf` | a lift of 10 to 27 units from a stand that lands on its level within 0.5 s, with the floors of the level | held by a test at 17 samples a second; in demos under 12 a second the same players have 25% more taps, cause not found |
| Seconds from a kill to the reload | reload animations | the clip is an estimate |
| Knife or pistol in the hand on a run. **Done** 2026-12-02: `arena.js gauge` (the knife out as a part of the live time, the deaths with it out, the runs out of a fight with a sniper rifle in the hand) | the weapon of each player in the world | none |
| The feet in a fight. **Done** 2026-12-02: `arena.js gauge` (the fights with side steps, the rests between two own shots with a step, the time with a side step, in a jump and ducked) | the speed across the view in the 2.5 s after an own shot of a gun | a recording has no hit taken, so a fight is counted from the shots alone |
| The feet in a reload in a fight, and after a hit at a stand out of a fight. **Done** 2026-12-02 for the bots: `arena.js gauge` | the reload of the gun in the hand, the hit events | a recording has neither: no number of the players |
| The scope of a sniper rifle at a shot. **Done** 2026-12-03: `arena.js gauge`, the lines "G9 scope" (the shots and the kills with the scope and without it by the distance to the target, the crosshair on the body, the seconds in the scope before a shot) | the scope of each player in the world; for a recorded player the sound of the scope (csbih-player `zoom.js`) | a sound that the recording lacks reads as no scope: the players' shots without the scope are an upper limit |
| The turn of the view before a flashbang bursts | grenades and samples | none |
| The speed and the width of a peek at the first sight | samples | 20 samples a second and more |
| Shots with no enemy in sight | csbih-player `tools/cheat/deep.js:357` | no impact points |

A demo has no key presses. A counter-strafe tap and a turn under 0.1 s cannot be read.

### C4. Two new gates, and a log

- **G8 Team**: the rows of C2, inside the spread of the players.
- **G9 Body**: the rows of C3, inside the spread of the players.
- The jump count of the arena did not compare with the recorded players (night of 2026-11-12, section 8).
  **Done** 2026-11-13: the gauge sorts each time in the air by its lift, for the bots and for a recording. The
  old count took a tap of the duck and a stand out of a duck for a jump, and missed a jump that starts between two
  frames. The players jump 3.3 times a minute, not 5.6.
- fatalbot writes its goals and its tasks into the bot log of the page (`brain.debug`, `brain.js:172-177`). Then
  a play record of the page shows why a bot stood. **Partly done** 2026-12-02: the arena has the stand spells
  (`tools/arena.js --stands`: each spell of 6 s or more within 48 units, with its cause, its place and the goal
  of the bot), and the controller of the csbih adapter tells the state of the walk (`state.walk`: none, there,
  wait, back, ladder, island, way, straight). The log of the page itself is to do in csbih-player.
- A result under 7 points of 192 rounds says nothing (plans and feel, section 9). Use paired rounds or more seeds.
  One set of 384 rounds moved from 68.5% to 77.6% with the seeds alone (feet record, section 7): a difference of G1
  under 5 points needs 16 seeds or more for each side.

## 7. Stage D: the team brain

### D1. Pairs and trades

**Done in part on 2026-12-02** (section 1e): the record of a death, the trade of the nearest free teammates, the
watch of the others, the danger of the place of death. The lines of "Today" below describe the code before it.

**Today (read).**

- A kill gives the victim's team the exact place of the killer, at once, at any distance (`senses.js:78-80`).
- Then: a CT with a post watches from its post. Of the others, half ignore a call, a third wait, and the rest
  hunt (`tactics.js:594-606`).
- `Team.deathsAt` has no caller (`team.js:95`).
- No bot follows another. The mined plans lost because "five leave in one second by one way" (plans and feel).

**Do.**

1. **Pairs.** The plan of a round gives each bot a partner. The second player keeps a distance behind the first
   (150 to 400 units as a start; C2 gives the players' number), on a floor that sees the first player's front.
2. **The trade.** A teammate dies in the bot's sight, or within about 800 units of path: the task is "trade". It
   stands over "pass", "ambush" and "cover", but not for a bot under 35 of health. The view goes to the place
   where the killer comes into sight (`watch.js approachPoint`). The bot swings out in the players' delay.
3. **The entry order.** Through one way the players go one after another, 0.3 to 0.8 s apart, and the second
   looks at the other side.
4. Later, with E7: the second player's flashbang before the first enters.

**Measure.** G8: the traded share and the delay; the distance to the nearest teammate at the first contact. G1.

**Risk.** A trade into a waiting AWP loses two players. The swing needs E2 for a known angle.

### D2. Calls: what a team knows, and when

**Done in part on 2026-12-02** (section 1e): item 3 of "Do", and the rough place of item 1. The lines of "Today"
below describe the code before it.

**Today (read).** A sighting is exact, and all teammates have it at once (`team.js:52`). A bot takes a call as a
contact within 1,500 units and 5 s (`tactics.js:54-56`). A death is put in `Team.deaths` and not used. A real
team knows less, and later.

**Do.**

1. A call is a record: the kind (enemy seen, teammate died, bomb seen, place clear, sound), the place (a place
   of `places.js`, not a coordinate), the count, the time, who gave it.
2. A call reaches the team 0.5 to 1.5 s after its cause. A player that dies gives one call: the place of its
   killer.
3. Exact coordinates come only from a bot's own eyes and ears.
4. Each site has a pressure: the sum of the fresh calls there. A death of a teammate and the bomb count most.
   The pressure falls with time.

**Measure.** G6 holds. G1 with the calls against G1 with the exact knowledge.

**Risk.** The bots know less, so G1 can fall while the play is more fair. Owner decision (section 8, question 3).

### D3. The rotation on calls

**Today (read).**

- The whole team rotates when it sees at least 2 Ts, and at least 60% of the living Ts, within 1,300 units of
  one site in 6 s (`plan.js:16-20`). Then `plan.rotate` is set and never cleared (`plan.js:193`).
- Before that, one defender of the other site comes over at each T seen, while two stay (`lean`, `plan.js:218`).
- A death of a teammate at a site is no input.
- (docs) CTs within 800 units of the bomb 20 s after a plant: 82% against 49%. Plants: 56% of the rounds
  against 44%.

**Do.** Each CT decides by its role and by the pressure of D2:

| Role | At the first death or 2 enemies at the other site | At the bomb seen, 3 enemies, or a second death |
|------|------|------|
| Anchor of the attacked site | holds, or falls back to a place that keeps it alive for the retake | the same |
| Rotator (the nearest of the other site, or the middle) | goes at once, by a way that does not cross the fight | is there |
| Anchor of the other site | goes to a place between the sites | goes |

- A pressure that moves to the other site sends the players back: a fake costs time, not the round.
- The second of each step comes from the players' numbers (C2).

**Measure.** G8: the seconds to the first rotator, the CTs at the attacked site after 10 s, the players that go
back. G4: the plants must fall toward 44%.

### D4. Posts: where a CT stands and how it holds

**Today.**

- (read) A post is a floor near a site that sees a way in, with walls round it (`sites.js:157-177`). The CTs take
  the sites in turn (`plan.js:177`): no post in the middle, none forward.
- (read) A bot at a post stands upright, and it moves between at most 4 floors within 176 units. A kill changes
  nothing. It falls back only after it lost the enemy from sight, and only when hurt or outnumbered.
- (docs) CTs over 800 units from every site at second 16: 13% against 46%. The players' CTs kill Ts far from the
  sites.
- (docs) A CT stands under 500 units from an enemy 57% of the time against 19%. Travel of 200 units in 10 s: 23%
  of the windows against 72%.
- (docs) The mined CT setups lost: 20 of 48 rounds against 31. The setup alone gave places with no fall back.
- (read) csbih-player measures the places where each player stood for 1.5 s and more, with the view, the weight
  and the duck (`profile.js:162-177`). fatalbot drops them (`fatal.js:12`).

**Do.**

1. **A list of posts for each map and side, from the demos.** Sum the measured places of all players into one
   map file, with no name. A post has: the place, the view, the duck, how often, and the next place of the
   player after a contact (its fall back).
2. **A setup is five posts with roles**, from the mined formations at second 15: two sites, and the middle.
3. **A filter against the open.** No post on a floor that two ways in see, or that has no cover to one side.
4. **The hold.** After a kill, or after it was seen and lives, the bot takes another post of the list. When more
   enemies come than it can fight, it falls back to the next post: it does not stand.
5. **Two posts that see one way in from two sides** count more than two posts side by side.

**Measure.** G8: the two rows of travel and of the distance to an enemy; the CTs out of the sites at second 16.
G1 in the places of the recorded CTs (`tools/demo-arena.js`). The first death is a CT in 49 to 51% of the rounds
(the players 48%): this must hold.

### D5. Roles, and five different players

**Today (read).** All bots of the arena have one profile (`hosts/csbih/kind.js:22`). On the page and in a room a
bot takes 20 motor numbers of a demo player (the jumps, the taps of the duck, the chains of hops and the steps of
a fight among them since 2026-11-13); the places, the guns and the aim error are dropped. Tremor, hand time, view
field and hearing have no measure: all bots share them. One bot of each team buys an AWP (2026-12-22).

**Do.**

1. Roles for a side: entry, support, AWP, lurker, anchor. A role sets the place in the pair (D1), the post (D4),
   the buy (D8) and the will to push.
2. Role profiles from the demos, with no name: who makes the first contact, who holds the AWP, who is far from
   the middle of the team.
3. The AWP: the buy, the long posts and the scope at rest are done (2026-12-22). Open: a T with the AWP is never the
   entry, and one shot and back.

**Measure.** The share of the kills with the AWP against the players' (`demo-stats.js` counts them). The share
of the first contacts by role.

### D6. The Ts' round

**Today (read).** One site for the round, set at its start. The Ts wait hidden, and they leave so that the first
stands in the site at about second 34. Then each stands on a random floor of the site, and the carrier plants
after 3 s of quiet. No fake, no split, no change of the site.

**What was tried (docs).** The mined plans as formations: 48.4% against the plain bot; on de_inferno 9 of 24
rounds against 15. The text names the cause: no execute. Ts at the other site before the plant: 0% against 13%.

**Do, in this order.**

1. The default: the five take their places of second 20 in pairs (D1), for the control of the map and for
   knowledge.
2. The site by what the default learned (where a CT was seen, where a teammate died), not at second 0. A change
   of the site in the round.
3. The execute: two ways in, an entry order, the trade distance, the flashbang on the run (E7). One player stays
   at the other site or in the middle.
4. In the site: the view goes to the posts of the CT list (D4). The plant is at a place with cover, and a
   teammate guards it.
5. After the plant: pairs that see the bomb from two sides.
6. Then the plans become the default, when they win.

**Measure.** G1 with `--plans` over G1 without. G2 by map against the players (de_dust2 71% against 58%, de_nuke
35% against 46%). The two rows of the bomb play.

### D7. The retake together, and the save

**Today (read).** After a plant every CT runs to the bomb. The first defuses, and the others guard at 320 units.
The team gives the retake up with a chance of 0, 8 or 22% by the count of players (`tactics.js:41`).

**Do.**

1. The CTs meet out of the site and go in within 1 s of each other, with a flashbang.
2. The clock decides: 35 s of the bomb, 10 or 5 s of the defuse, the run to the site.
3. One defuses with a teammate that guards. A short start of the defuse draws the Ts out.
4. The save by the players' numbers (C2): away from the Ts, with the gun.
5. The Ts save too, in a round that is lost.

**Measure.** CTs within 800 units 20 s after the plant (82% against 49%). CTs alive at the blast stays near 16%.
The retakes won by the count of players, against the players'.

### D8. The economy of a team

**Today (read).** `cmd.drop` is never set. A frame has no gun on the floor, so fatalbot takes none (the
reference bot does). Grenades are bought only with lineups. (docs) CTs' full buy after a win: 56% against 77%.
Force buy after one loss: 8% and 19% against 20% and 24%.

**Do.** `frame.items` (spec 02, section 7). A bot takes a better gun, and it guards a dropped bomb. A rich player
drops a gun for a poor one in the freeze time. The AWP by role. Grenades by the plan.

**Measure.** The buy rows of `tools/rounds.js`.

### D9. The radio

**Today (read).** A command has no channel for speech (`contract.js:76-91`). The page has the radio menus of the
game for the human, and no bot speaks or answers (csbih-player spec 11, line 256). The demos hold the radio and
the chat of the players.

**Do.**

1. `cmd.radio` and `cmd.say` in the contract. A bot speaks the calls of D2, as often as the players did (C2).
2. A bot obeys the human's radio: "Follow me", "Hold this position", "Need backup", "Fall back", "Go go go".
3. The human's "Enemy spotted" makes a call at the place that the human looks at.

**Open.** The places of `places.js` have no names ("p12"). CS 1.6 has no place names of its own. A small table
for each map is an owner decision.

## 8. Stage E: the body

### E1. The view on a way

**Today.** (read) The view looks 480 units along the path, and the pitch is 0 (`walk.js:162-164`). (docs) In the
second before the first sight, the view lies within 15 degrees of the enemy in 28% of the cases against 62%. The
bot shoots first in 29% against 45%. Kills that start over 40 degrees off: 8 to 9% against 4%.

**Data that waits (read).** csbih-player builds, for each map, the mean view of the players by floor and
heading, and the points where enemies came into sight (`profile.js:441`, `profile.js:502`). fatalbot reads
neither (spec 01, section 6).

**Do.** On a way the view goes to the nearest point that the next second of the path opens, at the height of a
head. Then it goes to the next one. The pitch follows stairs and ramps. Now and then a look at a teammate or back.

**Measure.** The three numbers above. G1 will grow: the bot shoots first more often.

### E2. The peek

**Today (read).** None. On a sliver of an enemy the bot steps 32 units wider (`fight.js:199-215`).

**Do.**

| Case | The peek |
|------|----------|
| A corner with no knowledge | a slow cut at a walk, the view on the edge |
| A called enemy | a wide swing with a first burst at the called place, or with the partner |
| A known AWP | a short step out and back, to draw the shot |
| After a miss | not the same peek again: another side, or a wait |

**Measure.** C3: the speed and the width of the peek at the first sight.

### E3. The duck

**Today.** (docs) Ducked 1.0% and 1.7% of the living time against 9.3% and 12.7%. Jumps in the freeze time: 0 a
minute against 3.6. (docs) A duck in a wait was tried and taken back: it lost 14 of 96 rounds as CTs. "What the
players do with a duck is not found yet." (read) The game core has the pop of a fast duck: the duck key down for
one tick lifts the player 18 units (`pmove.js`, `unduck`). The reference bot uses it in the freeze time
(`antics.js`). (docs, 2026-11-13) The players tap 1.3 times a minute out of a fight in the live play (p10 0.08, p90
4.47), and the same player taps as often in other demos (0.81 between two halves of its demos). Three of four
rolls of the wheel are one tap, and a tap has one more in 34% of the cases.

**Do.**

1. **The tap on the run** (scroll and Ctrl): a habit of the profile, as `jumpRate` is. **Done** 2026-11-13 for the
   live play: one tap or a few on a calm run or wait, never within 3 s of a sign of an enemy. Not chains of 2 to 6:
   the demos have 1.5 taps for a roll. Open: the taps in the freeze time and after a won round.
2. **The duck at a post** only where the players ducked (the duck of a place, D4), behind cover that hides a
   ducked body. This is the probable reason of the lost rounds: a duck in the open is a slow target.
3. **The duck on the move** under a window or behind a low wall, where an enemy's way in sees a standing head.
4. **A jump away after a burst or a kill**: 0.0 to 0.3 a minute against 0.7 to 1.5. **Done** 2026-12-02
   (`moves.js dodge`, `jumpOut`, `flinch`): a jump away on a hit while the gun cannot fire, on the step out of
   the line after the last shot, and on the hit of a shooter that the bot does not see. Also a short duck on a
   hit. The numbers are in `docs/measures/2026-12-02-feet-and-knife.md`.

**Measure.** G9: time ducked, time ducked on the move, taps a minute. G1 not under its value before.

### E4. Sound

**Today (read).** A bot hears steps over 150 units a second, a ladder, a shot, a reload, a plant and a defuse.
It does not hear a landing, a grenade's bounce, a door, a change of weapon or a scope. The core makes no event
for a step or a landing: the page makes those sounds itself. A blind bot hears nothing (`senses.js:188`). A bot
walks the last 500 units of 40% of its ways, and runs the rest. (docs) In a wait near an enemy the players creep
27% of the time against 11%.

**Do.** Fix the blind bot's ears. The core gives the events of a landing, a bounce and a door, and the frame
carries them. A bot walks where an enemy can hear it, and runs when shots cover its steps or the clock is short.
At a narrow place a bot stops for a second and listens.

**Measure.** G9: the speed bands before the first sight.

### E5. The hands

**Today (read).** A reload: the clip under half, 1.5 s after the last sight, anywhere (`brain.js:267`). The
knife in the hand: 5% of the time against 18% (docs). No scope before a peek. Nothing in the freeze time.

**Do.** After a kill: one step out of the line, then the reload. No reload with an enemy heard near. The knife
or the pistol on a long safe run. The fast change of weapon after an AWP shot. The habits of the freeze time for
fatalbot: the duck taps, the change of weapon, a spray.

**Done** 2026-12-02 (`docs/measures/2026-12-02-feet-and-knife.md`): the step out of the line after the last shot
of a fight; the feet of a reload in a fight (to cover, else to a side and back); the knife on a calm run by the
share of the run time (`knifeRun`), with the gun back before the point, at a sign of an enemy near and out of
the bot's own part of the map; the knife or the pistol on each run of a bot with a sniper rifle (taken back on
2026-12-03, section 1h). **Done in part** 2026-12-03: the pistol after an AWP shot at an enemy near.
**Open:** the reload in a quiet moment still starts anywhere, also with an enemy heard near; the fast change of
weapon after an AWP shot far away; the freeze time.

**Measure.** G9: the reload after a kill, the knife share.

### E6. Flashbang, smoke, and a blind bot

**Today (read).** Teammates turn away from a flashbang of their own team. An enemy's grenade is not in the
frame. A blind bot walks on. Smoke blocks the sight, and no path goes round it.

**Do.** `frame.grenades` (spec 02, section 7). A bot turns away from a flashbang that it sees in the air. A
blind bot stops, or goes back to cover; by habit it fires at the place where it saw the enemy last. Smoke costs
a path more, and a bot waits at its edge or fires through it at a known place.

**Measure.** G9: the turn before a burst. The shots with no enemy in sight, against the players'.

### E7. Grenades with a purpose

**Today.** (read) Only the mined lineups, off by default: one a bot a round, from a stand, with 0.8 s to draw.
The page gives no lineups, so no bot throws there (`fatal.js:25-28`). (docs) With the lineups G1 fell from 74.5%
to 59.4%: "the stop for the throw costs more than the grenade gives". The players throw 9.5 grenades a round on
de_dust2.

**Done** 2026-12-22 (docs/measures/2026-12-22-grenades.md): the HE and the flashbang on the run, at a call of the team or
where the teams meet, with no lineup and no stop.

**Do.**

1. The throw with a jump.
2. A flashbang for the partner's entry (D1), a smoke to cross a way or to cut a site off.
3. The lineups at the second of the plan, and the page gives them.

**Measure.** Grenades a round against the players'. The share of entries with a flashbang in the 2 s before.
G1 with the grenades not under G1 without.

### E8. The aim: what is left (docs, the players' aim of 2026-11-10)

- Pistol: 35 to 47% of the kills by a shot to the head against 57.3%.
- Sniper: 16 to 25% against 12.2%. The bot is too good.
- Shots 9 to 12 of a burst: 13.5 to 21.6 units under the head against 33.8. The bot holds a long spray too well.
- The view that follows an enemy behind a corner ("the aimbot is obvious", owner, 2026-11-13) is not changed and
  has no measure. **Changed in part** on 2026-12-02: an enemy that comes back takes a short reaction, and the
  arena measures the view on a hidden enemy (4.4% of the calm time within 3 degrees of its head before, 4.1%
  after; the recorded players 3.7%). The hold near the place where the enemy comes out (`watch.js holdOf`) went
  back on 2026-12-03 by the owner's ruling.

### E9. The spread of skill, and a difficulty

Tremor, hand time, view field and hearing get a spread, or a measure. A difficulty is a part of the players'
spread (the lower third, the middle, the upper third). It is never a hand faster than a player's.

## 9. Stage F: the game core

In csbih-player (`docs/fatalbot-roadmap-game-core.md`).

## 10. Stage G: the goldsrc host

Built on 2026-12-08. The AMXX plugin and the local Node service run the brain on Public #1.
See `hosts/goldsrc/README.md` for the limits and spec 01, section 5 for the design.

## 10a. Stage H: the same as 1.6, what a player sees and hears

In csbih-player (`docs/fatalbot-roadmap-game-core.md`).

## 11. What was tried and taken back: do not repeat it the same way

| Tried | Result | What it needs first |
|-------|--------|---------------------|
| Mined plans as formations | 48.4% against plain; inferno 9 of 24 | D1, D6 |
| Grenade lineups from a stand | G1 74.5% to 59.4% | E7, item 1 |
| CTs hunt when two ahead | Ts +5.6 points | D1, E2 |
| A duck and a creep in a near wait | duck: 14 of 96 rounds lost | E3, item 2 |
| Every standing bot makes way | 12 of 240 rounds lost | A4 |
| 0.6 of the moving fights on the full run | G1 down 6.8 points | the range of the players' run shots |
| A jump at a post to catch up the count | the first death a CT in 68% | none: stays out |
| Mined CT setups | 20 of 48 against 31 | D4, items 3 and 4 |
| CT posts at a corner, and floors behind it (2026-12-23, three forms) | Ts +5 to +9 points, de_inferno 45% to 64-67% | a look out of the corner at the right moment: a sound, a call |
| A CT waits for the next one before a planted bomb (2026-12-23, two forms) | 2 CTs against 2 Ts: 38.3% against 39.0% | none: the CTs come 1.4 s apart now |

## 12. Small faults that can go at any time

- A blind bot is deaf (`senses.js:188`).
- `Team.deaths` and `deathsAt` have no reader (`team.js:95`). **Done** 2026-12-02: `walk.js dangerOf` reads them.
- `plan.rotate` never clears (`plan.js:193`).
- The walk pitch is 0 on a ramp (`walk.js:164`).
- `duckShare` of a profile has no reader.
- The events before a bot joins are lost (`hosts/csbih/adapter.js:218-221`).

## 13. Questions for the owner

1. **A3.** Moved to csbih-player (`docs/fatalbot-roadmap-game-core.md`).
2. **Look with no gain.** The duck tap, the habits of the hands and the radio move no gate of strength. Do they
   stay on the owner's word, as the step between bursts did, or only with G9? Answered for the duck tap on
   2026-11-13: the owner asked for it and merged it, and G1 did not move over 32 seeds.
3. **D2.** Calls with a delay and a place make the bots more fair and maybe weaker against the reference bots.
   Is a lower G1 right for that? Still open. The branch `knowledge-2026-12-02` gives a call a rough place, and
   worked to this condition: a little lower G1 is right when G7 moves toward the players' range and G3 to G6
   hold. The measure (`docs/measures/2026-12-02-knowledge.md`): G1 lost 1.0 point with an error of 2.1, G3 to G6
   hold, the time to the first shot moved a little toward the players, and the crosshair error at the first sight
   did not: it moved away from them. The owner decides. The delay of a call is not built.
4. **D9.** Who writes the names of the places of each map?
5. **B3.** Moved to csbih-player (`docs/fatalbot-roadmap-game-core.md`).
6. **C1.** Closed: the data is there.
7. **The drift of the aim.** Answered on 2026-12-23: half (`drift: 0.5`). The wander of the crosshair goes 16% of the way from the
   old hand to the players' (43% with 1), and fatalbot wins 61.3% against recorded teams (55.9% with 1, 65.0% with none)
   (`docs/measures/2026-12-23-situations.md`).
