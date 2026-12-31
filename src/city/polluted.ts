import { noise, span } from '../core/rng'
import { H, TOP, W, at, ring, route, type Cell } from '../wonders/land'
import { edge, rim } from './bubble'
import { greened, newPatches, tend, type Patch, type Stray } from './patches'
import { pour, setOut, spent, type Flow } from './magma'
import { kindle } from './blaze'
import { layPolluted, swell, type PollutedPlan } from './polluted-plan'
import { DAY, arrive, blank, living, once, progress, roll, say, sound, type House, type Spell, type Valley } from './sim'

/** A pane of the bubble: the ground under it, and which part it's in, where 0 is the first. */
interface Pane { x: number; y: number; low: number; part: number }
/** Where lightning strikes, and what it hits, if that's a house or the glass. */
interface Bolt { i: number; hour: number; plot?: number; pane?: Pane }

/** Clean water thrown up out in the poison, and how far around it the ground turns green. */
export interface Gush { x: number; y: number; size: number; from: number; /** Hours of rain on it. */ rained?: number }
/** What the polluted age has that the others don't. */
export interface Polluted {
  rain: Spell | null
  nextRain: number
  /** Roofs it has eaten through, and when. */
  roofs: { plot: number; hour: number }[]
  /** How badly the last rain has burned whatever is green and not under glass, from 0 to 1. It grows back. */
  burnt?: number
  /** Hours of a head start that all the rain so far has given the poison. */
  eaten?: number
  /** Grass they keep alive out there, one for each place in the plan, and whoever has gone too far. */
  patches?: Patch[]
  stray?: Stray | null
  smog: Spell | null
  storm: { from: number; to: number; bolts: Bolt[] } | null
  /** Poison that comes in over one edge, breaks on the bubble, runs around it, and drains away. */
  wave: { from: number; to: number; way: 1 | -1 } | null
  flows: Flow[]
  gush: Gush[]
  /** A pane that has come out: where the gap is on the picture, in tiles. */
  /** The last pane that broke. It stays on record, since it's people who close it up, in their own time. */
  hole: (Pane & { hour: number }) | null
  /** In golden times: when each geyser is opened, in thirds of its days. */
  wakes: number[]
  /** The last geyser: how hard it's blowing, from 0 to 1, and how far around it the land is clean. */
  jet: number
  washed: number
  /** How far the lake it leaves has gone down. The water is at its highest at 0, and below that it goes on rising. */
  sunk: number
  /** How far it will go down in the end, or null if it never does. */
  drains: number | null
  left: { id: number; hour: number }[]
}

export const planOf = (v: Valley): PollutedPlan => layPolluted(v.seed, v.old!)
const HOUSE: Cell[] = [[0, 0], [1, 0], [0, 1], [1, 1]]
/** How many come back when the ash has blown away. */
const COME = 4
/** How many wait on their rafts when the water doesn't stop rising. */
const AFLOAT = 14
/** Days from the last geyser to the end: long enough to watch a lake go down, or a sea come up. */
export const SETTLES = { green: 15, water: 5 }

/** The age begins in a green valley, with the old furnace still smoking in it. */
export function newPolluted(from: Valley): Valley {
  const old = { ...from.site }
  const hour = DAY + (from.hour % DAY)
  const v = blank(from.seed, layPolluted(from.seed, old), hour)
  v.born = from.born
  v.old = old
  v.standing = [old]
  v.fallen = 0.08
  v.founded = hour
  v.polluted = { rain: null, nextRain: hour + 9 * DAY, roofs: [], smog: null, storm: null, wave: null, flows: [], gush: [], hole: null, wakes: [], jet: 0, washed: 0, sunk: 9, drains: null, left: [] }
  v.polluted.patches = newPatches(v)
  for (let n = 0; n < COME; n++) arrive(v)
  v.nextEvent = hour + Math.round((6 + noise(v.seed, 'early') * 1.4) * DAY)
  say(v, 'Four people come to the green valley', 'good', 'shelter')
  return v
}

