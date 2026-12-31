import { noise, span } from '../core/rng'
import { H, TOP, W, at, ring, route, type Cell } from '../wonders/land'
import { kindle } from './blaze'
import { fortsOf, within } from './fort'
import { drainFor, layGreen, type Before, type GreenPlan } from './green-plan'
import { pour, setOut, type Flow } from './magma'
import { layPolluted } from './polluted-plan'
import { DAY, STONES, arrive, blank, bury, die, living, once, progress, roll, say, sound, step, years, type Phase, type Spell, type Valley } from './sim'

/**
 * The green age: a garden, then a tree nobody planted, then a war with
 * everything that grows. The tree takes more ground in spring and summer, slows
 * in autumn and sleeps in winter, when people take some of it back. Either it
 * drinks the valley dry, or they burn it down, and that wakes the mountain.
 */
export type Kind = 'fruit' | 'pine' | 'round' | 'bare' | 'turned'
/** A tree that has got up. It walks along its path, and stands at the end of it. */
export interface Foe {
  id: number
  kind: Kind
  cells: number[]
  from: number
  /** Hours it takes over each tile. */
  pace: number
  /** When people will have brought it down, once that's been settled, and when they did. */
  due: number | null
  felled: number | null
  /** Burned rather than cut, so there's nothing to eat. */
  burnt?: boolean
  /** The stretch of the wall it's making for, and whether it gets through. */
  at?: number
  breaks?: boolean
  /** Whoever it was, before. */
  who?: number
}
/** Somebody on their way to where a root is waiting for them. */
export interface Caught { id: number; x: number; y: number; from: number }
/** Which wall they hold, 0 for the big one and 1 for the small one inside it, when each was begun, and where they're broken. */
export interface Hold { ring: number; since: [number, number]; hurt: { k: number; hour: number }[] }
export interface Raid { from: number; to: number; wins: boolean; who: number[]; /** The way they burn to the tree. */ trail: number[] }
export interface Wild {
  before: Before
  /** When the tree came up, and how far it has hold of the ground, in tiles. */
  sprout: number | null
  hold: number
  /** When the war began. */
  war: number | null
  foes: Foe[]
  next: number
  caught: Caught | null
  /** Somebody a tree is about to kill: which tree, and when. */
  struck: { id: number; foe: number; hour: number } | null
  /** Houses that vines have, and when they got them. */
  seized: { plot: number; hour: number }[]
  fort: Hold | null
  raid: Raid | null
  failed: number
  pollen: { from: number; to: number; way: 1 | -1 } | null
  storm: { from: number; to: number; bolts: { i: number; hour: number; plot?: number }[] } | null
  seeds: { from: number; to: number; lands: { i: number; hour: number; plot?: number }[] } | null
  sprouts: { from: number; to: number; graves: number[] } | null
  /** When there are hardly any trees to go after. */
  shy: Spell | null
  /** Lost ground that lightning has burned bare, and when. */
  scars: [number, number][]
  end: 'fire' | 'drink' | null
  /** How dry the valley is, from 0 to 1, and how far fire has crept along the deepest root. */
  dry: number
  ember: number
  /** The mountain, once the fire gets to it. */
  flows: Flow[]
  left: { id: number; hour: number }[]
}

export const planOf = (v: Valley): GreenPlan => layGreen(v.seed, v.wild!.before)
const HOUSE: Cell[] = [[0, 0], [1, 0], [0, 1], [1, 1]]
/** How many come to begin with, and how many stay on under the burnt tree. */
const COME = 4
const STAY = 7
/** Days in a year: spring, summer, autumn and winter take two each. */
export const YEAR = 8
/** In thirds of the golden age's days: when the garden is finished, and when the tree comes up. */
export const PLANTED = 7.6
export const SPROUTS = 11.8
/** Days it burns or drinks, then the days of peace, or of leaving. */
export const LASTS_GREEN = { fire: 4, drink: 4.5, peace: 17, leaving: 4.5 }
/** How long a tree that has been brought down lies there, in hours. */
export const LIES = 76
/** Hours from when they get there to when the root comes up. After that they're a tree. */
export const GRABS = 3

/** The green age begins where the lake has gone down, inside the broken wall of the old bubble. */
export function newGreen(from: Valley): Valley {
  const hour = DAY + (from.hour % DAY)
  const old = { ...from.old! }
  const before: Before = { seed: from.seed, old, sunk: from.polluted?.drains ?? drainFor(from.seed, layPolluted(from.seed, old), 1.3 + noise(from.seed, 'drains') * 1.7) }
  const v = blank(from.seed, layGreen(from.seed, before), hour)
  v.born = from.born
  // Nothing of the last age is left to fall. Its wall is taken apart for the stone.
  v.old = { ...from.site }
  v.fell = 0
  v.founded = hour
  v.wild = { before, sprout: null, hold: 0, war: null, foes: [], next: 1, caught: null, struck: null, seized: [], fort: null, raid: null, failed: 0, pollen: null, storm: null, seeds: null, sprouts: null, shy: null, scars: [], end: null, dry: 0, ember: 0, flows: [], left: [] }
  for (let n = 0; n < COME; n++) arrive(v)
  v.nextEvent = hour + Math.round((6 + noise(v.seed, 'early') * 1.4) * DAY)
  say(v, 'Four people come to the green valley', 'good', 'shelter')
  return v
}

