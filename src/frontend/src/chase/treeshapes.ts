/**
 * Trees that look like trees: spruce and pine with ragged boughs drooping in tiers, broadleaf
 * trees with a forked trunk and a clumped canopy, and the odd dead snag.
 *
 * Each shape is worked out here from a seed as plain triangles, with a shade at every corner
 * (darker inside and underneath, lighter at the tips) that the renderer multiplies over the tree's
 * colour. A few shapes are drawn many times over. Looks only: a tree is as wide to the simulation
 * as it ever was. No rendering and no DOM.
 */
import { rng, type Tree } from './road'

export type TreeKind = 'conifer' | 'broadleaf' | 'snag'
/** How many different shapes there are of each kind. */
export const TREE_VARIANTS: Record<TreeKind, number> = { conifer: 3, broadleaf: 2, snag: 1 }
/** Trees nearer the road than this are drawn in full; the rest get a cheap stand-in. */
export const TREE_NEAR = 48

export interface TreeShape {
  /** Triangles, nine numbers each, and one shade for every corner. */
  foliage: number[]; foliageShade: number[]
  wood: number[]; woodShade: number[]
}

type V = [number, number, number]

class Mesh {
  p: number[] = []; s: number[] = []
  tri(a: V, b: V, c: V, sa: number, sb = sa, sc = sa): void {
    this.p.push(...a, ...b, ...c)
    this.s.push(sa, sb, sc)
  }
  /** A tapering round bar from a to b. */
  bar(a: V, b: V, r0: number, r1: number, sides: number, s0: number, s1 = s0): void {
    const d: V = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const len = Math.hypot(...d) || 1
    const u: V = [d[0] / len, d[1] / len, d[2] / len]
    // Any direction square to the bar, and a second square to both.
    const ref: V = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]
    let e1: V = [u[1] * ref[2] - u[2] * ref[1], u[2] * ref[0] - u[0] * ref[2], u[0] * ref[1] - u[1] * ref[0]]
    const l1 = Math.hypot(...e1); e1 = [e1[0] / l1, e1[1] / l1, e1[2] / l1]
    const e2: V = [u[1] * e1[2] - u[2] * e1[1], u[2] * e1[0] - u[0] * e1[2], u[0] * e1[1] - u[1] * e1[0]]
    const ring = (c: V, r: number, i: number): V => {
      const t = (i / sides) * Math.PI * 2, x = Math.cos(t) * r, y = Math.sin(t) * r
      return [c[0] + e1[0] * x + e2[0] * y, c[1] + e1[1] * x + e2[1] * y, c[2] + e1[2] * x + e2[2] * y]
    }
    for (let i = 0; i < sides; i++) {
      const a0 = ring(a, r0, i), a1 = ring(a, r0, i + 1), b0 = ring(b, r1, i), b1 = ring(b, r1, i + 1)
      this.tri(a0, b0, a1, s0, s1, s0)
      this.tri(a1, b0, b1, s0, s1, s1)
    }
  }
  /** A lumpy ball: an icosahedron with every corner pushed in or out a little, lighter on top. */
  clump(c: V, r: number, squash: number, R: () => number, dark: number, light: number): void {
    const t = (1 + Math.sqrt(5)) / 2
    const raw: V[] = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]
    const n = Math.hypot(1, t)
    const pts = raw.map(([x, y, z]): V => {
      const k = (r / n) * (0.8 + R() * 0.4)
      return [c[0] + x * k, c[1] + y * k * squash, c[2] + z * k]
    })
    const shade = (v: V) => dark + (light - dark) * Math.max(0, Math.min(1, (v[1] - (c[1] - r * squash)) / (2 * r * squash)))
    const faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]
    for (const [a, b, d] of faces) this.tri(pts[a], pts[b], pts[d], shade(pts[a]), shade(pts[b]), shade(pts[d]))
  }
}

/** About as tall as the cones these replace, so a scaled tree stands where and as high as it did. */
const HEIGHT = 7.1

function conifer(variant: number, near: boolean): TreeShape {
  const R = rng(0xc0ffee + variant * 977)
  const leaf = new Mesh(), wood = new Mesh()
  // The third is a pine: a long bare trunk and a flatter, wider top.
  const pine = variant === 2
  const first = pine ? 3.3 : 1.9, tiers = near ? (pine ? 5 : 7) : pine ? 3 : 4
  wood.bar([0, -0.4, 0], [0, HEIGHT - 0.9, 0], pine ? 0.24 : 0.2, 0.05, near ? 6 : 4, 0.85, 1)
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1)
    const y = first + t * (HEIGHT - first - 0.9)
    const reach = pine ? 1.5 + 1.1 * Math.sin((1 - t) * 2.2 + 0.5) * (1 - t * 0.5) : 2.25 * Math.pow(1 - t, 0.85) + 0.4
    const count = near ? Math.max(5, 8 - Math.floor(t * 3)) : 6
    for (let j = 0; j < count; j++) {
      // A bough missing here and there.
      const there = R() > 0.08 || !near
      const ang = (j / count) * Math.PI * 2 + i * 0.63 + (R() - 0.5) * 0.5
      const len = reach * (near ? 0.72 + R() * 0.5 : 1)
      const droop = len * (pine ? 0.1 + R() * 0.12 : 0.26 + R() * 0.16)
      const half = len * (near ? 0.3 + R() * 0.1 : 0.55)
      if (!there) continue
      const cx = Math.cos(ang), cz = Math.sin(ang)
      const root: V = [0, y + (near ? 0.3 : 0.9), 0]
      const tip: V = [cx * len, y - droop, cz * len]
      const ridge: V = [cx * len * 0.5, y + 0.14 - droop * 0.2, cz * len * 0.5]
      const left: V = [cx * len * 0.56 - cz * half, y - droop * 0.5, cz * len * 0.56 + cx * half]
      const right: V = [cx * len * 0.56 + cz * half, y - droop * 0.5, cz * len * 0.56 - cx * half]
      leaf.tri(root, left, ridge, 0.6, 0.86, 0.98)
      leaf.tri(root, ridge, right, 0.6, 0.98, 0.86)
      leaf.tri(left, tip, ridge, 0.86, 1.1, 0.98)
      leaf.tri(ridge, tip, right, 0.98, 1.1, 0.86)
      if (near) {
        leaf.tri(root, right, left, 0.42, 0.55, 0.55)
        leaf.tri(left, right, tip, 0.55, 0.55, 0.7)
      }
    }
  }
  // The leader at the very top.
  const top = HEIGHT - 1.1
  for (let j = 0; j < 5; j++) {
    const a0 = (j / 5) * Math.PI * 2, a1 = ((j + 1) / 5) * Math.PI * 2
    leaf.tri([Math.cos(a0) * 0.55, top, Math.sin(a0) * 0.55], [0, HEIGHT + 0.35, 0], [Math.cos(a1) * 0.55, top, Math.sin(a1) * 0.55], 0.8, 1.1, 0.8)
  }
  return { foliage: leaf.p, foliageShade: leaf.s, wood: wood.p, woodShade: wood.s }
}

