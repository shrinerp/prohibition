import { Hono } from 'hono'
import type { Env } from '../index'
import type { AdminVariables } from '../middleware/adminAuth'
import { adminAuth } from '../middleware/adminAuth'
import { sendPushToUser } from '../services/webPush'
import { BILLBOARD_ARTWORK, billboardImageUrl, billboardLines, checkBillboardImage, validateBillboard, type BillboardRow } from '../game/billboards'

export const adminRouter = new Hono<{ Bindings: Env; Variables: AdminVariables }>()

adminRouter.use('*', adminAuth)

const SEASON_NAMES = ['Spring', 'Summer', 'Autumn', 'Winter']
const GAME_START_YEAR = 1921
function seasonLabel(s: number) {
  const year  = GAME_START_YEAR + Math.floor((s - 1) / 4)
  const name  = SEASON_NAMES[(s - 1) % 4]
  return `${name} ${year}`
}

// ── List all games ────────────────────────────────────────────────────────────
adminRouter.get('/games', async (c) => {
  const { results } = await c.env.PROHIBITIONDB.prepare(
    `SELECT g.id, g.game_name, g.status, g.current_season, g.created_at,
            COUNT(gp.id) AS player_count
     FROM games g
     LEFT JOIN game_players gp ON gp.game_id = g.id
     GROUP BY g.id
     ORDER BY g.created_at DESC`
  ).all<{ id: string; game_name: string | null; status: string; current_season: number; created_at: string; player_count: number }>()

  return c.json({
    success: true,
    games: results.map(g => ({
      id:           g.id,
      name:         g.game_name ?? `Game ${g.id.slice(0, 6)}`,
      status:       g.status,
      season:       g.current_season,
      seasonLabel:  seasonLabel(g.current_season),
      playerCount:  g.player_count,
      createdAt:    g.created_at,
    }))
  })
})

// ── Get game players ──────────────────────────────────────────────────────────
adminRouter.get('/games/:id/players', async (c) => {
  const gameId = c.req.param('id')
  const { results } = await c.env.PROHIBITIONDB.prepare(
    `SELECT gp.id, gp.display_name, gp.character_class, gp.vehicle, gp.cash, gp.heat,
            gp.turn_order, gp.is_npc, gp.jail_until_season,
            u.email
     FROM game_players gp
     LEFT JOIN users u ON gp.user_id = u.id
     WHERE gp.game_id = ?
     ORDER BY gp.turn_order`
  ).bind(gameId).all<{
    id: number; display_name: string | null; character_class: string; vehicle: string
    cash: number; heat: number; turn_order: number; is_npc: number
    jail_until_season: number | null; email: string | null
  }>()

  return c.json({ success: true, players: results })
})

// ── Edit game (season, status) ────────────────────────────────────────────────
adminRouter.patch('/games/:id', async (c) => {
  const gameId = c.req.param('id')
  const body   = await c.req.json<{ season?: number; status?: string; name?: string }>()

  const game = await c.env.PROHIBITIONDB.prepare(
    `SELECT id FROM games WHERE id = ?`
  ).bind(gameId).first()
  if (!game) return c.json({ success: false, message: 'Game not found' }, 404)

  const updates: string[] = []
  const values: unknown[] = []

  if (body.season != null && body.season >= 1) {
    updates.push('current_season = ?')
    values.push(Math.floor(body.season))
  }
  if (body.status && ['lobby', 'active', 'ended'].includes(body.status)) {
    updates.push('status = ?')
    values.push(body.status)
  }
  if (body.name !== undefined) {
    updates.push('game_name = ?')
    values.push(body.name || null)
  }

  if (updates.length === 0) return c.json({ success: false, message: 'Nothing to update' }, 400)

  values.push(gameId)
  await c.env.PROHIBITIONDB.prepare(
    `UPDATE games SET ${updates.join(', ')} WHERE id = ?`
  ).bind(...values).run()

  return c.json({ success: true })
})