// ---- The seasons ----------------------------------------------------------------
/** How far into the year it is, in days. */
export const yearDay = (v: Valley, hour = v.hour) => (((hour - v.founded!) / DAY) % YEAR + YEAR) % YEAR
const yearOf = (v: Valley, hour = v.hour) => Math.floor((hour - v.founded!) / DAY / YEAR)
/** Now and then there's a winter without snow, and then the tree never sleeps. Never the first two of the war. */
export const mild = (v: Valley, hour = v.hour) => !!v.wild && v.wild.war !== null && hour - v.wild.war > 2 * YEAR * DAY && noise(v.seed, 'mild', yearOf(v, hour)) < 0.18
/** How deep in winter it is, from 0 to 1. */
export function frost(v: Valley, hour = v.hour): number {
  if (!v.wild || v.wild.end || (hour - v.founded!) < 2 * DAY || mild(v, hour)) return 0
  const d = yearDay(v, hour)
  return d < 1 ? Math.max(0, 0.6 - d) / 0.6 * 0.5 : d < 5.7 ? 0 : d < 6.4 ? (d - 5.7) / 0.7 : d < 7.5 ? 1 : 1 - (d - 7.5)
}
/** The leaves turning, from 0 to 1. */
export function autumn(v: Valley, hour = v.hour): number {
  if (!v.wild || (hour - v.founded!) < 2 * DAY) return 0
  const d = yearDay(v, hour)
  return d < 3.8 ? 0 : d < 5 ? (d - 3.8) / 1.2 : d < 6.6 ? 1 : Math.max(0, 1 - (d - 6.6) / 0.8)
}
/** Is it war? */
export const atWar = (v: Valley) => !!v.wild && v.phase === 'build'
/** Is everything that grows asleep? */
export const asleep = (v: Valley, hour = v.hour) => frost(v, hour) > 0.55

// ---- The ground -----------------------------------------------------------------
const reaches = new Map<string, Float64Array>()
/** How far the tree has to reach to have each tile. */
export function far(v: Valley): Float64Array {
  const plan = planOf(v)
  const key = `${v.seed}:${v.wild!.before.seed}:${v.site.x},${v.site.y}:${v.wild!.before.sunk}`
  let out = reaches.get(key)
  if (!out) {
    out = Float64Array.from({ length: W * H }, (_, i) => (i < TOP * W ? 99 : plan.reach((i % W) + 0.5, Math.floor(i / W) + 0.5)))
    if (reaches.size > 30) reaches.clear()
    reaches.set(key, out)
  }
  return out
}
/** Hours it takes them to put a wall up. The small one goes up after the big one. */
export const WALLED = 34
/** Is this tile behind a wall that stands? */
export function behind(v: Valley, i: number): boolean {
  const f = v.wild!.fort
  if (!f || v.phase === 'after') return false
  const w = fortsOf(planOf(v))[f.ring]
  return !!w && v.hour > f.since[f.ring] + WALLED && within(w, i)
}
export const scarred = (v: Valley, i: number) => v.wild!.scars.some((s) => s[0] === i)
/** Does the tree have this tile? */
export const held = (v: Valley, i: number) => v.wild!.hold > 0 && far(v)[i] < v.wild!.hold && !scarred(v, i) && !behind(v, i)
/** How far down the lake has gone. */
export const level = (v: Valley) => v.wild!.dry * 5.5
export const drowned = (v: Valley, x: number, y: number) => planOf(v).lake(x + 0.5, y + 0.5) + level(v) < 0
/** Can anyone live in this house? */
export function homely(v: Valley, plot: number): boolean {
  const p = v.plots[plot]
  const door = at(p.x, Math.min(H - 1, p.y + 2))
  return !v.wild!.seized.some((s) => s.plot === plot) && (behind(v, door) || far(v)[door] > v.wild!.hold + 0.8)
}
/** Open ground with nothing on it, outside the wall unless told otherwise. */
function openly(v: Valley, anywhere = false) {
  const plan = planOf(v)
  const shut = new Set([...v.plots.flatMap((p, n) => (v.houses.some((h) => h.plot === n) ? [...HOUSE, [0, 2], [1, 2]].map(([a, b]) => at(p.x + a, Math.min(H - 1, p.y + b))) : [])), ...HOUSE.map(([a, b]) => at(plan.store.x + a, plan.store.y + b)), at(...plan.pot), ...v.graves.slice(0, v.yard.length).map((c) => at(...c)), ...(plan.pavilion ? [0, 1, 2, 3, 4, 5].map((k) => at(plan.pavilion![0] + (k % 3), plan.pavilion![1] + Math.floor(k / 3))) : [])])
  return ([x, y]: Cell) => x >= 1 && x < W - 1 && y > TOP && y < H - 1 && !shut.has(at(x, y)) && !drowned(v, x, y) && plan.garden[at(x, y)] !== 'O' && plan.garden[at(x, y)] !== 'w' && ring(v.site, x, y) > 0 && (anywhere || !behind(v, at(x, y)))
}
const spots = (v: Valley, ok: (c: Cell) => boolean) => Array.from({ length: W * H }, (_, i): Cell => [i % W, Math.floor(i / W)]).filter(ok)
/** A way over the ground for something with roots. Only water and walls stop it. */
const march = (v: Valley, from: Cell, to: Cell) => {
  const walls = new Set(v.houses.flatMap((h) => HOUSE.map(([a, b]) => at(v.plots[h.plot].x + a, v.plots[h.plot].y + b))))
  return route(v.seed + v.hour, from, to, (x, y) => drowned(v, x, y) || planOf(v).garden[at(x, y)] === 'O' || walls.has(at(x, y)) || (ring(v.site, x, y) === 0 && y < v.site.y + 5) || behind(v, at(x, y)), new Set())
}

