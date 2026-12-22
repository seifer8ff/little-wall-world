import { clearSite, door, homeless, houseById, middle, mainHouse, members, ruin, settle, site, soundness, standing, tilesOfHouse, underWater } from '../core/houses'
import { walkable } from '../core/path'
import { defineSystem } from '../core/registry'
import { rng } from '../core/rng'
import { days, hours } from '../core/time'
import type { House, Person, World } from '../core/types'
import { H, HEARTH, W, age, alive, announce, at, dist, height, inMap, kind, modified, present, season, situation, stage, waterLevel } from '../core/world'

/** One more than the wall can show, so there is usually a face for every frame. */
const CROWDED = 7
/** The style of house built from mud when there is no rain. */
export const ADOBE = 9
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
function chooseSite(w: World, width: 2 | 4, flip: boolean, water?: number): { x: number; y: number } | null {
  const known = water ?? Math.max(9, ...w.people.map((p) => p.highWater))
  const r = rng(w, 'site')
  const past: { x: number; y: number }[] = w.modules.houses.past ?? []
  let best: { x: number; y: number } | null = null
  let top = -Infinity
  for (let y = 5; y < H - 3; y++) {
    for (let x = 1; x < W - width; x++) {
      const spot = { x, y, w: width, flip } as House
      // Nobody sleeps well at the foot of the volcano.
      if (x + width > 24 && y < 8) continue
      const tiles = tilesOfHouse(spot)
      if (tiles.some((i) => !'.Ttsu'.includes(kind(w, i)) || height[i] < known + 0.5)) continue
      const d = door(spot)
      if (!inMap(d.x, d.y) || !'.#Ttsu'.includes(kind(w, at(d.x, d.y))) || height[at(d.x, d.y)] < known + 0.5) continue
      if (w.houses.some((h) => x < h.x + h.w + 1 && x + width + 1 > h.x && y < h.y + 4 && y + 4 > h.y)) continue
      const away = dist({ x: x + width / 2, y: y + 1 }, HEARTH)
      if (away < 4 || away > 15) continue
      const low = Math.min(...tiles.map((i) => height[i]))
      const score = -Math.abs(away - 7) * 0.5 - low * 0.35 - tiles.filter((i) => kind(w, i) === 'T').length * 0.3 + r() * 4.5
        // A new house wants a new view, not the last one's foundations.
        - past.reduce((n, o) => n + Math.max(0, 5 - Math.abs(o.x - x) - Math.abs(o.y - y)), 0) * 0.9
      if (score > top) { top = score; best = { x, y } }
    }
  }
  return best
}

function begin(w: World, width: 2 | 4): boolean {
  // When memory rules out every place, people settle for ordinary caution.
  const r = rng(w, 'begin')
  const flip = width === 4 && r.chance(0.5)
  const spot = chooseSite(w, width, flip) ?? chooseSite(w, width, flip, 11)
  if (!spot) return false
  const h: House = { id: w.nextId++, ...spot, w: width, built: 0, begun: w.time, finished: 0, condition: 1, ruined: false, emptySince: null, flooded: false, style: situation(w, 'drought') > 0 ? ADOBE : r.int(5), flip, path: [] }
  w.houses.push(h)
  const d = w.modules.houses
  d.past = [...(d.past ?? []), { x: h.x, y: h.y }].slice(-5)
  clearSite(w, h)
  announce(w, { text: width === 4 ? 'A great house is begun' : 'A new house is begun', kind: 'good', importance: homeless(w) ? 2 : 1, at: middle(h) })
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
        announce(w, { text: h.id === w.mainHouse ? 'The main house is flooded!' : p ? `${p.name}'s house is flooded` : 'An empty house floods', short: 'A house is flooded', kind: 'water', importance: people.length ? 3 : 1, who: p && h.id !== w.mainHouse ? [p.id] : undefined, at: middle(h) })
        for (const o of people) o.plan = []
      }
      h.flooded = wet
      const wear = modified(w, 'wear')
      if (wear > 0) h.condition = Math.min(h.condition, soundness(h, w)) - wear * (wet ? SOAKED : people.length ? WEAR : EMPTY)
      if (h.condition <= 0) {
        ruin(w, h)
        announce(w, { text: people.length ? 'A house has collapsed!' : 'An old house falls down', kind: people.length ? 'fire' : 'death', importance: people.length ? 3 : 1, at: middle(h) })
      }
    }

    // If nobody is left in the main family, the fullest household takes its place on the wall.
    // A family that only lost its house keeps its place, and sleeps outside until it has another.
    if (!members(w, w.mainHouse).length) {
      const next = w.houses.filter((h) => standing(h)).sort((a, b) => members(w, b.id).length - members(w, a.id).length || a.id - b.id)[0]
      if (next) w.mainHouse = next.id
    }
    // Nobody is left without a household.
    for (const p of w.people) if (!houseById(w, p.household)) p.household = w.mainHouse

    if (!homeless(w)) d.lost = null
    else {
      if (d.lost == null) {
        d.lost = w.time
        announce(w, { text: 'No roof tonight', kind: 'fire', importance: 2, at: HEARTH })
      }
      // Once the ground has cooled, everyone turns to building.
      if (w.time - d.lost > hours(26) && !site(w) && !situation(w, 'danger') && waterLevel(w) < 14) begin(w, 2)
      return
    }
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
        announce(w, { text: `${p.name} comes home`, kind: 'good', importance: 2, who: [p.id], at: middle(main) })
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
        announce(w, { text: `${names.join(' and ')} move out`.replace(/^(\w+) move/, '$1 moves'), short: `${names[0]} moves out`, kind: 'good', importance: 2, who: going.slice(0, 2).map((p) => p.id), at: middle(free) })
        return
      }
    }

    if (site(w) || season(w) === 'winter' || waterLevel(w) > 12.5) return
    const count = w.houses.filter((h) => standing(h)).length
    const r = rng(w, 'plans')
    if (going.length && count < 4) begin(w, 2)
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
