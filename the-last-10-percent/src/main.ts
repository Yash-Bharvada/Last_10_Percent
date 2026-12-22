import * as T from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import './style.css'
import './game.css'
import { buildWorld } from './world'
import { addLandmarkDetails } from './landmarks'
import { Walker } from './player'
import { StreetAudio } from './audio'
import { VoiceEngine } from './voice'
import { manager } from './surfaces'
import { anchors, BUS_DROP, type Interaction } from './route'
import { Journey, rules, type ContactId } from './game'
import { showPanel } from './panels'
import { TrafficSystem, type QualityPreset } from './traffic'
import { preloadVehicleModels } from './vehicles'
import { NpcSystem, type NpcInteraction } from './npcs'
import { PhysicalPhone, type PhoneHitAction } from './phone3d'
import { OpeningCinematic } from './cinematic'

const el = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E
const canvas = el<HTMLCanvasElement>('street')
const startBtn = el<HTMLButtonElement>('start')
const hud = el('hud')
const promptEl = el('prompt')
const phoneHintEl = el('phone-hint')
const menu = el<HTMLDialogElement>('options')
const motion = el<HTMLInputElement>('motion')
const mute = el<HTMLInputElement>('mute')
const quality = el<HTMLSelectElement>('quality')

const state = new Journey()
const sound = new StreetAudio()
const voice = new VoiceEngine(sound)

function prefs(k: string) {
  try {
    return localStorage.getItem('last10.' + k)
  } catch {
    return null
  }
}
function save(k: string, v: string) {
  try {
    localStorage.setItem('last10.' + k, v)
  } catch {
    /* ignore storage errors */
  }
}

motion.checked = prefs('motion') === null ? matchMedia('(prefers-reduced-motion: reduce)').matches : prefs('motion') === 'true'
mute.checked = prefs('mute') === 'true'
sound.mute(mute.checked)

const savedQ = prefs('quality') as QualityPreset | null
quality.value = savedQ && ['Low', 'Medium', 'High', 'Ultra'].includes(savedQ) ? savedQ : 'High'

el('settings').onclick = () => menu.showModal()
el('close').onclick = () => menu.close()
motion.onchange = () => save('motion', String(motion.checked))
mute.onchange = () => {
  save('mute', String(mute.checked))
  sound.mute(mute.checked)
}

function getPreset(): QualityPreset {
  return (quality.value as QualityPreset) || 'High'
}

