import { noise, span } from '../core/rng'
import { H, TOP, W, at, type Cell } from '../wonders/land'
import { fireproof, ignite } from './blaze'
import { WALLED, YEAR, frost, planOf as greenPlan } from './green'
import { planOf as magmaPlan } from './magma'
import { planOf as pollutedPlan } from './polluted'
import { fortsOf, within } from './fort'
import { paved } from './golden'
import { planOf as seaPlan } from './sea'
import { DAY, ageOf, crop, living, once, say, snow, sow, troubled, type House, type Valley } from './sim'

/**
 * Winter, the same in every age: snow lies on everything, people keep fires
 * that hold it back from the fields, and dry ground around a fire can burn.
 * What's decided here is where the fires are and what the cold kills. The
 * clearing, building and playing is up to the people on the map.
 */
export interface Winter {
  from: number
  /** Bonfires beside the fields: which tile, and since when. */
  fires: { i: number; from: number }[]
  /** Where the big tree with the lanterns stands, if there's one this year. */
  tree: number | null
  /** Hours when a fire gets away from them. */
  sparks: number[]
  /** Has the frost had what grows outside the circles? */
  bitten: boolean
}
/** How far from a bonfire the ground stays bare, in tiles. */
export const WARM = 2.6
/** It has to be this white before anyone lights a fire. */
const COLD = 0.3
/** How long a snowfall takes to cover the ground, and how long it lies. In the sand it's gone within a day. */
const LIES = { sand: [9, 11], town: [14, 34] }

/** How much of the ground is white, from 0 to 1, whatever brought the snow. */
export const cover = (v: Valley, hour = v.hour) => Math.max(snow(v, hour), frost(v, hour))
/** How warm the bonfires keep this place: above 0, no snow stays there. */
export function warmth(v: Valley, x: number, y: number): number {
  let best = -9
  for (const f of v.winter?.fires ?? []) if (v.hour > f.from) best = Math.max(best, WARM - span((f.i % W) - x, Math.floor(f.i / W) - y))
  return best
}
export const thawed = (v: Valley, i: number) => warmth(v, i % W, Math.floor(i / W)) > 0
/** Was this tile of a field killed by the frost since it was last sown? */
export const bitten = (v: Valley, i: number, sown: number) => !!v.nipped?.some((s) => s[0] === i && s[1] >= sown)
/** A copy runs slower while there's snow, so that it can be seen. */
export const lull = (v: Valley) => (cover(v) > 0.05 ? 0.24 : 1)

/** Snow that comes with the year, in the ages that have no other. The green age has its own. */
export function season(v: Valley) {
  if (v.cold || v.founded === null || v.empty !== null || !(v.sea || v.magma || v.polluted)) return
  const days = (v.hour - v.founded) / DAY
  const year = Math.floor(days / YEAR)
  const day = days - year * YEAR
  if (days < 5 || day < 5.4 || day > 6.4 || noise(v.seed, 'white', year) > 0.85 || troubled(v) || (v.groaned !== null && v.fell === null)) return
  if (v.winter && v.hour - v.winter.from < 5 * DAY) return
  flurry(v, true)
}
export const begins = (v: Valley) => say(v, 'It begins to snow', v.cold!.gentle ? 'good' : 'sad')
/** It snows. `gentle` is a winter to be out in, and otherwise it's a blizzard. */
export function flurry(v: Valley, gentle: boolean, deadly = false, wait = false) {
  const sand = !(v.sea || v.magma || v.polluted || v.wild)
  const [rise, long] = sand ? LIES.sand : LIES.town
  // Whoever isn't going to last needs a longer storm.
  // In the sand it comes overnight, and they wake up to it.
  const from = sand && wait ? v.hour + ((21 + DAY - (v.hour % DAY)) % DAY) : v.hour
  const peak = from + (deadly ? 20 : rise)
  v.cold = { from, peak, to: peak + (deadly ? 34 : long + Math.floor(noise(v.seed, v.hour, 'lies') * long * 0.4)), deadly, ...(gentle ? { gentle } : {}) }
  if (from === v.hour) begins(v)
}

