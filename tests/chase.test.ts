import { describe, it, expect } from 'vitest'
import {
  CHASE,
  CHASE_TRAFFIC_GAP,
  chaseTopSpeed,
  chasePoliceSpeed,
  chasePoliceCount,
  chaseMinSeconds,
  validateChaseResult,
  resolveRunChase,
  newChaseSeed,
  planCrateRemoval,
  chaseElapsedSeconds,
  type ChaseContext,
  type ChaseResult,
} from '../src/game/chase'
import { VEHICLES } from '../src/game/movement'
import { resolveRun, HEAT_CHANGES } from '../src/game/police'

const ctx: ChaseContext = { seed: 4242, vehicleId: 'workhorse', cargoAtStop: 10 }

function result(overrides: Partial<ChaseResult> = {}): ChaseResult {
  return { seed: 4242, escaped: true, cargoKept: 7, cargoDumped: 2, cargoSmashed: 1, seconds: 48, ...overrides }
}

describe('chaseTopSpeed()', () => {
  it('is fastest empty and slower with every unit aboard', () => {
    for (const id of Object.keys(VEHICLES)) {
      const slots = VEHICLES[id].cargoSlots
      expect(chaseTopSpeed(id, 0)).toBeGreaterThan(chaseTopSpeed(id, 1))
      expect(chaseTopSpeed(id, 1)).toBeGreaterThan(chaseTopSpeed(id, slots))
      expect(chaseTopSpeed(id, slots)).toBeGreaterThan(0)
    }
  })

  it('orders empty vehicles by their movement multiplier', () => {
    expect(chaseTopSpeed('whiskey_runner', 0)).toBeGreaterThan(chaseTopSpeed('roadster', 0))
    expect(chaseTopSpeed('roadster', 0)).toBeGreaterThan(chaseTopSpeed('workhorse', 0))
    expect(chaseTopSpeed('workhorse', 0)).toBeGreaterThan(chaseTopSpeed('truck', 0))
  })

  it('gives the base speed to an empty 1.0x vehicle', () => {
    expect(chaseTopSpeed('workhorse', 0)).toBeCloseTo(CHASE.baseSpeed)
  })

  it('treats negative cargo as empty and unknown vehicles as immobile', () => {
    expect(chaseTopSpeed('workhorse', -5)).toBe(chaseTopSpeed('workhorse', 0))
    expect(chaseTopSpeed('zeppelin', 0)).toBe(0)
  })
})

describe('police chase helpers', () => {
  it('police get faster with heat and clamp outside 0-100', () => {
    expect(chasePoliceSpeed(80, 'workhorse')).toBeGreaterThan(chasePoliceSpeed(20, 'workhorse'))
    expect(chasePoliceSpeed(-10, 'workhorse')).toBe(chasePoliceSpeed(0, 'workhorse'))
    expect(chasePoliceSpeed(250, 'workhorse')).toBe(chasePoliceSpeed(100, 'workhorse'))
  })

  it('police are matched to the vehicle: always slower than it empty, by the same share unless the minimum applies', () => {
    for (const heat of [0, 50, 100]) {
      const matched = CHASE.policeSpeedShare + heat * CHASE.policeSharePerHeat
      for (const id of Object.keys(VEHICLES)) {
        const share = chasePoliceSpeed(heat, id) / chaseTopSpeed(id, 0)
        // Slower than the vehicle empty, so a driver with nothing left to throw can still get away.
        expect(share, `${id} at heat ${heat}`).toBeLessThan(1)
        if (chasePoliceSpeed(heat, id) > CHASE.policeMinSpeed) expect(share).toBeCloseTo(matched, 9)
        else expect(share).toBeGreaterThanOrEqual(matched)
      }
    }
  })

  it('police outrun a fully loaded vehicle at any heat, so cargo has to be traded for speed', () => {
    for (const id of Object.keys(VEHICLES)) {
      const full = chaseTopSpeed(id, VEHICLES[id].cargoSlots)
      const half = chaseTopSpeed(id, VEHICLES[id].cargoSlots / 2)
      expect(chasePoliceSpeed(0, id)).toBeGreaterThan(full)
      expect(chasePoliceSpeed(50, id)).toBeGreaterThan(half)
      // ...but only just at zero heat, for a vehicle the minimum does not reach: half a load is still faster.
      if (chasePoliceSpeed(0, id) > CHASE.policeMinSpeed) expect(chasePoliceSpeed(0, id)).toBeLessThan(half)
    }
  })

  it('police do not slow down for a truck: well clear of it loaded at any heat, never faster than it empty', () => {
    const full = chaseTopSpeed('truck', VEHICLES.truck.cargoSlots)
    for (const heat of [0, 30, 60, 100]) {
      expect(chasePoliceSpeed(heat, 'truck')).toBeGreaterThan(full * 1.15)
      expect(chasePoliceSpeed(heat, 'truck')).toBeLessThan(chaseTopSpeed('truck', 0))
    }
    // The minimum leaves every other vehicle as it was.
    for (const id of ['workhorse', 'roadster', 'whiskey_runner']) expect(chasePoliceSpeed(10, id)).toBeGreaterThan(CHASE.policeMinSpeed)
  })

  it('treats an unknown vehicle as a standard one', () => {
    expect(chasePoliceSpeed(40, 'zeppelin')).toBe(chasePoliceSpeed(40, 'workhorse'))
  })

  it('sends one, two or three cars by heat band', () => {
    expect(chasePoliceCount(0)).toBe(1)
    expect(chasePoliceCount(34)).toBe(1)
    expect(chasePoliceCount(35)).toBe(2)
    expect(chasePoliceCount(69)).toBe(2)
    expect(chasePoliceCount(70)).toBe(3)
    expect(chasePoliceCount(100)).toBe(3)
  })

  it('bigger cities have denser traffic', () => {
    expect(CHASE_TRAFFIC_GAP.small).toBeGreaterThan(CHASE_TRAFFIC_GAP.medium)
    expect(CHASE_TRAFFIC_GAP.medium).toBeGreaterThan(CHASE_TRAFFIC_GAP.large)
    expect(CHASE_TRAFFIC_GAP.large).toBeGreaterThan(CHASE_TRAFFIC_GAP.major)
  })
})

