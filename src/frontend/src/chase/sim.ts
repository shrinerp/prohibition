import {
  CHASE_SIM as T, CHASE_TRAFFIC_GAP, CHASE_VEHICLES, FALLBACK_VEHICLE,
  chasePoliceCount, chasePoliceSpeed, chaseTopSpeed,
  type ChaseResult, type PopulationTier,
  SHOVE,
} from './constants'
import {
  DIRT, LAT_LIMIT, ROAD_HALF, RUN, SCENERY, bulgeBend, clamp, courseFor, ddcx, merging, onDirtRoad, rng, roadPace, trackAt, trackLat, trackSlope, useCourse,
  type Course, type DirtTrack,
} from './road'
import { JUMP, JUMP_END, JUMP_FAR, JUMP_START, jumpSurface, launchSpeedUp, overWater } from './jump'
import { BLOCK, ramSpeed } from './roadblock'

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
  /** The bridge is out: a river to jump part-way along the road. Off unless asked for. */
  jump?: boolean
  /**
   * Seed for the road itself: its bends and hills, its scenery, where the river is and where the
   * dirt roads run. Leave it out for the classic, fixed course.
   */
  course?: number
  /**
   * Whether the police have closed the road, on a course with room for a roadblock. Leave it out
   * and they do so once the driver's heat reaches BLOCK.fromHeat.
   */
  roadblock?: boolean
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
  | { type: 'cop_wrecked'; by: 'crate' | 'traffic' | 'river' | 'roadblock' | 'shove' }
  /** The player has swung into a police car alongside and knocked it sideways. */
  | { type: 'shoved' }
  | { type: 'jump_ahead' }
  | { type: 'airborne' }
  | { type: 'landed' }
  | { type: 'splash'; cratesLost: number }
  | { type: 'dirt_ahead'; side: 1 | -1 }
  | { type: 'shaken' }
  /** `ramMph` is the speed this vehicle needs to ram through, or null if it is too light to. */
  | { type: 'roadblock_ahead'; open: 1 | -1; ramMph: number | null }
  | { type: 'smashed_through'; clean: boolean; cratesLost: number }
  | { type: 'stopped_at_block' }
  | { type: 'officer_struck' }
  | { type: 'county_line_ahead' }
  | { type: 'finished'; escaped: boolean }

export interface Cop {
  s: number; lat: number; v: number
  stun: number; spin: number; slide: number; bump: number
  /** Sideways speed left from a blow by the player; time before it can be struck again; time left in which leaving the road counts as being run off it; whether it was touching the player's side last step. */
  shove: number; shoveCd: number; pushed: number; touch: boolean
  /** Where this car tries to sit relative to the player: behind, or on a flank. */
  slot: number
  /** Height above the road, and whether the car is in the air or in the river. */
  y: number; vy: number; air: boolean; wet: boolean
  /** True for a car that will not try the jump and fords the river instead. */
  fords: boolean
  /** The dirt track this car has followed the player onto, if any. */
  track: DirtTrack | null
}

export interface TrafficCar {
  s: number; lat: number; v: number
  /** 1 travels with the player, -1 is oncoming. */
  dir: 1 | -1
  wreck: boolean; vLat: number; spin: number; spinV: number
  color: number
}

export interface DroppedCrate { s: number; lat: number; v: number; rot: number; hit: boolean }

/** The roadblock on this chase's road, and what has become of it. */
export interface BlockState {
  s: number
  open: 1 | -1
  warned: boolean
  /** True once the player has rammed through; the road is open to everyone after that. */
  smashed: boolean
  /** When it was rammed and where across the road, for the wreckage. */
  smashedAt: number
  smashedLat: number
  /** The officer in the road: still flagging, out of the way, or run down. */
  flagman: 'waving' | 'clear' | 'down'
}

