import { noise, span } from '../core/rng'
import { H, TOP, W, at, ring, route, type Cell } from '../wonders/land'
import { laySea, struck, tip, type SeaPlan } from './sea-plan'
import { drawn, shred, type Perils } from './perils'
import { DAY, LASTS, LONG, blank, living, say, once, roll, sound, type Person, type Spell, type Valley } from './sim'

/** What the age of water has that the age before it didn't. */
export interface Sea extends Perils {
  /** Every plank tile there should be, and the hour it was decided on, in the order they're laid. */
  planks: [number, number][]
  /** Those who go somewhere else, and when they set out. */
  left: { id: number; hour: number }[]
  gale: Spell | null
  /** Planks the last storm broke. */
  torn: number[]
  /** When work on each garden island began. */
  begun: (number | null)[]
  /** In golden times: at which step each island is begun, each house taken down, and each garden and the fire taken up. */
  turns: number[]
  strip: { plot: number; step: number }[]
  /** How far the sea has run out, from 0 to 1. */
  dry: number
  /** Corners of the houses under it, if it came after the polluted age. Otherwise there's a golden city down there. */
  drowned?: Cell[]
}
/** Steps in turning the town into gardens. */
export const STEPS = 9
/** How many of them are begun in three days. */
export const BRISK = 1.55

export const planOf = (v: Valley): SeaPlan => laySea(v.seed, v.old!)

/** The age of water begins with whoever is left on the pyramid, or on the rafts beside a broken bubble. */
export function newSea(from: Valley): Valley {
  const old = { ...from.site }
  const plan = laySea(from.seed, old)
  const hour = DAY + (from.hour % DAY)
  const v = blank(from.seed, plan, hour)
  const shift = hour - from.hour
  // Everyone keeps their own face and age.
  v.people = living(from).map((p): Person => ({ id: p.id, born: p.born + shift, home: 0 }))
  v.born = from.born
  v.old = old
  v.standing = [old]
  v.fallen = 0.04
  v.peak = 5
  v.founded = hour
  v.sea = { planks: plan.start.map((c): [number, number] => [at(...c), hour]), left: [], gale: null, torn: [], begun: plan.isles.map(() => null), turns: [], strip: [], dry: 0 }
  if (from.polluted) v.sea.drowned = from.houses.map((h): Cell => [from.plots[h.plot].x, from.plots[h.plot].y])
  v.nextEvent = hour + Math.round((6 + noise(v.seed, 'early') * 1.4) * DAY)
  return v
}
/** For the sped-up copy, which can begin at the age of water. */
export function castaways(from: Valley): Valley {
  const v = from
  v.people = Array.from({ length: 16 }, (_, id) => ({ id, home: 0, born: v.hour - Math.round((6 + noise(v.seed, 'age', id) * 11) * LONG * DAY) }))
  v.born = 16
  return newSea(v)
}
/** How many stay behind at the pyramid. */
const STAY = 5
/** On the first morning, all but a handful sail on. */
export function parting(v: Valley) {
  const since = v.hour - v.founded!
  if (since === 5 && living(v).length > STAY) {
    // The young ones stay.
    const go = [...living(v)].sort((a, b) => a.born - b.born || a.id - b.id).slice(0, living(v).length - STAY)
    depart(v, go)
    say(v, `Some sail on. ${['Nobody stays', 'One stays', 'Two stay', 'Three stay', 'Four stay', 'Five stay'][living(v).length]}`, 'good', 'sail')
  }
  return since > 5
}
function depart(v: Valley, go: Person[]) {
  for (const p of go) { v.people[v.people.indexOf(p)] = null; v.sea!.left.push({ id: p.id, hour: v.hour }) }
  v.sea!.left = v.sea!.left.filter((o) => v.hour - o.hour < DAY)
  while (v.people.length && v.people[v.people.length - 1] === null) v.people.pop()
}

/** Decides on more planks. Those already there are left as they are. */
export function lay(v: Valley, cells: Cell[], hour = v.hour) {
  const there = new Set(v.sea!.planks.map((p) => p[0]))
  for (const c of cells) if (!there.has(at(...c))) { there.add(at(...c)); v.sea!.planks.push([at(...c), hour]) }
}
/** A house needs something to stand on, and a way to get to it. */
export function deck(v: Valley, plot: number) {
  lay(v, [...v.paths[plot], ...planOf(v).decks[plot]].filter((c) => v.fell === null || !struck(v.old!, ...c)))
  reach(v)
}

