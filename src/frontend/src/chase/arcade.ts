/**
 * "The Getaway": the chase as a one-player game of its own, outside any match.
 *
 * A run is a string of legs. Every leg starts with a full load and ends at a
 * county line; the crates still aboard there are delivered and count as the
 * score. Each leg is hotter than the last, and the run ends when the driver is
 * caught. Nothing here touches the server or a real game.
 */
import { CHASE, CHASE_VEHICLES, type ChaseResult, type PopulationTier } from './constants'
import type { ChaseParams } from './sim'

export const ARCADE = {
  /** Heat on the first leg, and how much each escape adds. */
  startHeat: 10,
  heatPerLeg: 15,
  maxHeat: 100,
  /** The police start setting up roadblocks on this leg, on roads with room for one. */
  roadblocksFromLeg: 3,
} as const

export const ARCADE_VEHICLES: Array<{ id: string; name: string; blurb: string }> = [
  { id: 'workhorse',      name: 'Workhorse',      blurb: 'Model T. 16 crates, steady.' },
  { id: 'roadster',       name: 'Roadster',       blurb: '10 crates, quick.' },
  { id: 'truck',          name: 'Truck',          blurb: '28 crates, slow and long. The big scores, the hard way.' },
  { id: 'whiskey_runner', name: 'Whiskey Runner', blurb: 'Motorcycle. 6 crates, fastest and smallest.' },
]

const TIERS: PopulationTier[] = ['small', 'medium', 'large', 'major']

/** Heat for a leg, counting from 1. `offset` is what the driver's dealings along the way have added or bought off. */
export function legHeat(leg: number, offset = 0): number {
  const base = ARCADE.startHeat + (Math.max(1, leg) - 1) * ARCADE.heatPerLeg
  return Math.max(0, Math.min(ARCADE.maxHeat, base + offset))
}

/** Traffic gets heavier for the first four legs, then stays at its heaviest. */
export function legTier(leg: number): PopulationTier {
  return TIERS[Math.min(TIERS.length - 1, Math.max(1, leg) - 1)]
}

/** A fresh seed for a run. Every leg of the run derives its own from it. */
export function newRunSeed(random: () => number = Math.random): number {
  return 1 + Math.floor(random() * 0x7ffffffe)
}

/**
 * Everything the chase needs for one leg: a full load, hotter each time, on a road made for that leg.
 * `classic` keeps the fixed road with the river in the same place, for testing.
 */
export function legSetup(vehicle: string, leg: number, runSeed: number, heatOffset = 0, classic = false): ChaseParams {
  const spec = CHASE_VEHICLES[vehicle] ?? CHASE_VEHICLES.workhorse
  const seed = ((runSeed + leg * 7919) >>> 0) % 0x7fffffff || 1
  return {
    vehicle: CHASE_VEHICLES[vehicle] ? vehicle : 'workhorse',
    cargo: spec.cargoSlots,
    heat: legHeat(leg, heatOffset),
    populationTier: legTier(leg),
    seed,
    jump: true,
    roadblock: leg >= ARCADE.roadblocksFromLeg,
    // Every leg is a different road, unless the fixed one is asked for.
    course: classic ? undefined : seed,
  }
}

export interface ArcadeRun {
  vehicle: string
  /** County lines crossed so far. */
  legs: number
  /** Crates delivered so far: the score. */
  delivered: number
  /** Seconds driven, including the leg that ended the run. */
  seconds: number
  over: boolean
  /** Heat added to (or bought off) every leg from here on, by deals made at the stops. */
  heatOffset: number
  /** What each crate delivered on the next leg is worth. 1 unless a deal changed it. */
  nextCrateValue: number
}

export function newRun(vehicle: string): ArcadeRun {
  return { vehicle, legs: 0, delivered: 0, seconds: 0, over: false, heatOffset: 0, nextCrateValue: 1 }
}

/**
 * Fold a finished leg into the run. Crates only count if the county line was reached.
 * Running down the officer at a roadblock forfeits any bonus on the load, and every county
 * from there on is hotter for it.
 */
export function applyLeg(run: ArcadeRun, result: ChaseResult): ArcadeRun {
  if (run.over) return run
  const seconds = Math.round((run.seconds + result.seconds) * 10) / 10
  if (!result.escaped) return { ...run, seconds, over: true }
  const struck = result.officerStruck === true
  const earned = Math.round(Math.max(0, result.cargoKept) * (struck ? Math.min(1, run.nextCrateValue) : run.nextCrateValue))
  const heatOffset = run.heatOffset + (struck ? CHASE.officerStruckHeat : 0)
  return { ...run, legs: run.legs + 1, delivered: run.delivered + earned, seconds, nextCrateValue: 1, heatOffset }
}