// ── Delete game (cascades via FK) ─────────────────────────────────────────────
adminRouter.delete('/games/:id', async (c) => {
  const gameId = c.req.param('id')

  // Delete in dependency order:
  // 1. Leaf tables referencing game_players (no city refs)
  // 2. Tables referencing game_cities (distilleries, city_inventory, market_prices, roads)
  // 3. game_players (refs game_cities via home_city_id/current_city_id — must go before game_cities)
  // 4. game_cities, year_events
  // 5. games
  const db = c.env.PROHIBITIONDB
  await db.batch([
    db.prepare(`DELETE FROM npc_state        WHERE player_id IN (SELECT id FROM game_players WHERE game_id = ?)`).bind(gameId),
    db.prepare(`DELETE FROM heat_history      WHERE player_id IN (SELECT id FROM game_players WHERE game_id = ?)`).bind(gameId),
    db.prepare(`DELETE FROM jail_sentences    WHERE player_id IN (SELECT id FROM game_players WHERE game_id = ?)`).bind(gameId),
    db.prepare(`DELETE FROM inventory         WHERE player_id IN (SELECT id FROM game_players WHERE game_id = ?)`).bind(gameId),
    db.prepare(`DELETE FROM vehicle_inventory WHERE vehicle_id IN (SELECT id FROM vehicles WHERE player_id IN (SELECT id FROM game_players WHERE game_id = ?))`).bind(gameId),
    db.prepare(`DELETE FROM vehicles          WHERE player_id IN (SELECT id FROM game_players WHERE game_id = ?)`).bind(gameId),
    db.prepare(`DELETE FROM turns             WHERE game_id = ?`).bind(gameId),
    db.prepare(`DELETE FROM distilleries      WHERE player_id IN (SELECT id FROM game_players WHERE game_id = ?)`).bind(gameId),
    db.prepare(`DELETE FROM city_inventory    WHERE game_id = ?`).bind(gameId),
    db.prepare(`DELETE FROM market_prices     WHERE game_id = ?`).bind(gameId),
    db.prepare(`DELETE FROM alliance_chat     WHERE alliance_id IN (SELECT id FROM alliances WHERE game_id = ?)`).bind(gameId),
    db.prepare(`DELETE FROM alliances         WHERE game_id = ?`).bind(gameId),
    db.prepare(`DELETE FROM traps             WHERE game_id = ?`).bind(gameId),
    db.prepare(`DELETE FROM city_stashes      WHERE game_id = ?`).bind(gameId),
    db.prepare(`DELETE FROM game_messages     WHERE game_id = ?`).bind(gameId),
    db.prepare(`DELETE FROM roads             WHERE game_id = ?`).bind(gameId),
    db.prepare(`DELETE FROM game_players      WHERE game_id = ?`).bind(gameId),
    db.prepare(`DELETE FROM game_cities       WHERE game_id = ?`).bind(gameId),
    db.prepare(`DELETE FROM year_events       WHERE game_id = ?`).bind(gameId),
    db.prepare(`DELETE FROM games             WHERE id      = ?`).bind(gameId),
  ])

  return c.json({ success: true })
})

// ── Remove a player from a game ───────────────────────────────────────────────
adminRouter.delete('/games/:id/players/:playerId', async (c) => {
  const playerId = Number(c.req.param('playerId'))

  await c.env.PROHIBITIONDB.batch([
    c.env.PROHIBITIONDB.prepare(`DELETE FROM npc_state      WHERE player_id = ?`).bind(playerId),
    c.env.PROHIBITIONDB.prepare(`DELETE FROM heat_history   WHERE player_id = ?`).bind(playerId),
    c.env.PROHIBITIONDB.prepare(`DELETE FROM jail_sentences WHERE player_id = ?`).bind(playerId),
    c.env.PROHIBITIONDB.prepare(`DELETE FROM distilleries   WHERE player_id = ?`).bind(playerId),
    c.env.PROHIBITIONDB.prepare(`DELETE FROM inventory      WHERE player_id = ?`).bind(playerId),
    c.env.PROHIBITIONDB.prepare(`DELETE FROM vehicle_inventory WHERE vehicle_id IN (SELECT id FROM vehicles WHERE player_id = ?)`).bind(playerId),
    c.env.PROHIBITIONDB.prepare(`DELETE FROM vehicles       WHERE player_id = ?`).bind(playerId),
    c.env.PROHIBITIONDB.prepare(`DELETE FROM turns          WHERE player_id = ?`).bind(playerId),
    c.env.PROHIBITIONDB.prepare(`DELETE FROM game_players   WHERE id        = ?`).bind(playerId),
  ])

  return c.json({ success: true })
})

