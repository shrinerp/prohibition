/**
 * POST /api/games/:id/turn — police_resolve with a getaway chase result.
 *
 * Each test queues two police encounters. Resolving the first makes the
 * handler return the second one straight away, which keeps the request clear
 * of turn advance and season rollover.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import worker from '../src/index'
import { CHASE, chaseMinSeconds } from '../src/game/chase'
import { HEAT_CHANGES } from '../src/game/police'

interface Write { sql: string; binds: unknown[] }
interface Scenario {
  pending: unknown[]
  cargo: Array<{ alcohol_type: string; quantity: number }>
  heat?: number
}

/** A D1 stand-in that answers by matching the SQL text and records every write. */
function makeDb(scenario: Scenario) {
  const writes: Write[] = []
  const total = () => scenario.cargo.reduce((s, r) => s + r.quantity, 0)
  const answer = (sql: string): { first?: unknown; all?: unknown[] } => {
    if (/FROM sessions/.test(sql)) return { first: { user_id: 42, expires_at: new Date(Date.now() + 86400000).toISOString() } }
    if (/FROM game_players gp\s+JOIN games g/.test(sql)) {
      return { first: {
        id: 1, turn_order: 0, current_city_id: 5, character_class: 'bootlegger',
        heat: scenario.heat ?? 40, cash: 1000, turn_started_at: null,
        pending_police_encounter: JSON.stringify(scenario.pending),
        stuck_until_season: null, display_name: 'Big Paulie', role: 'bootlegger', jailed_count: 0,
        federal_bribe_expires_season: null,
        current_player_index: 0, current_season: 10, total_seasons: 52, status: 'active', player_count: 2, max_players: 5,
      } }
    }
    if (/FROM vehicles WHERE player_id/.test(sql)) {
      return { all: [{ id: 10, vehicle_type: 'workhorse', city_id: 5, heat: 0, stationary_since: 0 }] }
    }
    if (/FROM game_players WHERE game_id/.test(sql)) {
      return { all: [{ id: 1, turn_order: 0, is_npc: 0, jail_until_season: null }, { id: 2, turn_order: 1, is_npc: 1, jail_until_season: null }] }
    }
    if (/SELECT cash, heat FROM game_players/.test(sql)) return { first: { cash: 1000, heat: scenario.heat ?? 40 } }
    if (/SUM\(quantity\)/.test(sql)) return { first: { used: total() }, all: [{ used: total() }] }
    if (/FROM vehicle_inventory/.test(sql)) return { all: scenario.cargo.filter(r => r.quantity > 0) }
    return {}
  }
  const db = {
    prepare: (sql: string) => {
      const resp = answer(sql)
      let binds: unknown[] = []
      return {
        bind(...args: unknown[]) { binds = args; return this },
        first: () => Promise.resolve(resp.first ?? null),
        all: () => Promise.resolve({ results: resp.all ?? [] }),
        run: () => {
          writes.push({ sql, binds })
          // Keep the cargo in step so later reads see what was removed.
          if (/UPDATE vehicle_inventory SET quantity = quantity - \?/.test(sql)) {
            const row = scenario.cargo.find(r => r.alcohol_type === binds[2])
            if (row) row.quantity -= binds[0] as number
          }
          return Promise.resolve({ success: true })
        },
      }
    },
    batch: () => Promise.resolve([]),
  }
  return { db, writes }
}

const ENV = {
  ENCRYPTION_KEY: 'test-key-32-chars-padded-xxxxxxxxx',
  MAILS_API_KEY: '', MAILS_ENDPOINT: '', THREEMAILS_API_KEY: '',
  VAPID_PUBLIC_KEY: '', VAPID_PRIVATE_KEY: '', VAPID_SUBJECT: '',
  CF_ZONE_ID: '', CF_API_TOKEN: '',
  ASSETS: { fetch: async () => new Response('', { status: 404 }) },
  EMAIL: { send: async () => ({ messageId: '' }) },
} as any

