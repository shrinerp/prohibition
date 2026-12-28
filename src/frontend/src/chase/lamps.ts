/**
 * Dusk, and the headlamps that go with it.
 *
 * The chase is run in the last light: the sun on the horizon, the sky going from a band of orange
 * to indigo, the first stars out. Every car has its lamps lit. The player's throw real light on
 * the road; everyone else's are a pool of light laid on the road ahead of them and a glare at each
 * lamp when they are coming toward you, which costs next to nothing and is what you would see.
 * Looks only. No rendering and no DOM.
 */
import { rng } from './road'

export const DUSK = {
  horizon: 0xcf7440,
  band: 0x6a3f5e,
  zenith: 0x14142b,
  /** How far up the sky (0 to 1) the orange has given way to the band. */
  bandAt: 0.15,
  sun: 0xffc27a,
  /** The sun's height above the eye, in metres at 640 m away: mostly set. */
  sunHeight: 10,
  /** Sky and ground colours of the fill light, and how strong it and the last of the sun are (1 is the old sunset). */
  skyLight: 0x9d8cc0, groundLight: 0x2e2428, fill: 0.74, ambient: 0.8, sunLight: 0xff9650, sunStrength: 0.55,
  stars: 260,
} as const

export const HEADLAMPS = {
  colour: 0xffdfa6,
  /** The player's real lamps: how far they reach in metres, and how wide the cone is in radians. */
  reach: 85, spread: 0.5, soft: 0.8, strength: 650, falloff: 1.5,
  /** The pool of light in front of every other car. */
  poolWide: 5.2, poolLong: 15, poolOpacity: 0.42,
  /** The glare at a lamp seen from in front. */
  glare: 1.5, glareOpacity: 0.9,
} as const

/**
 * The pool a pair of headlamps makes on the road, as opacity: `wide` × `long` values from 0 to 1,
 * row by row from the car outward. Brightest a little way ahead, fanning out and fading with
 * distance, nothing at any edge.
 */
export function beamLevels(wide = 32, long = 64): Float32Array {
  const out = new Float32Array(wide * long)
  for (let y = 0; y < long; y++) {
    const v = (y + 0.5) / long
    // Comes up quickly from the bumper, then dies away.
    const along = Math.min(1, v / 0.1) * Math.pow(1 - v, 1.7)
    const halfWidth = 0.2 + v * 0.75
    for (let x = 0; x < wide; x++) {
      const u = Math.abs(((x + 0.5) / wide) * 2 - 1) / halfWidth
      const across = u >= 1 ? 0 : (1 - u * u) ** 2
      out[y * wide + x] = along * across
    }
  }
  return out
}

/** The same as white pixels whose opacity is the level. */
export function beamPixels(wide = 32, long = 64): Uint8Array<ArrayBuffer> {
  const levels = beamLevels(wide, long)
  const px = new Uint8Array(new ArrayBuffer(wide * long * 4))
  for (let i = 0; i < levels.length; i++) {
    px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = 255
    px[i * 4 + 3] = Math.round(levels[i] * 255)
  }
  return px
}

/** How bright a lamp's glare is, from which way its car points and where the eye is: nothing from behind or the side. */
export function glareFacing(forwardX: number, forwardZ: number, toEyeX: number, toEyeZ: number): number {
  const d = Math.hypot(toEyeX, toEyeZ) || 1
  const facing = (forwardX * toEyeX + forwardZ * toEyeZ) / d
  return Math.max(0, Math.min(1, (facing - 0.25) / 0.5))
}

/** Stars: directions on the upper sky, well clear of the glow at the horizon, each with a brightness. */
export function starField(count: number = DUSK.stars): { x: number; y: number; z: number; bright: number }[] {
  const R = rng(0x57a125)
  const stars: { x: number; y: number; z: number; bright: number }[] = []
  while (stars.length < count) {
    const y = 0.28 + R() * 0.72, a = R() * Math.PI * 2, r = Math.sqrt(1 - y * y)
    // More of them, and brighter, the higher and darker the sky.
    if (R() > 0.35 + y * 0.65) continue
    stars.push({ x: Math.cos(a) * r, y, z: Math.sin(a) * r, bright: 0.35 + R() * 0.65 * y })
  }
  return stars
}
