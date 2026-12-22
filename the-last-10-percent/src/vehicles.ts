import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { manager, printed, shadowBlobTexture } from './surfaces.ts'

export type VehicleKind =
  | 'sedan'
  | 'hatchback'
  | 'suv'
  | 'motorcycle'
  | 'scooter'
  | 'rickshaw'
  | 'bus'
  | 'delivery'
  | 'van'
  | 'taxi'

export interface VehicleSpec {
  halfW: number
  halfL: number
  wheelRadius: number
  maxSpeed: number
  accel: number
  brake: number
  headY: number
  headZ: number
  headX: number
  tailY: number
  tailZ: number
  tailX: number
  beamLen: number
  shadowW: number
  shadowL: number
}

export const VEHICLE_SPECS: Record<VehicleKind, VehicleSpec> = {
  sedan: { halfW: 0.92, halfL: 2.05, wheelRadius: 0.34, maxSpeed: 10.5, accel: 4.8, brake: 12.5, headY: 0.56, headZ: 1.98, headX: 0.62, tailY: 0.62, tailZ: -1.98, tailX: 0.62, beamLen: 11.5, shadowW: 2.35, shadowL: 4.5 },
  hatchback: { halfW: 0.88, halfL: 1.85, wheelRadius: 0.32, maxSpeed: 10.2, accel: 5.0, brake: 12.8, headY: 0.54, headZ: 1.82, headX: 0.58, tailY: 0.62, tailZ: -1.82, tailX: 0.58, beamLen: 10.5, shadowW: 2.2, shadowL: 4.1 },
  suv: { halfW: 1.0, halfL: 2.25, wheelRadius: 0.38, maxSpeed: 9.8, accel: 4.4, brake: 11.8, headY: 0.68, headZ: 2.18, headX: 0.68, tailY: 0.74, tailZ: -2.18, tailX: 0.68, beamLen: 12.5, shadowW: 2.55, shadowL: 4.9 },
  taxi: { halfW: 0.92, halfL: 2.05, wheelRadius: 0.34, maxSpeed: 10.0, accel: 4.8, brake: 12.5, headY: 0.56, headZ: 1.98, headX: 0.62, tailY: 0.62, tailZ: -1.98, tailX: 0.62, beamLen: 11.0, shadowW: 2.35, shadowL: 4.5 },
  delivery: { halfW: 1.04, halfL: 2.55, wheelRadius: 0.38, maxSpeed: 8.4, accel: 3.6, brake: 10.5, headY: 0.66, headZ: 2.48, headX: 0.72, tailY: 0.74, tailZ: -2.48, tailX: 0.72, beamLen: 11.5, shadowW: 2.6, shadowL: 5.6 },
  van: { halfW: 0.96, halfL: 2.2, wheelRadius: 0.35, maxSpeed: 8.8, accel: 4.0, brake: 11.0, headY: 0.62, headZ: 2.15, headX: 0.66, tailY: 0.7, tailZ: -2.15, tailX: 0.66, beamLen: 11.0, shadowW: 2.4, shadowL: 4.8 },
  motorcycle: { halfW: 0.42, halfL: 1.08, wheelRadius: 0.32, maxSpeed: 11.6, accel: 6.2, brake: 14.0, headY: 0.88, headZ: 0.95, headX: 0.0, tailY: 0.76, tailZ: -1.02, tailX: 0.0, beamLen: 8.5, shadowW: 0.9, shadowL: 2.3 },
  scooter: { halfW: 0.42, halfL: 0.98, wheelRadius: 0.26, maxSpeed: 9.2, accel: 5.4, brake: 13.0, headY: 0.86, headZ: 0.86, headX: 0.0, tailY: 0.72, tailZ: -0.92, tailX: 0.0, beamLen: 7.5, shadowW: 0.88, shadowL: 2.1 },
  rickshaw: { halfW: 0.78, halfL: 1.35, wheelRadius: 0.3, maxSpeed: 8.2, accel: 4.6, brake: 12.2, headY: 0.96, headZ: 1.24, headX: 0.42, tailY: 0.72, tailZ: -1.28, tailX: 0.52, beamLen: 8.8, shadowW: 1.85, shadowL: 3.0 },
  bus: { halfW: 1.24, halfL: 4.15, wheelRadius: 0.48, maxSpeed: 7.6, accel: 2.8, brake: 9.0, headY: 0.76, headZ: 4.08, headX: 0.86, tailY: 0.92, tailZ: -4.08, tailX: 0.88, beamLen: 15.0, shadowW: 3.0, shadowL: 8.9 },
}

