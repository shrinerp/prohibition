import { describe, expect, it } from 'vitest'
import { FRONT_REACH, planFarm, planTownBuilding, type Building } from '../src/frontend/src/chase/buildings'
import type { PopulationTier } from '../src/frontend/src/chase/constants'

const seeds = Array.from({ length: 200 }, (_, i) => i * 7919 + 3)
const TIERS: PopulationTier[] = ['small', 'medium', 'large', 'major']
const finite = (b: Building) => b.parts.every(p => [p.w, p.h, p.d, p.x, p.y, p.z].every(Number.isFinite))

describe('town buildings', () => {
  it('the same seed always puts up the same building', () => {
    expect(planTownBuilding(9, 'large')).toEqual(planTownBuilding(9, 'large'))
    expect(planTownBuilding(9, 'large')).not.toEqual(planTownBuilding(10, 'large'))
  })

  it('no two in a couple of hundred are alike', () => {
    for (const tier of TIERS) {
      expect(new Set(seeds.map(s => JSON.stringify(planTownBuilding(s, tier).parts))).size, tier).toBe(seeds.length)
    }
  })

  it('a big city is mostly tall blocks and a small town has none', () => {
    const kinds = (tier: PopulationTier) => seeds.map(s => planTownBuilding(s, tier).kind)
    expect(kinds('small')).not.toContain('tenement')
    expect(kinds('major').filter(k => k === 'tenement').length).toBeGreaterThan(seeds.length * 0.3)
    const mean = (tier: PopulationTier) => seeds.reduce((n, s) => n + planTownBuilding(s, tier).height, 0) / seeds.length
    expect(mean('major')).toBeGreaterThan(mean('medium') + 2)
    for (const kind of ['store', 'tenement', 'church', 'station', 'warehouse']) expect(kinds('large')).toContain(kind)
  })

  it('a kind can be left out, so a street has one church', () => {
    for (const s of seeds) expect(planTownBuilding(s, 'medium', ['church', 'station']).kind).not.toMatch(/church|station/)
  })

  it('nothing on the front comes further forward than the room left for it, and every building has a light or a window', () => {
    for (const tier of TIERS) for (const s of seeds) {
      const b = planTownBuilding(s, tier)
      expect(finite(b), `${tier} ${s}`).toBe(true)
      for (const p of b.parts) {
        // Turned parts are thin; half their width is as far forward as they can reach.
        const reach = -b.halfDepth - (p.x - p.w / 2)
        expect(reach, `${b.kind} ${JSON.stringify(p)}`).toBeLessThanOrEqual(FRONT_REACH)
      }
      expect(b.parts.some(p => p.glow || p.color === 0x2b2a2c), `${b.kind} ${s}`).toBe(true)
      expect(b.parts.length).toBeGreaterThanOrEqual(8)
      expect(b.parts.length).toBeLessThan(90)
    }
  })

  it('stands in the ground, not on it', () => {
    for (const s of seeds) {
      const b = planTownBuilding(s, 'large')
      expect(Math.min(...b.parts.map(p => p.y - p.h / 2))).toBeLessThan(-1)
    }
  })
})

describe('farms', () => {
  it('always have a barn, sometimes a house and a crib, and are never the same twice', () => {
    const farms = seeds.map(planFarm)
    expect(planFarm(4)).toEqual(planFarm(4))
    for (const f of farms) {
      expect(f[0].building.kind).toBe('barn')
      expect(f[0]).toMatchObject({ dx: 0, dz: 0 })
      for (const m of f) expect(finite(m.building)).toBe(true)
    }
    expect(new Set(farms.map(f => JSON.stringify(f))).size).toBe(seeds.length)
    const share = (kind: string) => farms.filter(f => f.some(m => m.building.kind === kind)).length / seeds.length
    expect(share('farmhouse')).toBeGreaterThan(0.25)
    expect(share('farmhouse')).toBeLessThan(0.65)
    expect(share('crib')).toBeGreaterThan(0.15)
  })

  it('the house and the crib stand clear of the barn', () => {
    for (const f of seeds.map(planFarm)) {
      for (const m of f.slice(1)) expect(Math.hypot(m.dx, m.dz)).toBeGreaterThan(f[0].building.halfFront + m.building.halfFront)
    }
  })
})