// ---- Trees that get up ----------------------------------------------------------------
/** Where it is at some moment, in tiles. */
export function whereabouts(f: Foe, hour: number): [number, number] {
  const q = Math.max(0, Math.min(f.cells.length - 1, ((f.felled !== null ? Math.min(hour, f.felled) : hour) - f.from) / f.pace))
  const k = Math.floor(q)
  const [a, b] = [f.cells[k], f.cells[Math.min(f.cells.length - 1, k + 1)]]
  return [(a % W) + ((b % W) - (a % W)) * (q - k), Math.floor(a / W) + (Math.floor(b / W) - Math.floor(a / W)) * (q - k)]
}
export const arrived = (f: Foe, hour: number) => hour >= f.from + (f.cells.length - 1) * f.pace
const up = (v: Valley) => v.wild!.foes.filter((f) => f.felled === null)
const KINDS: Kind[] = ['fruit', 'pine', 'fruit', 'round', 'bare', 'fruit', 'pine', 'round']
function rise(v: Valley, cells: Cell[], pace: number, kind: Kind, who?: number): Foe {
  const w = v.wild!
  const f: Foe = { id: w.next++, kind, cells: cells.map((c) => at(...c)), from: v.hour, pace, due: null, felled: null, who }
  w.foes.push(f)
  return f
}
/** One walks out of the lost ground a little way, and stands there. */
function stalk(v: Valley): Foe | null {
  const w = v.wild!
  const d = far(v)
  const ok = openly(v)
  const others = up(v).map((f) => f.cells[f.cells.length - 1])
  const near = spots(v, (c) => { const q = d[at(...c)] - w.hold; return q > 0.8 && q < 3.4 && ok(c) && others.every((i) => span((i % W) - c[0], Math.floor(i / W) - c[1]) > 4) })
  const lost = spots(v, (c) => { const q = d[at(...c)] - w.hold; return q < 0 && q > -3 && ok(c) })
  if (!near.length || !lost.length) return null
  const to = near[Math.floor(roll(v, 'stalk') * near.length)]
  const from = lost.reduce((a, b) => (span(b[0] - to[0], b[1] - to[1]) < span(a[0] - to[0], a[1] - to[1]) ? b : a))
  const way = march(v, from, to)
  return way && way.length < 14 ? rise(v, way, 1.4, KINDS[Math.floor(roll(v, 'kind') * KINDS.length)]) : null
}
/** Several set out together for the wall, each for a stretch of its own. */
function advance(v: Valley): boolean {
  const w = v.wild!
  const f = w.fort
  if (!f || !behind(v, at(...fortsOf(planOf(v))[f.ring].gate))) return false
  const { wall } = fortsOf(planOf(v))[f.ring]
  const ok = openly(v)
  const d = far(v)
  const lost = spots(v, (c) => { const q = d[at(...c)] - w.hold; return q < -0.4 && q > -5 && ok(c) })
  if (!lost.length) return false
  const many = Math.min(6, 3 + Math.floor(living(v).length / 24))
  // Where it's nearest to them, but not all in one place.
  const aims: { k: number; to: Cell }[] = []
  const near = wall.map((c, k) => ({ k, c, q: d[at(...c)] + noise(v.hour, 'aim', k) * 3 })).sort((a, b) => a.q - b.q)
  for (const { k, c } of near) {
    const to = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as Cell[]).map(([a, b]): Cell => [c[0] + a, c[1] + b]).find(ok)
    if (to && aims.length < many && aims.every((o) => span(o.to[0] - to[0], o.to[1] - to[1]) > 1.9)) aims.push({ k, to })
  }
  // The big wall falls now and then, and never in their first year of war.
  const falls = f.ring === 0 && fortsOf(planOf(v)).length > 1 && v.hour - w.war! > 6 * DAY && roll(v, 'breaks') < 0.34
  let sent = 0
  aims.forEach(({ k, to }, n) => {
    const start = [...lost].sort((a, b) => span(a[0] - to[0], a[1] - to[1]) + noise(v.hour, 'line', n, ...a) * 5 - span(b[0] - to[0], b[1] - to[1]) - noise(v.hour, 'line', n, ...b) * 5)[0]
    const way = march(v, start, to)
    if (!way || way.length < 2) return
    const o = rise(v, way.slice(-26), 1.5, KINDS[Math.floor(roll(v, 'kind', n) * KINDS.length)])
    o.from += n * 2
    const there = o.from + (o.cells.length - 1) * o.pace
    // Some get to the wall, and beat on it until they're cut down.
    o.at = k
    o.breaks = falls && sent === 0
    o.due = Math.round(sent === 0 || roll(v, 'through', n) < 0.45 ? there + 14 : o.from + 5 + (there - o.from) * (0.45 + roll(v, 'stopped', n) * 0.5))
    if (roll(v, 'torch', n) < 0.3) o.burnt = true
    sent++
  })
  return sent > 0
}

