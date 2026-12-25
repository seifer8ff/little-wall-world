import { noise, span } from '../core/rng'
import { H, TOP, W, at, ring, route, type Cell, type Field, type Plot, type Wonder } from '../wonders/land'
import type { Ground } from './layout'

/** A round garden island, by its middle and how far it reaches, in tiles. */
export interface Isle {
  x: number
  y: number
  rx: number
  ry: number
  kind: 'home' | 'two' | 'field' | 'kitchen' | 'grave'
  /** Which of the pack's five trees grows on it. */
  tree: number
  /** The tiles people can stand on. */
  cells: Cell[]
  /** Corners of its houses, in tiles from the middle. */
  homes: [number, number][]
  /** Where vegetables grow: corner, and tiles across. */
  bed: [number, number, number] | null
}
/** A footbridge between two islands, or from an island to the ring, which is -1. */
export interface Span { a: Cell; b: Cell; from: number; to: number; cells: Cell[] }
/** Where everything goes in the age of water. */
export interface SeaPlan extends Ground {
  /** The planks around each house. */
  decks: Cell[][]
  /** The rafts they begin with. */
  start: Cell[]
  pot: Cell
  store: { x: number; y: number; w: number; h: number }
  kelp: Cell[]
  /** Where stone is cut, from a boat. */
  quarry: Cell[]
  isles: Isle[]
  spans: Span[]
  /** The two islands begun while the ring is still going up. */
  first: [number, number]
  /** The island where the dead are laid. */
  grave: number
}

/** Halfway down the open sea. Everything in the garden city is the same above this line as below it. */
const MID = 12.8
const inSea = (x: number, y: number) => x >= 0 && y >= TOP + 1 && x < W && y < H
const GOODS = ['=rack', 'T4,28', '=crate', 'T8,28', '=sack', '=rack', 'T4,28', 'T8,28']

/** The part of the old pyramid that stands out of the water. */
export const tip = (o: Wonder, x: number, y: number) => x >= o.x + 1 && x <= o.x + 6 && y >= o.y && y <= o.y + 4
/** Everything the old pyramid takes with it when it goes down. */
export const struck = (o: Wonder, x: number, y: number) => { const [a, b] = [(x + 0.5 - o.x - 4) / 5.2, (y + 0.5 - o.y - 3.4) / 3.5]; return a * a + b * b < 1 }

const plans = new Map<string, SeaPlan>()
export function laySea(seed: number, old: Wonder): SeaPlan {
  const key = `${seed}:${old.x},${old.y}`
  let plan = plans.get(key)
  if (!plan) {
    // Some towns come out cramped, so then it's worth another try.
    const roomy = (p: SeaPlan) => Math.min(18, p.plots.length) + Math.min(8, p.fields.length)
    plan = planSea(seed, old)
    for (let n = 1; n < 8 && roomy(plan) < 24; n++) { const other = planSea(seed + n * 7919, old); if (roomy(other) > roomy(plan)) plan = other }
    if (plans.size >= 40) plans.delete(plans.keys().next().value!)
    plans.set(key, plan)
  }
  return plan
}

/** The ring goes on whichever side of the pyramid has more room. */
function siteOf(old: Wonder): Wonder {
  const left = old.x + 4 > W / 2
  const room = left ? old.x : W - 8 - old.x
  const x = Math.max(1, Math.min(7, room - 10))
  return { kind: 'ring', x: left ? x : W - 9 - x, y: 9 }
}

