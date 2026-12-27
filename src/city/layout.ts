import { hash, noise, span } from '../core/rng'
import { H, SIZE, TOP, W, at, findSite, inLake, most, ring, route, settle, type Cell, type City, type Field, type Plot, type Wonder } from '../wonders/land'

/** Where everything in the valley goes, decided before anyone arrives. */
export interface Ground {
  site: Wonder
  standing: Wonder[]
  /** In the order they'll be built, spreading out from the first cabin. */
  plots: Plot[]
  /** The footpath from each house to the nearest one before it. */
  paths: Cell[][]
  fields: Field[]
  canals: Cell[][]
  /** From each quarry to the wonder. */
  roads: Cell[][]
  lanes: Cell[]
  graves: Cell[]
  sphinx: Cell | null
}

export const inside = (x: number, y: number) => x >= 0 && y >= TOP && x < W && y < H
export const door = (p: Plot): Cell => [p.x, Math.min(H - 1, p.y + 2)]
const far = (a: Cell, b: Cell) => span(a[0] - b[0], a[1] - b[1])

const plans = new Map<string, Ground>()
/** Plans a valley, or remembers the plan if it was needed not long ago. Nobody may change a plan: a valley makes its own copies. */
export function layGround(seed: number, tree?: Wonder): Ground {
  const key = `${seed}:${tree ? `${tree.x},${tree.y}` : ''}`
  let plan = plans.get(key)
  if (!plan) {
    plan = planGround(seed, tree)
    if (plans.size >= 40) plans.delete(plans.keys().next().value!)
    plans.set(key, plan)
  }
  return plan
}

