import { existsSync } from 'node:fs'
import { describe, it, expect } from 'vitest'
import {
  ARCADE, ARCADE_VEHICLES, applyLeg, isBetter, legHeat, legSetup, legTier, loadBests, narrate, narrationKind, newRun, newRunSeed, recordRun,
} from '../src/frontend/src/chase/arcade'
import { CHASE_VEHICLES, type ChaseResult } from '../src/frontend/src/chase/constants'
import { createChase } from '../src/frontend/src/chase/sim'

const leg = (over: Partial<ChaseResult> = {}): ChaseResult =>
  ({ seed: 1, escaped: true, cargoKept: 10, cargoDumped: 4, cargoSmashed: 2, seconds: 41.2, ...over })

function memoryStore(initial: Record<string, string> = {}) {
  const data = { ...initial }
  return { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => { data[k] = v }, data }
}

describe('arcade legs', () => {
  it('offers every vehicle the chase knows', () => {
    expect(ARCADE_VEHICLES.map(v => v.id).sort()).toEqual(Object.keys(CHASE_VEHICLES).sort())
  })

  it('gets hotter every leg and stops at the top', () => {
    expect(legHeat(1)).toBe(ARCADE.startHeat)
    expect(legHeat(2)).toBe(ARCADE.startHeat + ARCADE.heatPerLeg)
    for (let i = 1; i < 12; i++) expect(legHeat(i + 1)).toBeGreaterThanOrEqual(legHeat(i))
    expect(legHeat(50)).toBe(ARCADE.maxHeat)
    expect(legHeat(0)).toBe(ARCADE.startHeat)
  })

  it('moves from open road to the busiest traffic and stays there', () => {
    expect([1, 2, 3, 4, 5, 9].map(legTier)).toEqual(['small', 'medium', 'large', 'major', 'major', 'major'])
  })

  it('starts every leg with a full load', () => {
    for (const { id } of ARCADE_VEHICLES) {
      for (const n of [1, 3, 8]) expect(legSetup(id, n, 4242).cargo).toBe(CHASE_VEHICLES[id].cargoSlots)
    }
  })

  it('gives each leg its own seed, the same every time for the same run', () => {
    const seeds = [1, 2, 3, 4, 5].map(n => legSetup('roadster', n, 99).seed)
    expect(new Set(seeds).size).toBe(5)
    expect(legSetup('roadster', 3, 99)).toEqual(legSetup('roadster', 3, 99))
    for (const s of seeds) { expect(Number.isInteger(s)).toBe(true); expect(s).toBeGreaterThan(0) }
  })

  it('falls back to the workhorse for a vehicle it does not know', () => {
    const setup = legSetup('zeppelin', 1, 5)
    expect(setup.vehicle).toBe('workhorse')
    expect(setup.cargo).toBe(CHASE_VEHICLES.workhorse.cargoSlots)
  })

  it('produces setups the simulation accepts as given', () => {
    const setup = legSetup('truck', 6, newRunSeed())
    const sim = createChase(setup)
    expect(sim.vehicle).toBe('truck')
    expect(sim.player.cargo).toBe(28)
    expect(sim.cops.length).toBe(3)
  })

  it('makes run seeds that are positive integers', () => {
    for (const r of [0, 0.5, 0.999999]) {
      const s = newRunSeed(() => r)
      expect(Number.isInteger(s)).toBe(true)
      expect(s).toBeGreaterThan(0)
    }
  })
})

describe('arcade scoring', () => {
  it('delivers the crates still aboard at each county line', () => {
    let run = newRun('workhorse')
    run = applyLeg(run, leg({ cargoKept: 10 }))
    run = applyLeg(run, leg({ cargoKept: 7 }))
    expect(run).toMatchObject({ legs: 2, delivered: 17, over: false })
    expect(run.seconds).toBeCloseTo(82.4, 5)
  })

  it('ends the run when caught, and the crates aboard are lost', () => {
    let run = applyLeg(newRun('truck'), leg({ cargoKept: 20 }))
    run = applyLeg(run, leg({ escaped: false, cargoKept: 25, seconds: 12 }))
    expect(run).toMatchObject({ legs: 1, delivered: 20, over: true })
    expect(run.seconds).toBeCloseTo(53.2, 5)
  })

  it('ignores anything after the run is over', () => {
    const over = applyLeg(newRun('truck'), leg({ escaped: false }))
    expect(applyLeg(over, leg({ cargoKept: 28 }))).toBe(over)
  })

  it('counts an escape with nothing left aboard as a county line but no crates', () => {
    expect(applyLeg(newRun('roadster'), leg({ cargoKept: 0 }))).toMatchObject({ legs: 1, delivered: 0, over: false })
  })

  it('ranks by crates delivered, then by county lines', () => {
    expect(isBetter({ delivered: 5, legs: 1 }, null)).toBe(true)
    expect(isBetter({ delivered: 0, legs: 0 }, null)).toBe(false)
    expect(isBetter({ delivered: 30, legs: 2 }, { delivered: 29, legs: 5 })).toBe(true)
    expect(isBetter({ delivered: 30, legs: 3 }, { delivered: 30, legs: 2 })).toBe(true)
    expect(isBetter({ delivered: 30, legs: 2 }, { delivered: 30, legs: 2 })).toBe(false)
    expect(isBetter({ delivered: 10, legs: 9 }, { delivered: 30, legs: 2 })).toBe(false)
  })
})