/** A root is waiting for somebody near the edge of the lost ground. */
function snatch(v: Valley): boolean {
  const w = v.wild!
  if (w.caught || w.raid || !spare(v)) return false
  const d = far(v)
  const ok = openly(v)
  const near = spots(v, (c) => { const q = d[at(...c)] - w.hold; return q > 0.6 && q < 3 && ok(c) && ok([c[0] + 1, c[1]]) && ok([c[0] - 1, c[1]]) && up(v).every((f) => { const [x, y] = whereabouts(f, v.hour); return span(x - c[0], y - c[1]) > 2.5 }) })
  const grown = living(v).filter((p) => years(v, p) === 'grown' && p.id !== w.struck?.id)
  if (!near.length || grown.length < 6) return false
  // Not far from somebody's door, where people come by.
  const doors = sound(v).filter((h) => homely(v, h.plot)).map((h): Cell => [v.plots[h.plot].x, v.plots[h.plot].y + 2])
  const off = (c: Cell) => Math.min(99, ...doors.map((o) => span(o[0] - c[0], o[1] - c[1])))
  const [x, y] = near.sort((a, b) => off(a) - off(b))[Math.floor(roll(v, 'where') * Math.min(near.length, 12))]
  w.caught = { id: grown[Math.floor(roll(v, 'who') * grown.length)].id, x, y, from: v.hour + 6 }
  return true
}
/** However bad it gets, about this many are left. */
export const FEW = 18
const spare = (v: Valley) => living(v).length > FEW

/** Takes a house, and whoever lived there moves in with the neighbors. */
function seize(v: Valley, plot: number) {
  const w = v.wild!
  const h = v.houses.find((o) => o.plot === plot)
  if (!h || w.seized.some((s) => s.plot === plot)) return
  w.seized.push({ plot, hour: v.hour })
  h.worn = 2
  const rest = sound(v).filter((o) => o.plot !== plot && homely(v, o.plot))
  living(v).filter((p) => p.home === plot).forEach((p, k) => { if (rest.length) p.home = rest[k % rest.length].plot })
}
/** Food in what's been cut down, for this many people, in days. */
const feeds = (v: Valley, kind: Kind) => (kind === 'bare' ? 0.6 : kind === 'pine' ? 0.85 : 1) * (0.5 + 16 / Math.max(8, living(v).length))

// ---- The war, an hour at a time ----------------------------------------------------------
function fight(v: Valley) {
  const w = v.wild!
  for (const f of w.foes) {
    if (f.felled !== null) continue
    if (f.due !== null && v.hour >= f.due) {
      f.felled = v.hour
      if (f.kind === 'turned') { bury(v); say(v, 'They bring home their dead', 'sad', `fell:${f.id}`) }
      else if (!f.burnt) { v.food = Math.min(6.5, v.food + feeds(v, f.kind)); once(v, 'meal', 'There is food in the trees', 'good', `fell:${f.id}`) }
      continue
    }
    // It has got to the wall.
    if (f.at !== undefined && f.due !== null && arrived(f, v.hour) && v.hour >= f.due - 9) {
      if (w.fort) {
        w.fort.hurt.push({ k: f.at, hour: v.hour })
        if (f.breaks) { w.fort.ring = 1; w.fort.hurt = []; for (const o of w.foes) o.at = undefined; say(v, 'The great wall falls! They fall back', 'bad', 'falls') } else once(v, `breach${v.hour >> 5}`, 'The trees break through the wall', 'bad', `breach:${f.at}:${v.hour}`)
      }
      f.at = undefined
    }
  }
  // Ground closes over whatever is still standing there, and what's been cut up is gone.
  const d = far(v)
  w.foes = w.foes.filter((f) => (f.felled === null ? f.due !== null || d[f.cells[f.cells.length - 1]] > w.hold - 2.2 : v.hour < f.felled + LIES + 14))
  // Somebody doesn't get out of the way.
  if (w.struck && v.hour >= w.struck.hour) {
    const p = living(v).find((o) => o.id === w.struck!.id)
    const f = w.foes.find((o) => o.id === w.struck!.foe)
    w.struck = null
    if (p && spare(v)) { die(v, p); say(v, f?.kind === 'pine' ? 'Needles kill someone' : f?.kind === 'bare' ? 'Roots stab someone' : 'A tree kills someone', 'sad', 'killed') }
  }
  const c = w.caught
  if (c) {
    const age = v.hour - c.from
    const p = living(v).find((o) => o.id === c.id)
    if (!p || age > GRABS) w.caught = null
    else if (age === GRABS) {
      die(v, p, false)
      const f = rise(v, [[c.x, c.y]], 2, 'turned', c.id)
      say(v, 'It turns someone into a tree!', 'bad', `turned:${f.id}`)
      w.caught = null
    }
  }
}
/** Hunger sends them after the nearest tree. While it's asleep it can't do anything about it. */
function hunt(v: Valley) {
  const w = v.wild!
  if (up(v).some((f) => f.due !== null && f.at === undefined) || w.raid || w.seeds || v.blaze || v.hour % 3) return
  const dark = v.hour % DAY < 5 || v.hour % DAY > 15
  if (dark) return
  const hungry = v.food < 4.6
  const old = up(v).filter((f) => f.due === null && arrived(f, v.hour))
  const body = old.find((f) => f.kind === 'turned' && v.hour > f.from + 30)
  const f = body ?? (hungry ? old.find((o) => o.kind !== 'turned') : null)
  if (!f) return
  f.due = v.hour + 5 + Math.floor(roll(v, 'long') * 4)
  once(v, 'hunt', 'They go after the trees for food', 'gold', `hunt:${f.id}`)
  if (asleep(v) || w.struck || !spare(v)) return
  const luck = roll(v, 'hurt')
  const grown = living(v).filter((p) => years(v, p) === 'grown' && p.id !== w.caught?.id)
  if (luck < 0.2 && grown.length > 8) w.struck = { id: grown[Math.floor(roll(v, 'who') * grown.length)].id, foe: f.id, hour: f.due - 2 }
  else if (luck < 0.32) snatch(v)
}

