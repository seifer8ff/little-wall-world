import { describe, expect, it } from 'vitest'
import { lull } from '../src/city/winter'
import { Diggers, bridgeKey, dikeKey } from '../src/city/diggers'
import { bursting, lava, planOf } from '../src/city/magma'
import { away, layMagma } from '../src/city/magma-plan'
import { DAY, TROUBLE, follow, living, newMagmaValley, newSeaValley, newValley, over, step, threat, type Valley } from '../src/city/sim'
import { stateOf } from '../src/city/side'
import { fromText, toText } from '../src/city/real'
import { H, TOP, W, at, ring } from '../src/city/land'

const HOUSE = [[0, 0], [1, 0], [0, 1], [1, 1]]
const run = (v: Valley, until: (v: Valley) => boolean) => { while (!until(v) && v.hour < 420 * DAY) step(v); return v }
const town = (seed: number) => { const v = run(newMagmaValley(seed), (o) => o.houses.length >= 9 && o.empty === null && !threat(o)); v.nextEvent = 1e9; return v }
/** Runs the valley and its people together, as the page does. */
const watch = (v: Valley, hours: number, look: (c: Diggers) => void = () => {}, c = new Diggers()) => {
  let part = 0
  for (let t = 0; t < hours; t += 0.23 * lull(v)) { part += 0.23 * lull(v); while (part >= 1) { part--; step(v) } c.exact = v.hour + part; c.update(v, 0.05); look(c) }
  return c
}

describe('the ground in the age of magma', () => {
  it('has room for a town, and no lava river ever comes near it', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const p = layMagma(seed, newSeaValley(seed).site)
      expect(p.plots.length, `plots ${seed}`).toBeGreaterThanOrEqual(9)
      expect(p.fields.length, `fields ${seed}`).toBeGreaterThanOrEqual(4)
      expect(p.homes.length, `homes ${seed}`).toBeGreaterThanOrEqual(8)
      expect(p.springs.length).toBeGreaterThanOrEqual(2)
      const hot = new Set([...p.rivers, ...(p.far ? [p.far] : [])].flat().map((c) => at(...c)))
      for (const o of p.plots) for (const [a, b] of HOUSE) for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) expect(hot.has(at(o.x + a + x, o.y + b + y)) && o.x + a + x >= 0 && o.x + a + x < W, `house by the lava ${seed}`).toBe(false)
      for (const [x, y] of p.springs) for (const c of p.ducts) expect(away(c.line, x + 1.5, y + 1)).toBeGreaterThan(c.half + 0.5)
      for (const [x, y] of p.homes) for (const c of p.ducts) expect(away(c.line, x + 1, y + 1.2)).toBeGreaterThan(c.half)
    }
  }, 60_000)
})

