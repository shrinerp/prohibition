import React, { useState } from 'react'

interface OtherPlayer {
  id: number
  name: string
  isNpc: boolean
}

interface FedsDialogProps {
  playerCash: number
  viewCityId: number | null
  viewCityName: string | null
  vehicleAtViewCity: boolean
  isMyTurn: boolean
  otherPlayers: OtherPlayer[]
  onClose: () => void
  onFederalBribe: () => void
  onSweepCity: () => void
  onBuyFedIntel: () => void
  onFingerSnitch: (targetPlayerId: number) => void
}

type Tab = 'actions' | 'finger'

export default function FedsDialog({
  playerCash,
  viewCityId,
  viewCityName,
  vehicleAtViewCity,
  isMyTurn,
  otherPlayers,
  onClose,
  onFederalBribe,
  onSweepCity,
  onBuyFedIntel,
  onFingerSnitch,
}: FedsDialogProps) {
  const [tab, setTab] = useState<Tab>('actions')
  const [confirmTarget, setConfirmTarget] = useState<number | null>(null)

  const tabs: { id: Tab; label: string }[] = [
    { id: 'actions', label: '🏛 Actions' },
    { id: 'finger',  label: '🫵 Finger Snitches' },
  ]

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-black/80" onClick={onClose} />

      <div className="relative bg-stone-900 border border-stone-600 rounded-t-xl sm:rounded-xl shadow-2xl w-full sm:w-96 flex flex-col">

        {/* Header */}
        <div className="px-4 py-3 border-b border-stone-700 rounded-t-xl flex items-center justify-between flex-shrink-0">
          <div>
            <p className="text-xs text-stone-500 uppercase tracking-wider">Counter-Intelligence</p>
            <p className="text-stone-200 font-bold text-lg">🏛 Feds</p>
          </div>
          <button onClick={onClose} className="text-stone-500 hover:text-stone-200 text-lg leading-none">✕</button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-stone-800 flex-shrink-0">
          {tabs.map(t => (
            <button
              key={t.id}
              onClick={() => { setTab(t.id); setConfirmTarget(null) }}
              className={`flex-1 py-2.5 text-xs font-semibold uppercase tracking-wide transition ${
                tab === t.id
                  ? 'text-stone-200 border-b-2 border-stone-400 -mb-px'
                  : 'text-stone-500 hover:text-stone-300'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab content */}
        <div className="p-4">

          {/* ── Actions tab ── */}
          {tab === 'actions' && (
            <div className="space-y-2.5">
              <p className="text-xs text-stone-500 leading-relaxed">
                Federal agents target players who are <span className="text-stone-300">struggling financially, losing cities, or have a record</span>. Keep a bribe active in the second half of the game.
              </p>

              {/* Federal Bribe */}
              <button
                onClick={onFederalBribe}
                disabled={playerCash < 400}
                className="w-full text-left px-3 py-2.5 rounded border border-stone-600 bg-stone-800 hover:bg-stone-700 disabled:opacity-40 disabled:cursor-not-allowed transition"
              >
                <p className="font-bold text-stone-200 text-sm">🏛 Federal Bribe — $400</p>
                <p className="text-xs text-stone-400 mt-0.5">Reduces federal stop probability for 4 seasons.</p>
              </button>

              {/* Sweep City */}
              <button
                onClick={onSweepCity}
                disabled={!viewCityId || !vehicleAtViewCity || playerCash < 100}
                title={!vehicleAtViewCity ? 'Move a vehicle to the selected city first' : undefined}
                className="w-full text-left px-3 py-2.5 rounded border border-stone-600 bg-stone-800 hover:bg-stone-700 disabled:opacity-40 disabled:cursor-not-allowed transition"
              >
                <p className="font-bold text-stone-200 text-sm">🔍 Sweep {viewCityName ?? 'City'} — $100</p>
                <p className="text-xs text-stone-400 mt-0.5">
                  {vehicleAtViewCity
                    ? 'Physically sweep for informants. Requires a vehicle on-site.'
                    : 'Move a vehicle to the selected city first.'}
                </p>
              </button>

              {/* Remote Intel */}
              <button
                onClick={onBuyFedIntel}
                disabled={!viewCityId || playerCash < 500}
                title={!viewCityId ? 'Select a city on the map first' : undefined}
                className="w-full text-left px-3 py-2.5 rounded border border-stone-600 bg-stone-800 hover:bg-stone-700 disabled:opacity-40 disabled:cursor-not-allowed transition"
              >
                <p className="font-bold text-stone-200 text-sm">🗂 Remote Intel — {viewCityName ?? 'City'} — $500</p>
                <p className="text-xs text-stone-400 mt-0.5">Pay a federal contact to check any city remotely. No vehicle needed.</p>
              </button>
            </div>
          )}

          {/* ── Finger Snitches tab ── */}
          {tab === 'finger' && (
            <div className="space-y-3">
              <div className="text-xs text-stone-400 leading-relaxed space-y-1">
                <p>Accuse a player of being a federal informant. <span className="text-stone-300">If correct</span>, they are eliminated and you take their cash. <span className="text-red-400">If wrong</span>, you pay a fine and gain heat.</p>
                <p className="text-stone-500">Cost increases with each failed attempt.</p>
              </div>

              {!isMyTurn ? (
                <p className="text-xs text-stone-500 italic">Wait for your turn to finger a snitch.</p>
              ) : confirmTarget != null ? (
                /* Confirm step */
                <div className="rounded border border-red-900/60 bg-red-950/20 px-3 py-3 space-y-3">
                  <p className="text-xs text-red-300 font-bold">Confirm accusation?</p>
                  <p className="text-xs text-stone-400">
                    You are fingering <span className="text-amber-300 font-semibold">{otherPlayers.find(p => p.id === confirmTarget)?.name}</span> as a federal informant.
                  </p>
                  <p className="text-xs text-stone-500">Wrong = fine + heat penalty. Right = they're eliminated and you take their cash.</p>
                  <div className="flex gap-2">
                    <button
                      onClick={() => { onFingerSnitch(confirmTarget); setConfirmTarget(null) }}
                      className="flex-1 py-2 bg-red-800 hover:bg-red-700 text-red-100 text-xs font-bold rounded transition"
                    >
                      Confirm
                    </button>
                    <button
                      onClick={() => setConfirmTarget(null)}
                      className="flex-1 py-2 bg-stone-700 hover:bg-stone-600 text-stone-300 text-xs rounded transition"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                /* Player list */
                <div className="space-y-1.5">
                  {otherPlayers.map(p => (
                    <div key={p.id} className="flex items-center justify-between rounded px-3 py-2.5 border border-stone-700 bg-stone-800/40">
                      <span className="text-sm text-stone-200">
                        {p.name}
                        {p.isNpc && <span className="text-stone-500 text-xs ml-1">(NPC)</span>}
                      </span>
                      <button
                        onClick={() => setConfirmTarget(p.id)}
                        className="text-xs text-red-400 hover:text-red-300 border border-red-900/60 hover:border-red-700 rounded px-2.5 py-1 transition font-semibold"
                      >
                        🫵 Finger
                      </button>
                    </div>
                  ))}
                  {otherPlayers.length === 0 && (
                    <p className="text-xs text-stone-500 italic">No other players in this game.</p>
                  )}
                </div>
              )}
            </div>
          )}

        </div>
      </div>
    </div>
  )
}