// ---- Storms -----------------------------------------------------------------
export const galing = (v: Valley) => !!v.sea?.gale && v.hour >= v.sea.gale.from && v.hour < v.sea.gale.to
/** How hard it's blowing, from 0 to 1. */
export function blow(v: Valley): number {
  const s = v.sea?.gale
  if (!s || v.hour < s.from || v.hour >= s.to) return 0
  return v.hour < s.peak ? (v.hour - s.from) / (s.peak - s.from) : Math.min(1, (s.to - v.hour) / ((s.to - s.peak) * 0.5))
}
export function gale(v: Valley) {
  v.sea!.gale = { from: v.hour, peak: v.hour + 14, to: v.hour + 32, deadly: false }
  v.sea!.torn = []
  say(v, 'A storm is coming', 'water')
}
/** The longest stretch of walkway that no house stands on. */
function pier(v: Valley): number[] {
  const plan = planOf(v)
  const there = new Set(v.sea!.planks.map((p) => p[0]))
  const solid = new Set([...plan.decks.flat(), ...plan.start].map((c) => at(...c)))
  let best: number[] = []
  let run: number[] = []
  for (const h of v.houses) {
    run = []
    for (const c of [...v.paths[h.plot], [-1, -1] as Cell]) {
      const i = c[0] < 0 ? -1 : at(...c)
      if (i >= 0 && there.has(i) && !solid.has(i)) { run.push(i); continue }
      if (run.length > best.length) best = run
      run = []
    }
  }
  return best.slice(0, 6)
}
export function storm(v: Valley) {
  const s = v.sea!.gale
  if (!s) return
  if (v.hour === s.peak && v.phase === 'gold') {
    // It eats into the garden that lies farthest out.
    const all = planOf(v).isles.filter((o, n) => n !== planOf(v).grave && v.hour > begins(v, n) + 3 * DAY)
    const c = v.site
    if (all.length) { const o = all.reduce((a, b) => (span(b.x - c.x, b.y - c.y) > span(a.x - c.x, a.y - c.y) ? b : a)); shred(v, 'The storm eats into a garden', (x) => (x + 0.5 > o.x) === (roll(v, 'side') < 0.5), new Set(o.cells.map((q) => at(...q)))) }
  } else if (v.hour === s.peak) {
    const broken = pier(v)
    if (broken.length > 1) {
      v.sea!.torn = broken
      v.sea!.planks = v.sea!.planks.filter((p) => !broken.includes(p[0]))
      say(v, 'The storm breaks a pier', 'bad', 'torn')
    }
  }
  if (v.hour === s.peak + 5 && sound(v).length > 5 && roll(v, 'house') < 0.4) {
    // The house farthest out, never one that has just been built.
    const c = v.plots[0]
    const h = sound(v).filter((o) => o.burning === undefined && v.hour - o.since > 2 * DAY).reduce((a, b) => (span(v.plots[b.plot].x - c.x, v.plots[b.plot].y - c.y) > span(v.plots[a.plot].x - c.x, v.plots[a.plot].y - c.y) ? b : a), sound(v)[0])
    h.burning = v.hour
    v.washed = [...v.washed.filter((o) => v.hour - o.hour < 3 * DAY), { plot: h.plot, hour: v.hour }]
    say(v, 'A house is washed away', 'water')
  }
  if (v.hour === s.to) {
    lay(v, v.sea!.torn.map((i): Cell => [i % W, Math.floor(i / W)]))
    say(v, 'The storm blows over', 'good')
    if (v.sea!.torn.length && v.phase !== 'gold') once(v, `mend${s.from}`, 'They mend the pier', 'good', 'mended')
  }
  if (v.hour > s.to + 2 * DAY) { v.sea!.gale = null; v.sea!.torn = [] }
}