export interface ChaseSim {
  params: ChaseParams
  /** The road this chase is driven on. */
  course: Course
  /** True if this road has a river to jump. */
  jump: boolean
  /** How many of the course's dirt roads the driver has been told about. */
  tracksWarned: number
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
    /** Height above the road, and whether the car is in the air or in the river. */
    y: number; vy: number; air: boolean; wet: boolean
    /** Metres of rough ground covered since the load last lost a crate to it. */
    rough: number
    /** The dirt road the car is on, if it has been steered onto one. */
    track: DirtTrack | null
  }
  startCargo: number
  copsWrecked: number
  warned: boolean
  jumpWarned: boolean
  /** The roadblock, or null if the road is open. */
  block: BlockState | null
  /** True if the player ran down the officer at the roadblock. */
  officerStruck: boolean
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
  const course = courseFor(params.course)
  useCourse(course)
  const jump = !!params.jump && course.jumpLip !== null

  const cops: Cop[] = []
  const slots = [0, -2.4, 2.4]
  for (let i = 0; i < chasePoliceCount(heat); i++) {
    cops.push({ s: -T.copHeadStart - i * T.copSpacing, lat: i % 2 ? -2.5 : 2.5, v: 12, stun: 0, spin: 0, slide: 0, bump: 0, shove: 0, shoveCd: 0, pushed: 0, touch: false, slot: slots[i], y: 0, vy: 0, air: false, wet: false, fords: false, track: null })
  }

  const gap = CHASE_TRAFFIC_GAP[params.populationTier] ?? CHASE_TRAFFIC_GAP.medium
  const traffic: TrafficCar[] = []
  const add = (s: number, lat: number, v: number) => traffic.push({
    s, lat, v, dir: v < 0 ? -1 : 1, wreck: false, vLat: 0, spin: 0, spinV: 0,
    color: Math.floor(R() * TRAFFIC_COLORS),
  })
  for (let s = 170 + R() * 60; s < RUN - 60; s += gap * 1.7 * (0.75 + R() * 0.8)) add(s, 2.5 + (R() - 0.5) * 0.8, 10 + R() * 3)
  for (let s = 240 + R() * 60; s < RUN * 1.55; s += gap * (0.7 + R() * 0.9)) add(s, -2.5 + (R() - 0.5) * 0.8, -(12 + R() * 3))

  // Drawn last, so adding the jump does not change the traffic a seed produces.
  if (jump) {
    for (const c of cops) c.fords = R() < JUMP.copFordShare
    // Nothing starts on the ramps or in the river.
    for (let i = traffic.length - 1; i >= 0; i--) {
      if (traffic[i].s > JUMP_START - 12 && traffic[i].s < JUMP_END + 12) traffic.splice(i, 1)
    }
  }

  const blocked = course.roadblock !== null && (params.roadblock ?? heat >= BLOCK.fromHeat)
  const block: BlockState | null = blocked && course.roadblock
    ? { s: course.roadblock.s, open: course.roadblock.open, warned: false, smashed: false, smashedAt: 0, smashedLat: 0, flagman: 'waving' }
    : null
  if (block) {
    // Whatever was heading for the roadblock the driver's way has already been turned back.
    for (let i = traffic.length - 1; i >= 0; i--) {
      const t = traffic[i]
      if (t.dir > 0 && t.s > block.s - BLOCK.clearedBefore && t.s < block.s + 25) traffic.splice(i, 1)
    }
  }

  return {
    params: { ...params, cargo, heat },
    course, jump, tracksWarned: 0,
    vehicle,
    body: { halfLen: spec.halfLen, halfWid: spec.halfWid },
    status: 'running',
    time: 0, overTime: 0, meter: 0, shake: 0,
    copTop: chasePoliceSpeed(heat, vehicle),
    player: { s: 0, lat: 2.5, v: 14, latVel: 0, steer: 0, cargo, invuln: 0, dumpCd: 0, smashed: 0, dumped: 0, y: 0, vy: 0, air: false, wet: false, rough: 0, track: null },
    startCargo: cargo,
    copsWrecked: 0,
    warned: false,
    jumpWarned: false,
    block, officerStruck: false,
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
    ...(sim.officerStruck ? { officerStruck: true } : {}),
  }
}

