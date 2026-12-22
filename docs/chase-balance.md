# Getaway chase balance

How hard the chase is meant to be, the numbers that make it so, and how to re-measure after changing one. Written for issue #152.

**Read this first:** every figure here comes from scripted drivers (`tests/helpers/chaseDrivers.ts`), not from people. The drivers are consistent in a way players are not, so treat the rates as a guide to shape — which vehicle, load and heat are harder — and expect real players to land lower. No human playtest has been done on these values.

## Design

- **Police are matched to the vehicle.** Their top speed is a share of the fleeing vehicle's own empty top speed: 80% at zero heat, rising to 98% at 100 heat. A faster vehicle is not an easier escape; every vehicle faces the same pressure.
- **Cargo is the price of running.** A full load cuts top speed to 82%, so from about heat 11 upward police are faster than a fully loaded vehicle. Dumping crates makes the vehicle faster and knocks out the police car that hits them. Escaping at high heat means choosing how much to throw away.
- **Mistakes add up.** Police sit about 12 m behind for the whole chase, so every crash puts one on the bumper. The meter takes 6 seconds to empty, so two crashes close together are usually the end.
- **The road has to be driven.** Bends push the car outward hard enough that an unsteered car leaves the road, the verge costs 60% of top speed, and police follow onto it.

## Targets

| Driver | Low heat (under 35) | Mid heat (35–69) | High heat (70+) |
|---|---|---|---|
| Does not steer | 0% | 0% | 0% |
| Clean driving, empty vehicle | 90%+ | 90%+ | 90%+ |
| Careful with a full load (dumps only when nearly caught) | 90%+, almost nothing lost | 75–95% | 20–80% |
| Dumps freely with a full load | 90%+ | 90%+ (truck 50%+) | 90%+ (truck 40%+), losing a quarter to half the load |
| Novice, any load | 80%+ | 50–90% | 15–70% (truck under 20%) |

Per vehicle, the aim is the same rates for all four. The truck is the exception at mid and high heat: it needs many more crates thrown to gain the same speed, so a loaded truck is the hardest thing to get away in.

For comparison, the dice escape 28% of the time at any heat and never cost cargo.

## Measured

Escape % at empty / half / full load, small and major cities pooled, 50 chases per figure. The number in brackets is crates lost at full load.

| Vehicle | Heat | Does not steer | Novice | Careful | Dumps freely |
|---|---|---|---|---|---|
| Workhorse (16) | 10 | 0 / 0 / 0 | 84 / 100 / 100 | 100 / 100 / 100 (0.1) | 100 / 100 / 100 (3.5) |
| | 45 | 0 / 0 / 0 | 58 / 78 / 76 | 100 / 100 / 92 (2.0) | 100 / 100 / 98 (4.0) |
| | 85 | 0 / 0 / 0 | 32 / 38 / 20 | 100 / 90 / 54 (4.8) | 100 / 100 / 92 (4.7) |
| | 100 | 0 / 0 / 0 | 30 / 38 / 28 | 100 / 62 / 46 (4.9) | 100 / 96 / 96 (4.3) |
| Roadster (10) | 10 | 0 / 0 / 0 | 96 / 98 / 100 | 100 / 100 / 100 (0.1) | 100 / 100 / 100 (3.4) |
| | 45 | 0 / 0 / 0 | 80 / 78 / 74 | 100 / 100 / 84 (2.3) | 100 / 100 / 100 (3.5) |
| | 85 | 0 / 0 / 0 | 40 / 56 / 30 | 94 / 98 / 52 (4.5) | 94 / 100 / 98 (4.0) |
| | 100 | 0 / 0 / 0 | 44 / 52 / 30 | 96 / 94 / 54 (4.2) | 96 / 100 / 96 (4.0) |
| Truck (28) | 10 | 0 / 0 / 0 | 94 / 100 / 98 | 100 / 100 / 100 (1.7) | 100 / 100 / 100 (6.2) |
| | 45 | 0 / 0 / 0 | 58 / 66 / 50 | 98 / 90 / 78 (4.4) | 98 / 94 / 54 (8.9) |
| | 85 | 0 / 0 / 0 | 18 / 4 / 2 | 98 / 60 / 22 (6.7) | 98 / 90 / 46 (11.9) |
| | 100 | 0 / 0 / 0 | 14 / 8 / 2 | 98 / 52 / 28 (6.7) | 98 / 92 / 44 (12.2) |
| Whiskey Runner (6) | 10 | 0 / 0 / 0 | 96 / 100 / 100 | 100 / 100 / 100 (0.0) | 100 / 100 / 100 (2.1) |
| | 45 | 0 / 0 / 0 | 84 / 86 / 60 | 100 / 100 / 82 (1.4) | 100 / 100 / 100 (2.1) |
| | 85 | 0 / 0 / 0 | 36 / 64 / 52 | 98 / 74 / 76 (1.8) | 98 / 98 / 100 (2.1) |
| | 100 | 0 / 0 / 0 | 38 / 66 / 46 | 98 / 70 / 82 (1.6) | 98 / 88 / 100 (2.1) |

Where the measurements miss the targets:

- **Loaded truck at high heat** is below the other vehicles (46% dumping freely, against 92–100%). Left as is: closing the gap needs a rule change, such as the truck throwing two crates at a time, rather than a constant.
- **Truck dumping freely at mid heat** (54% at full load) does worse than driving carefully (78%). The scripted driver throws crates before it needs to; a person would not.
- **Heat 85 and heat 100 play almost the same.** Most of the difficulty arrives with the third police car at 70.

## Decisions

- **Heat for escaping in a chase: +10** (`CHASE.escapeHeat`). The dice stay at +5. A chase is won far more often than a dice roll, so it costs more heat, and repeated chases push a player toward three police cars.
- **Dice odds: unchanged** (9 or higher on two dice, 28%). They are not a trap: at high heat they are close to what a weak driver manages, they never cost cargo, and they add less heat. They are not the better option either: clean driving beats them at every heat.
- **Being caught: unchanged** (2 seasons in jail, heat +25), the same as the dice.

## The numbers

Speeds live in `src/game/chase.ts` (`CHASE`) and are copied in `src/frontend/src/chase/constants.ts`; `tests/chaseSim.test.ts` fails if the copies differ. How the chase plays lives only in the frontend (`CHASE_SIM`), because the server never re-runs a chase.

| Constant | Was | Now | Why |
|---|---|---|---|
| Police speed | 23 m/s + 0.06 per heat, for every vehicle | 80% of the vehicle's empty top speed + 0.18 points per heat | A Whiskey Runner used to outrun police without steering; an empty truck could not escape at high heat |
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

`tests/chaseBalance.test.ts` fails if an unsteered car ever escapes, if any vehicle cannot escape with clean driving at heat 0, 50 or 100, if a full load cannot be driven away at low heat, or if high heat stops costing cargo.

## Still to do

- Play it. Bends are stronger and police sit closer than in anything a person has driven so far; whether that feels fair or frantic is unknown.
- Check the rates against real results once players have used it, and retune from those.
- Character-class effects on the chase are not implemented.