function planGround(seed: number, tree = findSite(seed + 202, 'tree', [], [])): Ground {
  const standing = [tree]
  let best: { site: Wonder; city: City } | null = null
  let top = -1
  const tried = new Set<number>()
  for (let n = 0; n < 16; n++) {
    const site = findSite(seed + n * 7919, 'pyramid', standing, [])
    // The same ground always makes the same city.
    if (tried.has(at(site.x, site.y))) continue
    tried.add(at(site.x, site.y))
    const city = settle(seed, standing, site, 3)
    const food = city.quarters.reduce((m, q) => m + q.fields.reduce((k, f) => k + f.cells.length, 0), 0)
    const homes = city.quarters.reduce((m, q) => m + q.plots.length, 0)
    const good = Math.min(1, food / 56) + Math.min(1, homes / 21)
    if (good > top) { top = good; best = { site, city } }
    if (good > 1.86) break
  }
  const { site, city } = best!
  const wall = (x: number, y: number) => inLake(x, y) || ring(site, x, y) === 0 || standing.some((o) => ring(o, x, y) === 0)

  // The first cabin stands near the water, and the rest gather around it.
  // Every front door has to open onto ground that the rest can be reached from.
  const doors = city.quarters.flatMap((q) => q.plots)
  const bodies = new Set(doors.flatMap((p) => [at(p.x, p.y), at(p.x + 1, p.y), at(p.x, p.y + 1), at(p.x + 1, p.y + 1)]))
  const reach = doors.map((p) => spread(door(p), (x, y) => wall(x, y) || bodies.has(at(x, y)))).reduce((a, b) => (b.size > a.size ? b : a), new Set<number>())
  const left = doors.filter((p) => reach.has(at(...door(p))))
  const water: Cell = [6, 12]
  const plots: Plot[] = []
  while (left.length) {
    const score = (p: Plot) => {
      const c: Cell = [p.x, p.y]
      if (!plots.length) return far(c, water) + (p.y > H - 5 ? 4 : 0) + (p.y < TOP + 2 ? 3 : 0) + noise(seed, 'first', p.x, p.y) * 2
      return Math.min(...plots.map((o) => far([o.x, o.y], c))) + far([plots[0].x, plots[0].y], c) * 0.3 + noise(seed, 'next', p.x, p.y) * 2
    }
    plots.push(...left.splice(left.indexOf(most(left, (p) => -score(p))), 1))
  }
  const houses = new Set(plots.flatMap((p) => [at(p.x, p.y), at(p.x + 1, p.y), at(p.x, p.y + 1), at(p.x + 1, p.y + 1)]))
  const trodden = new Set<number>()
  const paths = plots.map((p, n) => {
    const from = door(p)
    const near = n ? plots.slice(0, n).map(door).reduce((a, b) => (far(b, from) < far(a, from) ? b : a)) : water
    const r = route(seed, from, near, (x, y) => wall(x, y) || (houses.has(at(x, y)) && (x !== near[0] || y !== near[1]) && (x !== from[0] || y !== from[1])), trodden) ?? [from]
    for (const c of r) trodden.add(at(...c))
    return r
  })

  // Graves go on open ground, a little way off.
  const used = new Set([...houses, ...trodden, ...city.lanes.map((c) => at(...c)), ...city.canals.flat().map((c) => at(...c)),
    ...city.quarters.flatMap((q) => [...q.road, ...q.fields.flatMap((f) => f.cells), ...q.plots.flatMap((p) => p.yard.map((o): Cell => [o.x, o.y]))]).map((c) => at(...c))])
  const open = Array.from({ length: W * H }, (_, i): Cell => [i % W, Math.floor(i / W)]).filter(([x, y]) => inside(x, y) && y < H - 1 && !wall(x, y) && !used.has(at(x, y)) && ring(site, x, y) > 3 && shore(x, y) > 1.9)
  const home: Cell = [plots[0].x, plots[0].y]
  const middle = open.length ? most(open, (c) => open.reduce((n, o) => n + (far(o, c) < 2.6 ? 1 : 0), 0) - Math.abs(far(c, home) - 9) * 0.5) : home
  // The graveyard spreads outward from the first grave.
  const graves: Cell[] = []
  const spots = [...open]
  while (graves.length < 40 && spots.length) {
    // Each one beside another where it can be, so they keep together.
    const score = (c: Cell) => far(c, middle) + (graves.length && !graves.some((o) => Math.abs(o[0] - c[0]) <= 1 && Math.abs(o[1] - c[1]) <= 1) ? 30 : 0)
    graves.push(...spots.splice(spots.indexOf(most(spots, (c) => -score(c))), 1))
  }
  const toHome = (f: Field) => far(f.cells[0], home) + (f.canal < 0 ? 0 : 6 + f.reach)
  return {
    site, standing, plots, paths, graves, sphinx: sphinxAt(site, standing), canals: city.canals, lanes: city.lanes,
    roads: city.quarters.map((q) => q.road),
    fields: city.quarters.flatMap((q) => q.fields).sort((a, b) => toHome(a) - toHome(b)),
  }
}

/** Everywhere that can be walked to from here. */
function spread(from: Cell, wall: (x: number, y: number) => boolean): Set<number> {
  const out = new Set(wall(...from) ? [] : [at(...from)])
  for (const i of out) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const [x, y] = [(i % W) + a, Math.floor(i / W) + b]; if (inside(x, y) && !wall(x, y)) out.add(at(x, y)) }
  return out
}

// ---- The golden city ------------------------------------------------------
/** Where the old wonder's rubble comes down: on its own ground, all around it, and farther on the side it falls to. */
export function rubbleOf(old: Wonder, way: 1 | -1, site: Wonder): Cell[] {
  const [w, h] = SIZE[old.kind]
  const out: Cell[] = []
  for (let y = old.y - 1; y <= old.y + h; y++) for (let x = old.x - 4; x < old.x + w + 4; x++) {
    if (!inside(x, y) || inLake(x, y) || ring(site, x, y) === 0) continue
    const r = ring(old, x, y)
    const side = way > 0 ? x >= old.x + w : x < old.x
    if (r === 0 || (r === 1 && noise('edge', x, y) < 0.8) || (side && y >= old.y && y < old.y + h && r <= 4 - (noise('spill', x, y) < 0.4 ? 1 : 0))) out.push([x, y])
  }
  return out
}

