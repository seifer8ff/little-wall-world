import { hash, noise } from '../core/rng'
import { H, TOP, W, at, type Cell } from '../wonders/land'
import { golden, type Golden } from './layout'
import { buildable, planOf as magmaPlan } from './magma'
import { planOf as pollutedPlan } from './polluted'
import { sunken } from './sand'
import { planOf as seaPlan } from './sea'
import { DAY, depth, once, rehome, sound, wet, type House, type Valley } from './sim'

/**
 * What the golden age builds, in every age that lays its town out anew. Each
 * of its houses is a house like any other, on a plot of its own, so whatever
 * can happen to a house can happen to these, and they're built again the same
 * way. Ground that's torn up is laid again too.
 */
export interface Lot {
  x: number
  y: number
  /** Exactly where it stands, which isn't always on a tile. */
  spot: Cell
  /** How far the golden city has to be along before it's begun. */
  step: number
  look: number
}
const HOUSE: Cell[] = [[0, 0], [1, 0], [0, 1], [1, 1]]
/** Days nothing goes wrong, so it can be seen finished, and days at the end when trouble comes faster than they can mend. */
export const QUIET = 8
export const LAST_DAYS = 6
/** The most of the houses that may be gone before anything else is allowed to happen. */
const ENOUGH = 0.2

const cities = new WeakMap<Valley, Golden>()
/** The golden city beside the pyramid. It goes around the graves there were when it was planned. */
export function cityOf(v: Valley): Golden {
  let g = cities.get(v)
  if (!g) cities.set(v, (g = golden(v.seed, v.site, v.standing, v.graves.slice(0, v.kept ?? Math.min(v.graves.length, v.yard.length + 5)))))
  return g
}
/** What the city has on this tile by now, if it has got that far. */
export const paved = (v: Valley, i: number) => { const g = cityOf(v); return g.ring[i] <= v.rings ? g.tiles[i] : null }

const known = new WeakMap<Valley, Lot[]>()
function lotsOf(v: Valley): Lot[] {
  let all = known.get(v)
  if (!all) known.set(v, (all = plan(v)))
  return all
}
function plan(v: Valley): Lot[] {
  const lot = (x: number, y: number, step: number, look: number): Lot => ({ x: Math.max(0, Math.min(W - 2, Math.round(x))), y: Math.max(TOP, Math.min(H - 2, Math.round(y))), spot: [x, y], step, look })
  if (v.sea) return seaPlan(v).isles.flatMap((o, n) => o.homes.map(([a, b], k) => lot(o.x + a, o.y + b, v.sea!.turns[n] + 4, hash('house', n, k))))
  if (v.magma) return magmaPlan(v).homes.map(([x, y], k) => lot(x, y, v.magma!.raises[k], k))
  if (v.polluted) return pollutedPlan(v).rooms.flatMap((r, k) => r.homes.map(([x, y], n) => lot(x, y, v.polluted!.wakes[k] + 1.8, k * 2 + n + 1)))
  if (v.wild) return []
  return cityOf(v).things.filter((o) => o.what === 'house').map((o) => lot(o.x, o.y, o.ring + 0.6, o.look))
}
/** The golden house this plot is for, if it's for one. */
export const lotOf = (v: Valley, plot: number): Lot | undefined => (v.lots === undefined || plot < v.lots ? undefined : lotsOf(v)[plot - v.lots])

/** Where its doorstep is. */
export function doorOf(v: Valley, plot: number): Cell {
  const lot = lotOf(v, plot)
  const [x, y] = lot ? [Math.round(lot.spot[0] + 0.5), Math.floor(lot.spot[1] + 2.2)] : [v.plots[plot].x, v.plots[plot].y + 2]
  return [Math.min(W - 1, x), Math.min(H - 1, y)]
}

