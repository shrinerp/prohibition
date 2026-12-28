# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

<!-- bootstrap-claude: project-specific below -->

## Project

5-player async bootlegging strategy game set during Prohibition (1920–1933). Players produce alcohol, trade on city markets, bribe officials, claim territory, and evade police across 52 seasons.

## Commands

```bash
npm run dev          # Local dev via wrangler (Worker + D1)
npm test             # Run Vitest test suite
npm run typecheck    # tsc --noEmit

# Frontend only
cd src/frontend && npx vite build   # Build SPA to dist/frontend/

# Deploy (always build frontend first)
npm run deploy:staging     # Build frontend + deploy to staging
npm run db:migrate:staging # Apply DB migrations to staging
npm run promote            # Deploy to production
npm run db:migrate:prod    # Apply DB migrations to production

# Database migrations (remote)
npx wrangler d1 migrations apply prohibition --remote
# If a migration is blocked by a pre-existing conflict, apply directly:
npx wrangler d1 execute prohibition --remote --command "ALTER TABLE ..."
```

**Deploy flow:** staging → migrate staging → promote → migrate prod. Always run `db:migrate:prod` after deploying schema changes.

## Architecture

**Backend:** Single Cloudflare Worker (Hono.js) at `src/index.ts`
- `src/routes/auth.ts` — register, login, logout (bcrypt + session cookie, 30-day TTL)
- `src/routes/games.ts` — all game API endpoints; the `POST /:id/turn` handler is the core turn engine (~540 lines)
- `src/services/` — AuthService, GameService (game creation/start), notifications
- `src/middleware/` — sessionAuth (validates cookie → userId), ageGate (21+ check on register)

**Frontend:** React 19 SPA built with Vite, served via Cloudflare Assets binding (`ASSETS`)
- All routes are client-side; the Worker catch-all delegates unmatched requests to `env.ASSETS.fetch()` for SPA routing
- `src/frontend/src/pages/GamePage.tsx` is the main game UI — all in-game interactions, dialogs, and state live here

**Game logic modules** (`src/game/`):
| File | Responsibility |
|------|---------------|
| `characters.ts` | 10 character classes, modifier chain (heat, movement, cargo, production, bribe duration) |
| `movement.ts` | Vehicle specs (`VEHICLES`, `VEHICLE_PRICES`), movement resolution, road traversal |
| `police.ts` | Encounter roll, submit/bribe/run resolution, heat calculation, spot bribe cost |
| `chase.ts` | Getaway chase rules: `CHASE` constants, speed formulas, `validateChaseResult`, `resolveRunChase` (chase result or dice fallback) |
| `production.ts` | `DISTILLERY_TIERS` (tier 1–5: output 4/8/14/22/34, costs 200/500/1k/2k/4k) |
| `mapEngine.ts` | K-nearest road generation, connectivity repair, Dijkstra pathfinding |

**Database:** Cloudflare D1 (SQLite), binding `PROHIBITIONDB`. Key tables:
- `games` — status (lobby/active/ended), current_player_index, current_season
- `game_players` — vehicle, cash, heat, jail_until_season, pending_police_encounter (JSON), display_name
- `game_cities` — owner_player_id, claim_cost, bribe_player_id/expires_season; joined to `city_pool` for name/tier/lat/lon/primary_alcohol
- `city_inventory` — alcohol stockpiled by distilleries (produced each season rollover)
- `distilleries` — player_id + city_id + tier; all owned stills, not just home city
- `market_prices` — regenerated each season; city's primary alcohol at 0.65× base price

## Key Patterns

**Turn engine flow** (`POST /:id/turn`):
1. Verify it's the player's turn (`turn_order === current_player_index`)
2. Loop through submitted actions array (move, buy, sell, pickup, claim_city, upgrade_still, upgrade_vehicle, bribe_official, police_resolve, stay, skip)
3. Police encounters are two-phase: move sets `pending_police_encounter` and returns early; next request must be `police_resolve` (optionally preceded by `chase_start` — see **Getaway chase**)
4. After all actions: advance `current_player_index`, auto-skip NPC slots
5. On season rollover (`nextIndex === 0`): run distillery production via batch INSERT, regenerate market prices, expire bribes

