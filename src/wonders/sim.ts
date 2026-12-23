import { hash, noise } from '../core/rng'
import { W, findSite, heights, settle, type Cell, type Plot, type Wonder } from './land'

/**
 * One age of the world: one city of three peoples builds a wonder,
 * finishes it, and ends its world. Runs an hour at a time and knows nothing about drawing. The people
 * seen walking about are only for show, and live in view.ts.
 */
export const DAY = 24
/** Stones in the finished pyramid. */
export const STONES = 1000

export type Phase = 'camp' | 'settle' | 'build' | 'gold' | 'flood' | 'crumble' | 'after'
export const PHASES: Phase[] = ['camp', 'settle', 'build', 'gold', 'flood', 'crumble', 'after']
/** As many people as a quarter can hold. */
const CROWD = 28
/** Days each part lasts. Building takes as long as it takes. */
const LASTS: Partial<Record<Phase, number>> = { camp: 2, settle: 4, gold: 3, flood: 4, crumble: 1.5, after: 3 }

export type Kind = 'good' | 'bad' | 'sad' | 'water' | 'gold'
export interface News { hour: number; text: string; kind: Kind }
export interface House { plot: number; since: number; burning?: number }
export interface Town {
  name: string
  color: 'R' | 'b' | 'G'
  /** Row of the character sheet its people come from. */
  look: number
  road: Cell[]
  plots: Plot[]
  fields: Cell[]
  houses: House[]
  /** How many of its field tiles are in use, and the hour they were last sown. */
  plowed: number
  sown: number
  people: number
  food: number
  /** Stones it has carried so far. */
  given: number
  idleUntil: number
  richUntil: number
  drowned: boolean
}
export interface Age {
  seed: number
  hour: number
  phase: Phase
  since: number
  towns: Town[]
  /** Earlier wonders, oldest first, and the one being built. Each finds its own ground. */
  standing: Wonder[]
  site: Wonder
  lanes: Cell[]
  height: number[]
  stones: number
  /** From 0, a small lake, to 1, everything but the mountains. */
  water: number
  /** How much of the oldest wonder has fallen, from 0 to 1. Three stand at once: this one and two before it. */
  fallen: number
  news: News[]
  nextEvent: number
  lastEvent: string
  told: string[]
}

const TOWNS = [
  { name: 'Redfield', color: 'R', look: 5 },
  { name: 'Bluewell', color: 'b', look: 2 },
  { name: 'Greenham', color: 'G', look: 9 },
] as const

/** The two wonders already standing when this first test age begins. */
export function ruins(seed: number): Wonder[] {
  const angel = findSite(seed + 101, 'angel', [], [])
  return [angel, findSite(seed + 202, 'tree', [angel], [angel])]
}

/** `standing` is oldest first. When this age ends, the first of three falls. */
export function newAge(seed: number, standing = ruins(seed)): Age {
  const site = findSite(seed, 'pyramid', standing, standing.slice(1))
  const city = settle(seed, standing, site, TOWNS.length)
  return {
    seed, hour: 0, phase: 'camp', since: 0, stones: 0, water: 0, fallen: 0.03, nextEvent: 8 * DAY, lastEvent: '', told: [],
    standing, site, lanes: city.lanes, height: heights(site),
    news: [{ hour: 0, text: 'A new age begins', kind: 'good' }],
    towns: city.quarters.map((p, i) => ({
      ...TOWNS[i], ...p, houses: [], plowed: 0, sown: 0, people: 3, food: 60, given: 0, idleUntil: 0, richUntil: 0, drowned: false,
    })),
  }
}

export const wet = (a: Age, i: number) => a.height[i] <= a.water
/** How far a field has grown, from 0 to 1. */
export const CROP = 4 * DAY
export const growth = (a: Age, t: Town) => Math.min(1, (a.hour - t.sown) / CROP)
export const progress = (a: Age) => a.stones / STONES
export const hauling = (a: Age, t: Town) => a.phase === 'build' && a.hour >= t.idleUntil && !t.drowned

const say = (a: Age, text: string, kind: Kind) => a.news.push({ hour: a.hour, text, kind })
function once(a: Age, id: string, text: string, kind: Kind) {
  if (a.told.includes(id)) return
  a.told.push(id)
  say(a, text, kind)
}
const roll = (a: Age, ...id: (string | number)[]) => noise(a.seed, a.hour, ...id)

function enter(a: Age, phase: Phase) {
  a.phase = phase
  a.since = a.hour
  if (phase === 'settle') say(a, 'A city takes root', 'good')
  if (phase === 'build') say(a, 'The first stone is laid', 'gold')
  if (phase === 'gold') say(a, 'The pyramid is finished!', 'gold')
  if (phase === 'flood') say(a, 'It has begun to rain', 'water')
  if (phase === 'crumble') say(a, 'The old angel is falling!', 'bad')
  if (phase === 'after') say(a, 'The pyramid is an island', 'water')
}