// ── Edit a player ─────────────────────────────────────────────────────────────
adminRouter.patch('/games/:id/players/:playerId', async (c) => {
  const playerId = Number(c.req.param('playerId'))
  const body = await c.req.json<{ cash?: number; heat?: number; vehicle?: string; jailUntilSeason?: number | null }>()

  const updates: string[] = []
  const values: unknown[] = []

  if (body.cash != null)   { updates.push('cash = ?');               values.push(Math.max(0, body.cash)) }
  if (body.heat != null)   { updates.push('heat = ?');               values.push(Math.min(100, Math.max(0, body.heat))) }
  if (body.vehicle)        { updates.push('vehicle = ?');            values.push(body.vehicle) }
  if ('jailUntilSeason' in body) { updates.push('jail_until_season = ?'); values.push(body.jailUntilSeason ?? null) }

  if (updates.length === 0) return c.json({ success: false, message: 'Nothing to update' }, 400)

  values.push(playerId)
  await c.env.PROHIBITIONDB.prepare(
    `UPDATE game_players SET ${updates.join(', ')} WHERE id = ?`
  ).bind(...values).run()

  return c.json({ success: true })
})

// ── List all users ────────────────────────────────────────────────────────────
adminRouter.get('/users', async (c) => {
  const { results } = await c.env.PROHIBITIONDB.prepare(
    `SELECT u.id, u.email, u.created_at,
            COUNT(DISTINCT gp.game_id) AS games_count,
            MAX(gp.last_seen_at)       AS last_seen_at
     FROM users u
     LEFT JOIN game_players gp ON gp.user_id = u.id AND gp.is_npc = 0
     GROUP BY u.id
     ORDER BY u.created_at DESC`
  ).all<{ id: number; email: string; created_at: string; games_count: number; last_seen_at: number | null }>()

  return c.json({ success: true, users: results })
})

// ── Test push notification (sends to the calling admin user) ──────────────────
adminRouter.post('/test-push', async (c) => {
  const userId = c.get('userId')
  const { url } = await c.req.json<{ url?: string }>().catch(() => ({ url: undefined }))

  const targetUrl = url?.trim() || 'https://game.prohibitioner.com/games'

  const { results: subs } = await c.env.PROHIBITIONDB.prepare(
    `SELECT id FROM push_subscriptions WHERE user_id = ?`
  ).bind(userId).all<{ id: number }>()

  if (!subs.length) {
    return c.json({ success: false, message: 'No push subscriptions found for your account', subscriptionCount: 0 })
  }

  await sendPushToUser(
    c.env.PROHIBITIONDB,
    userId,
    { title: 'Test notification', body: 'Push notifications are working!', url: targetUrl },
    c.env,
  )

  return c.json({ success: true, message: `Sent to ${subs.length} subscription(s)`, subscriptionCount: subs.length, url: targetUrl })
})