// ---- The poison ----------------------------------------------------------------
/** How far the green around a clean geyser reaches at any time, in tiles, and how far gone it is, from 0 to 1. */
export function green(g: Gush, hour: number): { reach: number; wilt: number } {
  const age = hour - g.from
  const stays = Math.max(12, 34 + g.size * 6 - (g.rained ?? 0) * 3)
  if (age < 0 || age > stays + 70) return { reach: 0, wilt: 0 }
  return { reach: g.size * Math.min(1, age / 12) * (age < stays ? 1 : 1 - (age - stays) / 70), wilt: Math.max(0, Math.min(1, (age - stays * 0.5) / (stays * 0.5 + 45))) }
}
/** How many tiles ago the front of it went by, or if it's below 0, how many it still has to go. */
export const since = (v: Valley, hour: number, front: number) => (hour + (v.polluted!.eaten ?? 0) - v.founded! - front) / 22
/** Has the poison got to this point, in tiles? Over 0 it has, and the number is about how far inside the edge of it this is. */
export function poison(v: Valley, x: number, y: number, hour = v.hour, arrives = planOf(v).arrives(x, y)): number {
  const p = v.polluted!
  let far = Math.min(9, since(v, hour, arrives))
  if (far <= 0) return far
  const plan = planOf(v)
  if (!p.gush.length && !p.wakes.length && !p.washed && !p.patches?.some((o) => o.out && o.reach > 0)) return far
  const wave = (swell('lap', x, y, 0.8) - 0.5) * 1.1
  far = Math.min(far, -greened(v, x, y, wave))
  for (const g of p.gush) { const { reach } = green(g, hour); if (reach > 0) far = Math.min(far, span(x - g.x - 0.5, (y - g.y - 0.5) * 1.35) - reach + wave) }
  p.wakes.forEach((w, k) => { if (v.phase !== 'gold' || v.rings > w + 0.12) far = Math.min(far, (edge(plan.bubble, plan.bubble.lobes[plan.bubble.lobes.length - p.wakes.length + k], x, y) - 1.12) * 4 + wave) })
  if (p.washed) { const [l] = plan.bubble.lobes; far = Math.min(far, span(x - l.x, (y - l.y) * 1.5) - p.washed + wave * 2) }
  return far
}
const foul = (v: Valley, [x, y]: Cell) => poison(v, x + 0.5, y + 0.5) > 0
/** Can this field be planted? Only where all of it is green. */
export const fertile = (v: Valley, n: number) => !v.farms[n].cells.some((c) => foul(v, c))
/** Is this house where the bubble is? */
export const under = (v: Valley, h: { plot: number }) => h.plot >= planOf(v).outside && rim(planOf(v).bubble, v.plots[h.plot].x + 1, v.plots[h.plot].y + 1) < 1
/** Is the bubble closed? */
export const sealed = (v: Valley) => progress(v) >= 1
/** How thick the smog is outside, from 0 to 1. */
export function smoggy(v: Valley): number {
  const s = v.polluted?.smog
  if (!s || v.hour < s.from || v.hour >= s.to) return 0
  return v.hour < s.peak ? (v.hour - s.from) / (s.peak - s.from) : Math.min(1, (s.to - v.hour) / ((s.to - s.peak) * 0.35))
}
/** The same, for whoever has to breathe it. The finished bubble keeps it out. */
export const choking = (v: Valley) => (v.polluted && !sealed(v) ? smoggy(v) : 0)
/** When a wave gets to this point, from 0 to 1, or Infinity if it never does. It breaks on the bubble, parts, and runs on around both sides. */
export function tide(v: Valley, x: number, y: number): number {
  const { wakes, wave } = v.polluted!
  const { way } = wave!
  const { bubble, rooms } = planOf(v)
  const first = bubble.lobes.length - rooms.length
  // Only what's been built by now is in its way.
  const q = rim(bubble, x, y, bubble.lobes.filter((_, k) => k < first || (v.phase === 'gold' && v.rings > wakes[k - first] + 0.8)))
  if (q < 1.02) return Infinity
  const [l] = bubble.lobes
  const far = way > 0 ? x : W - x
  const shore = (way > 0 ? l.x - l.rx : W - l.x - l.rx) + 1.5 + (swell('tide', x, y, 3) - 0.5) * 3 - Math.max(0, 9 - y) * 0.8
  const sea = far < Math.max(2.5, shore) ? (far / Math.max(4, shore)) * 0.55 : Infinity
  const [u, w] = [x - l.x, (y - l.y) * 1.8]
  const turn = (1 + (way * u) / (span(u, w) || 1)) / 2
  const around = turn < 0.93 && q < 1.4 - turn * 0.38 ? 0.45 + turn * 0.55 : Infinity
  return Math.min(sea, around)
}
/** How far the wave has come, on the same scale. */
export function surge(v: Valley, hour: number): number {
  const w = v.polluted?.wave
  if (!w || hour < w.from) return 0
  const t = hour - w.from
  return t < 12 ? t / 12 : t < 18 ? 1 : Math.max(0, 1 - (t - 18) / 16)
}
export const raining = (v: Valley) => !!v.polluted?.rain && v.hour >= v.polluted.rain.from && v.hour < v.polluted.rain.to
/** Is anything going on out there that shouldn't be made worse? */
/** Hours a broken pane lets the poison in. */
const DRAFT = 30
export const foulPlay = (v: Valley) => { const p = v.polluted; return !!p && (!!p.smog || !!p.storm || !!p.wave || (!!p.hole && v.hour < p.hole.hour + DRAFT) || p.flows.some((f) => f.stop === null)) }

