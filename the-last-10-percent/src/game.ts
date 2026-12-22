import type { LocationId } from './route.ts'

export const rules = {
  startBattery: 10,
  startCash: 50,
  deadline: 90,
  minutesPerSecond: 12 / 60,
  passivePerSecond: 0.5 / 60,
  torchPerSecond: 1 / 30,
  map: 2,
  call: 3,
  charge: { cash: 20, minutes: 10, gain: 15 },
  bus: { cash: 30, minutes: 12 },
} as const

export type Mode = 'start' | 'cinematic' | 'walk' | 'phone' | 'interaction' | 'paused' | 'ended'
export type PhonePage = 'apps' | 'contacts' | 'call' | 'map' | 'messages' | 'wallet' | 'battery'
export type ContactId = 'rahul' | 'mom' | 'dad'
export type Ending = 'Connected' | 'Resourceful' | 'Late'

export interface WalletEntry {
  label: string
  amount: number
  time: string
}

export interface CallState {
  contact: ContactId
  phase: 'dialing' | 'ringing' | 'connected'
  duration: number
}

export class Journey {
  mode: Mode = 'start'
  page: PhonePage = 'apps'
  location: LocationId | null = null
  battery: number = rules.startBattery
  cash: number = rules.startCash
  minutes = 0
  saver = false
  torch = false
  sawBarrier = false
  sawPharmacy = false
  rodeBus = false
  directions = 0
  uses = 0
  ending: Ending | null = null
  activeCall: CallState | null = null
  lastCallContact: ContactId = 'rahul'
  walletLog: WalletEntry[] = [{ label: 'Pocket Cash', amount: 50, time: '22:30' }]
  unreadMessages = 2

  get active() {
    return this.mode === 'walk' || this.mode === 'phone' || this.mode === 'interaction'
  }

  get clock() {
    const m = (22 * 60 + 30 + Math.floor(this.minutes)) % 1440
    return [Math.floor(m / 60), m % 60].map((n) => String(n).padStart(2, '0')).join(':')
  }

  beginCinematic() {
    if (this.mode === 'start') this.mode = 'cinematic'
  }

  start() {
    if (this.mode === 'start' || this.mode === 'paused' || this.mode === 'cinematic') this.mode = 'walk'
  }

  pause() {
    if (this.active) {
      this.mode = 'paused'
      this.page = 'apps'
      this.activeCall = null
    }
  }

  leave() {
    if (this.mode === 'phone' || this.mode === 'interaction') {
      this.mode = 'walk'
      this.page = 'apps'
      this.activeCall = null
    }
  }

  restart() {
    Object.assign(this, new Journey())
    this.start()
  }

  private drain(cost: number) {
    this.battery = Math.max(0, this.battery - cost)
    if (this.battery === 0) {
      this.torch = false
      this.saver = false
      this.activeCall = null
      if (this.mode === 'phone') this.leave()
    }
  }

  private advance(minutes: number) {
    this.minutes = Math.min(rules.deadline, this.minutes + minutes)
    if (this.minutes >= rules.deadline) this.finish('Late')
  }

  tick(seconds: number) {
    if (!this.active || !Number.isFinite(seconds) || seconds <= 0) return
    const elapsed = Math.min(seconds, (rules.deadline - this.minutes) / rules.minutesPerSecond)
    const callExtra = this.activeCall ? 0.035 : 0
    this.drain(elapsed * (rules.passivePerSecond * (this.saver ? 0.5 : 1) + (this.torch ? rules.torchPerSecond : 0) + callExtra))
    if (this.activeCall && this.activeCall.phase === 'connected') {
      this.activeCall.duration += elapsed
    }
    this.advance(seconds * rules.minutesPerSecond)
  }

  openPhone() {
    if (this.mode !== 'walk' || this.battery <= 0) return false
    this.mode = 'phone'
    this.page = 'apps'
    return true
  }

  openPhonePage(page: PhonePage) {
    if (this.mode !== 'phone' || this.battery <= 0) return false
    if (page === 'map') {
      if (this.battery < rules.map) return false
      this.page = 'map'
      this.uses++
      this.drain(rules.map)
      return true
    }
    if (page === 'messages') this.unreadMessages = 0
    this.page = page
    return true
  }

  startCall(contact: ContactId) {
    if (this.mode !== 'phone' || this.battery < rules.call) return false
    this.lastCallContact = contact
    this.page = 'call'
    this.uses++
    this.activeCall = { contact, phase: 'dialing', duration: 0 }
    this.drain(rules.call)
    return true
  }

  endCall() {
    this.activeCall = null
    if (this.mode === 'phone') this.page = 'apps'
  }

  phoneAction(action: 'map' | 'call' | 'torch' | 'saver' | 'contacts' | 'messages' | 'wallet' | 'battery') {
    if (this.mode !== 'phone' || this.battery === 0) return false
    if (action === 'map') {
      if (this.page !== 'apps' || this.battery < rules.map) return false
      this.page = 'map'
      this.uses++
      this.drain(rules.map)
      return true
    }
    if (action === 'call') {
      if (this.page !== 'apps' || this.battery < rules.call) return false
      this.page = 'call'
      this.uses++
      this.activeCall = { contact: this.lastCallContact, phase: 'dialing', duration: 0 }
      this.drain(rules.call)
      return true
    }
    if (action === 'torch') {
      this.torch = !this.torch
      this.uses++
      return true
    }
    if (action === 'saver') {
      this.saver = !this.saver
      this.uses++
      return true
    }
    return this.openPhonePage(action)
  }

  interact(id: LocationId) {
    if (this.mode !== 'walk' || this.location !== id) return false
    if (id === 'home') {
      this.finish(this.battery > 0 ? 'Connected' : 'Resourceful')
      return true
    }
    if (id === 'tea') this.directions++
    if (id === 'pharmacy') {
      this.sawPharmacy = true
      this.directions++
    }
    if (id === 'barrier') this.sawBarrier = true
    this.mode = 'interaction'
    return true
  }

  buy(id: 'bus' | 'kiosk') {
    if (this.mode !== 'interaction' || this.location !== id) return false
    const service = id === 'bus' ? rules.bus : rules.charge
    if (this.cash < service.cash) return false
    this.leave()
    this.cash -= service.cash
    if (id === 'bus') {
      this.rodeBus = true
      this.walletLog.push({ label: 'Route 24 Bus Fare', amount: -service.cash, time: this.clock })
    } else {
      this.battery = Math.min(100, this.battery + rules.charge.gain)
      this.walletLog.push({ label: 'Jyoti Mobile Charge', amount: -service.cash, time: this.clock })
    }
    this.advance(service.minutes)
    return true
  }

  private finish(ending: Ending) {
    this.ending = ending
    this.mode = 'ended'
    this.torch = false
    this.activeCall = null
    this.page = 'apps'
  }
}
