import { describe, expect, it } from 'vitest'
import { H, TOP, W, at, inLake } from '../src/city/land'
import { Crew } from '../src/city/crew'
import { canalKey, spanKey } from '../src/city/keys'
import { Diggers } from '../src/city/diggers'
import { Glaziers } from '../src/city/glaziers'
import { pace } from '../src/city/green'
import { Sailors } from '../src/city/sailors'
import { DAY, living, newGreenValley, newMagmaValley, newPollutedValley, newSeaValley, newValley, over, step, threat, type Valley } from '../src/city/sim'
import { joined, laying, network } from '../src/city/trails'
import { Wardens } from '../src/city/wardens'
import { lull } from '../src/city/winter'
import { STUMP, treeAt } from '../src/city/wood'
import { STACK } from '../src/city/woodfolk'

const AGES = { land: [newValley, Crew], magma: [newMagmaValley, Diggers], polluted: [newPollutedValley, Glaziers], green: [newGreenValley, Wardens] } as const
const run = (v: Valley, until: (v: Valley) => boolean) => { for (let n = 0; n < 300 * DAY && !until(v) && !over(v); n++) step(v); return v }
const beside = (i: number) => [i, i % W ? i - 1 : i, i % W < W - 1 ? i + 1 : i, i - W, i + W]
/** Runs a valley with people on the map. */
const watch = <T extends { update(v: Valley, dt: number, golden: null): void }>(v: Valley, crew: T, hours: number, each: (c: T) => void = () => {}, speed = 4.6) => {
  const until = v.hour + hours
  for (let part = 0; v.hour < until && !over(v); ) {
    for (part += 0.05 * speed * Math.min(pace(v), lull(v)); part >= 1; part--) if (!over(v)) step(v)
    crew.update(v, 0.05, null)
    each(crew)
  }
  return crew
}

describe('the paths', () => {
  it('are one network in every age, which reaches every house and every field', () => {
    for (const [age, [make]] of Object.entries(AGES)) for (let seed = 1; seed <= 12; seed++) {
      const v = run(make(seed), (o) => o.phase === 'build')
      for (let n = 0; n < 40; n++) step(v)
      const all = network(v)
      const [first] = all
      const seen = new Set([first])
      for (const i of seen) for (const j of beside(i)) if (all.has(j)) seen.add(j)
      expect(seen.size, `${age} ${seed}`).toBe(all.size)
      const due = v.houses.filter((h) => v.hour - h.since > 12)
      for (const h of due) expect(v.trails!.some((t) => t.to === `h${h.plot}` && !t.shut), `${age} ${seed} house ${h.plot}`).toBe(true)
      v.farms.forEach((f, n) => { if (f.opened !== null && !f.weeds && v.hour - f.opened > 12) expect(f.cells.some((c) => beside(at(...c)).some((j) => all.has(j))), `${age} ${seed} field ${n}`).toBe(true) })
      for (const c of all) expect(c >= TOP * W && c < H * W && !(age === 'land' && inLake(c % W, Math.floor(c / W)))).toBe(true)
    }
  }, 120_000)

  it('are laid by hand, and nobody says they join the houses until they do', () => {
    for (const [age, [make, Folk]] of Object.entries(AGES)) for (let seed = 1; seed <= 2; seed++) {
      const v = run(make(seed), (o) => o.houses.length >= 5 && o.empty === null && !threat(o))
      v.nextEvent = 1e9
      const c = watch(v, new Folk() as Crew, 8 * DAY)
      const has = (key: string) => c.has(key)
      const ways = laying(v, has)
      expect(ways.filter(([key]) => c.has(key)).length, `${age} ${seed}`).toBeGreaterThan(ways.length * 0.5)
      if (v.empty === null) expect(v.houses.slice(0, 3).filter((h) => joined(v, h.plot, has)).length, `${age} ${seed}`).toBeGreaterThan(1)
    }
  }, 120_000)
})

