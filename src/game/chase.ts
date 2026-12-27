import { VEHICLES } from './movement'
import { resolveRun, type PopulationTier } from './police'

/**
 * Getaway chase — the playable version of "Make a Run For It".
 *
 * The client plays the chase and reports a ChaseResult. The server cannot
 * replay it, so it only checks that the result is plausible; anything that
 * fails the check is decided by the old 2d6 roll instead.
 *
 * The constants and speed helpers here are the source of truth. The frontend
 * keeps its own copy (shared code is duplicated by design) — keep them in sync.
 */

export const CHASE = {
  /** Metres from the police stop to the county line. */
  runLength: 1100,
  /** Top speed in m/s of an empty vehicle with movementMultiplier 1.0. */
  baseSpeed: 27,
  /** Exponent applied to the vehicle's movementMultiplier. */
  speedExponent: 0.6,
  /** Fraction of top speed lost with a full load. A part load loses the same share of it. */
  fullLoadPenalty: 0.18,
  /**
   * Police top speed at zero heat, as a share of the fleeing vehicle's empty top
   * speed. Police are matched to what they chase, so every vehicle faces the same
   * pressure and a faster one is not an easier escape.
   */
  policeSpeedShare: 0.84,
  /** Share gained per point of heat. At 100 heat police reach 99% of the vehicle's empty top speed. */
  policeSharePerHeat: 0.0015,
  /**
   * The slowest a police car ever goes, in m/s, at zero heat and per point of heat.
   * Police match a fast vehicle, but they do not slow down for a slow one: a truck
   * cannot outrun them and has to fight them off with its load instead.
   */
  policeMinSpeed: 22.8,
  policeMinSpeedPerHeat: 0,
  /** Heat added by escaping in a chase. The dice give +5; a chase is won far more often, so it costs more. */
  escapeHeat: 10,
  /** Heat added for running down the officer at a roadblock, escaped or not. */
  officerStruckHeat: 15,
  /** Longest run the server will believe, in seconds. */
  maxSeconds: 600,
  /** Seconds allowed between starting a chase and its result arriving, on top of the run itself (loading, network). */
  startGraceSeconds: 45,
  /** How many seconds a result may claim beyond the time that has really passed. */
  clockSkewSeconds: 3,
} as const

/** Average metres between cars on the road, by city size. Smaller is busier. */
export const CHASE_TRAFFIC_GAP: Record<PopulationTier, number> = {
  small:  125,
  medium: 82,
  large:  58,
  major:  42,
}

/** What the client reports when a chase ends. */
export interface ChaseResult {
  /** Must match the seed the server issued with the encounter. */
  seed: number
  escaped: boolean
  /** Units still aboard when the chase ended, whether or not the player escaped. */
  cargoKept: number
  /** Units thrown off the back on purpose. */
  cargoDumped: number
  /** Units broken in crashes. */
  cargoSmashed: number
  /** Time from the start of the chase to its end. */
  seconds: number
  /** Set when the driver ran down the officer at a roadblock. */
  officerStruck?: boolean
}

/** What the server knew when it issued the encounter. */
export interface ChaseContext {
  seed: number
  vehicleId: string
  /** Units aboard the stopped vehicle when the encounter was created. */
  cargoAtStop: number
  /**
   * Real seconds since the player started the chase, or null if they never did.
   * Leave undefined to skip the timing checks.
   */
  elapsedSeconds?: number | null
}

export type ChaseRejection =
  | 'malformed'
  | 'unknown_vehicle'
  | 'seed_mismatch'
  | 'not_started'
  | 'timing'
  | 'cargo_mismatch'
  | 'too_fast'
  | 'too_slow'

export interface RunChaseResult {
  escaped: boolean
  jailSeasons: number
  heatDelta: number
  /** Units to remove from the stopped vehicle (dumped + smashed). */
  cratesLost: number
  /** True if the driver ran down the officer at a roadblock; the heat for it is already in heatDelta. */
  officerStruck: boolean
  /** 'chase' when the reported result was used, 'dice' when it was rejected. */
  decidedBy: 'chase' | 'dice'
  rejection: ChaseRejection | null
}

/** Top speed in m/s for a vehicle carrying `cargo` units. Returns 0 for an unknown vehicle. */
export function chaseTopSpeed(vehicleId: string, cargo: number): number {
  const vehicle = VEHICLES[vehicleId]
  if (!vehicle) return 0
  const loadFraction = Math.min(1, Math.max(0, cargo) / vehicle.cargoSlots)
  const empty = CHASE.baseSpeed * Math.pow(vehicle.movementMultiplier, CHASE.speedExponent)
  return empty * (1 - CHASE.fullLoadPenalty * loadFraction)
}

/**
 * Police top speed in m/s when chasing a given vehicle at a given heat (clamped
 * to 0–100). An unknown vehicle is treated as one with movementMultiplier 1.0.
 */
export function chasePoliceSpeed(heat: number, vehicleId: string): number {
  const h = Math.max(0, Math.min(100, heat))
  const vehicle = VEHICLES[vehicleId]
  const empty = CHASE.baseSpeed * Math.pow(vehicle ? vehicle.movementMultiplier : 1, CHASE.speedExponent)
  const matched = empty * (CHASE.policeSpeedShare + h * CHASE.policeSharePerHeat)
  return Math.max(matched, CHASE.policeMinSpeed + h * CHASE.policeMinSpeedPerHeat)
}

