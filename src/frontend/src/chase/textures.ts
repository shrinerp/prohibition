/**
 * Surface detail for the chase: grit in the road, mottle in the fields, boards and courses on
 * walls, grime on the cars, clumps in the foliage.
 *
 * Every texture is worked out here, pixel by pixel, from a seed: nothing is downloaded. Each is a
 * grey pattern centred on mid-grey that the renderer multiplies over the colours already there, so
 * a surface keeps its colour and gains its grain. They tile without a seam. No DOM and no three.js
 * in this file; the renderer wraps the pixels in a texture.
 */
import { rng } from './road'

export type DetailKind = 'asphalt' | 'ground' | 'siding' | 'grime' | 'foliage'

/** How many metres one repeat of each pattern covers. */
export const DETAIL_METRES: Record<DetailKind, number> = { asphalt: 5, ground: 11, siding: 2.4, grime: 1.7, foliage: 2.2 }
export const DETAIL_SIZE = 256
/** Boards (or courses of brick) in one repeat of the siding. */
export const SIDING_BOARDS = 8

/** Smooth noise that repeats every `px` by `py` cells, from a table of random values. */
function tiling(seed: number, px: number, py: number): (x: number, y: number) => number {
  const R = rng(seed)
  const table = new Float32Array(px * py)
  for (let i = 0; i < table.length; i++) table[i] = R()
  const at = (ix: number, iy: number) => table[(((iy % py) + py) % py) * px + (((ix % px) + px) % px)]
  const ease = (t: number) => t * t * (3 - 2 * t)
  return (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y), tx = ease(x - ix), ty = ease(y - iy)
    const a = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * tx
    const b = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * tx
    return a + (b - a) * ty
  }
}

/**
 * The pattern for one kind of surface: `size` × `size` grey levels from 0 to 1, row by row from the
 * bottom. 0.5 leaves a colour as it is; lower darkens it and higher lightens it.
 */
export function detailLevels(kind: DetailKind, size = DETAIL_SIZE): Float32Array {
  const out = new Float32Array(size * size)
  const seed = { asphalt: 11, ground: 23, siding: 37, grime: 41, foliage: 53 }[kind]
  const speck = rng(seed * 7919)
  const n = (cells: number, salt: number, cellsY = cells) => {
    const f = tiling(seed * 131 + salt, cells, cellsY)
    return (x: number, y: number) => f((x / size) * cells, (y / size) * cellsY)
  }
  const broad = n(4, 1), mid = n(12, 2), fine = n(40, 3), vein = n(6, 4), vein2 = n(7, 5)
  const along = n(5, 6, 72), down = n(64, 7, 3)
  const boardTone = rng(seed * 17)
  const tones = Array.from({ length: SIDING_BOARDS }, () => boardTone())
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const grain = speck() - 0.5
      let v = 0.5
      if (kind === 'asphalt') {
        v += grain * 0.2 + (mid(x, y) - 0.5) * 0.16 + (broad(x, y) - 0.5) * 0.14
        // Cracks: thin dark lines where two slow patterns cross their middles.
        const c = Math.min(Math.abs(vein(x, y) - 0.5), Math.abs(vein2(x, y) - 0.5))
        if (c < 0.012) v -= 0.24 * (1 - c / 0.012)
      } else if (kind === 'ground') {
        v += (broad(x, y) - 0.5) * 0.3 + (mid(x, y) - 0.5) * 0.22 + (fine(x, y) - 0.5) * 0.14 + grain * 0.08
      } else if (kind === 'siding') {
        const b = (y / size) * SIDING_BOARDS, board = Math.floor(b), within = b - board
        v += (tones[board] - 0.5) * 0.16 + (along(x, y) - 0.5) * 0.14 + grain * 0.05
        // The shadow under each board's lower edge.
        if (within < 0.09) v -= 0.2 * (1 - within / 0.09)
      } else if (kind === 'grime') {
        v += (down(x, y) - 0.5) * 0.2 + (mid(x, y) - 0.5) * 0.12 + grain * 0.07
      } else {
        v += (mid(x, y) - 0.5) * 0.34 + (fine(x, y) - 0.5) * 0.2 + grain * 0.1
      }
      out[y * size + x] = Math.max(0, Math.min(1, v))
    }
  }
  return out
}

/**
 * The pattern as bytes a texture can be made from, four per pixel. Blue is the grey level. Red and
 * green are which way the surface leans at that point, worked out from the grey as if it were a
 * height: 128 is flat, and the pair is the surface normal's sideways parts. The relief is taken
 * from a slightly smoothed copy, or every speck would glitter.
 */
export function detailPixels(kind: DetailKind, size = DETAIL_SIZE): Uint8Array<ArrayBuffer> {
  const levels = detailLevels(kind, size)
  const at = (x: number, y: number) => levels[(((y % size) + size) % size) * size + (((x % size) + size) % size)]
  const smooth = new Float32Array(size * size)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let n = 0
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) n += at(x + dx, y + dy)
    smooth[y * size + x] = n / 9
  }
  const h = (x: number, y: number) => smooth[(((y % size) + size) % size) * size + (((x % size) + size) % size)]
  const px = new Uint8Array(new ArrayBuffer(size * size * 4))
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round(128 + v * 127)))
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4
    // Downhill is the way the normal leans.
    px[i] = byte((h(x - 1, y) - h(x + 1, y)) * 4)
    px[i + 1] = byte((h(x, y - 1) - h(x, y + 1)) * 4)
    px[i + 2] = Math.round(levels[y * size + x] * 255)
    px[i + 3] = 255
  }
  return px
}