describe('chaseMinSeconds()', () => {
  it('is the run length at empty top speed', () => {
    expect(chaseMinSeconds('workhorse')).toBeCloseTo(CHASE.runLength / CHASE.baseSpeed)
  })

  it('is shorter for faster vehicles and infinite for unknown ones', () => {
    expect(chaseMinSeconds('whiskey_runner')).toBeLessThan(chaseMinSeconds('truck'))
    expect(chaseMinSeconds('zeppelin')).toBe(Infinity)
  })
})

describe('validateChaseResult()', () => {
  it('accepts a plausible escape and a plausible capture', () => {
    expect(validateChaseResult(result(), ctx)).toBeNull()
    expect(validateChaseResult(result({ escaped: false, seconds: 6 }), ctx)).toBeNull()
  })

  it('rejects anything that is not a well-formed result', () => {
    expect(validateChaseResult(null, ctx)).toBe('malformed')
    expect(validateChaseResult('escaped', ctx)).toBe('malformed')
    expect(validateChaseResult({ escaped: true }, ctx)).toBe('malformed')
    expect(validateChaseResult(result({ cargoKept: -1, cargoDumped: 10 }), ctx)).toBe('malformed')
    expect(validateChaseResult(result({ cargoKept: 7.5 }), ctx)).toBe('malformed')
    expect(validateChaseResult(result({ seconds: NaN }), ctx)).toBe('malformed')
    expect(validateChaseResult(result({ seconds: 0 }), ctx)).toBe('malformed')
    expect(validateChaseResult({ ...result(), escaped: 'yes' }, ctx)).toBe('malformed')
  })

  it('rejects a seed the server did not issue', () => {
    expect(validateChaseResult(result({ seed: 1 }), ctx)).toBe('seed_mismatch')
  })

  it('rejects cargo that does not add up to what was aboard', () => {
    expect(validateChaseResult(result({ cargoKept: 10 }), ctx)).toBe('cargo_mismatch')
    expect(validateChaseResult(result({ cargoKept: 0, cargoDumped: 0, cargoSmashed: 0 }), ctx)).toBe('cargo_mismatch')
  })

  it('rejects an escape faster than the vehicle could drive the distance', () => {
    const min = chaseMinSeconds('workhorse')
    expect(validateChaseResult(result({ seconds: min - 0.1 }), ctx)).toBe('too_fast')
    expect(validateChaseResult(result({ seconds: min }), ctx)).toBeNull()
  })

  it('does not apply the minimum time to a capture', () => {
    expect(validateChaseResult(result({ escaped: false, seconds: 1 }), ctx)).toBeNull()
  })

  it('rejects a run longer than the cap', () => {
    expect(validateChaseResult(result({ seconds: CHASE.maxSeconds + 1 }), ctx)).toBe('too_slow')
  })

  it('rejects a context with an unknown vehicle', () => {
    expect(validateChaseResult(result(), { ...ctx, vehicleId: 'zeppelin' })).toBe('unknown_vehicle')
  })
})

