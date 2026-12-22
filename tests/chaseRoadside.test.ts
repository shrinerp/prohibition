import { describe, expect, it } from 'vitest'
import { JUMP } from '../src/frontend/src/chase/jump'
import { CLASSIC, LAT_LIMIT, RUN, makeCourse } from '../src/frontend/src/chase/road'
import { BOARDS, ROADSIDE, ROADSIDE_NEAREST, planRoadside } from '../src/frontend/src/chase/roadside'
import { CHASE_STEP, createChase, stepChase } from '../src/frontend/src/chase/sim'

const courses = Array.from({ length: 40 }, (_, i) => makeCourse(i + 1))

describe('roadside: billboards and stills', () => {
  it('every road has at least one billboard and one still; a road with room has several', () => {
    let boards = 0
    for (const c of [CLASSIC, ...courses]) {
      const plan = planRoadside(c, 7, true)
      // A road with both a shortcut and a river has little verge left over.
      expect(plan.billboards.length, String(c.seed)).toBeGreaterThanOrEqual(1)
      expect(plan.stills.length, String(c.seed)).toBeGreaterThanOrEqual(1)
      boards += plan.billboards.length
    }
    expect(boards / (courses.length + 1)).toBeGreaterThan(2.5)
    expect(planRoadside(CLASSIC, 7, false).billboards.length).toBeGreaterThanOrEqual(4)
  })

  it('the same road and seed give the same roadside; another seed gives the fixed road different boards', () => {
    expect(planRoadside(CLASSIC, 7, false)).toEqual(planRoadside(CLASSIC, 7, false))
    const texts = (seed: number) => planRoadside(CLASSIC, seed, false).billboards.map(b => b.lines[0]).join('|')
    expect(new Set([1, 2, 3, 4, 5, 6].map(texts)).size).toBeGreaterThan(3)
  })

  it('no board is shown twice in one chase', () => {
    for (const c of [CLASSIC, ...courses]) {
      const first = planRoadside(c, 3, true).billboards.map(b => b.lines.join(' '))
      expect(new Set(first).size, String(c.seed)).toBe(first.length)
    }
  })

  it('everything stands past the ditch, where no car can reach it', () => {
    expect(ROADSIDE_NEAREST).toBeGreaterThan(LAT_LIMIT)
    for (const c of [CLASSIC, ...courses]) {
      const plan = planRoadside(c, 11, true)
      for (const b of plan.billboards) expect(Math.abs(b.lat) - ROADSIDE.boardHalfWidth).toBeGreaterThan(LAT_LIMIT)
      for (const s of plan.stills) expect(Math.abs(s.lat) - 4).toBeGreaterThan(LAT_LIMIT)
    }
  })

  it('nothing stands in the town, past the county line, on the dirt road\'s side of a shortcut or by the river', () => {
    for (const c of courses) {
      const plan = planRoadside(c, 5, true)
      for (const item of [...plan.billboards, ...plan.stills]) {
        const where = `${c.seed} at ${item.s}`
        expect(item.s).toBeGreaterThanOrEqual(ROADSIDE.from)
        expect(item.s).toBeLessThan(RUN - 40)
        for (const t of c.tracks) {
          const beside = item.s > t.from - 100 && item.s < t.to + 20
          // Only the outside of the bend, and not among the signs at the fork.
          if (beside) expect(Math.sign(item.lat), where).toBe(-t.side)
          expect(item.s > t.from - 100 && item.s < t.from, where).toBe(false)
        }
        if (c.jumpLip !== null) expect(item.s < c.jumpLip - 200 || item.s > c.jumpLip + JUMP.gap + JUMP.rampLength + 30, where).toBe(true)
      }
    }
  })

  it('some stills have been raided and some are still working', () => {
    const all = courses.flatMap(c => planRoadside(c, 9, true).stills)
    expect(all.some(s => s.raided)).toBe(true)
    expect(all.some(s => !s.raided)).toBe(true)
  })

  it('every board fits: one to three short lines', () => {
    for (const b of BOARDS) {
      expect(b.lines.length).toBeGreaterThanOrEqual(1)
      expect(b.lines.length).toBeLessThanOrEqual(3)
      for (const line of b.lines) expect(line.length, line).toBeLessThanOrEqual(28)
    }
  })

  it('the roadside is scenery only: planning it does not change a chase', () => {
    const run = (plan: boolean) => {
      const sim = createChase({ vehicle: 'workhorse', cargo: 6, heat: 30, populationTier: 'small', seed: 21, course: 4 })
      if (plan) planRoadside(sim.course, sim.params.seed, true)
      for (let i = 0; i < 1200; i++) stepChase(sim, { steer: Math.sin(i / 40) * 0.4, brake: false, dump: false }, CHASE_STEP)
      return [sim.player.s, sim.player.lat, sim.player.cargo, sim.cops.map(c => c.s)]
    }
    expect(run(true)).toEqual(run(false))
  })
})