type Shock = (a: Age, t: Town) => void
/** What can go wrong, or right, while they build. */
const SHOCKS: Record<string, Shock> = {
  locusts(a, t) { t.food *= 0.2; t.sown = a.hour; say(a, `Locusts strip ${t.name}`, 'bad') },
  fire(a, t) {
    for (const h of t.houses.slice(0, 1 + hash(a.seed, a.hour) % 2)) h.burning = a.hour + 14
    say(a, `Fire in ${t.name}!`, 'bad')
  },
  slide(a) { a.stones -= Math.min(a.stones * 0.4, 60 + roll(a, 'slide') * 60); say(a, 'The stones slip and fall!', 'bad') },
  quarrel(a, t) { t.idleUntil = a.hour + 2.5 * DAY; say(a, `${t.name} refuses to haul`, 'sad') },
  fever(a, t) { t.people *= 0.7; say(a, `Fever in ${t.name}`, 'sad') },
  settlers(a, t) { t.people += 6; t.food += 50; say(a, `Families come to ${t.name}`, 'good') },
  quarry(a, t) { t.richUntil = a.hour + 3 * DAY; say(a, `${t.name} finds fine stone`, 'good') },
}

function shock(a: Age) {
  a.nextEvent = a.hour + Math.round((1.8 + roll(a, 'gap') * 1.8) * DAY)
  const ids = Object.keys(SHOCKS).filter((id) => id !== a.lastEvent && (id !== 'slide' || (a.stones > 250 && a.stones < 930)))
  const id = ids[Math.floor(roll(a, 'which') * ids.length)]
  a.lastEvent = id
  SHOCKS[id](a, a.towns[Math.floor(roll(a, 'where') * a.towns.length)])
}

function live(a: Age, t: Town) {
  if (t.drowned) return
  const age = a.hour / DAY
  // Fields: sown, grown, gathered, all at once.
  const wanted = Math.min(t.fields.length, Math.floor(age < 3 ? 0 : 3 + t.people))
  if (t.plowed < wanted && a.hour % 3 === 0) { if (!t.plowed) t.sown = a.hour; t.plowed++ }
  if (t.plowed && a.hour - t.sown >= CROP + 10) { t.food += Math.max(t.plowed * 21, t.people * 7.2); t.sown = a.hour; if (a.phase === 'build') once(a, `harvest${Math.floor(age / 9)}`, `Harvest in ${t.name}`, 'good') }
  t.food -= t.people * 0.082
  if (t.food < 0) {
    t.food = 0
    t.people = Math.max(4, t.people - 0.045)
    if (t.people > 9 && a.phase === 'build') once(a, `hunger${t.name}`, `${t.name} is hungry`, 'sad')
  } else if (t.people < CROWD && a.phase !== 'camp') t.people += 0.028 + t.people * 0.0026
  // Houses follow the people.
  t.houses = t.houses.filter((h) => h.burning === undefined || a.hour < h.burning)
  if (a.phase !== 'camp' && t.houses.length < Math.ceil((t.plots.length * t.people) / (CROWD - 3)) && a.hour % 5 === 0) {
    const free = t.plots.findIndex((_, n) => !t.houses.some((h) => h.plot === n))
    if (free >= 0) t.houses.push({ plot: free, since: a.hour })
  }
  if (hauling(a, t)) {
    const n = Math.min(t.people, 26) * 0.044 * (t.food > 0 ? 1 : 0.45) * (a.hour < t.richUntil ? 1.6 : 1)
    t.given += n
    a.stones = Math.min(STONES, a.stones + n)
  }
}

function drown(a: Age) {
  for (const t of a.towns) {
    t.houses = t.houses.filter((h) => !wet(a, (t.plots[h.plot].y + 1) * W + t.plots[h.plot].x))
    if (!t.drowned && !t.houses.length) { t.drowned = true; t.plowed = 0; say(a, `${t.name} is under water`, 'water') }
  }
}

/** Moves the world on by one hour. */
export function step(a: Age) {
  a.hour++
  const days = (a.hour - a.since) / DAY
  // The oldest wonder weathers a little all through the age.
  if (a.fallen < 0.16) a.fallen += 0.00018
  for (const t of a.towns) live(a, t)
  switch (a.phase) {
    case 'build': {
      if (a.hour >= a.nextEvent) shock(a)
      const p = progress(a)
      if (p > 0.25) once(a, '25', 'The base is done', 'gold')
      if (p > 0.4) once(a, '40', 'A sphinx to guard it', 'gold')
      if (p > 0.5) once(a, '50', 'Half the pyramid stands', 'gold')
      if (p > 0.75) once(a, '75', 'It can be seen for miles', 'gold')
      if (p > 0.9) once(a, '90', 'Dark clouds in the west', 'water')
      if (p >= 1) enter(a, 'gold')
      return
    }
    case 'gold':
      if (days > 1) once(a, 'king', 'A king is crowned', 'gold')
      if (days > 2) once(a, 'golden', 'They have all they want', 'gold')
      break
    case 'flood': {
      const f = days / LASTS.flood!
      a.water = Math.max(0, (f - 0.12) / 0.88)
      drown(a)
      if (f > 0.3) once(a, 'rain', 'The rain will not stop', 'water')
      if (f > 0.6) once(a, 'flee', 'They climb the pyramid', 'sad')
      if (f > 0.85) once(a, 'rafts', 'They lash rafts together', 'good')
      break
    }
    case 'crumble': a.fallen = Math.min(1, 0.16 + days / LASTS.crumble!); break
    case 'after':
      a.fallen = 1
      if (days > 1.2) once(a, 'next', 'The age of water', 'water')
      return
  }
  if (days >= LASTS[a.phase]!) enter(a, PHASES[PHASES.indexOf(a.phase) + 1])
}
/** True once the next age is ready to take over. */
export const over = (a: Age) => a.phase === 'after' && a.hour - a.since > LASTS.after! * DAY
