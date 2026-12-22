import * as T from 'three'
import { roadGraph, roadNodes } from './route.ts'
import { createVehicleMesh, VEHICLE_SPECS, type VehicleKind, type VehicleVisual } from './vehicles.ts'

export type QualityPreset = 'Low' | 'Medium' | 'High' | 'Ultra'

const TARGET_COUNT: Record<QualityPreset, number> = {
  Low: 10,
  Medium: 20,
  High: 34,
  Ultra: 48,
}

export interface TrafficSignalMesh {
  nsRed: T.Mesh
  nsAmber: T.Mesh
  nsGreen: T.Mesh
  ewRed: T.Mesh
  ewAmber: T.Mesh
  ewGreen: T.Mesh
}

export interface TrafficAudioSample {
  nearestCarDist: number
  nearestCarSpeed: number
  nearestMotoDist: number
  nearestMotoSpeed: number
  nearestBusDist: number
  nearestBusSpeed: number
  nearestAnyDist: number
  nearestAnySpeed: number
}

interface TurnArc {
  p0x: number
  p0z: number
  p1x: number
  p1z: number
  p2x: number
  p2z: number
  t: number
  length: number
  dir: -1 | 0 | 1 // -1 left, 1 right, 0 straight
}

interface ActiveVehicle {
  index: number
  kind: VehicleKind
  visual: VehicleVisual
  fromId: string
  toId: string
  routeQueue: string[]
  destId: string
  lane: 0 | 1
  currentLaneOffset: number
  x: number
  z: number
  yaw: number
  steerAngle: number
  speed: number
  maxSpeed: number
  halfW: number
  halfL: number
  wheelRadius: number
  accel: number
  brake: number
  braking: boolean
  turnDir: -1 | 0 | 1
  turning: TurnArc | null
  busStopTimer: number
  lastStopKey: string
  blockedTime: number
  honkCooldown: number
  laneChangeCooldown: number
  distSqToPlayer: number
}

const FLEET_MIX: VehicleKind[] = [
  'sedan',
  'rickshaw',
  'hatchback',
  'motorcycle',
  'suv',
  'scooter',
  'delivery',
  'taxi',
  'sedan',
  'bus',
  'van',
  'rickshaw',
  'hatchback',
  'motorcycle',
  'scooter',
  'sedan',
]

const NODE_KEYS = Object.keys(roadNodes)

function findShortestRoute(startId: string, endId: string, avoidPrevId?: string): string[] {
  if (startId === endId) return []
  const queue: string[] = [startId]
  const parent = new Map<string, string | null>([[startId, null]])
  while (queue.length > 0) {
    const curr = queue.shift()!
    if (curr === endId) break
    const neighbors = roadGraph[curr]
    for (const next of neighbors) {
      if (curr === startId && next === avoidPrevId && neighbors.length > 1) continue
      if (!parent.has(next)) {
        parent.set(next, curr)
        queue.push(next)
      }
    }
  }
  if (!parent.has(endId)) {
    const opts = roadGraph[startId].filter((n) => n !== avoidPrevId)
    return [opts.length ? opts[0] : roadGraph[startId][0]]
  }
  const path: string[] = []
  let cur: string | null = endId
  while (cur && cur !== startId) {
    path.push(cur)
    cur = parent.get(cur) ?? null
  }
  path.reverse()
  return path
}

export class TrafficSystem {
  private pool: ActiveVehicle[] = []
  private group = new T.Group()
  private clock = 0
  private preset: QualityPreset = 'High'
  private presetTarget = 34
  private activeTarget = 34
  private signalMeshes: TrafficSignalMesh[] = []

  // Spatial hash (16m grid cells, pre-allocated buckets to avoid GC churn)
  private grid = new Map<number, ActiveVehicle[]>()
  private usedBuckets: ActiveVehicle[][] = []

  // Real dynamic headlights pool (4 SpotLights assigned to closest active vehicles)
  private headlightSpots: Array<{ light: T.SpotLight; target: T.Object3D }> = []
  private spotCandidates: ActiveVehicle[] = []

  // Adaptive density monitor
  private frameCounter = 0
  private avgDt = 0.016
  private adaptCooldown = 0

