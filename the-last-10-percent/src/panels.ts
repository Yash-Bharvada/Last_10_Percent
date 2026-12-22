import { Journey, rules } from './game'
import type { LocationId } from './route'
import { anchors } from './route'
import type { NpcInteraction } from './npcs'

const panel = document.querySelector<HTMLElement>('#panel')!
const title = document.querySelector<HTMLElement>('#panel-title')!
const content = document.querySelector<HTMLElement>('#panel-content')!
const eyebrow = document.querySelector<HTMLElement>('#panel-caption')!
const phoneStatus = document.querySelector<HTMLElement>('#phone-status')!

const endings = {
  Connected: 'You recognised the blue gate with charge to spare. The phone can go back in your pocket.',
  Resourceful: 'The screen went dark. The shops, street signs and warm porch lights still led you home.',
  Late: 'Midnight passed before you reached the gate. A different turn or an earlier bus could change the journey.',
}

const button = (id: string, text: string, disabled = false) =>
  '<button data-action="' + id + '" ' + (disabled ? 'disabled' : '') + '>' + text + '</button>'
const back = () => button('leave', 'Back to street')
const paragraph = (copy: string) => '<p>' + copy + '</p>'

export function panelStatus(g: Journey) {
  phoneStatus.textContent = g.clock + '   ·   ' + Math.ceil(g.battery) + '% battery'
}

export function showPanel(g: Journey, activeNpc: NpcInteraction | null = null) {
  const show = g.mode === 'interaction' || g.mode === 'ended'
  panel.hidden = !show
  if (!show) return
  panel.className = g.mode
  panelStatus(g)
  phoneStatus.hidden = true

  const label = (small: string, big: string, body: string) => {
    eyebrow.textContent = small
    title.textContent = big
    content.innerHTML = body
  }

  if (g.mode === 'ended' && g.ending) {
    const stats = [
      ['Time', g.clock],
      ['Cash', '₹' + g.cash],
      ['Battery', Math.ceil(g.battery) + '%'],
      ['Directions asked', g.directions],
      ['Phone uses', g.uses],
    ]
    label(
      'END OF THE WALK',
      g.ending,
      paragraph(endings[g.ending]) +
        '<dl>' +
        stats.map(([a, b]) => '<div><dt>' + a + '</dt><dd>' + b + '</dd></div>').join('') +
        '</dl>' +
        button('restart', 'Walk again')
    )
    return
  }

  if (activeNpc) {
    label(activeNpc.role, activeNpc.name, paragraph('“' + activeNpc.line + '”') + back())
    return
  }

  const id = g.location as LocationId
  const anchor = anchors.find((a) => a.id === id)
  if (!anchor) return

  if (id === 'tea') {
    const line = g.sawBarrier
      ? '“Barricade blocked you? From Market Crossing go east to Lantern Lane, or head west past Shanti Medicals and slip north through Pharmacy Alley.”'
      : '“Looking for Blue Gate? Walk north to Market Crossing, turn right down East Bazaar past Jyoti Mobile, then go straight north up Lantern Lane.”'
    label(anchor.name, 'Anand · Tea Shopkeeper', paragraph(line) + back())
  } else if (id === 'pharmacy') {
    label(
      anchor.name,
      'Shanti Medicals · Pharmacist',
      paragraph(
        '“That narrow alley right next to my blue signboard goes north past the roadwork. Follow the hanging bulbs to North Ring Road, then head east to Lantern Lane.”'
      ) + back()
    )
  } else if (id === 'barrier') {
    label(
      'MG ROAD NORTH',
      'Road closed for metro work',
      paragraph(
        'Excavation and heavy barricades block MG Road north. Double back to Market Crossing: head east past Jyoti Mobile to Lantern Lane, or take Pharmacy Alley west.'
      ) + back()
    )
  } else if (id === 'bus' || id === 'kiosk') {
    const bus = id === 'bus'
    const service = bus ? rules.bus : rules.charge
    const line = bus
      ? '“Route 24 goes straight to Lantern Lane North stop for thirty rupees. From there Blue Gate is just up the road.”'
      : '“Twenty rupees gets you fifteen percent charge in ten minutes. Or just walk straight north up Lantern Lane to Blue Gate.”'
    label(
      anchor.name,
      bus ? 'Route 24 · Bus Conductor' : 'Jyoti · Charging Counter',
      paragraph(line) +
        paragraph('₹' + service.cash + ' · ' + service.minutes + ' minutes' + (bus ? '' : ' · +15% battery')) +
        (g.cash < service.cash ? paragraph('You only have ₹' + g.cash + '. The walking route is free.') : '') +
        button('buy', bus ? 'Pay and board' : 'Pay and charge', g.cash < service.cash) +
        back()
    )
  }
}
