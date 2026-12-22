import React, { useState } from 'react'

interface Informant {
  id: number
  cityId: number | null
  cityName: string | null
}

interface Sighting {
  playerId: number
  playerName: string
  cityId: number
  cityName: string
  season: number
  paid?: boolean
}

interface OtherPlayer {
  id: number
  name: string
  role: string
  isNpc: boolean
}

interface MapCity {
  id: number
  name: string
}

interface Vehicle {
  id: number
  vehicleType: string
  cityId: number
}

interface InformantNetworkDialogProps {
  informants: Informant[]
  pendingSightings: Sighting[]
  mapCities: MapCity[]
  otherPlayers: OtherPlayer[]
  vehicles: Vehicle[]
  vehicleCityIds: Set<number>
  currentSeason: number
  playerCash: number
  isMyTurn: boolean
  accusationFiledThisTurn: boolean
  onClose: () => void
  onPlaceInformant: (informantId: number, cityId: number) => void
  onRecallInformant: (informantId: number) => void
  onFileAccusation: (targetPlayerId: number, claimedCityIds: number[]) => void
}

type Tab = 'network' | 'intel' | 'accuse'

const VEHICLE_LABELS: Record<string, string> = {
  roadster:       'Roadster',
  truck:          'Delivery Truck',
  workhorse:      'Workhorse',
  whiskey_runner: 'Whiskey Runner',
}