describe('resolveRunChase()', () => {
  it('a plausible escape adds the chase escape heat and loses dumped and smashed units', () => {
    const out = resolveRunChase(result(), ctx, 2)
    const dice = resolveRun(12)
    expect(out.escaped).toBe(true)
    expect(out.jailSeasons).toBe(0)
    expect(out.heatDelta).toBe(CHASE.escapeHeat)
    expect(out.heatDelta).toBeGreaterThan(dice.heatDelta)
    expect(out.heatDelta).toBeLessThan(HEAT_CHANGES.runFail)
    expect(out.cratesLost).toBe(3)
    expect(out.decidedBy).toBe('chase')
    expect(out.rejection).toBeNull()
  })

  it('a plausible capture matches a failed dice run and still loses dumped and smashed units', () => {
    const out = resolveRunChase(result({ escaped: false, cargoKept: 4, cargoDumped: 5, cargoSmashed: 1, seconds: 20 }), ctx, 12)
    expect(out.escaped).toBe(false)
    expect(out.jailSeasons).toBe(2)
    expect(out.heatDelta).toBe(HEAT_CHANGES.runFail)
    expect(out.cratesLost).toBe(6)
    expect(out.decidedBy).toBe('chase')
  })

  it('running down the roadblock officer adds heat, escaped or caught', () => {
    const away = resolveRunChase(result({ officerStruck: true }), ctx, 2)
    expect(away.officerStruck).toBe(true)
    expect(away.heatDelta).toBe(CHASE.escapeHeat + CHASE.officerStruckHeat)

    const taken = resolveRunChase(result({ escaped: false, seconds: 20, officerStruck: true }), ctx, 12)
    expect(taken.officerStruck).toBe(true)
    expect(taken.heatDelta).toBe(HEAT_CHANGES.runFail + CHASE.officerStruckHeat)

    expect(resolveRunChase(result({ officerStruck: false }), ctx, 2).heatDelta).toBe(CHASE.escapeHeat)
    expect(resolveRunChase(result(), ctx, 2).officerStruck).toBe(false)
  })

  it('a result whose officer flag is not a yes or no is malformed, and the dice add no officer heat', () => {
    const out = resolveRunChase(result({ officerStruck: 'yes' as unknown as boolean }), ctx, 9)
    expect(out.rejection).toBe('malformed')
    expect(out.officerStruck).toBe(false)
    expect(out.heatDelta).toBe(resolveRun(9).heatDelta)
  })

  it('ignores the fallback roll when the result is plausible', () => {
    expect(resolveRunChase(result(), ctx, 2).escaped).toBe(true)
    expect(resolveRunChase(result({ escaped: false, seconds: 9 }), ctx, 12).escaped).toBe(false)
  })

  it('falls back to the dice, with no cargo lost, when the result is implausible', () => {
    const tampered = result({ seconds: 3 })
    const lose = resolveRunChase(tampered, ctx, 8)
    expect(lose).toEqual({ ...resolveRun(8), cratesLost: 0, decidedBy: 'dice', rejection: 'too_fast', officerStruck: false })
    expect(lose.escaped).toBe(false)

    const win = resolveRunChase(tampered, ctx, 9)
    expect(win).toEqual({ ...resolveRun(9), cratesLost: 0, decidedBy: 'dice', rejection: 'too_fast', officerStruck: false })
    expect(win.escaped).toBe(true)
  })

  it('reports why each implausible result was rejected', () => {
    expect(resolveRunChase(undefined, ctx, 7).rejection).toBe('malformed')
    expect(resolveRunChase(result({ seed: 9 }), ctx, 7).rejection).toBe('seed_mismatch')
    expect(resolveRunChase(result({ cargoDumped: 9 }), ctx, 7).rejection).toBe('cargo_mismatch')
    expect(resolveRunChase(result(), { ...ctx, vehicleId: 'zeppelin' }, 7).rejection).toBe('unknown_vehicle')
  })

  it('an empty vehicle can escape having lost nothing', () => {
    const empty: ChaseContext = { seed: 7, vehicleId: 'roadster', cargoAtStop: 0 }
    const out = resolveRunChase({ seed: 7, escaped: true, cargoKept: 0, cargoDumped: 0, cargoSmashed: 0, seconds: 45 }, empty, 2)
    expect(out.escaped).toBe(true)
    expect(out.cratesLost).toBe(0)
  })
})

