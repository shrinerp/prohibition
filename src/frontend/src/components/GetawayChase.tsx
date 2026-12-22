import React, { useEffect, useRef } from 'react'
import { type ChaseResult, type PopulationTier } from '../chase/constants'
import { RUN, clamp } from '../chase/road'
import { CHASE_STEP, chaseResult, createChase, stepChase, type ChaseEvent } from '../chase/sim'
import { ChaseRenderer } from '../chase/render'

/**
 * The playable "Make a Run For It": a short low-poly drive to the county line.
 *
 * This file pulls in Three.js, so load it through GetawayChaseLazy rather than
 * importing it directly. It holds no game state beyond the run in progress:
 * give it the encounter, get a ChaseResult back.
 */

export interface GetawayChaseProps {
  /** Vehicle id from the stopped vehicle, e.g. 'workhorse'. */
  vehicle: string
  /** Units aboard the stopped vehicle. */
  cargo: number
  heat: number
  populationTier: PopulationTier
  /** Issued by the server with the encounter; decides the traffic and the town. */
  seed: number
  /** Called once, shortly after the chase ends. */
  onFinish: (result: ChaseResult) => void
  /** Called instead of starting if WebGL is not available. The caller should fall back to the dice. */
  onUnavailable?: () => void
}

const MPH = 2.237
/** How long the end of the chase stays on screen before onFinish fires. */
const END_HOLD_SECONDS = 1.4

function eventText(e: ChaseEvent): string | null {
  switch (e.type) {
    case 'crash': {
      const what = e.what === 'pole' ? 'Hit a pole.' : e.what === 'tree' ? 'Hit a tree.' : e.what === 'head_on' ? 'Head-on.' : 'Rear-ended a car.'
      return e.crateSmashed ? `${what} A crate smashed.` : what
    }
    case 'rammed': return 'Rammed'
    case 'cop_wrecked': return e.by === 'crate' ? 'A police car spun out' : 'A police car hit traffic'
    case 'county_line_ahead': return 'County line ahead'
    case 'finished': return e.escaped ? 'County line' : 'Pinched'
    default: return null
  }
}

