/**
 * Billboards an admin places beside the road in the driving game.
 *
 * A board is either one to three short painted lines in one of the game's three sign styles, or
 * a sponsor's own artwork filling the whole board. This file holds the rules for what may go up;
 * the routes store it and the chase draws it.
 */

export const BILLBOARD_STYLES = ['temperance', 'law', 'advert'] as const
export type BillboardStyle = typeof BILLBOARD_STYLES[number]

export const BILLBOARD_LIMITS = {
  /** A board has room for three lines. */
  maxLines: 3,
  /** Longer than this and the lettering is squeezed too thin to read from a moving car. */
  maxLineLength: 28,
  maxSponsorLength: 80,
  /** The furthest spot along the road an admin can ask for. Few roads have room for more. */
  maxSlot: 6,
} as const

/**
 * What to ask a sponsor for. A board is twice as wide as it is tall; artwork in any other shape
 * would have to be stretched or cropped, so it is turned away instead.
 */
export const BILLBOARD_ARTWORK = {
  width: 1536,
  height: 768,
  /** The smallest that still looks sharp on the board. */
  minWidth: 768,
  minHeight: 384,
  maxBytes: 2 * 1024 * 1024,
  /** The types accepted, and the file ending each is stored under. */
  types: { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' } as Record<string, string>,
} as const

/** Where artwork lives in the bucket: boards/<uuid>.<png|jpg|webp>. Nothing else is ever read. */
const IMAGE_KEY = /^boards\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$/
export const isBillboardImageKey = (key: unknown): key is string => typeof key === 'string' && IMAGE_KEY.test(key)

/** The address the game fetches a board's artwork from. */
export const billboardImageUrl = (key: string) => `/api/public/billboards/image/${key.slice('boards/'.length)}`

export interface BillboardInput {
  sponsor: string
  style: BillboardStyle
  /** One to three lines, the first painted largest. Empty when the board is artwork. */
  lines: string[]
  /** The sponsor's artwork, when the board is not lettering. */
  imageKey: string | null
  /** The spot along the road: 1 is the first sign out of town. Null means wherever there is room. */
  slot: number | null
  active: boolean
}

export interface BillboardRow {
  id: number
  sponsor: string
  style: string
  line1: string | null
  line2: string | null
  line3: string | null
  image_key: string | null
  slot: number | null
  active: number
  created_at: string
}

/** The lines of a stored board, top to bottom. */
export function billboardLines(row: Pick<BillboardRow, 'line1' | 'line2' | 'line3'>): string[] {
  return [row.line1, row.line2, row.line3].filter((l): l is string => !!l)
}

/** Sign painters work in capitals; runs of spaces are closed up. */
function tidy(text: unknown): string {
  return typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().toUpperCase() : ''
}

/**
 * Checks what an admin submitted and returns it ready to store, or says what is wrong with it.
 * A board with artwork needs no lettering and keeps none. Otherwise blank lines are dropped, so
 * a gap in the middle closes up.
 */
export function validateBillboard(body: unknown): { ok: true; value: BillboardInput } | { ok: false; message: string } {
  const b = (body ?? {}) as Record<string, unknown>
  const sponsor = typeof b.sponsor === 'string' ? b.sponsor.replace(/\s+/g, ' ').trim() : ''
  if (!sponsor) return { ok: false, message: 'Say who the board is for' }
  if (sponsor.length > BILLBOARD_LIMITS.maxSponsorLength) {
    return { ok: false, message: `Sponsor name is over ${BILLBOARD_LIMITS.maxSponsorLength} characters` }
  }
  const active = b.active !== false
  let slot: number | null = null
  if (b.slot !== undefined && b.slot !== null && b.slot !== '') {
    if (typeof b.slot !== 'number' || !Number.isInteger(b.slot) || b.slot < 1 || b.slot > BILLBOARD_LIMITS.maxSlot) {
      return { ok: false, message: `Pick a spot from 1 to ${BILLBOARD_LIMITS.maxSlot}, or leave it to go anywhere` }
    }
    slot = b.slot
  }

  if (b.imageKey !== undefined && b.imageKey !== null && b.imageKey !== '') {
    if (!isBillboardImageKey(b.imageKey)) return { ok: false, message: 'That artwork was not uploaded here' }
    return { ok: true, value: { sponsor, style: 'advert', lines: [], imageKey: b.imageKey, slot, active } }
  }

  const style = b.style
  if (typeof style !== 'string' || !(BILLBOARD_STYLES as readonly string[]).includes(style)) {
    return { ok: false, message: 'Pick a sign style' }
  }
  if (!Array.isArray(b.lines)) return { ok: false, message: 'A board needs lettering or artwork' }
  const lines = b.lines.map(tidy).filter(Boolean)
  if (lines.length === 0) return { ok: false, message: 'A board needs lettering or artwork' }
  if (lines.length > BILLBOARD_LIMITS.maxLines) return { ok: false, message: `A board has room for ${BILLBOARD_LIMITS.maxLines} lines` }
  const long = lines.find(l => l.length > BILLBOARD_LIMITS.maxLineLength)
  if (long) return { ok: false, message: `"${long}" is over ${BILLBOARD_LIMITS.maxLineLength} characters` }
  return { ok: true, value: { sponsor, style: style as BillboardStyle, lines, imageKey: null, slot, active } }
}

/** What the first bytes of each accepted type look like. A file's name and label prove nothing. */
function looksLike(type: string, d: Uint8Array): boolean {
  const at = (i: number, ...bytes: number[]) => bytes.every((v, k) => d[i + k] === v)
  if (type === 'image/png') return at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)
  if (type === 'image/jpeg') return at(0, 0xff, 0xd8, 0xff)
  if (type === 'image/webp') return at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)
  return false
}

/**
 * Checks an uploaded file: a picture of an accepted type, really of that type, and not too big.
 * Returns the file ending to store it under.
 */
export function checkBillboardImage(contentType: string | null | undefined, data: Uint8Array): { ok: true; ext: string } | { ok: false; message: string } {
  const type = (contentType ?? '').split(';')[0].trim().toLowerCase()
  const ext = BILLBOARD_ARTWORK.types[type]
  if (!ext) return { ok: false, message: 'Artwork must be a PNG, JPEG or WebP picture' }
  if (data.length === 0) return { ok: false, message: 'That file is empty' }
  if (data.length > BILLBOARD_ARTWORK.maxBytes) return { ok: false, message: 'Artwork must be under 2 MB' }
  if (!looksLike(type, data)) return { ok: false, message: 'That file is not the kind of picture it says it is' }
  return { ok: true, ext }
}
