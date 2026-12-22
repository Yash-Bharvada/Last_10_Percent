import * as T from 'three'
import { shadowBlobTexture } from './surfaces'

export interface NpcInteraction {
  id: string
  name: string
  role: string
  x: number
  z: number
  voiceClip: string
  line: string
}

interface WalkingNpc {
  group: T.Group
  leftLeg: T.Mesh
  rightLeg: T.Mesh
  leftArm: T.Mesh
  rightArm: T.Mesh
  waypoints: Array<[number, number]>
  wpIdx: number
  speed: number
  phase: number
  info?: NpcInteraction
}

interface StaticNpc {
  group: T.Group
  phase: number
}

function buildPersonMesh(shirtHex: number, pantsHex: number, skinHex = 0x8d5b42, apronHex?: number) {
  const g = new T.Group()
  const shirt = new T.MeshStandardMaterial({ color: shirtHex, roughness: 0.85 })
  const pants = new T.MeshStandardMaterial({ color: pantsHex, roughness: 0.88 })
  const skin = new T.MeshStandardMaterial({ color: skinHex, roughness: 0.72 })
  const hair = new T.MeshStandardMaterial({ color: 0x1d1b18, roughness: 0.9 })

  const torso = new T.Mesh(new T.BoxGeometry(0.44, 0.62, 0.24), shirt)
  torso.position.y = 1.16
  torso.castShadow = true
  g.add(torso)

  if (apronHex !== undefined) {
    const apron = new T.Mesh(new T.BoxGeometry(0.36, 0.52, 0.04), new T.MeshStandardMaterial({ color: apronHex, roughness: 0.8 }))
    apron.position.set(0, 1.1, 0.13)
    g.add(apron)
  }

  const head = new T.Mesh(new T.SphereGeometry(0.14, 12, 10), skin)
  head.position.y = 1.62
  head.castShadow = true
  const cap = new T.Mesh(new T.SphereGeometry(0.145, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), hair)
  cap.position.y = 1.65
  g.add(head, cap)

  const legGeo = new T.BoxGeometry(0.16, 0.76, 0.18)
  const leftLeg = new T.Mesh(legGeo, pants)
  leftLeg.position.set(-0.11, 0.42, 0)
  leftLeg.castShadow = true
  const rightLeg = new T.Mesh(legGeo, pants)
  rightLeg.position.set(0.11, 0.42, 0)
  rightLeg.castShadow = true

  const armGeo = new T.BoxGeometry(0.12, 0.54, 0.14)
  const leftArm = new T.Mesh(armGeo, shirt)
  leftArm.position.set(-0.3, 1.15, 0)
  const rightArm = new T.Mesh(armGeo, shirt)
  rightArm.position.set(0.3, 1.15, 0)
  g.add(leftLeg, rightLeg, leftArm, rightArm)

  const shadow = new T.Mesh(
    new T.PlaneGeometry(0.8, 0.8),
    new T.MeshBasicMaterial({ map: shadowBlobTexture(), transparent: true, opacity: 0.6, depthWrite: false })
  )
  shadow.rotation.x = -Math.PI / 2
  shadow.position.y = 0.02
  g.add(shadow)

  return { group: g, leftLeg, rightLeg, leftArm, rightArm }
}

export class NpcSystem {
  private walkers: WalkingNpc[] = []
  private statics: StaticNpc[] = []
  readonly talkables: NpcInteraction[] = []

