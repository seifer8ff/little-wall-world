import { hash, noise, span } from '../core/rng'
import { H, TOP, W, at, ring, route, type Cell, type Field, type Plot, type Wonder } from '../wonders/land'
import type { Ground } from './layout'

/** A channel for lava in the golden city, dug tile by tile. Its line runs through points in tiles. */
export interface Canal {
  line: Cell[]
  /** Half as wide as it is, in tiles. */
  half: number
  /** The tiles that are dug, in order, and how far along the line each one is, from 0 to 1. */
  cells: Cell[]
  along: number[]
  /** Which canal fills it, or -1 for the furnace itself. */
  from: number
}
/** Somewhere a mushroom comes up: where its foot is in tiles, how big it gets in pixels, its shape and shade, and its turn. */
export interface Cap { x: number; y: number; size: number; big: boolean; tint: number; turn: number; /** The spring it grew from. */ by: number }
/** Where everything goes in the age of magma. */
export interface MagmaPlan extends Ground {
  pot: Cell
  store: { x: number; y: number; w: number; h: number }
  /** Corners of the hot springs, each three tiles by two. The first few are there from the start. */
  springs: Cell[]
  /** Which spring waters each field. */
  watered: number[]
  /** Ways the lava can take from the mountain to the edge of the map. The town is laid out clear of all of them. */
  rivers: Cell[][]
  /** A second river that always runs where nobody lives, if there's room for one. */
  far: Cell[] | null
  /** Where stone is cut. */
  quarry: Cell[]
  ducts: Canal[]
  /** Corners of the houses of the golden city. */
  homes: Cell[]
  /** Stone bridges over the canals: which canal, which of its tiles, and whether they run from left to right. */
  bridges: { canal: number; cells: number[]; flat: boolean }[]
  caps: Cap[]
  /** Those that only come up in golden times, along the canals. */
  shows: Cap[]
}
/** The mouth of the mountain. */
export const MOUTH: Cell = [28, 4]
const HOUSE: Cell[] = [[0, 0], [1, 0], [0, 1], [1, 1]]
const SIDES: Cell[] = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const GOODS = ['T4,28', '=crate', 'T8,28', '=sack', 'T0,30', 'T4,28', 'T8,28', 'T3,28']
const inside = (x: number, y: number) => x >= 0 && y >= TOP && x < W && y < H

const plans = new Map<string, MagmaPlan>()
export function layMagma(seed: number, old: Wonder): MagmaPlan {
  const key = `${seed}:${old.x},${old.y}`
  let plan = plans.get(key)
  if (!plan) {
    const roomy = (p: MagmaPlan) => Math.min(17, p.plots.length) + Math.min(8, p.fields.length) + Math.min(9, p.homes.length) * 0.7
    plan = planMagma(seed, old)
    for (let n = 1; n < 10 && roomy(plan) < 27; n++) { const other = planMagma(seed + n * 7919, old); if (roomy(other) > roomy(plan)) plan = other }
    if (plans.size >= 40) plans.delete(plans.keys().next().value!)
    plans.set(key, plan)
  }
  return plan
}

