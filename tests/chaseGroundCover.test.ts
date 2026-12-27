import { describe, expect, it } from 'vitest'
import { COVER, FIELD_KINDS, FIELD_LATS, fieldKind, planGroundCover, type CoverItem } from '../src/frontend/src/chase/groundcover'
import { CLASSIC, DIRT, LAT_LIMIT, ROAD_HALF, makeCourse, trackLat } from '../src/frontend/src/chase/road'
import { CHASE_STEP, createChase, stepChase } from '../src/frontend/src/chase/sim'

const roads = [CLASSIC, ...[3, 17, 90210, 424242, 7, 1001].map(makeCourse)]
const solid = (c: ReturnType<typeof planGroundCover>): CoverItem[] => [...c.bushes, ...c.shocks, ...c.rocks]

describe('ground cover', () => {
  it('is the same every time for the same road, and different on another', () => {
    expect(planGroundCover(makeCourse(55))).toEqual(planGroundCover(makeCourse(55)))
    expect(planGroundCover(makeCourse(55)).bushes).not.toEqual(planGroundCover(makeCourse(56)).bushes)
  })

  it('puts a good deal of every kind on every road, within what a phone can draw', () => {
    for (const c of roads) {
      const p = planGroundCover(c)
      expect(p.tufts.length, String(c.seed)).toBeGreaterThan(1500)
      expect(p.bushes.length, String(c.seed)).toBeGreaterThan(150)
      expect(p.shocks.length, String(c.seed)).toBeGreaterThan(60)
      expect(p.rocks.length, String(c.seed)).toBeGreaterThan(120)
      expect(p.tufts.length + p.bushes.length + p.shocks.length + p.rocks.length, String(c.seed)).toBeLessThan(6000)
    }
  })

  it('only grass grows where a car can drive, and none of it on the paving', () => {
    expect(COVER.solidFrom).toBeGreaterThan(LAT_LIMIT + 1)
    for (const c of roads) {
      const p = planGroundCover(c)
      for (const it of solid(p)) expect(Math.abs(it.lat), String(c.seed)).toBeGreaterThanOrEqual(COVER.solidFrom)
      for (const t of p.tufts) {
        expect(Math.abs(t.lat)).toBeGreaterThan(ROAD_HALF + 0.5)
        expect(Math.abs(t.lat)).toBeLessThanOrEqual(COVER.tuftTo)
      }
    }
  })

  it('nothing stands on a dirt road, and nothing solid beside one', () => {
    for (const c of roads) {
      const p = planGroundCover(c)
      for (const t of c.tracks) {
        for (const it of [...p.tufts, ...solid(p)]) {
          const mid = trackLat(t, it.s)
          if (mid !== null) expect(Math.abs(it.lat - mid), String(c.seed)).toBeGreaterThanOrEqual(DIRT.halfWidth + 0.8)
        }
      }
    }
  })

  it('leaves the town to its buildings and the roadblock verge bare', () => {
    for (const c of roads) {
      const p = planGroundCover(c)
      expect(solid(p).some(it => it.s < COVER.townUntil && Math.abs(it.lat) < COVER.townClear), String(c.seed)).toBe(false)
      const B = c.roadblock
      if (B) expect(p.tufts.some(t => Math.abs(t.s - B.s) < 50 && t.lat * B.open > 0), String(c.seed)).toBe(false)
    }
  })

  it('lists each kind nearest the road first, so drawing fewer drops the far ones', () => {
    const p = planGroundCover(CLASSIC)
    for (const list of [p.tufts, p.bushes, p.shocks, p.rocks]) {
      for (let i = 1; i < list.length; i++) expect(Math.abs(list[i].lat)).toBeGreaterThanOrEqual(Math.abs(list[i - 1].lat))
    }
  })

  it('stands shocks only in golden fields, in rows', () => {
    const p = planGroundCover(CLASSIC)
    const strip = (lat: number) => { let c = 0; while (c < FIELD_LATS.length - 2 && lat > FIELD_LATS[c + 1]) c++; return c }
    let golden = 0
    for (const k of p.shocks) if ([0, FIELD_KINDS - 1].includes(fieldKind(CLASSIC, k.s, strip(k.lat)))) golden++
    // A shock at the very edge of a field can lean over the line into the next.
    expect(golden / p.shocks.length).toBeGreaterThan(0.9)
  })

  it('colours the fields as it always did', () => {
    // The formula the renderer used before it moved here.
    for (const c of roads) {
      const shift = c.seed === null ? 0 : c.scenerySeed % 97
      for (const s of [-90, 0, 69, 70, 555, 1300]) for (let strip = 0; strip < FIELD_LATS.length - 1; strip++) {
        expect(fieldKind(c, s, strip)).toBe((((Math.floor(s / 70) * 7 + strip * 13 + shift) % 6) + 6) % 6)
      }
    }
  })

  it('changes nothing about the road or the chase', () => {
    const before = JSON.stringify(makeCourse(808).scenery)
    planGroundCover(makeCourse(808))
    expect(JSON.stringify(makeCourse(808).scenery)).toBe(before)
    const run = () => {
      const sim = createChase({ vehicle: 'roadster', cargo: 4, heat: 30, populationTier: 'medium', seed: 12 })
      for (let i = 0; i < 600; i++) stepChase(sim, { steer: Math.sin(i / 40) * 0.4, brake: false, dump: false }, CHASE_STEP)
      return [sim.player.s, sim.player.lat, sim.meter]
    }
    const a = run()
    planGroundCover(CLASSIC)
    expect(run()).toEqual(a)
  })
})