/** Marks all of it out, on the day the wonder is finished. */
export function markOut(v: Valley) {
  v.kept = Math.min(v.graves.length, v.yard.length + 5)
  v.stays = v.wild || v.polluted ? sound(v).map((h) => h.plot) : []
  cities.delete(v)
  known.delete(v)
  const all = lotsOf(v)
  if (!all.length) return
  v.lots = v.plots.length
  v.plots = [...v.plots, ...all.map(({ x, y }) => ({ x, y, yard: [] }))]
  v.paths = [...v.paths, ...all.map(() => [])]
}
/** For a world saved in the middle of a golden age, from before its houses had plots: they're all there already. */
export function adopt(v: Valley) {
  markOut(v)
  for (const plot of due(v)) if (!v.houses.some((h) => h.plot === plot)) v.houses.push({ plot, since: v.hour - 5 * DAY, worn: 0 })
  v.nextEvent = Math.max(v.nextEvent, v.hour + 2 * DAY)
}
/** Is it time for this old house to come down? */
function makesWay(v: Valley, h: House): boolean {
  if (v.lots === undefined || h.plot >= v.lots) return false
  const strip = (v.sea ?? v.magma)?.strip
  if (strip) return strip.some((s) => s.plot === h.plot && s.step <= v.rings)
  const p = v.plots[h.plot]
  return !v.polluted && HOUSE.some(([a, b]) => paved(v, at(p.x + a, p.y + b)) !== null)
}
/** The old town empties, a house at a time. What's left of each is gone from the books once it has surely been taken down. */
export function moveOut(v: Valley) {
  for (const h of v.houses) if (h.left === undefined && makesWay(v, h)) { h.left = v.hour; rehome(v, [h.plot]) }
  v.houses = v.houses.filter((h) => h.left === undefined || v.hour - h.left < 3 * DAY)
}
/** Every plot that should have a house on it by now. */
const due = (v: Valley) => [...(v.stays ?? []), ...(v.lots === undefined ? [] : lotsOf(v).map((_, k) => v.lots! + k).filter((k) => lotOf(v, k)!.step <= v.rings))]
/** The next golden house to build, or to build again. */
export function nextLot(v: Valley): number {
  const good = v.magma ? buildable(v) : () => true
  return due(v).find((k) => {
    const { x, y } = v.plots[k]
    return !v.houses.some((h) => h.plot === k || (Math.abs(v.plots[h.plot].x - x) < 2 && Math.abs(v.plots[h.plot].y - y) < 2 && h.left !== undefined && v.hour - h.left < 16)) && !sunken(v, k) && (!!v.sea || !wet(v, at(x, y + 1))) && HOUSE.every(([a, b]) => good(x + a, y + b))
  }) ?? -1
}
/** Has the golden city lost so much that they should be left in peace for a while? */
export function battered(v: Valley): boolean {
  const all = due(v)
  return all.filter((k) => !v.houses.some((h) => h.plot === k && !h.worn && h.burning === undefined)).length > all.length * ENOUGH
}

/** Ground that somebody has to lay again. */
export function tear(v: Valley, cells: number[]) {
  const old = (v.broken ?? []).filter(([, hour]) => v.hour - hour < 6 * DAY)
  const had = new Set(old.map(([i]) => i))
  const more = cells.filter((i) => !had.has(i))
  v.broken = [...old, ...more.map((i): [number, number] => [i, v.hour])]
  return more.length
}
/** High water lifts the paving wherever it stands deep. */
export function washOut(v: Valley) {
  const gone = Array.from({ length: W * (H - TOP) }, (_, k) => k + TOP * W).filter((i) => /avenue|plaza/.test(paved(v, i) ?? '') && depth(v, i) > 0.3 && noise(v.hour, 'lifts', (i % W) >> 1, Math.floor(i / W) >> 1) < 0.6)
  if (tear(v, gone) > 2) { once(v, `streets${v.hour}`, 'The water tears up the streets', 'bad'); once(v, `relay${v.hour}`, 'They lay the streets again', 'good', `relaid:${v.hour}`) }
}