// ---- What the poisoned land does ---------------------------------------------------
/** Open ground outside, with nobody and nothing on it. */
function wild(v: Valley, far: number) {
  const plan = planOf(v)
  const shut = new Set([...v.houses.flatMap((h) => [...HOUSE.map(([a, b]) => at(v.plots[h.plot].x + a, v.plots[h.plot].y + b)), ]), ...(v.trails ?? []).flatMap((t) => t.cells.map((c) => at(...c))), ...v.roads.flat().map((c) => at(...c)), ...plan.river.map((c) => at(...c)), ...v.graves.slice(0, v.yard.length).map((c) => at(...c)), at(...plan.kiln), at(...plan.pit)])
  return ([x, y]: Cell) => x >= 1 && x < W - 1 && y > TOP && y < H - 1 && !shut.has(at(x, y)) && rim(plan.bubble, x + 0.5, y + 0.5) > far && !v.standing.some((o) => ring(o, x, y) <= 1) && !v.farms.some((f) => f.cells.some((c) => c[0] === x && c[1] === y))
}
const anywhere = (v: Valley, id: string, k: number): Cell => [Math.floor(roll(v, id, 'x', k) * W), TOP + Math.floor(roll(v, id, 'y', k) * (H - TOP))]
function find(v: Valley, id: string, ok: (c: Cell) => boolean): Cell | null { for (let k = 0; k < 160; k++) { const c = anywhere(v, id, k); if (ok(c)) return c } return null }

