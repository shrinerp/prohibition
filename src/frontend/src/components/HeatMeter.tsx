import React, { useState } from 'react'

interface HeatMeterProps {
  heat: number  // 0-100
  characterClass?: string
  distilleries?: Array<{ tier: number; cityName: string }>
  cityCount?: number  // total owned cities
  ledger?: Array<{ type: string; description: string; heatDelta: number; season: number }>
}

const TIER_PASSIVE_HEAT: Record<number, number> = { 1: 0, 2: 1, 3: 1, 4: 2, 5: 4 }

export default function HeatMeter({ heat, characterClass, distilleries = [], cityCount = 1, ledger = [] }: HeatMeterProps) {
  const pct = Math.min(100, Math.max(0, heat))
  const color = pct < 30 ? 'bg-green-500' : pct < 60 ? 'bg-yellow-500' : 'bg-red-500'
  const [showHelp, setShowHelp] = useState(false)
  const [showLog, setShowLog] = useState(false)

  // Per-season projection
  const isPriestNun     = characterClass === 'priest_nun'
  const isGangster      = characterClass === 'gangster'
  const isJazzSinger    = characterClass === 'jazz_singer'
  const isBootlegger    = characterClass === 'bootlegger'
  const heatGenMult     = isPriestNun ? 0.75 : isGangster || isBootlegger ? 1.2 : isJazzSinger ? 1.15 : 1.0
  const decayMult       = isPriestNun ? 2.0 : 1.0
  const baseDecay       = 3
  const seasonDecay     = Math.floor(baseDecay * decayMult)
  const citiesAboveHome = Math.max(0, cityCount - 1)
  const netPerSeason    = citiesAboveHome - seasonDecay

  // Structural floor = owned cities + high-tier stills (tier 2+)
  const highTierStills   = distilleries.filter(d => d.tier >= 2).length
  const structuralFloor  = cityCount + highTierStills

  return (
    <div className="space-y-1">
      <div className="flex justify-between items-center text-xs text-stone-400">
        <div className="flex items-center gap-1">
          <span className="uppercase tracking-wider">Heat</span>
          <button
            onClick={() => setShowHelp(v => !v)}
            className="w-4 h-4 rounded-full bg-stone-600 hover:bg-stone-500 text-stone-300 hover:text-white flex items-center justify-center text-[10px] font-bold leading-none transition"
            title="What is heat?"
          >
            ?
          </button>
          {ledger.length > 0 && (
            <button
              onClick={() => setShowLog(v => !v)}
              className="px-1.5 h-4 rounded bg-stone-700 hover:bg-stone-600 text-stone-400 hover:text-stone-200 flex items-center justify-center text-[9px] uppercase tracking-wide leading-none transition"
              title="Heat history"
            >
              log
            </button>
          )}
        </div>
        <span className={`font-bold ${pct >= 60 ? 'text-red-400' : pct >= 30 ? 'text-yellow-400' : 'text-green-400'}`}>
          {pct}
        </span>
      </div>

      <div className="h-3 bg-stone-700 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all ${color}`}
          style={{ width: `${pct}%` }}
        />
      </div>

      {/* Help popup — fixed overlay over the whole screen */}
      {showHelp && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60" onClick={() => setShowHelp(false)} />
          <div
            className="relative w-full max-w-xl bg-stone-900 border border-stone-600 rounded-xl shadow-2xl text-xs overflow-y-auto max-h-[90vh]"
            onClick={e => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-3 border-b border-stone-700">
              <span className="text-amber-300 font-bold uppercase tracking-wider text-sm">
                🌡️ Heat Explained
              </span>
              <button
                onClick={() => setShowHelp(false)}
                className="text-stone-500 hover:text-stone-200 text-lg leading-none transition"
              >
                ✕
              </button>
            </div>

            <div className="px-5 py-4 space-y-5">

              {/* Intro */}
              <p className="text-stone-300 leading-relaxed text-[13px]">
                Heat represents how closely the law is watching you. The higher it climbs, the more likely police will stop you when you move — and the harsher the consequences.
              </p>

              {/* Police stop thresholds */}
              <div>
                <p className="text-stone-400 font-semibold uppercase tracking-wider text-[10px] mb-2">Police stop consequences</p>
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="text-stone-500 text-[10px] uppercase tracking-wider">
                      <th className="text-left py-1 pr-4 font-semibold">Heat range</th>
                      <th className="text-left py-1 pr-4 font-semibold">Stop chance</th>
                      <th className="text-left py-1 font-semibold">What they take</th>
                    </tr>
                  </thead>
                  <tbody className="text-stone-300">
                    <tr className="border-t border-stone-800">
                      <td className="py-1.5 pr-4"><span className="text-green-400 font-bold">0 – 29</span></td>
                      <td className="py-1.5 pr-4">Low</td>
                      <td className="py-1.5 text-stone-400 italic">Nothing found</td>
                    </tr>
                    <tr className="border-t border-stone-800">
                      <td className="py-1.5 pr-4"><span className="text-yellow-400 font-bold">30 – 49</span></td>
                      <td className="py-1.5 pr-4">Moderate</td>
                      <td className="py-1.5">Half your cargo</td>
                    </tr>
                    <tr className="border-t border-stone-800">
                      <td className="py-1.5 pr-4"><span className="text-red-400 font-bold">50 – 100</span></td>
                      <td className="py-1.5 pr-4">High</td>
                      <td className="py-1.5">All cargo <span className="text-red-400">+</span> 50% cash</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* What raises heat */}
              <div>
                <p className="text-stone-400 font-semibold uppercase tracking-wider text-[10px] mb-2">What raises heat</p>
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="text-stone-500 text-[10px] uppercase tracking-wider">
                      <th className="text-left py-1 pr-4 font-semibold">Source</th>
                      <th className="text-left py-1 font-semibold">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="text-stone-300">
                    <tr className="border-t border-stone-800">
                      <td className="py-1.5 pr-4">Moving with cargo</td>
                      <td className="py-1.5 text-red-400 font-semibold">+1 per 8 units carried</td>
                    </tr>
                    <tr className="border-t border-stone-800">
                      <td className="py-1.5 pr-4">Selling alcohol</td>
                      <td className="py-1.5 text-red-400 font-semibold">+2 per sale</td>
                    </tr>
                    <tr className="border-t border-stone-800">
                      <td className="py-1.5 pr-4">Each city beyond your home (per season)</td>
                      <td className="py-1.5 text-red-400 font-semibold">+1 each</td>
                    </tr>
                    <tr className="border-t border-stone-800">
                      <td className="py-1.5 pr-4">Still tiers 2–5 (structural floor)</td>
                      <td className="py-1.5 text-red-400 font-semibold">Heat won't fall below tier score</td>
                    </tr>
                    <tr className="border-t border-stone-800">
                      <td className="py-1.5 pr-4">Hostile takeover / steal cargo</td>
                      <td className="py-1.5 text-red-400 font-semibold">+10 – +15</td>
                    </tr>
                    <tr className="border-t border-stone-800">
                      <td className="py-1.5 pr-4">Sabotage a rival's still</td>
                      <td className="py-1.5 text-red-400 font-semibold">+10 per still tier</td>
                    </tr>
                    <tr className="border-t border-stone-800">
                      <td className="py-1.5 pr-4">Failed police run</td>
                      <td className="py-1.5 text-red-400 font-semibold">+25</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* What lowers heat */}
              <div>
                <p className="text-stone-400 font-semibold uppercase tracking-wider text-[10px] mb-2">What lowers heat</p>
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="text-stone-500 text-[10px] uppercase tracking-wider">
                      <th className="text-left py-1 pr-4 font-semibold">Action</th>
                      <th className="text-left py-1 font-semibold">Effect</th>
                    </tr>
                  </thead>
                  <tbody className="text-stone-300">
                    <tr className="border-t border-stone-800">
                      <td className="py-1.5 pr-4">Each season (automatic)</td>
                      <td className="py-1.5 text-green-400 font-semibold">−3</td>
                    </tr>
                    <tr className="border-t border-stone-800">
                      <td className="py-1.5 pr-4">Submit to police (heat &lt;30)</td>
                      <td className="py-1.5 text-green-400 font-semibold">−10, nothing seized</td>
                    </tr>
                    <tr className="border-t border-stone-800">
                      <td className="py-1.5 pr-4">Submit to police (heat 30–49)</td>
                      <td className="py-1.5 text-green-400 font-semibold">−15, half cargo seized</td>
                    </tr>
                    <tr className="border-t border-stone-800">
                      <td className="py-1.5 pr-4">Submit to police (heat 50+)</td>
                      <td className="py-1.5 text-green-400 font-semibold">−30, all cargo + 50% cash</td>
                    </tr>
                    <tr className="border-t border-stone-800">
                      <td className="py-1.5 pr-4">Bribe a city official</td>
                      <td className="py-1.5 text-green-400 font-semibold">No police stops in that city</td>
                    </tr>
                    <tr className="border-t border-stone-800">
                      <td className="py-1.5 pr-4"><span className="text-purple-300 font-semibold">Priest / Nun</span> character</td>
                      <td className="py-1.5 text-green-400 font-semibold">−25% heat generated · decay 2× faster</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <p className="text-stone-500 italic leading-relaxed border-t border-stone-700 pt-3 text-[11px]">
                Tip: upgrading your still raises your structural heat floor — only sell a lot and move light if you want heat to stay low. Bribe officials in cities you pass through regularly.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Heat log dialog */}
      {showLog && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60" onClick={() => setShowLog(false)} />
          <div
            className="relative w-full max-w-sm bg-stone-900 border border-stone-600 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[70vh]"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3 border-b border-stone-700 flex-shrink-0">
              <span className="text-amber-300 font-bold uppercase tracking-wider text-sm">Heat Log</span>
              <button onClick={() => setShowLog(false)} className="text-stone-500 hover:text-stone-200 text-lg leading-none transition">✕</button>
            </div>
            <div className="overflow-y-auto flex-1">
              {ledger.length === 0 ? (
                <p className="text-stone-500 text-sm text-center py-8">No heat events recorded yet.</p>
              ) : (
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-stone-900 border-b border-stone-700">
                    <tr className="text-stone-500 uppercase tracking-wider">
                      <th className="text-left px-4 py-2 font-normal w-8">S</th>
                      <th className="text-left px-2 py-2 font-normal">Event</th>
                      <th className="text-right px-4 py-2 font-normal">Heat</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ledger.map((e, i) => (
                      <tr key={i} className="border-b border-stone-800 last:border-0">
                        <td className="px-4 py-1.5 text-stone-500 tabular-nums">{e.season}</td>
                        <td className="px-2 py-1.5 text-stone-300">{e.description}</td>
                        <td className={`px-4 py-1.5 text-right font-bold tabular-nums ${e.heatDelta > 0 ? 'text-red-400' : 'text-green-400'}`}>
                          {e.heatDelta > 0 ? `+${e.heatDelta}` : e.heatDelta}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
