import { hash, noise } from '../core/rng'
import { W, findSite, heights, settle, type Cell, type City, type Field, type Plot, type Wonder, type WonderKind } from './land'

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

export type Kind = 'good' | 'bad' | 'sad' | 'water' | 'gold' | 'sick'
export interface News { hour: number; text: string; kind: Kind }
export interface House { plot: number; since: number; burning?: number }
/** One field, which keeps its own time. */
export interface Farm extends Field {
  /** The hour it was first plowed, or null while it's still wild. */
  opened: number | null
  sown: number
  /** Hours from sowing to ripe. */
  ripens: number
  /** Its turn in the harvest, from 0 to 1. The whole valley's fields are spread evenly. */
  turn: number
}
export interface Town {
  name: string
  color: 'R' | 'b' | 'G'
  /** Row of the character sheet its people come from. */
  look: number
  road: Cell[]
  plots: Plot[]
  farms: Farm[]
  houses: House[]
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
  /** The last age's wonder, and the one being built. Each finds its own ground. */
  standing: Wonder[]
  site: Wonder
  lanes: Cell[]
  canals: Cell[][]
  /** How many tiles of each canal have been dug. */
  dug: number[]
  height: number[]
  stones: number
  /** From 0, a small lake, to 1, everything but the mountains. */
  water: number
  /** How much of the last age's wonder has fallen, from 0 to 1. It stands beside the new one until the end. */
  fallen: number
  news: News[]
  nextEvent: number
  /** The latest sandstorm: the hours it blew in and blew out. */
  storm: { from: number; to: number } | null
  lastEvent: string
  told: string[]
}

const TOWNS = [
  { name: 'Redfield', color: 'R', look: 5 },
  { name: 'Bluewell', color: 'b', look: 2 },
  { name: 'Greenham', color: 'G', look: 9 },
] as const

/** The last age's wonder, already standing when this first test age begins. */
export const ruins = (seed: number): Wonder[] => [findSite(seed + 202, 'tree', [], [])]

/** Looks at a few places for the wonder, and takes the first that can house and feed a city. */
function choose(seed: number, kind: WonderKind, standing: Wonder[]) {
  let best: { site: Wonder; city: City } | null = null
  let top = -1
  for (let n = 0; n < 9; n++) {
    const site = findSite(seed + n * 7919, kind, standing, standing.slice(1))
    const city = settle(seed, standing, site, TOWNS.length)
    const food = city.quarters.reduce((m, q) => m + q.fields.reduce((k, f) => k + f.cells.length, 0), 0)
    const homes = city.quarters.reduce((m, q) => m + q.plots.length, 0)
    const good = Math.min(1, food / 60) + Math.min(1, homes / 18)
    if (good > top) { top = good; best = { site, city } }
    if (good >= 2) break
  }
  return best!
}

export function newAge(seed: number, standing = ruins(seed)): Age {
  const { site, city } = choose(seed, 'pyramid', standing)
  return {
    seed, hour: 0, phase: 'camp', since: 0, stones: 0, water: 0, fallen: 0.03, nextEvent: 8 * DAY, storm: null, lastEvent: '', told: [],
    standing, site, lanes: city.lanes, canals: city.canals, dug: city.canals.map(() => 0), height: heights(site),
    news: [{ hour: 0, text: 'The jungle turns to dust', kind: 'sad' }],
    towns: city.quarters.map(({ road, plots, fields }, i) => ({
      ...TOWNS[i], road, plots, houses: [],
      farms: fields.map((f, n) => ({ ...f, opened: null, sown: 0, ripens: ROUND, turn: ((n * TOWNS.length + i) * 0.618 + noise(seed, 'turn')) % 1 })),
      people: 3, food: 60, given: 0, idleUntil: 0, richUntil: 0, drowned: false,
    })),
  }
}

export const wet = (a: Age, i: number) => a.height[i] <= a.water
/** Gathering a field takes about a day, and then it rests a while. */
const GATHER = 26
const REST = 8
/** From one harvest of a field to the next. */
const ROUND = 132
/** Sows a field so that it ripens in its turn, even after locusts. */
function sow(f: Farm, hour: number) {
  f.sown = hour
  f.ripens = Math.round(f.turn * ROUND) - (hour % ROUND)
  while (f.ripens < ROUND * 0.45) f.ripens += ROUND
}
/** One tile of a field: null if it's still wild, 0 for bare soil, up to 1 for ripe. No two tiles keep quite the same time. */
export function crop(a: Age, f: Farm, k: number): number | null {
  const [x, y] = f.cells[k]
  const luck = noise(a.seed, 'crop', x, y)
  if (f.opened === null || a.hour - f.opened < k * 3) return null
  const age = a.hour - f.sown - luck * 9
  if (age < 0) return 0
  // Gathered row by row, not all at once.
  if (a.hour - f.sown - f.ripens > ((k + luck) / f.cells.length) * GATHER) return 0
  return Math.min(1, age / (f.ripens - 9))
}
export const progress = (a: Age) => a.stones / STONES
export const stormy = (a: Age) => !!a.storm && a.hour < a.storm.to
/** How deep the sand lies, from 0 to 1. It piles up in a storm, and takes days to dig out. */
export function drifts(a: Age): number {
  if (!a.storm) return 0
  const { from, to } = a.storm
  return a.hour < to ? (a.hour - from) / (to - from) : Math.max(0, 1 - (a.hour - to) / (3.5 * DAY))
}
export function buried(a: Age, i: number): boolean {
  if (!a.storm) return false
  // It drifts in from the left, the way the wind blows. Digging out goes on everywhere at once.
  const deep = stormy(a) ? Math.max(0, Math.min(1, drifts(a) * 1.7 - ((i % W) / W) * 0.7)) : drifts(a)
  return noise(a.storm.from, 'heap', (i % W) >> 1, Math.floor(i / W)) * 0.55 + noise('grain', i) * 0.45 < 0.5 * deep
}
export const hauling = (a: Age, t: Town) => a.phase === 'build' && !stormy(a) && a.hour >= t.idleUntil && !t.drowned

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
  if (phase === 'crumble') say(a, 'The great tree is falling!', 'bad')
  if (phase === 'after') say(a, 'The pyramid is an island', 'water')
}

