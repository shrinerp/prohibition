/**
 * Guards the chase balance described in docs/chase-balance.md. The drivers are
 * scripted (tests/helpers/chaseDrivers.ts), so these runs are exact and
 * repeatable — but they are models of players, not players.
 *
 * To print the full escape-rate table after changing a constant:
 *   CHASE_REPORT=1 npx vitest run tests/chaseBalance.test.ts
 */
import { describe, it, expect } from 'vitest'
import { CHASE_VEHICLES, type PopulationTier } from '../src/frontend/src/chase/constants'
import { SKILLS, escapeRate, idleDriver, skilledDriver, type Driver, type Skill } from './helpers/chaseDrivers'

const VEHICLE_IDS = Object.keys(CHASE_VEHICLES)
const drive = (skill: Skill) => (seed: number): Driver => skilledDriver(skill, seed)
const full = (id: string) => CHASE_VEHICLES[id].cargoSlots

// These run thousands of whole chases. They take about a second each on an idle machine, but several
// times that when the machine is busy, so they get more than the default five seconds.
describe('chase balance', { timeout: 60_000 }, () => {
  it('nobody escapes without steering: any vehicle, load, heat or city size', () => {
    const escapes: string[] = []
    for (const vehicle of VEHICLE_IDS) for (const heat of [0, 50, 100]) for (const cargo of [0, full(vehicle)]) {
      for (const populationTier of ['small', 'major'] as PopulationTier[]) {
        const r = escapeRate({ vehicle, cargo, heat, populationTier }, () => idleDriver, 3)
        if (r.escapeRate > 0) escapes.push(`${vehicle} cargo ${cargo} heat ${heat} ${populationTier}`)
      }
    }
    expect(escapes).toEqual([])
  })

  it('every vehicle can escape at every heat level with clean driving', () => {
    for (const vehicle of VEHICLE_IDS) for (const heat of [0, 50, 100]) {
      const r = escapeRate({ vehicle, cargo: 0, heat, populationTier: 'medium' }, drive(SKILLS.good), 6)
      expect(r.escapeRate, `${vehicle} at heat ${heat}`).toBeGreaterThanOrEqual(5 / 6)
    }
  })

  it('a full load can be driven away at low heat for the price of a crate or two', () => {
    for (const vehicle of VEHICLE_IDS) {
      const r = escapeRate({ vehicle, cargo: full(vehicle), heat: 10, populationTier: 'medium' }, drive(SKILLS.good), 6)
      expect(r.escapeRate, vehicle).toBeGreaterThanOrEqual(5 / 6)
      expect(r.cratesLost, vehicle).toBeLessThanOrEqual(Math.max(1.5, full(vehicle) * 0.2))
    }
  })

  it('at high heat a full load costs cargo: dumping freely escapes more often than holding on', () => {
    let holding = 0, dumping = 0, lost = 0
    for (const vehicle of VEHICLE_IDS) {
      const setup = { vehicle, cargo: full(vehicle), heat: 85, populationTier: 'medium' as PopulationTier }
      const keep = escapeRate(setup, drive({ ...SKILLS.good, dumpAbove: null, lightenAbove: null }), 8)
      const dump = escapeRate(setup, drive(SKILLS.ruthless), 8)
      holding += keep.escapeRate; dumping += dump.escapeRate; lost += dump.cratesLost / full(vehicle)
    }
    expect(holding / VEHICLE_IDS.length).toBeLessThan(0.15)
    expect(dumping / VEHICLE_IDS.length).toBeGreaterThan(0.6)
    // Escaping this way costs a real share of the load, but nowhere near all of it.
    expect(lost / VEHICLE_IDS.length).toBeGreaterThan(0.2)
    expect(lost / VEHICLE_IDS.length).toBeLessThan(0.6)
  })

  it('heat makes the chase harder for a weak driver', () => {
    const rate = (heat: number) => {
      let total = 0
      for (const vehicle of VEHICLE_IDS) {
        total += escapeRate({ vehicle, cargo: Math.round(full(vehicle) / 2), heat, populationTier: 'medium' }, drive(SKILLS.novice), 10).escapeRate
      }
      return total / VEHICLE_IDS.length
    }
    const low = rate(10), mid = rate(45), high = rate(85)
    expect(low).toBeGreaterThan(mid)
    expect(mid).toBeGreaterThan(high)
    expect(low).toBeGreaterThan(0.8)
    expect(high).toBeLessThan(0.6)
  })

  it.runIf(process.env.CHASE_REPORT)('prints the escape-rate table', () => {
    const seeds = Number(process.env.CHASE_REPORT_SEEDS ?? 25)
    const pct = (x: number) => String(Math.round(x * 100)).padStart(3)
    const drivers: Array<[string, (seed: number) => Driver]> = [
      ['unsteered', () => idleDriver], ['novice', drive(SKILLS.novice)], ['careful', drive(SKILLS.good)], ['dumps freely', drive(SKILLS.ruthless)],
    ]
    const lines = ['Escape % at empty / half / full load (small and major cities pooled). (n) = crates lost at full load.',
      `vehicle        heat | ${drivers.map(([n]) => n.padEnd(17)).join(' | ')}`]
    for (const vehicle of VEHICLE_IDS) for (const heat of [10, 45, 85, 100]) {
      const cols = drivers.map(([, make]) => {
        const cells: string[] = []; let lost = 0
        for (const load of [0, 0.5, 1]) {
          let rate = 0
          for (const populationTier of ['small', 'major'] as PopulationTier[]) {
            const r = escapeRate({ vehicle, cargo: Math.round(full(vehicle) * load), heat, populationTier }, make, seeds)
            rate += r.escapeRate / 2
            if (load === 1) lost += r.cratesLost / 2
          }
          cells.push(pct(rate))
        }
        return `${cells.join(' ')} (${lost.toFixed(1).padStart(4)})`
      })
      lines.push(`${vehicle.padEnd(14)} ${String(heat).padStart(4)} | ${cols.join(' | ')}`)
    }
    console.log(lines.join('\n'))
  }, 600_000)
})
