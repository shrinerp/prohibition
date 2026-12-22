import * as THREE from 'three'
import { CHASE_BUILDINGS, CHASE_VEHICLES } from './constants'
import { POLE_LAT, ROAD_HALF, RUN, SCENERY, cx, dcx, dhy, ground, hy, rng, smooth } from './road'
import type { ChaseSim, DroppedCrate } from './sim'
import type { QualityLevel } from './quality'

/**
 * Draws a ChaseSim with Three.js. Everything visual lives here; nothing in
 * this file changes the simulation. Create one per chase and call dispose()
 * when the chase is unmounted.
 */

const HORIZON = 0xe2a258
const DARK = 0x1c1816, BRASS = 0xb08d3c, GLASS = 0x2b2a2c, WOOD = 0x6e4f33, SKIN = 0xc99b78
const TRAFFIC_COLORS = [0x52604e, 0x6e3d2f, 0x3f4a5a, 0x7c6b4a, 0x2e2b2b, 0x8a7a5c, 0x5a4636]
const TREE_GREENS = [0x3f5230, 0x4c5a2c, 0x35482f, 0x5d6030, 0x7a6a2e]
// three r155+ uses physical light units; these match the look of the prototype (r128).
const LIGHT = Math.PI

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const onRoad = (s: number, lat: number, up = 0) => v3(cx(s) + lat, hy(s) + up, -s)

/** Collects boxes and cylinders into one flat-shaded, vertex-coloured mesh. */
class Builder {
  private p: number[] = []
  private c: number[] = []

  add(geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): this {
    const g = geo.index ? geo.toNonIndexed() : geo
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz))
    m.setPosition(x, y, z)
    g.applyMatrix4(m)
    const a = g.attributes.position.array
    const col = new THREE.Color(color)
    for (let i = 0; i < a.length; i += 3) {
      this.p.push(a[i], a[i + 1], a[i + 2])
      this.c.push(col.r, col.g, col.b)
    }
    if (g !== geo) g.dispose()
    geo.dispose()
    return this
  }
  box(w: number, h: number, d: number, color: number, x: number, y: number, z: number, ry = 0): this {
    return this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, 0, ry, 0)
  }
  wheel(x: number, y: number, z: number, r = 0.45, w = 0.24): this {
    return this.add(new THREE.CylinderGeometry(r, r, w, 10), 0x171311, x, y, z, 0, 0, Math.PI / 2)
  }
  /** a, b are the near corners (left, right); c, d the far corners. Faces up. */
  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, col1: THREE.Color, col2: THREE.Color = col1): this {
    this.p.push(a.x, a.y, a.z, b.x, b.y, b.z, d.x, d.y, d.z, a.x, a.y, a.z, d.x, d.y, d.z, c.x, c.y, c.z)
    for (let i = 0; i < 3; i++) this.c.push(col1.r, col1.g, col1.b)
    for (let i = 0; i < 3; i++) this.c.push(col2.r, col2.g, col2.b)
    return this
  }
  get empty(): boolean { return this.p.length === 0 }
  mesh(material: THREE.Material): THREE.Mesh {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3))
    g.computeVertexNormals()
    return new THREE.Mesh(g, material)
  }
}

interface PlayerCar { group: THREE.Group; crates: THREE.Mesh[]; lean: number }
interface PoliceCar { group: THREE.Group; lamp: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial> }

