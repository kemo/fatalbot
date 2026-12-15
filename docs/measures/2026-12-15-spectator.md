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

## Mark 6

For two test sounds below A, the old view went up to a ledge on a path with a one-way drop.
The new view goes down 8 and 2 degrees. The test supplies an estimate because the trace did
not record the sound. G7 time on hidden players fell. Wins fell by two and wall time increased.
