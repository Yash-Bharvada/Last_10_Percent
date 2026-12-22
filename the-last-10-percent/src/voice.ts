import type { StreetAudio } from './audio'
import type { ContactId } from './game'

const dialogueBase = import.meta.env.BASE_URL + 'assets/audio/dialogue/'

export interface CallTurn {
  speaker: string
  clip: string
  text: string
  remote: boolean
}

export const CALL_SCRIPTS: Record<'rahul' | 'rahul_alt' | 'mom' | 'dad', CallTurn[]> = {
  rahul: [
    { speaker: 'You', clip: 'call_rahul_1_hero', text: "Hey, Rahul. I'm kind of lost. Can you help me?", remote: false },
    { speaker: 'Rahul', clip: 'call_rahul_2_rahul', text: 'What? Where are you right now?', remote: true },
    { speaker: 'You', clip: 'call_rahul_3_hero', text: "I don't know. There's a tea stall and a big intersection nearby.", remote: false },
    { speaker: 'Rahul', clip: 'call_rahul_4_rahul', text: 'Okay, look for a blue pharmacy sign. Take the road next to it. There should be a bus stop.', remote: true },
    { speaker: 'You', clip: 'call_rahul_5_hero', text: "Got it. My battery is almost dead. I'll call you if I need help.", remote: false },
    { speaker: 'Rahul', clip: 'call_rahul_6_rahul', text: 'Save your battery, man. Take care.', remote: true },
  ],
  rahul_alt: [
    { speaker: 'You', clip: 'call_rahul_alt_hero', text: "Rahul, the main road north is completely barricaded. What's the detour?", remote: false },
    { speaker: 'Rahul', clip: 'call_rahul_alt_rahul', text: 'Metro work again. Head east at Market Crossing to Jyoti Mobile, then go straight north up Lantern Lane to Blue Gate. Or cut through the alley beside the blue pharmacy.', remote: true },
  ],
  mom: [
    { speaker: 'You', clip: 'call_mom_1_hero', text: "Hi Ma, I'm still out in Shanti Nagar. My phone is down to its last few percent.", remote: false },
    { speaker: 'Mom', clip: 'call_mom_2_mom', text: "Beta, it's past ten thirty! Are you near the main Market Crossing?", remote: true },
    { speaker: 'You', clip: 'call_mom_3_hero', text: 'Yeah, near Market Avenue. Trying to figure out the fastest way back.', remote: false },
    { speaker: 'Mom', clip: 'call_mom_4_mom', text: "Don't waste your battery on the screen. Ask Anand at the tea stall, or catch Route 24 bus from West Market. The porch light at Blue Gate is on.", remote: true },
    { speaker: 'You', clip: 'call_mom_5_hero', text: "Okay Ma, don't worry. I'll be home soon.", remote: false },
  ],
  dad: [
    { speaker: 'You', clip: 'call_dad_1_hero', text: 'Hey Dad, the main MG Road north is blocked off for repairs.', remote: false },
    { speaker: 'Dad', clip: 'call_dad_2_dad', text: 'That excavation has been there all week. Turn east at Market Crossing toward Jyoti Mobile, then turn left up Lantern Lane straight to our blue gate.', remote: true },
    { speaker: 'You', clip: 'call_dad_3_hero', text: 'East Bazaar, then north on Lantern Lane. Got it, thanks Dad.', remote: false },
    { speaker: 'Dad', clip: 'call_dad_4_dad', text: 'Watch the traffic at the crossing and follow the lit signboards. See you soon.', remote: true },
  ],
}

