/**
 * What grows and lies beside the chase road: grass on the verges, hedgerows along the edges of
 * the fields, corn shocks standing in the harvested ones, and stones on the hills.
 *
 * Scenery only. Nothing here can be hit, and the simulation never reads it. Anything that looks
 * solid stands further out than a car can get; only grass grows where a car can drive. The plan
 * has dice of its own, so the trees, poles and everything else on a road are where they were
 * before any of this existed. No rendering and no DOM: the renderer draws each kind as one
 * instanced shape.
 */
import { DIRT, LAT_LIMIT, ROADBLOCK_ROOM, ROAD_HALF, RUN, rng, trackLat, type Course } from './road'

/** One thing on the ground. `tint` picks a colour from the kind's palette. */
export interface CoverItem { s: number; lat: number; scale: number; tall: number; rot: number; tint: number }

export interface GroundCover {
  /** Grass tufts on the verges. The only kind a car can reach. */
  tufts: CoverItem[]
  /** Bushes: hedgerows between fields, and a few on their own. */
  bushes: CoverItem[]
  /** Corn shocks, in rows, in the fields that have been cut. */
  shocks: CoverItem[]
  /** Field stones, more of them towards the hills. */
  rocks: CoverItem[]
}

export const COVER = {
  /** Grass starts this far from the centre line: just off the paving. */
  tuftFrom: ROAD_HALF + 0.7,
  tuftTo: 12,
  tufts: 2600,
  /** Nothing that looks solid stands nearer than this. A car cannot get past LAT_LIMIT. */
  solidFrom: LAT_LIMIT + 2,
  /** Fields are this long along the road, as the land is coloured. */
  fieldLength: 70,
  /** Share of field edges with a hedge along them. */
  hedgeShare: 0.5,
  hedgeTo: 62,
  looseBushes: 160,
  /** Share of the golden fields that have been cut and stood up in shocks. */
  cutShare: 0.5,
  shockRow: 7.5,
  shockGap: 6,
  rocks: 260,
  /** Where the town is, nothing but grass grows this close to the road: the buildings are there. */
  townUntil: 430,
  townClear: 34,
} as const

/** The edges of the strips the land is drawn in, each side of the road. A field is one strip of one length. */
export const FIELD_LATS = [-230, -150, -95, -62, -40, -26, -16, -10, -6.5, 6.5, 10, 16, 26, 40, 62, 95, 150, 230]
/** How many colours a field can be. The first and last are the golden ones. */
export const FIELD_KINDS = 6
const GOLDEN = [0, FIELD_KINDS - 1]

/** Which colour the field at this length of road and strip is. The renderer colours the land with this. */
export function fieldKind(course: Course, s: number, strip: number): number {
  const shift = course.seed === null ? 0 : course.scenerySeed % 97
  return (((Math.floor(s / COVER.fieldLength) * 7 + strip * 13 + shift) % FIELD_KINDS) + FIELD_KINDS) % FIELD_KINDS
}

const FROM = -60, TO = RUN + 400

