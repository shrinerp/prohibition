/**
 * Buildings put together from parts: the town by the police stop, and the farms out along the road.
 *
 * Each building is a list of parts worked out from a seed, so the same seed always gives the same
 * building. Scenery only: they stand where the plain boxes and barns stood before, further out than
 * a car can get, and the simulation never reads them. No rendering and no DOM.
 *
 * A building is described facing the road: its front is at -x, +x runs away from the road, z runs
 * along the road and y is up. The renderer turns it round for the other side of the road.
 */
import { rng } from './road'
import type { PopulationTier } from './constants'

export interface BuildingPart {
  /**
   * box: w across, h up, d along, centred. gable: a roof, w across its span, h its rise, d along
   * its ridge, sitting on y. cyl and cone: w is the diameter, h the height, centred.
   * pyramid: a four-sided roof, w each way, h high, centred.
   */
  shape: 'box' | 'gable' | 'cyl' | 'cone' | 'pyramid'
  w: number; h: number; d: number
  color: number
  x: number; y: number; z: number
  rx?: number; ry?: number; rz?: number
  /** Lit: a window with a lamp behind it, a lantern, a pump globe. */
  glow?: boolean
}

export type TownKind = 'store' | 'tenement' | 'church' | 'station' | 'warehouse' | 'house'
export type FarmKind = 'barn' | 'farmhouse' | 'crib'

export interface Building {
  kind: TownKind | FarmKind
  parts: BuildingPart[]
  /** How far the main block reaches from its middle, towards the road and along it. */
  halfDepth: number
  halfFront: number
  /** How far the roof line is above the ground. */
  height: number
}

/** Nothing on the front of a building (an awning, a porch, a pump) comes further forward than this. */
export const FRONT_REACH = 1.9

const BRICK = [0x6e3b2c, 0x7b5a43, 0x5d4a45, 0x8a6a4c, 0x4c3a36]
const BOARD = [0xb9a98a, 0x8c8f7a, 0x9a6a4a, 0x6f7f7a, 0xcfc2a0]
const SIGN = [0x7a1f1a, 0x1f3a2f, 0xd9b23c, 0xe9e2cf, 0x24364d]
const AWNING = [0x8a2f25, 0x2f5a44, 0xc9a24a, 0xb7a98a]
const DARK = 0x2c2421, TRIM = 0xe9e2cf, GLASS = 0x2b2a2c, LAMP = 0xf3c56c, TIN = 0x9a9588, WOOD = 0x6e4f33, STONE = 0x6b6257
/** How far a building goes into the ground, so a slope never shows daylight under it. */
const FOOT = 1.6

class Kit {
  parts: BuildingPart[] = []
  constructor(readonly R: () => number) {}
  chance(p: number): boolean { return this.R() < p }
  pick<T>(list: readonly T[]): T { return list[Math.floor(this.R() * list.length)] }
  between(a: number, b: number): number { return a + this.R() * (b - a) }
  add(shape: BuildingPart['shape'], w: number, h: number, d: number, color: number, x: number, y: number, z: number, more: Partial<BuildingPart> = {}): void {
    this.parts.push({ shape, w, h, d, color, x, y, z, ...more })
  }
  box(w: number, h: number, d: number, color: number, x: number, y: number, z: number, more: Partial<BuildingPart> = {}): void {
    this.add('box', w, h, d, color, x, y, z, more)
  }
  /** The main block, from below the ground to `h` above it. */
  block(w: number, h: number, d: number, color: number, x = 0, z = 0): void {
    this.box(w, h + FOOT, d, color, x, (h - FOOT) / 2, z)
  }
  /** A window on the front wall: lit or dark. */
  window(front: number, y: number, z: number, w: number, h: number, lit: number): void {
    const on = this.chance(lit)
    this.box(0.1, h, w, on ? LAMP : GLASS, front - 0.03, y, z, on ? { glow: true } : {})
  }
  /** A row of windows across a front `span` wide. */
  windows(front: number, y: number, span: number, count: number, lit: number, h = 1.2): void {
    for (let i = 0; i < count; i++) this.window(front, y, -span / 2 + (span / count) * (i + 0.5), Math.min(0.95, span / count - 0.5), h, lit)
  }
  chimney(x: number, z: number, top: number): void {
    this.box(0.6, 1.7, 0.6, 0x5d4a45, x, top + 0.5, z)
    this.box(0.72, 0.14, 0.72, DARK, x, top + 1.4, z)
  }
}