// ---- The garden islands ---------------------------------------------------
const apart = (a: { x: number; y: number; rx: number; ry: number }, b: { x: number; y: number; rx: number; ry: number }) => {
  const [u, v] = [(a.x - b.x) / (a.rx + b.rx + 0.3), (a.y - b.y) / (a.ry + b.ry + 0.3)]
  return u * u + v * v >= 1
}
function layIsles(site: Wonder, old: Wonder): { isles: Isle[]; spans: Span[] } {
  const isles: Isle[] = []
  const [ax, bx] = [site.x + 4.5, old.x + 4]
  // Toward the pyramid from the ring.
  const way = bx > ax ? 1 : -1
  const fits = (o: { x: number; y: number; rx: number; ry: number }) => {
    if (o.x - o.rx < 0.12 || o.x + o.rx > W - 0.12 || o.y - o.ry < 4.15 || o.y + o.ry > 21.65) return false
    // Water all around the ring, and over the reef.
    const [nx, ny] = [Math.max(site.x, Math.min(site.x + 9, o.x)), Math.max(site.y, Math.min(site.y + 6, o.y))]
    const [u, v] = [(nx - o.x) / (o.rx + 0.25), (ny - o.y) / (o.ry + 0.2)]
    if (u * u + v * v < 1) return false
    if (!apart(o, { x: bx, y: old.y + 3.5, rx: 2.9, ry: 2 })) return false
    return isles.every((i) => apart(i, o))
  }
  const add = (x: number, y: number, kind: Isle['kind'], tree: number) => {
    const [rx, ry] = kind === 'kitchen' ? [1.75, 1.2] : [2.45, 1.62]
    const cells: Cell[] = []
    for (let b = TOP; b < H; b++) for (let a = 0; a < W; a++) { const [u, v] = [(a + 0.5 - x) / rx, (b + 0.5 - y) / ry]; if (u * u + v * v < 0.98) cells.push([a, b]) }
    isles.push({ x, y, rx, ry, kind, tree, cells, homes: kind === 'home' ? [[-1, -1.55]] : kind === 'two' ? [[-1.95, -1.55], [-0.05, -1.55]] : kind === 'field' ? [[-1.8, -1.55]] : [], bed: kind === 'kitchen' ? [-1, -0.5, 2] : kind === 'field' ? [0.35, -0.55, 1] : null })
  }
  /** Two islands, one above the middle and one below it, or neither. */
  const pair = (x: number, d: number, kind: Isle['kind'], tree: number) => {
    const [rx, ry] = kind === 'kitchen' ? [1.75, 1.2] : [2.45, 1.62]
    if (!fits({ x, y: MID - d, rx, ry }) || !fits({ x, y: MID + d, rx, ry }) || 2 * d < 2 * ry + 0.3) return
    add(x, MID - d, kind, tree)
    add(x, MID + d, kind, tree)
  }
  const single = (x: number, kind: Isle['kind'], tree: number) => { if (fits({ x, y: MID, rx: 2.45, ry: 1.62 })) add(x, MID, kind, tree) }
  single(ax - 8.8 * way, 'home', 0)
  single(ax + 8.7 * way, 'home', 0)
  pair(ax, 6.95, 'two', 1)
  pair(ax - 6.9 * way, 4.7, 'home', 2)
  pair(ax + 6.9 * way, 4.7, 'home', 3)
  pair(bx, 6.95, 'field', 4)
  single(bx + 7.2 * way, 'home', 1)
  pair(bx + 7 * way, 4.2, 'home', 2)
  // Whatever room is left, beginning nearest the ring. Not all of it: it should still be a sea.
  for (let n = 0; n < 60 && isles.filter((i) => i.kind !== 'kitchen').length < 13; n++) {
    const k = isles.length
    for (let s = 0; s < 70 && isles.length === k; s++) { const x = ax + ((s % 2 ? 1 : -1) * Math.ceil(s / 2)) / 2; for (const d of [5.6, 4.7, 6.5, 6.95, 4]) { pair(x, d, 'home', [2, 3, 1, 0, 4][isles.length % 5]); if (isles.length > k) break } }
    if (isles.length === k) break
  }
  for (let n = 0; n < 2; n++) {
    const k = isles.length
    for (let s = 0; s < 70 && isles.length === k; s++) { const x = bx + ((s % 2 ? 1 : -1) * Math.ceil(s / 2)) / 2; for (const d of [5.6, 7.3, 4.5]) { pair(x, d, 'kitchen', 4); if (isles.length > k) break } }
  }
  return { isles, spans: laySpans(isles, site) }
}

