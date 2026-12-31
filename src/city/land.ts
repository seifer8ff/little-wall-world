import { noise, span } from './rng'

/** Lays out an age: where the wonder goes, then a city around it, fields around that, and quarries at the end of the roads. */
export const W = 35
export const H = 22
/** The mountains fill everything above this row. */
export const TOP = 4
export type Cell = [number, number]

export type WonderKind = 'pyramid' | 'ring' | 'spires' | 'furnace' | 'angel' | 'tree' | 'bubble'
/** Size on the map, in tiles. */
export const SIZE: Record<WonderKind, [number, number]> = { pyramid: [8, 8], ring: [9, 6], spires: [9, 6], furnace: [9, 6], angel: [6, 6], tree: [9, 6], bubble: [8, 8] }
export interface Wonder { kind: WonderKind; x: number; y: number }
/** A house two tiles square, by its top left corner, with bits and pieces around it. */
export interface Plot { x: number; y: number; yard: { x: number; y: number; what: string }[] }
/** One people's quarter of the city. Its road runs from the quarry to the wonder. */
export interface Quarter { road: Cell[]; plots: Plot[]; fields: Field[] }
/** A field beside the lake, or beside a canal once it has been dug far enough to reach. */
export interface Field { cells: Cell[]; canal: number; reach: number }
/** Canals run outward from the lake. */
export interface City { quarters: Quarter[]; lanes: Cell[]; canals: Cell[][] }

export const at = (x: number, y: number) => y * W + x
const lake = (x: number, y: number) => ((x - 3) * (x - 3)) / 9 + ((y - 12) * (y - 12)) / 3 < 1.1
const LAKE = Uint8Array.from({ length: W * H }, (_, i) => (lake(i % W, Math.floor(i / W)) ? 1 : 0))
export const inLake = (x: number, y: number) => (x >= 0 && y >= 0 && x < W && y < H && Number.isInteger(x) && Number.isInteger(y) ? LAKE[y * W + x] === 1 : lake(x, y))
/** How many tiles there are, sky and all. */
export const N = W * H
export const cellOf = (i: number): Cell => [i % W, Math.floor(i / W)]
/** The tiles beside a tile. */
export const SIDES: Cell[] = [[1, 0], [-1, 0], [0, 1], [0, -1]]
/** The tiles a house stands on, from its corner. */
export const HOUSE: Cell[] = [[0, 0], [1, 0], [0, 1], [1, 1]]
/** Is this a tile of the map, below the sky? */
export const inside = (x: number, y: number) => x >= 0 && y >= TOP && x < W && y < H
const covers = (w: Wonder, x: number, y: number, edge = 0) => {
  const [a, b] = SIZE[w.kind]
  return x >= w.x - edge && x < w.x + a + edge && y >= w.y - edge && y < w.y + b + edge
}
const middle = (w: Wonder): Cell => [w.x + SIZE[w.kind][0] / 2 - 0.5, w.y + SIZE[w.kind][1] / 2 - 0.5]
/** Tiles from a wonder's walls: 1 is the yard right beside it. */
export function ring(o: Wonder, x: number, y: number): number {
  const [w, h] = SIZE[o.kind]
  return Math.max(o.x - x, x - (o.x + w - 1), o.y - y, y - (o.y + h - 1), 0)
}
const between = (a: Cell, b: Cell) => span(a[0] - b[0], a[1] - b[1])

const clearFor = (x: number, y: number, w: number, h: number, standing: Wonder[]) => {
  if (x < 1 || y < TOP || x + w > W - 1 || y + h > H - 1) return false
  for (let b = y; b <= y + h; b++) for (let a = x; a < x + w; a++) if (inLake(a, b) || standing.some((o) => covers(o, a, b, 1))) return false
  return true
}
/** Is there still a gap big enough for the biggest wonder? */
function roomLeft(standing: Wonder[]) {
  for (let y = TOP; y < H - 8; y++) for (let x = 1; x < W - 9; x++) if (clearFor(x, y, 9, 8, standing)) return true
  return false
}