/** How many police cars give chase at a given heat. */
export function chasePoliceCount(heat: number): number {
  if (heat < 35) return 1
  if (heat < 70) return 2
  return 3
}

/**
 * The shortest time in which a vehicle could reach the county line: the full
 * distance at its empty top speed. A real run is always slower, because the
 * car starts below top speed and dumping cargo takes time.
 */
export function chaseMinSeconds(vehicleId: string): number {
  const speed = chaseTopSpeed(vehicleId, 0)
  return speed > 0 ? CHASE.runLength / speed : Infinity
}

const isCount = (n: unknown): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= 0

/** Returns why a reported result cannot be trusted, or null if it is plausible. */
export function validateChaseResult(result: unknown, ctx: ChaseContext): ChaseRejection | null {
  if (!result || typeof result !== 'object') return 'malformed'
  const r = result as Partial<ChaseResult>
  if (
    typeof r.escaped !== 'boolean' ||
    !isCount(r.cargoKept) || !isCount(r.cargoDumped) || !isCount(r.cargoSmashed) ||
    typeof r.seed !== 'number' ||
    typeof r.seconds !== 'number' || !Number.isFinite(r.seconds) || r.seconds <= 0 ||
    (r.officerStruck !== undefined && typeof r.officerStruck !== 'boolean')
  ) return 'malformed'

  if (!VEHICLES[ctx.vehicleId]) return 'unknown_vehicle'
  if (r.seed !== ctx.seed) return 'seed_mismatch'
  if (ctx.elapsedSeconds !== undefined) {
    // A chase must be started on the server before its result counts, and the
    // result has to arrive about as long after the start as the run took. That
    // rules out a made-up result and a second attempt after a bad first one.
    if (ctx.elapsedSeconds === null) return 'not_started'
    if (ctx.elapsedSeconds < r.seconds - CHASE.clockSkewSeconds) return 'timing'
    if (ctx.elapsedSeconds > r.seconds + CHASE.startGraceSeconds) return 'timing'
  }
  if (r.cargoKept + r.cargoDumped + r.cargoSmashed !== ctx.cargoAtStop) return 'cargo_mismatch'
  if (r.seconds > CHASE.maxSeconds) return 'too_slow'
  if (r.escaped && r.seconds < chaseMinSeconds(ctx.vehicleId)) return 'too_fast'
  return null
}

/**
 * Resolve a Run that was played as a chase.
 *
 * A plausible result decides the outcome: escaping or being caught carries the
 * same jail term as the dice version (an escape adds CHASE.escapeHeat), and every unit dumped or
 * smashed is lost either way. An implausible result is ignored and the run is
 * decided by `fallbackRoll` (2d6, rolled by the caller) with no cargo lost.
 */
export function resolveRunChase(result: unknown, ctx: ChaseContext, fallbackRoll: number): RunChaseResult {
  const rejection = validateChaseResult(result, ctx)
  if (rejection) {
    return { ...resolveRun(fallbackRoll), cratesLost: 0, officerStruck: false, decidedBy: 'dice', rejection }
  }
  const r = result as ChaseResult
  // Reuse the dice outcomes so jail and the heat for being caught can never drift apart.
  // Only the heat for an escape differs.
  const outcome = resolveRun(r.escaped ? 12 : 2)
  const struck = r.officerStruck === true
  return {
    ...outcome,
    // Running down a policeman is remembered whether or not the driver got away.
    heatDelta: (r.escaped ? CHASE.escapeHeat : outcome.heatDelta) + (struck ? CHASE.officerStruckHeat : 0),
    cratesLost: r.cargoDumped + r.cargoSmashed,
    officerStruck: struck,
    decidedBy: 'chase',
    rejection: null,
  }
}

/** A fresh seed to issue with a police encounter. Always a positive 31-bit integer. */
export function newChaseSeed(): number {
  return 1 + Math.floor(Math.random() * 0x7ffffffe)
}

export interface CargoRow { alcoholType: string; quantity: number }

/**
 * Decide which units leave a vehicle when `cratesLost` units were dumped or
 * smashed. Units are taken in alphabetical order of alcohol type so the same
 * cargo always loses the same units, and never more than the vehicle holds.
 */
export function planCrateRemoval(rows: CargoRow[], cratesLost: number): Array<{ alcoholType: string; take: number }> {
  let remaining = Math.max(0, Math.floor(cratesLost))
  const plan: Array<{ alcoholType: string; take: number }> = []
  const sorted = rows.filter(r => r.quantity > 0).sort((a, b) => a.alcoholType.localeCompare(b.alcoholType))
  for (const row of sorted) {
    if (remaining <= 0) break
    const take = Math.min(row.quantity, remaining)
    plan.push({ alcoholType: row.alcoholType, take })
    remaining -= take
  }
  return plan
}

/** Real seconds since a chase was started, or null if it never was. */
export function chaseElapsedSeconds(startedAtMs: number | null | undefined, nowMs: number): number | null {
  if (typeof startedAtMs !== 'number' || !Number.isFinite(startedAtMs)) return null
  return Math.max(0, (nowMs - startedAtMs) / 1000)
}