/** Bridges: enough that you can walk everywhere, and a few more between close neighbors. */
function laySpans(isles: Isle[], site: Wonder): Span[] {
  const spans: Span[] = []
  /** The shore of an island, on the way to somewhere. */
  const shore = (i: Isle, x: number, y: number): Cell => {
    const [dx, dy] = [x - i.x, y - i.y]
    const t = 0.9 / span(dx / i.rx, dy / i.ry)
    return [i.x + dx * t, i.y + dy * t]
  }
  const make = (from: number, to: number, gate?: Cell): Span | null => {
    const [p, q] = [isles[from], to < 0 ? { x: gate![0], y: gate![1] } : isles[to]]
    const a = shore(p, q.x, q.y)
    const b = to < 0 ? gate! : shore(isles[to], p.x, p.y)
    const cells: Cell[] = []
    const add = (x: number, y: number) => { if (ring(site, x, y) > 0 && !cells.some((c) => c[0] === x && c[1] === y)) cells.push([x, y]) }
    const steps = Math.ceil(span(b[0] - a[0], b[1] - a[1]) * 8) + 1
    for (let k = 0; k <= steps; k++) {
      const [x, y] = [a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps]
      // Not through the ring, nor over somebody else's garden.
      if (to >= 0 && x > site.x - 0.2 && x < site.x + 9.2 && y > site.y - 0.2 && y < site.y + 6.2) return null
      if (isles.some((o, n) => n !== from && n !== to && ((x - o.x) / (o.rx + 0.2)) * ((x - o.x) / (o.rx + 0.2)) + ((y - o.y) / (o.ry + 0.2)) * ((y - o.y) / (o.ry + 0.2)) < 1)) return null
      const [u, v] = [Math.floor(x), Math.floor(y)]
      const last = cells[cells.length - 1]
      // Corners are filled in, so it can be walked tile by tile.
      if (last && last[0] !== u && last[1] !== v) add(u, last[1])
      add(u, v)
    }
    return { a, b, from, to, cells }
  }
  const long = (s: Span) => span(s.a[0] - s.b[0], s.a[1] - s.b[1])
  const all: Span[] = []
  for (let i = 0; i < isles.length; i++) for (let j = i + 1; j < isles.length; j++) if (span(isles[i].x - isles[j].x, isles[i].y - isles[j].y) < 17) { const s = make(i, j); if (s) all.push(s) }
  all.sort((p, q) => long(p) - long(q) || p.from - q.from || p.to - q.to)
  const group = isles.map((_, n) => n)
  const crosses = (s: Span) => spans.some((o) => o.cells.some(([x, y]) => s.cells.some(([a, b]) => a === x && b === y)))
  for (const s of all) {
    if (group[s.from] === group[s.to]) continue
    const [g, h] = [group[s.from], group[s.to]]
    group.forEach((n, k) => { if (n === h) group[k] = g })
    spans.push(s)
  }
  for (const s of all) if (!spans.includes(s) && long(s) < 4.3 && !crosses(s)) spans.push(s)
  for (const gate of [[site.x + 0.2, MID - 0.6], [site.x + 8.8, MID - 0.6], [site.x + 4.5, site.y + 5.9]] as Cell[]) {
    const near = isles.map((_, n) => n).filter((n) => isles[n].kind !== 'kitchen' && span(isles[n].x - gate[0], isles[n].y - gate[1]) < 7).sort((p, q) => span(isles[p].x - gate[0], isles[p].y - gate[1]) - span(isles[q].x - gate[0], isles[q].y - gate[1]))
    for (const n of near) { const s = make(n, -1, gate); if (s && !crosses(s)) { spans.push(s); break } }
  }
  return spans
}

