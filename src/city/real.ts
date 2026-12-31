export { fits } from './plans'
import { ageOf, follow, newValley, over, step, type Valley } from './sim'

/** Sixteen days go by in the valley for each one here, so every real day is two years: a valley hour is just under four minutes. */
export const HOUR_MS = 3_600_000 / 16
/** How much longer people take over a piece of work on the wall than in a copy: a good part of a valley hour. */
export const SLOW = (HOUR_MS / 1000) * 0.9
const KEY = 'little-wall-world'
/** What it was called before. A valley saved under that name still loads. */
const OLD = 'living-valley-city'
const FORMAT = 1
const DAY_MS = 86_400_000

/** The valley on the wall. It keeps time with the real clock, even while nobody has it open. */
export interface Real {
  valley: Valley
  /** When this valley's first hour was, on the real clock. */
  zero: number
}

/** A new valley starts at once, with two people walking in. */
export function begin(seed: number, now: number): Real {
  const valley = newValley(seed)
  return { valley, zero: now - valley.hour * HOUR_MS }
}
/** The time of day in the valley, with fractions. */
export const clock = (r: Real, now: number) => Math.max(r.valley.hour, Math.min(r.valley.hour + 1, (now - r.zero) / HOUR_MS))

export const toText = (r: Real) => JSON.stringify({ format: FORMAT, zero: r.zero, valley: r.valley })
export function fromText(text: string): Real {
  const o = JSON.parse(text)
  if (o?.format !== FORMAT || typeof o.zero !== 'number' || !Array.isArray(o.valley?.people) || typeof o.valley.hour !== 'number') throw new Error('This is not a valley')
  const valley = o.valley as Valley
  // Before anyone had come to the valley there used to be two days of dust. Nothing is lost by starting again.
  if (!valley.people.length && valley.empty === null && ageOf(valley) === 'land') throw new Error('Nobody lives here yet')
  // Old news has all been told.
  valley.news = valley.news.slice(-40)
  return { valley, zero: o.zero }
}

/** A clock that was wrong and has been put right shouldn't freeze the valley, or run it through a hundred ages. */
export function steady(r: Real, now: number) {
  const ahead = r.zero + r.valley.hour * HOUR_MS - now
  if (ahead > DAY_MS || ahead < -400 * DAY_MS) r.zero = now - r.valley.hour * HOUR_MS
}

/** Runs the valley up to the present, until `spent` says there's no more time for now. True once it's there. */
export function catchUp(r: Real, now: number, spent: () => boolean): boolean {
  while (r.zero + (r.valley.hour + 1) * HOUR_MS <= now) {
    step(r.valley)
    if (over(r.valley)) { const next = follow(r.valley); r.zero += (r.valley.hour - next.hour) * HOUR_MS; r.valley = next }
    if (spent()) return false
  }
  return true
}

/** Only used where there's no shared world: on the dev server, and in a copy saved as a file. */
export function load(now: number): Real {
  for (const key of [KEY, `${KEY}-backup`, OLD, `${OLD}-backup`]) {
    try {
      const text = localStorage.getItem(key)
      if (!text) continue
      const r = fromText(text)
      steady(r, now)
      return r
    } catch (e) { console.warn('Could not read', key, e) }
  }
  return begin(Math.floor(Math.random() * 9000) + 1, now)
}
let kept = 0
export function save(r: Real) {
  const text = toText(r)
  store(KEY, text)
  // An older copy, in case this one is ever cut short.
  if (Date.now() - kept > DAY_MS / 4) { store(`${KEY}-backup`, text); kept = Date.now() }
}
function store(key: string, text: string) {
  try { localStorage.setItem(key, text) } catch { /* storage is full or not allowed: the valley still runs */ }
}

// ---- One world for everyone ---------------------------------------------------
/**
 * What the site publishes beside the page: the world as it stood when the site
 * was last published. Every browser carries on from there by the same rules, so
 * they all show the same world, and no server is needed.
 */
export interface World {
  /** Changes whenever a new snapshot is published. */
  id: string
  /** Which version of the page it belongs to. An older page would play by older rules. */
  build: string
  text: string
}
const SHARED = `${KEY}-shared`

export function readWorld(text: string): World {
  const o = JSON.parse(text)
  if (typeof o?.id !== 'string' || typeof o.build !== 'string') throw new Error('This is not a world')
  fromText(text)
  return { id: o.id, build: o.build, text }
}
/** The world as it is now. What this version of the page had already worked out from the same snapshot saves it doing so again. */
export function join(w: World, now: number, build: string): Real {
  try {
    const o = JSON.parse(localStorage.getItem(SHARED) ?? 'null')
    if (o?.id === w.id && o.build === build) { const r = fromText(o.text); if (!early(r, now)) return r }
  } catch { /* nothing kept, or nothing usable */ }
  return fromText(w.text)
}
/** Has this gone further than the present? Then the clock was wrong at some point, and it has to start from the snapshot again. */
export const early = (r: Real, now: number) => r.zero + r.valley.hour * HOUR_MS > now + 2 * HOUR_MS
export const keep = (w: World, r: Real, build: string) => store(SHARED, JSON.stringify({ id: w.id, build, text: toText(r) }))
/** The last world seen here, for when the site can't be reached. */
export function remembered(): World | null {
  try { const o = JSON.parse(localStorage.getItem(SHARED) ?? 'null'); return o && fromText(o.text) ? o : null } catch { return null }
}
