/**
 * Drawing quality for the chase. Quality only changes what is drawn — pixel
 * density, how many distant trees and how much ground cover — never the simulation, so a slow phone
 * plays exactly the same chase as a fast one.
 */

export interface QualityLevel {
  /** Upper limit on the device pixel ratio used for the canvas. */
  pixelRatioCap: number
  /** Share of the scenery trees that are drawn (the nearest to the road first). */
  treeFraction: number
  /** Share of the ground cover (grass, hedges, shocks, stones) that is drawn, nearest the road first. */
  coverFraction: number
  /** Physically based surfaces: relief, roughness, metal and the sky reflected. Costs more for every pixel drawn. */
  pbr: boolean
}

/** Best first. The governor only ever moves down this list. */
export const QUALITY_LEVELS: readonly QualityLevel[] = [
  { pixelRatioCap: 2,    treeFraction: 1,   coverFraction: 1, pbr: true },
  { pixelRatioCap: 1.5,  treeFraction: 1,   coverFraction: 1, pbr: true },
  { pixelRatioCap: 1,    treeFraction: 0.7, coverFraction: 0.55, pbr: false },
  { pixelRatioCap: 0.75, treeFraction: 0.4, coverFraction: 0.2, pbr: false },
]

const WARMUP_FRAMES = 30       // shader compiles and first uploads are not representative
const WINDOW_FRAMES = 45
const SLOW_FRAME_SECONDS = 1 / 40
const IGNORE_ABOVE_SECONDS = 0.25   // a tab switch or a GC pause, not a slow device

/**
 * Watches frame times and steps the quality down when the device cannot keep
 * up. It never steps back up, so quality cannot flicker between two levels.
 */
export class QualityGovernor {
  level: number
  private seen = 0
  private window: number[] = []

  constructor(startLevel = 0) {
    this.level = Math.max(0, Math.min(QUALITY_LEVELS.length - 1, startLevel))
  }

  get settings(): QualityLevel { return QUALITY_LEVELS[this.level] }

  /** Feed one frame time in seconds. Returns the new level if it changed, otherwise null. */
  frame(dt: number): number | null {
    if (!(dt > 0) || dt > IGNORE_ABOVE_SECONDS) return null
    if (this.seen++ < WARMUP_FRAMES) return null
    this.window.push(dt)
    if (this.window.length < WINDOW_FRAMES) return null

    const frames = this.window
    this.window = []
    if (this.level >= QUALITY_LEVELS.length - 1) return null

    const avg = frames.reduce((a, b) => a + b, 0) / frames.length
    if (avg <= SLOW_FRAME_SECONDS) return null
    // A display capped at 30 fps (for example a phone in low power mode) shows
    // even ~33 ms frames. That is a limit, not a struggle; lowering quality would not help.
    const min = Math.min(...frames), max = Math.max(...frames)
    if (avg > 0.031 && avg < 0.0355 && max - min < 0.006) return null

    this.level++
    return this.level
  }
}