export default function InformantNetworkDialog({
  informants,
  pendingSightings,
  mapCities,
  otherPlayers,
  vehicles,
  vehicleCityIds,
  currentSeason,
  playerCash,
  isMyTurn,
  accusationFiledThisTurn,
  onClose,
  onPlaceInformant,
  onRecallInformant,
  onFileAccusation,
}: InformantNetworkDialogProps) {
  const [tab, setTab] = useState<Tab>('network')
  const [accuseTarget, setAccuseTarget] = useState<number | null>(null)
  const [accuseCities, setAccuseCities] = useState<number[]>([])
  const [confirmAccuse, setConfirmAccuse] = useState(false)

  // Group sightings by player (most recent per player)
  const latestSightingByPlayer = new Map<number, Sighting>()
  for (const s of pendingSightings) {
    const existing = latestSightingByPlayer.get(s.playerId)
    if (!existing || s.season > existing.season) {
      latestSightingByPlayer.set(s.playerId, s)
    }
  }

  const bootleggerTargets = otherPlayers.filter(p => p.role === 'bootlegger')
  const newSightings = pendingSightings.filter(s => !s.paid)

  function toggleAccuseCity(cityId: number) {
    setAccuseCities(prev =>
      prev.includes(cityId) ? prev.filter(c => c !== cityId) : [...prev, cityId]
    )
  }

  function handleAccuse() {
    if (!accuseTarget || accuseCities.length === 0) return
    onFileAccusation(accuseTarget, accuseCities)
    setAccuseTarget(null)
    setAccuseCities([])
    setConfirmAccuse(false)
  }

  const tabs: { id: Tab; label: string; badge?: number }[] = [
    { id: 'network', label: '🕵️ Network' },
    { id: 'intel',   label: '👁 Intel', badge: newSightings.length || undefined },
    { id: 'accuse',  label: '🗂 Accuse' },
  ]

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-black/80" onClick={onClose} />

      <div className="relative bg-stone-900 border border-indigo-900 rounded-t-xl sm:rounded-xl shadow-2xl w-full sm:w-[26rem] flex flex-col max-h-[85vh] sm:max-h-[88vh]">

        {/* Header */}
        <div className="px-4 py-3 border-b border-indigo-900/60 bg-indigo-950/30 rounded-t-xl flex items-center justify-between flex-shrink-0">
          <div>
            <p className="text-xs text-indigo-400 uppercase tracking-wider">Federal Informant</p>
            <p className="text-indigo-200 font-bold text-lg">🕵️ Informant Network</p>
          </div>
          <button onClick={onClose} className="text-stone-500 hover:text-stone-200 text-lg leading-none">✕</button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-stone-800 flex-shrink-0">
          {tabs.map(t => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex-1 py-2.5 text-xs font-semibold uppercase tracking-wide transition relative ${
                tab === t.id
                  ? 'text-indigo-300 border-b-2 border-indigo-500 -mb-px'
                  : 'text-stone-500 hover:text-stone-300'
              }`}
            >
              {t.label}
              {t.badge ? (
                <span className="ml-1 bg-indigo-600 text-white text-[10px] rounded-full px-1.5 py-0.5 font-bold">{t.badge}</span>
              ) : null}
            </button>
          ))}
        </div>

        {/* Tab content */}
        <div className="overflow-y-auto flex-1 p-4">

          {/* ── Network tab ── */}
          {tab === 'network' && (
            <div className="space-y-3">
              {/* My fleet */}
              <div>
                <p className="text-xs text-indigo-400 uppercase tracking-wider mb-1.5">My Fleet</p>
                <div className="space-y-1">
                  {vehicles.map(v => {
                    const city = mapCities.find(c => c.id === v.cityId)
                    const hasInformant = informants.some(i => i.cityId === v.cityId)
                    return (
                      <div key={v.id} className="flex items-center justify-between rounded px-3 py-2 text-xs border border-stone-700 bg-stone-800/30">
                        <div className="flex items-center gap-2">
                          <span>🚗</span>
                          <span className="text-stone-300 font-semibold">{VEHICLE_LABELS[v.vehicleType] ?? v.vehicleType}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {hasInformant && <span className="text-indigo-400 text-[10px] uppercase tracking-wide">👤 watching</span>}
                          <span className="text-stone-400">{city?.name ?? '—'}</span>
                        </div>
                      </div>
                    )
                  })}
                  {vehicles.length === 0 && <p className="text-stone-600 text-xs italic">No vehicles.</p>}
                </div>
              </div>

              <p className="text-xs text-stone-500">
                Drive a vehicle to a city, then deploy an informant. Anyone passing through is recorded — worth $100/sighting at season rollover.
              </p>

              {/* Deploy actions */}
              {isMyTurn && (() => {
                const deployable = [...vehicleCityIds].filter(cid => !informants.some(i => i.cityId === cid))
                const freeSlots  = informants.filter(i => i.cityId === null)
                if (deployable.length > 0 && freeSlots.length > 0) {
                  return (
                    <div className="rounded border border-indigo-800/60 bg-indigo-950/20 px-3 py-2">
                      <p className="text-xs text-indigo-300 font-semibold mb-1.5">Deploy to:</p>
                      <div className="flex flex-wrap gap-1.5">
                        {deployable.map(cityId => {
                          const city = mapCities.find(c => c.id === cityId)
                          if (!city) return null
                          return (
                            <button
                              key={cityId}
                              onClick={() => onPlaceInformant(freeSlots[0].id, cityId)}
                              className="text-xs text-indigo-200 bg-indigo-800 hover:bg-indigo-700 border border-indigo-600 rounded px-2.5 py-1.5 transition font-semibold"
                            >
                              👤 {city.name}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )
                }
                if (vehicleCityIds.size === 0) {
                  return <p className="text-xs text-amber-600/80 italic">Move your vehicle to a city first to deploy an informant there.</p>
                }
                if (freeSlots.length === 0) {
                  return <p className="text-xs text-stone-600 italic">All informants are deployed. Recall one to redeploy.</p>
                }
                return <p className="text-xs text-stone-600 italic">All your vehicle cities already have informants.</p>
              })()}

              {/* Informant list */}
              <div className="space-y-1.5">
                {informants.map((inf) => {
                  const isPlaced = inf.cityId !== null
                  return (
                    <div key={inf.id} className={`flex items-center justify-between rounded px-3 py-2.5 text-xs border ${isPlaced ? 'border-indigo-700 bg-indigo-950/30' : 'border-stone-700 bg-stone-800/30'}`}>
                      <div className="flex items-center gap-2">
                        <span className={isPlaced ? 'text-indigo-400' : 'text-stone-600'}>👤</span>
                        <span>
                          {isPlaced
                            ? <><span className="text-indigo-300 font-semibold">Watching</span> <span className="text-stone-300">{inf.cityName}</span></>
                            : <span className="text-stone-600 italic">Undeployed</span>}
                        </span>
                      </div>
                      {isMyTurn && isPlaced && (
                        <button
                          onClick={() => onRecallInformant(inf.id)}
                          className="text-xs text-stone-500 hover:text-red-400 border border-stone-700 hover:border-red-800 rounded px-2.5 py-1 transition"
                        >
                          Recall
                        </button>
                      )}
                    </div>
                  )
                })}
                {informants.length === 0 && (
                  <p className="text-stone-500 text-xs italic">No informants assigned.</p>
                )}
              </div>
            </div>
          )}

          {/* ── Intel tab ── */}
          {tab === 'intel' && (
            <div className="space-y-3">
              {pendingSightings.length === 0 ? (
                <p className="text-stone-500 text-xs italic">No sightings yet. Deploy informants to intercept movement.</p>
              ) : (
                <div className="space-y-1.5">
                  {pendingSightings.slice().reverse().map((s, i) => (
                    <div key={i} className={`flex items-center justify-between text-xs px-2.5 py-2 rounded border ${s.paid ? 'bg-stone-900/30 border-stone-800 opacity-60' : 'bg-stone-800/50 border-stone-700'}`}>
                      <div className="min-w-0 mr-2">
                        <span className="text-stone-400">{s.paid ? '✓ ' : '👁 '}</span>
                        <span className={`font-semibold ${s.paid ? 'text-stone-400' : 'text-amber-300'}`}>{s.playerName}</span>
                        <span className="text-stone-400">'s car in </span>
                        <span className={s.paid ? 'text-stone-500' : 'text-stone-200'}>{s.cityName}</span>
                      </div>
                      <span className="text-stone-600 flex-shrink-0">S{s.season}</span>
                    </div>
                  ))}
                </div>
              )}
              <p className="text-xs text-stone-600">$100/sighting paid each season rollover.</p>
            </div>
          )}

          {/* ── Accuse tab ── */}
          {tab === 'accuse' && (
            <div className="space-y-3">
              {!isMyTurn && (
                <p className="text-xs text-stone-500 italic">Wait for your turn to file an accusation.</p>
              )}
              {isMyTurn && accusationFiledThisTurn && (
                <p className="text-xs text-stone-500 italic">Accusation filed this turn. One per turn.</p>
              )}
              {isMyTurn && bootleggerTargets.length === 0 && (
                <p className="text-xs text-stone-500 italic">No bootlegger targets remaining.</p>
              )}
              {isMyTurn && bootleggerTargets.length > 0 && !accusationFiledThisTurn && (
                !confirmAccuse ? (
                  <div className="space-y-3">
                    <div>
                      <label className="text-xs text-stone-400 block mb-1">Target player</label>
                      <select
                        value={accuseTarget ?? ''}
                        onChange={e => {
                          setAccuseTarget(e.target.value ? Number(e.target.value) : null)
                          setAccuseCities([])
                        }}
                        className="w-full bg-stone-800 border border-stone-600 rounded px-2 py-2 text-xs text-stone-200 focus:outline-none focus:border-indigo-500"
                      >
                        <option value="">— Select a target —</option>
                        {bootleggerTargets.map(p => {
                          const lastSeen = latestSightingByPlayer.get(p.id)
                          return (
                            <option key={p.id} value={p.id}>
                              {p.name}{p.isNpc ? ' (NPC)' : ''}{lastSeen ? ` — last seen ${lastSeen.cityName} (S${lastSeen.season})` : ''}
                            </option>
                          )
                        })}
                      </select>
                    </div>

                    {accuseTarget != null && (
                      <div>
                        <label className="text-xs text-stone-400 block mb-1">Claim vehicle locations</label>
                        <p className="text-xs text-stone-600 mb-2">
                          Must match ALL of their current vehicle positions exactly. Wrong = next stipend burned.
                        </p>
                        <div className="grid grid-cols-2 gap-1 max-h-40 overflow-y-auto">
                          {mapCities.map(city => {
                            const isSelected = accuseCities.includes(city.id)
                            const hasSighting = pendingSightings.some(s => s.playerId === accuseTarget && s.cityId === city.id)
                            return (
                              <button
                                key={city.id}
                                onClick={() => toggleAccuseCity(city.id)}
                                className={`text-left px-2 py-1.5 rounded text-xs border transition ${
                                  isSelected
                                    ? 'border-indigo-600 bg-indigo-900/40 text-indigo-200'
                                    : hasSighting
                                    ? 'border-amber-800/60 bg-amber-950/20 text-amber-400 hover:bg-amber-900/30'
                                    : 'border-stone-700 bg-stone-800/30 text-stone-400 hover:bg-stone-700/50'
                                }`}
                              >
                                {hasSighting && <span className="mr-1">👁</span>}
                                {city.name}
                              </button>
                            )
                          })}
                        </div>
                        {accuseCities.length > 0 && (
                          <p className="text-xs text-indigo-400 mt-1.5">
                            {accuseCities.length} {accuseCities.length === 1 ? 'city' : 'cities'} selected
                          </p>
                        )}
                      </div>
                    )}

                    <button
                      disabled={!accuseTarget || accuseCities.length === 0}
                      onClick={() => setConfirmAccuse(true)}
                      className="w-full py-2.5 bg-indigo-800 hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed text-indigo-100 text-xs font-bold rounded uppercase tracking-wide transition"
                    >
                      🗂 File Accusation
                    </button>
                  </div>
                ) : (
                  <div className="rounded border border-indigo-800/60 bg-indigo-950/30 px-3 py-3 space-y-2">
                    <p className="text-xs text-indigo-300 font-bold">Confirm Accusation?</p>
                    <p className="text-xs text-stone-400">
                      Target: <span className="text-amber-300">{bootleggerTargets.find(p => p.id === accuseTarget)?.name}</span><br />
                      Cities: {accuseCities.map(cid => mapCities.find(c => c.id === cid)?.name ?? cid).join(', ')}
                    </p>
                    <p className="text-xs text-stone-500">Failure burns your next stipend payout.</p>
                    <div className="flex gap-2">
                      <button
                        onClick={handleAccuse}
                        className="flex-1 py-2 bg-indigo-800 hover:bg-indigo-700 text-indigo-200 text-xs font-bold rounded transition"
                      >
                        Confirm
                      </button>
                      <button
                        onClick={() => setConfirmAccuse(false)}
                        className="flex-1 py-2 bg-stone-700 hover:bg-stone-600 text-stone-300 text-xs rounded transition"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )
              )}
            </div>
          )}

        </div>
      </div>
    </div>
  )
}
