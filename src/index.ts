import { Hono } from 'hono'
import { authRouter } from './routes/auth'
import { gamesRouter } from './routes/games'
import { adminRouter } from './routes/admin'
import { pushRouter } from './routes/push'
import { privacyHtml, smsTermsHtml } from './legal'
import { billboardImageUrl, billboardLines, isBillboardImageKey, type BillboardRow } from './game/billboards'

export interface Env {
  PROHIBITIONDB: D1Database
  ENCRYPTION_KEY: string
  MAILS_API_KEY: string
  MAILS_ENDPOINT: string
  THREEMAILS_API_KEY: string
  VAPID_PUBLIC_KEY: string
  VAPID_PRIVATE_KEY: string
  VAPID_SUBJECT: string
  CF_ZONE_ID: string
  CF_API_TOKEN: string
  ASSETS: { fetch: (req: Request) => Promise<Response> }
  /** Sponsors' billboard artwork. */
  BILLBOARD_IMAGES?: R2Bucket
  EMAIL: {
    send: (options: {
      to: string
      from: string
      subject: string
      html?: string
      text?: string
    }) => Promise<{ messageId: string }>
  }
}

const app = new Hono<{ Bindings: Env }>()

// ── Global error handler — logs ALL unhandled route errors with a loud prefix ─
app.onError((err, c) => {
  const method = c.req.method
  const path   = new URL(c.req.url).pathname
  console.error(`\n████ UNHANDLED ERROR ████ ${method} ${path}\n${err.stack ?? err.message}\n████████████████████████\n`)
  return c.json({ success: false, message: err.message || 'Internal Server Error' }, 500)
})

app.get('/health', (c) => c.json({ ok: true, service: 'prohibition', ts: Date.now() }))

app.get('/llms.txt', (c) =>
  c.text(`# Prohibitioner

## What is Prohibitioner?
Prohibitioner is a turn-based multiplayer strategy game set during American Prohibition (1920–1933).
Players produce alcohol at home distilleries, move vehicles across a map of 52 US cities, buy and
sell on city markets, bribe officials, claim territory, and evade police — all while racing to
amass the largest fortune before Winter 1933.

## How to play
- Each player takes one turn per season (52 seasons total, Spring 1920 – Winter 1933)
- Roll dice to move vehicles between cities on the road network
- Buy low, sell high across city markets with fluctuating prices
- Upgrade distilleries (5 tiers) to increase alcohol production per season
- Bribe city officials to avoid police encounters
- Claim cities to establish new distillery outposts
- The player with the highest net worth at season 52 wins

## Key features
- 52 US cities chosen randomly each game for unique experiences
- 10 playable characters from the Prohibition era, each with unique stat modifiers
- 4 vehicle types: Workhorse, Roadster, Truck, Whiskey Runner
- 14 alcohol types with dynamic market pricing
- Async multiplayer — take your turn whenever, game emails you when it's your move
- Progressive Web App — installable on iOS and Android

## URL
https://prohibitioner.com

## Developer
Senders LLC, 2026
`)
)

// Legal pages — static server-rendered HTML so compliance reviewers and
// crawlers (which don't run JS) can read them without the SPA.
app.get('/privacy',   (c) => c.html(privacyHtml))
app.get('/sms-terms', (c) => c.html(smsTermsHtml))

app.route('/auth', authRouter)

app.get('/api/public/results/:gameId', async (c) => {
  const { results } = await c.env.PROHIBITIONDB.prepare(
    `SELECT le.player_name, le.character_class, le.rank, le.net_worth,
            le.failed_missions, le.seasons_jailed, le.total_seasons, le.ended_at,
            g.game_name
     FROM leaderboard_entries le
     JOIN games g ON le.game_id = g.id
     WHERE le.game_id = ?
     ORDER BY le.rank ASC`
  ).bind(c.req.param('gameId')).all()
  if (!results.length) return c.json({ success: false, message: 'Not found' }, 404)
  return c.json({ success: true, data: { gameId: c.req.param('gameId'), players: results } })
})

app.get('/api/public/shame', async (c) => {
  const seasons = parseInt(c.req.query('seasons') ?? '0', 10)
  const { results } = await c.env.PROHIBITIONDB.prepare(
    `SELECT le.player_name, le.character_class, le.net_worth,
            le.failed_missions, le.seasons_jailed, le.total_seasons, le.ended_at
     FROM leaderboard_entries le
     WHERE le.rank = (SELECT MAX(rank) FROM leaderboard_entries le2 WHERE le2.game_id = le.game_id)
       AND (? = 0 OR le.total_seasons = ?)
     ORDER BY le.net_worth ASC
     LIMIT 50`
  ).bind(seasons, seasons).all()
  return c.json({ success: true, data: { entries: results } })
})