export default function GetawayChase(props: GetawayChaseProps) {
  const { vehicle, cargo, heat, populationTier, seed } = props
  const callbacks = useRef({ onFinish: props.onFinish, onUnavailable: props.onUnavailable })
  callbacks.current = { onFinish: props.onFinish, onUnavailable: props.onUnavailable }

  const stageRef = useRef<HTMLDivElement>(null)
  const alarmRef = useRef<HTMLDivElement>(null)
  const mphRef = useRef<HTMLElement>(null)
  const cratesRef = useRef<HTMLElement>(null)
  const meterRef = useRef<HTMLDivElement>(null)
  const toGoRef = useRef<HTMLSpanElement>(null)
  const meDotRef = useRef<HTMLSpanElement>(null)
  const copDotRefs = useRef<(HTMLSpanElement | null)[]>([])
  const toastRef = useRef<HTMLDivElement>(null)
  const dumpRef = useRef<HTMLButtonElement>(null)
  const leftRef = useRef<HTMLButtonElement>(null)
  const rightRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const reducedMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const sim = createChase({ vehicle, cargo, heat, populationTier, seed })

    let renderer: ChaseRenderer
    try {
      renderer = new ChaseRenderer(stage, sim, { reducedMotion })
    } catch {
      callbacks.current.onUnavailable?.()
      return
    }

    const keys = { left: false, right: false, brake: false }
    let dumpQueued = false
    let finished = false
    let raf = 0
    let last = performance.now()
    let acc = 0
    let clock = 0
    let toastTimer = 0

    const toast = (text: string) => {
      const el = toastRef.current
      if (!el) return
      el.textContent = text
      el.style.opacity = '1'
      window.clearTimeout(toastTimer)
      toastTimer = window.setTimeout(() => { el.style.opacity = '0' }, 1500)
    }

    const drawHud = () => {
      const P = sim.player
      if (mphRef.current) mphRef.current.textContent = String(Math.round(P.v * MPH))
      if (cratesRef.current) cratesRef.current.textContent = String(P.cargo)
      if (meterRef.current) meterRef.current.style.width = `${(sim.meter * 100).toFixed(1)}%`
      if (meDotRef.current) meDotRef.current.style.left = `${clamp(P.s / RUN, 0, 1) * 100}%`
      if (dumpRef.current) dumpRef.current.disabled = P.cargo <= 0
      if (toGoRef.current) {
        const miles = Math.max(0, RUN - P.s) / 1609
        toGoRef.current.textContent = `${miles.toFixed(miles < 0.1 ? 2 : 1)} mi to go`
      }
      let closest = Infinity
      sim.cops.forEach((c, i) => {
        const dot = copDotRefs.current[i]
        if (dot) {
          dot.style.left = `${clamp(c.s / RUN, 0, 1) * 100}%`
          dot.style.opacity = c.stun > 0 ? '0.35' : '1'
        }
        if (c.stun <= 0) closest = Math.min(closest, Math.abs(P.s - c.s))
      })
      if (alarmRef.current) {
        const danger = sim.status === 'running' ? Math.max(sim.meter, closest < 22 ? 0.3 * (1 - closest / 22) : 0) : 0
        const pulse = reducedMotion ? 0.7 : 0.6 + 0.4 * Math.sin(clock * 11)
        alarmRef.current.style.opacity = (danger * pulse).toFixed(3)
      }
    }

    const frame = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      clock += dt
      acc += dt
      while (acc >= CHASE_STEP) {
        const steer = (keys.right ? 1 : 0) - (keys.left ? 1 : 0)
        const events = stepChase(sim, { steer, brake: keys.brake, dump: dumpQueued }, CHASE_STEP)
        dumpQueued = false
        for (const e of events) {
          const text = eventText(e)
          if (text) toast(text)
        }
        acc -= CHASE_STEP
      }
      renderer.draw(sim, dt, clock)
      drawHud()
      if (!finished && sim.status !== 'running' && sim.overTime >= END_HOLD_SECONDS) {
        finished = true
        callbacks.current.onFinish(chaseResult(sim))
      }
      raf = requestAnimationFrame(frame)
    }

    /* ---------- input ---------- */
    const setKey = (e: KeyboardEvent, down: boolean): boolean => {
      const k = e.key.toLowerCase()
      if (k === 'arrowleft' || k === 'a') keys.left = down
      else if (k === 'arrowright' || k === 'd') keys.right = down
      else if (k === 'arrowdown' || k === 's') keys.brake = down
      else if (k === ' ' || k === 'spacebar') { if (down && !e.repeat) dumpQueued = true }
      else return false
      return true
    }
    const onKeyDown = (e: KeyboardEvent) => { if (setKey(e, true)) e.preventDefault() }
    const onKeyUp = (e: KeyboardEvent) => { setKey(e, false) }
    const release = () => { keys.left = keys.right = keys.brake = false }
    const onResize = () => renderer.resize()

    // Touch anywhere on the road: left half steers left, right half steers right.
    const onStageDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') return
      const leftSide = e.clientX < stage.clientWidth / 2
      keys.left = leftSide
      keys.right = !leftSide
    }
    const onStageUp = (e: PointerEvent) => { if (e.pointerType !== 'mouse') { keys.left = keys.right = false } }

    const cleanups: Array<() => void> = []
    const hold = (el: HTMLElement | null, key: 'left' | 'right') => {
      if (!el) return
      const down = (e: Event) => { e.preventDefault(); e.stopPropagation(); keys[key] = true }
      const up = () => { keys[key] = false }
      el.addEventListener('pointerdown', down)
      const ups = ['pointerup', 'pointerleave', 'pointercancel']
      ups.forEach(n => el.addEventListener(n, up))
      cleanups.push(() => { el.removeEventListener('pointerdown', down); ups.forEach(n => el.removeEventListener(n, up)) })
    }
    hold(leftRef.current, 'left')
    hold(rightRef.current, 'right')
    const dumpEl = dumpRef.current
    const onDump = (e: Event) => { e.preventDefault(); e.stopPropagation(); dumpQueued = true }
    dumpEl?.addEventListener('pointerdown', onDump)

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', release)
    window.addEventListener('resize', onResize)
    stage.addEventListener('pointerdown', onStageDown)
    stage.addEventListener('pointerup', onStageUp)
    stage.addEventListener('pointercancel', onStageUp)

    toast('Go')
    raf = requestAnimationFrame(frame)

    return () => {
      cancelAnimationFrame(raf)
      window.clearTimeout(toastTimer)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', release)
      window.removeEventListener('resize', onResize)
      stage.removeEventListener('pointerdown', onStageDown)
      stage.removeEventListener('pointerup', onStageUp)
      stage.removeEventListener('pointercancel', onStageUp)
      dumpEl?.removeEventListener('pointerdown', onDump)
      cleanups.forEach(fn => fn())
      renderer.dispose()
    }
  }, [vehicle, cargo, heat, populationTier, seed])

  const copCount = heat < 35 ? 1 : heat < 70 ? 2 : 3
  const panel = 'bg-stone-900/80 border border-amber-700/40'
  const label = 'text-[11px] uppercase tracking-widest text-stone-400'

  return (
    <div className="fixed inset-0 z-[60] bg-[#3a2433] text-amber-100 select-none touch-none overflow-hidden">
      <div ref={stageRef} className="absolute inset-0" />
      <div
        ref={alarmRef}
        className="absolute inset-0 pointer-events-none"
        style={{ opacity: 0, boxShadow: 'inset 0 0 120px 30px #d2452e' }}
      />

      <div className="absolute inset-0 pointer-events-none">
        {/* progress to the county line */}
        <div className={`absolute top-3 left-1/2 -translate-x-1/2 w-[min(600px,calc(100%-2rem))] px-3.5 pt-2 pb-2.5 ${panel}`}>
          <div className={`flex justify-between ${label}`}>
            <span>Police stop</span>
            <span ref={toGoRef}>0.7 mi to go</span>
            <span>County line</span>
          </div>
          <div className="relative h-1 bg-amber-100/20 mx-1.5 mt-2 mb-1">
            {Array.from({ length: copCount }, (_, i) => (
              <span
                key={i}
                ref={el => { copDotRefs.current[i] = el }}
                className="absolute top-1/2 w-2.5 h-2.5 -mt-[5px] -ml-[5px] rounded-full bg-red-600"
              />
            ))}
            <span ref={meDotRef} className="absolute top-1/2 w-3 h-3 -mt-1.5 -ml-1.5 rotate-45 bg-amber-400" />
          </div>
        </div>

        {/* gauges */}
        <div className={`absolute left-4 top-20 flex flex-col gap-2 px-3.5 pt-2.5 pb-2 min-w-[150px] ${panel}`}>
          <div className="flex justify-between items-baseline gap-4 tabular-nums">
            <span className={label}>Speed</span>
            <b ref={mphRef} className="text-2xl leading-none font-bold text-amber-100">0</b>
          </div>
          <div className="flex justify-between items-baseline gap-4 tabular-nums">
            <span className={label}>Crates</span>
            <b ref={cratesRef} className="text-2xl leading-none font-bold text-amber-100">{cargo}</b>
          </div>
          <div className="flex flex-col gap-1">
            <span className={label}>On your bumper</span>
            <div className="h-2 bg-amber-100/20"><div ref={meterRef} className="h-full bg-red-600" style={{ width: 0 }} /></div>
          </div>
        </div>

        <div
          ref={toastRef}
          role="status"
          className="absolute left-1/2 top-[30%] -translate-x-1/2 max-w-[calc(100%-2rem)] w-max text-center text-2xl sm:text-3xl font-bold text-amber-50 transition-opacity duration-200 motion-reduce:transition-none"
          style={{ opacity: 0, textShadow: '0 2px 0 rgba(0,0,0,0.55)' }}
        />

        {/* controls */}
        <div className="absolute left-4 right-4 bottom-4 flex gap-2.5 justify-between items-end">
          <button ref={leftRef} type="button" aria-label="Steer left"
            className={`pointer-events-auto hidden pointer-coarse:block touch-none text-2xl px-5 py-3 min-w-[76px] ${panel}`}>
            &#9664;
          </button>
          <button ref={dumpRef} type="button"
            className={`pointer-events-auto touch-none mx-auto pointer-coarse:mx-0 px-5 py-3 text-amber-300 border-amber-500 disabled:opacity-40 ${panel}`}>
            Dump a crate
          </button>
          <button ref={rightRef} type="button" aria-label="Steer right"
            className={`pointer-events-auto hidden pointer-coarse:block touch-none text-2xl px-5 py-3 min-w-[76px] ${panel}`}>
            &#9654;
          </button>
        </div>
      </div>
    </div>
  )
}
