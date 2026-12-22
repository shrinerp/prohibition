/**
 * What stands beside the road to say what year it is: temperance billboards, notices from the
 * law, advertisements for the things still legal to sell, and the stills the trade runs on.
 *
 * All of it is for looking at. Everything is placed beyond the ditch, where no car can reach, so
 * nothing here changes the simulation. This file only decides what goes where; render.ts draws it.
 */
import { JUMP } from './jump'
import { LAT_LIMIT, RUN, rng, type Course } from './road'

/** How a board is painted. */
export type BoardStyle = 'temperance' | 'advert' | 'law'

export interface Billboard {
  s: number
  /** Which side of the road: 1 right, -1 left. */
  side: 1 | -1
  lat: number
  style: BoardStyle
  /** One to three short lines; the first is painted largest. */
  lines: readonly string[]
  /** Set on a board an admin placed: its id in the admin panel. The game's own boards have none. */
  placedId?: number
  /** A sponsor's own artwork, which fills the board in place of the lettering. */
  image?: string
}

/** A board an admin has placed, as the server hands it to the game. */
export interface PlacedBoard {
  id: number
  style: BoardStyle
  lines: readonly string[]
  image?: string
  /** The spot the admin chose: 1 is the first sign out of town. None means wherever there is room. */
  slot?: number
}

export interface Still {
  s: number
  lat: number
  /** Turned towards or away from the road, in radians. */
  turn: number
  /** A working still has a fire under it; a raided one has been taken apart with axes and posted. */
  raided: boolean
}

export interface Roadside { billboards: Billboard[]; stills: Still[] }

/** Every board there is. A chase shows a handful, never the same one twice. */
export const BOARDS: readonly { style: BoardStyle; lines: readonly string[] }[] = [
  { style: 'temperance', lines: ['LIPS THAT TOUCH LIQUOR', 'SHALL NEVER TOUCH OURS'] },
  { style: 'temperance', lines: ['VOTE DRY', 'FOR HOME AND CHILDREN'] },
  { style: 'temperance', lines: ['THE SALOON MUST GO'] },
  { style: 'temperance', lines: ['THIS COUNTY IS DRY', 'AND MEANS TO STAY SO'] },
  { style: 'temperance', lines: ['REVIVAL TONIGHT', 'DRINKERS ESPECIALLY WELCOME'] },
  { style: 'temperance', lines: ['WOOD ALCOHOL BLINDS', 'DO YOU KNOW YOUR BOOTLEGGER?'] },
  { style: 'law', lines: ['$500 REWARD', 'FOR WORD OF ANY STILL', 'SEE THE SHERIFF'] },
  { style: 'law', lines: ['PADLOCKED', 'BY ORDER OF THE U.S. COURT'] },
  { style: 'law', lines: ['NOTICE', 'VEHICLES CARRYING LIQUOR', 'WILL BE SEIZED AND SOLD'] },
  { style: 'law', lines: ['FEDERAL AGENTS', 'WORK THIS ROAD'] },
  { style: 'advert', lines: ['NEAR BEER 5¢', 'LEGAL — AND TASTES IT'] },
  { style: 'advert', lines: ['MEDICINAL WHISKEY', 'BY PRESCRIPTION ONLY', 'ASK YOUR DRUGGIST'] },
  { style: 'advert', lines: ['GRAPE BRICKS', 'DO NOT ADD WATER AND WAIT', 'IT WOULD TURN TO WINE'] },
  { style: 'advert', lines: ['HAIR TONIC', '40% ALCOHOL', 'FOR THE SCALP ONLY'] },
  { style: 'advert', lines: ['COPPER TUBING', 'SUGAR BY THE TON', 'NO QUESTIONS'] },
  { style: 'advert', lines: ['MALT SYRUP', 'FOR BAKING, NATURALLY'] },
]

export const ROADSIDE = {
  /** Nothing stands before this: the police stop and the town are there. */
  from: 340,
  /** Nothing stands after this: the county line sign is there. */
  to: RUN - 70,
  /** Roughly how far apart the billboards are. */
  boardEvery: 150,
  /** How far from the centre line a billboard's middle is. Its near edge stays past the ditch. */
  boardLat: 17.6,
  boardHalfWidth: 4.7,
  /** Stills are set further back, where the trees are. */
  stillLatMin: 17,
  stillLatMax: 23,
  stills: 3,
  /** Share of stills the law has already found. */
  raidedShare: 0.35,
} as const

/**
 * Stretches of verge to keep clear. Round a shortcut the inside of the bend is taken up by the
 * dirt road, so only the outside is free; the fork's own signs and the river with its ramps and
 * warnings keep both sides clear.
 */
