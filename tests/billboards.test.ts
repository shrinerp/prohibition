import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import worker from '../src/index'
import { BILLBOARD_ARTWORK, BILLBOARD_LIMITS, billboardImageUrl, billboardLines, checkBillboardImage, isBillboardImageKey, validateBillboard } from '../src/game/billboards'
import { CLASSIC, makeCourse } from '../src/frontend/src/chase/road'
import { BOARDS, planRoadside, type PlacedBoard } from '../src/frontend/src/chase/roadside'
import { readPlacedBoards } from '../src/frontend/src/chase/placed'
import { billboardFormMissing } from '../src/frontend/src/components/adminBillboardForm'

const courses = [CLASSIC, ...Array.from({ length: 40 }, (_, i) => makeCourse(i + 1))]
const placed = (n: number): PlacedBoard[] =>
  Array.from({ length: n }, (_, i) => ({ id: i + 1, style: 'advert' as const, lines: [`SPONSOR NUMBER ${i + 1}`] }))

describe('billboards: what an admin may paint', () => {
  const good = { sponsor: ' Acme  Tonic Co. ', style: 'advert', lines: ['  acme   tonic ', '', 'ask for it by name'], active: true }

  it('tidies a board: capitals, single spaces, blank lines closed up', () => {
    const r = validateBillboard(good)
    expect(r).toEqual({ ok: true, value: { sponsor: 'Acme Tonic Co.', style: 'advert', lines: ['ACME TONIC', 'ASK FOR IT BY NAME'], imageKey: null, slot: null, active: true } })
  })

  it('a board is shown unless it is switched off', () => {
    const on = validateBillboard({ ...good, active: undefined })
    const off = validateBillboard({ ...good, active: false })
    expect(on.ok && on.value.active).toBe(true)
    expect(off.ok && off.value.active).toBe(false)
  })

  it('turns away a board with no sponsor, no text, an unknown style, too many lines or a line too long', () => {
    const long = 'X'.repeat(BILLBOARD_LIMITS.maxLineLength + 1)
    for (const bad of [
      null, 'nonsense', { ...good, sponsor: '  ' }, { ...good, sponsor: 'S'.repeat(BILLBOARD_LIMITS.maxSponsorLength + 1) },
      { ...good, style: 'neon' }, { ...good, style: undefined }, { ...good, lines: [] }, { ...good, lines: ['', '  '] },
      { ...good, lines: 'ACME' }, { ...good, lines: ['A', 'B', 'C', 'D'] }, { ...good, lines: [long] }, { ...good, lines: [42] },
    ]) {
      const r = validateBillboard(bad)
      expect(r.ok, JSON.stringify(bad)).toBe(false)
      if (!r.ok) expect(r.message.length).toBeGreaterThan(0)
    }
    expect(validateBillboard({ ...good, lines: ['X'.repeat(BILLBOARD_LIMITS.maxLineLength)] }).ok).toBe(true)
  })

  it('a board can be given a spot along the road, or left to go anywhere', () => {
    const at = (slot: unknown) => validateBillboard({ ...good, slot })
    for (const none of [undefined, null, '']) { const r = at(none); expect(r.ok && r.value.slot).toBe(null) }
    for (let n = 1; n <= BILLBOARD_LIMITS.maxSlot; n++) { const r = at(n); expect(r.ok && r.value.slot).toBe(n) }
    for (const bad of [0, -1, BILLBOARD_LIMITS.maxSlot + 1, 1.5, '2', NaN, true]) expect(at(bad).ok, String(bad)).toBe(false)
    const art = validateBillboard({ sponsor: 'Acme', imageKey: 'boards/0f8fad5b-d9cb-469f-a165-70867728950e.png', slot: 3 })
    expect(art.ok && art.value.slot).toBe(3)
  })

  it('reads the lines of a stored board top to bottom', () => {
    expect(billboardLines({ line1: 'A', line2: null, line3: null })).toEqual(['A'])
    expect(billboardLines({ line1: 'A', line2: 'B', line3: 'C' })).toEqual(['A', 'B', 'C'])
  })

  it('the migration creates the table the routes use', () => {
    const sql = readFileSync(join(__dirname, '../migrations/0049_billboards.sql'), 'utf-8')
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS billboards')
    expect(readFileSync(join(__dirname, '../migrations/0050_billboard_slot.sql'), 'utf-8')).toContain('ADD COLUMN slot')
    for (const col of ['sponsor', 'style', 'line1', 'line2', 'line3', 'image_key', 'active']) expect(sql).toContain(col)
  })
})