async function postTurn(db: unknown, actions: unknown[]) {
  const res = await worker.fetch(
    new Request('http://localhost/api/games/game-1/turn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: 'session=test-session' },
      body: JSON.stringify(actions),
    }),
    { ...ENV, PROHIBITIONDB: db },
    { waitUntil: () => {}, passThroughOnException: () => {} } as any,
  )
  return { status: res.status, body: await res.json() as any }
}

const SEED = 777
/** A chase that was started `secondsAgo` seconds before the request. */
const started = (secondsAgo: number) => ({ ...unstarted, chaseStartedAt: Date.now() - secondsAgo * 1000 })
const unstarted = { vehicleId: 10, bribeCost: 130, populationTier: 'medium', heat: 40, encounterType: 'local', chaseSeed: SEED }
// Started 58 s ago: right for the 55 s runs used below, plus a little loading time.
const first = started(58)
const second = { vehicleId: 10, bribeCost: 130, populationTier: 'large', heat: 40, encounterType: 'local', chaseSeed: 888 }
const cargo = () => [{ alcohol_type: 'whiskey', quantity: 6 }, { alcohol_type: 'beer', quantity: 4 }]
const run = (chase?: unknown) => [{ type: 'police_resolve', choice: 'run', ...(chase === undefined ? {} : { chase }) }]
const inventoryWrites = (writes: Write[]) => writes.filter(w => /UPDATE vehicle_inventory/.test(w.sql))
const playerWrite = (writes: Write[]) => writes.find(w => /UPDATE game_players SET heat = \?/.test(w.sql))!

afterEach(() => { vi.restoreAllMocks() })

