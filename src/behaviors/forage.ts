import { defineBehavior } from '../core/registry'
import { act, goToTile, store, work } from '../core/steps'
import { HEARTH, bounty, cellOf, claimed, dist, isWater, learn, modified, nearest, season, speed, tilesOf } from '../core/world'
import { foodStock } from '../systems/needs'

// Berries grow among young trees and at the forest's edge.
defineBehavior({
  id: 'forage',
  tags: ['work', 'outdoors', 'food'],
  stages: ['teen', 'adult', 'mature', 'elder'],
  icon: 'basket',
  score(_me, w) {
    if (season(w) === 'winter') return 0
    const each = foodStock(w) / Math.max(1, w.people.length)
    return Math.max(season(w) === 'spring' ? 0.2 : 0.3, 0.7 - each * 0.14) * Math.min(1, modified(w, 'cropGrowth') + 0.3)
  },
  plan(me, w) {
    const places = [...tilesOf(w, 't'), ...tilesOf(w, 'T').filter((i) => i % 3 === w.time % 3)].filter((i) => !isWater(w, i) && dist(cellOf(i), HEARTH) > 4)
    const i = nearest(me, places, claimed(w, me))
    return i === null ? null : [goToTile(i, true), work(55 * speed(me, 'forage'), 'swing', i), act('pick'), ...store()]
  },
  acts: { pick(me) { me.carry.berries = (me.carry.berries ?? 0) + 0.8 * bounty(me, 'forage'); learn(me, 'forage', 0.018) } },
})
