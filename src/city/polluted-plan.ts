import { hash, noise, span } from '../core/rng'
import { H, TOP, W, at, ring, route, type Cell, type Field, type Plot, type Wonder } from '../wonders/land'
import { cut, edge, rim, type Bubble, type Lobe } from './bubble'
import type { Ground } from './layout'

/** A small bubble that will be built around a geyser, and joined to the first one. */
export interface Room {
  /** The tile its spring comes out of. */
  spring: Cell
  /** The stream that will run to it, from the water already there. */
  run: Cell[]
  /** Corners of the houses built in it, and a bed for vegetables. */
  homes: Cell[]
  bed: Cell[]
}
/** Something that grows: where its foot is, how big it gets, and which picture of its kind it has. */
export interface Growth { x: number; y: number; size: number; look: number; /** Berries, which people can eat. */ bush: boolean }
/** Where everything goes in the polluted age. */
export interface PollutedPlan extends Ground {
  /** The first bubble, then one part for each room, in the order they're built. */
  bubble: Bubble
  rooms: Room[]
  /** Which of the eight pairs of colors the poison has this time. */
  hue: number
  pot: Cell
  store: { x: number; y: number; w: number; h: number }
  /** The one clean spring there is at first, and the pond around it. */
  spring: Cell
  pond: Cell[]
  /** The tile inside the door, and the one outside it. */
  gate: [Cell, Cell]
  /** Where sand and stone are dug, and where glass is melted once the furnace is gone. */
  pit: Cell
  kiln: Cell
  /** Poison running from the furnace to the edge of the map. */
  river: Cell[]
  /** Houses from before the bubble come first in the plots. This is how many. */
  outside: number
  growth: Growth[]
  /** Where grass can be kept alive out in the poison: how far each reaches, and which houses are on it. */
  sites: Site[]
  /** Hours until the poison reaches a point. Around the spring it never does. */
  arrives: (x: number, y: number) => number
  /** The same, as if nothing were in its way. */
  front: (x: number, y: number) => number
  /** How far a point is from the shore of the lake the last geyser leaves. Under 0 is water. */
  lake: (x: number, y: number) => number
}
export interface Site { x: number; y: number; size: number; plots: number[]; bed: Cell[] }
const HOUSE: Cell[] = [[0, 0], [1, 0], [0, 1], [1, 1]]
const SIDES: Cell[] = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const GOODS = ['T4,28', '=crate', 'T8,28', '=sack', 'T4,28', 'T8,28']
const inside = (x: number, y: number) => x >= 0 && y >= TOP && x < W && y < H
const same = (a: Cell, b: Cell) => a[0] === b[0] && a[1] === b[1]
/** Smooth noise from the same exact arithmetic as everything else here. */
export function swell(id: string, x: number, y: number, z: number): number {
  const [a, b] = [Math.floor(x / z), Math.floor(y / z)]
  let [u, v] = [x / z - a, y / z - b]
  u = u * u * (3 - 2 * u)
  v = v * v * (3 - 2 * v)
  return (noise(id, a, b) * (1 - u) + noise(id, a + 1, b) * u) * (1 - v) + (noise(id, a, b + 1) * (1 - u) + noise(id, a + 1, b + 1) * u) * v
}

const plans = new Map<string, PollutedPlan>()
export function layPolluted(seed: number, old: Wonder): PollutedPlan {
  const key = `${seed}:${old.x},${old.y}`
  let plan = plans.get(key)
  if (!plan) {
    // Some come out cramped, so then it's worth another try.
    const roomy = (p: PollutedPlan) => (p.rooms.length < 2 ? -6 : 0) + (p.sites.filter((s) => s.plots.length > 1).length < 2 ? -5 : 0) + Math.min(12, p.plots.length) + Math.min(5, p.fields.length) + Math.min(4, p.rooms.length) * 3 - (p.roads[0].length < 3 ? 6 : 0)
    plan = planPolluted(seed, old)
    for (let n = 1; n < 10 && roomy(plan) < 24; n++) { const other = planPolluted(seed + n * 7919, old); if (roomy(other) > roomy(plan)) plan = other }
    plan.hue = seed % 8
    if (plans.size >= 40) plans.delete(plans.keys().next().value!)
    plans.set(key, plan)
  }
  return plan
}