export const HERO_LINES: Record<string, { clip: string; text: string }> = {
  tea: { clip: 'hero_loc_tea', text: 'Anand Tea House. Maybe the shopkeeper knows the way back.' },
  pharmacy: { clip: 'hero_loc_pharmacy', text: 'Shanti Medicals. That blue pharmacy sign. I can use this as a landmark.' },
  lowBattery: { clip: 'hero_low_battery', text: 'Five percent battery left. I really need to conserve power.' },
  openMap: { clip: 'hero_open_map', text: "Checking the map quickly. Let's see where I am." },
  directions: { clip: 'hero_directions', text: 'Got it. Follow the landmarks and street signs.' },
  kiosk: { clip: 'hero_kiosk', text: 'Jyoti Mobile charging point. Twenty rupees could buy me a boost.' },
  barrier: { clip: 'hero_barrier', text: 'The main road is completely closed for metro work. I need another route.' },
  missedBus: { clip: 'hero_missed_bus', text: "Not enough cash for the bus ticket. I'll have to make it on foot." },
  batteryDead: { clip: 'hero_battery_dead', text: 'The phone just shut down. Alright, stay calm. Follow the street signs and ask around.' },
  home: { clip: 'hero_home', text: 'The blue gate and warm porch light. Finally, I made it home.' },
  alley: { clip: 'hero_alley', text: 'This narrow alley cuts north behind the market. Worth a try.' },
}

export class VoiceEngine {
  private cache = new Map<string, AudioBuffer>()
  private activeSource: AudioBufferSourceNode | null = null
  private subtitleEl: HTMLElement | null
  private subtitleRemaining = 0
  private cooldowns = new Map<string, number>()
  private triggeredOnce = new Set<string>()
  private currentPriority = 0
  private callToken = 0

  constructor(private audio: StreetAudio) {
    this.subtitleEl = document.getElementById('subtitle')
  }

  reset() {
    this.stopCurrent()
    this.callToken++
    this.cooldowns.clear()
    this.triggeredOnce.clear()
    this.hideSubtitle()
  }

  update(dt: number) {
    if (this.subtitleRemaining > 0) {
      this.subtitleRemaining -= dt
      if (this.subtitleRemaining <= 0) {
        this.hideSubtitle()
      }
    }
  }

