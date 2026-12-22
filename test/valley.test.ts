import { describe, expect, it } from 'vitest'
import { NAMES } from '../src/content/names'
import { fits } from '../src/core/font'
import { createWorld, fromText, tick, toText } from '../src/core/index'
import { behaviors, events, systems } from '../src/core/registry'
import { days, YEAR } from '../src/core/time'
import type { World } from '../src/core/types'
import { H, W, addGoods, announce, at, modified, present, stage } from '../src/core/world'
import { startEvent } from '../src/systems/director'
import { die } from '../src/systems/family'

const START = 29_800_000
const run = (w: World, minutes: number, each?: (w: World) => void) => {
  for (let n = 0; n < minutes; n++) { tick(w); each?.(w) }
  return w
}
const fresh = (seed = 1) => createWorld(seed, START, -480)

describe('the same save always has the same future', () => {
  it('repeats exactly', () => {
    expect(toText(run(fresh(), days(6)))).toBe(toText(run(fresh(), days(6))))
  })
  it('is not changed by saving and loading along the way', () => {
    const straight = run(fresh(5), days(4))
    let w = fresh(5)
    for (let n = 0; n < 16; n++) w = fromText(toText(run(w, days(4) / 16)))
    expect(toText(w)).toBe(toText(straight))
  })
  it('differs between seeds', () => {
    expect(toText(run(fresh(1), 500))).not.toBe(toText(run(fresh(2), 500)))
  })
})

describe('family life', () => {
  it('begins with six people of different ages', () => {
    const w = fresh()
    expect(w.people).toHaveLength(6)
    expect(new Set(w.people.map((p) => stage(p, w))).size).toBeGreaterThanOrEqual(5)
  })
  it('stays healthy and staggered for 25 years', () => {
    const w = fresh(3)
    let varied = 0
    let samples = 0
    let deaths = 0
    run(w, 25 * YEAR, (v) => {
      if (v.time % 1440) return
      samples++
      if (new Set(present(v).map((p) => stage(p, v))).size >= 4) varied++
      expect(present(v).length).toBeGreaterThanOrEqual(4)
      deaths = Math.max(deaths, v.graves.length)
      expect(v.tiles && Object.keys(v.tiles).length).toBeLessThan(200)
    })
    expect(varied / samples).toBeGreaterThan(0.85)
    expect(deaths).toBeGreaterThan(10)
  }, 120_000)
  it('answers an early death with a stranger of the same age', () => {
    const w = run(fresh(), 100)
    const p = w.people.find((o) => stage(o, w) === 'adult')!
    die(w, p)
    expect(w.people).toHaveLength(5)
    run(w, days(1.5))
    const next = w.people.find((o) => o.slot === p.slot)!
    expect(next.id).not.toBe(p.id)
    expect(w.news.some((n) => n.text.includes('JOINS') || n.text.includes('ARRIVES'))).toBe(true)
    expect(Math.abs(next.born - p.born)).toBeLessThan(days(2))
  })
  it('feels real hunger when there is no food', () => {
    const w = fresh()
    run(w, days(3), (v) => { v.goods.grain = 0; v.goods.fish = 0; for (const p of v.people) p.carry = {} })
    expect(present(w).some((p) => p.health < 1)).toBe(true)
  })
  it('the valley is settled again even if everyone dies', () => {
    const w = run(fresh(), 60)
    for (const p of [...w.people]) die(w, p)
    run(w, days(2))
    expect(present(w)).toHaveLength(6)
    expect(present(w).some((p) => ['adult', 'mature'].includes(stage(p, w)))).toBe(true)
  })
  it('nobody ever freezes in place or leaves the map', () => {
    const w = fresh(8)
    const still = new Map<number, number>()
    run(w, days(10), (v) => {
      for (const p of present(v)) {
        expect(p.x >= 0 && p.x < W && p.y >= 0 && p.y < H).toBe(true)
        still.set(p.id, p.plan.length || p.behavior ? 0 : (still.get(p.id) ?? 0) + 1)
        expect(still.get(p.id)).toBeLessThan(5)
      }
    })
  }, 60_000)
})

describe('modules', () => {
  it('every behavior and event can be loaded', () => {
    expect(systems.all().length).toBeGreaterThan(4)
    expect(behaviors.all().length).toBeGreaterThan(9)
  })
  it('every event ends and leaves nothing behind', () => {
    for (const e of events.all()) {
      const w = run(fresh(2), days(1))
      w.events.active = []
      w.actors = []
      startEvent(w, e.id)
      const longest = e.phases.reduce((n, p) => n + p.lasts, 0)
      run(w, longest * 2 + 30, (v) => { v.events.nextCheck = Infinity })
      expect(w.events.active.filter((a) => a.id === e.id), e.id).toHaveLength(0)
      expect(w.modifiers.filter((m) => m.source === e.id), e.id).toHaveLength(0)
      expect(w.actors.filter((a) => a.event === e.id), e.id).toHaveLength(0)
    }
  })
  it('modifiers stack and expire without touching the base value', () => {
    const w = fresh()
    w.modifiers.push({ key: 'k', mul: 0.5, add: 0, until: w.time + 5, source: 'a' }, { key: 'k', mul: 0.5, add: 0, until: w.time + 10, source: 'b' })
    expect(modified(w, 'k', 8)).toBe(2)
    run(w, 6)
    expect(modified(w, 'k', 8)).toBe(4)
    run(w, 6)
    expect(modified(w, 'k', 8)).toBe(8)
  })
})

describe('messages', () => {
  it('fit the bar even with the widest names', () => {
    for (const name of [...NAMES.f, ...NAMES.m]) {
      expect(name.length).toBeLessThanOrEqual(8)
      for (const t of [`Old ${name} has died`, `${name} is born!`, `${name} died of hunger`, `${name} arrives`, `${name} is gone`]) expect(fits(t.toUpperCase()), t).toBe(true)
    }
  })
  it('use the short wording when the long one is too wide', () => {
    const w = fresh()
    announce(w, { text: 'This message is far too long to fit the bar', short: 'Short one', kind: 'good', importance: 1 })
    expect(w.news[w.news.length - 1].text).toBe('SHORT ONE')
  })
  it('that were really announced all fit', () => {
    const w = fresh(9)
    const texts = new Set<string>()
    run(w, 6 * YEAR, (v) => v.news.slice(-3).forEach((n) => texts.add(n.text)))
    for (const t of texts) expect(fits(t), t).toBe(true)
  }, 60_000)
})

it('goods never go below zero', () => {
  const w = fresh()
  addGoods(w, 'grain', -999)
  expect(w.goods.grain).toBe(0)
  expect(at(34, 21)).toBe(W * H - 1)
})