export class ChaseRenderer {
  readonly canvas: HTMLCanvasElement
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(62, 1, 0.5, 900)
  private body = new THREE.MeshLambertMaterial({ vertexColors: true })
  private glow = new THREE.MeshBasicMaterial({ vertexColors: true })
  private shadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
  })
  private shadowGeo = new THREE.CircleGeometry(1, 14)
  private dome!: THREE.Mesh
  private sun!: THREE.Mesh
  private player: PlayerCar
  private cops: PoliceCar[] = []
  private traffic: THREE.Group[] = []
  private crates = new Map<DroppedCrate, THREE.Mesh>()
  private camLat = 2.5
  private reducedMotion: boolean
  private pixelRatioCap = 2
  /** Vertical field of view at rest; wider on a tall, narrow screen so the whole road stays in view. */
  private baseFov = 60
  private treeMeshes: THREE.InstancedMesh[] = []
  private treeTotal = 0
  /** Trees close enough to the road to be hit. These are always drawn. */
  private treeMinimum = 0

  /** Throws if WebGL is not available. */
  constructor(private host: HTMLElement, sim: ChaseSim, opts: { reducedMotion?: boolean; quality?: QualityLevel } = {}) {
    this.reducedMotion = !!opts.reducedMotion
    if (opts.quality) this.pixelRatioCap = opts.quality.pixelRatioCap
    this.renderer = new THREE.WebGLRenderer({ antialias: true })
    this.canvas = this.renderer.domElement
    this.canvas.style.display = 'block'
    this.canvas.style.width = '100%'
    this.canvas.style.height = '100%'
    host.appendChild(this.canvas)
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.pixelRatioCap))
    this.renderer.setClearColor(HORIZON)
    this.scene.fog = new THREE.Fog(HORIZON, 110, 640)

    this.scene.add(new THREE.HemisphereLight(0xffdcaa, 0x3a2a26, 0.85 * LIGHT))
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.18 * LIGHT))
    const sunLight = new THREE.DirectionalLight(0xffb469, 0.95 * LIGHT)
    sunLight.position.set(-1, 0.55, -0.45)
    this.scene.add(sunLight)

    this.buildSky()
    this.buildWorld()
    this.buildTown(sim)

    this.player = this.buildPlayer(sim.vehicle)
    this.scene.add(this.player.group)
    for (let i = 0; i < sim.cops.length; i++) {
      const car = this.buildSedan(0x17161b, true) as PoliceCar
      this.cops.push(car)
      this.scene.add(car.group)
    }
    for (const t of sim.traffic) {
      const car = this.buildSedan(TRAFFIC_COLORS[t.color % TRAFFIC_COLORS.length], false)
      this.traffic.push(car.group)
      this.scene.add(car.group)
    }
    if (opts.quality) this.setQuality(opts.quality)
    this.resize()
  }

  resize(): void {
    const w = this.host.clientWidth || window.innerWidth
    const h = this.host.clientHeight || window.innerHeight
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.baseFov = ChaseRenderer.fovForAspect(w / h)
    this.camera.updateProjectionMatrix()
  }

  /**
   * Vertical field of view for a screen shape. Landscape screens use 60°. A
   * portrait phone would crop the road to a sliver at that angle, so narrower
   * screens widen it to keep about the same view from side to side.
   */
  static fovForAspect(aspect: number): number {
    const LANDSCAPE_FOV = 60, MIN_HORIZONTAL_FOV = 64, MAX_FOV = 88
    const rad = Math.PI / 180
    const needed = 2 * Math.atan(Math.tan((MIN_HORIZONTAL_FOV * rad) / 2) / Math.max(aspect, 0.2)) / rad
    return Math.min(MAX_FOV, Math.max(LANDSCAPE_FOV, needed))
  }

  /** Change how much is drawn. Never changes the simulation. */
  setQuality(q: QualityLevel): void {
    this.pixelRatioCap = q.pixelRatioCap
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatioCap))
    const count = Math.max(this.treeMinimum, Math.round(this.treeTotal * q.treeFraction))
    for (const m of this.treeMeshes) m.count = count
    this.resize()
  }

  /** `clock` is seconds since the chase mounted; it only drives blinking lights. */
  draw(sim: ChaseSim, dt: number, clock: number): void {
    const P = sim.player
    const slots = CHASE_VEHICLES[sim.vehicle].cargoSlots
    const shown = P.cargo > 0 ? Math.max(1, Math.round(Math.min(1, P.cargo / slots) * this.player.crates.length)) : 0
    this.player.crates.forEach((m, i) => { m.visible = i < shown })
    const slip = P.v > 1 ? P.latVel / Math.max(P.v, 8) : 0
    this.place(this.player.group, P.s, P.lat, -Math.atan(slip), P.steer * this.player.lean, ground(P.s, P.lat))

    const blink = Math.floor(clock * 6) % 2
    sim.cops.forEach((c, i) => {
      const car = this.cops[i]
      this.place(car.group, c.s, c.lat, c.spin)
      car.lamp.material.color.setHex((blink + i) % 2 ? 0xff3b2a : 0x5a1410)
      car.group.visible = c.s > P.s - 90
    })
    sim.traffic.forEach((t, i) => {
      const g = this.traffic[i]
      const rel = t.s - P.s
      g.visible = rel > -50 && rel < 660
      if (g.visible) this.place(g, t.s, t.lat, (t.dir < 0 ? Math.PI : 0) + t.spin, 0, undefined, t.dir < 0)
    })
    for (const d of sim.crates) {
      let m = this.crates.get(d)
      if (!m) {
        m = new Builder().box(0.6, 0.6, 0.6, 0xb0803f, 0, 0.3, 0).box(0.62, 0.12, 0.62, 0x7d5527, 0, 0.42, 0).mesh(this.body)
        this.crates.set(d, m)
        this.scene.add(m)
      }
      m.visible = !d.hit && P.s - d.s < 140
      if (m.visible) {
        m.position.set(cx(d.s) + d.lat, hy(d.s) + 0.06, -d.s)
        m.rotation.set(d.rot, d.rot * 0.7, 0)
      }
    }

    this.camLat += (P.lat - this.camLat) * Math.min(1, dt * 4)
    const back = P.s - 10.5
    const ahead = P.s + 16
    const k = this.reducedMotion ? 0 : sim.shake
    this.camera.position.set(
      cx(back) + this.camLat * 0.75 + (Math.random() - 0.5) * k * 0.7,
      Math.max(hy(back), hy(P.s)) + 5.3 + (Math.random() - 0.5) * k * 0.5,
      -back,
    )
    const fov = this.baseFov + (P.v / 35) * 10
    if (Math.abs(fov - this.camera.fov) > 0.05) { this.camera.fov = fov; this.camera.updateProjectionMatrix() }
    this.camera.lookAt(cx(ahead) + this.camLat * 0.4, hy(ahead) + 1.0, -ahead)

    this.dome.position.copy(this.camera.position)
    this.sun.position.set(this.camera.position.x - 230, this.camera.position.y + 62, this.camera.position.z - 640)
    this.sun.lookAt(this.camera.position)
    this.renderer.render(this.scene, this.camera)
  }

  dispose(): void {
    const materials = new Set<THREE.Material>()
    this.scene.traverse(o => {
      const mesh = o as THREE.Mesh
      if (mesh.geometry) mesh.geometry.dispose()
      const mat = mesh.material
      if (Array.isArray(mat)) mat.forEach(m => materials.add(m))
      else if (mat) materials.add(mat)
    })
    materials.forEach(m => {
      const map = (m as THREE.MeshBasicMaterial).map
      if (map) map.dispose()
      m.dispose()
    })
    this.shadowGeo.dispose()
    this.crates.clear()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.canvas.remove()
  }

  /* ---------- placement ---------- */

  private place(g: THREE.Object3D, s: number, lat: number, yawExtra = 0, roll = 0, y?: number, oncoming = false): void {
    g.position.set(cx(s) + lat, (y === undefined ? hy(s) : y) + 0.06, -s)
    g.rotation.set(Math.atan(dhy(s)) * (oncoming ? -1 : 1), -Math.atan(dcx(s)) + yawExtra, roll, 'YXZ')
  }

  /* ---------- sky ---------- */

  private buildSky(): void {
    const g = new THREE.SphereGeometry(700, 24, 16)
    const pos = g.attributes.position
    const cols: number[] = []
    const cH = new THREE.Color(HORIZON), cM = new THREE.Color(0x8d4a48), cT = new THREE.Color(0x2a1c31), tmp = new THREE.Color()
    for (let i = 0; i < pos.count; i++) {
      const t = pos.getY(i) / 700
      if (t <= 0.01) tmp.copy(cH)
      else if (t < 0.2) tmp.copy(cH).lerp(cM, smooth((t - 0.01) / 0.19))
      else tmp.copy(cM).lerp(cT, smooth((t - 0.2) / 0.45))
      cols.push(tmp.r, tmp.g, tmp.b)
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3))
    this.dome = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }))
    this.dome.frustumCulled = false
    this.dome.renderOrder = -2
    this.sun = new THREE.Mesh(new THREE.CircleGeometry(34, 24), new THREE.MeshBasicMaterial({ color: 0xffe6ad, fog: false, depthWrite: false }))
    this.sun.frustumCulled = false
    this.sun.renderOrder = -1
    this.scene.add(this.dome, this.sun)
  }

  /* ---------- land, road, trees, poles, barns, county line ---------- */

  private buildWorld(): void {
    const R = rng(1920)
    const LATS = [-230, -150, -95, -62, -40, -26, -16, -10, -6.5, 6.5, 10, 16, 26, 40, 62, 95, 150, 230]
    const S0 = -90, S1 = RUN + 440, STEP = 5
    const rows = Math.ceil((S1 - S0) / STEP)
    const grid: THREE.Vector3[][] = []
    for (let r = 0; r <= rows; r++) {
      const row: THREE.Vector3[] = []
      for (const lat of LATS) {
        const a = Math.abs(lat)
        const ss = S0 + r * STEP + (a > 8 ? (R() - 0.5) * 3 : 0)
        const ll = lat + (a > 12 ? (R() - 0.5) * a * 0.12 : 0)
        row.push(v3(cx(ss) + ll, ground(ss, ll) + (a > 12 ? (R() - 0.5) * 1.3 : 0), -ss))
      }
      grid.push(row)
    }
    const FIELDS = [0xb5893a, 0x9c7c3c, 0x6d6a34, 0x566030, 0x6c4b33, 0xa88438].map(h => new THREE.Color(h))
    const VERGE = new THREE.Color(0x7e6b3b), HILL = new THREE.Color(0x5f4c46)
    const shade = (c: THREE.Color) => c.clone().offsetHSL(0, 0, (R() - 0.5) * 0.06)
    const land = new Builder()
    for (let r = 0; r < rows; r++) {
      const s = S0 + r * STEP
      for (let c = 0; c < LATS.length - 1; c++) {
        const mid = Math.abs((LATS[c] + LATS[c + 1]) / 2)
        let base: THREE.Color
        if (mid < 11) base = VERGE
        else if (mid > 120) base = HILL
        else base = FIELDS[(((Math.floor(s / 70) * 7 + c * 13) % FIELDS.length) + FIELDS.length) % FIELDS.length]
        land.quad(grid[r][c], grid[r][c + 1], grid[r + 1][c], grid[r + 1][c + 1], shade(base), shade(base))
      }
    }
    this.scene.add(land.mesh(this.body))

    const roadMat = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
    const dashMat = new THREE.MeshBasicMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })
    const road = new Builder(), dash = new Builder()
    const RA = new THREE.Color(0x4f4239), RB = new THREE.Color(0x574a40), DC = new THREE.Color(0xe6d3a3)
    for (let s = S0, i = 0; s < S1; s += 4, i++) {
      road.quad(onRoad(s, -ROAD_HALF, 0.05), onRoad(s, ROAD_HALF, 0.05), onRoad(s + 4, -ROAD_HALF, 0.05), onRoad(s + 4, ROAD_HALF, 0.05), i % 2 ? RA : RB)
      if (i % 3 === 0) dash.quad(onRoad(s, -0.13, 0.08), onRoad(s, 0.13, 0.08), onRoad(s + 4, -0.13, 0.08), onRoad(s + 4, 0.13, 0.08), DC)
    }
    this.scene.add(road.mesh(roadMat), dash.mesh(dashMat))

    /* trees */
    const flat = (g: THREE.BufferGeometry) => { const n = g.toNonIndexed(); n.computeVertexNormals(); g.dispose(); return n }
    const coneG = flat(new THREE.ConeGeometry(1.8, 5.4, 6)); coneG.translate(0, 4.3, 0)
    const trunkG = flat(new THREE.CylinderGeometry(0.22, 0.32, 1.9, 5)); trunkG.translate(0, 0.95, 0)
    const n = SCENERY.trees.length
    const cones = new THREE.InstancedMesh(coneG, new THREE.MeshLambertMaterial({ color: 0xffffff }), n)
    const trunks = new THREE.InstancedMesh(trunkG, new THREE.MeshLambertMaterial({ color: 0x4a3526 }), n)
    const dummy = new THREE.Object3D(), tint = new THREE.Color()
    // Nearest to the road first, so lowering the drawn count drops far-off trees
    // and never one the car could hit.
    const ordered = [...SCENERY.trees].sort((a, b) => Math.abs(a.lat) - Math.abs(b.lat))
    this.treeMeshes = [cones, trunks]
    this.treeTotal = n
    this.treeMinimum = ordered.filter(t => Math.abs(t.lat) < 14).length
    ordered.forEach((t, i) => {
      dummy.position.set(cx(t.s) + t.lat, ground(t.s, t.lat) - 0.3, -t.s)
      dummy.rotation.set(0, t.rot, 0)
      dummy.scale.set(t.scale, t.scale * t.tall, t.scale)
      dummy.updateMatrix()
      cones.setMatrixAt(i, dummy.matrix)
      trunks.setMatrixAt(i, dummy.matrix)
      cones.setColorAt(i, tint.setHex(TREE_GREENS[t.tint % TREE_GREENS.length]))
    })
    cones.frustumCulled = false
    trunks.frustumCulled = false
    this.scene.add(cones, trunks)

    /* telegraph poles (right), fence posts (left), barns, sign posts */
    const props = new Builder()
    for (const pole of SCENERY.poles) {
      const p = onRoad(pole.s, POLE_LAT)
      props.add(new THREE.CylinderGeometry(0.13, 0.18, 7.6, 5), 0x3d2c22, p.x, p.y + 3.8, p.z)
      props.box(1.9, 0.14, 0.14, 0x3d2c22, p.x, p.y + 6.9, p.z)
    }
    for (let s = 430; s < RUN + 380; s += 8) {
      const p = onRoad(s, -7.3)
      props.box(0.14, 1.0, 0.14, 0x4a382b, p.x, p.y + 0.5, p.z)
    }
    for (let i = 0; i < 9; i++) {
      const s = 470 + i * 95 + R() * 40, side = i % 2 ? 1 : -1, lat = side * (30 + R() * 38)
      const x = cx(s) + lat, y = ground(s, lat), z = -s, ry = R() * 1.2
      props.box(8, 5, 11, 0x7a3226, x, y + 2.2, z, ry)
      props.add(new THREE.ConeGeometry(7.6, 3.4, 4), 0x2f2622, x, y + 6.4, z, 0, ry + Math.PI / 4, 0)
      if (i % 3 === 0) props.add(new THREE.CylinderGeometry(1.6, 1.6, 9, 7), 0x8a7f6a, x + 7 * Math.cos(ry), y + 4, z - 7 * Math.sin(ry))
    }
    for (const side of [-1, 1]) {
      const p = onRoad(RUN, side * 6.9)
      props.box(0.4, 7, 0.4, 0x2f2622, p.x, p.y + 3.5, p.z)
    }
    this.scene.add(props.mesh(this.body))

    const cv = document.createElement('canvas')
    cv.width = 1024; cv.height = 160
    const g2 = cv.getContext('2d')
    if (g2) {
      g2.fillStyle = '#ecdcb6'; g2.fillRect(0, 0, 1024, 160)
      g2.strokeStyle = '#1b1411'; g2.lineWidth = 8; g2.strokeRect(10, 10, 1004, 140)
      g2.fillStyle = '#1b1411'; g2.font = 'bold 100px Georgia, "Times New Roman", serif'
      g2.textAlign = 'center'; g2.textBaseline = 'middle'
      g2.fillText('COUNTY LINE', 512, 86)
    }
    const tex = new THREE.CanvasTexture(cv)
    tex.colorSpace = THREE.SRGBColorSpace
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(13.8, 2.15), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }))
    sign.position.copy(onRoad(RUN, 0, 6.2))
    sign.rotation.y = -Math.atan(dcx(RUN))
    this.scene.add(sign)
  }

  /** Buildings by the police stop; more and taller in bigger cities. */
  private buildTown(sim: ChaseSim): void {
    const tier = sim.params.populationTier
    const count = CHASE_BUILDINGS[tier] ?? 0
    if (!count) return
    const R = rng((sim.params.seed ^ 0x51ed) >>> 0)
    const BRICK = [0x6e3b2c, 0x7b5a43, 0x5d4a45, 0x8a6a4c, 0x4c3a36]
    const extra = tier === 'major' ? 13 : tier === 'large' ? 9 : 5
    const b = new Builder(), lit = new Builder()
    for (let i = 0; i < count; i++) {
      const side = i % 2 ? 1 : -1
      const s = 4 + Math.floor(i / 2) * 15 + R() * 4
      const w = 7 + R() * 3, d = 9 + R() * 4, h = 6 + R() * extra
      const lat = side * (12.6 + w / 2 + R() * 2.5)
      const x = cx(s) + lat, y = hy(s) - 1, z = -s
      b.box(w, h, d, BRICK[Math.floor(R() * BRICK.length)], x, y + h / 2, z).box(w + 0.5, 0.4, d + 0.5, 0x2c2421, x, y + h, z)
      for (let fy = 2.6; fy < h - 1.2; fy += 2.6) {
        for (let k = -1; k <= 1; k++) {
          if (R() < 0.55) lit.box(0.08, 1.1, 0.8, 0xf3c56c, x - side * (w / 2 + 0.03), y + fy, z + k * (d / 3.4))
        }
      }
    }
    this.scene.add(b.mesh(this.body))
    if (!lit.empty) this.scene.add(lit.mesh(this.glow))
  }

  /* ---------- cars ---------- */

  private finishCar(b: Builder, lights: Builder, halfLen: number, shadowWid: number): THREE.Group {
    const g = new THREE.Group()
    g.add(b.mesh(this.body))
    if (!lights.empty) g.add(lights.mesh(this.glow))
    const shadow = new THREE.Mesh(this.shadowGeo, this.shadowMat)
    shadow.rotation.x = -Math.PI / 2
    shadow.position.y = 0.05
    shadow.scale.set(shadowWid * 1.45, halfLen * 1.15, 1)
    g.add(shadow)
    return g
  }

  private buildSedan(color: number, police: boolean): { group: THREE.Group; lamp: PoliceCar['lamp'] | null } {
    const b = new Builder(), gl = new Builder()
    b.box(1.5, 0.22, 3.7, DARK, 0, 0.6, 0)
      .box(0.95, 0.55, 1.15, color, 0, 1.0, -1.15)
      .box(0.95, 0.65, 0.08, BRASS, 0, 1.02, -1.76)
      .box(1.5, 0.65, 1.7, color, 0, 1.03, 0.35)
      .box(1.4, 0.5, 1.6, GLASS, 0, 1.6, 0.35)
      .box(1.6, 0.1, 1.8, DARK, 0, 1.9, 0.35)
      .box(1.3, 0.45, 0.5, color, 0, 0.95, 1.5)
      .box(0.32, 0.08, 1.0, DARK, -0.86, 0.94, -1.15).box(0.32, 0.08, 1.0, DARK, 0.86, 0.94, -1.15)
      .wheel(-0.86, 0.45, -1.15).wheel(0.86, 0.45, -1.15).wheel(-0.86, 0.45, 1.2).wheel(0.86, 0.45, 1.2)
    if (police) b.box(0.05, 0.5, 1.1, 0xe9e2cf, -0.76, 1.05, 0.3).box(0.05, 0.5, 1.1, 0xe9e2cf, 0.76, 1.05, 0.3)
    gl.box(0.2, 0.2, 0.1, 0xffe9a8, -0.62, 1.05, -1.72).box(0.2, 0.2, 0.1, 0xffe9a8, 0.62, 1.05, -1.72)
      .box(0.16, 0.12, 0.06, 0xc4321f, -0.55, 0.95, 1.77).box(0.16, 0.12, 0.06, 0xc4321f, 0.55, 0.95, 1.77)
    const group = this.finishCar(b, gl, 1.9, 0.85)
    let lamp: PoliceCar['lamp'] | null = null
    if (police) {
      lamp = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.26, 0.3), new THREE.MeshBasicMaterial({ color: 0xff3b2a }))
      lamp.position.set(0, 2.08, 0.1)
      group.add(lamp)
    }
    return { group, lamp }
  }

  private buildPlayer(type: string): PlayerCar {
    const b = new Builder(), gl = new Builder()
    const spec = CHASE_VEHICLES[type]
    let slots: number[][] = []
    let lean = -0.05
    let shadowWid = spec.halfWid
    if (type === 'roadster') {
      const C = 0x9a3324
      b.box(1.5, 0.2, 3.9, DARK, 0, 0.52, 0)
        .box(1.0, 0.5, 1.8, C, 0, 0.87, -0.95).box(1.0, 0.6, 0.08, BRASS, 0, 0.9, -1.88)
        .box(1.45, 0.5, 1.1, C, 0, 0.87, 0.45).box(1.3, 0.4, 0.06, GLASS, 0, 1.3, -0.08)
        .box(1.1, 0.35, 0.3, 0x3a2a20, 0, 1.2, 0.9).box(1.2, 0.45, 0.9, C, 0, 0.85, 1.42)
        .box(0.4, 0.45, 0.3, 0x2b2420, -0.3, 1.35, 0.55).box(0.26, 0.26, 0.26, SKIN, -0.3, 1.72, 0.55).box(0.38, 0.08, 0.38, DARK, -0.3, 1.88, 0.55)
        .box(0.32, 0.08, 1.0, DARK, -0.86, 0.94, -1.25).box(0.32, 0.08, 1.0, DARK, 0.86, 0.94, -1.25)
        .wheel(-0.86, 0.45, -1.25).wheel(0.86, 0.45, -1.25).wheel(-0.86, 0.45, 1.3).wheel(0.86, 0.45, 1.3)
      gl.box(0.2, 0.2, 0.1, 0xffe9a8, -0.62, 0.95, -1.85).box(0.2, 0.2, 0.1, 0xffe9a8, 0.62, 0.95, -1.85)
        .box(0.16, 0.12, 0.06, 0xe0452c, -0.5, 0.85, 1.9).box(0.16, 0.12, 0.06, 0xe0452c, 0.5, 0.85, 1.9)
      for (const z of [1.2, 1.66]) for (const x of [-0.3, 0.3]) slots.push([x, 1.32, z])
    } else if (type === 'truck') {
      const C = 0x3f5266
      b.box(1.9, 0.25, 5.6, DARK, 0, 0.7, 0)
        .box(1.2, 0.7, 1.2, C, 0, 1.2, -2.1).box(1.2, 0.8, 0.08, BRASS, 0, 1.22, -2.74)
        .box(1.8, 0.8, 1.1, C, 0, 1.25, -1.0).box(1.7, 0.6, 1.0, GLASS, 0, 1.95, -1.0).box(1.9, 0.12, 1.25, DARK, 0, 2.3, -1.0)
        .box(2.0, 0.15, 3.3, WOOD, 0, 0.95, 1.1)
        .box(0.08, 0.7, 3.3, WOOD, -0.98, 1.35, 1.1).box(0.08, 0.7, 3.3, WOOD, 0.98, 1.35, 1.1).box(2.0, 0.7, 0.08, WOOD, 0, 1.35, -0.52)
        .wheel(-1.0, 0.52, -2.0, 0.52, 0.28).wheel(1.0, 0.52, -2.0, 0.52, 0.28).wheel(-1.0, 0.52, 1.5, 0.52, 0.42).wheel(1.0, 0.52, 1.5, 0.52, 0.42)
      gl.box(0.22, 0.22, 0.1, 0xffe9a8, -0.75, 1.25, -2.72).box(0.22, 0.22, 0.1, 0xffe9a8, 0.75, 1.25, -2.72)
        .box(0.18, 0.14, 0.06, 0xe0452c, -0.8, 0.85, 2.78).box(0.18, 0.14, 0.06, 0xe0452c, 0.8, 0.85, 2.78)
      for (const z of [-0.1, 0.62, 1.34, 2.06]) for (const x of [-0.6, 0, 0.6]) slots.push([x, 1.3, z])
    } else if (type === 'whiskey_runner') {
      const C = 0x8a6426
      b.wheel(0, 0.45, -0.85, 0.45, 0.16).wheel(0, 0.45, 0.8, 0.45, 0.16)
        .box(0.2, 0.3, 1.5, DARK, 0, 0.7, 0).box(0.32, 0.28, 0.6, C, 0, 0.98, -0.2).box(0.8, 0.06, 0.06, DARK, 0, 1.22, -0.6)
        .box(0.42, 0.6, 0.32, 0x3a2e26, 0, 1.45, 0.2).box(0.26, 0.26, 0.26, SKIN, 0, 1.9, 0.15).box(0.34, 0.1, 0.38, 0x5a3d25, 0, 2.06, 0.13)
        .box(0.7, 0.4, 1.3, C, 0.78, 0.7, 0.1).box(0.7, 0.06, 0.4, DARK, 0.78, 0.93, -0.6)
        .wheel(1.2, 0.4, 0.25, 0.4, 0.16)
      gl.box(0.18, 0.18, 0.1, 0xffe9a8, 0, 1.05, -0.95).box(0.12, 0.1, 0.06, 0xe0452c, 0, 0.8, 0.98)
      slots = [[0.78, 1.14, -0.05], [0.78, 1.14, 0.5], [0, 1.08, 0.75]]
      lean = 0.22
      shadowWid = 1.0
    } else {
      // workhorse (Model T pickup), also the fallback
      const C = 0x38513f
      b.box(1.5, 0.22, 3.7, DARK, 0, 0.6, 0)
        .box(0.95, 0.55, 1.15, C, 0, 1.0, -1.15).box(0.95, 0.65, 0.08, BRASS, 0, 1.02, -1.76)
        .box(1.5, 0.65, 1.0, C, 0, 1.03, -0.1).box(1.4, 0.5, 0.9, GLASS, 0, 1.6, -0.1).box(1.6, 0.1, 1.15, DARK, 0, 1.9, -0.1)
        .box(1.6, 0.12, 1.5, WOOD, 0, 0.78, 1.15)
        .box(0.08, 0.35, 1.5, WOOD, -0.78, 1.0, 1.15).box(0.08, 0.35, 1.5, WOOD, 0.78, 1.0, 1.15).box(1.6, 0.35, 0.08, WOOD, 0, 1.0, 1.9)
        .box(0.32, 0.08, 1.0, DARK, -0.86, 0.94, -1.15).box(0.32, 0.08, 1.0, DARK, 0.86, 0.94, -1.15)
        .wheel(-0.86, 0.45, -1.15).wheel(0.86, 0.45, -1.15).wheel(-0.86, 0.45, 1.2).wheel(0.86, 0.45, 1.2)
      gl.box(0.2, 0.2, 0.1, 0xffe9a8, -0.62, 1.05, -1.72).box(0.2, 0.2, 0.1, 0xffe9a8, 0.62, 1.05, -1.72)
        .box(0.16, 0.12, 0.06, 0xe0452c, -0.6, 0.72, 1.95).box(0.16, 0.12, 0.06, 0xe0452c, 0.6, 0.72, 1.95)
      for (const y of [1.1, 1.62]) for (const z of [0.8, 1.45]) for (const x of [-0.36, 0.36]) slots.push([x, y, z])
    }
    const group = this.finishCar(b, gl, spec.halfLen, shadowWid)
    const crates = slots.map(p => {
      const m = new Builder().box(0.5, 0.5, 0.5, 0xb0803f, 0, 0, 0).box(0.52, 0.1, 0.52, 0x7d5527, 0, 0.12, 0).mesh(this.body)
      m.position.set(p[0], p[1], p[2])
      group.add(m)
      return m
    })
    return { group, crates, lean }
  }
}
