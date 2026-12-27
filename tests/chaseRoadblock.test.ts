import { describe, expect, it } from 'vitest'
import { CHASE as BACKEND, resolveRunChase } from '../src/game/chase'
import { ARCADE, applyLeg, legSetup, narrationKind, newRun } from '../src/frontend/src/chase/arcade'
import { CHASE, CHASE_VEHICLES, chaseTopSpeed } from '../src/frontend/src/chase/constants'
import { JUMP } from '../src/frontend/src/chase/jump'
import { CLASSIC, ROADBLOCK_ROOM, RUN, makeCourse } from '../src/frontend/src/chase/road'
import { BLOCK, ramSpeed } from '../src/frontend/src/chase/roadblock'
import { CHASE_STEP, chaseResult, createChase, stepChase, type ChaseEvent, type ChaseParams, type ChaseSim } from '../src/frontend/src/chase/sim'
import { SKILLS, escapeRate, runChase, skilledDriver } from './helpers/chaseDrivers'

const setup = (over: Partial<ChaseParams> = {}): ChaseParams =>
  ({ vehicle: 'truck', cargo: 10, heat: 60, populationTier: 'small', seed: 4242, ...over })
const VEHICLES = Object.keys(CHASE_VEHICLES)

/** A chase with an empty road and nobody chasing, the car put `back` metres before the block. */
function approach(over: Partial<ChaseParams>, at: { lat: number; v: number; back?: number }): ChaseSim {
  const sim = createChase(setup(over))
  sim.cops.length = 0
  sim.traffic.length = 0
  const B = sim.block!
  B.warned = true
  B.flagman = 'clear'
  sim.player.s = B.s - (at.back ?? 6)
  sim.player.lat = at.lat
  sim.player.v = at.v
  return sim
}
/** Hold the wheel straight for a while and collect what happened. */
function roll(sim: ChaseSim, seconds = 1.5): ChaseEvent[] {
  const events: ChaseEvent[] = []
  for (let i = 0; i < seconds / CHASE_STEP && sim.status === 'running'; i++) {
    events.push(...stepChase(sim, { steer: 0, brake: false, dump: false }, CHASE_STEP))
  }
  return events
}
const of = <T extends ChaseEvent['type']>(events: ChaseEvent[], type: T) =>
  events.filter((e): e is Extract<ChaseEvent, { type: T }> => e.type === type)

describe('roadblock: where it stands', () => {
  it('the match road has one, past halfway and well short of the county line', () => {
    const B = CLASSIC.roadblock!
    expect(B.s).toBeGreaterThan(RUN / 2)
    expect(B.s).toBeLessThanOrEqual(RUN - ROADBLOCK_ROOM.fromEnd)
    expect(B.s - (CLASSIC.jumpLip! + JUMP.gap + JUMP.rampLength)).toBeGreaterThanOrEqual(ROADBLOCK_ROOM.after)
  })

  it('on generated roads it keeps clear of the river, every shortcut, the town and the county line', () => {
    let withBlock = 0
    for (let i = 1; i <= 400; i++) {
      const c = makeCourse(i * 7919 + 13)
      const B = c.roadblock
      if (!B) continue
      withBlock++
      expect(B.s, String(c.seed)).toBeGreaterThanOrEqual(ROADBLOCK_ROOM.earliest)
      expect(B.s, String(c.seed)).toBeLessThanOrEqual(RUN - ROADBLOCK_ROOM.fromEnd)
      for (const t of c.tracks) {
        expect(B.s <= t.from - ROADBLOCK_ROOM.before || B.s >= t.to + ROADBLOCK_ROOM.after, `${c.seed} shortcut`).toBe(true)
      }
      if (c.jumpLip !== null) {
        const far = c.jumpLip + JUMP.gap + JUMP.rampLength
        expect(B.s <= c.jumpLip - ROADBLOCK_ROOM.before || B.s >= far + ROADBLOCK_ROOM.after, `${c.seed} river`).toBe(true)
      }
      // Nothing to hit on either verge.
      expect(c.scenery.obstacles.some(o => Math.abs(o.s - B.s) < ROADBLOCK_ROOM.cleared - 1 && Math.abs(o.lat) < 13), String(c.seed)).toBe(false)
    }
    // Most roads have room for one, and some do not.
    expect(withBlock).toBeGreaterThan(200)
    expect(withBlock).toBeLessThan(400)
  })

  it('is the same every time for the same road, and leaves the rest of the road as it was', () => {
    const a = makeCourse(90210), b = makeCourse(90210)
    expect(a.roadblock).toEqual(b.roadblock)
    expect(a.curve).toEqual(b.curve)
  })
})

