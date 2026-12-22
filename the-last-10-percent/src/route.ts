export type LocationId = 'tea' | 'pharmacy' | 'barrier' | 'bus' | 'kiosk' | 'home'

export interface Interaction {
  id: LocationId
  name: string
  x: number
  z: number
  note: string
}

export const SPAWN = { x: -2.5, z: 86, yaw: -0.18 }
export const BUS_DROP = { x: 117, z: -142, yaw: 0 }

export const anchors: Interaction[] = [
  { id: 'tea', name: 'Anand Tea House', x: 8.2, z: 48, note: 'Follow MG Road north to Market Crossing. Turn right for East Bazaar and Lantern Lane.' },
  { id: 'pharmacy', name: 'Shanti Medicals (Blue Sign)', x: -26, z: -7.8, note: 'Take Pharmacy Alley right beside the blue sign, or continue west to Route 24 bus stop.' },
  { id: 'barrier', name: 'Closed Main Road (Metro Work)', x: 0, z: -45, note: 'MG Road north is dug up and closed. Detour east via Lantern Lane or north via Pharmacy Alley.' },
  { id: 'bus', name: 'Shanti Nagar Bus Stop', x: -118, z: -7.6, note: 'Route 24 · Direct to Lantern Lane North stop near Blue Gate.' },
  { id: 'kiosk', name: 'Jyoti Mobile & Charging', x: 112, z: -7.8, note: 'Charging counter. Turn left onto Lantern Lane and walk north to Blue Gate.' },
  { id: 'home', name: 'Blue Gate Residences', x: 124, z: -182, note: 'Warm porch lights and the blue iron gate. You made it home.' },
]

export type Rect = [number, number, number, number] // [minX, maxX, minZ, maxZ]

// Interconnected ~340 x 360 m playable urban district embedded inside an 800 x 800 m city.
export const streets: Rect[] = [
  // MG Road (Main Arterial N-S, broken by metro excavation between z=-68 and z=-48)
  [-9.5, 9.5, -48, 152],
  [-9.5, 9.5, -200, -68],
  // Market Avenue (Central Commercial E-W)
  [-166, 166, -9.5, 9.5],
  // South Ring Road (E-W)
  [-166, 166, 134, 152],
  // West Avenue (N-S)
  [-166, -148, -200, 152],
  // Pharmacy Alley (Narrow Shortcut N-S beside Shanti Medicals)
  [-39.5, -30.5, -124, 9.5],
  // Mid-East Alley (Narrow Connector N-S)
  [55.5, 64.5, -124, 9.5],
  // Lantern Lane (Residential N-S leading to Blue Gate)
  [115.5, 132.5, -200, 152],
  // East Avenue (Outer Commercial/Residential N-S)
  [148, 166, -200, 152],
  // North Ring Road (E-W bypass north of road closure)
  [-166, 166, -124, -108],
  // Blue Gate Crescent / North Avenue (E-W)
  [-166, 166, -200, -182],
  // East Market Parking Plaza & Park Courtyard
  [72, 108, -34, -8],
  // Residential Courtyard off Lantern Lane
  [92, 117, -156, -142],
]

// Parked vehicles, barricades, bus shelters, tea seating, and street poles.
export const parkedVehicles: Array<{
  kind: 'sedan' | 'hatchback' | 'suv' | 'taxi' | 'delivery' | 'van' | 'rickshaw' | 'scooter' | 'motorcycle'
  x: number
  z: number
  rot: number
}> = [
  { kind: 'rickshaw', x: 5.5, z: 66, rot: -0.08 },
  { kind: 'scooter', x: -6.2, z: 54, rot: 0.12 },
  { kind: 'sedan', x: -5.4, z: 26, rot: 0.04 },
  { kind: 'rickshaw', x: -5.5, z: -26, rot: -0.1 },
  { kind: 'hatchback', x: 24, z: 6.2, rot: Math.PI / 2 },
  { kind: 'motorcycle', x: 46, z: -6.0, rot: -Math.PI / 2 },
  { kind: 'rickshaw', x: 82, z: -15, rot: 0.2 },
  { kind: 'suv', x: 90, z: -16, rot: 0.02 },
  { kind: 'delivery', x: 98, z: -16, rot: -0.03 },
  { kind: 'scooter', x: -37.2, z: -38, rot: 0.08 },
  { kind: 'motorcycle', x: -32.8, z: -76, rot: -0.12 },
  { kind: 'sedan', x: 129.2, z: -32, rot: 0.02 },
  { kind: 'rickshaw', x: 118.8, z: -64, rot: -0.05 },
  { kind: 'suv', x: 129.2, z: -96, rot: 0.04 },
  { kind: 'scooter', x: 118.8, z: -158, rot: 0.1 },
  { kind: 'taxi', x: -58, z: 6.2, rot: Math.PI / 2 },
  { kind: 'rickshaw', x: -102, z: 6.0, rot: -Math.PI / 2 },
  { kind: 'van', x: 42, z: -120.8, rot: Math.PI / 2 },
]