/** Rubble in short rows, the outside first, each cleared by one person walking along it. */
export function heaps(rubble: Cell[], old: Wonder): Cell[][] {
  const left = new Set(rubble.map((c) => at(...c)))
  const [mx, my] = [old.x + SIZE[old.kind][0] / 2, old.y + SIZE[old.kind][1] / 2]
  const out: Cell[][] = []
  for (const [x, y] of [...rubble].sort((a, b) => a[1] - b[1] || a[0] - b[0])) {
    if (!left.has(at(x, y))) continue
    const row: Cell[] = []
    for (let a = x; row.length < 5 && a < W && left.has(at(a, y)); a++) { row.push([a, y]); left.delete(at(a, y)) }
    out.push(row)
  }
  const away = (r: Cell[]) => far(r[r.length >> 1], [mx, my])
  return out.sort((a, b) => away(b) - away(a))
}

/** A new quarter for ground that has come free: houses with room to breathe, a lane through the middle, and paths to the rest. */
export function newQuarter(seed: number, g: Ground, ground: Cell[], old: Wonder, trails: Cell[] = []): { plots: Plot[]; paths: Cell[][]; lanes: Cell[] } {
  const free = new Set(ground.map((c) => at(...c)))
  const taken = new Set([
    ...g.plots.flatMap((p) => [[p.x, p.y], [p.x + 1, p.y], [p.x, p.y + 1], [p.x + 1, p.y + 1], ...p.yard.map((o) => [o.x, o.y])]),
    ...g.fields.flatMap((f) => f.cells), ...g.canals.flat(), ...g.roads.flat(), ...g.lanes, ...g.graves, ...trails,
  ].map(([x, y]) => at(x, y)))
  const wall = (x: number, y: number) => inLake(x, y) || ring(g.site, x, y) === 0
  // The lane runs through where the old wonder stood, and joins the nearest road at each end.
  const [w, h] = SIZE[old.kind]
  const roads = new Set([...g.roads.flat(), ...g.lanes].map((c) => at(...c)))
  const joins = [...g.roads.flat(), ...g.lanes].filter(([x, y]) => !free.has(at(x, y)))
  const middle: Cell = [old.x + (w >> 1), old.y + (h >> 1)]
  const lanes: Cell[] = []
  if (joins.length) for (const side of [-1, 1]) {
    const near = joins.filter(([x]) => (x - middle[0]) * side >= 0)
    const to = (near.length ? near : joins).reduce((a, b) => (far(b, middle) < far(a, middle) ? b : a))
    for (const c of route(seed + side, middle, to, (x, y) => wall(x, y) || (taken.has(at(x, y)) && !roads.has(at(x, y))), roads) ?? []) {
      if (!roads.has(at(...c)) && !lanes.some((o) => o[0] === c[0] && o[1] === c[1])) lanes.push(c)
    }
  }
  for (const c of lanes) taken.add(at(...c))
  const plots: Plot[] = []
  const spots = [...ground].sort((a, b) => far(a, middle) + noise(seed, 'new', ...a) * 2 - far(b, middle) - noise(seed, 'new', ...b) * 2)
  for (const [x, y] of spots) {
    const body: Cell[] = [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]]
    if (body.some(([a, b]) => !inside(a, b) || !free.has(at(a, b)) || taken.has(at(a, b)) || ring(g.site, a, b) <= 1) || y + 2 >= H) continue
    if (plots.some((o) => Math.abs(o.x - x) < 3 && Math.abs(o.y - y) < 3)) continue
    for (const c of body) taken.add(at(...c))
    plots.push({ x, y, yard: [] })
  }
  const GARDEN = ['T2,2', 'A0,1', '=seedling', 'T4,21', 'T1,18', 'T8,28', 'T4,28', 'T7,5']
  for (const p of plots) for (let b = -1; b <= 2; b++) for (let a = -1; a <= 2; a++) {
    const [x, y] = [p.x + a, p.y + b]
    const k = noise(seed, 'newyard', x, y)
    if (!inside(x, y) || !free.has(at(x, y)) || taken.has(at(x, y)) || (b === 2 && a === 0) || k > 0.5) continue
    taken.add(at(x, y))
    p.yard.push({ x, y, what: GARDEN[Math.floor((k / 0.5) * GARDEN.length)] })
  }
  const solid = new Set([...g.plots, ...plots].flatMap((p) => [at(p.x, p.y), at(p.x + 1, p.y), at(p.x, p.y + 1), at(p.x + 1, p.y + 1)]))
  const ways = [...lanes, ...g.lanes, ...g.roads.flat()]
  const paths = plots.map((p) => {
    const from = door(p)
    const to = ways.length ? ways.reduce((a, b) => (far(b, from) < far(a, from) ? b : a)) : door(g.plots[0])
    return route(seed, from, to, (x, y) => wall(x, y) || (solid.has(at(x, y)) && (x !== from[0] || y !== from[1])), roads) ?? [from]
  })
  return { plots, paths, lanes }
}