/** They wall in as much of the town as they can, and build a smaller wall inside that one. */
function defend(v: Valley) {
  const w = v.wild!
  const all = fortsOf(planOf(v))
  if (!w.fort) {
    if (v.hour - w.war! < 5 || !all.length) return
    w.fort = { ring: 0, since: [v.hour, v.hour + WALLED], hurt: [] }
    say(v, 'They build a great wall', 'good', 'wall')
    return
  }
  w.fort.hurt = w.fort.hurt.filter((o) => v.hour < o.hour + 5 * DAY)
  // What they lost they win back in winter, if there are enough of them.
  if (w.fort.ring === 1 && asleep(v) && yearDay(v) > 6.6 && yearDay(v) < 6.8 && living(v).length > 34) { w.fort.ring = 0; w.fort.since[0] = v.hour; w.fort.hurt = []; for (const o of w.foes) o.at = undefined; say(v, 'They raise the great wall again', 'good', 'wall') }
}

/** On a winter night, those who are strongest go for the tree itself. It always comes to this before they can win. */
function plot(v: Valley) {
  const w = v.wild!
  if (w.raid) {
    const r = w.raid
    if (v.hour === r.to - 3 && !r.wins) {
      say(v, 'The great tree wakes!', 'bad', 'wakes')
      // Whoever can't run fast enough stays there.
      const there = living(v).filter((p) => r.who.includes(p.id))
      const lost = Math.min(there.length - 3, Math.max(2, Math.round(there.length * 0.4)), living(v).length - FEW + 4)
      for (let k = 0; k < lost; k++) die(v, there[k])
      if (lost > 0) say(v, `${['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'][lost]} ${lost === 1 ? "doesn't" : "don't"} come back`, 'sad')
    }
    if (v.hour < r.to) return
    if (r.wins) { w.end = 'fire'; return }
    w.raid = null
    w.failed++
    w.hold = Math.min(planOf(v).most, w.hold + 1.6)
    v.stones = Math.min(STONES - 1, v.stones + 55)
    return
  }
  if (v.hour % DAY !== 20 || !asleep(v) || yearDay(v) > 7.4 || w.war === null || w.caught || w.struck || v.blaze) return
  const winters = Math.floor((v.hour - w.war) / DAY / YEAR)
  const strong = living(v).filter((p) => years(v, p) === 'grown')
  if (strong.length < 7 || winters < 2 || (w.failed && yearOf(v) === yearOf(v, w.war) + winters && v.seen.includes(`raid${yearOf(v)}`))) return
  const last = progress(v) > 0.82
  if (v.seen.includes(`raid${yearOf(v)}`) || (!last && roll(v, 'dare') > 0.75)) return
  v.seen.push(`raid${yearOf(v)}`)
  // The tree wins about two times in three. Burning it down twice in a row is less likely.
  const odds = 0.18 + Math.min(0.14, winters * 0.03) + Math.min(0.12, living(v).length * 0.0016) + w.failed * 0.05 - (v.last === 'fire' ? 0.14 : 0)
  const who = strong.sort((a, b) => noise(v.hour, 'bold', a.id) - noise(v.hour, 'bold', b.id)).slice(0, Math.min(14, Math.ceil(strong.length * 0.55))).map((p) => p.id)
  const d = far(v)
  const ok = openly(v)
  const rim = spots(v, (c) => { const q = d[at(...c)] - w.hold; return q > 0.2 && q < 2 && ok(c) })
  const town = sound(v)[0] ? v.plots[sound(v)[0].plot] : { x: 17, y: 12 }
  const gate = w.fort && fortsOf(planOf(v))[w.fort.ring].gate
  const from = gate ? gate : rim.length ? rim.reduce((a, b) => (span(b[0] - town.x, b[1] - town.y) < span(a[0] - town.x, a[1] - town.y) ? b : a)) : ([town.x, town.y + 2] as Cell)
  const foot: Cell = [v.site.x + (from[0] > v.site.x + 4 ? 8 : 0), Math.min(H - 1, v.site.y + 6)]
  w.raid = { from: v.hour, to: v.hour + 10, wins: roll(v, 'win') < odds, who, trail: (march(v, from, foot) ?? [from, foot]).map((c) => at(...c)) }
  say(v, 'They go for the great tree tonight', 'gold', 'raid')
}

/** The ground it takes, and gives back. */
function spread(v: Valley) {
  const w = v.wild!
  const plan = planOf(v)
  const d = yearDay(v)
  const cold = frost(v)
  const since = v.hour - w.war!
  const awake = 1 - cold
  const strong = Math.min(1.25, living(v).length / 40)
  // Quickest when it has just turned on them.
  const rate = since < 20 ? 0.24 : asleep(v) ? -0.062 * Math.max(0.5, strong) : (d < 4 ? 0.05 : d < 5.7 ? 0.018 : 0.004) * awake
  w.hold = Math.max(4.4, Math.min(plan.most, w.hold + rate))
  v.stones = Math.min(STONES, v.stones + (d < 4 ? 1.15 : d < 5.7 ? 0.75 : 0.16) * (0.75 + (w.hold / plan.most) * 0.4) * GROWS)
  w.scars = w.scars.filter((s) => v.hour < s[1] + 5 * DAY)
  // Houses it has reached, one at a time.
  if (v.hour % 5 === 0) { const h = sound(v).find((o) => !homely(v, o.plot)); if (h && sound(v).length > 2) { seize(v, h.plot); say(v, 'Vines pull down a house', 'sad', `seized:${h.plot}`) } }
}
/** How quickly the tree grows, so that a war lasts five or six years. */
const GROWS = 1.122

