import { describe, expect, it } from 'vitest'
import { CHASE_SIM, CHASE_VEHICLES } from '../src/frontend/src/chase/constants'
import { JUMP } from '../src/frontend/src/chase/jump'
import {
  CLASSIC, DIRT, ROAD_HALF, RUN, courseFor, cx, ddcx, makeCourse, onDirtRoad, roadPace, trackAt, trackLat, useCourse,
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
        expect(t.to - t.from).toBeGreaterThan(240)
        expect(t.bulge).toBeGreaterThan(45)
      }
    }
  })

  it('away from a shortcut no generated road bends much harder than the classic one; round a shortcut it bends hard', () => {
    const sharpest = (c: Course, inShortcut: boolean) => {
      useCourse(c)
      let m = 0
      for (let s = 0; s < RUN; s += 3) if (c.tracks.some(t => s > t.from - 3 && s < t.to + 3) === inShortcut) m = Math.max(m, Math.abs(ddcx(s)))
      return m
    }
    const classic = sharpest(CLASSIC, false)
    for (const c of courses) {
      expect(sharpest(c, false), String(c.seed)).toBeLessThan(classic * 1.35)
      if (c.tracks.length) expect(sharpest(c, true), String(c.seed)).toBeGreaterThan(classic * 2)
    }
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

/**
 * Drive to the first shortcut and take one way through it: steer onto the dirt road, keep to the
 * highway round the bend (braking where it is sharp), or get on the dirt road and then drive in
 * the field beside it.
 */
function driveTrack(over: Partial<ChaseParams>, line: 'dirt' | 'road' | 'field', setup?: (sim: ChaseSim) => void) {
  const sim = createChase({ vehicle: 'workhorse', cargo: 0, heat: 10, populationTier: 'small', seed: 9, course: withTrack, ...over })
  const t = sim.course.tracks[0]
  sim.cops.length = 0
  sim.traffic.length = 0
  setup?.(sim)
  const events: ChaseEvent[] = []
  let tookDirt = false, offHighway = 0
  while (sim.status === 'running' && sim.player.s < t.to && sim.time < 120) {
    const P = sim.player
    // The highway driver stays in the lane nearest the dirt road, which is the hardest place to stay on the highway from.
    const lane = 2.5 * t.side
    const centre = trackLat(t, P.s)
    const target = line === 'road' || centre === null ? lane : centre + (line === 'field' && P.track ? t.side * 6.5 : 0)
    const push = P.track ? 0 : ddcx(P.s) * P.v * P.v * CHASE_SIM.curvePush
    const brake = !P.track && Math.abs(ddcx(P.s + 12)) * P.v * P.v * CHASE_SIM.curvePush > 17
    events.push(...stepChase(sim, { steer: clampSteer((target - P.lat) * 0.6 - P.latVel * 0.25 + push / 24), brake, dump: false }, CHASE_STEP))
    if (P.track) tookDirt = true
    else if (Math.abs(P.lat) > ROAD_HALF + 0.4) offHighway++
  }
  return { sim, t, events, tookDirt, offHighway }
}
const clampSteer = (v: number) => Math.max(-1, Math.min(1, v))

describe('dirt-road shortcuts', () => {
  it('the highway swings wide round a bend while the dirt road goes straight across', () => {
    const c = makeCourse(withTrack), t = c.tracks[0]
    const mid = (t.from + t.to) / 2
    // The same road without the shortcut, to see what the shortcut does to it.
    useCourse({ ...c, tracks: [] })
    const plain = [t.from, mid, t.to].map(cx)
    useCourse(c)
    // The highway leaves its old line by the full bulge, away from the dirt road, and comes back to it.
    expect(cx(t.from)).toBeCloseTo(plain[0], 6)
    expect(cx(mid) - plain[1]).toBeCloseTo(-t.side * t.bulge, 6)
    expect(cx(t.to)).toBeCloseTo(plain[2], 6)
    // The dirt road stays on the old line: in the world it does not bend with the highway. It
    // starts beside the paving and swings into the lane over its last stretch.
    for (const s of [t.from, t.from + 60, mid, t.to - DIRT.mergeLength]) {
      useCourse({ ...c, tracks: [] }); const old = cx(s); useCourse(c)
      expect(cx(s) + (trackLat(t, s) as number), String(s)).toBeCloseTo(old + t.side * DIRT.startLat, 6)
    }
    expect(trackLat(t, t.from - 1)).toBeNull()
    expect(trackAt(mid)).toBe(t)
    expect(trackLat(t, t.from)).toBeCloseTo(t.side * DIRT.startLat, 6)
    expect(trackLat(t, t.to)).toBeCloseTo(t.side * DIRT.endLat, 6)
    expect(Math.abs(trackLat(t, mid) as number)).toBeGreaterThan(45)
    // At the fork it is off the paving, so a car in its lane is not on it.
    expect(DIRT.startLat - DIRT.halfWidth).toBeGreaterThan(2.5)
    expect(onDirtRoad(t, t.from + 5, t.side * 2.5)).toBe(false)
    expect(onDirtRoad(t, t.from + 5, t.side * DIRT.startLat)).toBe(true)
    useCourse(CLASSIC)
  })

  it('the highway leaves the dirt road gently and turns back through one sharp corner', () => {
    for (const c of courses) for (const t of c.tracks) {
      useCourse({ ...c, tracks: [] })
      const plain = (s: number) => Math.abs(ddcx(s))
      const base: number[] = []; for (let s = t.from; s <= t.to; s += 2) base.push(plain(s))
      useCourse(c)
      let nearFork = 0, corner = 0, i = 0
      for (let s = t.from; s <= t.to; s += 2, i++) {
        const extra = Math.abs(ddcx(s)) - base[i]
        if (s < t.from + 80 || s > t.to - 80) nearFork = Math.max(nearFork, extra)
        corner = Math.max(corner, extra)
      }
      // No harder than an ordinary bend by the fork; several times that at the corner.
      expect(nearFork, String(c.seed)).toBeLessThan(DIRT.forkBend + 0.0003)
      expect(corner, String(c.seed)).toBeGreaterThan(0.02)
    }
    useCourse(CLASSIC)
  })

  it('the highway is the long way round: further than the dirt road on every course, a twelfth further on average', () => {
    const ratios: number[] = []
    for (const c of courses) for (const t of c.tracks) {
      useCourse(c)
      let highway = 0
      for (let s = t.from; s < t.to; s++) { expect(roadPace(s)).toBeLessThanOrEqual(1.0001); highway += 1 / roadPace(s) }
      // Where the road was already curving towards the dirt road's side, the detour is smaller.
      expect(highway / (t.to - t.from), String(c.seed)).toBeGreaterThan(1.03)
      ratios.push(highway / (t.to - t.from))
      expect(roadPace(t.from - 5)).toBe(1)
    }
    expect(ratios.reduce((a, b) => a + b, 0) / ratios.length).toBeGreaterThan(1 + 1 / 12)
    useCourse(CLASSIC)
  })

  it('a car that keeps to the paving stays on the highway, even in the lane next to the dirt road', () => {
    for (const vehicle of Object.keys(CHASE_VEHICLES)) {
      const road = driveTrack({ vehicle }, 'road')
      expect(road.tookDirt, vehicle).toBe(false)
      expect(road.sim.player.s).toBeGreaterThanOrEqual(road.t.to)
    }
  })

  it('a car steered onto the dirt takes the shortcut, and comes out on the highway at the far end', () => {
    const dirt = driveTrack({}, 'dirt')
    expect(dirt.tookDirt).toBe(true)
    expect(Math.abs(dirt.sim.player.lat)).toBeLessThan(ROAD_HALF)
    expect(dirt.sim.player.track).toBeNull()
  })

  it('coming off the shortcut is smooth: one change of road, and no sideways jolt', () => {
    for (const vehicle of Object.keys(CHASE_VEHICLES)) {
      const sim = createChase({ vehicle, cargo: 0, heat: 10, populationTier: 'small', seed: 9, course: withTrack })
      const t = sim.course.tracks[0]
      sim.cops.length = 0; sim.traffic.length = 0
      let lastX = NaN, lastVx = NaN, worst = 0, changes = 0, was = false
      while (sim.status === 'running' && sim.player.s < t.to + 60 && sim.time < 120) {
        const P = sim.player
        const target = trackLat(t, P.s) ?? t.side * 2.5
        stepChase(sim, { steer: clampSteer((target - P.lat) * 0.6 - P.latVel * 0.25), brake: false, dump: false }, CHASE_STEP)
        useCourse(sim.course)
        // Where the car is in the world, not relative to either road.
        const x = cx(P.s) + P.lat, vx = (x - lastX) / CHASE_STEP
        if (P.s > t.to - 90) {
          if (!Number.isNaN(lastVx)) worst = Math.max(worst, Math.abs(vx - lastVx))
          if (!!P.track !== was) changes++
        }
        was = !!P.track; lastX = x; lastVx = vx
      }
      expect(changes, vehicle).toBe(1)
      // Sideways speed never changes by more than 1 m/s in a step; the snap this replaced was 6 to 9.
      expect(worst, vehicle).toBeLessThan(1)
      expect(Math.abs(sim.player.lat), vehicle).toBeLessThan(ROAD_HALF)
    }
    useCourse(CLASSIC)
  })

  it('the last stretch of a dirt road, where it runs into the highway, cannot be joined', () => {
    const c = makeCourse(withTrack), t = c.tracks[0]
    useCourse(c)
    const s = t.to - DIRT.mergeLength + 2
    const sim = createChase({ vehicle: 'workhorse', cargo: 0, heat: 10, populationTier: 'small', seed: 9, course: withTrack })
    sim.cops.length = 0; sim.traffic.length = 0
    sim.player.s = s; sim.player.lat = trackLat(t, s) as number; sim.player.v = 20
    expect(onDirtRoad(t, s, sim.player.lat)).toBe(true)
    stepChase(sim, { steer: 0, brake: false, dump: false }, CHASE_STEP)
    expect(sim.player.track).toBeNull()
    useCourse(CLASSIC)
  })

  it('a car that steers back onto the paving near the fork is back on the highway', () => {
    const sim = createChase({ vehicle: 'workhorse', cargo: 0, heat: 10, populationTier: 'small', seed: 9, course: withTrack })
    const t = sim.course.tracks[0]
    sim.cops.length = 0; sim.traffic.length = 0
    let wasOn = false, backOff = false
    while (sim.status === 'running' && sim.player.s < t.from + 170 && sim.time < 120) {
      const P = sim.player
      // Pull over onto the dirt at the fork, then change your mind.
      const target = P.s > t.from - 50 && P.s < t.from + 40 ? (trackLat(t, P.s) ?? t.side * DIRT.startLat) : 2.5 * t.side
      stepChase(sim, { steer: clampSteer((target - P.lat) * 0.6 - P.latVel * 0.25), brake: false, dump: false }, CHASE_STEP)
      if (P.track) wasOn = true
      else if (wasOn) backOff = true
    }
    expect(wasOn).toBe(true)
    expect(backOff).toBe(true)
    expect(Math.abs(sim.player.lat)).toBeLessThan(ROAD_HALF + 0.5)
  })

  it('is a real shortcut: every vehicle reaches the far end sooner by the dirt road than by the highway', () => {
    for (const vehicle of Object.keys(CHASE_VEHICLES)) {
      const dirt = driveTrack({ vehicle }, 'dirt'), road = driveTrack({ vehicle }, 'road')
      const through = (r: typeof dirt) => r.sim.time
      expect(dirt.sim.player.s).toBeGreaterThanOrEqual(dirt.t.to)
      // Timed from the stop, so the saving is diluted by the road before the fork.
      expect(through(road) - through(dirt), vehicle).toBeGreaterThan(1.5)
    }
  })

  it('the fields beside the dirt road are still slow', () => {
    const field = driveTrack({}, 'field'), dirt = driveTrack({}, 'dirt')
    expect(field.sim.time).toBeGreaterThan(dirt.sim.time * 1.15)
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
    expect(onRoad.events.some(e => e.type === 'shaken')).toBe(false)
  })

  function chaseOntoDirt(behind: number, line: 'dirt' | 'road' = 'dirt') {
    const sim = createChase({ vehicle: 'workhorse', cargo: 0, heat: 10, populationTier: 'small', seed: 9, course: withTrack })
    const t = sim.course.tracks[0]
    sim.traffic.length = 0
    const cop = sim.cops[0]
    let followed = false, farthestOut = 0
    while (sim.status === 'running' && sim.player.s < t.to - 5 && sim.time < 120) {
      const P = sim.player
      const centre = trackLat(t, P.s)
      const target = line === 'dirt' && centre !== null ? centre : 2.5 * t.side
      const push = P.track ? 0 : ddcx(P.s) * P.v * P.v * CHASE_SIM.curvePush
      const brake = !P.track && Math.abs(ddcx(P.s + 12)) * P.v * P.v * CHASE_SIM.curvePush > 17
      if (P.s < t.from + 20) { cop.s = P.s - behind; cop.v = P.v; cop.stun = 0 }
      sim.meter = 0
      stepChase(sim, { steer: clampSteer((target - P.lat) * 0.6 - P.latVel * 0.25 + push / 24), brake, dump: false }, CHASE_STEP)
      if (cop.track) followed = true
      if (trackAt(cop.s)) farthestOut = Math.max(farthestOut, Math.abs(cop.lat))
    }
    return { followed, farthestOut, gap: sim.player.s - cop.s }
  }

  it('a police car close behind follows onto the dirt; one further back keeps to the road', () => {
    const close = chaseOntoDirt(18)
    expect(close.followed).toBe(true)
    expect(close.farthestOut).toBeGreaterThan(40)
    const far = chaseOntoDirt(90)
    expect(far.followed).toBe(false)
    expect(far.farthestOut).toBeLessThan(CHASE_SIM.copLatLimit + 0.1)
    // Police left far behind drive flat out to catch up. Against a driver who stays on the highway
    // that car closes right in; the shortcut keeps it well back.
    const noShortcut = chaseOntoDirt(90, 'road')
    expect(far.gap).toBeGreaterThan(noShortcut.gap + 30)
  })
})
