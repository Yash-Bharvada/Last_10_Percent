import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'

export const manager = new T.LoadingManager()
const base = (import.meta.env?.BASE_URL ?? './') + 'assets/'
const loader = new T.TextureLoader(manager)

export function surface(id: string, color: number, roughness: number, metalness = 0) {
  const m = new T.MeshStandardMaterial({ color, roughness, metalness })
  for (const [ch, key] of [['Diffuse', 'map'], ['nor_gl', 'normalMap'], ['arm', 'roughnessMap']] as const) {
    loader.load(
      base + 'textures/' + id + '/' + ch + '.jpg',
      (t) => {
        t.wrapS = t.wrapT = T.RepeatWrapping
        t.anisotropy = 4
        if (key === 'map') t.colorSpace = T.SRGBColorSpace
        m[key] = t
        m.needsUpdate = true
      },
      undefined,
      () => {}
    )
  }
  return m
}

export function environment(scene: T.Scene) {
  new HDRLoader(manager).load(
    base + 'hdri/shanghai_bund.hdr',
    (t) => {
      t.mapping = T.EquirectangularReflectionMapping
      scene.environment = t
      scene.environmentIntensity = 0.24
    },
    undefined,
    () => {}
  )
}

export function model(name: string, ready: (object: T.Object3D) => void) {
  new GLTFLoader(manager).load(
    base + 'models/' + name + '/model.gltf',
    (g) => ready(g.scene.children[0]),
    undefined,
    () => {}
  )
}

export function printed(top: string, bottom: string, bg: string, ink: string, glow = 0.28) {
  if (typeof document === 'undefined') {
    return new T.MeshStandardMaterial({ color: bg, roughness: 0.6 })
  }
  const c = document.createElement('canvas')
  c.width = 1024
  c.height = 256
  const g = c.getContext('2d')!
  g.fillStyle = bg
  g.fillRect(0, 0, 1024, 256)
  g.strokeStyle = ink
  g.lineWidth = 4
  g.strokeRect(12, 12, 1000, 232)
  g.fillStyle = ink
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = 'bold 84px Georgia, Nirmala UI, serif'
  g.fillText(top, 512, 95, 950)
  g.font = '600 44px Arial, Nirmala UI, sans-serif'
  g.fillText(bottom, 512, 188, 950)
  for (let i = 0; i < 1600; i++) {
    g.fillStyle = i % 2 ? '#0002' : '#fff1'
    g.fillRect((i * 367) % 1024, (i * i * 61) % 251, (i % 6) + 1, 2)
  }
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return new T.MeshStandardMaterial({
    map,
    emissiveMap: map,
    emissive: 0xffffff,
    emissiveIntensity: glow,
    roughness: 0.6,
  })
}

export function glowTexture(streak = false) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  r.addColorStop(0, 'white')
  r.addColorStop(0.14, '#ffffffa8')
  r.addColorStop(0.48, '#ffffff28')
  r.addColorStop(1, '#ffffff00')
  g.fillStyle = r
  g.fillRect(0, 0, 128, 128)
  if (streak) {
    g.globalCompositeOperation = 'destination-out'
    for (let i = 0; i < 100; i++) {
      g.fillStyle = 'rgba(0,0,0,' + (0.3 + (i % 5) * 0.13) + ')'
      g.fillRect((i * 19) % 34, (i * 43) % 128, 95, 1.5)
    }
  }
  return new T.CanvasTexture(c)
}

export function shadowBlobTexture(): T.CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const r = g.createRadialGradient(32, 32, 4, 32, 32, 32)
  r.addColorStop(0, 'rgba(0,0,0,0.68)')
  r.addColorStop(0.55, 'rgba(0,0,0,0.28)')
  r.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = r
  g.fillRect(0, 0, 64, 64)
  return new T.CanvasTexture(c)
}
