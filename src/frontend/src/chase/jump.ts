/**
 * The river jump: the bridge is out, and a ramp stands on each bank.
 *
 * Everything here is measured the same way as the road: `s` is metres along
 * it, and heights are metres above the road surface. Flight is plain
 * ballistics, so the speed a vehicle carries off the lip decides whether it
 * reaches the far bank. A heavy load may have to be lightened first.
 */

export const JUMP = {
  /** Where the take-off ramp ends and the gap begins. Moved by `placeJump` when a course puts the river elsewhere. */
  lip: 602 as number,
  /** Width of the river, bank to bank. */
  gap: 20,
  /** Each ramp's length and height. */
  rampLength: 16,
  rampRise: 4,
  /** How far below the road the water lies. */
  waterDrop: 3.2,
  gravity: 9.8,
  /** A vehicle arriving this far below the top of the far ramp still scrapes over; lower and it hits the bank. */
  lipTolerance: 0.15,
  /** How far before the lip the driver is warned. */
  warnDistance: 300,
  /** A vehicle that lands in the river loses this share of its load, and wades out at this speed. */
  splashCargoLost: 0.5,
  wadeSpeed: 5,
  /** How fast a wet vehicle climbs back up to the road, m/s. */
  climbRate: 5,
  /** Share of police cars that will not try the jump; they slow to this speed and ford the river. */
  copFordShare: 0.35,
  copFordSpeed: 6,
  /** Traffic pulls over and waits this far from the broken bridge. */
  trafficStopsWithin: 110,
  trafficPullOverLat: 6.6,
  /** A car in the queue keeps this far behind the one in front. */
  trafficQueueGap: 10,
}

/** The far bank, where the landing ramp begins. */
export let JUMP_FAR = JUMP.lip + JUMP.gap
/** Where the take-off ramp starts and the landing ramp ends. */
export let JUMP_START = JUMP.lip - JUMP.rampLength
export let JUMP_END = JUMP_FAR + JUMP.rampLength

/** The lip the fixed, classic course uses. */
export const CLASSIC_JUMP_LIP = 602

/** Put the river somewhere else along the road. Everything measured from the lip moves with it. */
export function placeJump(lip: number): void {
  JUMP.lip = lip
  JUMP_FAR = lip + JUMP.gap
  JUMP_START = lip - JUMP.rampLength
  JUMP_END = JUMP_FAR + JUMP.rampLength
}

const SIN = JUMP.rampRise / Math.hypot(JUMP.rampRise, JUMP.rampLength)

/** Upward speed a vehicle leaves the lip with. */
export const launchSpeedUp = (v: number) => v * SIN

/** How far a vehicle leaving the lip at speed `v` flies before coming back down to ramp height. */
export const jumpRange = (v: number) => (2 * v * launchSpeedUp(v)) / JUMP.gravity

/** The slowest speed at the lip that still reaches the far bank, m/s. */
export const JUMP_MIN_SPEED = Math.sqrt((JUMP.gap * JUMP.gravity) / (2 * SIN))

/**
 * Height of whatever is under a vehicle at `s`, above the road: the ramps, the
 * water in the gap, and plain road (0) everywhere else.
 */
export function jumpSurface(s: number): number {
  if (s <= JUMP_START || s >= JUMP_END) return 0
  if (s < JUMP.lip) return ((s - JUMP_START) / JUMP.rampLength) * JUMP.rampRise
  if (s < JUMP_FAR) return -JUMP.waterDrop
  return ((JUMP_END - s) / JUMP.rampLength) * JUMP.rampRise
}

/** True between the banks, where there is no road. */
export const overWater = (s: number) => s >= JUMP.lip && s < JUMP_FAR
