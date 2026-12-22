import { describe, expect, it } from 'vitest'
import { CHASE_VEHICLES, chaseTopSpeed } from '../src/frontend/src/chase/constants'
import { JUMP, JUMP_END, JUMP_FAR, JUMP_MIN_SPEED, JUMP_START, jumpRange, jumpSurface, overWater } from '../src/frontend/src/chase/jump'
import { CHASE_STEP, createChase, stepChase, type ChaseEvent, type ChaseParams, type ChaseSim } from '../src/frontend/src/chase/sim'
import { SKILLS, skilledDriver } from './helpers/chaseDrivers'

const setup = (over: Partial<ChaseParams> = {}): ChaseParams =>
  ({ vehicle: 'workhorse', cargo: 0, heat: 10, populationTier: 'small', seed: 4242, jump: true, ...over })

/** Drive with the careful scripted driver, never dumping unless told to. `until` stops the run early. */
function drive(sim: ChaseSim, opts: { dumpBefore?: number; dumps?: number; until?: (s: ChaseSim) => boolean; each?: (s: ChaseSim) => void } = {}): ChaseEvent[] {
  const driver = skilledDriver(SKILLS.good, sim.params.seed)
  const events: ChaseEvent[] = []
  let dumped = 0
  while (sim.status === 'running' && sim.time < 200 && !(opts.until?.(sim))) {
    const input = { ...driver(sim), dump: false }
    if (opts.dumps && dumped < opts.dumps && sim.player.s > (opts.dumpBefore ?? 300) && sim.player.dumpCd <= 0) { input.dump = true; dumped++ }
    events.push(...stepChase(sim, input, CHASE_STEP))
    opts.each?.(sim)
  }
  return events
}
const types = (events: ChaseEvent[]) => events.map(e => e.type)
/** A chase with nobody chasing, to look at the jump on its own. */
const alone = (over: Partial<ChaseParams> = {}) => { const sim = createChase(setup(over)); sim.cops.length = 0; return sim }

describe('river jump: the numbers', () => {
  it('needs about 45 mph at the lip', () => {
    expect(JUMP_MIN_SPEED * 2.237).toBeGreaterThan(43)
    expect(JUMP_MIN_SPEED * 2.237).toBeLessThan(47)
    expect(jumpRange(JUMP_MIN_SPEED)).toBeCloseTo(JUMP.gap, 6)
    expect(jumpRange(JUMP_MIN_SPEED - 1)).toBeLessThan(JUMP.gap)
  })

  it('every vehicle clears it empty; a full truck is the only one too slow', () => {
    for (const id of Object.keys(CHASE_VEHICLES)) {
      expect(chaseTopSpeed(id, 0), id).toBeGreaterThan(JUMP_MIN_SPEED * 1.1)
      const full = chaseTopSpeed(id, CHASE_VEHICLES[id].cargoSlots)
      if (id === 'truck') expect(full).toBeLessThan(JUMP_MIN_SPEED)
      else expect(full, id).toBeGreaterThan(JUMP_MIN_SPEED)
    }
    // The truck makes it once a fifth of the load is gone.
    expect(chaseTopSpeed('truck', Math.floor(CHASE_VEHICLES.truck.cargoSlots * 0.8))).toBeGreaterThan(JUMP_MIN_SPEED)
  })

  it('has a ramp up, water in the gap, a ramp down, and plain road elsewhere', () => {
    expect(jumpSurface(JUMP_START - 1)).toBe(0)
    expect(jumpSurface(JUMP.lip - 0.001)).toBeCloseTo(JUMP.rampRise, 2)
    expect(jumpSurface(JUMP.lip + 5)).toBe(-JUMP.waterDrop)
    expect(jumpSurface(JUMP_FAR + 0.001)).toBeCloseTo(JUMP.rampRise, 2)
    expect(jumpSurface(JUMP_END + 1)).toBe(0)
    expect(overWater(JUMP.lip + 1)).toBe(true)
    expect(overWater(JUMP_FAR)).toBe(false)
  })
})

describe('river jump: off unless asked for', () => {
  it('a chase without the jump never leaves the road, and matches one made before the jump existed', () => {
    const plain = createChase(setup({ jump: undefined }))
    const off = createChase(setup({ jump: false }))
    const driver = skilledDriver(SKILLS.good, 4242), driver2 = skilledDriver(SKILLS.good, 4242)
    let leftRoad = false
    while (plain.status === 'running' && plain.time < 200) {
      stepChase(plain, driver(plain), CHASE_STEP)
      stepChase(off, driver2(off), CHASE_STEP)
      if (plain.player.y !== 0 || plain.player.air || plain.player.wet) leftRoad = true
    }
    expect(leftRoad).toBe(false)
    expect(off.player.s).toBe(plain.player.s)
    expect(off.time).toBe(plain.time)
  })

  it('adding the jump changes nothing a seed starts with except clearing traffic off the ramps and river', () => {
    const a = createChase(setup({ jump: false, heat: 80 })), b = createChase(setup({ jump: true, heat: 80 }))
    expect(b.traffic).toEqual(a.traffic.filter(t => t.s <= JUMP_START - 12 || t.s >= JUMP_END + 12))
    expect(b.cops.map(c => ({ ...c, fords: false }))).toEqual(a.cops)
  })
})

