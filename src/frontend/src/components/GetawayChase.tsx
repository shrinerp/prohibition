import React, { useEffect, useRef, useState } from 'react'
import { type ChaseResult, type PopulationTier } from '../chase/constants'
import { RUN, clamp } from '../chase/road'
import { CHASE_STEP, chaseResult, createChase, stepChase, type ChaseEvent } from '../chase/sim'
import { JUMP, JUMP_MIN_SPEED } from '../chase/jump'
import { ChaseRenderer } from '../chase/render'
import { QUALITY_LEVELS, QualityGovernor } from '../chase/quality'
import { loadPlacedBoards } from '../chase/placed'
import type { PlacedBoard } from '../chase/roadside'

/**
 * The playable "Make a Run For It": a short low-poly drive to the county line.
 *
 * This file pulls in Three.js, so load it through GetawayChaseLazy rather than
 * importing it directly. It holds no game state beyond the run in progress:
 * give it the encounter, get a ChaseResult back.
 */

export interface GetawayChaseProps {
  /** The bridge is out: a river to jump part-way along. Only The Getaway asks for it. */
  jump?: boolean
  /** Seed for the road itself. Leave it out for the classic, fixed course. */
  course?: number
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
  /**
   * Show the on-screen steering pads. Leave unset to show them on touch devices
   * (and as soon as the screen is touched).
   */
  touchControls?: boolean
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
    case 'shoved': return 'Shoved a police car'
    case 'cop_wrecked': return e.by === 'shove' ? 'Ran a police car off the road' : e.by === 'crate' ? 'A police car spun out' : e.by === 'river' ? 'A police car is in the river' : e.by === 'roadblock' ? 'A police car hit the wreckage' : 'A police car hit traffic'
    case 'roadblock_ahead': {
      const round = `go round on the ${e.open > 0 ? 'right' : 'left'} verge`
      return e.ramMph === null ? `Roadblock — too light to ram. ${round[0].toUpperCase()}${round.slice(1)}` : `Roadblock — ram it at ${e.ramMph} mph, or ${round}`
    }
    case 'smashed_through': return e.cratesLost > 0 ? `Through the roadblock. ${e.cratesLost} ${e.cratesLost === 1 ? 'crate' : 'crates'} smashed.` : 'Through the roadblock'
    case 'stopped_at_block': return 'Stopped dead at the roadblock'
    case 'officer_struck': return 'You ran down an officer'
    case 'jump_ahead': return `Bridge out — jump it at ${Math.ceil(JUMP_MIN_SPEED * MPH)} mph`
    case 'landed': return 'Made it'
    case 'dirt_ahead': return `Sharp bend ahead — a dirt shortcut forks off on the ${e.side > 0 ? 'right' : 'left'}. Steer onto it to take it`
    case 'shaken': return 'A crate bounced off'
    case 'splash': return e.cratesLost > 0 ? `In the river. ${e.cratesLost} ${e.cratesLost === 1 ? 'crate' : 'crates'} lost.` : 'In the river'
    case 'county_line_ahead': return 'County line ahead'
    case 'finished': return e.escaped ? 'County line' : 'Pinched'
    default: return null
  }
}

