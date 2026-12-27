import { CHASE } from './constants'
import { CLASSIC_JUMP_LIP, JUMP, placeJump } from './jump'

/**
 * The road and the scenery beside it. No rendering and no DOM: the simulation
 * and the renderer both read from here so they always agree.
 *
 * Coordinates: `s` is metres travelled from the police stop, `lat` is metres
 * to the right of the centre line.
 *
 * A *course* is one particular road: how it winds and rolls, what stands
 * beside it, where the river is and where the dirt roads leave and rejoin.
 * The classic course is fixed, so it can be learned and tested against. Any
 * other course is made from a seed, and the same seed always makes the same
 * road. One course is in use at a time (`useCourse`); a chase puts its own in
 * use before every step, so two chases can run side by side.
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

export interface Tree { s: number; lat: number; scale: number; tall: number; rot: number; tint: number }
export interface Pole { s: number; lat: number }
export interface Obstacle { s: number; lat: number; r: number; kind: 'tree' | 'pole' }
export interface Scenery { trees: Tree[]; poles: Pole[]; obstacles: Obstacle[] }

/** Two sine waves added together: amplitude, wavelength and phase of each. */
export interface Wave { a1: number; l1: number; p1: number; a2: number; l2: number; p2: number }

/**
 * A dirt-road shortcut. Over its length the highway swings out wide to one side
 * around a sharp bend, while the dirt road carries straight on across the inside
 * and meets the highway again where it comes back.
 */
export interface DirtTrack {
  from: number
  to: number
  /** Which side of the highway the dirt road is on: 1 right, -1 left. The highway bends away to the other side. */
  side: 1 | -1
  /** How far the highway swings out at the middle of the bend, in metres. */
  bulge: number
}

/** A police roadblock across the highway. */
export interface Roadblock {
  s: number
  /** The side whose verge has been left open: 1 right, -1 left. The other is blocked too. */
  open: 1 | -1
}

/** How much road a roadblock needs to itself, so its warning never runs into another's. */
export const ROADBLOCK_ROOM = {
  /** Clear road needed before it: no river and no shortcut fork this close ahead of it. */
  before: 250,
  /** Clear road needed after whatever came before it. */
  after: 60,
  /** No roadblock this close to the town, or to the county line. */
  earliest: 520,
  fromEnd: 170,
  /** Trees and poles are cleared this far either side, so the open verge can be driven. */
  cleared: 62,
} as const

export interface Course {
  /** The seed it was made from; null for the classic course. */
  seed: number | null
  curve: Wave
  hill: Wave
  /** Shifts the rolling of the land either side of the road. */
  landPhase: number
  scenerySeed: number
  /** Where the river is, or null if this road has a bridge that still stands. */
  jumpLip: number | null
  tracks: DirtTrack[]
  /** Where the police can close the road, or null if this road has no room for it. */
  roadblock: Roadblock | null
  scenery: Scenery
}

export const POLE_LAT = 7.6

/** Shape of every dirt road. */
export const DIRT = {
  /** Half the width that counts as being on it. */
  halfWidth: 3.6,
  /** Where its centre sits at the fork: off the edge of the paving, so a car has to be steered onto it. */
  startLat: 6.5,
  /** Where its centre sits where it ends: in the lane, so a car on it is carried back onto the highway. */
  endLat: 2.5,
  /** Over how many metres before its end it swings from beside the highway into the lane. */
  mergeLength: 45,
  /** The hardest the highway may bend where it leaves and rejoins the dirt road: an ordinary bend. */
  forkBend: 0.0068,
  /** Half the length of the highway's sharp corner at the far point of its swing. */
  cornerHalf: 28,
  /** How far out from the track's centre a car can stray before the ditch stops it. */
  latLimit: 9,
  /** How far before the fork the driver is told about it. */
  warnDistance: 220,
  /** Police behind a player on the dirt road turn onto it only within this distance of the fork. */
  copTurnWithin: 70,
} as const

/**
 * How far the highway has swung away from its straight line at `s`, because of this shortcut.
 * It leaves that line gently, so staying on the highway at the fork takes no effort, runs out on a
 * long diagonal, turns back through one sharp corner at the far point, and returns the same way.
 */
export function bulgeOf(t: DirtTrack, s: number): number {
  if (s <= t.from || s >= t.to) return 0
  const half = (t.to - t.from) / 2, b = DIRT.cornerHalf, a = half - b
  const m = (2 * t.bulge) / half          // steepest the diagonal gets
  const d = Math.min(s - t.from, t.to - s)
  const out = d <= a ? (m / a) * d * d / 2 : m * a / 2 + m * (d - a) - (m / b) * (d - a) * (d - a) / 2
  return -t.side * out
}

