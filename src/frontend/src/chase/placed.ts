/**
 * Fetches the billboards an admin has placed. The chase must never wait on this or fail because
 * of it: a slow or broken answer simply means the road shows the game's own boards.
 */
import type { BoardStyle, PlacedBoard } from './roadside'

const STYLES: readonly BoardStyle[] = ['temperance', 'law', 'advert']
/** How long a chase will hold for the answer before starting without it. */
const PATIENCE_MS = 1200
/** How long an answer is reused, so back-to-back chases do not each ask again. */
const FRESH_MS = 5 * 60_000

let cached: { at: number; boards: Promise<PlacedBoard[]> } | null = null

/** Artwork is only ever fetched from this game's own server. */
const ARTWORK = /^\/api\/public\/billboards\/image\/[0-9a-f-]{36}\.(png|jpg|webp)$/

/** Keeps only what is safe to paint, whatever the server sent. */
export function readPlacedBoards(json: unknown): PlacedBoard[] {
  const list = (json as { data?: { billboards?: unknown } } | null)?.data?.billboards
  if (!Array.isArray(list)) return []
  const out: PlacedBoard[] = []
  for (const b of list as { id?: unknown; style?: unknown; lines?: unknown; image?: unknown; slot?: unknown }[]) {
    if (!b || typeof b.id !== 'number') continue
    const lines = Array.isArray(b.lines) ? b.lines.filter((l): l is string => typeof l === 'string' && l.trim() !== '').slice(0, 3) : []
    const image = typeof b.image === 'string' && ARTWORK.test(b.image) ? b.image : undefined
    // A board with neither lettering nor artwork would stand blank.
    if (lines.length === 0 && !image) continue
    const style = STYLES.includes(b.style as BoardStyle) ? (b.style as BoardStyle) : 'advert'
    const board: PlacedBoard = image ? { id: b.id, style, lines, image } : { id: b.id, style, lines }
    if (typeof b.slot === 'number' && Number.isInteger(b.slot) && b.slot >= 1 && b.slot <= 20) board.slot = b.slot
    out.push(board)
  }
  return out
}

export function loadPlacedBoards(): Promise<PlacedBoard[]> {
  if (cached && Date.now() - cached.at < FRESH_MS) return cached.boards
  const asked = fetch('/api/public/billboards')
    .then(r => (r.ok ? r.json() : null))
    .then(readPlacedBoards)
    .catch(() => [] as PlacedBoard[])
  const boards = Promise.race([asked, new Promise<PlacedBoard[]>(done => setTimeout(() => done([]), PATIENCE_MS))])
  cached = { at: Date.now(), boards }
  return boards
}