// ---- The bubbles -----------------------------------------------------------------
const fits = (l: Lobe) => l.x - l.rx > 0.35 && l.x + l.rx < W - 0.35 && l.y - l.ry > TOP + 0.7 && l.y + l.ry < H - 0.45
/** The first bubble stands clear of the furnace, on whichever side has room. Now and then it has two parts. */
function layMain(seed: number, old: Wonder): Bubble {
  const how = cut(seed)
  let best: { b: Bubble; score: number } | null = null
  for (let k = 0; k < 260; k++) {
    const r = (id: string) => noise(seed, 'main', id, k)
    const rx = 5.8 + r('rx') * 2.5
    const l: Lobe = { x: 6 + r('x') * (W - 12), y: 13 + r('y') * 2.2, rx, ry: 4.2 + r('ry') * 0.8, h: rx * (0.78 + noise(seed, 'tall') * 0.12) }
    const lobes = [l]
    if (noise(seed, 'twin') < 0.3) { const way = r('way') < 0.5 ? -1 : 1; const s = 0.6 + r('small') * 0.15; lobes.push({ x: l.x + way * rx * 0.95, y: l.y + (r('dy') - 0.3) * 1.6, rx: rx * s, ry: l.ry * s, h: l.h * s }) }
    if (!lobes.every(fits)) continue
    const b: Bubble = { ...how, lobes }
    let clear = true
    let size = 0
    for (let y = TOP; y < H && clear; y++) for (let x = 0; x < W; x++) { const q = rim(b, x + 0.5, y + 0.5); if (q < 1.1 && ring(old, x, y) <= 1) { clear = false; break } if (q < 0.92) size++ }
    if (!clear) continue
    // Not at the very edge, where there'd be no room for more on that side.
    const score = Math.min(size, 86) * 0.12 + r('luck') * 5 - Math.abs(l.x - W / 2) * 0.12
    if (!best || score > best.score) best = { b, score }
  }
  if (best) return best.b
  const left = old.x + 4.5 > W / 2
  return { ...how, dents: [], lobes: [{ x: left ? 6.8 : W - 6.8, y: 14.2, rx: 6, ry: 4.6, h: 4.8 }] }
}
/** Geysers come up all around it, somewhere different every time, and each gets a bubble that just overlaps the first. */
function layRooms(seed: number, b: Bubble, shut: (x: number, y: number) => boolean): Lobe[] {
  const main = b.lobes
  const all: { l: Lobe; score: number }[] = []
  for (let k = 0; k < 900; k++) {
    const r = (id: string) => noise(seed, 'room', id, k)
    const rx = 3 + r('rx') * 2
    const l: Lobe = { x: 3.9 + r('x') * (W - 7.8), y: TOP + 3 + r('y') * (H - TOP - 5.5), rx, ry: rx * (0.56 + r('ry') * 0.08), h: rx * (0.72 + r('h') * 0.12) }
    if (!fits(l)) continue
    // Touching, but no more than that.
    const near = rim(b, l.x, l.y, main)
    if (near < 1.28 || near > 1.85) continue
    let [over, apart, clear] = [0, 0, true]
    for (let y = Math.floor(l.y - l.ry); y <= l.y + l.ry && clear; y++) for (let x = Math.floor(l.x - l.rx); x <= l.x + l.rx; x++) {
      if (!inside(x, y) || edge(b, l, x + 0.5, y + 0.5) >= 1.08) continue
      if (shut(x, y)) { clear = false; break }
      if (rim(b, x + 0.5, y + 0.5, main) < 0.95) over++; else apart++
    }
    if (!clear || over < 2 || over > apart * 0.5 || apart < 11) continue
    all.push({ l, score: r('luck') * 3 + apart * 0.05 })
  }
  const out: Lobe[] = []
  const most = 4 + Math.floor(noise(seed, 'rooms') * 3)
  for (const { l } of all.sort((p, q) => q.score - p.score)) {
    if (out.length >= most) break
    if (out.every((o) => span((o.x - l.x) / (o.rx + l.rx), (o.y - l.y) / (o.ry + l.ry)) > 0.8)) out.push(l)
  }
  return out
}