export interface VehicleVisual {
  group: T.Group
  wheels: T.Object3D[]
  steerPivots: T.Object3D[]
  headlights: T.Mesh[]
  taillights: T.Mesh[]
  brakeLights: T.Mesh[]
  leftIndicators: T.Mesh[]
  rightIndicators: T.Mesh[]
  beamCone?: T.Mesh
  modelAnchor: T.Group
  headSpotOrigin: T.Vector3
}

const vehicleBase = (import.meta.env?.BASE_URL ?? './') + 'assets/models/vehicles/'
const gltfLoader = new GLTFLoader(manager)

type ModelKey =
  | 'sedan'
  | 'sedan-sports'
  | 'hatchback-sports'
  | 'suv'
  | 'suv-luxury'
  | 'delivery'
  | 'van'
  | 'taxi'
  | 'motorcycle'
  | 'scooter'
  | 'bus'
  | 'wheel-default'

const MODEL_FILES: Record<ModelKey, string> = {
  sedan: 'sedan.glb',
  'sedan-sports': 'sedan-sports.glb',
  'hatchback-sports': 'hatchback-sports.glb',
  suv: 'suv.glb',
  'suv-luxury': 'suv-luxury.glb',
  delivery: 'delivery.glb',
  van: 'van.glb',
  taxi: 'taxi.glb',
  motorcycle: 'racing/motorcycle.glb',
  scooter: 'scooter.glb',
  bus: 'bus.glb',
  'wheel-default': 'wheel-default.glb',
}

const templates = new Map<ModelKey, T.Group>()
const pendingCallbacks = new Map<ModelKey, Array<(tpl: T.Group) => void>>()
let startedPreload = false

function makeProjectedHeadlightTexture(): T.CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 256
  const g = c.getContext('2d')!
  const grad = g.createLinearGradient(0, 256, 0, 0)
  grad.addColorStop(0.0, 'rgba(255, 240, 200, 0.55)')
  grad.addColorStop(0.35, 'rgba(255, 232, 180, 0.24)')
  grad.addColorStop(1.0, 'rgba(255, 224, 165, 0.0)')
  g.fillStyle = grad
  g.beginPath()
  g.moveTo(46, 256)
  g.lineTo(82, 256)
  g.lineTo(124, 0)
  g.lineTo(4, 0)
  g.closePath()
  g.fill()
  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  return tex
}

let sharedBeamTex: T.CanvasTexture | null = null
let sharedShadowTex: T.CanvasTexture | null = null
const sharedMats: Record<string, T.Material> = {}

function mat(key: string, factory: () => T.Material): T.Material {
  if (!sharedMats[key]) sharedMats[key] = factory()
  return sharedMats[key]
}

export function preloadVehicleModels() {
  if (startedPreload || typeof window === 'undefined') return
  startedPreload = true
  ;(Object.keys(MODEL_FILES) as ModelKey[]).forEach((key) => {
    gltfLoader.load(
      vehicleBase + MODEL_FILES[key],
      (gltf) => {
        const root = gltf.scene
        root.traverse((obj) => {
          if (obj instanceof T.Mesh) {
            obj.castShadow = true
            obj.receiveShadow = true
            const m = obj.material
            if (m instanceof T.MeshStandardMaterial) {
              // Give vehicle paint/trim believable nighttime streetlight sheen
              m.roughness = Math.min(m.roughness, 0.36)
              m.metalness = Math.max(m.metalness, 0.22)
              m.envMapIntensity = 1.35
            }
          }
        })
        templates.set(key, root)
        const cbs = pendingCallbacks.get(key)
        if (cbs) {
          cbs.forEach((cb) => cb(root))
          pendingCallbacks.delete(key)
        }
      },
      undefined,
      () => {}
    )
  })
}

function onTemplateReady(key: ModelKey, cb: (tpl: T.Group) => void) {
  preloadVehicleModels()
  const existing = templates.get(key)
  if (existing) {
    cb(existing)
    return
  }
  if (!pendingCallbacks.has(key)) pendingCallbacks.set(key, [])
  pendingCallbacks.get(key)!.push(cb)
}