function store(k: Kit): Building {
  const w = k.between(7, 10), d = k.between(7, 11), tall = k.chance(0.5), h = tall ? k.between(6.2, 7.4) : k.between(4.2, 5)
  const wall = k.chance(0.5) ? k.pick(BRICK) : k.pick(BOARD)
  const front = -w / 2
  k.block(w, h, d, wall)
  // The false front: taller than the building behind it, as they all were.
  const rise = k.between(0.9, 1.8)
  k.box(0.35, h + rise, d + 0.3, wall, front - 0.05, (h + rise) / 2, 0)
  k.box(0.38, 0.6, d * k.between(0.35, 0.6), wall, front - 0.05, h + rise + 0.3, 0)
  k.box(0.5, 0.2, d + 0.45, DARK, front - 0.08, h + rise - 0.25, 0)
  k.window(front - 0.2, 1.65, k.between(-0.8, 0.8), d * 0.5, 1.7, 0.7)
  k.box(0.1, 2.1, 1.0, DARK, front - 0.22, 1.05, (k.chance(0.5) ? -1 : 1) * d * 0.38)
  k.box(0.12, 0.85, d * k.between(0.6, 0.82), k.pick(SIGN), front - 0.26, (tall ? 3.6 : 3.3) + 0.2, 0)
  if (tall) k.windows(front - 0.2, h - 1.3, d, 2 + Math.floor(k.R() * 2), 0.45)
  if (k.chance(0.6)) {
    k.box(1.6, 0.08, d * 0.92, k.pick(AWNING), front - 1.0, 2.75, 0, { rz: 0.2 })
    for (const z of [-d * 0.42, d * 0.42]) k.box(0.12, 2.6, 0.12, DARK, front - 1.7, 1.3, z)
  } else if (k.chance(0.5)) {
    // Barrels and a crate by the door.
    k.add('cyl', 0.6, 0.85, 0, 0x7a5a3a, front - 0.75, 0.42, -d * 0.2)
    k.add('cyl', 0.6, 0.85, 0, 0x7a5a3a, front - 0.8, 0.42, -d * 0.2 + 0.75)
    k.box(0.7, 0.6, 0.7, 0xb0803f, front - 0.8, 0.3, d * 0.1, { ry: 0.4 })
  }
  k.box(w + 0.4, 0.3, d + 0.4, DARK, 0.2, h, 0)
  if (k.chance(0.5)) k.chimney(w * 0.25, k.between(-d * 0.3, d * 0.3), h)
  return { kind: 'store', parts: k.parts, halfDepth: w / 2, halfFront: d / 2, height: h + rise + 0.6 }
}

function tenement(k: Kit, extra: number): Building {
  const w = k.between(8, 11), d = k.between(9, 13), floors = 3 + Math.floor(k.R() * Math.max(1, extra / 2.7))
  const h = floors * 2.7 + 1
  const wall = k.pick(BRICK), front = -w / 2
  k.block(w, h, d, wall)
  k.box(w + 0.5, 0.45, d + 0.5, DARK, 0, h + 0.1, 0)
  k.box(0.3, 0.3, d + 0.2, STONE, front - 0.05, 3.3, 0)
  const across = 3 + Math.floor(k.R() * 2)
  // A shop or a stoop at street level, rooms above.
  if (k.chance(0.5)) {
    k.window(front - 0.05, 1.6, 0, d * 0.6, 1.8, 0.6)
    k.box(0.12, 0.7, d * 0.7, k.pick(SIGN), front - 0.12, 2.95, 0)
  } else {
    k.box(0.12, 2.1, 1.1, DARK, front - 0.05, 1.05, 0)
    k.box(1.0, 0.5, 1.8, STONE, front - 0.5, 0.25, 0)
    k.windows(front - 0.02, 1.7, d, across, 0.35)
  }
  for (let f = 1; f < floors; f++) k.windows(front - 0.02, 1.9 + f * 2.7, d, across, 0.45)
  if (k.chance(0.55)) {
    // A fire escape down the front.
    const z = k.between(-d * 0.25, d * 0.25)
    for (let f = 1; f < floors; f++) {
      const y = 0.9 + f * 2.7
      k.box(0.9, 0.07, 2.4, DARK, front - 0.5, y, z)
      k.box(0.05, 0.8, 2.4, DARK, front - 0.93, y + 0.4, z)
      k.box(0.06, 2.7, 0.5, DARK, front - 0.5, y - 1.35, z + (f % 2 ? 0.9 : -0.9), { rx: f % 2 ? 0.5 : -0.5 })
    }
  }
  if (k.chance(0.45)) {
    // A water tank on the roof.
    const x = k.between(-w * 0.2, w * 0.25), z = k.between(-d * 0.25, d * 0.25)
    for (const [ax, az] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) k.box(0.14, 1.6, 0.14, DARK, x + ax, h + 1.0, z + az)
    k.add('cyl', 2.2, 2.2, 0, 0x7a5a3a, x, h + 2.9, z)
    k.add('cone', 2.5, 0.9, 0, 0x4a382b, x, h + 4.45, z)
  }
  k.chimney(w * 0.3, -d * 0.3, h)
  return { kind: 'tenement', parts: k.parts, halfDepth: w / 2, halfFront: d / 2, height: h + 0.4 }
}

