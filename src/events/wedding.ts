import { defineEvent } from '../core/registry'
import { hours } from '../core/time'
import { HEARTH, alive, announce } from '../core/world'
import { marry } from '../systems/family'

// Started by the family system when two people are sure of each other.
defineEvent({
  id: 'wedding',
  scale: 'minor',
  when: () => false,
  weight: () => 0,
  cooldown: 0,
  phases: [
    {
      id: 'gather',
      lasts: hours(1.2),
      situation: ['gathering', 1],
      cue: 'feast',
      announce(w, e) {
        const a = alive(w, e.data.a)
        const b = alive(w, e.data.b)
        return a && b ? { text: `${a.name} weds ${b.name} today`, short: 'A wedding today', kind: 'good', importance: 2, who: [a.id, b.id], at: HEARTH } : null
      },
      exit(w, e) {
        const a = alive(w, e.data.a)
        const b = alive(w, e.data.b)
        if (!a || !b || a.spouse !== null || b.spouse !== null) return
        marry(w, a, b)
        announce(w, { text: `${a.name} and ${b.name} wed!`, short: 'A wedding in the valley', kind: 'good', importance: 3, who: [a.id, b.id], at: HEARTH })
      },
    },
    { id: 'dance', lasts: hours(2), situation: ['gathering', 1], cue: 'feast' },
  ],
})
