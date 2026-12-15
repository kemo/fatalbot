# 2026-12-15. Team roles and distance to a teammate

Base `79d1783` (PR #2). The csbih host used csbih-player `b9e3d55`, the built maps and the player model.
Both runs used the same motor profile. The change gives each bot a preference for going first.
The team uses it to assign roles. Spec 03 section 6 gives the rules.

## Distance at second 16 and self play

Run on both trees. On the base use the new `hosts/csbih/rounds.js` for the distance measure only.
The recorded rounds come from the cache of `tools/strategies.js`. Set `CSBIH_PLAYER` to the player checkout.

```sh
for map in de_dust2 de_inferno de_nuke de_train; do
  for seeds in 1,2 3,4; do
    node tools/rounds.js --maps "$map" --rounds 12 --seeds "$seeds" --json "$map-$seeds.json"
  done
done
```

Use `shapeTable` on all the bot shapes together and on one copy of each map's recorded shapes.
A side with five alive at second 16 gives five distances to the nearest teammate, with height.
This is a straight line. A wall can make the walk longer. The share outside the sites uses all living
CTs at second 16. It uses level distance and gives each round the same weight.

| Measure | 10,814 recorded rounds | 192 before | 192 after |
| --- | ---: | ---: | ---: |
| Rounds with five Ts alive | 8,168 | 165 | 167 |
| T median distance | 275 | 114 | 228 |
| T with a teammate within 400 units | 65.8% | 91.8% | 78.8% |
| Rounds with five CTs alive | 8,302 | 165 | 136 |
| CT median distance | 591 | 489 | 617 |
| CT with a teammate within 400 units | 32.0% | 41.6% | 33.1% |
| CT further than 800 units from every site | 46.0% | 16.6% | 27.3% |
| G2 T wins | 50.7% | 58.3% | 53.6% |
| G4 rounds with a plant | 44.0% | 56.3% | 52.1% |
| Median first entry by a T | 34 s | 28 s | 26 s |
| Median plant | 48.5 s | 41 s | 39.3 s |

I used seeds 1 and 2 to choose the distances. A first trial with waiting places 240 units apart
gave a T median of 199. The CTs spread too far (832). With 320 units and one wide post per site,
the medians were 242 and 872. I kept 320 and required a teammate within 960 units for a wide post.
That gave 235 and 638.

On seeds 3 and 4 alone, the T median went from 129 to 221 and the CT median from 506 to 594.
Plants went from 58.3% to 52.1%. T wins stayed at 59.4%. The gain in balance did not repeat.
The earlier entries and plants need work. Fewer CTs have five alive at second 16. This can change
which rounds enter the distance measure.

| Map | T median before / after | CT median before / after | T wins before / after |
| --- | ---: | ---: | ---: |
| de_dust2 | 129 / 242 | 584 / 646 | 90% / 77% |
| de_inferno | 72 / 238 | 387 / 800 | 60% / 42% |
| de_nuke | 131 / 205 | 252 / 277 | 29% / 44% |
| de_train | 161 / 234 | 581 / 699 | 54% / 52% |

On de_inferno the CTs spread too far (recorded median 557). On de_nuke they stay too close (538).
On de_dust2 only 12% of the CTs are outside the sites at second 16 (57% in the recordings).

## Against the reference bots

Use a separate output directory for each tree.

```sh
for map in de_dust2 de_inferno de_nuke de_train; do
  node tools/arena.js --a fatal --b ref --maps "$map" --rounds 8 --seeds 1,2 --sides both --aim --json "$dir/$map.json"
done
node tools/compare.js before/de_*.json -- after/de_*.json
node tools/sum.js after/de_*.json
```

| Measure | Before | After |
| --- | ---: | ---: |
| G1 fatalbot wins | 83/128 (64.8%) | 91/128 (71.1%) |
| G3 time at a wall | 0.26% | 0.38% |
| G3 time stuck | 0.29% | 0.49% |
| G4 plants by fatalbot as T | 81.3% | 60.9% |
| G4 time ran out with no kill | 0 | 0 |

One seed gained wins and one lost wins. The error of the paired difference was 12.5 percentage points.
The two seeds do not establish a gain in strength. Both G3 measures got worse. The reference bots
had 1.08% at a wall and 3.03% stuck in the second run. On de_nuke the longest wall spells for
fatalbot were a hunt (11.8 s) and a run with the bomb (10.2 s), both on seed 2.
The maps ran together, so I did not compare CPU times.

Keep the change for the closer spacing measures and G4. The tests cover the plan that each host sees.
The runs used the csbih host. I did not test a live GoldSrc server or ask players to judge the bots.