/** Advance the chase by `dt` seconds. Returns what happened during the step. */
export function stepChase(sim: ChaseSim, input: ChaseInput, dt: number): ChaseEvent[] {
  const events: ChaseEvent[] = []
  useCourse(sim.course)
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

/** The player has come down in the river: part of the load is gone, and the car has to wade out. */
function splash(sim: ChaseSim, events: ChaseEvent[]): void {
  const P = sim.player
  const lost = Math.ceil(P.cargo * JUMP.splashCargoLost)
  P.cargo -= lost; P.smashed += lost
  P.wet = true; P.y = -JUMP.waterDrop
  P.v = Math.min(P.v, JUMP.wadeSpeed); P.latVel = 0
  sim.shake = 1
  events.push({ type: 'splash', cratesLost: lost })
}

/** Traffic on its way to the broken bridge, from either side. */
function nearBridge(t: TrafficCar): boolean {
  return t.dir > 0 ? t.s > JUMP.lip - 320 && t.s < JUMP.lip : t.s < JUMP_END + 320 && t.s > JUMP.lip
}

/** Traffic that has reached the broken bridge from either side. */
function waitsAtBridge(t: TrafficCar): boolean {
  return t.dir > 0
    ? t.s > JUMP.lip - JUMP.trafficStopsWithin && t.s < JUMP.lip
    : t.s < JUMP_END + JUMP.trafficStopsWithin && t.s > JUMP.lip
}

function stepRunning(sim: ChaseSim, input: ChaseInput, dt: number, events: ChaseEvent[]): void {
  const P = sim.player
  const B = sim.block
  sim.time += dt
  P.invuln -= dt
  P.dumpCd -= dt

  if (input.dump && P.cargo > 0 && P.dumpCd <= 0 && !P.air && !P.wet) {
    P.cargo--; P.dumped++; P.dumpCd = T.dumpCooldown
    sim.crates.push({ s: P.s - sim.body.halfLen - 0.6, lat: P.lat, v: P.v * 0.55, rot: 0, hit: false })
    events.push({ type: 'dumped' })
  }

  /* player */
  const jump = sim.jump
  const before = P.s
  P.steer += clamp(clamp(input.steer, -1, 1) - P.steer, -dt * 7, dt * 7)
  if (P.air) {
    // In the air nothing the driver does changes where the car comes down.
    P.vy -= JUMP.gravity * dt
    P.y += P.vy * dt
    P.lat += P.latVel * dt
    P.s += P.v * dt
  } else {
    // The highway is the way on. A car is on the shortcut only while it has been steered onto the
    // dirt: it joins when its wheels are on the dirt road and off the paving, and it is back on the
    // highway as soon as it is on the paving again, which is where the dirt road ends up.
    const fork = trackAt(P.s)
    let next = P.track
    if (!fork) next = null
    // The last stretch runs back into the highway: a car comes off there, it cannot get on.
    else if (onDirtRoad(fork, P.s, P.lat)) { if (P.track || !merging(fork, P.s)) next = fork }
    // Off the dirt and back within reach of the highway, it is the highway's again.
    else if (P.track && Math.abs(P.lat) <= LAT_LIMIT) next = null
    if (next !== P.track) {
      // Sideways speed is measured from whichever road the car is on, and the two are moving apart
      // or together. Carry the difference over, so the car keeps the line it was on.
      const drift = (t: DirtTrack | null) => (t ? trackSlope(t, clamp(P.s, t.from, t.to)) * P.v : 0)
      P.latVel += drift(P.track) - drift(next)
      P.track = next
    }
    // On a dirt road, sideways is measured from the track; on the highway, from the centre line.
    const centre = P.track ? (trackLat(P.track, P.s) as number) : 0
    let local = P.lat - centre
    const onTrack = !!P.track && Math.abs(local) <= DIRT.halfWidth
    const offRoad = P.track ? !onTrack : Math.abs(P.lat) > ROAD_HALF + 0.4
    // The open verge at a roadblock has been driven flat by everyone the police waved round it.
    const onVerge = offRoad && !!B && !P.track && Math.abs(P.s - B.s) < BLOCK.vergeReach && P.lat * B.open > 0
    let vmax = chaseTopSpeed(sim.vehicle, P.cargo) * (onVerge ? BLOCK.vergeSpeed : offRoad ? T.offRoadSpeed : 1) * (input.brake ? 0.45 : 1)
    if (P.wet) vmax = Math.min(vmax, JUMP.wadeSpeed)
    P.v += (vmax - P.v) * (P.v < vmax ? 0.6 : 1.8) * dt
    if (P.wet) P.v = Math.min(P.v, JUMP.wadeSpeed)
    // Steering pushes sideways; a bend pushes the car to the outside of it. The highway's swing
    // round a shortcut is a sharp one; the dirt road, going straight, does not share it.
    const bend = P.track ? ddcx(P.s) - bulgeBend(P.track, P.s) : ddcx(P.s)
    P.latVel += (P.steer * 24 * Math.min(1, P.v / 10) - bend * P.v * P.v * T.curvePush - P.latVel * 3.2) * dt
    local += P.latVel * dt
    // The ditch runs along the far side of a dirt road; the side towards the highway is open field.
    if (P.track) {
      if (local * P.track.side > DIRT.latLimit) { local = DIRT.latLimit * P.track.side; P.latVel = 0 }
    } else if (Math.abs(local) > LAT_LIMIT) { local = LAT_LIMIT * Math.sign(local); P.latVel = 0 }
    // The highway is the long way round a shortcut's bend; the dirt road is the straight line.
    P.s += P.v * dt * (P.track ? 1 : roadPace(P.s))
    P.lat = (P.track ? trackLat(P.track, P.s) ?? P.track.side * DIRT.endLat : 0) + local
    // Rough going shakes crates off a heavy load.
    if (onTrack && Math.abs(centre) > ROAD_HALF + DIRT.halfWidth && P.cargo > CHASE_VEHICLES[sim.vehicle].cargoSlots * T.dirtSafeLoad) {
      P.rough += P.v * dt
      if (P.rough >= T.dirtCrateEvery) {
        P.rough = 0; P.cargo--; P.smashed++
        sim.shake = Math.max(sim.shake, 0.5)
        events.push({ type: 'shaken' })
      }
    }
  }
  if (P.air && Math.abs(P.lat) > LAT_LIMIT) { P.lat = LAT_LIMIT * Math.sign(P.lat); P.latVel = 0 }

  const nextTrack = sim.course.tracks[sim.tracksWarned]
  if (nextTrack && P.s > nextTrack.from - DIRT.warnDistance) {
    sim.tracksWarned++
    events.push({ type: 'dirt_ahead', side: nextTrack.side })
  }

  if (jump) {
    if (!sim.jumpWarned && P.s > JUMP.lip - JUMP.warnDistance) { sim.jumpWarned = true; events.push({ type: 'jump_ahead' }) }
    const onRamp = Math.abs(P.lat) <= ROAD_HALF
    if (P.air) {
      // Come down on whatever is underneath: the far ramp, the road beyond it, or the river.
      const short = before < JUMP_FAR && P.s >= JUMP_FAR && P.y < JUMP.rampRise - JUMP.lipTolerance
      if (short) P.s = JUMP_FAR - 0.5          // into the bank below the ramp, and back into the water
      if (short || (P.y <= jumpSurface(P.s) && P.vy < 0)) {
        P.air = false; P.vy = 0
        if (overWater(P.s)) splash(sim, events)
        else { P.y = jumpSurface(P.s); sim.shake = Math.max(sim.shake, 0.7); events.push({ type: 'landed' }) }
      }
    } else if (!P.wet && before < JUMP.lip && P.s >= JUMP.lip) {
      // Off the end of the ramp, or straight off the bank beside it.
      P.air = true
      P.y = onRamp ? JUMP.rampRise : 0
      P.vy = onRamp ? launchSpeedUp(P.v) : 0
      events.push({ type: 'airborne' })
    } else if (P.wet) {
      // Wade across, then scramble up the far bank.
      if (!overWater(P.s)) {
        P.y = Math.min(jumpSurface(P.s), P.y + JUMP.climbRate * dt)
        if (P.y >= jumpSurface(P.s) || P.s >= JUMP_END) { P.wet = false; P.y = jumpSurface(P.s) }
      }
    } else {
      P.y = onRamp ? jumpSurface(P.s) : 0
    }
  }
  const grounded = !P.air && !P.wet

  for (const o of SCENERY.obstacles) {
    if (jump && (!grounded || (o.s > JUMP_START - 4 && o.s < JUMP_END + 4))) continue
    if (Math.abs(o.s - P.s) < 1.3 && Math.abs(o.lat - P.lat) < o.r + sim.body.halfWid && P.invuln <= 0) {
      P.latVel = -Math.sign(P.lat) * 5
      crash(sim, o.kind, events)
      P.v *= T.obstacleSpeedKept
    }
  }
  if (!sim.warned && P.s > RUN - 220) { sim.warned = true; events.push({ type: 'county_line_ahead' }) }

  /* the roadblock */
  if (B) {
    if (!B.warned && P.s > B.s - BLOCK.warnDistance) {
      B.warned = true
      const need = ramSpeed(sim.vehicle)
      events.push({ type: 'roadblock_ahead', open: B.open, ramMph: need === null ? null : Math.ceil(need * 2.237) })
    }
    // The officer flagging traffic down. He gets clear of a slow car, or one that is not coming at him.
    const flag = B.s - BLOCK.flagmanAhead
    if (B.flagman === 'waving' && before < flag && P.s >= flag) {
      const onHim = Math.abs(P.lat - BLOCK.flagmanLat) < BLOCK.flagmanReach + sim.body.halfWid
      if (grounded && onHim && P.v >= BLOCK.flagmanJumpsBelow) {
        B.flagman = 'down'
        sim.officerStruck = true
        sim.shake = Math.max(sim.shake, 0.6)
        events.push({ type: 'officer_struck' })
      } else B.flagman = 'clear'
    }
    const front = B.s - sim.body.halfLen
    if (!B.smashed && grounded && before < front && P.s >= front) {
      // How far towards the open verge the car is; the verge is clear, everything else is not.
      const out = P.lat * B.open
      if (out - sim.body.halfWid < BLOCK.shoulderFrom) {
        const need = ramSpeed(sim.vehicle)
        // The far verge has the wagon on it, and nothing rams through that.
        const wagon = -out > ROAD_HALF + 0.3
        if (!wagon && need !== null && P.v >= need) {
          const clean = Math.abs(P.lat) <= BLOCK.gapHalf
          const cratesLost = Math.min(P.cargo, clean ? BLOCK.cleanCrates : BLOCK.roughCrates)
          P.cargo -= cratesLost; P.smashed += cratesLost
          P.v *= clean ? BLOCK.cleanSpeedKept : BLOCK.roughSpeedKept
          P.invuln = 1
          sim.shake = 1
          B.smashed = true; B.smashedAt = sim.time; B.smashedLat = P.lat
          events.push({ type: 'smashed_through', clean, cratesLost })
          // Whoever was on the bumper drives into what is left.
          for (const c of sim.cops) {
            const gap = P.s - c.s
            if (c.air || c.wet || c.stun > 0 || gap < 0 || gap > BLOCK.wreckageReach) continue
            c.stun = T.copStunSeconds; c.slide = (c.lat >= 0 ? -1 : 1) * 3
            sim.copsWrecked++
            events.push({ type: 'cop_wrecked', by: 'roadblock' })
          }
        } else {
          // Stopped dead against the cars, with the police a step away.
          P.s = front; P.v = 0; P.latVel = 0
          sim.shake = 1
          sim.status = 'caught'
          events.push({ type: 'stopped_at_block' }, { type: 'finished', escaped: false })
        }
      }
    }
  }

  /* traffic */
  const LEN = sim.body.halfLen + 1.9
  const WID = sim.body.halfWid + 0.8
  for (const t of sim.traffic) {
    t.s += t.v * dt * roadPace(t.s)
    if (t.wreck) {
      t.lat += t.vLat * dt; t.vLat *= 1 - 1.5 * dt
      t.v *= 1 - 1.2 * dt
      t.spin += t.spinV * dt; t.spinV *= 1 - 1.2 * dt
    } else if (jump && nearBridge(t)) {
      // The bridge is out: traffic pulls onto the verge and waits, queueing behind whoever got there first.
      let limit = waitsAtBridge(t) ? 0 : Infinity
      for (const o of sim.traffic) {
        if (o === t || o.wreck || o.dir !== t.dir) continue
        const ahead = (o.s - t.s) * t.dir
        if (ahead > 0 && ahead < JUMP.trafficQueueGap) limit = Math.min(limit, Math.abs(o.v))
      }
      if (limit < Math.abs(t.v)) {
        t.v = t.dir * Math.max(limit, Math.abs(t.v) - 14 * dt)
        const side = t.dir * JUMP.trafficPullOverLat
        t.lat += clamp(side - t.lat, -3 * dt, 3 * dt)
      }
    }
    if (B && !t.wreck) {
      // Nothing gets through a roadblock from either side: traffic stops short of it and queues.
      const toGo = (B.s - t.s) * t.dir
      if (toGo > 0 && toGo < 200) {
        let limit = toGo < (t.dir > 0 ? BLOCK.trafficHeldAt + BLOCK.flagmanAhead : BLOCK.trafficHeldBeyond) ? 0 : Infinity
        for (const o of sim.traffic) {
          if (o === t || o.wreck || o.dir !== t.dir) continue
          const ahead = (o.s - t.s) * t.dir
          if (ahead > 0 && ahead < BLOCK.trafficQueueGap) limit = Math.min(limit, Math.abs(o.v))
        }
        if (limit < Math.abs(t.v)) {
          t.v = t.dir * Math.max(limit, Math.abs(t.v) - 14 * dt)
          // Waved in to the kerb, which leaves the crown of the road clear.
          t.lat += clamp(t.dir * BLOCK.trafficHeldLat - t.lat, -2 * dt, 2 * dt)
        }
      }
    }
    if (!t.wreck && grounded && Math.abs(t.s - P.s) < LEN && Math.abs(t.lat - P.lat) < WID && P.invuln <= 0) {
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
    c.shoveCd -= dt
    c.pushed -= dt
    const gap = P.s - c.s
    // A car close behind a player who has turned onto the dirt road turns onto it too, if it has
    // not yet gone far past the fork; the rest keep to the highway.
    const fork = trackAt(c.s)
    if (!fork) c.track = null
    else if (!c.track && P.track === fork && gap > 0 && gap < T.copFollowGap && c.s - fork.from < DIRT.copTurnWithin) c.track = fork
    const copCentre = c.track ? (trackLat(c.track, c.s) as number) : 0
    if (c.air) {
      c.vy -= JUMP.gravity * dt
      c.y += c.vy * dt
      const short = c.s >= JUMP_FAR && c.s - c.v * dt < JUMP_FAR && c.y < JUMP.rampRise - JUMP.lipTolerance
      if (short) c.s = JUMP_FAR - 0.5
      if (short || (c.y <= jumpSurface(c.s) && c.vy < 0)) {
        c.air = false; c.vy = 0
        if (overWater(c.s)) {
          // In the river, and out of the chase for good.
          c.wet = true; c.v = 0; c.y = -JUMP.waterDrop
          sim.copsWrecked++
          events.push({ type: 'cop_wrecked', by: 'river' })
        } else c.y = jumpSurface(c.s)
      }
    } else if (c.wet) {
      // A wrecked car stays where it sank; a fording one crawls across and climbs out.
      if (c.fords) {
        c.v = JUMP.copFordSpeed
        if (!overWater(c.s)) {
          c.y = Math.min(jumpSurface(c.s), c.y + JUMP.climbRate * dt)
          if (c.y >= jumpSurface(c.s) || c.s >= JUMP_END) { c.wet = false; c.y = jumpSurface(c.s) }
        }
      }
    } else if (c.stun > 0) {
      c.stun -= dt
      c.v = Math.max(2, c.v - 26 * dt)
      c.spin += dt * 10
      c.lat = clamp(c.lat + c.slide * dt, copCentre - 9, copCentre + 9)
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
      // A car that will not jump slows for the bank and fords the river.
      if (jump && c.fords && c.s > JUMP_START - 30 && c.s < JUMP.lip) target = Math.min(target, JUMP.copFordSpeed)
      // A roadblock still standing is in the police's way too: they slow and go round by the open verge.
      const round = !!B && !B.smashed && !c.track && c.s < B.s + 8 && c.s > B.s - BLOCK.copSteerFrom
      if (B && round) {
        target = Math.min(target, BLOCK.copPassSpeed + Math.max(0, B.s - 25 - c.s) * 0.5)
        if (c.lat * B.open < BLOCK.shoulderFrom + 0.9) target = Math.min(target, Math.max(0, B.s - 6 - c.s) * 1.5)
      }
      c.v += clamp(target - c.v, -16 * dt, 6 * dt)
      let wantLat = gap < 30 ? P.lat + c.slot : c.lat
      if (c.track) {
        // On the dirt road: close in on the player if they are on it too, else hold the middle.
        const playerLocal = P.track === c.track ? P.lat - (trackLat(P.track, P.s) as number) : 0
        wantLat = copCentre + clamp(gap < 30 && P.track === c.track ? playerLocal + c.slot * 0.6 : 0, -DIRT.halfWidth, DIRT.halfWidth)
      } else if (P.track) wantLat = clamp(c.lat, -2.5, 2.5)
      // Steer around traffic. Oncoming cars close much faster than ones going the same way, so
      // how far ahead counts depends on the closing speed. Of the lines that are clear, take
      // the one nearest to where this car wants to be.
      let blocked = false
      const ahead: TrafficCar[] = []
      for (const t of sim.traffic) {
        if (t.wreck || c.track) continue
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
      // Not in each other's tracks: a crate dropped on the verge should not stop the lot of them.
      if (B && round) wantLat = B.open * (BLOCK.copVergeLat + sim.cops.indexOf(c) * BLOCK.copVergeSpread)
      if (!c.track) wantLat = clamp(wantLat, -T.copLatLimit, T.copLatLimit)
      // A car that has just been struck is going where the blow sent it, not where it wants to.
      if (Math.abs(c.shove) < 1.5) {
        let step = clamp(wantLat - c.lat, -5.5 * dt, 5.5 * dt)
        // Level with the player and close, it stands its ground: it gives way only slowly, so a
        // player who swings at it connects instead of chasing it across the road.
        const off = c.lat - P.lat
        if (!c.track && Math.abs(gap) < SHOVE.standLength && Math.abs(off) < SHOVE.standWidth && step * off > 0) step = clamp(step, -SHOVE.giveWay * dt, SHOVE.giveWay * dt)
        c.lat += step
      }
      if (c.shove !== 0) {
        c.lat += c.shove * dt
        c.shove *= Math.max(0, 1 - SHOVE.decay * dt)
        if (Math.abs(c.shove) < 0.3) c.shove = 0
        if (!c.track) c.lat = clamp(c.lat, -T.copLatLimit, T.copLatLimit)
      }
    }
    const copBefore = c.s
    c.s += c.v * dt * (c.track ? 1 : roadPace(c.s))
    // No police car drives through its own roadblock, however it arrives.
    if (B && !B.smashed && !c.track && copBefore <= B.s - 3 && c.s > B.s - 3 && c.lat * B.open < BLOCK.shoulderFrom + 0.9) { c.s = B.s - 3; c.v = 0 }
    // A car on the dirt road is carried along with it as the highway bends away.
    if (c.track) c.lat += (trackLat(c.track, c.s) ?? c.track.side * DIRT.endLat) - copCentre
    if (jump && !c.air && !c.wet) {
      if (copBefore < JUMP.lip && c.s >= JUMP.lip) {
        if (c.fords && c.stun <= 0) { c.wet = true; c.y = -JUMP.waterDrop }
        else { c.air = true; c.y = JUMP.rampRise; c.vy = launchSpeedUp(c.v) }
      } else c.y = jumpSurface(c.s)
    }
    // Nobody is caught, rammed or wrecked while either car is in the air or in the river.
    if (c.air || c.wet || !grounded) continue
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
        // Side by side. Swing into the police car and it is knocked away; otherwise it shoulders
        // the player over, and the player can lean back on it.
        const sign = dl >= 0 ? 1 : -1
        const closing = P.latVel * sign
        if (!c.touch && closing > SHOVE.swing && c.shoveCd <= 0) {
          c.shove = sign * Math.min(SHOVE.throwMax, SHOVE.throwBase + closing * SHOVE.throwPerSwing)
          c.shoveCd = SHOVE.cooldown
          c.pushed = SHOVE.window
          P.latVel = -sign * SHOVE.rebound
          P.v *= SHOVE.speedKept
          sim.meter += SHOVE.meter
          sim.shake = Math.max(sim.shake, 0.5)
          events.push({ type: 'shoved' })
        } else {
          c.lat = P.lat + sign * WID
          P.latVel -= sign * 16 * dt
          if (closing > SHOVE.lean) { c.pushed = SHOVE.window; P.v = Math.max(0, P.v - SHOVE.grind * dt) }
        }
        c.touch = true
      }
    } else c.touch = false
    // Struck or pushed over the edge of the road: it has been run off it. Not on a dirt road, and
    // not where the police are on the verge anyway, going round their own roadblock.
    if (c.pushed > 0 && !c.track && Math.abs(c.lat) > ROAD_HALF + SHOVE.offRoad && !(B && !B.smashed && Math.abs(c.s - B.s) < BLOCK.copSteerFrom)) {
      c.stun = SHOVE.stun; c.slide = Math.sign(c.lat) * 4; c.shove = 0; c.pushed = 0
      sim.copsWrecked++
      sim.shake = Math.max(sim.shake, 0.3)
      events.push({ type: 'cop_wrecked', by: 'shove' })
      continue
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
        // Going round a roadblock in single file, the rest squeeze past a car that has spun out.
        if (B && front.stun > 0 && Math.abs(front.s - B.s) < BLOCK.copSteerFrom) continue
        back.s = front.s - 4
        back.v = Math.min(back.v, front.v)
      }
    }
  }
  sim.meter = clamp(sim.meter + (near ? (dt / T.meterFillSeconds) * (P.v < 7 ? 2 : 1) : -dt / T.meterDrainSeconds), 0, 1)

  if (sim.status !== 'running') return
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