// ---- The pyramid ------------------------------------------------------------
/** The planks it takes with it, and new walkways around the place for whoever they joined. */
export function wreck(v: Valley) {
  const old = v.old!
  v.sea!.planks = v.sea!.planks.filter(([i]) => !struck(old, i % W, Math.floor(i / W)))
  reach(v)
}
/** Everybody who is cut off gets a new walkway, by whatever way is open. */
function reach(v: Valley) {
  const plan = planOf(v)
  const houses = new Set(v.houses.flatMap((h) => { const p = v.plots[h.plot]; return [at(p.x, p.y), at(p.x + 1, p.y), at(p.x, p.y + 1), at(p.x + 1, p.y + 1)] }))
  const kept = new Set([...plan.first, plan.grave].flatMap((n) => plan.isles[n].cells).map((c) => at(...c)))
  const fields = new Set(v.farms.flatMap((f) => f.cells).map((c) => at(...c)))
  const hearth: Cell = plan.pot
  v.paths = [...v.paths]
  for (const h of v.houses) {
    const planks = new Set(v.sea!.planks.map((p) => p[0]))
    const door: Cell = [v.plots[h.plot].x, v.plots[h.plot].y + 2]
    // Is it still joined to the fire?
    const seen = new Set([at(...door)])
    const next = [at(...door)]
    for (let n = 0; n < next.length; n++) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const [x, y] = [(next[n] % W) + dx, Math.floor(next[n] / W) + dy]; if (x >= 0 && x < W && planks.has(at(x, y)) && !seen.has(at(x, y))) { seen.add(at(x, y)); next.push(at(x, y)) } }
    if (seen.has(at(...hearth))) continue
    const store = (x: number, y: number) => x >= plan.store.x && x < plan.store.x + 2 && y >= plan.store.y && y < plan.store.y + 2
    const way = route(v.seed, hearth, door, (x, y) => y <= TOP || y >= H || (v.fell !== null && struck(v.old!, x, y)) || tip(v.old!, x, y) || ring(v.site, x, y) <= 1 || houses.has(at(x, y)) || store(x, y) || kept.has(at(x, y)) || fields.has(at(x, y)), planks)
    if (!way) continue
    v.paths[h.plot] = way
    lay(v, way)
  }
}

// ---- The gardens ------------------------------------------------------------
/** While the ring goes up, they try out two islands. */
export function trials(v: Valley, built: number) {
  const plan = planOf(v)
  for (const [k, due] of [[0, 0.36], [1, 0.62]]) if (built > due && v.sea!.begun[plan.first[k]] === null) v.sea!.begun[plan.first[k]] = v.hour
  if (built > 0.36) once(v, 'weave', 'They weave a floating island', 'gold', `woven:${plan.first[0]}`)
  if (built > 0.45) once(v, 'bloom', 'The first garden blooms', 'gold', `bloom:${plan.first[0]}`)
}
/** The town comes down from its newest house to its oldest, and an island is begun as soon as there's nothing left where it goes. */
export function regarden(v: Valley) {
  const plan = planOf(v)
  const sea = v.sea!
  const order = [...v.houses].reverse()
  const LAST = STEPS - 2
  sea.strip = order.map((h, n) => ({ plot: h.plot, step: 1 + Math.floor((n / Math.max(1, order.length)) * (LAST - 1)) }))
  // What stands on each tile, and until which step.
  const until = new Float64Array(W * H)
  const hold = (c: Cell, step: number) => { until[at(...c)] = Math.max(until[at(...c)], step) }
  for (const [i] of sea.planks) until[i] = LAST
  for (const { step, tiles } of lifts(v)) for (const i of tiles) until[i] = step
  v.farms.forEach((f, n) => { if (f.opened !== null) for (const c of f.cells) hold(c, plucked(v, n)) })
  sea.turns = plan.isles.map((o, n) => (sea.begun[n] !== null ? 0 : Math.max(...o.cells.flatMap(([x, y]) => [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => (x + a >= 0 && x + a < W && y + b < H ? until[at(x + a, y + b)] : 0)))) + 0.3))
  // Not too many at once.
  const busy = new Map<number, number>()
  for (const n of plan.isles.map((_, k) => k).sort((a, b) => sea.turns[a] - sea.turns[b] || a - b)) {
    if (!sea.turns[n]) continue
    let t = Math.floor(sea.turns[n])
    while ((busy.get(t) ?? 0) >= 3 && t < LAST) t++
    busy.set(t, (busy.get(t) ?? 0) + 1)
    sea.turns[n] = Math.max(sea.turns[n], t + 0.3)
  }
}
/** At which step a floating garden is taken up. */
export const plucked = (v: Valley, n: number) => 1 + Math.floor((n / Math.max(1, v.farms.length)) * (STEPS - 3))
/** Which planks come up at each step: those that only that house, or one already gone, still needed. */
export function lifts(v: Valley): { step: number; plot: number; tiles: number[] }[] {
  const plan = planOf(v)
  const left = new Set(v.sea!.planks.map((p) => p[0]))
  const need = (plot: number) => [...v.paths[plot], ...plan.decks[plot]].map((c) => at(...c))
  const out: { step: number; plot: number; tiles: number[] }[] = []
  v.sea!.strip.forEach((s, n) => {
    const still = new Set([...v.sea!.strip.slice(n + 1).flatMap((o) => need(o.plot)), ...plan.start.map((c) => at(...c))])
    const tiles = need(s.plot).filter((i) => left.has(i) && !still.has(i))
    for (const i of tiles) left.delete(i)
    out.push({ ...s, tiles: [...new Set(tiles)] })
  })
  // The rafts they came on go last, with anything else that's left.
  out.push({ step: STEPS - 2, plot: -1, tiles: [...left] })
  return out
}