/** Clean water bursts out: a little on most days, more every few days, and once or twice in an age a great deal. */
export function gush(v: Valley, size: number): boolean {
  const ok = wild(v, 1.3)
  const c = find(v, 'gush', (o) => ok(o) && foul(v, o) && v.polluted!.gush.every((g) => span(g.x - o[0], g.y - o[1]) > (g.size + size) * 0.6))
  if (!c) return false
  v.polluted!.gush.push({ x: c[0], y: c[1], size, from: v.hour })
  if (size > 6) say(v, 'A great geyser washes the land!', 'good', 'gush')
  else if (size > 4.2) say(v, 'A clean geyser erupts', 'good', 'gush')
  return true
}
/** Everything that's going on out there stops at once. */
export function hush(p: Polluted) { p.rain = p.smog = p.storm = p.wave = p.hole = null }
/** A pane that's about to break. Any part of the bubble will do, once it has all grown together. */
function brittle(v: Valley): Pane {
  const { bubble, rooms } = planOf(v)
  const first = bubble.lobes.length - rooms.length
  const parts = [0, ...(v.phase === 'gold' ? v.polluted!.wakes.flatMap((w, k) => (v.rings > w + 2 ? [k + 1] : [])) : [])]
  const part = parts[Math.floor(roll(v, 'part') * parts.length)]
  const l = bubble.lobes[part ? first + part - 1 : 0]
  const side = roll(v, 'side') < 0.5 ? -1 : 1
  return { x: l.x + side * l.rx * (0.28 + roll(v, 'hx') * 0.3), y: l.y - l.h * (0.2 + roll(v, 'hy') * 0.25), low: l.y, part }
}
function shatter(v: Valley, pane: Pane) {
  v.polluted!.hole = { ...pane, hour: v.hour }
  say(v, 'A pane has broken', 'bad', 'hole')
  // Whoever lives under it breathes it in.
  const far = (h: House) => span(v.plots[h.plot].x - pane.x, v.plots[h.plot].y - pane.low)
  const near = sound(v).filter((h) => under(v, h) && h.sick === undefined).sort((a, b) => far(a) - far(b))
  if (near.length) near[0].sick = v.hour + 40
}
export const FOUL: Record<string, (v: Valley) => void> = {
  rain(v) {
    v.polluted!.rain = { from: v.hour, peak: v.hour + 2, to: v.hour + 7 + Math.floor(roll(v, 'wet') * 5), deadly: false }
    say(v, 'Acid rain', 'bad', 'rain')
  },
  smog(v) {
    // It's what the first winter is to other people.
    const deadly = living(v).length < 14 && !v.again && noise(v.seed, 'choke') < 0.33
    v.polluted!.smog = { from: v.hour, peak: v.hour + 22, to: v.hour + 22 + 44, deadly }
    say(v, 'Smog rolls in', 'bad', 'smog')
  },
  thunder(v) {
    const ok = wild(v, 1.15)
    const bolts: Bolt[] = []
    for (let k = 0; k < 4; k++) { const c = find(v, `bolt${k}`, ok); if (c) bolts.push({ i: at(...c), hour: v.hour + 5 + k * 3 }) }
    // Now and then it hits a house. Never one under glass.
    const homes = sound(v).filter((h) => h.burning === undefined && !(sealed(v) && under(v, h)))
    if (v.phase !== 'gold' && homes.length > 4 && bolts.length > 2 && roll(v, 'roof') < 0.45) { const h = homes[Math.floor(roll(v, 'which') * homes.length)]; bolts[2] = { ...bolts[2], plot: h.plot, i: at(v.plots[h.plot].x, v.plots[h.plot].y) } }
    if (v.phase === 'gold' && bolts.length > 2) { const pane = brittle(v); bolts[2] = { ...bolts[2], pane, i: at(Math.floor(pane.x), Math.floor(pane.low)) } }
    v.polluted!.storm = { from: v.hour, to: v.hour + 19, bolts }
    say(v, 'A thunderstorm', 'bad', 'dark')
  },
  wave(v) {
    v.polluted!.wave = { from: v.hour, to: v.hour + 34, way: roll(v, 'side') < 0.5 ? 1 : -1 }
    say(v, 'A wave of poison!', 'bad', 'wave')
  },
  lava(v) {
    const ok = wild(v, 1.25)
    const from = find(v, 'vent', (c) => ok(c) && c[1] < 10)
    const to = from && [[0, 20], [W - 1, 20], [Math.floor(roll(v, 'out') * W), H - 1], [0, 12], [W - 1, 12]].map((c) => route(v.seed + v.hour, from, c as Cell, (x, y) => !ok([Math.max(1, Math.min(W - 2, x)), Math.max(TOP + 1, Math.min(H - 2, y))]), new Set())).find((c) => c && c.length > 5)
    if (!to) { FOUL.thunder(v); return }
    pour(v.polluted!.flows, v.hour, 'burst', to.slice(0, 20), 2.5)
    say(v, 'Magma breaks through', 'bad', 'lava')
  },
  pane(v) {
    shatter(v, brittle(v))
  },
}