/** How far a tile is from the lake: 1.05 is the water's edge. */
export const shore = (x: number, y: number) => Math.sqrt(((x - 3) * (x - 3)) / 9 + ((y - 12) * (y - 12)) / 3)
/** Where the sphinx can sit: beside the front door, on whichever side is free. */
export function sphinxAt(site: Wonder, standing: Wonder[]): Cell | null {
  const y = site.y + 7
  const x = [site.x - 1, site.x + 8].find((c) => c >= 0 && c < W && !inLake(c, y) && !standing.some((o) => ring(o, c, y) === 0))
  return x === undefined ? null : [x, y]
}
/** Where rafts go, in the order they're lashed on: from the front of the pyramid at the waterline, outward. */
export function rafts(site: Wonder): Cell[] {
  const first: Cell = [site.x + 3, site.y + 5]
  const out: Cell[] = []
  const seen = new Set([at(...first)])
  const open: Cell[] = [first]
  while (open.length && out.length < 30) {
    // The nearest one next, so they stay in one piece.
    open.sort((a, b) => span(a[0] - first[0] - 0.5, (a[1] - first[1]) * 1.6) - span(b[0] - first[0] - 0.5, (b[1] - first[1]) * 1.6))
    const [x, y] = open.shift()!
    out.push([x, y])
    for (const [a, b] of [[x + 1, y], [x - 1, y], [x, y + 1]] as Cell[]) if (inside(a, b) && b >= site.y + 5 && !seen.has(at(a, b))) { seen.add(at(a, b)); open.push([a, b]) }
  }
  return out
}

export type Paving = 'yard' | 'plaza' | 'avenue' | 'moat' | 'bridge' | 'lawn' | 'pool' | 'field'
export interface Fine { x: number; y: number; what: 'house' | 'palace' | 'tree' | 'fir' | 'lamp' | 'palm' | 'wall' | 'gate'; ring: number; look: number }
/** A stretch of a ring that one person can lay without stopping. */
export interface Strip { ring: number; cells: Cell[] }
export interface Golden { tiles: (Paving | null)[]; ring: number[]; things: Fine[]; strips: Strip[]; last: number }

/**
 * The same city, straightened: a moat, then avenues and blocks in turn, all
 * mirrored across the wonder's two axes. Built outward, one ring at a time.
 */
