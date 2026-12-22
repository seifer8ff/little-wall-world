import { defineBehavior } from '../core/registry'
import { rng } from '../core/rng'
import type { Cell, Person, World } from '../core/types'
import { walkable } from '../core/path'
import { goTo, work } from '../core/steps'
import { HEARTH, HOME, H, W, at, dist, height, hour, season, waterLevel } from '../core/world'

/** A random dry, open spot within reach. */
function spot(me: Person, w: World, center: Cell, reach: number, salt: number): Cell {
  const r = rng(w, 'spot', me.id, salt)
  for (let n = 0; n < 40; n++) {
    const c = { x: center.x + r.int(reach * 2 + 1) - reach, y: center.y + r.int(reach * 2 + 1) - reach }
    if (c.x < 0 || c.y < 0 || c.x >= W || c.y >= H || dist(c, center) > reach) continue
    const i = at(c.x, c.y)
    if (walkable(w, i) && height[i] > waterLevel(w) + 0.5 && w.crops[i] === undefined) return c
  }
  return HOME
}

defineBehavior({
  id: 'play',
  tags: ['outdoors', 'fun'],
  stages: ['child'],
  icon: 'star',
  score: (_me, w) => (season(w) === 'winter' ? 0.4 : 0.5),
  plan: (me, w) => [0, 1, 2, 3, 4, 5].flatMap((n) => [goTo(spot(me, w, HOME, 6, n)), work(1 + (n % 3), 'stand')]),
})

defineBehavior({
  id: 'rest',
  tags: ['home', 'social'],
  stages: ['child', 'teen', 'adult', 'mature', 'elder'],
  icon: 'fire',
  // The whole family drifts to the fire in the evening.
  score(_me, w) {
    const h = hour(w)
    return h > 18 && h < 21.5 ? 0.6 : 0.26
  },
  plan(me, w) {
    const r = rng(w, 'seat', me.id)
    const seats: Cell[] = [[20, 13], [21, 13], [22, 13], [23, 13], [21, 14], [22, 14], [23, 12], [19, 12]].map(([x, y]) => ({ x, y }))
    const free = seats.filter((s) => !w.people.some((p) => p !== me && !p.inside && p.x === s.x && p.y === s.y))
    return [goTo(r.pick(free.length ? free : seats)), work(20 + r.int(25), 'sit')]
  },
})

defineBehavior({
  id: 'stroll',
  tags: ['outdoors', 'fun'],
  stages: ['teen', 'adult', 'mature', 'elder'],
  icon: 'boot',
  score: (me, w) => 0.2 + 0.12 * rng(w, 'mood', me.id)(),
  plan: (me, w) => [0, 1, 2].flatMap((n) => [goTo(spot(me, w, n ? me : HEARTH, 9, n)), work(4 + n * 3, 'stand')]),
})
