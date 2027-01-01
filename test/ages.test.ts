import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fromText, toText } from '../src/city/real'
import { stateOf } from '../src/city/side'
import { DAY, TROUBLE, living, over, step, threat } from '../src/city/sim'
import { AGES, crewOf, run } from './ages'

/** Each button for trouble on the page, and the ages it's there for. */
const buttons = [...readFileSync('index.html', 'utf8').matchAll(/data-trouble="(\w+)"(?: data-only="([\w ]+)")?/g)].map(([, id, only]) => ({ id, only: only?.split(' ') }))

describe('in every age', () => {
  for (const [age, make] of Object.entries(AGES)) {
    it(`the danger and the mood of every hour can be told: ${age}`, () => { run(make(3), (v) => { threat(v); for (const p of living(v)) stateOf(v, p); return over(v) }) }, 60_000)

    it(`a valley saved in the middle of anything goes on just the same: ${age}`, () => {
      const same = (v: ReturnType<typeof make>, hours: number, what: string) => {
        const w = fromText(toText({ valley: v, zero: 0 })).valley
        v.news = []
        w.news = []
        for (let n = 0; n < hours && !over(v); n++) { step(v); step(w) }
        expect(JSON.stringify(w), what).toBe(JSON.stringify(v))
      }
      const start = toText({ valley: run(make(4), (v) => v.houses.length >= 6 && living(v).length > 20 && v.empty === null && !threat(v)), zero: 0 })
      same(fromText(start).valley, 100 * DAY, 'nothing')
      const troubles = buttons.filter((b) => TROUBLE[b.id] && (!b.only || b.only.includes(age)))
      expect(troubles.length).toBeGreaterThan(4)
      for (const { id } of troubles) {
        const v = fromText(start).valley
        TROUBLE[id](v)
        for (let n = 0; n < 20; n++) step(v)
        same(v, 200, id)
      }
    }, 120_000)
  }
})

describe('waiting for the end of an age', () => {
  for (const age of Object.keys(AGES) as (keyof typeof AGES)[]) it(`nobody in the age of ${age} just stands there`, () => {
    const v = run(AGES[age](2), (o) => o.phase === 'after')
    const crew = crewOf(v)
    crew.slow = 202
    let [idle, all] = [0, 0]
    // An hour on the wall, looked at now and then.
    for (let n = 0, part = 0; n < 7200; n++) {
      for (part += 0.5 / 225; part >= 1; part--) step(v)
      crew.update(v, 0.5)
      if (n % 20) continue
      for (const w of crew.workers) if (!w.hidden) { all++; if (!w.path.length && !w.working && !w.chore && !w.timber) idle++ }
    }
    expect(all).toBeGreaterThan(0)
    expect(idle / all).toBeLessThan(0.1)
  }, 60_000)
})
