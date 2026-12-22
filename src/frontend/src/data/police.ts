/**
 * Frontend copy of the Submit rules in src/game/police.ts (resolveSubmit), so
 * the police stop dialog can say what a search will cost before the player
 * chooses. Shared code is duplicated by design; tests/policeDialog.test.ts
 * fails if this drifts from the backend.
 */

export interface SubmitPreview {
  /** Units the police will take. */
  alcoholSeized: number
  /** Cash the police will take. */
  cashSeized: number
  /** Change in heat; negative lowers it. */
  heatDelta: number
}

export const SUBMIT_LOW_HEAT_BELOW = 30
export const SUBMIT_HIGH_HEAT_FROM = 50

export function previewSubmit(heat: number, alcoholUnits: number, cash: number): SubmitPreview {
  if (heat < SUBMIT_LOW_HEAT_BELOW) return { alcoholSeized: 0, cashSeized: 0, heatDelta: -10 }
  if (heat >= SUBMIT_HIGH_HEAT_FROM) {
    return { alcoholSeized: alcoholUnits, cashSeized: alcoholUnits > 0 ? Math.floor(cash * 0.5) : 0, heatDelta: -30 }
  }
  return { alcoholSeized: Math.floor(alcoholUnits / 2), cashSeized: 0, heatDelta: -15 }
}

/** "Heat −15" (with a true minus sign), or "No heat change". */
export function heatChangeText(delta: number): string {
  if (delta === 0) return 'No heat change'
  return `Heat ${delta < 0 ? '−' : '+'}${Math.abs(delta)}`
}

/** One line for the Submit button: what is taken and what happens to heat. */
export function submitSummary(heat: number, alcoholUnits: number, cash: number): string {
  const p = previewSubmit(heat, alcoholUnits, cash)
  const heatText = heatChangeText(p.heatDelta)
  if (heat < SUBMIT_LOW_HEAT_BELOW) return `They find nothing. ${heatText}.`
  if (heat >= SUBMIT_HIGH_HEAT_FROM) {
    return p.cashSeized > 0
      ? `Seize all cargo + 50% cash ($${p.cashSeized.toLocaleString('en-US')}). ${heatText}.`
      : `Seize all cargo. ${heatText}.`
  }
  return `Seize half your cargo (${p.alcoholSeized} ${p.alcoholSeized === 1 ? 'unit' : 'units'}). ${heatText}.`
}

/** The line under the heat bar: what to expect from a search at this heat. */
export function submitOutlook(heat: number, alcoholUnits: number, cash: number): string {
  const p = previewSubmit(heat, alcoholUnits, cash)
  const units = (n: number) => `${n} ${n === 1 ? 'unit' : 'units'}`
  if (heat < SUBMIT_LOW_HEAT_BELOW) return 'Low heat — a search will find nothing.'
  if (heat >= SUBMIT_HIGH_HEAT_FROM) {
    const all = p.alcoholSeized === 1 ? 'your only unit' : `all ${units(p.alcoholSeized)}`
    return p.cashSeized > 0
      ? `High heat — a search takes ${all} and half your cash.`
      : `High heat — a search takes ${all}.`
  }
  return `Mid heat — a search takes half your cargo (${units(p.alcoholSeized)}).`
}
