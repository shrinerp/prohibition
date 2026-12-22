import {
  CHASE_SIM as T, CHASE_TRAFFIC_GAP, CHASE_VEHICLES, FALLBACK_VEHICLE,
  chasePoliceCount, chasePoliceSpeed, chaseTopSpeed,
  type ChaseResult, type PopulationTier,
} from './constants'
import { LAT_LIMIT, ROAD_HALF, RUN, SCENERY, clamp, ddcx, rng } from './road'

/**
 * The chase simulation: speeds, police behaviour, collisions. No rendering and
 * no DOM. Step it with a fixed `dt` (CHASE_STEP) and the same seed and inputs
 * always produce the same run.
 */

export const CHASE_STEP = 1 / 60

export interface ChaseParams {
  vehicle: string
  cargo: number
  heat: number
  populationTier: PopulationTier
  seed: number
}

export interface ChaseInput {
  /** -1 left, 0 straight, 1 right. */
  steer: number
  brake: boolean
  /** True on the step the player asks to dump a crate. */
  dump: boolean
}

export type ChaseEvent =
  | { type: 'crash'; what: 'pole' | 'tree' | 'head_on' | 'rear_end'; crateSmashed: boolean }
  | { type: 'rammed' }
  | { type: 'dumped' }
  | { type: 'cop_wrecked'; by: 'crate' | 'traffic' }
  | { type: 'county_line_ahead' }
  | { type: 'finished'; escaped: boolean }

export interface Cop {
  s: number; lat: number; v: number
  stun: number; spin: number; slide: number; bump: number
  /** Where this car tries to sit relative to the player: behind, or on a flank. */
  slot: number
}

export interface TrafficCar {
  s: number; lat: number; v: number
  /** 1 travels with the player, -1 is oncoming. */
  dir: 1 | -1
  wreck: boolean; vLat: number; spin: number; spinV: number
  color: number
}

export interface DroppedCrate { s: number; lat: number; v: number; rot: number; hit: boolean }

export interface ChaseSim {
  params: ChaseParams
  /** The vehicle id actually simulated (falls back if the given one is unknown). */
  vehicle: string
  body: { halfLen: number; halfWid: number }
  status: 'running' | 'escaped' | 'caught'
  time: number
  /** Seconds since the chase ended. */
  overTime: number
  /** 0 to 1; the player is caught when it fills. */
  meter: number
  /** 0 to 1 camera-shake amount; decays on its own. */
  shake: number
  copTop: number
  player: {
    s: number; lat: number; v: number; latVel: number; steer: number
    cargo: number; invuln: number; dumpCd: number
    smashed: number; dumped: number
  }
  startCargo: number
  copsWrecked: number
  warned: boolean
  cops: Cop[]
  traffic: TrafficCar[]
  crates: DroppedCrate[]
}

const TRAFFIC_COLORS = 7
/** Lines a police car can take to get round traffic, and how far from a car's centre counts as clear. */
const COP_LINES = [0, 2.5, -2.5, 4.7, -4.7]
const COP_CLEARANCE = 2.1

