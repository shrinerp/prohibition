import { describe, expect, it } from 'vitest'
import { CHASE_VEHICLES } from '../src/frontend/src/chase/constants'
import { JALOPY_FOOTPRINT, planJalopy, playerExtras, type Part } from '../src/frontend/src/chase/jalopy'

/** How far a part reaches from the middle of the car, allowing for it being turned. */
const reach = (p: Part) => {
  const half = p.shape === 'box' ? Math.hypot(p.w, p.d) / 2 : p.shape === 'wheel' ? p.h : p.w / 2
  const wide = p.shape === 'box' ? (p.ry ? half : p.w / 2) : p.shape === 'wheel' ? p.w / 2 : p.w / 2 + Math.abs(Math.sin(p.rz ?? 0)) * p.h / 2
  const long = p.shape === 'box' ? (p.ry ? half : p.d / 2) : half
  return { x: Math.abs(p.x) + wide, z: Math.abs(p.z) + long, top: p.y + (p.shape === 'wheel' ? p.h : p.h / 2) }
}
const seeds = Array.from({ length: 300 }, (_, i) => i * 7919 + 1)

describe('jalopies', () => {
  it('the same seed always builds the same car', () => {
    expect(planJalopy(42, 0x52604e)).toEqual(planJalopy(42, 0x52604e))
    expect(planJalopy(42, 0x52604e)).not.toEqual(planJalopy(43, 0x52604e))
  })

  it('no two in a few hundred are alike, and every body style turns up', () => {
    const seen = new Set(seeds.map(s => JSON.stringify(planJalopy(s, 0x52604e).parts)))
    expect(seen.size).toBe(seeds.length)
    expect(new Set(seeds.map(s => planJalopy(s, 0x52604e).style))).toEqual(new Set(['sedan', 'coupe', 'pickup', 'stake']))
  })

  it('every one has four wheels on the ground, a chassis, and at least one lamp front and back', () => {
    for (const s of seeds) {
      const { parts } = planJalopy(s, 0x6e3d2f)
      const road = parts.filter(p => p.shape === 'wheel' && Math.abs(p.y - p.h) < 1e-9)
      expect(road, String(s)).toHaveLength(4)
      expect(parts[0]).toMatchObject({ shape: 'box', w: 1.5, d: 3.7 })
      expect(parts.some(p => p.glow && p.z < -1.5), String(s)).toBe(true)
      expect(parts.some(p => p.glow && p.z > 1.5), String(s)).toBe(true)
    }
  })

  it('nothing bolted on sticks out past the size the chase treats every car as', () => {
    for (const s of seeds) {
      for (const p of planJalopy(s, 0x3f4a5a).parts) {
        const r = reach(p)
        expect(r.x, `${s} ${JSON.stringify(p)}`).toBeLessThanOrEqual(JALOPY_FOOTPRINT.halfWid)
        expect(r.z, `${s} ${JSON.stringify(p)}`).toBeLessThanOrEqual(JALOPY_FOOTPRINT.halfLen)
        expect(r.top, `${s} ${JSON.stringify(p)}`).toBeLessThanOrEqual(JALOPY_FOOTPRINT.height)
        expect(p.y - (p.shape === 'wheel' ? p.h : p.h / 2), `${s} ${JSON.stringify(p)}`).toBeGreaterThanOrEqual(-0.01)
      }
    }
  })

  it('they are a patchwork: most carry a panel that is not their own paint, and they lean only a little', () => {
    const paint = 0x52604e
    const own = new Set([paint, 0x1c1816, 0xb08d3c, 0x2b2a2c, 0x171311])
    let patched = 0
    for (const s of seeds) {
      const j = planJalopy(s, paint)
      if (j.parts.some(p => p.shape === 'box' && !p.glow && !own.has(p.color))) patched++
      expect(Math.abs(j.sag)).toBeLessThan(0.06)
    }
    expect(patched / seeds.length).toBeGreaterThan(0.9)
  })

  it("the driver's own vehicle gets the same treatment, the same way every time", () => {
    for (const id of [...Object.keys(CHASE_VEHICLES), 'zeppelin']) {
      const extras = playerExtras(id)
      expect(extras.length, id).toBeGreaterThanOrEqual(5)
      expect(playerExtras(id)).toEqual(extras)
      expect(extras.some(p => p.glow), id).toBe(true)
    }
    expect(playerExtras('zeppelin')).toEqual(playerExtras('workhorse'))
  })
})

describe('police cars', () => {
  it('are all the same, and fit the space a car takes up', async () => {
    const { policeCarParts, POLICE_LAMP, JALOPY_FOOTPRINT } = await import('../src/frontend/src/chase/jalopy')
    const parts = policeCarParts()
    expect(policeCarParts()).toEqual(parts)
    for (const p of parts) {
      expect([p.w, p.h, p.d, p.x, p.y, p.z].every(Number.isFinite)).toBe(true)
      const halfX = p.shape === 'wheel' ? (p.ry ? p.h : p.w / 2) : p.w / 2
      const halfZ = p.shape === 'box' ? p.d / 2 : p.shape === 'wheel' ? (p.ry ? p.w / 2 : p.h) : p.w / 2
      expect(Math.abs(p.x) + halfX, JSON.stringify(p)).toBeLessThanOrEqual(JALOPY_FOOTPRINT.halfWid)
      expect(Math.abs(p.z) + halfZ, JSON.stringify(p)).toBeLessThanOrEqual(JALOPY_FOOTPRINT.halfLen + 0.02)
      expect(p.y, JSON.stringify(p)).toBeLessThan(POLICE_LAMP.y)
    }
  })

  it('look like the law: black with white doors on both sides, lamps lit front and back, four wheels and a spare', async () => {
    const { policeCarParts } = await import('../src/frontend/src/chase/jalopy')
    const parts = policeCarParts()
    const doors = parts.filter(p => p.color === 0xe9e2cf && p.h === 0.5)
    expect(doors.filter(p => p.x < 0)).toHaveLength(2)
    expect(doors.filter(p => p.x > 0)).toHaveLength(2)
    const lit = parts.filter(p => p.glow)
    expect(lit.filter(p => p.z < -1.5).length).toBeGreaterThanOrEqual(2)
    expect(lit.filter(p => p.z > 1.5).length).toBe(2)
    expect(parts.filter(p => p.shape === 'wheel' && p.h === 0.45)).toHaveLength(4)
    expect(parts.filter(p => p.shape === 'wheel' && p.ry)).toHaveLength(1)
    // Symmetrical but for the spotlight and the siren.
    const lop = parts.filter(p => p.x !== 0 && !parts.some(q => q !== p && q.x === -p.x && q.y === p.y && q.z === p.z))
    expect(lop.length).toBeLessThanOrEqual(4)
  })
})