/** How much of the land around a site is open. The same however the dice fall, so it's kept from one try to the next. */
function roomAround(x: number, y: number, w: number, h: number, standing: Wonder[]) {
  let room = 0
  let near = 0
  for (let b = y - 5; b < y + h + 5; b++) for (let a = x - 5; a < x + w + 5; a++) {
    near++
    if (inside(a, b) && !inLake(a, b) && !standing.some((o) => covers(o, a, b))) room++
  }
  return room / near
}
let roomFor = ''
const rooms = new Map<number, number>()

/**
 * Finds ground for a wonder: anywhere free, but it likes room for a city
 * around it. `staying` are those that will still stand in the next age, which
 * must find a gap of its own.
 */
export function findSite(seed: number, kind: WonderKind, standing: Wonder[], staying: Wonder[]): Wonder {
  const [w, h] = SIZE[kind]
  const taken = standing.map((o) => `${o.kind}${o.x},${o.y}`).join() + kind
  if (taken !== roomFor) { roomFor = taken; rooms.clear() }
  const sites: { site: Wonder; score: number }[] = []
  for (let y = TOP; y < H - h; y++) for (let x = 1; x < W - w; x++) {
    let share = rooms.get(at(x, y))
    if (share === undefined) { share = clearFor(x, y, w, h, standing) ? roomAround(x, y, w, h, standing) : -1; rooms.set(at(x, y), share) }
    if (share < 0) continue
    const site: Wonder = { kind, x, y }
    sites.push({ site, score: noise(seed, 'site', kind, x, y) + share * 5 })
  }
  sites.sort((a, b) => b.score - a.score)
  const best = sites.find((s) => roomLeft([...staying, s.site])) ?? sites[0]
  if (!best) throw new Error(`No room for the ${kind}`)
  return best.site
}

/** Rough ground is the same for a whole valley, so it's only worked out once. */
let roughSeed = NaN
let rough = new Float64Array(0)
function roughness(seed: number) {
  if (seed === roughSeed) return rough
  roughSeed = seed
  rough = new Float64Array(W * H)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) rough[at(x, y)] = x & 1 || y & 1 ? rough[at(x & ~1, y & ~1)] : 0.5 + noise(seed, 'rough', x >> 1, y >> 1) * 2.4
  return rough
}
const COST = new Float64Array(W * H)
const BACK = new Int32Array(W * H)

/** An easy way between two tiles: around rough ground, so it winds, and along roads where it can. */
export function route(seed: number, from: Cell, to: Cell, blocked: (x: number, y: number) => boolean, roads: Set<number>, avoid?: Set<number>): Cell[] | null {
  const land = roughness(seed)
  COST.fill(Infinity)
  BACK.fill(-1)
  const goal = at(...to)
  // The cheapest tile comes first, and of two as cheap, the one found last.
  const heap: { i: number; cost: number; n: number }[] = []
  type Step = (typeof heap)[number]
  const before = (a: Step, b: Step) => a.cost < b.cost || (a.cost === b.cost && a.n > b.n)
  let found = 0
  const push = (i: number, cost: number) => {
    COST[i] = cost
    const e = { i, cost, n: found++ }
    let k = heap.length
    heap.push(e)
    while (k) { const up = (k - 1) >> 1; if (!before(e, heap[up])) break; heap[k] = heap[up]; k = up }
    heap[k] = e
  }
  const pop = () => {
    const top = heap[0]
    const e = heap.pop()!
    if (heap.length) {
      let k = 0
      for (;;) {
        let c = k * 2 + 1
        if (c >= heap.length) break
        if (c + 1 < heap.length && before(heap[c + 1], heap[c])) c++
        if (!before(heap[c], e)) break
        heap[k] = heap[c]
        k = c
      }
      heap[k] = e
    }
    return top
  }
  push(at(...from), 0)
  while (heap.length) {
    const { i, cost } = pop()
    // A cheaper way here has turned up since.
    if (cost > COST[i]) continue
    if (i === goal) {
      const out: Cell[] = []
      for (let k = i; k >= 0; k = BACK[k]) out.push([k % W, Math.floor(k / W)])
      return out.reverse()
    }
    const last = BACK[i]
    const x = i % W
    const y = Math.floor(i / W)
    for (const [dx, dy] of SIDES) {
      const a = x + dx
      const b = y + dy
      if (!inside(a, b)) continue
      const j = at(a, b)
      // The least it could cost, before the slower questions.
      if (cost + 0.35 >= COST[j] || blocked(a, b)) continue
      const c = cost + (roads.has(j) ? 0.35 : land[j]) + (last >= 0 && i - last !== j - i ? 0.25 : 0) + (avoid?.has(j) ? 5 : 0)
      if (c < COST[j]) { push(j, c); BACK[j] = i }
    }
  }
  return null
}