// ---- The canals ----------------------------------------------------------------
/** Part of an oval, six degrees at a time, beginning at the bottom. Turning by a fixed step needs no sine that a browser might round its own way. */
function arc(cx: number, cy: number, rx: number, ry: number, steps: number, way: 1 | -1): Cell[] {
  const [c, s] = [0.9945218953682733, 0.10452846326765347]
  let [x, y] = [0, 1]
  const out: Cell[] = []
  for (let k = 0; k <= steps; k++) {
    out.push([cx + x * rx, cy + y * ry]);
    [x, y] = [x * c + way * y * s, y * c - way * x * s]
  }
  return out
}
/** How far a point is from a line through points. */
export function away(line: Cell[], x: number, y: number): number {
  let best = 99
  for (let i = 0; i < line.length - 1; i++) {
    const [a, b] = line[i]
    const [u, w] = [line[i + 1][0] - a, line[i + 1][1] - b]
    const t = Math.max(0, Math.min(1, ((x - a) * u + (y - b) * w) / (u * u + w * w || 1)))
    best = Math.min(best, span(x - a - u * t, y - b - w * t))
  }
  return best
}
function canal(line: Cell[], half: number, from: number): Canal {
  const cells: Cell[] = []
  const along: number[] = []
  let all = 0
  for (let i = 0; i < line.length - 1; i++) all += span(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1])
  let gone = 0
  for (let i = 0; i < line.length - 1; i++) {
    const [[a, b], [c, d]] = [line[i], line[i + 1]]
    const long = span(c - a, d - b)
    const n = Math.max(1, Math.ceil(long * 6))
    for (let k = 0; k < n; k++) {
      const cell: Cell = [Math.floor(a + ((c - a) * k) / n), Math.floor(b + ((d - b) * k) / n)]
      if (inside(...cell) && !cells.some((o) => o[0] === cell[0] && o[1] === cell[1])) { cells.push(cell); along.push((gone + (long * k) / n) / all) }
    }
    gone += long
  }
  return { line, half, cells, along, from }
}
/** The same on both sides of the furnace: a square in front of it, and two rings around it. Whatever is past the edge of the map runs off it. */
function layCanals(site: Wonder): Canal[] {
  const cx = site.x + 4.5
  const cy = site.y + 5.4
  return [
    canal([[cx, site.y + 5.6], [cx, cy + 2.5]], 0.42, -1),
    canal([...arc(cx, cy + 3.3, 1.2, 0.72, 30, 1).reverse(), ...arc(cx, cy + 3.3, 1.2, 0.72, 30, -1).slice(1)], 0.36, 0),
    canal([[cx, cy + 4], [cx, H + 0.5]], 0.36, 1),
    canal(arc(cx, cy, 7.4, 6.2, 29, 1), 0.32, 2),
    canal(arc(cx, cy, 7.4, 6.2, 29, -1), 0.32, 2),
    canal(arc(cx, cy, 15.2, 8.9, 19, 1), 0.32, 2),
    canal(arc(cx, cy, 15.2, 8.9, 19, -1), 0.32, 2),
  ]
}

