/**
 * Cars that look built in a barn from whatever was lying about: a door off another car, a fender
 * in primer, a plank for a bumper, a stovepipe for an exhaust, the load roped down.
 *
 * A jalopy is a list of parts worked out from a seed, so the same seed always gives the same car.
 * Looks only: every car is the same size to the simulation whatever is bolted to it, and nothing
 * here sticks out past the footprint the simulation uses. No rendering and no DOM; the renderer
 * turns the parts into a mesh.
 */
import type { FinishName } from './finish'
import { rng } from './road'

export interface Part {
  /** A box, a wheel lying on its axle across the car, or an upright pipe. */
  shape: 'box' | 'wheel' | 'pipe'
  /** Box: width, height, depth. Wheel: w is its thickness and h its radius. Pipe: w is its diameter and h its length. */
  w: number; h: number; d: number
  color: number
  x: number; y: number; z: number
  /** Turn about the upright axis, and lean to one side. */
  ry?: number; rz?: number
  /** Lit: a lamp or a lantern. */
  glow?: boolean
  /** What it is made of, where the colour alone does not say. */
  finish?: FinishName
}

export type JalopyStyle = 'sedan' | 'coupe' | 'pickup' | 'stake'
export interface Jalopy { style: JalopyStyle; parts: Part[]; /** How far the whole body leans, in radians. */ sag: number }

/** The most any part may stick out from the middle of the car, sideways and along it. */
export const JALOPY_FOOTPRINT = { halfWid: 1.12, halfLen: 2.0, height: 3.1 } as const

const DARK = 0x1c1816, BRASS = 0xb08d3c, GLASS = 0x2b2a2c, WOOD = 0x6e4f33, PALE_WOOD = 0x9a7a52
const PRIMER = 0x8a8377, RUST = 0x7a4426, TIN = 0x9a9588, CANVAS = 0xb9a47c, ROPE = 0xc8b68a, OAK = 0x7a5a3a, TYRE = 0x171311
/** Paint a panel might have come in, off some other car. */
const DONOR = [0x52604e, 0x6e3d2f, 0x3f4a5a, 0x7c6b4a, 0x8a7a5c, 0x5a4636, 0x2e2b2b]

