# The goldsrc host

This host joins the brain to a real CS 1.6 server. The owner chose the form on 2026-12-08: fake clients that a
server plugin makes, and the brain in a Node service beside the server. It runs on Public #1 of gamerz.ba: one team
of fatalbot against the server's own bots (zBot of ReGameDLL), all the time, to measure the two.

| Part | Where | What it does |
|------|-------|--------------|
| The plugin | gamerz-cs2 `cs16/plugins/gamerz_fatalbot.sma` (AMXX, fakemeta, ReAPI, sockets) | Makes the fake clients, sends the state of the game each 10 ms of game time, moves the bots by the answers (`RunPlayerMove`), buys and switches weapons by client commands |
| The service | `service.js` | A UDP socket on 127.0.0.1; one host for each start of a map |
| The host | `host.js` | Makes the frame of spec 02 from a datagram, answers the ports with the traces of the level, gives back the commands |
| The wire | `wire.js` | The text of the datagrams, both ways |
| The bomb sites | `sites.js` | `bombSites` of csbih-player `bomb.js`, without its imports |

The plugin is AMXX and not a Metamod plugin of its own: the AMXX compiler is in the server image already, and
fakemeta, ReAPI and the sockets module give all that the host needs. A spike on 2026-12-08 proved the parts: a fake
client joins a team, buys, walks and fires; the socket does not block; zBot counts a fake client of a plugin as a
human, so `bot_quota 10` with `bot_quota_mode fill` gives five zBots against five fatalbot players.

## Rules of the plugin

- The plugin never waits for the service. Without an answer for 0.5 s the bots stand.
- `RunPlayerMove` does not set the view of a fake client: the plugin sets `v_angle` and the model angles before each
  move. Without this the bots fire at yaw 0.
- The walk key and the weapon's speed are made in `wire.js commandLine`, as the client does it (csbih-player
  `pmove.js wish`).
- The bots carry the info key `*fb`. `gamerz_bots` leaves their names alone; stats, the join webhook, the gate and the
  aim log skip all bots.
- T and CT by turns, a map each, and the teams change sides at the halftime of the map (half of `mp_timelimit`).
- A map that the service does not play (no level, or `FATALBOT_SKIP`, by default `cs_assault`: the brain has no
  hostages): the bots leave, and one bot watches as a spectator so that the map clock runs. An empty GoldSrc server
  runs no frames.
- `gamerz_fatalbot 0` (the default) makes no bot and does no work.
- On a retake server of gamerz.ba (`gamerz_fatalbot_side 3`) the bots play both teams, and the service runs with
  `FATALBOT_RETAKE=1`: each round starts with the bomb planted and nobody buys, so a CT never saves and never runs
  from the blast. A service plays one game at a time: a second game server needs a service of its own.

## Round and event delivery

Install the service before the matching plugin. The service can also read earlier frames without a round number.
In that case a frame in a live round before the first freeze has round number 0. The numbered plugin counts
every round restart, also when the freeze time is zero. Each event has a sequence number and a round. The
plugin keeps up to 128 events and sends the oldest first until the service confirms them. On a longer outage
new events replace the oldest ones. State and commands still travel each frame. A buy goes in three consecutive
commands while the bot can buy. The plugin takes it once for that bot and round.

## The levels

The service reads `hull.bin`, `nav.bin` and `play.json` of each map from csbih-player's build (`FATALBOT_LEVELS`,
`levels16/` first). Each must come from the same BSP as the server's map: on 2026-12-08 the nine bomb maps of
Public matched by MD5. The levels never enter a repository; they go to the server as files.

## What is not built

- The doors and the breakables: the traces of the service take every door as the level file has it (closed). On
  de_nuke and de_train the bots can take an open door as shut.
- `frame.grenades` and `frame.items` (spec 02, section 7).
- Hostage maps.

## The measure

The service writes one JSON line for each round (`FATALBOT_ROUNDS`). `node tools/server-rounds.js <file>` gives the
share of the rounds that fatalbot won, by map and side, without the rounds with a human in them.

## Deploy

`node tools/pack-goldsrc.js <folder>` makes the archive of the service from clean commits of this repository and of
csbih-player. gamerz-cs2 vendors it (`cs16/vendor`, `SHA256SUMS`) and builds the image of the service; SETUP.md
section 23 of gamerz-cs2 has the steps.