/** One hour out there. It goes on in golden times too, but then there's glass between it and everyone. */
export function weather(v: Valley) {
  const p = v.polluted!
  const age = v.hour - v.founded!
  const here = v.empty === null
  if (age === 62) once(v, 'spill', 'Poison leaks from the old furnace', 'bad', 'poison')
  tend(v)
  // Fields it reaches are lost.
  v.farms.forEach((f, n) => { if (f.opened !== null && !f.weeds && !fertile(v, n)) { f.weeds = true; if (here) once(v, 'spoiled', 'Poison gets into the fields', 'sad') } })
  if (age === 17 * DAY && here) say(v, 'A deer with two heads', 'bad', 'deer')
  if (!p.rain && v.hour >= p.nextRain && !v.cold && !p.storm && !p.wave && !p.smog) FOUL.rain(v)
  // The rain burns whatever green isn't under glass, and helps the poison along.
  const wet = raining(v)
  p.burnt = Math.max(0, Math.min(1, (p.burnt ?? 0) + (wet ? 0.2 : -0.04)))
  if (wet) { p.eaten = (p.eaten ?? 0) + 2.5; for (const g of p.gush) g.rained = (g.rained ?? 0) + 1 }
  if (p.burnt > 0.5 && !sealed(v)) once(v, 'burnt', 'The rain burns the grass brown', 'bad', 'burnt')
  if (age === 22 * DAY && here) say(v, 'They scrub the poison off', 'good', 'scrub')
  if (p.rain && v.hour >= p.rain.to) {
    p.nextRain = v.hour + 40 + Math.floor(roll(v, 'dry') * 34)
    p.rain = null
    // It eats a hole in somebody's roof.
    const homes = sound(v).filter((h) => h.burning === undefined && !(sealed(v) && under(v, h)))
    if (homes.length > 1 && roll(v, 'eats') < 0.3 && v.phase !== 'gold') {
      const h = homes[Math.floor(roll(v, 'roof') * homes.length)]
      p.roofs = [...p.roofs.filter((o) => v.hour - o.hour < 3 * DAY), { plot: h.plot, hour: v.hour }]
      say(v, 'The rain eats through a roof', 'bad', `roof:${h.plot}`)
    }
  }
  if (v.hour % DAY === 9 && age > 14 * DAY) {
    const luck = noise(v.seed, 'today', Math.floor(age / DAY))
    if (luck < 0.45) gush(v, 1.9 + luck * 1.6)
    else if (luck < 0.6) gush(v, 3.4 + (luck - 0.45) * 11)
    else if (luck > 0.984) gush(v, 7.2 + (luck - 0.984) * 90)
  }
  p.gush = p.gush.filter((g) => green(g, v.hour).reach > 0 || v.hour - g.from < 5)
  if (p.smog && v.hour >= p.smog.to) { if (here) say(v, 'The smog blows away', 'good'); p.smog = null }
  if (p.storm) {
    for (const o of p.storm.bolts) if (o.hour === v.hour) {
      once(v, `bolt${p.storm.from}`, 'Lightning strikes', 'bad', 'bolt')
      if (o.pane) shatter(v, o.pane)
      const h: House | undefined = o.plot === undefined ? undefined : v.houses.find((q) => q.plot === o.plot && q.burning === undefined)
      if (h && here) { kindle(v, h); say(v, 'A house is on fire!', 'bad') }
    }
    if (v.hour >= p.storm.to) p.storm = null
  }
  if (p.wave) {
    // It may take a house that isn't under the glass.
    if (v.hour === p.wave.from + 14 && v.phase !== 'gold') {
      const { way } = p.wave
      const out = sound(v).filter((h) => h.plot && !under(v, h) && h.burning === undefined).sort((a, b) => way * (v.plots[a.plot].x - v.plots[b.plot].x))
      const h = out[0]
      if (h && v.houses.length > 6 && roll(v, 'takes') < 0.6) { h.burning = v.hour; v.washed = [...v.washed.filter((o) => v.hour - o.hour < 3 * DAY), { plot: h.plot, hour: v.hour }]; say(v, 'The wave takes a house', 'sad') }
    }
    if (v.hour >= p.wave.to) { if (here) say(v, 'The wave drains away', 'good'); p.wave = null }
  }
  for (const f of p.flows) if (f.stop === null && v.hour >= f.from + f.cells.length * f.pace + 30) { f.stop = v.hour; if (here) say(v, 'The magma turns to stone', 'good') }
  p.flows = p.flows.filter((f) => !spent(v, f))
  if (p.hole && here && v.hour === p.hole.hour + DRAFT) say(v, 'They seal it with new glass', 'good', `mended:${p.hole.hour}`)
}

