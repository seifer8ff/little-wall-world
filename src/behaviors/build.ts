import { defineBehavior } from '../core/registry'
import { finish, houseById, homeless, middle, shelter, site, soundness, standing, tilesOfHouse, underWater } from '../core/houses'
import { act, goTo, work } from '../core/steps'
import type { House, World } from '../core/types'
import { movedIn } from '../systems/houses'
import { announce, cellOf, learn, season, skill, speed, stock } from '../core/world'

/** Wood kept back for the fire. */
const reserve = (w: World) => homeless(w) ? 0 : (season(w) === 'winter' ? 25 : season(w) === 'autumn' ? 14 : 5)
const corner = (h: House, n: number) => cellOf(tilesOfHouse(h)[h.w + (n % h.w)])

defineBehavior({
  id: 'build',
  tags: ['work', 'outdoors', 'home-making'],
  stages: ['teen', 'adult', 'mature'],
  icon: 'hammer',
  score(me, w) {
    const h = site(w)
    if (!h || underWater(w, h) || stock(w, 'wood') < reserve(w) + 2) return 0
    return homeless(w) ? 0.82 : shelter(w, me) ? 0.52 : 0.8
  },
  plan(me, w) {
    const h = site(w)!
    return [goTo(corner(h, me.id), { near: true }), act('fetch'), work(60 * speed(me, 'build')), act('raise', { id: h.id })]
  },
  acts: {
    fetch(me, w) {
      const wood = Math.min(2, stock(w, 'wood'))
      w.goods.wood -= wood
      me.memories['carrying:beam'] = wood
    },
    raise(me, w, a: { id: number }) {
      const h = houseById(w, a.id)
      if (!h || h.ruined || h.built >= 1) return
      h.built += ((h.w === 4 ? 1 / 24 : 1 / 16) * (me.memories['carrying:beam'] ?? 2)) / 2
      learn(me, 'build', 0.03)
      if (h.built < 0.999) return
      finish(w, h)
      movedIn(w, h)
      announce(w, { text: h.w === 4 ? 'The great house is done!' : 'A new house is done!', kind: 'good', importance: 2, at: middle(h) })
    },
  },
})

const shabby = (w: World) =>
  w.houses.filter((h) => standing(h) && !underWater(w, h) && h.emptySince === null && h.condition < soundness(h, w) * 0.72).sort((a, b) => a.condition - b.condition)[0]

defineBehavior({
  id: 'repair',
  tags: ['work', 'outdoors', 'home-making'],
  stages: ['teen', 'adult', 'mature', 'elder'],
  icon: 'hammer',
  score(_me, w) {
    const h = shabby(w)
    return h && stock(w, 'wood') > reserve(w) + 1 ? 0.62 - 0.25 * h.condition : 0
  },
  plan(me, w) {
    const h = shabby(w)
    return h ? [goTo(corner(h, me.id), { near: true }), work(50 * speed(me, 'build')), act('mend', { id: h.id })] : null
  },
  acts: {
    mend(me, w, a: { id: number }) {
      const h = houseById(w, a.id)
      if (!standing(h)) return
      w.goods.wood = Math.max(0, stock(w, 'wood') - 1)
      h.condition = Math.min(soundness(h, w), h.condition + 0.1 + 0.06 * skill(me, 'build'))
      learn(me, 'build', 0.02)
    },
  },
})
