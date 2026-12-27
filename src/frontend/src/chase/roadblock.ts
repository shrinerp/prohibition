/**
 * The police roadblock: two cars nose to nose across the paving, a wagon on one verge, and an
 * officer in the road flagging traffic down.
 *
 * There are two ways past. A vehicle that is heavy and fast enough can ram through the cars; one
 * that tries and is not is stopped dead and taken. Or the open verge can be driven, slowly. No
 * rendering and no DOM here: the simulation and the renderer both read these numbers.
 */
import { ROAD_HALF } from './road'

export const BLOCK = {
  /** How far before the roadblock the driver is warned. */
  warnDistance: 220,
  /** Roadblocks are set up for a driver the police want this badly, unless the chase says otherwise. */
  fromHeat: 50,
  /**
   * The slowest each vehicle can be going and still ram through, in m/s. Weight is what counts:
   * a loaded truck goes through at a canter, a car has to be flat out, a motorcycle never can.
   */
  ramSpeed: { truck: 17, workhorse: 21.5, roadster: 26.5, whiskey_runner: null } as Record<string, number | null>,
  /** Within this far of the centre line the car hits where the two bumpers meet, the weak point. */
  gapHalf: 1.4,
  /** Crates broken and share of speed kept, through the gap and through the side of a car. */
  cleanCrates: 1, cleanSpeedKept: 0.6,
  roughCrates: 2, roughSpeedKept: 0.4,
  /** A police car this close behind when the block is rammed runs into the wreckage. */
  wreckageReach: 8,
  /** The open verge starts this far from the centre line, measured to the near side of the car. */
  shoulderFrom: ROAD_HALF + 0.3,
  /** The officer stands this far before the block, in the lane traffic arrives in. */
  flagmanAhead: 38,
  flagmanLat: 2.5,
  flagmanReach: 0.45,
  /** Slower than this and he has time to get out of the way. */
  flagmanJumpsBelow: 9,
  /** Share of top speed kept on the open verge, and how far either side of the block it runs. */
  vergeSpeed: 0.55,
  vergeReach: 50,
  /** Police start for the open verge this far out, and crawl past the block at this speed. */
  copSteerFrom: 110,
  copVergeLat: 6.7,
  copVergeSpread: 1.35,
  copPassSpeed: 15.5,
  /**
   * Traffic is held nose to tail: this far behind the officer on the way in, and on the far side
   * well back from the block, past where the verge comes back onto the paving.
   */
  trafficHeldAt: 16,
  trafficHeldBeyond: 68,
  trafficQueueGap: 16,
  trafficHeldLat: 3.6,
  /** Nothing starts the chase this close before the block; what arrives later queues at the flagman. */
  clearedBefore: 70,
} as const

/** The speed a vehicle needs to ram through, or null if it never can. */
export const ramSpeed = (vehicle: string): number | null => BLOCK.ramSpeed[vehicle] ?? null