// ---- The town on planks ---------------------------------------------------
const HOUSE: Cell[] = [[0, 0], [1, 0], [0, 1], [1, 1]]
function planSea(seed: number, old: Wonder): SeaPlan {
  const site = siteOf(old)
  const { isles, spans } = layIsles(site, old)
  const mid = (n: number): Cell => [isles[n].x, isles[n].y]
  // The first islands, and the one for the dead, go where the town will never be: farthest from the pyramid.
  const away = isles.map((_, n) => n).filter((n) => isles[n].kind === 'home').sort((a, b) => span(mid(b)[0] - old.x - 4, mid(b)[1] - old.y - 4) - span(mid(a)[0] - old.x - 4, mid(a)[1] - old.y - 4) || a - b)
  const first: [number, number] = [away[0], away[1]]
  const grave = away[2]
  isles[grave].kind = 'grave'
  isles[grave].tree = 0
  isles[grave].homes = []
  const kept = new Set([...first, grave].flatMap((n) => isles[n].cells).map((c) => at(...c)))
  const quarry: Cell[] = [[site.x + 1, TOP], [site.x + 6, TOP]]

  const start = ([[3, 5], [4, 5], [5, 5], [3, 6], [4, 6], [5, 6], [2, 7], [3, 7], [4, 7], [5, 7], [4, 8], [5, 8]] as Cell[]).map(([x, y]): Cell => [old.x + x, old.y + y])
  const pot: Cell = [old.x + 3, old.y + 7]
  const store = { x: old.x + 4, y: old.y + 7, w: 2, h: 2 }
  const larder = new Set([at(...pot), ...HOUSE.map(([a, b]) => at(store.x + a, store.y + b))])
  const bad = (x: number, y: number) => !inSea(x, y) || tip(old, x, y) || ring(site, x, y) <= 1 || kept.has(at(x, y))
  const door = (p: { x: number; y: number }): Cell => [p.x, p.y + 2]

  const plots: Plot[] = []
  const paths: Cell[][] = []
  const decks: Cell[][] = []
  const fields: Field[] = []
  const planks = new Set(start.map((c) => at(...c)))
  const houses = new Set<number>()
  const gardens = new Set<number>()
  /** Everything boats have to reach must stay open to them. */
  const open = (more: number[]) => {
    const shut = new Set([...planks, ...gardens, ...more])
    const wall = (x: number, y: number) => x < 0 || y < TOP || x >= W || y >= H || shut.has(at(x, y)) || tip(old, x, y) || ring(site, x, y) === 0
    const seen = new Set([at(...quarry[0])])
    const next = [quarry[0]]
    for (let n = 0; n < next.length; n++) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const [x, y] = [next[n][0] + dx, next[n][1] + dy]; if (!wall(x, y) && !seen.has(at(x, y))) { seen.add(at(x, y)); next.push([x, y]) } }
    const beside = (cells: Cell[]) => cells.some(([x, y]) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => seen.has(at(x + a, y + b)) && x + a >= 0 && x + a < W))
    return seen.has(at(site.x + 4, site.y - 1)) && seen.has(at(site.x + 4, site.y + 6)) && [...first, grave].every((n) => beside(isles[n].cells)) && fields.every((f) => beside(f.cells))
  }
  const clear = (x: number, y: number) => HOUSE.every(([a, b]) => !bad(x + a, y + b) && !larder.has(at(x + a, y + b)) && !gardens.has(at(x + a, y + b)) && !planks.has(at(x + a, y + b))) && [x, x + 1].every((a) => !bad(a, y + 2) && !larder.has(at(a, y + 2)) && !gardens.has(at(a, y + 2)) && !houses.has(at(a, y + 2)))
  const settle = (x: number, y: number, first = false) => {
    const from = door({ x, y })
    const home = new Set(HOUSE.map(([a, b]) => at(x + a, y + b)))
    const ends = plots.length ? plots.map(door) : [[old.x + 4, old.y + 6] as Cell]
    const near = ends.reduce((a, b) => (span(b[0] - from[0], b[1] - from[1]) < span(a[0] - from[0], a[1] - from[1]) ? b : a))
    const way = route(seed, near, from, (a, b) => bad(a, b) || houses.has(at(a, b)) || home.has(at(a, b)) || larder.has(at(a, b)) || gardens.has(at(a, b)), planks)
    if (!way) return false
    const deck: Cell[] = []
    for (let b = 0; b <= 2; b++) for (let a = -1; a <= 2; a++) {
      const [u, v] = [x + a, y + b]
      const own = (a === 0 || a === 1)
      if (own || (!bad(u, v) && !larder.has(at(u, v)) && !houses.has(at(u, v)) && !gardens.has(at(u, v)) && noise(seed, 'rag', u, v) < 0.5)) deck.push([u, v])
    }
    const more = [...way, ...deck].map((c) => at(...c))
    if (!first && !open(more)) return false
    const trodden = new Set(way.map((c) => at(...c)))
    const yard = deck.filter(([a, b]) => !home.has(at(a, b)) && !trodden.has(at(a, b)) && !planks.has(at(a, b)) && noise(seed, 'thing', a, b) < 0.55 && !(b === y + 2 && a === x)).map(([a, b]) => ({ x: a, y: b, what: GOODS[Math.floor(noise(seed, 'good', a, b) * GOODS.length)] }))
    plots.push({ x, y, yard })
    paths.push(way)
    decks.push(deck.sort((p, q) => span(p[0] - from[0], p[1] - from[1]) - span(q[0] - from[0], q[1] - from[1])))
    for (const i of more) planks.add(i)
    for (const i of home) houses.add(i)
    return true
  }
  // The first cabin leans against the pyramid itself.
  plots.push({ x: old.x + 4, y: old.y + 4, yard: [] })
  paths.push([[old.x + 4, old.y + 6]])
  decks.push(HOUSE.map(([a, b]): Cell => [old.x + 4 + a, old.y + 4 + b]))
  for (const c of decks[0]) { planks.add(at(...c)); houses.add(at(...c)) }

  const plant = () => {
    const spots: { x: number; y: number; w: number; h: number }[] = []
    for (const [w, h] of [[3, 2], [2, 3]]) for (let y = TOP + 1; y <= H - h; y++) for (let x = 0; x <= W - w; x++) {
      let ok = true
      for (let b = -1; b <= h && ok; b++) for (let a = -1; a <= w && ok; a++) {
        const [u, v] = [x + a, y + b]
        const own = a >= 0 && b >= 0 && a < w && b < h
        if (own ? bad(u, v) || planks.has(at(u, v)) || gardens.has(at(u, v)) || struck(old, u, v) : inSea(u, v) && (planks.has(at(u, v)) || gardens.has(at(u, v)) || kept.has(at(u, v)))) ok = false
      }
      if (ok) spots.push({ x, y, w, h })
    }
    spots.sort((p, q) => score(p) - score(q))
    function score(p: { x: number; y: number }) { return Math.min(...plots.map((o) => span(o.x - p.x, o.y - p.y))) + noise(seed, 'garden', p.x, p.y) * 5 }
    for (const p of spots.slice(0, 12)) {
      const cells = Array.from({ length: p.w * p.h }, (_, k): Cell => [p.x + (k % p.w), p.y + Math.floor(k / p.w)])
      if (!open(cells.map((c) => at(...c)))) continue
      for (const c of cells) gardens.add(at(...c))
      fields.push({ cells, canal: -1, reach: 0 })
      return
    }
  }
  while (plots.length < 21) {
    const left: { x: number; y: number }[] = []
    for (let y = TOP + 1; y < H - 2; y++) for (let x = 0; x < W - 1; x++) if (clear(x, y) && plots.every((p) => Math.abs(p.x - x) > 3 || Math.abs(p.y - y) > 3 || (Math.abs(p.x - x) === 3 && p.y !== y) || (Math.abs(p.y - y) === 3 && p.x !== x))) left.push({ x, y })
    const home = plots[0]
    left.sort((a, b) => cost(a) - cost(b))
    function cost(p: { x: number; y: number }) { return Math.min(...plots.map((o) => span(o.x - p.x, o.y - p.y))) + span(home.x - p.x, (home.y - p.y) * 1.2) * 0.35 + noise(seed, 'float', p.x, p.y) * 3.4 + (plots.some((o) => (o.y === p.y && Math.abs(o.x - p.x) < 7) || (o.x === p.x && Math.abs(o.y - p.y) < 7)) ? 1.6 : 0) }
    if (!left.slice(0, plots.length < 17 ? 90 : 14).some((p) => settle(p.x, p.y))) break
    if (plots.length % 2) plant()
  }
  while (fields.length < 9) { const n = fields.length; plant(); if (fields.length === n) break }

  // Kelp grows in patches wherever there's still open water.
  const kelp: Cell[] = []
  const beds = Array.from({ length: W * H }, (_, i): Cell => [i % W, Math.floor(i / W)]).filter(([x, y]) => inSea(x, y)).sort((a, b) => noise(seed, 'bed', ...a) - noise(seed, 'bed', ...b))
  const free = (x: number, y: number) => inSea(x, y) && !bad(x, y) && !planks.has(at(x, y)) && !gardens.has(at(x, y)) && !kelp.some((c) => c[0] === x && c[1] === y)
  for (let n = 0, m = 0; n < beds.length && m < 5; n++) {
    const [w, h] = noise(seed, 'wide', n) < 0.5 ? [3, 3] : [4, 2]
    const cells = Array.from({ length: w * h }, (_, k): Cell => [beds[n][0] + (k % w), beds[n][1] + Math.floor(k / w)])
    if (!cells.every(([x, y]) => free(x, y))) continue
    kelp.push(...cells.filter(([x, y]) => noise(seed, 'kelp', x, y) < 0.88))
    m++
  }
  // The dead are laid from the middle of their island outward.
  const graves = [...isles[grave].cells].filter(([, y]) => y >= isles[grave].y - 1.2).sort((a, b) => span(a[0] + 0.5 - mid(grave)[0], a[1] + 0.5 - mid(grave)[1]) - span(b[0] + 0.5 - mid(grave)[0], b[1] + 0.5 - mid(grave)[1]))
  return { site, standing: [old], plots, paths, fields, canals: [], roads: [], lanes: [], graves, sphinx: null, decks, start, pot, store, kelp, quarry, isles, spans, first, grave }
}
