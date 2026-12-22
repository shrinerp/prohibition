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
  fullLoadPenalty: 0.16,
  perUnitPenalty: 0.002,
  policeBaseSpeed: 23,
  policeSpeedPerHeat: 0.06,
  maxSeconds: 600,
  startGraceSeconds: 45,
  clockSkewSeconds: 3,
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
  const units = Math.max(0, cargo)
  const loadFraction = Math.min(1, units / vehicle.cargoSlots)
  const empty = CHASE.baseSpeed * Math.pow(vehicle.movementMultiplier, CHASE.speedExponent)
  return empty * (1 - CHASE.fullLoadPenalty * loadFraction - CHASE.perUnitPenalty * units)
}

export function chasePoliceSpeed(heat: number): number {
  const h = Math.max(0, Math.min(100, heat))
  return CHASE.policeBaseSpeed + h * CHASE.policeSpeedPerHeat
}

export function chasePoliceCount(heat: number): number {
  if (heat < 35) return 1
  if (heat < 70) return 2
  return 3
}
