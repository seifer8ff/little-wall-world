import { hash, noise, span } from './rng'
import { tread, type Trail } from './trails'
import type { Store } from './hearth'
import { fell, timber, type Wood } from './wood'
import { SIZE, H, TOP, W, at, heights, type Cell, type Field, type Plot, HOUSE } from './land'
import { BRISK, blow, castaways, deck, gale, galing, leave, newSea, parting, regarden, storm, trials, wreck, type Sea } from './sea'
import { struck } from './sea-plan'
import { ashen, ashfall, breakout, buildable, bursting, dim, geyser, glow, newMagma, quake, redraw, shards, stir, stragglers, volley, wander, watery, type Magma } from './magma'
import { PERIL, adrift, calm, mist, perils, rough, spoilt } from './perils'
import { livable } from './patches'
import { SETTLES, burst, choking, erupt, fertile, flourish, foulPlay, FOUL, gush, moveIn, newBed, newPolluted, settle, weather, type Polluted, sealed } from './polluted'
import { LONGEST, THORNY, abandon, asleep, atWar, awaken, embattled, fall, finish, homely, newGreen, rebuild, tend, wild, type Wild } from './green'
import { burn, raging, singed, spark, type Blaze } from './blaze'
import { LAST_DAYS, QUIET, adopt, battered, markOut, moveOut, nextLot, washOut } from './golden'
import { drifts, sands, sunken, type Sand } from './sand'
import { begins, bitten, flurry, season, winter, type Winter } from './winter'
import { heaps, layGround, newQuarter, rubbleOf, shore, type Ground } from './layout'

/**
 * One valley and its people, from the first two to a golden city and its end.
 * Runs an hour at a time and knows nothing about drawing.
 */
export const DAY = 24
/**
 * How much slower the slow things go: lives, growing, the pyramid and the
 * golden age. Weather, harvests and trouble keep their own pace, so there's
 * something new to see every day, and still weeks in every age.
 */
export const LONG = 1.75
/** When the sand begins to blow in. The first people find a green valley. */
export const SAND = 2 * DAY
/** How dark it is at any time of day, from 0 to 1. Hours can have fractions. */
export function night(hour: number): number {
  const h = ((hour % DAY) + DAY) % DAY
  const ease = (from: number, to: number) => { const q = Math.max(0, Math.min(1, (h - from) / (to - from))); return q * q * (3 - 2 * q) }
  return h < 12 ? 1 - ease(4, 6.5) : ease(18.5, 21)
}
/** Hours when people are out at work. */
const working = (v: Valley) => v.hour % DAY >= 6 && v.hour % DAY < 19
/** Stones in the finished pyramid. */
export const STONES = 1000

export type Phase = 'grow' | 'build' | 'gold' | 'flood' | 'after'
export const PHASES: Phase[] = ['grow', 'build', 'gold', 'flood', 'after']
/** Days each part lasts. Growing and building take as long as they take. */
export const LASTS: Partial<Record<Phase, number>> = { gold: 24, flood: 4, after: 4.5 }
/** Rings of the golden city that are laid in a slow day. */
const PAVES = 5.4
export type Stage = 'camp' | 'hamlet' | 'village' | 'city' | 'golden'

export type Kind = 'good' | 'bad' | 'sad' | 'water' | 'gold' | 'sick'
/**
 * Something to tell. Nothing is told until it can be seen: `waits` names what
 * has to be on the screen first, and the page holds the message until it is.
 */
export interface News { hour: number; text: string; kind: Kind; waits?: string }

/** The ages there are so far, in the order they come. */
export type Age = 'land' | 'water' | 'magma' | 'polluted' | 'green'
export const ageOf = (v: Valley | null): Age => (v?.wild ? 'green' : v?.polluted ? 'polluted' : v?.magma ? 'magma' : v?.sea ? 'water' : 'land')
/** What the same things are called in each age. */
interface Words {
  /** The last age's wonder, and how worn it is when the age begins and when that's told. */
  ruin: string; groans: string; falls: string; worn: [number, number]
  /** Of those at home under it, how many it kills, and the most of everyone it can. */
  kills: [number, number]
  field: string; hamlet: string; picked: string; back: string; cut: string; done: string
  /** Told as the new wonder gets this far. */
  marks: [number, string, string][]
}
/** The words for this valley. The sea can come over a broken bubble as well as over the pyramid. */
const wordsOf = (v: Valley): Words => (v.sea?.drowned ? { ...WORDS.water, ruin: 'broken bubble', groans: 'The broken bubble groans', falls: 'The bubble goes under!' } : v.magma && v.old?.kind === 'tree' ? { ...WORDS.magma, ruin: 'burnt tree', groans: 'The burnt tree groans', falls: 'The burnt tree falls!' } : WORDS[ageOf(v)])
const WORDS: Record<Age, Words> = {
  land: {
    ruin: 'great tree', groans: 'The great tree groans', falls: 'The great tree falls!', worn: [0.17, 0.24], kills: [0.6, 0.3],
    field: 'They plow the first field', hamlet: 'Footpaths join the houses', picked: 'The berries are gone', back: 'There are berries again', cut: 'They cut stone in the hills', done: 'The pyramid is finished!',
    marks: [[0.25, '25', 'The base is done'], [0.4, '40', 'A sphinx to guard it'], [0.5, '50', 'Half the pyramid stands'], [0.75, '75', 'It can be seen for miles']],
  },
  water: {
    ruin: 'pyramid', groans: 'The pyramid groans', falls: 'The pyramid falls into the sea!', worn: [0.04, 0.11], kills: [0.22, 0.14],
    field: 'They plant the first garden', hamlet: 'Walkways join the houses', picked: 'The kelp is dying', back: 'The kelp grows back', cut: 'They cut white stone', done: 'The great ring is finished!',
    marks: [[0.25, '25', 'A wall rises from the sea'], [0.55, '50', 'The wall holds back the sea'], [0.78, '75', 'It can be seen for miles']],
  },
  magma: {
    ruin: 'ring', groans: 'The old ring groans', falls: 'The ground shakes. The ring falls!', worn: [0.08, 0.15], kills: [0.35, 0.14],
    field: 'They plant beside the hot spring', hamlet: 'A village on black rock', picked: 'The mushrooms are gone', back: 'The mushrooms grow back', cut: 'They cut stone for a furnace', done: 'The furnace opens its eyes!',
    marks: [[0.27, '25', 'The furnace has legs'], [0.55, '50', 'The furnace grows taller'], [0.84, '75', 'The furnace gets its face']],
  },
  polluted: {
    ruin: 'furnace', groans: 'The old furnace groans', falls: 'The old furnace falls!', worn: [0.08, 0.15], kills: [0.4, 0.16],
    field: 'They plow the first field', hamlet: 'Footpaths join the houses', picked: 'The berries are gone', back: 'There are berries again', cut: 'They dig stone for a wall', done: 'The last pane is in!',
    marks: [[0.2, '25', 'The wall is closed'], [0.24, '30', 'They melt sand into glass'], [0.6, '50', 'Half the bubble is glazed'], [0.86, '75', 'Only the top is open']],
  },
  green: {
    ruin: 'wall', groans: '', falls: '', worn: [0, 1], kills: [0, 0],
    field: 'They plow the first field', hamlet: 'Footpaths join the houses', picked: 'The berries are gone', back: 'There are berries again', cut: '', done: 'They plant a great garden',
    marks: [[0.25, '25', 'The great tree towers over them'], [0.5, '50', 'Its roots are everywhere'], [0.75, '75', 'The great tree hides the sky']],
  },
}

export type Danger = 'cold' | 'hunger' | 'sick' | 'flood' | 'sand' | 'fire' | 'storm' | 'fog' | 'lava' | 'ash' | 'quake' | 'smog' | 'war'
/** Weather or trouble with a beginning and an end. It takes until `peak` to get bad. */
export interface Spell { from: number; peak: number; to: number; deadly: boolean; /** Snow that nobody has to hide from. */ gentle?: boolean }