  constructor(scene: T.Scene) {
    scene.add(this.group)

    for (let i = 0; i < 4; i++) {
      const light = new T.SpotLight(0xfff0cc, 0, 26, Math.PI / 5.2, 0.52, 1.7)
      const target = new T.Object3D()
      light.target = target
      scene.add(light, target)
      this.headlightSpots.push({ light, target })
    }

    // Pre-allocate full 48-vehicle pool once
    for (let i = 0; i < 48; i++) {
      const kind = FLEET_MIX[i % FLEET_MIX.length]
      const spec = VEHICLE_SPECS[kind]
      const visual = createVehicleMesh(kind, i, true)
      visual.group.visible = false
      this.group.add(visual.group)

      const fromId = NODE_KEYS[(i * 5) % NODE_KEYS.length]
      const neighbors = roadGraph[fromId]
      const toId = neighbors[i % neighbors.length]
      const destId = this.pickDestination(toId, fromId, i)
      const routeQueue = findShortestRoute(toId, destId, fromId)
      const lane: 0 | 1 = kind === 'bus' || kind === 'rickshaw' || kind === 'delivery' || kind === 'scooter' ? 1 : (i % 2) as 0 | 1

      const v: ActiveVehicle = {
        index: i,
        kind,
        visual,
        fromId,
        toId,
        routeQueue,
        destId,
        lane,
        currentLaneOffset: lane === 0 ? 1.95 : 4.05,
        x: roadNodes[fromId].x,
        z: roadNodes[fromId].z,
        yaw: 0,
        steerAngle: 0,
        speed: spec.maxSpeed * 0.65,
        maxSpeed: spec.maxSpeed * (0.92 + (i % 5) * 0.04),
        halfW: spec.halfW,
        halfL: spec.halfL,
        wheelRadius: spec.wheelRadius,
        accel: spec.accel,
        brake: spec.brake,
        braking: false,
        turnDir: 0,
        turning: null,
        busStopTimer: 0,
        lastStopKey: '',
        blockedTime: 0,
        honkCooldown: 2 + (i % 6),
        laneChangeCooldown: 3 + (i % 5),
        distSqToPlayer: 9999,
      }
      this.placeOnSegment(v, 0.18 + ((i * 0.29) % 0.65))
      this.pool.push(v)
    }
  }

  registerSignal(mesh: TrafficSignalMesh) {
    this.signalMeshes.push(mesh)
  }

  setQuality(preset: QualityPreset) {
    this.preset = preset
    this.presetTarget = TARGET_COUNT[preset]
    this.activeTarget = this.presetTarget
    this.applyVisibility()
  }

  private applyVisibility() {
    for (let i = 0; i < this.pool.length; i++) {
      const v = this.pool[i]
      const on = i < this.activeTarget
      v.visual.group.visible = on
      if (v.visual.beamCone) {
        v.visual.beamCone.visible = on && this.preset !== 'Low'
      }
    }
  }

  private pickDestination(currId: string, avoidId: string, seed: number): string {
    for (let attempt = 0; attempt < 6; attempt++) {
      const cand = NODE_KEYS[(seed * 7 + attempt * 5 + Math.floor(this.clock)) % NODE_KEYS.length]
      if (cand !== currId && cand !== avoidId) return cand
    }
    return NODE_KEYS[(NODE_KEYS.indexOf(currId) + 4) % NODE_KEYS.length]
  }

  // Indian left-hand lane offset (left of travel direction)
  private laneVector(fromId: string, toId: string, offset: number): [number, number] {
    const a = roadNodes[fromId]
    const b = roadNodes[toId]
    const dx = b.x - a.x
    const dz = b.z - a.z
    const len = Math.hypot(dx, dz) || 1
    const fx = dx / len
    const fz = dz / len
    return [fz * offset, -fx * offset]
  }

  private placeOnSegment(v: ActiveVehicle, t: number) {
    const a = roadNodes[v.fromId]
    const b = roadNodes[v.toId]
    const [ox, oz] = this.laneVector(v.fromId, v.toId, v.currentLaneOffset)
    v.x = a.x + (b.x - a.x) * t + ox
    v.z = a.z + (b.z - a.z) * t + oz
    v.yaw = Math.atan2(b.x - a.x, b.z - a.z)
    v.turning = null
    v.visual.group.position.set(v.x, 0, v.z)
    v.visual.group.rotation.y = v.yaw
  }

  // 30s synchronized intersection traffic cycle: 0..12 NS green, 12..15 NS yellow, 15..27 EW green, 27..30 EW yellow
  private getSignalPhase() {
    const t = this.clock % 30
    return {
      ns: t < 12 ? 'green' : t < 15 ? 'amber' : 'red',
      ew: t >= 15 && t < 27 ? 'green' : t >= 27 ? 'amber' : 'red',
    } as const
  }

