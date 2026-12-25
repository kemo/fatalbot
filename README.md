# fatalbot

fatalbot is a bot for Counter-Strike 1.6. The aim is the best CS 1.6 bot: it plays as a team, it plays like the
players of the time, and it wins fair. One brain plays in two hosts:

| Host | What | State |
|------|------|-------|
| csbih | The game core of csbih-player, in the browser and in Node | built |
| goldsrc | A real CS 1.6 server (HLDS, ReHLDS): an AMXX plugin makes the bots, a Node service runs the brain | built, plays on Public #1 of gamerz.ba: see `hosts/goldsrc/README.md` |

The brain is plain JavaScript (ES modules) with no dependency. A host gives it a frame of the game and a few
queries (ports), and takes a command for each bot. The specifications are in [docs/specs/](docs/specs/README.md).

**What you can run from this repository alone:** the brain and its unit tests. The arena tools, the spectator, the service
of the goldsrc host and the tests on real levels need csbih-player, which is a private repository of the same owner. The
AMXX plugin of the goldsrc host is in a private repository too. To use the brain in a host of your own, write an adapter
for [the host contract](docs/specs/02-host-contract.md).

## Run

Node 22 or newer. No install step: there are no packages.

```sh
npm test                                          # the tests; those that need csbih-player skip without it
node tools/demo-arena.js --map de_dust2 --count 4 # fatalbot in the place of one side of recorded matches
node tools/demo-arena.js --map de_dust2 --count 4 --standins fatal-route   # and as the bot that plays on for a player, on that player's route
node tools/arena.js --maps de_dust2 --rounds 12   # fatalbot against the bots of csbih-player
node tools/arena.js --help
node tools/arena.js --maps de_nuke --stands 20    # and where the bots stand: the stand spells by cause
node tools/sum.js --stands 20 a.json b.json       # one report for the --json files of several runs
node tools/compare.js before/*.json -- after/*.json   # two sets of runs side by side, seed by seed (--side CT: one side)
node tools/arena.js --a fatal --b old@../other-tree   # this brain against the brain of another tree of this repository
node tools/strategies.js --report docs/strategies.md   # the strategies of every recorded match, by map
node tools/players.js                                  # the aim of the recorded players, with spread and error
node tools/bomb-play.js --who players --map de_dust2      # the play about the bomb: the CTs at a dropped C4, the angles of the Ts after a plant
node tools/rounds.js --kinds fatal --by-map            # the shape of the rounds and the buys: the recorded matches beside the bots
```

`tools/arena.js` takes a kind of bot for each team (`--a`, `--b`): `ref` (the bots of csbih-player), `fatal`,
`fatal-plans` (with the plans that `tools/strategies.js` mined for the map), `fatal-nades` (with the lineups of the
map) and `fatal-plans-nades`. The plain `fatal` is the default: the plans and the lineups are options until they
win more rounds than they cost (docs/measures/).

The arenas and some tests need a built checkout of csbih-player: the source in `src/shared/game/`, the levels in
`assets/levels/`, and for the demo arena the timelines in `out/`. They look in `../csbih-player`; set
`CSBIH_PLAYER=/path/to/csbih-player` for another place. Nothing of that checkout is copied into this repository.

## The tests, in order

1. **Against recorded matches** (`tools/demo-arena.js`). fatalbot takes the place of one side of a demo round, with
   the weapons and, if you wish, the hands of the players it replaces. The other side plays its recording until the
   round leaves it. The report gives the rounds that fatalbot won beside the rounds that those players won.
2. **Against the reference bots** (`tools/arena.js`): the bots of csbih-player, both side orders, the same hands.
3. **On a CS 1.6 server**: one team of fatalbot against one team of the server's own bots (zBot), all the time.
   `tools/server-rounds.js` sums the rounds.

The recorded measures are in [docs/measures/](docs/measures/). The strategies of the recorded matches are in
[docs/strategies.md](docs/strategies.md).

## Watch

```sh
npm run spectate                                          # two teams of fatalbot on the top maps, then open an address that it prints
npm run spectate -- --maps de_nuke,de_cbble --half 12     # other maps, a shorter match
npm run spectate -- --no-play                             # the matches that you have, with no new one
node tools/watch.js --map de_dust2 --side T --rounds 8    # then open the address that it prints
node tools/watch.js --demo <id> --side CT --first 16      # another demo, the other side, from round 16
```

`tools/spectate.js` plays a match of two fatalbot teams, "Alfa" and "Bravo", on de_dust2, de_inferno, de_nuke and
de_train side by side (about a minute), and shows them in the TV page of csbih-player at the speed of the game: the
level in 3D, the radar, the first person with the scope, the kill feed, the buys and the scoreboard. A match has two
halves of 15 rounds with a change of sides, the money of the game from the pistol round on, and ends at 16 rounds won.
The page has a free camera, a menu for the player to follow, a jump from round to round and a speed; `?` lists its
keys. Each run adds one match on each map, and the first page of the server lists them all.

`tools/watch.js` plays the rounds of test 1 and shows them in the TV page of csbih-player, at the speed of the game:
the level in 3D, the radar, the first person, the kill feed and the scoreboard. The bots of fatalbot are named
"FatalBot | 1" to "FatalBot | 5", and the page shows "FatalBot" as the tag of that team. The other team keeps its
names: the players of the demo, who stay on their recording until the round leaves it.

The tools write their timelines into `out/spectate/` and `out/watch/` (git-ignored) and start the player's own server
on that folder, on port 3038. csbih-player itself is not changed.

## Layout

```
src/            the brain: pure ES modules, the same files for every host
hosts/csbih/    the adapter for the game core of csbih-player, the Node loader of its levels, the two arenas,
                the recorder that writes played rounds as a timeline of the player, the analysis of the
                strategies of the recorded matches (docs/strategies.md), and the measure of the players' aim
hosts/goldsrc/  the adapter for a real server: the service, the wire and the frame
tools/          the command lines: arena.js, sum.js, compare.js, demo-arena.js, spectate.js, watch.js, strategies.js,
                players.js, rounds.js
test/           node --test
docs/specs/     what the code does and why
docs/measures/  the recorded measures, each with its command line
```

## What "best" means

A claim that a bot is better needs a number. Spec 01 holds the gates. In short:

1. fatalbot wins a match against the reference bots with the same motor profile, on both sides.
2. The Ts win a share of the rounds in the range of the human matches (39% to 54% on the measured maps).
3. A bot stands at a wall or stays stuck no more often than the reference bots.
4. No win comes from a faster hand or from knowledge that a player in its place does not have.
5. The feet and the hand are a player's: the jumps, the strafes, the stop before a shot, the flick of the aim.

## Decisions

1. **The GoldSrc host** (2026-12-08): fake clients of an AMXX plugin, and the brain in a Node service beside the server.
2. **The pace of the Ts** (`a7858e1`): the Ts wait out of sight and go at a second drawn as the players' was
   (docs/measures/2026-11-11-night.md, section 6).
3. **The data of the maps.** The plans and the lineups come from the recorded matches. They name no player. The tools make
   them into `out/`, and they are not in this repository.
4. **The way of a recorded player.** A bot that plays on for a recorded player can keep the route of that player. It leaves
   the route by what it meets itself (spec 03, section 6.3). It does not throw the grenades of that player.

## Licence

MIT, see [LICENSE](LICENSE). This repository holds no file of Valve: no map, no model, no sound and no game binary.
Counter-Strike is a trademark of Valve. This project has no connection with Valve.
