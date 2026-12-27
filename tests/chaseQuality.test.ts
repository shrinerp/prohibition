import { describe, it, expect } from 'vitest'
import { QUALITY_LEVELS, QualityGovernor } from '../src/frontend/src/chase/quality'

function feed(g: QualityGovernor, dt: number | ((i: number) => number), frames: number): number[] {
  const changes: number[] = []
  for (let i = 0; i < frames; i++) {
    const next = g.frame(typeof dt === 'number' ? dt : dt(i))
    if (next !== null) changes.push(next)
  }
  return changes
}

describe('QUALITY_LEVELS', () => {
  it('gets cheaper to draw at every step', () => {
    for (let i = 1; i < QUALITY_LEVELS.length; i++) {
      expect(QUALITY_LEVELS[i].pixelRatioCap).toBeLessThanOrEqual(QUALITY_LEVELS[i - 1].pixelRatioCap)
      expect(QUALITY_LEVELS[i].treeFraction).toBeLessThanOrEqual(QUALITY_LEVELS[i - 1].treeFraction)
      expect(QUALITY_LEVELS[i].coverFraction).toBeLessThanOrEqual(QUALITY_LEVELS[i - 1].coverFraction)
      // Physically based surfaces are only ever given up on the way down, never taken up again.
      if (!QUALITY_LEVELS[i - 1].pbr) expect(QUALITY_LEVELS[i].pbr).toBe(false)
    }
    expect(QUALITY_LEVELS[QUALITY_LEVELS.length - 1].treeFraction).toBeGreaterThan(0)
  })
})

describe('QualityGovernor', () => {
  it('stays at full quality on a device that holds 60 fps', () => {
    const g = new QualityGovernor()
    expect(feed(g, 1 / 60, 2000)).toEqual([])
    expect(g.level).toBe(0)
  })

  it('steps down one level at a time on a struggling device, and stops at the lowest', () => {
    const g = new QualityGovernor()
    // Uneven frames around 22 fps.
    const changes = feed(g, i => 0.04 + (i % 3) * 0.008, 2000)
    expect(changes).toEqual([1, 2, 3])
    expect(g.level).toBe(QUALITY_LEVELS.length - 1)
    expect(g.settings).toBe(QUALITY_LEVELS[QUALITY_LEVELS.length - 1])
  })

  it('never steps back up once the device recovers', () => {
    const g = new QualityGovernor()
    feed(g, 0.05, 30 + 45)
    expect(g.level).toBe(1)
    feed(g, 1 / 60, 2000)
    expect(g.level).toBe(1)
  })

  it('ignores the warm-up frames', () => {
    const g = new QualityGovernor()
    expect(feed(g, 0.2, 30)).toEqual([])
    expect(feed(g, 1 / 60, 500)).toEqual([])
  })

  it('ignores long pauses such as a tab switch', () => {
    const g = new QualityGovernor()
    expect(feed(g, i => (i % 10 === 0 ? 2 : 1 / 60), 2000)).toEqual([])
  })

  it('does not lower quality for a display that is evenly capped at 30 fps', () => {
    const g = new QualityGovernor()
    expect(feed(g, i => 1 / 30 + (i % 2 ? 0.0005 : -0.0005), 2000)).toEqual([])
    expect(g.level).toBe(0)
  })

  it('does lower quality for uneven frames that only average 30 fps', () => {
    const g = new QualityGovernor()
    expect(feed(g, i => (i % 2 ? 0.05 : 0.0167), 30 + 45)).toEqual([1])
  })

  it('can start at a lower level and clamps a bad start level', () => {
    expect(new QualityGovernor(1).level).toBe(1)
    expect(new QualityGovernor(99).level).toBe(QUALITY_LEVELS.length - 1)
    expect(new QualityGovernor(-3).level).toBe(0)
  })

  it('ignores nonsense frame times', () => {
    const g = new QualityGovernor()
    expect(feed(g, i => (i % 2 ? NaN : 0), 500)).toEqual([])
  })
})

describe('ChaseRenderer.fovForAspect()', async () => {
  const { ChaseRenderer } = await import('../src/frontend/src/chase/render')

  it('uses the standard view on landscape screens', () => {
    expect(ChaseRenderer.fovForAspect(16 / 9)).toBe(60)
    expect(ChaseRenderer.fovForAspect(667 / 375)).toBe(60)
  })

  it('widens the view on a portrait phone so the road is not cropped', () => {
    const portrait = ChaseRenderer.fovForAspect(375 / 667)
    expect(portrait).toBeGreaterThan(75)
    expect(portrait).toBeLessThanOrEqual(88)
  })

  it('never narrows as the screen gets taller, and stays within its limits', () => {
    let previous = 0
    for (const aspect of [2.2, 1.6, 1.2, 1, 0.8, 0.6, 0.45, 0.1, 0]) {
      const fov = ChaseRenderer.fovForAspect(aspect)
      expect(fov).toBeGreaterThanOrEqual(previous)
      expect(fov).toBeGreaterThanOrEqual(60)
      expect(fov).toBeLessThanOrEqual(88)
      previous = fov
    }
  })
})
