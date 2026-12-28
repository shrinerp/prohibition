import { describe, expect, it } from 'vitest'
import { CHASE_SIM, CHASE_VEHICLES, SHOVE } from '../src/frontend/src/chase/constants'
import { ROAD_HALF } from '../src/frontend/src/chase/road'
import { BLOCK } from '../src/frontend/src/chase/roadblock'
import { SKILLS, brawlingDriver, escapeRate, skilledDriver } from './helpers/chaseDrivers'
import { CHASE_STEP, createChase, stepChase, type ChaseEvent, type ChaseParams, type ChaseSim } from '../src/frontend/src/chase/sim'

const params = (over: Partial<ChaseParams> = {}): ChaseParams =>
  ({ vehicle: 'workhorse', cargo: 0, heat: 20, populationTier: 'small', seed: 99, ...over })

/** One police car level with the player, `off` metres to one side, on an empty road. */
function alongside(playerLat: number, off: number, over: Partial<ChaseParams> = {}, at = 300): ChaseSim {
  const sim = createChase(params(over))
  sim.traffic.length = 0
  sim.cops.length = 1
  const P = sim.player, c = sim.cops[0]
  P.s = at; P.lat = playerLat; P.v = 20; P.latVel = 0
  c.s = at; c.lat = playerLat + off; c.v = 20; c.slot = Math.sign(off) * 2.5; c.stun = 0
  return sim
}
function drive(sim: ChaseSim, steer: number, seconds: number, until?: (e: ChaseEvent) => boolean): ChaseEvent[] {
  const events: ChaseEvent[] = []
  for (let t = 0; t < seconds; t += CHASE_STEP) {
    const now = stepChase(sim, { steer, brake: false, dump: false }, CHASE_STEP)
    events.push(...now)
    if (until && now.some(until)) break
  }
  return events
}
const has = (events: ChaseEvent[], type: ChaseEvent['type']) => events.some(e => e.type === type)
const ranOff = (events: ChaseEvent[]) => events.some(e => e.type === 'cop_wrecked' && e.by === 'shove')