  stopCurrent() {
    if (this.activeSource) {
      try {
        this.activeSource.stop()
      } catch {
        /* already stopped */
      }
      this.activeSource = null
    }
    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel()
      } catch {
        /* ignore */
      }
    }
    this.currentPriority = 0
  }

  showSubtitle(speaker: string, text: string, durationMs = 4500) {
    if (!this.subtitleEl) return
    this.subtitleEl.innerHTML = `<strong>${speaker}:</strong> ${text}`
    this.subtitleEl.hidden = false
    this.subtitleRemaining = durationMs / 1000
  }

  hideSubtitle() {
    this.subtitleRemaining = 0
    if (!this.subtitleEl) return
    this.subtitleEl.hidden = true
    this.subtitleEl.textContent = ''
  }

  private async loadClip(clip: string): Promise<AudioBuffer | null> {
    if (this.cache.has(clip)) return this.cache.get(clip)!
    if (!this.audio.ctx) return null
    try {
      const res = await fetch(dialogueBase + clip + '.mp3')
      if (!res.ok) return null
      const buf = await this.audio.ctx.decodeAudioData(await res.arrayBuffer())
      this.cache.set(clip, buf)
      return buf
    } catch {
      return null
    }
  }

  private speakFallback(text: string, remote: boolean): Promise<void> {
    return new Promise((resolve) => {
      const words = text.split(/\s+/).length
      const approxMs = Math.max(1800, words * 330)
      if (!this.audio.muted && 'speechSynthesis' in window) {
        try {
          const u = new SpeechSynthesisUtterance(text)
          u.lang = 'en-IN'
          u.rate = remote ? 1.02 : 1.0
          u.pitch = remote ? 1.08 : 0.96
          u.onend = () => resolve()
          u.onerror = () => setTimeout(resolve, approxMs)
          window.speechSynthesis.speak(u)
          return
        } catch {
          /* fallback to timed subtitle */
        }
      }
      setTimeout(resolve, approxMs)
    })
  }

  async playLine(
    clip: string,
    speaker: string,
    text: string,
    opts: { remote?: boolean; priority?: number; durationHintMs?: number } = {}
  ): Promise<void> {
    const priority = opts.priority ?? 1
    if (this.activeSource && priority < this.currentPriority) return
    this.stopCurrent()
    this.currentPriority = priority

    const estMs = opts.durationHintMs ?? Math.max(3200, text.length * 68)
    this.showSubtitle(speaker, text, estMs)

    await this.audio.start().catch(() => {})
    const buf = await this.loadClip(clip)
    const durationMs = buf ? Math.round(buf.duration * 1000) + 400 : estMs
    this.showSubtitle(speaker, text, durationMs)

    if (buf && this.audio.ctx && this.audio.gain) {
      await new Promise<void>((resolve) => {
        const ctx = this.audio.ctx!
        const src = ctx.createBufferSource()
        src.buffer = buf

        let tail: AudioNode = src
        if (opts.remote) {
          // Telephone bandpass audio filtering (340 Hz – 3100 Hz) for remote voices
          const hp = ctx.createBiquadFilter()
          hp.type = 'highpass'
          hp.frequency.value = 340
          const lp = ctx.createBiquadFilter()
          lp.type = 'lowpass'
          lp.frequency.value = 3100
          const gain = ctx.createGain()
          gain.gain.value = 1.18
          src.connect(hp).connect(lp).connect(gain)
          tail = gain
        } else {
          const gain = ctx.createGain()
          gain.gain.value = 0.95
          src.connect(gain)
          tail = gain
        }

        tail.connect(this.audio.gain!)
        this.activeSource = src
        src.onended = () => {
          if (this.activeSource === src) {
            this.activeSource = null
            this.currentPriority = 0
          }
          resolve()
        }
        src.start()
      })
    } else {
      await this.speakFallback(text, !!opts.remote)
      this.currentPriority = 0
    }
  }

  triggerHeroEvent(
    eventId: string,
    lineKey: keyof typeof HERO_LINES,
    opts: { once?: boolean; cooldownMs?: number; priority?: number } = {}
  ) {
    if (opts.once && this.triggeredOnce.has(eventId)) return
    const now = performance.now()
    const until = this.cooldowns.get(eventId) ?? 0
    if (now < until) return
    if (opts.once) this.triggeredOnce.add(eventId)
    this.cooldowns.set(eventId, now + (opts.cooldownMs ?? 25000))
    const item = HERO_LINES[lineKey]
    if (!item) return
    void this.playLine(item.clip, 'You', item.text, { priority: opts.priority ?? 2 })
  }

  async runPhoneCall(
    contact: ContactId,
    sawBarrier: boolean,
    onPhase: (phase: 'dialing' | 'ringing' | 'connected', lineText?: string, speaker?: string) => void,
    isCancelled: () => boolean
  ) {
    const token = ++this.callToken
    this.stopCurrent()
    await this.audio.start().catch(() => {})

    const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

    // 1) Dialing DTMF clicks
    onPhase('dialing')
    this.audio.play('dial_tone', 0.25)
    await sleep(360)
    if (isCancelled() || token !== this.callToken) return
    this.audio.play('dial_tone', 0.22)
    await sleep(500)
    if (isCancelled() || token !== this.callToken) return

    // 2) Ringback tone + realistic connection delay
    onPhase('ringing')
    this.audio.play('ringback', 0.24)
    await sleep(1650)
    if (isCancelled() || token !== this.callToken) return

    // 3) Connected two-way conversation
    const scriptKey = contact === 'rahul' && sawBarrier ? 'rahul_alt' : contact
    const turns = CALL_SCRIPTS[scriptKey]
    for (const turn of turns) {
      if (isCancelled() || token !== this.callToken) return
      onPhase('connected', turn.text, turn.speaker)
      await this.playLine(turn.clip, turn.speaker, turn.text, { remote: turn.remote, priority: 5 })
      if (isCancelled() || token !== this.callToken) return
      await sleep(360)
    }
  }

  cancelCall() {
    this.callToken++
    this.stopCurrent()
    this.hideSubtitle()
  }
}