  private cellKey(cx: number, cz: number): number {
    return ((cx + 512) << 10) | (cz + 512)
  }

  private rebuildSpatialHash() {
    for (let i = 0; i < this.usedBuckets.length; i++) {
      this.usedBuckets[i].length = 0
    }
    this.usedBuckets.length = 0

    for (let i = 0; i < this.activeTarget; i++) {
      const v = this.pool[i]
      const cx = Math.floor(v.x / 16)
      const cz = Math.floor(v.z / 16)
      const k = this.cellKey(cx, cz)
      let bucket = this.grid.get(k)
      if (!bucket) {
        bucket = []
        this.grid.set(k, bucket)
      }
      if (bucket.length === 0) this.usedBuckets.push(bucket)
      bucket.push(v)
    }
  }

  private computeTurnDir(fromId: string, toId: string, nextId: string): -1 | 0 | 1 {
    const a = roadNodes[fromId]
    const b = roadNodes[toId]
    const c = roadNodes[nextId]
    const v1x = b.x - a.x
    const v1z = b.z - a.z
    const v2x = c.x - b.x
    const v2z = c.z - b.z
    const l1 = Math.hypot(v1x, v1z) || 1
    const l2 = Math.hypot(v2x, v2z) || 1
    // Cross product y-component in XZ plane (+X right, +Z south): v1x*v2z - v1z*v2x
    // Positive = turning left in screen/heading coords? Let's check: North (0,-1) -> West (-1,0): 0*0 - (-1)*(-1) = -1 (Left)
    const cross = (v1x * v2z - v1z * v2x) / (l1 * l2)
    if (cross < -0.35) return -1
    if (cross > 0.35) return 1
    return 0
  }

