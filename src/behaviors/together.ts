import { defineBehavior } from '../core/registry'
import { rng } from '../core/rng'
import { act, campSpot, goTo, work } from '../core/steps'
import { hours } from '../core/time'
import type { Cell } from '../core/types'
import { HEARTH, alive, hour, since, situation } from '../core/world'

/** Places around the fire, nearest first. */
const RING: Cell[] = [[0, 1], [-1, 1], [1, 1], [-2, 1], [2, 1], [0, 2], [-1, 2], [1, 2], [2, 2], [-2, 2], [3, 1], [-3, 1], [3, 2], [-3, 2]].map(([x, y]) => ({ x: HEARTH.x + x, y: HEARTH.y + y }))

// Weddings and festivals only raise 'gathering'. This is how people answer.
defineBehavior({
  id: 'gather',
  tags: ['social', 'home'],
  stages: ['child', 'teen', 'adult', 'mature', 'elder'],
  icon: 'cup',
  score: (_me, w) => situation(w, 'gathering') * 0.9,
  plan(me, w) {
    const wed = w.events.active.find((e) => e.id === 'wedding')?.data
    const guests = w.people.filter((p) => p.id !== wed?.a && p.id !== wed?.b)
    const n = me.id === wed?.a ? 0 : me.id === wed?.b ? 1 : (wed ? 2 : 0) + guests.indexOf(me)
    const r = rng(w, 'dance', me.id)
    const place = RING[n % RING.length]
    // Between songs, some change places.
    return [goTo(place), work(6 + r.int(8), 'dance')]
  },
})

defineBehavior({
  id: 'court',
  tags: ['social', 'outdoors'],
  stages: ['adult', 'mature'],
  icon: 'heart',
  score(me, w) {
    const love = alive(w, me.bond?.who ?? null)
    return love && !love.inside && me.bond!.warmth < 1 && hour(w) > 9 ? 0.74 * Math.min(1, since(me, 'court', w) / hours(3.5)) : 0
  },
  plan(me, w) {
    const love = alive(w, me.bond?.who ?? null)
    return love ? [goTo(love, { near: true }), work(35, 'stand'), act('woo')] : null
  },
  acts: {
    woo(me, w) {
      const love = alive(w, me.bond?.who ?? null)
      if (!me.bond || !love?.bond) return
      me.bond.warmth = love.bond.warmth = Math.min(1, me.bond.warmth + 0.17)
    },
  },
})

// Danger empties the houses. Everyone waits it out at the refuge.
defineBehavior({
  id: 'flee',
  tags: ['urgent'],
  stages: ['baby', 'child', 'teen', 'adult', 'mature', 'elder'],
  icon: 'boot',
  score: (_me, w) => situation(w, 'danger') * 0.94,
  plan: (me, w) => [goTo(campSpot(w, me)), work(25, 'sit')],
})