**Cargo capacity** — always look up `VEHICLES[playerRow.vehicle].cargoSlots` from `movement.ts`; never hardcode 8

**Getaway chase** — a player who chooses Run at a police stop can drive a mini-game instead of rolling 2d6:
- Each player encounter carries a server-made `chaseSeed`; the encounter payload exposes it as `policeEncounter.chase = { seed, vehicleType, cargoUnits, started }`. NPCs never chase; they always roll
- `chase_start` (sent alone, before the drive) stamps `chaseStartedAt` on the encounter. It is the one start allowed: once `started` is true the client no longer offers the drive, only Submit, Bribe or the dice
- The client runs the chase (`src/frontend/src/chase/`, drawn by `GetawayChase.tsx`) and sends `{ type: 'police_resolve', choice: 'run', chase: { seed, escaped, cargoKept, cargoDumped, cargoSmashed, seconds } }`. Omit `chase` to roll the dice
- The chase result is **final** — the server does not re-run the drive. `validateChaseResult` only checks that it is plausible: right seed, `chase_start` was sent, cargo adds up to what the vehicle held, `seconds` no shorter than the vehicle's fastest possible run and no longer than `CHASE.maxSeconds`, and the result arrived between `seconds − 3` and `seconds + 45` after the start
- **Plausibility fallback:** an implausible result is not an error. `resolveRunChase` ignores it and uses the 2d6 roll instead, with no cargo removed; the response says so in `chaseOutcome.decidedBy` (`'chase'` or `'dice'`)
- An accepted result uses the same jail term and caught heat as the dice (`resolveRun`), but an escape adds `CHASE.escapeHeat` (+10, against +5 on the dice). It also removes `cargoDumped + cargoSmashed` units from the stopped vehicle (`planCrateRemoval`, alphabetical by alcohol type)
- `src/frontend/src/chase/constants.ts` duplicates the numbers in `src/game/chase.ts`; `tests/chaseSim.test.ts` fails if they drift
- Difficulty is tuned, not guessed: read `docs/chase-balance.md` before changing `CHASE` or the frontend-only `CHASE_SIM`, and re-run `tests/chaseBalance.test.ts` after
- **Roadside** (`src/frontend/src/chase/roadside.ts`): Prohibition billboards and stills beside the chase road, in matches and The Getaway. Scenery only: everything stands past the ditch and the plan never touches the simulation. Add a board by adding to `BOARDS`.
- **Placed billboards** — an admin places boards in the Billboards tab of `/admin`: either painted lettering or a sponsor's own artwork (1536×768, PNG/JPEG/WebP, under 2 MB, shown as supplied). Rows live in the `billboards` table (CRUD under `/api/admin/billboards`, rules in `src/game/billboards.ts`); artwork lives in the R2 bucket bound as `BILLBOARD_IMAGES` (`prohibition-billboards`, `prohibition-billboards-staging`) and is served by the Worker at `/api/public/billboards/image/<uuid>.<ext>`, one fresh name per upload so it can be cached for good. The chase reads active boards from `GET /api/public/billboards` (never the sponsor name) via `chase/placed.ts` and passes them to `planRoadside`, which puts them up first and fills the rest with the game's own. A board may have a `slot` (1 = first sign out of town, up to 6): it stands at that spot on any road with that many, boards sharing a spot take turns, and boards without a spot (or with one the road lacks) take the open spots in an order that changes each chase. `chase/boardPaint.ts` paints lettering for both the renderer and the admin preview. The chase must never fail or wait long on this fetch.
- **Roadblock** (`src/frontend/src/chase/roadblock.ts`, numbers in `BLOCK`): two police cars across the road with an officer flagging traffic down before them. A course says where one can stand (`Course.roadblock`; `CLASSIC` has one at 890 m, about three generated roads in four have room, never near the river or a shortcut); the police set it up in a match from `BLOCK.fromHeat` (50) and in The Getaway from leg 3 (`ChaseParams.roadblock`). A vehicle at or above its `BLOCK.ramSpeed` rams through (crates and speed lost; the motorcycle never can), anything slower is stopped dead and caught, and one verge (`open`) is left to drive round slowly. Running the officer down sets `officerStruck` on the chase result — the one roadblock fact the server sees: `resolveRunChase` adds `CHASE.officerStruckHeat` (+15) whether or not the driver escaped, and `chaseOutcome` reports it. Tests: `tests/chaseRoadblock.test.ts`.
- **Generated scenery** — all looks only; none of it is read by the simulation, and each has dice of its own so adding it moved nothing that was there before. `chase/groundcover.ts` (`planGroundCover`): grass on the verges, hedges along field edges, corn shocks in the golden fields, stones; the renderer draws each kind as instanced meshes split into stretches of road, thinned by `QualityLevel.coverFraction`. Only grass grows where a car can drive (`COVER.solidFrom` is past `LAT_LIMIT`). `chase/jalopy.ts` (`planJalopy`): every traffic car is put together from parts off a seed (mismatched panels, plank bumpers, stovepipes, loads roped down) and stays inside `JALOPY_FOOTPRINT`; police cars are all the same factory sedan (`policeCarParts`, with the flashing lamp at `POLICE_LAMP`), and `playerExtras` gives each player vehicle the same fixed additions. `chase/buildings.ts` (`planTownBuilding`, `planFarm`): the town by the stop and the farms along the road, built from parts facing the road. Tests: `tests/chaseGroundCover.test.ts`, `tests/chaseJalopy.test.ts`, `tests/chaseBuildings.test.ts`.
- **Surface detail** (`chase/textures.ts`): the scene's textures are worked out in code (`detailLevels`: asphalt, ground, siding, grime, foliage), never downloaded. Each is a grey pattern centred on mid-grey; `ChaseRenderer.textured(material, kind)` multiplies it over the colours already there, laid flat on whichever way a face points and measured in the mesh's own metres (`DETAIL_METRES`), so moving cars carry their grime with them. Buildings use the `walls` material, everything else merged uses `body`. Tests: `tests/chaseTextures.test.ts`.
- **Trees and smoke** — looks only. `chase/treeshapes.ts` (`treeShape`, `treeLook`): spruce, pine, broadleaf and dead trees built as triangles with a shade at every corner; what a tree is comes from what the road already records about it, so `road.ts` is unchanged and a tree is as wide to the simulation as ever. Trees past `TREE_NEAR` get a cheap stand-in; the renderer instances each shape per stretch of road, nearest the road first, so `treeFraction` only ever drops far-off trees. `chase/smoke.ts` (`puffAt`): the plume over a working still, a function of the clock alone (nothing kept between frames; frozen under reduced motion). Raided stills have none. Tests: `tests/chaseTrees.test.ts`.
- **Physically based surfaces** — on at the upper quality levels only (`QualityLevel.pbr`). Every lit material is made by `ChaseRenderer.surface()` as a pair, a plain Lambert one and a Standard one, and `setPbr` swaps the whole scene between them, so the governor can drop it mid-chase; make new lit materials through `surface()`, never directly. The detail texture carries the grey in blue and the surface lean in red/green (`detailPixels`), so relief needs no extra texture. `chase/finish.ts`: `finishOf(colour, named?)` gives roughness and metalness, looked up from the colour (nickel, brass, copper, tin, glass) or named on a `Part` (`finish: 'gloss'`); `Builder` writes it per vertex. The sky is photographed once into an environment map for reflections. three is r160: no `scene.environmentIntensity`, use `envMapIntensity` (`PBR_LOOK`).
- **Dusk and headlamps** (`chase/lamps.ts`) — the chase is always run at dusk: sky, light levels and stars come from `DUSK`. The player's car carries the only real headlamp light (one `SpotLight`; every extra real light costs every pixel, so do not add more). Every other car gets a pool of light on the road (`beamLevels`, one shared additive mesh) and a glare sprite per lamp that shows only when the car points at the camera (`glareFacing`); `finishCar(..., lampsAt)` adds them, `null` for none. Tests: `tests/chaseLamps.test.ts`.
- **Shoving police** (`SHOVE` in `chase/constants.ts`, the side-by-side branch of the police loop in `chase/sim.ts`) — first contact with a police car alongside at more than `SHOVE.swing` m/s sideways is a blow: the car is thrown sideways (`Cop.shove`), the player rebounds and pays speed and meter. Slower contact is a lean, which pushes it and costs speed. A police car past `ROAD_HALF + SHOVE.offRoad` within `SHOVE.window` of either is run off the road (`cop_wrecked` by `'shove'`, a shorter stun than a crate). Police level with the player give way only at `SHOVE.giveWay`, so a swing connects. It is tuned as a trade, not a free win: `brawlingDriver` in `tests/helpers/chaseDrivers.ts` models a player who always fights, and `docs/chase-balance.md` has the table. Tests: `tests/chaseShove.test.ts`.
- **Courses** (`src/frontend/src/chase/road.ts`): a chase in a match always uses the fixed `CLASSIC` road. The Getaway gives each leg its own road from a seed (`ChaseParams.course`): different bends, hills and scenery, a river to jump (`jump.ts`) on some, dirt-road shortcuts on some (the highway swings wide round a sharp bend and the dirt road goes straight across; `lat` is always measured from the highway, so on a dirt road it grows large). `/getaway?course=classic` keeps the fixed road for testing; `/dev/chase` takes `&jump=1` and `&course=<seed>`.

