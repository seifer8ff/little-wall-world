import { systemsInOrder } from './registry'
import { DAY } from './time'
import type { World } from './types'

export const VERSION = 2
/** Upgrades from version N to N+1. Never edit an old one: families depend on it. */
const upgrades: Record<number, (w: any) => void> = {
  // The first families lived in six fixed places, in a house drawn on the map.
  1(w) {
    w.frames = w.slots.map((s: any) => ({ person: s.person, until: s.vacantUntil }))
    delete w.slots
    w.mainHouse = w.nextId++
    const age = 12 * DAY
    w.houses = [{ id: w.mainHouse, x: 19, y: 10, w: 2, built: 1, begun: w.time - age, finished: w.time - age, condition: 0.8, ruined: false, emptySince: null, flooded: false, style: 0, path: [] }]
    for (const i of [369, 370, 404, 405]) w.tiles[i] = { kind: 'H', since: w.time }
    for (const p of w.people) {
      delete p.slot
      Object.assign(p, { household: w.mainHouse, kin: [-1], spouse: null, bond: null, highWater: 11, grown: '', levels: {}, plan: [], behavior: null })
    }
    delete w.modules.family
  },
}

export const toText = (w: World) => JSON.stringify(w)

export function fromText(text: string): World {
  const w = JSON.parse(text)
  if (typeof w?.version !== 'number' || !Array.isArray(w.people)) throw new Error('This is not a saved valley.')
  if (w.version > VERSION) throw new Error('This valley was saved by a newer version.')
  while (w.version < VERSION) { upgrades[w.version](w); w.version++ }
  return prepare(w)
}
/** Lets every system fill in data that this world doesn't have yet. */
export function prepare(w: World): World {
  for (const s of systemsInOrder()) s.init?.(w)
  return w
}
