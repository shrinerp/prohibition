import { describe, expect, it } from 'vitest'
import { TREE_NEAR, TREE_VARIANTS, treeLook, treeShape, type TreeKind } from '../src/frontend/src/chase/treeshapes'
import { SMOKE, puffAt, puffPixels } from '../src/frontend/src/chase/smoke'
import { CLASSIC, makeCourse } from '../src/frontend/src/chase/road'

const KINDS = Object.keys(TREE_VARIANTS) as TreeKind[]
const all = KINDS.flatMap(kind => Array.from({ length: TREE_VARIANTS[kind] }, (_, variant) => ({ kind, variant })))

describe('tree shapes', () => {
  it('are the same every time, and each one differs from the others', () => {
    for (const { kind, variant } of all) expect(treeShape(kind, variant, true)).toEqual(treeShape(kind, variant, true))
    expect(new Set(all.map(a => JSON.stringify(treeShape(a.kind, a.variant, true).foliage.slice(0, 900)) + a.kind)).size).toBe(all.length)
  })

  it('are whole triangles with a shade for every corner, and no stray numbers', () => {
    for (const { kind, variant } of all) for (const near of [true, false]) {
      const t = treeShape(kind, variant, near)
      for (const [pos, shade] of [[t.foliage, t.foliageShade], [t.wood, t.woodShade]] as const) {
        expect(pos.length % 9).toBe(0)
        expect(shade.length).toBe(pos.length / 3)
        expect(pos.every(Number.isFinite)).toBe(true)
        expect(shade.every(v => v > 0.3 && v < 1.3)).toBe(true)
      }
      expect(t.wood.length).toBeGreaterThan(0)
    }
  })

  it('stand about as tall and as wide as the cones they replace, with their feet in the ground', () => {
    for (const { kind, variant } of all) {
      const t = treeShape(kind, variant, true), pts = [...t.foliage, ...t.wood]
      let top = -9, foot = 9, wide = 0
      for (let i = 0; i < pts.length; i += 3) {
        top = Math.max(top, pts[i + 1]); foot = Math.min(foot, pts[i + 1]); wide = Math.max(wide, Math.hypot(pts[i], pts[i + 2]))
      }
      expect(top, `${kind} ${variant}`).toBeGreaterThan(5.5)
      expect(top, `${kind} ${variant}`).toBeLessThan(8.6)
      expect(foot).toBeLessThan(-0.2)
      expect(wide, `${kind} ${variant}`).toBeLessThan(4.2)
    }
  })

  it('a conifer is ragged: darker at the trunk than at the tips, and no two boughs the same length', () => {
    const t = treeShape('conifer', 0, true)
    expect(Math.min(...t.foliageShade)).toBeLessThan(0.6)
    expect(Math.max(...t.foliageShade)).toBeGreaterThan(1)
    const reach = new Set<string>()
    for (let i = 0; i < t.foliage.length; i += 3) reach.add(Math.hypot(t.foliage[i], t.foliage[i + 2]).toFixed(2))
    expect(reach.size).toBeGreaterThan(60)
  })

  it('a dead tree has no leaves', () => {
    expect(treeShape('snag', 0, true).foliage).toHaveLength(0)
  })

  it('the stand-in for the distance is far cheaper than the tree by the road', () => {
    for (const { kind, variant } of all) {
      const near = treeShape(kind, variant, true), far = treeShape(kind, variant, false)
      expect(far.foliage.length + far.wood.length).toBeLessThan((near.foliage.length + near.wood.length) * 0.55)
      // A full tree is still cheap enough to draw a few hundred times.
      expect((near.foliage.length + near.wood.length) / 9).toBeLessThan(420)
    }
  })

  it('every road has a mix: mostly conifers, some broadleaves, the odd snag, and full trees by the road', () => {
    for (const course of [CLASSIC, makeCourse(5), makeCourse(77)]) {
      const looks = course.scenery.trees.map(treeLook)
      const share = (k: TreeKind) => looks.filter(l => l.kind === k).length / looks.length
      expect(share('conifer')).toBeGreaterThan(0.4)
      expect(share('broadleaf')).toBeGreaterThan(0.15)
      expect(share('snag')).toBeGreaterThan(0)
      expect(share('snag')).toBeLessThan(0.12)
      course.scenery.trees.forEach((t, i) => expect(looks[i].near).toBe(Math.abs(t.lat) < TREE_NEAR))
      expect(course.scenery.trees.map(treeLook)).toEqual(looks)
    }
  })
})

describe('smoke from a still', () => {
  const plume = (clock: number) => Array.from({ length: SMOKE.puffs }, (_, i) => puffAt(i, clock))

  it('leaves the cap small and dense and ends high, wide and gone', () => {
    for (let i = 0; i < SMOKE.puffs; i++) {
      // Follow one puff through its life.
      const life = Array.from({ length: 400 }, (_, k) => puffAt(i, (k / 400) * SMOKE.life)).sort((a, b) => a.y - b.y)
      const low = life[4], high = life[life.length - 1]
      expect(low.size).toBeLessThan(1.6)
      expect(high.y).toBeGreaterThan(SMOKE.height * 0.9)
      expect(high.size).toBeGreaterThan(low.size * 2.5)
      expect(high.opacity).toBeLessThan(0.03)
      expect(Math.hypot(high.x, high.z)).toBeGreaterThan(Math.hypot(low.x, low.z) + 3)
    }
  })

  it('is a column at every moment: puffs spread up its height, never bunched or missing', () => {
    for (const clock of [0, 1.3, 7.7, 123.4, 5000.9]) {
      const ys = plume(clock).map(p => p.y).sort((a, b) => a - b)
      expect(ys[0]).toBeLessThan(2)
      expect(ys[ys.length - 1]).toBeGreaterThan(SMOKE.height * 0.8)
      for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeLessThan(2.6)
      for (const p of plume(clock)) {
        expect(p.opacity).toBeGreaterThanOrEqual(0)
        expect(p.opacity).toBeLessThanOrEqual(SMOKE.opacity)
      }
    }
  })

  it('moves smoothly: no puff jumps between frames except when it starts again unseen', () => {
    for (let i = 0; i < SMOKE.puffs; i++) {
      for (let c = 0; c < SMOKE.life * 2; c += 1 / 60) {
        const a = puffAt(i, c), b = puffAt(i, c + 1 / 60)
        if (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > 0.2) expect(Math.max(a.opacity, b.opacity)).toBeLessThan(0.02)
      }
    }
  })

  it('the puff picture is soft: solid in the middle, nothing at the edges', () => {
    const size = 64, px = puffPixels(size), alpha = (x: number, y: number) => px[(y * size + x) * 4 + 3]
    expect(alpha(32, 32)).toBeGreaterThan(240)
    for (let i = 0; i < size; i++) for (const [x, y] of [[i, 0], [i, size - 1], [0, i], [size - 1, i]]) expect(alpha(x, y)).toBe(0)
  })
})
