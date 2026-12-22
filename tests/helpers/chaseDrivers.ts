/**
 * Scripted drivers for the chase simulation, used to measure and guard the
 * balance. They stand in for players at different skill levels. They are
 * models, not people: a real novice or expert may do better or worse.
 */
import { CHASE_STEP, createChase, stepChase, chaseResult, type ChaseInput, type ChaseParams, type ChaseSim } from '../../src/frontend/src/chase/sim'
import { ddcx, rng } from '../../src/frontend/src/chase/road'
import { CHASE_SIM, type ChaseResult } from '../../src/frontend/src/chase/constants'

export type Driver = (sim: ChaseSim) => ChaseInput

export interface Skill {
  /** How far ahead, in seconds, the driver notices traffic. */
  horizon: number
  /** Metres of wander in where the driver aims, re-drawn a few times a second. */
  wobble: number
  /** Dump a crate at a police car right behind once the bumper meter passes this; null never dumps. */
  dumpAbove: number | null
  /** Keep dumping to get lighter once the meter passes this, wherever the police are; null never does. */
  lightenAbove: number | null
}

export const SKILLS = {
  /** Sees little traffic ahead, weaves, and only throws a crate in a panic. */
  novice: { horizon: 0.8, wobble: 1.3, dumpAbove: 0.7, lightenAbove: null },
  /** Reads the road, holds a line, dumps only when nearly caught. */
  good: { horizon: 2.2, wobble: 0.35, dumpAbove: 0.45, lightenAbove: 0.7 },
  /** Like good, but throws crates as soon as police close in. */
  ruthless: { horizon: 2.2, wobble: 0.35, dumpAbove: 0, lightenAbove: 0.3 },
} satisfies Record<string, Skill>

/** Hands off the wheel. */
export const idleDriver: Driver = () => ({ steer: 0, brake: false, dump: false })

const LINES = [2.5, 0, 4.4, -2.5, 1.2, 3.6]

export function skilledDriver(skill: Skill, seed: number): Driver {
  const R = rng(seed ^ 0x9e3779b9)
  let aim = 2.5, wobble = 0, nextWobble = 0
  return sim => {
    const P = sim.player
    if (sim.time >= nextWobble) { wobble = (R() - 0.5) * 2 * skill.wobble; nextWobble = sim.time + 0.4 + R() * 0.5 }

    // Pick the line with the least traffic in the way.
    const clear = sim.body.halfWid + 0.8 + 0.35
    let best = aim, bestCost = Infinity
    for (const line of LINES) {
      let cost = Math.abs(line - 2.5) * 0.25 + Math.abs(line - aim) * 0.3
      for (const t of sim.traffic) {
        if (t.wreck) continue
        const ds = t.s - P.s
        const closing = P.v - t.v
        if (ds < -4 || closing <= 0) continue
        const eta = ds / closing
        if (eta > skill.horizon) continue
        if (Math.abs(line - t.lat) < clear) cost += 60 / (eta + 0.25)
      }
      if (cost < bestCost) { bestCost = cost; best = line }
    }
    aim = best

    // Bang-bang steering, as with keys or thumbs, with the bend anticipated.
    const want = (aim + wobble - P.lat) * 2.2 - P.latVel * 0.55 + (ddcx(P.s) * P.v * P.v * CHASE_SIM.curvePush) / 24
    const steer = want > 0.18 ? 1 : want < -0.18 ? -1 : 0

    let dump = false
    if (skill.dumpAbove !== null && P.cargo > 0 && P.dumpCd <= 0 && sim.meter >= skill.dumpAbove) {
      for (const c of sim.cops) {
        const gap = P.s - c.s
        if (c.stun <= 0 && gap > 3 && gap < 13 && Math.abs(c.lat - P.lat) < 1.2) { dump = true; break }
      }
    }
    if (!dump && skill.lightenAbove !== null && P.cargo > 0 && P.dumpCd <= 0 && sim.meter >= skill.lightenAbove) dump = true
    return { steer, brake: false, dump }
  }
}

export interface RunOutcome { result: ChaseResult; sim: ChaseSim }

/** Drive one whole chase. */
export function runChase(params: ChaseParams, driver: Driver, maxSeconds = 300): RunOutcome {
  const sim = createChase(params)
  for (let i = 0; i < maxSeconds / CHASE_STEP && sim.status === 'running'; i++) stepChase(sim, driver(sim), CHASE_STEP)
  return { result: chaseResult(sim), sim }
}

export interface Rate { runs: number; escapeRate: number; cratesLost: number; seconds: number }

/** Escape rate over `seeds` different chases with the same setup. */
export function escapeRate(
  setup: Omit<ChaseParams, 'seed'>, makeDriver: (seed: number) => Driver, seeds = 40, firstSeed = 1000,
): Rate {
  let escaped = 0, lost = 0, seconds = 0
  for (let i = 0; i < seeds; i++) {
    const seed = firstSeed + i * 7919
    const { result } = runChase({ ...setup, seed }, makeDriver(seed))
    if (result.escaped) escaped++
    lost += result.cargoDumped + result.cargoSmashed
    seconds += result.seconds
  }
  return { runs: seeds, escapeRate: escaped / seeds, cratesLost: lost / seeds, seconds: seconds / seeds }
}
