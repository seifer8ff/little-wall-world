import { defineBehavior } from '../core/registry'
import { rng } from '../core/rng'
import { act, goToTile, store, work } from '../core/steps'
import type { Person, World } from '../core/types'
import { HEARTH, H, W, bounty, claimed, dist, cellOf, isIce, isWater, learn, modified, nearest, skill, speed, tilesOf, waterLevel } from '../core/world'
import { foodStock } from '../systems/needs'

/** The dock, or in a great flood, open water close to home, from a boat. */
function spots(w: World, me: Person): number[] {
  const dock = tilesOf(w, 'd')
  if (waterLevel(w) < 12.5) return dock
  const out: number[] = []
  for (let i = 0; i < W * H; i++) if (isWater(w, i) && !isIce(w, i) && dist(cellOf(i), HEARTH) < 13 && (i + me.id) % 3 === 0) out.push(i)
  return out.length ? out : dock
}

// In winter they fish through a hole in the ice at the end of the dock.
defineBehavior({
  id: 'fish',
  tags: ['work', 'outdoors', 'food'],
  stages: ['teen', 'adult', 'mature', 'elder'],
  icon: 'fish',
  score: (_me, w) => Math.max(0.22, 0.78 - (foodStock(w) / Math.max(1, w.people.length)) * 0.16),
  plan(me, w) {
    const i = nearest(waterLevel(w) < 12.5 ? me : HEARTH, spots(w, me), claimed(w, me))
    return i === null ? null : [goToTile(i), work(80 * speed(me, 'fish'), 'stand', i), act('land'), ...store()]
  },
  acts: {
    land(me, w) {
      const r = rng(w, 'fish', me.id)
      const caught = r.chance(0.6 + 0.35 * skill(me, 'fish')) ? bounty(me, 'fish') * modified(w, 'fishing') : 0
      me.carry.fish = (me.carry.fish ?? 0) + caught
      learn(me, 'fish', 0.015)
    },
  },
})
