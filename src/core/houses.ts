import { findPath } from './path'
import { days } from './time'
import type { Cell, House, Person, World } from './types'
import { HEARTH, at, cellOf, height, kind, present, setTile, situation, waterLevel } from './world'

export const tilesOfHouse = (h: House): number[] =>
  Array.from({ length: h.w * 2 }, (_, n) => at(h.x + (n % h.w), h.y + Math.floor(n / h.w)))
export const houseAt = (w: World, i: number): House | undefined => {
  const { x, y } = cellOf(i)
  return w.houses.find((h) => x >= h.x && x < h.x + h.w && y >= h.y && y < h.y + 2)
}
export const door = (h: House): Cell => ({ x: h.x + (h.flip ? 3 : 1), y: h.y + 2 })
export const houseById = (w: World, id: number) => w.houses.find((h) => h.id === id)
export const standing = (h?: House): h is House => !!h && h.built >= 1 && !h.ruined
export const mainHouse = (w: World) => houseById(w, w.mainHouse)
export const members = (w: World, id: number) => w.people.filter((p) => p.household === id)
export const underWater = (w: World, h: House) => tilesOfHouse(h).some((i) => height[i] < waterLevel(w))
export const site = (w: World) => w.houses.find((h) => h.built < 1 && !h.ruined)

/** The best a house can be repaired to. Even good houses don't last forever. */
export const soundness = (h: House, w: World) => Math.max(0, Math.min(1, 1 - (w.time - h.finished - days(20)) / days(55)))

export const middle = (h: House): Cell => ({ x: h.x + h.w / 2 - 0.5, y: h.y + 1 })
/** Whether the main family has lost its house. */
export const homeless = (w: World) => !standing(mainHouse(w)) && members(w, w.mainHouse).length > 0

/**
 * Where someone sleeps tonight: their own house, or any dry one. Null means outside.
 * The main family stays together by the fire rather than split up among relatives.
 */
export function shelter(w: World, p: Person): House | null {
  if (situation(w, 'danger')) return null
  if (p.household === w.mainHouse && !standing(mainHouse(w))) return null
  const dry = (h?: House) => standing(h) && !underWater(w, h)
  const own = houseById(w, p.household)
  if (dry(own)) return own!
  const main = mainHouse(w)
  return dry(main) ? main! : w.houses.find((h) => dry(h)) ?? null
}

/** Moves people into a house, babies in arms. */
export function settle(w: World, people: Person[], h: House) {
  for (const p of people) {
    p.household = h.id
    p.plan = []
  }
  h.emptySince = null
}

export function clearSite(w: World, h: House) {
  for (const i of tilesOfHouse(h)) {
    if (kind(w, i) === 'T') w.goods.wood = (w.goods.wood ?? 0) + 2
    setTile(w, i, 'B')
  }
  const d = at(door(h).x, door(h).y)
  if (kind(w, d) !== '#') setTile(w, d, '.')
}
export function finish(w: World, h: House) {
  h.built = 1
  h.finished = w.time
  h.condition = 1
  h.emptySince = w.time
  for (const i of tilesOfHouse(h)) setTile(w, i, 'H')
  // People walk to the fire so often that a path appears.
  const start = at(door(h).x, door(h).y)
  for (const c of [door(h), ...(findPath(w, door(h), HEARTH, true) ?? [])]) {
    const i = at(c.x, c.y)
    if (i === start ? kind(w, i) !== '#' : '.tsu'.includes(kind(w, i))) { setTile(w, i, '#'); h.path.push(i) }
  }
}
/** A house falls: its people go to the main house, and the forest starts to take it back. */
export function ruin(w: World, h: House) {
  h.ruined = true
  h.condition = 0
  for (const i of tilesOfHouse(h)) if (kind(w, i) === 'H' || kind(w, i) === 'B') setTile(w, i, 'R')
  for (const i of h.path) if (kind(w, i) === '#') setTile(w, i, null)
  h.path = []
  for (const p of present(w)) if (p.inside && tilesOfHouse(h).length && at(p.x, p.y) === at(door(h).x, door(h).y)) { p.inside = false; p.plan = [] }
  if (h.id !== w.mainHouse) for (const p of members(w, h.id)) { p.household = w.mainHouse; p.plan = [] }
}
