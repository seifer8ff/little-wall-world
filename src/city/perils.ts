import { noise, span } from '../core/rng'
import { H, TOP, W, at, type Cell } from '../wonders/land'
import { tear } from './golden'
import { gardens, lay, planOf } from './sea'
import { struck, tip } from './sea-plan'
import { DAY, LONG, die, living, once, roll, say, sound, type House, type Valley } from './sim'

/** What only happens at sea. Each is over in a few days, and only one of them happens at a time. */
export interface Perils {
  /** Boats lost in it either find their way home when it lifts, or never do. */
  fog?: { from: number; peak: number; to: number; lost: { id: number; back: boolean }[] } | null
  /** The sea turns red from one place outward, and everything in it dies. */
  tide?: { from: number; to: number; x: number; y: number } | null
  /** It comes in over one edge, goes right through the town, and leaves by the other. */
  spout?: { from: number; to: number; way: number; x: number; y: number; y0: number; y1: number; homes: number } | null
  /** The sea draws back, and at `hit` a wave comes in from one side. */
  wave?: { from: number; hit: number; to: number; way: number; homes: number; /** Who it takes, and out of which house. */ swept: { id: number; plot: number }[] } | null
  /** Garden tiles torn up or drowned, and when. */
  spoiled?: [number, number][]
}
const SPOUT = 44
const CROSS = 22
const DRAW = 16
const NUMBERS = ['Nobody', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve']

export const adrift = (v: Valley) => { const p = v.sea; return !!p && !!(p.fog || p.tide || p.spout || p.wave) }
/** Too wild to be out on the water, or to build. */
export const rough = (v: Valley) => !!v.sea && (!!v.sea.wave || !!v.sea.spout)
/** How thick the fog is, from 0 to 1. */
export function mist(v: Valley, hour = v.hour): number {
  const f = v.sea?.fog
  if (!f || hour < f.from || hour >= f.to) return 0
  return hour < f.peak ? (hour - f.from) / (f.peak - f.from) : Math.min(1, (f.to - hour) / 12)
}
/** How red the water is here, from 0 to 1. */
export function stain(v: Valley, i: number): number {
  const s = v.sea?.tide
  if (!s) return 0
  const far = span((i % W) - s.x, (Math.floor(i / W) - s.y) * 1.3) + noise(s.from, 'tongue', (i % W) >> 1, Math.floor(i / W) >> 1) * 6
  const grown = (v.hour - s.from) * 0.75 - far
  // It clears the way it came.
  const cleared = v.hour > s.to ? (v.hour - s.to) * 1.1 - far : -1
  return Math.max(0, Math.min(1, grown / 7)) * (1 - Math.max(0, Math.min(1, cleared / 7)))
}
/** Where the waterspout stands, in tiles. */
export function spoutAt(v: Valley, hour: number): Cell | null {
  const s = v.sea?.spout
  if (!s || hour < s.from || hour > s.to) return null
  const t = (hour - s.from) / (s.to - s.from)
  const edge = s.way > 0 ? -1.5 : W + 1.5
  const out = s.way > 0 ? W + 1.5 : -1.5
  const sway = (id: string) => { const k = Math.floor(t * 9); const f = t * 9 - k; const e = f * f * (3 - 2 * f); return (noise(s.from, id, k) * (1 - e) + noise(s.from, id, k + 1) * e - 0.5) * 2 }
  const [q, a, b, c, d] = t < 0.5 ? [t * 2, edge, s.x, s.y0, s.y] : [t * 2 - 1, s.x, out, s.y, s.y1]
  const e = q * q * (3 - 2 * q)
  // Straight at the town, but never in a straight line.
  const free = Math.min(1, Math.abs(t - 0.5) * 6)
  return [a + (b - a) * q + sway('sx') * 1.6 * free, Math.max(TOP + 1, Math.min(H - 1, c + (d - c) * e + sway('sy') * 2.6 * free))]
}
/** How far across the great wave has come, in tiles, or null if it isn't there. */
export function front(v: Valley, hour: number): number | null {
  const s = v.sea?.wave
  if (!s || hour < s.hit || hour > s.hit + CROSS) return null
  const t = ((hour - s.hit) / CROSS) * (W + 5) - 2.5
  return s.way > 0 ? t : W - t
}
/** Has the wave gone over this column? */
const passed = (v: Valley, x: number, hour: number) => { const s = v.sea!.wave!; if (hour < s.hit) return false; const f = front(v, hour); return f === null || (s.way > 0 ? x < f : x > f) }
/** How far the sea has drawn back here, before the wave. */
export function drawn(v: Valley, i: number): number {
  const s = v.sea?.wave
  if (!s || v.hour < s.from || passed(v, i % W, v.hour)) return 0
  return 0.56 * Math.min(1, (v.hour - s.from) / 11)
}
/** Time to run: the wave is nearly here, or still going over. */
export const alarmed = (v: Valley) => { const s = v.sea?.wave; return !!s && v.hour >= s.hit - 6 && v.hour < s.hit + CROSS + 2 }
export const spoilt = (v: Valley, i: number, sown: number) => !!v.sea?.spoiled?.some((s) => s[0] === i && s[1] >= sown)

export const PERIL: Record<string, (v: Valley) => void> = {
  fog(v) {
    v.sea!.fog = { from: v.hour, peak: v.hour + 14, to: v.hour + 56, lost: [] }
    say(v, 'Fog rolls in', 'sad', 'fogged')
  },
  tide(v) {
    const left = noise(v.seed, v.hour, 'shore') < 0.5
    v.sea!.tide = { from: v.hour, to: v.hour + 5.6 * DAY, x: left ? 0 : W - 1, y: 6 + noise(v.seed, v.hour, 'where') * 13 }
    // With the fish dead and the water foul, the gardens go too.
    v.blight = { from: v.hour + 14, peak: v.hour + 44, to: v.hour + 6.2 * DAY, deadly: false }
    say(v, 'The sea turns red', 'bad', 'red')
  },
  spout(v) {
    const homes = sound(v).filter((h) => h.burning === undefined)
    const h = homes[Math.floor(roll(v, 'aim') * homes.length)]
    const p = h ? v.plots[h.plot] : planOf(v).store
    v.sea!.spout = { from: v.hour, to: v.hour + SPOUT, way: roll(v, 'way') < 0.5 ? 1 : -1, x: p.x + 1, y: p.y + 1.6, y0: 6 + roll(v, 'in') * 13, y1: 6 + roll(v, 'out') * 13, homes: 0 }
    v.sea!.torn = []
    say(v, 'A waterspout!', 'bad', 'spout')
  },
  wave(v) {
    v.sea!.wave = { from: v.hour, hit: v.hour + DRAW, to: v.hour + DRAW + CROSS + 4, way: roll(v, 'way') < 0.5 ? 1 : -1, homes: 0, swept: [] }
    v.sea!.torn = []
    say(v, 'The sea draws back', 'water', 'drawn')
  },
}

/** Takes planks and gardens away. The store and the fire are lashed down too well. */
function rip(v: Valley, hit: (x: number, y: number) => boolean) {
  const { store, pot } = planOf(v)
  const kept = new Set([at(...pot), ...[[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => at(store.x + a, store.y + b))])
  const off = v.sea!.planks.map((p) => p[0]).filter((i) => !kept.has(i) && hit(i % W, Math.floor(i / W)))
  if (off.length) {
    const gone = new Set(off)
    v.sea!.torn = [...new Set([...v.sea!.torn, ...off])]
    v.sea!.planks = v.sea!.planks.filter(([i]) => !gone.has(i))
  }
  const lost = v.farms.flatMap((f) => (f.opened === null ? [] : f.cells)).filter((c) => hit(...c)).map((c) => at(...c)).filter((i) => !v.sea!.spoiled?.some((s) => s[0] === i && v.hour - s[1] < 30))
  if (lost.length) { v.sea!.spoiled = [...(v.sea!.spoiled ?? []), ...lost.map((i): [number, number] => [i, v.hour])]; v.food = Math.max(Math.min(v.food, 1.8), v.food - lost.length * 0.04) }
}
/** Tears pieces out of the floating gardens, but never from under a house that's still there, nor most of any of them. */
export function shred(v: Valley, text: string, hit: (x: number, y: number) => boolean, only?: Set<number>) {
  const kept = new Set(v.houses.filter((h) => h.burning === undefined).flatMap((h) => { const p = v.plots[h.plot]; return [0, 1, 2].flatMap((b) => [0, 1].map((a) => at(p.x + a, p.y + b))) }))
  const ripe = new Set(gardens(v))
  const old = new Set(v.broken?.map(([i]) => i))
  for (const o of planOf(v).isles) {
    const mine = o.cells.map((c) => at(...c)).filter((i) => ripe.has(i) && (!only || only.has(i)))
    const most = Math.floor(o.cells.length * 0.4) - mine.filter((i) => old.has(i)).length
    const lost = mine.filter((i) => !kept.has(i) && !old.has(i) && hit(i % W, Math.floor(i / W))).slice(0, Math.max(0, most))
    if (tear(v, lost) && !v.told.includes(`mend${v.since}:${v.seen.length}`)) { once(v, `torn${v.since}:${v.seen.length}`, text, 'bad'); once(v, `mend${v.since}:${v.seen.length}`, 'They weave it whole again', 'good', `relaid:${v.hour}`) }
  }
}
function carryOff(v: Valley, h: House, blown: boolean) {
  h.burning = v.hour
  v.washed = [...v.washed.filter((o) => v.hour - o.hour < 3 * DAY), { plot: h.plot, hour: v.hour, blown }]
}
/** Whatever was torn up is to be laid again. */
function mend(v: Valley, from: number) {
  const { torn } = v.sea!
  if (!torn.length) return
  lay(v, torn.filter((i) => v.fell === null ? !tip(v.old!, i % W, Math.floor(i / W)) || planOf(v).decks[0].some((c) => at(...c) === i) : !struck(v.old!, i % W, Math.floor(i / W))).map((i): Cell => [i % W, Math.floor(i / W)]))
  if (living(v).length) once(v, `mend${from}`, 'They mend the walkways', 'good', 'mended')
}
/** All of it stops at once, for the golden age and for the buttons. */
export function calm(v: Valley) {
  const s = v.sea
  if (!s) return
  if (s.spout || s.wave) mend(v, v.hour)
  s.fog = s.tide = s.spout = s.wave = null
  s.gale = null
}

/** One hour of whatever is going on out there. */
export function perils(v: Valley) {
  const s = v.sea!
  const people = living(v)
  s.spoiled = s.spoiled?.filter(([, hour]) => v.hour - hour < 9 * DAY)
  if (s.fog) {
    const f = s.fog
    if (v.hour === f.peak && people.length > 4) {
      const grown = people.filter((p) => v.hour - p.born > 9 * LONG * DAY).sort((a, b) => roll(v, 'lost', a.id) - roll(v, 'lost', b.id))
      f.lost = grown.slice(0, people.length < 12 ? 1 : 2 + Math.floor(roll(v, 'many') * 2)).map((p, k) => ({ id: p.id, back: k > 0 || people.length < 12 || roll(v, 'back') > 0.4 }))
      say(v, f.lost.length > 1 ? 'Boats are lost in the fog' : 'A boat is lost in the fog', 'bad', 'lost')
      once(v, `beacon${f.from}`, 'They light beacons for them', 'good', 'beacon')
    }
    if (v.hour === f.to - 10) for (const o of f.lost) if (!o.back) { const p = people.find((q) => q.id === o.id); if (p) die(v, p) }
    if (v.hour === f.to) say(v, 'The fog lifts', 'good')
    if (v.hour === f.to + 6) {
      const home = f.lost.filter((o) => o.back).length
      if (home) say(v, home > 1 ? 'The lost boats come home' : 'The lost boat comes home', 'good', 'found')
      if (f.lost.some((o) => !o.back) && living(v).length) say(v, 'One boat never comes home', 'sad', 'strayed')
    }
    if (v.hour > f.to + 30) s.fog = null
  }
  if (s.tide) {
    if (v.hour === s.tide.from + 30 && people.length) say(v, 'Dead fish float up', 'sad', 'belly')
    if (v.hour === s.tide.to + 12 && people.length) say(v, 'The sea runs clear again', 'good')
    if (v.hour > s.tide.to + 2.4 * DAY) s.tide = null
  }
  if (s.spout) {
    // Checked twice an hour, so nothing in its way is skipped.
    for (const half of [0.5, 0]) {
      const c = spoutAt(v, v.hour - half)
      if (!c) continue
      const near = (x: number, y: number, r: number) => { const [a, b] = [x + 0.5 - c[0], y + 0.5 - c[1]]; return a * a + b * b < r * r }
      rip(v, (x, y) => near(x, y, 1.45))
      for (const h of sound(v)) { const p = v.plots[h.plot]; if (h.burning === undefined && near(p.x + 0.5, p.y + 0.5, 1.7) && s.spout.homes < Math.min(3, Math.floor(sound(v).length / 3))) { s.spout.homes++; carryOff(v, h, true) } }
      shred(v, 'It tears a garden apart', (x, y) => near(x, y, 1.9))
    }
    if (s.torn.length > 1) once(v, `rip${s.spout.from}`, 'It tears the walkways apart', 'bad', 'ripped')
    if (v.hour >= s.spout.to) { if (people.length) say(v, 'The waterspout moves on', 'good'); mend(v, s.spout.from); s.spout = null }
  }
  if (s.wave) {
    const w = s.wave
    if (v.hour === w.hit) say(v, 'A great wave is coming!', 'bad', 'crest')
    const [a, b] = [front(v, v.hour - 1), front(v, v.hour)]
    if (b !== null || a !== null) {
      const lo = Math.min(a ?? (w.way > 0 ? -5 : W + 5), b ?? (w.way > 0 ? W + 5 : -5))
      const hi = Math.max(a ?? (w.way > 0 ? -5 : W + 5), b ?? (w.way > 0 ? W + 5 : -5))
      const over = (x: number) => x + 0.5 >= lo && x + 0.5 < hi
      // It breaks things in stretches, not one plank here and there.
      rip(v, (x, y) => over(x) && noise(w.from, 'smash', x >> 1, y >> 1) * 0.7 + noise(w.from, 'splinter', x, y) * 0.3 < 0.46)
      for (const h of sound(v)) {
        const p = v.plots[h.plot]
        if (h.burning !== undefined || !over(p.x + 0.5) || w.homes >= Math.floor(sound(v).length * 0.32) || roll(v, 'smash', h.plot) > 0.42) continue
        w.homes++
        const home = people.filter((o) => o.home === h.plot)
        carryOff(v, h, false)
        for (const o of home) if (w.swept.length < Math.max(1, Math.floor(people.length * 0.06)) && roll(v, 'swept', o.id) < 0.3) { w.swept.push({ id: o.id, plot: h.plot }); die(v, o) }
      }
      shred(v, 'The wave tears the gardens apart', (x, y) => over(x) && noise(w.from, 'smash', x >> 1, y >> 1) < 0.5)
    }
    if (v.hour === w.hit + CROSS + 2 && w.swept.length && living(v).length) say(v, `${NUMBERS[w.swept.length] ?? 'Many'} ${w.swept.length === 1 ? 'is' : 'are'} swept away`, 'sad', 'swept')
    if (v.hour >= w.to) { if (living(v).length) say(v, 'The sea settles', 'good'); mend(v, w.from); s.wave = null }
  }
}
