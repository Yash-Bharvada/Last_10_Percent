import * as T from 'three'
import { printed } from './surfaces'

export interface LandmarkAnimator {
  update: (time: number) => void
}

export function addLandmarkDetails(scene: T.Scene): LandmarkAnimator {
  // Flashing amber beacons on the Closed Main Road barricade at (0, -48)
  const beaconMat = new T.MeshStandardMaterial({
    color: 0xff8c1a,
    emissive: 0xff7700,
    emissiveIntensity: 3.0,
    roughness: 0.25,
  })
  const beacons: T.Mesh[] = []
  for (const x of [-5.5, 0, 5.5]) {
    const post = new T.Mesh(new T.CylinderGeometry(0.05, 0.05, 1.35, 8), new T.MeshStandardMaterial({ color: 0x353b3e }))
    post.position.set(x, 0.68, -47.7)
    const lamp = new T.Mesh(new T.SphereGeometry(0.16, 10, 8), beaconMat)
    lamp.position.set(x, 1.42, -47.7)
    scene.add(post, lamp)
    beacons.push(lamp)
  }

  // Prominent glowing Blue Pharmacy Cross outside Shanti Medicals (-26, -10.5)
  const crossMat = new T.MeshStandardMaterial({
    color: 0x3da9ff,
    emissive: 0x1e88ff,
    emissiveIntensity: 2.6,
    roughness: 0.25,
  })
  const crossGroup = new T.Group()
  crossGroup.position.set(-22.2, 3.6, -9.6)
  const vBar = new T.Mesh(new T.BoxGeometry(0.32, 0.96, 0.14), crossMat)
  const hBar = new T.Mesh(new T.BoxGeometry(0.96, 0.32, 0.14), crossMat)
  crossGroup.add(vBar, hBar)
  scene.add(crossGroup)

  // Pharmacy Alley overhead festoon bulbs (so the shortcut looks inviting and navigable at night)
  const festoonMat = new T.MeshStandardMaterial({
    color: 0xffdf9e,
    emissive: 0xffc15e,
    emissiveIntensity: 2.4,
  })
  for (let z = -12; z >= -108; z -= 16) {
    const bulb = new T.Mesh(new T.SphereGeometry(0.11, 8, 6), festoonMat)
    bulb.position.set(-35, 4.35, z)
    scene.add(bulb)
  }

  // Lantern Lane North Bus Stop sign (destination of Route 24 bus)
  const northStop = new T.Group()
  northStop.position.set(116.5, 0, -142)
  const roof = new T.Mesh(new T.BoxGeometry(1.8, 0.14, 5.4), new T.MeshStandardMaterial({ color: 0x26544a, roughness: 0.6 }))
  roof.position.y = 2.55
  const back = new T.Mesh(new T.BoxGeometry(0.08, 1.8, 5.0), new T.MeshStandardMaterial({ color: 0x1d3439, roughness: 0.2, metalness: 0.5 }))
  back.position.set(-0.65, 1.25, 0)
  const sign = new T.Mesh(new T.PlaneGeometry(2.2, 0.6), printed('LANTERN LANE', 'ROUTE 24  •  STOP', '#24584e', '#f8e8bb', 0.35))
  sign.position.set(0.3, 2.25, 0)
  sign.rotation.y = Math.PI / 2
  northStop.add(roof, back, sign)
  scene.add(northStop)

  // Home Blue Gate glowing house plaque & warm lantern ring at (124, -184.5)
  const homeSign = new T.Mesh(
    new T.PlaneGeometry(2.8, 0.72),
    printed('SHARMA NIVAS', 'BLUE GATE RESIDENCES  •  42B', '#1d4668', '#ffe3a8', 0.42)
  )
  homeSign.position.set(124, 3.35, -184.2)
  scene.add(homeSign)

  return {
    update(time: number) {
      const pulse = Math.sin(time * 5.2) > 0 ? 3.6 : 0.35
      beaconMat.emissiveIntensity = pulse
    },
  }
}