describe('billboards: a sponsor\'s artwork', () => {
  const KEY = 'boards/0f8fad5b-d9cb-469f-a165-70867728950e.png'
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])
  const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46])
  const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50])

  it('a board with artwork needs no lettering and keeps none', () => {
    expect(validateBillboard({ sponsor: 'Acme', imageKey: KEY })).toEqual({
      ok: true, value: { sponsor: 'Acme', style: 'advert', lines: [], imageKey: KEY, slot: null, active: true },
    })
    const both = validateBillboard({ sponsor: 'Acme', style: 'law', lines: ['IGNORED'], imageKey: KEY, active: false })
    expect(both.ok && both.value).toEqual({ sponsor: 'Acme', style: 'advert', lines: [], imageKey: KEY, slot: null, active: false })
  })

  it('a board with neither is turned away, and so is artwork from anywhere but the bucket', () => {
    expect(validateBillboard({ sponsor: 'Acme', style: 'advert', lines: [], imageKey: null }).ok).toBe(false)
    for (const key of ['https://example.com/logo.png', '../secrets.png', 'boards/logo.png', 'boards/0f8fad5b-d9cb-469f-a165-70867728950e.svg', `${KEY}/../x`, 42]) {
      expect(validateBillboard({ sponsor: 'Acme', imageKey: key }).ok, String(key)).toBe(false)
      expect(isBillboardImageKey(key)).toBe(false)
    }
    expect(isBillboardImageKey(KEY)).toBe(true)
  })

  it('artwork is served from an address made only of its own name', () => {
    expect(billboardImageUrl(KEY)).toBe('/api/public/billboards/image/0f8fad5b-d9cb-469f-a165-70867728950e.png')
  })

  it('takes PNG, JPEG and WebP pictures, and says which ending to store each under', () => {
    expect(checkBillboardImage('image/png', PNG)).toEqual({ ok: true, ext: 'png' })
    expect(checkBillboardImage('image/jpeg', JPG)).toEqual({ ok: true, ext: 'jpg' })
    expect(checkBillboardImage('IMAGE/WEBP; charset=binary', WEBP)).toEqual({ ok: true, ext: 'webp' })
  })

  it('turns away other kinds of file, files that are not what they claim, and files too big or empty', () => {
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')
    const big = new Uint8Array(BILLBOARD_ARTWORK.maxBytes + 1); big.set(PNG)
    for (const [type, data] of [
      ['image/svg+xml', svg], ['image/gif', PNG], ['text/html', PNG], [null, PNG], ['image/png', svg],
      ['image/png', JPG], ['image/jpeg', PNG], ['image/webp', PNG], ['image/png', new Uint8Array(0)], ['image/png', big],
    ] as const) {
      const r = checkBillboardImage(type, data)
      expect(r.ok, `${type} ${data.length}`).toBe(false)
      if (!r.ok) expect(r.message.length).toBeGreaterThan(0)
    }
  })

  it('what the sponsor is asked for is twice as wide as tall, like the board', () => {
    expect(BILLBOARD_ARTWORK.width / BILLBOARD_ARTWORK.height).toBe(2)
    expect(BILLBOARD_ARTWORK.minWidth / BILLBOARD_ARTWORK.minHeight).toBe(2)
  })
})

