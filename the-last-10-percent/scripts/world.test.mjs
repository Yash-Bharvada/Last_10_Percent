import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PerspectiveCamera } from 'three'
import { anchors, clear, SPAWN } from '../src/route.ts'
import { Walker } from '../src/player.ts'

test('each landmark and alternate alley route is walkable from spawn with obstacles in place', () => {
  const sx = Math.round(SPAWN.x)
  const sz = Math.round(SPAWN.z)
  const q = [[sx, sz]]
  const seen = new Set([sx + ',' + sz])
  for (let i = 0; i < q.length; i++) {
    const [x, z] = q[i]
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx
      const nz = z + dz
      const k = nx + ',' + nz
      if (!seen.has(k) && clear(nx, nz) && clear(x + dx * 0.5, z + dz * 0.5)) {
        seen.add(k)
        q.push([nx, nz])
      }
    }
  }
  for (const anchor of anchors) {
    assert(q.some(([x, z]) => Math.hypot(x - anchor.x, z - anchor.z) < 2.2), anchor.name)
  }
  // Verify Pharmacy Alley shortcut is reachable
  assert(seen.has('-35,-60'), 'Pharmacy Alley shortcut reachable')
})

test('walker stops at the metro barricade, slides along a parked rickshaw, and can back out', () => {
  const camera = new PerspectiveCamera()
  const p = new Walker(camera)
  p.yaw = 0
  camera.position.set(0, 1.65, -44)
  p.keys.add('KeyW')
  for (let i = 0; i < 100; i++) p.update(0.05, true)
  assert(camera.position.z >= -47.75 && camera.position.z < -47.0, 'Stopped at z=' + camera.position.z)
  p.keys.clear()
  p.keys.add('KeyS')
  for (let i = 0; i < 20; i++) p.update(0.05, true)
  assert(camera.position.z > -44)

  // Parked rickshaw at (5.5, 66)
  camera.position.set(5.5, 1.65, 69)
  p.keys.clear()
  p.keys.add('KeyW')
  for (let i = 0; i < 40; i++) p.update(0.05, true)
  assert(camera.position.z > 67.3 && camera.position.z < 68.0, 'Blocked by rickshaw at z=' + camera.position.z)
  p.keys.add('KeyD')
  for (let i = 0; i < 22; i++) p.update(0.05, true)
  assert(camera.position.x > 6.8 && camera.position.z < 67.4)

  p.look(0, 10000)
  assert(Math.abs(p.pitch) < Math.PI / 2)
})
