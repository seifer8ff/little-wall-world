import { Crew } from '../src/city/crew'
import { Diggers } from '../src/city/diggers'
import { Glaziers } from '../src/city/glaziers'
import { Sailors } from '../src/city/sailors'
import { DAY, ageOf, newGreenValley, newMagmaValley, newPollutedValley, newSeaValley, newValley, over, step, type Valley } from '../src/city/sim'
import { Wardens } from '../src/city/wardens'
import { lull } from '../src/city/winter'

/** What every test needs: a valley of any age, the people in it, and a way to run them both. */
export const AGES = { land: newValley, water: newSeaValley, magma: newMagmaValley, polluted: newPollutedValley, green: newGreenValley }
const PEOPLE = { land: Crew, water: Sailors, magma: Diggers, polluted: Glaziers, green: Wardens }
/** Somebody to do the work in this valley. Every age has the same things to say about them. */
export const crewOf = (v: Valley) => new PEOPLE[ageOf(v)]() as Crew
export const seedsTo = (n: number) => Array.from({ length: n }, (_, k) => k + 1)
/** Hour by hour, until this is true, or for more than a year of days. */
export const run = (v: Valley, until: (v: Valley) => boolean, each: (v: Valley) => void = () => {}) => { for (let n = 0; n < 420 * DAY && !until(v); n++) { step(v); each(v) } return v }
/** Runs a valley and its people together, as the page does. */
export function watch<T extends { exact: number | null; update(v: Valley, dt: number): void }>(v: Valley, crew: T, hours: number, look: (c: T) => void = () => {}, until: () => boolean = () => false): T {
  let part = 0
  for (let t = 0; t < hours && !over(v) && !until();) {
    const some = 0.23 * lull(v)
    for (t += some, part += some; part >= 1; part--) if (!over(v)) step(v)
    crew.exact = v.hour + part
    crew.update(v, 0.05)
    look(crew)
  }
  return crew
}