describe('police_resolve run with a chase result', () => {
  it('a plausible escape skips jail, adds the escape heat and removes dumped and smashed crates', async () => {
    const { db, writes } = makeDb({ pending: [first, second], cargo: cargo() })
    const chase = { seed: SEED, escaped: true, cargoKept: 5, cargoDumped: 4, cargoSmashed: 1, seconds: 55 }
    const { status, body } = await postTurn(db, run(chase))

    expect(status).toBe(200)
    expect(body.chaseOutcome).toEqual({ escaped: true, decidedBy: 'chase', cratesLost: 5, jailSeasons: 0 })
    // Alphabetical: all 4 beer, then 1 whiskey, from the stopped vehicle.
    expect(inventoryWrites(writes).map(w => w.binds)).toEqual([[4, 10, 'beer'], [1, 10, 'whiskey']])
    const update = playerWrite(writes)
    expect(update.sql).not.toMatch(/jail_until_season/)
    expect(update.binds[0]).toBe(50)   // heat 40 + CHASE.escapeHeat
  })

  it('running down the roadblock officer adds its heat on top and says so', async () => {
    const { db, writes } = makeDb({ pending: [first, second], cargo: cargo() })
    const chase = { seed: SEED, escaped: true, cargoKept: 10, cargoDumped: 0, cargoSmashed: 0, seconds: 55, officerStruck: true }
    const { body } = await postTurn(db, run(chase))

    expect(body.chaseOutcome).toEqual({
      escaped: true, decidedBy: 'chase', cratesLost: 0, jailSeasons: 0,
      officerStruck: true, officerStruckHeat: CHASE.officerStruckHeat,
    })
    expect(playerWrite(writes).binds[0]).toBe(40 + CHASE.escapeHeat + CHASE.officerStruckHeat)
  })

  it('a plausible capture jails the player and still removes the lost crates', async () => {
    const { db, writes } = makeDb({ pending: [first, second], cargo: cargo() })
    const chase = { seed: SEED, escaped: false, cargoKept: 8, cargoDumped: 2, cargoSmashed: 0, seconds: 50 }
    const { body } = await postTurn(db, run(chase))

    expect(body.chaseOutcome).toEqual({ escaped: false, decidedBy: 'chase', cratesLost: 2, jailSeasons: 2 })
    expect(inventoryWrites(writes).map(w => w.binds)).toEqual([[2, 10, 'beer']])
    const update = playerWrite(writes)
    expect(update.sql).toMatch(/jail_until_season = \?/)
    expect(update.binds[0]).toBe(40 + HEAT_CHANGES.runFail)
    expect(update.binds[1]).toBe(12)   // season 10 + 2
  })

  it('a chase result with the wrong seed is ignored and the dice decide, with no cargo lost', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99)   // 2d6 = 12, an escape
    const { db, writes } = makeDb({ pending: [first, second], cargo: cargo() })
    const chase = { seed: 1, escaped: false, cargoKept: 0, cargoDumped: 10, cargoSmashed: 0, seconds: 55 }
    const { body } = await postTurn(db, run(chase))

    expect(body.chaseOutcome).toEqual({ escaped: true, decidedBy: 'dice', cratesLost: 0, jailSeasons: 0 })
    expect(inventoryWrites(writes)).toHaveLength(0)
  })

  it('an escape faster than the vehicle could drive is ignored and the dice decide', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)   // 2d6 = 2, caught
    const { db, writes } = makeDb({ pending: [first, second], cargo: cargo() })
    const chase = { seed: SEED, escaped: true, cargoKept: 10, cargoDumped: 0, cargoSmashed: 0, seconds: chaseMinSeconds('workhorse') - 5 }
    const { body } = await postTurn(db, run(chase))

    expect(body.chaseOutcome).toMatchObject({ escaped: false, decidedBy: 'dice', cratesLost: 0 })
    expect(inventoryWrites(writes)).toHaveLength(0)
    expect(playerWrite(writes).sql).toMatch(/jail_until_season = \?/)
  })

  it('cargo that does not match what is aboard is ignored', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99)
    const { db, writes } = makeDb({ pending: [first, second], cargo: cargo() })
    const chase = { seed: SEED, escaped: true, cargoKept: 20, cargoDumped: 0, cargoSmashed: 0, seconds: 55 }
    const { body } = await postTurn(db, run(chase))

    expect(body.chaseOutcome.decidedBy).toBe('dice')
    expect(inventoryWrites(writes)).toHaveLength(0)
  })

  it('an encounter issued without a seed never accepts a chase result', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99)
    const legacy = { vehicleId: 10, bribeCost: 130, populationTier: 'medium', heat: 40, encounterType: 'local' }
    const { db } = makeDb({ pending: [legacy, second], cargo: cargo() })
    const chase = { seed: 0, escaped: true, cargoKept: 10, cargoDumped: 0, cargoSmashed: 0, seconds: 55 }
    const { body } = await postTurn(db, run(chase))

    expect(body.chaseOutcome.decidedBy).toBe('dice')
  })

  it('a run with no chase field is the plain dice roll, exactly as before', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99)
    const { db, writes } = makeDb({ pending: [first, second], cargo: cargo() })
    const { status, body } = await postTurn(db, run())

    expect(status).toBe(200)
    expect(body.chaseOutcome).toBeUndefined()
    expect(inventoryWrites(writes)).toHaveLength(0)
    expect(playerWrite(writes).binds[0]).toBe(45)
  })
})

describe('police encounter payload', () => {
  it('the next queued encounter comes back with what the chase needs, after cargo was lost', async () => {
    const { db } = makeDb({ pending: [first, second], cargo: cargo() })
    const chase = { seed: SEED, escaped: true, cargoKept: 5, cargoDumped: 4, cargoSmashed: 1, seconds: 55 }
    const { body } = await postTurn(db, run(chase))

    expect(body.policeEncounter).toEqual({
      vehicleId: 10, bribeCost: 130, populationTier: 'large', heat: 40,
      chase: { seed: 888, vehicleType: 'workhorse', cargoUnits: 5, started: false },
    })
  })

  it('a pending encounter is surfaced with chase details when the request does not resolve it', async () => {
    const { db, writes } = makeDb({ pending: [unstarted], cargo: cargo() })
    const { body } = await postTurn(db, [{ type: 'stay' }])

    expect(body.policeEncounter).toEqual({
      vehicleId: 10, bribeCost: 130, populationTier: 'medium', heat: 40,
      chase: { seed: SEED, vehicleType: 'workhorse', cargoUnits: 10, started: false },
    })
    expect(inventoryWrites(writes)).toHaveLength(0)
  })

  it('an encounter without a seed has no chase details, so the client offers only the dice', async () => {
    const legacy = { vehicleId: 10, bribeCost: 130, populationTier: 'medium', heat: 40, encounterType: 'local' }
    const { db } = makeDb({ pending: [legacy], cargo: cargo() })
    const { body } = await postTurn(db, [{ type: 'stay' }])

    expect(body.policeEncounter.chase).toBeUndefined()
    expect(body.policeEncounter.bribeCost).toBe(130)
  })
})