describe('the age of magma', () => {
  it('begins with the seven who stayed, and always gets to its end in about two real weeks', () => {
    let first = 0
    let later = 0
    const lasts: number[] = []
    for (let seed = 1; seed <= 40; seed++) {
      const v = newMagmaValley(seed)
      expect(living(v).length).toBe(7)
      let died = 0
      let was = v.empty
      run(v, (o) => { if (o.empty !== null && was === null) died++; was = o.empty; return over(o) })
      expect(over(v), `stuck ${seed}`).toBe(true)
      expect(living(v).length).toBe(0)
      if (died) first++
      later += Math.max(0, died - 1)
      lasts.push(v.hour / DAY)
      const next = follow(v)
      expect(next.seed).toBe(seed)
      expect(next.polluted).toBeTruthy()
      expect(next.magma ?? next.sea).toBeUndefined()
    }
    expect(first).toBeLessThan(16)
    expect(later).toBeLessThan(6)
    expect(lasts.sort((a, b) => a - b)[20]).toBeGreaterThan(72)
    expect(lasts[39]).toBeLessThan(130)
  }, 120_000)

  it('the danger and the mood of every hour can be told, in all the ages', () => {
    for (const make of [newValley, newSeaValley, newMagmaValley]) run(make(3), (v) => { threat(v); for (const p of living(v)) stateOf(v, p); return over(v) })
  }, 60_000)

  it('carries on the same from a saved copy', () => {
    const v = run(newMagmaValley(4), (o) => o.hour > 30 * DAY)
    const w = fromText(toText({ valley: v, zero: 0 })).valley
    v.news = []
    w.news = []
    for (let n = 0; n < 60 * DAY; n++) { step(v); step(w) }
    expect(JSON.stringify(w)).toBe(JSON.stringify(v))
  }, 60_000)

  it('people do all the work, never stand in lava, and never jump from place to place', () => {
    for (const seed of [2, 5, 9]) {
      const v = newMagmaValley(seed)
      const c = new Diggers()
      let let0 = 0
      c.onLantern = () => { let0++ }
      let was = new Map<unknown, [number, number]>()
      const burnt = new Map<unknown, number>()
      while (!over(v) && v.hour < 300 * DAY) {
        watch(v, 1, () => {
          const { hot } = lava(v, c.soft)
          for (const w of c.workers) {
            const p = was.get(w)
            if (p) expect(Math.hypot(w.x - p[0], w.y - p[1])).toBeLessThan(0.6)
            // It can reach somebody who's walking, but they're out of it in no time.
            const caught = !w.hidden && w.x >= 0 && w.x <= W - 1 && w.y >= TOP && w.y <= H - 1 && hot[at(Math.round(w.x), Math.round(w.y))] > 0.8
            burnt.set(w, caught ? (burnt.get(w) ?? 0) + 1 : 0)
            expect(burnt.get(w), `in the lava ${seed}`).toBeLessThan(8)
          }
          was = new Map(c.workers.map((w) => [w, [w.x, w.y]]))
          // Lava runs only where somebody has dug, and only once there's a bridge.
          c.full.forEach((q, n) => { if (q > 0 && v.phase === 'gold') { expect(c.dug(n)).toBe(true); planOf(v).bridges.forEach((b, k) => { if (b.canal === n) expect(c.has(bridgeKey(k, 0))).toBe(true) }) } })
        }, c)
      }
      expect(c.byHand).toBeGreaterThan(250)
      expect(c.hurried).toBeLessThan(c.byHand * 0.02)
      expect(c.full.every((q) => q === 1)).toBe(true)
      expect(let0).toBeGreaterThan(3)
    }
  }, 120_000)

  it('lava that breaks out is met with stones, and takes one house at most', () => {
    let held = 0
    let taken = 0
    for (let seed = 1; seed <= 24; seed++) {
      const v = town(seed)
      const houses = v.houses.length
      const people = living(v).length
      TROUBLE.lava(v)
      const f = bursting(v)
      if (!f) continue
      expect(f.dikes!.length).toBeGreaterThan(0)
      const c = watch(v, 110)
      expect(f.dikes!.filter((i) => c.has(dikeKey(f.from, i))).length, `stones ${seed}`).toBe(f.dikes!.length)
      expect(c.hurried).toBe(0)
      expect(bursting(v)).toBeNull()
      expect(living(v).length).toBeGreaterThan(people - 4)
      if (f.plot === undefined) held++; else { taken++; expect(v.houses.length).toBeGreaterThanOrEqual(houses - 1) }
    }
    expect(held).toBeGreaterThan(2)
    expect(taken).toBeGreaterThan(2)
  }, 60_000)

  it('no trouble takes the town, and the ground is whole again afterward', () => {
    for (const id of ['ash', 'quake', 'rocks', 'hunger', 'fire']) for (let seed = 1; seed <= 6; seed++) {
      const v = town(seed)
      const n = v.houses.length
      TROUBLE[id](v)
      const c = watch(v, 11 * DAY)
      expect(v.empty, id).toBeNull()
      expect(v.houses.length, `${id} ${seed}`).toBeGreaterThan(n * 0.5)
      expect(v.magma!.ash ?? v.magma!.crack ?? v.magma!.rocks).toBeNull()
      expect(c.hurried).toBeLessThan(3)
    }
  }, 60_000)

  it('the ring falls before the furnace is done, and nobody builds where it lies until it is cleared', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const v = run(newMagmaValley(seed), (o) => o.fell !== null)
      expect(v.phase).not.toBe('gold')
      expect(v.rubble.length).toBeGreaterThan(40)
      for (const [x, y] of v.rubble) expect(ring(v.site, x, y)).toBeGreaterThan(0)
    }
  }, 60_000)
})