export interface Person {
  id: number
  born: number
  /** Which house they live in, by plot. */
  home: number
  /** Until this hour, they're covered in soot. */
  soot?: number
  /** When they walked in from outside, if they weren't born here. */
  came?: number
}
export interface House {
  plot: number
  since: number
  burning?: number
  /** Until this hour, everyone inside is sick. */
  sick?: number
  /** They've had this fever, and won't have it again. */
  immune?: number
  /** Left empty: 1 is weathered, 2 has lost its roof. */
  worn: 0 | 1 | 2
  /** When they moved out, to have it taken down for the golden city. */
  left?: number
  /** When they came back to it after it had been left. */
  mended?: number
}
export interface Farm extends Field {
  opened: number | null
  sown: number
  /** Hours from sowing to ripe. */
  ripens: number
  /** Its turn in the harvest, from 0 to 1, so the valley's fields are spread evenly. */
  turn: number
  /** Nobody has worked it since the last people were here. */
  weeds: boolean
}
export interface Valley extends Ground {
  seed: number
  hour: number
  phase: Phase
  since: number
  /** Everyone, each in their own place in the crowd. The dead leave a gap until someone is born. */
  people: (Person | null)[]
  houses: House[]
  farms: Farm[]
  /** Days of food for everyone. */
  food: number
  /** How many tiles of each canal have been dug. */
  dug: number[]
  height: number[]
  stones: number
  /** From 0, a small lake, to 1, everything but the mountains. */
  water: number
  /** How much of the last age's wonder has come down, from 0 to 1. It's a ruin from the start. */
  fallen: number
  /** The hour it will fall, and the hour it did, which way, and what its rubble covers. */
  falls: number
  fell: number | null
  way: 1 | -1
  rubble: Cell[]
  /** The same, in the short rows it's cleared in. */
  heaps: Cell[][]
  /** Who died in it. */
  crushed: number[]
  /** When it groaned. It falls most of a day later. */
  groaned: number | null
  /** What stood here before this age. */
  old: Valley['site'] | null
  /** Houses it flattened, and when. */
  flat: { plot: number; hour: number }[]
  /** The first plot of the quarter built where it stood, once there is one. */
  quarter: number | null
  /** How many rings of the city have been made golden. */
  rings: number
  buried: number
  /** When each grave was dug, in order. */
  yard: number[]
  /** Houses carried off by the water, and when. */
  washed: { plot: number; hour: number; /** Up into the air, by a waterspout. */ blown?: boolean }[]
  /** Who reaches the top of the wonder before the flood does. */
  saved: number[]
  /** Those who died in the last day or so. */
  lost: { id: number; hour: number }[]
  /** The most people there have ever been, and when the last of them died. */
  peak: number
  /** A plot beside the first cabin that nobody builds on. The fire and the food store stand there. */
  green?: number
  /** The hour the first people settled here. */
  founded: number | null
  empty: number | null
  /** How often a new family has had to begin again. */
  again: number
  cold: Spell | null
  blight: Spell | null
  fever: Spell | null
  storm: Spell | null
  high: Spell | null
  /** How far the lake spreads in high water. */
  reach: number
  /** The fire that's burning, if there is one, the ground it has blackened and when, and what's left of the houses. */
  blaze?: Blaze | null
  scorch?: [number, number][]
  shells?: { plot: number; hour: number }[]
  /** What the people are doing about the snow, while there is any, and the crops it has killed. */
  winter?: Winter | null
  nipped?: [number, number][]
  /** The footpaths there are, and the trees there were, in the ages on land. */
  trails?: Trail[]
  wood?: Wood
  /** The pot and the store on the first map. */
  hearth?: { pot: Cell; store: Store }
  /** Set when the golden age begins: the plots of old houses that stay, how many graves the city goes around, and the first plot that's for one of its own houses. */
  stays?: number[]
  kept?: number
  lots?: number
  /** Ground of the golden city that was torn up, and when. */
  broken?: [number, number][]
  /** Only in the first age, once there's any. */
  sand?: Sand
  /** Only in the age of water. */
  sea?: Sea
  /** Only in the age of magma. */
  magma?: Magma
  /** Only in the polluted age. */
  polluted?: Polluted
  /** Only in the green age. */
  wild?: Wild
  /** How the last war with the green ended, whichever age it is now. */
  last?: 'fire' | 'drink'
  /** The sand is here from the start: the tree drank everything. */
  arid?: boolean
  news: News[]
  nextEvent: number
  seen: string[]
  told: string[]
  born: number
}

const far = (v: Valley, k: number) => span(v.plots[k].x - v.plots[0].x, v.plots[k].y - v.plots[0].y)
/** Ground with nobody on it yet. */
export function blank(seed: number, plan: Ground, hour: number): Valley {
  // Only what every valley has: the rest of a plan is worked out again whenever it's needed.
  const { site, standing, plots, paths, fields, canals, roads, lanes, graves, sphinx } = plan
  return {
    site, standing, plots, paths, fields, canals, roads, lanes, graves, sphinx, seed, hour, phase: 'grow', since: hour, people: [], houses: [], food: 6,
    farms: fields.map((f, n) => ({ ...f, opened: null, sown: 0, ripens: ROUND, turn: (n * 0.618 + noise(seed, 'turn')) % 1, weeds: false })),
    dug: canals.map(() => 0), height: heights(site), stones: 0, water: 0,
    fallen: 0.17, falls: Math.round((23 + noise(seed, 'falls') * 20) * LONG * DAY), groaned: null, old: standing[0] ?? null, fell: null, way: noise(seed, 'way') < 0.5 ? -1 : 1, rubble: [], heaps: [], crushed: [], flat: [], blaze: null, scorch: [], shells: [], winter: null, nipped: [], quarter: null, rings: 0, buried: 0, yard: [], washed: [], saved: [], lost: [], peak: 0, founded: null, empty: null, again: 0,
    cold: null, blight: null, fever: null, storm: null, high: null, reach: 1.05,
    news: [], nextEvent: 0, seen: [], told: [], born: 0,
  }
}
/** `tree` is where the great tree stood, if there was one before. It has drunk the valley dry. */
export function newValley(seed: number, tree?: Ground['site']): Valley {
  const v = blank(seed, layGround(seed, tree), 6)
  if (tree) v.arid = true
  if (v.plots.length > 14) v.green = v.plots.map((_, k) => k).slice(1).reduce((a, b) => (far(v, b) < far(v, a) ? b : a))
  // Two people walk in on the first morning, while it's still green.
  v.founded = v.hour
  arrive(v)
  arrive(v)
  v.nextEvent = v.hour + Math.round((6 + noise(seed, 'early') * 1.4) * DAY)
  say(v, 'Two people settle here', 'good')
  return v
}
/** The age of water in this valley, on its own. */
export const newSeaValley = (seed: number) => castaways(newValley(seed))
/** The same for the age of magma. */
export const newMagmaValley = (seed: number) => stragglers(newSeaValley(seed))
/** And for the polluted age. */
export const newPollutedValley = (seed: number) => newPolluted(newMagmaValley(seed))
/** And for the green age. */
export const newGreenValley = (seed: number) => newGreen(newPollutedValley(seed))
/** What comes after an age. The polluted age ends in a green land or under water, and the green age in fire or in dust. After either there's a new round, and nothing is laid out as it was. */
export function follow(v: Valley): Valley {
  const next = after(v)
  next.last = v.wild ? v.wild.end! : v.last
  return next
}
function after(v: Valley): Valley {
  switch (ageOf(v)) {
    case 'land': return newSea(v)
    case 'water': return newMagma(v)
    case 'magma': return newPolluted(v)
    case 'polluted': return v.polluted!.drains === null ? newSea({ ...v, seed: v.seed + 1 }) : newGreen(v)
    case 'green': return v.wild!.end === 'fire' ? newMagma({ ...v, seed: v.seed + 1 }) : newValley(v.seed + 1, v.site)
  }
}


