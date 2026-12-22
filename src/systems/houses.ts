import { clearSite, door, houseById, mainHouse, members, ruin, settle, site, soundness, standing, tilesOfHouse, underWater } from '../core/houses'
import { walkable } from '../core/path'
import { defineSystem } from '../core/registry'
import { rng } from '../core/rng'
import { days, hours } from '../core/time'
import type { House, Person, World } from '../core/types'
import { H, HEARTH, W, age, alive, announce, at, dist, height, inMap, kind, present, season, stage, waterLevel } from '../core/world'

/** One more than the wall can show, so there is usually a face for every frame. */
const CROWDED = 7
/** Fewer than this, and the main house feels empty. */
const QUIET = 5
/** Loss of condition per hour. */
const WEAR = 1 / (24 * 13)
const EMPTY = 1 / (24 * 8)
const SOAKED = 1 / (24 * 3)

/**
 * Picks a place to build. People like to be near the fire and the water, but
 * above the highest flood that anyone alive remembers. Nobody remembers for long.
 */
function chooseSite(w: World, width: 2 | 4): { x: number; y: number } | null {
  const known = Math.max(9, ...w.people.map((p) => p.highWater))
  const r = rng(w, 'site')
  let best: { x: number; y: number } | null = null
  let top = -Infinity
  for (let y = 5; y < H - 3; y++) {
    for (let x = 1; x < W - width; x++) {
      const spot = { x, y, w: width } as House
      const tiles = tilesOfHouse(spot)
      if (tiles.some((i) => !'.Tts'.includes(kind(w, i)) || height[i] < known + 0.5)) continue
      const d = door(spot)
      if (!inMap(d.x, d.y) || !'.#Tts'.includes(kind(w, at(d.x, d.y))) || height[at(d.x, d.y)] < known + 0.5) continue
      if (w.houses.some((h) => x < h.x + h.w + 1 && x + width + 1 > h.x && y < h.y + 4 && y + 4 > h.y)) continue
      const away = dist({ x: x + width / 2, y: y + 1 }, HEARTH)
      if (away < 4 || away > 15) continue
      const low = Math.min(...tiles.map((i) => height[i]))
      const score = -Math.abs(away - 7) * 0.5 - low * 0.35 - tiles.filter((i) => kind(w, i) === 'T').length * 0.3 + r() * 3
      if (score > top) { top = score; best = { x, y } }
    }
  }
  return best
}

function begin(w: World, width: 2 | 4): boolean {
  const spot = chooseSite(w, width)
  if (!spot) return false
  const h: House = { id: w.nextId++, ...spot, w: width, built: 0, begun: w.time, finished: 0, condition: 1, ruined: false, emptySince: null, flooded: false, style: 1 + (w.nextId % 2), path: [] }
  w.houses.push(h)
  clearSite(w, h)
  announce(w, { text: width === 4 ? 'A great house is begun' : 'A new house is begun', kind: 'good', importance: 1 })
  return true
}

/** The youngest couple at home, with their small children. */
function leavers(w: World): Person[] {
  const home = members(w, w.mainHouse)
  const pair = home
    .filter((p) => p.spouse !== null && home.some((o) => o.id === p.spouse) && age(p, w) < days(23))
    .sort((a, b) => b.born - a.born)[0]
  if (pair) {
    const two = [pair, alive(w, pair.spouse)!]
    const small = home.filter((p) => ['baby', 'child'].includes(stage(p, w)) && two.some((o) => p.kin.includes(o.id)))
    return [...two, ...small]
  }
  const grown = home.filter((p) => stage(p, w) === 'adult' && age(p, w) > days(16) && !p.bond).sort((a, b) => b.born - a.born)[0]
  return grown && home.length > CROWDED + 1 ? [grown] : []
}

const vacant = (w: World) =>
  w.houses.filter((h) => standing(h) && h.id !== w.mainHouse && !members(w, h.id).length && !underWater(w, h) && h.condition > 0.3).sort((a, b) => b.condition - a.condition)[0]

