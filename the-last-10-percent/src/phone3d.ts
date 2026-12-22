import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { rules, type ContactId, type Journey } from './game'
import { anchors } from './route'

export interface PhoneHitAction {
  action:
    | 'home'
    | 'open_contacts'
    | 'open_map'
    | 'open_messages'
    | 'open_wallet'
    | 'open_battery'
    | 'toggle_torch'
    | 'toggle_saver'
    | 'call_contact'
    | 'end_call'
    | 'lower'
  contact?: ContactId
}

interface HitBox extends PhoneHitAction {
  x: number
  y: number
  w: number
  h: number
  disabled?: boolean
}

const W = 512
const H = 1024

export class PhysicalPhone {
  readonly root = new T.Group()
  private screenMesh: T.Mesh
  private screenMat: T.MeshStandardMaterial
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private tex: T.CanvasTexture
  private raycaster = new T.Raycaster()
  private hitBoxes: HitBox[] = []
  private hoveredIdx = -1
  private raise = 0
  private targetRaise = 0
  private swayPhase = 0
  private shutdownAnim = 0
  private wasDead = false
  private lastDrawHash = ''
  private callDialogueLine = ''
  private callDialogueSpeaker = ''
  private screenLight: T.PointLight

  constructor(camera: T.PerspectiveCamera) {
    this.canvas = document.createElement('canvas')
    this.canvas.width = W
    this.canvas.height = H
    this.ctx = this.canvas.getContext('2d')!
    this.tex = new T.CanvasTexture(this.canvas)
    this.tex.colorSpace = T.SRGBColorSpace
    this.tex.anisotropy = 4

    // Physical phone chassis (~7.6cm x 15.8cm x 0.85cm in realistic world meters)
    const bodyGeo = new RoundedBoxGeometry(0.082, 0.166, 0.009, 3, 0.008)
    const bodyMat = new T.MeshStandardMaterial({ color: 0x1a2024, roughness: 0.34, metalness: 0.82 })
    const body = new T.Mesh(bodyGeo, bodyMat)

    // Bezel rim
    const bezelGeo = new RoundedBoxGeometry(0.078, 0.16, 0.002, 2, 0.006)
    const bezelMat = new T.MeshStandardMaterial({ color: 0x090b0d, roughness: 0.18, metalness: 0.3 })
    const bezel = new T.Mesh(bezelGeo, bezelMat)
    bezel.position.z = 0.0046

    // Interactive OLED display plane (pure self-lit emissive OLED; color:0x000000 prevents streetlight washout/glare)
    const screenGeo = new T.PlaneGeometry(0.074, 0.152)
    this.screenMat = new T.MeshStandardMaterial({
      color: 0x000000,
      emissiveMap: this.tex,
      emissive: 0xffffff,
      emissiveIntensity: 0.88,
      roughness: 1.0,
      metalness: 0.0,
    })
    this.screenMesh = new T.Mesh(screenGeo, this.screenMat)
    this.screenMesh.position.z = 0.0058

    // Clean camera-relative metallic smartphone with rear camera bar (no distracting boxy hand primitives)
    const camBar = new T.Mesh(new RoundedBoxGeometry(0.068, 0.022, 0.004, 2, 0.004), new T.MeshStandardMaterial({ color: 0x0c0e11, roughness: 0.25, metalness: 0.9 }))
    camBar.position.set(0, 0.058, -0.0055)

    // Subtle soft ambient screen glow pointing away from camera
    this.screenLight = new T.PointLight(0x8fd6ff, 0, 1.2, 2)
    this.screenLight.position.set(0, 0, -0.08)

    this.root.add(body, bezel, this.screenMesh, camBar, this.screenLight)
    this.root.visible = false
    camera.add(this.root)
  }

  setTargetRaised(raised: boolean) {
    this.targetRaise = raised ? 1 : 0
  }

  setCallLine(speaker: string, line: string) {
    this.callDialogueSpeaker = speaker
    this.callDialogueLine = line
    this.lastDrawHash = ''
  }

