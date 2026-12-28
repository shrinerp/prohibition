# Getaway chase balance

How hard the chase is meant to be, the numbers that make it so, and how to re-measure after changing one. Written for issue #152.

**Read this first:** every figure here comes from scripted drivers (`tests/helpers/chaseDrivers.ts`), not from people. Treat the rates as a guide to shape — which vehicle, load and heat are harder — not as predictions.

The scripted drivers have been wrong once already. The first tuning was played on staging and found too easy: the player outran the police, who kept wrecking themselves in traffic. The drivers had not shown that. Police were then made slightly faster and taught to steer around traffic; the figures below are from after that change, and it has not been played since.

## Design

- **Police are matched to the vehicle.** Their top speed is a share of the fleeing vehicle's own empty top speed: 84% at zero heat, rising to 99% at 100 heat. A faster vehicle is not an easier escape; every vehicle faces the same pressure.
- **Cargo is the price of running.** A full load cuts top speed to 82%, so police are faster than a fully loaded vehicle at any heat — only just at zero heat, where a half load still outruns them. Dumping crates makes the vehicle faster and knocks out the police car that hits them. Escaping at high heat means choosing how much to throw away.
- **Mistakes add up.** Police sit about 12 m behind for the whole chase and steer around traffic, so every crash puts one on the bumper. With two or three cars chasing, the ones on the flanks can still be led into traffic. The meter takes 6 seconds to empty, so two crashes close together are usually the end.
- **The road has to be driven.** Bends push the car outward hard enough that an unsteered car leaves the road, the verge costs 60% of top speed, and police follow onto it.

## Targets

| Driver | Low heat (under 35) | Mid heat (35–69) | High heat (70+) |
|---|---|---|---|
| Does not steer | 0% | 0% | 0% |
| Clean driving, empty vehicle | 95%+ | 90%+ | 85%+ |
| Careful with a full load (dumps only when nearly caught) | 95%+, a crate or two lost | 65–85% | 15–70% (truck lower) |
| Dumps freely with a full load | 95%+ | 65%+ (truck 45%+) | 60%+ (truck 35%+), losing a third to a half of the load |
| Novice, any load | 55%+ | 15–75% | 5–55% (truck under 10%) |

Per vehicle, the aim is the same rates for all four. The truck is the exception at mid and high heat: it needs many more crates thrown to gain the same speed, so a loaded truck is the hardest thing to get away in.

For comparison, the dice escape 28% of the time at any heat and never cost cargo.

## Measured

Escape % at empty / half / full load, small and major cities pooled, 50 chases per figure. The number in brackets is crates lost at full load.