type Shock = (a: Age, t: Town) => void
/** What can go wrong, or right, while they build. */
const SHOCKS: Record<string, Shock> = {
  locusts(a, t) { t.food *= 0.2; t.farms.forEach((f) => sow(f, a.hour)); say(a, `Locusts strip ${t.name}`, 'bad') },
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

/** Everyone shelters while it blows. It ruins crops, and buries fields, lanes and canals for days. */
export function sandstorm(a: Age) {
  a.storm = { from: a.hour, to: a.hour + 30 }
  a.nextEvent = a.hour + 4 * DAY
  a.lastEvent = 'storm'
  for (const t of a.towns) {
    t.food *= 0.6
    for (const f of t.farms) if (f.opened !== null && f.turn < 0.5) sow(f, a.hour + 30)
  }
  say(a, 'A sandstorm rolls in!', 'bad')
}

function shock(a: Age) {
  const p = progress(a)
  // Every age in the desert sees at least one, somewhere in the middle, and seldom two.
  if (p < 0.85 && (a.storm ? p > 0.6 && roll(a, 'again') < 0.12 : p > 0.2 + noise(a.seed, 'storm') * 0.3)) return sandstorm(a)
  a.nextEvent = a.hour + Math.round((1.8 + roll(a, 'gap') * 1.8) * DAY)
  const ids = Object.keys(SHOCKS).filter((id) => id !== a.lastEvent && (id !== 'slide' || (a.stones > 250 && a.stones < 930)))
  const id = ids[Math.floor(roll(a, 'which') * ids.length)]
  a.lastEvent = id
  SHOCKS[id](a, a.towns[Math.floor(roll(a, 'where') * a.towns.length)])
}

function live(a: Age, t: Town) {
  if (t.drowned) return
  const age = a.hour / DAY
  // Another field is plowed whenever there are hands and mouths for it.
  const open = t.farms.filter((f) => f.opened !== null)
  const tiles = open.reduce((n, f) => n + f.cells.length, 0)
  const wild = t.farms.find((f) => f.opened === null)
  if (wild && age > 1.5 && tiles < 3 + t.people && open.every((f) => a.hour - f.opened! > 30)) {
    // First the canal has to reach it.
    if (wild.canal >= 0 && a.dug[wild.canal] <= wild.reach) a.dug[wild.canal] += 0.34
    else { wild.opened = a.hour; sow(wild, a.hour) }
  }
  // Poor land is worked harder.
  const worth = Math.max(21, (t.people * 13) / Math.max(1, tiles))
  for (const f of open) {
    const late = a.hour - f.sown - f.ripens
    if (late > 0 && late <= GATHER) t.food += (f.cells.length * worth) / GATHER
    if (late === 1 && a.phase === 'build') once(a, `harvest${Math.floor(age / 9)}`, `Harvest in ${t.name}`, 'good')
    if (late > GATHER + REST) sow(f, a.hour)
  }
  t.food -= t.people * 0.082
  if (t.food < 0) {
    t.food = 0
    // There are always fish and dates for a few.
    t.people = Math.max(12, t.people - 0.045)
    if (t.people > 9 && a.phase === 'build') once(a, `hunger${t.name}`, `${t.name} is hungry`, 'sad')
  } else if (t.people < CROWD && a.phase !== 'camp') t.people += 0.028 + t.people * 0.0026
  // Houses follow the people.
  t.houses = t.houses.filter((h) => h.burning === undefined || a.hour < h.burning)
  if (a.phase !== 'camp' && t.houses.length < Math.ceil((t.plots.length * t.people) / (CROWD - 3)) && a.hour % 5 === 0) {
    const free = t.plots.findIndex((_, n) => !t.houses.some((h) => h.plot === n))
    if (free >= 0) t.houses.push({ plot: free, since: a.hour })
  }
  if (hauling(a, t)) {
    const n = Math.min(t.people, 26) * 0.039 * (t.food > 0 ? 1 : 0.45) * (a.hour < t.richUntil ? 1.6 : 1)
    t.given += n
    a.stones = Math.min(STONES, a.stones + n)
  }
}

function drown(a: Age) {
  for (const t of a.towns) {
    t.houses = t.houses.filter((h) => !wet(a, (t.plots[h.plot].y + 1) * W + t.plots[h.plot].x))
    if (!t.drowned && !t.houses.length) { t.drowned = true; say(a, `${t.name} is under water`, 'water') }
  }
}

/** Moves the world on by one hour. */
export function step(a: Age) {
  a.hour++
  const days = (a.hour - a.since) / DAY
  // The old wonder weathers a little all through the age.
  if (a.fallen < 0.16) a.fallen += 0.00018
  for (const t of a.towns) live(a, t)
  switch (a.phase) {
    case 'build': {
      if (a.hour >= a.nextEvent) shock(a)
      if (a.hour === a.storm?.to) say(a, 'They dig themselves out', 'good')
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