// ---- The golden age --------------------------------------------------------------------
/** When all of its bubbles have joined, in thirds of the golden age's days. */
export const JOINED = 8.8
/** Everyone moves in under the glass, and it's decided when each geyser is opened. */
export function moveIn(v: Valley) {
  const p = v.polluted!
  hush(p)
  p.nextRain = v.hour + 30
  for (const f of p.flows) f.stop ??= v.hour
  const inside = v.houses.filter((h) => under(v, h))
  if (inside.length) {
    for (const h of v.houses) if (!inside.includes(h)) h.worn = 1
    living(v).forEach((o, k) => { if (!inside.some((h) => h.plot === o.home)) o.home = inside[k % inside.length].plot })
  }
  const { rooms } = planOf(v)
  p.wakes = rooms.map((_, k) => 0.35 + k * Math.min(2.4, (JOINED - 1.9) / Math.max(1, rooms.length)))
}
/** One hour of it. */
export function flourish(v: Valley, part: number) {
  const p = v.polluted!
  v.rings = part
  weather(v)
  if (part > 0.12) once(v, 'inside', 'Clean air at last', 'gold', 'inside')
  const [first, second] = p.wakes
  if (part > first) once(v, 'wake', 'They open a geyser', 'gold', 'open:0')
  if (part > first + 0.4) once(v, 'around', 'They build a bubble around it', 'gold', 'wall:0')
  if (part > first + 1) once(v, 'join', 'Two bubbles become one', 'gold', 'joined:0')
  if (part > (second ?? 2.6)) once(v, 'again', second === undefined ? 'A stream runs to the new spring' : 'Another geyser opens', 'gold', second === undefined ? 'joined:0' : 'open:1')
  if (part > JOINED) once(v, 'golden', 'Paradise under glass', 'gold', 'joined:all')
  if (part > JOINED + 0.6) once(v, 'lamps', 'Lanterns in the garden', 'gold', 'lamps')
  if (part > 13.3) once(v, 'rumble', 'The ground trembles', 'bad')
  // The house nobody lives in any more goes on falling apart.
  for (const h of v.houses) if (h.worn === 1 && part > 3 + noise(v.seed, 'rots', h.plot) * 5) h.worn = 2
}