// ---- The ground --------------------------------------------------------------------
function planPolluted(seed: number, old: Wonder): PollutedPlan {
  const bubble = layMain(seed, old)
  const first = bubble.lobes.slice()
  const main = (x: number, y: number) => rim(bubble, x + 0.5, y + 0.5, first)
  const home = first[0]

  // ---- The river of poison, out of the furnace's door and away from the bubble.
  const mouth: Cell = [old.x + 4, old.y + 6]
  const exits: Cell[] = [...Array.from({ length: 12 }, (_, k): Cell => [1 + k * 3, H - 1]), [0, 10], [0, 16], [W - 1, 10], [W - 1, 16]]
  const rivers = exits.flatMap((to) => {
    if (main(...to) < 1.3) return []
    const path = route(seed + 5, mouth, to, (x, y) => !inside(x, y) || ring(old, x, y) === 0 || main(x, y) < 1.3, new Set())
    return path && path.length < 26 ? [{ path, score: noise(seed, 'river', ...to) * 14 - path.length }] : []
  }).sort((a, b) => b.score - a.score)
  const river = rivers[0]?.path ?? [mouth]
  const oozy = (x: number, y: number, far = 1) => river.some(([a, b]) => Math.abs(a - x) <= far && Math.abs(b - y) <= far)

  const door = Math.floor(home.x)
  let low = Math.floor(home.y)
  while (low < H - 2 && main(door, low + 1) < 1) low++
  const gate: [Cell, Cell] = [[door, low], [door, low + 1]]
  // The way out of the door is kept clear.
  bubble.lobes.push(...layRooms(seed, bubble, (x, y) => oozy(x, y) || (y > low - 1 && Math.abs(x - door) < 3)))
  const part = (n: number) => bubble.lobes[first.length + n]
  const whole = (x: number, y: number) => rim(bubble, x + 0.5, y + 0.5)

  const used = new Uint8Array(W * H)
  const free = (x: number, y: number) => inside(x, y) && !used[at(x, y)]
  const take = (x: number, y: number) => { if (inside(x, y)) used[at(x, y)] = 1 }
  /** Every corner of a tile this far inside the first bubble. */
  const deep = (x: number, y: number, far = 0.93) => rim(bubble, x + 0.15, y + 0.15, first) < far && rim(bubble, x + 0.85, y + 0.15, first) < far && rim(bubble, x + 0.15, y + 0.9, first) < far && rim(bubble, x + 0.85, y + 0.9, first) < far
  for (const [x, y] of river) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) take(x + a, y + b)
  for (let y = TOP; y < H; y++) for (let x = 0; x < W; x++) if (ring(old, x, y) === 0) take(x, y)
  for (const c of gate) take(...c)
  take(gate[0][0], gate[0][1] - 1)
  take(gate[1][0], gate[1][1] + 1)

  // ---- Water: a spring in the middle, a pond that spreads any way it likes, and streams to where the geysers will be.
  const spring: Cell = [Math.round(home.x - 1 + noise(seed, 'sx') * 2), Math.round(home.y - 1.5 + noise(seed, 'sy') * 1.4)]
  const pond: Cell[] = [spring]
  const size = 6 + Math.floor(noise(seed, 'pond') * 4)
  for (let n = 0; n < 200 && pond.length < size; n++) {
    const [x, y] = pond[Math.floor(noise(seed, 'from', n) * pond.length)]
    const [dx, dy] = SIDES[Math.floor(noise(seed, 'way', n) * 4)]
    const c: Cell = [x + dx, y + dy]
    if (free(...c) && deep(...c, 0.62) && !pond.some((o) => same(o, c)) && Math.abs(c[1] - spring[1]) < 3) pond.push(c)
  }
  for (const c of pond) take(...c)
  const wet = new Set(pond.map((c) => at(...c)))
  const runs = bubble.lobes.slice(first.length).map((l, n): { spring: Cell; run: Cell[] } | null => {
    const to: Cell = [Math.floor(l.x + (noise(seed, 'gx', n) - 0.5) * l.rx * 0.5), Math.floor(l.y + (noise(seed, 'gy', n) - 0.3) * l.ry * 0.5)]
    const from = [...wet].map((i): Cell => [i % W, Math.floor(i / W)]).reduce((a, b) => (span(b[0] - to[0], b[1] - to[1]) < span(a[0] - to[0], a[1] - to[1]) ? b : a))
    const own = (x: number, y: number) => rim(bubble, x + 0.5, y + 0.5, [...first, l])
    const path = route(seed + n * 31 + 3, from, to, (x, y) => !inside(x, y) || own(x, y) > 0.86 || gate.some((g) => span(g[0] - x, g[1] - y) < 2.3), wet)
    if (!path) return null
    const run = path.slice(1).filter((c) => !wet.has(at(...c)))
    for (const c of run) { wet.add(at(...c)); take(...c) }
    return { spring: to, run }
  })
  // A geyser no stream can reach isn't worth a bubble.
  for (let n = runs.length - 1; n >= 0; n--) if (!runs[n]) { runs.splice(n, 1); bubble.lobes.splice(first.length + n, 1) }

  // ---- Fields: beside the water inside, and out in the open before there's anything to fear.
  const fields: Field[] = []
  const beside = (x: number, y: number) => SIDES.some(([a, b]) => pond.some((c) => c[0] === x + a && c[1] === y + b)) || runs.some((r) => r!.run.some((c) => main(...c) < 0.9 && SIDES.some(([a, b]) => c[0] === x + a && c[1] === y + b)))
  const bed = (ok: (x: number, y: number) => boolean, w: number, h: number, good: (x: number, y: number) => number) => {
    let best: { x: number; y: number; score: number } | null = null
    for (let y = TOP + 1; y <= H - h; y++) for (let x = 0; x <= W - w; x++) {
      const cells = Array.from({ length: w * h }, (_, k): Cell => [x + (k % w), y + Math.floor(k / w)])
      if (!cells.every((c) => free(...c) && ok(...c))) continue
      const score = good(x, y) + noise(seed, 'bed', x, y, fields.length)
      if (!best || score > best.score) best = { x, y, score }
    }
    if (!best) return
    const { x, y } = best
    const cells = Array.from({ length: w * h }, (_, k): Cell => [x + (k % w), y + Math.floor(k / w)])
    for (const c of cells) take(...c)
    fields.push({ cells, canal: -1, reach: 0 })
  }
  const open = (x: number, y: number) => whole(x, y) > 1.12 && ring(old, x, y) > 1
  for (let n = 0; n < 3; n++) bed((x, y) => deep(x, y), 3, 1, (x, y) => ([0, 1, 2].filter((a) => beside(x + a, y)).length ? 6 : 0) - span(x + 1 - home.x, y - home.y) * 0.1)

  // ---- Two or three places outside where they'll keep the grass alive, each with room for a field and some houses.
  const sites: Site[] = []
  const on = (s: Site, x: number, y: number) => [[0, 0], [1, 0], [0, 1], [1, 1]].every(([a, b]) => span(x + a - s.x, (y + b - s.y) * 1.35) < s.size - 0.35)
  const tries: { s: Site; score: number }[] = []
  for (let k = 0; k < 260; k++) {
    const r = (id: string) => noise(seed, 'site', id, k)
    const s: Site = { x: 2.6 + r('x') * (W - 5.2), y: TOP + 2.8 + r('y') * (H - TOP - 5.4), size: 4.2 + r('size') * 1.2, plots: [], bed: [] }
    let room = 0
    for (let y = Math.max(TOP, Math.floor(s.y - 4)); y < Math.min(H, s.y + 4); y++) for (let x = Math.max(0, Math.floor(s.x - 6)); x < Math.min(W, s.x + 6); x++) if (free(x, y) && on(s, x, y) && open(x, y)) room++
    if (room >= 16) tries.push({ s, score: room * 0.4 + r('luck') * 5 - Math.max(0, span(s.x - home.x, s.y - home.y) - 11) * 0.3 })
  }
  for (const { s } of tries.sort((a, b) => b.score - a.score)) if (sites.length < 3 && sites.every((o) => span(o.x - s.x, (o.y - s.y) * 1.35) > o.size + s.size + 0.3)) sites.push(s)
  for (const s of sites) { const n = fields.length; for (const [w, h] of [[3, 2], [3, 1]]) if (fields.length === n) bed((x, y) => open(x, y) && on(s, x, y), w, h, (x, y) => span(x + 1.5 - s.x, y + 1 - s.y) * 0.7) }

  // ---- Where sand and stone come from, and the road to the door.
  const cuts: Cell[] = []
  for (let x = 1; x < W - 1; x++) if (free(x, TOP) && free(x, TOP + 1) && ring(old, x, TOP) > 1 && whole(x, TOP) > 1.15) cuts.push([x, TOP])
  let road: Cell[] = []
  for (const c of cuts.sort((a, b) => noise(seed, 'cut', a[0]) * 6 + Math.abs(a[0] - home.x) * 0.4 - noise(seed, 'cut', b[0]) * 6 - Math.abs(b[0] - home.x) * 0.4)) {
    const r = route(seed, c, gate[1], (x, y) => !inside(x, y) || whole(x, y) < 1.06 && !same([x, y], gate[1]) || oozy(x, y, 0) || ring(old, x, y) <= 0 || fields.some((f) => f.cells.some((o) => same(o, [x, y]))), new Set())
    if (r) { road = r; break }
  }
  if (!road.length) road = [gate[1]]
  for (const c of road) take(...c)
  const pit = road[0]
  const kiln = road.slice(Math.floor(road.length * 0.55)).flatMap(([x, y]) => SIDES.map(([a, b]): Cell => [x + a, y + b])).find((c) => free(...c) && open(...c)) ?? [gate[1][0] + 1, gate[1][1]]
  take(...kiln)

  // ---- Houses. A few out in the open first, and then as many as fit where the bubble will be.
  const plots: Plot[] = []
  const paths: Cell[][] = []
  const trodden = new Set(road.map((c) => at(...c)))
  const walls = new Set<number>()
  const water = new Set(wet)
  const blocked = (x: number, y: number) => !inside(x, y) || walls.has(at(x, y)) || water.has(at(x, y)) || ring(old, x, y) === 0 || oozy(x, y, 0) || fields.some((f) => f.cells.some((c) => c[0] === x && c[1] === y)) || same([x, y], kiln)
  /** The wall can only be passed at the door, from the day the first path is trodden. */
  const divide = (x: number, y: number) => { const q = main(x, y); return q > 0.95 && q < 1.12 && !same([x, y], gate[0]) && !same([x, y], gate[1]) }
  const settle = ([x, y]: Cell) => {
    const from: Cell = [x, y + 2]
    const own = new Set(HOUSE.map(([a, b]) => at(x + a, y + b)))
    const ends = plots.length ? plots.map((p): Cell => [p.x, p.y + 2]) : [gate[1]]
    const near = ends.reduce((a, b) => (span(b[0] - from[0], b[1] - from[1]) < span(a[0] - from[0], a[1] - from[1]) ? b : a))
    // Streams aren't there yet, but they will be. A path may cross one, and then there's a bridge.
    const way = route(seed, from, near, (a, b) => (blocked(a, b) && !(water.has(at(a, b)) && !pond.some((c) => same(c, [a, b])))) || own.has(at(a, b)) || divide(a, b), trodden)
    if (!way) return false
    plots.push({ x, y, yard: [] })
    paths.push(way)
    for (const [a, b] of HOUSE) { walls.add(at(x + a, y + b)); take(x + a, y + b) }
    for (const c of way) { trodden.add(at(...c)); take(...c) }
    return true
  }
  const places = (ok: (x: number, y: number) => boolean, gap: number) => {
    const out: Cell[] = []
    for (let y = TOP + 1; y < H - 2; y++) for (let x = 0; x < W - 1; x++) {
      if (!HOUSE.every(([a, b]) => free(x + a, y + b) && ok(x + a, y + b)) || walls.has(at(x, y + 2)) || walls.has(at(x + 1, y + 2)) || blocked(x, y + 2) || !ok(x, y + 2)) continue
      if (plots.every((p) => Math.abs(p.x - x) > gap || Math.abs(p.y - y) > gap || (gap > 2 && ((Math.abs(p.x - x) === gap && p.y !== y) || (Math.abs(p.y - y) === gap && p.x !== x))))) out.push([x, y])
    }
    return out
  }
  const build = (most: number, ok: (x: number, y: number) => boolean, gap: number, cost: (x: number, y: number) => number) => {
    while (plots.length < most) if (!places(ok, gap).map((c): [Cell, number] => [c, cost(...c)]).sort((a, b) => a[1] - b[1]).slice(0, 30).some(([c]) => settle(c))) break
  }
  const luck = (x: number, y: number) => noise(seed, 'next', x, y, plots.length) * 3.4
  for (const s of sites) { const had = plots.length; build(had + 4, (x, y) => open(x, y) && on(s, x, y), 2, (x, y) => span(x - gate[1][0], y - gate[1][1]) * 0.3 + luck(x, y)); for (let n = had; n < plots.length; n++) s.plots.push(n) }
  if (!plots.length) build(5, open, 3, (x, y) => (plots.length ? Math.min(...plots.map((o) => span(o.x - x, o.y - y))) : Math.abs(main(x, y) - 1.5) * 9) + span(x - home.x, (y - home.y) * 1.2) * 0.3 + luck(x, y) + (y > H - 5 ? 2 : 0))
  const outside = plots.length
  build(outside + 9, (x, y) => deep(x, y, 0.95), 2, (x, y) => span(x - home.x, (y - home.y) * 1.4) * 0.35 + luck(x, y) * 0.6)
  if (!plots.length) build(1, () => true, 3, luck)

  // ---- The fire and the store, inside, where they'll be wanted for longest.
  let pot: Cell = gate[0]
  let store = { x: gate[0][0], y: gate[0][1] - 2, w: 2, h: 2 }
  const spots: Cell[] = []
  for (let y = TOP; y < H; y++) for (let x = 0; x < W; x++) if (free(x, y) && deep(x, y)) spots.push([x, y])
  const middle: Cell = [gate[0][0], gate[0][1] - 2]
  const close = (list: Cell[], to: Cell) => list.reduce((a, b) => (span(b[0] - to[0], b[1] - to[1]) < span(a[0] - to[0], a[1] - to[1]) ? b : a))
  const yards = spots.filter(([x, y]) => HOUSE.every(([a, b]) => free(x + a, y + b) && deep(x + a, y + b)) && !walls.has(at(x, y + 2)) && inside(x, y + 2) && !water.has(at(x, y + 2)))
  if (yards.length) { const [x, y] = close(yards, middle); store = { x, y, w: 2, h: 2 } }
  for (const [a, b] of HOUSE) { take(store.x + a, store.y + b); walls.add(at(store.x + a, store.y + b)) }
  const rest = spots.filter((c) => free(...c))
  if (rest.length) pot = close(rest, [store.x, store.y + 2])
  take(...pot)

  // ---- Graves lie outside, together, where nothing will be built.
  const lawn: Cell[] = []
  for (let y = TOP + 1; y < H - 1; y++) for (let x = 0; x < W; x++) if (free(x, y) && open(x, y)) lawn.push([x, y])
  const village: Cell = plots.length ? [plots[0].x, plots[0].y] : gate[1]
  const thick = (c: Cell) => lawn.reduce((n, o) => n + (span(o[0] - c[0], o[1] - c[1]) < 2.6 ? 1 : 0), 0)
  const yard = lawn.length ? lawn.map((c): [Cell, number] => [c, thick(c) - Math.abs(span(c[0] - village[0], c[1] - village[1]) - 6) * 0.6]).reduce((a, b) => (b[1] > a[1] ? b : a))[0] : gate[1]
  const graves = [...lawn].sort((a, b) => span(a[0] - yard[0], a[1] - yard[1]) - span(b[0] - yard[0], b[1] - yard[1])).slice(0, 14)
  for (const c of graves.slice(0, 9)) take(...c)

  // ---- What will be built in each room.
  const rooms = runs.map((r, n): Room => {
    const l = part(n)
    const { spring: s, run } = r!
    const mine = (x: number, y: number) => [[0.15, 0.1], [0.85, 0.1], [0.15, 0.9], [0.85, 0.9]].every(([a, b]) => edge(bubble, l, x + a, y + b) < 0.93) && main(x, y) > 0.98 && !water.has(at(x, y))
    const taken = new Set<number>()
    const homes: Cell[] = []
    const order = Array.from({ length: W * H }, (_, i): Cell => [i % W, Math.floor(i / W)]).filter(([x, y]) => HOUSE.every(([a, b]) => mine(x + a, y + b)) && !water.has(at(x, y + 2)) && edge(bubble, l, x + 0.5, y + 2.4) < 0.97).sort((a, b) => noise(seed, 'home', n, ...a) - noise(seed, 'home', n, ...b))
    for (const [x, y] of order) if (homes.length < 2 && homes.every((h) => Math.abs(h[0] - x) > 2 || Math.abs(h[1] - y) > 2)) { homes.push([x, y]); for (let b = 0; b < 3; b++) for (let a = 0; a < 2; a++) taken.add(at(x + a, y + b)) }
    const beds = Array.from({ length: W * H }, (_, i): Cell => [i % W, Math.floor(i / W)]).filter(([x, y]) => [0, 1].every((a) => mine(x + a, y) && !taken.has(at(x + a, y)))).sort((a, b) => span(a[0] - s[0], a[1] - s[1]) - span(b[0] - s[0], b[1] - s[1]) || a[0] - b[0])
    return { spring: s, run, homes, bed: beds.length ? [beds[0], [beds[0][0] + 1, beds[0][1]]] : [] }
  })

  for (const s of sites) s.bed = Array.from({ length: W * H }, (_, i): Cell => [i % W, Math.floor(i / W)]).filter(([x, y]) => free(x, y) && on(s, x, y)).sort((a, b) => span(a[0] + 0.5 - s.x, a[1] + 0.5 - s.y) - span(b[0] + 0.5 - s.x, b[1] + 0.5 - s.y)).slice(0, 5)

  // Yards take what's left beside each house.
  for (const p of plots) for (let b = -1; b <= 2; b++) for (let a = -1; a <= 2; a++) {
    const [x, y] = [p.x + a, p.y + b]
    if (!free(x, y) || divide(x, y) || (b === 2 && a >= 0 && a < 2) || noise(seed, 'thing', x, y) > 0.22) continue
    take(x, y)
    p.yard.push({ x, y, what: GOODS[Math.floor(noise(seed, 'good', x, y) * GOODS.length)] })
  }

  // ---- Woods in clear groups outside, and a few trees within.
  const growth: Growth[] = []
  for (let y = TOP; y < H; y++) for (let x = 0; x < W; x++) {
    if (!free(x, y) || ring(old, x, y) <= 0) continue
    const [px, py] = [x + 0.3 + noise(seed, 'px', x, y) * 0.4, y + 0.8 + noise(seed, 'py', x, y) * 0.2]
    const q = main(x, y)
    if (Math.abs(q - 1) < 0.1) continue
    const wild = q > 1
    const chance = wild ? (swell(`wood${seed}`, x, y, 3.6) > 0.56 ? 0.62 : 0.07) : 0.2
    if (noise(seed, 'tree', x, y) > chance || growth.some((t) => span(t.x - px, (t.y - py) * 1.4) < 1.25)) continue
    const luck = noise(seed, 'big', x, y)
    growth.push({ x: px, y: py, size: wild ? (luck > 0.9 ? 34 : 20 + Math.floor(luck * 4) * 2) : 20, look: hash(seed, 'look', x, y) % 4, bush: noise(seed, 'bush', x, y) < (wild ? 0.3 : 0.4) })
  }

  // ---- The poison spreads from the furnace with one clear edge, and never gets to the spring.
  const [fx, fy] = [old.x + 4.5, old.y + 4]
  const front = (x: number, y: number) => 60 + Math.max(0, span(x - fx, (y - fy) * 1.25) - 4) * 22 + (swell('front', x, y, 3.2) - 0.5) * 40
  const arrives = (x: number, y: number) => (rim(bubble, x, y, first) < 1.02 ? Infinity : front(x, y))
  const lake = (x: number, y: number) => span((x - home.x) / 1.95, y - home.y) - 4.9 + (swell(`lake${seed}`, x, y * 1.2, 3.7) - 0.5) * 4.6 + (swell('shore', x, y, 2) - 0.5) * 0.9

  return {
    site: { kind: 'bubble', x: Math.max(0, Math.min(W - 8, Math.round(home.x - 4))), y: Math.round(home.y - 5) }, standing: [old], plots, paths, fields, canals: [], roads: [road], lanes: [], graves, sphinx: null,
    bubble, rooms, hue: 0, pot, store, spring, pond, gate, pit, kiln, river, outside, growth, sites, arrives, front, lake,
  }
}
