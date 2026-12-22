import { describe, it, expect } from 'vitest'
import { applyMarketShocks } from '../src/services/GameService'

function makeDb() {
  const batched: Array<{ sql: string; binds: unknown[] }> = []
  const db = {
    prepare: (sql: string) => ({ bind: (...binds: unknown[]) => ({ sql, binds }) }),
    batch: async (stmts: Array<{ sql: string; binds: unknown[] }>) => { batched.push(...stmts) },
  }
  return { db: db as any, batched }
}

describe('applyMarketShocks()', () => {
  it('does nothing below the thresholds', async () => {
    const { db, batched } = makeDb()
    const messages = await applyMarketShocks(db, 'g1', 4, { seizures: { beer: 4 }, sales: { gin: 39 } })
    expect(messages).toEqual([])
    expect(batched).toHaveLength(0)
  })

  it('raises the price of seized alcohol by band', async () => {
    for (const [units, pct] of [[5, 20], [19, 20], [20, 35], [39, 35], [40, 50]]) {
      const { db, batched } = makeDb()
      const messages = await applyMarketShocks(db, 'g1', 4, { seizures: { whiskey: units }, sales: {} })
      expect(batched).toHaveLength(1)
      expect(batched[0].binds).toEqual([1 + pct / 100, 'g1', 4, 'whiskey'])
      expect(messages).toHaveLength(1)
      expect(messages[0]).toContain(`up ${pct}%`)
    }
  })

  it('lowers the price of alcohol that flooded the market by band', async () => {
    for (const [units, pct] of [[40, 20], [79, 20], [80, 30], [149, 30], [150, 45]]) {
      const { db, batched } = makeDb()
      const messages = await applyMarketShocks(db, 'g1', 4, { seizures: {}, sales: { beer: units } })
      expect(batched).toHaveLength(1)
      expect(batched[0].binds).toEqual([1 - pct / 100, 'g1', 4, 'beer'])
      expect(messages[0]).toContain(`dropped ${pct}%`)
    }
  })

  it('applies a seizure and a flood in the same season, to next season only', async () => {
    const { db, batched } = makeDb()
    const messages = await applyMarketShocks(db, 'g9', 12, { seizures: { gin: 25 }, sales: { beer: 200 } })
    expect(messages).toHaveLength(2)
    expect(batched.map(s => s.binds.slice(1))).toEqual([['g9', 12, 'gin'], ['g9', 12, 'beer']])
  })
})
