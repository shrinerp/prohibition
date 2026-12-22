/**
 * Frontend copy of the chase constants in src/game/chase.ts and the vehicle
 * specs in src/game/movement.ts. Shared code is duplicated by design; the
 * parity test in tests/chaseSim.test.ts fails if the two drift apart.
 */

export type PopulationTier = 'small' | 'medium' | 'large' | 'major'

export interface ChaseVehicle {
  movementMultiplier: number
  cargoSlots: number
  /** Collision half-length and half-width in metres (frontend only). */
  halfLen: number
  halfWid: number
}

export const CHASE_VEHICLES: Record<string, ChaseVehicle> = {
  workhorse:      { movementMultiplier: 1.0, cargoSlots: 16, halfLen: 1.9, halfWid: 0.85 },
  roadster:       { movementMultiplier: 1.2, cargoSlots: 10, halfLen: 2.0, halfWid: 0.85 },
  truck:          { movementMultiplier: 0.8, cargoSlots: 28, halfLen: 2.9, halfWid: 1.0 },
  whiskey_runner: { movementMultiplier: 1.5, cargoSlots: 6,  halfLen: 1.2, halfWid: 0.55 },
}

/** Vehicle drawn and simulated when the server sends an id this copy does not know. */
export const FALLBACK_VEHICLE = 'workhorse'

export const CHASE = {
  runLength: 1100,
  baseSpeed: 27,
  speedExponent: 0.6,
  fullLoadPenalty: 0.18,
  policeSpeedShare: 0.84,
  policeSharePerHeat: 0.0015,
  policeMinSpeed: 22.8,
  policeMinSpeedPerHeat: 0,
  escapeHeat: 10,
  maxSeconds: 600,
  startGraceSeconds: 45,
  clockSkewSeconds: 3,
} as const

/**
 * How the chase plays, as opposed to how fast things go. Frontend only: the
 * server never re-runs a chase. Tuned together with the speeds above; see
 * docs/chase-balance.md before changing any of them.
 */
export const CHASE_SIM = {
  /** Share of top speed kept off the road. */
  offRoadSpeed: 0.4,
  /** Share of speed kept after any crash, and the further share kept after hitting a tree or pole. */
  crashSpeedKept: 0.35,
  obstacleSpeedKept: 0.5,
  /** Seconds of police on the bumper that fill the meter, and seconds clear that empty it. */
  meterFillSeconds: 4,
  meterDrainSeconds: 6,
  /** Meter added by each ram from behind. */
  ramMeter: 0.1,
  /** Seconds a police car is out of the chase after hitting a crate or traffic. */
  copStunSeconds: 3,
  /** How far from the centre line police will follow. Wider than the road, so the verge is no refuge. */
  copLatLimit: 9.5,
  /** Metres behind the player the first police car starts, and the spacing of the rest. */
  copHeadStart: 48,
  copSpacing: 30,
  /** Police further back than this speed up to close the gap, so they are always on the player's tail. */
  catchUpGap: 12,
  catchUpBoost: 6,
  /** How much faster than the player a police car may be closing: a base, plus this much per metre still to go. */
  copApproachBase: 1.5,
  copApproachPerMetre: 0.8,
  /** How far under the player's speed a police car drops to fall back once it has got ahead, m/s. */
  copDropBack: 4,
  /** How hard a bend pushes the car outward. High enough that an unsteered car leaves the road. */
  curvePush: 3,
  /** How many seconds ahead police watch for traffic to steer around. */
  copLookAheadSeconds: 0.9,
  /** Seconds between crates when dumping. */
  dumpCooldown: 0.25,
  /** Top speed on a dirt track, as a share of the road's. */
  dirtSpeed: 0.92,
  /** How much further a metre driven on a dirt track gets you than a metre on the road: it cuts the bends. */
  shortcutGain: 0.3,
  /** A load above this share of the vehicle's slots is shaken loose on rough ground... */
  dirtSafeLoad: 0.5,
  /** ...at one crate for every this many metres. */
  dirtCrateEvery: 45,
  /** A police car this close behind at the fork follows the player onto the dirt. */
  copFollowGap: 40,
} as const

export const CHASE_TRAFFIC_GAP: Record<PopulationTier, number> = {
  small:  125,
  medium: 82,
  large:  58,
  major:  42,
}

/** How many town buildings line the first stretch of road (frontend only). */
export const CHASE_BUILDINGS: Record<PopulationTier, number> = {
  small:  0,
  medium: 8,
  large:  16,
  major:  26,
}

export interface ChaseResult {
  seed: number
  escaped: boolean
  /** Units still aboard when the chase ended, whether or not the player escaped. */
  cargoKept: number
  cargoDumped: number
  cargoSmashed: number
  seconds: number
}

export function chaseTopSpeed(vehicleId: string, cargo: number): number {
  const vehicle = CHASE_VEHICLES[vehicleId]
  if (!vehicle) return 0
  const loadFraction = Math.min(1, Math.max(0, cargo) / vehicle.cargoSlots)
  const empty = CHASE.baseSpeed * Math.pow(vehicle.movementMultiplier, CHASE.speedExponent)
  return empty * (1 - CHASE.fullLoadPenalty * loadFraction)
}

export function chasePoliceSpeed(heat: number, vehicleId: string): number {
  const h = Math.max(0, Math.min(100, heat))
  const vehicle = CHASE_VEHICLES[vehicleId]
  const empty = CHASE.baseSpeed * Math.pow(vehicle ? vehicle.movementMultiplier : 1, CHASE.speedExponent)
  const matched = empty * (CHASE.policeSpeedShare + h * CHASE.policeSharePerHeat)
  return Math.max(matched, CHASE.policeMinSpeed + h * CHASE.policeMinSpeedPerHeat)
}

export function chasePoliceCount(heat: number): number {
  if (heat < 35) return 1
  if (heat < 70) return 2
  return 3
}
