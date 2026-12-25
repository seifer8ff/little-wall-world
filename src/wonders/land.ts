import { noise } from '../core/rng'

/** Lays out an age: where the wonder goes, then a city around it, fields around that, and quarries at the end of the roads. */
export const W = 35
export const H = 22
/** The mountains fill everything above this row. */
export const TOP = 4
export type Cell = [number, number]

export type WonderKind = 'pyramid' | 'ring' | 'spires' | 'angel' | 'tree'
/** Size on the map, in tiles. */
export const SIZE: Record<WonderKind, [number, number]> = { pyramid: [8, 8], ring: [9, 6], spires: [9, 6], angel: [6, 6], tree: [9, 6] }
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
export const inLake = (x: number, y: number) => (x - 3) ** 2 / 9 + (y - 12) ** 2 / 3 < 1.1
const inside = (x: number, y: number) => x >= 0 && y >= TOP && x < W && y < H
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
const between = (a: Cell, b: Cell) => Math.hypot(a[0] - b[0], a[1] - b[1])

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

/**
 * Finds ground for a wonder: anywhere free, but it likes room for a city
 * around it. `staying` are those that will still stand in the next age, which
 * must find a gap of its own.
 */
export function findSite(seed: number, kind: WonderKind, standing: Wonder[], staying: Wonder[]): Wonder {
  const [w, h] = SIZE[kind]
  const sites: { site: Wonder; score: number }[] = []
  for (let y = TOP; y < H - h; y++) for (let x = 1; x < W - w; x++) {
    if (!clearFor(x, y, w, h, standing)) continue
    let room = 0
    let near = 0
    for (let b = y - 5; b < y + h + 5; b++) for (let a = x - 5; a < x + w + 5; a++) {
      near++
      if (inside(a, b) && !inLake(a, b) && !standing.some((o) => covers(o, a, b))) room++
    }
    const site: Wonder = { kind, x, y }
    sites.push({ site, score: noise(seed, 'site', kind, x, y) + (room / near) * 5 })
  }
  sites.sort((a, b) => b.score - a.score)
  const best = sites.find((s) => roomLeft([...staying, s.site])) ?? sites[0]
  if (!best) throw new Error(`No room for the ${kind}`)
  return best.site
}

/** An easy way between two tiles: around rough ground, so it winds, and along roads where it can. */
export function route(seed: number, from: Cell, to: Cell, blocked: (x: number, y: number) => boolean, roads: Set<number>, avoid?: Set<number>): Cell[] | null {
  const cost = new Map([[at(...from), 0]])
  const back = new Map<number, number>()
  const open: Cell[] = [from]
  while (open.length) {
    open.sort((a, b) => cost.get(at(...b))! - cost.get(at(...a))!)
    const [x, y] = open.pop()!
    if (x === to[0] && y === to[1]) {
      const out: Cell[] = []
      for (let i: number | undefined = at(x, y); i !== undefined; i = back.get(i)) out.push([i % W, Math.floor(i / W)])
      return out.reverse()
    }
    const last = back.get(at(x, y))
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [a, b] = [x + dx, y + dy]
      if (!inside(a, b) || blocked(a, b)) continue
      const turns = last !== undefined && at(x, y) - last !== at(a, b) - at(x, y)
      const c = cost.get(at(x, y))! + (roads.has(at(a, b)) ? 0.35 : 0.5 + noise(seed, 'rough', a >> 1, b >> 1) * 2.4) + (turns ? 0.25 : 0) + (avoid?.has(at(a, b)) ? 5 : 0)
      if (c < (cost.get(at(a, b)) ?? Infinity)) { cost.set(at(a, b), c); back.set(at(a, b), at(x, y)); open.push([a, b]) }
    }
  }
  return null
}

const YARD = 1
/** How far out houses go. */
const EDGE = 9
/** Fences, sheds, vegetables, trees, wood and jars. */
const GARDEN = ['T2,2', 'T1,2', 'A0,1', '=seedling', '=seedling', 'T4,21', 'T1,18', 'T8,28', 'T4,28', 'A0,2@OY', 'T4,20', 'A0,1']

export function settle(seed: number, standing: Wonder[], site: Wonder, count: number): City {
  const wall = (x: number, y: number) => inLake(x, y) || [...standing, site].some((o) => covers(o, x, y))
  const free = (x: number, y: number) => inside(x, y) && !wall(x, y)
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
    const from = ends.reduce((a, b) => {
      const score = (c: Cell) => Math.min(6, ...[...roads].map((i) => between(c, [i % W, Math.floor(i / W)]))) + noise(seed, 'lane', n, ...c) * 2
      return score(b) > score(a) ? b : a
    })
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
      const long = between([3, 12], [x, y])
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
    const r = mouths.sort((a, b) => between(a, to) - between(b, to)).filter(([x, y], k) => !dry(x, y) && k % 4 === 0)
      .map((from) => route(seed + n, from, to, dry, new Set(wet.keys()), roads)).find((c) => c)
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
    const away = (p: Plot) => Math.min(...paths[small].map((c) => between(c, [p.x, p.y])), ...plots[small].map((o) => Math.hypot(o.x - p.x, o.y - p.y) - 2))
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
  for (let tries = 0; tries < 30; tries++) {
    let best: Field | null = null
    let top = -Infinity
    for (const [w, h] of shapes) for (let y = TOP; y <= H - h; y++) for (let x = 0; x <= W - w; x++) {
      if (ring(site, x + (w >> 1), y + (h >> 1)) < 3) continue
      const cells: Cell[] = []
      let banks = 0
      let canal = -1
      let reach = 0
      let clear = true
      for (let i = 0; i < w * h && clear; i++) {
        const [a, b] = [x + (i % w), y + Math.floor(i / w)]
        if (!free(a, b) || used.has(at(a, b))) { clear = false; break }
        cells.push([a, b])
        if (besideLake(a, b)) banks += 1.4
        for (const [u, v] of [[a + 1, b], [a - 1, b], [a, b + 1], [a, b - 1]]) {
          const c = u >= 0 && u < W && wet.get(at(u, v))
          if (c) { banks++; if (canal < 0 || c[1] < reach) [canal, reach] = c }
        }
      }
      if (!clear || !banks) continue
      if (cells.some(([a, b]) => besideLake(a, b))) { canal = -1; reach = 0 }
      const score = w * h * 0.3 + banks * 0.45 - reach * 0.05 + noise(seed, 'field', tries, x, y, w) * 1.2
      if (score > top) { top = score; best = { cells, canal, reach } }
    }
    if (!best) break
    // Shared out evenly, so nobody goes without.
    const least = fields.reduce((a, f, n) => (size(f) < size(fields[a]) ? n : a), 0)
    fields[least].push(best)
    // A footpath's width between neighbors, so fields don't run together.
    for (const [x, y] of best.cells) for (const [u, v] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) if (inside(x + u, y + v)) used.add(at(x + u, y + v))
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
    const near = Math.max(0, 1 - Math.hypot(x - cx, (y - cy) * 1.2) / 16)
    const lake = Math.min(1, Math.hypot(x - 3, y - 12) / 28)
    return Math.min(0.97, 0.06 + 0.5 * near + 0.33 * lake + 0.1 * noise('height', x, y))
  })
}