/** A car for this seed, mostly painted `paint`. */
export function planJalopy(seed: number, paint: number): Jalopy {
  const R = rng((seed ^ 0x9a10b7) >>> 0)
  const chance = (p: number) => R() < p
  const pick = <T>(list: readonly T[]): T => list[Math.floor(R() * list.length)]
  const parts: Part[] = []
  const box = (w: number, h: number, d: number, color: number, x: number, y: number, z: number, more: Partial<Part> = {}) =>
    parts.push({ shape: 'box', w, h, d, color, x, y, z, ...more })
  /** A panel is usually the car's own paint; otherwise primer, rust, bare tin, or another car's colour. */
  const panel = (own = 0.55) => (chance(own) ? paint : pick([PRIMER, RUST, TIN, pick(DONOR), pick(DONOR)]))

  const style = pick<JalopyStyle>(['sedan', 'sedan', 'coupe', 'pickup', 'pickup', 'stake'])
  const open = style !== 'stake' && chance(0.14)

  box(1.5, 0.22, 3.7, DARK, 0, 0.6, 0)

  // Under the hood, or what is there instead of one.
  if (chance(0.2)) {
    box(0.62, 0.4, 0.85, 0x2a2622, 0, 0.93, -1.15)
    box(0.14, 0.12, 0.7, 0x77716a, -0.2, 1.18, -1.15)
    box(0.14, 0.12, 0.7, 0x77716a, 0.2, 1.18, -1.15)
  } else if (chance(0.4)) {
    // Two halves that never came off the same car.
    box(0.475, 0.55, 1.15, panel(), -0.2375, 1.0, -1.15)
    box(0.475, 0.55, 1.15, panel(), 0.2375, 1.0, -1.15)
  } else box(0.95, 0.55, 1.15, panel(0.7), 0, 1.0, -1.15)
  box(0.95, 0.65, 0.08, chance(0.6) ? BRASS : RUST, 0, 1.02, -1.76)

  // The cab.
  const cab = style === 'sedan' ? { len: 1.7, z: 0.35 } : style === 'coupe' ? { len: 1.15, z: 0.1 } : { len: 1.0, z: -0.05 }
  box(1.5, 0.65, cab.len, paint, 0, 1.03, cab.z)
  for (const side of [-1, 1]) {
    // A door off something else, hung a little proud of the body.
    if (chance(0.45)) box(0.05, 0.56, Math.min(0.75, cab.len - 0.2), panel(0.15), side * 0.765, 1.03, cab.z - cab.len / 2 + 0.5)
  }
  if (open) {
    // No roof at all: a windscreen frame and whoever is driving.
    box(1.4, 0.45, 0.06, GLASS, 0, 1.55, cab.z - cab.len / 2 + 0.05)
    box(0.4, 0.5, 0.3, 0x3a2e26, -0.32, 1.5, cab.z + 0.1)
    box(0.26, 0.26, 0.26, 0xc99b78, -0.32, 1.88, cab.z + 0.1)
    box(0.36, 0.09, 0.36, 0x5a3d25, -0.32, 2.04, cab.z + 0.1)
  } else {
    box(1.4, 0.5, cab.len - 0.1, GLASS, 0, 1.6, cab.z)
    for (const side of [-1, 1]) {
      // A broken window, boarded.
      if (chance(0.16)) box(0.05, 0.42, Math.min(0.6, cab.len - 0.35), PALE_WOOD, side * 0.72, 1.6, cab.z + 0.1)
    }
    const roof = pick(['tin', 'tin', 'canvas', 'planks', 'patched'] as const)
    const top = 1.9, rl = cab.len + 0.1
    if (roof === 'tin') box(1.6, 0.1, rl, DARK, 0, top, cab.z)
    else if (roof === 'canvas') box(1.66, 0.14, rl + 0.1, CANVAS, 0, top + 0.01, cab.z, { rz: (R() - 0.5) * 0.06 })
    else if (roof === 'planks') {
      for (let i = 0; i < 4; i++) box(0.38, 0.08, rl, i % 2 ? WOOD : PALE_WOOD, -0.6 + i * 0.4, top, cab.z + (R() - 0.5) * 0.12)
    } else {
      box(1.6, 0.1, rl, DARK, 0, top, cab.z)
      box(0.7, 0.04, 0.6, pick([TIN, RUST, PRIMER]), (R() - 0.5) * 0.7, top + 0.07, cab.z + (R() - 0.5) * 0.4, { ry: (R() - 0.5) * 0.5 })
    }
    // Something roped to the roof of a car with room for it.
    if (style === 'sedan' && chance(0.3)) {
      box(1.2, 0.26, 1.0, pick([0xd8cdb4, 0x8a7a5c, 0x6e4f33]), 0, top + 0.19, cab.z)
      box(1.26, 0.03, 0.06, ROPE, 0, top + 0.33, cab.z - 0.25)
      box(1.26, 0.03, 0.06, ROPE, 0, top + 0.33, cab.z + 0.25)
    }
  }

  // What is behind the cab.
  const back = cab.z + cab.len / 2
  if (style === 'sedan') box(1.3, 0.45, 0.5, panel(0.7), 0, 0.95, 1.5)
  else if (style === 'coupe') box(1.35, 0.5, 1.85 - back, panel(0.7), 0, 0.97, (back + 1.85) / 2)
  else {
    const len = 1.85 - back - 0.05, mid = back + 0.05 + len / 2
    box(1.6, 0.12, len, WOOD, 0, 0.78, mid)
    const tall = style === 'stake'
    for (const side of [-1, 1]) {
      // A board missing, or one that does not match.
      if (chance(0.12)) continue
      const h = tall ? 0.3 : 0.25 + R() * 0.2
      box(0.08, h, len, chance(0.7) ? WOOD : PALE_WOOD, side * 0.78, 0.84 + h / 2, mid)
      if (tall) {
        for (const at of [-0.4, 0, 0.4]) box(0.08, 0.95, 0.09, WOOD, side * 0.78, 1.3, mid + at * len)
        box(0.07, 0.12, len, chance(0.6) ? WOOD : PALE_WOOD, side * 0.78, 1.62, mid)
      }
    }
    if (chance(0.8)) box(1.6, 0.3, 0.08, WOOD, 0, 0.99, 1.86)
    // The load: whatever it is, it is roped down.
    const loads = 1 + Math.floor(R() * 3)
    for (let i = 0; i < loads; i++) {
      const x = -0.42 + (i % 2) * 0.84 + (R() - 0.5) * 0.1, z = mid - len / 2 + 0.38 + Math.floor(i / 2) * 0.6 + (R() - 0.5) * 0.1
      const what = pick(['barrel', 'crate', 'can', 'sacks'] as const)
      if (what === 'barrel') parts.push({ shape: 'pipe', w: 0.56, h: 0.66, d: 0, color: OAK, x, y: 1.17, z })
      else if (what === 'can') parts.push({ shape: 'pipe', w: 0.34, h: 0.58, d: 0, color: TIN, x, y: 1.13, z })
      else if (what === 'crate') box(0.52, 0.48, 0.52, 0xb0803f, x, 1.08, z, { ry: (R() - 0.5) * 0.5 })
      else box(0.62, 0.3, 0.5, 0xb7a98a, x, 0.99, z, { ry: (R() - 0.5) * 0.6 })
    }
    box(1.66, 0.03, 0.06, ROPE, 0, tall ? 1.7 : 1.36, mid, { rz: (R() - 0.5) * 0.08 })
  }

  // Fenders: some gone, some off another car. Rear ones only where the body leaves room.
  for (const [x, z] of [[-0.86, -1.15], [0.86, -1.15], [-0.86, 1.2], [0.86, 1.2]]) {
    if (chance(0.22)) continue
    box(0.32, 0.08, 1.0, chance(0.6) ? DARK : panel(0.3), x, 0.94, z)
  }

  // One wheel off something smaller, and the whole car leans that way.
  const odd = chance(0.3) ? Math.floor(R() * 4) : -1
  let sag = (R() - 0.5) * 0.02
  ;[[-0.86, -1.15], [0.86, -1.15], [-0.86, 1.2], [0.86, 1.2]].forEach(([x, z], i) => {
    const r = i === odd ? 0.37 : 0.45
    parts.push({ shape: 'wheel', w: i === odd ? 0.18 : 0.24, h: r, d: 0, color: TYRE, x, y: r, z })
    if (i === odd) sag += x > 0 ? -0.035 : 0.035
  })
  if (chance(0.4)) {
    // The spare, on the running board.
    const side = chance(0.5) ? -1 : 1
    parts.push({ shape: 'wheel', w: 0.2, h: 0.42, d: 0, color: TYRE, x: side * 0.95, y: 0.98, z: -0.35 })
  }

  if (chance(0.5)) box(1.75, 0.14, 0.1, chance(0.5) ? WOOD : PALE_WOOD, 0, 0.62, -1.9, { rz: (R() - 0.5) * 0.1 })
  if (chance(0.35)) {
    // A stovepipe where the exhaust used to be.
    const side = chance(0.5) ? -1 : 1
    parts.push({ shape: 'pipe', w: 0.14, h: 1.0, d: 0, color: TIN, x: side * 0.56, y: 1.6, z: -0.62, rz: side * -0.08 })
    box(0.2, 0.06, 0.2, 0x4a4640, side * 0.6, 2.12, -0.62)
  }

  // Lamps: one of them may be long dead. A lantern does for some.
  const dead = chance(0.3) ? (chance(0.5) ? -1 : 1) : 0
  for (const side of [-1, 1]) {
    if (side === dead) box(0.2, 0.2, 0.1, 0x3a352f, side * 0.62, 1.05, -1.72)
    else box(0.2, 0.2, 0.1, 0xffe9a8, side * 0.62, 1.05, -1.72, { glow: true })
  }
  if (chance(0.3)) {
    const side = chance(0.5) ? -1 : 1
    box(0.04, 0.3, 0.04, DARK, side * 0.8, 1.45, cab.z - cab.len / 2)
    box(0.16, 0.2, 0.16, 0xffc35a, side * 0.8, 1.26, cab.z - cab.len / 2, { glow: true })
  }
  const tails = chance(0.5) ? [-0.55, 0.55] : [chance(0.5) ? -0.55 : 0.55]
  for (const x of tails) box(0.16, 0.12, 0.06, 0xc4321f, x, 0.9, 1.9, { glow: true })
  // The plate, hanging by one bolt.
  if (chance(0.6)) box(0.42, 0.2, 0.03, 0xd8cdb4, (R() - 0.5) * 0.5, 0.72, 1.89, { rz: (R() - 0.5) * 0.5 })

  return { style, parts, sag }
}