// The billboards an admin has placed in the driving game. Anyone can play it, so anyone can read
// them; who paid for each one stays in the admin panel.
app.get('/api/public/billboards', async (c) => {
  const { results } = await c.env.PROHIBITIONDB.prepare(
    `SELECT id, style, line1, line2, line3, image_key, slot FROM billboards WHERE active = 1 ORDER BY id`
  ).all<Pick<BillboardRow, 'id' | 'style' | 'line1' | 'line2' | 'line3' | 'image_key' | 'slot'>>()
  c.header('Cache-Control', 'public, max-age=60')
  return c.json({ success: true, data: { billboards: results.map(r => ({
    id: r.id, style: r.style, lines: billboardLines(r), image: r.image_key ? billboardImageUrl(r.image_key) : null, slot: r.slot ?? null,
  })) } })
})

// A sponsor's artwork, out of the bucket. Every upload gets a name of its own, so a picture at a
// given address never changes and can be kept by browsers and the CDN for good.
app.get('/api/public/billboards/image/:name', async (c) => {
  const key = `boards/${c.req.param('name')}`
  if (!isBillboardImageKey(key) || !c.env.BILLBOARD_IMAGES) return c.json({ success: false, message: 'Not found' }, 404)
  const cache = (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default
  const hit = await cache?.match(c.req.raw)
  if (hit) return hit
  const file = await c.env.BILLBOARD_IMAGES.get(key)
  if (!file) return c.json({ success: false, message: 'Not found' }, 404)
  const res = new Response(file.body, { headers: {
    'Content-Type': file.httpMetadata?.contentType ?? 'application/octet-stream',
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
    'ETag': file.httpEtag,
  } })
  if (cache) c.executionCtx.waitUntil(cache.put(c.req.raw, res.clone()))
  return res
})

app.route('/api/games', gamesRouter)
app.route('/api/admin', adminRouter)
app.route('/api/push', pushRouter)

// ── Results page — inject OG/Twitter meta tags for social previews ────────────
// Must be registered before the catch-all so Hono matches it first.
// Social crawlers (Slack, Facebook, X, Instagram) don't execute JS, so tags
// must be server-side injected into the HTML shell.
function escHtml(s: string) {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

app.get('/results/:gameId', async (c) => {
  const gameId = c.req.param('gameId')

  const { results } = await c.env.PROHIBITIONDB.prepare(
    `SELECT le.player_name, le.rank, le.net_worth, le.total_seasons, g.game_name
     FROM leaderboard_entries le
     JOIN games g ON le.game_id = g.id
     WHERE le.game_id = ?
     ORDER BY le.rank ASC
     LIMIT 5`
  ).bind(gameId).all<{
    player_name: string; rank: number; net_worth: number
    total_seasons: number; game_name: string | null
  }>()

  const htmlRes = await c.env.ASSETS.fetch(
    new Request(new URL('/index.html', c.req.url).toString())
  )
  const html = await htmlRes.text()

  if (!results.length) {
    return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
  }

  const winner   = results[0]
  const gameName = winner.game_name ?? 'Prohibition'
  const title    = `${winner.player_name} won ${gameName}! $${winner.net_worth.toLocaleString()}`
  const podium   = results.slice(0, 3)
    .map(p => `${p.rank}. ${p.player_name} $${p.net_worth.toLocaleString()}`)
    .join(' · ')
  const desc  = `${podium} — ${winner.total_seasons} seasons of Prohibition-era bootlegging.`
  const origin  = new URL(c.req.url).origin
  const imgUrl  = `${origin}/screenshot.jpg`
  const pageUrl = `${origin}/results/${gameId}`

  const ogTags = `
  <meta property="og:type"         content="website" />
  <meta property="og:site_name"    content="Prohibitioner" />
  <meta property="og:url"          content="${escHtml(pageUrl)}" />
  <meta property="og:title"        content="${escHtml(title)}" />
  <meta property="og:description"  content="${escHtml(desc)}" />
  <meta property="og:image"        content="${escHtml(imgUrl)}" />
  <meta name="twitter:card"        content="summary_large_image" />
  <meta name="twitter:title"       content="${escHtml(title)}" />
  <meta name="twitter:description" content="${escHtml(desc)}" />
  <meta name="twitter:image"       content="${escHtml(imgUrl)}" />`

  const injected = html
    .replace('<title>Prohibitioner</title>', `<title>${escHtml(title)}</title>`)
    .replace('</head>', ogTags + '\n  </head>')

  return new Response(injected, { headers: { 'content-type': 'text/html; charset=utf-8' } })
})

// Serve static assets; fall back to index.html for SPA client-side routes
app.all('*', async (c) => {
  const res = await c.env.ASSETS.fetch(c.req.raw)
  if (res.ok) return res
  // Only serve SPA shell for navigation requests (no file extension).
  // Let actual asset 404s (images, js, css) pass through as-is.
  const path = new URL(c.req.url).pathname
  const isAsset = /\.[a-zA-Z0-9]+$/.test(path)
  if (!isAsset) {
    return c.env.ASSETS.fetch(new Request(new URL('/index.html', c.req.url).toString()))
  }
  return res
})

// ── Scheduled cleanup ─────────────────────────────────────────────────────────
// Runs daily at 03:00 UTC via cron trigger.
// Deletes any game where the last activity (turn or creation) was 7+ days ago.
async function deleteStaleGames(db: D1Database) {
  const stale = await db.prepare(
    `SELECT g.id FROM games g
     WHERE COALESCE(
       (SELECT MAX(t.resolved_at) FROM turns t WHERE t.game_id = g.id),
       g.created_at
     ) < datetime('now', '-7 days')`
  ).all<{ id: string }>()

  for (const { id } of stale.results) {
    // Record tombstones for all human players before wiping the game
    const meta = await db.prepare(
      `SELECT g.game_name, gp.user_id
       FROM games g
       JOIN game_players gp ON gp.game_id = g.id
       WHERE g.id = ? AND gp.is_npc = 0 AND gp.user_id IS NOT NULL`
    ).bind(id).all<{ game_name: string | null; user_id: number }>()

    if (meta.results.length > 0) {
      const gameName = meta.results[0].game_name
      await db.batch(
        meta.results.map(r =>
          db.prepare(`INSERT INTO game_tombstones (user_id, game_name) VALUES (?, ?)`)
            .bind(r.user_id, gameName)
        )
      )
    }

    await db.batch([
      db.prepare(`DELETE FROM npc_state        WHERE player_id IN (SELECT id FROM game_players WHERE game_id = ?)`).bind(id),
      db.prepare(`DELETE FROM heat_history      WHERE player_id IN (SELECT id FROM game_players WHERE game_id = ?)`).bind(id),
      db.prepare(`DELETE FROM jail_sentences    WHERE player_id IN (SELECT id FROM game_players WHERE game_id = ?)`).bind(id),
      db.prepare(`DELETE FROM inventory         WHERE player_id IN (SELECT id FROM game_players WHERE game_id = ?)`).bind(id),
      db.prepare(`DELETE FROM vehicle_inventory WHERE vehicle_id IN (SELECT id FROM vehicles WHERE player_id IN (SELECT id FROM game_players WHERE game_id = ?))`).bind(id),
      db.prepare(`DELETE FROM vehicles          WHERE player_id IN (SELECT id FROM game_players WHERE game_id = ?)`).bind(id),
      db.prepare(`DELETE FROM turns             WHERE game_id = ?`).bind(id),
      db.prepare(`DELETE FROM distilleries      WHERE player_id IN (SELECT id FROM game_players WHERE game_id = ?)`).bind(id),
      db.prepare(`DELETE FROM city_inventory    WHERE game_id = ?`).bind(id),
      db.prepare(`DELETE FROM market_prices     WHERE game_id = ?`).bind(id),
      db.prepare(`DELETE FROM alliance_chat     WHERE alliance_id IN (SELECT id FROM alliances WHERE game_id = ?)`).bind(id),
      db.prepare(`DELETE FROM alliances         WHERE game_id = ?`).bind(id),
      db.prepare(`DELETE FROM traps             WHERE game_id = ?`).bind(id),
      db.prepare(`DELETE FROM city_stashes      WHERE game_id = ?`).bind(id),
      db.prepare(`DELETE FROM game_messages     WHERE game_id = ?`).bind(id),
      db.prepare(`DELETE FROM roads             WHERE game_id = ?`).bind(id),
      db.prepare(`DELETE FROM game_players      WHERE game_id = ?`).bind(id),
      db.prepare(`DELETE FROM game_cities       WHERE game_id = ?`).bind(id),
      db.prepare(`DELETE FROM year_events       WHERE game_id = ?`).bind(id),
      db.prepare(`DELETE FROM games             WHERE id      = ?`).bind(id),
    ])
    console.log(`[cron] deleted stale game ${id}`)
  }

  console.log(`[cron] cleanup done — removed ${stale.results.length} game(s)`)
}

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledEvent, env: Env, _ctx: ExecutionContext) {
    await deleteStaleGames(env.PROHIBITIONDB)
  },
}
