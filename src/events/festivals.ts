import { GOODS } from '../content/goods'
import { defineEvent } from '../core/registry'
import { hours } from '../core/time'
import type { World } from '../core/types'
import { HEARTH, present, stock } from '../core/world'

/** Everyone brings something to the table. */
function share(w: World) {
  const foods = Object.keys(GOODS).filter((id) => GOODS[id].food)
  const total = foods.reduce((n, id) => n + stock(w, id), 0)
  const part = Math.min(1, (present(w).length * 0.35) / Math.max(1, total))
  for (const id of foods) w.goods[id] = stock(w, id) * (1 - part)
  for (const p of present(w)) p.hunger = Math.max(0, p.hunger - 0.6)
}
const feast = (id: string, text: string, cue: string) =>
  defineEvent({
    id,
    scale: 'minor',
    // The festivals system chooses the day, not chance.
    when: () => false,
    weight: () => 0,
    cooldown: 0,
    phases: [{ id: 'feast', lasts: hours(3), cue, situation: ['gathering', 1], announce: { text, kind: 'good', importance: 2, at: id === 'lantern-night' ? { x: 26, y: 14 } : HEARTH }, remember: `feast:${id}`, enter: share }],
  })

feast('planting-feast', 'The planting feast', 'feast')
feast('midsummer', 'The midsummer fire', 'bonfire')
feast('harvest-supper', 'The harvest supper', 'feast')
feast('lantern-night', 'Lanterns for the dead', 'lanterns')
