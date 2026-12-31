import { describe, expect, it } from 'vitest'
import { Crew } from '../src/city/crew'
import { houseKey } from '../src/city/keys'
import { cityOf, lotOf } from '../src/city/golden'
import { Sailors } from '../src/city/sailors'
import { DAY, LASTS, TROUBLE, living, newGreenValley, newMagmaValley, newPollutedValley, newSeaValley, newValley, sound, step, type Valley } from '../src/city/sim'

const AGES = { land: newValley, water: newSeaValley, magma: newMagmaValley, polluted: newPollutedValley, green: newGreenValley }
const until = (v: Valley, done: (v: Valley) => boolean) => { while (!done(v)) step(v); return v }
const golden = (make: (seed: number) => Valley, seed: number, days = 0) => until(until(make(seed), (v) => v.phase === 'gold'), (v) => v.hour - v.since >= days * DAY)
/** The houses the golden city is meant to have by now, and how many of them stand. */
const standing = (v: Valley) => v.houses.filter((h) => h.burning === undefined && !h.worn && (lotOf(v, h.plot) || v.stays!.includes(h.plot))).length

describe('the golden age', () => {
  for (const [age, make] of Object.entries(AGES)) it(`has weather and trouble in the age of ${age}, and never loses much more than a third`, () => {
    let trouble = 0
    for (let seed = 1; seed <= 6; seed++) {
      const v = golden(make, seed, 7.9)
      const before = v.seen.length
      let most = 0
      while (v.phase === 'gold') {
        step(v)
        most = Math.max(most, standing(v))
        expect(standing(v), `seed ${seed}, hour ${v.hour - v.since}`).toBeGreaterThanOrEqual(Math.floor(most * 0.62))
        expect(v.empty).toBeNull()
        if (v.phase === 'gold') expect(v.hour - v.since).toBeLessThan((LASTS.gold! + 6) * DAY)
      }
      trouble += v.seen.length - before
      expect(living(v).length).toBeGreaterThan(40)
    }
    expect(trouble).toBeGreaterThan(5)
  }, 120000)

  it('builds again what has burnt, by hand', () => {
    const v = golden(newValley, 3, 9)
    const crew = new Crew()
    crew.catchUp(v, cityOf(v))
    TROUBLE.fire(v)
    v.nextEvent = Infinity
    const hit = v.houses.find((h) => h.burning !== undefined)!
    expect(lotOf(v, hit.plot)).toBeDefined()
    for (let n = 0; n < 6 * DAY; n++) { step(v); for (let k = 0; k < 20; k++) crew.update(v, 0.05, cityOf(v)) }
    const again = v.houses.find((h) => h.plot === hit.plot)!
    expect(again.since).toBeGreaterThan(hit.since)
    expect(crew.house(houseKey(again.plot, again.since))).toBe(1)
  })

  it('lays the streets again after high water', () => {
    const v = golden(newValley, 4, 9)
    const crew = new Crew()
    const g = cityOf(v)
    crew.catchUp(v, g)
    TROUBLE.flood(v)
    v.nextEvent = Infinity
    let torn = 0
    for (let n = 0; n < 9 * DAY; n++) { step(v); for (let k = 0; k < 20; k++) crew.update(v, 0.05, g); torn = Math.max(torn, (v.broken ?? []).filter(([i]) => !crew.golden(i)).length) }
    expect(torn).toBeGreaterThan(2)
    expect((v.broken ?? []).every(([i]) => crew.golden(i))).toBe(true)
  })

  it('weaves the gardens whole again after a waterspout', () => {
    const v = golden(newSeaValley, 1, 9)
    const crew = new Sailors()
    crew.catchUp(v)
    TROUBLE.spout(v)
    v.nextEvent = Infinity
    let worst = 1
    const whole = () => v.sea!.turns.reduce((m, _, n) => Math.min(m, crew.isle(n)[0] || 1), 1)
    for (let n = 0; n < 9 * DAY; n++) { step(v); for (let k = 0; k < 20; k++) crew.update(v, 0.05); worst = Math.min(worst, whole()) }
    expect(worst).toBeLessThan(1)
    expect(worst).toBeGreaterThan(0.5)
    expect(whole()).toBe(1)
  })

  it('moves everyone out of the old town, and into the new one', () => {
    for (const make of [newValley, newSeaValley, newMagmaValley]) {
      const v = golden(make, 2, 20)
      expect(sound(v).every((h) => lotOf(v, h.plot))).toBe(true)
      expect(living(v).filter((p) => !v.houses.some((h) => h.plot === p.home)).length).toBeLessThan(living(v).length * 0.1)
    }
  })
})
