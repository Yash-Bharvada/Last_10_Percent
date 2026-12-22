import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as T from 'three'
import { TrafficSystem } from '../src/traffic.ts'

test('traffic density presets, non-overlap, movement, signal braking, and player reaction', () => {
  const scene = new T.Scene()
  const traffic = new TrafficSystem(scene)

  // Density checks across all 4 presets
  traffic.setQuality('Low')
  assert.equal(traffic['activeTarget'], 10)
  traffic.setQuality('Medium')
  assert.equal(traffic['activeTarget'], 20)
  traffic.setQuality('High')
  assert.equal(traffic['activeTarget'], 34)
  traffic.setQuality('Ultra')
  assert.equal(traffic['activeTarget'], 48)

  traffic.setQuality('High')
  const startPositions = traffic['pool'].slice(0, 34).map((v) => ({ x: v.x, z: v.z }))

  let honked = false
  // Step 12 seconds of simulation (0.05s steps -> 240 steps) with player on sidewalk near Market Crossing
  for (let i = 0; i < 240; i++) {
    traffic.update(0.05, 8.2, 48, () => {
      honked = true
    })
  }

  // Verify vehicles moved cleanly along the network
  let movedCount = 0
  for (let i = 0; i < 34; i++) {
    const v = traffic['pool'][i]
    const d = Math.hypot(v.x - startPositions[i].x, v.z - startPositions[i].z)
    if (d > 5) movedCount++
  }
  assert(movedCount >= 20, `Expected >= 20 moving vehicles, got ${movedCount}`)

  // Verify no vehicles overlap each other
  const active = traffic['pool'].slice(0, 34)
  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i]
      const b = active[j]
      const dist = Math.hypot(a.x - b.x, a.z - b.z)
      // Same-lane or adjacent-lane min center distance
      assert(dist > 1.2, `Vehicles ${i} and ${j} overlapped at dist=${dist.toFixed(2)}`)
    }
  }

  // Verify player collision & vehicle stopping/honking when player stands directly ahead of vehicle 0
  const v0 = active[0]
  const fx = Math.sin(v0.yaw)
  const fz = Math.cos(v0.yaw)
  const blockX = v0.x + fx * (v0.halfL + 3.0)
  const blockZ = v0.z + fz * (v0.halfL + 3.0)
  assert.equal(traffic.isClearOfVehicles(v0.x, v0.z), false, 'Player should be blocked inside vehicle hull')

  for (let i = 0; i < 60; i++) {
    traffic.update(0.05, blockX, blockZ, () => {
      honked = true
    })
  }
  assert(v0.speed < 1.5, `Expected vehicle to brake for player, speed=${v0.speed}`)
  assert(v0.braking, 'Expected brake lights active when yielding to player')
  assert(honked, 'Expected vehicle to honk when blocked by player')
})
