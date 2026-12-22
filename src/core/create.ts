import { VERSION, prepare } from './save'
import { SEASON } from './time'
import type { World } from './types'

/** Every valley begins in its first autumn, with the harvest ready. */
export const START = 2 * SEASON

/** `minute` is real time in minutes since 1970, and `utcOffset` is the local time zone. */
export function createWorld(seed: number, minute: number, utcOffset: number): World {
  return prepare({
    version: VERSION, seed, startMinute: minute - START, utcOffset, time: START, nextId: 1,
    people: [], frames: [], houses: [], mainHouse: 0, goods: {}, crops: {}, tiles: {}, graves: [], actors: [],
    modifiers: [], situations: [], news: [],
    events: { active: [], last: {}, nextCheck: START + 240 }, modules: {},
  })
}