describe('roadblock: when the police set one up', () => {
  it('in a match, from 50 heat', () => {
    expect(BLOCK.fromHeat).toBe(50)
    expect(createChase(setup({ heat: 49 })).block).toBeNull()
    expect(createChase(setup({ heat: 50 })).block).not.toBeNull()
  })

  it('the chase can say so either way, and a road with no room never has one', () => {
    expect(createChase(setup({ heat: 10, roadblock: true })).block).not.toBeNull()
    expect(createChase(setup({ heat: 100, roadblock: false })).block).toBeNull()
    let bare = 1
    while (makeCourse(bare).roadblock) bare++
    expect(createChase(setup({ heat: 100, roadblock: true, course: bare })).block).toBeNull()
  })

  it('without one a chase runs exactly as it did before roadblocks existed', () => {
    const quiet = runChase(setup({ heat: 40, seed: 77 }), skilledDriver(SKILLS.good, 77))
    const off = runChase(setup({ heat: 40, seed: 77, roadblock: false }), skilledDriver(SKILLS.good, 77))
    expect(quiet.result).toEqual(off.result)
    expect(quiet.result.officerStruck).toBeUndefined()
  })

  it('The Getaway brings them in on the third leg', () => {
    expect(ARCADE.roadblocksFromLeg).toBe(3)
    expect(legSetup('truck', 1, 5).roadblock).toBe(false)
    expect(legSetup('truck', 2, 5).roadblock).toBe(false)
    expect(legSetup('truck', 3, 5).roadblock).toBe(true)
    expect(legSetup('truck', 9, 5).roadblock).toBe(true)
  })

  it('warns once, with the speed to ram it at, or that this vehicle cannot', () => {
    for (const vehicle of VEHICLES) {
      const sim = approach({ vehicle, cargo: 0 }, { lat: 0, v: 5, back: BLOCK.warnDistance + 2 })
      sim.block!.warned = false
      const warned = of(roll(sim, 2), 'roadblock_ahead')
      expect(warned, vehicle).toHaveLength(1)
      expect(warned[0].open).toBe(sim.block!.open)
      const need = ramSpeed(vehicle)
      if (need === null) expect(warned[0].ramMph).toBeNull()
      else expect(warned[0].ramMph).toBe(Math.ceil(need * 2.237))
    }
  })
})