  triggerShutdown() {
    this.shutdownAnim = 1.0
    this.wasDead = true
    this.lastDrawHash = ''
  }

  reset() {
    this.raise = 0
    this.targetRaise = 0
    this.shutdownAnim = 0
    this.wasDead = false
    this.hoveredIdx = -1
    this.callDialogueLine = ''
    this.callDialogueSpeaker = ''
    this.lastDrawHash = ''
    this.root.visible = false
  }

  update(dt: number, state: Journey, playerX: number, playerZ: number, walkingSpeed: number, reducedMotion: boolean) {
    if (state.battery <= 0 && !this.wasDead) {
      this.triggerShutdown()
    } else if (state.battery > 0) {
      this.wasDead = false
    }

    if (this.shutdownAnim > 0) {
      this.shutdownAnim = Math.max(0, this.shutdownAnim - dt * 1.4)
      this.lastDrawHash = ''
    }

    const speed = reducedMotion ? 16 : 9
    this.raise += (this.targetRaise - this.raise) * Math.min(1, dt * speed)
    if (Math.abs(this.targetRaise - this.raise) < 0.002) this.raise = this.targetRaise

    this.root.visible = this.raise > 0.02
    if (!this.root.visible) {
      this.screenLight.intensity = 0
      return
    }

    // Smooth camera-relative viewmodel pose (pocket -> raised center-right view)
    this.swayPhase += dt * (1.8 + walkingSpeed * 0.9)
    const swayX = reducedMotion ? 0 : Math.sin(this.swayPhase * 0.6) * 0.0018
    const swayY = reducedMotion ? 0 : Math.cos(this.swayPhase * 1.2) * 0.0016

    const x = T.MathUtils.lerp(0.14, 0.028, this.raise) + swayX
    const y = T.MathUtils.lerp(-0.24, -0.015, this.raise) + swayY
    const z = T.MathUtils.lerp(-0.22, -0.25, this.raise)
    this.root.position.set(x, y, z)
    this.root.rotation.set(
      T.MathUtils.lerp(-0.65, -0.07, this.raise),
      T.MathUtils.lerp(-0.35, -0.1, this.raise),
      T.MathUtils.lerp(-0.25, 0.02, this.raise)
    )

    const powered = state.battery > 0
    this.screenMat.emissiveIntensity = powered ? 0.88 : this.shutdownAnim > 0 ? 0.55 : 0.0
    this.screenLight.intensity = powered ? 0.28 * this.raise : 0

    this.drawScreen(state, playerX, playerZ)
  }

  private raycastHit(ndcX: number, ndcY: number, camera: T.Camera): number {
    if (this.raise < 0.65) return -1
    this.raycaster.setFromCamera(new T.Vector2(ndcX, ndcY), camera)
    const hits = this.raycaster.intersectObject(this.screenMesh, false)
    if (!hits.length || !hits[0].uv) return -1
    const px = hits[0].uv.x * W
    const py = (1 - hits[0].uv.y) * H
    for (let i = this.hitBoxes.length - 1; i >= 0; i--) {
      const b = this.hitBoxes[i]
      if (!b.disabled && px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) {
        return i
      }
    }
    return -1
  }

  handlePointerMove(clientX: number, clientY: number, camera: T.Camera): boolean {
    const ndcX = (clientX / window.innerWidth) * 2 - 1
    const ndcY = -(clientY / window.innerHeight) * 2 + 1
    const idx = this.raycastHit(ndcX, ndcY, camera)
    if (idx !== this.hoveredIdx) {
      this.hoveredIdx = idx
      this.lastDrawHash = ''
    }
    return idx >= 0
  }

  handleClick(clientX: number, clientY: number, camera: T.Camera): PhoneHitAction | null {
    const ndcX = (clientX / window.innerWidth) * 2 - 1
    const ndcY = -(clientY / window.innerHeight) * 2 + 1
    const idx = this.raycastHit(ndcX, ndcY, camera)
    if (idx < 0) return null
    return this.hitBoxes[idx]
  }

