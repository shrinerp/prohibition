/**
 * What a surface is made of, for the physically based drawing mode: how rough it is (1 is chalk,
 * 0 is a mirror) and whether it is bare metal.
 *
 * Parts in this game carry only a colour, so the finish is looked up from it: the handful of
 * colours that are always nickel, brass, copper or glass are listed here, and everything else is
 * matte. A part can name its finish outright where the colour is not enough to tell (paint on a
 * police car is glossy; the same black on a tyre is not). Looks only.
 */
export interface Finish { rough: number; metal: number }

export const FINISHES = {
  matte: { rough: 0.92, metal: 0 },
  /** Old paint on a car somebody has kept running. */
  paint: { rough: 0.55, metal: 0 },
  /** Paint that is washed and waxed: the law's. */
  gloss: { rough: 0.3, metal: 0 },
  nickel: { rough: 0.26, metal: 0.6 },
  brass: { rough: 0.36, metal: 0.8 },
  copper: { rough: 0.4, metal: 0.8 },
  tin: { rough: 0.55, metal: 0.6 },
  glass: { rough: 0.08, metal: 0.35 },
} as const satisfies Record<string, Finish>
export type FinishName = keyof typeof FINISHES

/** Colours that are only ever one material. */
const BY_COLOUR = new Map<number, FinishName>([
  [0xb9b6ad, 'nickel'],
  [0xb08d3c, 'brass'], [0xd0a83a, 'brass'],
  [0xb5693a, 'copper'], [0x8a4c2a, 'copper'],
  [0x9a9588, 'tin'],
  [0x2b2a2c, 'glass'], [0x2a3440, 'glass'],
])

export function finishOf(color: number, named?: FinishName): Finish {
  return FINISHES[named ?? BY_COLOUR.get(color) ?? 'matte']
}

/** How each kind of surface detail behaves under light. */
export const DETAIL_PBR = {
  /** `bump`: how deep the relief reads. `rough`: the roughness where there is no per-part finish. `vary`: how much the pattern moves it. */
  asphalt: { bump: 0.6, rough: 0.74, vary: -0.5 },
  ground: { bump: 0.7, rough: 0.95, vary: 0.1 },
  siding: { bump: 1.3, rough: 0.85, vary: 0.25 },
  grime: { bump: 0.35, rough: 0.9, vary: 0.35 },
  foliage: { bump: 0.9, rough: 0.9, vary: 0.2 },
} as const