describe('the water', () => {
  it('is something people walk around, or cross on planks that somebody has laid', () => {
    let [wet, all, spans] = [0, 0, 0]
    for (let seed = 1; seed <= 5; seed++) {
      const v = run(newValley(seed), (o) => o.houses.length >= 5 && o.empty === null && !threat(o))
      v.nextEvent = 1e9
      const c = watch(v, new Crew(), 20 * DAY, (o) => {
        for (const w of o.workers) {
          if (w.hidden || w.ablaze !== undefined || w.soaked || v.blaze) continue
          all++
          const i = at(Math.round(w.x), Math.min(H - 1, Math.round(w.y)))
          const k = v.canals.flatMap((r, n) => r.map((t, m) => [at(...t), n, m])).find((q) => q[0] === i)
          if (inLake(i % W, Math.floor(i / W)) || (k && o.has(canalKey(k[1], k[2])) && !o.has(spanKey(i)))) wet++
        }
      })
      v.canals.flat().forEach((t) => { if (c.has(spanKey(at(...t)))) spans++ })
    }
    expect(spans).toBeGreaterThan(5)
    expect(wet / all).toBeLessThan(0.01)
  }, 120_000)

  it('is only for fun in the age of water, unless something has gone wrong', () => {
    let [play, other, all] = [0, 0, 0]
    for (let seed = 1; seed <= 4; seed++) {
      const v = run(newSeaValley(seed), (o) => o.houses.length >= 5 && o.empty === null && !threat(o))
      v.nextEvent = 1e9
      v.falls = 1e9
      const c = watch(v, new Sailors(), 16 * DAY, (o) => {
        if (v.phase !== 'grow' && v.phase !== 'build') return
        for (const w of o.workers) if (!w.hidden && !v.blaze) { all++; if (w.swims) { if (w.job?.what === 'swim' || w.dips !== undefined) play++; else other++ } }
      }, 2.7)
      expect(c.woodfolk.stock).toBeLessThanOrEqual(STACK)
    }
    expect(play / all).toBeGreaterThan(0.002)
    expect(play / all).toBeLessThan(0.15)
    // On their way out again.
    expect(other).toBeLessThan(play)
    expect(other / all).toBeLessThan(0.02)
  }, 120_000)
})

describe('the wood', () => {
  it('is cut and carried by people, and the woods come back', () => {
    for (const [age, [make, Folk]] of Object.entries(AGES)) {
      const v = run(make(2), (o) => o.houses.length >= 4 && o.empty === null && !threat(o))
      v.nextEvent = 1e9
      let [cut, carried, was] = [0, 0, -1]
      const down = new Set<string>()
      watch(v, new Folk() as Crew, 14 * DAY, (c) => {
        const f = c.woodfolk
        for (const [i, o] of f.down) if (!down.has(`${i}:${o.cut}`)) { down.add(`${i}:${o.cut}`); cut++ }
        // Nothing is ever added to the stack but by somebody standing at it.
        if (was >= 0 && f.stock > was) { carried++; const [x, y] = v.wood!.pile!; expect(f.stock - was).toBeLessThanOrEqual(2); expect(c.workers.some((w) => !w.hidden && Math.hypot(w.x - x, w.y - y) < 3), age).toBe(true) }
        was = f.stock
      })
      expect(cut, age).toBeGreaterThan(4)
      // In the sand there's a lot of digging to do besides.
      expect(carried, age).toBeGreaterThan(v.sand ? 1 : 3)
      if (!living(v).length) continue
      const t = v.wood!.trees.find((o) => o.cut !== null)!
      expect(treeAt(v, t, t.cut! + (STUMP - 1) * DAY)).toBe(0)
      expect(treeAt(v, t, t.cut! + 20 * DAY)).toBe(1)
    }
  }, 120_000)
  it('never runs out in a way that stops anyone from building', () => {
    for (const [age, [make, Folk]] of Object.entries(AGES)) {
      const v = run(make(3), (o) => o.houses.length >= 5 && o.empty === null && !threat(o))
      v.nextEvent = 1e9
      v.wood!.trees = []
      const c = watch(v, new Folk() as Crew, 6 * DAY)
      const late = v.houses.filter((h) => v.hour - h.since > 3 * DAY)
      expect(late.filter((h) => c.house(`h${h.plot}:${h.since}`) === 1).length, age).toBeGreaterThan(late.length - 2)
    }
  }, 60_000)
})
