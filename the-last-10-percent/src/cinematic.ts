import * as T from 'three'
import { SPAWN } from './route'
import type { PhysicalPhone } from './phone3d'
import type { VoiceEngine } from './voice'

const DURATION = 23.5

export class OpeningCinematic {
  private elapsed = 0
  private active = false
  private cuesTriggered = new Set<number>()
  private overlay: HTMLElement | null
  private fadeEl: HTMLElement | null
  private objectiveEl: HTMLElement | null
  private skipBtn: HTMLButtonElement | null
  private canvasEl: HTMLElement | null
  private onComplete: () => void = () => {}

  constructor(
    private camera: T.PerspectiveCamera,
    private phone: PhysicalPhone,
    private voice: VoiceEngine
  ) {
    this.overlay = document.getElementById('cinematic-ui')
    this.fadeEl = document.getElementById('cinematic-fade')
    this.objectiveEl = document.getElementById('cinematic-objective')
    this.skipBtn = document.getElementById('skip-cinematic') as HTMLButtonElement | null
    this.canvasEl = document.getElementById('street')

    if (this.skipBtn) {
      this.skipBtn.onclick = () => this.skip()
    }
  }

  get isActive() {
    return this.active
  }

  start(onComplete: () => void, reducedMotion: boolean) {
    this.onComplete = onComplete
    this.elapsed = 0
    this.active = true
    this.cuesTriggered.clear()
    this.phone.reset()
    this.camera.position.set(SPAWN.x, 1.65, SPAWN.z)
    if (this.overlay) this.overlay.hidden = false
    if (this.objectiveEl) this.objectiveEl.classList.remove('visible')
    if (this.fadeEl) {
      this.fadeEl.style.opacity = '1'
    }
    if (this.canvasEl) {
      this.canvasEl.style.filter = reducedMotion ? 'none' : 'blur(6px)'
    }
  }

  skip() {
    if (!this.active) return
    this.finish()
  }

  private finish() {
    this.active = false
    this.voice.stopCurrent()
    this.voice.hideSubtitle()
    this.phone.reset()
    if (this.overlay) this.overlay.hidden = true
    if (this.fadeEl) this.fadeEl.style.opacity = '0'
    if (this.canvasEl) this.canvasEl.style.filter = 'none'
    this.camera.position.set(SPAWN.x, 1.65, SPAWN.z)
    this.camera.rotation.set(0.04, SPAWN.yaw, 0, 'YXZ')
    this.onComplete()
  }

  update(dt: number, reducedMotion: boolean) {
    if (!this.active) return
    this.elapsed += dt
    const t = this.elapsed

    // 0-5s: Fade in from black + disorientation blur clearing
    if (this.fadeEl) {
      const fadeOpacity = t < 0.6 ? 1 : Math.max(0, 1 - (t - 0.6) / 2.2)
      this.fadeEl.style.opacity = String(fadeOpacity)
    }
    if (this.canvasEl) {
      if (reducedMotion || t >= 4.4) {
        this.canvasEl.style.filter = 'none'
      } else {
        const blurPx = Math.max(0, 6 * (1 - t / 4.2))
        this.canvasEl.style.filter = `blur(${blurPx.toFixed(2)}px)`
      }
    }

    // Camera look choreography
    let yaw = SPAWN.yaw
    let pitch = 0.04
    let roll = 0

    if (!reducedMotion) {
      if (t < 5) {
        // Disoriented look left-right around unfamiliar street
        const p = t / 5
        yaw = SPAWN.yaw + Math.sin(p * Math.PI * 1.5) * 0.65
        pitch = 0.03 + Math.sin(p * Math.PI * 2) * 0.05
        roll = Math.sin(p * Math.PI * 2) * 0.018
      } else if (t < 10) {
        // Look up toward apartments, glowing tea shop and MG Road
        const p = (t - 5) / 5
        yaw = T.MathUtils.lerp(SPAWN.yaw - 0.55, -0.32, p)
        pitch = T.MathUtils.lerp(0.05, 0.17, Math.sin(p * Math.PI))
      } else if (t < 17) {
        // Look down slightly toward physical 3D phone
        const p = (t - 10) / 7
        yaw = T.MathUtils.lerp(-0.32, SPAWN.yaw, Math.min(1, p * 2))
        pitch = T.MathUtils.lerp(0.05, -0.05, Math.sin(p * Math.PI))
      } else {
        // Raise gaze north down MG Road toward city lights
        const p = Math.min(1, (t - 17) / 6)
        yaw = T.MathUtils.lerp(SPAWN.yaw, SPAWN.yaw, p)
        pitch = T.MathUtils.lerp(-0.04, 0.04, p)
      }
    }
    this.camera.rotation.set(pitch, yaw, roll, 'YXZ')

    // Physical smartphone raise (10s - 17s)
    this.phone.setTargetRaised(t >= 10.0 && t < 17.0)

    // Synchronized voiced hero lines
    if (t >= 0.6 && !this.cuesTriggered.has(1)) {
      this.cuesTriggered.add(1)
      void this.voice.playLine('hero_intro_1', 'You', "Wait... where am I? I don't recognize this place.", { priority: 10 })
    }
    if (t >= 5.4 && !this.cuesTriggered.has(2)) {
      this.cuesTriggered.add(2)
      void this.voice.playLine('hero_intro_2', 'You', "Great. It's already this late. How am I supposed to get home?", { priority: 10 })
    }
    if (t >= 10.6 && !this.cuesTriggered.has(3)) {
      this.cuesTriggered.add(3)
      void this.voice.playLine('hero_intro_3', 'You', "Seriously? Ten percent? And I've only got fifty rupees.", { priority: 10 })
    }
    if (t >= 17.2 && !this.cuesTriggered.has(4)) {
      this.cuesTriggered.add(4)
      void this.voice.playLine('hero_intro_4', 'You', 'Okay. I need to find my way home before this thing dies. Think. There has to be a way.', { priority: 10 })
    }
    if (t >= 20.6 && !this.cuesTriggered.has(5)) {
      this.cuesTriggered.add(5)
      if (this.objectiveEl) this.objectiveEl.classList.add('visible')
    }

    if (t >= DURATION) {
      this.finish()
    }
  }
}