// ---- Looking at the valley ------------------------------------------------
export const living = (v: Valley) => v.people.filter((p): p is Person => p !== null)
/** How many days there has been a village here, counting the first as 1. */
export const villageDay = (v: Valley) => (v.founded === null ? null : Math.floor((v.hour - v.founded) / DAY) + 1)
export const progress = (v: Valley) => v.stones / STONES
export const sound = (v: Valley) => v.houses.filter((h) => !h.worn && h.left === undefined)
/** The water, or the wind, takes a house. */
export function carryOff(v: Valley, h: House, blown = false) {
  h.burning = v.hour
  v.washed = [...v.washed.filter((o) => v.hour - o.hour < 3 * DAY), blown ? { plot: h.plot, hour: v.hour, blown } : { plot: h.plot, hour: v.hour }]
}
/** Whoever lived in these houses moves in with the neighbors. */
export function rehome(v: Valley, plots: number[]): Person[] {
  const rest = sound(v).filter((h) => h.burning === undefined && !plots.includes(h.plot))
  const out = living(v).filter((p) => plots.includes(p.home))
  if (rest.length) out.forEach((p, k) => { p.home = rest[k % rest.length].plot })
  return out
}
export function stage(v: Valley): Stage {
  if (v.phase === 'gold') return 'golden'
  const n = v.houses.length
  return n < 3 ? 'camp' : n < 8 ? 'hamlet' : v.stones || n >= 16 ? 'city' : 'village'
}
const between = (v: Valley, s: Spell | null) => !!s && v.hour >= s.from && v.hour < s.to
/** How bad a spell is, from 0 to 1: slowly worse, then a while at its worst, then gone. */
export function strength(v: Valley, s: Spell | null | undefined, hour = v.hour, fade = 0.35): number {
  if (!s || hour < s.from || hour >= s.to) return 0
  if (hour < s.peak) return (hour - s.from) / (s.peak - s.from)
  return Math.min(1, (s.to - hour) / Math.max(1, (s.to - s.peak) * fade))
}
export const snow = (v: Valley, hour = v.hour) => strength(v, v.cold, hour)
/** Snow that keeps people indoors. */
export const blizzard = (v: Valley) => (v.cold?.gentle ? 0 : snow(v))
/** A blizzard, ash or smog, whichever is worst. */
export const harsh = (v: Valley) => Math.max(blizzard(v), ashen(v), choking(v))
export const stormy = (v: Valley) => between(v, v.storm)
/** High water spreads from the lake's own edge. The flood that ends the age goes by how high the ground is. */
export function wet(v: Valley, i: number): boolean {
  if (v.water > 0 && v.height[i] <= v.water) return true
  const high = strength(v, v.high)
  if (!high || i < TOP * W) return false
  return edge(i) <= 1.05 + high * (v.reach - 1.05)
}
const EDGE = Float32Array.from({ length: W * H }, (_, i) => shore(i % W, Math.floor(i / W)) + noise('shore', i) * 0.22)
const edge = (i: number) => EDGE[i]
/** How deep a tile is under water, from 0 to 1 and more. Things sink as it rises. */
export function depth(v: Valley, i: number): number {
  const flood = v.water > 0 ? (v.water - v.height[i]) / 0.13 : 0
  const high = strength(v, v.high)
  return Math.max(0, flood, high ? (1.05 + high * (v.reach - 1.05) - edge(i)) / 0.9 : 0)
}
/** Is the first age ending under water? */
export const drowning = (v: Valley) => v.phase === 'flood' || v.phase === 'after'
/** How far down a wonder's picture the water has come up to, in pixels. */
export function waterline(v: Valley, w: Valley['site']): number {
  const [cols, rows] = SIZE[w.kind]
  const own = v.height[at(Math.min(W - 1, w.x + (cols >> 1)), Math.min(H - 1, w.y + rows - 1))]
  const deep = v.water ? Math.max(0, Math.min(1, (v.water - own * 0.9) / 0.22)) * (w === v.site ? 0.42 : 0.55) : 0
  return rows * 16 - Math.round(rows * deep * 4) * 4
}
export const sickHome = (v: Valley, h: House | undefined) => !!h && h.sick !== undefined && v.hour < h.sick
export function isSick(v: Valley, p: Person) { return sickHome(v, v.houses.find((h) => h.plot === p.home)) }
/** From 0, plenty, to 1, starving. */
export const hunger = (v: Valley) => (v.empty !== null ? 0 : Math.max(0, Math.min(1, 1 - v.food / (v.blight && v.hour < v.blight.to + 2 * DAY ? 4.6 : 2.2))))
/** Too hungry to work. Tools are put down until there's food again. */
export const famished = (v: Valley) => hunger(v) > 0.7
/** The worst thing happening right now, and how bad it is. */
export function threat(v: Valley): { kind: Danger; level: number } | null {
  if (v.empty !== null) return null
  const n = Math.max(1, living(v).length)
  const ill = living(v).filter((p) => isSick(v, p)).length / n
  const burning = v.houses.filter((h) => h.burning !== undefined).length
  const levels: Record<Danger, number> = {
    cold: blizzard(v),
    hunger: hunger(v),
    sick: ill ? Math.min(1, 0.22 + ill * 1.5) : 0,
    storm: v.polluted?.storm || v.wild?.storm ? 0.5 : v.sea?.wave ? (v.hour < v.sea.wave.hit - 6 ? 0.3 : 0.92) : v.sea?.spout ? 0.7 : blow(v) ? 0.25 + blow(v) * 0.65 : 0,
    fog: mist(v) * 0.5,
    flood: v.wild ? 0 : v.polluted ? (v.polluted.wave ? 0.55 : 0) : v.sea || v.magma ? 0 : v.phase === 'flood' ? Math.min(1, 0.1 + v.water * 1.2) : v.phase === 'after' ? 0.9 : strength(v, v.high) * 0.6,
    sand: stormy(v) ? Math.min(1, 0.3 + drifts(v) * 0.7) : drifts(v) * 0.7,
    // A bit of burning grass keeps a few of them busy. A house is everybody's business.
    fire: v.blaze && !raging(v) ? 0.15 : v.blaze || (burning && !v.magma) ? Math.min(1, 0.55 + burning * 0.12) : 0,
    lava: bursting(v) ? 0.8 : v.polluted?.flows.some((f) => f.stop === null) ? 0.45 : 0,
    ash: v.magma ? (v.phase === 'flood' ? 0.1 + v.magma.gloom * 0.85 : ashen(v) * 0.75) : 0,
    smog: choking(v) * 0.75,
    war: atWar(v) ? (embattled(v) ? 0.5 : 0.25) : 0,
    quake: v.magma?.crack && v.hour < v.magma.crack.hour + 14 ? 0.75 : v.magma?.rocks && v.hour < v.magma.rocks.from + 24 ? 0.6 : 0,
  }
  const kind = (Object.keys(levels) as Danger[]).reduce((a, b) => (levels[b] > levels[a] ? b : a))
  return levels[kind] > 0.08 ? { kind, level: levels[kind] } : null
}
const apart = (v: Valley, a: House, b: House) => span(v.plots[a.plot].x - v.plots[b.plot].x, v.plots[a.plot].y - v.plots[b.plot].y)
export const troubled = (v: Valley) => raging(v) || adrift(v) || foulPlay(v) || embattled(v) || [v.cold, v.blight, v.fever, v.storm, v.high].some((s) => s && v.hour < s.to + 20) || (!!v.magma && (!!bursting(v) || (!!v.magma.ash && v.hour < v.magma.ash.to + 20) || (!!v.magma.rocks && v.hour < v.magma.rocks.from + 40) || (!!v.magma.crack && v.hour < v.magma.crack.hour + 40))) || (!!v.sea?.gale && v.hour < v.sea.gale.to + 20) || v.houses.some((h) => h.burning !== undefined)

// ---- Fields ---------------------------------------------------------------
/** From one harvest of a field to the next, how long gathering takes, and how long it rests. */
const ROUND = 132
const GATHER = 26
const REST = 10
export function sow(f: Farm, hour: number) {
  f.sown = hour
  f.ripens = Math.round(f.turn * ROUND) - (hour % ROUND)
  while (f.ripens < ROUND * 0.45) f.ripens += ROUND
}
/** One tile of a field: null if it's wild, 'dead' in a blight, 'weeds' if left alone, or from 0 for bare soil to 1 for ripe. */
export function crop(v: Valley, f: Farm, k: number): number | null | 'dead' | 'bare' | 'weeds' {
  if (f.opened === null || v.hour - f.opened < k * 3) return null
  if (f.weeds) return 'weeds'
  const [x, y] = f.cells[k]
  if (singed(v, at(x, y), f.sown) || spoilt(v, at(x, y), f.sown) || bitten(v, at(x, y), f.sown)) return 'bare'
  const luck = noise(v.seed, 'crop', x, y)
  if (v.blight && v.hour < v.blight.to) {
    // It starts in one corner of each field and creeps across. Brown stalks first, then nothing.
    const [cx, cy] = f.cells[f.turn < 0.5 ? 0 : f.cells.length - 1]
    const gone = v.hour - v.blight.from - f.turn * 9 - span(x - cx, y - cy) * 5 - luck * 5
    if (gone > 40) return 'bare'
    if (gone > 0) return 'dead'
  }
  const age = v.hour - f.sown - luck * 9
  if (age < 0) return 0
  if (v.hour - f.sown - f.ripens > ((k + luck) / f.cells.length) * GATHER) return 0
  return Math.min(1, age / (f.ripens - 9))
}

