import { findPath, walkable } from './path'
import { behaviors, defineStep } from './registry'
import type { Cell, Person, Step, World } from './types'
import { door, shelter } from './houses'
import { HEARTH, HOME, addGoods, at, cellOf, inMap, stage } from './world'

// The shared building blocks of every plan. Most new behaviors need no others.
export const goTo = (c: Cell, opts: { near?: boolean; claim?: boolean } = {}): Step =>
  ({ do: 'goTo', x: c.x, y: c.y, near: opts.near, claim: opts.claim ? at(c.x, c.y) : undefined })
export const goToTile = (i: number, near = false): Step => goTo(cellOf(i), { near, claim: true })
/** Stay busy for some minutes. `anim` is 'swing', 'sit' or 'stand'. */
export const work = (mins: number, anim = 'swing', claim?: number): Step => ({ do: 'work', mins: Math.max(1, Math.round(mins)), anim, claim })
/** Trigger one of the behavior's own named acts. */
export const act = (name: string, arg?: any): Step => ({ do: 'act', name, arg, claim: typeof arg === 'number' ? arg : undefined })
const AROUND = [[0, 1], [-1, 1], [1, 1], [-2, 1], [2, 1], [0, 2], [-1, 2], [1, 2], [2, 2], [-2, 2], [3, 1], [-3, 1], [3, 2], [-3, 2], [-1, 0], [-2, 0], [-1, -1], [1, -1], [0, 3], [1, 3]]
/** A place of one's own near the fire, or near the refuge when there is danger. */
export function campSpot(w: World, me: Person): Cell {
  const danger = w.situations.find((s) => s.id === 'danger' && s.x !== undefined)
  const c = danger ? { x: danger.x!, y: danger.y! } : HEARTH
  const free = AROUND.map(([x, y]) => ({ x: c.x + x, y: c.y + y })).filter((o) => inMap(o.x, o.y) && walkable(w, at(o.x, o.y)))
  return free.length ? free[w.people.indexOf(me) % free.length] : HOME
}
/** Home, or the nearest dry roof. With no roof at all, a bedroll by the fire. */
export function enterHome(me: Person, w: World): Step[] {
  const h = shelter(w, me)
  return h ? [goTo(door(h)), { do: 'enter' }] : [goTo(campSpot(w, me)), { do: 'store' }]
}
/** Everyone shares one shed. */
export const store = (): Step[] => [goTo(HOME), { do: 'store' }]

const PACE = { baby: 0, child: 20, teen: 20, adult: 18, mature: 16, elder: 11 }

defineStep({
  id: 'goTo',
  run(me, s, w) {
    if (!s.path) {
      s.path = findPath(w, me, { x: s.x, y: s.y }, s.near)
      if (!s.path) return 'failed'
    }
    if (stage(me, w) === 'baby') {
      // Babies are carried, which the view doesn't need to show.
      Object.assign(me, { x: s.x, y: s.y, walked: [] })
      return 'done'
    }
    if (me.inside && s.path.length) { me.inside = false; me.walked = [{ x: me.x, y: me.y }] }
    const go = s.path.splice(0, PACE[stage(me, w)] || 10)
    if (go.length) {
      if (!me.walked.length) me.walked = [{ x: me.x, y: me.y }]
      me.walked.push(...go)
      const end = go[go.length - 1]
      me.x = end.x
      me.y = end.y
    }
    return s.path.length ? 'running' : 'done'
  },
})
defineStep({ id: 'work', run: (_me, s) => (--s.mins > 0 ? 'running' : 'done') })
defineStep({
  id: 'act',
  run(me, s, w) {
    behaviors.get(me.behavior!)?.acts?.[s.name]?.(me, w, s.arg)
    return 'done'
  },
})
function putDown(me: Person, w: World) {
  for (const id in me.carry) addGoods(w, id, me.carry[id])
  me.carry = {}
}
defineStep({ id: 'store', run(me, _s, w) { putDown(me, w); return 'done' } })
defineStep({ id: 'enter', run(me, _s, w) { putDown(me, w); me.inside = true; return 'done' } })
