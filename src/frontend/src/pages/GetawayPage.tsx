import React, { useMemo, useState } from 'react'
import GetawayChaseLazy from '../components/GetawayChaseLazy'
import {
  ARCADE_VEHICLES, applyLeg, legHeat, legSetup, legTier, loadBests, narrate, newRun, newRunSeed, recordRun,
  type ArcadeBest, type ArcadeRun,
} from '../chase/arcade'
import { CHASE_VEHICLES, chasePoliceCount, type ChaseResult, type PopulationTier } from '../chase/constants'
import { applyChoice, canAfford, stopFor, type StopChoice } from '../chase/stops'

/**
 * "The Getaway": the police chase as a one-player game, reached from the lobby.
 * It runs entirely in the browser and never touches a match or the server.
 *
 * Between legs the driver stops and deals with the people the trade ran on.
 * The tone is deliberately not cleaned up: this is a game for adults about a
 * criminal business.
 */

const ROADS: Record<PopulationTier, string> = {
  small: 'Open country road',
  medium: 'Town traffic',
  large: 'City traffic',
  major: 'Big-city traffic',
}

function storage(): Storage | null {
  try { return window.localStorage } catch { return null }
}

function webglAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas')
    return !!(canvas.getContext('webgl2') || canvas.getContext('webgl'))
  } catch {
    return false
  }
}

const crates = (n: number) => `${n} ${n === 1 ? 'crate' : 'crates'}`
const lines = (n: number) => `${n} county ${n === 1 ? 'line' : 'lines'}`
const cars = (heat: number) => { const n = chasePoliceCount(heat); return `${n} police ${n === 1 ? 'car' : 'cars'}` }

type Stage = 'menu' | 'driving' | 'crossed' | 'over'

/**
 * Development only: `/getaway?preview=crossed` (optionally `&seed=`) opens on the
 * stop after a first leg, so the writing can be read without driving to it.
 */
function devPreview(): { seed: number; leg: ChaseResult } | null {
  if (!import.meta.env.DEV) return null
  const q = new URLSearchParams(window.location.search)
  if (q.get('preview') !== 'crossed') return null
  const seed = Number(q.get('seed') ?? 7) || 7
  return { seed, leg: { seed, escaped: true, cargoKept: 12, cargoDumped: 3, cargoSmashed: 1, seconds: 44.2 } }
}

