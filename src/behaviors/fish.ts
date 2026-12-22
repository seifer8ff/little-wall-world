import { defineBehavior } from '../core/registry'
import { rng } from '../core/rng'
import { act, goToTile, store, work } from '../core/steps'
import { claimed, learn, nearest, skill, speed, tilesOf } from '../core/world'
import { foodStock } from '../systems/needs'

// In winter they fish through a hole in the ice at the end of the dock.
defineBehavior({
  id: 'fish',
  tags: ['work', 'outdoors', 'food'],
  stages: ['teen', 'adult', 'mature', 'elder'],
  icon: 'fish',
  score: (_me, w) => Math.max(0.22, 0.75 - foodStock(w) * 0.03),
  plan(me, w) {
    const i = nearest(me, tilesOf(w, 'd'), claimed(w, me))
    return i === null ? null : [goToTile(i), work(80 * speed(me, 'fish'), 'stand', i), act('land'), ...store()]
  },
  acts: {
    land(me, w) {
      const r = rng(w, 'fish', me.id)
      me.carry.fish = (me.carry.fish ?? 0) + (r.chance(0.55 + 0.35 * skill(me, 'fish')) ? 1 : 0)
      learn(me, 'fish', 0.015)
    },
  },
})