/** Everything that happens by itself in this age, before the ending. Says so when it's time for the next part. */
export function wild(v: Valley): Phase | null {
  const w = v.wild!
  if (v.phase === 'grow') {
    const n = living(v).length
    if (v.empty === null && n >= 24 && v.houses.length >= 5 && v.hour - v.founded! > 20 * DAY && !v.cold && !v.fever && !v.blaze && !v.blight) return 'gold'
    return null
  }
  w.hold = Math.max(w.hold, 1.6)
  spread(v)
  fight(v)
  plot(v)
  if (w.end || v.stones >= STONES) return 'flood'
  if (v.empty !== null) return null
  hunt(v)
  defend(v)
  const shy = w.shy && v.hour >= w.shy.from && v.hour < w.shy.to
  if (w.shy && v.hour >= w.shy.to) { w.shy = null; say(v, 'The trees come back', 'good', 'foe') }
  if (!asleep(v) && v.hour % 7 === 0 && !shy && v.hour - w.war! > 14 && up(v).filter((f) => f.due === null && f.kind !== 'turned').length < 3 + Math.floor(living(v).length / 25)) stalk(v)
  const d = yearDay(v)
  // They come in force in spring, and again in summer.
  const turn = `march${yearOf(v)}${d < 2.2 ? 'a' : 'b'}`
  if (((d > 1.1 && d < 1.8) || (d > 3 && d < 3.8)) && v.hour - w.war! > 2 * DAY && v.hour % DAY === 8 + (v.seed % 3) && !v.seen.includes(turn) && !v.blaze && !w.seeds) { v.seen.push(turn); if (advance(v)) say(v, 'The trees are marching!', 'bad', 'march') }
  if (v.hour % DAY === 10 && !asleep(v) && roll(v, 'reach') < 0.11) snatch(v)
  const when = v.hour - v.founded!
  if (when % (YEAR * DAY) === 6 * DAY + 14) { if (mild(v)) say(v, 'No snow this winter. It never sleeps', 'bad'); else say(v, 'Snow. The great tree sleeps', 'good', 'frost') }
  if (when % (YEAR * DAY) === 7 * DAY && !mild(v)) once(v, 'back', 'They take back the valley', 'good', 'retake')
  if (when % (YEAR * DAY) === DAY && v.hour - w.war! > 6 * DAY) say(v, 'Spring. The great tree wakes', 'bad', 'thaw')
  happen(v)
  return null
}

