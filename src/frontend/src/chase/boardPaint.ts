/**
 * How a billboard is painted. Kept apart from the renderer so the admin panel can show a board
 * exactly as it will stand beside the road without loading the 3D engine.
 */
import type { BoardStyle } from './roadside'

export const BOARD_PIXELS = { width: 768, height: 384 } as const

const PAINT: Record<BoardStyle, { board: string; ink: string; rule: string }> = {
  temperance: { board: '#efe6cf', ink: '#1b1411', rule: '#1b1411' },
  law: { board: '#d8c79a', ink: '#2a1a12', rule: '#7a1f17' },
  advert: { board: '#7a1f17', ink: '#f3e3b5', rule: '#f3e3b5' },
}

/** Paints a board onto a canvas. `wear` only moves the weathering about, so boards differ. */
export function paintBoard(cv: HTMLCanvasElement, style: BoardStyle, lines: readonly string[], wear = 0): void {
  const { width: W, height: H } = BOARD_PIXELS
  cv.width = W; cv.height = H
  const g = cv.getContext('2d')
  if (!g) return
  const paint = PAINT[style] ?? PAINT.advert
  g.fillStyle = paint.board; g.fillRect(0, 0, W, H)
  // Weathering: a few faint streaks, so it does not look freshly printed.
  g.globalAlpha = 0.07; g.fillStyle = '#000'
  for (let i = 0; i < 9; i++) g.fillRect((i * 97 + wear * 13) % W, 0, 5 + (i % 3) * 4, H)
  g.globalAlpha = 1
  g.strokeStyle = paint.rule; g.lineWidth = 12; g.strokeRect(14, 14, W - 28, H - 28)
  g.fillStyle = paint.ink; g.textAlign = 'center'; g.textBaseline = 'middle'
  const shown = lines.slice(0, 3)
  const n = shown.length
  const sizes = n === 1 ? [112] : n === 2 ? [96, 60] : [92, 54, 54]
  const ys = n === 1 ? [192] : n === 2 ? [150, 262] : [112, 210, 290]
  shown.forEach((line, i) => {
    g.font = `bold ${sizes[i]}px Georgia, "Times New Roman", serif`
    g.fillText(line, W / 2, ys[i], 690)
  })
}