function church(k: Kit): Building {
  const w = k.between(11, 13), d = k.between(6.5, 7.5), h = 5
  const wall = k.chance(0.6) ? TRIM : k.pick(BRICK), front = -w / 2
  k.block(w, h, d, wall)
  k.add('gable', d + 0.6, 3.2, w + 0.5, DARK, 0, h, 0, { ry: Math.PI / 2 })
  // The tower at the front, with the door in it.
  const tower = h + k.between(4, 6)
  k.box(2.6, tower + FOOT, 2.6, wall, front + 0.9, (tower - FOOT) / 2, 0)
  k.add('pyramid', 3.1, k.between(3.5, 5), 3.1, DARK, front + 0.9, tower + 2.1, 0)
  k.box(0.1, 1.3, 0.1, TRIM, front + 0.9, tower + 5, 0)
  k.box(0.1, 0.1, 0.7, TRIM, front + 0.9, tower + 5.2, 0)
  k.box(0.1, 2.3, 1.2, 0x4a382b, front - 0.42, 1.15, 0)
  k.window(front - 0.4, tower - 1.6, 0, 0.9, 1.5, 0.75)
  for (const z of [-d * 0.32, d * 0.32]) k.window(front, 2.6, z, 0.7, 2.4, 0.6)
  return { kind: 'church', parts: k.parts, halfDepth: w / 2, halfFront: d / 2, height: tower + 5.6 }
}

function station(k: Kit): Building {
  const w = k.between(5, 6.5), d = k.between(6, 8), h = 3.3, front = -w / 2
  const wall = k.pick(BOARD)
  k.block(w, h, d, wall)
  k.box(w + 0.3, 0.25, d + 0.3, DARK, 0, h, 0)
  // A canopy out over the pump.
  k.box(1.8, 0.22, d * 0.8, wall, front - 0.9, 3.0, 0)
  for (const z of [-d * 0.36, d * 0.36]) k.box(0.14, 2.9, 0.14, DARK, front - 1.65, 1.45, z)
  k.box(0.42, 1.6, 0.42, 0x8a2f25, front - 1.1, 0.8, 0)
  k.add('cyl', 0.42, 0.42, 0, 0xffe9a8, front - 1.1, 1.85, 0, { glow: true })
  k.window(front - 0.02, 1.7, d * 0.2, d * 0.35, 1.3, 0.8)
  k.box(0.1, 2.0, 0.95, DARK, front - 0.02, 1.0, -d * 0.25)
  k.box(0.12, 0.6, d * 0.7, k.pick(SIGN), front - 0.06, h + 0.5, 0)
  // Tyres and a drum round the side.
  k.add('cyl', 0.9, 0.3, 0, 0x171311, front + 0.6, 0.15, d / 2 + 0.7)
  k.add('cyl', 0.9, 0.3, 0, 0x171311, front + 0.7, 0.45, d / 2 + 0.75)
  k.add('cyl', 0.6, 0.9, 0, 0x4a4640, front + 1.8, 0.45, d / 2 + 0.6)
  return { kind: 'station', parts: k.parts, halfDepth: w / 2, halfFront: d / 2 + 1.2, height: h + 0.8 }
}

