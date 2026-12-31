import { noise, span } from '../core/rng'
import { H, SIZE, TOP, W, at, inLake, type Cell } from '../wonders/land'
import { raging } from './blaze'
import { paved } from './golden'
import { door, inside } from './layout'
import { DAY, LONG, SAND, famished, living, once, rehome, roll, say, sow, stormy, wet, years, bury, type Farm, type Valley } from './sim'
import { taken } from './winter'

/**
 * The sand in the first age, grain by grain. Wind carries it along, it settles
 * where it's sheltered or runs into something, and a pile that's too steep
 * slides. Nobody draws a dune: they form by themselves. What people clear is
 * decided here too, so whatever they don't get to in time is really lost.
 */
export interface Sand {
  /** How many grains lie on each block, row by row from the top of the land. */
  h: number[]
  /** How often the wind has blown. */
  rounds: number
  /** What people have set out to clear lately: a few tiles in a row, and when. */
  dug: Stroke[]
  fences: Fence[]
  /** The house a dune is leaning on, and whether they'll save it. */
  siege: { plot: number; hour: number; lost: boolean } | null
  /** Houses left to the sand. */
  lost: { plot: number; hour: number; bare?: boolean }[]
  /** Somebody caught by a storm, where they lie, and whether they'll be found in time. */
  under: { id: number; i: number; hour: number; saved: boolean } | null
  /** Old things in the ground: whether a dune has covered them yet, and passed on. */
  relics: { i: number; state: 'hidden' | 'covered' | 'found' }[]
  /** Fields without water, and for how many hours. */
  thirst: [number, number][]
}
export interface Stroke { cells: Cell[]; hour: number }
export interface Fence { cells: Cell[]; palms: Cell[]; since: number }

/** Blocks of two pixels: this many across, and down from the foot of the mountains. */
export const COLS = W * 8
export const ROWS = (H - TOP) * 8
const N = COLS * ROWS
/** Grains on each block, on average, before this much of something is hidden. */
const DEEP = 3
/** A canal runs until there's more than this in it. */
const CLOGGED = 6
/** Grains in the valley for each block of it, when the wind brings as much as it takes. */
const PLENTY = 2
/** Grains a storm lets go of each hour, if they all came down. */
const FALLS = 9000
/** How high it has to be against a fence before it blows over. */
const BRIM = 15
/** Hours a house is dug at, days it stays under, and hours somebody can last. */
const SIEGE = 26
const SWALLOWED = 8
const RESCUE = 9

/** Which way it blows in this valley: 1 is from the left. */
export const windOf = (v: Valley): 1 | -1 => (noise(v.seed, 'wind') < 0.5 ? 1 : -1)
const blockOf = (x: number, y: number) => (y - TOP) * 8 * COLS + x * 8

// ---- Looking at it --------------------------------------------------------------
const depths = new WeakMap<Sand, Float32Array>()
/** How deep it lies on each tile, on average. Worked out once after every change. */
export function depthsOf(v: Valley): Float32Array {
  const s = v.sand
  if (!s) return NOTHING
  let of = depths.get(s)
  if (of) return of
  of = new Float32Array(W * H)
  for (let b = 0, k = 0; b < ROWS; b++) { const row = ((b >> 3) + TOP) * W; for (let a = 0; a < COLS; a++, k++) if (s.h[k]) of[row + (a >> 3)] += s.h[k] / 64 }
  depths.set(s, of)
  return of
}
const NOTHING = new Float32Array(W * H)
/** Is this tile under so much sand that there's no telling what it was? */
export const buried = (v: Valley, i: number) => depthsOf(v)[i] > DEEP
/** How bad a storm is, or how much of what they need is still under what it left. */
export function drifts(v: Valley): number {
  if (!v.sand || !v.storm || v.hour < v.storm.from) return 0
  if (stormy(v)) return (v.hour - v.storm.from) / (v.storm.to - v.storm.from)
  const all = tended(v)
  return all.length ? Math.min(1, (all.filter((o) => buried(v, o.i)).length / all.length) * 1.6) : 0
}
/** The first tile of each canal that's full of sand. Nothing past it gets any water. */
export function clogged(v: Valley, n: number): number {
  const deep = depthsOf(v)
  const k = v.canals[n].findIndex((c, k) => k < v.dug[n] && !inLake(...c) && deep[at(...c)] > CLOGGED)
  return k < 0 ? 999 : k
}
const parched = (v: Valley, f: Farm) => f.canal >= 0 && clogged(v, f.canal) <= f.reach
/** Nobody builds where a house is still under. */
export const sunken = (v: Valley, plot: number) => !!v.sand?.lost.some((o) => o.plot === plot && v.hour - o.hour < SWALLOWED * DAY)

