import { describe, expect, it } from 'vitest'
import { fits } from '../src/core/font'
import { H, SIZE, TOP, W, at, findSite, inLake, ring, type Cell, type Wonder, type WonderKind } from '../src/wonders/land'
import { Crew } from '../src/wonders/crew'
import { DAY, buried, crop, drifts, hauling, newAge, over, progress, step, stormy } from '../src/wonders/sim'

const seeds = Array.from({ length: 40 }, (_, i) => i + 1)

describe('placing wonders', () => {
  it('always finds room, age after age, in many different places', () => {
    const kinds: WonderKind[] = ['pyramid', 'ring', 'spires', 'angel', 'tree']
    const spots = new Set<string>()
    for (let s = 0; s < 20; s++) {
      let standing: Wonder[] = []
      for (let k = 0; k < 15; k++) {
        const w = findSite(s * 1000 + k, kinds[k % 5], standing, [])
        const [a, b] = SIZE[w.kind]
        for (let y = w.y; y < w.y + b; y++) for (let x = w.x; x < w.x + a; x++) {
          expect(y >= TOP && y < H && x >= 0 && x < W && !inLake(x, y)).toBe(true)
          for (const o of standing) expect(ring(o, x, y)).toBeGreaterThan(0)
        }
        spots.add(`${w.x},${w.y}`)
        standing = [w]
      }
    }
    expect(spots.size).toBeGreaterThan(40)
  }, 60_000)
  it('puts houses around the wonder, fields outside them, and nothing on top of anything else', () => {
    for (const seed of seeds) {
      const a = newAge(seed)
      const used = new Set(a.lanes.map((c) => at(...c)))
      for (const t of a.towns) for (const c of t.road) used.add(at(...c))
      let houses = 0
      for (const t of a.towns) {
        const homes = t.plots.flatMap(({ x, y }): Cell[] => [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]])
        houses += t.plots.length
        const yards = t.plots.flatMap((p) => p.yard.map((o): Cell => [o.x, o.y]))
        for (const c of [...homes, ...yards, ...t.farms.flatMap((f) => f.cells)]) { expect(used.has(at(...c)), `seed ${seed} at ${c}`).toBe(false); used.add(at(...c)) }
        // Every field has water beside it.
        for (const f of t.farms) {
          const next = (u: Cell, v: Cell) => Math.abs(u[0] - v[0]) + Math.abs(u[1] - v[1]) === 1
          if (f.canal < 0) expect(f.cells.some(([x, y]) => inLake(x + 1, y) || inLake(x - 1, y) || inLake(x, y + 1) || inLake(x, y - 1)), `seed ${seed}`).toBe(true)
          else expect(f.cells.some((c) => a.canals.flat().some((w) => next(c, w))), `seed ${seed}`).toBe(true)
        }
        for (const c of [...homes, ...yards, ...t.farms.flatMap((f) => f.cells), ...t.road]) for (const o of [...a.standing, a.site]) expect(ring(o, ...c)).toBeGreaterThan(0)
      }
      expect(houses, `seed ${seed}`).toBeGreaterThan(12)
    }
  }, 60_000)
})

describe('an age', () => {
  it('always ends: finished, flooded, and the old wonder gone', () => {
    for (const seed of seeds) {
      const a = newAge(seed)
      let done = 0
      while (!over(a) && a.hour < 100 * DAY) { step(a); if (!done && a.phase === 'gold') done = a.hour / DAY }
      expect(done, `seed ${seed}`).toBeGreaterThan(18)
      expect(done, `seed ${seed}`).toBeLessThan(42)
      expect(progress(a)).toBe(1)
      expect(a.fallen).toBe(1)
      for (const t of a.towns) expect(t.houses).toHaveLength(0)
      for (const n of a.news) expect(fits(n.text.toUpperCase()), n.text).toBe(true)
    }
  }, 60_000)
  it('never brings the whole harvest in at once', () => {
    for (const seed of seeds.slice(0, 15)) {
      const a = newAge(seed)
      while (a.phase !== 'gold') {
        step(a)
        if (a.phase !== 'build' || a.hour < 14 * DAY || a.hour % 6) continue
        // Locusts and sandstorms are meant to leave bare fields behind.
        if (a.storm && a.hour - a.storm.to < 3 * DAY) continue
        if (a.news.some((n) => /Locusts/.test(n.text) && a.hour - n.hour < 40)) continue
        const tiles = a.towns.flatMap((t) => t.farms.flatMap((f) => f.cells.map((_, k) => crop(a, f, k)))).filter((g) => g !== null)
        if (tiles.length < 45) continue
        const ripe = tiles.filter((g) => g > 0.85).length / tiles.length
        expect(tiles.filter((g) => g === 0).length / tiles.length, `bare: seed ${seed}, day ${a.hour / DAY}`).toBeLessThan(0.6)
        expect(ripe, `seed ${seed}, day ${a.hour / DAY}`).toBeLessThan(0.6)
      }
    }
  }, 60_000)
  it('has a sandstorm, which stops the work, buries things, and is dug out again', () => {
    for (const seed of seeds.slice(0, 15)) {
      const a = newAge(seed)
      let storms = 0
      let deepest = 0
      while (a.phase !== 'gold') {
        const before = a.storm
        step(a)
        if (a.storm !== before) storms++
        if (!stormy(a)) continue
        expect(a.towns.some((t) => hauling(a, t))).toBe(false)
        deepest = Math.max(deepest, Array.from({ length: W * H }, (_, i) => i).filter((i) => buried(a, i)).length)
      }
      expect(storms, `seed ${seed}`).toBeGreaterThan(0)
      expect(storms, `seed ${seed}`).toBeLessThan(4)
      expect(deepest).toBeGreaterThan(150)
      for (let n = 0; n < 5 * DAY; n++) step(a)
      expect(drifts(a)).toBe(0)
    }
  }, 60_000)
})

describe('the workers', () => {
  it('do nearly everything by hand, and wait indoors through a storm', () => {
    let hand = 0
    let hurried = 0
    for (const seed of seeds.slice(0, 6)) {
      const a = newAge(seed)
      const crew = new Crew()
      let carry = 0
      while (a.phase !== 'gold') {
        carry += 0.05 * 3.7
        for (; carry >= 1; carry--) step(a)
        crew.update(a, 0.05)
        for (const w of crew.workers) expect(w.x >= 0 && w.x < W && w.y >= TOP && w.y < H).toBe(true)
        if (a.storm && a.hour === a.storm.to - 1) expect(crew.workers.filter((w) => !w.hidden).length, `seed ${seed}`).toBeLessThan(4)
      }
      hand += crew.byHand
      hurried += crew.hurried
    }
    expect(hand / (hand + hurried), `${hand} by hand, ${hurried} hurried`).toBeGreaterThan(0.9)
  }, 120_000)
})