  private drawScreen(state: Journey, playerX: number, playerZ: number) {
    const hash = [
      state.mode,
      state.page,
      Math.ceil(state.battery),
      state.cash,
      state.clock,
      state.torch,
      state.saver,
      state.unreadMessages,
      state.activeCall?.phase,
      Math.floor(state.activeCall?.duration ?? 0),
      this.hoveredIdx,
      Math.round(playerX),
      Math.round(playerZ),
      Math.round(this.shutdownAnim * 20),
      this.callDialogueLine,
    ].join('|')
    if (hash === this.lastDrawHash) return
    this.lastDrawHash = hash

    const c = this.ctx
    this.hitBoxes = []

    // Dead / shutting down screen
    if (state.battery <= 0) {
      c.fillStyle = '#030507'
      c.fillRect(0, 0, W, H)
      if (this.shutdownAnim > 0.1) {
        c.fillStyle = `rgba(255, 80, 60, ${this.shutdownAnim * 0.8})`
        c.fillRect(40, H / 2 - 10 * this.shutdownAnim, W - 80, 20 * this.shutdownAnim)
        c.fillStyle = '#ff6b57'
        c.font = 'bold 28px Arial'
        c.textAlign = 'center'
        c.fillText('BATTERY 0% · SHUTTING DOWN', W / 2, H / 2 - 44)
      }
      this.tex.needsUpdate = true
      return
    }

    // Background gradient
    const bg = c.createLinearGradient(0, 0, 0, H)
    bg.addColorStop(0, '#0f1e26')
    bg.addColorStop(1, '#091116')
    c.fillStyle = bg
    c.fillRect(0, 0, W, H)

    // Status bar
    c.fillStyle = '#071015cc'
    c.fillRect(0, 0, W, 62)
    c.fillStyle = '#dce6e1'
    c.font = '600 24px Consolas, monospace'
    c.textAlign = 'left'
    c.fillText(state.clock + ' IST', 28, 40)

    const pct = Math.ceil(state.battery)
    const low = pct <= 5
    c.textAlign = 'right'
    c.fillStyle = low ? '#ff5f4d' : pct <= 12 ? '#ffbe4f' : '#6de39c'
    c.fillText((state.saver ? 'SAVER ' : '') + pct + '%', W - 78, 40)
    // Battery icon
    c.strokeStyle = low ? '#ff5f4d' : '#cfd9d4'
    c.lineWidth = 3
    c.strokeRect(W - 64, 20, 36, 20)
    c.fillRect(W - 60, 24, Math.max(3, (28 * pct) / 100), 12)
    c.fillRect(W - 28, 25, 4, 10)

    // Cinematic 10% Lock / Warning Screen
    if (state.mode === 'cinematic') {
      c.textAlign = 'center'
      c.fillStyle = '#f5f2e6'
      c.font = 'bold 84px Arial'
      c.fillText('22:30', W / 2, 230)
      c.font = '600 24px Arial'
      c.fillStyle = '#9bb0b5'
      c.fillText('SHANTI NAGAR  •  FRIDAY', W / 2, 275)

      // 10% Low Battery Alert card
      this.roundRect(36, 360, W - 72, 195, 22, '#3a1b19', '#ff644f')
      c.fillStyle = '#ff7d66'
      c.font = 'bold 28px Arial'
      c.fillText('LOW BATTERY WARNING · 10%', W / 2, 422)
      c.fillStyle = '#f0deda'
      c.font = '22px Arial'
      c.fillText('Remaining power is critical.', W / 2, 470)
      c.fillText('Enable Battery Saver or locate a charger.', W / 2, 506)

      // Wallet / Transit SMS preview
      this.roundRect(36, 585, W - 72, 165, 22, '#142b33', '#3b646e')
      c.fillStyle = '#ffca63'
      c.font = 'bold 24px Arial'
      c.fillText('WALLET BALANCE: ₹50', W / 2, 642)
      c.fillStyle = '#cbe0dc'
      c.font = '21px Arial'
      c.fillText('Objective: Reach Blue Gate Residences', W / 2, 692)
      c.fillText('before midnight (00:00)', W / 2, 722)

      this.tex.needsUpdate = true
      return
    }

    // Low battery banner if <= 5%
    let topY = 82
    if (low) {
      c.fillStyle = '#631d19'
      c.fillRect(0, 62, W, 44)
      c.fillStyle = '#ffd2c9'
      c.font = 'bold 21px Arial'
      c.textAlign = 'center'
      c.fillText('CRITICAL BATTERY (' + pct + '%) — AVOID HEAVY APPS', W / 2, 91)
      topY = 122
    }

    if (state.page === 'apps') {
      c.textAlign = 'left'
      c.fillStyle = '#ffbe58'
      c.font = 'bold 20px Consolas, monospace'
      c.fillText('PERSONAL DEVICE', 34, topY + 24)
      c.fillStyle = '#f3f0e2'
      c.font = 'bold 38px Georgia, serif'
      c.fillText('Night Tools', 34, topY + 68)

      const tiles: Array<{ label: string; sub: string; bg: string; hit: PhoneHitAction; disabled?: boolean }> = [
        {
          label: 'Phone & Calls',
          sub: '−3% / call · Rahul, Mom, Dad',
          bg: '#1c4d44',
          hit: { action: 'open_contacts' },
          disabled: state.battery < rules.call,
        },
        {
          label: 'Maps & GPS',
          sub: '−2% / open · District route',
          bg: '#1d4461',
          hit: { action: 'open_map' },
          disabled: state.battery < rules.map,
        },
        {
          label: 'Messages' + (state.unreadMessages ? ` (${state.unreadMessages})` : ''),
          sub: 'Recent SMS & alerts',
          bg: '#314559',
          hit: { action: 'open_messages' },
        },
        {
          label: 'Wallet',
          sub: 'Cash: ₹' + state.cash,
          bg: '#4e3c23',
          hit: { action: 'open_wallet' },
        },
        {
          label: 'Flashlight',
          sub: state.torch ? 'ON · 1% / 30s' : 'OFF · 1% / 30s',
          bg: state.torch ? '#78571e' : '#25363d',
          hit: { action: 'toggle_torch' },
        },
        {
          label: 'Battery',
          sub: state.saver ? 'Saver ON (−50% drain)' : 'Saver OFF · Settings',
          bg: state.saver ? '#245c3c' : '#25363d',
          hit: { action: 'open_battery' },
        },
      ]

      tiles.forEach((t, i) => {
        const col = i % 2
        const row = Math.floor(i / 2)
        const x = 32 + col * 230
        const y = topY + 102 + row * 198
        this.drawButton(x, y, 214, 178, t.label, t.sub, t.bg, t.hit, t.disabled)
      })
    } else if (state.page === 'contacts') {
      this.drawHeader('PHONE', 'Contacts', topY)
      const contacts: Array<{ id: ContactId; name: string; role: string }> = [
        { id: 'rahul', name: 'Rahul', role: 'Friend · Knows Shanti Nagar landmarks' },
        { id: 'mom', name: 'Mom', role: 'Home · Waiting at Blue Gate' },
        { id: 'dad', name: 'Dad', role: 'Home · Knows MG Road detours' },
      ]
      contacts.forEach((ct, i) => {
        this.drawButton(
          32,
          topY + 104 + i * 162,
          W - 64,
          140,
          'Call ' + ct.name,
          `${ct.role} · −3% battery`,
          '#1b4f45',
          { action: 'call_contact', contact: ct.id },
          state.battery < rules.call
        )
      })
      this.drawButton(32, H - 178, W - 64, 72, '← Back to Apps', '', '#23353b', { action: 'home' })
    } else if (state.page === 'call') {
      const contact = state.activeCall?.contact ?? state.lastCallContact
      const label = contact === 'mom' ? 'Mom' : contact === 'dad' ? 'Dad' : 'Rahul'
      const phase = state.activeCall?.phase ?? 'connected'
      const dur = Math.floor(state.activeCall?.duration ?? 0)
      const mm = String(Math.floor(dur / 60)).padStart(2, '0')
      const ss = String(dur % 60).padStart(2, '0')

      c.textAlign = 'center'
      c.fillStyle = '#7de6b8'
      c.font = 'bold 22px Consolas, monospace'
      c.fillText(phase === 'dialing' ? 'DIALING...' : phase === 'ringing' ? 'RINGING...' : `CONNECTED · ${mm}:${ss}`, W / 2, topY + 60)

      c.fillStyle = '#ffffff'
      c.font = 'bold 54px Georgia, serif'
      c.fillText(label, W / 2, topY + 140)

      // Avatar ring
      c.beginPath()
      c.arc(W / 2, topY + 255, 68, 0, Math.PI * 2)
      c.fillStyle = '#1d4c49'
      c.fill()
      c.strokeStyle = '#6fe3b5'
      c.lineWidth = 4
      c.stroke()
      c.fillStyle = '#e8f5ef'
      c.font = 'bold 52px Arial'
      c.fillText(label[0], W / 2, topY + 273)

      // Live voice transcript box on phone screen
      this.roundRect(32, topY + 355, W - 64, 240, 18, '#13262e', '#3a5d66')
      c.textAlign = 'left'
      c.fillStyle = '#ffbe58'
      c.font = 'bold 22px Arial'
      c.fillText(this.callDialogueSpeaker || (phase === 'connected' ? label : 'Audio Channel'), 54, topY + 398)
      c.fillStyle = '#e5ece8'
      c.font = '22px Arial'
      this.wrapText(
        this.callDialogueLine || (phase === 'dialing' ? 'Connecting mobile network...' : 'Waiting for answer...'),
        54,
        topY + 440,
        W - 108,
        30
      )

      this.drawButton(32, H - 196, W - 64, 88, 'End Call', 'Return to home screen', '#9c2d24', { action: 'end_call' })
    } else if (state.page === 'map') {
      this.drawHeader('GPS & LANDMARKS', 'Shanti Nagar Map', topY)
      const mx = 28
      const my = topY + 95
      const mw = W - 56
      const mh = 560
      this.roundRect(mx, my, mw, mh, 18, '#13242b', '#41616b')

      // Map world (-180..180, -210..160) -> canvas box
      const toMapX = (wx: number) => mx + ((wx + 180) / 360) * mw
      const toMapY = (wz: number) => my + ((wz + 210) / 370) * mh

      // Draw roads
      c.strokeStyle = '#587178'
      c.lineWidth = 10
      c.lineCap = 'round'
      const drawSeg = (x1: number, z1: number, x2: number, z2: number) => {
        c.beginPath()
        c.moveTo(toMapX(x1), toMapY(z1))
        c.lineTo(toMapX(x2), toMapY(z2))
        c.stroke()
      }
      drawSeg(0, 145, 0, -48) // MG Road South
      drawSeg(0, -68, 0, -195) // MG Road North
      drawSeg(-157, 0, 157, 0) // Market Ave
      drawSeg(-157, -116, 157, -116) // North Ring
      drawSeg(-157, 143, 157, 143) // South Ring
      drawSeg(-157, -191, 157, -191) // Blue Gate Crescent
      drawSeg(-157, -191, -157, 143) // West Ave
      drawSeg(124, -191, 124, 143) // Lantern Lane
      drawSeg(157, -191, 157, 143) // East Ave
      c.lineWidth = 6
      drawSeg(-35, 0, -35, -116) // Pharmacy Alley
      drawSeg(60, 0, 60, -116) // Mid-East Alley

      // Recommended route dashed line
      c.save()
      c.strokeStyle = '#f2b749'
      c.lineWidth = 4
      c.setLineDash([8, 8])
      c.beginPath()
      c.moveTo(toMapX(0), toMapY(86))
      c.lineTo(toMapX(0), toMapY(0))
      c.lineTo(toMapX(124), toMapY(0))
      c.lineTo(toMapX(124), toMapY(-182))
      c.stroke()
      c.restore()

      // Roadblock red X
      const bx = toMapX(0)
      const by = toMapY(-54)
      c.strokeStyle = '#ff5c4a'
      c.lineWidth = 5
      c.beginPath()
      c.moveTo(bx - 10, by - 10)
      c.lineTo(bx + 10, by + 10)
      c.moveTo(bx + 10, by - 10)
      c.lineTo(bx - 10, by + 10)
      c.stroke()

      // Landmarks
      c.font = 'bold 16px Arial'
      c.textAlign = 'left'
      for (const a of anchors) {
        const ax = toMapX(a.x)
        const ay = toMapY(a.z)
        c.fillStyle = a.id === 'home' ? '#5bb6ff' : a.id === 'pharmacy' ? '#499dff' : a.id === 'barrier' ? '#ff5c4a' : '#ffca59'
        c.beginPath()
        c.arc(ax, ay, 7, 0, Math.PI * 2)
        c.fill()
        c.fillStyle = '#e5ece8'
        const shortName =
          a.id === 'tea'
            ? 'Tea Stall'
            : a.id === 'pharmacy'
              ? 'Pharmacy'
              : a.id === 'bus'
                ? 'Bus 24'
                : a.id === 'kiosk'
                  ? 'Charging'
                  : a.id === 'home'
                    ? 'BLUE GATE'
                    : 'Closed'
        c.fillText(shortName, ax + 10, ay + 5)
      }

      // Live Player Marker
      const px = toMapX(playerX)
      const py = toMapY(playerZ)
      c.fillStyle = '#5cf2df'
      c.beginPath()
      c.arc(px, py, 9, 0, Math.PI * 2)
      c.fill()
      c.strokeStyle = '#ffffff'
      c.lineWidth = 3
      c.stroke()

      c.textAlign = 'left'
      c.fillStyle = '#c5d6d1'
      c.font = '20px Arial'
      c.fillText('Teal dot = You · Dashed amber = Lantern Lane route', 32, my + mh + 34)
      this.drawButton(32, H - 178, W - 64, 72, '← Back to Apps', '', '#23353b', { action: 'home' })
    } else if (state.page === 'messages') {
      this.drawHeader('MESSAGES', 'Inbox', topY)
      const msgs = [
        { from: 'POWER ALERT', time: '22:28', body: 'Battery at 10%. Enable Battery Saver to extend standby time.' },
        { from: 'Mom', time: '22:15', body: 'Left the blue gate porch light on. Call Rahul if MG Road is dug up!' },
        { from: 'City Transit', time: '21:50', body: 'Route 24 last night bus departs West Market Stop (₹30) to Lantern Lane.' },
      ]
      msgs.forEach((m, i) => {
        const y = topY + 104 + i * 168
        this.roundRect(32, y, W - 64, 148, 16, '#152a33', '#365560')
        c.textAlign = 'left'
        c.fillStyle = '#ffbe58'
        c.font = 'bold 21px Arial'
        c.fillText(m.from, 52, y + 36)
        c.textAlign = 'right'
        c.fillStyle = '#92a8a4'
        c.font = '18px Consolas, monospace'
        c.fillText(m.time, W - 52, y + 36)
        c.textAlign = 'left'
        c.fillStyle = '#e5ece8'
        c.font = '20px Arial'
        this.wrapText(m.body, 52, y + 72, W - 104, 27)
      })
      this.drawButton(32, H - 178, W - 64, 72, '← Back to Apps', '', '#23353b', { action: 'home' })
    } else if (state.page === 'wallet') {
      this.drawHeader('WALLET', `₹${state.cash} Available`, topY)
      state.walletLog.slice(-5).forEach((entry, i) => {
        const y = topY + 110 + i * 96
        this.roundRect(32, y, W - 64, 80, 14, '#162930', '#364d54')
        c.textAlign = 'left'
        c.fillStyle = '#e8eee9'
        c.font = '22px Arial'
        c.fillText(entry.label + ' (' + entry.time + ')', 52, y + 48)
        c.textAlign = 'right'
        c.fillStyle = entry.amount < 0 ? '#ff8b78' : '#74e6a3'
        c.font = 'bold 24px Consolas, monospace'
        c.fillText((entry.amount < 0 ? '−₹' : '+₹') + Math.abs(entry.amount), W - 52, y + 48)
      })
      this.drawButton(32, H - 178, W - 64, 72, '← Back to Apps', '', '#23353b', { action: 'home' })
    } else if (state.page === 'battery') {
      this.drawHeader('POWER', `Battery · ${pct}%`, topY)
      this.roundRect(32, topY + 105, W - 64, 220, 18, '#162930', '#3a555c')
      c.textAlign = 'left'
      c.fillStyle = '#e5ece8'
      c.font = '21px Arial'
      c.fillText('• Idle drain: 0.5% / min (halved with Saver)', 52, topY + 155)
      c.fillText('• Maps GPS open: −2% per open', 52, topY + 195)
      c.fillText('• Voice Call: −3% per call', 52, topY + 235)
      c.fillText('• Flashlight beam: −1% / 30 sec', 52, topY + 275)

      this.drawButton(
        32,
        topY + 355,
        W - 64,
        118,
        state.saver ? 'Battery Saver: ON' : 'Battery Saver: OFF',
        'Halves passive background battery drain',
        state.saver ? '#246642' : '#2c4147',
        { action: 'toggle_saver' }
      )
      this.drawButton(32, H - 178, W - 64, 72, '← Back to Apps', '', '#23353b', { action: 'home' })
    }

    // Bottom Home/Lower Bar
    this.drawButton(32, H - 92, W - 64, 66, 'Lower Phone  [P]', '', '#1c2b30', { action: 'lower' })

    this.tex.needsUpdate = true
  }