// ---- Telling --------------------------------------------------------------
export const say = (v: Valley, text: string, kind: Kind, waits?: string) => v.news.push(waits ? { hour: v.hour, text, kind, waits } : { hour: v.hour, text, kind })
export function once(v: Valley, id: string, text: string, kind: Kind, waits?: string) {
  if (v.told.includes(id)) return
  v.told.push(id)
  say(v, text, kind, waits)
}
export const roll = (v: Valley, ...id: (string | number)[]) => noise(v.seed, v.hour, ...id)

// ---- Living and dying -----------------------------------------------------
function join(v: Valley, born = v.hour): Person {
  const homes = sound(v)
  const crowd = (h: House) => living(v).filter((p) => p.home === h.plot).length
  const home = homes.length ? homes.reduce((a, b) => (crowd(b) < crowd(a) ? b : a)).plot : 0
  const p: Person = { id: v.born++, born, home }
  const gap = v.people.indexOf(null)
  if (gap >= 0) v.people[gap] = p
  else v.people.push(p)
  v.peak = Math.max(v.peak, living(v).length)
  return p
}
/** The first dead each get a grave. Later, one stands for a few. */
export function bury(v: Valley) {
  v.buried++
  if (v.yard.length < Math.min(v.graves.length, Math.ceil(v.buried <= 10 ? v.buried : 10 + (v.buried - 10) / 3))) v.yard.push(v.hour)
}
/** `grave` is false for someone nobody can bring home yet. */
export function die(v: Valley, p: Person, grave = true) {
  v.people[v.people.indexOf(p)] = null
  if (grave) bury(v)
  v.lost = [...v.lost.filter((o) => v.hour - o.hour < 2 * DAY), { id: p.id, hour: v.hour }]
  while (v.people.length && v.people[v.people.length - 1] === null) v.people.pop()
  if (!living(v).length) {
    v.empty = v.hour
    v.people = []
    for (const s of ['cold', 'blight', 'fever', 'high'] as const) if (v[s] && v[s].to > v.hour + 12) v[s].to = v.hour + 12
    say(v, 'The houses stand empty', 'sad')
  }
}
/** Someone dies if the odds say so. `odds` is how many people an hour, on average. */
function reap(v: Valley, from: Person[], odds: number, id: string) {
  const sure = Math.floor(odds + roll(v, id))
  for (let n = 0; n < sure && from.length; n++) die(v, from.splice(hash(v.seed, v.hour, id, n) % from.length, 1)[0])
}
/** A big enough village always has somebody left. */
const spared = (v: Valley, s: Spell, share: number) => (s.deadly ? 0 : Math.max(2, Math.ceil(v.peak * share)))

/** A life lasts about a hundred days: small for fifteen, gray for the last thirty or so. */
export type Years = 'baby' | 'child' | 'grown' | 'old'
export function years(v: Valley, p: Person): Years {
  const days = (v.hour - p.born) / DAY / LONG
  return days < 2.2 ? 'baby' : days < 5 ? 'child' : days < 23 ? 'grown' : 'old'
}
const lifetime = (v: Valley, p: Person) => (29 + noise(v.seed, 'life', p.id) * 8) * LONG * DAY
/** Newcomers are young adults. */
export const arrive = (v: Valley) => { join(v, v.hour - Math.round((6 + noise(v.seed, 'age', v.born) * 8) * LONG * DAY)).came = v.hour }

function families(v: Valley) {
  // The oldest go one at a time, never several at once.
  const due = v.hour % 4 ? [] : living(v).filter((p) => v.hour - p.born > lifetime(v, p))
  if (due.length && living(v).length > 3) die(v, due.reduce((a, b) => (b.born < a.born ? b : a)))
  const people = living(v)
  const n = people.length
  const t = threat(v)
  // Hard times mean fewer children.
  // Hungry people have few, and starving people none at all.
  const fed = Math.max(0, 1 - hunger(v) / 0.35)
  const ease = (t ? Math.max(0.15, 1 - t.level * 0.9) : 1) * fed
  const room = v.phase === 'gold' ? 156 : v.polluted || v.wild ? v.houses.length * 7 + 12 : v.houses.length * 5 + 6
  if (n < room && v.phase !== 'flood') {
    const rate = (n < 9 ? 0.026 / 1.5 : (0.0124 * n) / LONG) * ease * (v.phase === 'gold' ? 1.3 : 1)
    if (roll(v, 'birth') < rate % 1) {
      join(v)
      if (n < 9) say(v, 'A baby is born', 'good')
    }
  }
  // Word gets around that there are houses to be had.
  if (v.again && n < Math.min(v.peak * 0.7, 60) && v.hour % 11 === 0 && !t) { for (let k = 0; k < 2 + Math.floor(v.peak / 34); k++) arrive(v) }
  for (const [at, text] of [[10, 'Ten people live here'], [25, 'It is a village now'], [50, 'Fifty people live here'], [100, 'A hundred people!']] as const) if (n >= at) once(v, `n${at}`, text, 'good')
}

function eat(v: Valley) {
  const n = living(v).length
  const war = atWar(v)
  const open = v.farms.filter((f) => f.opened !== null && !f.weeds)
  const tiles = open.reduce((m, f) => m + f.cells.length, 0)
  // Another field is plowed whenever there are hands and mouths for it.
  const next = v.farms.find((f, n) => (f.opened === null || f.weeds) && (!v.magma || watery(v, n)) && (!v.polluted || fertile(v, n)))
  if (next && !war && n >= 5 && tiles < n * 0.95 && open.every((f) => v.hour - f.opened! > 14) && !harsh(v) && !v.blight) {
    if (next.canal >= 0 && v.dug[next.canal] <= next.reach) v.dug[next.canal] += 0.5
    else { next.opened = v.hour; next.weeds = false; sow(next, v.hour); once(v, 'field', wordsOf(v).field, 'good', `field:${v.farms.indexOf(next)}`) }
  }
  const failed = v.blight && between(v, v.blight)
  const grown = failed ? 0 : open.reduce((m, f) => m + (v.hour - f.opened! > 30 ? f.cells.length : 0), 0)
  // Berries, fish and dates feed a few. The fields feed everyone else, and poor land is worked harder.
  const wildfood = Math.min(n, 13) * (war ? 0.5 : harsh(v) > 0.5 ? 0.35 : failed ? 0.7 : mist(v) > 0.4 || rough(v) ? 0.6 : 1.12)
  const made = wildfood + (n > 11 ? Math.min((n - wildfood) * 1.3 + 1, grown * 7) : 0)
  // `food` is in days, so it's shared out again as people come and go.
  v.food = Math.max(0, Math.min(6.5, v.food + (made / Math.max(1, n) - 1) / DAY))
  for (const f of open) if (v.hour - f.sown - f.ripens > GATHER + REST) sow(f, v.hour)
  // With nothing coming in, the store goes down fast at first.
  if (v.blight && v.hour <= v.blight.from + 30 && v.food > 3.6) v.food -= (v.food - 3.6) / Math.max(1, v.blight.from + 31 - v.hour)
  if (v.food <= 0) {
    once(v, `starve${v.blight?.from ?? 0}`, 'There is nothing to eat', 'sad', 'store')
    const people = living(v)
    const left = v.blight ? spared(v, v.blight, 0.62) : war ? 18 : 2
    if (people.length > left) reap(v, people, people.length * 0.0042, 'hunger')
  }
}

