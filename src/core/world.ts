import { HEIGHTS, KINDS } from '../content/map'
import { fits } from './font'
import { noise } from './rng'
import type { Announcement } from './registry'
import { DAY, HOUR, SEASON, SEASONS, YEAR, days, type Season } from './time'
import type { Cell, News, Person, Stage, World } from './types'

export const W = 35
export const H = 22
export const HOME: Cell = { x: 20, y: 12 }
export const HEARTH: Cell = { x: 21, y: 12 }
export const EDGE: Cell = { x: 34, y: 15 }

export const at = (x: number, y: number) => y * W + x
export const cellOf = (i: number): Cell => ({ x: i % W, y: Math.floor(i / W) })
export const inMap = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H
export const dist = (a: Cell, b: Cell) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

const baseKind = KINDS.join('').split('')
export const height = HEIGHTS.join('').split('').map((c) => parseInt(c, 36))

/* ---- time ---- */
const mod = (a: number, n: number) => ((a % n) + n) % n
export const season = (w: World): Season => SEASONS[Math.floor(w.time / SEASON) % 4]
/** How far through the season we are, 0 to 1. */
export const seasonProgress = (w: World) => (w.time % SEASON) / SEASON
export const yearOf = (w: World) => Math.floor(w.time / YEAR) + 1
/** Local time of day in hours, such as 13.5. */
export const hour = (w: World) => mod(w.startMinute + w.time + w.utcOffset, DAY) / HOUR
const SUN = { spring: [6, 19.5], summer: [5, 21], autumn: [6.5, 18.5], winter: [8, 17] } as const
/** Daylight from 0 to 1, with an hour of dusk and dawn. */
export function daylight(w: World): number {
  const [up, down] = SUN[season(w)]
  const h = hour(w)
  return Math.max(0, Math.min(1, Math.min(h - up, down - h) + 0.5)) * modified(w, 'light')
}

/* ---- the land ---- */
/** What a tile is now. All changes to the land go through setTile. */
export const kind = (w: World, i: number): string => w.tiles[i]?.kind ?? baseKind[i]
export const originalKind = (i: number): string => baseKind[i]
export function setTile(w: World, i: number, k: string | null) {
  if (k === null || k === baseKind[i]) delete w.tiles[i]
  else w.tiles[i] = { kind: k, since: w.time }
}
export function tilesOf(w: World, k: string): number[] {
  const out: number[] = []
  for (let i = 0; i < W * H; i++) if (kind(w, i) === k) out.push(i)
  return out
}
export const waterLevel = (w: World): number => w.modules.water?.level ?? 8
export const isWater = (w: World, i: number) => height[i] < waterLevel(w) && baseKind[i] !== 'd'
/** Water freezes from the edges, a little differently on each tile. */
export const isIce = (w: World, i: number) =>
  isWater(w, i) && (w.modules.water?.ice ?? 0) > 0.15 + 0.55 * noise('ice', i) + 0.3 * Math.max(0, 1 - height[i] / 8)

/* ---- people ---- */
export const LIFE = days(30)
export const age = (p: Person, w: World) => w.time - p.born
const STAGES: [number, Stage][] = [[3, 'baby'], [9, 'child'], [14, 'teen'], [19, 'adult'], [24, 'mature']]
export const stageAt = (minutes: number): Stage => STAGES.find(([d]) => minutes < days(d))?.[1] ?? 'elder'
export const stage = (p: Person, w: World): Stage => stageAt(age(p, w))
export const present = (w: World) => w.people.filter((p) => p.status === 'present')
export const skill = (p: Person, id: string) => p.skills[id] ?? 0
export const learn = (p: Person, id: string, amount: number) => { p.skills[id] = Math.min(1, skill(p, id) + amount * (1.1 - 0.75 * skill(p, id))) }
export const speed = (p: Person, id: string) => 1.35 - 0.6 * skill(p, id)
export const alive = (w: World, id: number | null) => (id === null ? undefined : w.people.find((p) => p.id === id))
export const since = (p: Person, id: string, w: World) => w.time - (p.last[id] ?? -1e9)

/** Tiles that people are already heading for, so two never pick the same one. */
export function claimed(w: World, me: Person): Set<number> {
  const out = new Set<number>()
  for (const p of w.people) if (p !== me) for (const s of p.plan) if (s.claim !== undefined) out.add(s.claim)
  return out
}
export function nearest(from: Cell, tiles: number[], skip?: Set<number>): number | null {
  let best: number | null = null
  let d = Infinity
  for (const i of tiles) {
    if (skip?.has(i)) continue
    const k = dist(from, cellOf(i))
    if (k < d) { d = k; best = i }
  }
  return best
}

/* ---- goods ---- */
export const stock = (w: World, id: string) => w.goods[id] ?? 0
export const addGoods = (w: World, id: string, n: number) => { w.goods[id] = Math.max(0, stock(w, id) + n) }

/* ---- modifiers and situations ---- */
/** A base value with every active modifier applied. The base never changes. */
export function modified(w: World, key: string, base = 1): number {
  let v = base
  for (const m of w.modifiers) if (m.key === key) v = v * m.mul + m.add
  return v
}
/** The urgency of a situation, or 0 if it isn't happening. */
export const situation = (w: World, id: string) =>
  w.situations.reduce((u, s) => (s.id === id && s.until > w.time ? Math.max(u, s.urgency) : u), 0)

/* ---- skills ---- */
/** What each skill makes you. */
export const TRADES: Record<string, string> = { farm: 'farmer', chop: 'woodcutter', fish: 'fisher', build: 'builder', forage: 'forager' }
const LEVELS = [0.25, 0.55, 0.88]
/** 0 to 3: learning, capable, skilled, master. */
export const levelOf = (n: number) => LEVELS.filter((l) => n >= l).length
/** How much more a skilled person brings home. */
export const bounty = (p: Person, id: string) => 1 + 0.12 * levelOf(skill(p, id))

/* ---- news ---- */
export function announce(w: World, a: Announcement) {
  const long = a.text.toUpperCase()
  const text = fits(long) || !a.short ? long : a.short.toUpperCase()
  const n: News = { t: w.time, text, kind: a.kind, importance: a.importance }
  if (a.who?.length) n.who = a.who
  if (a.at) n.at = { x: a.at.x, y: a.at.y }
  w.news.push(n)
  if (w.news.length > 200) w.news.splice(0, w.news.length - 200)
}
