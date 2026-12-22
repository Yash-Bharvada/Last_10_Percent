import * as T from 'three'
import { clear, SPAWN } from './route.ts'

export class Walker {
  keys = new Set<string>()
  yaw = SPAWN.yaw
  pitch = 0.04
  distance = 0
  speed = 0

  constructor(public camera: T.PerspectiveCamera) {
    camera.rotation.order = 'YXZ'
    this.reset()
  }

  reset() {
    this.keys.clear()
    this.speed = 0
    this.distance = 0
    this.yaw = SPAWN.yaw
    this.pitch = 0.04
    this.camera.position.set(SPAWN.x, 1.65, SPAWN.z)
    this.view()
  }

  view() {
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ')
  }

  look(dx: number, dy: number) {
    this.yaw -= dx * 0.0021
    this.pitch = T.MathUtils.clamp(this.pitch - dy * 0.0021, -1.35, 1.35)
    this.view()
  }

  update(dt: number, reduced: boolean, extraClear?: (x: number, z: number) => boolean) {
    const down = (key: string) => Number(this.keys.has(key))
    this.yaw += (down('ArrowLeft') - down('ArrowRight')) * dt * 1.75
    this.view()

    const forward = down('KeyW') + down('ArrowUp') - down('KeyS') - down('ArrowDown')
    const side = down('KeyD') - down('KeyA')
    const length = Math.hypot(side, forward)
    const sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')
    const targetSpeed = length ? (sprint ? 5.8 : 4.1) : 0
    this.speed = T.MathUtils.damp(this.speed, targetSpeed, 12, dt)

    const pos = this.camera.position
    if (!length) {
      pos.y = 1.65
      return 0
    }
    const factor = (this.speed * dt) / length
    const s = Math.sin(this.yaw)
    const c = Math.cos(this.yaw)
    const dx = (side * c - forward * s) * factor
    const dz = (-forward * c - side * s) * factor
    const x = pos.x
    const z = pos.z
    const canMove = (nx: number, nz: number) => clear(nx, nz) && (!extraClear || extraClear(nx, nz))

    if (canMove(x + dx, z)) pos.x += dx
    if (canMove(pos.x, z + dz)) pos.z += dz

    const travel = Math.hypot(x - pos.x, z - pos.z)
    this.distance += travel
    pos.y = 1.65 + (reduced ? 0 : Math.sin(this.distance * 5.2) * (sprint ? 0.032 : 0.022))
    return travel
  }
}
