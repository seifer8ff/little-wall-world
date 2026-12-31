import { describe, expect, it } from 'vitest'
import { Crew } from '../src/city/crew'
import { digKey } from '../src/city/keys'
import { door } from '../src/city/layout'
import { COLS, ROWS, buried, depthsOf, windOf } from '../src/city/sand'
import { DAY, TROUBLE, living, newValley, progress, step, stormy, type Valley } from '../src/city/sim'
import { H, TOP, W, at, inLake } from '../src/city/land'

const run = (v: Valley, until: (v: Valley) => boolean, each: (v: Valley) => void = () => {}) => { for (let n = 0; n < 6000 && !until(v); n++) { step(v); each(v) } return v }
const seeds = Array.from({ length: 10 }, (_, n) => n + 1)
const done = (v: Valley) => v.phase === 'gold'

describe('the sand', () => {
  it('goes the same way every time, and never into the lake', () => {
    const go = () => run(newValley(4), (o) => o.hour > 700)
    const v = go()
    expect(v.sand!.h).toEqual(go().sand!.h)
    // A valley that has been saved and loaded goes on as it would have.
    const kept = JSON.parse(JSON.stringify(v)) as Valley
    for (const o of [v, kept]) run(o, (q) => q.hour > 800)
    expect(kept.sand!.h).toEqual(v.sand!.h)
    v.sand!.h.forEach((n, i) => {
      expect(n).toBeGreaterThanOrEqual(0)
      if (inLake((i % COLS) >> 3, (Math.floor(i / COLS) >> 3) + TOP)) expect(n).toBe(0)
    })
    expect(v.sand!.h.length).toBe(COLS * ROWS)
  }, 60_000)

  it('gathers in dunes with bare ground between them, and against walls on the windy side', () => {
    let windy = 0
    let behind = 0
    for (const seed of seeds) {
      const v = run(newValley(seed), (o) => o.hour > 20 * DAY)
      const h = v.sand!.h
      const bare = h.filter((n) => !n).length / h.length
      expect(bare, `seed ${seed}`).toBeGreaterThan(0.3)
      expect(Math.max(...h.slice(0, h.length)), `seed ${seed}`).toBeGreaterThan(9)
      const deep = depthsOf(v)
      const wind = windOf(v)
      for (const o of v.houses) { const { x, y } = v.plots[o.plot]; const [a, b] = wind > 0 ? [x - 1, x + 2] : [x + 2, x - 1]; if (a < 0 || b < 0 || a >= W || b >= W) continue; windy += deep[at(a, y + 1)]; behind += deep[at(b, y + 1)] }
    }
    expect(windy).toBeGreaterThan(behind * 1.2)
  }, 120_000)

  it('takes a field or a house at the edge now and then, and never the town', () => {
    let houses = 0
    let fields = 0
    for (const seed of seeds) {
      const seen = new Set<number>()
      const v = run(newValley(seed), done, (o) => {
        for (const q of o.sand?.lost ?? []) seen.add(q.hour)
        if (o.sand && !o.storm) fields += o.farms.filter((f) => f.opened !== null).flatMap((f) => f.cells).filter((c) => buried(o, at(...c))).length
      })
      expect(seen.size, `seed ${seed}`).toBeLessThan(5)
      houses += seen.size
      expect(v.phase, `seed ${seed}`).toBe('gold')
      expect(living(v).length).toBeGreaterThan(30)
    }
    expect(houses).toBeGreaterThan(0)
    expect(fields).toBeGreaterThan(0)
  }, 240_000)

  it('is cleared from doorsteps within days of a storm', () => {
    for (const seed of seeds.slice(0, 5)) {
      const v = run(newValley(seed), (o) => o.phase === 'build' && progress(o) > 0.3 && !o.storm)
      TROUBLE.sand(v)
      run(v, (o) => !stormy(o) && o.hour >= v.storm!.to)
      expect(depthsOf(v).filter((d) => d > 1).length, `seed ${seed}`).toBeGreaterThan(60)
      run(v, (o) => !o.storm)
      expect(v.houses.filter((h) => buried(v, at(...door(v.plots[h.plot])))).length, `seed ${seed}`).toBeLessThan(3)
    }
  }, 120_000)
})

describe('the people in it', () => {
  it('dig it all out by hand, carry it to the ramp, and pull out whoever is buried', () => {
    let digs = 0
    let freed = 0
    for (const seed of [2, 4, 7]) {
      const v = run(newValley(seed), (o) => o.phase === 'build' && progress(o) > 0.25 && !o.storm)
      const crew = new Crew()
      crew.catchUp(v)
      TROUBLE.sand(v)
      let carried = 0
      let under = false
      for (let t = 0; t < 4000; t++) {
        if (t % 5 === 0) step(v)
        crew.update(v, 0.05, null)
        for (const w of crew.workers) {
          expect(w.y).toBeLessThan(H)
          if (w.load === 'sand') carried++
          if (w.held) { under = true; expect(w.hidden).toBe(true) }
        }
        if (under && crew.freed && crew.trapped === null) { under = false; freed++ }
      }
      expect(carried, `seed ${seed}`).toBeGreaterThan(0)
      expect(crew.ramp, `seed ${seed}`).toBeGreaterThan(progress(v) - 0.12)
      digs += v.sand!.dug.filter((o) => o.cells.every((c) => crew.has(digKey(at(...c), o.hour)))).length
    }
    expect(digs).toBeGreaterThan(5)
    expect(freed).toBeGreaterThan(0)
  }, 120_000)
})