/** The same course always gives the same ground cover. */
export function planGroundCover(course: Course): GroundCover {
  const R = rng((course.scenerySeed ^ 0x6c0fe2) >>> 0)
  const onTrack = (s: number, lat: number, within: number) => course.tracks.some(t => {
    const c = trackLat(t, s)
    return c !== null && Math.abs(lat - c) < within
  })
  /** True on the side of the road a dirt road is running on: the land there is reshaped round it. */
  const trackSide = (s: number, lat: number) => course.tracks.some(t => t.side === Math.sign(lat) && s > t.from - 10 && s < t.to + 10)
  const inTown = (s: number, lat: number) => s < COVER.townUntil && Math.abs(lat) < COVER.townClear
  const B = course.roadblock
  const item = (s: number, lat: number, scale: number, tall: number, tints: number): CoverItem =>
    ({ s, lat, scale, tall, rot: R() * Math.PI * 2, tint: Math.floor(R() * tints) })

  const tufts: CoverItem[] = []
  for (let i = 0; i < COVER.tufts; i++) {
    const s = FROM + R() * (TO - FROM)
    const side = R() < 0.5 ? -1 : 1
    // Thickest at the edge of the paving, thinning out towards the fields.
    const lat = side * (COVER.tuftFrom + Math.pow(R(), 1.4) * (COVER.tuftTo - COVER.tuftFrom))
    const t = item(s, lat, 0.7 + R() * 0.8, 0.7 + R() * 0.9, 4)
    if (onTrack(s, lat, DIRT.halfWidth + 0.8)) continue
    // The verge at a roadblock has been driven to bare dirt.
    if (B && Math.abs(s - B.s) < ROADBLOCK_ROOM.cleared - 8 && lat * B.open > 0) continue
    tufts.push(t)
  }

  const bushes: CoverItem[] = []
  const solidOk = (s: number, lat: number) =>
    Math.abs(lat) >= COVER.solidFrom && !inTown(s, lat) && !onTrack(s, lat, DIRT.halfWidth + 4)
  // Hedges along the ends of the fields, running away from the road.
  for (let edge = Math.ceil(FROM / COVER.fieldLength) * COVER.fieldLength; edge < TO; edge += COVER.fieldLength) {
    for (const side of [-1, 1]) {
      const grown = R() < COVER.hedgeShare
      const from = COVER.solidFrom + 1 + R() * 6, to = COVER.hedgeTo - R() * 22
      for (let a = from; a < to; a += 1.7 + R() * 1.6) {
        const s = edge + (R() - 0.5) * 1.6, lat = side * a
        const b = item(s, lat, 0.75 + R() * 0.7, 0.7 + R() * 0.5, 4)
        // A gap now and then, where a gate would be.
        const gap = R() < 0.07
        if (!grown || gap || trackSide(s, lat) || !solidOk(s, lat)) continue
        bushes.push(b)
      }
    }
  }
  for (let i = 0; i < COVER.looseBushes; i++) {
    const s = FROM + R() * (TO - FROM)
    const lat = (R() < 0.5 ? -1 : 1) * (COVER.solidFrom + R() * R() * 90)
    const b = item(s, lat, 0.6 + R() * 1.0, 0.6 + R() * 0.6, 4)
    if (solidOk(s, lat)) bushes.push(b)
  }

  const shocks: CoverItem[] = []
  // Strips 16–26, 26–40 and 40–62 m out, each side: near enough to be seen as rows.
  for (let length = Math.floor(FROM / COVER.fieldLength); length * COVER.fieldLength < TO; length++) {
    const s0 = length * COVER.fieldLength
    for (let strip = 0; strip < FIELD_LATS.length - 1; strip++) {
      const a = FIELD_LATS[strip], b = FIELD_LATS[strip + 1]
      const near = Math.min(Math.abs(a), Math.abs(b)), far = Math.max(Math.abs(a), Math.abs(b))
      if (near < 16 || far > 62) continue
      const cut = R() < COVER.cutShare
      const lean = (R() - 0.5) * 0.5
      if (!cut || !GOLDEN.includes(fieldKind(course, s0 + 1, strip))) continue
      const side = Math.sign(a + b)
      for (let row = s0 + 5; row < s0 + COVER.fieldLength - 4; row += COVER.shockRow) {
        for (let across = near + 2.5; across < far - 2; across += COVER.shockGap) {
          const s = row + (across - near) * lean + (R() - 0.5) * 0.9, lat = side * (across + (R() - 0.5) * 0.9)
          const k = item(s, lat, 0.85 + R() * 0.3, 0.85 + R() * 0.35, 2)
          if (trackSide(s, lat) || !solidOk(s, lat)) continue
          shocks.push(k)
        }
      }
    }
  }

  const rocks: CoverItem[] = []
  for (let i = 0; i < COVER.rocks; i++) {
    const s = FROM + R() * (TO - FROM)
    // More of them further out, where the fields give way to hill.
    const lat = (R() < 0.5 ? -1 : 1) * (COVER.solidFrom + Math.sqrt(R()) * 130)
    const k = item(s, lat, 0.5 + R() * R() * 2.2, 0.5 + R() * 0.5, 3)
    if (solidOk(s, lat)) rocks.push(k)
  }

  // Nearest the road first, so drawing fewer drops what is furthest off.
  const byRoad = (a: CoverItem, b: CoverItem) => Math.abs(a.lat) - Math.abs(b.lat)
  return { tufts: tufts.sort(byRoad), bushes: bushes.sort(byRoad), shocks: shocks.sort(byRoad), rocks: rocks.sort(byRoad) }
}