/**
 * The same sort of additions for the driver's own vehicle. Fixed for each vehicle, so a player's
 * truck is always the same truck. Added on top of the vehicle as it is already drawn.
 */
export function playerExtras(vehicle: string): Part[] {
  const parts: Part[] = []
  const box = (w: number, h: number, d: number, color: number, x: number, y: number, z: number, more: Partial<Part> = {}) =>
    parts.push({ shape: 'box', w, h, d, color, x, y, z, ...more })
  const pipe = (w: number, h: number, color: number, x: number, y: number, z: number, rz = 0) =>
    parts.push({ shape: 'pipe', w, h, d: 0, color, x, y, z, rz })
  if (vehicle === 'roadster') {
    box(0.5, 0.52, 0.9, PRIMER, 0.26, 0.875, -1.3)              // half the hood in primer
    box(0.05, 0.42, 0.7, RUST, -0.75, 0.87, 0.45)               // a door that was never painted
    box(1.7, 0.13, 0.1, PALE_WOOD, 0, 0.5, -2.0, { rz: 0.05 })  // plank bumper
    box(0.34, 0.03, 0.2, TIN, 0.4, 1.12, -0.9, { ry: 0.3 })     // a tin patch riveted on
    pipe(0.12, 0.8, TIN, 0.6, 1.3, -0.3, -0.1)
    parts.push({ shape: 'wheel', w: 0.2, h: 0.4, d: 0, color: TYRE, x: -0.93, y: 0.9, z: 0.1 })
    box(0.16, 0.2, 0.16, 0xffc35a, 0.78, 1.2, -0.1, { glow: true })
  } else if (vehicle === 'truck') {
    box(0.05, 0.6, 0.8, PRIMER, -0.93, 1.25, -1.0)              // driver's door off another truck
    box(0.09, 0.7, 1.1, PALE_WOOD, 0.99, 1.35, 1.9)             // one new board in the side
    box(0.09, 0.3, 1.0, RUST, -0.99, 1.2, 0.2)                  // and a sheet of tin where one rotted
    box(2.1, 0.16, 0.12, WOOD, 0, 0.72, -2.84, { rz: -0.04 })
    pipe(0.16, 1.5, TIN, 0.98, 2.1, -1.55, -0.05)               // stovepipe stack
    box(0.24, 0.07, 0.24, 0x4a4640, 1.02, 2.88, -1.55)
    box(0.9, 0.06, 0.7, TIN, -0.3, 2.39, -1.0, { ry: 0.2 })     // roof patch
    box(2.06, 0.04, 0.07, ROPE, 0, 1.74, 0.4, { rz: 0.03 })
    box(2.06, 0.04, 0.07, ROPE, 0, 1.74, 1.8, { rz: -0.03 })
    box(0.18, 0.22, 0.18, 0xffc35a, -1.0, 1.75, -0.5, { glow: true })
  } else if (vehicle === 'whiskey_runner') {
    box(0.04, 0.3, 0.8, TIN, 1.14, 0.72, 0.1)                   // tin nailed over the sidecar
    box(0.72, 0.03, 0.06, ROPE, 0.78, 0.95, 0.35)
    box(0.5, 0.1, 0.5, PALE_WOOD, 0.78, 0.47, 0.1)              // a plank floor
    pipe(0.09, 0.7, TIN, -0.16, 0.75, 0.75, 0.5)
    box(0.12, 0.16, 0.12, 0xffc35a, 0.5, 1.15, -0.6, { glow: true })
  } else {
    // workhorse, and anything unknown
    box(0.05, 0.56, 0.7, PRIMER, 0.77, 1.03, -0.1)              // a door in primer
    box(0.32, 0.09, 1.0, RUST, -0.86, 0.95, -1.15)              // one rusted fender
    box(0.475, 0.56, 1.0, 0x6e3d2f, -0.24, 1.0, -1.2)           // half a hood off a red car
    box(1.75, 0.14, 0.1, PALE_WOOD, 0, 0.62, -1.9, { rz: 0.06 })
    pipe(0.14, 1.0, TIN, 0.58, 1.6, -0.62, -0.08)
    box(0.2, 0.06, 0.2, 0x4a4640, 0.62, 2.12, -0.62)
    box(0.09, 0.3, 1.4, PALE_WOOD, -0.79, 1.02, 1.15)           // a mismatched bed board
    parts.push({ shape: 'wheel', w: 0.2, h: 0.42, d: 0, color: TYRE, x: 0.95, y: 0.98, z: -0.2 })
    box(0.16, 0.2, 0.16, 0xffc35a, -0.8, 1.3, -0.6, { glow: true })
  }
  return parts
}

