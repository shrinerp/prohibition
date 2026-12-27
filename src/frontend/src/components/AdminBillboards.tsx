import React, { useCallback, useEffect, useRef, useState } from 'react'
import { paintBoard } from '../chase/boardPaint'
import type { BoardStyle } from '../chase/roadside'
import { billboardFormMissing } from './adminBillboardForm'

/**
 * Kept in step by hand with BILLBOARD_LIMITS and BILLBOARD_ARTWORK in src/game/billboards.ts.
 * The server enforces the line length, file type and file size; the picture's shape is checked
 * here, where the picture can be measured.
 */
const MAX_LINE = 28
const MAX_SLOT = 6

const ORDINAL = ['', '1st', '2nd', '3rd', '4th', '5th', '6th']
/** How a spot is described to the admin. */
const spotName = (slot: number | null) => (slot ? `${ORDINAL[slot]} sign out of town` : 'Wherever there is room')
const ART = { width: 1536, height: 768, minWidth: 768, minHeight: 384, maxBytes: 2 * 1024 * 1024, types: ['image/png', 'image/jpeg', 'image/webp'] }

interface BoardRow {
  id: number
  sponsor: string
  style: BoardStyle
  lines: string[]
  imageKey: string | null
  image: string | null
  slot: number | null
  active: boolean
  createdAt: string
}

interface Draft {
  id: number | null
  kind: 'lettering' | 'artwork'
  sponsor: string
  style: BoardStyle
  lines: [string, string, string]
  /** Artwork already saved with the board. */
  imageKey: string | null
  image: string | null
  /** Artwork picked but not yet uploaded; it goes up when the board is saved. */
  file: File | null
  fileUrl: string | null
  /** The spot along the road, or null for wherever there is room. */
  slot: number | null
  active: boolean
}

const EMPTY: Draft = { id: null, kind: 'lettering', sponsor: '', style: 'advert', lines: ['', '', ''], imageKey: null, image: null, file: null, fileUrl: null, slot: null, active: true }

const STYLE_NAMES: Record<BoardStyle, string> = {
  advert: 'Advertisement — cream on red',
  temperance: 'Plain — black on cream',
  law: 'Notice — brown on tan, red border',
}

