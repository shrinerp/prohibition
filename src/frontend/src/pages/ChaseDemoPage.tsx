import React, { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import GetawayChaseLazy from '../components/GetawayChaseLazy'
import PoliceDialog from '../components/PoliceDialog'
import type { ChaseResult, PopulationTier } from '../chase/constants'

/**
 * Development-only harness for the getaway chase, mounted at /dev/chase when
 * running `vite dev`. Not routed in production builds.
 *
 *   /dev/chase?vehicle=truck&cargo=28&heat=80&tier=major&seed=7
 *
 * It opens on the police stop dialog, as the game does. Add `&abandoned=1` to
 * see the dialog after a chase was started and left, or `&nodrive=1` to see it
 * where the chase cannot be offered. `&touch=1` shows the on-screen steering
 * pads on a desktop browser.
 */
const TIERS: PopulationTier[] = ['small', 'medium', 'large', 'major']

export default function ChaseDemoPage() {
  const [params] = useSearchParams()
  const [run, setRun] = useState(0)
  const [result, setResult] = useState<ChaseResult | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const [stage, setStage] = useState<'dialog' | 'chase' | 'dice'>('dialog')

  const tierParam = params.get('tier') as PopulationTier | null
  const vehicle = params.get('vehicle') ?? 'workhorse'
  const cargo = Number(params.get('cargo') ?? 10)
  const heat = Number(params.get('heat') ?? 45)
  const populationTier = tierParam && TIERS.includes(tierParam) ? tierParam : 'medium'
  const seed = Number(params.get('seed') ?? 1920) + run

  if (unavailable) return <p className="p-6">WebGL is not available, so the game would fall back to the dice.</p>

  if (stage === 'dice') {
    return (
      <div className="p-6 space-y-4 max-w-md">
        <p>The game would send a plain dice run here.</p>
        <button type="button" className="rounded border border-amber-700 bg-amber-950/40 hover:bg-amber-900/40 px-4 py-2" onClick={() => setStage('dialog')}>
          Back to the stop
        </button>
      </div>
    )
  }

  if (stage === 'dialog' && !result) {
    return (
      <PoliceDialog
        heat={heat}
        bribeCost={50 + heat * 2}
        populationTier={populationTier}
        totalCargo={cargo}
        cash={500}
        onSubmit={() => setStage('dice')}
        onBribe={() => setStage('dice')}
        onRun={() => setStage('dice')}
        canDrive={!params.get('abandoned') && !params.get('nodrive')}
        chaseAbandoned={!!params.get('abandoned')}
        onDrive={() => setStage('chase')}
      />
    )
  }

  if (result) {
    return (
      <div className="p-6 space-y-4 max-w-md">
        <p className="text-xl font-bold text-amber-300">{result.escaped ? 'Clean getaway' : 'Pinched'}</p>
        <pre className="text-xs bg-stone-800 border border-stone-700 p-3 overflow-x-auto">{JSON.stringify(result, null, 2)}</pre>
        <button
          type="button"
          className="rounded border border-amber-700 bg-amber-950/40 hover:bg-amber-900/40 px-4 py-2"
          onClick={() => { setResult(null); setRun(n => n + 1); setStage('dialog') }}
        >
          Run it again
        </button>
      </div>
    )
  }

  return (
    <GetawayChaseLazy
      key={run}
      vehicle={vehicle}
      cargo={cargo}
      heat={heat}
      populationTier={populationTier}
      seed={seed}
      jump={!!params.get('jump')}
      course={params.get('course') ? Number(params.get('course')) : undefined}
      touchControls={params.get('touch') ? true : undefined}
      onFinish={setResult}
      onUnavailable={() => setUnavailable(true)}
    />
  )
}