function normalizeAndMountGLB(
  key: ModelKey,
  targetLength: number,
  anchor: T.Group,
  wheelsOut: T.Object3D[],
  steerOut: T.Object3D[],
  kind: VehicleKind,
  variant: number
) {
  onTemplateReady(key, (tpl) => {
    const clone = tpl.clone(true)
    clone.updateMatrixWorld(true)
    const box = new T.Box3().setFromObject(clone)
    const size = box.getSize(new T.Vector3())
    const center = box.getCenter(new T.Vector3())

    // Align longest horizontal dimension to +Z
    const rotate90 = size.x > size.z * 1.15
    if (rotate90) {
      clone.rotation.y = Math.PI / 2
      clone.updateMatrixWorld(true)
      box.setFromObject(clone)
      box.getSize(size)
      box.getCenter(center)
    }

    const scale = targetLength / Math.max(0.01, size.z)
    clone.scale.setScalar(scale)
    clone.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale)
    anchor.add(clone)

    // Wire separate wheel rotation & front steering pivots where nodes exist
    clone.traverse((node) => {
      const name = node.name.toLowerCase()
      if (name === 'fork') {
        steerOut.push(node)
      } else if (name.includes('wheel')) {
        if (name.includes('front') && node.parent) {
          // Wrap front wheel in a steering pivot group at the wheel's exact position
          const pivot = new T.Group()
          pivot.position.copy(node.position)
          node.position.set(0, 0, 0)
          node.parent.add(pivot)
          pivot.add(node)
          steerOut.push(pivot)
        }
        wheelsOut.push(node)
      }
    })

    // Add real Kenney CC0 wheels for single-mesh Poly Pizza bus & scooter GLBs so wheels spin visibly
    if (wheelsOut.length === 0 && (kind === 'bus' || kind === 'scooter')) {
      const spec = VEHICLE_SPECS[kind]
      const wheelPositions: Array<[number, number, number, boolean]> =
        kind === 'bus'
          ? [
              [-1.08, spec.wheelRadius, 2.55, true],
              [1.08, spec.wheelRadius, 2.55, true],
              [-1.08, spec.wheelRadius, -2.5, false],
              [1.08, spec.wheelRadius, -2.5, false],
            ]
          : [
              [0, spec.wheelRadius, 0.62, true],
              [0, spec.wheelRadius, -0.58, false],
            ]
      onTemplateReady('wheel-default', (wtpl) => {
        const wBox = new T.Box3().setFromObject(wtpl)
        const wSize = wBox.getSize(new T.Vector3())
        const wScale = (spec.wheelRadius * 2) / Math.max(0.01, wSize.y)
        for (const [wx, wy, wz, front] of wheelPositions) {
          const w = wtpl.clone(true)
          w.scale.setScalar(wScale)
          const pivot = new T.Group()
          pivot.position.set(wx, wy, wz)
          pivot.add(w)
          anchor.add(pivot)
          if (front) steerOut.push(pivot)
          wheelsOut.push(w)
        }
      })
    }

    // Add Indian vehicle paint variation tinting on body meshes for Kenney sedans/hatchbacks/SUVs
    if (variant > 0 && key !== 'taxi' && key !== 'bus' && key !== 'scooter') {
      const tints = [0xffffff, 0xcad6e2, 0x89949e, 0xd8b8a8, 0x6f8499, 0xa8b8b0]
      const tint = new T.Color(tints[variant % tints.length])
      clone.traverse((n) => {
        if (n instanceof T.Mesh && n.name.toLowerCase().includes('body')) {
          const m = n.material as T.MeshStandardMaterial
          const clonedMat = m.clone()
          clonedMat.color.multiply(tint)
          n.material = clonedMat
        }
      })
    }
  })
}

