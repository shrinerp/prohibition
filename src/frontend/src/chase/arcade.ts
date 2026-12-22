/**
 * "The Getaway": the chase as a one-player game of its own, outside any match.
 *
 * A run is a string of legs. Every leg starts with a full load and ends at a
 * county line; the crates still aboard there are delivered and count as the
 * score. Each leg is hotter than the last, and the run ends when the driver is
 * caught. Nothing here touches the server or a real game.
 */
import { CHASE_VEHICLES, type ChaseResult, type PopulationTier } from './constants'
import type { ChaseParams } from './sim'

export const ARCADE = {
  /** Heat on the first leg, and how much each escape adds. */
  startHeat: 10,
  heatPerLeg: 15,
  maxHeat: 100,
} as const

export const ARCADE_VEHICLES: Array<{ id: string; name: string; blurb: string }> = [
  { id: 'workhorse',      name: 'Workhorse',      blurb: 'Model T. 16 crates, steady.' },
  { id: 'roadster',       name: 'Roadster',       blurb: '10 crates, quick.' },
  { id: 'truck',          name: 'Truck',          blurb: '28 crates, slow and long. The big scores, the hard way.' },
  { id: 'whiskey_runner', name: 'Whiskey Runner', blurb: 'Motorcycle. 6 crates, fastest and smallest.' },
]

const TIERS: PopulationTier[] = ['small', 'medium', 'large', 'major']

/** Heat for a leg, counting from 1. */
export function legHeat(leg: number): number {
  return Math.min(ARCADE.maxHeat, ARCADE.startHeat + (Math.max(1, leg) - 1) * ARCADE.heatPerLeg)
}

/** Traffic gets heavier for the first four legs, then stays at its heaviest. */
export function legTier(leg: number): PopulationTier {
  return TIERS[Math.min(TIERS.length - 1, Math.max(1, leg) - 1)]
}

/** A fresh seed for a run. Every leg of the run derives its own from it. */
export function newRunSeed(random: () => number = Math.random): number {
  return 1 + Math.floor(random() * 0x7ffffffe)
}

/** Everything the chase needs for one leg: a full load, hotter each time. */
export function legSetup(vehicle: string, leg: number, runSeed: number): ChaseParams {
  const spec = CHASE_VEHICLES[vehicle] ?? CHASE_VEHICLES.workhorse
  return {
    vehicle: CHASE_VEHICLES[vehicle] ? vehicle : 'workhorse',
    cargo: spec.cargoSlots,
    heat: legHeat(leg),
    populationTier: legTier(leg),
    seed: ((runSeed + leg * 7919) >>> 0) % 0x7fffffff || 1,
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
}

export function newRun(vehicle: string): ArcadeRun {
  return { vehicle, legs: 0, delivered: 0, seconds: 0, over: false }
}

/** Fold a finished leg into the run. Crates only count if the county line was reached. */
export function applyLeg(run: ArcadeRun, result: ChaseResult): ArcadeRun {
  if (run.over) return run
  const seconds = Math.round((run.seconds + result.seconds) * 10) / 10
  if (!result.escaped) return { ...run, seconds, over: true }
  return { ...run, legs: run.legs + 1, delivered: run.delivered + Math.max(0, result.cargoKept), seconds }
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
    'Not a drop spilled. The buyer wept. You pretended not to notice, and charged him extra.',
    'The whole load, untouched. Either you are very good or the police are very distracted, and you have decided not to ask.',
    'Every crate accounted for. You consider going straight, and laugh so hard you nearly miss the turn.',
  ],
  crossedLight: [
    'Some of the load is now decorating a police radiator. Call it a donation to the widows and orphans.',
    'You arrive lighter than you left. So does every man who has met a county sheriff.',
    'The buyer counts the crates, then counts them again, slower. You admire the scenery.',
  ],
  crossedEmpty: [
    'You cross the line with an empty bed and a clear conscience. Only one of those pays.',
    'Nothing left to deliver. The buyer asks what he is paying for. "The story," you tell him.',
  ],
  caughtEarly: [
    'Pinched before the first county line. Your mother was right about you, and she would like that noted.',
    'You told the officer the crates were medicinal. He asked for which disease. You said "Tuesday."',
    'The desk sergeant calls it his easiest collar since the man who tried to bribe him with his own wallet.',
  ],
  caughtLate: [
    'They got you in the end. They always do. But a great many people are having a better evening because of you.',
    'Pinched — though not before the county got its drink. Somewhere a speakeasy toasts your name and mispronounces it.',
    'The judge will call it a career. You would have called it a pretty good Thursday.',
  ],
} as const

export type NarrationKind = keyof typeof NARRATION

/** Which line fits how a leg ended. */
export function narrationKind(run: ArcadeRun, last: ChaseResult): NarrationKind {
  if (!last.escaped) return run.delivered > 0 ? 'caughtLate' : 'caughtEarly'
  if (last.cargoKept <= 0) return 'crossedEmpty'
  return last.cargoDumped + last.cargoSmashed === 0 ? 'crossedWhole' : 'crossedLight'
}

/** The narrator's line for a leg. The same leg always gets the same line. */
export function narrate(run: ArcadeRun, last: ChaseResult): string {
  const pool = NARRATION[narrationKind(run, last)]
  return pool[Math.abs(Math.trunc(last.seed) + run.legs) % pool.length]
}
