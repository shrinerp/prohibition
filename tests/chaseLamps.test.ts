import { describe, expect, it } from 'vitest'
import { DUSK, HEADLAMPS, beamLevels, beamPixels, glareFacing, starField } from '../src/frontend/src/chase/lamps'

const luma = (hex: number) => 0.2126 * ((hex >> 16) & 255) + 0.7152 * ((hex >> 8) & 255) + 0.0722 * (hex & 255)

describe('dusk', () => {
  it('the sky darkens upward, and the light is dimmer than the old sunset but not night', () => {
    expect(luma(DUSK.horizon)).toBeGreaterThan(luma(DUSK.band))
    expect(luma(DUSK.band)).toBeGreaterThan(luma(DUSK.zenith))
    for (const k of [DUSK.fill, DUSK.ambient, DUSK.sunStrength]) {
      expect(k).toBeLessThan(1)
      expect(k).toBeGreaterThanOrEqual(0.5)
    }
  })

  it('stars are the same every time, all high in the sky, none in the glow at the horizon', () => {
    const stars = starField()
    expect(stars).toEqual(starField())
    expect(stars).toHaveLength(DUSK.stars)
    for (const s of stars) {
      expect(s.y).toBeGreaterThanOrEqual(0.28)
      expect(Math.hypot(s.x, s.y, s.z)).toBeCloseTo(1, 5)
      expect(s.bright).toBeGreaterThan(0)
      expect(s.bright).toBeLessThanOrEqual(1)
    }
    const high = stars.filter(s => s.y > 0.64).length, low = stars.length - high
    expect(high).toBeGreaterThan(low)
  })
})

describe('headlamps', () => {
  it('the pool of light is brightest just ahead of the car, fans out, and has no hard edge', () => {
    const wide = 32, long = 64, a = beamLevels(wide, long), at = (x: number, y: number) => a[y * wide + x]
    const row = (y: number) => { let n = 0; for (let x = 0; x < wide; x++) n += at(x, y); return n }
    const width = (y: number) => { let n = 0; for (let x = 0; x < wide; x++) if (at(x, y) > 0.02) n++; return n }
    let best = 0
    for (let y = 0; y < long; y++) if (at(16, y) > at(16, best)) best = y
    expect(best).toBeGreaterThan(2)
    expect(best).toBeLessThan(long * 0.25)
    expect(width(40)).toBeGreaterThan(width(8))
    expect(row(long - 1)).toBeLessThan(0.02)
    for (let y = 0; y < long; y++) { expect(at(0, y)).toBeLessThan(0.02); expect(at(wide - 1, y)).toBeLessThan(0.02) }
    // The same on both sides.
    for (let y = 0; y < long; y += 7) for (let x = 0; x < wide / 2; x++) expect(at(x, y)).toBeCloseTo(at(wide - 1 - x, y), 6)
    const px = beamPixels(wide, long)
    expect(px).toHaveLength(wide * long * 4)
    expect(px[(best * wide + 16) * 4 + 3]).toBeGreaterThan(150)
  })

  it('a lamp glares head-on, not from the side and never from behind', () => {
    // A car at the origin pointing toward −z (up the road).
    expect(glareFacing(0, -1, 0, -30)).toBe(1)
    expect(glareFacing(0, -1, 3, -30)).toBe(1)
    expect(glareFacing(0, -1, 30, 0)).toBe(0)
    expect(glareFacing(0, -1, 0, 30)).toBe(0)
    // It comes on gradually as the car turns to face you.
    const part = glareFacing(0, -1, 20, -12)
    expect(part).toBeGreaterThan(0)
    expect(part).toBeLessThan(1)
    expect(glareFacing(0, -1, 0, 0)).toBe(0)
  })

  it("the player's lamps reach well down the road", () => {
    expect(HEADLAMPS.reach).toBeGreaterThan(50)
    expect(HEADLAMPS.spread).toBeLessThan(Math.PI / 4)
  })
})
