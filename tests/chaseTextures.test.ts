import { describe, expect, it } from 'vitest'
import { DETAIL_METRES, DETAIL_SIZE, SIDING_BOARDS, detailLevels, detailPixels, type DetailKind } from '../src/frontend/src/chase/textures'

const KINDS = Object.keys(DETAIL_METRES) as DetailKind[]
const mean = (a: Float32Array) => a.reduce((n, v) => n + v, 0) / a.length

describe('surface detail', () => {
  it('is the same every time', () => {
    for (const kind of KINDS) expect(detailLevels(kind, 64)).toEqual(detailLevels(kind, 64))
  })

  it('leaves a surface as bright as it was: every pattern is centred on mid-grey', () => {
    for (const kind of KINDS) {
      const m = mean(detailLevels(kind))
      expect(m, kind).toBeGreaterThan(0.46)
      expect(m, kind).toBeLessThan(0.52)
    }
  })

  it('has grain to see, without burning out or going black', () => {
    for (const kind of KINDS) {
      const a = detailLevels(kind), m = mean(a)
      const spread = Math.sqrt(a.reduce((n, v) => n + (v - m) ** 2, 0) / a.length)
      expect(spread, kind).toBeGreaterThan(0.04)
      expect(spread, kind).toBeLessThan(0.16)
      let lo = 1, hi = 0
      for (const v of a) { if (v < lo) lo = v; if (v > hi) hi = v }
      expect(lo, kind).toBeGreaterThan(0.05)
      expect(hi, kind).toBeLessThan(0.95)
    }
  })

  it('tiles without a seam: an edge is no rougher than the middle', () => {
    const size = DETAIL_SIZE
    for (const kind of ['ground', 'foliage'] as DetailKind[]) {
      const a = detailLevels(kind)
      // Smooth these first, so the per-pixel speckle does not drown the comparison.
      const blur = (x: number, y: number) => { let n = 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) n += a[(((y + dy) % size) + size) % size * size + (((x + dx) % size) + size) % size]; return n / 25 }
      let seam = 0, inside = 0
      for (let i = 0; i < size; i++) {
        seam += Math.abs(blur(size - 3, i) - blur(2, i)) + Math.abs(blur(i, size - 3) - blur(i, 2))
        inside += Math.abs(blur(100, i) - blur(105, i)) + Math.abs(blur(i, 100) - blur(i, 105))
      }
      expect(seam, kind).toBeLessThan(inside * 1.6)
    }
  })

  it('siding is boards: a dark line under each one, all the way across', () => {
    const a = detailLevels('siding'), size = DETAIL_SIZE, row = (y: number) => mean(a.slice(y * size, (y + 1) * size))
    for (let b = 0; b < SIDING_BOARDS; b++) {
      const edge = (b * size) / SIDING_BOARDS
      expect(row(edge), `board ${b}`).toBeLessThan(row(edge + size / SIDING_BOARDS / 2) - 0.08)
    }
  })

  it('the road has cracks: a few dark pixels, not many', () => {
    const a = detailLevels('asphalt')
    const dark = a.filter(v => v < 0.3).length / a.length
    expect(dark).toBeGreaterThan(0.002)
    expect(dark).toBeLessThan(0.08)
  })

  it('packs into opaque grey bytes', () => {
    const px = detailPixels('grime', 32)
    expect(px).toHaveLength(32 * 32 * 4)
    for (let i = 0; i < px.length; i += 4) {
      expect(px[i]).toBe(px[i + 1]); expect(px[i]).toBe(px[i + 2]); expect(px[i + 3]).toBe(255)
    }
  })
})
