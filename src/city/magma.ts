import { noise, span } from '../core/rng'
import { H, SIZE, TOP, W, at, ring, route, type Cell, type Wonder } from '../wonders/land'
import { layMagma, away, type MagmaPlan } from './magma-plan'
import { kindle } from './blaze'
import { DAY, LONG, blank, die, living, once, rehome, roll, say, sound, type House, type Person, type Spell, type Valley } from './sim'

/** Lava on its way over the ground, a tile at a time. */
export interface Flow {
  kind: 'river' | 'far' | 'burst'
  cells: number[]
  from: number
  /** Hours it takes over each tile. */
  pace: number
  /** When no more comes out of the mountain. From then on it cools, from the mountain down. */
  stop: number | null
  /** A house it runs over, and the hour it gets there. */
  plot?: number
  /** Stones they pile up in its way. */
  dikes?: number[]
}
/** What the age of magma has that the others don't. */
export interface Magma {
  /** The wonder before the ring. The dead gardens around it are still there at first. */
  before: Wonder | null
  flows: Flow[]
  /** Which way the river goes now, and when it changes. */
  way: number
  shift: number
  /** When each hot spring burst open, or null if it hasn't. */
  open: (number | null)[]
  ash: Spell | null
  /** The crack from the last earthquake, from one end to the other, and when it opened. */
  crack: { hour: number; cells: number[] } | null
  /** Burning stones: where each comes down, and when. */
  rocks: { from: number; lands: { i: number; hour: number; plot?: number }[] } | null
  left: { id: number; hour: number }[]
  /** In golden times: when each old house is taken down, and each canal, house and bridge begun. */
  strip: { plot: number; step: number }[]
  digs: number[]
  raises: number[]
  /** How far ash has covered the sun, from 0 to 1. */
  gloom: number
}