// ---- The wind ---------------------------------------------------------------------
/** Quick numbers from 0 to 1, the same on every machine. */
function dice(seed: number) {
  let s = seed | 0
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
/** Something that changes slowly along a line, from 0 to 1. */
function sway(seed: number, id: string, x: number, t: number) {
  const [a, b] = [Math.floor(x), Math.floor(t)]
  const [u, w] = [x - a, t - b]
  const mix = (k: number) => noise(seed, id, a, k) * (1 - u) + noise(seed, id, a + 1, k) * u
  return mix(b) * (1 - w) + mix(b + 1) * w
}
const wall = new Uint8Array(N)
const FENCE = 2
/** Whatever stands in its way, and the water it sinks in. */
function survey(v: Valley) {
  const sea = Uint8Array.from({ length: W * H }, (_, i) => (inLake(i % W, Math.floor(i / W)) || (v.phase === 'gold' && /moat|pool|bridge/.test(paved(v, i) ?? '')) ? 1 : 0))
  for (let i = 0; i < N; i++) water[i] = sea[tileOf(i)]
  wall.fill(0)
  const box = (x: number, y: number, w: number, h: number, kind = 1) => { for (let b = Math.max(0, y); b < Math.min(ROWS, y + h); b++) for (let a = Math.max(0, x); a < Math.min(COLS, x + w); a++) wall[b * COLS + a] = kind }
  for (const h of v.houses) { const p = v.plots[h.plot]; box(p.x * 8 + 2, (p.y - TOP) * 8 + 8, 12, 7) }
  for (const o of [...v.standing, ...(v.stones > 0 ? [v.site] : [])]) { const [w, h] = SIZE[o.kind]; const tree = o.kind === 'tree' ? 18 : 0; box(o.x * 8 + tree, (o.y + h - 2 - TOP) * 8, w * 8 - tree * 2, 14) }
  for (const f of v.sand!.fences) for (const [x, y] of f.cells) box(x * 8 + 3, (y - TOP) * 8, 1, 8, FENCE)
}
/** The eight blocks around one: across, down, both together, and how much less a drop counts for being farther off. */
const DX = Int32Array.of(1, 1, 0, -1, -1, -1, 0, 1)
const DY = Int32Array.of(0, 1, 1, 1, 0, -1, -1, -1)
const DI = DX.map((x, k) => x + DY[k] * COLS)
const LESS = Float64Array.of(1, 0.71, 1, 0.71, 1, 0.71, 1, 0.71)
/** The grains while they're being moved. */
const h = new Int16Array(N)
let whose: Sand | null = null
/** Moves some of the sand, and puts it back. Nothing else ever changes it. */
function stir(v: Valley, work: () => void) {
  const s = v.sand!
  survey(v)
  if (whose !== s) for (let i = 0; i < N; i++) h[i] = s.h[i]
  whose = s
  if (v.phase === 'gold') for (let i = 0; i < N; i++) if (water[i]) h[i] = 0
  work()
  for (let i = 0; i < N; i++) s.h[i] = h[i]
  depths.delete(s)
}
/** A pile that's too steep slides, a grain at a time, until it's at rest. */
function slide(i: number, R: () => number) {
  for (let k = 0; k < 24; k++) {
    const own = h[i]
    if (own < 3) return
    const x = i % COLS
    const luck = R()
    const from = (luck * 8) | 0
    let to = -1
    let best = luck * 8 - from < 0.5 ? 2 : 3
    for (let m = 0; m < 8; m++) {
      const d = (m + from) & 7
      const j = i + DI[d]
      if (j < 0 || j >= N) continue
      const drop = (own - h[j]) * LESS[d]
      if (drop > best && !wall[j] && x + DX[d] >= 0 && x + DX[d] < COLS) { best = drop; to = j }
    }
    if (to < 0) return
    h[i]--
    h[to]++
    i = to
  }
}
const tileOf = (i: number) => ((Math.floor(i / COLS) >> 3) + TOP) * W + ((i % COLS) >> 3)
const water = new Uint8Array(N)
const settle = (i: number, R: () => number) => { if (!water[i] && !wall[i]) { h[i]++; slide(i, R) } }
/** Every block with sand on it. */
const sandy = new Int32Array(N)
const rough = new Float32Array(N)
let roughly = NaN

/** One round of it. `gale` is a storm, which is strong everywhere at once and brings far more sand. */
function blow(v: Valley, gale: boolean) {
  const wind = windOf(v)
  const t = ++v.sand!.rounds
  const R = dice(v.seed * 7919 + t * 104729)
  if (roughly !== v.seed) { roughly = v.seed; for (let i = 0; i < N; i++) { const q = sway(v.seed, 'rough', (i % COLS) / 22, Math.floor(i / COLS) / 15); rough[i] = 0.05 + q * q * 0.7 } }
  // Gusts come and go in bands across the valley, and never blow quite straight.
  const gusts = Array.from({ length: ROWS }, (_, y) => (gale ? 0.9 : Math.max(0.06, sway(v.seed, 'gust', y / 17, t / 21) * 1.7 - 0.4)))
  const slant = (sway(v.seed, 'slant', 0, t / 45) - 0.5) * 1.5
  let all = 0
  let many = 0
  for (let i = 0; i < N; i++) if (h[i]) { all += h[i]; sandy[many++] = i }
  // New sand comes in here and there along the edge, a lot in one place and none in another.
  const want = Math.max(0, 1 - all / (N * PLENTY)) * 6
  for (let y = 0; y < ROWS; y++) { const p = sway(v.seed, 'feed', y / 11, t / 34); if (p > 0.52) for (let n = (p - 0.52) * 9 * want + R(); n >= 1; n--) settle(y * COLS + (wind > 0 ? 0 : COLS - 1) + wind * ((R() * 12) | 0), R) }
  // A storm carries it over the whole valley, and drops it here more than there.
  if (gale) for (let n = 0; n < FALLS; n++) {
    const far = R()
    const x = (wind > 0 ? far : 1 - far) * COLS | 0
    const y = (R() * ROWS) | 0
    if (R() * 0.75 < sway(v.seed + v.storm!.from, 'falls', x / 26 + y / 40, y / 15) - 0.2 - far * 0.15) settle(y * COLS + x, R)
  }
  /** Out of the wind, behind something higher? */
  const calm = (x: number, i: number) => {
    const own = h[i]
    for (let k = 1; k < 13; k++) {
      const a = x - wind * k
      if (a < 0 || a >= COLS) return false
      const j = i - wind * k
      if (wall[j] ? k < 10 : h[j] - own > 1 + k * 0.9) return true
    }
    return false
  }
  for (let n = (many * 0.7) | 0; n > 0; n--) {
    let i = sandy[(R() * many) | 0]
    if (!h[i]) continue
    let x = i % COLS
    let y = (i - x) / COLS
    if (R() > gusts[y] || calm(x, i)) continue
    const some = h[i] > 5 ? 2 : 1
    h[i] -= some
    for (const j of [i - wind, i + COLS, i - COLS]) if (j >= 0 && j < N && h[j] - h[i] > 2) slide(j, R)
    for (let hop = 0; hop < 16; hop++) {
      let stop = false
      for (let s = 0; s < 4; s++) {
        const a = x + wind
        if (a < 0 || a >= COLS) { x = -1; break }
        const in_way = wall[y * COLS + a]
        if (in_way && !(in_way === FENCE && h[y * COLS + x] >= BRIM)) { stop = true; break }
        x = a
      }
      if (x < 0) break
      const lean = R()
      const b = y + (lean < 0.05 ? 1 : lean < 0.1 ? -1 : lean < 0.1 + Math.abs(slant) * 0.45 ? (slant > 0 ? 1 : -1) : 0)
      if (b >= 0 && b < ROWS && !wall[b * COLS + x]) y = b
      i = y * COLS + x
      if (stop || water[i] || calm(x, i) || R() < (h[i] > 2 ? 0.62 : h[i] ? rough[i] : rough[i] * 0.35)) { for (let k = 0; k < some; k++) settle(i, R); break }
    }
  }
}

/** A desert to begin with, in patches, deeper toward the wind. `from` and `to` are the part of the way across it has just reached. */
function strew(v: Valley, from: number, to: number) {
  const wind = windOf(v)
  for (let i = 0; i < N; i++) {
    const x = i % COLS
    const far = (wind > 0 ? x : COLS - 1 - x) / COLS
    if (far < from || far >= to || wall[i] || water[i]) continue
    const y = (i - x) / COLS
    const q = sway(v.seed, 'bed', x / 13, y / 9) * 0.6 + sway(v.seed, 'bed2', x / 5, y / 4) * 0.4 + (0.45 - far) * 0.3
    if (q > 0.52) h[i] += Math.round((q - 0.52) * 60 * (0.6 + noise(v.seed, 'grain', i) * 0.8))
  }
}

// ---- What people do about it -------------------------------------------------------
interface Care { i: number; /** Who gets there first: the lower, the sooner. */ order: number; /** How deep it may get. */ most: number }
/** Every tile somebody keeps clear. */
function tended(v: Valley): Care[] {
  const out = new Map<number, Care>()
  const add = (c: Cell, order: number, most: number) => { if (inside(...c) && !inLake(...c) && !out.has(at(...c))) out.set(at(...c), { i: at(...c), order, most }) }
  const s = v.sand!
  if (s.siege) for (const c of front(v, s.siege.plot)) add(c, 0, s.siege.lost ? 99 : 1.2)
  if (v.phase === 'gold') for (let i = TOP * W; i < W * H; i++) { const what = paved(v, i); if (what) add([i % W, Math.floor(i / W)], what === 'avenue' || what === 'plaza' ? 3 : 5, what === 'avenue' || what === 'plaza' ? 0.9 : 1.8) }
  v.canals.forEach((c, n) => c.slice(0, v.dug[n]).forEach((t) => add(t, 1, 1.4)))
  for (const h of v.houses) if (!h.worn) { const [x, y] = door(v.plots[h.plot]); add([x, y], 2, 1); add([x + 1, y], 2, 1.6) }
  for (const t of v.trails ?? []) for (const c of t.cells) add(c, 3, 1.3)
  if (v.phase === 'build') for (const r of v.roads) for (const c of r) add(c, 3, 1.3)
  // Fields a long way out are the last to be seen to.
  for (const f of v.farms) if (f.opened !== null && !f.weeds) { const far = Math.min(9, ...v.houses.map((h) => span(v.plots[h.plot].x - f.cells[0][0], v.plots[h.plot].y - f.cells[0][1]))); for (const c of f.cells) add(c, 3.5 + far * 0.4, 1.1) }
  return [...out.values()]
}
/** The ground beside a house on the side the wind comes from. */
const front = (v: Valley, plot: number): Cell[] => { const p = v.plots[plot]; const x = windOf(v) > 0 ? p.x - 1 : p.x + 2; return [[x, p.y], [x, p.y + 1]].filter(([a, b]) => inside(a, b)) as Cell[] }

/** Takes the sand off a tile. What isn't carried away is thrown to the side, and banks up there. */
function clear(v: Valley, i: number, kept: Set<number>, R: () => number) {
  const [x, y] = [i % W, Math.floor(i / W)]
  const beside = [[0, 1], [0, -1], [windOf(v), 0], [-windOf(v), 0]].map(([a, b]): Cell => [x + a, y + b]).filter((c) => inside(...c) && !kept.has(at(...c)) && !inLake(...c))
  const from = blockOf(x, y)
  for (let b = 0; b < 8; b++) for (let a = 0; a < 8; a++) {
    const j = from + b * COLS + a
    if (beside.length) for (let n = h[j]; n > 0; n--) if (R() < 0.45) { const c = beside[R() < 0.7 ? 0 : (R() * beside.length) | 0]; settle(blockOf(...c) + ((R() * 8) | 0) * COLS + ((R() * 8) | 0), R) }
    h[j] = 0
  }
}
/** As many hands as can be spared go out with shovels, to what matters most. */
function dig(v: Valley) {
  const s = v.sand!
  s.dug = s.dug.filter((o) => v.hour - o.hour < 5 * DAY)
  const n = living(v).length
  const hour = v.hour % DAY
  if (hour < 6 || hour > 19 || !n || stormy(v) || famished(v) || raging(v)) return
  const deep = depthsOf(v)
  const care = tended(v)
  const kept = new Set(care.map((o) => o.i))
  const due = care.filter((o) => deep[o.i] > o.most).sort((a, b) => a.order - deep[a.i] * 0.08 - (b.order - deep[b.i] * 0.08))
  let left = 1 + Math.floor(n / 18)
  const R = dice(v.seed * 31 + v.hour * 977)
  const waiting = new Map(due.map((o) => [o.i, o]))
  for (const first of due) {
    if (!left) break
    if (!waiting.delete(first.i)) continue
    // On along the row for a few tiles, while they're at it.
    const run = [first.i]
    for (let more = true; more && run.length < 4;) { const last = run[run.length - 1]; const next = [last + 1, last - 1, last + W, last - W].find((j) => waiting.has(j) && span((j % W) - (last % W), 0) < 2); more = next !== undefined; if (more) { run.push(next!); waiting.delete(next!) } }
    s.dug.push({ cells: run.map((i): Cell => [i % W, Math.floor(i / W)]), hour: v.hour })
    left--
  }
  for (const o of s.dug) if (o.hour === v.hour) for (const c of o.cells) clear(v, at(...c), kept, R)
}

/** Woven reeds, and palms behind them, out where the wind reaches the town first. */
function shelter(v: Valley) {
  const s = v.sand!
  if (v.houses.length < 5 || s.fences.length >= Math.min(3, Math.floor(v.houses.length / 5)) || (s.fences.length && v.hour - s.fences[s.fences.length - 1].since < 9 * DAY)) return
  const shut = taken(v)
  for (const o of [v.site, ...v.standing]) { const [w, h] = SIZE[o.kind]; for (let y = o.y; y < o.y + h; y++) for (let x = o.x; x < o.x + w; x++) if (inside(x, y)) shut[at(x, y)] = 1 }
  for (const p of v.plots) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2]]) if (inside(p.x + a, p.y + b)) shut[at(p.x + a, p.y + b)] = 1
  const wind = windOf(v)
  const free = (x: number, y: number) => inside(x, y) && !inLake(x, y) && !shut[at(x, y)]
  let best: Cell[] | null = null
  let top = 0
  for (const h of v.houses) for (let d = 1; d < 6; d++) {
    const p = v.plots[h.plot]
    const x = wind > 0 ? p.x - d : p.x + 1 + d
    if (s.fences.some((f) => span(f.cells[0][0] - x, f.cells[0][1] - p.y) < 6)) continue
    // Nothing in the wind before it, and houses close behind it.
    const open = v.houses.filter((o) => (v.plots[o.plot].x - x) * wind < 0 && span(0, v.plots[o.plot].y - p.y) < 4).length
    const run: Cell[] = []
    for (let y = p.y - 1; y < p.y + 4; y++) if (free(x, y)) run.push([x, y]); else if (run.length < 3) run.length = 0; else break
    const score = run.length - open * 1.5 - d * 0.2 + noise(v.seed, 'reeds', x, p.y)
    if (run.length > 2 && score > top) { top = score; best = run }
  }
  if (!best) return
  s.fences.push({ cells: best, palms: best.filter((_, k) => k % 2 === 0).map(([x, y]): Cell => [x + wind, y]).filter((c) => free(...c)), since: v.hour })
  once(v, `reeds${s.fences.length}`, s.fences.length > 1 ? 'Another fence against the sand' : 'A fence to hold back the sand', 'good', `fence:${s.fences.length - 1}`)
}