function buildIndianRickshaw(anchor: T.Group, wheelsOut: T.Object3D[], steerOut: T.Object3D[]) {
  const green = mat('autoGreen', () => new T.MeshStandardMaterial({ color: 0x1b6647, roughness: 0.34, metalness: 0.28, envMapIntensity: 1.2 }))
  const yellow = mat('autoYellow', () => new T.MeshStandardMaterial({ color: 0xe3ac36, roughness: 0.34, metalness: 0.25, envMapIntensity: 1.2 }))
  const canvas = mat('autoTop', () => new T.MeshStandardMaterial({ color: 0x191d20, roughness: 0.84 }))
  const glass = mat('autoGlass', () => new T.MeshStandardMaterial({ color: 0x132229, roughness: 0.1, metalness: 0.8 }))
  const chrome = mat('autoChrome', () => new T.MeshStandardMaterial({ color: 0xb2bcc0, roughness: 0.25, metalness: 0.85 }))

  const addR = (w: number, h: number, d: number, r: number, m: T.Material, x: number, y: number, z: number, rx = 0) => {
    const mesh = new T.Mesh(new RoundedBoxGeometry(w, h, d, 3, r), m)
    mesh.position.set(x, y, z)
    mesh.rotation.x = rx
    mesh.castShadow = true
    anchor.add(mesh)
  }

  addR(1.38, 0.48, 1.85, 0.14, green, 0, 0.68, -0.28)
  addR(1.44, 0.54, 0.32, 0.11, green, 0, 0.98, -0.96)
  addR(1.24, 0.5, 0.34, 0.14, yellow, 0, 1.12, 0.88, -0.12)
  addR(0.56, 0.26, 0.84, 0.11, green, 0, 0.74, 0.96, -0.06)
  addR(1.22, 0.52, 0.08, 0.03, glass, 0, 1.54, 0.8, -0.24)
  addR(1.48, 0.28, 2.18, 0.14, canvas, 0, 1.92, -0.04)
  addR(1.42, 0.75, 0.14, 0.06, canvas, 0, 1.54, -1.02)
  addR(0.88, 0.38, 0.04, 0.01, glass, 0, 1.56, -1.09)
  for (const side of [-1, 1]) {
    addR(0.06, 0.96, 0.07, 0.02, yellow, side * 0.64, 1.48, 0.86, -0.2)
    addR(0.08, 1.0, 0.08, 0.02, canvas, side * 0.66, 1.52, -0.9, 0)
    addR(0.14, 0.1, 0.05, 0.02, chrome, side * 0.75, 1.56, 0.78, 0)
  }
  const plate = new T.Mesh(new T.PlaneGeometry(0.36, 0.1), printed('SN 02', '4172', '#d9a841', '#1a2024', 0.1))
  plate.position.set(0, 0.92, 1.07)
  anchor.add(plate)

  // Real Kenney CC0 wheels on all 3 positions + front wheel steering pivot
  onTemplateReady('wheel-default', (wtpl) => {
    const wBox = new T.Box3().setFromObject(wtpl)
    const wSize = wBox.getSize(new T.Vector3())
    const wScale = 0.6 / Math.max(0.01, wSize.y)
    for (const [wx, wy, wz, front] of [
      [-0.66, 0.3, -0.74, false],
      [0.66, 0.3, -0.74, false],
      [0, 0.29, 1.02, true],
    ] as const) {
      const w = wtpl.clone(true)
      w.scale.setScalar(wScale)
      const pivot = new T.Group()
      pivot.position.set(wx, wy, wz)
      pivot.add(w)
      anchor.add(pivot)
      if (front) steerOut.push(pivot)
      wheelsOut.push(w)
    }
  })
}