/**
 * Centre of a dirt track at `s`, measured from the highway's centre line like everything else, or
 * null outside its length. The track itself runs straight; the number grows because the highway
 * bends away from it.
 */
export function trackLat(t: DirtTrack, s: number): number | null {
  if (s < t.from || s > t.to) return null
  const merge = smooth((s - (t.to - DIRT.mergeLength)) / DIRT.mergeLength)
  return t.side * (DIRT.startLat + (DIRT.endLat - DIRT.startLat) * merge) - bulgeOf(t, s)
}

/** True where a car at `lat` is on this dirt road and off the highway's paving. */
export function onDirtRoad(t: DirtTrack, s: number, lat: number): boolean {
  const c = trackLat(t, s)
  return c !== null && Math.abs(lat) > ROAD_HALF + 0.4 && Math.abs(lat - c) <= DIRT.halfWidth
}

/** True over a dirt road's last stretch, where it runs back into the highway and can no longer be joined. */
export const merging = (t: DirtTrack, s: number) => s > t.to - DIRT.mergeLength

/** How fast a track's centre moves sideways, relative to the highway, per metre travelled. */
export const trackSlope = (t: DirtTrack, s: number) =>
  ((trackLat(t, Math.min(t.to, s + 1)) as number) - (trackLat(t, Math.max(t.from, s - 1)) as number)) / 2

/** How sharply the highway's swing round a shortcut bends at `s`: the part of the road's bend a dirt road does not share. */
export const bulgeBend = (t: DirtTrack, s: number) => (bulgeOf(t, s + 2) - 2 * bulgeOf(t, s) + bulgeOf(t, s - 2)) / 4

/** The dirt track whose length covers `s`, if there is one. */
export function trackAt(s: number): DirtTrack | null {
  for (const t of active.tracks) if (s >= t.from && s <= t.to) return t
  return null
}

/**
 * How much of a car's speed carries it along the highway at `s`. 1 everywhere except round a
 * shortcut's bend, where the highway is the long way: a car on it covers less ground towards the
 * county line than one going straight across.
 */
export function roadPace(s: number): number {
  const t = trackAt(s)
  if (!t) return 1
  const road = dcx(s)
  const straight = road - (bulgeOf(t, s + 0.5) - bulgeOf(t, s - 0.5))
  return Math.min(1, Math.sqrt(1 + straight * straight) / Math.sqrt(1 + road * road))
}

function buildScenery(seed: number, tracks: DirtTrack[], block: Roadblock | null): Scenery {
  const R = rng(seed)
  const trees: Tree[] = []
  const poles: Pole[] = []
  const obstacles: Obstacle[] = []
  const nearBlock = (s: number) => block !== null && Math.abs(s - block.s) < ROADBLOCK_ROOM.cleared
  const nearTrack = (s: number, lat: number, within: number) => tracks.some(t => {
    const c = trackLat(t, s)
    return c !== null && Math.abs(lat - c) < within
  })
  for (let i = 0; i < 320; i++) {
    const s = -60 + R() * (RUN + 400)
    const side = R() < 0.5 ? -1 : 1
    let lat = side * (9 + R() * R() * 115)
    // Keep the town end clear so buildings have room.
    if (s < 430 && Math.abs(lat) < 30) lat = side * (30 + R() * 60)
    const scale = 0.8 + R() * 0.9
    const tree = { s, lat, scale, tall: 0.85 + R() * 0.4, rot: R() * Math.PI * 2, tint: Math.floor(R() * 5) }
    // Nothing grows in the wheel ruts.
    if (nearTrack(s, lat, DIRT.halfWidth + 1.6)) continue
    // The verges at a roadblock are kept clear.
    if (nearBlock(s) && Math.abs(lat) < 14) continue
    trees.push(tree)
    // A tree can be hit if it is beside the road or beside a dirt track.
    if (Math.abs(lat) < LAT_LIMIT + 0.5 || nearTrack(s, lat, DIRT.halfWidth + 5)) obstacles.push({ s, lat, r: 0.6, kind: 'tree' })
  }
  for (let s = 24; s < RUN + 380; s += 48) {
    // No pole stands where a track crosses the line of them.
    if (tracks.some(t => t.side === 1 && s > t.from - 4 && s < t.to + 4 && Math.abs((trackLat(t, clamp(s, t.from, t.to)) as number) - POLE_LAT) < DIRT.halfWidth + 1.5)) continue
    if (nearBlock(s)) continue
    poles.push({ s, lat: POLE_LAT })
    obstacles.push({ s, lat: POLE_LAT, r: 0.35, kind: 'pole' })
  }
  return { trees, poles, obstacles }
}