/** The item that scores highest, or the first of them. Each is scored once. */
export function most<T>(list: readonly T[], score: (t: T) => number): T {
  let best = list[0]
  let top = -Infinity
  for (const t of list) { const s = score(t); if (s > top) { top = s; best = t } }
  return best
}

const YARD = 1
/** How far out houses go. */
const EDGE = 9
/** Fences, sheds, vegetables, trees, wood and jars. */
const GARDEN = ['T2,2', 'T1,2', 'A0,1', '=seedling', '=seedling', 'T4,21', 'T1,18', 'T8,28', 'T4,28', 'A0,2@OY', 'T4,20', 'A0,1']

export function settle(seed: number, standing: Wonder[], site: Wonder, count: number): City {
  const open = Uint8Array.from({ length: W * H }, (_, i) => {
    const [x, y] = [i % W, Math.floor(i / W)]
    return inside(x, y) && !inLake(x, y) && ![...standing, site].some((o) => covers(o, x, y)) ? 1 : 0
  })
  const free = (x: number, y: number) => inside(x, y) && open[at(x, y)] === 1
  const wall = (x: number, y: number) => !free(x, y)
  const tiles = Array.from({ length: W * (H - TOP) }, (_, i): Cell => [i % W, TOP + Math.floor(i / W)]).filter(([x, y]) => free(x, y))
  const yard = tiles.filter(([x, y]) => ring(site, x, y) === YARD)
  // Everywhere that can be walked to from the yard.
  const reach = new Set(yard.map((c) => at(...c)))
  for (const open = [...yard]; open.length;) {
    const [x, y] = open.pop()!
    for (const [a, b] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as Cell[]) if (free(a, b) && !reach.has(at(a, b))) { reach.add(at(a, b)); open.push([a, b]) }
  }
  const quarries: Cell[] = []
  while (quarries.length < count) {
    let best: Cell | null = null
    let top = -Infinity
    for (const [x, y] of tiles) {
      if (!reach.has(at(x, y)) || (y !== TOP && y !== H - 1 && x !== 0 && x !== W - 1)) continue
      const near = Math.min(...quarries.map((c) => between(c, [x, y])), 22)
      const score = near * 0.12 + Math.min(ring(site, x, y), 9) * 0.1 + (y === TOP ? 0.5 : 0) + noise(seed, 'quarry', quarries.length, x, y) * 0.9
      if (score > top) { top = score; best = [x, y] }
    }
    quarries.push(best!)
  }
  const roads = new Set<number>()
  const paths = quarries.map((from) => {
    const gate = yard.filter((c) => reach.has(at(...c))).reduce((a, b) => (between(b, from) < between(a, from) ? b : a))
    const r = route(seed, from, gate, wall, roads) ?? [from]
    for (const t of r) roads.add(at(...t))
    return r
  })
  const owner = (x: number, y: number) => {
    let best = 0
    let near = Infinity
    paths.forEach((r, n) => r.forEach((t) => { const d = between(t, [x, y]); if (d < near) { near = d; best = n } }))
    return best
  }
  // Lanes wander in from the edge of the city, so there's no square street.
  const lanes: Cell[] = []
  const ends = tiles.filter(([x, y]) => ring(site, x, y) === EDGE - 2 && reach.has(at(x, y)))
  for (let n = 0; n < 4 && ends.length; n++) {
    const trodden = [...roads].map((i): Cell => [i % W, Math.floor(i / W)])
    const from = most(ends, (c) => trodden.reduce((m, o) => Math.min(m, between(c, o)), 6) + noise(seed, 'lane', n, ...c) * 2)
    const gate = yard.reduce((a, b) => (between(b, from) < between(a, from) ? b : a))
    for (const c of route(seed, from, gate, wall, roads) ?? []) if (!roads.has(at(...c))) { lanes.push(c); roads.add(at(...c)) }
  }
  // Canals lead from the lake to open ground, the first toward the city and the next well away from it.
  const canals: Cell[][] = []
  const wet = new Map<number, [number, number]>()
  const besideLake = (x: number, y: number) => inLake(x + 1, y) || inLake(x - 1, y) || inLake(x, y + 1) || inLake(x, y - 1)
  const mouths = tiles.filter(([x, y]) => besideLake(x, y))
  const dry = (x: number, y: number) => wall(x, y) || ring(site, x, y) < 2
  for (let n = 0; n < 3 && mouths.length; n++) {
    let best: Cell | null = null
    let top = -Infinity
    for (const [x, y] of tiles) {
      const long = span(3 - x, 12 - y)
      if (dry(x, y) || roads.has(at(x, y)) || long < 7 || long > 21) continue
      let open = 0
      for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) if (free(x + u, y + v) && !roads.has(at(x + u, y + v)) && ring(site, x + u, y + v) > 2) open++
      const near = Math.min(9, ...canals.flat().map((c) => between(c, [x, y])))
      const score = open * 0.05 + near * 0.3 - Math.abs(long - 14) * 0.08 + noise(seed, 'canal', n, x, y) * 0.7
      if (score > top) { top = score; best = [x, y] }
    }
    if (!best) break
    const to = best
    // Crossing a road is fine, but running along one is not.
    const dug = new Set(wet.keys())
    let r: Cell[] | null = null
    for (const from of mouths.sort((a, b) => between(a, to) - between(b, to)).filter(([x, y], k) => !dry(x, y) && k % 4 === 0)) if ((r = route(seed + n, from, to, dry, dug, roads))) break
    if (!r) continue
    canals.push(r)
    r.forEach((c, k) => { if (!wet.has(at(...c))) wet.set(at(...c), [canals.length - 1, k]) })
  }
  const used = new Set([...roads, ...wet.keys()])
  const plots: Plot[][] = paths.map(() => [])
  const spots = tiles.filter(([x, y]) => ring(site, x, y) <= EDGE)
    .map(([x, y]) => ({ x, y, far: Math.min(ring(site, x, y), ring(site, x + 1, y + 1)) + noise(seed, 'plot', x, y) * 2.6 })).sort((a, b) => a.far - b.far)
  const homes: Cell[] = []
  // First with room to breathe, then once more to fill the gaps between.
  for (const tight of [false, true]) for (const { x, y } of spots) {
    const body: Cell[] = [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]]
    if (body.some(([a, b]) => !free(a, b) || used.has(at(a, b)) || ring(site, a, b) <= YARD)) continue
    if (homes.some(([a, b]) => {
      const [dx, dy] = [Math.abs(a - x), Math.abs(b - y)]
      // Never wall to wall, and seldom in line.
      return tight ? (dx < 3 && dy < 2) || (dx < 2 && dy < 3) || (!dy && dx < 4 && noise(seed, 'row', x, y) < 0.7) : (dx < 3 && dy < 3) || ((dx === 0 || dy === 0) && dx + dy < 4)
    })) continue
    homes.push([x, y])
    for (const c of body) used.add(at(...c))
    plots[owner(x, y)].push({ x, y, yard: [] })
  }
  // Nobody is squeezed out: a small quarter takes over its neighbors' nearest houses.
  for (;;) {
    const big = plots.reduce((a, p, n) => (p.length > plots[a].length ? n : a), 0)
    const small = plots.reduce((a, p, n) => (p.length < plots[a].length ? n : a), 0)
    if (plots[small].length * 2 >= plots[big].length) break
    const away = (p: Plot) => Math.min(...paths[small].map((c) => between(c, [p.x, p.y])), ...plots[small].map((o) => span(o.x - p.x, o.y - p.y) - 2))
    const p = plots[big].reduce((a, b) => (away(b) < away(a) ? b : a))
    plots[big].splice(plots[big].indexOf(p), 1)
    plots[small].push(p)
  }
  for (const p of plots.flat()) {
    for (let v = -1; v <= 2; v++) for (let u = -1; u <= 2; u++) {
      const [x, y] = [p.x + u, p.y + v]
      if (!free(x, y) || used.has(at(x, y)) || ring(site, x, y) <= YARD) continue
      // The way to the door stays clear.
      if (v === 2 && u === 0) continue
      const k = noise(seed, 'yard', x, y)
      if (k > 0.62) continue
      used.add(at(x, y))
      // Fences stand in front, gardens anywhere.
      const what = v === 2 && k < 0.4 ? 'T7,5' : GARDEN[Math.floor((k / 0.62) * GARDEN.length)]
      p.yard.push({ x, y, what })
    }
  }
  // Nothing grows here without water, so every field touches the lake or a canal.
  const shapes: Cell[] = [[5, 2], [3, 3], [4, 2], [2, 4], [4, 3], [3, 2], [2, 3], [2, 2], [3, 1], [1, 3]]
  const fields: Field[][] = paths.map(() => [])
  const size = (f: Field[]) => f.reduce((n, b) => n + b.cells.length, 0)
  // Every place a field could go, the likeliest first. Only luck changes from one choice to the next.
  let could: (Field & { good: number; n: number; w: number; x: number; y: number })[] = []
  for (const [w, h] of shapes) for (let y = TOP; y <= H - h; y++) for (let x = 0; x <= W - w; x++) {
    if (ring(site, x + (w >> 1), y + (h >> 1)) < 3) continue
    const cells: Cell[] = []
    let banks = 0
    let canal = -1
    let reach = 0
    let lakeside = false
    let clear = true
    for (let i = 0; i < w * h && clear; i++) {
      const [a, b] = [x + (i % w), y + Math.floor(i / w)]
      if (!free(a, b) || used.has(at(a, b))) { clear = false; break }
      cells.push([a, b])
      if (besideLake(a, b)) { banks += 1.4; lakeside = true }
      for (const [dx, dy] of SIDES) {
        const u = a + dx
        const c = u >= 0 && u < W && wet.get(at(u, b + dy))
        if (c) { banks++; if (canal < 0 || c[1] < reach) [canal, reach] = c }
      }
    }
    if (!clear || !banks) continue
    if (lakeside) { canal = -1; reach = 0 }
    could.push({ cells, canal, reach, good: w * h * 0.3 + banks * 0.45 - reach * 0.05, n: could.length, w, x, y })
  }
  could.sort((a, b) => b.good - a.good || a.n - b.n)
  for (let tries = 0; tries < 30; tries++) {
    let pick: (typeof could)[number] | null = null
    let top = -Infinity
    for (const f of could) {
      if (f.good + 1.2 < top) break
      const score = f.good + noise(seed, 'field', tries, f.x, f.y, f.w) * 1.2
      if (score > top || (score === top && f.n < pick!.n)) { top = score; pick = f }
    }
    const best: Field | null = pick && { cells: pick.cells, canal: pick.canal, reach: pick.reach }
    if (!best) break
    // Shared out evenly, so nobody goes without.
    const least = fields.reduce((a, f, n) => (size(f) < size(fields[a]) ? n : a), 0)
    fields[least].push(best)
    // A footpath's width between neighbors, so fields don't run together.
    for (const [x, y] of best.cells) for (const [u, v] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) if (inside(x + u, y + v)) used.add(at(x + u, y + v))
    could = could.filter((f) => !f.cells.some((c) => used.has(at(...c))))
  }
  // The land nearest the lake is worked first.
  for (const f of fields) f.sort((a, b) => a.reach - b.reach)
  return { lanes, canals, quarters: paths.map((road, n) => ({ road, plots: plots[n], fields: fields[n] })) }
}

/** How high each tile stands, from 0 in the lake to 1 beside the new wonder. The mountains never flood. */
export function heights(site: Wonder): number[] {
  const [cx, cy] = middle(site)
  return Array.from({ length: W * H }, (_, i) => {
    const x = i % W
    const y = Math.floor(i / W)
    if (y < TOP) return 9
    if (inLake(x, y)) return 0
    const near = Math.max(0, 1 - span(x - cx, (y - cy) * 1.2) / 16)
    const lake = Math.min(1, span(x - 3, y - 12) / 28)
    return Math.min(0.97, 0.06 + 0.5 * near + 0.33 * lake + 0.1 * noise('height', x, y))
  })
}