/** Now and then a dune leans on a house at the edge of town. They save it, or they have to leave. */
function besiege(v: Valley) {
  const s = v.sand!
  const o = s.siege
  if (o) {
    const h = v.houses.find((q) => q.plot === o.plot)
    if (!h) { s.siege = null; return }
    if (v.hour < o.hour + SIEGE) return
    s.siege = null
    if (!o.lost) { say(v, 'They dig the house free', 'good', `dug:${o.hour}`); return }
    v.houses = v.houses.filter((q) => q !== h)
    rehome(v, [o.plot])
    s.lost.push({ plot: o.plot, hour: v.hour })
    say(v, 'They leave a house to the sand', 'sad')
    return
  }
  if (v.hour % DAY !== 9 || v.houses.length < 7 || stormy(v)) return
  const deep = depthsOf(v)
  const lone = (plot: number) => v.houses.filter((q) => span(v.plots[q.plot].x - v.plots[plot].x, v.plots[q.plot].y - v.plots[plot].y) < 5).length
  const hit = v.houses.filter((h) => h.plot && !h.worn && h.burning === undefined && lone(h.plot) < 4 && front(v, h.plot).some((c) => deep[at(...c)] > 7)).sort((a, b) => lone(a.plot) - lone(b.plot))[0]
  const last = s.lost[s.lost.length - 1]
  if (!hit || roll(v, 'dune') > 0.45) return
  s.siege = { plot: hit.plot, hour: v.hour, lost: v.phase !== 'gold' && v.houses.length > 9 && (!last || v.hour - last.hour > 16 * DAY) && roll(v, 'leave') < 0.5 }
  say(v, 'A dune reaches a house', 'bad')
}
/** A storm sometimes catches somebody outside. */
function search(v: Valley) {
  const s = v.sand!
  if (s.under) {
    const o = s.under
    if (v.hour < o.hour + RESCUE) return
    const p = living(v).find((q) => q.id === o.id)
    s.under = null
    if (!p) return
    if (o.saved) say(v, 'They dig them out alive', 'good', `freed:${o.hour}`)
    else { mourn(v, p.id); say(v, 'They were too late', 'sad', `freed:${o.hour}`) }
    return
  }
  if (!v.storm || v.hour !== v.storm.to || living(v).length < 14 || roll(v, 'caught') > 0.6) return
  const who = living(v).filter((p) => years(v, p) === 'grown' && v.hour - p.born > 6 * LONG * DAY)
  const shut = taken(v)
  const home = door(v.plots[v.houses[Math.floor(roll(v, 'near') * v.houses.length)].plot])
  const open = Array.from({ length: W * (H - TOP - 2) }, (_, k) => k + (TOP + 1) * W).filter((i) => !shut[i] && !inLake(i % W, Math.floor(i / W)) && [v.site, ...v.standing].every((q) => span(q.x + 4 - (i % W), q.y + 4 - Math.floor(i / W)) > 6))
  if (!who.length || !open.length) return
  const far = (i: number) => span((i % W) - home[0], Math.floor(i / W) - home[1])
  const i = open.reduce((a, b) => (far(b) < far(a) ? b : a))
  s.under = { id: who[Math.floor(roll(v, 'who') * who.length)].id, i, hour: v.hour, saved: roll(v, 'saved') < 0.75 }
  const R = dice(v.hour)
  stir(v, () => { for (let n = 0; n < 1500; n++) settle(blockOf(i % W, Math.floor(i / W)) + (1 + ((R() * 6) | 0)) * COLS + 1 + ((R() * 6) | 0), R) })
  say(v, 'Somebody is buried in the sand!', 'bad', 'buried')
}
/** Somebody has died out there. */
function mourn(v: Valley, id: number) {
  const k = v.people.findIndex((p) => p?.id === id)
  v.people[k] = null
  bury(v)
  v.lost = [...v.lost, { id, hour: v.hour }]
}

