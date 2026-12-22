import { CHASE } from './constants'

/**
 * The road and the fixed scenery beside it. No rendering and no DOM: the
 * simulation and the renderer both read from here so they always agree.
 *
 * Coordinates: `s` is metres travelled from the police stop, `lat` is metres
 * to the right of the centre line.
 */

export const RUN = CHASE.runLength
/** Half the road width: two 5 m lanes. */
export const ROAD_HALF = 5
/** How far off the centre line a car can get before the ditch stops it. */
export const LAT_LIMIT = 11

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
export const smooth = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t) }

/** Small seeded generator (mulberry32). Same seed, same sequence. */
export function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Sideways position of the centre line. Straight at the stop, winding after it. */
export const cx = (s: number) => smooth(s / 120) * (16 * Math.sin(s / 95) + 8 * Math.sin(s / 43 + 1.3))
/** Height of the road surface. */
export const hy = (s: number) => 3.2 * Math.sin(s / 140) + 1.4 * Math.sin(s / 57 + 0.6)
export const dcx = (s: number) => (cx(s + 1) - cx(s - 1)) / 2
export const dhy = (s: number) => (hy(s + 1) - hy(s - 1)) / 2
export const ddcx = (s: number) => (cx(s + 2) - 2 * cx(s) + cx(s - 2)) / 4

/** Height of the land at any point; equal to the road height near the road. */
export function ground(s: number, lat: number): number {
  const a = Math.abs(lat)
  const t = smooth((a - 7) / 30)
  const n = Math.sin(s * 0.021 + lat * 0.05) * 3 + Math.sin(s * 0.047 - lat * 0.031 + 2) * 2 + Math.sin(lat * 0.09 + s * 0.013) * 2.5
  const far = smooth((a - 60) / 90) * 16 * (0.65 + 0.35 * Math.sin(s * 0.011 + (lat > 0 ? 1 : 4)))
  return hy(s) + t * n * 0.6 + far
}

export interface Tree { s: number; lat: number; scale: number; tall: number; rot: number; tint: number }
export interface Pole { s: number; lat: number }
export interface Obstacle { s: number; lat: number; r: number; kind: 'tree' | 'pole' }

export const POLE_LAT = 7.6

/** Trees and telegraph poles. Fixed for every chase so the road is learnable. */
export const SCENERY: { trees: Tree[]; poles: Pole[]; obstacles: Obstacle[] } = (() => {
  const R = rng(1921)
  const trees: Tree[] = []
  const poles: Pole[] = []
  const obstacles: Obstacle[] = []
  for (let i = 0; i < 320; i++) {
    const s = -60 + R() * (RUN + 400)
    const side = R() < 0.5 ? -1 : 1
    let lat = side * (9 + R() * R() * 115)
    // Keep the town end clear so buildings have room.
    if (s < 430 && Math.abs(lat) < 30) lat = side * (30 + R() * 60)
    const scale = 0.8 + R() * 0.9
    trees.push({ s, lat, scale, tall: 0.85 + R() * 0.4, rot: R() * Math.PI * 2, tint: Math.floor(R() * 5) })
    if (Math.abs(lat) < LAT_LIMIT + 0.5) obstacles.push({ s, lat, r: 0.6, kind: 'tree' })
  }
  for (let s = 24; s < RUN + 380; s += 48) {
    poles.push({ s, lat: POLE_LAT })
    obstacles.push({ s, lat: POLE_LAT, r: 0.35, kind: 'pole' })
  }
  return { trees, poles, obstacles }
})()