describe('billboards: beside the road', () => {
  it('with none placed the road is exactly as it was', () => {
    for (const c of courses) expect(planRoadside(c, 7, true, [])).toEqual(planRoadside(c, 7, true))
  })

  it('placing boards never moves a board or a still', () => {
    for (const c of courses) {
      const before = planRoadside(c, 7, true), after = planRoadside(c, 7, true, placed(3))
      expect(after.billboards.map(b => [b.s, b.side, b.lat])).toEqual(before.billboards.map(b => [b.s, b.side, b.lat]))
      expect(after.stills).toEqual(before.stills)
    }
  })

  it('a placed board is on every road, ahead of the game\'s own', () => {
    for (const c of courses) {
      for (const jump of [true, false]) {
        const plan = planRoadside(c, 5, jump, placed(1))
        expect(plan.billboards[0].placedId, String(c.seed)).toBe(1)
        expect(plan.billboards[0].lines).toEqual(['SPONSOR NUMBER 1'])
        for (const b of plan.billboards.slice(1)) {
          expect(b.placedId).toBeUndefined()
          expect(BOARDS.some(h => h.lines === b.lines)).toBe(true)
        }
      }
    }
  })

  it('a board with artwork carries it to the road; a lettered one carries none', () => {
    const art = '/api/public/billboards/image/0f8fad5b-d9cb-469f-a165-70867728950e.png'
    const plan = planRoadside(CLASSIC, 5, false, [{ id: 1, style: 'advert', lines: [], image: art }, { id: 2, style: 'law', lines: ['NOTICE'] }])
    const byId = (id: number) => plan.billboards.find(b => b.placedId === id)!
    expect(byId(1).image).toBe(art)
    expect('image' in byId(2)).toBe(false)
    expect(plan.billboards.filter(b => b.placedId === undefined).every(b => !('image' in b))).toBe(true)
  })

  it('no placed board is shown twice in one chase, and the game\'s own fill what is left', () => {
    for (const c of courses) {
      const plan = planRoadside(c, 9, true, placed(2))
      const ids = plan.billboards.map(b => b.placedId).filter(id => id !== undefined)
      expect(new Set(ids).size).toBe(ids.length)
      expect(ids.length).toBe(Math.min(2, plan.billboards.length))
    }
  })

  it('when more are placed than a road has room for, every board still gets its turn', () => {
    const seen = new Map<number, number>()
    for (let seed = 1; seed <= 60; seed++) {
      const plan = planRoadside(CLASSIC, seed, true, placed(20))
      expect(plan.billboards.every(b => b.placedId !== undefined)).toBe(true)
      for (const b of plan.billboards) seen.set(b.placedId!, (seen.get(b.placedId!) ?? 0) + 1)
    }
    expect(seen.size).toBe(20)
    // Roughly even: nobody's board is shown several times as often as anybody else's.
    const counts = [...seen.values()]
    expect(Math.max(...counts) / Math.min(...counts)).toBeLessThan(4)
  })

  it('a board given a spot stands at that spot on every road that has it', () => {
    for (const c of courses) {
      for (const seed of [1, 2, 3]) {
        const plan = planRoadside(c, seed, true, [{ id: 7, style: 'law', lines: ['PINNED'], slot: 2 }, ...placed(2)])
        const where = plan.billboards.findIndex(b => b.placedId === 7)
        // Always shown; at spot 2 when the road has one, and otherwise wherever there is room.
        expect(where, String(c.seed)).toBeGreaterThanOrEqual(0)
        if (plan.billboards.length >= 2) expect(where, String(c.seed)).toBe(1)
      }
    }
  })

  it('the first spot can be held for one board while the rest go round it', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const plan = planRoadside(CLASSIC, seed, false, [...placed(3), { id: 9, style: 'advert', lines: ['FIRST OUT OF TOWN'], slot: 1 }])
      expect(plan.billboards[0].placedId).toBe(9)
      expect(plan.billboards.slice(1, 4).map(b => b.placedId).sort()).toEqual([1, 2, 3])
    }
  })

  it('a spot with nobody given to it goes to a board with no spot, then to the game\'s own', () => {
    const plan = planRoadside(CLASSIC, 4, false, [{ id: 1, style: 'law', lines: ['THIRD'], slot: 3 }, { id: 2, style: 'law', lines: ['ANYWHERE'] }])
    expect(plan.billboards.map(b => b.placedId ?? null).slice(0, 4)).toEqual([2, null, 1, null])
  })

  it('two boards given the same spot take turns at it, and the other is still shown', () => {
    const held = new Map<number, number>()
    for (let seed = 1; seed <= 80; seed++) {
      const plan = planRoadside(CLASSIC, seed, false, [{ id: 1, style: 'law', lines: ['ONE'], slot: 1 }, { id: 2, style: 'law', lines: ['TWO'], slot: 1 }])
      const first = plan.billboards[0].placedId!
      held.set(first, (held.get(first) ?? 0) + 1)
      expect(plan.billboards.map(b => b.placedId).filter(Boolean).sort()).toEqual([1, 2])
    }
    expect(held.get(1)).toBeGreaterThan(20)
    expect(held.get(2)).toBeGreaterThan(20)
  })

  it('giving boards spots never moves a board or a still', () => {
    const pinned: PlacedBoard[] = [{ id: 1, style: 'law', lines: ['A'], slot: 4 }, { id: 2, style: 'law', lines: ['B'], slot: 1 }, { id: 3, style: 'law', lines: ['C'], slot: 99 }]
    for (const c of courses) {
      const before = planRoadside(c, 7, true), after = planRoadside(c, 7, true, pinned)
      expect(after.billboards.map(b => [b.s, b.side, b.lat])).toEqual(before.billboards.map(b => [b.s, b.side, b.lat]))
      expect(after.stills).toEqual(before.stills)
      expect(after.billboards.filter(b => b.placedId).length).toBe(Math.min(3, after.billboards.length))
    }
  })

  it('the same chase always shows the same placed boards', () => {
    expect(planRoadside(CLASSIC, 3, true, placed(20))).toEqual(planRoadside(CLASSIC, 3, true, placed(20)))
  })
})