function homes(v: Valley) {
  const n = living(v).length
  v.houses = v.houses.filter((h) => {
    if (h.burning === undefined || v.hour < h.burning) return true
    if (!v.washed.some((o) => o.plot === h.plot && v.hour - o.hour < 3)) v.shells = [...(v.shells ?? []), { plot: h.plot, hour: v.hour }]
    rehome(v, [h.plot])
    return false
  })
  // Empty houses are patched up before new ones are built.
  const golden = v.phase === 'gold'
  const ruin = golden ? undefined : v.houses.find((h) => h.worn && (!v.polluted || livable(v, h.plot)) && (!v.wild || homely(v, h.plot)))
  if (ruin && v.hour % 5 === 0) {
    ruin.worn = 0
    if (v.polluted || v.wild) ruin.mended = v.hour
    if (living(v).every((p) => p.home !== ruin.plot)) living(v).filter((_, k) => k % 4 === 0).slice(0, 4).forEach((p) => { p.home = ruin.plot })
  }
  if (!ruin && v.hour % 4 === 2 && working(v) && !famished(v) && !raging(v) && v.houses.length < v.plots.length && !harsh(v) && !stormy(v) && !galing(v) && !rough(v) && (golden || v.houses.length === 0 || n > sound(v).length * 3.3 + 0.8)) {
    // The new quarter fills first. Nobody builds on rubble.
    const covered = new Set(v.rubble.slice(cleared(v)).map((c) => at(...c)))
    const dry = v.magma ? buildable(v) : null
    const open = (k: number) => { const p = v.plots[k]; return (!v.polluted || livable(v, k)) && (!v.wild || homely(v, k)) && (!dry || HOUSE.every(([a, b]) => dry(p.x + a, p.y + b))) && k !== v.green && !sunken(v, k) && !v.houses.some((h) => h.plot === k) && !wet(v, at(p.x, p.y + 1)) && !HOUSE.some(([a, b]) => covered.has(at(p.x + a, p.y + b))) && !(v.sea && v.fell !== null && struck(v.old!, p.x + 0.5, p.y + 1)) }
    const order = v.plots.map((_, k) => k)
    const plot = golden ? nextLot(v) : [...(v.quarter === null ? [] : order.slice(v.quarter)), ...order].find(open) ?? -1
    if (plot >= 0) {
      v.houses.push({ plot, since: v.hour, worn: 0 })
      if (v.sea && !golden) deck(v, plot)
      if (v.houses.length === 1) living(v).forEach((p) => { p.home = plot })
      else living(v).filter((p) => crowded(v, p)).slice(0, golden ? Math.ceil(n / sound(v).length) : 4).forEach((p) => { p.home = plot })
      if (!golden && v.quarter !== null && plot >= v.quarter) once(v, 'quarter', 'A new quarter where it stood', 'good', `house:${plot}`)
      if (v.houses.length === 1) once(v, 'cabin', 'They build a cabin', 'good', `house:${plot}`)
      if (v.houses.length === 4) once(v, 'hamlet', wordsOf(v).hamlet, 'good', v.sea ? `path:${plot}` : 'joined')
    }
  }
}
const crowded = (v: Valley, p: Person) => living(v).filter((o) => o.home === p.home).length > 3

/** No boat gets through the ice. */
const iced = (v: Valley) => !!v.sea && snow(v) > 0.4
/** How many it takes to begin the wonder. A small town builds slowly, and faster as it grows. */
const FOUNDERS = 14
function haul(v: Valley) {
  const n = living(v).length
  if (v.phase === 'grow' && n >= FOUNDERS && v.houses.length >= (v.polluted ? 3 : 4) && !troubled(v)) { enter(v, 'build'); return }
  // Roads to the quarries come first, and then the first stone has to be carried in.
  if (!hauling(v) || v.hour - v.since < 34 || !working(v)) return
  const t = threat(v)
  v.stones = Math.min(STONES, v.stones + Math.min(n, 90) * ((v.polluted ? 0.049 : 0.037) / LONG) * (DAY / 13) * (v.fell !== null && cleared(v) < v.rubble.length ? 0.55 : 1) * (t ? Math.max(0.12, 1 - t.level * 1.1) : 1))
  const p = progress(v)
  once(v, 'first', 'The first stone is laid', 'gold')
  if (v.sea) trials(v, p)
  for (const [due, id, text] of wordsOf(v).marks) if (p > due && (id !== '40' || v.sphinx)) once(v, id, text, 'gold', v.polluted ? `built:${due}` : undefined)
  if (p >= 1) enter(v, 'gold')
}
export const hauling = (v: Valley) => v.phase === 'build' && !famished(v) && !stormy(v) && !galing(v) && !rough(v) && mist(v) < 0.5 && harsh(v) <= 0.4 && !iced(v) && living(v).length > 8 && (threat(v)?.level ?? 0) < 0.85

// ---- Trouble --------------------------------------------------------------
/** What can come, given how big the valley has grown. The page's buttons use these too. */
export const TROUBLE: Record<string, (v: Valley) => void> = {
  fall(v) { v.falls = v.hour; topple(v) },
  cold(v) {
    const n = living(v).length
    // About one first family in three doesn't live through their first winter.
    const deadly = n < 9 && !v.again && noise(v.seed, 'winter') < 0.37
    // In the sand it seldom comes to more than a white morning.
    flurry(v, n >= 9 && ageOf(v) === 'land', deadly, n >= 9)
  },
  snow(v) { flurry(v, true) },
  hunger(v) {
    if (atWar(v)) { THORNY.shy(v); return }
    v.blight = { from: v.hour, peak: v.hour + 30, to: v.hour + 6.2 * DAY, deadly: false }
    if (v.farms.some((f) => f.opened !== null && !f.weeds)) say(v, 'The crops are dying', 'bad', 'dying')
    else say(v, wordsOf(v).picked, 'bad', 'picked')
  },
  sick(v) {
    // Seldom, a fever takes a whole city. It takes days about it.
    v.fever = { from: v.hour, peak: v.hour + 3 * DAY, to: v.hour + 7.5 * DAY, deadly: !v.again && v.phase !== 'gold' && living(v).length > 30 && noise(v.seed, 'plague') < 0.05 }
    // It starts where people live closest together.
    const lived = sound(v).filter((h) => living(v).some((p) => p.home === h.plot))
    const close = (h: House) => sound(v).filter((o) => apart(v, h, o) < 7).length + noise(v.seed, v.hour, h.plot) * 2
    const h = lived.length ? lived.reduce((a, b) => (close(b) > close(a) ? b : a)) : null
    if (h) h.sick = v.hour + 62
    for (const o of v.houses) o.immune = undefined
    say(v, 'Someone has a fever', 'sick')
  },
  sand(v) {
    v.storm = { from: v.hour, peak: v.hour + 20, to: v.hour + 30, deadly: false }
    v.food *= 0.8
    say(v, 'A sandstorm rolls in!', 'bad')
  },
  flood(v) {
    v.high = { from: v.hour, peak: v.hour + 44, to: v.hour + 4.4 * DAY, deadly: false }
    v.reach = 2.2 + noise(v.seed, v.hour, 'reach') * 0.8
    say(v, 'The lake is rising', 'water')
  },
  fire(v) {
    spark(v, roll(v, 'spark'))
    say(v, 'A house is on fire!', 'bad')
  },
  gale(v) { gale(v) },
  // The two files need each other, so these are looked up only when they're called.
  fog(v) { PERIL.fog(v) },
  tide(v) { PERIL.tide(v) },
  spout(v) { PERIL.spout(v) },
  wave(v) { (v.polluted ? FOUL : PERIL).wave(v) },
  // Whatever can't happen where and when it's asked for turns into something that can.
  lava(v) { if (v.polluted) FOUL.lava(v); else if (!breakout(v)) quake(v) },
  ash(v) { ashfall(v) },
  quake(v) { quake(v) },
  rocks(v) { volley(v) },
  geyser(v) { if (!(v.polluted ? gush(v, 5) : geyser(v))) TROUBLE.feast(v) },
  rain(v) { FOUL.rain(v) },
  smog(v) { FOUL.smog(v) },
  thunder(v) { (v.wild ? THORNY : FOUL).thunder(v) },
  pane(v) { FOUL.pane(v) },
  pollen(v) { THORNY.pollen(v) },
  sprouts(v) { THORNY.sprouts(v) },
  seeds(v) { THORNY.seeds(v) },
  march(v) { THORNY.march(v) },
  vines(v) { THORNY.vines(v) },
  raid(v) { THORNY.raid(v) },
  families(v) { for (let n = 0; n < 5; n++) arrive(v); say(v, 'Travelers decide to stay', 'good') },
  feast(v) {
    v.food = 6.5
    // Most of the valley stands ripe at once.
    for (const f of v.farms) if (f.opened !== null && !f.weeds && f.turn > 0.3) f.sown = v.hour - f.ripens
    say(v, 'The best harvest in years', 'good')
  },
}