| Vehicle | Heat | Does not steer | Novice | Careful | Dumps freely |
|---|---|---|---|---|---|
| Workhorse (16) | 10 | 0 / 0 / 0 | 58 / 100 / 90 | 100 / 100 / 98 (2.1) | 100 / 100 / 100 (3.9) |
|  | 45 | 0 / 0 / 0 | 16 / 70 / 60 | 96 / 100 / 78 (3.3) | 96 / 100 / 68 (7.2) |
|  | 85 | 0 / 0 / 0 | 10 / 32 / 20 | 98 / 48 / 32 (6.3) | 98 / 82 / 64 (7.6) |
|  | 100 | 0 / 0 / 0 | 14 / 24 / 12 | 98 / 48 / 26 (6.9) | 98 / 86 / 64 (7.7) |
| Roadster (10) | 10 | 0 / 0 / 0 | 78 / 98 / 88 | 100 / 100 / 98 (1.2) | 100 / 100 / 100 (3.9) |
|  | 45 | 0 / 0 / 0 | 32 / 68 / 66 | 94 / 98 / 78 (3.3) | 94 / 100 / 90 (4.9) |
|  | 85 | 0 / 0 / 0 | 18 / 40 / 22 | 94 / 82 / 20 (6.1) | 94 / 96 / 86 (5.7) |
|  | 100 | 0 / 0 / 0 | 16 / 52 / 22 | 94 / 70 / 34 (5.8) | 94 / 90 / 82 (6.0) |
| Truck (28) | 10 | 0 / 0 / 0 | 88 / 100 / 100 | 100 / 100 / 100 (3.1) | 100 / 100 / 100 (6.8) |
|  | 45 | 0 / 0 / 0 | 32 / 54 / 34 | 94 / 88 / 68 (5.9) | 94 / 94 / 46 (10.8) |
|  | 85 | 0 / 0 / 0 | 6 / 6 / 0 | 88 / 38 / 16 (7.2) | 88 / 70 / 36 (12.1) |
|  | 100 | 0 / 0 / 0 | 8 / 4 / 0 | 88 / 30 / 6 (7.5) | 88 / 70 / 36 (11.4) |
| Whiskey Runner (6) | 10 | 0 / 0 / 0 | 66 / 100 / 96 | 100 / 100 / 100 (1.0) | 100 / 100 / 100 (2.1) |
|  | 45 | 0 / 0 / 0 | 38 / 64 / 72 | 98 / 98 / 84 (1.8) | 98 / 100 / 98 (2.8) |
|  | 85 | 0 / 0 / 0 | 12 / 52 / 46 | 96 / 88 / 66 (2.7) | 96 / 100 / 78 (3.2) |
|  | 100 | 0 / 0 / 0 | 6 / 40 / 38 | 96 / 90 / 72 (2.4) | 96 / 64 / 84 (2.9) |

Things the table shows that are not intended:

- **Loaded truck at high heat** is below the other vehicles (36% dumping freely, against 64–86%). Left as is: closing the gap needs a rule change, such as the truck throwing two crates at a time, rather than a constant.
- **An empty vehicle is harder for a novice than a half-loaded one** (for example 16% against 70% for the Workhorse at heat 45). With nothing to throw, a weak driver has no way to shake a police car off after a crash.
- **Police do not slow down for a truck.** After play on staging, a loaded truck at low heat was being reached only about twice a run, costing two crates. Police now have a minimum speed (`policeMinSpeed`, 22.8 m/s), which only the truck is slow enough to meet: they are 18% faster than a full truck at any heat, up from 4% at low heat. Measured with a full truck and the careful driver: police reach it about 3 times a run at heat 10–25 instead of 2 (3.4 crates lost, was 2.5), and escapes at heat 40–55 fall from about 75% to about 50%. The rows for the truck in the table above predate this.
- **The minimum stays under the truck's empty speed (23.6 m/s) on purpose.** A driver with nothing left to throw must still be able to get away. A higher minimum was tried (26 m/s) and an empty Workhorse or truck could never escape.
- **Police brake as they arrive** (`copApproachBase`, `copApproachPerMetre`, `copDropBack`). A police car closing much faster than the player used to sail past and spend a quarter of the chase in front, where it cannot catch anyone. It now slows on the way in and drops back if it does get ahead.
- **Dumping freely sometimes does worse than driving carefully** at mid heat (Workhorse and truck, full load). The scripted driver throws crates before it needs to; a person would not.
- **Heat 85 and heat 100 play almost the same.** Most of the difficulty arrives with the third police car at 70.

## The roadblock

From 50 heat the match road has a police roadblock at 890 m (`BLOCK` in `src/frontend/src/chase/roadblock.ts`). It was tuned to change *how* the last stretch is driven, not how often a chase is won. Escape % at empty / half / full load, small and major cities pooled, 50 chases per figure:

| Vehicle | Heat | Novice, no roadblock | Novice, roadblock | Careful, no roadblock | Careful, roadblock |
|---|---|---|---|---|---|
| Workhorse | 50 | 16 / 84 / 50 | 24 / 78 / 38 | 96 / 100 / 82 | 96 / 98 / 60 |
|  | 85 | 10 / 34 / 16 | 20 / 46 / 6 | 98 / 48 / 32 | 98 / 74 / 36 |
|  | 100 | 14 / 22 / 10 | 20 / 36 / 12 | 98 / 48 / 24 | 98 / 70 / 30 |
| Roadster | 50 | 14 / 68 / 60 | 28 / 70 / 44 | 94 / 96 / 80 | 96 / 98 / 96 |
|  | 85 | 6 / 34 / 12 | 20 / 34 / 10 | 94 / 82 / 20 | 94 / 84 / 60 |
|  | 100 | 8 / 36 / 14 | 16 / 48 / 10 | 94 / 70 / 34 | 94 / 72 / 24 |
| Truck | 50 | 10 / 60 / 32 | 10 / 50 / 12 | 88 / 86 / 50 | 94 / 84 / 36 |
|  | 85 | 6 / 4 / 2 | 6 / 10 / 0 | 88 / 38 / 12 | 94 / 60 / 10 |
|  | 100 | 6 / 6 / 4 | 4 / 2 / 0 | 88 / 30 / 10 | 94 / 34 / 8 |
| Whiskey Runner | 50 | 18 / 70 / 54 | 34 / 66 / 70 | 98 / 100 / 84 | 96 / 98 / 84 |
|  | 85 | 4 / 48 / 40 | 6 / 52 / 64 | 96 / 88 / 66 | 92 / 94 / 70 |
|  | 100 | 6 / 34 / 34 | 8 / 34 / 68 | 96 / 90 / 76 | 92 / 96 / 78 |

What moved it, in the order it was found:

- **Police crawl round the block** (`copPassSpeed`, 15.5 m/s). This is the main dial: at 13 the roadblock was worth ten points of escape at high heat, at 18 it cost an empty truck half its escapes. Each police car takes its own line on the verge (`copVergeSpread`) so one dropped crate does not stop all three.
- **The open verge is quicker than open country** (`vergeSpeed` 55% against `offRoadSpeed` 40%). At 40% the motorcycle, which can only go round, was caught there about half the time.
- **Traffic on the far side is held well back** (`trafficHeldBeyond`, 68 m). Held close, it stood exactly where a driver comes back onto the paving.
- **Ramming keeps 60% of speed through the gap and 40% through the side of a car.** A full load is still the hard case: the full Workhorse and truck at heat 50 are the figures that fell most.
- **A full roadster cannot reach its ramming speed** (55 mph against 60). It has to throw about half its load or go round. Intended, like the full truck at the river.

The scripted drivers ram when they are comfortably over the speed and otherwise go round; they never hit the officer. The figures elsewhere in this file were measured before the roadblock, so at heat 50 and above read them alongside this table.

## Fighting back

A police car level with the player can be struck (`SHOVE` in `chase/constants.ts`). First contact at more
than 2.6 m/s sideways is a blow: the police car is thrown 2 to 3 metres sideways, the player bounces
back, keeps 90% of their speed and takes 0.2 on the meter. Slower contact is a lean, which pushes the
police car and costs 2 m/s of speed a second. A police car that ends up 1.5 m past the edge of the
road within 0.7 s of either has been run off it and is out for 2 seconds (a crate stops one for 3).
Police level with the player back away at no more than 2 m/s, so a swing connects in under a second.

It is meant as an option with a price, not a way out. The first version (5% speed, no meter cost,
0.9 m past the edge, 3 s out) took a full roadster at heat 100 from 27% to 89% and was thrown out.
The drivers below are the usual careful one and `brawlingDriver`, who is the same but swings at any
police car level with it on the verge side, every time, with perfect timing: an upper bound on what a
player gets from fighting. 100 chases a figure, small and major cities pooled.

| vehicle | heat | careful, half load | fights, half load | careful, full load | fights, full load |
|---|---|---|---|---|---|
| workhorse | 45 | 100% | 100% | 78% | 77% |
| workhorse | 85 | 81% | 87% | 35% | 21% |
| workhorse | 100 | 76% | 81% | 29% | 17% |
| roadster | 45 | 98% | 98% | 86% | 86% |
| roadster | 85 | 80% | 78% | 54% | 66% |
| roadster | 100 | 76% | 74% | 25% | 55% |
| truck | 45 | 80% | 80% | 49% | 49% |
| truck | 85 | 61% | 69% | 5% | 9% |
| truck | 100 | 45% | 72% | 6% | 12% |
| whiskey_runner | 45 | 100% | 100% | 86% | 86% |
| whiskey_runner | 85 | 94% | 94% | 76% | 78% |
| whiskey_runner | 100 | 96% | 96% | 80% | 80% |

