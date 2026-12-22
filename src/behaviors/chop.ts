import { defineBehavior } from '../core/registry'
import { act, goToTile, store, work } from '../core/steps'
import { HOME, claimed, isWater, learn, nearest, season, setTile, kind, speed, stock, tilesOf } from '../core/world'

/** How much wood feels like enough. The family lays in more before winter. */
const ENOUGH = { spring: 25, summer: 40, autumn: 75, winter: 45 }

defineBehavior({
  id: 'chop',
  tags: ['work', 'outdoors', 'wood'],
  stages: ['teen', 'adult', 'mature'],
  icon: 'log',
  score(_me, w) {
    const want = ENOUGH[season(w)]
    return stock(w, 'wood') >= want ? 0 : 0.3 + 0.55 * (1 - stock(w, 'wood') / want)
  },
  plan(me, w) {
    const i = nearest(HOME, tilesOf(w, 'T').filter((t) => !isWater(w, t)), claimed(w, me))
    if (i === null) return null
    return [goToTile(i, true), work(55 * speed(me, 'chop'), 'swing', i), act('fell', i), ...store()]
  },
  acts: {
    fell(me, w, i: number) {
      if (kind(w, i) !== 'T') return
      setTile(w, i, 's')
      me.carry.wood = (me.carry.wood ?? 0) + 4
      learn(me, 'chop', 0.02)
    },
  },
})