**City claiming** — on `claim_city`: delete prior owner's distillery, insert Tier-1 distillery for new owner; season rollover picks it up automatically

**Market dialog** — actions are batched client-side with optimistic UI updates; one POST to `/turn` fires on dialog close, then `fetchAll()`

**NPC names** — assigned on `startGame` from themed pool (Big Al, Lucky Luciano, etc.); stored in `display_name`

## Schema Notes

- `game_cities.id` is the in-game city ID (not `city_pool.id`) — always join `game_cities gc JOIN city_pool cp ON gc.city_pool_id = cp.id`
- `distilleries` has `UNIQUE(player_id, still_number)` — use `INSERT OR IGNORE` when granting a new still
- Migration 0003 has a pre-existing duplicate column conflict on remote; apply new columns with `wrangler d1 execute --command` directly

## Validation

**Validation command:** `npm test && npm run typecheck`

This is the **hard gate** for all workflow commands (`/wiggum`, `/close-issue`). Both must pass — do not mark work complete, close issues, or merge PRs until this command runs clean. For full build/test/run reference, see `agent_docs/build-and-test.md`.

## Issue Scopes

Scopes for commit messages and issue titles:
- `game`: Core turn engine, game logic modules (`src/game/`)
- `routes`: API endpoints (`src/routes/`)
- `ui`: Frontend components and pages (`src/frontend/`)
- `db`: Schema migrations (`migrations/`)
- `npc`: NPC AI and automation
- `push`: Web push notifications
- `auth`: Authentication and session handling
- `infra`: Cloudflare Worker config, wrangler, deployment

## Architecture Rules

- Never hardcode cargo slot counts — always look up `VEHICLES[playerRow.vehicle].cargoSlots` from `movement.ts`
- All game state mutations go through `POST /:id/turn` — no side-effect endpoints
- Shared types between backend and frontend are duplicated by design (no codegen) — keep them in sync manually
- D1 queries: always join `game_cities gc JOIN city_pool cp ON gc.city_pool_id = cp.id` — never use `city_pool.id` directly
- Frontend state: all in-game UI state lives in `GamePage.tsx` — no global stores

For project structure and key files, see `agent_docs/project-structure.md`.
