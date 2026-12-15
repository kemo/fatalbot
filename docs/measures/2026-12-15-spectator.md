# Spectator checks, 2026-12-15

Start at d6f9e16. Each row includes the rows above it. Use the same default profiles for both teams.

```sh
npm test
node tools/arena.js --a fatal --b ref --maps de_dust2,de_inferno --rounds 6 --seeds 1,2 --sides both --aim
```

The sample has 48 rounds per row. One win changes G1 by 2.1 points. Other work ran during the tests.
Use G5 to check the budget only. The last column counts time within 3 degrees of a hidden player
outside a fight. The tests in test/spectator.test.js check the individual cases.

| Change | Wins | Plants | Wall | Stuck | ms per 10 bots | Hidden |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Start | 75.0% | 62.5% | 0.0% | 0.1% | 0.090 | 4.7% |
| Incoming path | 70.8% | 77.1% | 0.2% | 0.1% | 0.083 | 4.3% |
| Run and pickup | 66.7% | 77.1% | 0.2% | 0.1% | 0.086 | 4.2% |
| Covered posts | 60.4% | 77.1% | 0.3% | 0.2% | 0.095 | 4.0% |
| Shared walk | 77.1% | 75.0% | 0.2% | 0.1% | 0.104 | 4.0% |

## Mark 6

For two test sounds below A, the old view went up to a ledge on a path with a one-way drop.
The new view goes down 8 and 2 degrees. The test supplies an estimate because the trace did
not record the sound. G7 time on hidden players fell. Wins fell by two and wall time increased.

## Mark 3

The old CT walked for 4.69 s in the test from the observed origin. The new CT starts use
at 2.81 s with the last T dead on the second tick. It holds use to the end. A visible test item
96 units away stays on the floor in the old run. The CT takes it in the new run. The slot test
checks a change, a lower value and a short deadline. G7 time on hidden players decreased
slightly. Wins fell by two. This sample cannot show a gain in win rate.

## Marks 2 and 5

In the test of the lone player at 10 health, the rear and right rays at the final view
reach 25 and 41 units. They reached 150 and 256 at the recorded stand. The test uses
rounded start coordinates. The five players had one view point before. They now watch
the plant and two entrances. Their assigned destinations stay at least 180 units apart
in a 10 s test. This does not measure gaps during travel. Median G7 error at first sight
fell from 8.8 to 7.4 degrees. There were three fewer wins, more stands and more wall time.

## Mark 4

In the first 0.35 s of the test on the B ramp, the three followers used up to 60 units
across the path. The same test on d6f9e16 gave 17 units. This excludes the leader who
started to turn. All four passed the bend. The test of a path with no floor at either
side checks that the follower waits for a gap and resumes. Stuck time fell from 0.2%
to 0.1% in the arena.

## Repeat with two more seeds

At the start and with all changes, repeat the arena command for seeds 3 and 4.
Save each run with `--json` and combine each pair with
`node tools/arena.js --sum seeds12.json,seeds34.json --stands 2`.

| 96 rounds per version | Wins | Plants | Wall | Stuck | Stand | ms per 10 bots |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Start | 66 | 67.7% | 0.1% | 0.2% | 6.8% | 0.087 |
| All changes | 78 | 75.0% | 0.1% | 0.1% | 11.4% | 0.106 |

The win share increased in this sample. The plant rate moved away from the G4 target.
Most of the extra stand time came from posts. Time in stands of at least 6 seconds
at a post rose from 2.8% to 7.1% of time alive. Watch for long holds in more games.

## Review of PR 4, 2026-12-15

Use the same arena command above with seeds 1 and 2. The baseline is 982c077, the shared walk row.
Each test uses the same local level as the earlier spectator tests.

With three seconds left, the CT used to cancel its escape when the last T died.
It now keeps the escape goal. At eight seconds it finishes with a kit and leaves without one.
The item test used to lose the reservation in the air. It now keeps it through landing,
changes the occupied slot on the ground and releases the reservation. All 211 tests passed.
Wins went from 37 to 38 of 48. Wall and stuck time stayed at 0.2% and 0.1%.
Time per tick of ten bots went from 0.104 to 0.084 ms. A single win is within sampling noise.

The post changes keep the plant assigned at 2.01 s in the two-player test. A second T takes
the view when the first leaves. Escape, a defuse check and free time release all three claims.
The test at B uses the routes from the CT spawn. The plant watcher's post moved from 163
to 458 units from the predicted approach in the clearance test. If the level has no clear
post with enough space, a position near an approach still takes a penalty.

After 24fb300, the post changes kept 38 wins in 48 rounds on seeds 1 and 2. Wall time went
from 0.2% to 0.1%, stuck time from 0.1% to 0.2% and plants from 75.0% to 72.9%.
All 217 tests passed with the local levels.

The same repeat with seeds 3 and 4 gives 96 rounds per build. Relative to 982c077, the
review changes moved wins from 78 to 74, plants from 75.0% to 69.8% and stands of at least
six seconds from 11.4% to 12.9%. Wall and stuck time each stayed at 0.1%. Time per tick
of ten bots went from 0.106 to 0.086 ms. The sample does not establish a change in strength.