// ── Cloudflare zone analytics ─────────────────────────────────────────────────
adminRouter.get('/analytics', async (c) => {
  const days = Math.min(30, Math.max(1, parseInt(c.req.query('days') ?? '7', 10)))
  const end   = new Date()
  const start = new Date(end.getTime() - days * 24 * 60 * 60 * 1000)

  const useHourly  = days === 1
  const groupField = useHourly ? 'httpRequests1hGroups' : 'httpRequests1dGroups'
  const dimField   = useHourly ? 'datetime' : 'date'
  const gteKey     = useHourly ? 'datetime_geq' : 'date_geq'
  const lteKey     = useHourly ? 'datetime_leq' : 'date_leq'
  const gteVal     = useHourly ? start.toISOString() : start.toISOString().slice(0, 10)
  const lteVal     = useHourly ? end.toISOString()   : end.toISOString().slice(0, 10)

  const query = `{
    viewer {
      zones(filter: { zoneTag: "${c.env.CF_ZONE_ID}" }) {
        ${groupField}(
          orderBy: [${dimField}_ASC]
          limit: 31
          filter: { ${gteKey}: "${gteVal}", ${lteKey}: "${lteVal}" }
        ) {
          dimensions { ${dimField} }
          sum { requests bytes cachedRequests cachedBytes pageViews threats }
          uniq { uniques }
        }
      }
    }
  }`

  const resp = await fetch('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${c.env.CF_API_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  })

  if (!resp.ok) return c.json({ success: false, message: `Cloudflare API error: ${resp.status}` }, 502)

  const json = await resp.json<{
    data?: { viewer: { zones: Array<Record<string, unknown[]>> } }
    errors?: { message: string }[]
  }>()

  if (json.errors?.length) {
    return c.json({ success: false, message: json.errors[0].message }, 502)
  }

  type CFRow = {
    dimensions: Record<string, string>
    sum: { requests: number; bytes: number; cachedRequests: number; cachedBytes: number; pageViews: number; threats: number }
    uniq: { uniques: number }
  }

  const rows = (json.data?.viewer?.zones?.[0]?.[groupField] ?? []) as CFRow[]

  const zero = { requests: 0, bytes: 0, cachedRequests: 0, cachedBytes: 0, pageViews: 0, threats: 0, uniques: 0 }
  const totals = rows.reduce((acc, r) => ({
    requests:       acc.requests       + r.sum.requests,
    bytes:          acc.bytes          + r.sum.bytes,
    cachedRequests: acc.cachedRequests + r.sum.cachedRequests,
    cachedBytes:    acc.cachedBytes    + r.sum.cachedBytes,
    pageViews:      acc.pageViews      + r.sum.pageViews,
    threats:        acc.threats        + r.sum.threats,
    uniques:        acc.uniques        + r.uniq.uniques,
  }), zero)

  const series = rows.map(r => ({ date: r.dimensions[dimField], ...r.sum, uniques: r.uniq.uniques }))

  return c.json({ success: true, data: { totals, series, days } })
})

// ── Send email (Cloudflare Email Service PoC) ─────────────────────────────────
adminRouter.post('/send-email', async (c) => {
  const { to, subject, body } = await c.req.json<{ to: string; subject: string; body: string }>()
  if (!to || !subject || !body) {
    return c.json({ success: false, message: 'to, subject, and body are required' }, 400)
  }

  const result = await c.env.EMAIL.send({
    to,
    from: 'admin@prohibitioner.com',
    subject,
    html: `<p>${body.replace(/\n/g, '<br>')}</p>`,
    text: body,
  })

  return c.json({ success: true, messageId: result.messageId })
})

// ── Billboards in the driving game ────────────────────────────────────────────
const BILLBOARD_COLUMNS = `id, sponsor, style, line1, line2, line3, image_key, slot, active, created_at`
const billboardJson = (r: BillboardRow) => ({
  id: r.id, sponsor: r.sponsor, style: r.style, lines: billboardLines(r),
  imageKey: r.image_key, image: r.image_key ? billboardImageUrl(r.image_key) : null,
  slot: r.slot, active: r.active === 1, createdAt: r.created_at,
})

adminRouter.get('/billboards', async (c) => {
  const { results } = await c.env.PROHIBITIONDB.prepare(
    `SELECT ${BILLBOARD_COLUMNS} FROM billboards ORDER BY id DESC`
  ).all<BillboardRow>()
  return c.json({ success: true, billboards: results.map(billboardJson) })
})

// A sponsor's artwork. The picture is the whole request body; the answer is the key to save the
// board with. Stored under a fresh name every time, so a served picture never changes.
adminRouter.post('/billboards/image', async (c) => {
  if (!c.env.BILLBOARD_IMAGES) return c.json({ success: false, message: 'Artwork storage is not set up' }, 503)
  if (Number(c.req.header('Content-Length') ?? 0) > BILLBOARD_ARTWORK.maxBytes) {
    return c.json({ success: false, message: 'Artwork must be under 2 MB' }, 413)
  }
  const data = new Uint8Array(await c.req.arrayBuffer())
  const type = c.req.header('Content-Type')
  const checked = checkBillboardImage(type, data)
  if (!checked.ok) return c.json({ success: false, message: checked.message }, 400)
  const key = `boards/${crypto.randomUUID()}.${checked.ext}`
  await c.env.BILLBOARD_IMAGES.put(key, data, { httpMetadata: { contentType: type!.split(';')[0].trim().toLowerCase() } })
  return c.json({ success: true, imageKey: key, image: billboardImageUrl(key) })
})

/** A board with artwork must point at a picture that is really in the bucket. */
async function artworkMissing(env: Env, key: string | null): Promise<boolean> {
  if (!key) return false
  return !env.BILLBOARD_IMAGES || !(await env.BILLBOARD_IMAGES.head(key))
}

adminRouter.post('/billboards', async (c) => {
  const checked = validateBillboard(await c.req.json().catch(() => null))
  if (!checked.ok) return c.json({ success: false, message: checked.message }, 400)
  const { sponsor, style, lines, imageKey, slot, active } = checked.value
  if (await artworkMissing(c.env, imageKey)) return c.json({ success: false, message: 'That artwork was not uploaded here' }, 400)
  await c.env.PROHIBITIONDB.prepare(
    `INSERT INTO billboards (sponsor, style, line1, line2, line3, image_key, slot, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(sponsor, style, lines[0] ?? null, lines[1] ?? null, lines[2] ?? null, imageKey, slot, active ? 1 : 0).run()
  return c.json({ success: true })
})

adminRouter.patch('/billboards/:id', async (c) => {
  const id = Number(c.req.param('id'))
  const checked = validateBillboard(await c.req.json().catch(() => null))
  if (!checked.ok) return c.json({ success: false, message: checked.message }, 400)
  const { sponsor, style, lines, imageKey, slot, active } = checked.value
  const before = await c.env.PROHIBITIONDB.prepare(`SELECT image_key FROM billboards WHERE id = ?`)
    .bind(id).first<{ image_key: string | null }>()
  if (!before) return c.json({ success: false, message: 'Billboard not found' }, 404)
  if (imageKey !== before.image_key && await artworkMissing(c.env, imageKey)) {
    return c.json({ success: false, message: 'That artwork was not uploaded here' }, 400)
  }
  await c.env.PROHIBITIONDB.prepare(
    `UPDATE billboards SET sponsor = ?, style = ?, line1 = ?, line2 = ?, line3 = ?, image_key = ?, slot = ?, active = ? WHERE id = ?`
  ).bind(sponsor, style, lines[0] ?? null, lines[1] ?? null, lines[2] ?? null, imageKey, slot, active ? 1 : 0, id).run()
  // Artwork that has been replaced or removed is of no further use to anyone.
  if (before.image_key && before.image_key !== imageKey) await c.env.BILLBOARD_IMAGES?.delete(before.image_key)
  return c.json({ success: true })
})

adminRouter.delete('/billboards/:id', async (c) => {
  const id = Number(c.req.param('id'))
  const before = await c.env.PROHIBITIONDB.prepare(`SELECT image_key FROM billboards WHERE id = ?`)
    .bind(id).first<{ image_key: string | null }>()
  await c.env.PROHIBITIONDB.prepare(`DELETE FROM billboards WHERE id = ?`).bind(id).run()
  if (before?.image_key) await c.env.BILLBOARD_IMAGES?.delete(before.image_key)
  return c.json({ success: true })
})