defineSystem({
  id: 'houses',
  order: 45,
  init(w) { w.modules.houses ??= { nextPlan: w.time + days(1) } },
  tick(w) {
    if (w.time % 60) return
    const d = w.modules.houses

    for (const h of [...w.houses]) {
      if (h.ruined) {
        // The record goes when the forest has covered the last of it.
        if (!tilesOfHouse(h).some((i) => kind(w, i) === 'R')) w.houses = w.houses.filter((o) => o !== h)
        continue
      }
      const wet = underWater(w, h)
      if (h.built < 1) {
        if (wet && h.built > 0) h.built = Math.max(0, h.built - 0.01)
        continue
      }
      const people = members(w, h.id)
      if (people.length) h.emptySince = null
      else h.emptySince ??= w.time
      if (wet && !h.flooded) {
        const p = people.find((o) => stage(o, w) !== 'baby')
        announce(w, { text: h.id === w.mainHouse ? 'The main house is flooded!' : p ? `${p.name}'s house is flooded` : 'An empty house floods', short: 'A house is flooded', kind: 'water', importance: people.length ? 3 : 1 })
        for (const o of people) o.plan = []
      }
      h.flooded = wet
      h.condition = Math.min(h.condition, soundness(h, w)) - (wet ? SOAKED : people.length ? WEAR : EMPTY)
      if (h.condition <= 0) {
        ruin(w, h)
        announce(w, { text: people.length ? 'A house has collapsed!' : 'An old house falls down', kind: people.length ? 'fire' : 'death', importance: people.length ? 3 : 1 })
      }
    }

    // If the main house is lost or empty, the fullest household takes its place on the wall.
    if (!standing(mainHouse(w)) || !members(w, w.mainHouse).length) {
      const next = w.houses.filter((h) => standing(h)).sort((a, b) => members(w, b.id).length - members(w, a.id).length || a.id - b.id)[0]
      if (next && next.id !== w.mainHouse) {
        const lost = members(w, w.mainHouse)
        w.mainHouse = next.id
        settle(w, lost, next)
      }
    }
    // Nobody is left without a household.
    for (const p of w.people) if (!houseById(w, p.household)) p.household = w.mainHouse

    if (w.time < d.nextPlan || !present(w).length) return
    d.nextPlan = w.time + hours(5)
    const main = mainHouse(w)
    const home = members(w, w.mainHouse)

    // A quiet main house calls a smaller household home.
    if (standing(main) && home.length < QUIET) {
      const back = w.houses.filter((h) => h.id !== main.id && members(w, h.id).length && members(w, h.id).length + home.length <= CROWDED).sort((a, b) => members(w, a.id).length - members(w, b.id).length)[0]
      if (back) {
        const people = members(w, back.id)
        settle(w, people, main)
        const p = people.find((o) => stage(o, w) !== 'baby') ?? people[0]
        announce(w, { text: `${p.name} comes home`, kind: 'good', importance: 2 })
        return
      }
    }
    const leaving = home.length > CROWDED ? leavers(w) : []
    const going = home.length - leaving.length >= QUIET - 1 ? leaving : []
    if (going.length) {
      const free = vacant(w)
      if (free) {
        settle(w, going, free)
        const names = going.slice(0, 2).filter((p) => stage(p, w) !== 'baby').map((p) => p.name)
        announce(w, { text: `${names.join(' and ')} move out`.replace(/^(\w+) move/, '$1 moves'), short: `${names[0]} moves out`, kind: 'good', importance: 2 })
        return
      }
    }

    if (site(w) || season(w) === 'winter' || waterLevel(w) > 12.5) return
    const count = w.houses.filter((h) => standing(h)).length
    const r = rng(w, 'plans')
    if (!count) begin(w, 2)
    else if (going.length && count < 4) begin(w, 2)
    else if (standing(main) && count < 4 && ((main.w === 2 && w.time - main.finished > days(9) && r.chance(0.12)) || soundness(main, w) < 0.45)) begin(w, 4)
  },
})

/** Called when building ends: a great house becomes the family's home. */
export function movedIn(w: World, h: House) {
  const main = mainHouse(w)
  if (h.w === 4 || !standing(main)) {
    const people = members(w, w.mainHouse)
    w.mainHouse = h.id
    settle(w, people, h)
  }
}