describe('shoving a police car alongside', () => {
  it('swinging into it knocks it away, bounces the player back and costs a little speed', () => {
    const sim = alongside(-2, 2.6)
    let before = 0
    const events: ChaseEvent[] = []
    for (let t = 0; t < 1.5 && !has(events, 'shoved'); t += CHASE_STEP) { before = sim.player.v; events.push(...stepChase(sim, { steer: 1, brake: false, dump: false }, CHASE_STEP)) }
    expect(has(events, 'shoved')).toBe(true)
    const c = sim.cops[0]
    expect(c.shove).toBeGreaterThanOrEqual(SHOVE.throwBase)
    expect(c.shove).toBeLessThanOrEqual(SHOVE.throwMax)
    expect(sim.player.latVel).toBeLessThan(0)
    expect(sim.player.v).toBeLessThan(before * (SHOVE.speedKept + 0.02))
    // It goes where it was sent, and is a good way off a moment later.
    drive(sim, 0, 0.4)
    expect(c.lat - sim.player.lat).toBeGreaterThan(3)
    expect(c.stun).toBe(0)
  })

  it('a swing connects within a second from where the police sit on a flank: they do not dance away', () => {
    for (const side of [1, -1]) for (const vehicle of ['workhorse', 'roadster', 'truck', 'whiskey_runner']) {
      const sim = alongside(-side * 1.5, side * 2.5, { vehicle })
      const events: ChaseEvent[] = []
      let t = 0
      for (; t < 2 && !has(events, 'shoved'); t += CHASE_STEP) events.push(...stepChase(sim, { steer: side, brake: false, dump: false }, CHASE_STEP))
      expect(has(events, 'shoved'), `${vehicle} ${side}`).toBe(true)
      expect(t, `${vehicle} ${side}`).toBeLessThan(1)
    }
  })

  it('works to either side', () => {
    const sim = alongside(2, -2.6)
    expect(has(drive(sim, -1, 1.5, e => e.type === 'shoved'), 'shoved')).toBe(true)
    expect(sim.cops[0].shove).toBeLessThan(0)
    expect(sim.player.latVel).toBeGreaterThan(0)
  })

  it('a police car knocked over the edge of the road is run off it', () => {
    const sim = alongside(1.6, 2.6)
    const events = drive(sim, 1, 2.5, e => e.type === 'cop_wrecked')
    expect(has(events, 'shoved')).toBe(true)
    expect(ranOff(events)).toBe(true)
    expect(sim.copsWrecked).toBe(1)
    const c = sim.cops[0]
    expect(c.stun).toBeGreaterThan(SHOVE.stun - 0.1)
    expect(SHOVE.stun).toBeLessThan(CHASE_SIM.copStunSeconds)
    expect(Math.abs(c.lat)).toBeGreaterThan(ROAD_HALF + SHOVE.offRoad)
    // It drops out of the chase for a while.
    drive(sim, 0, 1.5)
    expect(sim.player.s - c.s).toBeGreaterThan(8)
  })

  it('knocked toward the middle of the road it only loses its place, and comes back', () => {
    const sim = alongside(1.5, -2.6)
    const events = drive(sim, -1, 1.2, e => e.type === 'shoved')
    expect(has(events, 'shoved')).toBe(true)
    const later = drive(sim, 0, 3)
    expect(ranOff([...events, ...later])).toBe(false)
    expect(sim.cops[0].stun).toBe(0)
    expect(Math.abs(sim.cops[0].lat - sim.player.lat)).toBeLessThan(3.2)
  })

  it('leaning on it, with no swing, pushes it over the edge too, more slowly and at a cost in speed', () => {
    // A police car that is crowding in: it wants to be where the player is.
    const lean = alongside(2, 1.95)
    lean.cops[0].touch = true; lean.cops[0].slot = 0.5
    const events = drive(lean, 1, 4, e => e.type === 'cop_wrecked')
    expect(has(events, 'shoved')).toBe(false)
    expect(ranOff(events)).toBe(true)

    // The same stretch with nobody to push against is faster.
    const leaning = alongside(0, 1.95), free = alongside(0, 1.95)
    leaning.cops[0].touch = true; leaning.cops[0].slot = 0.5
    free.cops.length = 0
    drive(leaning, 1, 0.6); drive(free, 1, 0.6)
    expect(leaning.player.v).toBeLessThan(free.player.v - 0.5)
  })

  it('a police car that closes in on a player holding the wheel straight is not struck', () => {
    for (const off of [3.2, -3.2]) {
      const sim = alongside(0, off)
      const events = drive(sim, 0, 3)
      expect(has(events, 'shoved')).toBe(false)
      expect(ranOff(events)).toBe(false)
    }
  })

  it('the same car cannot be struck twice in quick succession', () => {
    const sim = alongside(-3, 2.6)
    drive(sim, 1, 1.5, e => e.type === 'shoved')
    const c = sim.cops[0]
    expect(c.shoveCd).toBeGreaterThan(SHOVE.cooldown - 0.05)
    // Put it straight back in the way of a second swing.
    c.shove = 0; c.lat = sim.player.lat + 2.6; c.touch = false; sim.player.latVel = 6
    expect(has(drive(sim, 1, 0.3), 'shoved')).toBe(false)
  })

  it('does not count beside a roadblock, where the police are on the verge anyway', () => {
    const sim = alongside(0, 0, { heat: 60 })
    const B = sim.block!
    expect(B).toBeTruthy()
    const P = sim.player, c = sim.cops[0]
    B.warned = true
    P.s = c.s = B.s - BLOCK.copSteerFrom + 30
    P.lat = B.open * 3.6; c.lat = B.open * 5.55; c.touch = true; P.v = c.v = 10
    const events = drive(sim, B.open, 1.2)
    expect(ranOff(events)).toBe(false)
  })

  it('a blow costs meter as well as speed: it is no way out when nearly caught', () => {
    const sim = alongside(-2, 2.6)
    sim.meter = 0.3
    let before = 0
    const events: ChaseEvent[] = []
    for (let t = 0; t < 1.5 && !has(events, 'shoved'); t += CHASE_STEP) { before = sim.meter; events.push(...stepChase(sim, { steer: 1, brake: false, dump: false }, CHASE_STEP)) }
    expect(sim.meter - before).toBeGreaterThan(SHOVE.meter - 0.01)

    const desperate = alongside(-2, 2.6)
    desperate.meter = 0.9
    const end = drive(desperate, 1, 1.5, e => e.type === 'finished')
    expect(end.some(e => e.type === 'finished' && !e.escaped)).toBe(true)
  })

  it('the meter still fills while they are that close: fighting is not free', () => {
    const sim = alongside(-1, 1.95)
    sim.cops[0].touch = true
    drive(sim, 0.2, 1)
    expect(sim.meter).toBeGreaterThan(0.15)
  })

  it('is a trade and not a free win: a driver who always fights does not run away with it', { timeout: 60_000 }, () => {
    let careful = 0, brawler = 0, n = 0
    for (const vehicle of Object.keys(CHASE_VEHICLES)) for (const load of [0.5, 1]) {
      const setup = { vehicle, cargo: Math.round(CHASE_VEHICLES[vehicle].cargoSlots * load), heat: 85, populationTier: 'medium' as const }
      careful += escapeRate(setup, seed => skilledDriver(SKILLS.good, seed), 12).escapeRate
      brawler += escapeRate(setup, seed => brawlingDriver(SKILLS.good, seed), 12).escapeRate
      n++
    }
    expect(brawler / n).toBeLessThan(careful / n + 0.2)
    expect(brawler / n).toBeGreaterThan(careful / n - 0.2)
  })
})