export const obstacles: Rect[] = [
  // Metro construction excavation zone (blocks MG Road north of z=-48)
  [-9.5, 9.5, -68, -48],
  // West bus shelter
  [-122, -114, -9.5, -7.8],
  // North Lantern Lane bus shelter
  [115.6, 117.4, -146, -138],
  // Anand Tea House counter / chairs
  [7.8, 9.5, 44.5, 51.5],
  // Home Blue Gate facade limit (stop right at gate)
  [116, 132, -187, -184],
]

// Add collision boxes for parked vehicles
for (const v of parkedVehicles) {
  const hw =
    v.kind === 'scooter' || v.kind === 'motorcycle'
      ? 0.45
      : v.kind === 'rickshaw'
        ? 0.95
        : v.kind === 'delivery' || v.kind === 'suv'
          ? 1.1
          : 1.02
  const hd =
    v.kind === 'scooter' || v.kind === 'motorcycle'
      ? 1.05
      : v.kind === 'rickshaw'
        ? 1.45
        : v.kind === 'delivery'
          ? 2.55
          : 2.15
  const swap = Math.abs(Math.sin(v.rot)) > 0.7
  const rx = swap ? hd : hw
  const rz = swap ? hw : hd
  obstacles.push([v.x - rx, v.x + rx, v.z - rz, v.z + rz])
}

// Streetlight pole collision boxes along MG Road, Market Ave, and Lantern Lane
export const lampPoles: Array<{ x: number; z: number; side: number; rotY?: number }> = []
for (const z of [-170, -135, -90, -32, 26, 62, 102, 130]) {
  lampPoles.push({ x: -7.2, z, side: -1 })
  lampPoles.push({ x: 7.2, z: z + 10, side: 1 })
}
for (const x of [-140, -100, -64, -22, 24, 68, 104, 142]) {
  lampPoles.push({ x, z: -7.3, side: -1, rotY: Math.PI / 2 })
  lampPoles.push({ x: x + 10, z: 7.3, side: 1, rotY: Math.PI / 2 })
}
for (const z of [-175, -148, -92, -62, -30, 32, 72, 112]) {
  lampPoles.push({ x: 117.6, z, side: -1 })
  lampPoles.push({ x: 130.4, z: z + 12, side: 1 })
}
for (const p of lampPoles) {
  obstacles.push([p.x - 0.16, p.x + 0.16, p.z - 0.16, p.z + 0.16])
}

export function clear(x: number, z: number): boolean {
  const r = 0.34
  return (
    [[-r, -r], [r, -r], [-r, r], [r, r]].every(([dx, dz]) =>
      streets.some(([a, b, c, d]) => x + dx >= a && x + dx <= b && z + dz >= c && z + dz <= d)
    ) && !obstacles.some(([a, b, c, d]) => x + r > a && x - r < b && z + r > c && z - r < d)
  )
}

// Road network for waypoint-based left-hand Indian traffic
export interface RoadNode {
  id: string
  x: number
  z: number
  signal?: 'main' | 'east' | 'west' | 'north_east'
}

export const roadNodes: Record<string, RoadNode> = {
  // South Ring
  sw: { id: 'sw', x: -157, z: 143 },
  sm: { id: 'sm', x: 0, z: 143 },
  sl: { id: 'sl', x: 124, z: 143 },
  se: { id: 'se', x: 157, z: 143 },
  // Market Avenue (z=0)
  mw: { id: 'mw', x: -157, z: 0, signal: 'west' },
  mm: { id: 'mm', x: 0, z: 0, signal: 'main' },
  ml: { id: 'ml', x: 124, z: 0, signal: 'east' },
  me: { id: 'me', x: 157, z: 0 },
  // North Ring (z=-116)
  nw: { id: 'nw', x: -157, z: -116 },
  nm: { id: 'nm', x: 0, z: -116 },
  nl: { id: 'nl', x: 124, z: -116, signal: 'north_east' },
  ne: { id: 'ne', x: 157, z: -116 },
  // North Ave / Blue Gate Crescent (z=-191)
  bw: { id: 'bw', x: -157, z: -191 },
  bm: { id: 'bm', x: 0, z: -191 },
  bl: { id: 'bl', x: 124, z: -191 },
  be: { id: 'be', x: 157, z: -191 },
}

// Directed two-way connections (excluding MG Road between mm and nm because of the metro barricade!)
export const roadGraph: Record<string, string[]> = {
  sw: ['sm', 'mw'],
  sm: ['sw', 'sl', 'mm'],
  sl: ['sm', 'se', 'ml'],
  se: ['sl', 'me'],
  mw: ['sw', 'mm', 'nw'],
  mm: ['sm', 'mw', 'ml'], // MG road north of mm is closed!
  ml: ['sl', 'mm', 'me', 'nl'],
  me: ['se', 'ml', 'ne'],
  nw: ['mw', 'nm', 'bw'],
  nm: ['nw', 'nl', 'bm'], // MG road south of nm is closed!
  nl: ['ml', 'nm', 'ne', 'bl'],
  ne: ['me', 'nl', 'be'],
  bw: ['nw', 'bm'],
  bm: ['bw', 'nm', 'bl'],
  bl: ['bm', 'nl', 'be'],
  be: ['bl', 'ne'],
}