// ---- Trouble of its own --------------------------------------------------------------
/** Anything on the go that shouldn't be made worse? */
export const embattled = (v: Valley) => { const w = v.wild; return !!w && (!!w.raid || !!w.pollen || !!w.storm || !!w.seeds || !!w.sprouts || up(v).some((f) => f.at !== undefined)) }
/** How much slower a sped-up copy goes by just now, so that the hours that matter can be watched. */
export const pace = (v: Valley) => (v.wild?.raid ? 0.14 : v.wild?.fort && v.hour < v.wild.fort.since[v.wild.fort.ring] + WALLED ? 0.35 : v.wild && (v.wild.caught || v.wild.foes.some((f) => f.kind === 'turned' && v.hour < f.from + 5)) ? 0.35 : v.sea && v.phase === 'gold' ? 0.4 : 1)
/** How far lava has come back down the dead root from the mountain, from 0 to 1. */
export const poured = (v: Valley, hour = v.hour) => { const [f] = v.wild!.flows; return f ? Math.max(0, Math.min(1, (hour - f.from) / 30)) : 0 }
/** All of it stops at once. */
export function truce(w: Wild) { w.pollen = w.storm = w.seeds = w.sprouts = w.shy = w.caught = w.struck = w.raid = null }
export const THORNY: Record<string, (v: Valley) => void> = {
  pollen(v) {
    const w = v.wild!
    w.pollen = { from: v.hour, to: v.hour + 40, way: planOf(v).heart[0] < W / 2 ? 1 : -1 }
    say(v, 'A cloud of pollen!', 'bad', 'pollen')
  },
  sprouts(v) {
    const w = v.wild!
    const all = Array.from({ length: Math.min(v.yard.length, v.graves.length) }, (_, k) => k).filter((k) => !held(v, at(...v.graves[k])))
    if (all.length < 3) { THORNY.seeds(v); return }
    w.sprouts = { from: v.hour, to: v.hour + 26, graves: all.sort((a, b) => roll(v, 'grave', a) - roll(v, 'grave', b)).slice(0, 5) }
    say(v, 'Something grows from the graves!', 'bad', 'sprouts')
  },
  thunder(v) {
    const w = v.wild!
    const ok = openly(v)
    const lost = spots(v, (c) => ok(c) && held(v, at(...c)))
    const any = spots(v, ok)
    const bolts = Array.from({ length: 5 }, (_, k): { i: number; hour: number; plot?: number } => { const from = lost.length && k % 2 === 0 ? lost : any; return { i: at(...from[Math.floor(roll(v, 'bolt', k) * from.length)]), hour: v.hour + 4 + k * 3 } })
    const homes = sound(v).filter((h) => h.burning === undefined)
    if (homes.length > 4 && roll(v, 'roof') < 0.4) { const h = homes[Math.floor(roll(v, 'which') * homes.length)]; bolts[3] = { ...bolts[3], plot: h.plot, i: at(v.plots[h.plot].x, v.plots[h.plot].y) } }
    w.storm = { from: v.hour, to: v.hour + 20, bolts }
    say(v, 'A thunderstorm', 'bad', 'dark')
  },
  seeds(v) {
    const w = v.wild!
    const d = far(v)
    const ok = openly(v, true)
    const open = spots(v, (c) => ok(c) && !held(v, at(...c)))
    if (open.length < 8) { THORNY.thunder(v); return }
    const lands = Array.from({ length: 9 }, (_, k): { i: number; hour: number; plot?: number } => ({ i: at(...open[Math.floor(roll(v, 'pod', k) * open.length)]), hour: v.hour + 4 + k }))
    const homes = sound(v).filter((h) => homely(v, h.plot) && h.burning === undefined)
    if (homes.length > 5 && roll(v, 'roof') < 0.5) { const h = homes[Math.floor(roll(v, 'which') * homes.length)]; lands[5] = { ...lands[5], plot: h.plot, i: at(v.plots[h.plot].x, v.plots[h.plot].y) } }
    w.seeds = { from: v.hour, to: v.hour + 34, lands }
    say(v, 'It is raining seeds!', 'bad', 'seeds')
  },
  shy(v) {
    const w = v.wild!
    w.shy = { from: v.hour, peak: v.hour + 20, to: v.hour + 3.4 * DAY, deadly: false }
    w.foes = w.foes.filter((f) => f.due !== null || f.kind === 'turned' || f.felled !== null)
    v.food = Math.min(v.food, 3)
    say(v, 'The trees keep away. There is no food', 'bad', 'shy')
  },
  march(v) { if (!advance(v)) THORNY.seeds(v); else say(v, 'The trees are marching!', 'bad', 'march') },
  vines(v) { if (!snatch(v)) THORNY.seeds(v) },
  /** For whoever asked to see one: on to the next winter night, and out they go. */
  raid(v) {
    const w = v.wild!
    w.war = Math.min(w.war!, v.hour - 3 * YEAR * DAY)
    for (let n = 0; n < 18 * DAY && !w.raid && v.phase === 'build'; n++) {
      if (v.hour % DAY === 19 && asleep(v) && yearDay(v) < 7.2) { w.caught = w.struck = null; v.seen = v.seen.filter((s) => s !== `raid${yearOf(v)}`); const had = v.stones; v.stones = STONES * 0.9; step(v); v.stones = had } else step(v)
    }
  },
}
/** What's under way, an hour at a time. */
function happen(v: Valley) {
  const w = v.wild!
  if (w.pollen) {
    if (v.hour === w.pollen.from + 16 && !v.fever) {
      const homes = sound(v).filter((h) => h.sick === undefined)
      for (const h of homes.sort((a, b) => roll(v, 'sneeze', a.plot) - roll(v, 'sneeze', b.plot)).slice(0, Math.ceil(homes.length * 0.45))) h.sick = v.hour + 62
      v.fever = { from: v.hour, peak: v.hour + 30, to: v.hour + 74, deadly: false }
      say(v, 'The pollen makes them sick', 'sick')
    }
    if (v.hour >= w.pollen.to || asleep(v)) w.pollen = null
  }
  if (w.storm) {
    for (const o of w.storm.bolts) if (o.hour === v.hour) {
      once(v, `bolt${w.storm.from}`, 'Lightning strikes', 'bad', 'bolt')
      const h = o.plot === undefined ? undefined : v.houses.find((q) => q.plot === o.plot && q.burning === undefined)
      if (h) { kindle(v, h); say(v, 'A house is on fire!', 'bad') }
      else if (held(v, o.i)) {
        // Dry thorns burn well. That's a bit of ground back, for now.
        const [x, y] = [o.i % W, Math.floor(o.i / W)]
        for (let b = y - 2; b <= y + 2; b++) for (let a = x - 2; a <= x + 2; a++) if (a >= 0 && a < W && b >= TOP && b < H && span(a - x, b - y) < 1.7 + noise('burns', a, b) && held(v, at(a, b))) w.scars.push([at(a, b), v.hour])
        once(v, `burns${w.storm.from}`, 'The thorns catch fire', 'good', 'scar')
      }
    }
    if (v.hour >= w.storm.to) w.storm = null
  }
  if (w.seeds) {
    for (const o of w.seeds.lands) if (o.hour === v.hour && o.plot !== undefined && v.houses.some((h) => h.plot === o.plot && !h.worn)) { seize(v, o.plot); say(v, 'A seed takes over a house', 'sad', `seized:${o.plot}`) }
    if (v.hour >= w.seeds.to) { w.seeds = null; say(v, 'They dig out the last of the seeds', 'good', 'weeded') }
  }
  if (w.sprouts) {
    if (v.hour === w.sprouts.from + 8 && spare(v) && roll(v, 'bitten') < 0.5) snatch(v)
    if (v.hour >= w.sprouts.to) { w.sprouts = null; say(v, 'The dead are at rest again', 'good', 'rested') }
  }
}