export default function GetawayChase(props: GetawayChaseProps) {
  const { vehicle, cargo, heat, populationTier, seed } = props
  const jump = !!props.jump
  const course = props.course
  const coarsePointer = () => typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
  const [touchSeen, setTouchSeen] = useState(coarsePointer)
  const showPads = props.touchControls ?? touchSeen
  // Enough room for the larger gauge card: not a phone in either orientation.
  const ROOMY = '(min-width: 640px) and (min-height: 500px)'
  const [roomy, setRoomy] = useState(() => typeof window.matchMedia === 'function' && window.matchMedia(ROOMY).matches)
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia(ROOMY)
    const update = () => setRoomy(mq.matches)
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [])
  const callbacks = useRef({ onFinish: props.onFinish, onUnavailable: props.onUnavailable })
  callbacks.current = { onFinish: props.onFinish, onUnavailable: props.onUnavailable }

  const rootRef = useRef<HTMLDivElement>(null)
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

  // The billboards an admin has placed. The chase starts once they are in, or after a short wait.
  const [placed, setPlaced] = useState<readonly PlacedBoard[] | null>(null)
  useEffect(() => {
    let live = true
    loadPlacedBoards().then(boards => { if (live) setPlaced(boards) })
    return () => { live = false }
  }, [])

  useEffect(() => {
    const stage = stageRef.current
    if (!stage || !placed) return
    const reducedMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const sim = createChase({ vehicle, cargo, heat, populationTier, seed, jump, course })
    // Development only: lets the chase be inspected and positioned from the console.
    if (import.meta.env.DEV) (window as unknown as { __chase?: unknown }).__chase = sim

    // Phones start one step down; the governor lowers it further if frames run slow.
    const governor = new QualityGovernor(coarsePointer() ? 1 : 0)
    let renderer: ChaseRenderer
    try {
      renderer = new ChaseRenderer(stage, sim, { reducedMotion, quality: governor.settings, placed })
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
      if (mphRef.current) {
        mphRef.current.textContent = String(Math.round(P.v * MPH))
        // Coming up to the river, the speed shows red until it is enough to clear it.
        const approaching = sim.jump && P.s > JUMP.lip - JUMP.warnDistance && P.s < JUMP.lip
        mphRef.current.style.color = approaching ? (P.v >= JUMP_MIN_SPEED ? '#86efac' : '#f87171') : ''
      }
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
      const rawDt = (now - last) / 1000
      const dt = Math.min(0.1, rawDt)
      last = now
      if (governor.frame(rawDt) !== null) renderer.setQuality(QUALITY_LEVELS[governor.level])
      clock += dt
      acc += dt
      while (acc >= CHASE_STEP) {
        const steer = clamp((keys.right ? 1 : 0) - (keys.left ? 1 : 0) + touchSteer, -1, 1)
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
    // Touch steering. Every finger on the screen is tracked on its own, so a second
    // thumb or a lifted one never leaves the car steering the wrong way. The most
    // recent touch wins.
    const touches = new Map<number, -1 | 1>()
    let touchSteer = 0
    const applyTouches = () => { let latest = 0; touches.forEach(side => { latest = side }); touchSteer = latest }
    const setTouch = (id: number, side: -1 | 1) => { touches.delete(id); touches.set(id, side); applyTouches() }
    const endTouch = (id: number) => { if (touches.delete(id)) applyTouches() }

    const release = () => { keys.left = keys.right = keys.brake = false; touches.clear(); touchSteer = 0 }
    const onResize = () => renderer.resize()
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(onResize) : null
    observer?.observe(stage)

    // Anywhere on the road: the left half steers left, the right half steers right.
    // Sliding a thumb across the middle changes direction without lifting it.
    const sideOf = (e: PointerEvent): -1 | 1 => (e.clientX < stage.getBoundingClientRect().left + stage.clientWidth / 2 ? -1 : 1)
    const onStageDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') return
      setTouchSeen(true)
      setTouch(e.pointerId, sideOf(e))
    }
    const onStageMove = (e: PointerEvent) => { if (touches.has(e.pointerId) && !padPointers.has(e.pointerId)) setTouch(e.pointerId, sideOf(e)) }
    const onPointerEnd = (e: PointerEvent) => { padPointers.delete(e.pointerId); endTouch(e.pointerId) }

    // The steering pads hold a direction for as long as they are pressed.
    const padPointers = new Set<number>()
    const cleanups: Array<() => void> = []
    const hold = (el: HTMLElement | null, side: -1 | 1) => {
      if (!el) return
      const down = (e: PointerEvent) => {
        e.preventDefault(); e.stopPropagation()
        padPointers.add(e.pointerId)
        setTouch(e.pointerId, side)
      }
      el.addEventListener('pointerdown', down)
      cleanups.push(() => el.removeEventListener('pointerdown', down))
    }
    hold(leftRef.current, -1)
    hold(rightRef.current, 1)
    const dumpEl = dumpRef.current
    const onDump = (e: Event) => { e.preventDefault(); e.stopPropagation(); dumpQueued = true }
    dumpEl?.addEventListener('pointerdown', onDump)

    // Keep the page still while playing: no scroll or rubber-banding, no pinch
    // or double-tap zoom, no long-press menu.
    const root = rootRef.current
    const block = (e: Event) => { if (e.cancelable) e.preventDefault() }
    root?.addEventListener('touchmove', block, { passive: false })
    root?.addEventListener('contextmenu', block)
    document.addEventListener('gesturestart', block)
    const previousOverflow = document.body.style.overflow
    const previousOverscroll = document.body.style.overscrollBehavior
    document.body.style.overflow = 'hidden'
    document.body.style.overscrollBehavior = 'none'

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', release)
    window.addEventListener('resize', onResize)
    window.addEventListener('orientationchange', onResize)
    stage.addEventListener('pointerdown', onStageDown)
    stage.addEventListener('pointermove', onStageMove)
    window.addEventListener('pointerup', onPointerEnd)
    window.addEventListener('pointercancel', onPointerEnd)

    toast('Go')
    raf = requestAnimationFrame(frame)

    return () => {
      cancelAnimationFrame(raf)
      window.clearTimeout(toastTimer)
      observer?.disconnect()
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', release)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('orientationchange', onResize)
      stage.removeEventListener('pointerdown', onStageDown)
      stage.removeEventListener('pointermove', onStageMove)
      window.removeEventListener('pointerup', onPointerEnd)
      window.removeEventListener('pointercancel', onPointerEnd)
      dumpEl?.removeEventListener('pointerdown', onDump)
      root?.removeEventListener('touchmove', block)
      root?.removeEventListener('contextmenu', block)
      document.removeEventListener('gesturestart', block)
      document.body.style.overflow = previousOverflow
      document.body.style.overscrollBehavior = previousOverscroll
      cleanups.forEach(fn => fn())
      renderer.dispose()
    }
  }, [vehicle, cargo, heat, populationTier, seed, jump, course, placed])

  const copCount = heat < 35 ? 1 : heat < 70 ? 2 : 3
  const panel = 'bg-stone-900/80 border border-amber-700/40'
  const label = 'text-[11px] uppercase tracking-widest text-stone-400'

  // Keep the HUD clear of notches and the home indicator.
  const inset = (side: 'top' | 'bottom' | 'left' | 'right', rem: number) => `max(${rem}rem, env(safe-area-inset-${side}))`

  return (
    <div
      ref={rootRef}
      className="fixed inset-0 z-[60] bg-[#3a2433] text-amber-100 select-none touch-none overflow-hidden"
      style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none', overscrollBehavior: 'none' }}
    >
      <div ref={stageRef} className="absolute inset-0" />
      <div
        ref={alarmRef}
        className="absolute inset-0 pointer-events-none"
        style={{ opacity: 0, boxShadow: 'inset 0 0 120px 30px #d2452e' }}
      />

      <div className="absolute inset-0 pointer-events-none">
        {/* top: progress to the county line, with the gauges tucked under it */}
        <div
          className="absolute flex flex-col items-start gap-2"
          style={{ top: inset('top', 0.75), left: inset('left', 1), right: inset('right', 1) }}
        >
          <div className={`self-center w-full max-w-[600px] px-3.5 pt-2 pb-2.5 ${panel}`}>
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

          {/* gauges: a slim strip on phones (either way up), a small card where there is room */}
          <div className={roomy
            ? `flex flex-col gap-2 px-3.5 pt-2.5 pb-2 min-w-[150px] ${panel}`
            : `flex items-center gap-4 px-3 py-1.5 ${panel}`}>
            <div className={`flex items-baseline tabular-nums ${roomy ? 'justify-between gap-4' : 'gap-2'}`}>
              <span className={label}>Speed</span>
              <b ref={mphRef} className={`leading-none font-bold text-amber-100 min-w-[2ch] text-right ${roomy ? 'text-2xl' : 'text-lg'}`}>0</b>
            </div>
            <div className={`flex items-baseline tabular-nums ${roomy ? 'justify-between gap-4' : 'gap-2'}`}>
              <span className={label}>Crates</span>
              <b ref={cratesRef} className={`leading-none font-bold text-amber-100 min-w-[2ch] text-right ${roomy ? 'text-2xl' : 'text-lg'}`}>{cargo}</b>
            </div>
            <div className={roomy ? 'flex flex-col gap-1' : 'flex items-center gap-2'}>
              <span className={label}>{roomy ? 'On your bumper' : 'Bumper'}</span>
              <div className={`h-2 bg-amber-100/20 ${roomy ? '' : 'w-16'}`}><div ref={meterRef} className="h-full bg-red-600" style={{ width: 0 }} /></div>
            </div>
          </div>
        </div>

        <div
          ref={toastRef}
          role="status"
          className="absolute left-1/2 top-[30%] -translate-x-1/2 max-w-[calc(100%-2rem)] w-max text-center text-2xl sm:text-3xl font-bold text-amber-50 transition-opacity duration-200 motion-reduce:transition-none"
          style={{ opacity: 0, textShadow: '0 2px 0 rgba(0,0,0,0.55)' }}
        />

        {/* controls: thumb-sized on touch screens. Steer-left sits under the left thumb; dump and
            steer-right share the right thumb, which keeps the middle of the screen clear for the car. */}
        <div
          className="absolute flex gap-2.5 justify-between items-end"
          style={{ left: inset('left', 1), right: inset('right', 1), bottom: inset('bottom', 1) }}
        >
          {/* The pads stay mounted so their listeners survive; they are only hidden on non-touch screens. */}
          <button ref={leftRef} type="button" aria-label="Steer left" hidden={!showPads}
            className={`pointer-events-auto touch-none text-2xl min-w-[76px] min-h-[60px] active:bg-amber-900/60 ${panel}`}>
            &#9664;
          </button>
          <div className={`flex gap-2.5 items-end ${showPads ? '' : 'mx-auto'}`}>
            <button ref={dumpRef} type="button"
              className={`pointer-events-auto touch-none px-4 text-amber-300 border-amber-500 disabled:opacity-40 active:bg-amber-900/60 ${showPads ? 'min-h-[60px]' : 'py-3 px-5'} ${panel}`}>
              Dump a crate
            </button>
            <button ref={rightRef} type="button" aria-label="Steer right" hidden={!showPads}
              className={`pointer-events-auto touch-none text-2xl min-w-[76px] min-h-[60px] active:bg-amber-900/60 ${panel}`}>
              &#9654;
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