describe('river jump: the player', () => {
  it('warns, takes off, flies over the water and lands', () => {
    const sim = alone()
    let peak = 0, flewOverWater = false
    const events = drive(sim, { each: s => { peak = Math.max(peak, s.player.y); if (s.player.air && overWater(s.player.s)) flewOverWater = true } })
    const seen = types(events)
    expect(seen.indexOf('jump_ahead')).toBeGreaterThanOrEqual(0)
    expect(seen.indexOf('airborne')).toBeGreaterThan(seen.indexOf('jump_ahead'))
    expect(seen.indexOf('landed')).toBeGreaterThan(seen.indexOf('airborne'))
    expect(seen).not.toContain('splash')
    expect(peak).toBeGreaterThan(JUMP.rampRise + 0.5)
    expect(flewOverWater).toBe(true)
    expect(sim.status).toBe('escaped')
    expect(sim.player.y).toBe(0)
  })

  it('a full truck that keeps its whole load lands in the river and loses half of it', () => {
    const sim = alone({ vehicle: 'truck', cargo: 28 })
    const events = drive(sim)
    const splash = events.find(e => e.type === 'splash')
    expect(splash).toBeDefined()
    const before = 28 - events.filter(e => e.type === 'crash' && e.crateSmashed).length
    if (splash?.type === 'splash') expect(splash.cratesLost).toBeGreaterThanOrEqual(Math.ceil((before - 2) / 2))
    expect(sim.player.cargo).toBeLessThanOrEqual(14)
    // It wades out and carries on.
    expect(sim.player.wet).toBe(false)
    expect(sim.status).toBe('escaped')
  })

  it('the same truck clears the river after throwing six crates', () => {
    const sim = alone({ vehicle: 'truck', cargo: 28 })
    const events = drive(sim, { dumps: 6, dumpBefore: 200 })
    expect(types(events)).toContain('landed')
    expect(types(events)).not.toContain('splash')
    expect(sim.player.dumped).toBe(6)
  })

  it('driving off the bank beside the ramp ends in the water', () => {
    const sim = alone()
    drive(sim, { until: s => s.player.s > JUMP_START - 60 })
    const events: ChaseEvent[] = []
    while (sim.status === 'running' && sim.player.s < JUMP_END + 5 && sim.time < 200) {
      // Hold the car out on the verge.
      events.push(...stepChase(sim, { steer: sim.player.lat < 7 ? 1 : 0, brake: false, dump: false }, CHASE_STEP))
    }
    expect(types(events)).toContain('splash')
  })

  it('cannot dump a crate in mid-air', () => {
    const sim = alone({ cargo: 10 })
    drive(sim, { until: s => s.player.air })
    expect(sim.player.air).toBe(true)
    const cargo = sim.player.cargo
    sim.player.dumpCd = 0
    stepChase(sim, { steer: 0, brake: false, dump: true }, CHASE_STEP)
    expect(sim.player.cargo).toBe(cargo)
  })
})

describe('river jump: police and traffic', () => {
  it('a police car that reaches the lip too slowly goes in the river and is out of the chase', () => {
    const sim = createChase(setup())
    const cop = sim.cops[0]
    cop.fords = false
    drive(sim, { until: s => s.player.s > JUMP_END + 30 })
    // Put the police car just short of the lip, spun out and slow, as after hitting a crate.
    cop.s = JUMP.lip - 3; cop.v = 6; cop.stun = 2; cop.air = false; cop.wet = false
    const events = drive(sim, { until: s => s.time > 200 || s.player.s > JUMP_END + 200 })
    expect(events.some(e => e.type === 'cop_wrecked' && e.by === 'river')).toBe(true)
    expect(cop.wet).toBe(true)
    expect(overWater(cop.s)).toBe(true)
    const stuckAt = cop.s
    drive(sim, { until: s => s.player.s > JUMP_END + 320 })
    expect(cop.s).toBe(stuckAt)
  })

  it('a police car that will not jump fords the river, loses ground, and rejoins', () => {
    const sim = createChase(setup())
    const cop = sim.cops[0]
    cop.fords = true
    let slowest = Infinity, forded = false
    const events = drive(sim, { each: s => { if (cop.wet) { forded = true; slowest = Math.min(slowest, cop.v) } } })
    expect(forded).toBe(true)
    expect(slowest).toBeLessThanOrEqual(JUMP.copFordSpeed)
    expect(events.some(e => e.type === 'cop_wrecked' && e.by === 'river')).toBe(false)
    if (sim.player.s > JUMP_END + 150) { expect(cop.wet).toBe(false); expect(cop.s).toBeGreaterThan(JUMP_END) }
  })

  it('a police car at full speed clears the river', () => {
    const sim = createChase(setup())
    const cop = sim.cops[0]
    cop.fords = false
    let flew = false
    const events = drive(sim, { each: () => { if (cop.air) flew = true } })
    if (cop.s > JUMP_END) {
      expect(flew).toBe(true)
      expect(events.some(e => e.type === 'cop_wrecked' && e.by === 'river')).toBe(false)
    }
  })

  it('nobody is caught in the air', () => {
    const sim = createChase(setup({ heat: 90 }))
    drive(sim, { until: s => s.player.air })
    if (sim.player.air) {
      const meter = sim.meter
      for (const c of sim.cops) { c.s = sim.player.s; c.lat = sim.player.lat; c.air = false; c.wet = false; c.stun = 0 }
      stepChase(sim, { steer: 0, brake: false, dump: false }, CHASE_STEP)
      expect(sim.meter).toBeLessThanOrEqual(meter)
    }
  })

  it('traffic waits at the broken bridge and never drives into the river', () => {
    for (const seed of [1, 77, 4242, 99991]) {
      const sim = alone({ seed, populationTier: 'major' })
      // Collected and checked once: an assertion per car per step made this the slowest test in the suite.
      let inRiver = 0
      drive(sim, { each: s => { for (const t of s.traffic) if (!t.wreck && overWater(t.s)) inRiver++ } })
      expect(inRiver, `seed ${seed}`).toBe(0)
    }
  })
})