export function createChase(params: ChaseParams): ChaseSim {
  const vehicle = CHASE_VEHICLES[params.vehicle] ? params.vehicle : FALLBACK_VEHICLE
  const spec = CHASE_VEHICLES[vehicle]
  const cargo = Math.max(0, Math.floor(params.cargo))
  const heat = clamp(params.heat, 0, 100)
  const R = rng(params.seed)

  const cops: Cop[] = []
  const slots = [0, -2.4, 2.4]
  for (let i = 0; i < chasePoliceCount(heat); i++) {
    cops.push({ s: -T.copHeadStart - i * T.copSpacing, lat: i % 2 ? -2.5 : 2.5, v: 12, stun: 0, spin: 0, slide: 0, bump: 0, slot: slots[i] })
  }

  const gap = CHASE_TRAFFIC_GAP[params.populationTier] ?? CHASE_TRAFFIC_GAP.medium
  const traffic: TrafficCar[] = []
  const add = (s: number, lat: number, v: number) => traffic.push({
    s, lat, v, dir: v < 0 ? -1 : 1, wreck: false, vLat: 0, spin: 0, spinV: 0,
    color: Math.floor(R() * TRAFFIC_COLORS),
  })
  for (let s = 170 + R() * 60; s < RUN - 60; s += gap * 1.7 * (0.75 + R() * 0.8)) add(s, 2.5 + (R() - 0.5) * 0.8, 10 + R() * 3)
  for (let s = 240 + R() * 60; s < RUN * 1.55; s += gap * (0.7 + R() * 0.9)) add(s, -2.5 + (R() - 0.5) * 0.8, -(12 + R() * 3))

  return {
    params: { ...params, cargo, heat },
    vehicle,
    body: { halfLen: spec.halfLen, halfWid: spec.halfWid },
    status: 'running',
    time: 0, overTime: 0, meter: 0, shake: 0,
    copTop: chasePoliceSpeed(heat, vehicle),
    player: { s: 0, lat: 2.5, v: 14, latVel: 0, steer: 0, cargo, invuln: 0, dumpCd: 0, smashed: 0, dumped: 0 },
    startCargo: cargo,
    copsWrecked: 0,
    warned: false,
    cops, traffic, crates: [],
  }
}

/** What the turn engine needs to know about a finished (or abandoned) chase. */
export function chaseResult(sim: ChaseSim): ChaseResult {
  return {
    seed: sim.params.seed,
    escaped: sim.status === 'escaped',
    cargoKept: sim.player.cargo,
    cargoDumped: sim.player.dumped,
    cargoSmashed: sim.player.smashed,
    seconds: Math.round(sim.time * 10) / 10,
  }
}

/** Advance the chase by `dt` seconds. Returns what happened during the step. */
export function stepChase(sim: ChaseSim, input: ChaseInput, dt: number): ChaseEvent[] {
  const events: ChaseEvent[] = []
  sim.shake = Math.max(0, sim.shake - dt * 2.2)
  if (sim.status === 'running') stepRunning(sim, input, dt, events)
  else stepOver(sim, dt)
  return events
}

function crash(sim: ChaseSim, what: 'pole' | 'tree' | 'head_on' | 'rear_end', events: ChaseEvent[]): void {
  const P = sim.player
  if (P.invuln > 0) return
  P.invuln = 1
  P.v *= T.crashSpeedKept
  sim.shake = 1
  const crateSmashed = P.cargo > 0
  if (crateSmashed) { P.cargo--; P.smashed++ }
  events.push({ type: 'crash', what, crateSmashed })
}