  private drawHeader(eyebrow: string, heading: string, topY: number) {
    const c = this.ctx
    c.textAlign = 'left'
    c.fillStyle = '#ffbe58'
    c.font = 'bold 19px Consolas, monospace'
    c.fillText(eyebrow, 34, topY + 22)
    c.fillStyle = '#f3f0e2'
    c.font = 'bold 36px Georgia, serif'
    c.fillText(heading, 34, topY + 66)
  }

  private drawButton(
    x: number,
    y: number,
    w: number,
    h: number,
    title: string,
    sub: string,
    fill: string,
    hit: PhoneHitAction,
    disabled = false
  ) {
    const idx = this.hitBoxes.length
    const hovered = idx === this.hoveredIdx && !disabled
    this.hitBoxes.push({ ...hit, x, y, w, h, disabled })

    this.roundRect(x, y, w, h, 18, disabled ? '#172124' : fill, hovered ? '#ffd480' : '#4f6d73', hovered ? 4 : 2)
    const c = this.ctx
    c.textAlign = 'left'
    c.fillStyle = disabled ? '#687675' : '#f4f6f0'
    c.font = sub ? 'bold 25px Arial' : 'bold 24px Arial'
    if (sub) {
      c.fillText(title, x + 22, y + 48, w - 44)
      c.fillStyle = disabled ? '#566160' : '#bfd0ca'
      c.font = '19px Arial'
      this.wrapText(sub, x + 22, y + 84, w - 44, 24)
    } else {
      c.textAlign = 'center'
      c.fillText(title, x + w / 2, y + h / 2 + 8, w - 32)
    }
  }

  private roundRect(x: number, y: number, w: number, h: number, r: number, fill: string, stroke?: string, lw = 2) {
    const c = this.ctx
    c.beginPath()
    c.roundRect(x, y, w, h, r)
    c.fillStyle = fill
    c.fill()
    if (stroke) {
      c.strokeStyle = stroke
      c.lineWidth = lw
      c.stroke()
    }
  }

  private wrapText(text: string, x: number, y: number, maxWidth: number, lineHeight: number) {
    const c = this.ctx
    const words = text.split(' ')
    let line = ''
    let cy = y
    for (const word of words) {
      const test = line ? line + ' ' + word : word
      if (c.measureText(test).width > maxWidth && line) {
        c.fillText(line, x, cy)
        line = word
        cy += lineHeight
      } else {
        line = test
      }
    }
    if (line) c.fillText(line, x, cy)
  }
}
