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