/** Tiles somebody has plans for, or that nothing can stand on. */
export function taken(v: Valley): Uint8Array {
  const out = fireproof(v)
  // In the golden city only the lawns are free.
  if (v.phase === 'gold' && ageOf(v) === 'land') for (let i = TOP * W; i < N; i++) if ((paved(v, i) ?? 'lawn') !== 'lawn') out[i] = 1
  const take = (x: number, y: number) => { if (x >= 0 && x < W && y >= TOP && y < H) out[at(x, y)] = 1 }
  const block = (x: number, y: number) => { for (let b = 0; b < 3; b++) for (let a = 0; a < 2; a++) take(x + a, y + b) }
  for (const h of v.houses) { const p = v.plots[h.plot]; block(p.x, p.y); for (const o of p.yard) take(o.x, o.y) }
  for (const c of (v.trails ?? []).flatMap((t) => t.cells)) take(...c)
  for (const t of v.wood?.trees ?? []) take(t.i % W, Math.floor(t.i / W))
  if (v.wood?.pile) for (const a of [0, 1]) take(v.wood.pile[0] + a, v.wood.pile[1])
  for (const c of [...v.farms.flatMap((f) => f.cells), ...v.canals.flat(), ...v.roads.flat(), ...v.lanes, ...v.graves, ...v.rubble]) take(...c)
  const plan = v.sea ? seaPlan(v) : v.magma ? magmaPlan(v) : v.polluted ? pollutedPlan(v) : v.wild ? greenPlan(v) : null
  if (plan) { block(plan.store.x, plan.store.y); take(...plan.pot) }
  if (v.wild) for (const f of fortsOf(greenPlan(v))) for (const c of f.wall) take(...c)
  for (let y = TOP; y < H; y++) { take(0, y); take(W - 1, y) }
  return out
}
const toHouse = (v: Valley, x: number, y: number) => Math.min(99, ...v.houses.map((h) => { const p = v.plots[h.plot]; return span(p.x + 0.5 - x, p.y + 0.5 - y) }))

/** Where this winter's bonfires go: one beside each field, two beside the big ones, as many as there are people to feed them. */
function kindlings(v: Valley): number[] {
  const shut = taken(v)
  const most = Math.min(v.sea || v.magma || v.polluted || v.wild ? 7 : 2, 1 + Math.floor(living(v).length / 9))
  const out: Cell[] = []
  for (const f of v.farms) {
    if (f.opened === null || f.weeds || v.hour - f.opened < 24) continue
    for (let n = 0; n < (f.cells.length > 6 ? 2 : 1) && out.length < most; n++) {
      let best: Cell | null = null
      let top = Infinity
      for (const [cx, cy] of f.cells) for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) {
        const [x, y] = [cx + a, cy + b]
        if (x < 0 || x >= W || y < TOP || y >= H || shut[at(x, y)] || out.some((o) => span(o[0] - x, o[1] - y) < 3)) continue
        // Close to all of the field, and not under anybody's eaves.
        const score = f.cells.reduce((m, c) => m + span(c[0] - x, c[1] - y), 0) / f.cells.length + Math.max(0, 2.6 - toHouse(v, x, y)) * 2 + noise(v.hour, 'pyre', x, y) * 0.5
        if (score < top) { top = score; best = [x, y] }
      }
      if (best) out.push(best)
    }
  }
  return out.map((c) => at(...c))
}
/** Open ground near the middle of town, for the tree. */
function green(v: Valley, fires: number[]): number | null {
  if (v.houses.length < 3 || noise(v.seed, v.hour, 'tree') > 0.85) return null
  const shut = taken(v)
  // In a war it goes inside the wall.
  const fort = v.wild?.fort ? fortsOf(greenPlan(v))[v.wild.fort.ring] : null
  if (v.wild && v.wild.war !== null && !fort) return null
  let best: number | null = null
  let top = Infinity
  for (let i = (TOP + 2) * W; i < N; i++) {
    const [x, y] = [i % W, Math.floor(i / W)]
    if ((fort && !within(fort, i)) || shut[i] || shut[i - W] || shut[i + 1] || shut[i - 1] || fires.some((f) => span((f % W) - x, Math.floor(f / W) - y) < 3.4)) continue
    const far = v.houses.map((h: House) => span(v.plots[h.plot].x + 0.5 - x, v.plots[h.plot].y + 0.5 - y)).sort((a, b) => a - b)
    const score = far.slice(0, 5).reduce((a, b) => a + b, 0) / Math.min(5, far.length) + noise(v.hour, 'spot', i) * 2
    if (score < top) { top = score; best = i }
  }
  return best
}
const N = W * H

