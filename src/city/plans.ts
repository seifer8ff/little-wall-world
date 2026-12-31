import type { Cell } from './land'
import { layGround } from './layout'
import { planOf as green } from './green'
import { planOf as magma } from './magma'
import { planOf as polluted } from './polluted'
import { planOf as sea } from './sea'
import type { Valley } from './sim'

/** What the plan of every later age has, whatever else is in it. On the first map these are fitted in around the houses: see `home.ts`. */
export interface Plan { plots: { x: number; y: number }[]; pot: Cell; /** The corner of the store, which is two tiles wide and two deep. */ store: { x: number; y: number; w: number; h: number } }
export const planFor = (v: Valley): Plan | null => (v.sea ? sea(v) : v.magma ? magma(v) : v.polluted ? polluted(v) : v.wild ? green(v) : null)
/** Is this valley still laid out the way its plan says? If the rules for laying it out have changed, a world that was begun by the old ones can't go on. */
export function fits(v: Valley): boolean {
  const { plots } = planFor(v) ?? layGround(v.seed, v.arid && v.old ? v.old : undefined)
  return plots.length <= v.plots.length && plots.every((p, k) => p.x === v.plots[k].x && p.y === v.plots[k].y)
}