function keepClear(course: Course, jump: boolean): { from: number; to: number; side: 1 | -1 | 0 }[] {
  const spans: { from: number; to: number; side: 1 | -1 | 0 }[] = []
  for (const t of course.tracks) {
    spans.push({ from: t.from - 110, to: t.to + 30, side: t.side })
    spans.push({ from: t.from - 110, to: t.from + 10, side: 0 })
  }
  const lip = course.jumpLip ?? (jump ? JUMP.lip : null)
  if (jump && lip !== null) spans.push({ from: lip - 210, to: lip + JUMP.gap + JUMP.rampLength + 40, side: 0 })
  return spans
}

/**
 * What stands beside this road. The same course and seed always give the same roadside. `seed`
 * is the chase's own seed, so the fixed road used in matches still shows different boards.
 *
 * Boards an admin has placed go up first and the game's own fill whatever spots are left. A
 * board given a spot stands there: spot 1 is the first sign out of town, 2 the next, and so on.
 * Two boards given the same spot take turns at it, and a board given a spot further along than
 * this road has room for is not left out: both go wherever there is room, along with the boards
 * given no spot, in an order that changes from chase to chase. A road has only so many spots, so
 * when more have been placed than fit, each chase shows a different few. Placing boards never
 * moves a spot.
 */
export function planRoadside(course: Course, seed: number, jump: boolean, placed: readonly PlacedBoard[] = []): Roadside {
  const R = rng(((course.seed ?? 1920) * 2654435761 + seed * 40503 + 0x0b0071e) >>> 0)
  const clear = keepClear(course, jump)
  const free = (s: number, side: 1 | -1, margin: number) =>
    !clear.some(c => (c.side === 0 || c.side === side) && s > c.from - margin && s < c.to + margin)

  const deck = BOARDS.map((_, i) => i)
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]] }

  // Its own dice, so that placing boards leaves every position where it was.
  const P = rng(((course.seed ?? 1920) * 40503 + seed * 2654435761 + 0x5b0a2d5) >>> 0)
  const first = placed.slice()
  for (let i = first.length - 1; i > 0; i--) { const j = Math.floor(P() * (i + 1)); [first[i], first[j]] = [first[j], first[i]] }

  const spots: { s: number; side: 1 | -1 }[] = []
  let side: 1 | -1 = R() < 0.5 ? 1 : -1
  for (let at = ROADSIDE.from + R() * 60; at < ROADSIDE.to; at += ROADSIDE.boardEvery * (0.8 + R() * 0.4)) {
    // A spot that has to be kept clear moves the board on to the next free one.
    while (at < ROADSIDE.to && !free(at, 1, 0) && !free(at, -1, 0)) at += 15
    if (at >= ROADSIDE.to) break
    const s = Math.round(at)
    if (!free(s, side, 0)) side = side === 1 ? -1 : 1
    spots.push({ s, side })
    side = side === 1 ? -1 : 1
  }

  // Who stands where. `first` is in this chase's order, so a contested spot changes hands.
  const standing: (PlacedBoard | null)[] = spots.map(() => null)
  const anywhere: PlacedBoard[] = []
  for (const p of first) {
    const want = p.slot !== undefined && p.slot >= 1 && p.slot <= spots.length ? p.slot - 1 : -1
    if (want >= 0 && !standing[want]) standing[want] = p
    else anywhere.push(p)
  }
  let own = 0
  const billboards: Billboard[] = spots.map(({ s, side }, i) => {
    const p = standing[i] ?? anywhere.shift()
    if (p) return { s, side, lat: side * ROADSIDE.boardLat, style: p.style, lines: p.lines, placedId: p.id, ...(p.image ? { image: p.image } : {}) }
    const board = BOARDS[deck[own++ % deck.length]]
    return { s, side, lat: side * ROADSIDE.boardLat, style: board.style, lines: board.lines }
  })

  const stills: Still[] = []
  for (let tries = 0; tries < 40 && stills.length < ROADSIDE.stills; tries++) {
    const s = Math.round(ROADSIDE.from + 40 + R() * (ROADSIDE.to - ROADSIDE.from - 40))
    const stillSide = R() < 0.5 ? 1 : -1
    const lat = stillSide * (ROADSIDE.stillLatMin + R() * (ROADSIDE.stillLatMax - ROADSIDE.stillLatMin))
    const turn = (R() - 0.5) * 1.2, raided = R() < ROADSIDE.raidedShare
    if (!free(s, stillSide, 10)) continue
    // Not behind a billboard, and not on top of another still.
    if (billboards.some(b => b.side === stillSide && Math.abs(b.s - s) < 30)) continue
    if (stills.some(o => Math.abs(o.s - s) < 90)) continue
    stills.push({ s, lat, turn, raided })
  }
  stills.sort((a, b) => a.s - b.s)
  return { billboards, stills }
}

/** The nearest any of it comes to the road. Past the ditch, so no car can touch it. */
export const ROADSIDE_NEAREST = Math.min(ROADSIDE.boardLat - ROADSIDE.boardHalfWidth, ROADSIDE.stillLatMin - 4)
export const ROADSIDE_DITCH = LAT_LIMIT
