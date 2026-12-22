import { defineBehavior } from '../core/registry'
import { rng } from '../core/rng'
import { act, goToTile, work } from '../core/steps'
import { days } from '../core/time'
import { since } from '../core/world'

defineBehavior({
  id: 'grave',
  tags: ['outdoors', 'social'],
  stages: ['child', 'teen', 'adult', 'mature', 'elder'],
  icon: 'cross',
  score(me, w) {
    if (!w.graves.length) return 0
    const lost = me.memories['lost:someone']
    const grieving = lost !== undefined && w.time - lost < days(2) && (me.last.grave ?? -1e9) < lost
    if (grieving) return 0.7
    return since(me, 'grave', w) > days(4) ? 0.3 : 0
  },
  plan(me, w) {
    const fresh = w.graves[w.graves.length - 1]
    const lost = me.memories['lost:someone']
    const g = lost === fresh.died ? fresh : rng(w, 'grave', me.id).pick(w.graves)
    return [{ ...goToTile(g.tile, true), claim: undefined }, work(30, 'stand'), act('tended')]
  },
})
