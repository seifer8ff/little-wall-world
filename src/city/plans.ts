import type { Cell } from './land'
import type { Store } from './hearth'
import { layGround } from './layout'
import { planOf as green } from './green'
import { planOf as magma } from './magma'
import { planOf as polluted } from './polluted'
import { planOf as sea } from './sea'
import type { Valley } from './sim'

/** What there is a plan for in every age. On the first map it's fitted in around the houses: see `hearth.ts`. */
export interface Plan { plots?: { x: number; y: number }[]; pot: Cell; store: Store }
export const planFor = (v: Valley): Plan | null => (v.sea ? sea(v) : v.magma ? magma(v) : v.polluted ? polluted(v) : v.wild ? green(v) : v.hearth ?? null)
/** Is this valley still laid out the way its plan says? If the rules for laying it out have changed, a world that was begun by the old ones can't go on. */
export function fits(v: Valley): boolean {
  const plots = planFor(v)?.plots ?? layGround(v.seed, v.arid && v.old ? v.old : undefined).plots
  return plots.length <= v.plots.length && plots.every((p, k) => p.x === v.plots[k].x && p.y === v.plots[k].y)
}