function warehouse(k: Kit): Building {
  const w = k.between(10, 13), d = k.between(11, 15), h = k.between(4.6, 5.6), front = -w / 2
  const wall = k.chance(0.5) ? k.pick(BRICK) : 0x77716a
  k.block(w, h, d, wall)
  k.add('gable', w + 0.6, 2.4, d + 0.6, k.chance(0.5) ? DARK : 0x5a4a44, 0, h, 0)
  k.box(0.12, 3.2, 3.4, 0x4a382b, front - 0.03, 1.6, k.between(-d * 0.2, d * 0.2))
  k.box(1.3, 0.9, d * 0.7, STONE, front - 0.65, 0.2, 0)
  k.box(0.12, 0.8, d * 0.75, TRIM, front - 0.06, h - 0.6, 0)
  k.windows(front - 0.02, h - 1.7, d * 0.5, 2, 0.25, 0.7)
  for (let i = 0; i < 3; i++) k.add('cyl', 0.62, 0.9, 0, 0x7a5a3a, front - 0.75 + (i % 2) * 0.3, 1.1, d * 0.2 + i * 0.7)
  return { kind: 'warehouse', parts: k.parts, halfDepth: w / 2, halfFront: d / 2, height: h + 2.4 }
}

function house(k: Kit, kind: 'house' | 'farmhouse'): Building {
  const w = k.between(6, 7.5), d = k.between(6.5, 8.5), two = k.chance(kind === 'farmhouse' ? 0.6 : 0.35), h = two ? 5.6 : 3.2, front = -w / 2
  const wall = k.pick(BOARD)
  k.block(w, h, d, wall)
  k.add('gable', w + 0.7, k.between(1.9, 2.8), d + 0.7, k.pick([DARK, 0x5a4a44, 0x6e3b2c]), 0, h, 0)
  // A porch across the front.
  k.box(1.6, 0.25, d * 0.8, WOOD, front - 0.8, 0.3, 0)
  k.box(1.75, 0.1, d * 0.86, DARK, front - 0.85, 2.7, 0, { rz: 0.14 })
  for (const z of [-d * 0.38, 0, d * 0.38]) k.box(0.12, 2.3, 0.12, TRIM, front - 1.5, 1.5, z)
  k.box(0.1, 2.0, 0.9, 0x4a382b, front - 0.03, 1.4, 0)
  for (const z of [-d * 0.3, d * 0.3]) k.window(front - 0.02, 1.8, z, 0.9, 1.1, 0.5)
  if (two) k.windows(front - 0.02, 4.4, d, 2, 0.4, 1.0)
  k.chimney(w * 0.2, d * 0.28, h + 1.2)
  return { kind, parts: k.parts, halfDepth: w / 2, halfFront: d / 2, height: h + 2.8 }
}

function barn(k: Kit): Building {
  const w = k.between(7.5, 9), d = k.between(10, 12.5), h = k.between(4.6, 5.6), front = -w / 2
  // Red, whitewashed, or never painted and gone grey.
  const wall = k.pick([0x7a3226, 0x7a3226, 0x8a3a2a, 0xcfc2a0, 0x77716a])
  k.block(w, h, d, wall)
  k.add('gable', w + 0.8, k.between(2.8, 3.8), d + 0.8, k.pick([DARK, 0x5a4a44, 0x77716a]), 0, h, 0)
  // Big doors with a hay door over them, in the end that faces along the road.
  const end = d / 2 + 0.04
  k.box(3.2, 3.4, 0.1, 0x4a382b, 0, 1.7, end)
  k.box(3.5, 0.16, 0.12, TRIM, 0, 3.45, end)
  for (const x of [-1.68, 0, 1.68]) k.box(0.14, 3.4, 0.12, TRIM, x, 1.7, end)
  k.box(1.2, 1.1, 0.1, 0x2c2421, 0, h + 0.4, end)
  if (k.chance(0.45)) {
    // A lean-to down one side.
    k.block(3.4, 2.5, d * 0.7, wall, w / 2 + 1.7, 0)
    k.box(3.8, 0.12, d * 0.7 + 0.5, DARK, w / 2 + 1.75, 3.05, 0, { rz: -0.3 })
  }
  if (k.chance(0.55)) {
    const x = front - 0.2 + k.between(0, 1.5), z = -d / 2 - 2.6, tall = k.between(8, 11)
    k.add('cyl', 3.2, tall + FOOT, 0, k.pick([0x8a7f6a, 0x9a9588, 0x7b5a43]), x, (tall - FOOT) / 2, z)
    k.add('cone', 3.5, 1.9, 0, k.pick([DARK, TIN]), x, tall + 0.95, z)
  }
  if (k.chance(0.3)) {
    // A wind pump out in the yard.
    const x = w / 2 + k.between(5, 8), z = k.between(-4, 4), top = k.between(7, 9)
    for (const [ax, az] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) {
      k.box(0.12, top + 0.4, 0.12, 0x4a382b, x + ax * 0.55, top / 2, z + az * 0.55, { rz: ax * 0.085, rx: -az * 0.085 })
    }
    k.box(1.0, 0.1, 1.0, 0x4a382b, x, top * 0.55, z)
    for (let i = 0; i < 6; i++) k.box(0.05, 1.5, 0.4, TIN, x - 0.35, top + 0.2 + Math.cos((i / 6) * Math.PI * 2) * 0.85, z + Math.sin((i / 6) * Math.PI * 2) * 0.85, { rx: (i / 6) * Math.PI * 2 })
    k.box(1.3, 0.5, 0.05, TIN, x + 0.8, top + 0.2, z)
  }
  // Hay by the door, more often than not.
  if (k.chance(0.6)) for (let i = 0; i < 3; i++) k.box(1.2, 0.7, 0.8, 0xc9a24a, -w * 0.3 + (i % 2) * 1.25, 0.35 + Math.floor(i / 2) * 0.7, end + 1.4, { ry: (k.R() - 0.5) * 0.3 })
  return { kind: 'barn', parts: k.parts, halfDepth: w / 2, halfFront: d / 2, height: h + 3.8 }
}