/** A lettered board exactly as the driving game paints it. */
function BoardPreview({ style, lines, className }: { style: BoardStyle; lines: readonly string[]; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const text = lines.map(l => l.trim().toUpperCase()).filter(Boolean)
  const key = style + '|' + text.join('|')
  useEffect(() => {
    if (ref.current) paintBoard(ref.current, style, text)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return <canvas ref={ref} className={className} role="img" aria-label={text.join('. ') || 'Empty board'} />
}

/** Artwork as it stands on the board: filling it edge to edge, untouched. */
function ArtPreview({ src, label, className }: { src: string; label: string; className?: string }) {
  return <img src={src} alt={`${label} artwork`} className={`${className ?? ''} aspect-[2/1] object-fill bg-stone-800`} />
}

/** Measures a picked file and says what is wrong with it, or nothing if it will do. */
async function checkArtwork(file: File): Promise<string> {
  if (!ART.types.includes(file.type)) return 'Artwork must be a PNG, JPEG or WebP picture.'
  if (file.size > ART.maxBytes) return `That file is ${(file.size / 1048576).toFixed(1)} MB. Artwork must be under 2 MB.`
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    await new Promise<void>((ok, bad) => { img.onload = () => ok(); img.onerror = () => bad(); img.src = url })
    const w = img.naturalWidth, h = img.naturalHeight
    if (Math.abs(w / h - 2) > 0.02) return `That picture is ${w} × ${h}. A board is twice as wide as it is tall — ask for ${ART.width} × ${ART.height}.`
    if (w < ART.minWidth || h < ART.minHeight) return `That picture is ${w} × ${h}, too small to look sharp. Ask for ${ART.width} × ${ART.height}.`
    return ''
  } catch {
    return 'That file could not be opened as a picture.'
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Admin tab: the billboards placed beside the road in the driving game. */
export default function AdminBillboards() {
  const [boards, setBoards] = useState<BoardRow[] | null>(null)
  const [draft, setDraft] = useState<Draft>(EMPTY)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  /** The board whose "Take down" has been pressed once and is waiting to be confirmed. */
  const [confirmId, setConfirmId] = useState<number | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/admin/billboards')
      const d = await r.json()
      if (d.success) setBoards(d.billboards)
      else setError(d.message ?? 'Could not load billboards')
    } catch { setError('Could not load billboards') }
  }, [])
  useEffect(() => { load() }, [load])

  /** Starts over with an empty form, letting go of any picked picture. */
  const reset = (next: Draft = EMPTY) => {
    setDraft(d => { if (d.fileUrl) URL.revokeObjectURL(d.fileUrl); return next })
    if (fileInput.current) fileInput.current.value = ''
  }

  async function send(url: string, method: string, body?: unknown): Promise<boolean> {
    setSaving(true); setError('')
    try {
      const r = await fetch(url, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      })
      const d = await r.json()
      if (!d.success) { setError(d.message ?? 'That did not save'); return false }
      await load()
      return true
    } catch { setError('That did not save'); return false }
    finally { setSaving(false) }
  }

  async function pick(file: File | undefined) {
    if (!file) return
    setError('')
    const wrong = await checkArtwork(file)
    if (wrong) { setError(wrong); if (fileInput.current) fileInput.current.value = ''; return }
    setDraft(d => {
      if (d.fileUrl) URL.revokeObjectURL(d.fileUrl)
      return { ...d, file, fileUrl: URL.createObjectURL(file) }
    })
  }

  async function save() {
    let imageKey: string | null = null
    if (draft.kind === 'artwork') {
      imageKey = draft.imageKey
      if (draft.file) {
        setSaving(true); setError('')
        try {
          const r = await fetch('/api/admin/billboards/image', { method: 'POST', headers: { 'Content-Type': draft.file.type }, body: draft.file })
          const d = await r.json()
          if (!d.success) { setError(d.message ?? 'The artwork did not upload'); setSaving(false); return }
          imageKey = d.imageKey
        } catch { setError('The artwork did not upload'); setSaving(false); return }
      }
    }
    const body = { sponsor: draft.sponsor, style: draft.style, lines: draft.kind === 'artwork' ? [] : draft.lines, imageKey, slot: draft.slot, active: draft.active }
    const ok = draft.id === null
      ? await send('/api/admin/billboards', 'POST', body)
      : await send(`/api/admin/billboards/${draft.id}`, 'PATCH', body)
    if (ok) reset()
  }

  const toggle = (b: BoardRow) => send(`/api/admin/billboards/${b.id}`, 'PATCH', { ...b, active: !b.active })
  const remove = (b: BoardRow) => {
    setConfirmId(null)
    if (draft.id === b.id) reset()
    return send(`/api/admin/billboards/${b.id}`, 'DELETE')
  }
  const edit = (b: BoardRow) => reset({
    ...EMPTY, id: b.id, kind: b.image ? 'artwork' : 'lettering', sponsor: b.sponsor, style: b.style, active: b.active,
    lines: [b.lines[0] ?? '', b.lines[1] ?? '', b.lines[2] ?? ''], imageKey: b.imageKey, image: b.image, slot: b.slot,
  })
  const setLine = (i: number, text: string) => setDraft(d => {
    const lines = [...d.lines] as Draft['lines']
    lines[i] = text
    return { ...d, lines }
  })

  const art = draft.fileUrl ?? draft.image
  /** What is still needed before the board can be placed; empty when it is ready. */
  const missing = billboardFormMissing({ kind: draft.kind, sponsor: draft.sponsor, lines: draft.lines, hasArtwork: !!art, maxLine: MAX_LINE })
  const canSave = !saving && !missing
  /** The rest is filled in and only the sponsor's name is holding things up. */
  const sponsorWanted = !draft.sponsor.trim() && /sponsor/i.test(missing)
  const live = boards?.filter(b => b.active).length ?? 0
  /** Other boards showing at the spot being chosen. */
  const sharing = draft.slot ? (boards ?? []).filter(b => b.active && b.slot === draft.slot && b.id !== draft.id) : []
  const showing = (boards ?? []).filter(b => b.active)
  const input = 'w-full bg-stone-900 border border-stone-700 rounded px-3 py-2 text-sm text-stone-200 focus:outline-none focus:border-amber-500'
  const kindButton = (on: boolean) => `flex-1 px-3 py-2 text-sm font-bold rounded border transition ${on ? 'bg-amber-600 border-amber-500 text-stone-950' : 'bg-stone-900 border-stone-700 text-stone-400 hover:text-stone-200'}`

  return (
    <div className="space-y-6">
      <p className="text-sm text-stone-400 max-w-3xl">
        Boards placed here stand beside the road in the driving game — both the getaway from a police stop and The Getaway
        arcade run. Placed boards go up first and the game's own signs fill the spots left over. A road has room for
        roughly three to eight, so if more are switched on than fit, each chase shows a different few.
      </p>

      <div className="bg-stone-900/60 border border-stone-800 rounded-lg p-4 space-y-3">
        <h2 className="text-stone-300 font-bold">The road, from the police stop to the county line</h2>
        <ol className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {Array.from({ length: MAX_SLOT }, (_, i) => i + 1).map(n => {
            const here = showing.filter(b => b.slot === n)
            return (
              <li key={n} className="border border-stone-800 rounded p-2 bg-stone-950/50 min-h-20">
                <p className="text-xs text-stone-500 uppercase tracking-widest">{ORDINAL[n]} sign</p>
                {here.length === 0
                  ? <p className="text-xs text-stone-600 mt-1">Open</p>
                  : here.map(b => <p key={b.id} className="text-sm text-amber-400 font-bold mt-1 break-words">{b.sponsor}</p>)}
                {here.length > 1 && <p className="text-xs text-stone-500 mt-1">Taking turns</p>}
              </li>
            )
          })}
        </ol>
        <p className="text-xs text-stone-500 max-w-3xl">
          Going wherever there is room: {showing.filter(b => !b.slot).map(b => b.sponsor).join(', ') || 'nobody'}. They take the open
          spots, nearest town first, in an order that changes each chase. Every road has at least one spot and most have three or
          more; a board given a spot further along than a road has room for goes wherever there is room on that road instead.
        </p>
      </div>

      <div className="bg-stone-900/60 border border-stone-800 rounded-lg p-4 grid gap-5 md:grid-cols-2">
        <div className="space-y-3">
          <h2 className="text-amber-400 font-bold">{draft.id === null ? 'Place a billboard' : 'Edit billboard'}</h2>
          <label className="block text-xs text-stone-400 space-y-1">
            <span>Sponsor <span className="text-amber-400">(required)</span> — for your records; players never see this</span>
            <input className={`${input} ${sponsorWanted ? 'border-amber-500 ring-1 ring-amber-500' : ''}`} value={draft.sponsor} maxLength={80}
              required aria-required="true" aria-invalid={sponsorWanted} aria-describedby={sponsorWanted ? 'billboard-missing' : undefined}
              onChange={e => setDraft(d => ({ ...d, sponsor: e.target.value }))} />
          </label>
          <div className="flex gap-2" role="group" aria-label="What goes on the board">
            <button type="button" aria-pressed={draft.kind === 'artwork'} className={kindButton(draft.kind === 'artwork')} onClick={() => setDraft(d => ({ ...d, kind: 'artwork' }))}>Sponsor's artwork</button>
            <button type="button" aria-pressed={draft.kind === 'lettering'} className={kindButton(draft.kind === 'lettering')} onClick={() => setDraft(d => ({ ...d, kind: 'lettering' }))}>Painted lettering</button>
          </div>

          {draft.kind === 'artwork' ? (
            <div className="space-y-2">
              <div className="text-xs text-stone-300 bg-stone-950/60 border border-stone-800 rounded p-3 space-y-1">
                <p className="font-bold text-amber-400">What to ask the sponsor for</p>
                <p>{ART.width} × {ART.height} pixels — exactly twice as wide as tall.</p>
                <p>PNG, JPEG or WebP, under 2 MB. No transparency: the picture is the whole board.</p>
                <p className="text-stone-500">It goes up as supplied, edge to edge. Drivers pass it at speed, so big, plain artwork reads best.</p>
              </div>
              <label className="block text-xs text-stone-400 space-y-1">
                <span>{art ? 'Replace the artwork' : 'Artwork file'}</span>
                <input ref={fileInput} type="file" accept={ART.types.join(',')} onChange={e => pick(e.target.files?.[0])}
                  className="block w-full text-sm text-stone-300 file:mr-3 file:px-3 file:py-1.5 file:rounded file:border file:border-stone-600 file:bg-stone-800 file:text-stone-200" />
              </label>
            </div>
          ) : (
            <>
              {[0, 1, 2].map(i => {
                const over = draft.lines[i].trim().length > MAX_LINE
                return (
                  <label key={i} className="block text-xs text-stone-400 space-y-1">
                    <span className="flex justify-between">
                      <span>{i === 0 ? 'Top line (painted largest)' : `Line ${i + 1} (optional)`}</span>
                      <span className={over ? 'text-red-400' : 'text-stone-500'}>{draft.lines[i].trim().length}/{MAX_LINE}</span>
                    </span>
                    <input className={`${input} uppercase`} value={draft.lines[i]} onChange={e => setLine(i, e.target.value)} />
                  </label>
                )
              })}
              <label className="block text-xs text-stone-400 space-y-1">
                <span>Sign style</span>
                <select className={input} value={draft.style} onChange={e => setDraft(d => ({ ...d, style: e.target.value as BoardStyle }))}>
                  {(Object.keys(STYLE_NAMES) as BoardStyle[]).map(s => <option key={s} value={s}>{STYLE_NAMES[s]}</option>)}
                </select>
              </label>
            </>
          )}

          <label className="block text-xs text-stone-400 space-y-1">
            <span>Where it goes</span>
            <select className={input} value={draft.slot ?? ''} onChange={e => setDraft(d => ({ ...d, slot: e.target.value ? Number(e.target.value) : null }))}>
              <option value="">Wherever there is room (changes each chase)</option>
              {Array.from({ length: MAX_SLOT }, (_, i) => i + 1).map(n => <option key={n} value={n}>{spotName(n)}</option>)}
            </select>
            {sharing.length > 0 && (
              <span className="block text-amber-400">{sharing.map(b => b.sponsor).join(' and ')} {sharing.length === 1 ? 'is' : 'are'} already there. They will take turns at it.</span>
            )}
          </label>
          <label className="flex items-center gap-2 text-sm text-stone-300">
            <input type="checkbox" checked={draft.active} onChange={e => setDraft(d => ({ ...d, active: e.target.checked }))} />
            Show it in the game
          </label>
          {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
          <div className="flex gap-2">
            <button onClick={save} disabled={!canSave} aria-describedby={missing ? 'billboard-missing' : undefined}
              className="px-4 py-2 text-sm font-bold bg-amber-600 hover:bg-amber-500 disabled:opacity-40 disabled:cursor-not-allowed text-stone-950 rounded transition">
              {saving ? 'Saving…' : draft.id === null ? 'Place billboard' : 'Save changes'}
            </button>
            {draft.id !== null && (
              <button onClick={() => reset()} className="px-4 py-2 text-sm bg-stone-800 hover:bg-stone-700 border border-stone-600 rounded transition">
                Cancel
              </button>
            )}
          </div>
          {missing && !saving && <p id="billboard-missing" className="text-sm text-amber-400">{missing} to {draft.id === null ? 'place this board' : 'save'}.</p>}
        </div>
        <div className="space-y-2">
          <p className="text-xs text-stone-500 uppercase tracking-widest">As it will stand</p>
          {draft.kind === 'artwork' ? (
            art
              ? <ArtPreview src={art} label={draft.sponsor} className="w-full rounded border-4 border-stone-800" />
              : <div className="w-full aspect-[2/1] rounded border-4 border-dashed border-stone-700 grid place-items-center text-sm text-stone-500">{ART.width} × {ART.height}</div>
          ) : (
            <>
              <BoardPreview style={draft.style} lines={draft.lines} className="w-full rounded border-4 border-stone-800" />
              <p className="text-xs text-stone-500">Lettering is painted in capitals. A long line is squeezed to fit, so shorter reads better from a moving car.</p>
            </>
          )}
        </div>
      </div>

      <div>
        <h2 className="text-stone-300 font-bold mb-2">Placed billboards {boards && <span className="text-stone-500 font-normal">({live} showing, {boards.length - live} off)</span>}</h2>
        {boards === null ? (
          <p className="text-stone-500 py-6">Loading…</p>
        ) : boards.length === 0 ? (
          <p className="text-stone-500 py-6">None placed yet. The road shows only the game's own signs.</p>
        ) : (
          <ul className="space-y-2">
            {boards.map(b => (
              <li key={b.id} className={`flex flex-wrap items-center gap-4 bg-stone-900/60 border border-stone-800 rounded-lg p-3 ${b.active ? '' : 'opacity-60'}`}>
                {b.image
                  ? <ArtPreview src={b.image} label={b.sponsor} className="w-40 rounded border-2 border-stone-800 shrink-0" />
                  : <BoardPreview style={b.style} lines={b.lines} className="w-40 rounded border-2 border-stone-800 shrink-0" />}
                <div className="flex-1 min-w-40">
                  <p className="font-bold text-stone-200">{b.sponsor}</p>
                  <p className="text-xs text-stone-500">{b.image ? 'Sponsor\'s artwork' : b.lines.join(' / ')}</p>
                  <p className="text-xs text-stone-400">{spotName(b.slot)}</p>
                  <p className={`text-xs mt-1 ${b.active ? 'text-green-400' : 'text-stone-500'}`}>{b.active ? 'Showing in the game' : 'Switched off'}</p>
                </div>
                <div className="flex gap-2 text-xs">
                  <button disabled={saving} onClick={() => toggle(b)} className="px-3 py-1.5 bg-stone-800 hover:bg-stone-700 border border-stone-600 rounded transition">
                    {b.active ? 'Switch off' : 'Switch on'}
                  </button>
                  <button disabled={saving} onClick={() => edit(b)} className="px-3 py-1.5 bg-stone-800 hover:bg-stone-700 border border-stone-600 rounded transition">Edit</button>
                  {confirmId === b.id ? (
                    <>
                      <button disabled={saving} onClick={() => remove(b)} className="px-3 py-1.5 bg-red-800 hover:bg-red-700 border border-red-600 text-red-100 font-bold rounded transition">Yes, take it down</button>
                      <button onClick={() => setConfirmId(null)} className="px-3 py-1.5 bg-stone-800 hover:bg-stone-700 border border-stone-600 rounded transition">Keep</button>
                    </>
                  ) : (
                    <button disabled={saving} onClick={() => setConfirmId(b.id)} className="px-3 py-1.5 bg-red-950 hover:bg-red-900 border border-red-800 text-red-300 rounded transition">Take down</button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