describe('roadblock: ramming it', () => {
  it('weight decides: the truck needs least speed, the roadster most, the motorcycle cannot', () => {
    expect(ramSpeed('truck')!).toBeLessThan(ramSpeed('workhorse')!)
    expect(ramSpeed('workhorse')!).toBeLessThan(ramSpeed('roadster')!)
    expect(ramSpeed('whiskey_runner')).toBeNull()
    expect(ramSpeed('zeppelin')).toBeNull()
  })

  it('the truck and the pickup can reach the speed fully loaded; the roadster has to shed half its load first', () => {
    const full = (id: string) => chaseTopSpeed(id, CHASE_VEHICLES[id].cargoSlots)
    expect(full('truck')).toBeGreaterThan(ramSpeed('truck')! + 1)
    expect(full('workhorse')).toBeGreaterThan(ramSpeed('workhorse')!)
    expect(full('roadster')).toBeLessThan(ramSpeed('roadster')!)
    expect(chaseTopSpeed('roadster', CHASE_VEHICLES.roadster.cargoSlots / 2)).toBeGreaterThan(ramSpeed('roadster')!)
    // Empty, every one of them that can ram has speed to spare.
    for (const id of VEHICLES) if (ramSpeed(id) !== null) expect(chaseTopSpeed(id, 0), id).toBeGreaterThan(ramSpeed(id)! + 3)
  })

  it('through the gap between the bumpers costs one crate and some speed, and the chase goes on', () => {
    const sim = approach({}, { lat: 0.3, v: 20 })
    const events = roll(sim, 0.4)
    const [hit] = of(events, 'smashed_through')
    expect(hit).toEqual({ type: 'smashed_through', clean: true, cratesLost: BLOCK.cleanCrates })
    expect(sim.status).toBe('running')
    expect(sim.player.cargo).toBe(10 - BLOCK.cleanCrates)
    expect(sim.player.smashed).toBe(BLOCK.cleanCrates)
    expect(sim.player.s).toBeGreaterThan(sim.block!.s)
    expect(sim.player.v).toBeLessThan(20 * BLOCK.cleanSpeedKept + 2)
    expect(sim.block!.smashed).toBe(true)
  })

  it('through the side of a car costs more', () => {
    const sim = approach({}, { lat: 3, v: 20 })
    const [hit] = of(roll(sim, 0.4), 'smashed_through')
    expect(hit).toEqual({ type: 'smashed_through', clean: false, cratesLost: BLOCK.roughCrates })
    expect(BLOCK.roughSpeedKept).toBeLessThan(BLOCK.cleanSpeedKept)
  })

  it('an empty vehicle loses no crates', () => {
    const sim = approach({ cargo: 0 }, { lat: 0, v: 22 })
    expect(of(roll(sim, 0.4), 'smashed_through')[0].cratesLost).toBe(0)
    expect(sim.player.smashed).toBe(0)
  })

  it('too slow ends the chase on the spot', () => {
    const sim = approach({ vehicle: 'roadster', cargo: 4 }, { lat: 0, v: ramSpeed('roadster')! - 3, back: 2.5 })
    const events = roll(sim, 0.5)
    expect(events.map(e => e.type)).toEqual(expect.arrayContaining(['stopped_at_block', 'finished']))
    expect(of(events, 'finished')[0].escaped).toBe(false)
    expect(sim.status).toBe('caught')
    expect(sim.player.v).toBe(0)
    expect(sim.player.s).toBeLessThan(sim.block!.s)
    expect(chaseResult(sim)).toMatchObject({ escaped: false, cargoKept: 4 })
  })

  it('the motorcycle is stopped however fast it is going', () => {
    const sim = approach({ vehicle: 'whiskey_runner', cargo: 0 }, { lat: 0, v: 34, back: 3 })
    roll(sim, 0.5)
    expect(sim.status).toBe('caught')
  })

  it('a police car on the bumper drives into the wreckage; one further back does not', () => {
    const sim = approach({ heat: 80 }, { lat: 0, v: 20 })
    const fresh = createChase(setup({ heat: 80 })).cops
    sim.cops.push(fresh[0], fresh[1])
    sim.cops[0].s = sim.player.s - (BLOCK.wreckageReach - 3); sim.cops[0].lat = 0; sim.cops[0].v = 20
    sim.cops[1].s = sim.player.s - 60; sim.cops[1].lat = 0; sim.cops[1].v = 20
    const events = roll(sim, 0.4)
    expect(of(events, 'cop_wrecked').map(e => e.by)).toEqual(['roadblock'])
    expect(sim.cops[0].stun).toBeGreaterThan(0)
    expect(sim.cops[1].stun).toBeLessThanOrEqual(0)
  })
})

