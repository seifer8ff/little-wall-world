import { describe, expect, it } from 'vitest'
import { lull } from '../src/city/winter'
import { TOP, W, at, inLake, ring } from '../src/wonders/land'
import { flames } from '../src/city/blaze'
import { Crew } from '../src/city/crew'
import { fromText, toText } from '../src/city/real'
import { Sailors } from '../src/city/sailors'
import { DAY, TROUBLE, living, newSeaValley, newValley, step, threat, type Valley } from '../src/city/sim'

const grown = (v: Valley) => { for (let n = 0; n < 200 * DAY && !(v.houses.length >= 10 && v.empty === null && !threat(v) && (v.phase === 'grow' || v.phase === 'build')); n++) step(v); v.nextEvent = 1e9; return v }
const seeds = Array.from({ length: 20 }, (_, n) => n + 1)

describe('a fire', () => {
  for (const [age, make] of [['on land', newValley], ['on the water', newSeaValley]] as const) {
    it(`spreads, burns for days, and leaves black ground, but never takes the town: ${age}`, () => {
      let spread = 0
      let tiles = 0
      for (const seed of seeds) {
        const v = grown(make(seed))
        const [homes, people] = [v.houses.length, living(v).length]
        TROUBLE.fire(v)
        const b = v.blaze!
        const from = v.hour
        while (v.blaze) {
          step(v)
          for (const i of flames(v)) { const [x, y] = [i % W, Math.floor(i / W)]; expect(y >= TOP && (!!v.sea || !inLake(x, y)) && !(v.stones > 0 && ring(v.site, x, y) === 0), `seed ${seed}`).toBe(true) }
          expect(v.hour - from).toBeLessThan(5 * DAY)
        }
        expect(v.hour - from, `seed ${seed}`).toBeGreaterThan(38)
        expect(b.houses).toBeLessThanOrEqual(Math.max(2, Math.floor(homes * 0.45)))
        expect(living(v).length).toBeGreaterThan(people * 0.9)
        expect(b.tiles.every((t) => v.scorch!.some((s) => s[0] === t[0]))).toBe(true)
        if (b.houses > 1) spread++
        tiles += b.tiles.length
        const said = v.news.filter((n) => n.hour >= from).map((n) => n.text)
        expect(said).toContain('The fire is out')
        expect(said.some((t) => /on fire!$/.test(t) && !/house/.test(t))).toBe(b.alight.length > 0)
        expect(said.some((t) => /in the fire/.test(t))).toBe(b.dead > 0)
        for (let n = 0; n < 11 * DAY; n++) step(v)
        expect(v.scorch!.some(([, hour]) => v.hour - hour > 10 * DAY)).toBe(false)
      }
      expect(spread).toBeGreaterThan(12)
      expect(tiles / seeds.length).toBeGreaterThan(20)
    }, 120_000)

    it(`has people running from it and carrying to it, and nobody stays alight: ${age}`, () => {
      let ran = 0
      let thrown = 0
      for (const seed of seeds.slice(0, 8)) {
        const v = grown(make(seed))
        const c = v.sea ? new Sailors() : new Crew()
        c.catchUp(v)
        c.brigade.onThrow = (x, y, tx, ty) => { thrown++; expect(Math.max(Math.abs(tx - x), Math.abs(ty - y))).toBeLessThan(5); expect(flames(v).length).toBeGreaterThan(0) }
        TROUBLE.fire(v)
        const b = v.blaze!
        let carry = 0
        const seen = new Set<number>()
        for (let n = 0; n < 2200; n++) {
          for (carry += 0.05 * (v.blaze ? 4.6 : 1.5) * lull(v); carry >= 1; carry--) step(v)
          c.update(v, 0.05, null)
          for (const w of c.workers) if (w.ablaze !== undefined) { seen.add(w.who); expect(w.ablaze).toBeLessThan(9) }
        }
        expect(seen.size, `seed ${seed}`).toBeGreaterThanOrEqual(Math.min(1, b.alight.length))
        ran += seen.size
        // Unless there's another one by now.
        if (!v.blaze) expect(c.workers.some((w) => w.ablaze !== undefined || w.bucket)).toBe(false)
        if (v.sea) for (const [i] of v.sea.planks) if (b.tiles.some((t) => t[0] === i)) expect((c as Sailors).planks.has(i), `seed ${seed} ${i}`).toBe(true)
      }
      expect(ran).toBeGreaterThan(8)
      expect(thrown).toBeGreaterThan(60)
    }, 120_000)
  }
  it('goes on just the same after being saved in the middle', () => {
    const v = grown(newValley(4))
    TROUBLE.fire(v)
    for (let n = 0; n < 15; n++) step(v)
    const b = fromText(toText({ valley: v, zero: 0 })).valley
    for (let n = 0; n < 90; n++) { step(v); step(b) }
    expect(b.scorch).toEqual(v.scorch)
    expect(b.houses).toEqual(v.houses)
  })

  it('never burns on water: not on what isn\'t built yet, and not across a gap', () => {
    for (const seed of seeds) {
      const v = grown(newSeaValley(seed))
      const c = new Sailors()
      c.catchUp(v)
      const run = (hours: number, look: () => void) => { let carry = 0; for (let t = 0; t < hours; t += 0.23 * lull(v)) { for (carry += 0.23 * lull(v); carry >= 1; carry--) step(v); c.exact = v.hour + carry; c.update(v, 0.05); look() } }
      run(60, () => {})
      // A bonfire may have got away by itself.
      while (v.blaze) run(6, () => {})
      const ground = [...c.planks, ...v.farms.flatMap((f) => f.cells.map((q) => at(...q))), ...v.houses.flatMap((h) => { const p = v.plots[h.plot]; return [at(p.x, p.y), at(p.x + 1, p.y), at(p.x, p.y + 1), at(p.x + 1, p.y + 1)] })].filter((i) => c.bears(v, i))
      TROUBLE.fire(v)
      const b = v.blaze!
      run(110, () => {
        if (!v.blaze) return
        for (const i of flames(v)) expect(c.bears(v, i), `seed ${seed}, tile ${i}, ${v.hour - b.from} hours in`).toBe(true)
      })
      // It never crossed open water: from the first house you could walk to every tile that burned.
      const dry = new Set([...ground, ...b.tiles.slice(0, 4).map((t) => t[0])])
      const reached = new Set([b.tiles[0][0]])
      for (const i of reached) for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) { const j = i + y * W + x; if (dry.has(j) && Math.abs((j % W) - (i % W)) < 2) reached.add(j) }
      for (const [i] of b.tiles) expect(reached.has(i), `seed ${seed}, tile ${i}`).toBe(true)
    }
  }, 120_000)
})