/** What the sand does to the fields, and to whatever lies in the ground. */
function smother(v: Valley) {
  const s = v.sand!
  const deep = depthsOf(v)
  const spoil = (cells: Cell[]) => { v.nipped = [...(v.nipped ?? []), ...cells.map((c): [number, number] => [at(...c), v.hour])] }
  const dead = (f: Farm, c: Cell) => !!v.nipped?.some((o) => o[0] === at(...c) && o[1] >= f.sown)
  v.farms.forEach((f, n) => {
    if (f.opened === null || f.weeds) return
    const lost = f.cells.filter((c) => deep[at(...c)] > DEEP && !dead(f, c))
    if (lost.length) spoil(lost)
    const dry = s.thirst.find((o) => o[0] === n)
    if (!parched(v, f)) { if (dry) s.thirst = s.thirst.filter((o) => o !== dry) } else if (!dry) s.thirst.push([n, 1])
    else if (++dry[1] === 30) spoil(f.cells.filter((c) => !dead(f, c)))
    // It's sown again once it's clear.
    if (v.hour % DAY === 8 && !dry && !v.blight && f.cells.some((c) => dead(f, c)) && f.cells.every((c) => deep[at(...c)] <= DEEP)) sow(f, v.hour)
  })
  if (v.storm) {
    const shut = v.canals.some((_, n) => clogged(v, n) < 999)
    if (v.phase === 'gold') { if (!stormy(v) && drifts(v) > 0.2) once(v, `streets${v.storm.from}`, 'Sand buries the avenues', 'bad') } else if (shut) once(v, `clog${v.storm.from}`, 'Sand chokes the canal', 'bad', 'clogged')
    else if (v.told.includes(`clog${v.storm.from}`)) once(v, `runs${v.storm.from}`, 'The canal runs again', 'good', 'runs')
  }
  for (const o of s.relics) {
    if (o.state === 'hidden' && deep[o.i] > 5) o.state = 'covered'
    else if (o.state === 'covered' && deep[o.i] < 0.8) { o.state = 'found'; say(v, noise(v.seed, 'relic', o.i) < 0.5 ? 'The wind uncovers old bones' : 'The wind uncovers a statue', 'gold') }
  }
  for (const o of s.lost) if (!o.bare && v.hour - o.hour > 3 * DAY && deep[at(v.plots[o.plot].x, v.plots[o.plot].y + 1)] < 1.5) { o.bare = true; say(v, 'The sand gives back a house', 'good') }
  s.lost = s.lost.filter((o) => !v.houses.some((h) => h.plot === o.plot))
}
/** Where old things lie: far apart, out where nobody has any plans. */
function hide(v: Valley): Sand['relics'] {
  const shut = taken(v)
  const out: number[] = []
  const far = (i: number, x: number, y: number) => span((i % W) - x, Math.floor(i / W) - y)
  const free = Array.from({ length: W * (H - TOP - 1) }, (_, k) => k + TOP * W).filter((i) => !shut[i] && !inLake(i % W, Math.floor(i / W)) && v.plots.every((p) => far(i, p.x + 0.5, p.y + 0.5) > 2) && [v.site, ...v.standing].every((o) => far(i, o.x + 4, o.y + 4) > 6))
  for (const i of free.sort((a, b) => noise(v.seed, 'old', a) - noise(v.seed, 'old', b))) if (out.length < 5 && out.every((j) => far(j, i % W, Math.floor(i / W)) > 6)) out.push(i)
  return out.map((i) => ({ i, state: 'hidden' }))
}

