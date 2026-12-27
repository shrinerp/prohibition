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

  it('packs the grey into blue, and which way the surface leans into red and green', () => {
    for (const kind of KINDS) {
      const size = 64, px = detailPixels(kind, size), levels = detailLevels(kind, size)
      expect(px).toHaveLength(size * size * 4)
      let lean = 0, sumR = 0, sumG = 0
      for (let i = 0; i < size * size; i++) {
        expect(px[i * 4 + 2]).toBe(Math.round(levels[i] * 255))
        expect(px[i * 4 + 3]).toBe(255)
        lean += Math.abs(px[i * 4] - 128) + Math.abs(px[i * 4 + 1] - 128)
        sumR += px[i * 4] - 128; sumG += px[i * 4 + 1] - 128
      }
      // There is relief, and it tips no more one way than the other: a tiling surface is level overall.
      expect(lean / (size * size), kind).toBeGreaterThan(2)
      expect(Math.abs(sumR) / (size * size), kind).toBeLessThan(1)
      expect(Math.abs(sumG) / (size * size), kind).toBeLessThan(1)
    }
  })

  it('leans downhill: under a board edge the surface tips toward the shadow line', () => {
    const size = DETAIL_SIZE, px = detailPixels('siding'), row = (y: number) => { let n = 0; for (let x = 0; x < size; x++) n += px[(y * size + x) * 4 + 1] - 128; return n / size }
    const edge = size / SIDING_BOARDS
    // Just below the dark line the height is falling as y rises; just above it is rising.
    expect(row(edge - 1)).toBeGreaterThan(3)
    expect(row(edge + 2)).toBeLessThan(-3)
  })
})

describe('finishes', () => {
  it('metal and glass are known by their colour; everything else is matte unless it says', async () => {
    const { FINISHES, finishOf, DETAIL_PBR } = await import('../src/frontend/src/chase/finish')
    expect(finishOf(0xb9b6ad)).toBe(FINISHES.nickel)
    expect(finishOf(0xb5693a)).toBe(FINISHES.copper)
    expect(finishOf(0x2a3440)).toBe(FINISHES.glass)
    expect(finishOf(0x123456)).toBe(FINISHES.matte)
    expect(finishOf(0x123456, 'gloss')).toBe(FINISHES.gloss)
    expect(finishOf(0xb9b6ad, 'matte')).toBe(FINISHES.matte)
    for (const f of Object.values(FINISHES)) {
      expect(f.rough).toBeGreaterThanOrEqual(0.05); expect(f.rough).toBeLessThanOrEqual(1)
      expect(f.metal).toBeGreaterThanOrEqual(0); expect(f.metal).toBeLessThanOrEqual(1)
    }
    expect(FINISHES.gloss.rough).toBeLessThan(FINISHES.paint.rough)
    expect(Object.keys(DETAIL_PBR).sort()).toEqual([...KINDS].sort())
  })

  it('a police car is glossy paint and nickel; its tyres are not', async () => {
    const { policeCarParts } = await import('../src/frontend/src/chase/jalopy')
    const { finishOf, FINISHES } = await import('../src/frontend/src/chase/finish')
    const parts = policeCarParts(), of = (p: (typeof parts)[number]) => finishOf(p.color, p.finish)
    expect(parts.filter(p => of(p) === FINISHES.gloss).length).toBeGreaterThan(20)
    expect(parts.filter(p => of(p) === FINISHES.nickel).length).toBeGreaterThan(8)
    for (const p of parts.filter(p => p.shape === 'wheel' && p.h >= 0.4)) expect(of(p)).toBe(FINISHES.matte)
  })
})
