import { defineActor, defineEvent } from '../core/registry'
import { rng } from '../core/rng'
import { days, hours } from '../core/time'
import { W, at, daylight, inMap, isWater, kind, season } from '../core/world'

// The first event, and the smallest: it touches nothing, and only asks to be noticed.
defineEvent({
  id: 'birds',
  scale: 'ambient',
  when: (w) => season(w) !== 'winter' && daylight(w) > 0.9,
  weight: (w) => (season(w) === 'summer' ? 1 : 2.5),
  cooldown: days(1.2),
  phases: [
    {
      id: 'visit',
      lasts: hours(1.5),
      cue: 'birds',
      announce: (w) => ({
        text: { spring: 'The birds are back', summer: 'Birds in the valley', autumn: 'The birds fly south', winter: '' }[season(w)],
        kind: 'good', importance: 1,
      }),
      enter(w, e) {
        const r = rng(w, 'flock')
        e.data.at = { x: 6 + r.int(24), y: 8 + r.int(12) }
        const start = { x: r.chance(0.5) ? -2 : W + 1, y: 2 + r.int(8) }
        for (let n = 0; n < 9; n++) {
          const from = { x: start.x, y: start.y + (n % 4) }
          w.actors.push({ id: w.nextId++, kind: 'bird', event: 'birds', ...from, from, leaving: false, data: {} })
        }
      },
      tick(w, e) {
        // Now and then the whole flock lifts off and settles somewhere else.
        const r = rng(w, 'flock')
        if (r.chance(0.06)) e.data.at = { x: 4 + r.int(27), y: 7 + r.int(13) }
      },
    },
  ],
})

defineActor({
  id: 'bird',
  tick(a, w) {
    const r = rng(w, 'bird', a.id)
    if (a.leaving) {
      if (a.data.gone) { w.actors = w.actors.filter((o) => o !== a); return null }
      a.data.gone = true
      return { x: a.x < W / 2 ? -3 : W + 2, y: Math.max(0, a.y - 6) }
    }
    const goal = w.events.active.find((e) => e.id === a.event)?.data.at
    if (!goal) return null
    const far = Math.abs(a.x - goal.x) + Math.abs(a.y - goal.y) > 5
    if (!far && !r.chance(0.35)) return null
    for (let n = 0; n < 8; n++) {
      const c = { x: goal.x + r.int(7) - 3, y: goal.y + r.int(5) - 2 }
      if (inMap(c.x, c.y) && !isWater(w, at(c.x, c.y)) && !'MmVHSW'.includes(kind(w, at(c.x, c.y)))) return c
    }
    return null
  },
})
