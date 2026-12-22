import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { surface, environment, model, printed, glowTexture, shadowBlobTexture, manager } from './surfaces'
import { lampPoles, parkedVehicles, roadNodes } from './route'
import { createVehicleMesh } from './vehicles'
import type { QualityPreset, TrafficSignalMesh } from './traffic'

export interface WorldController {
  update: (pos: T.Vector3, preset: QualityPreset, dt: number, force?: boolean) => void
  registerSignals: (cb: (signal: TrafficSignalMesh) => void) => void
}

const CHUNK_SIZE = 64

export function buildWorld(scene: T.Scene): WorldController {
  // True nighttime atmosphere (10:30 PM contemporary Indian city after light rain)
  scene.background = new T.Color(0x050912)
  scene.fog = new T.FogExp2(0x070d18, 0.0102)
  environment(scene)

  const ambient = new T.HemisphereLight(0x283e63, 0x161210, 0.36)
  scene.add(ambient)

  const moon = new T.DirectionalLight(0x4d6ea8, 0.44)
  moon.position.set(-45, 75, 45)
  moon.castShadow = true
  Object.assign(moon.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, far: 180 })
  moon.shadow.mapSize.set(1024, 1024)
  moon.shadow.normalBias = 0.04
  scene.add(moon)

  // PBR surface materials
  const road = surface('asphalt_04', 0x30373e, 0.27, 0.22)
  road.normalScale.set(0.45, 0.45)
  road.envMapIntensity = 1.25

  const plaster = surface('plastered_wall_04', 0x8e8d80, 0.92)
  const plasterWarm = surface('plastered_wall_04', 0x9b8977, 0.92)
  const plasterCool = surface('plastered_wall_04', 0x7b888c, 0.92)
  const brick = surface('brick_wall_001', 0x857469, 0.93)
  const concrete = surface('concrete_floor_02', 0x8f8e84, 0.84)
  concrete.envMapIntensity = 0.32
  const rust = surface('rusty_metal_02', 0x7c675b, 0.78, 0.36)

  const m = (color: number, roughness = 0.78, metalness = 0.05) =>
    new T.MeshStandardMaterial({ color, roughness, metalness })
  const metal = m(0x364346, 0.48, 0.62)
  const rubber = m(0x16191b, 0.88, 0.02)
  const wood = m(0x5a3b2a, 0.82, 0.02)
  const glass = m(0x1d363a, 0.14, 0.72)
  const blue = m(0x1f5f82, 0.65, 0.15)
  const gold = m(0xc8964e, 0.6, 0.2)
  const green = m(0x225a4e, 0.72, 0.08)
  const white = m(0xb4b1a0, 0.85, 0.02)
  const red = m(0x8a3428, 0.75, 0.05)
  const foliage = m(0x1b3826, 0.88, 0.0)
  const puddleMat = new T.MeshStandardMaterial({
    color: 0x0d141a,
    roughness: 0.06,
    metalness: 0.42,
    envMapIntensity: 1.5,
  })

  const lit = (color: number, power: number) =>
    new T.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: power, roughness: 0.4 })
  const windowLight = [
    glass,
    glass,
    lit(0x8f6b42, 0.85),
    lit(0x969e8a, 0.55),
    glass,
    lit(0x547794, 0.48),
  ]
  const lampMat = lit(0xffc978, 4.2)
  const tube = lit(0xffe9ba, 2.1)
  const shopInteriorWarm = lit(0x705334, 0.95)
  const shopInteriorCool = lit(0x47686e, 0.85)

  // Spatial chunked geometry batcher
  const batches = new Map<T.Material, Map<string, T.BufferGeometry[]>>()
  let frame = new T.Matrix4()
  function local(x: number, z: number, angle = 0) {
    frame = new T.Matrix4().makeRotationY(angle).setPosition(x, 0, z)
  }
  function geometry(geo: T.BufferGeometry, mat: T.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) {
    const tr = new T.Matrix4()
      .compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(1, 1, 1))
      .premultiply(frame)
    geo.applyMatrix4(tr)
    const key = Math.floor(tr.elements[12] / CHUNK_SIZE) + ',' + Math.floor(tr.elements[14] / CHUNK_SIZE)
    if (!batches.has(mat)) batches.set(mat, new Map())
    const grid = batches.get(mat)!
    if (!grid.has(key)) grid.set(key, [])
    grid.get(key)!.push(geo.index ? geo.toNonIndexed() : geo)
    if (geo.index) geo.dispose()
  }

  const tiled = [plaster, plasterWarm, plasterCool, brick, concrete, rust, road]
  function box(x: number, y: number, z: number, w: number, h: number, d: number, mat: T.Material, rx = 0, ry = 0, rz = 0) {
    const g = new T.BoxGeometry(w, h, d)
    if (tiled.includes(mat as T.MeshStandardMaterial)) {
      const uv = g.attributes.uv
      for (let i = 0; i < 24; i++) {
        const face = Math.floor(i / 8)
        uv.setXY(i, (uv.getX(i) * (face === 0 ? d : w)) / 3, (uv.getY(i) * (face === 1 ? d : h)) / 3)
      }
    }
    geometry(g, mat, x, y, z, rx, ry, rz)
  }
  function cylinder(x: number, y: number, z: number, r: number, h: number, mat: T.Material, rz = 0, top = r) {
    geometry(new T.CylinderGeometry(top, r, h, 10), mat, x, y, z, 0, 0, rz)
  }

  const signs = new Map<string, T.Material>()
  function sign(x: number, y: number, z: number, w: number, h: number, a: string, b: string, bg = '#214e53', ink = '#f8e8bb', glow = 0.28) {
    const key = [a, b, bg, ink, glow].join('|')
    if (!signs.has(key)) signs.set(key, printed(a, b, bg, ink, glow))
    geometry(new T.PlaneGeometry(w, h), signs.get(key)!, x, y, z)
  }

  const halo = glowTexture()
  const streak = glowTexture(true)
  const bulbs: { pos: T.Vector3; color: number; power: number }[] = []
  function light(x: number, y: number, z: number, color: number, power: number, wide = 1) {
    const pos = new T.Vector3(x, y, z).applyMatrix4(frame)
    bulbs.push({ pos, color, power })
    const sprite = new T.Sprite(
      new T.SpriteMaterial({
        map: halo,
        color,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
        blending: T.AdditiveBlending,
      })
    )
    sprite.position.copy(pos)
    sprite.scale.set(2.6 * wide, 2.2, 1)
    scene.add(sprite)
    const refl = new T.Mesh(
      new T.PlaneGeometry(2.2 * wide, 6.2),
      new T.MeshBasicMaterial({
        map: streak,
        color,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        blending: T.AdditiveBlending,
      })
    )
    refl.rotation.x = -Math.PI / 2
    refl.position.set(pos.x, 0.024, pos.z + 0.8)
    scene.add(refl)
  }

  // 1) Base 800 x 800 m continuous dark urban ground & road asphalt
  local(0, 0)
  const groundPlane = new T.Mesh(new T.PlaneGeometry(820, 820), road)
  groundPlane.rotation.x = -Math.PI / 2
  groundPlane.position.y = -0.01
  groundPlane.receiveShadow = true
  // Tile UVs cleanly for 820m road surface
  const uv = groundPlane.geometry.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 140, uv.getY(i) * 140)
  scene.add(groundPlane)

  // Road lane markings (dashed center lines & intersection zebra crosswalks)
  for (let z = -195; z <= 145; z += 7) {
    if (Math.abs(z) < 10 || (z > -72 && z < -44) || Math.abs(z + 116) < 10) continue
    box(0, 0.008, z, 0.13, 0.01, 2.5, white)
  }
  for (let z = -182; z <= 140; z += 7) {
    if (Math.abs(z) < 10 || Math.abs(z + 116) < 10) continue
    box(124, 0.008, z, 0.13, 0.01, 2.5, white)
    box(-157, 0.008, z, 0.13, 0.01, 2.5, white)
  }
  for (let x = -152; x <= 152; x += 7) {
    if (Math.abs(x) < 10 || Math.abs(x - 124) < 10) continue
    box(x, 0.008, 0, 2.5, 0.01, 0.13, white)
    box(x, 0.008, -116, 2.5, 0.01, 0.13, white)
    box(x, 0.008, 143, 2.5, 0.01, 0.13, white)
  }
  // Zebra crosswalks at Market Crossing (0,0) and East Crossing (124,0)
  for (const cx of [0, 124]) {
    for (let s = -5.5; s <= 5.5; s += 1.35) {
      box(cx + s, 0.01, -9.2, 0.55, 0.01, 2.2, white)
      box(cx + s, 0.01, 9.2, 0.55, 0.01, 2.2, white)
      box(cx - 9.2, 0.01, s, 2.2, 0.01, 0.55, white)
      box(cx + 9.2, 0.01, s, 2.2, 0.01, 0.55, white)
    }
  }

  // Wet reflective puddle patches near curbs and crossings
  const puddleCoords: Array<[number, number, number, number]> = [
    [-3.5, 62, 4.2, 6.5],
    [4.0, 24, 3.6, 5.4],
    [-4.5, -18, 4.8, 7.2],
    [-22, 4.2, 5.2, 3.4],
    [28, -4.2, 6.0, 3.8],
    [102, 3.8, 5.0, 3.6],
    [122, -45, 4.4, 6.5],
    [126, -130, 4.6, 6.8],
    [-35, -45, 2.8, 5.0],
    [-95, -4.0, 5.5, 3.8],
  ]
  for (const [px, pz, pw, pd] of puddleCoords) {
    const p = new T.Mesh(new T.CircleGeometry(1, 14), puddleMat)
    p.rotation.x = -Math.PI / 2
    p.scale.set(pw * 0.5, pd * 0.5, 1)
    p.position.set(px, 0.012, pz)
    p.receiveShadow = true
    scene.add(p)
  }

  // Concrete sidewalks along primary streets
  for (const side of [-1, 1]) {
    box(side * 8.2, 0.09, 51, 2.6, 0.18, 82, concrete) // MG Road south of Market Ave
    box(side * 8.2, 0.09, -30, 2.6, 0.18, 36, concrete) // MG Road north to barrier
    box(side * 8.2, 0.09, -150, 2.6, 0.18, 60, concrete) // MG Road north of Ring
  }
  for (const side of [-1, 1]) {
    box(-85, 0.09, side * 8.2, 130, 0.18, 2.6, concrete) // Market Ave West
    box(63, 0.09, side * 8.2, 98, 0.18, 2.6, concrete) // Market Ave East
    box(116.8 * (side === -1 ? 1 : 0) + (side === 1 ? 131.2 : 0), 0.09, -95, 2.6, 0.18, 170, concrete)
  }
  // East Market Parking & Park Plaza curb
  box(90, 0.08, -21, 36, 0.16, 26, concrete)

  // Modular shopfronts & apartment buildings
  const fronts: Array<[string, string, string]> = [
    ['नवीन वस्त्रालय', 'NAVEEN TEXTILES', '#5b4236'],
    ['प्रकाश इलेक्ट्रिक', 'PRAKASH ELECTRICALS', '#224752'],
    ['शक्ति मोटर्स', 'SHAKTI MOTORS', '#633934'],
    ['किराना भंडार', 'GUPTA 24/7 MART', '#2f5241'],
    ['किताब घर', 'SHANTI BOOK DEPOT', '#2c4254'],
    ['स्पाइस गार्डन', 'SPICE GARDEN RESTAURANT', '#6b4226'],
    ['अग्रवाल स्वीट्स', 'AGARWAL SWEETS', '#703d2a'],
    ['सिटी हार्डवेयर', 'CITY HARDWARE', '#3b4a52'],
  ]
  const shutters: T.Matrix4[] = []
  const chairs: T.Matrix4[] = []
  const crates: T.Matrix4[] = []

  function prop(list: T.Matrix4[], x: number, y: number, z: number, ang: number, w: number, h: number, d: number) {
    list.push(
      new T.Matrix4()
        .compose(new T.Vector3(x, y, z), new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), ang), new T.Vector3(w, h, d))
        .premultiply(frame)
    )
  }

  let serial = 0
  type FacadeKind = 'shop' | 'tea' | 'pharmacy' | 'kiosk' | 'home' | 'restaurant' | 'apartment'
  function facade(x: number, z: number, angle: number, width: number, kind: FacadeKind = 'shop') {
    local(x, z, angle)
    const n = serial++
    const levels = kind === 'apartment' ? 3 + (n % 2) : 2 + ((n * 5) % 3)
    const height = 3.7 + levels * 2.7
    const wallMat = n % 5 === 0 ? brick : n % 3 === 0 ? plasterWarm : n % 2 === 0 ? plasterCool : plaster

    box(0, height / 2, -3.5, width, height, 7.0, wallMat)
    box(0, 0.11, 0.65, width, 0.22, 1.5, concrete)

    for (let level = 0; level < levels; level++) {
      const y = 4.95 + level * 2.7
      box(0, y - 1.2, 0.24, width + 0.14, 0.18, 0.65, concrete)
      for (const xx of [-width * 0.26, width * 0.26]) {
        box(xx, y, 0.08, 2.0, 1.65, 0.16, wood)
        box(xx, y, 0.18, 1.82, 1.46, 0.06, windowLight[(n + level + (xx > 0 ? 3 : 0)) % windowLight.length])
        box(xx, y, 0.24, 1.85, 0.05, 0.05, metal)
      }
      if ((level + n) % 2 === 0) {
        box(0, y - 0.82, 0.62, width * 0.86, 0.18, 1.25, concrete)
        box(0, y + 0.04, 1.22, width * 0.86, 0.07, 0.07, metal)
        for (let i = 0; i < 8; i++) box((i / 7 - 0.5) * width * 0.8, y - 0.36, 1.22, 0.05, 0.82, 0.05, metal)
      } else {
        // Wall-mounted AC outdoor unit
        box(width * 0.34, y - 0.72, 0.38, 0.96, 0.54, 0.5, white)
      }
    }
    box(0, height, 0.05, width + 0.32, 0.22, 0.62, concrete)
    if (n % 2 === 0) {
      cylinder(-1.4, height + 0.85, -2, 0.82, 1.6, rubber)
    }

    const tea = kind === 'tea'
    const home = kind === 'home'
    const kiosk = kind === 'kiosk'
    const pharmacy = kind === 'pharmacy'
    const restaurant = kind === 'restaurant'
    const apt = kind === 'apartment'

    if (!apt) {
      const [a, b, bg] = tea
        ? ['आनंद चाय घर', 'ANAND TEA HOUSE', '#853a22']
        : home
          ? ['नीला द्वार', 'BLUE GATE RESIDENCES', '#1f486b']
          : kiosk
            ? ['ज्योति मोबाइल', 'JYOTI  •  CHARGING POINT', '#175e63']
            : pharmacy
              ? ['शांति मेडिकल', 'SHANTI MEDICALS  •  24H PHARMACY', '#14589c']
              : restaurant
                ? ['स्पाइस गार्डन', 'SPICE GARDEN RESTAURANT', '#6b3822']
                : fronts[n % fronts.length]

      const signGlow = pharmacy ? 0.55 : tea || kiosk ? 0.42 : 0.24
      box(0, 3.17, 0.25, width - 0.25, 0.93, 0.3, metal)
      sign(0, 3.17, 0.415, width - 0.32, 0.85, a, b, bg, '#f8e8bb', signGlow)
    }

    for (const dx of [-0.46, 0.46]) box(dx * width, 1.45, 0.24, 0.24, 2.55, 0.36, n % 3 === 0 ? brick : concrete)

    if (tea) {
      box(2.83, 4.83, 1.03, 0.13, 0.12, 2.18, metal)
      box(2.83, 4.12, 1.68, 0.21, 1.19, 1.04, red)
      const face = printed('चाय', 'TEA', '#7f3225', '#ffdd9e', 0.45)
      geometry(new T.PlaneGeometry(1, 1.15), face, 2.94, 4.12, 1.68, 0, Math.PI / 2)
    }

    if (tea || kiosk || pharmacy || restaurant) {
      // Illuminated shop interior bay behind open counter/glass
      const intMat = pharmacy ? shopInteriorCool : shopInteriorWarm
      box(0, 1.48, -0.55, width - 1.1, 2.5, 0.12, intMat)
      box(0, 2.66, 0.72, width - 0.6, 0.06, 0.1, tube)
      if (tea || kiosk) {
        box(0, 0.65, 0.96, width * 0.76, 1.02, 0.82, tea ? green : blue)
        box(0, 1.2, 0.99, width * 0.8, 0.1, 0.96, metal)
        light(0, 2.48, 1.45, tea ? 0xffa34d : 0x8ae8eb, 92, 1.45)
        prop(chairs, -width * 0.38, 0.22, 1.1, 0.42, 0.55, 0.9, 0.55)
        prop(crates, width * 0.38, 0.22, 0.97, 0, 0.62, 0.36, 0.42)
      } else {
        // Pharmacy / Restaurant glass storefront
        box(0, 1.48, 0.22, width * 0.84, 2.38, 0.08, glass)
        light(0, 2.55, 1.5, pharmacy ? 0x6dc4ff : 0xffbd6e, 86, 1.4)
      }
    } else if (home) {
      // Recognizable Blue Iron Gate + warm porch light
      box(0, 1.48, 0.16, width * 0.84, 2.55, 0.14, blue)
      for (let k = 0; k < 16; k++) box((k / 15 - 0.5) * width * 0.8, 1.48, 0.28, 0.07, 2.46, 0.07, blue)
      light(0, 2.75, 1.35, 0xffbd68, 95, 1.4)
    } else {
      box(0, 1.48, 0.13, width * 0.86, 2.46, 0.14, metal)
      for (let k = 0; k < 16; k++) box(0, 0.3 + k * 0.13, 0.23, width * 0.84, 0.04, 0.04, metal)
      if (n % 2 === 0 && !apt) prop(shutters, 0, 0.23, 0.32, 0, width * 0.82, 2.48, 0.12)
    }

    if ((n % 3 !== 0 || tea || pharmacy || restaurant) && !home && !apt) {
      const shade = tea ? red : pharmacy ? blue : n % 2 ? green : blue
      box(0, 2.63, 0.96, width + 0.2, 0.09, 1.6, shade, 0.17)
      box(0, 2.42, 1.72, width + 0.2, 0.22, 0.06, shade)
    }
  }

  // Build MG Road facades (south of barrier & north of North Ring)
  for (const side of [-1, 1]) {
    const rot = -side * Math.PI / 2
    for (const z of [120, 108, 96, 84, 72, 60, 48, 36, 24, -22, -34, -142, -156, -170]) {
      const kind: FacadeKind = side === 1 && z === 48 ? 'tea' : z < -130 ? 'apartment' : 'shop'
      facade(side * 10.2, z, rot, 11.2, kind)
    }
  }

  // Build Market Avenue facades (West & East of MG Road)
  for (const x of [-140, -128, -104, -92, -80, -68, -56, -46, -26, 22, 34, 46, 76, 88, 100, 112]) {
    const northKind: FacadeKind =
      x === -26 ? 'pharmacy' : x === 112 ? 'kiosk' : x === -80 ? 'restaurant' : x > 70 && x < 106 ? 'shop' : 'shop'
    // Leave park plaza open on north side between x=72..108
    if (!(x >= 72 && x <= 106)) {
      facade(x, -10.2, 0, 11.2, northKind)
    }
    facade(x, 10.2, Math.PI, 11.2, x === 68 ? 'restaurant' : 'shop')
  }

  // Build Pharmacy Alley facades (narrow residential/back-market lane)
  for (const z of [-24, -38, -52, -66, -80, -94]) {
    facade(-40.2, z, Math.PI / 2, 12.6, 'apartment')
    facade(-29.8, z, -Math.PI / 2, 12.6, 'apartment')
  }

  // Build Lantern Lane residential neighborhood facades
  for (const z of [-24, -38, -52, -66, -80, -94, -132, -166]) {
    facade(114.8, z, Math.PI / 2, 12.6, 'apartment')
    facade(133.2, z, -Math.PI / 2, 12.6, 'apartment')
  }
  for (const z of [24, 38, 52, 66, 80, 94, 108, 122]) {
    facade(114.8, z, Math.PI / 2, 12.6, 'apartment')
    facade(133.2, z, -Math.PI / 2, 12.6, 'apartment')
  }

  // Build North Ring Road facades
  for (const x of [-140, -124, -108, -92, -76, -60, -22, 22, 38, 76, 92]) {
    facade(x, -124.8, 0, 13.8, 'apartment')
    if (x < -46 || x > 68) facade(x, -107.2, Math.PI, 13.8, 'apartment')
  }

  // Blue Gate Residences (Home) at (124, -184.5) facing south down Lantern Lane
  facade(124, -184.5, 0, 14.5, 'home')
  facade(108, -184.5, 0, 13.5, 'apartment')
  facade(140, -184.5, 0, 13.5, 'apartment')

  // Outer perimeter filler facades & South Ring storefronts
  for (const x of [-138, -110, -82, -54, -26, 26, 54, 82, 104]) {
    facade(x, 152.5, Math.PI, 16, 'apartment')
    facade(x, 133.5, 0, 16, 'apartment')
  }

  // Streetlight poles with warm sodium lamps & overhead utility wires
  local(0, 0)
  for (const p of lampPoles) {
    local(p.x, p.z, p.rotY ?? 0)
    cylinder(0, 3.4, 0, 0.13, 6.8, metal, 0, 0.08)
    box(0, 6.55, 0, 2.3, 0.1, 0.1, metal)
    box(-p.side * 0.85, 6.46, 0, 0.72, 0.12, 0.34, metal)
    box(-p.side * 0.85, 6.38, 0, 0.62, 0.055, 0.26, lampMat)
    light(-p.side * 0.85, 6.32, 0, 0xffad58, 135)
  }

  // Overhead utility wires along MG Road & Market Ave
  local(0, 0)
  for (const z of [-32, 26, 62, 102]) {
    const pts = []
    for (let i = 0; i <= 6; i++) pts.push(new T.Vector3(-7.2, 6.75 - 0.55 * Math.sin((i * Math.PI) / 6), z + i * 5.2))
    geometry(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 8, 0.02, 4, false), rubber, 0, 0, 0)
  }

  // Closed Main Road Metro Work Barricade at (0, -48)
  local(0, -48)
  for (let x = -6; x <= 6; x += 3) {
    box(x, 0.65, 0, 2.9, 1.3, 0.7, concrete)
    box(x, 0.92, 0.37, 2.85, 0.42, 0.04, gold)
    for (let s = -1.1; s < 1.2; s += 0.7) box(x + s, 0.94, 0.4, 0.3, 0.4, 0.02, rubber, 0, 0, -0.35)
  }
  sign(0, 1.9, 0.25, 3.6, 0.9, 'सड़क बंद  •  METRO WORK', 'ROAD CLOSED  •  USE LANTERN LANE', '#8c2f24', '#fff0c4', 0.45)
  box(0, 1.45, 0.12, 0.14, 1.0, 0.14, metal)
  // Dark excavated pit behind barricade
  box(0, 0.04, -9, 14, 0.08, 16, rubber)

  // Shanti Nagar Bus Stop Shelter (-118, -8.5)
  local(-118, -8.5, 0)
  box(0, 2.6, 0, 6.8, 0.16, 2.2, green)
  for (const x of [-3.0, 3.0]) cylinder(x, 1.3, 0, 0.1, 2.6, metal)
  box(0, 1.3, -0.6, 6.2, 1.75, 0.08, glass)
  box(0, 0.54, 0.1, 4.4, 0.12, 0.64, wood)
  sign(0, 2.28, 0.48, 5.8, 0.58, 'शांति नगर  •  बस स्टॉप', 'ROUTE 24  →  LANTERN LANE / BLUE GATE', '#21544a', '#f8e8bb', 0.38)
  light(0, 2.4, 0.6, 0x9de6da, 55)

  // Directional navigation street signs (GPS-free navigation!)
  local(0, 0)
  function dirSign(x: number, z: number, rotY: number, title: string, sub: string) {
    local(x, z, rotY)
    box(0, 1.35, 0, 0.1, 2.7, 0.1, metal)
    box(0, 2.25, 0, 2.7, 0.72, 0.09, green)
    sign(0, 2.25, 0.055, 2.62, 0.66, title, sub, '#1b4f45', '#f8e8bb', 0.32)
  }
  dirSign(7.5, 7.6, 0, 'Lantern Lane  →', 'BLUE GATE  •  EAST BAZAAR')
  dirSign(-7.5, 7.6, 0, '←  Shanti Medicals', 'PHARMACY ALLEY  •  BUS 24')
  dirSign(7.5, -7.6, Math.PI, '←  East Bazaar', 'JYOTI CHARGING  •  LANTERN LANE')
  dirSign(117, 7.6, 0, '↑  Lantern Lane', 'BLUE GATE RESIDENCES  (NORTH)')
  dirSign(-31, -7.6, Math.PI / 2, '↑  Pharmacy Alley', 'BYPASS NORTH TO LANTERN LANE')
  dirSign(117, -110, Math.PI / 2, '↑  Blue Gate', '70m NORTH ON LANTERN LANE')

  // Traffic Signals at the 4 signaled intersections
  const createdSignals: TrafficSignalMesh[] = []
  function addTrafficSignal(x: number, z: number) {
    const g = new T.Group()
    g.position.set(x, 0, z)
    const poleMat = metal
    const post = new T.Mesh(new T.CylinderGeometry(0.11, 0.13, 5.2, 8), poleMat)
    post.position.y = 2.6
    const arm = new T.Mesh(new T.BoxGeometry(2.8, 0.14, 0.14), poleMat)
    arm.position.set(-1.2, 5.0, 0)
    const boxHousing = new T.Mesh(new T.BoxGeometry(0.42, 1.15, 0.42), rubber)
    boxHousing.position.set(-2.3, 4.65, 0)
    g.add(post, arm, boxHousing)

    const mkBulb = (color: number, y: number, zOff: number, xOff = 0) => {
      const mat = new T.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.2, roughness: 0.25 })
      const m = new T.Mesh(new T.SphereGeometry(0.11, 8, 6), mat)
      m.position.set(-2.3 + xOff, y, zOff)
      g.add(m)
      return m
    }
    const nsRed = mkBulb(0xff2a1e, 5.0, 0.22)
    const nsAmber = mkBulb(0xffaa1d, 4.65, 0.22)
    const nsGreen = mkBulb(0x28e066, 4.3, 0.22)
    const ewRed = mkBulb(0xff2a1e, 5.0, 0, -0.22)
    const ewAmber = mkBulb(0xffaa1d, 4.65, 0, -0.22)
    const ewGreen = mkBulb(0x28e066, 4.3, 0, -0.22)
    scene.add(g)
    createdSignals.push({ nsRed, nsAmber, nsGreen, ewRed, ewAmber, ewGreen })
  }
  for (const node of Object.values(roadNodes)) {
    if (node.signal) addTrafficSignal(node.x + 8.2, node.z + 8.2)
  }

  // Park trees in East Plaza & along Lantern Lane (instanced for high performance)
  const treeCoords: Array<[number, number]> = [
    [76, -26], [86, -28], [96, -27], [104, -22],
    [117.5, -26], [117.5, -56], [117.5, -86], [117.5, -166],
    [130.5, -42], [130.5, -76], [130.5, -128], [130.5, -168],
    [-8.2, -88], [8.2, -88], [-45, -110], [38, -110],
  ]
  const trunkInst = new T.InstancedMesh(new T.CylinderGeometry(0.16, 0.24, 3.2, 7), wood, treeCoords.length)
  const crownInst = new T.InstancedMesh(new T.DodecahedronGeometry(1.75, 1), foliage, treeCoords.length)
  const treeDummy = new T.Object3D()
  treeCoords.forEach(([tx, tz], idx) => {
    treeDummy.position.set(tx, 1.6, tz)
    treeDummy.scale.set(1, 1, 1)
    treeDummy.updateMatrix()
    trunkInst.setMatrixAt(idx, treeDummy.matrix)
    treeDummy.position.set(tx, 3.8, tz)
    treeDummy.scale.set(1, 0.9 + (idx % 3) * 0.14, 1)
    treeDummy.updateMatrix()
    crownInst.setMatrixAt(idx, treeDummy.matrix)
  })
  trunkInst.castShadow = true
  crownInst.castShadow = true
  scene.add(trunkInst, crownInst)

  // Parked vehicles across the district
  parkedVehicles.forEach((pv, i) => {
    const vis = createVehicleMesh(pv.kind, i + 2, false)
    vis.group.position.set(pv.x, 0, pv.z)
    vis.group.rotation.y = pv.rot
    scene.add(vis.group)
  })

  // 800 x 800 m Distant City Skyline (instanced apartment blocks & distant lit windows)
  const bgPositions: Array<[number, number, number, number, number]> = []
  for (let gx = -380; gx <= 380; gx += 34) {
    for (let gz = -380; gz <= 380; gz += 34) {
      // Skip playable inner street grid (-175..175, -210..165)
      if (gx > -176 && gx < 176 && gz > -212 && gz < 168) continue
      const seed = Math.abs(Math.sin(gx * 12.9898 + gz * 78.233) * 43758.5453)
      const h = 14 + (seed % 34)
      const w = 14 + ((seed * 3) % 10)
      const d = 14 + ((seed * 7) % 10)
      bgPositions.push([gx, gz, w, h, d])
    }
  }
  const bgMat = new T.MeshStandardMaterial({ color: 0x161d24, roughness: 0.9, metalness: 0.05 })
  const bgInst = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), bgMat, bgPositions.length)
  const bgWinMat = new T.MeshStandardMaterial({ color: 0xffcf88, emissive: 0xffba63, emissiveIntensity: 1.15 })
  const bgWinInst = new T.InstancedMesh(new T.PlaneGeometry(1.4, 1.1), bgWinMat, bgPositions.length * 4)
  const dummy = new T.Object3D()
  let winIdx = 0
  bgPositions.forEach(([x, z, w, h, d], idx) => {
    dummy.position.set(x, h / 2, z)
    dummy.rotation.set(0, 0, 0)
    dummy.scale.set(w, h, d)
    dummy.updateMatrix()
    bgInst.setMatrixAt(idx, dummy.matrix)

    for (let k = 0; k < 4; k++) {
      dummy.position.set(x + (k % 2 ? -2.5 : 2.5), 5 + k * 4.5, z + (z < 0 ? d / 2 + 0.06 : -d / 2 - 0.06))
      dummy.rotation.set(0, z < 0 ? 0 : Math.PI, 0)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      bgWinInst.setMatrixAt(winIdx++, dummy.matrix)
    }
  })
  bgInst.frustumCulled = false
  bgWinInst.frustumCulled = false
  scene.add(bgInst, bgWinInst)

  // Elevated Metro Rail Viaduct across northern horizon (explains the MG Road metro excavation!)
  local(0, -245)
  box(0, 12.2, 0, 680, 1.8, 7.5, concrete)
  for (let px = -320; px <= 320; px += 28) {
    box(px, 6.0, 0, 2.2, 12.0, 2.2, concrete)
    box(px, 13.6, 0, 0.3, 0.4, 0.3, lampMat)
  }

  // Merge spatial chunks into scene groups with distance-based visibility culling
  const chunkGroups = new Map<string, { group: T.Group; cx: number; cz: number }>()
  for (const [mat, grid] of batches) {
    for (const [key, geos] of grid.entries()) {
      const [kx, kz] = key.split(',').map(Number)
      if (!chunkGroups.has(key)) {
        const g = new T.Group()
        scene.add(g)
        chunkGroups.set(key, { group: g, cx: (kx + 0.5) * CHUNK_SIZE, cz: (kz + 0.5) * CHUNK_SIZE })
      }
      const merged = mergeGeometries(geos)
      const mesh = new T.Mesh(merged, mat)
      mesh.castShadow = mat !== road && mat !== concrete
      mesh.receiveShadow = true
      chunkGroups.get(key)!.group.add(mesh)
      geos.forEach((g) => g.dispose())
    }
  }

  // Place instanced Poly Haven props (shutters, crates, monobloc chairs)
  function place(name: string, list: T.Matrix4[]) {
    if (!list.length) return
    model(name, (obj) => {
      obj.updateMatrixWorld(true)
      const bounds = new T.Box3().setFromObject(obj)
      const size = bounds.getSize(new T.Vector3())
      const center = bounds.getCenter(new T.Vector3())
      const normalize = new T.Matrix4()
        .makeScale(1 / size.x, 1 / size.y, 1 / Math.max(size.z, 0.001))
        .multiply(new T.Matrix4().makeTranslation(-center.x, -bounds.min.y, -center.z))
      obj.traverse((part) => {
        if (part instanceof T.Mesh) {
          const inst = new T.InstancedMesh(part.geometry, part.material, list.length)
          list.forEach((matrix, i) =>
            inst.setMatrixAt(i, matrix.clone().multiply(normalize).multiply(part.matrixWorld))
          )
          inst.castShadow = true
          inst.receiveShadow = true
          scene.add(inst)
        }
      })
    })
  }
  place('rollershutter_door', shutters)
  place('plastic_crate_01', crates)
  place('plastic_monobloc_chair_01', chairs)

  // Poly Haven hero street modular facade trim, tea kettle, potted plants
  const assetBase = import.meta.env.BASE_URL + 'assets/models/'
  const gltf = new GLTFLoader(manager)
  gltf.load(
    assetBase + 'modular_urban_apartments_facade/model.gltf',
    (g) => {
      const pieces = new Map<string, T.Object3D>()
      g.scene.children.forEach((child) => pieces.set(child.name, child))
      for (const side of [-1, 1]) {
        for (const z of [72, 60, 48, 36]) {
          const angle = -side * Math.PI / 2
          const pivot = new T.Group()
          pivot.position.set(side * 10.2, 0, z)
          pivot.rotation.y = angle
          scene.add(pivot)
          const pane = pieces.get('window_centered_large_01')
          if (pane) {
            for (const [xx, level] of [[-2.4, 0], [2.4, 0], [-2.4, 1], [2.4, 1]]) {
              const copy = pane.clone()
              copy.position.set(xx + 1.5, 4.2 + level * 2.7, 0.28)
              copy.scale.set(0.88, 1.04, 0.72)
              pivot.add(copy)
            }
          }
          const cornice = pieces.get('crown_standard_standard_01')
          if (cornice) {
            const copy = cornice.clone()
            copy.position.set(-0.2, 9.8, 0.25)
            copy.scale.set(2.9, 0.25, 0.9)
            pivot.add(copy)
          }
        }
      }
    },
    undefined,
    () => {}
  )

  gltf.load(
    assetBase + 'vintage_electric_kettle/model.gltf',
    (g) => {
      const original = g.scene.children[0]
      const bounds = new T.Box3().setFromObject(original)
      const size = bounds.getSize(new T.Vector3())
      original.position.sub(bounds.min)
      for (const [x, z, rot] of [[9.4, 48.2, -Math.PI / 2], [112.2, -9.2, 0]] as const) {
        const item = original.clone()
        item.scale.setScalar(0.35 / size.y)
        item.position.set(x, 1.25, z)
        item.rotation.y = rot
        scene.add(item)
      }
    },
    undefined,
    () => {}
  )

  gltf.load(
    assetBase + 'potted_plant_01/model.gltf',
    (g) => {
      const bounds = new T.Box3().setFromObject(g.scene)
      const size = bounds.getSize(new T.Vector3())
      for (const [x, z] of [[8.6, 50.2], [110.2, -9.4], [121.2, -183.2], [126.8, -183.2]]) {
        const item = g.scene.clone()
        item.scale.setScalar(0.88 / size.y)
        item.position.set(x, 0.18, z)
        scene.add(item)
      }
    },
    undefined,
    () => {}
  )

  // Pooled rain particles (max 520 allocated once)
  const MAX_RAIN = 520
  const rainPositions = new Float32Array(MAX_RAIN * 3)
  const rainGeo = new T.BufferGeometry()
  rainGeo.setAttribute('position', new T.BufferAttribute(rainPositions, 3))
  const rainDrops = new T.Points(
    rainGeo,
    new T.PointsMaterial({
      color: 0xaec6d4,
      size: 0.042,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      sizeAttenuation: true,
    })
  )
  rainDrops.frustumCulled = false
  scene.add(rainDrops)

  // Dynamic streetlight pool (10 max lights)
  const lightPool = Array.from({ length: 10 }, () => {
    const l = new T.PointLight(0xffffff, 0, 32, 1.85)
    scene.add(l)
    return l
  })

  // Contact shadow texture cache reference so it's initialized
  void shadowBlobTexture

  let prev = new T.Vector3(Infinity, 0, 0)
  let rainPhase = 0

  return {
    registerSignals(cb) {
      createdSignals.forEach(cb)
    },
    update(pos: T.Vector3, preset: QualityPreset, dt: number, force = false) {
      const rainCount = preset === 'Low' ? 0 : preset === 'Medium' ? 180 : preset === 'High' ? 340 : MAX_RAIN
      rainDrops.visible = rainCount > 0
      if (rainCount > 0) {
        rainPhase += dt * 1.45
        rainGeo.setDrawRange(0, rainCount)
        for (let i = 0; i < rainCount; i++) {
          const seed = i * 47.37
          rainPositions[i * 3] = pos.x + (((seed * 1.618) % 1) - 0.5) * 32
          rainPositions[i * 3 + 1] = 0.2 + (((((seed * 0.371 - rainPhase * (0.9 + (i % 7) * 0.1)) % 1) + 1) % 1) * 10)
          rainPositions[i * 3 + 2] = pos.z + (((seed * 2.719) % 1) - 0.5) * 38
        }
        rainGeo.attributes.position.needsUpdate = true
      }

      if (!force && prev.distanceToSquared(pos) < 4) return
      prev.copy(pos)

      // Distance-based spatial chunk culling / LOD
      const maxChunkDist = preset === 'Low' ? 150 : preset === 'Medium' ? 195 : 250
      const maxDistSq = maxChunkDist * maxChunkDist
      for (const ch of chunkGroups.values()) {
        const dx = ch.cx - pos.x
        const dz = ch.cz - pos.z
        ch.group.visible = dx * dx + dz * dz < maxDistSq
      }

      // Activate nearest dynamic streetlights based on preset budget
      const lightBudget = preset === 'Low' ? 3 : preset === 'Medium' ? 5 : preset === 'High' ? 8 : 10
      bulbs.sort((a, b) => a.pos.distanceToSquared(pos) - b.pos.distanceToSquared(pos))
      lightPool.forEach((l, i) => {
        if (i >= lightBudget || i >= bulbs.length) {
          l.intensity = 0
        } else {
          l.position.copy(bulbs[i].pos)
          l.color.setHex(bulbs[i].color)
          l.intensity = bulbs[i].power
        }
      })
    },
  }
}
