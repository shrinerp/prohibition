import { describe, expect, it } from 'vitest'
import { CHASE_SIM, CHASE_VEHICLES } from '../src/frontend/src/chase/constants'
import { JUMP } from '../src/frontend/src/chase/jump'
import {
  CLASSIC, DIRT, LAT_LIMIT, ROAD_HALF, RUN, courseFor, cx, ddcx, latLimit, makeCourse, onDirt, trackAt, trackLat, useCourse,
  type Course,
} from '../src/frontend/src/chase/road'
import { CHASE_STEP, createChase, stepChase, type ChaseEvent, type ChaseParams, type ChaseSim } from '../src/frontend/src/chase/sim'
import { SKILLS, skilledDriver } from './helpers/chaseDrivers'

const SEEDS = Array.from({ length: 60 }, (_, i) => 1000 + i * 7919)
const courses = SEEDS.map(makeCourse)
const withTrack = SEEDS.find(s => makeCourse(s).tracks.length > 0 && makeCourse(s).tracks[0].from < 400) as number
const shape = (c: Course) => `${c.jumpLip === null ? '' : 'J'}${'T'.repeat(c.tracks.length)}${c.jumpLip !== null && c.tracks[0] && c.tracks[0].from < c.jumpLip ? '<' : ''}`

describe('courses', () => {
  it('no seed means the classic course, and that has not changed', () => {
    expect(courseFor(undefined)).toBe(CLASSIC)
    expect(CLASSIC.tracks).toEqual([])
    expect(CLASSIC.jumpLip).toBe(602)
    useCourse(CLASSIC)
    expect(cx(300)).toBeCloseTo(16 * Math.sin(300 / 95) + 8 * Math.sin(300 / 43 + 1.3), 9)
  })

  it('the same seed always makes the same road; different seeds make different ones', () => {
    expect(makeCourse(4242)).toEqual(makeCourse(4242))
    expect(courseFor(4242)).toBe(courseFor(4242))
    expect(makeCourse(4242).curve).not.toEqual(makeCourse(4243).curve)
    expect(new Set(courses.map(shape)).size).toBeGreaterThanOrEqual(4)
    expect(new Set(courses.map(c => c.jumpLip)).size).toBeGreaterThan(10)
  })

  it('every course has something on it besides the road', () => {
    for (const c of courses) expect(c.tracks.length + (c.jumpLip === null ? 0 : 1), String(c.seed)).toBeGreaterThanOrEqual(1)
    expect(courses.some(c => c.jumpLip === null)).toBe(true)
    expect(courses.some(c => c.tracks.length === 0)).toBe(true)
    expect(courses.some(c => c.tracks.length === 2)).toBe(true)
  })

  it('the river and the dirt roads fit on the road and never overlap', () => {
    for (const c of courses) {
      if (c.jumpLip !== null) {
        expect((c.jumpLip + 90) % 4, 'lip falls on a paving joint').toBe(0)
        expect(c.jumpLip - JUMP.warnDistance).toBeGreaterThan(60)
        expect(c.jumpLip + JUMP.gap + JUMP.rampLength).toBeLessThan(RUN - 150)
      }
      const spans = c.tracks.map(t => [t.from, t.to])
      if (c.jumpLip !== null) spans.push([c.jumpLip - 80, c.jumpLip + JUMP.gap + JUMP.rampLength + 40])
      spans.sort((a, b) => a[0] - b[0])
      for (let i = 1; i < spans.length; i++) expect(spans[i][0], String(c.seed)).toBeGreaterThan(spans[i - 1][1])
      for (const t of c.tracks) {
        expect(t.from).toBeGreaterThan(200)
        expect(t.to).toBeLessThan(RUN - 60)
        expect(t.to - t.from).toBeGreaterThan(DIRT.easeLength * 2 + 50)
      }
    }
  })

  it('no generated road bends much harder than the classic one', () => {
    const sharpest = (c: Course) => { useCourse(c); let m = 0; for (let s = 0; s < RUN; s += 3) m = Math.max(m, Math.abs(ddcx(s))); return m }
    const classic = sharpest(CLASSIC)
    for (const c of courses) expect(sharpest(c), String(c.seed)).toBeLessThan(classic * 1.35)
    useCourse(CLASSIC)
  })

  it('nothing grows in a dirt road, and no pole stands where one crosses the line of them', () => {
    for (const c of courses) {
      for (const t of c.tracks) {
        for (const tree of c.scenery.trees) {
          const centre = trackLat(t, tree.s)
          if (centre !== null) expect(Math.abs(tree.lat - centre), String(c.seed)).toBeGreaterThan(DIRT.halfWidth + 1.5)
        }
        for (const o of c.scenery.obstacles) {
          const centre = trackLat(t, o.s)
          if (centre !== null) expect(Math.abs(o.lat - centre)).toBeGreaterThan(DIRT.halfWidth + (o.kind === 'pole' ? 0.3 : 0.9))
        }
      }
    }
  })

  it('two chases on different roads can be stepped side by side without disturbing each other', () => {
    const p = (course: number | undefined): ChaseParams => ({ vehicle: 'workhorse', cargo: 6, heat: 40, populationTier: 'medium', seed: 77, jump: true, course })
    const run = (sim: ChaseSim) => { const d = skilledDriver(SKILLS.good, 77); while (sim.status === 'running' && sim.time < 120) stepChase(sim, d(sim), CHASE_STEP); return sim }
    const aloneA = run(createChase(p(SEEDS[3]))), aloneB = run(createChase(p(undefined)))
    const a = createChase(p(SEEDS[3])), b = createChase(p(undefined))
    const da = skilledDriver(SKILLS.good, 77), db = skilledDriver(SKILLS.good, 77)
    while ((a.status === 'running' && a.time < 120) || (b.status === 'running' && b.time < 120)) {
      if (a.status === 'running' && a.time < 120) { useCourse(a.course); stepChase(a, da(a), CHASE_STEP) }
      if (b.status === 'running' && b.time < 120) { useCourse(b.course); stepChase(b, db(b), CHASE_STEP) }
    }
    expect([a.status, a.time, a.player.s, a.player.cargo]).toEqual([aloneA.status, aloneA.time, aloneA.player.s, aloneA.player.cargo])
    expect([b.status, b.time, b.player.s, b.player.cargo]).toEqual([aloneB.status, aloneB.time, aloneB.player.s, aloneB.player.cargo])
  })

  it('a road without a river has no jump even when the jump is asked for', () => {
    const seed = SEEDS.find(s => makeCourse(s).jumpLip === null) as number
    const sim = createChase({ vehicle: 'workhorse', cargo: 0, heat: 10, populationTier: 'small', seed: 5, jump: true, course: seed })
    expect(sim.jump).toBe(false)
    sim.cops.length = 0
    const d = skilledDriver(SKILLS.good, 5)
    const events: ChaseEvent[] = []
    let leftRoad = false
    while (sim.status === 'running' && sim.time < 120) { events.push(...stepChase(sim, d(sim), CHASE_STEP)); if (sim.player.y !== 0) leftRoad = true }
    expect(leftRoad).toBe(false)
    expect(events.some(e => e.type === 'jump_ahead' || e.type === 'airborne')).toBe(false)
    expect(sim.status).toBe('escaped')
  })
})