// ---- The ground -------------------------------------------------------------------
function planMagma(seed: number, old: Wonder): MagmaPlan {
  // The furnace stands well clear of the ring, with room for a ring of canals of its own.
  const spots: { x: number; y: number; score: number }[] = []
  for (let y = 6; y <= 7; y++) for (let x = 4; x <= 19; x++) {
    // Room for a river between it and the edge, too.
    if (Math.abs(x - old.x) < 10) continue
    spots.push({ x, y, score: noise(seed, 'furnace', x, y) * 5 - Math.abs(x + 4.5 - W / 2) * 0.5 })
  }
  const spot = spots.sort((a, b) => b.score - a.score || a.x - b.x)[0]
  const site: Wonder = { kind: 'furnace', x: spot.x, y: spot.y }
  const canals = layCanals(site)
  const golden = Array.from({ length: W * H }, (_, i) => Math.min(...canals.map((c) => away(c.line, (i % W) + 0.5, Math.floor(i / W) + 0.5) - c.half)))

  // ---- Lava
  const stone = (x: number, y: number) => !inside(x, y) || ring(site, x, y) <= 1 || ring(old, x, y) <= 2
  const front: Cell = [site.x + 4, site.y + 8]
  /** Everywhere that can be reached from the furnace without coming near the lava. */
  const land = (paths: Cell[][]) => {
    const shut = new Uint8Array(W * H)
    for (const p of paths) for (const [x, y] of p) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (inside(x + a, y + b)) shut[at(x + a, y + b)] = 1
    const seen = new Uint8Array(W * H)
    const next = [front]
    seen[at(...front)] = 1
    for (let n = 0; n < next.length; n++) for (const [dx, dy] of SIDES) { const [x, y] = [next[n][0] + dx, next[n][1] + dy]; if (inside(x, y) && !shut[at(x, y)] && !seen[at(x, y)] && ring(site, x, y) > 0 && ring(old, x, y) > 0) { seen[at(x, y)] = 1; next.push([x, y]) } }
    return { seen, size: next.length }
  }
  const all = land([]).size
  const exits: Cell[] = [...Array.from({ length: 12 }, (_, k): Cell => [1 + k * 3, H - 1]), ...[8, 11, 14, 17, 20].map((y): Cell => [W - 1, y]), ...[7, 17, 20].map((y): Cell => [0, y])]
  const byOld: Cell = [old.x + 4, old.y + 7]
  const tries: { path: Cell[]; score: number }[] = []
  exits.forEach((to, n) => {
    for (let k = 0; k < 2; k++) {
      const path = route(seed + k * 131 + 17, MOUTH, to, stone, new Set())
      if (!path) continue
      const { seen, size } = land([path])
      if (!seen[at(...byOld)] || size < all * 0.55) continue
      tries.push({ path, score: Math.min(30, path.length) * 1.4 + noise(seed, 'river', n, k) * 9 - Math.abs(size / all - 0.72) * 20 })
    }
  })
  tries.sort((a, b) => b.score - a.score)
  const rivers: Cell[][] = tries.length ? [tries[0].path] : [[MOUTH, [29, 4], [30, 4], [31, 4], [32, 4], [33, 4], [34, 4]]]
  // Other ways it might go later on, that leave the town whole.
  for (const t of tries.slice(1)) {
    if (rivers.length >= 3) break
    const same = t.path.filter(([x, y]) => rivers.some((r) => r.some(([a, b]) => a === x && b === y))).length / t.path.length
    const { seen, size } = land([...rivers, t.path])
    if (same < 0.6 && size > all * 0.56 && seen[at(...byOld)]) rivers.push(t.path)
  }
  const town = land(rivers).seen
  let far: Cell[] | null = null
  for (const to of [...exits].sort((a, b) => noise(seed, 'far', ...b) - noise(seed, 'far', ...a))) {
    const p = route(seed + 77, MOUTH, to, (x, y) => stone(x, y) || [-1, 0, 1].some((b) => [-1, 0, 1].some((a) => inside(x + a, y + b) && town[at(x + a, y + b)] === 1)), new Set())
    if (p && p.length > 7 && p.filter(([x, y]) => rivers[0].some(([a, b]) => a === x && b === y)).length < p.length * 0.45) { far = p; break }
  }

  // ---- The town
  const used = new Uint8Array(W * H)
  const free = (x: number, y: number) => inside(x, y) && town[at(x, y)] === 1 && !used[at(x, y)] && ring(site, x, y) > 1 && ring(old, x, y) > 1
  const take = (x: number, y: number) => { if (inside(x, y)) used[at(x, y)] = 1 }

  // Hot springs, well apart, the first of them near the ring. Never where a canal will be dug.
  const springs: Cell[] = []
  const pools: { x: number; y: number }[] = []
  for (let y = TOP + 1; y < H - 2; y++) for (let x = 0; x < W - 2; x++) {
    let ok = true
    for (let b = -1; b <= 2 && ok; b++) for (let a = -1; a <= 3 && ok; a++) { const own = a >= 0 && a < 3 && b >= 0 && b < 2; if (own ? !free(x + a, y + b) || golden[at(x + a, y + b)] < 0.75 : inside(x + a, y + b) && ring(site, x + a, y + b) === 0) ok = false }
    if (ok) pools.push({ x, y })
  }
  while (springs.length < 5) {
    const left = pools.filter((p) => springs.every((s) => span(s[0] - p.x, (s[1] - p.y) * 1.3) > 6.5))
    if (!left.length) break
    const cost = (p: { x: number; y: number }) => (springs.length ? span(p.x - springs[0][0], p.y - springs[0][1]) * 0.35 : Math.abs(ring(old, p.x + 1, p.y) - 3) * 1.5) + noise(seed, 'spring', p.x, p.y) * 4
    const best = left.reduce((a, b) => (cost(b) < cost(a) ? b : a))
    springs.push([best.x, best.y])
    for (let b = 0; b < 2; b++) for (let a = 0; a < 3; a++) take(best.x + a, best.y + b)
  }

  // Every field lies against a spring, so it can be watered.
  const fields: Field[] = []
  const watered: number[] = []
  for (let round = 0; round < 3; round++) springs.forEach(([sx, sy], n) => {
    if (fields.length >= 9) return
    const ways: { x: number; y: number; w: number; h: number }[] = []
    for (const [w, h] of [[3, 2], [2, 3], [3, 1]]) for (let y = sy - h; y <= sy + 2; y++) for (let x = sx - w; x <= sx + 3; x++) {
      const beside = (x + w === sx || x === sx + 3) ? y < sy + 2 && y + h > sy : (y + h === sy || y === sy + 2) && x < sx + 3 && x + w > sx
      if (!beside) continue
      let ok = true
      for (let b = 0; b < h && ok; b++) for (let a = 0; a < w && ok; a++) if (!free(x + a, y + b) || golden[at(x + a, y + b)] < 0.55) ok = false
      if (ok) ways.push({ x, y, w, h })
    }
    if (!ways.length) return
    const good = (p: { x: number; y: number; w: number; h: number }) => p.w * p.h + noise(seed, 'field', p.x, p.y, p.w)
    const p = ways.reduce((a, b) => (good(b) > good(a) ? b : a))
    const cells = Array.from({ length: p.w * p.h }, (_, k): Cell => [p.x + (k % p.w), p.y + Math.floor(k / p.w)])
    for (const c of cells) take(...c)
    fields.push({ cells, canal: -1, reach: 0 })
    watered.push(n)
  })
  const order = fields.map((_, n) => n).sort((a, b) => watered[a] - watered[b] || a - b)

  // The quarry is at the foot of the mountains, as far from the lava as it can be.
  const cuts: Cell[] = []
  for (let x = 1; x < W - 1; x++) if (town[at(x, TOP)] && ring(old, x, TOP) > 1 && ring(site, x, TOP) > 1 && !used[at(x, TOP)]) cuts.push([x, TOP])
  const gate: Cell[] = [[site.x - 1, site.y + 5], [site.x + 9, site.y + 5], [site.x + 3, site.y + 6], [site.x + 5, site.y + 6]]
  let road: Cell[] = []
  for (const c of cuts.sort((a, b) => Math.abs(span(a[0] - site.x - 4, a[1] - site.y) - 9) + noise(seed, 'cut', a[0]) * 5 - Math.abs(span(b[0] - site.x - 4, b[1] - site.y) - 9) - noise(seed, 'cut', b[0]) * 5)) {
    const to = gate.filter(([x, y]) => inside(x, y) && town[at(x, y)]).reduce((a, b) => (span(b[0] - c[0], b[1] - c[1]) < span(a[0] - c[0], a[1] - c[1]) ? b : a), gate[2])
    const r = route(seed, c, to, (x, y) => !town[at(x, y)] || used[at(x, y)] === 1 || ring(site, x, y) === 0 || ring(old, x, y) === 0, new Set())
    if (r) { road = r; break }
  }
  if (!road.length) road = [[site.x + 3, site.y + 6]]
  for (const c of road) take(...c)

  // The first cabin stands near the ring and the first spring, and the rest gather around it.
  const plots: Plot[] = []
  const paths: Cell[][] = []
  const trodden = new Set(road.map((c) => at(...c)))
  const houses = new Set<number>()
  let pot: Cell = [front[0], front[1]]
  let store = { x: front[0] - 3, y: front[1], w: 2, h: 2 }
  const wall = (x: number, y: number) => !town[at(x, y)] || houses.has(at(x, y)) || ring(site, x, y) === 0 || ring(old, x, y) === 0 || springs.some(([a, b]) => x >= a && x < a + 3 && y >= b && y < b + 2) || fields.some((f) => f.cells.some((c) => c[0] === x && c[1] === y))
  const fits = (x: number, y: number) => HOUSE.every(([a, b]) => free(x + a, y + b)) && [0, 1].every((a) => inside(x + a, y + 2) && town[at(x + a, y + 2)] === 1 && !houses.has(at(x + a, y + 2)) && (!used[at(x + a, y + 2)] || trodden.has(at(x + a, y + 2))) && ring(site, x + a, y + 2) > 0 && ring(old, x + a, y + 2) > 0)
  const settle = (x: number, y: number) => {
    const from: Cell = [x, y + 2]
    const own = new Set(HOUSE.map(([a, b]) => at(x + a, y + b)))
    const ends = plots.length ? plots.map((p): Cell => [p.x, p.y + 2]) : [[springs[0]?.[0] ?? x, y + 2] as Cell]
    const near = ends.reduce((a, b) => (span(b[0] - from[0], b[1] - from[1]) < span(a[0] - from[0], a[1] - from[1]) ? b : a))
    const way = plots.length ? route(seed, from, near, (a, b) => wall(a, b) || own.has(at(a, b)), trodden) : [from]
    if (!way) return false
    plots.push({ x, y, yard: [] })
    paths.push(way)
    for (const [a, b] of HOUSE) { houses.add(at(x + a, y + b)); take(x + a, y + b) }
    for (const c of way) { trodden.add(at(...c)); take(...c) }
    return true
  }
  const places = () => { const out: Cell[] = []; for (let y = TOP + 1; y < H - 2; y++) for (let x = 0; x < W - 1; x++) if (fits(x, y) && plots.every((p) => Math.abs(p.x - x) > 3 || Math.abs(p.y - y) > 3 || (Math.abs(p.x - x) === 3 && p.y !== y) || (Math.abs(p.y - y) === 3 && p.x !== x))) out.push([x, y]); return out }
  const s0 = springs[0] ?? front
  const firsts = places().sort((a, b) => first(a) - first(b))
  function first([x, y]: Cell) { return Math.abs(ring(old, x, y) - 4) + span(x - s0[0], y - s0[1]) * 0.8 + (y > H - 6 ? 3 : 0) + (y < TOP + 3 ? 2 : 0) + noise(seed, 'first', x, y) * 2 }
  firsts.some((c) => settle(...c))
  if (plots.length) {
    // The fire and the store, just past the first doorstep.
    const [hx, hy] = [plots[0].x, plots[0].y + 2]
    const open = (x: number, y: number) => free(x, y) || (trodden.has(at(x, y)) && !(x === hx && y === hy) && !houses.has(at(x, y)))
    let top = 99
    for (let y = TOP + 1; y < H; y++) for (let x = 0; x < W; x++) if (free(x, y)) { const c = span(x - hx - 1, y - hy - 1); if (c < top) { top = c; pot = [x, y] } }
    take(...pot)
    top = 99
    for (let y = TOP + 1; y < H - 2; y++) for (let x = 0; x < W - 1; x++) if (HOUSE.every(([a, b]) => free(x + a, y + b)) && open(x, y + 2)) { const c = span(x + 0.5 - pot[0], y - pot[1]) + (ring(old, x, y) < 4 ? 3 : 0); if (c < top) { top = c; store = { x, y, w: 2, h: 2 } } }
    for (const [a, b] of HOUSE) { take(store.x + a, store.y + b); houses.add(at(store.x + a, store.y + b)) }
  }
  while (plots.length && plots.length < 20) {
    const home = plots[0]
    const cost = ([x, y]: Cell) => Math.min(...plots.map((o) => span(o.x - x, o.y - y))) + span(home.x - x, (home.y - y) * 1.2) * 0.3 + noise(seed, 'next', x, y) * 3.4 + (plots.some((o) => (o.y === y && Math.abs(o.x - x) < 7) || (o.x === x && Math.abs(o.y - y) < 7)) ? 1.6 : 0)
    if (!places().map((c): [Cell, number] => [c, cost(c)]).sort((a, b) => a[1] - b[1]).slice(0, 40).some(([c]) => settle(...c))) break
  }

  // Graves lie a little way off, together, where nothing will ever be dug or built.
  const open: Cell[] = []
  for (let y = TOP + 1; y < H - 1; y++) for (let x = 0; x < W; x++) if (free(x, y) && golden[at(x, y)] > 0.6) open.push([x, y])
  const home: Cell = plots.length ? [plots[0].x, plots[0].y] : front
  const thick = (c: Cell) => open.reduce((n, o) => n + (span(o[0] - c[0], o[1] - c[1]) < 2.6 ? 1 : 0), 0)
  const middle = open.length ? open.map((c): [Cell, number] => [c, thick(c) - Math.abs(span(c[0] - home[0], c[1] - home[1]) - 9) * 0.6]).reduce((a, b) => (b[1] > a[1] ? b : a))[0] : front
  const graves = [...open].sort((a, b) => span(a[0] - middle[0], a[1] - middle[1]) - span(b[0] - middle[0], b[1] - middle[1])).slice(0, 14)
  const buried = new Set(graves.slice(0, 9).map((c) => at(...c)))

  // Yards take what's left beside each house.
  for (const p of plots) for (let b = -1; b <= 2; b++) for (let a = -1; a <= 2; a++) {
    const [x, y] = [p.x + a, p.y + b]
    if (!free(x, y) || buried.has(at(x, y)) || (b === 2 && a >= 0 && a < 2) || noise(seed, 'thing', x, y) > 0.34) continue
    take(x, y)
    p.yard.push({ x, y, what: GOODS[Math.floor(noise(seed, 'good', x, y) * GOODS.length)] })
  }

  // ---- The golden city
  const cx = site.x + 4.5
  const cy = site.y + 5.4
  const homes: Cell[] = []
  const solid = (x: number, y: number) => ring(site, x, y) === 0 || springs.some(([a, b]) => x > a - 2 && x < a + 3 && y > b - 2 && y < b + 2) || fields.some((f) => f.cells.some(([a, b]) => a > x - 1 && a < x + 2 && b > y - 1 && b < y + 2)) || graves.slice(0, 9).some(([a, b]) => a > x - 1 && a < x + 2 && b > y - 1 && b < y + 2)
  const stands = ([x, y]: Cell) => x >= 0.05 && x + 2 <= W - 0.05 && y >= TOP + 0.1 && y + 2.6 <= H && !solid(x, y) && !solid(x + 1, y + 1) && !solid(x + 1, y) && !solid(x, y + 1) && !solid(x, y + 2)
    && canals.every((c) => [[0, 0.7], [1, 0.4], [2, 0.7], [0, 2.1], [1, 2.2], [2, 2.1], [1, 1.2]].every(([a, b]) => away(c.line, x + a, y + b) > c.half + 0.45)) && homes.every((h) => Math.abs(h[0] - x) > 2.9 || Math.abs(h[1] - y) > 2.6)
  // Two by two, the same on either side. Where one side is off the map or in the way, the other stands alone.
  const wants: Cell[] = [[-5.1, 5.7], [-10.3, 2.1], [-10.8, -5.8], [-12.1, -1.8], [-17.3, 2.6], [-16.3, -7.8], [-19.5, -3], [-12.6, 6.6], [-8.6, 4.6], [-21.5, 1.4], [-19.8, 6.4], [-9.4, -2.4], [-14.6, 1.6], [-7.2, 7.4], [-24.4, -5], [-24.8, 3.6]]
  for (const pass of [0, 1, 2]) for (const [dx, dy] of wants) {
    if (homes.length >= 14) break
    const [a, b]: Cell[] = [[cx + dx, cy + dy], [cx - dx - 2, cy + dy]]
    if (pass === 0) { if (stands(a) && stands(b)) homes.push(a, b) } else for (const s of pass === 1 ? [a, b] : [[a[0] + 0.9, a[1] + 0.7], [b[0] - 0.9, b[1] + 0.7], [a[0] - 0.9, a[1] - 0.7], [b[0] + 0.9, b[1] - 0.7]] as Cell[]) if (homes.length < 12 && stands(s)) homes.push(s)
  }
  for (let y = H - 2.65; y > TOP && homes.length < 10; y -= 0.45) for (let x = 0.2; x < W - 2 && homes.length < 10; x += 0.6) if (stands([x, y]) && homes.every((h) => span(h[0] - x, (h[1] - y) * 1.2) > 4.4)) homes.push([x, y])
  // Bridges, so that everywhere can be walked to: both sides of the inner ring, its foot, and two over the outer one.
  const bridges: MagmaPlan['bridges'] = []
  const lava = new Set(canals.flatMap((c) => c.cells).map((c) => at(...c)))
  const ground = (x: number, y: number) => inside(x, y) && !lava.has(at(x, y)) && ring(site, x, y) > 0 && !springs.some(([a, b]) => x >= a && x < a + 3 && y >= b && y < b + 2) && !homes.some(([a, b]) => x + 0.5 > a && x + 0.5 < a + 2 && y + 0.5 > b + 0.2 && y + 0.5 < b + 2)
  const over = (n: number, share: number) => {
    let best = -1
    let flat = true
    let top = 0.16
    canals[n].cells.forEach(([x, y], k) => {
      const far = Math.abs(canals[n].along[k] - share)
      if (far >= top) return
      for (const f of [true, false]) if (f ? ground(x - 1, y) && ground(x + 1, y) : ground(x, y - 1) && ground(x, y + 1)) { best = k; flat = f; top = far; break }
    })
    if (best >= 0) bridges.push({ canal: n, cells: [best], flat })
  }
  over(3, 0.52)
  over(4, 0.52)
  over(2, 0.42)
  for (const n of [5, 6]) { over(n, 0.3); over(n, 0.66) }

  // ---- Mushrooms
  const caps: Cap[] = []
  const shows: Cap[] = []
  for (let y = TOP; y < H; y++) for (let x = 0; x < W; x++) {
    const i = at(x, y)
    const luck = noise(seed, 'cap', i)
    const px = x + 0.25 + noise(seed, 'cx', i) * 0.5
    const py = y + 0.75 + noise(seed, 'cy', i) * 0.25
    if (ring(site, x, y) === 0 || springs.some(([a, b]) => x >= a && x < a + 3 && y >= b && y < b + 2)) continue
    let near = 99
    let turn = 0
    let by = 0
    springs.forEach(([a, b], n) => { const d = span(px - a - 1.5, (py - b - 1) * 1.25); if (d < near) { near = d; turn = d; by = n } })
    const chance = near < 2.6 ? 0.5 : near < 4.5 ? 0.2 : near < 9 ? 0.075 : 0.03
    if (luck < chance && golden[i] > 0.35) caps.push({ x: px, y: py, size: 14 + (hash(seed, 'size', i) % 5) * 2 + (near < 4 ? 3 : 0), big: noise(seed, 'big', i) < 0.45, tint: hash(seed, 'tint', i) % 3, turn: turn + noise(seed, 'turn', i) * 2.5, by })
  }
  // Rows along the canals, and a grove on each side of the furnace. The same on both sides.
  const seen = new Set<number>()
  for (let k = 0; k < 330; k++) {
    const a = noise(seed, 'gx', k) * 17.5
    const y = TOP + 0.9 + noise(seed, 'gy', k) * (H - TOP - 1)
    const d = Math.min(...canals.map((c) => away(c.line, cx - a, y) - c.half))
    if (d < 0.75 || d > 2.5 || a < 1.1 || (a < 5 && y > site.y - 0.2 && y < site.y + 6.6)) continue
    const both: Cell[] = [[cx - a, y], [cx + a, y]]
    for (const [x, b] of both) {
      const [u, v] = [Math.floor(x), Math.floor(b)]
      if (!inside(u, v) || seen.has(at(u, v)) || springs.some(([p, q]) => x > p - 0.2 && x < p + 3.2 && b > q && b < q + 2.7) || fields.some((f) => f.cells.some(([p, q]) => p === u && (q === v || q === v - 1))) || homes.some(([p, q]) => x > p - 0.35 && x < p + 2.35 && b > q && b < q + 2.7) || graves.some(([p, q]) => p === u && q === v) || shows.some((s) => span(s.x - x, (s.y - b) * 1.4) < 1.25)) continue
      seen.add(at(u, v))
      shows.push({ x, y: b, size: [26, 20, 24, 18, 28, 16][k % 6], big: k % 3 !== 2, tint: k % 3, turn: 2 + d + noise(seed, 'later', k) * 3, by: -1 })
    }
  }

  return {
    site, standing: [old], plots, paths, fields: order.map((n) => fields[n]), watered: order.map((n) => watered[n]), canals: [], roads: [road], lanes: [], graves, sphinx: null,
    pot, store, springs, rivers, far, quarry: [road[0]], homes, bridges, caps, shows, ducts: canals,
  }
}
