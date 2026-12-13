# 2026-12-12: the sites by the way, the view field of a screen, and the sight through windows

Branch `phases-2026-12-12`, base `332081d`. The audit of csbih-player of the same day
(`docs/audits/2026-12-12-game-parity-and-play.md` there) found the faults FB-3, FB-4, FB-7 and FB-11.

| Commit | What | Effect wanted |
|--------|------|---------------|
| `46b1a22` | A point belongs to the site with the shortest way, and not to the nearest one in a straight line (FB-3) | the CTs of de_nuke go to the right floor |
| `98c1fe3` | The view field is that of a screen: 53 degrees to each side, 70 before. A shot from behind turns the view and is no target until the enemy is in it (FB-7) | fair play (G6), with no target for G1 |
| `8136294` | A bot of csbih-player sees through a window that a player sees through (FB-4) | sight like that of a player |
| `b36d640` | The count of knives of a hand stays over a change of the controller (FB-11) | none in the arena |

## 1. The arena

```sh
CSBIH_PLAYER=<tree of ae046dd> node tools/arena.js --a fatal --b ref --maps <maps> --rounds 12 --seeds <1 to 32> \
  --sides both --aim --json <file>
node tools/compare.js before/*.json -- after/*.json
```

32 seeds, 768 rounds a map. The error is of the difference seed by seed. "Before" is the run of `e923e9b` in
`2026-12-12-parity-and-searches.md`.

| Run | de_dust2 | de_inferno | de_nuke | de_train | All |
|-----|----------|------------|---------|----------|-----|
| before | 67.4% | 73.3% | 74.2% | 74.3% | 72.3% |
| the sites (`46b1a22`) | not run | 73.6% | 76.7% | not run | |
| the view field (`98c1fe3`) | 67.3% | 76.4% | 77.9% | 73.0% | 73.7% |
| the windows (`b36d640`) | not run | 76.4% | 78.0% | not run | |

- The view field with the sites against the run before: G1 +1.3 points (error 1.2), lower in 13 of 32 seeds. G2 55.7% to
  54.6% (-1.1, error 1.3).
- The sites alone: de_nuke +2.5 (error 2.2), all of it as the CTs (+4.9, error 4.5); de_inferno +0.3 (2.0). The Ts play
  the same match to the last shot, because only the CTs ask for the site of a point that is not theirs.
- The windows: de_nuke +0.1 and de_inferno 0.0 against the view field alone. de_inferno has no such window.
- No step is two errors away from the one before. The direction is right, and the sum says that none of them costs strength.
- G3 stuck 0.35% to 0.34%, at a wall 0.24% to 0.23%. G4, plants as the Ts 76.8% to 76.3%. Rounds that end on the clock 17 to 13.

The aim (G7), about 12,000 kills a run: the smaller field moves nothing.

| Run | Error at the first sight, p50 / p90 | Sight to the first shot, p50 / p90 | Error at the first shot, p50 |
|-----|-------------------------------------|------------------------------------|------------------------------|
| before | 8.2 / 37.6 deg | 0.35 / 0.94 s | 2.2 deg |
| the view field | 8.1 / 36.7 deg | 0.35 / 0.95 s | 2.2 deg |

## 2. Fair play (G6)

An enemy on a flat floor with no wall, 16 seeds (`back-sight.mjs` in `.cache/agent-scripts/parity-2026-12-12/` of
csbih-player, outside git).

| The enemy | Before | After |
|-----------|--------|-------|
| stands 60 degrees to the side | a target at once | no target |
| stands 50 degrees to the side | a target | a target |
| fires one shot from 1,000 units behind | a target after 0.00 s, the trigger after 0.85 s | 0.30 s and 1.00 s: the bot turns first |
| fires one shot from 1,300 units behind | a target | no turn and no target |

A player's screen of CS 1.6 shows 45 degrees to each side at 4:3 and 53 at 16:9. The bot has the wider one.

## 3. Not measured

- **The real server.** The host of the server traces with the game's own line, which windows stop or not as the game
  decides. The change of FB-4 is in the host of csbih-player alone.
- A bot still has no way through a window or a vent that breaks: the graph has none.