describe('newChaseSeed()', () => {
  it('returns positive 31-bit integers that vary', () => {
    const seeds = Array.from({ length: 200 }, () => newChaseSeed())
    for (const seed of seeds) {
      expect(Number.isInteger(seed)).toBe(true)
      expect(seed).toBeGreaterThan(0)
      expect(seed).toBeLessThanOrEqual(0x7fffffff)
    }
    expect(new Set(seeds).size).toBeGreaterThan(190)
  })

  it('survives a JSON round trip, as it is stored in pending_police_encounter', () => {
    const seed = newChaseSeed()
    expect(JSON.parse(JSON.stringify({ chaseSeed: seed })).chaseSeed).toBe(seed)
  })
})

describe('planCrateRemoval()', () => {
  const cargo = [
    { alcoholType: 'whiskey', quantity: 4 },
    { alcoholType: 'beer', quantity: 3 },
    { alcoholType: 'gin', quantity: 5 },
  ]

  it('takes nothing when nothing was lost', () => {
    expect(planCrateRemoval(cargo, 0)).toEqual([])
    expect(planCrateRemoval(cargo, -2)).toEqual([])
  })

  it('takes units in alphabetical order of alcohol type, whatever order the rows arrive in', () => {
    const expected = [{ alcoholType: 'beer', take: 3 }, { alcoholType: 'gin', take: 2 }]
    expect(planCrateRemoval(cargo, 5)).toEqual(expected)
    expect(planCrateRemoval([...cargo].reverse(), 5)).toEqual(expected)
  })

  it('never takes more than the vehicle holds', () => {
    const plan = planCrateRemoval(cargo, 99)
    expect(plan.reduce((sum, p) => sum + p.take, 0)).toBe(12)
  })

  it('skips empty rows and does not change its input', () => {
    const rows = [{ alcoholType: 'beer', quantity: 0 }, { alcoholType: 'rum', quantity: 2 }]
    expect(planCrateRemoval(rows, 1)).toEqual([{ alcoholType: 'rum', take: 1 }])
    expect(rows).toEqual([{ alcoholType: 'beer', quantity: 0 }, { alcoholType: 'rum', quantity: 2 }])
  })

  it('removes exactly what resolveRunChase reports as lost', () => {
    const ctx12: ChaseContext = { seed: 5, vehicleId: 'workhorse', cargoAtStop: 12 }
    const out = resolveRunChase({ seed: 5, escaped: true, cargoKept: 8, cargoDumped: 3, cargoSmashed: 1, seconds: 50 }, ctx12, 2)
    const plan = planCrateRemoval(cargo, out.cratesLost)
    expect(plan.reduce((sum, p) => sum + p.take, 0)).toBe(4)
  })
})

describe('chase timing', () => {
  it('skips the timing checks when no elapsed time is given', () => {
    expect(validateChaseResult(result(), ctx)).toBeNull()
  })

  it('rejects a result for a chase that was never started', () => {
    expect(validateChaseResult(result(), { ...ctx, elapsedSeconds: null })).toBe('not_started')
  })

  it('accepts a result that arrives between the run length and the grace period', () => {
    expect(validateChaseResult(result({ seconds: 48 }), { ...ctx, elapsedSeconds: 48 })).toBeNull()
    expect(validateChaseResult(result({ seconds: 48 }), { ...ctx, elapsedSeconds: 48 - CHASE.clockSkewSeconds })).toBeNull()
    expect(validateChaseResult(result({ seconds: 48 }), { ...ctx, elapsedSeconds: 48 + CHASE.startGraceSeconds })).toBeNull()
  })

  it('rejects a result that claims more time than has passed, or arrives too late', () => {
    expect(validateChaseResult(result({ seconds: 48 }), { ...ctx, elapsedSeconds: 40 })).toBe('timing')
    expect(validateChaseResult(result({ seconds: 48 }), { ...ctx, elapsedSeconds: 48 + CHASE.startGraceSeconds + 1 })).toBe('timing')
  })

  it('checks the seed before the timing', () => {
    expect(validateChaseResult(result({ seed: 1 }), { ...ctx, elapsedSeconds: null })).toBe('seed_mismatch')
  })

  it('chaseElapsedSeconds turns a start time into seconds, or null if there is none', () => {
    expect(chaseElapsedSeconds(1_000, 31_000)).toBe(30)
    expect(chaseElapsedSeconds(31_000, 1_000)).toBe(0)
    expect(chaseElapsedSeconds(undefined, 1_000)).toBeNull()
    expect(chaseElapsedSeconds(null, 1_000)).toBeNull()
    expect(chaseElapsedSeconds(NaN, 1_000)).toBeNull()
  })
})