function crib(k: Kit): Building {
  // A corn crib on stone piers, slatted so the air gets through.
  const w = 3, d = k.between(5, 7), h = 3
  for (const x of [-1.1, 1.1]) for (const z of [-d * 0.4, d * 0.4]) k.box(0.5, 1.4, 0.5, STONE, x, 0, z)
  k.box(w, 0.2, d, WOOD, 0, 0.8, 0)
  for (let i = 0; i < 5; i++) k.box(w + 0.04, 0.26, d, i % 2 ? WOOD : 0x9a7a52, 0, 1.15 + i * 0.45, 0)
  k.add('gable', w + 0.6, 1.4, d + 0.6, 0x77716a, 0, h + 0.15, 0)
  return { kind: 'crib', parts: k.parts, halfDepth: w / 2, halfFront: d / 2, height: h + 1.6 }
}

/**
 * One building for the town. Bigger cities get taller blocks and fewer houses.
 * `only` leaves a kind out, so a street has one church and not three.
 */
export function planTownBuilding(seed: number, tier: PopulationTier, without: readonly TownKind[] = []): Building {
  const k = new Kit(rng((seed ^ 0x70a11b) >>> 0))
  const odds: Record<PopulationTier, [TownKind, number][]> = {
    small:  [['store', 4], ['house', 4], ['station', 1], ['church', 1]],
    medium: [['store', 5], ['house', 3], ['station', 1.5], ['church', 1], ['warehouse', 1.5]],
    large:  [['store', 4], ['tenement', 4], ['station', 1], ['church', 1], ['warehouse', 2], ['house', 1]],
    major:  [['store', 3], ['tenement', 7], ['station', 1], ['church', 0.7], ['warehouse', 2]],
  }
  const table = odds[tier].filter(([kind]) => !without.includes(kind))
  let roll = k.R() * table.reduce((n, [, weight]) => n + weight, 0)
  let kind: TownKind = table[0][0]
  for (const [name, weight] of table) { if (roll < weight) { kind = name; break } roll -= weight }
  const extra = tier === 'major' ? 13 : tier === 'large' ? 9 : 5
  switch (kind) {
    case 'tenement': return tenement(k, extra)
    case 'church': return church(k)
    case 'station': return station(k)
    case 'warehouse': return warehouse(k)
    case 'house': return house(k, 'house')
    default: return store(k)
  }
}

/** A farm: a barn, and sometimes a house and a corn crib with it. Listed barn first. */
export function planFarm(seed: number): { building: Building; dx: number; dz: number }[] {
  const R = rng((seed ^ 0xfa2b17) >>> 0)
  const farm = [{ building: barn(new Kit(R)), dx: 0, dz: 0 }]
  if (R() < 0.45) farm.push({ building: house(new Kit(R), 'farmhouse'), dx: -2 - R() * 4, dz: -(15 + R() * 6) })
  if (R() < 0.35) farm.push({ building: crib(new Kit(R)), dx: 6 + R() * 4, dz: 12 + R() * 4 })
  return farm
}
