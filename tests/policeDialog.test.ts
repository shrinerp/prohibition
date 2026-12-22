import { describe, it, expect } from 'vitest'
import { resolveSubmit } from '../src/game/police'
import {
  SUBMIT_HIGH_HEAT_FROM, SUBMIT_LOW_HEAT_BELOW,
  heatChangeText, previewSubmit, submitOutlook, submitSummary,
} from '../src/frontend/src/data/police'

describe('police dialog Submit preview mirrors resolveSubmit', () => {
  it('predicts exactly what the server will do at every heat, cargo and cash level', () => {
    for (let heat = 0; heat <= 100; heat++) {
      for (const cargo of [0, 1, 2, 7, 16, 28]) {
        for (const cash of [0, 1, 199, 500, 12345]) {
          expect(previewSubmit(heat, cargo, cash)).toEqual(resolveSubmit(heat, cargo, cash))
        }
      }
    }
  })

  it('switches bands at the same heat values as the server', () => {
    const band = (heat: number) => resolveSubmit(heat, 10, 1000).heatDelta
    expect(band(SUBMIT_LOW_HEAT_BELOW - 1)).not.toBe(band(SUBMIT_LOW_HEAT_BELOW))
    expect(band(SUBMIT_HIGH_HEAT_FROM - 1)).not.toBe(band(SUBMIT_HIGH_HEAT_FROM))
  })
})

describe('heatChangeText()', () => {
  it('uses a true minus sign for drops and a plus for rises', () => {
    expect(heatChangeText(-15)).toBe('Heat −15')
    expect(heatChangeText(5)).toBe('Heat +5')
    expect(heatChangeText(0)).toBe('No heat change')
  })
})

describe('submitSummary()', () => {
  it('states the heat change the server applies in each band', () => {
    for (const heat of [0, 29, 30, 49, 50, 100]) {
      const applied = resolveSubmit(heat, 10, 1000).heatDelta
      expect(submitSummary(heat, 10, 1000)).toContain(heatChangeText(applied))
    }
  })

  it('reads correctly in each band', () => {
    expect(submitSummary(10, 10, 1000)).toBe('They find nothing. Heat −10.')
    expect(submitSummary(40, 10, 1000)).toBe('Seize half your cargo (5 units). Heat −15.')
    expect(submitSummary(40, 3, 1000)).toBe('Seize half your cargo (1 unit). Heat −15.')
    expect(submitSummary(80, 10, 1000)).toBe('Seize all cargo + 50% cash ($500). Heat −30.')
  })

  it('does not promise a cash seizure the server will not make', () => {
    // No cargo, or no cash: the server takes no cash.
    expect(submitSummary(80, 0, 1000)).toBe('Seize all cargo. Heat −30.')
    expect(submitSummary(80, 10, 0)).toBe('Seize all cargo. Heat −30.')
    expect(submitSummary(80, 10, 1)).toBe('Seize all cargo. Heat −30.')
  })
})

describe('submitOutlook()', () => {
  it('describes each band without hedging about what the server will do', () => {
    expect(submitOutlook(10, 10, 1000)).toBe('Low heat — a search will find nothing.')
    expect(submitOutlook(40, 10, 1000)).toBe('Mid heat — a search takes half your cargo (5 units).')
    expect(submitOutlook(80, 10, 1000)).toBe('High heat — a search takes all 10 units and half your cash.')
    expect(submitOutlook(80, 1, 0)).toBe('High heat — a search takes your only unit.')
    expect(submitOutlook(80, 1, 400)).toBe('High heat — a search takes your only unit and half your cash.')
  })
})
