/**
 * Smoke from a still's fire: soft puffs that leave the cap small and dense, rise, lean with the
 * wind, swell and thin out to nothing. What gives a still away from the road.
 *
 * Where each puff is depends only on the clock, so there is nothing to keep between frames and the
 * same moment always looks the same. Looks only. No rendering and no DOM.
 */
export const SMOKE = {
  puffs: 16,
  /** Seconds a puff lasts, from the cap to gone. */
  life: 10,
  /** Metres it climbs in that time. */
  height: 13,
  /** Metres the wind has carried it by the end. */
  drift: 6.5,
  startSize: 0.9,
  endSize: 5.2,
  opacity: 0.66,
} as const

export interface Puff { x: number; y: number; z: number; size: number; opacity: number; turn: number }

/** Puff `i` of a plume at `clock` seconds, as an offset in metres from the top of the still. */
export function puffAt(i: number, clock: number, out: Puff = { x: 0, y: 0, z: 0, size: 0, opacity: 0, turn: 0 }): Puff {
  // Each puff has its own slightly different timing, so they do not leave like beads on a string.
  const own = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1
  const t = (((clock / SMOKE.life + (i + own * 0.7) / SMOKE.puffs) % 1) + 1) % 1
  // Fast out of the cap, slowing as it cools.
  out.y = SMOKE.height * t * (1.35 - 0.35 * t)
  const lean = Math.pow(t, 1.6) * SMOKE.drift
  const sway = Math.sin(clock * 0.7 + i * 2.4) * 0.5 * t
  out.x = lean * 0.92 + sway + (own - 0.5) * 1.2 * t
  out.z = lean * -0.38 + Math.cos(clock * 0.55 + i * 1.7) * 0.4 * t
  out.size = SMOKE.startSize + (SMOKE.endSize - SMOKE.startSize) * Math.pow(t, 0.8) * (0.8 + own * 0.4)
  out.opacity = SMOKE.opacity * Math.min(1, t / 0.06) * Math.pow(1 - t, 1.25)
  out.turn = own * 6.28 + clock * (own - 0.5) * 0.3
  return out
}

/**
 * One soft puff as pixels: white, with an opacity that is full in a lumpy middle and falls away to
 * nothing well inside the edge, so squares of it overlap without a corner showing.
 */
export function puffPixels(size = 64): Uint8Array<ArrayBuffer> {
  const px = new Uint8Array(new ArrayBuffer(size * size * 4))
  const lobes = [[0, 0, 0.62], [-0.26, 0.14, 0.42], [0.24, 0.2, 0.4], [0.1, -0.26, 0.4], [-0.2, -0.2, 0.36]]
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = ((x + 0.5) / size) * 2 - 1, v = ((y + 0.5) / size) * 2 - 1
      let a = 0
      for (const [cx, cy, r] of lobes) {
        const d = Math.hypot(u - cx, v - cy) / r
        if (d < 1) a = Math.max(a, (1 - d * d) ** 2)
      }
      // Nothing at all at the edge of the square.
      const edge = Math.max(0, 1 - Math.hypot(u, v))
      const i = (y * size + x) * 4
      px[i] = px[i + 1] = px[i + 2] = 255
      px[i + 3] = Math.round(255 * a * Math.min(1, edge * 4))
    }
  }
  return px
}