/** What can take a good part of a golden city. */
const BIG = ['fire', 'flood', 'wave', 'spout', 'sand']
/** Days it takes for some of it to be over. */
const TAKES = { sick: 7.6, flood: 4.6, cold: 3.4, fog: 3.6 }
function choose(v: Valley) {
  const n = living(v).length
  const seen = (id: string) => v.seen.filter((s) => s === id).length
  // The first winter always comes early.
  const want: Record<string, number> = n < 9
    ? { cold: seen('cold') ? 0.25 : 9, sick: 0.3, families: 0.6 }
    : n < 30
      ? { cold: v.sea ? 0.7 : 1.3, hunger: v.farms.some((f) => f.opened !== null) ? 1.6 : 0, fire: 0.8, sand: 0.8, flood: 0.8, sick: 0.4, families: 0.5 }
      : { hunger: 1, fire: 0.9, sand: 1.3, flood: 0.7, sick: 1.8, cold: v.sea ? 0.3 : 1, feast: 0.4 }
  if (v.sea) {
    want.sand = want.flood = 0
    want.gale = n < 9 ? 0.4 : 1.3
    want.fog = v.houses.length > 1 ? (n < 9 ? 0.5 : 1) : 0
    if (n >= 9) { want.spout = 1.2; want.tide = want.hunger; want.hunger *= 0.5 }
    // Once in an age, and only when there's a town that can live through it.
    if (n >= 30 && v.houses.length >= 8 && !seen('wave')) want.wave = 1.3
  }
  if (v.magma) {
    want.sand = want.flood = want.cold = 0
    want.ash = n < 9 ? (seen('ash') ? 0.25 : 9) : 0.8
    if (n >= 9) { want.lava = v.houses.length > 3 ? 1.6 : 0; want.quake = 1; want.rocks = 1; want.fire *= 0.5; want.geyser = v.magma.open.includes(null) ? 0.5 : 0 }
  }
  if (v.polluted) {
    want.sand = want.flood = want.cold = 0
    want.smog = n < 9 ? (seen('smog') ? 0.25 : 9) : 1
    if (n >= 9) { want.thunder = 1.1; want.lava = 1; want.wave = v.houses.length > 4 ? 1.3 : 0; want.pane = progress(v) > 0.6 ? 1.5 : 0; want.sick *= 1.3; want.fire *= 0.4 }
  }
  if (v.wild) {
    want.sand = want.flood = 0
    // The snow comes every year here, so a blizzard is rarer.
    if (atWar(v)) { want.cold = want.feast = want.families = want.sick = 0; want.pollen = 1.3; want.seeds = 1.4; want.thunder = 1.1; want.sprouts = v.yard.length > 3 ? 1.2 : 0; want.march = 0.8; want.vines = 0.6; want.fire = 0.5; want.hunger = 0.9; if (asleep(v)) want.pollen = want.seeds = want.thunder = want.sprouts = want.march = want.vines = 0 } else want.thunder = n < 9 ? 0 : 0.8
  }
  const golden = v.phase === 'gold'
  if (golden) {
    // Nobody goes hungry, or has to be won over. One of the big things is enough, and after it only small ones come.
    for (const id of ['hunger', 'tide', 'geyser', 'families', 'feast']) want[id] = 0
    want.sick *= 0.6
    // Nothing starts that couldn't be over in time.
    for (const [id, days] of Object.entries(TAKES)) if (v.hour - v.since > (LASTS.gold! - days) * DAY) want[id] = 0
    if (v.told.includes('blow')) for (const id of BIG) if (want[id]) want[id] *= 0.08
  }
  let best = ''
  let top = -1
  for (const [id, w] of Object.entries(want)) {
    const score = (w / (1 + seen(id) * 2.2)) * (0.45 + roll(v, id)) * (v.seen[v.seen.length - 1] === id ? 0.2 : 1)
    if (score > top) { top = score; best = id }
  }
  v.seen.push(best)
  if (golden && BIG.includes(best)) v.told.push('blow')
  TROUBLE[best](v)
  // In a war there's something most days.
  v.nextEvent = v.hour + Math.round(golden ? (v.hour - v.since < (LASTS.gold! - LAST_DAYS) * DAY ? 3.6 + roll(v, 'gap') * 1.4 : 1 + roll(v, 'gap')) * DAY : (atWar(v) ? 2.2 : n < 9 ? 4.2 : n < 30 ? 8 : 7.5) * DAY + roll(v, 'gap') * (atWar(v) ? 1.6 : 3) * DAY)
}

function suffer(v: Valley) {
  const people = living(v)
  if (v.cold) {
    const { from, peak, to, deadly, gentle } = v.cold
    if (v.hour === from) begins(v)
    if (v.hour === peak && !gentle) say(v, 'A blizzard!', 'sad')
    if (v.hour > peak && v.hour < to - 8 && !gentle) {
      if (deadly) {
        if (v.hour > peak + 2) reap(v, people, people.length * 0.2 + 0.08, 'cold')
        // Children don't outlast their parents.
        const left = living(v)
        if (left.length && left.every((p) => v.hour - p.born < 9 * LONG * DAY)) for (const p of left) die(v, p)
      }
      else if (people.length > Math.max(5, spared(v, v.cold, 0.9))) reap(v, people, people.length * 0.0016, 'cold')
    }
    if (v.hour >= to) { if (people.length) say(v, 'The snow melts', 'good'); v.cold = null }
  }
  if (v.blight) {
    if (v.hour === v.blight.from + 40) { if (v.farms.some((f) => f.opened !== null && !f.weeds)) say(v, 'The harvest has failed', 'bad') }
    if (v.hour === v.blight.to) {
      say(v, v.farms.some((f) => f.opened !== null && !f.weeds) ? 'The fields turn green' : wordsOf(v).back, 'good', v.farms.some((f) => f.opened !== null && !f.weeds) ? 'green' : 'berries')
      v.food = Math.max(v.food, 2.4)
      v.farms.forEach((f) => { if (f.opened !== null && !f.weeds) sow(f, v.hour) })
    }
    if (v.hour > v.blight.to + 3 * DAY) v.blight = null
  }
  if (v.fever) {
    const { from, to, deadly } = v.fever
    const ill = v.houses.filter((h) => sickHome(v, h))
    if (v.hour < to - 30) for (const h of v.houses) {
      if (h.worn || h.sick !== undefined) continue
      // It jumps from door to door, mostly to the neighbors.
      const near = ill.reduce((m, o) => m + Math.max(0, 1 - apart(v, h, o) / 9), 0)
      if (roll(v, 'catch', h.plot) < near * (deadly ? 0.06 : 0.021)) h.sick = v.hour + (deadly ? 90 : 62)
    }
    // It always finds its way to a few of the neighbors.
    const caught = v.houses.filter((h) => h.sick !== undefined).length
    if (caught && caught < Math.min(4, v.houses.length * 0.4) && v.hour > from + 20 && (v.hour - from) % 11 === 0) {
      const well = sound(v).filter((h) => h.sick === undefined)
      const source = v.houses.find((h) => h.sick !== undefined)!
      if (well.length) well.reduce((a, b) => (apart(v, source, b) < apart(v, source, a) ? b : a)).sick = v.hour + 62
    }
    if (ill.length > 2) once(v, `spread${from}`, stage(v) === 'city' && ill.length > 3 ? 'Fever grips the city' : 'The fever is spreading', 'sick')
    const abed = people.filter((p) => isSick(v, p))
    if (v.hour > from + 30 && (deadly || people.length > spared(v, v.fever, 0.7))) reap(v, abed, abed.length * (deadly ? 0.03 : 0.0055), 'fever')
    if (v.hour > to || (!ill.length && v.hour > from + 60)) {
      if (deadly && people.length) reap(v, people, people.length, 'last')
      else say(v, 'The fever has passed', 'good')
      for (const h of v.houses) h.sick = undefined
      v.fever = null
    }
  }
  // The finished bubble keeps it out.
  const thick = v.magma?.ash ?? (v.polluted && !sealed(v) ? v.polluted.smog : null)
  if (thick) {
    const { peak, to, deadly } = thick
    if (v.hour === peak) say(v, 'The air is too thick to breathe', 'sad')
    if (v.hour > peak && v.hour < to - 8) {
      if (deadly) {
        if (v.hour > peak + 12) reap(v, people, people.length * 0.16 + 0.06, 'ash')
        const left = living(v)
        if (left.length && left.every((p) => v.hour - p.born < 9 * LONG * DAY)) for (const p of left) die(v, p)
      } else if (people.length > Math.max(5, spared(v, thick, 0.9))) reap(v, people, people.length * 0.0016, 'ash')
    }
    if (v.empty !== null) return
  }
  if (v.sea) storm(v)
  if (v.storm) {
    if (v.hour > v.storm.to + 6 && drifts(v) < 0.08) once(v, `out${v.storm.from}`, 'They have dug themselves out', 'good')
    if (v.hour > v.storm.to + 5 * DAY) v.storm = null
  }
  if (v.high) {
    const { from, peak, to } = v.high
    // Once the water is deep around a house, it may be carried off. Never most of them, and never the last.
    if (v.hour > from + 20 && v.hour <= peak + 6 && v.hour % 5 === 0) {
      const taken = v.washed.filter((o) => o.hour >= from).length
      const deep = v.houses.filter((h) => h.burning === undefined && depth(v, at(v.plots[h.plot].x, v.plots[h.plot].y + 1)) > 0.4)
      if (deep.length && v.houses.length > 1 && taken < Math.max(1, Math.floor((v.houses.length + taken) * 0.3))) {
        const h = deep.reduce((a, b) => (depth(v, at(v.plots[b.plot].x, v.plots[b.plot].y + 1)) > depth(v, at(v.plots[a.plot].x, v.plots[a.plot].y + 1)) ? b : a))
        carryOff(v, h)
        once(v, `washed${from}`, 'A house is washed away', 'water')
      }
    }
    if (v.hour === peak && v.phase === 'gold') washOut(v)
    if (v.hour === peak) v.farms.forEach((f) => { if (f.opened !== null && f.cells.some((c) => wet(v, at(...c)))) sow(f, to) })
    // It's told while the water can be seen going down.
    if (v.hour >= to - (to - peak) * 0.3) once(v, `ebb${from}`, 'The water goes down', 'good')
    if (v.hour >= to) v.high = null
  }
}