describe('chase_start', () => {
  const pendingWrite = (writes: Write[]) => writes.find(w => /UPDATE game_players SET pending_police_encounter = \?/.test(w.sql))

  it('records when the chase began and tells the client it may start', async () => {
    const { db, writes } = makeDb({ pending: [unstarted, second], cargo: cargo() })
    const before = Date.now()
    const { status, body } = await postTurn(db, [{ type: 'chase_start' }])

    expect(status).toBe(200)
    expect(body.chaseStarted).toBe(true)
    expect(body.policeEncounter.chase).toEqual({ seed: SEED, vehicleType: 'workhorse', cargoUnits: 10, started: true })
    const stored = JSON.parse(pendingWrite(writes)!.binds[0] as string)
    expect(stored).toHaveLength(2)
    expect(stored[0].chaseStartedAt).toBeGreaterThanOrEqual(before)
    expect(stored[1].chaseStartedAt).toBeUndefined()
  })

  it('does not start a second time, so a reload cannot buy another attempt', async () => {
    const { db, writes } = makeDb({ pending: [started(20), second], cargo: cargo() })
    const { body } = await postTurn(db, [{ type: 'chase_start' }])

    expect(body.chaseStarted).toBe(false)
    expect(body.policeEncounter.chase.started).toBe(true)
    expect(pendingWrite(writes)).toBeUndefined()
  })

  it('does nothing for an encounter that has no seed', async () => {
    const legacy = { vehicleId: 10, bribeCost: 130, populationTier: 'medium', heat: 40, encounterType: 'local' }
    const { db, writes } = makeDb({ pending: [legacy], cargo: cargo() })
    const { body } = await postTurn(db, [{ type: 'chase_start' }])

    expect(body.chaseStarted).toBe(false)
    expect(body.policeEncounter.chase).toBeUndefined()
    expect(pendingWrite(writes)).toBeUndefined()
  })

  it('leaves the encounter pending: no cargo, heat or jail changes', async () => {
    const { db, writes } = makeDb({ pending: [unstarted], cargo: cargo() })
    await postTurn(db, [{ type: 'chase_start' }])

    expect(inventoryWrites(writes)).toHaveLength(0)
    expect(writes.some(w => /SET heat = \?/.test(w.sql))).toBe(false)
  })
})

describe('chase timing', () => {
  const escape = { seed: SEED, escaped: true, cargoKept: 10, cargoDumped: 0, cargoSmashed: 0, seconds: 55 }

  it('a result for a chase that was never started is ignored', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const { db } = makeDb({ pending: [unstarted, second], cargo: cargo() })
    const { body } = await postTurn(db, run(escape))

    expect(body.chaseOutcome).toMatchObject({ escaped: false, decidedBy: 'dice' })
  })

  it('a result that claims more driving time than has passed is ignored', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const { db } = makeDb({ pending: [started(10), second], cargo: cargo() })
    const { body } = await postTurn(db, run(escape))

    expect(body.chaseOutcome).toMatchObject({ escaped: false, decidedBy: 'dice' })
  })

  it('a result that arrives long after the run should have ended is ignored', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const { db } = makeDb({ pending: [started(55 + 46), second], cargo: cargo() })
    const { body } = await postTurn(db, run(escape))

    expect(body.chaseOutcome).toMatchObject({ escaped: false, decidedBy: 'dice' })
  })

  it('a result that arrives within the grace period counts', async () => {
    const { db } = makeDb({ pending: [started(55 + 30), second], cargo: cargo() })
    const { body } = await postTurn(db, run(escape))

    expect(body.chaseOutcome).toMatchObject({ escaped: true, decidedBy: 'chase' })
  })
})