/** One hour of it. */
export function winter(v: Valley) {
  if (v.nipped?.length) v.nipped = v.nipped.filter(([, hour]) => v.hour - hour < 20 * DAY)
  const deep = cover(v)
  const o = v.winter
  if (deep < COLD) {
    if (!o) return
    // What the frost took is sown again once the ground is soft.
    if (o.bitten) for (const f of v.farms) if (f.opened !== null && !f.weeds && f.cells.some((c) => bitten(v, at(...c), f.sown))) sow(f, v.hour + 1)
    v.winter = null
    return
  }
  if (!o) {
    if (v.empty !== null || !v.houses.length) return
    const fires = v.cold && !v.cold.gentle && v.cold.deadly ? [] : kindlings(v)
    const brief = v.hour + (v.cold ? (v.cold.to - v.hour) * 0.55 : 40)
    const first = v.hour + 9 + Math.floor(noise(v.seed, v.hour, 'gust') * Math.max(3, brief - v.hour - 9))
    // A handful of people have enough to cope with.
    const sparks = !fires.length || living(v).length < 20 || v.houses.length < 5 ? [] : [...(noise(v.seed, v.hour, 'gets away') < 0.8 ? [first] : []), ...(noise(v.seed, v.hour, 'again') < 0.4 ? [first + 20] : [])]
    v.winter = { from: v.hour, fires: fires.map((i, k) => ({ i, from: v.hour + 1 + k * 2 })), tree: green(v, fires), sparks, bitten: false }
    if (fires.length) once(v, `pyres${v.hour}`, 'Bonfires hold back the snow', 'good', 'bonfire')
    return
  }
  // Nobody is left to feed them.
  if (v.empty !== null) { o.fires = []; o.tree = null; return }
  if (deep > 0.7 && !o.bitten) {
    o.bitten = true
    const all = v.farms.filter((f) => f.opened !== null && !f.weeds).flatMap((f) => f.cells.filter((c, k) => typeof crop(v, f, k) === 'number'))
    const lost = all.filter((c) => !thawed(v, at(...c)))
    if (lost.length) {
      v.nipped = [...(v.nipped ?? []), ...lost.map((c): [number, number] => [at(...c), v.hour])]
      v.food = Math.max(Math.min(v.food, 2.2), v.food - (lost.length / all.length) * 0.7)
    }
  }
  // Nobody is careless while the wall is going up.
  const walls = !!v.wild && v.wild.war !== null && (!v.wild.fort || v.hour < v.wild.fort.since[v.wild.fort.ring] + WALLED + 12)
  if (o.sparks.includes(v.hour) && !v.blaze && o.fires.length && !walls) {
    // The one closest to somebody's house, more often than not.
    const near = [...o.fires].sort((a, b) => toHouse(v, a.i % W, Math.floor(a.i / W)) - toHouse(v, b.i % W, Math.floor(b.i / W)))
    ignite(v, near[Math.floor(noise(v.seed, v.hour, 'which') * noise(v.seed, v.hour, 'one') * near.length)].i)
  }
}
