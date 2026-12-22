import { defineBehavior } from '../core/registry'
import type { Person, Step, World } from '../core/types'
import { act, goToTile, store, work } from '../core/steps'
import { bounty, cellOf, claimed, isWater, learn, nearest, season, seasonProgress, speed, stock, tilesOf } from '../core/world'

const field = (w: World) => tilesOf(w, 'f').filter((i) => !isWater(w, i))
const ripe = (w: World) => field(w).filter((i) => w.crops[i] >= 1)
const bare = (w: World) => field(w).filter((i) => w.crops[i] === undefined)
const young = (w: World) => field(w).filter((i) => w.crops[i] < 0.9)
const sowing = (w: World) => (season(w) === 'spring' && seasonProgress(w) > 0.35) || (season(w) === 'summer' && seasonProgress(w) < 0.35)

/** Work along a short row of nearby tiles, then bring everything home. */
function row(me: Person, w: World, tiles: number[], count: number, mins: number, what: string): Step[] | null {
  const taken = claimed(w, me)
  const plan: Step[] = []
  let from = { x: me.x, y: me.y }
  for (let n = 0; n < count; n++) {
    const i = nearest(from, tiles, taken)
    if (i === null) break
    taken.add(i)
    plan.push(goToTile(i), work(mins * speed(me, 'farm'), 'swing', i), act(what, i))
    from = cellOf(i)
  }
  return plan.length ? [...plan, ...store()] : null
}

const work_ = { tags: ['work', 'outdoors', 'farm'], stages: ['teen', 'adult', 'mature', 'elder'] as const }

defineBehavior({
  id: 'harvest', ...work_, stages: [...work_.stages], icon: 'wheat',
  score: (_me, w) => (ripe(w).length ? 0.72 : 0),
  plan: (me, w) => row(me, w, ripe(w), 4, 70, 'reap'),
  acts: {
    reap(me, w, i: number) {
      if (!(w.crops[i] >= 1)) return
      delete w.crops[i]
      me.carry.grain = (me.carry.grain ?? 0) + 2.1 * bounty(me, 'farm')
      w.modules.fields.reaped++
      learn(me, 'farm', 0.012)
    },
  },
})

defineBehavior({
  id: 'sow', ...work_, stages: [...work_.stages], icon: 'sprout',
  // With a full barn, there's no hurry.
  score: (_me, w) => (sowing(w) && bare(w).length ? (stock(w, 'grain') > 90 ? 0.35 : 0.7) : 0),
  plan: (me, w) => row(me, w, bare(w), 4, 45, 'sow'),
  acts: { sow(me, w, i: number) { w.crops[i] ??= 0; learn(me, 'farm', 0.008) } },
})

defineBehavior({
  id: 'tend', ...work_, stages: [...work_.stages], icon: 'sprout',
  score: (_me, w) => (season(w) === 'summer' && young(w).length ? 0.42 : 0),
  plan: (me, w) => row(me, w, young(w), 3, 25, 'weed'),
  acts: { weed(me, w, i: number) { if (w.crops[i] < 1) w.crops[i] = Math.min(1, w.crops[i] + 0.03); learn(me, 'farm', 0.005) } },
})