describe('billboards: what the game accepts from the server', () => {
  it('keeps well-formed boards and drops the rest', () => {
    const boards = readPlacedBoards({ success: true, data: { billboards: [
      { id: 1, style: 'law', lines: ['NOTICE', 'KEEP OUT'], slot: 2 },
      { id: 2, style: 'neon', lines: ['ODD STYLE'], slot: 'first' },
      { id: 3, style: 'advert', lines: ['A', 'B', 'C', 'D'], slot: 0 },
      { id: 'x', style: 'advert', lines: ['NO ID'] },
      { id: 5, style: 'advert', lines: [] },
      { id: 6, style: 'advert', lines: [7, ' '] },
      { id: 7, style: 'advert', lines: [], image: '/api/public/billboards/image/0f8fad5b-d9cb-469f-a165-70867728950e.webp' },
      { id: 8, style: 'advert', lines: ['HAS BOTH'], image: 'https://elsewhere.example/logo.png' },
      { id: 9, style: 'advert', lines: [], image: 'https://elsewhere.example/logo.png' },
      { id: 10, style: 'advert', image: '/api/public/billboards/image/../../admin/users' },
      null,
    ] } })
    expect(boards).toEqual([
      { id: 1, style: 'law', lines: ['NOTICE', 'KEEP OUT'], slot: 2 },
      { id: 2, style: 'advert', lines: ['ODD STYLE'] },
      { id: 3, style: 'advert', lines: ['A', 'B', 'C'] },
      { id: 7, style: 'advert', lines: [], image: '/api/public/billboards/image/0f8fad5b-d9cb-469f-a165-70867728950e.webp' },
      // Artwork from anywhere else is never fetched; the lettering is kept if there is any.
      { id: 8, style: 'advert', lines: ['HAS BOTH'] },
    ])
  })

  it('an answer that is not a list of boards means none', () => {
    for (const junk of [null, undefined, 'oops', {}, { data: {} }, { data: { billboards: 'x' } }]) expect(readPlacedBoards(junk)).toEqual([])
  })
})