export default function GetawayPage() {
  const [preview] = useState(devPreview)
  const [stage, setStage] = useState<Stage>(preview ? 'crossed' : 'menu')
  const [vehicle, setVehicle] = useState('workhorse')
  const [run, setRun] = useState<ArcadeRun>(() => (preview ? applyLeg(newRun('workhorse'), preview.leg) : newRun('workhorse')))
  const [runSeed, setRunSeed] = useState(() => preview?.seed ?? newRunSeed())
  const [lastLeg, setLastLeg] = useState<ChaseResult | null>(preview?.leg ?? null)
  const [bests, setBests] = useState<Record<string, ArcadeBest>>(() => loadBests(storage()))
  const [newBest, setNewBest] = useState(false)
  const [dealt, setDealt] = useState<StopChoice | null>(null)
  const [unavailable, setUnavailable] = useState(() => !webglAvailable())

  const leg = run.legs + 1
  // `/getaway?course=classic` keeps the fixed road, so one feature can be tested over and over.
  const [classic] = useState(() => new URLSearchParams(window.location.search).get('course') === 'classic')
  const setup = useMemo(() => legSetup(run.vehicle, leg, runSeed, run.heatOffset, classic), [run.vehicle, leg, runSeed, run.heatOffset, classic])
  const stop = useMemo(() => stopFor(runSeed, Math.max(1, run.legs)), [runSeed, run.legs])
  const nextHeat = legHeat(leg, run.heatOffset)

  const deal = (choice: StopChoice) => {
    if (dealt || !canAfford(run, choice)) return
    setRun(applyChoice(run, choice))
    setDealt(choice)
  }

  const start = (id: string) => {
    setVehicle(id)
    setRun(newRun(id))
    setRunSeed(newRunSeed())
    setLastLeg(null)
    setNewBest(false)
    setDealt(null)
    setStage('driving')
  }

  const finishLeg = (result: ChaseResult) => {
    const next = applyLeg(run, result)
    setRun(next)
    setLastLeg(result)
    setDealt(null)
    if (next.over) {
      const recorded = recordRun(storage(), next)
      setBests(recorded.bests)
      setNewBest(recorded.isNewBest)
      setStage('over')
    } else {
      setStage('crossed')
    }
  }

  if (stage === 'driving' && !unavailable) {
    return (
      <GetawayChaseLazy
        key={`${runSeed}-${leg}`}
        vehicle={setup.vehicle}
        cargo={setup.cargo}
        heat={setup.heat}
        populationTier={setup.populationTier}
        seed={setup.seed}
        jump={setup.jump}
        course={setup.course}
        onFinish={finishLeg}
        onUnavailable={() => { setUnavailable(true); setStage('menu') }}
      />
    )
  }

  const card = 'bg-stone-900 border border-stone-700 rounded-xl'
  const primary = 'rounded-lg bg-amber-600 hover:bg-amber-500 text-stone-950 font-bold px-5 py-3 transition cursor-pointer'
  const secondary = 'rounded-lg border border-stone-600 hover:border-stone-400 text-stone-300 px-5 py-3 transition cursor-pointer'
  const best = bests[run.vehicle]

  return (
    <div className="min-h-screen p-4 md:p-6">
      <div className="max-w-2xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <a href="/games" className="text-xs text-stone-500 hover:text-amber-400 transition">‹ Back to the lobby</a>
          <a href="/how-to-play#heat" className="text-xs text-stone-600 hover:text-amber-400 transition">How the chase works ›</a>
        </div>

        <h1 className="text-3xl font-bold text-amber-400">The Getaway</h1>
        <p className="text-stone-400 text-sm mt-1 mb-6">One driver, one load, and the law right behind.</p>

        {stage === 'menu' && (
          <div className="space-y-5">
            <div className={`${card} p-4 text-sm text-stone-300 space-y-2`}>
              <p>Run a full load to the county line. Every crate still aboard when you cross is delivered, and delivered crates are your score.</p>
              <p>Every road is different. On some the bridge is out: hit the ramp at 45 mph or better and you clear the river; slower and you land in it and lose half your load. A full truck is too heavy to make it — throw a few crates first.</p>
              <p>On some the highway swings wide around a sharp bend, and a dirt road cuts straight across the inside. Stay on the paving and you follow the highway round; steer off onto the dirt and you take the shortcut. It is shorter, there is no traffic, and police only follow if they are right behind you — but it is rough, and shakes crates off anything more than half full.</p>
              <p>From the third county on, the police may be waiting: two cars across the road and an officer waving you down. Heavy and fast enough, you can ram through where the bumpers meet — it costs a crate and a good deal of speed. Too slow or too light and you stop dead, and that is the end of it. Or go round on the verge they left open, slowly. The warning tells you which your vehicle can do. Run the officer down and you lose any bonus on the load, and every county after is hotter.</p>
              <p>Then do it again with a fresh load — hotter each time, with more police and more traffic. The run ends when they catch you.</p>
              <p>Past every county line somebody is waiting: a madam, a deputy, a man with a razor. What you give them, sell them or refuse them follows you down the road.</p>
              <p className="text-stone-500">Steer with the arrow keys or A / D, or hold the left or right side of the screen. Space or the button dumps a crate: you go faster and it can take out the car behind, but it won't count.</p>
            </div>

            {unavailable ? (
              <div className="border border-red-800 bg-red-950/40 text-red-200 rounded-xl px-4 py-3 text-sm">
                This device or browser can't show the chase (it needs WebGL), so The Getaway can't run here.
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-xs text-stone-500 uppercase tracking-wider font-bold">Pick a vehicle to start</p>
                {ARCADE_VEHICLES.map(v => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => start(v.id)}
                    className={`${card} w-full text-left px-4 py-3 hover:border-amber-600 transition cursor-pointer flex items-center justify-between gap-4`}
                  >
                    <span>
                      <span className="block font-bold text-stone-100">{v.name}</span>
                      <span className="block text-xs text-stone-400 mt-0.5">{v.blurb}</span>
                    </span>
                    <span className="text-right text-xs flex-shrink-0">
                      {bests[v.id]
                        ? <><span className="block text-amber-400 font-bold">Best: {crates(bests[v.id].delivered)}</span><span className="block text-stone-500">{lines(bests[v.id].legs)}</span></>
                        : <span className="text-stone-600">No run yet</span>}
                    </span>
                  </button>
                ))}
                <p className="text-xs text-stone-600 pt-1">Best runs are kept in this browser only.</p>
              </div>
            )}
          </div>
        )}

        {stage === 'crossed' && lastLeg && (
          <div className={`${card} p-5 space-y-4`}>
            <div>
              <p className="text-xs text-green-400 uppercase tracking-wider font-bold">County line {run.legs} crossed</p>
              <p className="text-2xl font-bold text-stone-100 mt-1">{crates(lastLeg.cargoKept)} delivered</p>
              <p className="text-sm text-stone-400 mt-1">
                {lastLeg.cargoDumped + lastLeg.cargoSmashed === 0
                  ? 'The whole load made it.'
                  : `${crates(lastLeg.cargoDumped)} dumped, ${lastLeg.cargoSmashed} smashed.`}{' '}
                {lastLeg.seconds.toFixed(1)} seconds.
              </p>
              <p className="text-sm text-amber-200/80 italic mt-3">{narrate(run, lastLeg)}</p>
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="bg-stone-950/50 rounded-lg px-3 py-2">
                <p className="text-xs text-stone-500 uppercase tracking-wider">Run so far</p>
                <p className="text-amber-400 font-bold text-lg">{crates(run.delivered)}</p>
              </div>
              <div className="bg-stone-950/50 rounded-lg px-3 py-2">
                <p className="text-xs text-stone-500 uppercase tracking-wider">Best in this vehicle</p>
                <p className="text-stone-200 font-bold text-lg">{best ? crates(best.delivered) : '—'}</p>
              </div>
            </div>
            {/* The stop: who is waiting past the county line, and what they want */}
            <div className="border-t border-stone-800 pt-4 space-y-3">
              <p className="text-xs text-amber-500 uppercase tracking-wider font-bold">{stop.place}</p>
              <div className="flex items-start gap-3 sm:gap-4">
                <img src={stop.portrait} alt={stop.speaker} loading="lazy" className="w-24 h-24 sm:w-40 sm:h-40 rounded-lg object-cover border border-stone-700 shadow-lg shrink-0" />
                <p className="text-sm text-stone-300 leading-relaxed">{stop.scene}</p>
              </div>
              {dealt ? (
                <div className="bg-stone-950/50 rounded-lg px-3 py-3">
                  <p className="text-xs text-stone-500 uppercase tracking-wider font-bold">{dealt.label}</p>
                  <p className="text-sm text-stone-200 leading-relaxed mt-1">{dealt.outcome}</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {stop.choices.map(c => {
                    const affordable = canAfford(run, c)
                    return (
                      <button
                        key={c.label}
                        type="button"
                        disabled={!affordable}
                        onClick={() => deal(c)}
                        className="w-full text-left rounded-lg border border-stone-600 bg-stone-800/60 hover:border-amber-600 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:border-stone-600 px-3 py-2.5 transition cursor-pointer"
                      >
                        <span className="block text-sm font-bold text-stone-100">{c.label}</span>
                        <span className="block text-xs text-stone-400 mt-0.5">
                          {c.terms}{!affordable ? " — you haven't delivered enough to pay" : ''}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>

            {dealt && (
              <div className="border-t border-stone-800 pt-4 space-y-3">
                <div>
                  <p className="text-xs text-stone-500 uppercase tracking-wider font-bold">Next: leg {leg}</p>
                  <p className="text-sm text-stone-300 mt-1">
                    Heat {nextHeat} · {cars(nextHeat)} · {ROADS[legTier(leg)]} · fresh load of {crates(CHASE_VEHICLES[run.vehicle]?.cargoSlots ?? 0)}
                    {run.nextCrateValue !== 1 ? ' · cut liquor, pays double' : ''}
                  </p>
                </div>
                <button type="button" className={primary} onClick={() => setStage('driving')}>Keep driving</button>
              </div>
            )}
          </div>
        )}

        {stage === 'over' && (
          <div className={`${card} p-5 space-y-4`}>
            <div>
              <p className="text-xs text-red-400 uppercase tracking-wider font-bold">Pinched on leg {leg}</p>
              <p className="text-2xl font-bold text-stone-100 mt-1">{crates(run.delivered)} delivered</p>
              <p className="text-sm text-stone-400 mt-1">
                {lines(run.legs)} crossed in {run.seconds.toFixed(1)} seconds of driving.
                {lastLeg && lastLeg.cargoKept > 0 ? ` The ${crates(lastLeg.cargoKept)} aboard went to the evidence room.` : ''}
              </p>
              {lastLeg && <p className="text-sm text-amber-200/80 italic mt-3">{narrate(run, lastLeg)}</p>}
            </div>
            {newBest
              ? <p className="text-sm text-amber-300 font-bold">New best for this vehicle.</p>
              : best && <p className="text-sm text-stone-400">Best in this vehicle: {crates(best.delivered)} over {lines(best.legs)}.</p>}
            <div className="flex flex-wrap gap-3">
              <button type="button" className={primary} onClick={() => start(vehicle)}>Run it again</button>
              <button type="button" className={secondary} onClick={() => setStage('menu')}>Change vehicle</button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