/** Where the flashing lamp sits on a police car's roof. */
export const POLICE_LAMP = { x: 0, y: 2.2, z: 0.15 } as const

/**
 * A police car: the one thing on the road that came from a factory and has been kept that way.
 * A black sedan with a long hood, a nickel radiator, white doors with a gold badge, a spotlight on
 * the pillar, a siren on the fender and a spare on the back. Every one is the same, which is what
 * sets them apart from everything else on the road. The nose is at −z.
 */
export function policeCarParts(): Part[] {
  const BLACK = 0x15151a, TRIM = 0x08080a, WHITE = 0xe9e2cf, NICKEL = 0xb9b6ad, GOLD = 0xd0a83a, GLASS = 0x2a3440, TYRE = 0x0c0c0d
  const parts: Part[] = []
  const kept = (color: number): Partial<Part> => (color === BLACK || color === TRIM || color === WHITE ? { finish: 'gloss' } : {})
  const box = (w: number, h: number, d: number, color: number, x: number, y: number, z: number, more: Partial<Part> = {}) => parts.push({ shape: 'box', w, h, d, color, x, y, z, ...kept(color), ...more })
  const both = (w: number, h: number, d: number, color: number, x: number, y: number, z: number, more: Partial<Part> = {}) => { box(w, h, d, color, -x, y, z, more); box(w, h, d, color, x, y, z, more) }
  // Chassis and running boards.
  box(1.46, 0.2, 3.7, TRIM, 0, 0.58, 0)
  both(0.26, 0.06, 1.5, TRIM, 0.9, 0.56, 0.25)
  // Hood: narrower than the body, with a centre hinge and louvres down the sides.
  box(0.98, 0.56, 1.3, BLACK, 0, 1.0, -1.1)
  box(0.05, 0.03, 1.3, NICKEL, 0, 1.29, -1.1)
  for (let i = 0; i < 5; i++) both(0.02, 0.3, 0.05, TRIM, 0.5, 0.98, -1.5 + i * 0.2)
  // Radiator: nickel shell, dark core, a cap on top.
  box(1.02, 0.72, 0.1, NICKEL, 0, 1.04, -1.78)
  box(0.8, 0.52, 0.04, TRIM, 0, 1.02, -1.84)
  parts.push({ shape: 'pipe', w: 0.1, h: 0.12, d: 0, color: NICKEL, x: 0, y: 1.46, z: -1.76 })
  // Cowl and body.
  box(1.3, 0.6, 0.3, BLACK, 0, 1.02, -0.38)
  box(1.5, 0.68, 1.75, BLACK, 0, 1.04, 0.62)
  box(1.36, 0.5, 0.42, BLACK, 0, 0.98, 1.62)
  // White doors, front and back, with a belt line above and a badge on the front one.
  both(0.04, 0.5, 0.74, WHITE, 0.76, 1.02, 0.18)
  both(0.04, 0.5, 0.74, WHITE, 0.76, 1.02, 0.98)
  both(0.05, 0.05, 1.75, TRIM, 0.76, 1.36, 0.62)
  both(0.05, 0.2, 0.2, GOLD, 0.775, 1.06, 0.18, { ry: 0 })
  both(0.055, 0.1, 0.1, BLACK, 0.78, 1.06, 0.18)
  both(0.06, 0.04, 0.12, NICKEL, 0.78, 1.14, 0.48)
  both(0.06, 0.04, 0.12, NICKEL, 0.78, 1.14, 1.28)
  // Cabin: glass with pillars, an upright windscreen with a visor, a roof with a little overhang.
  box(1.4, 0.5, 1.66, GLASS, 0, 1.63, 0.62)
  for (const z of [-0.22, 0.58, 1.46]) both(0.07, 0.52, 0.09, BLACK, 0.71, 1.63, z)
  box(1.42, 0.07, 0.06, BLACK, 0, 1.4, -0.23)
  box(1.5, 0.05, 0.3, TRIM, 0, 1.9, -0.36)
  box(1.58, 0.1, 1.9, TRIM, 0, 1.93, 0.6)
  box(1.3, 0.05, 1.5, BLACK, 0, 2.0, 0.6)
  box(0.5, 0.2, 0.03, GLASS, 0, 1.66, 1.47)
  // Fenders: a crown over each wheel and a skirt running down toward the board.
  for (const z of [-1.15, 1.2]) {
    both(0.36, 0.07, 0.86, BLACK, 0.88, 0.93, z)
    both(0.36, 0.07, 0.34, BLACK, 0.88, 0.84, z - 0.52, { rz: 0 })
    both(0.36, 0.07, 0.3, BLACK, 0.88, 0.8, z + 0.52)
  }
  // Wheels: black tyres, pale wooden spokes behind a nickel hub.
  for (const z of [-1.15, 1.2]) for (const x of [-0.86, 0.86]) {
    parts.push({ shape: 'wheel', w: 0.24, h: 0.45, d: 0, color: TYRE, x, y: 0.45, z })
    parts.push({ shape: 'wheel', w: 0.26, h: 0.27, d: 0, color: 0xa8905f, x, y: 0.45, z })
    parts.push({ shape: 'wheel', w: 0.3, h: 0.09, d: 0, color: NICKEL, x, y: 0.45, z })
  }
  // Spare on the back, bumpers front and rear.
  parts.push({ shape: 'wheel', w: 0.2, h: 0.4, d: 0, color: TYRE, x: 0, y: 1.05, z: 1.9, ry: Math.PI / 2 })
  box(1.56, 0.1, 0.07, NICKEL, 0, 0.62, -1.94)
  box(1.5, 0.1, 0.07, NICKEL, 0, 0.62, 1.93)
  both(0.06, 0.08, 0.18, TRIM, 0.45, 0.62, -1.86)
  // Headlamps in nickel buckets on a bar, and a spotlight on the driver's pillar.
  box(1.3, 0.04, 0.04, NICKEL, 0, 1.02, -1.72)
  both(0.26, 0.26, 0.16, NICKEL, 0.64, 1.06, -1.7)
  both(0.2, 0.2, 0.05, 0xffe9a8, 0.64, 1.06, -1.79, { glow: true })
  box(0.16, 0.16, 0.18, NICKEL, -0.84, 1.5, -0.3)
  box(0.12, 0.12, 0.04, 0xfff3c4, -0.84, 1.5, -0.4, { glow: true })
  // Siren on the right front fender, tail lamps, a plate.
  parts.push({ shape: 'pipe', w: 0.16, h: 0.26, d: 0, color: NICKEL, x: 0.88, y: 1.08, z: -1.2 })
  box(0.2, 0.2, 0.06, NICKEL, 0.88, 1.08, -1.36)
  both(0.14, 0.12, 0.05, 0xc4321f, 0.58, 0.95, 1.85, { glow: true })
  box(0.4, 0.16, 0.03, WHITE, 0, 0.72, 1.97)
  // The stand the roof lamp sits on.
  box(0.2, 0.1, 0.2, NICKEL, POLICE_LAMP.x, 2.07, POLICE_LAMP.z)
  return parts
}