/** Drive to the start of the first dirt road, then hold a line: the track's centre, or the road's right lane. */
function driveTrack(over: Partial<ChaseParams>, line: 'dirt' | 'road' | 'field', setup?: (sim: ChaseSim) => void) {
  const sim = createChase({ vehicle: 'workhorse', cargo: 0, heat: 10, populationTier: 'small', seed: 9, course: withTrack, ...over })
  const t = sim.course.tracks[0]
  sim.cops.length = 0
  sim.traffic.length = 0
  setup?.(sim)
  const events: ChaseEvent[] = []
  const hold = (target: number) => clampSteer((target - sim.player.lat) * 0.6 - sim.player.latVel * 0.25)
  while (sim.status === 'running' && sim.player.s < t.to && sim.time < 120) {
    const centre = trackLat(t, sim.player.s)
    const target = centre === null ? 2.5 * t.side : line === 'dirt' ? centre : line === 'road' ? 2.5 * t.side : t.side * 9.5
    events.push(...stepChase(sim, { steer: hold(target), brake: false, dump: false }, CHASE_STEP))
  }
  return { sim, t, events }
}
const clampSteer = (v: number) => Math.max(-1, Math.min(1, v))

describe('dirt roads', () => {
  it('has a track that leaves the road, runs clear of it and comes back', () => {
    const c = makeCourse(withTrack), t = c.tracks[0]
    useCourse(c)
    expect(Math.abs(trackLat(t, t.from) as number)).toBeCloseTo(DIRT.startLat, 6)
    expect(Math.abs(trackLat(t, (t.from + t.to) / 2) as number)).toBeCloseTo(DIRT.offset, 6)
    expect(Math.abs(trackLat(t, t.to) as number)).toBeCloseTo(DIRT.startLat, 6)
    expect(trackLat(t, t.from - 1)).toBeNull()
    const mid = (t.from + t.to) / 2
    expect(trackAt(mid)).toBe(t)
    expect(onDirt(mid, t.side * DIRT.offset)).toBe(1)
    expect(onDirt(mid, t.side * 2.5)).toBe(0)
    expect(onDirt(mid, -t.side * DIRT.offset)).toBe(0)
    expect(onDirt(t.from + 2, t.side * 2.5)).toBe(0)
    // The ditch moves out to let a car reach the track, on that side only.
    expect(latLimit(mid, t.side * 12)).toBeGreaterThan(DIRT.offset + DIRT.halfWidth)
    expect(latLimit(mid, -t.side * 12)).toBe(LAT_LIMIT)
    useCourse(CLASSIC)
  })

  it('tells the driver a dirt road is coming, and which side', () => {
    const { events, t } = driveTrack({}, 'road')
    expect(events.find(e => e.type === 'dirt_ahead')).toEqual({ type: 'dirt_ahead', side: t.side })
  })

  it('is a shortcut: the same car reaches the far end sooner on the dirt than on the road', () => {
    const dirt = driveTrack({}, 'dirt'), road = driveTrack({}, 'road')
    expect(dirt.sim.player.s).toBeGreaterThanOrEqual(dirt.t.to)
    expect(Math.abs(dirt.sim.player.lat)).toBeLessThan(ROAD_HALF + 1.5)
    // Measured from the stop, so the saving is diluted by the road before the fork: about an eighth off the track itself.
    expect(dirt.sim.time).toBeLessThan(road.sim.time * 0.96)
  })

  it('the fields beside it are still slow', () => {
    const field = driveTrack({}, 'field'), road = driveTrack({}, 'road')
    expect(field.sim.time).toBeGreaterThan(road.sim.time * 1.3)
  })

  it('shakes crates off a heavy load, and leaves a light one alone', () => {
    const slots = CHASE_VEHICLES.workhorse.cargoSlots
    const heavy = driveTrack({ cargo: slots }, 'dirt')
    expect(heavy.events.filter(e => e.type === 'shaken').length).toBeGreaterThanOrEqual(2)
    expect(heavy.sim.player.cargo).toBeLessThan(slots)
    expect(heavy.sim.player.cargo).toBeGreaterThanOrEqual(Math.floor(slots * CHASE_SIM.dirtSafeLoad))
    const light = driveTrack({ cargo: Math.floor(slots * CHASE_SIM.dirtSafeLoad) }, 'dirt')
    expect(light.events.some(e => e.type === 'shaken')).toBe(false)
    const onRoad = driveTrack({ cargo: slots }, 'road')
    expect(onRoad.sim.player.cargo).toBe(slots)
  })

  function chaseOntoDirt(behind: number) {
    const sim = createChase({ vehicle: 'workhorse', cargo: 0, heat: 10, populationTier: 'small', seed: 9, course: withTrack })
    const t = sim.course.tracks[0]
    sim.traffic.length = 0
    const cop = sim.cops[0]
    let followed = false, farthestOut = 0
    while (sim.status === 'running' && sim.player.s < t.to - 5 && sim.time < 120) {
      const centre = trackLat(t, sim.player.s)
      const target = centre === null ? 2.5 * t.side : centre
      if (sim.player.s < t.from + 20) { cop.s = sim.player.s - behind; cop.v = sim.player.v; cop.stun = 0 }
      sim.meter = 0
      stepChase(sim, { steer: clampSteer((target - sim.player.lat) * 0.6 - sim.player.latVel * 0.25), brake: false, dump: false }, CHASE_STEP)
      if (cop.track) followed = true
      if (trackAt(cop.s)) farthestOut = Math.max(farthestOut, Math.abs(cop.lat))
    }
    return { followed, farthestOut }
  }

  it('a police car close behind follows onto the dirt; one further back keeps to the road', () => {
    const close = chaseOntoDirt(18)
    expect(close.followed).toBe(true)
    expect(close.farthestOut).toBeGreaterThan(DIRT.offset - DIRT.halfWidth)
    const far = chaseOntoDirt(90)
    expect(far.followed).toBe(false)
    expect(far.farthestOut).toBeLessThan(CHASE_SIM.copLatLimit + 0.1)
  })
})