/** Far enough past the classic river that the two warnings never overlap. */
const CLASSIC_ROADBLOCK: Roadblock = { s: 890, open: -1 }

/** The fixed course: the road every chase in a match is driven on. */
export const CLASSIC: Course = {
  seed: null,
  curve: { a1: 16, l1: 95, p1: 0, a2: 8, l2: 43, p2: 1.3 },
  hill: { a1: 3.2, l1: 140, p1: 0, a2: 1.4, l2: 57, p2: 0.6 },
  landPhase: 0,
  scenerySeed: 1921,
  jumpLip: CLASSIC_JUMP_LIP,
  tracks: [],
  roadblock: CLASSIC_ROADBLOCK,
  scenery: buildScenery(1921, [], CLASSIC_ROADBLOCK),
}

const wave = (w: Wave, s: number) => w.a1 * Math.sin(s / w.l1 + w.p1) + w.a2 * Math.sin(s / w.l2 + w.p2)

/** The sharpest bend a generated road may have; the classic road's sharpest is about 0.006. */
const MAX_BEND = 0.007

/** A river lip has to fall on the road's 4 m paving joints, so the gap is cut cleanly. */
const onJoint = (s: number) => 2 + 4 * Math.round((s - 2) / 4)

/**
 * Make a course from a seed. Every course has at least one thing on it besides
 * the road: a river to jump, a dirt road, or both, laid out so they never overlap.
 */
export function makeCourse(seed: number): Course {
  const R = rng((seed ^ 0x9e3779b9) >>> 0)
  const TAU = Math.PI * 2
  const curve: Wave = { a1: 12 + R() * 7, l1: 85 + R() * 30, p1: R() * TAU, a2: 5 + R() * 4, l2: 44 + R() * 12, p2: R() * TAU }
  const hill: Wave = { a1: 2.2 + R() * 2, l1: 120 + R() * 45, p1: R() * TAU, a2: 0.8 + R() * 1.2, l2: 50 + R() * 16, p2: R() * TAU }
  const landPhase = R() * 400
  const scenerySeed = Math.floor(R() * 0x7fffffff) || 1
  const side = (): 1 | -1 => (R() < 0.5 ? -1 : 1)
  const track = (from: number, length: number): DirtTrack => {
    const len = Math.round(length)
    // As steep a diagonal as the length allows while the highway still leaves the fork gently.
    const steepest = Math.min(0.74 + R() * 0.08, DIRT.forkBend * (len / 2 - DIRT.cornerHalf))
    return { from: Math.round(from), to: Math.round(from) + len, side: side(), bulge: (steepest * len) / 4 }
  }

  // Ease the bends until none is much sharper than the classic road's worst.
  const shape = (c: Wave) => (q: number) => smooth(q / 120) * wave(c, q)
  const sharpest = (c: Wave) => {
    const f = shape(c)
    let m = 0
    for (let q = 0; q < RUN; q += 2) m = Math.max(m, Math.abs(f(q + 2) - 2 * f(q) + f(q - 2)) / 4)
    return m
  }
  const worst = sharpest(curve)
  if (worst > MAX_BEND) { curve.a1 *= MAX_BEND / worst; curve.a2 *= MAX_BEND / worst }

  let jumpLip: number | null = null
  const tracks: DirtTrack[] = []
  const layout = R()
  if (layout < 0.25) {
    // A shortcut, then the river.
    tracks.push(track(300 + R() * 30, 288 + R() * 30))
    jumpLip = onJoint(740 + R() * 70)
  } else if (layout < 0.5) {
    // The river, then a shortcut.
    jumpLip = onJoint(400 + R() * 50)
    tracks.push(track(jumpLip + 110 + R() * 30, 288 + R() * 40))
  } else if (layout < 0.7) {
    jumpLip = onJoint(450 + R() * 330)
  } else if (layout < 0.85) {
    tracks.push(track(320 + R() * 300, 288 + R() * 52))
  } else {
    tracks.push(track(290 + R() * 15, 286 + R() * 14))
    tracks.push(track(655 + R() * 20, 290 + R() * 20))
  }
  const roadblock = placeRoadblock(seed, jumpLip, tracks)
  return { seed, curve, hill, landPhase, scenerySeed, jumpLip, tracks, roadblock, scenery: buildScenery(scenerySeed, tracks, roadblock) }
}

