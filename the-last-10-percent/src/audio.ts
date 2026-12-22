import type { TrafficAudioSample } from './traffic'

const base = import.meta.env.BASE_URL + 'assets/audio/'

interface DynamicLayer {
  src: AudioBufferSourceNode
  gain: GainNode
}

export class StreetAudio {
  ctx?: AudioContext
  gain?: GainNode
  private buffers = new Map<string, AudioBuffer>()
  muted = false
  private loading = false
  private zones: { node: StereoPannerNode; gain: GainNode; x: number; z: number; volume: number }[] = []
  private carLayer?: DynamicLayer
  private motoLayer?: DynamicLayer
  private busLayer?: DynamicLayer
  private tireLayer?: DynamicLayer

  async start() {
    if (!this.ctx) {
      this.ctx = new AudioContext()
      this.gain = this.ctx.createGain()
      this.gain.connect(this.ctx.destination)
      this.mute(this.muted)
    }
    await this.ctx.resume()
    if (this.loading) return
    this.loading = true

    const files = [
      'rain',
      'traffic',
      'tea_ambience',
      'bus_engine',
      'footstep',
      'horn',
      'vibration',
      'notification',
      'dial_tone',
      'ringback',
      'shutdown',
      'car_engine',
      'moto_engine',
      'wet_tire',
    ]

    await Promise.all(
      files.map(async (name) => {
        try {
          const response = await fetch(base + name + '.wav')
          if (!response.ok) return
          const buf = await this.ctx!.decodeAudioData(await response.arrayBuffer())
          this.buffers.set(name, buf)
          const zone: Record<string, number[]> = {
            rain: [0, 0, 0.08],
            traffic: [0, 0, 0.065],
            tea_ambience: [8.2, 48, 0.14],
            bus_engine: [-118, -7.6, 0.08],
          }
          if (zone[name]) {
            const [x, z, volume] = zone[name]
            const ctx = this.ctx!
            const node = ctx.createStereoPanner()
            const gain = ctx.createGain()
            gain.gain.value = name === 'rain' ? 0.08 : 0
            node.connect(gain).connect(this.gain!)
            const src = ctx.createBufferSource()
            src.buffer = buf
            src.loop = true
            src.connect(node)
            src.start()
            this.zones.push({ x, z, volume, node, gain })
          }

          if (name === 'car_engine' || name === 'moto_engine' || name === 'bus_engine' || name === 'wet_tire') {
            const ctx = this.ctx!
            const gain = ctx.createGain()
            gain.gain.value = 0
            gain.connect(this.gain!)
            const src = ctx.createBufferSource()
            src.buffer = buf
            src.loop = true
            src.connect(gain)
            src.start()
            const layer = { src, gain }
            if (name === 'car_engine') this.carLayer = layer
            else if (name === 'moto_engine') this.motoLayer = layer
            else if (name === 'bus_engine') this.busLayer = layer
            else this.tireLayer = layer
          }
        } catch {
          /* Optional ambience can fail independently. */
        }
      })
    )
  }

  position(x: number, z: number, yaw: number, traffic?: TrafficAudioSample) {
    for (const s of this.zones) {
      if (s.x === 0 && s.z === 0) {
        s.gain.gain.value = s.volume
        continue
      }
      const dx = s.x - x
      const dz = s.z - z
      const d = Math.hypot(dx, dz)
      s.node.pan.value = (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / Math.max(1, d)
      s.gain.gain.value = s.volume / (1 + d * 0.08)
    }

    if (!traffic) return
    const updateLayer = (layer: DynamicLayer | undefined, dist: number, speed: number, baseVol: number, pitchBase: number, pitchRate: number) => {
      if (!layer) return
      const vol = dist > 55 ? 0 : (baseVol * (0.4 + Math.min(1, speed / 10) * 0.6)) / (1 + dist * 0.18)
      layer.gain.gain.value = Math.min(baseVol, vol)
      layer.src.playbackRate.value = pitchBase + Math.min(14, speed) * pitchRate
    }

    updateLayer(this.carLayer, traffic.nearestCarDist, traffic.nearestCarSpeed, 0.14, 0.82, 0.045)
    updateLayer(this.motoLayer, traffic.nearestMotoDist, traffic.nearestMotoSpeed, 0.12, 0.86, 0.052)
    updateLayer(this.busLayer, traffic.nearestBusDist, traffic.nearestBusSpeed, 0.16, 0.8, 0.032)
    const tireSpeed = traffic.nearestAnySpeed > 2.0 ? traffic.nearestAnySpeed : 0
    updateLayer(this.tireLayer, traffic.nearestAnyDist, tireSpeed, 0.11, 0.9, 0.03)
  }

  play(name: string, volume?: number) {
    const buffer = this.buffers.get(name)
    if (!buffer || !this.ctx || !this.gain) return
    const src = this.ctx.createBufferSource()
    const gain = this.ctx.createGain()
    src.buffer = buffer
    gain.gain.value = volume ?? (name === 'horn' ? 0.09 : name === 'shutdown' ? 0.35 : 0.25)
    src.connect(gain).connect(this.gain)
    src.onended = () => {
      src.disconnect()
      gain.disconnect()
    }
    src.start()
  }

  pause() {
    void this.ctx?.suspend()
  }

  resume() {
    void this.ctx?.resume()
  }

  mute(on: boolean) {
    this.muted = on
    if (this.gain) this.gain.gain.value = on ? 0 : 1
  }
}