  private isIntersectionOccupied(nodeId: string, self: ActiveVehicle): boolean {
    const n = roadNodes[nodeId]
    const cx = Math.floor(n.x / 16)
    const cz = Math.floor(n.z / 16)
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const bucket = this.grid.get(this.cellKey(cx + dx, cz + dz))
        if (!bucket) continue
        for (let i = 0; i < bucket.length; i++) {
          const o = bucket[i]
          if (o === self) continue
          if (Math.abs(o.x - n.x) < 7.2 && Math.abs(o.z - n.z) < 7.2) {
            // Only yield if the other vehicle has a roughly perpendicular heading or is stopped inside
            const dot = Math.abs(Math.sin(self.yaw) * Math.sin(o.yaw) + Math.cos(self.yaw) * Math.cos(o.yaw))
            if (dot < 0.55 || o.speed < 1.0) return true
          }
        }
      }
    }
    return false
  }

  reset() {
    this.clock = 0
    this.activeTarget = this.presetTarget
    this.applyVisibility()
    for (let i = 0; i < this.pool.length; i++) {
      const v = this.pool[i]
      v.busStopTimer = 0
      v.blockedTime = 0
      v.speed = v.maxSpeed * 0.65
      this.placeOnSegment(v, 0.18 + ((i * 0.29) % 0.65))
    }
  }

  update(
    dt: number,
    playerX: number,
    playerZ: number,
    onHonk?: (distance: number) => void
  ): TrafficAudioSample {
    this.clock += dt
    this.frameCounter++

    // Adaptive density monitoring (step down if frame times are consistently slow on weaker hardware)
    if (dt < 0.085) {
      this.avgDt = this.avgDt * 0.94 + dt * 0.06
      this.adaptCooldown = Math.max(0, this.adaptCooldown - dt)
      if (this.adaptCooldown <= 0) {
        if (this.avgDt > 0.045 && this.activeTarget > 8) {
          this.activeTarget = Math.max(8, this.activeTarget - 2)
          this.applyVisibility()
          this.adaptCooldown = 3.0
        } else if (this.avgDt < 0.025 && this.activeTarget < this.presetTarget) {
          this.activeTarget = Math.min(this.presetTarget, this.activeTarget + 1)
          this.applyVisibility()
          this.adaptCooldown = 4.0
        }
      }
    }

    const phase = this.getSignalPhase()
    this.updateSignalLights(phase)
    this.rebuildSpatialHash()

    const blinkOn = Math.floor(this.clock * 2.6) % 2 === 0
    let nearestCarDist = 999
    let nearestCarSpeed = 0
    let nearestMotoDist = 999
    let nearestMotoSpeed = 0
    let nearestBusDist = 999
    let nearestBusSpeed = 0
    let nearestAnyDist = 999
    let nearestAnySpeed = 0

    this.spotCandidates.length = 0

    for (let i = 0; i < this.activeTarget; i++) {
      const v = this.pool[i]
      const dxP = v.x - playerX
      const dzP = v.z - playerZ
      v.distSqToPlayer = dxP * dxP + dzP * dzP
      const distP = Math.sqrt(v.distSqToPlayer)

      if (distP < nearestAnyDist) {
        nearestAnyDist = distP
        nearestAnySpeed = v.speed
      }
      if (v.kind === 'bus' && distP < nearestBusDist) {
        nearestBusDist = distP
        nearestBusSpeed = v.speed
      } else if ((v.kind === 'motorcycle' || v.kind === 'scooter') && distP < nearestMotoDist) {
        nearestMotoDist = distP
        nearestMotoSpeed = v.speed
      } else if (distP < nearestCarDist) {
        nearestCarDist = distP
        nearestCarSpeed = v.speed
      }

      // Distance-based LOD: reduce simulation frequency for far background vehicles (>150m)
      if (v.distSqToPlayer > 22500 && (i + this.frameCounter) % 2 !== 0) {
        continue
      }

      // Recycle vehicle outside visible fog (> 195m) onto an outer road perimeter node (~115-160m away)
      if (v.distSqToPlayer > 38000) {
        this.respawnOutsideView(v, playerX, playerZ)
      }

      this.stepVehicle(v, dt, dt * (v.distSqToPlayer > 22500 ? 2 : 1), playerX, playerZ, phase, blinkOn, onHonk)

      if (v.distSqToPlayer < 3600 && this.preset !== 'Low') {
        this.spotCandidates.push(v)
      }
    }

    // Assign up to 4 real dynamic SpotLights to the nearest moving vehicles
    this.updateDynamicHeadlights()

    return {
      nearestCarDist,
      nearestCarSpeed,
      nearestMotoDist,
      nearestMotoSpeed,
      nearestBusDist,
      nearestBusSpeed,
      nearestAnyDist,
      nearestAnySpeed,
    }
  }

  private respawnOutsideView(v: ActiveVehicle, playerX: number, playerZ: number) {
    for (let k = 0; k < NODE_KEYS.length; k++) {
      const id = NODE_KEYS[(v.index + k + Math.floor(this.clock)) % NODE_KEYS.length]
      const n = roadNodes[id]
      const d = Math.hypot(n.x - playerX, n.z - playerZ)
      if (d > 105 && d < 175) {
        const nexts = roadGraph[id]
        v.fromId = id
        v.toId = nexts[v.index % nexts.length]
        v.destId = this.pickDestination(v.toId, v.fromId, v.index)
        v.routeQueue = findShortestRoute(v.toId, v.destId, v.fromId)
        this.placeOnSegment(v, 0.15)
        return
      }
    }
  }

  private ensureNextHop(v: ActiveVehicle) {
    if (v.routeQueue.length === 0) {
      v.destId = this.pickDestination(v.toId, v.fromId, v.index)
      v.routeQueue = findShortestRoute(v.toId, v.destId, v.fromId)
    }
    if (v.routeQueue.length === 0) {
      const opts = roadGraph[v.toId].filter((x) => x !== v.fromId)
      v.routeQueue = [opts.length ? opts[0] : roadGraph[v.toId][0]]
    }
  }

  private stepVehicle(
    v: ActiveVehicle,
    _rawDt: number,
    dt: number,
    playerX: number,
    playerZ: number,
    phase: { ns: 'green' | 'amber' | 'red'; ew: 'green' | 'amber' | 'red' },
    blinkOn: boolean,
    onHonk?: (distance: number) => void
  ) {
    v.honkCooldown = Math.max(0, v.honkCooldown - dt)
    v.laneChangeCooldown = Math.max(0, v.laneChangeCooldown - dt)

    this.ensureNextHop(v)
    const nextId = v.routeQueue[0]
    v.turnDir = this.computeTurnDir(v.fromId, v.toId, nextId)

    const a = roadNodes[v.fromId]
    const b = roadNodes[v.toId]
    const targetLaneOffset = v.lane === 0 ? 1.95 : 4.05
    v.currentLaneOffset += (targetLaneOffset - v.currentLaneOffset) * Math.min(1, dt * 3.8)

    // Bus stop check: buses stop at Shanti Nagar West Stop (-118, 0) and Lantern Lane North Stop (124, -142)
    if (v.busStopTimer > 0) {
      v.busStopTimer -= dt
      v.speed = Math.max(0, v.speed - v.brake * dt)
      v.braking = true
      this.applyVisuals(v, dt, 0, blinkOn, true)
      return
    }
    if (v.kind === 'bus' && v.speed > 0.5) {
      const atWestStop = v.fromId === 'mm' && v.toId === 'mw' && Math.abs(v.x - -118) < 2.4 && Math.abs(v.z) < 6.5
      const atNorthStop = (v.fromId === 'nl' || v.fromId === 'bl') && (v.toId === 'bl' || v.toId === 'nl') && Math.abs(v.x - 124) < 6.5 && Math.abs(v.z - -142) < 2.4
      const stopKey = atWestStop ? 'w' : atNorthStop ? 'n' : ''
      if (stopKey && v.lastStopKey !== stopKey) {
        v.lastStopKey = stopKey
        v.busStopTimer = 3.2
      } else if (!stopKey && Math.abs(v.x - -118) > 15 && Math.abs(v.z - -142) > 15) {
        v.lastStopKey = ''
      }
    }

    // Current heading basis
    let fx = Math.sin(v.yaw)
    let fz = Math.cos(v.yaw)

    if (!v.turning) {
      const [ox, oz] = this.laneVector(v.fromId, v.toId, v.currentLaneOffset)
      const segVecX = b.x - a.x
      const segVecZ = b.z - a.z
      const segLen = Math.hypot(segVecX, segVecZ) || 1
      const ux = segVecX / segLen
      const uz = segVecZ / segLen

      // Entry point to intersection curve is 8.5m before node b
      const entryX = b.x + ox - ux * 8.5
      const entryZ = b.z + oz - uz * 8.5
      const distToEntry = (entryX - v.x) * ux + (entryZ - v.z) * uz
      const distToNode = (b.x - v.x) * ux + (b.z - v.z) * uz

      let targetSpeed = v.maxSpeed
      let mustBrake = false

      // 1) Traffic signals at signaled nodes
      if (b.signal) {
        const ewMove = Math.abs(b.x - a.x) > Math.abs(b.z - a.z)
        const state = ewMove ? phase.ew : phase.ns
        if (state === 'red' && distToNode > 7.5 && distToNode < 24) {
          targetSpeed = 0
          mustBrake = true
        } else if (state === 'amber' && distToNode > 11.5 && distToNode < 24) {
          // Slow/stop on yellow when safely before stop line
          targetSpeed = 0
          mustBrake = true
        }
      }

      // 2) Yield if intersection is currently occupied by cross-traffic
      if (distToNode > 7.5 && distToNode < 13.5 && this.isIntersectionOccupied(v.toId, v)) {
        targetSpeed = 0
        mustBrake = true
      }

      // 3) Slow slightly before sharp 90-degree turns
      if (v.turnDir !== 0 && distToEntry < 14 && distToEntry > 0) {
        targetSpeed = Math.min(targetSpeed, 5.4)
      }

      // 4) Vehicle-to-vehicle detection via spatial hash (following distance & safe lane change)
      const cx = Math.floor(v.x / 16)
      const cz = Math.floor(v.z / 16)
      let blockedAhead = false
      for (let gx = -1; gx <= 1; gx++) {
        for (let gz = -1; gz <= 1; gz++) {
          const bucket = this.grid.get(this.cellKey(cx + gx, cz + gz))
          if (!bucket) continue
          for (let j = 0; j < bucket.length; j++) {
            const o = bucket[j]
            if (o === v) continue
            const odx = o.x - v.x
            const odz = o.z - v.z
            const fwd = odx * ux + odz * uz
            const side = Math.abs(odx * uz - odz * ux)
            const safeGap = v.halfL + o.halfL + 3.1
            if (fwd > 0 && fwd < safeGap + 7.5 && side < v.halfW + o.halfW + 0.55) {
              if (fwd < safeGap) {
                targetSpeed = 0
                mustBrake = true
                blockedAhead = true
              } else {
                const factor = (fwd - safeGap) / 7.5
                targetSpeed = Math.min(targetSpeed, o.speed + factor * 2.5)
                if (o.speed < v.speed - 0.8) mustBrake = true
                blockedAhead = o.speed < v.maxSpeed * 0.65
              }
            }
          }
        }
      }

      // Limited safe lane change for nimble vehicles when queued behind slower traffic
      if (
        blockedAhead &&
        v.laneChangeCooldown <= 0 &&
        distToNode > 24 &&
        v.kind !== 'bus' &&
        v.kind !== 'delivery' &&
        this.canChangeLane(v, ux, uz)
      ) {
        v.lane = v.lane === 0 ? 1 : 0
        v.laneChangeCooldown = 7.0
      }

      // 5) Player pedestrian detection
      const pdx = playerX - v.x
      const pdz = playerZ - v.z
      const pDist = Math.hypot(pdx, pdz)
      if (pDist < 15) {
        const pFwd = pdx * ux + pdz * uz
        const pSide = Math.abs(pdx * uz - pdz * ux)
        if (pFwd > -0.3 && pFwd < v.halfL + 8.5 && pSide < v.halfW + 1.15) {
          targetSpeed = pFwd < v.halfL + 4.2 ? 0 : Math.min(targetSpeed, 2.2)
          mustBrake = true
          v.blockedTime += dt
          if (v.blockedTime > 0.9 && v.honkCooldown <= 0) {
            v.honkCooldown = 4.2
            onHonk?.(pDist)
          }
        } else {
          v.blockedTime = Math.max(0, v.blockedTime - dt)
        }
      } else {
        v.blockedTime = 0
      }

      // Kinematic speed integration
      const rate = targetSpeed < v.speed ? v.brake : v.accel
      if (targetSpeed < v.speed) v.speed = Math.max(targetSpeed, v.speed - rate * dt)
      else v.speed = Math.min(targetSpeed, v.speed + rate * dt)
      v.braking = mustBrake || targetSpeed < v.speed - 0.5

      // Smoothly steer toward segment lane
      const desiredX = v.x + ux * 6.0 - (v.x - (a.x + ox + ux * Math.max(0, (v.x - a.x) * ux + (v.z - a.z) * uz))) * 0.35
      const desiredZ = v.z + uz * 6.0 - (v.z - (a.z + oz + uz * Math.max(0, (v.x - a.x) * ux + (v.z - a.z) * uz))) * 0.35
      const desiredYaw = Math.atan2(desiredX - v.x, desiredZ - v.z)
      let yawDiff = desiredYaw - v.yaw
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2
      v.yaw += yawDiff * Math.min(1, dt * 7.0)
      v.steerAngle = T.MathUtils.clamp(yawDiff * 1.4, -0.35, 0.35)

      v.x += Math.sin(v.yaw) * v.speed * dt
      v.z += Math.cos(v.yaw) * v.speed * dt

      // Transition into smooth Bezier intersection turn at entry point
      if (distToEntry <= 0.35) {
        const c = roadNodes[nextId]
        const nxVecX = c.x - b.x
        const nxVecZ = c.z - b.z
        const nxLen = Math.hypot(nxVecX, nxVecZ) || 1
        const nux = nxVecX / nxLen
        const nuz = nxVecZ / nxLen
        const [nox, noz] = this.laneVector(v.toId, nextId, v.currentLaneOffset)

        const p0x = v.x
        const p0z = v.z
        const p2x = b.x + nox + nux * 8.5
        const p2z = b.z + noz + nuz * 8.5
        // Bezier control point at intersection of incoming and outgoing lane lines
        const p1x = b.x + (ox + nox) * 0.5
        const p1z = b.z + (oz + noz) * 0.5
        const arcLen = Math.max(6.0, Math.hypot(p1x - p0x, p1z - p0z) + Math.hypot(p2x - p1x, p2z - p1z))
        v.turning = { p0x, p0z, p1x, p1z, p2x, p2z, t: 0, length: arcLen, dir: v.turnDir }
      }

      const showInd = v.turnDir !== 0 && distToEntry < 18
      this.applyVisuals(v, dt, showInd ? v.turnDir : 0, blinkOn, false)
    } else {
      // Quadratic Bezier intersection cornering!
      const arc = v.turning
      let targetSpeed = arc.dir === 0 ? v.maxSpeed : Math.min(v.maxSpeed, 6.0)
      let mustBrake = false

      // Check player or vehicle right ahead in turn arc
      const pdx = playerX - v.x
      const pdz = playerZ - v.z
      const pDist = Math.hypot(pdx, pdz)
      if (pDist < 10 && pdx * fx + pdz * fz > 0 && Math.abs(pdx * fz - pdz * fx) < v.halfW + 1.2) {
        targetSpeed = 0
        mustBrake = true
      }

      const cx = Math.floor(v.x / 16)
      const cz = Math.floor(v.z / 16)
      for (let gx = -1; gx <= 1; gx++) {
        for (let gz = -1; gz <= 1; gz++) {
          const bucket = this.grid.get(this.cellKey(cx + gx, cz + gz))
          if (!bucket) continue
          for (let j = 0; j < bucket.length; j++) {
            const o = bucket[j]
            if (o === v) continue
            const odx = o.x - v.x
            const odz = o.z - v.z
            const fwd = odx * fx + odz * fz
            const side = Math.abs(odx * fz - odz * fx)
            if (fwd > 0 && fwd < v.halfL + o.halfL + 3.2 && side < v.halfW + o.halfW + 0.5) {
              targetSpeed = 0
              mustBrake = true
            }
          }
        }
      }

      const rate = targetSpeed < v.speed ? v.brake : v.accel
      if (targetSpeed < v.speed) v.speed = Math.max(targetSpeed, v.speed - rate * dt)
      else v.speed = Math.min(targetSpeed, v.speed + rate * dt)
      v.braking = mustBrake

      arc.t += (v.speed * dt) / arc.length
      if (arc.t >= 1) {
        // Advance along planned route
        v.fromId = v.toId
        v.toId = v.routeQueue.shift()!
        v.turning = null
        this.ensureNextHop(v)
        this.applyVisuals(v, dt, 0, blinkOn, false)
        return
      }

      const u = 1 - arc.t
      const nx = u * u * arc.p0x + 2 * u * arc.t * arc.p1x + arc.t * arc.t * arc.p2x
      const nz = u * u * arc.p0z + 2 * u * arc.t * arc.p1z + arc.t * arc.t * arc.p2z
      // Analytic derivative for exact smooth heading & front-wheel steering angle
      const tx = 2 * u * (arc.p1x - arc.p0x) + 2 * arc.t * (arc.p2x - arc.p1x)
      const tz = 2 * u * (arc.p1z - arc.p0z) + 2 * arc.t * (arc.p2z - arc.p1z)
      const newYaw = Math.atan2(tx, tz)
      let yawDelta = newYaw - v.yaw
      while (yawDelta > Math.PI) yawDelta -= Math.PI * 2
      while (yawDelta < -Math.PI) yawDelta += Math.PI * 2
      v.steerAngle = T.MathUtils.clamp(arc.dir * 0.36 + yawDelta * 1.2, -0.42, 0.42)
      v.x = nx
      v.z = nz
      v.yaw = newYaw
      fx = Math.sin(v.yaw)
      fz = Math.cos(v.yaw)

      this.applyVisuals(v, dt, arc.dir, blinkOn, false)
    }
  }

  private canChangeLane(v: ActiveVehicle, ux: number, uz: number): boolean {
    const newLaneOffset = v.lane === 0 ? 4.05 : 1.95
    const deltaSide = newLaneOffset - v.currentLaneOffset
    const cx = Math.floor(v.x / 16)
    const cz = Math.floor(v.z / 16)
    for (let gx = -1; gx <= 1; gx++) {
      for (let gz = -1; gz <= 1; gz++) {
        const bucket = this.grid.get(this.cellKey(cx + gx, cz + gz))
        if (!bucket) continue
        for (let i = 0; i < bucket.length; i++) {
          const o = bucket[i]
          if (o === v) continue
          const odx = o.x - v.x
          const odz = o.z - v.z
          const fwd = odx * ux + odz * uz
          // Signed left-side coordinate: (uz, -ux)
          const side = odx * uz - odz * ux
          if (Math.abs(fwd) < v.halfL + o.halfL + 4.5 && Math.abs(side - deltaSide) < v.halfW + o.halfW + 0.6) {
            return false
          }
        }
      }
    }
    return true
  }

  private applyVisuals(v: ActiveVehicle, dt: number, indicator: -1 | 0 | 1, blinkOn: boolean, hazards: boolean) {
    v.visual.group.position.set(v.x, 0, v.z)
    v.visual.group.rotation.y = v.yaw

    const near = v.distSqToPlayer < 4900 // < 70m
    if (v.visual.beamCone) {
      v.visual.beamCone.visible = near && this.preset !== 'Low'
    }

    if (near) {
      const wheelSpin = (v.speed * dt) / Math.max(0.15, v.wheelRadius)
      for (let i = 0; i < v.visual.wheels.length; i++) {
        v.visual.wheels[i].rotation.x += wheelSpin
      }
      for (let i = 0; i < v.visual.steerPivots.length; i++) {
        v.visual.steerPivots[i].rotation.y = v.steerAngle
      }
      for (let i = 0; i < v.visual.leftIndicators.length; i++) {
        const m = v.visual.leftIndicators[i].material as T.MeshStandardMaterial
        m.emissiveIntensity = (hazards || indicator === -1) && blinkOn ? 3.5 : 0.1
      }
      for (let i = 0; i < v.visual.rightIndicators.length; i++) {
        const m = v.visual.rightIndicators[i].material as T.MeshStandardMaterial
        m.emissiveIntensity = (hazards || indicator === 1) && blinkOn ? 3.5 : 0.1
      }
    }

    for (let i = 0; i < v.visual.brakeLights.length; i++) {
      ;(v.visual.brakeLights[i].material as T.MeshStandardMaterial).emissiveIntensity = v.braking ? 3.6 : 0.45
    }
  }

  private updateDynamicHeadlights() {
    if (this.preset === 'Low' || this.spotCandidates.length === 0) {
      for (let i = 0; i < this.headlightSpots.length; i++) {
        this.headlightSpots[i].light.intensity = 0
      }
      return
    }
    this.spotCandidates.sort((a, b) => a.distSqToPlayer - b.distSqToPlayer)
    for (let i = 0; i < this.headlightSpots.length; i++) {
      const slot = this.headlightSpots[i]
      if (i >= this.spotCandidates.length) {
        slot.light.intensity = 0
        continue
      }
      const v = this.spotCandidates[i]
      const fx = Math.sin(v.yaw)
      const fz = Math.cos(v.yaw)
      slot.light.position.set(v.x + fx * v.halfL, 0.72, v.z + fz * v.halfL)
      slot.target.position.set(v.x + fx * (v.halfL + 13), 0.1, v.z + fz * (v.halfL + 13))
      slot.target.updateMatrixWorld()
      slot.light.intensity = v.kind === 'bus' ? 52 : 38
    }
  }

  private updateSignalLights(phase: { ns: 'green' | 'amber' | 'red'; ew: 'green' | 'amber' | 'red' }) {
    for (let i = 0; i < this.signalMeshes.length; i++) {
      const s = this.signalMeshes[i]
      ;(s.nsRed.material as T.MeshStandardMaterial).emissiveIntensity = phase.ns === 'red' ? 3.6 : 0.1
      ;(s.nsAmber.material as T.MeshStandardMaterial).emissiveIntensity = phase.ns === 'amber' ? 3.6 : 0.1
      ;(s.nsGreen.material as T.MeshStandardMaterial).emissiveIntensity = phase.ns === 'green' ? 3.6 : 0.1
      ;(s.ewRed.material as T.MeshStandardMaterial).emissiveIntensity = phase.ew === 'red' ? 3.6 : 0.1
      ;(s.ewAmber.material as T.MeshStandardMaterial).emissiveIntensity = phase.ew === 'amber' ? 3.6 : 0.1
      ;(s.ewGreen.material as T.MeshStandardMaterial).emissiveIntensity = phase.ew === 'green' ? 3.6 : 0.1
    }
  }

  isClearOfVehicles(x: number, z: number): boolean {
    const pr = 0.34
    const cx = Math.floor(x / 16)
    const cz = Math.floor(z / 16)
    for (let gx = -1; gx <= 1; gx++) {
      for (let gz = -1; gz <= 1; gz++) {
        const bucket = this.grid.get(this.cellKey(cx + gx, cz + gz))
        if (!bucket) continue
        for (let i = 0; i < bucket.length; i++) {
          const v = bucket[i]
          const dx = x - v.x
          const dz = z - v.z
          const c = Math.cos(-v.yaw)
          const s = Math.sin(-v.yaw)
          const lx = dx * c - dz * s
          const lz = dx * s + dz * c
          if (Math.abs(lx) < v.halfW + pr && Math.abs(lz) < v.halfL + pr) {
            return false
          }
        }
      }
    }
    return true
  }
}