export const planOf = (v: Valley): MagmaPlan => layMagma(v.seed, v.old!)
const HOUSE: Cell[] = [[0, 0], [1, 0], [0, 1], [1, 1]]
/** How many stay when the sea is gone. */
export const STAY = 7
const NUMBERS = ['Nobody', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten']

/** The age of magma begins on the dry sea bed, with whoever hasn't left. */
export function newMagma(from: Valley): Valley {
  const old = { ...from.site }
  const plan = layMagma(from.seed, old)
  const hour = DAY + (from.hour % DAY)
  const v = blank(from.seed, plan, hour)
  const shift = hour - from.hour
  v.people = living(from).slice(0, STAY).map((p): Person => ({ id: p.id, born: p.born + shift, home: 0 }))
  v.born = from.born
  v.old = old
  v.standing = [old]
  v.fallen = 0.08
  v.peak = v.people.length
  v.founded = hour
  v.magma = { before: from.wild ? null : from.old ?? null, flows: [], way: 0, shift: hour + Math.round((12 + noise(v.seed, 'shift') * 6) * DAY), open: plan.springs.map((_, k) => (k < 2 ? 0 : null)), ash: null, crack: null, rocks: null, left: [], strip: [], digs: [], raises: [], gloom: 0 }
  v.nextEvent = hour + Math.round((6 + noise(v.seed, 'early') * 1.4) * DAY)
  say(v, `${NUMBERS[v.people.length] ?? 'They'} shelter${v.people.length === 1 ? 's' : ''} by the ${v.old?.kind === 'tree' ? 'burnt tree' : 'ring'}`, 'good', 'shelter')
  return v
}
/** For the sped-up copy, which can begin here. */
export function stragglers(sea: Valley): Valley {
  sea.people = Array.from({ length: STAY }, (_, id) => ({ id, home: 0, born: sea.hour - Math.round((6 + noise(sea.seed, 'age', id) * 11) * LONG * DAY) }))
  sea.born = STAY
  return newMagma(sea)
}

// ---- Lava ---------------------------------------------------------------------
/** Hours the ground stays dark and warm after lava has gone cold on it. */
export const CRUST = 9 * 24
/** When a tile of a flow is reached, and when it goes cold. */
const reached = (f: Flow, k: number) => f.from + k * f.pace
const cooled = (f: Flow, k: number) => (f.stop === null ? Infinity : Math.max(reached(f, k), f.stop) + 6 + k * f.pace * 0.6)
/** The ground at any moment: hours since lava came to each tile, or -1 if there is none, and hours since it went cold. */
export function lava(v: Valley, hour = v.hour): { hot: Float32Array; cold: Float32Array } {
  const hot = new Float32Array(W * H).fill(-1)
  const cold = new Float32Array(W * H).fill(-1)
  for (const f of v.magma?.flows ?? v.polluted?.flows ?? []) f.cells.forEach((i, k) => {
    // It stops where it hadn't got to when the mountain gave out.
    if (f.stop !== null && reached(f, k) > f.stop + 4) return
    const since = hour - reached(f, k)
    if (since < 0) return
    const past = hour - cooled(f, k)
    if (past < 0) hot[i] = Math.max(hot[i], since)
    else if (past < CRUST && (cold[i] < 0 || past < cold[i])) cold[i] = past
  })
  return { hot, cold }
}
/** Is there lava here, or has there been lately? */
const burnt = (v: Valley) => { const { hot, cold } = lava(v, v.hour + 8); return (i: number) => hot[i] >= 0 || (cold[i] >= 0 && cold[i] < 5 * DAY) }
export const bursting = (v: Valley) => v.magma?.flows.find((f) => f.kind === 'burst' && (f.stop === null || v.hour < f.stop)) ?? null

export function pour(flows: Flow[], hour: number, kind: Flow['kind'], cells: Cell[], pace: number): Flow {
  const f: Flow = { kind, cells: cells.map((c) => at(...c)), from: hour, pace, stop: null }
  flows.push(f)
  return f
}
/** What the mountain does by itself: one river, now and then another, and never the same way for long. */
function rivers(v: Valley) {
  const m = v.magma!
  const plan = planOf(v)
  const age = v.hour - v.founded!
  if (age === 15) { pour(m.flows, v.hour, 'river', plan.rivers[0], 2); once(v, 'lava', 'Lava comes down the mountain', 'bad', 'lava') }
  if (plan.far && age === 9 * DAY) pour(m.flows, v.hour, 'far', plan.far, 2.5)
  if (v.hour >= m.shift && !bursting(v) && v.empty === null) {
    m.shift = v.hour + Math.round((13 + roll(v, 'shift') * 6) * DAY)
    if (plan.rivers.length > 1) {
      for (const f of m.flows) if (f.kind === 'river' && f.stop === null) f.stop = v.hour
      m.way = (m.way + 1) % plan.rivers.length
      pour(m.flows, v.hour, 'river', plan.rivers[m.way], 2)
      say(v, 'The lava finds a new path', 'bad', 'river')
    }
    const other = m.flows.find((f) => f.kind === 'far' && f.stop === null)
    if (other) other.stop = v.hour
    else if (plan.far) pour(m.flows, v.hour, 'far', plan.far, 2.5)
  }
  m.flows = m.flows.filter((f) => !spent(v, f))
}
/** Has all of it gone cold, and worn away? */
export const spent = (v: Valley, f: Flow) => f.stop !== null && v.hour >= cooled(f, f.cells.length - 1) + CRUST

/** Lava breaks out of its bed and comes toward the houses. They pile stones in its way, and more often than not it takes a house all the same. */
export function breakout(v: Valley): boolean {
  const { hot } = lava(v)
  const plan = planOf(v)
  // In golden times it's led past everybody's door, and that's where it gets out.
  const from: Cell[] = canals(v)
  const led = new Set(from.map((c) => at(...c)))
  for (let i = TOP * W; i < W * H; i++) if (hot[i] > 2) from.push([i % W, Math.floor(i / W)])
  if (!from.length) return false
  const homes = sound(v).filter((h) => h.burning === undefined)
  const fields = new Set(v.farms.flatMap((f) => (f.opened === null ? [] : f.cells)).map((c) => at(...c)))
  const graves = new Set(v.graves.slice(0, v.yard.length).map((c) => at(...c)))
  const walls = new Set(v.houses.flatMap((h) => HOUSE.map(([a, b]) => at(v.plots[h.plot].x + a, v.plots[h.plot].y + b))))
  const { store, pot } = plan
  const shut = (x: number, y: number) => y < TOP || led.has(at(x, y)) || ring(v.site, x, y) <= 1 || v.standing.some((o) => ring(o, x, y) === 0) || plan.springs.some(([a, b]) => x >= a && x < a + 3 && y >= b && y < b + 2) || fields.has(at(x, y)) || graves.has(at(x, y)) || (x === pot[0] && y === pot[1]) || (x >= store.x && x < store.x + 2 && y >= store.y && y < store.y + 2)
  const near = homes.map((h) => {
    const p = v.plots[h.plot]
    const start = from.reduce((a, b) => (span(b[0] - p.x, b[1] - p.y) < span(a[0] - p.x, a[1] - p.y) ? b : a))
    return { h, start, far: span(start[0] - p.x, start[1] - p.y) }
  }).filter((o) => o.far < 15).sort((a, b) => a.far - b.far || a.h.plot - b.h.plot)
  for (const { h, start } of near.slice(0, 5)) {
    const p = v.plots[h.plot]
    const own = new Set(HOUSE.map(([a, b]) => at(p.x + a, p.y + b)))
    const goal = HOUSE.map(([a, b]): Cell => [p.x + a, p.y + b]).reduce((a, b) => (span(b[0] - start[0], b[1] - start[1]) < span(a[0] - start[0], a[1] - start[1]) ? b : a))
    const whole = route(v.seed + v.hour, start, goal, (x, y) => shut(x, y) || (walls.has(at(x, y)) && !own.has(at(x, y))), new Set())
    if (!whole) continue
    const path = whole.slice(1).filter((c) => !own.has(at(...c)) && !(hot[at(...c)] >= 0))
    if (path.length < 3 || path.length > 15) continue
    const takes = living(v).length >= 9 && v.houses.length > 4 && roll(v, 'takes') < 0.55
    const cells = takes ? [...path, ...HOUSE.map(([a, b]): Cell => [p.x + a, p.y + b]).sort((a, b) => span(a[0] - goal[0], a[1] - goal[1]) - span(b[0] - goal[0], b[1] - goal[1]))] : path.slice(0, Math.max(2, path.length - 2))
    const f = pour(v.magma!.flows, v.hour, 'burst', cells, 4)
    // The stones go up around the place where it would come next.
    const tip = cells[takes ? path.length - 1 : cells.length - 1]
    const ahead = takes ? path[path.length - 1] : path[cells.length]
    const mine = new Set(f.cells)
    f.dikes = [ahead, ...([[1, 0], [-1, 0], [0, 1], [0, -1]] as Cell[]).map(([a, b]): Cell => [tip[0] + a, tip[1] + b])].filter(([x, y]) => x >= 0 && x < W && y < H && !shut(x, y) && !mine.has(at(x, y)) && !walls.has(at(x, y))).map((c) => at(...c)).filter((i, k, all) => all.indexOf(i) === k)
    if (takes) f.plot = h.plot
    say(v, 'The lava breaks out!', 'bad', 'burst')
    return true
  }
  return false
}
function bursts(v: Valley) {
  const f = bursting(v)
  if (!f) return
  const road = f.cells.length - (f.plot === undefined ? 0 : 4)
  if (f.plot !== undefined && v.hour === f.from + road * f.pace) {
    const h = v.houses.find((o) => o.plot === f.plot && o.burning === undefined)
    if (h) {
      // Everyone is out long before it gets there.
      h.burning = v.hour + 4 * f.pace + 3
      for (const p of living(v)) if (p.home === h.plot) p.soot = v.hour + DAY
      say(v, 'The lava takes a house', 'bad', `taken:${f.plot}`)
    }
  }
  if (v.hour >= f.from + f.cells.length * f.pace + 14) {
    f.stop = v.hour
    if (f.plot === undefined) say(v, 'The stones hold it back', 'good', 'dike')
    else say(v, 'The lava turns to stone', 'good', 'cools')
  }
}

// ---- Ash, earthquakes and falling stones ------------------------------------------
/** How thick the ash is falling, from 0 to 1. */
export function ashen(v: Valley): number {
  const s = v.magma?.ash
  if (!s || v.hour < s.from || v.hour >= s.to) return 0
  return v.hour < s.peak ? (v.hour - s.from) / (s.peak - s.from) : Math.min(1, (s.to - v.hour) / ((s.to - s.peak) * 0.35))
}
/** How much of the ground it covers. What nobody sweeps up blows away over the days after. */
export function dusted(v: Valley): number {
  const s = v.magma?.ash
  if (!s || v.hour < s.from) return 0
  return v.hour < s.to ? Math.min(1, (v.hour - s.from) / (s.peak + 14 - s.from)) : Math.max(0, 1 - (v.hour - s.to) / (4 * DAY))
}
export const ashy = (v: Valley, i: number, level = dusted(v)) => level > 0 && noise('ash', i) * 0.45 + noise('ashes', (i % W) >> 1, Math.floor(i / W) >> 1) * 0.55 < level * 1.05

export function ashfall(v: Valley) {
  const n = living(v).length
  // It's what the first winter is to other people.
  const deadly = n < 14 && !v.again && noise(v.seed, 'choke') < 0.33
  v.magma!.ash = { from: v.hour, peak: v.hour + 26, to: v.hour + 26 + 44, deadly }
  say(v, 'Ash falls like snow', 'sad', 'ash')
}
/** The ground splits. Houses beside the crack fall in. */
export function quake(v: Valley) {
  const m = v.magma!
  const plan = planOf(v)
  const homes = sound(v).filter((h) => h.burning === undefined)
  const seat = homes.length ? v.plots[homes[Math.floor(roll(v, 'seat') * homes.length)].plot] : v.plots[0]
  const led = new Set(canals(v).map((c) => at(...c)))
  const no = (x: number, y: number) => y < TOP || led.has(at(x, y)) || ring(v.site, x, y) === 0 || v.standing.some((o) => ring(o, x, y) === 0) || plan.springs.some(([a, b]) => x >= a && x < a + 3 && y >= b && y < b + 2) || v.graves.some((g) => g[0] === x && g[1] === y)
  const way = roll(v, 'lean') < 0.5 ? 1 : -1
  const arms: number[][] = []
  // A jagged line past one house, longer on one side than the other.
  for (const side of [-1, 1]) {
    let [x, y]: Cell = [seat.x + (way > 0 ? 2 : -1), seat.y + 1]
    const long = 6 + Math.floor(roll(v, 'long', side) * 6)
    const arm: number[] = []
    for (let k = 0; k < long; k++) {
      if (x < 0 || x >= W || y >= H || no(x, y)) break
      if (k || side > 0) arm.push(at(x, y))
      if (roll(v, 'jag', side, k) < 0.55) x += side * way; else y += side
    }
    arms.push(arm)
  }
  m.crack = { hour: v.hour, cells: [...arms[0].reverse(), ...arms[1]] }
  const split = new Set(m.crack.cells)
  const beside = (h: House) => HOUSE.some(([a, b]) => { const [x, y] = [v.plots[h.plot].x + a, v.plots[h.plot].y + b]; return [[0, 0], [1, 0], [-1, 0]].some(([c, d]) => split.has(at(x + c, y + d))) })
  const most = v.houses.length < 5 ? 0 : v.houses.length < 10 ? 1 : 2
  const hit = homes.filter(beside).slice(0, most)
  v.flat = hit.map((h) => ({ plot: h.plot, hour: v.hour }))
  v.houses = v.houses.filter((h) => !hit.includes(h))
  say(v, 'The ground splits open!', 'bad')
  const lived = living(v).filter((p) => hit.some((h) => h.plot === p.home))
  const dead = living(v).length > 20 ? lived.filter((p) => roll(v, 'under', p.id) < 0.16).slice(0, 2) : []
  for (const p of dead) die(v, p)
  for (const p of rehome(v, hit.map((h) => h.plot))) p.soot = v.hour + DAY
  if (hit.length) say(v, hit.length > 1 ? 'Two houses fall in' : 'A house falls in', 'sad')
}
/** Burning stones out of the mountain. Most hit nothing. */
export function volley(v: Valley) {
  const plan = planOf(v)
  const lands: { i: number; hour: number; plot?: number }[] = []
  const homes = sound(v).filter((h) => h.burning === undefined)
  const walls = new Set(v.houses.flatMap((h) => HOUSE.map(([a, b]) => at(v.plots[h.plot].x + a, v.plots[h.plot].y + b))))
  const c = v.plots[0]
  for (let k = 0; k < 40 && lands.length < 5; k++) {
    const [x, y] = [Math.floor(c.x + (roll(v, 'rx', k) - 0.5) * 24), Math.floor(c.y + (roll(v, 'ry', k) - 0.5) * 15)]
    if (x < 0 || x >= W || y < TOP + 1 || y >= H || walls.has(at(x, y)) || ring(v.site, x, y) === 0 || v.standing.some((o) => ring(o, x, y) === 0) || plan.springs.some(([a, b]) => x >= a && x < a + 3 && y >= b && y < b + 2) || lands.some((o) => span((o.i % W) - x, Math.floor(o.i / W) - y) < 3)) continue
    lands.push({ i: at(x, y), hour: v.hour + 4 + lands.length * 4 })
  }
  if (homes.length > 3 && lands.length > 2 && roll(v, 'roof') < 0.6) {
    const h = homes[Math.floor(roll(v, 'which') * homes.length)]
    lands[2] = { ...lands[2], plot: h.plot, i: at(v.plots[h.plot].x, v.plots[h.plot].y) }
  }
  v.magma!.rocks = { from: v.hour, lands }
  say(v, 'Burning stones fall from the sky', 'bad', 'rock')
}
/** Another spring opens, and with it ground that can be planted. */
export function geyser(v: Valley): boolean {
  const k = v.magma!.open.indexOf(null)
  if (k < 0) return false
  v.magma!.open[k] = v.hour
  say(v, 'A hot spring bursts open', 'good', `spring:${k}`)
  return true
}
/** Can this field be watered yet? */
export const watery = (v: Valley, n: number) => { const o = v.magma!.open[planOf(v).watered[n]]; return o !== null && o !== undefined && v.hour > o + 10 }
/** Is this ground free of lava, cracks and stones for long enough to build on? */
export function buildable(v: Valley) {
  const hot = burnt(v)
  const shut = new Set([...(v.magma!.crack?.cells ?? []), ...v.magma!.flows.flatMap((f) => f.dikes ?? []), ...v.standing.flatMap((o) => { const [w, h] = SIZE[o.kind]; return Array.from({ length: w * h }, (_, i) => at(o.x + (i % w), o.y + Math.floor(i / w))) })])
  return (x: number, y: number) => !hot(at(x, y)) && !shut.has(at(x, y))
}

/** One hour of the mountain's life. */
export function stir(v: Valley) {
  const m = v.magma!
  const golden = v.phase === 'gold'
  if (!golden) rivers(v)
  bursts(v)
  for (const o of m.rocks?.lands ?? []) if (o.hour === v.hour && o.plot !== undefined) {
    const h = v.houses.find((q) => q.plot === o.plot && q.burning === undefined)
    if (h && v.empty === null) { kindle(v, h); say(v, 'A house is on fire!', 'bad') }
  }
  if (m.rocks && v.hour > m.rocks.from + 6 * DAY) m.rocks = null
  if (m.crack && v.hour > m.crack.hour + 8 * DAY) m.crack = null
  if (m.ash) {
    if (v.hour === m.ash.to && v.empty === null) say(v, 'They sweep up the ash', 'good', 'sweep')
    if (v.hour > m.ash.to + 5 * DAY) m.ash = null
  }
  // When everything that can be watered has been planted, it's only a matter of days until the ground gives more.
  if (!golden && v.empty === null && living(v).length > 10 && v.hour % (3 * DAY) === 0 && v.farms.every((f, n) => (f.opened !== null && !f.weeds) || !watery(v, n))) geyser(v)
}

// ---- The ring -----------------------------------------------------------------------
export function shards(v: Valley): Cell[] {
  const old = v.old!
  const springs = v.magma ? planOf(v).springs : []
  const [w, h] = SIZE[old.kind]
  const out: Cell[] = []
  for (let y = old.y - 1; y <= old.y + h; y++) for (let x = old.x - 3; x < old.x + w + 3; x++) {
    if (x < 0 || x >= W || y < TOP || y >= H || (v.magma && ring(v.site, x, y) === 0) || springs.some(([a, b]) => x >= a && x < a + 3 && y >= b && y < b + 2)) continue
    const r = ring(old, x, y)
    const side = v.way > 0 ? x >= old.x + w : x < old.x
    if (r === 0 || (r === 1 && noise('edge', x, y) < 0.7) || (side && y >= old.y && y < old.y + h && r <= 3 - (noise('spill', x, y) < 0.5 ? 1 : 0))) out.push([x, y])
  }
  return out
}

// ---- The golden city -----------------------------------------------------------------
/** When each part of the golden city is begun, in thirds of its days. */
const DIGS = [0.15, 0.5, 0.9, 1.5, 1.7, 2.6, 2.8]
/** Hours of golden time until lava is let into each canal. */
export const LETS = [1.3, 1.7, 2.1, 2.9, 3.1, 4.2, 4.4]
/** Every tile of the canals that lava runs in by now. */
const canals = (v: Valley): Cell[] => (v.phase === 'gold' ? planOf(v).ducts.flatMap((d, n) => (v.rings > LETS[n] + 1.2 ? d.cells : [])) : [])
export const FESTIVAL = 5.4
/** Everything is decided the day the furnace is finished: the old houses in the way of a canal or a new house come down first. */
export function redraw(v: Valley) {
  const m = v.magma!
  const plan = planOf(v)
  for (const f of m.flows) if (f.stop === null) f.stop = v.hour
  m.ash = m.rocks = m.crack = null
  m.digs = DIGS
  m.raises = plan.homes.map((_, k) => 1 + k * 0.32)
  m.strip = [...v.houses].reverse().map((h, n) => {
    const p = v.plots[h.plot]
    let step = 1.4 + (n / Math.max(1, v.houses.length)) * 2.6
    plan.ducts.forEach((c, k) => { if (HOUSE.some(([a, b]) => away(c.line, p.x + a + 0.5, p.y + b + 0.5) < c.half + 0.9)) step = Math.min(step, Math.max(0.05, DIGS[k] - 0.4)) })
    plan.homes.forEach(([x, y], k) => { if (Math.abs(x - p.x) < 2.2 && Math.abs(y - p.y) < 2.4) step = Math.min(step, Math.max(0.05, m.raises[k] - 0.4)) })
    return { plot: h.plot, step }
  }).sort((a, b) => a.step - b.step || a.plot - b.plot)
}
/** One hour of the golden age of magma. */
export function glow(v: Valley, part: number) {
  const m = v.magma!
  v.rings = part
  m.flows = m.flows.filter((f) => !spent(v, f))
  if (part > 0.12) once(v, 'still', 'The river of lava goes still', 'gold', 'still')
  if (part > 0.4) once(v, 'dig', 'They dig canals for the lava', 'gold', 'dug:0')
  if (part > 1.35) once(v, 'breathes', 'The furnace breathes', 'gold', 'filled:0')
  if (part > 2.4) once(v, 'pale', 'Pale houses on black rock', 'gold', 'homes:3')
  if (part > FESTIVAL) once(v, 'lanterns', 'The lantern festival', 'gold', 'lanterns')
  if (part > 7.5) once(v, 'golden', 'Mushrooms light the night', 'gold', 'shows')
}
/** The furnace burned too well. */
export function dim(v: Valley, f: number) {
  v.magma!.gloom = Math.max(0, Math.min(1, f))
  if (f > 0.4) once(v, 'gray', 'The mushrooms turn gray', 'sad', 'gray')
  if (f > 0.62) once(v, 'sun', 'Ash has covered the sun', 'sad')
  if (f > 0.85) once(v, 'dark', 'The canals go dark', 'sad', 'dark')
}
/** They pack up and go, a few at a time. */
export function wander(v: Valley, days: number) {
  if (days > 0.5) once(v, 'leave', 'They leave to find the sun', 'sad', 'leave')
  setOut(v, v.magma!, days, 0)
}
/** People walk off by daylight, a few more every hour, until only this many are left after about four days. */
export function setOut(v: Valley, from: { left: { id: number; hour: number }[] }, days: number, few: number) {
  const people = living(v)
  from.left = from.left.filter((o) => v.hour - o.hour < DAY)
  if (!people.length || ((v.hour % DAY < 5 || v.hour % DAY > 20) && days < 3.7)) return
  const stay = days > 3.7 ? few : Math.max(few, Math.ceil(v.peak * (1 - Math.max(0, (days - 0.4) / 3))))
  if (people.length <= stay) return
  for (const p of [...people].sort((a, b) => noise(v.seed, 'goes', a.id) - noise(v.seed, 'goes', b.id)).slice(0, people.length - stay)) { v.people[v.people.indexOf(p)] = null; from.left.push({ id: p.id, hour: v.hour }) }
  while (v.people.length && v.people[v.people.length - 1] === null) v.people.pop()
}
/** Is it time for this mushroom, and how grown is it, from 0 to 1? */
export function capAt(v: Valley, by: number, turn: number, k: number): number {
  const m = v.magma!
  if (by < 0) return v.phase === 'grow' || v.phase === 'build' ? 0 : Math.max(0, Math.min(1, ((v.phase === 'gold' ? v.rings : 11) - 3 - turn * 0.42) / 0.9))
  const o = m.open[by]
  if (o === null || o === undefined) return 0
  const from = Math.max(v.founded! - (v.again ? 40 * DAY : 0), o) + (0.4 + Math.max(0, turn - 1.6) * 5.5 + noise('up', k) * 0.8) * DAY
  const days = (v.hour - from) / DAY
  return days < 0 ? 0 : Math.min(1, 0.45 + days / 14)
}
