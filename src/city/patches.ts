import { noise, span } from '../core/rng'
import type { Cell } from '../wonders/land'
import { choking, planOf, raining, since, under } from './polluted'
import { DAY, die, famished, isSick, living, once, progress, roll, say, sound, years, type Person, type Valley } from './sim'

/** Somewhere out in the poison where people can live as long as they keep the grass alive. The plan says where. */
export interface Patch {
  /** How well the grass is doing, from 0 to 1. */
  life: number
  /** How far it reaches now, in tiles. */
  reach: number
  /** When they last planted it, and when it was last lost. */
  planted: number | null
  lost: number | null
  /** Has the poison got this far yet? Until then it looks after itself. */
  out: boolean
}
/** Someone who went too far and won't get back. */
export interface Stray { id: number; from: number }

/** Hours until seedlings start to spread, and until a stray falls and then dies. */
export const ROOTS = 56
export const FALLS = 10
const DIES = 17
/** How many people it takes to look after one. */
const HANDS = 6
/** Days before they try again where one was lost. */
const FALLOW = 6

export const newPatches = (v: Valley): Patch[] => planOf(v).sites.map((s) => ({ life: 1, reach: s.size, planted: null, lost: null, out: false }))
/** Is this one being looked after? */
export const kept = (p: Patch) => p.out && p.life > 0
/** How far into a patch a point is, in tiles, or below 0 if it's outside all of them. */
export function greened(v: Valley, x: number, y: number, wave = 0): number {
  let best = -9
  const { sites } = planOf(v)
  v.polluted!.patches?.forEach((p, k) => { if (p.out && p.reach > 0) best = Math.max(best, p.reach - span(x - sites[k].x, (y - sites[k].y) * 1.35) - wave) })
  return best
}
/** Four tiles in the middle, where it's planted. */
export const seedbed = (v: Valley, k: number): Cell[] => planOf(v).sites[k].bed

const able = (v: Valley) => living(v).filter((o) => { const y = years(v, o); return y !== 'baby' && y !== 'child' && !isSick(v, o) }).length
function send(v: Valley, from: Person[]) {
  const p = v.polluted!
  const grown = from.filter((o) => years(v, o) === 'grown')
  if (!p.stray && grown.length) p.stray = { id: grown[Math.floor(roll(v, 'stray') * grown.length)].id, from: v.hour }
}
/** One hour of keeping the grass alive. */
export function tend(v: Valley) {
  const p = v.polluted!
  const plan = planOf(v)
  const all = (p.patches ??= newPatches(v))
  const early = v.phase === 'grow' || v.phase === 'build'
  const held = all.filter(kept).length
  const hands = able(v)
  // Hungry people haven't the strength, and once everyone's under glass nobody comes any more.
  const care = !early || v.empty !== null ? 0 : Math.min(1, hands / Math.max(1, HANDS * held)) * (famished(v) ? 0.3 : 1)
  all.forEach((o, k) => {
    const s = plan.sites[k]
    const homes = v.houses.filter((h) => s.plots.includes(h.plot))
    if (!o.out) {
      if (since(v, v.hour, plan.front(s.x, s.y)) < -s.size / 2) return
      o.out = true
      if (!homes.some((h) => !h.worn)) { o.life = o.reach = 0; o.lost = v.hour - (FALLOW - 1) * DAY; return }
      once(v, 'patch', 'They keep the grass around their homes alive', 'good', `water:${k}`)
    }
    if (o.life > 0) {
      const young = o.planted !== null && v.hour < o.planted + ROOTS
      const luck = 0.75 + noise(v.seed, 'soil', k, Math.floor(v.hour / (5 * DAY))) * 0.5
      if (!young) o.life = Math.min(1, o.life + care * 0.02 * luck - 0.011 - (raining(v) ? 0.034 : 0) - choking(v) * 0.013 - (p.wave ? 0.006 : 0))
      if (o.life <= 0) {
        o.life = 0
        o.lost = v.hour
        o.planted = null
        if (early && v.empty === null) say(v, homes.length ? 'A green patch is lost' : 'The seedlings die', 'sad', `lost:${k}`)
        // Whoever lived there moves in with the others.
        const safe = sound(v).filter((h) => !homes.includes(h))
        const people = living(v).filter((q) => homes.some((h) => h.plot === q.home))
        if (safe.length) { for (const h of homes) h.worn = 1; people.forEach((q, n) => { q.home = safe[n % safe.length].plot }) }
        if (early && living(v).length > 9 && roll(v, 'left') < 0.6) send(v, people)
      } else if (o.planted !== null && o.life > 0.6) { o.planted = null; say(v, 'The new grass has taken root', 'good', `rooted:${k}`) }
    } else if (early && v.empty === null && held < all.length && all.every((q) => q.planted === null) && v.hour > (o.lost ?? 0) + FALLOW * DAY && hands >= (HANDS - 1) * (held + 1) && progress(v) < 0.75 && !raining(v) && choking(v) < 0.1 && !p.wave && v.hour % DAY === 8) {
      o.planted = v.hour
      o.life = 0.3
      say(v, 'They plant a patch of grass', 'good', `plant:${k}`)
    }
    const goal = o.life <= 0 || (o.planted !== null && v.hour < o.planted + ROOTS) ? 0 : s.size * Math.min(1, 0.25 + o.life * 1.2)
    o.reach += Math.max(-0.11, Math.min(0.07, goal - o.reach))
  })
  // Now and then somebody goes too far.
  if (early && v.hour % DAY === 9 && v.hour - v.founded! > 16 * DAY && living(v).length > 12 && !p.smog && roll(v, 'far') < 0.03) send(v, living(v))
  if (p.stray) {
    const { id, from } = p.stray
    const who = living(v).find((q) => q.id === id)
    if (!who || !early) p.stray = null
    else if (v.hour === from + FALLS) say(v, 'Someone falls in the poison', 'sad', 'fallen')
    else if (v.hour >= from + DIES) { p.stray = null; die(v, who) }
  }
}
/** Can anyone live in this house: is it under the bubble, or on grass that's still green? */
export function livable(v: Valley, plot: number): boolean {
  const k = planOf(v).sites.findIndex((s) => s.plots.includes(plot))
  const o = v.polluted!.patches?.[k]
  return under(v, { plot }) || (k >= 0 && (!o || !o.out || (o.life > 0.5 && o.reach > planOf(v).sites[k].size * 0.8)))
}