/**
 * Where a roadblock can stand on a generated road: clear of the river and of every shortcut, with
 * room for its warning. Many roads are too crowded to have one. It has dice of its own, so the
 * rest of the road is the same as it was before roadblocks existed.
 */
function placeRoadblock(seed: number, jumpLip: number | null, tracks: DirtTrack[]): Roadblock | null {
  const R = rng((seed ^ 0x51ed270b) >>> 0)
  const taken: [number, number][] = tracks.map(t => [t.from - ROADBLOCK_ROOM.before, t.to + ROADBLOCK_ROOM.after])
  if (jumpLip !== null) taken.push([jumpLip - ROADBLOCK_ROOM.before, jumpLip + JUMP.gap + JUMP.rampLength + ROADBLOCK_ROOM.after])
  taken.sort((a, b) => a[0] - b[0])
  const free: [number, number][] = []
  let from: number = ROADBLOCK_ROOM.earliest
  const end = RUN - ROADBLOCK_ROOM.fromEnd
  for (const [a, b] of taken) {
    if (a > from) free.push([from, Math.min(a, end)])
    from = Math.max(from, b)
  }
  if (from < end) free.push([from, end])
  const room = free.filter(([a, b]) => b - a >= 1)
  const total = room.reduce((n, [a, b]) => n + (b - a), 0)
  const open: 1 | -1 = R() < 0.5 ? -1 : 1
  if (total <= 0) return null
  let pick = R() * total
  for (const [a, b] of room) {
    if (pick <= b - a) return { s: Math.round(a + pick), open }
    pick -= b - a
  }
  return null
}

const made = new Map<number, Course>()
/** The course for a seed, or the classic one when no seed is given. Courses are kept, so asking twice is cheap. */
export function courseFor(seed: number | null | undefined): Course {
  if (seed === null || seed === undefined) return CLASSIC
  let c = made.get(seed)
  if (!c) {
    if (made.size > 12) made.clear()
    c = makeCourse(seed)
    made.set(seed, c)
  }
  return c
}

let active: Course = CLASSIC
/** Trees and telegraph poles of the course in use. */
export let SCENERY: Scenery = CLASSIC.scenery

/** Put a course in use: every function below, and the river, now describe that road. */
export function useCourse(course: Course): void {
  if (course === active) return
  active = course
  SCENERY = course.scenery
  placeJump(course.jumpLip ?? CLASSIC_JUMP_LIP)
}
export const currentCourse = (): Course => active

/** Sideways position of the centre line. Straight at the stop, winding after it, and swinging wide round each shortcut. */
export function cx(s: number): number {
  let x = smooth(s / 120) * wave(active.curve, s)
  for (const t of active.tracks) x += bulgeOf(t, s)
  return x
}
/** Height of the road surface. */
export const hy = (s: number) => wave(active.hill, s)
export const dcx = (s: number) => (cx(s + 1) - cx(s - 1)) / 2
export const dhy = (s: number) => (hy(s + 1) - hy(s - 1)) / 2
export const ddcx = (s: number) => (cx(s + 2) - 2 * cx(s) + cx(s - 2)) / 4

/** Height of the land at any point; equal to the road height near the road, and levelled where a dirt road runs. */
export function ground(s: number, lat: number): number {
  const a = Math.abs(lat)
  const t = smooth((a - 7) / 30)
  const q = s + active.landPhase
  const n = Math.sin(q * 0.021 + lat * 0.05) * 3 + Math.sin(q * 0.047 - lat * 0.031 + 2) * 2 + Math.sin(lat * 0.09 + q * 0.013) * 2.5
  const far = smooth((a - 60) / 90) * 16 * (0.65 + 0.35 * Math.sin(q * 0.011 + (lat > 0 ? 1 : 4)))
  const natural = hy(s) + t * n * 0.6 + far
  const track = active.tracks.length ? trackAt(s) : null
  if (!track) return natural
  // A dirt road has a bed cut for it: nearly level across, with ruts and humps along it.
  const off = Math.abs(lat - (trackLat(track, s) as number))
  const w = 1 - smooth((off - 5) / 16)
  if (w <= 0) return natural
  const ends = Math.min(smooth((s - track.from) / 40), smooth((track.to - s) / 40))
  const bed = hy(s) + 0.35 * Math.sin(s / 7.5) * ends
  return natural + (bed - natural) * w
}
