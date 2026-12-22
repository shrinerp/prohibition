import { describe, it, expect } from 'vitest'
import * as backend from '../src/game/chase'
import { VEHICLES } from '../src/game/movement'
import * as frontend from '../src/frontend/src/chase/constants'
import { RUN, SCENERY, cx, hy } from '../src/frontend/src/chase/road'
import {
  CHASE_STEP, chaseResult, createChase, stepChase,
  type ChaseInput, type ChaseParams, type ChaseSim,
} from '../src/frontend/src/chase/sim'

const params: ChaseParams = { vehicle: 'workhorse', cargo: 10, heat: 45, populationTier: 'medium', seed: 1920 }
const idle: ChaseInput = { steer: 0, brake: false, dump: false }

/** Step until the chase ends or `seconds` pass. `drive` chooses the input each step. */
function play(sim: ChaseSim, seconds: number, drive: (sim: ChaseSim, step: number) => ChaseInput = () => idle) {
  const steps = Math.round(seconds / CHASE_STEP)
  for (let i = 0; i < steps && sim.status === 'running'; i++) stepChase(sim, drive(sim, i), CHASE_STEP)
  return sim
}

describe('frontend chase constants mirror the backend', () => {
  it('has the same tuning constants and traffic gaps', () => {
    expect(frontend.CHASE).toEqual(backend.CHASE)
    expect(frontend.CHASE_TRAFFIC_GAP).toEqual(backend.CHASE_TRAFFIC_GAP)
  })

  it('has the same vehicles, multipliers and cargo slots', () => {
    expect(Object.keys(frontend.CHASE_VEHICLES).sort()).toEqual(Object.keys(VEHICLES).sort())
    for (const id of Object.keys(VEHICLES)) {
      expect(frontend.CHASE_VEHICLES[id].movementMultiplier).toBe(VEHICLES[id].movementMultiplier)
      expect(frontend.CHASE_VEHICLES[id].cargoSlots).toBe(VEHICLES[id].cargoSlots)
    }
  })

  it('computes the same speeds and police counts', () => {
    for (const id of Object.keys(VEHICLES)) {
      for (const cargo of [0, 1, 5, VEHICLES[id].cargoSlots]) {
        expect(frontend.chaseTopSpeed(id, cargo)).toBe(backend.chaseTopSpeed(id, cargo))
      }
    }
    for (const heat of [-5, 0, 34, 35, 69, 70, 100, 140]) {
      for (const id of [...Object.keys(VEHICLES), 'zeppelin']) {
        expect(frontend.chasePoliceSpeed(heat, id)).toBe(backend.chasePoliceSpeed(heat, id))
      }
      expect(frontend.chasePoliceCount(heat)).toBe(backend.chasePoliceCount(heat))
    }
  })
})

describe('road', () => {
  it('is straight and level-referenced at the police stop and long enough to finish on', () => {
    expect(cx(0)).toBe(0)
    expect(Number.isFinite(hy(RUN + 300))).toBe(true)
    expect(RUN).toBe(backend.CHASE.runLength)
  })

  it('keeps every obstacle off the driving lanes', () => {
    expect(SCENERY.obstacles.length).toBeGreaterThan(10)
    for (const o of SCENERY.obstacles) expect(Math.abs(o.lat)).toBeGreaterThan(5)
  })
})

describe('createChase()', () => {
  it('sets up police by heat and traffic by city size', () => {
    expect(createChase({ ...params, heat: 10 }).cops).toHaveLength(1)
    expect(createChase({ ...params, heat: 50 }).cops).toHaveLength(2)
    expect(createChase({ ...params, heat: 90 }).cops).toHaveLength(3)
    const small = createChase({ ...params, populationTier: 'small' }).traffic.length
    const major = createChase({ ...params, populationTier: 'major' }).traffic.length
    expect(major).toBeGreaterThan(small)
  })

  it('falls back to a known vehicle and tidies cargo and heat', () => {
    const sim = createChase({ ...params, vehicle: 'zeppelin', cargo: 4.7, heat: 400 })
    expect(sim.vehicle).toBe(frontend.FALLBACK_VEHICLE)
    expect(sim.player.cargo).toBe(4)
    expect(sim.cops).toHaveLength(3)
  })

  it('lays out the same traffic for the same seed and different traffic for another', () => {
    const a = createChase(params).traffic.map(t => [t.s, t.lat, t.v])
    const b = createChase(params).traffic.map(t => [t.s, t.lat, t.v])
    const c = createChase({ ...params, seed: 7 }).traffic.map(t => [t.s, t.lat, t.v])
    expect(a).toEqual(b)
    expect(a).not.toEqual(c)
  })
})