/** How many days the first sand takes to cross the valley. */
export const ARRIVES = 3.6
/** Hours from one round to the next, except in a storm. */
export const EVERY = 3
/** One hour of it. */
export function sands(v: Valley) {
  const since = v.arid ? v.hour : v.hour - SAND
  const across = since / (ARRIVES * DAY)
  if (since < 0) return
  if (!v.sand) {
    v.sand = { h: Array<number>(N).fill(0), rounds: 0, dug: [], fences: [], siege: null, lost: [], under: null, relics: hide(v), thirst: [] }
    // A valley saved before there was any of this gets all of it at once.
    if (v.arid || across > 1) stir(v, () => { strew(v, 0, 2); for (let n = 0; n < 30; n++) blow(v, false) })
  }
  const gale = stormy(v)
  if (gale || v.hour % EVERY === 0) stir(v, () => { if (!v.arid && across <= 1) strew(v, across - EVERY / (ARRIVES * DAY), across); if (v.empty === null) dig(v); blow(v, gale) })
  // High water takes it along.
  if (v.high && v.hour % 6 === 0) stir(v, () => { for (let i = 0; i < N; i++) if (h[i] && wet(v, tileOf(i))) h[i] = 0 })
  smother(v)
  if (v.empty !== null) { v.sand.siege = null; return }
  if (v.hour % DAY === 11 && v.phase !== 'gold') shelter(v)
  besiege(v)
  search(v)
}