  constructor(scene: T.Scene) {
    // Static shopkeepers & transport worker (Anand is already built in landmarks, add Pharmacy, Kiosk, Bus conductor)
    const staticSpecs: Array<{
      x: number
      z: number
      rot: number
      shirt: number
      pants: number
      apron?: number
    }> = [
      // Anand Tea House vendor
      { x: 9.8, z: 48, rot: -Math.PI / 2, shirt: 0xc2aa88, pants: 0x2c3238, apron: 0x2c3533 },
      // Shanti Medicals pharmacist
      { x: -26, z: -10.0, rot: 0, shirt: 0xe2e8ec, pants: 0x27313d },
      // Jyoti Mobile kiosk attendant
      { x: 112, z: -10.0, rot: 0, shirt: 0x3b6e8c, pants: 0x1e252c },
      // Route 24 bus stop conductor
      { x: -114.6, z: -8.2, rot: Math.PI / 4, shirt: 0x7c6e4b, pants: 0x3a352a },
    ]
    for (let i = 0; i < staticSpecs.length; i++) {
      const s = staticSpecs[i]
      const rig = buildPersonMesh(s.shirt, s.pants, 0x8f5d42, s.apron)
      rig.group.position.set(s.x, 0, s.z)
      rig.group.rotation.y = s.rot
      scene.add(rig.group)
      this.statics.push({ group: rig.group, phase: i * 1.4 })
    }

    // Pedestrian walkers on sidewalks
    const paths: Array<{
      waypoints: Array<[number, number]>
      shirt: number
      pants: number
      speed: number
      info?: Omit<NpcInteraction, 'x' | 'z'>
    }> = [
      {
        waypoints: [[-8.2, 68], [-8.2, 14], [-8.2, 68]],
        shirt: 0x456078,
        pants: 0x20262c,
        speed: 1.25,
        info: {
          id: 'npc_ped_crossing',
          name: 'Evening Commuter',
          role: 'Local Resident',
          voiceClip: 'npc_pedestrian_1',
          line: 'Wait for the green walk signal at Market Crossing. Blue Gate Residences is north up Lantern Lane on the east side.',
        },
      },
      {
        waypoints: [[8.2, -40], [8.2, -12], [70, -8.2], [8.2, -12]],
        shirt: 0x7a4236,
        pants: 0x222226,
        speed: 1.15,
      },
      {
        waypoints: [[-35, -14], [-35, -96], [-35, -14]],
        shirt: 0x5c6b54,
        pants: 0x23292d,
        speed: 1.1,
      },
      {
        waypoints: [[117.5, -20], [117.5, -110], [117.5, -20]],
        shirt: 0x9b8259,
        pants: 0x2a2f35,
        speed: 1.2,
      },
      {
        waypoints: [[-45, 8.2], [-110, 8.2], [-45, 8.2]],
        shirt: 0x3b4d63,
        pants: 0x1b1e23,
        speed: 1.3,
      },
      {
        waypoints: [[20, -110], [112, -110], [20, -110]],
        shirt: 0x6c4c63,
        pants: 0x23262b,
        speed: 1.18,
      },
    ]

    for (let i = 0; i < paths.length; i++) {
      const p = paths[i]
      const rig = buildPersonMesh(p.shirt, p.pants, 0x89563d)
      rig.group.position.set(p.waypoints[0][0], 0, p.waypoints[0][1])
      scene.add(rig.group)
      const npcInfo = p.info ? { ...p.info, x: p.waypoints[0][0], z: p.waypoints[0][1] } : undefined
      if (npcInfo) this.talkables.push(npcInfo)
      this.walkers.push({
        ...rig,
        waypoints: p.waypoints,
        wpIdx: 1,
        speed: p.speed,
        phase: i * 1.7,
        info: npcInfo,
      })
    }
  }

  update(dt: number, playerX: number, playerZ: number) {
    for (const s of this.statics) {
      s.phase += dt * 1.6
      s.group.position.y = Math.sin(s.phase) * 0.012
    }

    for (const w of this.walkers) {
      const [tx, tz] = w.waypoints[w.wpIdx]
      const dx = tx - w.group.position.x
      const dz = tz - w.group.position.z
      const dist = Math.hypot(dx, dz)

      // Pause briefly if player is standing right in front of them
      const playerDist = Math.hypot(playerX - w.group.position.x, playerZ - w.group.position.z)
      const walking = playerDist > 2.2

      if (dist < 0.6) {
        w.wpIdx = (w.wpIdx + 1) % w.waypoints.length
      } else if (walking) {
        const vx = (dx / dist) * w.speed
        const vz = (dz / dist) * w.speed
        w.group.position.x += vx * dt
        w.group.position.z += vz * dt
        w.group.rotation.y = Math.atan2(vx, vz)
        w.phase += dt * w.speed * 5.2
        const swing = Math.sin(w.phase) * 0.42
        w.leftLeg.rotation.x = swing
        w.rightLeg.rotation.x = -swing
        w.leftArm.rotation.x = -swing * 0.7
        w.rightArm.rotation.x = swing * 0.7
      } else {
        // Face player gently when paused for interaction
        w.group.rotation.y = Math.atan2(playerX - w.group.position.x, playerZ - w.group.position.z)
        w.leftLeg.rotation.x *= 0.85
        w.rightLeg.rotation.x *= 0.85
      }

      if (w.info) {
        w.info.x = w.group.position.x
        w.info.z = w.group.position.z
      }
    }
  }
}