// ---- The garden, and the tree in it ------------------------------------------------------
/** One hour of the golden age. */
export function tend(v: Valley, part: number) {
  const w = v.wild!
  v.rings = part
  if (part > 0.7) once(v, 'dig', 'They dig pools and channels', 'gold', 'planted:0.02')
  if (part > 3) once(v, 'beds', 'Flowers, blossom and fruit', 'gold', 'planted:0.3')
  if (part > PLANTED) once(v, 'golden', 'The great garden', 'gold', 'planted:0.97')
  if (part > SPROUTS && w.sprout === null) { w.sprout = v.hour; say(v, 'Nobody planted this one', 'gold', 'sapling') }
  if (w.sprout !== null) {
    v.stones = Math.min(80, Math.round(((v.hour - w.sprout) / (5.6 * DAY)) * 80))
    if (part > SPROUTS + 0.5) once(v, 'water', 'They water it anyway', 'good', 'watering')
    if (part > SPROUTS + 1.5) once(v, 'odd', 'The flowers near it are dying', 'bad', 'wilting')
    if (part > SPROUTS + 1.2) w.hold = Math.min(1.8, w.hold + 0.04)
  }
}
/** It opens its eyes. */
export function awaken(v: Valley) {
  const w = v.wild!
  w.war = v.hour
  v.rings = 0
  // Nothing they plant will grow for them now.
  for (const f of v.farms) f.weeds = f.opened !== null
  v.nextEvent = v.hour + 4 * DAY
  say(v, 'The garden turns on them!', 'bad', 'eyes')
}

// ---- Two ways it ends --------------------------------------------------------------------
export function finish(v: Valley) {
  const w = v.wild!
  const end = (w.end ??= 'drink')
  truce(w)
  v.cold = v.fever = v.blight = v.storm = v.high = null
  for (const h of v.houses) h.sick = undefined
  if (end === 'fire') say(v, 'The great tree burns!', 'gold', 'ablaze')
  else { v.stones = STONES; say(v, 'There is no water left', 'bad', 'drying') }
}
/** One hour of it burning down, or drinking the valley dry. */
export function fall(v: Valley, f: number) {
  const w = v.wild!
  if (w.end === 'fire') {
    v.stones = Math.max(0, v.stones - STONES / 80)
    if (v.hour - v.since === 6) say(v, 'Its trees fall where they stand', 'good', 'drop')
    for (const o of w.foes) if (o.felled === null && v.hour - v.since > 4 + noise('drops', o.id) * 8) { o.felled = v.hour; o.due = v.hour; if (o.kind === 'turned') bury(v) }
    w.hold = Math.max(0, w.hold - 0.16)
    return
  }
  w.dry = Math.min(1, f)
  w.hold = Math.max(0, w.hold - 0.06)
  for (const o of w.foes) if (o.felled === null && v.hour - v.since > 10 + noise('drops', o.id) * 50) { o.felled = v.hour; o.due = v.hour }
  if (f > 0.35) once(v, 'gold', 'Its leaves turn gold and fall', 'sad')
  if (f > 0.6) once(v, 'dust', 'The valley turns to dust', 'sad', 'dusty')
}
/** Peace, for as long as it takes the fire to find the mountain. */
export function rebuild(v: Valley, days: number) {
  const w = v.wild!
  v.stones = 0
  w.hold = Math.max(0, w.hold - 0.1)
  w.foes = w.foes.filter((f) => f.felled !== null && v.hour < f.felled + LIES + 60)
  if (days > 0.3) once(v, 'peace', 'The war is over', 'gold')
  // The ground is rich where it burned. They sow it again, a field at a time, and mend a house every day.
  if (v.hour % 10 === 0) { const f = v.farms.find((o) => o.weeds || o.opened === null); if (f) { f.weeds = false; f.opened = v.hour; f.sown = v.hour; f.ripens = 60 } }
  if (days > 1.6) once(v, 'sow', 'They plant again', 'good', 'replant')
  w.seized = w.seized.filter((s) => v.hour < s.hour || v.hour - v.since < 20 + noise('rid', s.plot) * 90)
  w.ember = Math.max(0, Math.min(1, (days - 1) / (LASTS_GREEN.peace - 4)))
  if (days > 4) once(v, 'smoke', 'Something still smokes underground', 'bad', 'ember')
  if (days > LASTS_GREEN.peace - 4.4) once(v, 'warm', 'The mountain is smoking', 'bad', 'wisp')
  if (days > LASTS_GREEN.peace - 3) {
    if (!w.flows.length) { const cells = planOf(v).root.slice().reverse(); pour(w.flows, v.hour, 'river', cells.slice(0, 1), 2) }
    once(v, 'erupts', 'The fire has reached the mountain!', 'bad', 'erupts')
    once(v, 'leave', 'They run for their lives', 'sad', 'leave')
    setOut(v, w, days - LASTS_GREEN.peace + 3, STAY)
  }
}
/** They leave the dust behind. */
export function abandon(v: Valley, days: number) {
  const w = v.wild!
  w.dry = 1
  w.hold = Math.max(0, w.hold - 0.12)
  if (days > 0.4) once(v, 'leave', 'They leave to look for water', 'sad', 'leave')
  setOut(v, w, days, 0)
}
export const LONGEST = (v: Valley) => (v.wild!.end === 'fire' ? LASTS_GREEN.peace : LASTS_GREEN.leaving)
