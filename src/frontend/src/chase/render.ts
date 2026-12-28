import * as THREE from 'three'
import { CHASE_BUILDINGS, CHASE_VEHICLES } from './constants'
import { planRoadside, ROADSIDE, type Billboard, type PlacedBoard, type Still } from './roadside'
import { paintBoard } from './boardPaint'
import { DIRT, LAT_LIMIT, POLE_LAT, ROADBLOCK_ROOM, ROAD_HALF, RUN, SCENERY, clamp, currentCourse, cx, dcx, dhy, ground, hy, rng, smooth, trackLat, trackSlope, useCourse, type DirtTrack } from './road'
import { JUMP, JUMP_END, JUMP_FAR, JUMP_MIN_SPEED, JUMP_START } from './jump'
import { BLOCK } from './roadblock'
import { FRONT_REACH, planFarm, planTownBuilding, type Building, type TownKind } from './buildings'
import { DETAIL_PBR, finishOf, type Finish } from './finish'
import { DETAIL_METRES, DETAIL_SIZE, detailPixels, type DetailKind } from './textures'
import { DUSK, HEADLAMPS, beamPixels, glareFacing, starField } from './lamps'
import { SMOKE, puffAt, puffPixels, type Puff } from './smoke'
import { treeLook, treeShape } from './treeshapes'
import { POLICE_LAMP, policeCarParts, planJalopy, playerExtras, type Part } from './jalopy'
import { FIELD_LATS, fieldKind, planGroundCover, type CoverItem } from './groundcover'
import type { ChaseSim, DroppedCrate } from './sim'
import type { QualityLevel } from './quality'

/**
 * Draws a ChaseSim with Three.js. Everything visual lives here; nothing in
 * this file changes the simulation. Create one per chase and call dispose()
 * when the chase is unmounted.
 */

const HORIZON = DUSK.horizon
/** Where the sun's light comes from. */
const SUN_FROM = new THREE.Vector3(-1, 0.2, -0.45)
/** In the physically based mode: how strongly the sky is reflected, and how much of the plain fill light is kept. */
const PBR_LOOK = { sky: 1.0, fill: 0.72 }
const DARK = 0x1c1816, BRASS = 0xb08d3c, GLASS = 0x2b2a2c, WOOD = 0x6e4f33, SKIN = 0xc99b78
const TRAFFIC_COLORS = [0x52604e, 0x6e3d2f, 0x3f4a5a, 0x7c6b4a, 0x2e2b2b, 0x8a7a5c, 0x5a4636]
const TREE_GREENS = [0x3f5230, 0x4c5a2c, 0x35482f, 0x5d6030, 0x7a6a2e]
// three r155+ uses physical light units; these match the look of the prototype (r128).
const LIGHT = Math.PI

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const onRoad = (s: number, lat: number, up = 0) => v3(cx(s) + lat, hy(s) + up, -s)

/** Height of the ramps above the road, including both ends of each. */
const rampLift = (s: number) =>
  s <= JUMP_START || s >= JUMP_END ? 0
    : s <= JUMP.lip ? ((s - JUMP_START) / JUMP.rampLength) * JUMP.rampRise
      : s >= JUMP_FAR ? ((JUMP_END - s) / JUMP.rampLength) * JUMP.rampRise : 0
/** How far the land is dug out for the river: full depth between the banks, sloping up over a few metres either side. */
const riverCut = (s: number) =>
  (JUMP.waterDrop + 1.6) * smooth(Math.min(s - (JUMP.lip - 4), JUMP_FAR + 4 - s) / 5)
const RAMP_PITCH = Math.atan(JUMP.rampRise / JUMP.rampLength)

/** Collects boxes and cylinders into one flat-shaded, vertex-coloured mesh. */
class Builder {
  private p: number[] = []
  private c: number[] = []
  /** Roughness and metalness at every corner, for the physically based mode. */
  private f: number[] = []

  add(geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, finish: Finish = finishOf(color)): this {
    const g = geo.index ? geo.toNonIndexed() : geo
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz))
    m.setPosition(x, y, z)
    g.applyMatrix4(m)
    const a = g.attributes.position.array
    const col = new THREE.Color(color)
    for (let i = 0; i < a.length; i += 3) {
      this.p.push(a[i], a[i + 1], a[i + 2])
      this.c.push(col.r, col.g, col.b)
      this.f.push(finish.rough, finish.metal)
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
    for (let i = 0; i < 6; i++) this.f.push(0.92, 0)
    return this
  }
  get empty(): boolean { return this.p.length === 0 }
  mesh(material: THREE.Material): THREE.Mesh {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3))
    g.setAttribute('finish', new THREE.Float32BufferAttribute(this.f, 2))
    g.computeVertexNormals()
    return new THREE.Mesh(g, material)
  }
}

interface PlayerCar { group: THREE.Group; crates: THREE.Mesh[]; lean: number }
interface PoliceCar { group: THREE.Group; lamp: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> }

export class ChaseRenderer {
  readonly canvas: HTMLCanvasElement
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(62, 1, 0.5, 900)
  /**
   * Every lit material comes as a pair: a plain matte one, and a physically based one with relief,
   * roughness, metal and the sky reflected in it. Which of the two is on the meshes is a matter of
   * drawing quality.
   */
  private pairs: { plain: THREE.Material; pbr: THREE.Material }[] = []
  private pbr = false
  private pbrApplied = false
  private envMap: THREE.Texture | null = null
  private fill: { light: THREE.Light; full: number }[] = []
  private bodyPair!: { plain: THREE.Material; pbr: THREE.Material }
  private wallsPair!: { plain: THREE.Material; pbr: THREE.Material }
  /** Cars, props and everything else merged from parts. */
  private get body(): THREE.Material { return this.pbr ? this.bodyPair.pbr : this.bodyPair.plain }
  /** Walls and roofs: the same as `body`, with boards and courses in place of grime. */
  private get walls(): THREE.Material { return this.pbr ? this.wallsPair.pbr : this.wallsPair.plain }
  private details = new Map<DetailKind, THREE.DataTexture>()
  private stars!: THREE.Points
  private lamps: { group: THREE.Group; glare: THREE.Sprite[] }[] = []
  private lampWay = new THREE.Vector3()
  private beamMap: THREE.DataTexture | null = null
  private beamGeo: THREE.BufferGeometry | null = null
  private beamMat: THREE.MeshBasicMaterial | null = null
  private plumes: { x: number; y: number; z: number; sprites: THREE.Sprite[] }[] = []
  private puffMap: THREE.DataTexture | null = null
  private puff: Puff = { x: 0, y: 0, z: 0, size: 0, opacity: 0, turn: 0 }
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
  private camLift = 0
  /** The dirt road the camera last followed, and how far it has eased over to it (0 highway, 1 dirt road). */
  private camTrack: DirtTrack | null = null
  private camOnTrack = 0
  private camOnTrackVel = 0
  private jump = false
  /** The two police cars across the road, and the officer flagging traffic down before them. */
  private blockCars: { car: PoliceCar; side: 1 | -1 }[] = []
  private flagman: { group: THREE.Group; arm: THREE.Mesh } | null = null
  private splashes: { mesh: THREE.Mesh; age: number }[] = []
  private wasWet = new Map<object, boolean>()
  private reducedMotion: boolean
  private pixelRatioCap = 2
  /** Vertical field of view at rest; wider on a tall, narrow screen so the whole road stays in view. */
  private baseFov = 60
  private treeMeshes: { mesh: THREE.InstancedMesh; total: number; minimum: number }[] = []
  /** Ground cover, in stretches of road so what is behind the camera is not drawn. */
  private coverMeshes: { mesh: THREE.InstancedMesh; total: number }[] = []
  /** Height of the land as it is drawn, which is rougher than the smooth ground the cars use. */
  private landY: (s: number, lat: number) => number = ground