Fighting helps most where a chase is lost in its last hundred metres with police alongside (a full
roadster or a half-loaded truck at heat 100), and hurts where speed is what is short (a full pickup).
At heat 45 and below the police are rarely level for long enough to matter. The scripted drivers that
do not fight on purpose are within a few points of where they were before the change.

## Decisions

- **Heat for escaping in a chase: +10** (`CHASE.escapeHeat`). The dice stay at +5. A chase is won far more often than a dice roll, so it costs more heat, and repeated chases push a player toward three police cars.
- **Dice odds: unchanged** (9 or higher on two dice, 28%). They are not a trap: at high heat they are close to what a weak driver manages, they never cost cargo, and they add less heat. They are not the better option either: clean driving beats them at every heat.
- **Being caught: unchanged** (2 seasons in jail, heat +25), the same as the dice.

## The numbers

Speeds live in `src/game/chase.ts` (`CHASE`) and are copied in `src/frontend/src/chase/constants.ts`; `tests/chaseSim.test.ts` fails if the copies differ. How the chase plays lives only in the frontend (`CHASE_SIM`), because the server never re-runs a chase.

| Constant | Was | Now | Why |
|---|---|---|---|
| Police speed | 23 m/s + 0.06 per heat, for every vehicle | 84% of the vehicle's empty top speed + 0.15 points per heat (first tuned to 80% + 0.18) | A Whiskey Runner used to outrun police without steering; an empty truck could not escape at high heat. Raised after play on staging found police too slow |
| Police and traffic | Dodged only a car dead ahead within 18 m | Look 0.9 s ahead and take the nearest clear line (`copLookAheadSeconds`) | Police wrecked themselves in traffic once or twice a chase, so they were rarely close |
| `policeMinSpeed` | none | 22.8 m/s | A loaded truck was barely pressed at low heat. Kept under the truck's empty speed so an empty truck can still escape |
| `fullLoadPenalty` | 16%, plus 0.2% per unit | 18%, no per-unit part | The per-unit part punished the truck twice |
| `escapeHeat` | 5 (shared with the dice) | 10 | See Decisions |
| `catchUpGap` | 70 m | 12 m | Police hung back out of reach, so crashes cost nothing |
| `meterFillSeconds` / `meterDrainSeconds` | 3.6 / 3 | 4 / 6 | Lets repeated crashes add up |
| `curvePush` | 1.8 | 3 | An unsteered truck stayed on the road |
| `offRoadSpeed` | 55% | 40% | The verge was a usable route |
| `copLatLimit` | 4.4 m | 9.5 m | Police could not reach a car on the verge, so it could not be caught there |
| `dumpCooldown` | 0.45 s | 0.25 s | A loaded truck could not shed crates fast enough to matter |

## Re-measuring

```bash
npx vitest run tests/chaseBalance.test.ts                  # the guard rails (about a second)
CHASE_REPORT=1 npx vitest run tests/chaseBalance.test.ts   # prints the table above (about a minute)
```

`tests/chaseRoadblock.test.ts` holds the roadblock to the same standard: every vehicle has a way past, and with it out a careful driver still escapes at least three times in four.

`tests/chaseBalance.test.ts` fails if an unsteered car ever escapes, if any vehicle cannot escape with clean driving at heat 0, 50 or 100, if a full load cannot be driven away at low heat, or if high heat stops costing cargo.

## Still to do

- Play it again. The faster, traffic-aware police have not been driven by a person.
- Check the rates against real results once players have used it, and retune from those.
- Character-class effects on the chase are not implemented.