function stepRunning(sim: ChaseSim, input: ChaseInput, dt: number, events: ChaseEvent[]): void {
  const P = sim.player
  sim.time += dt
  P.invuln -= dt
  P.dumpCd -= dt

  if (input.dump && P.cargo > 0 && P.dumpCd <= 0) {
    P.cargo--; P.dumped++; P.dumpCd = T.dumpCooldown
    sim.crates.push({ s: P.s - sim.body.halfLen - 0.6, lat: P.lat, v: P.v * 0.55, rot: 0, hit: false })
    events.push({ type: 'dumped' })
  }

  /* player */
  P.steer += clamp(clamp(input.steer, -1, 1) - P.steer, -dt * 7, dt * 7)
  const offRoad = Math.abs(P.lat) > ROAD_HALF + 0.4
  const vmax = chaseTopSpeed(sim.vehicle, P.cargo) * (offRoad ? T.offRoadSpeed : 1) * (input.brake ? 0.45 : 1)
  P.v += (vmax - P.v) * (P.v < vmax ? 0.6 : 1.8) * dt
  // Steering pushes sideways; a bend in the road pushes the car to the outside of it.
  P.latVel += (P.steer * 24 * Math.min(1, P.v / 10) - ddcx(P.s) * P.v * P.v * T.curvePush - P.latVel * 3.2) * dt
  P.lat += P.latVel * dt
  if (Math.abs(P.lat) > LAT_LIMIT) { P.lat = LAT_LIMIT * Math.sign(P.lat); P.latVel = 0 }
  P.s += P.v * dt

  for (const o of SCENERY.obstacles) {
    if (Math.abs(o.s - P.s) < 1.3 && Math.abs(o.lat - P.lat) < o.r + sim.body.halfWid && P.invuln <= 0) {
      P.latVel = -Math.sign(P.lat) * 5
      crash(sim, o.kind, events)
      P.v *= T.obstacleSpeedKept
    }
  }
  if (!sim.warned && P.s > RUN - 220) { sim.warned = true; events.push({ type: 'county_line_ahead' }) }

  /* traffic */
  const LEN = sim.body.halfLen + 1.9
  const WID = sim.body.halfWid + 0.8
  for (const t of sim.traffic) {
    t.s += t.v * dt
    if (t.wreck) {
      t.lat += t.vLat * dt; t.vLat *= 1 - 1.5 * dt
      t.v *= 1 - 1.2 * dt
      t.spin += t.spinV * dt; t.spinV *= 1 - 1.2 * dt
    } else if (Math.abs(t.s - P.s) < LEN && Math.abs(t.lat - P.lat) < WID && P.invuln <= 0) {
      t.wreck = true; t.vLat = (t.lat >= P.lat ? 1 : -1) * 7; t.spinV = 6; t.v *= 0.3
      crash(sim, t.dir < 0 ? 'head_on' : 'rear_end', events)
    }
  }

  /* dropped crates slide to a stop */
  for (const d of sim.crates) {
    d.v = Math.max(0, d.v - 26 * dt)
    d.s += d.v * dt
    if (d.v > 0) d.rot += dt * 9
  }

  /* police */
  let near = false
  for (const c of sim.cops) {
    c.bump -= dt
    const gap = P.s - c.s
    if (c.stun > 0) {
      c.stun -= dt
      c.v = Math.max(2, c.v - 26 * dt)
      c.spin += dt * 10
      c.lat = clamp(c.lat + c.slide * dt, -9, 9)
      c.slide *= 1 - 2 * dt
      if (c.stun <= 0) c.spin = 0
    } else {
      let target = sim.copTop
      if (gap > T.catchUpGap) target = Math.max(sim.copTop, P.v + T.catchUpBoost)   // catch up when left far behind
      // Brake on the way in, so a fast police car arrives alongside instead of sailing past,
      // and drop back if it does get ahead.
      target = Math.min(target, P.v + T.copApproachBase + Math.max(0, gap) * T.copApproachPerMetre)
      if (gap < 0.5) target = Math.min(target, P.v)          // hold alongside rather than overtake
      if (gap < -1.5) target = Math.max(0, P.v - T.copDropBack)
      c.v += clamp(target - c.v, -16 * dt, 6 * dt)
      let wantLat = gap < 30 ? P.lat + c.slot : c.lat
      // Steer around traffic. Oncoming cars close much faster than ones going the same way, so
      // how far ahead counts depends on the closing speed. Of the lines that are clear, take
      // the one nearest to where this car wants to be.
      let blocked = false
      const ahead: TrafficCar[] = []
      for (const t of sim.traffic) {
        if (t.wreck) continue
        const d = t.s - c.s
        if (d < -4 || d > Math.max(18, (c.v - t.v) * T.copLookAheadSeconds)) continue
        ahead.push(t)
        if (Math.abs(t.lat - wantLat) < COP_CLEARANCE || Math.abs(t.lat - c.lat) < COP_CLEARANCE) blocked = true
      }
      if (blocked) {
        let best = c.lat, bestCost = Infinity
        for (const line of COP_LINES) {
          if (ahead.some(t => Math.abs(t.lat - line) < COP_CLEARANCE)) continue
          const cost = Math.abs(line - wantLat)
          if (cost < bestCost) { bestCost = cost; best = line }
        }
        wantLat = best
      }
      wantLat = clamp(wantLat, -T.copLatLimit, T.copLatLimit)
      c.lat += clamp(wantLat - c.lat, -5.5 * dt, 5.5 * dt)
    }
    c.s += c.v * dt
    if (c.stun > 0) continue

    const ds = P.s - c.s
    const dl = c.lat - P.lat
    if (Math.abs(ds) < LEN && Math.abs(dl) < WID) {
      if (ds > LEN * 0.55) {
        // Hit from behind.
        c.s = P.s - LEN
        c.v = Math.min(c.v, P.v)
        if (c.bump <= 0) {
          c.bump = 1
          sim.meter += T.ramMeter
          P.v += 1.2
          sim.shake = Math.max(sim.shake, 0.4)
          events.push({ type: 'rammed' })
        }
      } else {
        // Side by side: the police car shoulders the player over.
        const sign = dl >= 0 ? 1 : -1
        c.lat = P.lat + sign * WID
        P.latVel -= sign * 16 * dt
      }
    }
    if (Math.abs(ds) < 5.5 && Math.abs(dl) < 2.6) near = true

    for (const t of sim.traffic) {
      if (!t.wreck && Math.abs(t.s - c.s) < 3.7 && Math.abs(t.lat - c.lat) < 1.6) {
        t.wreck = true; t.vLat = (t.lat >= c.lat ? 1 : -1) * 6; t.spinV = 5; t.v *= 0.3
        c.stun = T.copStunSeconds; c.slide = -t.vLat * 0.6
        sim.copsWrecked++
        events.push({ type: 'cop_wrecked', by: 'traffic' })
        break
      }
    }
    if (c.stun > 0) continue
    for (const d of sim.crates) {
      if (!d.hit && Math.abs(d.s - c.s) < 2.6 && Math.abs(d.lat - c.lat) < 1.5) {
        d.hit = true
        c.stun = T.copStunSeconds; c.slide = (c.lat >= 0 ? -1 : 1) * 3
        sim.copsWrecked++
        events.push({ type: 'cop_wrecked', by: 'crate' })
        break
      }
    }
  }
  for (let i = 0; i < sim.cops.length; i++) {
    for (let j = i + 1; j < sim.cops.length; j++) {
      const a = sim.cops[i], b = sim.cops[j]
      if (Math.abs(a.s - b.s) < 4 && Math.abs(a.lat - b.lat) < 1.8) {
        const back = a.s < b.s ? a : b
        const front = back === a ? b : a
        back.s = front.s - 4
        back.v = Math.min(back.v, front.v)
      }
    }
  }
  sim.meter = clamp(sim.meter + (near ? (dt / T.meterFillSeconds) * (P.v < 7 ? 2 : 1) : -dt / T.meterDrainSeconds), 0, 1)

  if (sim.meter >= 1) { sim.status = 'caught'; events.push({ type: 'finished', escaped: false }) }
  else if (P.s >= RUN) { sim.status = 'escaped'; events.push({ type: 'finished', escaped: true }) }
}

/** After the chase ends the cars roll to a stop so there is something to look at. */
function stepOver(sim: ChaseSim, dt: number): void {
  const P = sim.player
  const escaped = sim.status === 'escaped'
  sim.overTime += dt
  P.steer = 0
  if (escaped) {
    P.s += P.v * dt
    P.v = Math.max(0, P.v - (P.s > RUN + 110 ? 14 : 0) * dt)
    P.lat += (2.5 - P.lat) * dt
    P.latVel = 0
  } else {
    P.v = Math.max(0, P.v - 22 * dt)
    P.s += P.v * dt
  }
  for (const c of sim.cops) {
    // The police give up at the county line.
    const braking = escaped ? c.s > RUN - 50 : true
    c.v = Math.max(0, c.v - (braking ? 20 : 0) * dt)
    c.s = Math.min(c.s + c.v * dt, escaped ? RUN - 8 : P.s + 1)
    c.spin = 0
  }
  for (const t of sim.traffic) t.s += t.v * dt
}