  /** Throws if WebGL is not available. */
  constructor(private host: HTMLElement, sim: ChaseSim, opts: { reducedMotion?: boolean; quality?: QualityLevel; placed?: readonly PlacedBoard[] } = {}) {
    this.reducedMotion = !!opts.reducedMotion
    useCourse(sim.course)
    this.jump = sim.jump
    if (opts.quality) this.pixelRatioCap = opts.quality.pixelRatioCap
    this.pbr = !!opts.quality?.pbr
    this.renderer = new THREE.WebGLRenderer({ antialias: true })
    this.surface({ vertexColors: true }, 'grime', true)
    this.bodyPair = this.pairs[this.pairs.length - 1]
    this.surface({ vertexColors: true }, 'siding', true)
    this.wallsPair = this.pairs[this.pairs.length - 1]
    this.canvas = this.renderer.domElement
    this.canvas.style.display = 'block'
    this.canvas.style.width = '100%'
    this.canvas.style.height = '100%'
    host.appendChild(this.canvas)
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.pixelRatioCap))
    this.renderer.setClearColor(HORIZON)
    this.scene.fog = new THREE.Fog(HORIZON, 110, 640)

    const hemi = new THREE.HemisphereLight(DUSK.skyLight, DUSK.groundLight, 0.85 * LIGHT * DUSK.fill)
    const ambient = new THREE.AmbientLight(0xffffff, 0.18 * LIGHT * DUSK.ambient)
    this.fill = [{ light: hemi, full: hemi.intensity }, { light: ambient, full: ambient.intensity }]
    this.scene.add(hemi, ambient)
    const sunLight = new THREE.DirectionalLight(DUSK.sunLight, 0.95 * LIGHT * DUSK.sunStrength)
    sunLight.position.copy(SUN_FROM)
    this.scene.add(sunLight)

    this.buildSky()
    this.buildWorld()
    this.buildTown(sim)
    this.buildRoadside(sim, opts.placed ?? [])
    if (sim.block) this.buildRoadblock(sim)

    this.player = this.buildPlayer(sim.vehicle)
    this.scene.add(this.player.group)
    for (let i = 0; i < sim.cops.length; i++) {
      const car = this.buildPolice() as PoliceCar
      this.cops.push(car)
      this.scene.add(car.group)
    }
    sim.traffic.forEach((t, i) => {
      // No two alike, and a different lot on the road every chase.
      const car = this.buildJalopy((sim.params.seed ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0, TRAFFIC_COLORS[t.color % TRAFFIC_COLORS.length])
      this.traffic.push(car)
      this.scene.add(car)
    })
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
    this.setPbr(q.pbr)
    for (const t of this.treeMeshes) t.mesh.count = Math.max(t.minimum, Math.ceil(t.total * q.treeFraction))
    for (const c of this.coverMeshes) c.mesh.count = Math.ceil(c.total * q.coverFraction)
    this.resize()
  }

  /** `clock` is seconds since the chase mounted; it only drives blinking lights. */
  draw(sim: ChaseSim, dt: number, clock: number): void {
    useCourse(sim.course)
    const P = sim.player
    const slots = CHASE_VEHICLES[sim.vehicle].cargoSlots
    const shown = P.cargo > 0 ? Math.max(1, Math.round(Math.min(1, P.cargo / slots) * this.player.crates.length)) : 0
    this.player.crates.forEach((m, i) => { m.visible = i < shown })
    const slip = P.v > 1 ? P.latVel / Math.max(P.v, 8) : 0
    this.place(this.player.group, P.s, P.lat, -Math.atan(slip), P.steer * this.player.lean, ground(P.s, P.lat) + P.y, false, this.pitchOf(P), P.track)
    if (this.jump) this.splashFor(P, P, dt)

    this.drawSmoke(clock)
    const blink = Math.floor(clock * 6) % 2
    sim.cops.forEach((c, i) => {
      const car = this.cops[i]
      this.place(car.group, c.s, c.lat, c.spin, 0, ground(c.s, c.lat) + c.y, false, this.pitchOf(c), c.track)
      if (this.jump) this.splashFor(c, c, 0)
      car.lamp.material.color.setHex((blink + i) % 2 ? 0xff3b2a : 0x5a1410)
      car.group.visible = c.s > P.s - 90
    })
    sim.traffic.forEach((t, i) => {
      const g = this.traffic[i]
      const rel = t.s - P.s
      g.visible = rel > -50 && rel < 660
      if (g.visible) this.place(g, t.s, t.lat, (t.dir < 0 ? Math.PI : 0) + t.spin, 0, undefined, t.dir < 0)
    })
    if (sim.block) this.drawRoadblock(sim, clock, blink)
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

    // On a dirt road the camera follows the track, which runs straight while the highway bends away.
    // It eases between the two roads instead of jumping when the car changes from one to the other.
    if (P.track) this.camTrack = P.track
    // A spring with no overshoot, so the move starts gently as well as ending gently.
    const K = 5, step = Math.min(dt, 0.05)
    this.camOnTrackVel += (K * K * ((P.track ? 1 : 0) - this.camOnTrack) - 2 * K * this.camOnTrackVel) * step
    this.camOnTrack = clamp(this.camOnTrack + this.camOnTrackVel * step, 0, 1)
    const ct = this.camTrack, onTrack = this.camOnTrack
    const line = (s: number) => cx(s) + (ct ? (trackLat(ct, clamp(s, ct.from, ct.to)) as number) * onTrack : 0)
    this.camLat += (P.lat - (line(P.s) - cx(P.s)) - this.camLat) * Math.min(1, dt * 4)
    this.camLift += (P.y - this.camLift) * Math.min(1, dt * 5)
    const back = P.s - 10.5
    const ahead = P.s + 16
    const k = this.reducedMotion ? 0 : sim.shake
    this.camera.position.set(
      line(back) + this.camLat * 0.75 + (Math.random() - 0.5) * k * 0.7,
      Math.max(hy(back), hy(P.s)) + 5.3 + this.camLift * 0.75 + (Math.random() - 0.5) * k * 0.5,
      -back,
    )
    const fov = this.baseFov + (P.v / 35) * 10
    if (Math.abs(fov - this.camera.fov) > 0.05) { this.camera.fov = fov; this.camera.updateProjectionMatrix() }
    this.camera.lookAt(line(ahead) + this.camLat * 0.4, hy(ahead) + 1.0 + this.camLift * 0.5, -ahead)

    this.dome.position.copy(this.camera.position)
    this.stars.position.copy(this.camera.position)
    this.sun.position.set(this.camera.position.x - 230, this.camera.position.y + DUSK.sunHeight, this.camera.position.z - 640)
    this.sun.lookAt(this.camera.position)
    // A lamp glares when its car is pointing at you, and not at all from behind.
    for (const car of this.lamps) {
      if (!car.group.visible) continue
      car.group.getWorldDirection(this.lampWay)
      const k = glareFacing(-this.lampWay.x, -this.lampWay.z, this.camera.position.x - car.group.position.x, this.camera.position.z - car.group.position.z)
      for (const g of car.glare) { g.visible = k > 0.01; g.material.opacity = k * HEADLAMPS.glareOpacity }
    }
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
    this.details.forEach(t => t.dispose())
    this.pairs.forEach(p => { p.plain.dispose(); p.pbr.dispose() })
    this.envMap?.dispose()
    this.puffMap?.dispose()
    this.beamMap?.dispose()
    this.details.clear()
    this.shadowGeo.dispose()
    this.crates.clear()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.canvas.remove()
  }

  /* ---------- surface detail ---------- */

  /**
   * A lit material, as a matched pair (see `pairs`); returns whichever of the two is in use.
   * `kind` gives it a grain. `vertexFinish` says its meshes carry a roughness and metalness at
   * every corner (everything merged by a Builder does).
   */
  private surface(params: THREE.MeshLambertMaterialParameters, kind: DetailKind | null, vertexFinish = false): THREE.Material {
    const plain = new THREE.MeshLambertMaterial(params)
    const pbr = new THREE.MeshStandardMaterial({
      ...(params as THREE.MeshStandardMaterialParameters),
      roughness: kind ? DETAIL_PBR[kind].rough : 0.92, metalness: 0, envMapIntensity: PBR_LOOK.sky,
    })
    if (kind) {
      this.detail(plain, kind, false, false)
      this.detail(pbr, kind, true, vertexFinish)
    }
    this.pairs.push({ plain, pbr })
    return this.pbr ? pbr : plain
  }

  /**
   * Give a material a grain. The pattern is laid flat on whichever way a face points (floor, or
   * either wall), measured in the mesh's own metres. Its grey is multiplied over the colour
   * already there (mid-grey leaves it alone). On a physically based material the same pattern
   * also tilts the surface, so its relief catches the light, and moves its roughness.
   */
  private detail(material: THREE.Material, kind: DetailKind, physical: boolean, vertexFinish: boolean): void {
    let tex = this.details.get(kind)
    if (!tex) {
      tex = new THREE.DataTexture(detailPixels(kind), DETAIL_SIZE, DETAIL_SIZE, THREE.RGBAFormat)
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping
      tex.magFilter = THREE.LinearFilter
      tex.minFilter = THREE.LinearMipmapLinearFilter
      tex.generateMipmaps = true
      tex.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy())
      tex.needsUpdate = true
      this.details.set(kind, tex)
    }
    const map = tex, scale = 1 / DETAIL_METRES[kind], look = DETAIL_PBR[kind]
    material.onBeforeCompile = shader => {
      shader.uniforms.uDetail = { value: map }
      shader.uniforms.uDetailScale = { value: scale }
      shader.uniforms.uDetailBump = { value: look.bump }
      shader.uniforms.uDetailVary = { value: look.vary }
      const axes = physical ? '\nvarying vec3 vDetailX;\nvarying vec3 vDetailY;\nvarying vec3 vDetailZ;' : ''
      const finish = physical && vertexFinish
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nvarying highp vec3 vDetailPos;\nvarying vec3 vDetailNrm;${axes}${finish ? '\nattribute vec2 finish;\nvarying vec2 vFinish;' : ''}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vDetailPos = position;
          vDetailNrm = normal;
          ${finish ? 'vFinish = finish;' : ''}
          ${physical ? `
          // The mesh's own three directions as the camera sees them, to tilt the surface along.
          mat3 detailTurn = mat3(1.0);
          #ifdef USE_INSTANCING
            detailTurn = mat3(instanceMatrix);
          #endif
          vDetailX = normalize(normalMatrix * detailTurn[0]);
          vDetailY = normalize(normalMatrix * detailTurn[1]);
          vDetailZ = normalize(normalMatrix * detailTurn[2]);` : ''}`)
      let frag = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nuniform sampler2D uDetail;\nuniform float uDetailScale;\nuniform float uDetailBump;\nuniform float uDetailVary;\nvarying highp vec3 vDetailPos;\nvarying vec3 vDetailNrm;${axes}${finish ? '\nvarying vec2 vFinish;' : ''}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec3 dn = abs(vDetailNrm);
          int detailFace = dn.y >= dn.x && dn.y >= dn.z ? 0 : (dn.x > dn.z ? 1 : 2);
          vec2 duv = detailFace == 0 ? vDetailPos.xz : (detailFace == 1 ? vDetailPos.zy : vDetailPos.xy);
          vec4 detail = texture2D(uDetail, duv * uDetailScale);
          diffuseColor.rgb *= detail.b * 2.0;`)
      if (physical) {
        frag = frag
          .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = clamp(${finish ? 'vFinish.x' : 'roughnessFactor'} + (detail.b - 0.5) * uDetailVary, 0.05, 1.0);`)
          .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
          ${finish ? 'metalnessFactor = vFinish.y;' : ''}`)
          .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          vec3 detailAcross = detailFace == 1 ? vDetailZ : vDetailX;
          vec3 detailUp = detailFace == 0 ? vDetailZ : vDetailY;
          normal = normalize(normal + (detailAcross * (detail.r * 2.0 - 1.0) + detailUp * (detail.g * 2.0 - 1.0)) * uDetailBump);`)
      }
      shader.fragmentShader = frag
    }
    material.customProgramCacheKey = () => `detail-${kind}-${physical}-${vertexFinish}`
    material.needsUpdate = true
  }

  /**
   * Switch every mesh between its plain material and its physically based one. The first time,
   * this also photographs the sky for surfaces to reflect.
   */
  private setPbr(on: boolean): void {
    this.pbr = on
    if (on === this.pbrApplied) return
    this.pbrApplied = on
    if (on && !this.envMap) {
      const sky = new THREE.Scene()
      const dome = new THREE.Mesh(this.dome.geometry, this.dome.material)
      const sun = new THREE.Mesh(new THREE.CircleGeometry(60, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.4, 1.3), fog: false }))
      sun.position.copy(SUN_FROM).multiplyScalar(620)
      sun.lookAt(0, 0, 0)
      // What is below the horizon: the land, roughly, so the undersides of things are not black.
      const land = new THREE.Mesh(new THREE.CircleGeometry(900, 16), new THREE.MeshBasicMaterial({ color: 0x8a6a38, fog: false }))
      land.rotation.x = -Math.PI / 2
      land.position.y = -3
      sky.add(dome, sun, land)
      const pmrem = new THREE.PMREMGenerator(this.renderer)
      this.envMap = pmrem.fromScene(sky, 0.02, 1, 3000).texture
      pmrem.dispose()
      sun.geometry.dispose(); sun.material.dispose(); land.geometry.dispose(); land.material.dispose()
    }
    this.scene.environment = on ? this.envMap : null
    // The reflected sky lights everything a little, so the plain fill lights give way to it.
    for (const f of this.fill) f.light.intensity = f.full * (on ? PBR_LOOK.fill : 1)
    const swap = new Map<THREE.Material, THREE.Material>()
    for (const p of this.pairs) swap.set(on ? p.plain : p.pbr, on ? p.pbr : p.plain)
    this.scene.traverse(o => {
      const mesh = o as THREE.Mesh
      const to = mesh.material && !Array.isArray(mesh.material) ? swap.get(mesh.material) : undefined
      if (to) mesh.material = to
    })
  }

  /* ---------- placement ---------- */

  private place(g: THREE.Object3D, s: number, lat: number, yawExtra = 0, roll = 0, y?: number, oncoming = false, pitch = 0, track: DirtTrack | null = null): void {
    g.position.set(cx(s) + lat, (y === undefined ? hy(s) : y) + 0.06, -s)
    // A car on a dirt road points along it, not along the highway bending away beside it.
    const heading = dcx(s) + (track ? trackSlope(track, s) : 0)
    g.rotation.set(Math.atan(dhy(s)) * (oncoming ? -1 : 1) + pitch, -Math.atan(heading) + yawExtra, roll, 'YXZ')
  }

  /** Nose up on the take-off ramp, along its path through the air, nose down into the water. */
  private pitchOf(c: { s: number; v: number; y: number; vy: number; air: boolean; wet: boolean }): number {
    if (!this.jump) return 0
    if (c.air) return Math.atan2(c.vy, Math.max(c.v, 1))
    if (c.wet) return -0.12
    if (c.y <= 0.01) return 0
    return c.s < JUMP.lip ? RAMP_PITCH : -RAMP_PITCH
  }

  /** A ring of white water where a car has just gone into the river. */
  private splashFor(key: object, c: { s: number; lat: number; wet: boolean }, dt: number): void {
    const was = this.wasWet.get(key) ?? false
    if (c.wet && !was) {
      const mesh = new THREE.Mesh(
        new THREE.RingGeometry(0.6, 1.5, 18),
        new THREE.MeshBasicMaterial({ color: 0xf3ead2, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }),
      )
      mesh.rotation.x = -Math.PI / 2
      mesh.position.set(cx(c.s) + c.lat, this.waterY() + 0.08, -c.s)
      this.scene.add(mesh)
      this.splashes.push({ mesh, age: 0 })
    }
    this.wasWet.set(key, c.wet)
    if (dt <= 0) return
    for (let i = this.splashes.length - 1; i >= 0; i--) {
      const sp = this.splashes[i]
      sp.age += dt
      const k = 1 + sp.age * 7
      sp.mesh.scale.set(k, k, 1)
      ;(sp.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.9 - sp.age * 0.75)
      if (sp.age > 1.2) {
        this.scene.remove(sp.mesh)
        sp.mesh.geometry.dispose()
        ;(sp.mesh.material as THREE.Material).dispose()
        this.splashes.splice(i, 1)
      }
    }
  }

  private waterY(): number { return hy(JUMP.lip + JUMP.gap / 2) - JUMP.waterDrop + 0.3 }

  /* ---------- sky ---------- */

  private buildSky(): void {
    const g = new THREE.SphereGeometry(700, 24, 16)
    const pos = g.attributes.position
    const cols: number[] = []
    const cH = new THREE.Color(HORIZON), cM = new THREE.Color(DUSK.band), cT = new THREE.Color(DUSK.zenith), tmp = new THREE.Color()
    for (let i = 0; i < pos.count; i++) {
      const t = pos.getY(i) / 700
      if (t <= 0.01) tmp.copy(cH)
      else if (t < DUSK.bandAt) tmp.copy(cH).lerp(cM, smooth((t - 0.01) / (DUSK.bandAt - 0.01)))
      else tmp.copy(cM).lerp(cT, smooth((t - DUSK.bandAt) / 0.4))
      cols.push(tmp.r, tmp.g, tmp.b)
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3))
    this.dome = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }))
    this.dome.frustumCulled = false
    this.dome.renderOrder = -2
    this.sun = new THREE.Mesh(new THREE.CircleGeometry(34, 24), new THREE.MeshBasicMaterial({ color: DUSK.sun, fog: false, depthWrite: false }))
    this.sun.frustumCulled = false
    this.sun.renderOrder = -1
    // The first stars, high up where the sky has gone dark.
    const starAt: number[] = [], starCol: number[] = []
    for (const st of starField()) {
      starAt.push(st.x * 680, st.y * 680, st.z * 680)
      starCol.push(st.bright, st.bright * 0.95, st.bright * 0.85)
    }
    const sg = new THREE.BufferGeometry()
    sg.setAttribute('position', new THREE.Float32BufferAttribute(starAt, 3))
    sg.setAttribute('color', new THREE.Float32BufferAttribute(starCol, 3))
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending }))
    this.stars.frustumCulled = false
    this.stars.renderOrder = -1
    this.scene.add(this.dome, this.sun, this.stars)
  }

  /* ---------- land, road, trees, poles, barns, county line ---------- */

  private buildWorld(): void {
    const course = currentCourse()
    // The classic course keeps the fields it has always had; other courses get their own.
    const R = rng(course.seed === null ? 1920 : course.scenerySeed ^ 0x51f15e)
    // Where a dirt road runs, the land's columns on that side are moved to sit either side of it,
    // so the ground is drawn level under the track however far from the highway it has got.
    const SIDE = [6.5, 10, 16, 26, 40, 62, 95, 150, 230]
    const column = (s: number, lat: number): { lat: number; rough: number } => {
      const t = course.tracks.find(t => t.side === Math.sign(lat) && s >= t.from && s <= t.to)
      if (!t) return { lat, rough: 1 }
      const a = Math.abs(trackLat(t, s) as number), w = smooth((a - 13) / 10)
      if (w <= 0) return { lat, rough: 1 }
      const gap = a - 13.5
      const moved = [6.5, 6.5 + gap / 3, 6.5 + (gap * 2) / 3, a - 7, a, a + 7, a + 22, a + 60, Math.max(230, a + 120)]
      const i = SIDE.indexOf(Math.abs(lat))
      return { lat: t.side * (SIDE[i] + (moved[i] - SIDE[i]) * w), rough: 1 - w }
    }
    const LATS = FIELD_LATS
    const S0 = -90, S1 = RUN + 440, STEP = 5
    const rows = Math.ceil((S1 - S0) / STEP)
    const grid: THREE.Vector3[][] = []
    for (let r = 0; r <= rows; r++) {
      const row: THREE.Vector3[] = []
      for (const lat of LATS) {
        const a = Math.abs(lat)
        // The random numbers are drawn either way, so a track does not reshuffle the rest of the land.
        const j1 = (R() - 0.5), j2 = (R() - 0.5), j3 = (R() - 0.5)
        const col = column(S0 + r * STEP, lat), rough = col.rough
        const ss = S0 + r * STEP + (a > 8 ? j1 * 3 * rough : 0)
        const ll = col.lat + (a > 12 ? j2 * a * 0.12 * rough : 0)
        const cut = this.jump ? riverCut(S0 + r * STEP) : 0
        row.push(v3(cx(ss) + ll, ground(ss, ll) + (a > 12 ? j3 * 1.3 * rough : 0) - cut, -ss))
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
        else base = FIELDS[fieldKind(course, s, c)]
        land.quad(grid[r][c], grid[r][c + 1], grid[r + 1][c], grid[r + 1][c + 1], shade(base), shade(base))
      }
    }
    this.scene.add(land.mesh(this.surface({ vertexColors: true }, 'ground')))
    // Small things have to stand on the land as drawn, so read the height back off the same grid.
    this.landY = (s, lat) => {
      const fr = clamp((s - S0) / STEP, 0, rows - 0.001), r = Math.floor(fr), tr = fr - r
      let c = 0
      while (c < LATS.length - 2 && lat > LATS[c + 1]) c++
      const tc = clamp((lat - LATS[c]) / (LATS[c + 1] - LATS[c]), 0, 1)
      const near = grid[r][c].y + (grid[r][c + 1].y - grid[r][c].y) * tc
      const far = grid[r + 1][c].y + (grid[r + 1][c + 1].y - grid[r + 1][c].y) * tc
      return near + (far - near) * tr
    }

    const roadMat = this.surface({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }, 'asphalt')
    const dashMat = new THREE.MeshBasicMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })
    const road = new Builder(), dash = new Builder()
    const RA = new THREE.Color(0x4f4239), RB = new THREE.Color(0x574a40), DC = new THREE.Color(0xe6d3a3)
    // The ramps are bare planks, so they stand out from the road.
    const PA = new THREE.Color(0xb08a55), PB = new THREE.Color(0x9a7648)
    for (let s = S0, i = 0; s < S1; s += 4, i++) {
      // The bridge is out: no road between the banks, and the road climbs a ramp on each side.
      if (this.jump && s >= JUMP.lip && s < JUMP_FAR) continue
      const u0 = this.jump ? rampLift(s) : 0, u1 = this.jump ? rampLift(s + 4) : 0
      road.quad(onRoad(s, -ROAD_HALF, 0.05 + u0), onRoad(s, ROAD_HALF, 0.05 + u0), onRoad(s + 4, -ROAD_HALF, 0.05 + u1), onRoad(s + 4, ROAD_HALF, 0.05 + u1), u0 + u1 > 0 ? (i % 2 ? PA : PB) : i % 2 ? RA : RB)
      if (i % 3 === 0 && u0 + u1 === 0) dash.quad(onRoad(s, -0.13, 0.08 + u0), onRoad(s, 0.13, 0.08 + u0), onRoad(s + 4, -0.13, 0.08 + u1), onRoad(s + 4, 0.13, 0.08 + u1), DC)
    }
    this.scene.add(road.mesh(roadMat), dash.mesh(dashMat))
    if (this.jump) this.buildRiver()

    // Dirt roads: a pale rutted strip that carries straight on where the highway bends away, and meets it again.
    if (course.tracks.length) {
      const dirt = new Builder()
      const DA = new THREE.Color(0x9b7a4c), DB = new THREE.Color(0x8c6d43), RUT = new THREE.Color(0x6f5535)
      const at = (s: number, lat: number, up: number) => v3(cx(s) + lat, ground(s, lat) + up, -s)
      for (const t of course.tracks) {
        for (let s = t.from, i = 0; s < t.to; s += 4, i++) {
          const s2 = Math.min(s + 4, t.to)
          const c0 = trackLat(t, s) as number, c1 = trackLat(t, s2) as number
          // Narrow at the very start, where it peels off the edge of the paving.
          const w0 = DIRT.halfWidth * (0.45 + 0.55 * smooth((s - t.from) / 30)), w1 = DIRT.halfWidth * (0.45 + 0.55 * smooth((s2 - t.from) / 30))
          if (w0 + w1 < 0.2) continue
          dirt.quad(at(s, c0 - w0, 0.14), at(s, c0 + w0, 0.14), at(s2, c1 - w1, 0.14), at(s2, c1 + w1, 0.14), i % 2 ? DA : DB)
          for (const rut of [-1.1, 1.1]) {
            if (w0 < 1.6 || w1 < 1.6) continue
            dirt.quad(at(s, c0 + rut - 0.22, 0.17), at(s, c0 + rut + 0.22, 0.17), at(s2, c1 + rut - 0.22, 0.17), at(s2, c1 + rut + 0.22, 0.17), RUT)
          }
        }
        this.roadSign(t.side > 0 ? 'SHORTCUT >' : '< SHORTCUT', t.from - 70, t.side * 7.4)
        this.roadSign(t.side > 0 ? '< SHARP BEND' : 'SHARP BEND >', t.from - 25, -t.side * 7.4)
      }
      this.scene.add(dirt.mesh(roadMat))
    }

    /* trees */
    this.buildTrees()
    this.buildGroundCover()

    /* telegraph poles (right), fence posts (left), barns, sign posts */
    const props = new Builder()
    for (const pole of SCENERY.poles) {
      if (this.jump && pole.s > JUMP.lip - 6 && pole.s < JUMP_FAR + 6) continue
      const p = onRoad(pole.s, POLE_LAT)
      props.add(new THREE.CylinderGeometry(0.13, 0.18, 7.6, 5), 0x3d2c22, p.x, p.y + 3.8, p.z)
      props.box(1.9, 0.14, 0.14, 0x3d2c22, p.x, p.y + 6.9, p.z)
    }
    for (let s = 430; s < RUN + 380; s += 8) {
      if (course.tracks.some(t => t.side === -1 && s > t.from && s < t.to && Math.abs((trackLat(t, s) as number) + 7.3) < DIRT.halfWidth + 1)) continue
      if (this.jump && s > JUMP.lip - 6 && s < JUMP_FAR + 6) continue
      // No fence where a roadblock's verge is driven.
      if (course.roadblock && Math.abs(s - course.roadblock.s) < ROADBLOCK_ROOM.cleared) continue
      const p = onRoad(s, -7.3)
      props.box(0.14, 1.0, 0.14, 0x4a382b, p.x, p.y + 0.5, p.z)
    }
    // Farms: a barn, and sometimes a house and a crib with it. No two the same.
    const farms = new Builder(), farmLit = new Builder()
    for (let i = 0; i < 9; i++) {
      const s = 470 + i * 95 + R() * 40, side = i % 2 ? 1 : -1, lat = side * (30 + R() * 38)
      const ry = R() * 1.2 + (side < 0 ? Math.PI : 0)
      for (const { building, dx, dz } of planFarm((course.scenerySeed + i * 7919) >>> 0)) {
        const ox = dx * Math.cos(ry) + dz * Math.sin(ry), oz = -dx * Math.sin(ry) + dz * Math.cos(ry)
        const fs = s - oz, fl = lat + ox
        this.addBuilding(farms, farmLit, building, cx(s) + fl, this.landY(fs, fl) - 0.3, -fs, ry)
      }
    }
    if (!farms.empty) this.scene.add(farms.mesh(this.walls))
    if (!farmLit.empty) this.scene.add(farmLit.mesh(this.glow))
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

  /** The river, the timber under both ramps, the stumps of the old bridge, and the warning signs. */
  private buildRiver(): void {
    const water = new Builder()
    const W1 = new THREE.Color(0x4f7d84), W2 = new THREE.Color(0x456f78)
    const y = this.waterY()
    const s0 = JUMP.lip - 5, s1 = JUMP_FAR + 5
    for (let lat = -240, i = 0; lat < 240; lat += 12, i++) {
      water.quad(
        v3(cx(s0) + lat, y, -s0), v3(cx(s0) + lat + 12, y, -s0),
        v3(cx(s1) + lat, y, -s1), v3(cx(s1) + lat + 12, y, -s1), i % 2 ? W1 : W2,
      )
    }
    this.scene.add(water.mesh(this.glow))

    const timber = new Builder()
    const TIMBER = 0x5a4130, DARK = 0x3d2c22
    for (const [from, to] of [[JUMP_START, JUMP.lip], [JUMP_FAR, JUMP_END]]) {
      // Trestles under the ramp: a pair of posts and a cross-beam every two metres, as tall as the ramp is there.
      for (let s = from + 1; s < to; s += 2) {
        const h = rampLift(s)
        if (h < 0.5) continue
        const ry = -Math.atan(dcx(s))
        for (const lat of [-ROAD_HALF + 0.3, ROAD_HALF - 0.3]) {
          const p = onRoad(s, lat)
          timber.box(0.32, h, 0.32, DARK, p.x, p.y + h / 2, p.z, ry)
        }
        const mid = onRoad(s, 0)
        timber.box(ROAD_HALF * 2, 0.26, 0.3, TIMBER, mid.x, mid.y + h - 0.2, mid.z, ry)
      }
      // A plank edge at the open end.
      const end = from === JUMP_START ? JUMP.lip : JUMP_FAR
      const e = onRoad(end, 0)
      timber.box(ROAD_HALF * 2 + 0.3, 0.3, 0.5, TIMBER, e.x, e.y + JUMP.rampRise - 0.1, e.z, -Math.atan(dcx(end)))
    }
    // Tall marker posts with red tops at the four corners of the gap, to aim between.
    for (const end of [JUMP.lip, JUMP_FAR]) {
      for (const lat of [-ROAD_HALF - 0.2, ROAD_HALF + 0.2]) {
        const p = onRoad(end, lat)
        timber.box(0.3, JUMP.rampRise + 3, 0.3, DARK, p.x, p.y + (JUMP.rampRise + 3) / 2, p.z)
        timber.box(0.5, 0.9, 0.5, 0xb3261a, p.x, p.y + JUMP.rampRise + 2.9, p.z)
      }
    }
    // What is left of the bridge: broken piers standing in the water.
    for (const [s, lat, h] of [[JUMP.lip + 5, -3.6, 3.4], [JUMP.lip + 5, 3.6, 2.6], [JUMP_FAR - 5, -3.6, 2.2], [JUMP_FAR - 5, 3.6, 3.8]]) {
      const p = onRoad(s, lat)
      timber.box(0.7, h, 0.7, 0x6b6257, p.x, p.y - JUMP.waterDrop - 1 + h / 2, p.z)
    }
    this.scene.add(timber.mesh(this.body))

    const mph = Math.ceil(JUMP_MIN_SPEED * 2.237)
    this.roadSign('BRIDGE OUT', JUMP.lip - 190, 7.4)
    this.roadSign(`JUMP ${mph} MPH`, JUMP.lip - 95, 7.4)
  }

  /* ---------- trees ---------- */

  /**
   * A handful of tree shapes, each drawn many times over. Trees are sorted into stretches of road
   * so the ones out of view are not drawn, and nearest the road first within each, so drawing
   * fewer drops far-off trees and never one the car could hit.
   */
  private buildTrees(): void {
    const AUTUMN = [0xb5651d, 0x9a3b1f, 0xc9a227, 0x6b7a2a, 0xa8742a]
    const STRETCH = 400
    const leafMat = this.surface({ vertexColors: true, side: THREE.DoubleSide }, 'foliage')
    const woodMat = this.surface({ vertexColors: true, side: THREE.DoubleSide }, 'grime')
    const shapes = new Map<string, { leaf: THREE.BufferGeometry | null; wood: THREE.BufferGeometry }>()
    const geometry = (positions: number[], shades: number[]) => {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
      g.setAttribute('color', new THREE.Float32BufferAttribute(shades.flatMap(v => [v, v, v]), 3))
      g.computeVertexNormals()
      return g
    }
    const groups = new Map<string, { look: ReturnType<typeof treeLook>; trees: typeof SCENERY.trees }>()
    for (const t of SCENERY.trees) {
      if (this.jump && t.s > JUMP.lip - 6 && t.s < JUMP_FAR + 6) continue
      const look = treeLook(t)
      const key = `${look.kind}:${look.variant}:${look.near}:${Math.floor(t.s / STRETCH)}`
      let g = groups.get(key)
      if (!g) groups.set(key, g = { look, trees: [] })
      g.trees.push(t)
    }
    const dummy = new THREE.Object3D(), tint = new THREE.Color()
    for (const { look, trees } of groups.values()) {
      const shapeKey = `${look.kind}:${look.variant}:${look.near}`
      let shape = shapes.get(shapeKey)
      if (!shape) {
        const made = treeShape(look.kind, look.variant, look.near)
        shapes.set(shapeKey, shape = { leaf: made.foliage.length ? geometry(made.foliage, made.foliageShade) : null, wood: geometry(made.wood, made.woodShade) })
      }
      trees.sort((a, b) => Math.abs(a.lat) - Math.abs(b.lat))
      const minimum = trees.filter(t => Math.abs(t.lat) < 14).length
      const leaf = shape.leaf ? new THREE.InstancedMesh(shape.leaf, leafMat, trees.length) : null
      const wood = new THREE.InstancedMesh(shape.wood, woodMat, trees.length)
      trees.forEach((t, i) => {
        dummy.position.set(cx(t.s) + t.lat, ground(t.s, t.lat) - 0.3, -t.s)
        dummy.rotation.set(0, t.rot, 0)
        dummy.scale.set(t.scale, t.scale * t.tall, t.scale)
        dummy.updateMatrix()
        wood.setMatrixAt(i, dummy.matrix)
        wood.setColorAt(i, tint.setHex(look.kind === 'snag' ? 0x8a8377 : look.kind === 'broadleaf' ? 0x4f3a2a : 0x4a3526))
        if (leaf) {
          leaf.setMatrixAt(i, dummy.matrix)
          leaf.setColorAt(i, tint.setHex(look.kind === 'broadleaf' ? AUTUMN[(t.tint + look.variant) % AUTUMN.length] : TREE_GREENS[t.tint % 4]))
        }
      })
      for (const mesh of leaf ? [leaf, wood] : [wood]) {
        mesh.computeBoundingSphere()
        this.treeMeshes.push({ mesh, total: trees.length, minimum })
        this.scene.add(mesh)
      }
    }
  }

  /* ---------- ground cover ---------- */

  /**
   * Grass, hedges, corn shocks and stones, and the wires between the telegraph poles. Each kind is
   * one shape drawn many times over, split into stretches of road so the ones out of view cost nothing.
   */
  private buildGroundCover(): void {
    const course = currentCourse()
    const plan = planGroundCover(course)
    const flat = (g: THREE.BufferGeometry) => { const n = g.index ? g.toNonIndexed() : g; n.computeVertexNormals(); if (n !== g) g.dispose(); return n }
    const inRiver = (s: number) => this.jump && s > JUMP.lip - 6 && s < JUMP_FAR + 6
    const STRETCH = 260
    const dummy = new THREE.Object3D(), tint = new THREE.Color()
    const sow = (items: CoverItem[], geo: THREE.BufferGeometry, colors: number[], sink: number, material: THREE.Material) => {
      const stretches = new Map<number, CoverItem[]>()
      for (const it of items) {
        if (inRiver(it.s)) continue
        const k = Math.floor(it.s / STRETCH)
        let list = stretches.get(k)
        if (!list) stretches.set(k, list = [])
        list.push(it)
      }
      for (const list of stretches.values()) {
        // Each stretch shares the one shape and the one material.
        const mesh = new THREE.InstancedMesh(geo, material, list.length)
        list.forEach((it, i) => {
          dummy.position.set(cx(it.s) + it.lat, this.landY(it.s, it.lat) - sink * it.scale, -it.s)
          dummy.rotation.set(0, it.rot, 0)
          dummy.scale.set(it.scale, it.scale * it.tall, it.scale)
          dummy.updateMatrix()
          mesh.setMatrixAt(i, dummy.matrix)
          mesh.setColorAt(i, tint.setHex(colors[it.tint % colors.length]))
        })
        mesh.computeBoundingSphere()
        this.coverMeshes.push({ mesh, total: list.length })
        this.scene.add(mesh)
      }
    }
    const lit = this.surface({ color: 0xffffff }, 'foliage')
    const blades = this.surface({ color: 0xffffff, side: THREE.DoubleSide }, null)

    // A tuft: four blades leaning out from one root.
    const tuft = new THREE.BufferGeometry()
    const pts: number[] = []
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4, lean = 0.22 + (i % 2) * 0.14, h = 0.5 + (i % 3) * 0.14
      const cxa = Math.cos(a), sza = Math.sin(a)
      pts.push(-sza * 0.09, 0, cxa * 0.09, sza * 0.09, 0, -cxa * 0.09, cxa * lean, h, sza * lean)
    }
    tuft.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    tuft.computeVertexNormals()
    sow(plan.tufts, tuft, [0x8f7d3a, 0xa38f45, 0x746c33, 0xb39c4e], 0.03, blades)

    const bush = flat(new THREE.IcosahedronGeometry(1, 0)); bush.scale(1.05, 0.8, 1.05); bush.translate(0, 0.55, 0)
    sow(plan.bushes, bush, [0x4c5a2c, 0x5d6030, 0x7a5a2a, 0x6b4226], 0.3, lit)

    const shock = flat(new THREE.ConeGeometry(0.8, 2.1, 7)); shock.translate(0, 1.05, 0)
    sow(plan.shocks, shock, [0xc9a24a, 0xb8923f], 0.25, lit)

    const rock = flat(new THREE.DodecahedronGeometry(0.6, 0)); rock.scale(1.2, 0.7, 1); rock.translate(0, 0.12, 0)
    sow(plan.rocks, rock, [0x6b6257, 0x7a6f60, 0x5a5048], 0.1, lit)

    // Two wires from each pole to the next, sagging between them. A missing pole breaks the line.
    const poles = SCENERY.poles.filter(p => !inRiver(p.s))
    const spans: [THREE.Vector3, THREE.Vector3][] = []
    for (let i = 0; i + 1 < poles.length; i++) {
      if (poles[i + 1].s - poles[i].s > 50) continue
      for (const arm of [-0.8, 0.8]) {
        const a = onRoad(poles[i].s, POLE_LAT + arm, 6.95), b = onRoad(poles[i + 1].s, POLE_LAT + arm, 6.95)
        const PARTS = 5
        for (let k = 0; k < PARTS; k++) {
          const at = (t: number) => a.clone().lerp(b, t).setY(a.y + (b.y - a.y) * t - 0.9 * 4 * t * (1 - t))
          spans.push([at(k / PARTS), at((k + 1) / PARTS)])
        }
      }
    }
    if (spans.length) {
      const wire = new THREE.InstancedMesh(new THREE.BoxGeometry(0.035, 0.035, 1), new THREE.MeshBasicMaterial({ color: 0x241c18 }), spans.length)
      spans.forEach(([a, b], i) => {
        dummy.position.copy(a).add(b).multiplyScalar(0.5)
        dummy.scale.set(1, 1, a.distanceTo(b))
        dummy.lookAt(b)
        dummy.updateMatrix()
        wire.setMatrixAt(i, dummy.matrix)
      })
      wire.frustumCulled = false
      this.scene.add(wire)
    }
  }

  /* ---------- the roadblock ---------- */

  /**
   * Two police cars nose to nose across the paving, sawhorses and a wagon closing one verge, the
   * other verge worn to dirt by everyone waved round, and an officer in the road before it all.
   */
  private buildRoadblock(sim: ChaseSim): void {
    const B = sim.block
    if (!B) return
    for (const side of [-1, 1] as const) {
      const car = this.buildPolice() as PoliceCar
      this.blockCars.push({ car, side })
      this.scene.add(car.group)
    }
    const yaw = -Math.atan(dcx(B.s))
    const fixed = new Builder(), lit = new Builder()
    const at = (ds: number, lat: number) => v3(cx(B.s + ds) + lat, ground(B.s + ds, lat), -(B.s + ds))
    const WHITE = 0xe9e2cf, POST = 0x2f2622
    /** A striped plank on two trestles, with a red lantern hung on it. */
    const sawhorse = (ds: number, lat: number, width: number) => {
      const p = at(ds, lat)
      fixed.box(width, 0.22, 0.12, WHITE, p.x, p.y + 1.0, p.z, yaw)
      for (let k = -1; k <= 1; k++) fixed.box(width / 7, 0.23, 0.13, 0xb3261a, p.x + Math.cos(yaw) * k * width * 0.29, p.y + 1.0, p.z - Math.sin(yaw) * k * width * 0.29, yaw)
      for (const e of [-1, 1]) {
        const q = at(ds, lat + e * (width / 2 - 0.2))
        fixed.box(0.1, 1.05, 0.55, POST, q.x, q.y + 0.52, q.z, yaw)
      }
      lit.box(0.2, 0.26, 0.2, 0xff5a2a, p.x, p.y + 1.28, p.z)
    }
    // The strip of paving between the cars and the open verge, and the whole of the other side.
    sawhorse(0, B.open * 4.55, 1.3)
    sawhorse(0, -B.open * 4.5, 1.2)
    sawhorse(1.5, -B.open * 9.9, 2.2)
    // The wagon, side on across the closed verge.
    const w = at(0, -B.open * 7.1)
    const along = Math.cos(yaw), back = -Math.sin(yaw)
    const part = (wid: number, h: number, dep: number, color: number, dx: number, up: number) =>
      fixed.box(wid, h, dep, color, w.x + along * dx * -B.open, w.y + up, w.z + back * dx * -B.open, yaw)
    part(3.6, 0.22, 1.7, DARK, 0, 0.75)
    part(2.4, 1.7, 1.75, 0x17161b, 0.55, 1.7)
    part(1.0, 0.75, 1.5, 0x17161b, -1.25, 1.2)
    part(0.1, 0.5, 1.2, WHITE, 0.55, 1.8)
    part(2.5, 0.1, 1.85, DARK, 0.55, 2.6)
    for (const dx of [-1.25, 1.15]) for (const dz of [-0.82, 0.82]) {
      fixed.add(new THREE.CylinderGeometry(0.5, 0.5, 0.2, 10), 0x171311, w.x + along * dx * -B.open + Math.sin(yaw) * dz, w.y + 0.5, w.z + back * dx * -B.open - Math.cos(yaw) * dz, Math.PI / 2, yaw, 0)
    }
    this.scene.add(fixed.mesh(this.body), lit.mesh(this.glow))

    // The open verge, driven to bare dirt.
    const dirt = new Builder()
    const DA = new THREE.Color(0x9b7a4c), DB = new THREE.Color(0x8c6d43)
    const R = BLOCK.vergeReach
    for (let ds = -R, i = 0; ds < R; ds += 4, i++) {
      const wide = (d: number) => 0.5 + 3.2 * smooth(Math.min(d + R, R - d) / 14)
      const a = B.open * (ROAD_HALF - 0.1), w0 = wide(ds), w1 = wide(ds + 4)
      const near = [at(ds, a), at(ds, a + B.open * w0)], far = [at(ds + 4, a), at(ds + 4, a + B.open * w1)]
      for (const p of [...near, ...far]) p.y += 0.12
      if (B.open > 0) dirt.quad(near[0], near[1], far[0], far[1], i % 2 ? DA : DB)
      else dirt.quad(near[1], near[0], far[1], far[0], i % 2 ? DA : DB)
    }
    this.scene.add(dirt.mesh(this.surface({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }, 'ground')))

    // The officer: dark coat, cap, one arm up with a red lantern.
    const man = new Builder()
    man.box(0.18, 0.85, 0.2, 0x14161c, -0.13, 0.43, 0).box(0.18, 0.85, 0.2, 0x14161c, 0.13, 0.43, 0)
      .box(0.52, 0.75, 0.3, 0x1c2233, 0, 1.22, 0)
      .box(0.14, 0.62, 0.16, 0x1c2233, 0.34, 1.25, 0)
      .box(0.26, 0.26, 0.26, SKIN, 0, 1.74, 0)
      .box(0.34, 0.1, 0.36, 0x14161c, 0, 1.9, 0).box(0.3, 0.05, 0.14, 0x14161c, 0, 1.86, -0.2)
      .box(0.1, 0.1, 0.06, BRASS, 0, 1.4, -0.16)
    const group = new THREE.Group()
    group.add(man.mesh(this.body))
    const arm = new Builder().box(0.14, 0.7, 0.16, 0x1c2233, 0, 0.35, 0).mesh(this.body)
    arm.position.set(-0.34, 1.5, 0)
    const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.28, 0.2), new THREE.MeshBasicMaterial({ color: 0xff3b2a }))
    lantern.position.set(0, 0.82, 0)
    arm.add(lantern)
    group.add(arm)
    const shadow = new THREE.Mesh(this.shadowGeo, this.shadowMat)
    shadow.rotation.x = -Math.PI / 2
    shadow.position.y = 0.05
    shadow.scale.set(0.5, 0.4, 1)
    group.add(shadow)
    this.flagman = { group, arm }
    this.scene.add(group)

    this.roadSign('POLICE AHEAD', B.s - 205, 7.4)
    this.roadSign('ROAD CLOSED', B.s - 120, 7.4)
  }

  /** The cars stand across the road until rammed, then are thrown aside; the officer waves, jumps clear, or is down. */
  private drawRoadblock(sim: ChaseSim, clock: number, blink: number): void {
    const B = sim.block
    if (!B) return
    const near = Math.abs(B.s - sim.player.s) < 660
    // How far the wreck has been thrown: quick at first, settled within a second.
    const t = B.smashed ? Math.min(1, (sim.time - B.smashedAt) / 0.9) : 0
    const k = 1 - (1 - t) * (1 - t)
    for (const { car, side } of this.blockCars) {
      car.group.visible = near
      // Each car is hit at the nose and swings round its tail; the nearer one to the impact goes further.
      const hard = B.smashed ? clamp(1.25 - Math.abs(B.smashedLat - side * 0.4) * 0.22, 0.55, 1.25) : 0
      this.place(car.group, B.s + k * 4.5 * hard, side * (2.12 + k * 2.3 * hard), -side * (Math.PI / 2) * (1 - k * 0.72 * hard), k * side * 0.06)
      car.lamp.material.color.setHex((blink + (side > 0 ? 1 : 0)) % 2 ? 0xff3b2a : 0x5a1410)
    }
    const F = this.flagman
    if (!F) return
    F.group.visible = near
    const fs = B.s - BLOCK.flagmanAhead
    if (B.flagman === 'down') {
      // On his back in the road, a little way on from where he stood.
      F.group.position.set(cx(fs + 3) + BLOCK.flagmanLat, hy(fs + 3) + 0.2, -(fs + 3))
      F.group.rotation.set(-Math.PI / 2, -Math.atan(dcx(fs)) + 0.5, 0, 'YXZ')
      F.arm.rotation.z = 2.6
    } else {
      // Clear means he has thrown himself towards the nearer kerb.
      const lat = B.flagman === 'clear' ? BLOCK.flagmanLat + (B.open > 0 ? -2.6 : 2.9) : BLOCK.flagmanLat
      F.group.position.set(cx(fs) + lat, hy(fs) + 0.06, -fs)
      // He faces the traffic coming at him.
      F.group.rotation.set(0, -Math.atan(dcx(fs)) + Math.PI, 0, 'YXZ')
      F.arm.rotation.z = B.flagman === 'waving' ? Math.sin(clock * 7) * 0.5 : 0.2
    }
  }

  /** A board on two posts beside the road, facing the driver. */
  private roadSign(text: string, s: number, lat: number): void {
    const cv = document.createElement('canvas')
    cv.width = 512; cv.height = 160
    const g2 = cv.getContext('2d')
    if (g2) {
      g2.fillStyle = '#d9b23c'; g2.fillRect(0, 0, 512, 160)
      g2.strokeStyle = '#1b1411'; g2.lineWidth = 10; g2.strokeRect(8, 8, 496, 144)
      g2.fillStyle = '#1b1411'; g2.font = 'bold 76px Georgia, "Times New Roman", serif'
      g2.textAlign = 'center'; g2.textBaseline = 'middle'
      g2.fillText(text, 256, 84, 470)
    }
    const tex = new THREE.CanvasTexture(cv)
    tex.colorSpace = THREE.SRGBColorSpace
    const board = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 1.7), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }))
    board.position.copy(onRoad(s, lat, 3.1))
    board.rotation.y = -Math.atan(dcx(s))
    const posts = new Builder()
    for (const side of [-2.2, 2.2]) {
      const p = onRoad(s, lat + side)
      posts.box(0.2, 3.9, 0.2, 0x2f2622, p.x, p.y + 1.95, p.z - 0.05)
    }
    this.scene.add(board, posts.mesh(this.body))
  }

  /* ---------- billboards and stills ---------- */

  private buildRoadside(sim: ChaseSim, placed: readonly PlacedBoard[]): void {
    const plan = planRoadside(sim.course, sim.params.seed, this.jump, placed)
    const wood = new Builder(), glow = new Builder()
    for (const b of plan.billboards) this.billboard(b, wood)
    for (const st of plan.stills) this.still(st, wood, glow)
    if (!wood.empty) this.scene.add(wood.mesh(this.body))
    if (!glow.empty) this.scene.add(glow.mesh(this.glow))
  }

  /** A painted board on two tall legs, angled a little towards oncoming drivers. */
  private billboard(b: Billboard, wood: Builder): void {
    const cv = document.createElement('canvas')
    // Artwork goes up as the sponsor made it. Until it arrives the board stands freshly primed.
    paintBoard(cv, b.image ? 'temperance' : b.style, b.image ? [] : b.lines, b.s)
    const tex = new THREE.CanvasTexture(cv)
    tex.colorSpace = THREE.SRGBColorSpace
    const W = ROADSIDE.boardHalfWidth * 2, H = W / 2
    const base = ground(b.s, b.lat), cxs = cx(b.s) + b.lat
    // Faces back down the road, turned in slightly so it reads from the driving seat.
    const yaw = -Math.atan(dcx(b.s)) - b.side * 0.32
    const board = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: tex }))
    board.position.set(cxs, base + 3.3 + H / 2, -b.s)
    board.rotation.y = yaw
    this.scene.add(board)
    if (b.image) {
      const img = new Image()
      img.onload = () => {
        const art = new THREE.Texture(img)
        art.colorSpace = THREE.SRGBColorSpace
        art.needsUpdate = true
        board.material.map = art
        board.material.needsUpdate = true
        tex.dispose()
      }
      img.src = b.image
    }
    const ax = Math.cos(yaw), az = -Math.sin(yaw)
    wood.box(W + 0.3, H + 0.3, 0.16, 0x2f2622, cxs - az * 0.1, base + 3.3 + H / 2, -b.s - ax * 0.1, yaw)
    for (const k of [-0.36, 0.36]) {
      const x = cxs + ax * W * k, z = -b.s + az * W * k
      wood.box(0.28, 3.6 + H, 0.28, 0x3d2c22, x - az * 0.25, ground(b.s, b.lat + k * W) + (3.6 + H) / 2 - 0.3, z - ax * 0.25, yaw)
    }
  }

  /**
   * A pot still in the trees: a stone firebox, a copper pot and cap, an arm across to the worm
   * barrel, and the barrels and jugs it fills. A raided one is cold, tipped over and posted.
   */
  private still(st: Still, wood: Builder, glow: Builder): void {
    const COPPER = 0xb5693a, COPPER_DARK = 0x8a4c2a, STONE = 0x6b625a, OAK = 0x6a4a2c, HOOP = 0x2c2421
    const y = ground(st.s, st.lat), ox = cx(st.s) + st.lat, oz = -st.s
    const c = Math.cos(st.turn), n = Math.sin(st.turn)
    // Local (right, forward) offsets, turned by the still's own facing.
    const at = (r: number, f: number) => ({ x: ox + r * c + f * n, z: oz - r * n + f * c })
    const barrel = (r: number, f: number, tipped = false, up = 0) => {
      const p = at(r, f)
      if (tipped) {
        wood.add(new THREE.CylinderGeometry(0.42, 0.42, 1.1, 8), OAK, p.x, y + 0.42 + up, p.z, 0, st.turn + r, Math.PI / 2)
      } else {
        wood.add(new THREE.CylinderGeometry(0.4, 0.4, 1.1, 8), OAK, p.x, y + 0.55 + up, p.z)
        wood.add(new THREE.CylinderGeometry(0.43, 0.43, 0.08, 8), HOOP, p.x, y + 0.25 + up, p.z)
        wood.add(new THREE.CylinderGeometry(0.43, 0.43, 0.08, 8), HOOP, p.x, y + 0.85 + up, p.z)
      }
    }
    const pot = at(0, 0), worm = at(2.6, 0.2)
    wood.box(2.0, 0.8, 2.0, STONE, pot.x, y + 0.4, pot.z, st.turn)
    if (st.raided) {
      // Pot rolled off its firebox with an axe hole in it; barrels stove in and lying where they fell.
      const lying = at(-1.6, 0.9)
      wood.add(new THREE.CylinderGeometry(0.85, 0.95, 1.5, 9), COPPER_DARK, lying.x, y + 0.85, lying.z, 0, st.turn + 0.5, Math.PI / 2)
      wood.box(0.5, 0.5, 0.08, 0x1a1412, lying.x, y + 1.2, lying.z, st.turn + 0.5)
      barrel(2.4, 0.4, true); barrel(3.4, -0.9, true); barrel(1.2, -1.8, true)
      wood.box(0.9, 0.06, 0.6, 0x3a2a1c, at(0.6, 1.6).x, y + 0.05, at(0.6, 1.6).z, st.turn + 0.8)
      // The notice nailed up afterwards.
      const post = at(-0.2, 2.6)
      wood.box(0.14, 1.9, 0.14, 0x3d2c22, post.x, y + 0.95, post.z)
      wood.box(1.3, 0.8, 0.08, 0xe9dfc4, post.x, y + 1.6, post.z, st.turn)
      wood.box(1.1, 0.12, 0.1, 0x7a1f17, post.x, y + 1.78, post.z, st.turn)
      wood.box(0.9, 0.07, 0.1, 0x1b1411, post.x, y + 1.55, post.z, st.turn)
      wood.box(0.9, 0.07, 0.1, 0x1b1411, post.x, y + 1.4, post.z, st.turn)
      return
    }
    // Fire in the mouth of the firebox.
    const mouth = at(0, 1.02)
    glow.box(0.9, 0.42, 0.1, 0xff8a2b, mouth.x, y + 0.32, mouth.z, st.turn)
    glow.box(0.5, 0.24, 0.12, 0xffd27a, mouth.x, y + 0.26, mouth.z, st.turn)
    wood.add(new THREE.CylinderGeometry(0.85, 0.95, 1.5, 9), COPPER, pot.x, y + 1.55, pot.z)
    wood.add(new THREE.ConeGeometry(0.85, 0.8, 9), COPPER, pot.x, y + 2.7, pot.z)
    wood.add(new THREE.CylinderGeometry(0.16, 0.16, 0.5, 6), COPPER_DARK, pot.x, y + 3.2, pot.z)
    // The arm from the cap across to the worm barrel, sloping down.
    const mid = at(1.3, 0.1)
    wood.add(new THREE.CylinderGeometry(0.09, 0.09, 2.9, 5), COPPER_DARK, mid.x, y + 2.7, mid.z, 0, st.turn, Math.PI / 2 - 0.42)
    wood.add(new THREE.CylinderGeometry(0.62, 0.55, 1.5, 9), OAK, worm.x, y + 0.75, worm.z)
    wood.add(new THREE.CylinderGeometry(0.65, 0.65, 0.09, 9), HOOP, worm.x, y + 0.4, worm.z)
    wood.add(new THREE.CylinderGeometry(0.66, 0.66, 0.09, 9), HOOP, worm.x, y + 1.15, worm.z)
    barrel(4.2, -0.6); barrel(5.0, 0.1); barrel(4.6, -0.2, false, 1.1)
    // Jugs by the worm, and a stack of cordwood for the fire.
    for (const [r, f] of [[3.0, 1.3], [3.4, 1.5], [2.7, 1.6]] as const) {
      const p = at(r, f)
      wood.add(new THREE.CylinderGeometry(0.16, 0.2, 0.42, 6), 0xcfc2a0, p.x, y + 0.21, p.z)
      wood.add(new THREE.CylinderGeometry(0.06, 0.06, 0.14, 5), 0x4a382b, p.x, y + 0.49, p.z)
    }
    for (let i = 0; i < 4; i++) {
      const p = at(-1.9, -0.5 + (i % 2) * 0.35)
      wood.add(new THREE.CylinderGeometry(0.13, 0.13, 1.3, 5), 0x4a382b, p.x, y + 0.14 + Math.floor(i / 2) * 0.26, p.z, 0, st.turn, Math.PI / 2)
    }
    // Smoke above the trees: what gives a still away.
    this.addPlume(pot.x, y + 3.5, pot.z)
  }

  /** A plume of smoke rising from (x, y, z). Moved every frame by `drawSmoke`. */
  private addPlume(x: number, y: number, z: number): void {
    if (!this.puffMap) {
      this.puffMap = new THREE.DataTexture(puffPixels(64), 64, 64, THREE.RGBAFormat)
      this.puffMap.magFilter = this.puffMap.minFilter = THREE.LinearFilter
      this.puffMap.needsUpdate = true
    }
    const sprites: THREE.Sprite[] = []
    for (let i = 0; i < SMOKE.puffs; i++) {
      // Warm grey, lit a little by the low sun.
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.puffMap, color: 0xcdbfae, transparent: true, depthWrite: false, opacity: 0 }))
      sprite.renderOrder = 2
      sprites.push(sprite)
      this.scene.add(sprite)
    }
    this.plumes.push({ x, y, z, sprites })
    this.drawSmoke(0)
  }

  private drawSmoke(clock: number): void {
    // Standing smoke for anyone who has asked for less movement.
    const at = this.reducedMotion ? 0 : clock
    for (const plume of this.plumes) {
      plume.sprites.forEach((sprite, i) => {
        const p = puffAt(i, at, this.puff)
        sprite.position.set(plume.x + p.x, plume.y + p.y, plume.z + p.z)
        sprite.scale.set(p.size, p.size, 1)
        sprite.material.opacity = p.opacity
        sprite.material.rotation = p.turn
      })
    }
  }

  /** Put a building's parts into the scene's meshes, standing at (x, y, z) and turned by `ry`. */
  private addBuilding(b: Builder, lit: Builder, plan: Building, x: number, y: number, z: number, ry: number): void {
    const stand = new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z)
    const local = new THREE.Matrix4(), turn = new THREE.Euler()
    for (const p of plan.parts) {
      let geo: THREE.BufferGeometry
      if (p.shape === 'box') geo = new THREE.BoxGeometry(p.w, p.h, p.d)
      else if (p.shape === 'cyl') geo = new THREE.CylinderGeometry(p.w / 2, p.w / 2, p.h, 10)
      else if (p.shape === 'cone') geo = new THREE.ConeGeometry(p.w / 2, p.h, 10)
      else if (p.shape === 'pyramid') { geo = new THREE.ConeGeometry(p.w * Math.SQRT1_2, p.h, 4); geo.rotateY(Math.PI / 4) }
      else {
        // A roof: a three-sided bar on its side, point up, stretched to the span and the rise.
        geo = new THREE.CylinderGeometry(1, 1, p.d, 3)
        geo.rotateX(-Math.PI / 2)
        geo.scale(p.w / Math.sqrt(3), p.h / 1.5, 1)
        geo.translate(0, p.h / 3, 0)
      }
      local.makeRotationFromEuler(turn.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0)).setPosition(p.x, p.y, p.z)
      geo.applyMatrix4(local).applyMatrix4(stand)
      ;(p.glow ? lit : b).add(geo, p.color, 0, 0, 0)
    }
  }

  /** The town by the police stop: more of it, and taller, in bigger cities. Every building is put together from parts. */
  private buildTown(sim: ChaseSim): void {
    const tier = sim.params.populationTier
    const count = CHASE_BUILDINGS[tier] ?? 0
    if (!count) return
    const R = rng((sim.params.seed ^ 0x51ed) >>> 0)
    const b = new Builder(), lit = new Builder()
    // Each side of the street is built outwards from the stop, one frontage after the next.
    const next: Record<number, number> = { [-1]: -2, 1: -2 }
    const once: TownKind[] = []
    for (let i = 0; i < count; i++) {
      const side = i % 2 ? 1 : -1
      const plan = planTownBuilding((sim.params.seed + i * 7919) >>> 0, tier, once)
      if (plan.kind === 'church' || plan.kind === 'station') once.push(plan.kind)
      const s = next[side] + plan.halfFront
      next[side] = s + plan.halfFront + 0.6 + R() * 2.4
      // Far enough back that nothing on its front is where a car can be.
      const lat = side * (LAT_LIMIT + 0.6 + FRONT_REACH + plan.halfDepth + R() * 2.2)
      this.addBuilding(b, lit, plan, cx(s) + lat, hy(s) - 0.1, -s, side > 0 ? 0 : Math.PI)
    }
    this.scene.add(b.mesh(this.walls))
    if (!lit.empty) this.scene.add(lit.mesh(this.glow))
  }

  /* ---------- cars ---------- */

  private finishCar(b: Builder, lights: Builder, halfLen: number, shadowWid: number, sag = 0, lampsAt: number | null = 0.62): THREE.Group {
    const g = new THREE.Group()
    const body = b.mesh(this.body)
    body.rotation.z = sag
    g.add(body)
    if (!lights.empty) { const lamps = lights.mesh(this.glow); lamps.rotation.z = sag; g.add(lamps) }
    const shadow = new THREE.Mesh(this.shadowGeo, this.shadowMat)
    shadow.rotation.x = -Math.PI / 2
    shadow.position.y = 0.05
    shadow.scale.set(shadowWid * 1.45, halfLen * 1.15, 1)
    g.add(shadow)
    if (lampsAt !== null) this.addHeadlamps(g, halfLen, lampsAt)
    return g
  }

  /**
   * Lamps for a car that is not the player's: a pool of light on the road ahead of it, and a glare
   * at each lamp for when it is coming toward you. Neither is a real light.
   */
  private addHeadlamps(g: THREE.Group, halfLen: number, lampsAt: number): void {
    if (!this.puffMap) {
      this.puffMap = new THREE.DataTexture(puffPixels(64), 64, 64, THREE.RGBAFormat)
      this.puffMap.magFilter = this.puffMap.minFilter = THREE.LinearFilter
      this.puffMap.needsUpdate = true
    }
    if (!this.beamMap) {
      this.beamMap = new THREE.DataTexture(beamPixels(32, 64), 32, 64, THREE.RGBAFormat)
      this.beamMap.magFilter = this.beamMap.minFilter = THREE.LinearFilter
      this.beamMap.needsUpdate = true
      const geo = new THREE.PlaneGeometry(HEADLAMPS.poolWide, HEADLAMPS.poolLong)
      geo.rotateX(-Math.PI / 2)
      this.beamGeo = geo
      this.beamMat = new THREE.MeshBasicMaterial({
        map: this.beamMap, color: HEADLAMPS.colour, transparent: true, opacity: HEADLAMPS.poolOpacity, blending: THREE.AdditiveBlending,
        depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      })
    }
    const pool = new THREE.Mesh(this.beamGeo!, this.beamMat!)
    pool.position.set(0, 0.1, -(halfLen + HEADLAMPS.poolLong / 2 - 0.4))
    pool.renderOrder = 1
    g.add(pool)
    const glare: THREE.Sprite[] = []
    for (const x of lampsAt === 0 ? [0] : [-lampsAt, lampsAt]) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.puffMap, color: HEADLAMPS.colour, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }))
      sprite.scale.set(HEADLAMPS.glare, HEADLAMPS.glare, 1)
      sprite.position.set(x, 1.05, -(halfLen + 0.05))
      sprite.renderOrder = 3
      glare.push(sprite)
      g.add(sprite)
    }
    this.lamps.push({ group: g, glare })
  }

  /** Put a list of parts into a car being built: lit ones with the lamps, the rest with the body. */
  private addParts(b: Builder, lights: Builder, parts: readonly Part[], paint?: number): void {
    for (const p of parts) {
      const to = p.glow ? lights : b
      const fin = finishOf(p.color, p.finish ?? (p.color === paint ? 'paint' : undefined))
      if (p.shape === 'wheel') to.add(new THREE.CylinderGeometry(p.h, p.h, p.w, 10), p.color, p.x, p.y, p.z, 0, p.ry ?? 0, Math.PI / 2, fin)
      else if (p.shape === 'pipe') to.add(new THREE.CylinderGeometry(p.w / 2, p.w / 2, p.h, 8), p.color, p.x, p.y, p.z, 0, 0, p.rz ?? 0, fin)
      else to.add(new THREE.BoxGeometry(p.w, p.h, p.d), p.color, p.x, p.y, p.z, 0, p.ry ?? 0, p.rz ?? 0, fin)
    }
  }

  /** A car on the road that is not the law's: cobbled together, every one different. */
  private buildJalopy(seed: number, color: number): THREE.Group {
    const plan = planJalopy(seed, color)
    const b = new Builder(), gl = new Builder()
    this.addParts(b, gl, plan.parts, color)
    return this.finishCar(b, gl, 1.9, 0.85, plan.sag)
  }

  /** A police car. Every one is the same; only the lamp on the roof is its own, so it can flash. */
  private buildPolice(): { group: THREE.Group; lamp: PoliceCar['lamp'] } {
    const b = new Builder(), gl = new Builder()
    this.addParts(b, gl, policeCarParts())
    const group = this.finishCar(b, gl, 1.95, 0.9)
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.24, 8), new THREE.MeshBasicMaterial({ color: 0xff3b2a }))
    lamp.position.set(POLICE_LAMP.x, POLICE_LAMP.y, POLICE_LAMP.z)
    group.add(lamp)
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
    this.addParts(b, gl, playerExtras(type))
    const group = this.finishCar(b, gl, spec.halfLen, shadowWid, 0, null)
    // The one pair of lamps that really lights the road: the ones you are driving by.
    const beam = new THREE.SpotLight(HEADLAMPS.colour, HEADLAMPS.strength, HEADLAMPS.reach, HEADLAMPS.spread, HEADLAMPS.soft, HEADLAMPS.falloff)
    beam.position.set(0, 1.25, -(spec.halfLen + 0.15))
    beam.target.position.set(0, -0.4, -(spec.halfLen + 30))
    group.add(beam, beam.target)
    const crates = slots.map(p => {
      const m = new Builder().box(0.5, 0.5, 0.5, 0xb0803f, 0, 0, 0).box(0.52, 0.1, 0.52, 0x7d5527, 0, 0.12, 0).mesh(this.body)
      m.position.set(p[0], p[1], p[2])
      group.add(m)
      return m
    })
    return { group, crates, lean }
  }
}