describe('roadblock: going round', () => {
  it('the open verge is clear and the other is not', () => {
    for (const open of [1, -1] as const) {
      const clear = approach({ vehicle: 'whiskey_runner', cargo: 0 }, { lat: 0, v: 12, back: 3 })
      clear.block!.open = open
      clear.player.lat = open * 7.3
      const events = roll(clear, 1)
      expect(clear.status, `open ${open}`).toBe('running')
      expect(clear.player.s).toBeGreaterThan(clear.block!.s)
      expect(events.some(e => e.type === 'smashed_through' || e.type === 'stopped_at_block')).toBe(false)
      expect(clear.block!.smashed).toBe(false)

      const shut = approach({}, { lat: 0, v: 22, back: 3 })
      shut.block!.open = open
      shut.player.lat = -open * 7.3
      roll(shut, 1)
      // Not even the truck gets through the wagon.
      expect(shut.status, `shut ${open}`).toBe('caught')
    }
  })

  it('half on the paving is not round it', () => {
    const sim = approach({ vehicle: 'whiskey_runner', cargo: 0 }, { lat: 0, v: 12, back: 3 })
    sim.player.lat = sim.block!.open * 5.4
    roll(sim, 1)
    expect(sim.status).toBe('caught')
  })

  it('the verge is slow going, but quicker than open country', () => {
    expect(BLOCK.vergeSpeed).toBeLessThan(0.75)
    const sim = approach({ vehicle: 'roadster', cargo: 0 }, { lat: 0, v: 30, back: 30 })
    sim.player.lat = sim.block!.open * 7.3
    for (let i = 0; i < 90; i++) stepChase(sim, { steer: sim.block!.open * (sim.player.lat * sim.block!.open < 7.3 ? 1 : 0), brake: false, dump: false }, CHASE_STEP)
    const top = chaseTopSpeed('roadster', 0)
    expect(sim.player.v).toBeLessThan(top * (BLOCK.vergeSpeed + 0.08))
    expect(sim.player.v).toBeGreaterThan(top * 0.45)
  })

  it('the police get round it too, and still catch a driver who dawdles', () => {
    for (const vehicle of VEHICLES) {
      const seed = 31337
      const sim = createChase(setup({ vehicle, cargo: 0, heat: 80, seed }))
      const B = sim.block!
      const driver = skilledDriver(SKILLS.good, seed)
      let passed = 0
      while (sim.status === 'running' && sim.time < 200) {
        stepChase(sim, driver(sim), CHASE_STEP)
        passed = Math.max(passed, sim.cops.filter(c => c.s > B.s + 10).length)
      }
      expect(sim.player.s, vehicle).toBeGreaterThan(B.s)
      expect(passed, vehicle).toBeGreaterThan(0)
    }
  })

  it('traffic is held either side and never left standing in the gap', () => {
    const sim = createChase(setup({ heat: 80, populationTier: 'major', seed: 9 }))
    const B = sim.block!
    sim.cops.length = 0
    sim.player.v = 0
    for (let i = 0; i < 60 * 40; i++) { sim.player.s = 100; sim.player.v = 0; sim.meter = 0; stepChase(sim, { steer: 0, brake: true, dump: false }, CHASE_STEP) }
    for (const t of sim.traffic) {
      if (t.wreck) continue
      expect(Math.abs(t.s - B.s), `car at ${t.s.toFixed(0)}`).toBeGreaterThan(BLOCK.trafficHeldAt - 2)
    }
  })
})

describe('roadblock: the officer in the road', () => {
  const before = (over: Partial<ChaseParams>, lat: number, v: number) => {
    const sim = approach(over, { lat, v, back: BLOCK.flagmanAhead + 3 })
    sim.block!.flagman = 'waving'
    return sim
  }

  it('is run down by a car at speed on his line, and the result says so', () => {
    const sim = before({}, BLOCK.flagmanLat, 20)
    const events = roll(sim, 0.5)
    expect(of(events, 'officer_struck')).toHaveLength(1)
    expect(sim.block!.flagman).toBe('down')
    expect(sim.status).toBe('running')
    expect(chaseResult(sim).officerStruck).toBe(true)
  })

  it('gets clear of a car that is slow, or wide of him', () => {
    const slow = before({}, BLOCK.flagmanLat, BLOCK.flagmanJumpsBelow - 4)
    for (let i = 0; i < 40; i++) stepChase(slow, { steer: 0, brake: true, dump: false }, CHASE_STEP)
    const wide = before({}, 0, 22)
    roll(wide, 0.5)
    for (const sim of [slow, wide]) {
      expect(sim.block!.flagman).toBe('clear')
      expect(sim.officerStruck).toBe(false)
      expect(chaseResult(sim).officerStruck).toBeUndefined()
    }
  })

  it('costs the same heat on both sides of the wire, more than an escape does', () => {
    expect(CHASE.officerStruckHeat).toBe(BACKEND.officerStruckHeat)
    expect(BACKEND.officerStruckHeat).toBe(15)
    expect(BACKEND.officerStruckHeat).toBeGreaterThan(BACKEND.escapeHeat)
  })

  it('a real chase that hits him is believed by the server and charged for', () => {
    const seed = 2024
    const sim = createChase(setup({ vehicle: 'truck', cargo: 0, heat: 60, seed }))
    sim.cops.length = 0
    sim.traffic.length = 0
    const B = sim.block!
    while (sim.status === 'running' && sim.time < 200) {
      const P = sim.player
      // Down the officer's lane until past him, then through the gap.
      const want = P.s < B.s - BLOCK.flagmanAhead + 2 ? BLOCK.flagmanLat : 0
      stepChase(sim, { steer: Math.max(-1, Math.min(1, (want - P.lat) * 1.5 - P.latVel * 0.4)), brake: false, dump: false }, CHASE_STEP)
    }
    const result = chaseResult(sim)
    expect(result).toMatchObject({ escaped: true, officerStruck: true })
    const out = resolveRunChase(result, { seed, vehicleId: 'truck', cargoAtStop: 0 }, 2)
    expect(out.rejection).toBeNull()
    expect(out.heatDelta).toBe(BACKEND.escapeHeat + BACKEND.officerStruckHeat)
  })

  it('in The Getaway he costs the bonus on the load and heats every county after', () => {
    const doubled = { ...newRun('truck'), nextCrateValue: 2 }
    const leg = { seed: 1, escaped: true, cargoKept: 10, cargoDumped: 0, cargoSmashed: 0, seconds: 40 }
    expect(applyLeg(doubled, leg)).toMatchObject({ delivered: 20, heatOffset: 0 })
    const struck = applyLeg(doubled, { ...leg, officerStruck: true })
    expect(struck).toMatchObject({ delivered: 10, heatOffset: CHASE.officerStruckHeat, nextCrateValue: 1 })
    expect(narrationKind(struck, { ...leg, officerStruck: true })).toBe('struckOfficer')
    // Caught is caught: the run is over either way.
    expect(applyLeg(doubled, { ...leg, escaped: false, officerStruck: true })).toMatchObject({ over: true, heatOffset: 0 })
  })
})