describe('arcade best runs', () => {
  it('keeps a best per vehicle and reports a new one', () => {
    const store = memoryStore()
    const first = recordRun(store, { vehicle: 'roadster', legs: 2, delivered: 14, seconds: 90, over: true })
    expect(first.isNewBest).toBe(true)
    const worse = recordRun(store, { vehicle: 'roadster', legs: 1, delivered: 9, seconds: 50, over: true })
    expect(worse.isNewBest).toBe(false)
    expect(worse.bests.roadster).toEqual({ delivered: 14, legs: 2 })
    const other = recordRun(store, { vehicle: 'truck', legs: 1, delivered: 20, seconds: 60, over: true })
    expect(other.isNewBest).toBe(true)
    expect(loadBests(store)).toEqual({ roadster: { delivered: 14, legs: 2 }, truck: { delivered: 20, legs: 1 } })
  })

  it('reads missing, broken or tampered storage as no bests', () => {
    expect(loadBests(null)).toEqual({})
    expect(loadBests(memoryStore({ 'prohibition.getaway.best.v1': 'not json' }))).toEqual({})
    expect(loadBests(memoryStore({ 'prohibition.getaway.best.v1': '[1,2]' }))).toEqual({})
    expect(loadBests(memoryStore({ 'prohibition.getaway.best.v1': '{"zeppelin":{"delivered":9,"legs":1},"truck":{"delivered":"lots"}}' }))).toEqual({})
  })

  it('still reports a best when storage refuses to save', () => {
    const store = { getItem: () => null, setItem: () => { throw new Error('quota') } }
    const out = recordRun(store, { vehicle: 'truck', legs: 1, delivered: 12, seconds: 40, over: true })
    expect(out.isNewBest).toBe(true)
    expect(out.bests.truck).toEqual({ delivered: 12, legs: 1 })
  })
})

describe('arcade narrator', () => {
  const run = (over: Partial<ReturnType<typeof newRun>> = {}) => ({ ...newRun('roadster'), ...over })

  it('picks the kind of line from how the leg ended', () => {
    expect(narrationKind(run({ legs: 1, delivered: 10 }), leg({ cargoDumped: 0, cargoSmashed: 0 }))).toBe('crossedWhole')
    expect(narrationKind(run({ legs: 1, delivered: 6 }), leg({ cargoKept: 6 }))).toBe('crossedLight')
    expect(narrationKind(run({ legs: 1 }), leg({ cargoKept: 0 }))).toBe('crossedEmpty')
    expect(narrationKind(run({ over: true }), leg({ escaped: false }))).toBe('caughtEarly')
    expect(narrationKind(run({ legs: 2, delivered: 15, over: true }), leg({ escaped: false }))).toBe('caughtLate')
  })

  it('always has something to say, and says the same thing about the same leg', () => {
    for (const seed of [0, 1, 2, 7, 123456789, -5, 3.7]) {
      for (const result of [leg({ seed }), leg({ seed, cargoKept: 0 }), leg({ seed, escaped: false }), leg({ seed, cargoDumped: 0, cargoSmashed: 0 })]) {
        const line = narrate(run({ legs: 1 }), result)
        expect(typeof line).toBe('string')
        expect(line.length).toBeGreaterThan(20)
        expect(narrate(run({ legs: 1 }), result)).toBe(line)
      }
    }
  })
})