function run() {
  let renderer: T.WebGLRenderer
  try {
    renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  } catch {
    startBtn.textContent = 'WebGL 2 unavailable'
    el('load').textContent = 'Enable hardware acceleration in your desktop browser, then reload.'
    return
  }

  renderer.outputColorSpace = T.SRGBColorSpace
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.12
  renderer.shadowMap.type = T.PCFShadowMap

  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(72, 1, 0.05, 420)
  const player = new Walker(camera)

  let missing = 0
  let ready = false
  let redraw = true

  manager.onError = () => {
    missing++
  }
  manager.onProgress = (_, done, total) => {
    el('load').textContent = 'Preparing Shanti Nagar  ·  ' + Math.round((100 * done) / total) + '%'
  }
  manager.onLoad = () => {
    redraw = true
    ready = true
    startBtn.disabled = false
    startBtn.innerHTML = 'Start Game <b>→</b>'
    el('load').textContent = missing
      ? 'Some detail is unavailable · ready to explore'
      : 'WASD walk · Shift sprint · Mouse look · P phone · E interact'
    renderer.shadowMap.needsUpdate = true
  }

  preloadVehicleModels()
  const world = buildWorld(scene)
  const landmarkAnim = addLandmarkDetails(scene)
  const traffic = new TrafficSystem(scene)
  world.registerSignals((s) => traffic.registerSignal(s))
  const npcs = new NpcSystem(scene)
  const phone3d = new PhysicalPhone(camera)
  const cinematic = new OpeningCinematic(camera, phone3d, voice)

  // Flashlight beam mounted near phone/camera
  const beam = new T.SpotLight(0xfff1d1, 0, 42, Math.PI / 6.5, 0.48, 1.5)
  beam.position.set(0.14, -0.14, -0.12)
  beam.target.position.set(0, -0.45, -12)
  camera.add(beam, beam.target)
  scene.add(camera)

  // Postprocessing pipeline for selective bloom on High/Ultra
  const composer = new EffectComposer(renderer)
  const renderPass = new RenderPass(scene, camera)
  const bloomPass = new UnrealBloomPass(new T.Vector2(window.innerWidth, window.innerHeight), 0.25, 0.42, 0.94)
  const outputPass = new OutputPass()
  composer.addPass(renderPass)
  composer.addPass(bloomPass)
  composer.addPass(outputPass)

  function useBloom() {
    const p = getPreset()
    return p === 'High' || p === 'Ultra'
  }

  function resize() {
    redraw = true
    const p = getPreset()
    const dprCap = p === 'Low' ? 1 : p === 'Medium' ? 1.25 : p === 'High' ? 1.5 : 2.0
    const dpr = Math.min(window.devicePixelRatio, dprCap)
    renderer.setPixelRatio(dpr)
    renderer.setSize(innerWidth, innerHeight, false)
    renderer.shadowMap.enabled = p !== 'Low'
    renderer.shadowMap.autoUpdate = false
    renderer.shadowMap.needsUpdate = true
    composer.setPixelRatio(dpr)
    composer.setSize(innerWidth, innerHeight)
    bloomPass.resolution.set(innerWidth * dpr, innerHeight * dpr)
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
    traffic.setQuality(p)
    world.update(camera.position, p, 0, true)
  }

  resize()
  window.addEventListener('resize', resize)
  quality.onchange = () => {
    save('quality', quality.value)
    resize()
  }

  let nearestAnchor: Interaction | undefined
  let nearestNpc: NpcInteraction | undefined
  let activeNpc: NpcInteraction | null = null
  let noticeUntil = 0
  let stepDist = 0
  let drag = false
  let last = performance.now()
  let lastFrame = last
  let worldTime = 0
  let lowBatteryWarned = false

  const resources = el('resources')
  const again = el<HTMLButtonElement>('again')
  const panel = el('panel')

  function notice(copy: string, ms = 5200) {
    promptEl.textContent = copy
    noticeUntil = performance.now() + ms
  }

  function locate() {
    const { x, z } = camera.position
    nearestAnchor = anchors.find((a) => Math.hypot(x - a.x, z - a.z) < 4.2)
    nearestNpc = nearestAnchor ? undefined : npcs.talkables.find((n) => Math.hypot(x - n.x, z - n.z) < 3.4)
    state.location = nearestAnchor?.id ?? null

    // Contextual protagonist voice triggers with cooldowns
    if (state.mode === 'walk') {
      if (nearestAnchor?.id === 'tea') voice.triggerHeroEvent('loc_tea', 'tea', { once: true })
      if (nearestAnchor?.id === 'pharmacy') voice.triggerHeroEvent('loc_pharmacy', 'pharmacy', { once: true })
      if (nearestAnchor?.id === 'barrier') {
        state.sawBarrier = true
        voice.triggerHeroEvent('loc_barrier', 'barrier', { once: true })
      }
      if (nearestAnchor?.id === 'kiosk') voice.triggerHeroEvent('loc_kiosk', 'kiosk', { once: true })
      if (x > -41 && x < -30 && z < -18 && z > -105) {
        voice.triggerHeroEvent('loc_alley', 'alley', { once: true })
      }
    }
  }

  let wantsLock = false
  let hadWalkLock = false

  function requestLook() {
    wantsLock = true
    try {
      canvas.requestPointerLock?.()?.catch(() => {})
    } catch {
      /* Drag and arrow keys work without pointer lock. */
    }
  }

  function updateStatus() {
    const status =
      state.clock + '   /   ₹' + state.cash + '   /   ' + (state.battery > 0 ? Math.ceil(state.battery) + '%' : 'PHONE OFF')
    if (resources.textContent !== status) resources.textContent = status
    beam.intensity = state.torch ? 58 : 0
    if (state.battery <= 5 && state.battery > 0 && !lowBatteryWarned && state.active) {
      lowBatteryWarned = true
      voice.triggerHeroEvent('low_battery', 'lowBattery', { once: true, priority: 3 })
    }
  }

  function syncUI() {
    const overlay = state.mode === 'interaction' || state.mode === 'ended'
    const isPlaying = state.active || state.mode === 'ended' || state.mode === 'cinematic'
    document.body.classList.toggle('playing', isPlaying)
    document.body.classList.toggle('overlay', overlay)
    hud.hidden = !state.active
    phoneHintEl.hidden = state.mode !== 'phone'
    again.hidden = state.mode !== 'paused'

    player.keys.clear()
    player.speed = 0
    drag = false
    redraw = true

    if (state.mode !== 'cinematic') {
      phone3d.setTargetRaised(state.mode === 'phone')
    }

    showPanel(state, activeNpc)
    updateStatus()

    if (state.mode !== 'walk') {
      wantsLock = false
      hadWalkLock = false
      canvas.style.cursor = state.mode === 'phone' ? 'default' : 'auto'
      if (document.pointerLockElement === canvas) document.exitPointerLock()
    }
    if (overlay) el('panel-title').focus()
    if (state.mode === 'ended' || state.mode === 'paused') sound.pause()
  }

  function settle(now = performance.now()) {
    const dt = Math.max(0, (now - last) / 1000)
    last = now
    const prevMode = state.mode
    const hadPower = state.battery > 0
    state.tick(dt)
    if (hadPower && state.battery === 0) {
      voice.cancelCall()
      sound.play('shutdown', 0.36)
      sound.play('vibration')
      phone3d.triggerShutdown()
      notice('Battery depleted. Follow physical street signs or ask locals.', 6500)
      voice.triggerHeroEvent('battery_dead', 'batteryDead', { once: true, priority: 6 })
    }
    if (state.mode !== prevMode) syncUI()
    return dt
  }

  function pause() {
    if (cinematic.isActive) return
    settle()
    if (!state.active) return
    voice.cancelCall()
    state.pause()
    syncUI()
    startBtn.innerHTML = 'Resume walk <b>→</b>'
    el('load').textContent = 'Paused · the clock is stopped'
    startBtn.focus()
  }

  function startGameplayAfterCinematic() {
    state.start()
    last = performance.now()
    lastFrame = last
    locate()
    syncUI()
    requestLook()
  }

  function begin(restart = false) {
    if (!ready) return
    void sound.start().catch(() => {})
    sound.resume()
    activeNpc = null
    if (restart) {
      state.restart()
      player.reset()
      traffic.reset()
      phone3d.reset()
      voice.reset()
      stepDist = 0
      noticeUntil = 0
      lowBatteryWarned = false
      promptEl.textContent = ''
      last = performance.now()
      lastFrame = last
      locate()
      syncUI()
      requestLook()
      return
    }

    if (state.mode === 'start') {
      state.beginCinematic()
      last = performance.now()
      lastFrame = last
      syncUI()
      cinematic.start(startGameplayAfterCinematic, motion.checked)
    } else {
      state.start()
      last = performance.now()
      lastFrame = last
      locate()
      syncUI()
      requestLook()
    }
  }

  startBtn.onclick = () => begin(false)
  again.onclick = () => begin(true)

  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement === canvas) {
      if (wantsLock && state.mode === 'walk') hadWalkLock = true
      else document.exitPointerLock()
    } else if (hadWalkLock) {
      hadWalkLock = false
      if (state.mode === 'walk') pause()
    }
  })

  function triggerPhoneCall(contact: ContactId) {
    if (!state.startCall(contact)) {
      notice('Not enough battery for a call.')
      return
    }
    phone3d.setCallLine('Network', 'Dialing...')
    syncUI()
    void voice
      .runPhoneCall(
        contact,
        state.sawBarrier,
        (phase, lineText, speaker) => {
          if (state.activeCall) state.activeCall.phase = phase
          if (speaker && lineText) phone3d.setCallLine(speaker, lineText)
          else if (phase === 'ringing') phone3d.setCallLine('Network', 'Ringing...')
        },
        () => state.mode !== 'phone' || !state.activeCall
      )
      .then(() => {
        if (state.activeCall && state.mode === 'phone') {
          state.endCall()
          phone3d.setCallLine('', '')
          syncUI()
        }
      })
  }

  function handlePhoneHit(hit: PhoneHitAction) {
    if (state.mode !== 'phone') return
    if (hit.action === 'lower') {
      leavePanel()
      return
    }
    if (hit.action === 'home') {
      if (state.activeCall) {
        voice.cancelCall()
        state.endCall()
      } else {
        state.page = 'apps'
      }
      sound.play('notification', 0.14)
      syncUI()
      return
    }
    if (hit.action === 'open_contacts') {
      state.openPhonePage('contacts')
      sound.play('notification', 0.14)
      syncUI()
      return
    }
    if (hit.action === 'open_map') {
      if (state.openPhonePage('map')) {
        sound.play('notification', 0.18)
        voice.triggerHeroEvent('open_map', 'openMap', { cooldownMs: 45000 })
        if (state.battery === 0) {
          sound.play('shutdown', 0.35)
          phone3d.triggerShutdown()
          requestLook()
        }
      }
      syncUI()
      return
    }
    if (hit.action === 'open_messages') {
      state.openPhonePage('messages')
      sound.play('notification', 0.14)
      syncUI()
      return
    }
    if (hit.action === 'open_wallet') {
      state.openPhonePage('wallet')
      sound.play('notification', 0.14)
      syncUI()
      return
    }
    if (hit.action === 'open_battery') {
      state.openPhonePage('battery')
      sound.play('notification', 0.14)
      syncUI()
      return
    }
    if (hit.action === 'toggle_torch') {
      state.phoneAction('torch')
      sound.play('notification', 0.16)
      syncUI()
      return
    }
    if (hit.action === 'toggle_saver') {
      state.phoneAction('saver')
      sound.play('notification', 0.16)
      syncUI()
      return
    }
    if (hit.action === 'call_contact' && hit.contact) {
      triggerPhoneCall(hit.contact)
      return
    }
    if (hit.action === 'end_call') {
      voice.cancelCall()
      state.endCall()
      phone3d.setCallLine('', '')
      sound.play('notification', 0.14)
      syncUI()
    }
  }

  canvas.onpointerdown = (e) => {
    if (state.mode === 'walk') {
      drag = true
      canvas.setPointerCapture(e.pointerId)
    } else if (state.mode === 'phone') {
      const hit = phone3d.handleClick(e.clientX, e.clientY, camera)
      if (hit) handlePhoneHit(hit)
    }
  }
  canvas.onpointermove = (e) => {
    if (state.mode === 'phone') {
      const over = phone3d.handlePointerMove(e.clientX, e.clientY, camera)
      canvas.style.cursor = over ? 'pointer' : 'default'
    }
  }
  window.onpointerup = () => {
    drag = false
  }
  document.addEventListener('mousemove', (e) => {
    if (state.mode === 'walk' && (document.pointerLockElement === canvas || drag)) {
      player.look(e.movementX, e.movementY)
    }
  })

  function leavePanel() {
    voice.cancelCall()
    activeNpc = null
    state.leave()
    noticeUntil = 0
    syncUI()
    requestLook()
  }

  panel.onclick = (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button')
    if (!btn || btn.disabled || e.detail > 1) return
    const before = state.mode
    settle()
    if (before !== state.mode) return
    const action = btn.dataset.action
    if (action === 'restart' && state.mode === 'ended') {
      begin(true)
      return
    }
    if (action === 'leave') {
      leavePanel()
      return
    }
    if (action === 'buy' && (state.location === 'kiosk' || state.location === 'bus')) {
      const id = state.location
      if (!state.buy(id)) return
      if (state.mode === 'walk') {
        if (id === 'bus') {
          camera.position.set(BUS_DROP.x, 1.65, BUS_DROP.z)
          player.yaw = BUS_DROP.yaw
          player.pitch = 0
          player.view()
          notice('Lantern Lane North stop. Walk north to Blue Gate.')
        } else {
          notice('Charge complete · ' + Math.ceil(state.battery) + '% battery')
        }
        locate()
        requestLook()
      }
      syncUI()
    }
  }

  document.addEventListener('keydown', (e) => {
    if (cinematic.isActive) {
      if (e.code === 'Space' || e.code === 'Escape') {
        e.preventDefault()
        cinematic.skip()
      }
      return
    }
    if (!state.active) return
    if (e.code === 'Escape') {
      e.preventDefault()
      if (state.mode === 'phone' || state.mode === 'interaction') {
        leavePanel()
      } else {
        pause()
      }
      return
    }
    settle()
    if (!state.active) return

    if (e.code === 'KeyP' && !e.repeat) {
      if (state.mode === 'phone') {
        leavePanel()
        return
      }
      if (state.mode === 'walk') {
        if (state.openPhone()) {
          sound.play('notification', 0.14)
          syncUI()
        } else {
          notice('Phone battery dead (0%). Follow physical street signs or ask locals.')
          voice.triggerHeroEvent('battery_dead_p', 'batteryDead', { cooldownMs: 20000 })
        }
      }
      return
    }

    // Convenient keyboard shortcuts while phone is raised
    if (state.mode === 'phone' && !e.repeat) {
      if (e.code === 'Digit1') handlePhoneHit({ action: 'open_contacts' })
      else if (e.code === 'Digit2') handlePhoneHit({ action: 'open_map' })
      else if (e.code === 'Digit3') handlePhoneHit({ action: 'open_messages' })
      else if (e.code === 'Digit4') handlePhoneHit({ action: 'open_wallet' })
      else if (e.code === 'Digit5') handlePhoneHit({ action: 'toggle_torch' })
      else if (e.code === 'Digit6') handlePhoneHit({ action: 'toggle_saver' })
      else if (e.code === 'Backspace') handlePhoneHit({ action: 'home' })
      return
    }

    if (state.mode !== 'walk') return
    if (e.code.startsWith('Arrow')) e.preventDefault()

    if (e.code === 'KeyE' && !e.repeat) {
      locate()
      if (nearestAnchor && state.interact(nearestAnchor.id)) {
        activeNpc = null
        noticeUntil = 0
        if (nearestAnchor.id === 'home') {
          voice.triggerHeroEvent('reach_home', 'home', { once: true, priority: 8 })
        } else if (nearestAnchor.id === 'tea') {
          const clip = state.sawBarrier ? 'npc_tea_barrier' : 'npc_tea_1'
          const txt = state.sawBarrier
            ? 'Barricade blocked you? From Market Crossing go east to Lantern Lane, or head west past Shanti Medicals and slip north through Pharmacy Alley.'
            : 'Looking for Blue Gate? Walk north to Market Crossing, turn right down East Bazaar past Jyoti Mobile, then go straight north up Lantern Lane.'
          void voice.playLine(clip, 'Anand', txt, { priority: 4 })
        } else if (nearestAnchor.id === 'pharmacy') {
          void voice.playLine(
            'npc_pharmacy_1',
            'Pharmacist',
            'That narrow alley right next to my blue signboard goes north past the roadwork. Follow the hanging bulbs to North Ring Road, then head east to Lantern Lane.',
            { priority: 4 }
          )
        } else if (nearestAnchor.id === 'kiosk') {
          void voice.playLine(
            'npc_kiosk_1',
            'Jyoti',
            'Twenty rupees gets you fifteen percent charge in ten minutes. Or just walk straight north up Lantern Lane to Blue Gate.',
            { priority: 4 }
          )
        } else if (nearestAnchor.id === 'bus') {
          if (state.cash < rules.bus.cash) {
            voice.triggerHeroEvent('missed_bus', 'missedBus', { cooldownMs: 15000, priority: 4 })
          } else {
            void voice.playLine(
              'npc_bus_1',
              'Conductor',
              'Route 24 goes straight to Lantern Lane North stop for thirty rupees. From there Blue Gate is just up the road.',
              { priority: 4 }
            )
          }
        }
        syncUI()
        return
      }
      if (nearestNpc) {
        activeNpc = nearestNpc
        state.directions++
        state.mode = 'interaction'
        void voice.playLine(nearestNpc.voiceClip, nearestNpc.name, nearestNpc.line, { priority: 4 })
        syncUI()
        return
      }
    }

    player.keys.add(e.code)
  })

  document.addEventListener('keyup', (e) => player.keys.delete(e.code))
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause()
  })
  window.addEventListener('blur', pause)
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    pause()
    startBtn.disabled = true
    el('load').textContent = 'Graphics context lost. Reload this page to restore the district.'
  })
  canvas.addEventListener('webglcontextrestored', () => location.reload())

  renderer.setAnimationLoop((now: number) => {
    if (document.hidden) return
    const dt = Math.min(0.1, Math.max(0, (now - lastFrame) / 1000))
    lastFrame = now
    worldTime += dt

    if (!cinematic.isActive) settle()
    if (state.active || cinematic.isActive) voice.update(dt)
    if (state.active) updateStatus()

    // Update living traffic, NPCs, beacons, and rain during walk, phone, and cinematic!
    const liveSim = state.mode === 'walk' || state.mode === 'phone' || state.mode === 'cinematic'
    if (liveSim) {
      const trafficAudio = traffic.update(dt, camera.position.x, camera.position.z, (dist) => {
        sound.play('horn', Math.min(0.16, 0.35 / Math.max(1.5, dist * 0.35)))
      })
      npcs.update(dt, camera.position.x, camera.position.z)
      landmarkAnim.update(worldTime)

      if (state.mode === 'cinematic') {
        cinematic.update(dt, motion.checked)
      }

      if (state.mode === 'walk') {
        let remaining = Math.min(0.3, dt)
        while (remaining > 0) {
          const part = Math.min(0.05, remaining)
          stepDist += player.update(part, motion.checked, (nx, nz) => traffic.isClearOfVehicles(nx, nz))
          remaining -= part
        }
        if (stepDist > 0.72) {
          sound.play('footstep')
          stepDist = 0
        }
        locate()
        if (now > noticeUntil) {
          if (nearestAnchor) {
            promptEl.textContent = nearestAnchor.id === 'home' ? 'E   ·   Open Blue Gate (Home)' : 'E   ·   ' + nearestAnchor.name
          } else if (nearestNpc) {
            promptEl.textContent = 'E   ·   Talk to ' + nearestNpc.name
          } else {
            promptEl.textContent = ''
          }
        }
      }

      sound.position(camera.position.x, camera.position.z, player.yaw, trafficAudio)
      phone3d.update(dt, state, camera.position.x, camera.position.z, player.speed, motion.checked)
      world.update(camera.position, getPreset(), dt)
    }

    if (liveSim || redraw) {
      if (useBloom()) composer.render()
      else renderer.render(scene, camera)
      redraw = false
    }
  })
}

run()