describe('roadblock: every vehicle has a way past', () => {
  it('a good driver gets past it on the match road and on generated ones', () => {
    const roads: (number | undefined)[] = [undefined]
    // Straight-ish roads: the scripted driver is no good on the sharp bends that shortcuts cut across, block or no block.
    for (let seed = 1; roads.length < 6; seed++) { const c = makeCourse(seed); if (c.roadblock && c.tracks.length === 0) roads.push(seed) }
    for (const vehicle of VEHICLES) {
      for (const course of roads) {
        let past = 0
        for (let i = 0; i < 6; i++) {
          const seed = 500 + i * 7919
          const { sim } = runChase(setup({ vehicle, cargo: 0, heat: 20, seed, course, roadblock: true, populationTier: 'small' }), skilledDriver(SKILLS.good, seed))
          expect(sim.block, `${vehicle} ${course}`).not.toBeNull()
          if (sim.player.s > sim.block!.s + 5) past++
        }
        expect(past, `${vehicle} on ${course ?? 'the match road'}`).toBeGreaterThanOrEqual(5)
      }
    }
  })

  it('ramming is quicker than going round, when the vehicle can', () => {
    const time = (lat: (sim: ChaseSim) => number) => {
      const sim = createChase(setup({ vehicle: 'workhorse', cargo: 0, seed: 11 }))
      sim.cops.length = 0; sim.traffic.length = 0
      const B = sim.block!
      sim.player.s = B.s - 200; sim.player.v = chaseTopSpeed('workhorse', 0)
      const t0 = sim.time
      while (sim.status === 'running' && sim.player.s < B.s + 150 && sim.time < 100) {
        const P = sim.player
        stepChase(sim, { steer: Math.max(-1, Math.min(1, (lat(sim) - P.lat) * 1.5 - P.latVel * 0.4)), brake: false, dump: false }, CHASE_STEP)
      }
      expect(sim.status).toBe('running')
      return sim.time - t0
    }
    const rammed = time(() => 0)
    const round = time(sim => (Math.abs(sim.player.s - sim.block!.s) < 45 ? sim.block!.open * 7.2 : sim.block!.open * 3.5))
    expect(rammed).toBeLessThan(round)
  })

  it('with roadblocks out, escape rates stay where a match needs them', () => {
    for (const vehicle of VEHICLES) {
      for (const heat of [50, 85]) {
        const with_ = escapeRate({ vehicle, cargo: 0, heat, populationTier: 'medium', roadblock: true }, seed => skilledDriver(SKILLS.good, seed), 12)
        const without = escapeRate({ vehicle, cargo: 0, heat, populationTier: 'medium', roadblock: false }, seed => skilledDriver(SKILLS.good, seed), 12)
        expect(with_.escapeRate, `${vehicle} at ${heat}`).toBeGreaterThanOrEqual(0.75)
        expect(with_.escapeRate, `${vehicle} at ${heat}`).toBeGreaterThanOrEqual(without.escapeRate - 0.2)
      }
    }
  })
})