export function createVehicleMesh(kind: VehicleKind, variant = 0, moving = true): VehicleVisual {
  const group = new T.Group()
  const modelAnchor = new T.Group()
  group.add(modelAnchor)

  const spec = VEHICLE_SPECS[kind]
  const wheels: T.Object3D[] = []
  const steerPivots: T.Object3D[] = []

  // Pick realistic GLB model or multi-part auto-rickshaw
  if (kind === 'rickshaw') {
    buildIndianRickshaw(modelAnchor, wheels, steerPivots)
  } else {
    let key: ModelKey = 'sedan'
    if (kind === 'sedan') key = variant % 3 === 0 ? 'sedan-sports' : 'sedan'
    else if (kind === 'hatchback') key = 'hatchback-sports'
    else if (kind === 'suv') key = variant % 2 === 0 ? 'suv-luxury' : 'suv'
    else if (kind === 'delivery') key = 'delivery'
    else if (kind === 'van') key = 'van'
    else if (kind === 'taxi') key = 'taxi'
    else if (kind === 'motorcycle') key = 'motorcycle'
    else if (kind === 'scooter') key = 'scooter'
    else if (kind === 'bus') key = 'bus'
    normalizeAndMountGLB(key, spec.halfL * 2, modelAnchor, wheels, steerPivots, kind, variant)
  }

  // Contact shadow underneath vehicle
  if (!sharedShadowTex) sharedShadowTex = shadowBlobTexture()
  const shadowMat = mat('vehShadow', () =>
    new T.MeshBasicMaterial({ map: sharedShadowTex, transparent: true, opacity: 0.72, depthWrite: false })
  )
  const shadow = new T.Mesh(new T.PlaneGeometry(spec.shadowW, spec.shadowL), shadowMat)
  shadow.rotation.x = -Math.PI / 2
  shadow.position.y = 0.02
  group.add(shadow)

  // Headlights, Taillights, Brake lights, Turn indicators
  const headlights: T.Mesh[] = []
  const taillights: T.Mesh[] = []
  const brakeLights: T.Mesh[] = []
  const leftIndicators: T.Mesh[] = []
  const rightIndicators: T.Mesh[] = []

  const hlMat = mat('hlOn', () =>
    new T.MeshStandardMaterial({ color: 0xfff8e6, emissive: 0xfff0c4, emissiveIntensity: 3.8, roughness: 0.15 })
  )
  const hlOff = mat('hlOff', () => new T.MeshStandardMaterial({ color: 0x70777c, roughness: 0.3 }))
  const tlMat = mat('tlOn', () =>
    new T.MeshStandardMaterial({ color: 0xff281c, emissive: 0xff1e12, emissiveIntensity: 2.2, roughness: 0.25 })
  )

  const headXs = spec.headX === 0 ? [0] : [-spec.headX, spec.headX]
  for (const x of headXs) {
    const hl = new T.Mesh(new T.BoxGeometry(0.22, 0.11, 0.06), moving ? hlMat : hlOff)
    hl.position.set(x, spec.headY, spec.headZ)
    group.add(hl)
    headlights.push(hl)
  }

  const tailXs = spec.tailX === 0 ? [0] : [-spec.tailX, spec.tailX]
  for (const x of tailXs) {
    const tl = new T.Mesh(new T.BoxGeometry(0.22, 0.1, 0.06), moving ? tlMat : hlOff)
    tl.position.set(x, spec.tailY, spec.tailZ)
    group.add(tl)
    taillights.push(tl)

    const brMat = new T.MeshStandardMaterial({ color: 0xff3b2b, emissive: 0xff1b0e, emissiveIntensity: 0.5, roughness: 0.25 })
    const br = new T.Mesh(new T.BoxGeometry(0.18, 0.08, 0.07), brMat)
    br.position.set(x * 0.86, spec.tailY + 0.05, spec.tailZ - 0.01)
    group.add(br)
    brakeLights.push(br)
  }

  if (moving) {
    const indX = Math.max(0.28, spec.tailX || 0.32)
    for (const [isLeft, x] of [[true, indX], [false, -indX]] as const) {
      for (const z of [spec.headZ - 0.04, spec.tailZ + 0.04]) {
        const indMat = new T.MeshStandardMaterial({ color: 0xffa41b, emissive: 0xff9400, emissiveIntensity: 0.15, roughness: 0.2 })
        const ind = new T.Mesh(new T.BoxGeometry(0.12, 0.08, 0.08), indMat)
        ind.position.set(x, spec.tailY + 0.03, z)
        group.add(ind)
        if (isLeft) leftIndicators.push(ind)
        else rightIndicators.push(ind)
      }
    }
  }

  // Soft projected headlight illumination on wet asphalt
  let beamCone: T.Mesh | undefined
  if (moving) {
    if (!sharedBeamTex) sharedBeamTex = makeProjectedHeadlightTexture()
    const beamMat = mat('vehBeamProj', () =>
      new T.MeshBasicMaterial({
        map: sharedBeamTex,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        blending: T.AdditiveBlending,
        side: T.DoubleSide,
      })
    )
    beamCone = new T.Mesh(new T.PlaneGeometry(spec.halfW * 3.8, spec.beamLen), beamMat)
    beamCone.rotation.x = -Math.PI / 2
    beamCone.position.set(0, 0.035, spec.headZ + spec.beamLen * 0.48)
    group.add(beamCone)
  }

  return {
    group,
    wheels,
    steerPivots,
    headlights,
    taillights,
    brakeLights,
    leftIndicators,
    rightIndicators,
    beamCone,
    modelAnchor,
    headSpotOrigin: new T.Vector3(0, spec.headY + 0.12, spec.headZ + 0.1),
  }
}