// ---- The last geyser, and what comes of it --------------------------------------------------
/** It's decided as the glass breaks whether the water will drain away, and how far. */
export function burst(v: Valley) {
  const p = v.polluted!
  hush(p)
  p.gush = []
  for (const f of p.flows) f.stop ??= v.hour
  p.drains = noise(v.seed, 'drowns') < 1 / 3 ? null : 1.3 + noise(v.seed, 'drains') * 3.2
}
/** One hour of the geyser, `f` of the way through. */
export function erupt(v: Valley, f: number) {
  const p = v.polluted!
  p.jet = f < 0.1 ? 0 : f < 0.72 ? 1 : 1 - ((f - 0.72) / 0.28) * 0.7
  p.washed = Math.max(0, (f - 0.14) / 0.6) * 36
  p.burnt = 0
  p.sunk = f < 0.4 ? 9 : 5.5 * (1 - (f - 0.4) / 0.6)
  if (f > 0.1) once(v, 'burst', 'A giant geyser breaks the glass!', 'water', 'burst')
  if (f > 0.42) once(v, 'washes', 'It washes the poison away', 'good')
  if (f > 0.7) once(v, 'greener', 'The land is green again', 'good', 'washed')
}
/** The lake goes down as far as it's going to, or it doesn't. */
export function settle(v: Valley, days: number) {
  const p = v.polluted!
  p.jet = Math.max(p.drains === null ? 0.3 : 0, 0.3 - days * 0.05)
  p.washed = 99
  if (p.drains === null) {
    // Slowly at first, so there's time to get away.
    const q = Math.max(0, days - 0.8) / 3.6
    p.sunk = -q * q * 17
    if (days > 0.4) once(v, 'rises', 'The water keeps rising', 'water')
    if (days > 1) once(v, 'rafts', 'They lash rafts together', 'good', 'raft')
    if (days > 0.8) once(v, 'leave', 'Many leave for the hills', 'sad', 'leave')
    setOut(v, p, days, AFLOAT)
    return
  }
  const q = Math.max(0, Math.min(1, (days - 0.8) / 9))
  p.sunk = p.drains * q * q * (3 - 2 * q)
  if (days > 2) once(v, 'sinks', 'The lake is sinking', 'water')
  if (days > 6 && v.farms.length > planOf(v).fields.length) once(v, 'rich', 'Rich ground where the lake was', 'good', 'rich')
  if (days > SETTLES.green - 3.9) { once(v, 'leave', 'They set out for new valleys', 'good', 'leave'); setOut(v, p, days - SETTLES.green + 4, 0) }
}
/** Is this tile under the lake? */
export const pooled = (v: Valley, x: number, y: number) => { const p = v.polluted; return !!p && p.sunk < 8 && planOf(v).lake(x + 0.5, y + 0.5) + p.sunk < 0 }
/** Three tiles side by side where the lake was, for somebody to plant. */
export function newBed(v: Valley): Cell[] | null {
  const plan = planOf(v)
  const taken = new Set([...v.farms.flatMap((f) => f.cells), ...v.houses.flatMap((h) => { const { x, y } = v.plots[h.plot]; return [...HOUSE, [0, 2], [1, 2]].map(([a, b]): Cell => [x + a, y + b]) }), ...plan.gate, plan.pot, ...HOUSE.map(([a, b]): Cell => [plan.store.x + a, plan.store.y + b])].map((c) => at(...c)))
  const good = ([x, y]: Cell) => x >= 0 && x < W && y > TOP && y < H - 1 && !taken.has(at(x, y)) && plan.lake(x + 0.5, y + 0.5) < -0.3 && plan.lake(x + 0.5, y + 0.5) + v.polluted!.sunk > 0.5 && Math.abs(rim(plan.bubble, x + 0.5, y + 0.5) - 1) > 0.12
  for (let k = 0; k < 120; k++) { const [x, y] = anywhere(v, 'bed', k); const cells: Cell[] = [[x, y], [x + 1, y], [x + 2, y]]; if (cells.every(good)) return cells }
  return null
}