export function golden(seed: number, site: Wonder, standing: Wonder[], graves: Cell[] = [], gardens = true): Golden {
  const tiles: (Paving | null)[] = Array(W * H).fill(null)
  const rings: number[] = Array(W * H).fill(0)
  const things: Fine[] = []
  // Steps away from the two middle columns, and from the two middle rows. 0 is on the axis.
  const across = (x: number) => (x <= site.x + 3 ? site.x + 3 - x : x - site.x - 4)
  const down = (y: number) => (y <= site.y + 3 ? site.y + 3 - y : y - site.y - 4)
  const park = (x: number, y: number) => standing.some((o) => ring(o, x, y) <= 1)
  // The lake gets straight edges.
  const basin = (x: number, y: number) => x <= 5 && y >= 10 && y <= 14
  // The dead aren't built over. Their ground is walled in, and becomes a garden.
  const yard = new Set(graves.map((c) => at(...c)))
  const wall = new Set(graves.flatMap(([x, y]) => [-1, 0, 1].flatMap((a) => [-1, 0, 1].map((b): Cell => [x + a, y + b]))).filter(([x, y]) => inside(x, y) && !yard.has(at(x, y)) && !inLake(x, y) && ring(site, x, y) > 3).map((c) => at(...c)))
  let last = 0
  for (let y = TOP; y < H; y++) for (let x = 0; x < W; x++) {
    const i = at(x, y)
    const r = ring(site, x, y)
    rings[i] = r
    last = Math.max(last, r)
    if (r === 0) { tiles[i] = 'plaza'; continue }
    const axis = across(x) === 0 || down(y) === 0
    if (yard.has(i) || (wall.has(i) && !standing.some((o) => ring(o, x, y) === 0))) tiles[i] = 'yard'
    else if (basin(x, y)) tiles[i] = 'pool'
    else if (standing.some((o) => ring(o, x, y) === 0)) tiles[i] = 'lawn'
    else if (r === 1) tiles[i] = 'plaza'
    else if (r === 2) tiles[i] = axis ? 'bridge' : 'moat'
    else if (r === 3) tiles[i] = 'plaza'
    else if (park(x, y)) tiles[i] = 'lawn'
    else if (axis || r % 6 === 0 || (x === 6 && y >= 9 && y <= 15) || (x < 7 && (y === 9 || y === 15))) tiles[i] = 'avenue'
    else tiles[i] = 'lawn'
  }
  const free = (cells: Cell[]) => cells.every(([x, y]) => inside(x, y) && tiles[at(x, y)] === 'lawn' && !park(x, y) && !basin(x, y) && !taken.has(at(x, y)))
  const taken = new Set<number>()
  const ORDER = ['house', 'pool', 'house', 'house', 'field', 'house', 'garden'] as const
  // Blocks are laid out in one corner, then mirrored into the other three.
  for (let band = 0; band < 10; band++) {
    const out = 4 + band * 3
    const block = (n: number, flip: boolean) => {
      const plan = ORDER[(band * 5 + n + (flip ? 2 : 0) + hash(seed, 'order') % 7) % 7]
      const what = plan === 'garden' && !gardens ? 'house' : plan
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
        const place = (a: number, b: number, w: number): Cell => {
          // a runs along the band, b outward from the wonder.
          const [u, v] = flip ? [b + 3, a] : [a, b + 3]
          return [sx < 0 ? site.x + 3 - u - (flip ? 1 : w - 1) : site.x + 4 + u, sy < 0 ? site.y + 3 - v - (flip ? w - 1 : 1) : site.y + 4 + v]
        }
        const put = (along: number, w: number, kind: typeof what | 'palace' | 'tree') => {
          const [x, y] = place(along, out, w)
          const [cw, ch] = flip ? [2, w] : [w, 2]
          const cells = Array.from({ length: cw * ch }, (_, i): Cell => [x + (i % cw), y + Math.floor(i / cw)])
          if (!free(cells)) return
          for (const c of cells) taken.add(at(...c))
          // Nothing stands until the street has reached all of it.
          const reach = Math.max(...cells.map((c) => rings[at(...c)]))
          if (kind === 'house' || kind === 'palace') things.push({ x, y, what: kind, ring: reach, look: (n + band) % 3 })
          else if (kind === 'pool' || kind === 'field') for (const c of cells) tiles[at(...c)] = kind
          else for (const [a, b] of cells) things.push({ x: a, y: b, what: kind === 'tree' ? 'fir' : 'tree', ring: reach, look: 0 })
        }
        if (!band && !n && !flip) { put(1, 3, 'palace'); put(4, 1, 'tree'); continue }
        const from = 1 + n * 3 + (!band && !flip ? 1 : 0)
        put(from, 2, what)
        put(from + 2, 1, 'tree')
      }
    }
    for (let n = 0; n < 11; n++) { block(n, false); block(n, true) }
  }
  // Where the lake and the old wonder took most of the blocks, houses fill the lawns that are left.
  const spare = Array.from({ length: W * H }, (_, i): Cell => [i % W, Math.floor(i / W)]).sort((a, b) => rings[at(...a)] - rings[at(...b)])
  for (const [x, y] of spare) {
    if (things.filter((o) => o.what === 'house').length >= 14) break
    const cells: Cell[] = [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]]
    if (!free(cells) || things.some((o) => o.what === 'house' && Math.abs(o.x - x) < 3 && Math.abs(o.y - y) < 3)) continue
    for (const c of cells) taken.add(at(...c))
    things.push({ x, y, what: 'house', ring: Math.max(...cells.map((c) => rings[at(...c)])), look: (x + y) % 3 })
  }
  if (gardens && things.filter((o) => o.what === 'house' || o.what === 'palace').length < 12) return golden(seed, site, standing, graves, false)
  // Lamps at even steps, where avenues meet.
  for (let y = TOP; y < H; y++) for (let x = 0; x < W; x++) {
    const r = rings[at(x, y)]
    if (park(x, y)) continue
    const [u, v] = [across(x), down(y)]
    if ((r === 1 && u === 4 && v === 4) || (r === 3 && (u === v ? u === 6 : (u === 6 && v === 2) || (v === 6 && u === 2)))) things.push({ x, y, what: 'lamp', ring: r, look: 0 })
  }
  // One gap in the wall, on the side nearest the wonder.
  // Only around the outside. What's between the graves is garden.
  const outside = (i: number) => [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]].some(([a, b]) => { const [x, y] = [(i % W) + a, Math.floor(i / W) + b]; return inside(x, y) && tiles[at(x, y)] !== 'yard' })
  const walls = [...wall].filter((i) => tiles[i] === 'yard' && outside(i))
  const gate = walls.length ? walls.reduce((a, b) => (rings[b] < rings[a] ? b : a)) : -1
  for (const i of walls) things.push({ x: i % W, y: Math.floor(i / W), what: i === gate ? 'gate' : 'wall', ring: rings[i], look: 0 })
  // The old wonder gets a park of its own.
  for (const o of standing) for (let y = TOP; y < H; y++) for (let x = 0; x < W; x++) {
    if (ring(o, x, y) !== 1 || tiles[at(x, y)] !== 'lawn' || rings[at(x, y)] < 4) continue
    if ((x + y) % 2 === 0) things.push({ x, y, what: x % 3 ? 'tree' : 'palm', ring: rings[at(x, y)], look: 0 })
  }
  return { tiles, ring: rings, things, strips: strips(site, standing, tiles, last), last }
}

/** Ground that needs no work to be part of the golden city. */
export const given = (standing: Wonder[], x: number, y: number) => inLake(x, y) || standing.some((o) => ring(o, x, y) === 0)

/** Each ring, followed around and cut into short stretches. */
function strips(site: Wonder, standing: Wonder[], tiles: (Paving | null)[], last: number): Strip[] {
  const out: Strip[] = []
  for (let r = 1; r <= last; r++) {
    const [x0, y0, x1, y1] = [site.x - r, site.y - r, site.x + 7 + r, site.y + 7 + r]
    const around: Cell[] = []
    for (let x = x0; x < x1; x++) around.push([x, y0])
    for (let y = y0; y < y1; y++) around.push([x1, y])
    for (let x = x1; x > x0; x--) around.push([x, y1])
    for (let y = y1; y > y0; y--) around.push([x0, y])
    let run: Cell[] = []
    const cut = () => { if (run.length) out.push({ ring: r, cells: run }); run = [] }
    for (const c of around) {
      // The lake is already water, and nobody digs under the old wonder.
      if (!inside(...c) || !tiles[at(...c)] || given(standing, ...c)) { cut(); continue }
      run.push(c)
      if (run.length === 7) cut()
    }
    cut()
  }
  return out
}