describe('billboards: routes', () => {
  const KEY = 'boards/0f8fad5b-d9cb-469f-a165-70867728950e.png'
  const rows = [
    { id: 1, style: 'advert', line1: 'ACME TONIC', line2: 'ASK FOR IT BY NAME', line3: null, image_key: null, slot: 2 },
    { id: 2, style: 'law', line1: 'NOTICE', line2: null, line3: null, image_key: null, slot: null },
    { id: 3, style: 'advert', line1: null, line2: null, line3: null, image_key: KEY, slot: null },
  ]
  const queries: string[] = []
  const asked: string[] = []
  const env = {
    PROHIBITIONDB: { prepare: (sql: string) => { queries.push(sql); return { all: async () => ({ results: rows }) } } },
    BILLBOARD_IMAGES: { get: async (key: string) => {
      asked.push(key)
      return key === KEY ? { body: new Uint8Array([1, 2, 3]), httpMetadata: { contentType: 'image/png' }, httpEtag: '"abc"' } : null
    } },
    ASSETS: { fetch: async () => new Response('', { status: 404 }) },
  } as any
  const ctx = { waitUntil: () => {} } as any

  it('anyone can read the boards that are showing, without learning who paid for them', async () => {
    const res = await worker.fetch(new Request('http://localhost/api/public/billboards'), env, ctx)
    expect(res.status).toBe(200)
    const body = await res.json() as any
    expect(body.data.billboards).toEqual([
      { id: 1, style: 'advert', lines: ['ACME TONIC', 'ASK FOR IT BY NAME'], image: null, slot: 2 },
      { id: 2, style: 'law', lines: ['NOTICE'], image: null, slot: null },
      { id: 3, style: 'advert', lines: [], image: '/api/public/billboards/image/0f8fad5b-d9cb-469f-a165-70867728950e.png', slot: null },
    ])
    expect(queries.at(-1)).toContain('active = 1')
    expect(queries.at(-1)).not.toContain('sponsor')
    // What the server sends is what the game accepts.
    expect(readPlacedBoards(body).map(b => [b.id, b.slot])).toEqual([[1, 2], [2, undefined], [3, undefined]])
  })

  it('serves artwork as a picture that never changes', async () => {
    const res = await worker.fetch(new Request('http://localhost/api/public/billboards/image/0f8fad5b-d9cb-469f-a165-70867728950e.png'), env, ctx)
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('image/png')
    expect(res.headers.get('Cache-Control')).toContain('immutable')
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff')
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]))
  })

  it('reads nothing from the bucket but artwork', async () => {
    asked.length = 0
    for (const name of ['secrets.txt', '0f8fad5b-d9cb-469f-a165-70867728950e.svg', '..%2Fother%2Ffile.png', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.png']) {
      const res = await worker.fetch(new Request(`http://localhost/api/public/billboards/image/${name}`), env, ctx)
      expect(res.status, name).toBe(404)
    }
    // Only the last is even the right shape to look for.
    expect(asked).toEqual(['boards/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.png'])
  })

  it('without a bucket there is no artwork, and nothing breaks', async () => {
    const res = await worker.fetch(new Request('http://localhost/api/public/billboards/image/0f8fad5b-d9cb-469f-a165-70867728950e.png'), { ...env, BILLBOARD_IMAGES: undefined }, ctx)
    expect(res.status).toBe(404)
  })

  it('placing, changing and taking down boards needs a signed-in admin', async () => {
    for (const [method, path] of [['GET', ''], ['POST', ''], ['POST', '/image'], ['PATCH', '/1'], ['DELETE', '/1']]) {
      const res = await worker.fetch(new Request(`http://localhost/api/admin/billboards${path}`, { method }), env, ctx)
      expect(res.status, `${method} ${path}`).toBe(401)
    }
  })
})

describe('billboards: what the admin form says is missing', () => {
  const base = { kind: 'lettering' as const, sponsor: 'Acme', lines: ['ACME', '', ''], hasArtwork: false, maxLine: 28 }

  it('says nothing when the board is ready', () => {
    expect(billboardFormMissing(base)).toBe('')
    expect(billboardFormMissing({ ...base, kind: 'artwork', lines: ['', '', ''], hasArtwork: true })).toBe('')
  })

  it('artwork picked but no sponsor: asks for the sponsor name', () => {
    expect(billboardFormMissing({ ...base, kind: 'artwork', sponsor: '  ', hasArtwork: true })).toMatch(/sponsor name/i)
    expect(billboardFormMissing({ ...base, sponsor: '' })).toMatch(/sponsor name/i)
  })

  it('asks for what goes on the board before it asks for the sponsor', () => {
    expect(billboardFormMissing({ ...base, kind: 'artwork', sponsor: '' })).toMatch(/artwork/i)
    expect(billboardFormMissing({ ...base, sponsor: '', lines: ['', ' ', ''] })).toMatch(/top line/i)
    expect(billboardFormMissing({ ...base, lines: ['X'.repeat(29)] })).toMatch(/28/)
  })

  it('lettering left in the form does not stand in for artwork, nor artwork for lettering', () => {
    expect(billboardFormMissing({ ...base, kind: 'artwork' })).toMatch(/artwork/i)
    expect(billboardFormMissing({ ...base, lines: ['', '', ''], hasArtwork: true })).toMatch(/top line/i)
  })
})