/** Nobody lives here now. The weather gets in, until someone else finds the place. */
function wait(v: Valley) {
  const gone = v.hour - v.empty!
  v.houses.forEach((h, n) => {
    h.sick = undefined
    if (gone > 8 + n && !h.worn) h.worn = noise(v.seed, 'roof', h.plot) < 0.4 && n ? 2 : 1
  })
  if (gone > 24) for (const f of v.farms) f.weeds = f.opened !== null
  if (gone < (2.1 + noise(v.seed, 'found') * 0.7) * DAY) return
  v.empty = null
  v.again++
  v.food = 5
  arrive(v)
  arrive(v)
  if (v.houses.length) { v.houses[0].worn = 0; living(v).forEach((p) => { p.home = v.houses[0].plot }) }
  v.nextEvent = v.hour + 6 * DAY
  say(v, 'A new family moves in', 'good')
}

// ---- The last age's wonder --------------------------------------------------
export const NUMBERS = ['Nobody', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve']
/** It's a ruin already. Pieces keep coming down, until one day all of it does. */
function ruin(v: Valley) {
  const { ruin: name, groans, worn: [from, told] } = wordsOf(v)
  if (v.fell === null) {
    // A piece at a time, every couple of days.
    const worn = from + Math.floor(Math.min(1, v.hour / v.falls) * 7) * 0.026
    if (worn > v.fallen) {
      v.fallen = worn
      if (worn > told) once(v, 'pieces', `The ${name} is breaking apart`, 'bad')
    }
    // It waits for other trouble to pass, but not for long, and never until the new wonder is done.
    // A valley that's slow to grow is given more time.
    const due = v.falls + (v.phase === 'build' ? 0 : 9 * LONG * DAY)
    if (v.groaned === null && ((v.hour >= due - 20 && (!troubled(v) || v.hour > due + 3 * DAY)) || progress(v) > 0.48)) {
      v.groaned = v.hour
      if (v.empty === null) say(v, groans, 'bad')
    }
    if (v.groaned !== null && v.hour >= v.groaned + 20 && v.hour % DAY > 8 && v.hour % DAY < 17) topple(v)
    return
  }
  // The sea keeps what falls into it.
  if (v.sea) return
  const since = v.hour - v.fell
  // The ground it stood on is laid out again once the rubble has been cleared.
  if (v.quarter === null && !v.magma && !v.polluted && cleared(v) >= v.rubble.length) {
    const q = newQuarter(v.seed, v, v.rubble, v.old!, v.trails?.flatMap((t) => t.cells))
    v.quarter = v.plots.length
    v.plots = [...v.plots, ...q.plots]
    v.paths = [...v.paths, ...q.paths]
    v.lanes = [...v.lanes, ...q.lanes]
  }
  if (since === 30 && v.empty === null) say(v, 'They clear the rubble', 'good', 'clear')
}
/** Days it takes to clear away the old wonder. */
const CLEARING = 9
/** How many tiles of rubble may have been cleared by now. It starts after a day of grief. */
export const cleared = (v: Valley) => (v.fell === null ? 0 : Math.min(v.rubble.length, Math.max(0, Math.floor(((v.hour - v.fell - 26) / (CLEARING * DAY)) * v.rubble.length))))

export function topple(v: Valley) {
  const old = v.standing[0]
  if (!old || v.fell !== null) return
  v.fell = v.hour
  v.fallen = 1
  v.heaps = v.sea ? [] : heaps(v.magma || v.polluted ? shards(v) : rubbleOf(old, v.way, v.site), old)
  v.rubble = v.heaps.flat()
  for (const c of v.rubble) fell(v, at(...c), true)
  v.standing = []
  const { falls, kills: [deadly, share] } = wordsOf(v)
  say(v, falls, 'bad')
  const under = v.sea ? new Set(Array.from({ length: W * H }, (_, i) => i).filter((i) => struck(old, i % W, Math.floor(i / W)))) : new Set(v.rubble.map((c) => at(...c)))
  const hit = v.houses.filter((h) => { const p = v.plots[h.plot]; return HOUSE.filter(([a, b]) => under.has(at(p.x + a, p.y + b))).length >= 2 })
  const people = living(v)
  // Many of those at home in its way, and a few who were passing. Some always live.
  const most = Math.min(people.length - Math.min(4, people.length), Math.ceil(people.length * share))
  const home = people.filter((p) => hit.some((h) => h.plot === p.home) && roll(v, 'under', p.id) < deadly)
  const near = people.filter((p) => !home.includes(p) && years(v, p) === 'grown').sort((a, b) => roll(v, 'near', a.id) - roll(v, 'near', b.id)).slice(0, people.length > 14 ? 2 + Math.floor(roll(v, 'passing') * 4) : people.length > 6 ? 1 : 0)
  const dead = [...home, ...near].slice(0, Math.max(0, most))
  v.crushed = dead.map((p) => p.id)
  v.flat = hit.map((h) => ({ plot: h.plot, hour: v.hour }))
  v.houses = v.houses.filter((h) => !hit.includes(h))
  for (const p of dead) die(v, p)
  // The rest move in with neighbors, covered in dust.
  for (const p of rehome(v, hit.map((h) => h.plot))) p.soot = v.hour + 2 * DAY
  if (dead.length) say(v, `${NUMBERS[dead.length] ?? dead.length} ${dead.length === 1 ? 'dies' : 'die'} ${v.sea ? 'when it falls' : 'in the rubble'}`, 'sad', 'rubble')
  if (v.sea) wreck(v)
  v.nextEvent = Math.max(v.nextEvent, v.hour + 5 * DAY)
}

// ---- The age --------------------------------------------------------------
function enter(v: Valley, phase: Phase) {
  v.phase = phase
  v.since = v.hour
  if (v.wild && phase !== 'gold') {
    if (phase === 'build') awaken(v)
    if (phase === 'flood') finish(v)
    if (phase === 'after') v.peak = living(v).length
    return
  }
  if (phase === 'build') say(v, wordsOf(v).cut, 'gold', 'quarry')
  // Whatever is going on runs its course. Only a plague doesn't get to end the best days.
  if (phase === 'gold') { if (v.fever) v.fever.deadly = false; v.food = 6.5 }
  if (phase === 'flood') { v.blight = v.fever = null; for (const h of v.houses) h.sick = undefined; calm(v); if (v.sand) v.sand.siege = v.sand.under = null }
  if (phase === 'gold') { say(v, wordsOf(v).done, 'gold', v.polluted ? 'built:1' : undefined); if (v.sea) regarden(v); if (v.magma) redraw(v); if (v.polluted) moveIn(v); markOut(v); v.nextEvent = v.hour + QUIET * DAY }
  if (v.sea) {
    if (phase === 'flood') say(v, 'The sea is going out', 'water', 'bare')
    return
  }
  if (v.polluted) {
    if (phase === 'flood') burst(v)
    return
  }
  if (v.magma) {
    if (phase === 'flood') say(v, 'The furnace burns too well', 'bad')
    // The cold has come for good.
    if (phase === 'after') { v.cold = { from: v.hour, peak: v.hour + 3 * DAY, to: v.hour + 99 * DAY, deadly: false }; say(v, 'The first snow falls', 'sad') }
    return
  }
  if (phase === 'flood') {
    // The strongest make it to the top. Most don't.
    v.saved = living(v).filter((p) => { const y = years(v, p); return y === 'grown' || y === 'old' }).sort((a, b) => noise(v.seed, 'saved', a.id) - noise(v.seed, 'saved', b.id)).slice(0, 16).map((p) => p.id)
    say(v, 'It has begun to rain', 'water')
  }
  if (phase === 'after') say(v, 'The pyramid is an island', 'water')
}

/** Paths to whatever is new, and wood for what comes next. */
function works(v: Valley) {
  tread(v)
  timber(v)
}

/** Moves the world on by one hour. */
export function step(v: Valley) {
  v.hour++
  const days = (v.hour - v.since) / DAY
  if (v.sea && v.phase === 'grow' && !parting(v)) return
  if (v.hour === SAND && ageOf(v) === 'land' && !v.arid) say(v, 'The jungle turns to dust', 'sad', 'sand')
  if (v.wild && (v.phase === 'grow' || v.phase === 'build')) {
    const next = wild(v)
    if (next) { enter(v, next); return }
  }
  if (v.phase === 'grow' || v.phase === 'build') {
    if (!v.wild) ruin(v)
    winter(v)
    burn(v)
    if (v.sea) perils(v)
    if (v.magma) stir(v)
    if (v.polluted) weather(v)
    if (ageOf(v) === 'land') sands(v)
    if (v.empty !== null) { wait(v); return }
    families(v)
    eat(v)
    homes(v)
    works(v)
    suffer(v)
    season(v)
    if (v.empty !== null) return
    if (v.hour >= v.nextEvent && !troubled(v) && progress(v) < 0.95 && !(v.sea && v.groaned !== null && v.fell === null)) choose(v)
    if (!v.wild) haul(v)
    else for (const [part, id, text] of wordsOf(v).marks) if (progress(v) > part) once(v, id, text, 'bad')
    return
  }
  if (v.phase === 'gold') {
    families(v)
    v.food = Math.min(6.5, v.food + 0.03)
    if (v.magma || v.polluted || v.wild) works(v)
    if (v.stays === undefined) adopt(v)
    moveOut(v)
    homes(v)
    // Weather and trouble go on as they always have.
    winter(v)
    burn(v)
    suffer(v)
    season(v)
    if (v.sea) perils(v)
    else if (v.magma) stir(v)
    else if (!v.polluted && !v.wild) sands(v)
    if (v.hour >= v.nextEvent && days < LASTS.gold! - 1.5 && !troubled(v) && !battered(v)) choose(v)
    const part = days / LONG
    // The end waits for a fire to burn out, or a blizzard to pass, but not for long.
    const over = days >= LASTS.gold! + (raging(v) || harsh(v) > 0.4 ? 1.5 : 0) && !(v.wild && v.blaze)
    if (v.sea) { bloom(v, part); if (over) enter(v, 'flood'); return }
    if (v.wild) { tend(v, part); if (over) enter(v, 'build'); return }
    if (v.polluted) { flourish(v, part); if (over) enter(v, 'flood'); return }
    if (v.magma) { glow(v, part); if (over) enter(v, 'flood'); return }
    v.rings = Math.max(0, part - 0.1) * PAVES
    if (part > 0.6) once(v, 'straight', 'The streets are straightened', 'gold', 'ring:3')
    if (part > 1.8) once(v, 'gardens', 'Gardens open to everyone', 'gold', 'ring:5')
    if (part > 4.6) once(v, 'golden', 'The golden age', 'gold', 'ring:last')
    if (days > LASTS.gold! - 0.8) once(v, 'clouds', 'Dark clouds in the west', 'water')
    if (over) enter(v, 'flood')
    return
  }
  // The last of the snow and the fires.
  burn(v)
  winter(v)
  if (v.cold && v.hour >= v.cold.to) v.cold = null
  if (v.wild) {
    if (v.phase === 'flood') { const long = v.wild.end === 'fire' ? 4 : 4.5; fall(v, days / long); if (days >= long) enter(v, 'after') } else if (v.wild.end === 'fire') { v.food = Math.max(v.food, 3); families(v); homes(v); works(v); rebuild(v, days) } else abandon(v, days)
    return
  }
  if (v.polluted) {
    if (v.phase === 'flood') { erupt(v, days / LASTS.flood!); if (days >= LASTS.flood!) enter(v, 'after') } else { settle(v, days); replant(v, days) }
    return
  }
  if (v.magma) {
    if (v.phase === 'flood') { dim(v, days / LASTS.flood!); if (days >= LASTS.flood!) enter(v, 'after') }
    else { v.magma.gloom = 1; wander(v, days) }
    return
  }
  if (v.sea) {
    if (v.phase === 'flood') {
      v.sea.dry = days / LASTS.flood!
      if (v.sea.dry > 0.55) once(v, 'aground', 'The boats lie on the sand', 'sad', 'aground')
      if (v.sea.dry > 0.8) once(v, 'smoke', 'The mountain is smoking', 'bad')
    } else {
      v.sea.dry = 1
      if (days > 0.45) once(v, 'leave', 'Most leave to find green land', 'sad', 'leave')
      leave(v, days)
      return
    }
    if (days >= LASTS[v.phase]!) enter(v, 'after')
    return
  }
  if (v.phase === 'flood') {
    const f = days / LASTS.flood!
    v.water = Math.max(0, (f - 0.12) / 0.88)
    if (f > 0.5) once(v, 'rain', 'The rain will not stop', 'water')
    if (f > 0.3) once(v, 'flee', 'They climb the pyramid', 'sad', 'climb')
    if (f > 0.8) once(v, 'rafts', 'They lash rafts together', 'good', 'raft')
    // The water takes most of them.
    if (f > 0.4) { const people = living(v).filter((p) => !v.saved.includes(p.id)); if (people.length) reap(v, people, f > 0.97 ? people.length : people.length * 0.034 + 0.2, 'water') }
  }
  if (v.phase === 'after') {
    if (days > 1.2) once(v, 'next', 'The age of water', 'water')
    return
  }
  if (days >= LASTS[v.phase]!) enter(v, PHASES[PHASES.indexOf(v.phase) + 1])
}
/** The golden age on the water: the town is taken up, and gardens are laid in its place. */
function bloom(v: Valley, part: number) {
  v.rings = Math.max(0, part - 0.1) * BRISK
  if (part > 0.4) once(v, 'planks', 'The old planks come up', 'gold', 'lifted')
  if (part > 1) once(v, 'isles', 'They plant gardens on the sea', 'gold', 'isles:3')
  if (part > 4) once(v, 'bridges', 'Bridges join the gardens', 'gold', 'spans:4')
  if (part > 6) once(v, 'golden', 'A garden on the sea', 'gold', 'isles:all')
}
/** They plow the rich ground a lake leaves behind. */
function replant(v: Valley, days: number) {
  if (v.polluted!.drains === null || days % 2 || days < 4 || days > 11) return
  const cells = newBed(v)
  if (!cells) return
  v.farms.push({ cells, canal: -1, reach: 0, opened: v.hour, sown: v.hour, ripens: ROUND * 0.6, turn: noise(v.seed, 'turn', days), weeds: false })
}
/** True once the next age is ready to take over. */
export const over = (v: Valley) => v.phase === 'after' && v.hour - v.since > (v.wild ? LONGEST(v) : v.polluted ? (v.polluted.drains === null ? SETTLES.water : SETTLES.green) : LASTS.after!) * DAY
export type { Cell, Plot }