export interface ArcadeBest { delivered: number; legs: number }

/** More crates delivered wins; county lines crossed breaks a tie. */
export function isBetter(run: ArcadeBest, best: ArcadeBest | null): boolean {
  if (!best) return run.delivered > 0 || run.legs > 0
  return run.delivered > best.delivered || (run.delivered === best.delivered && run.legs > best.legs)
}

type Store = Pick<Storage, 'getItem' | 'setItem'>
const KEY = 'prohibition.getaway.best.v1'

/** Best runs per vehicle, kept in this browser only. Unreadable or missing data reads as none. */
export function loadBests(store: Store | null): Record<string, ArcadeBest> {
  try {
    const parsed: unknown = JSON.parse(store?.getItem(KEY) ?? '{}')
    if (!parsed || typeof parsed !== 'object') return {}
    const out: Record<string, ArcadeBest> = {}
    for (const [id, v] of Object.entries(parsed as Record<string, Partial<ArcadeBest>>)) {
      if (CHASE_VEHICLES[id] && Number.isFinite(v?.delivered) && Number.isFinite(v?.legs)) {
        out[id] = { delivered: Number(v.delivered), legs: Number(v.legs) }
      }
    }
    return out
  } catch {
    return {}
  }
}

/** Record a finished run if it beats the best for its vehicle. Returns the bests and whether this was one. */
export function recordRun(store: Store | null, run: ArcadeRun): { bests: Record<string, ArcadeBest>; isNewBest: boolean } {
  const bests = loadBests(store)
  const isNewBest = isBetter(run, bests[run.vehicle] ?? null)
  if (isNewBest) {
    bests[run.vehicle] = { delivered: run.delivered, legs: run.legs }
    try { store?.setItem(KEY, JSON.stringify(bests)) } catch { /* private mode or full: the run still counts on screen */ }
  }
  return { bests, isNewBest }
}

/** The narrator's verdict on a leg. Dry, and never on the driver's side. */
const NARRATION = {
  crossedWhole: [
    'Not a drop spilled. By midnight it will be in a hundred glasses, and by morning in a dozen fistfights.',
    'The whole load, untouched. The buyer pays in bills that smell of perfume and cordite. You do not ask which came first.',
    'Every crate accounted for. Somewhere tonight a man will drink your work and go home to break something he loves.',
  ],
  crossedLight: [
    'Some of the load is in a ditch with a deputy in it. The county will call it an accident. The county always does.',
    'You arrive lighter than you left. The buyer takes the difference out of your end, and one finger off the count for the insult.',
    'What you threw off the back will be found by children in the morning. That is not your problem. Nothing is, at this speed.',
  ],
  crossedEmpty: [
    'You cross the line with an empty bed. The man you were hauling for does not accept apologies, but he does accept teeth.',
    'Nothing left to deliver. You have risked your neck to move air across a county line.',
  ],
  struckOfficer: [
    'You crossed the line, and left a policeman lying in the road behind you. He had a wife. Every deputy from here on has been told your plates.',
    'The officer you ran down was nineteen. The buyer has heard already and docks you for the trouble. The law will not be so reasonable.',
  ],
  caughtEarly: [
    'Pinched before the first county line. The deputies split your load three ways and book you for the empty truck.',
    'They work you over in the back of the wagon, mostly out of boredom. Your liquor is at the sheriff\'s poker game by nine.',
    'The desk sergeant has seen your kind: farm boys who thought the money was easy. He has buried a few.',
  ],
  caughtLate: [
    'They got you in the end. The men you made rich tonight will not send a lawyer. They will send someone to see what you say.',
    'Pinched. The county drank well because of you, and three of them will not see Sunday. The paper will blame the weather.',
    'The judge who sentences you has your whiskey in his cellar. He gives you two years and compliments the vintage.',
  ],
} as const

export type NarrationKind = keyof typeof NARRATION

/** Which line fits how a leg ended. */
export function narrationKind(run: ArcadeRun, last: ChaseResult): NarrationKind {
  if (!last.escaped) return run.delivered > 0 ? 'caughtLate' : 'caughtEarly'
  if (last.officerStruck === true) return 'struckOfficer'
  if (last.cargoKept <= 0) return 'crossedEmpty'
  return last.cargoDumped + last.cargoSmashed === 0 ? 'crossedWhole' : 'crossedLight'
}

/** The narrator's line for a leg. The same leg always gets the same line. */
export function narrate(run: ArcadeRun, last: ChaseResult): string {
  const pool = NARRATION[narrationKind(run, last)]
  return pool[Math.abs(Math.trunc(last.seed) + run.legs) % pool.length]
}