/** When work on an island is begun, if that has been decided. */
export function begins(v: Valley, n: number): number {
  const sea = v.sea!
  return sea.begun[n] ?? (sea.turns.length ? (v.phase === 'gold' ? v.since : v.since - LASTS.gold! * DAY) + (sea.turns[n] / BRISK + 0.1) * LONG * DAY : Infinity)
}
/** Every tile of the islands that have surely been planted by now. */
export const gardens = (v: Valley): number[] => (v.phase === 'gold' ? planOf(v).isles.flatMap((o, n) => (v.hour > begins(v, n) + 3 * DAY ? o.cells.map((c) => at(...c)) : [])) : [])

// ---- The sea runs out -------------------------------------------------------
/** When each tile falls dry, from 0 to 1. Some pools never do. */
export function shoal(v: Valley, i: number): number {
  const x = i % W
  const y = Math.floor(i / W)
  const smooth = (z: number, id: string) => {
    const [a, b] = [Math.floor(x / z), Math.floor(y / z)]
    const [p, q] = [x / z - a, y / z - b]
    const n = (c: number, d: number) => noise(v.seed, id, c, d)
    return (n(a, b) * (1 - p) + n(a + 1, b) * p) * (1 - q) + (n(a, b + 1) * (1 - p) + n(a + 1, b + 1) * p) * q
  }
  return 0.1 + ((y - TOP) / (H - TOP)) * 0.25 + smooth(4, 'shoal') * 0.75 + noise(v.seed, 'pool', i) * 0.05
}
export const bared = (v: Valley, i: number) => {
  if (!v.sea || i < TOP * W || (!v.sea.dry && !v.sea.wave)) return false
  const low = Math.max(v.sea.dry * 0.95, drawn(v, i))
  return low > 0 && low > shoal(v, i)
}
/** Is any of the sea bed bare, or about to be? */
export const ebbing = (v: Valley) => !!v.sea && (v.sea.dry > 0 || !!v.sea.wave)
/** How many have nowhere better to go, and are still here when the mountain wakes. */
const REMAIN = 7
/** They pack up and go, a few at a time. */
export function leave(v: Valley, days: number) {
  const people = living(v)
  const go = (stay: number) => { if (people.length > stay) depart(v, [...people].sort((a, b) => noise(v.seed, 'goes', a.id) - noise(v.seed, 'goes', b.id)).slice(0, people.length - stay)) }
  if (!people.length || v.hour % DAY < 5 || v.hour % DAY > 20) { if (days > 3.7) go(REMAIN); return }
  const f = Math.max(0, (days - 0.4) / 3)
  go(Math.max(REMAIN, Math.ceil(v.peak * (1 - f))))
}