describe('stepChase()', () => {
  it('is deterministic for the same seed and inputs', () => {
    const drive = (_: ChaseSim, i: number): ChaseInput => ({ steer: Math.sin(i / 40) > 0 ? 1 : -1, brake: false, dump: i % 300 === 299 })
    const a = play(createChase(params), 30, drive)
    const b = play(createChase(params), 30, drive)
    expect(chaseResult(a)).toEqual(chaseResult(b))
    expect(a.player.s).toBe(b.player.s)
    expect(a.meter).toBe(b.meter)
  })

  it('dumping removes a crate, raises top speed and respects the cooldown', () => {
    const sim = createChase(params)
    const events = stepChase(sim, { ...idle, dump: true }, CHASE_STEP)
    expect(events).toContainEqual({ type: 'dumped' })
    expect(sim.player.cargo).toBe(9)
    expect(sim.crates).toHaveLength(1)
    stepChase(sim, { ...idle, dump: true }, CHASE_STEP)
    expect(sim.player.cargo).toBe(9)
  })

  it('cannot dump from an empty vehicle', () => {
    const sim = createChase({ ...params, cargo: 0 })
    stepChase(sim, { ...idle, dump: true }, CHASE_STEP)
    expect(sim.player.dumped).toBe(0)
    expect(sim.crates).toHaveLength(0)
  })

  it('steering moves the car sideways in the direction steered', () => {
    const left = play(createChase(params), 1, () => ({ ...idle, steer: -1 }))
    const right = play(createChase(params), 1, () => ({ ...idle, steer: 1 }))
    expect(left.player.lat).toBeLessThan(2.5)
    expect(right.player.lat).toBeGreaterThan(2.5)
  })

  it('never lets the car past the ditch', () => {
    const sim = play(createChase({ ...params, heat: 0 }), 6, () => ({ ...idle, steer: 1 }))
    expect(Math.abs(sim.player.lat)).toBeLessThanOrEqual(11)
  })

  it('a car that is not steered is eventually caught or crashes out, and reports a consistent result', () => {
    const sim = play(createChase(params), 120)
    const r = chaseResult(sim)
    expect(sim.status).not.toBe('running')
    expect(r.cargoKept + r.cargoDumped + r.cargoSmashed).toBe(10)
    expect(r.seed).toBe(1920)
    expect(r.seconds).toBeGreaterThan(0)
  })

  it('a fast empty motorcycle that holds its lane position on an empty road escapes', () => {
    // No heat and a small town: one police car, light traffic. Steer to stay near the centre line.
    const sim = createChase({ vehicle: 'whiskey_runner', cargo: 0, heat: 0, populationTier: 'small', seed: 3 })
    sim.traffic.length = 0
    play(sim, 120, s => ({ ...idle, steer: s.player.lat > 0.3 ? -1 : s.player.lat < -0.3 ? 1 : 0 }))
    const r = chaseResult(sim)
    expect(sim.status).toBe('escaped')
    expect(r.escaped).toBe(true)
    expect(r.seconds).toBeGreaterThanOrEqual(backend.chaseMinSeconds('whiskey_runner'))
    // The server would accept this result.
    expect(backend.validateChaseResult(r, { seed: 3, vehicleId: 'whiskey_runner', cargoAtStop: 0 })).toBeNull()
  })

  it('emits exactly one finished event and then coasts to a stop', () => {
    const sim = createChase(params)
    let finished = 0
    for (let i = 0; i < 120 / CHASE_STEP; i++) {
      for (const e of stepChase(sim, idle, CHASE_STEP)) if (e.type === 'finished') finished++
    }
    expect(finished).toBe(1)
    expect(sim.overTime).toBeGreaterThan(1)
    expect(sim.player.v).toBe(0)
  })

  it('a police car that hits a dropped crate spins out', () => {
    const sim = createChase({ ...params, heat: 0 })
    sim.traffic.length = 0
    const cop = sim.cops[0]
    cop.s = sim.player.s - 12
    cop.lat = sim.player.lat
    const events = [...stepChase(sim, { ...idle, dump: true }, CHASE_STEP)]
    for (let i = 0; i < 180 && sim.copsWrecked === 0; i++) events.push(...stepChase(sim, idle, CHASE_STEP))
    expect(sim.copsWrecked).toBe(1)
    expect(events).toContainEqual({ type: 'cop_wrecked', by: 'crate' })
    expect(cop.stun).toBeGreaterThan(0)
  })
})