function broadleaf(variant: number, near: boolean): TreeShape {
  const R = rng(0x0a4b1e + variant * 613)
  const leaf = new Mesh(), wood = new Mesh()
  const fork = 2.5 + variant * 0.5
  wood.bar([0, -0.4, 0], [0, fork, 0], 0.34, 0.24, near ? 7 : 4, 0.8, 0.95)
  const limbs = near ? 3 + variant : 0
  const ends: V[] = []
  for (let i = 0; i < limbs; i++) {
    const ang = (i / limbs) * Math.PI * 2 + R() * 0.8, out = 1.1 + R() * 0.9, up = 1.4 + R() * 0.9
    const end: V = [Math.cos(ang) * out, fork + up, Math.sin(ang) * out]
    wood.bar([0, fork - 0.15, 0], end, 0.2, 0.08, 5, 0.9)
    ends.push(end)
  }
  if (near) {
    for (const e of ends) leaf.clump([e[0] * 1.15, e[1] + 0.5, e[2] * 1.15], 1.25 + R() * 0.45, 0.82, R, 0.55, 1.08)
    leaf.clump([(R() - 0.5) * 0.5, fork + 3.0, (R() - 0.5) * 0.5], 1.7 + R() * 0.3, 0.85, R, 0.62, 1.12)
    leaf.clump([(R() - 0.5) * 0.8, fork + 1.5, (R() - 0.5) * 0.8], 1.5, 0.75, R, 0.5, 0.95)
  } else leaf.clump([0, fork + 2.1, 0], 2.4, 0.85, R, 0.6, 1.1)
  return { foliage: leaf.p, foliageShade: leaf.s, wood: wood.p, woodShade: wood.s }
}

function snag(near: boolean): TreeShape {
  // Dead: a bleached trunk and what is left of its limbs.
  const R = rng(0x5a6)
  const wood = new Mesh()
  wood.bar([0, -0.4, 0], [0.25, 5.6, 0.1], 0.3, 0.07, near ? 6 : 4, 0.8, 1.05)
  const limbs = near ? 6 : 3
  for (let i = 0; i < limbs; i++) {
    const y = 2.2 + (i / limbs) * 3, ang = i * 2.4 + R(), len = 1.1 + R() * 1.3
    const from: V = [0.25 * (y / 5.6), y, 0.1 * (y / 5.6)]
    const end: V = [from[0] + Math.cos(ang) * len, y + 0.5 + R() * 0.9, from[2] + Math.sin(ang) * len]
    wood.bar(from, end, 0.11, 0.035, 4, 0.95)
    if (near) wood.bar(end, [end[0] + Math.cos(ang + 0.9) * 0.6, end[1] + 0.5, end[2] + Math.sin(ang + 0.9) * 0.6], 0.04, 0.015, 3, 1.0)
  }
  return { foliage: [], foliageShade: [], wood: wood.p, woodShade: wood.s }
}

/** The triangles for one shape. `near` is the full tree; otherwise a stand-in for the distance. */
export function treeShape(kind: TreeKind, variant: number, near: boolean): TreeShape {
  if (kind === 'broadleaf') return broadleaf(variant % TREE_VARIANTS.broadleaf, near)
  if (kind === 'snag') return snag(near)
  return conifer(variant % TREE_VARIANTS.conifer, near)
}

/**
 * What a tree on the road is. Worked out from what the road already records about it, so no road
 * changes: the yellow-tinted ones were always the turning broadleaves.
 */
export function treeLook(tree: Tree): { kind: TreeKind; variant: number; near: boolean } {
  const h = Math.abs(Math.sin(tree.rot * 127.1 + tree.s * 0.37)) * 1000 % 1
  const kind: TreeKind = tree.tint === 4 || h < 0.28 ? 'broadleaf' : h > 0.94 ? 'snag' : 'conifer'
  return { kind, variant: Math.floor(h * 97) % TREE_VARIANTS[kind], near: Math.abs(tree.lat) < TREE_NEAR }
}