describe('arcade stops', async () => {
  const { STOPS, applyChoice, canAfford, stopFor } = await import('../src/frontend/src/chase/stops')

  it('every stop has a place, a scene and at least two choices that say what they cost', () => {
    expect(new Set(STOPS.map(s => s.id)).size).toBe(STOPS.length)
    for (const stop of STOPS) {
      expect(stop.place.length).toBeGreaterThan(5)
      expect(stop.scene.length).toBeGreaterThan(60)
      expect(stop.choices.length).toBeGreaterThanOrEqual(2)
      for (const c of stop.choices) {
        expect(c.label.length).toBeGreaterThan(3)
        expect(c.outcome.length).toBeGreaterThan(40)
        // The terms on the button must match what the choice really does.
        const expected: string[] = []
        if (c.crates) expected.push(c.crates > 0 ? `+${c.crates} crates` : `${-c.crates} crates`)
        if (c.heat) expected.push(`heat ${c.heat > 0 ? '+' : '−'}${Math.abs(c.heat)}`)
        if (c.nextCrateValue === 2) expected.push('Next leg pays double')
        if (!expected.length) expected.push('No change')
        for (const part of expected) expect(c.terms, `${stop.id}: ${c.label}`).toContain(part)
      }
    }
  })

  it('everyone at a stop has a name, a greeting and things to ask that they answer', () => {
    for (const stop of STOPS) {
      expect(stop.speaker.length, stop.id).toBeGreaterThan(3)
      expect(stop.greeting.length, stop.id).toBeGreaterThan(40)
      expect(stop.talk.length, stop.id).toBeGreaterThanOrEqual(2)
      expect(new Set(stop.talk.map(l => l.ask)).size).toBe(stop.talk.length)
      for (const line of stop.talk) {
        expect(line.ask.length).toBeGreaterThan(8)
        expect(line.reply.length).toBeGreaterThan(30)
      }
      // A portrait that is named must be a file the site serves.
      expect(stop.portrait, stop.id).toMatch(/^\/characters\/stops\/[a-z_]+\.jpg$/)
      expect(existsSync(`src/frontend/public${stop.portrait}`), stop.portrait).toBe(true)
    }
  })

  it('every stop can be left without paying, or has a choice that costs no crates', () => {
    for (const stop of STOPS) expect(stop.choices.some(c => (c.crates ?? 0) >= 0), stop.id).toBe(true)
  })

  it('meets the same people on the same run, and never the same one twice running', () => {
    for (const seed of [1, 77, 123456, 2147483000]) {
      const met = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => stopFor(seed, n).id)
      expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => stopFor(seed, n).id)).toEqual(met)
      for (let i = 1; i < met.length; i++) expect(met[i]).not.toBe(met[i - 1])
    }
    const first = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(seed => stopFor(seed, 1).id))
    expect(first.size).toBeGreaterThan(2)
  })

  it('moves crates now and heat for the rest of the run', () => {
    const run = { ...newRun('truck'), legs: 1, delivered: 20 }
    const paid = applyChoice(run, { label: 'x', terms: '', outcome: '', crates: -4, heat: -20 })
    expect(paid).toMatchObject({ delivered: 16, heatOffset: -20, nextCrateValue: 1 })
    const again = applyChoice(paid, { label: 'x', terms: '', outcome: '', heat: 15 })
    expect(again.heatOffset).toBe(-5)
    expect(legHeat(2, again.heatOffset)).toBe(legHeat(2) - 5)
    expect(legSetup('truck', 2, 9, again.heatOffset).heat).toBe(legHeat(2) - 5)
  })

  it('refuses a choice the driver cannot pay for', () => {
    const broke = { ...newRun('roadster'), legs: 1, delivered: 2 }
    const pricey = { label: 'x', terms: '', outcome: '', crates: -3, heat: -15 }
    expect(canAfford(broke, pricey)).toBe(false)
    expect(applyChoice(broke, pricey)).toBe(broke)
    expect(canAfford({ ...broke, delivered: 3 }, pricey)).toBe(true)
  })

  it('a cut load pays double on the next leg only', () => {
    let run = applyChoice({ ...newRun('workhorse'), legs: 1, delivered: 10 }, { label: 'x', terms: '', outcome: '', nextCrateValue: 2, heat: 15 })
    run = applyLeg(run, leg({ cargoKept: 8 }))
    expect(run.delivered).toBe(26)
    expect(run.nextCrateValue).toBe(1)
    run = applyLeg(run, leg({ cargoKept: 8 }))
    expect(run.delivered).toBe(34)
  })

  it('keeps heat within 0 to 100 whatever deals were made', () => {
    expect(legHeat(1, -500)).toBe(0)
    expect(legHeat(1, 500)).toBe(100)
  })
})
