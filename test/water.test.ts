import { describe, expect, it } from 'vitest'
import { pace } from '../src/city/green'
import { lull } from '../src/city/winter'
import { textWidth } from '../src/city/font'
import { H, TOP, W, at, ring } from '../src/city/land'
import { begin, catchUp, fromText, toText } from '../src/city/real'
import { fieldKey, graveKey, houseKey } from '../src/city/keys'
import { Sailors } from '../src/city/sailors'
import { planOf } from '../src/city/sea'
import { laySea, struck, tip } from '../src/city/sea-plan'
import { layGround } from '../src/city/layout'
import { DAY, TROUBLE, follow, living, newSeaValley, newValley, over, step, threat, type Valley } from '../src/city/sim'

const seeds = Array.from({ length: 24 }, (_, n) => n + 1)
const run = (v: Valley, until: (v: Valley) => boolean, each: (v: Valley) => void = () => {}) => {
  for (let n = 0; n < 300 * DAY && !until(v); n++) { step(v); each(v) }
  return v
}
/** Runs a valley with people on the map. */
const watch = (v: Valley, until: (v: Valley) => boolean, each: (c: Sailors) => void = () => {}, speed = 4.6) => {
  const c = new Sailors()
  c.catchUp(v)
  let carry = 0
  for (let n = 0; n < 60_000 && !until(v); n++) {
    for (carry += 0.05 * speed * Math.min(pace(v), lull(v)); carry >= 1; carry--) step(v)
    c.update(v, 0.05)
    each(c)
  }
  return c
}

describe('the ground plan of the age of water', () => {
  it('finds room for everything, wherever the pyramid stood', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const o = layGround(seed).site
      const p = laySea(seed, { kind: 'pyramid', x: o.x, y: o.y })
      expect(p.plots.length, `seed ${seed}`).toBeGreaterThan(12)
      expect(p.fields.length, `seed ${seed}`).toBeGreaterThan(5)
      // One thing on each tile, and none on the ring.
      const used = new Set<number>()
      const take = (x: number, y: number) => { expect(x >= 0 && x < W && y >= TOP && y < H && !used.has(at(x, y)) && ring(p.site, x, y) > 0, `seed ${seed} ${x},${y}`).toBe(true); used.add(at(x, y)) }
      for (const f of p.fields) for (const c of f.cells) take(...c)
      for (const q of p.plots) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) take(q.x + a, q.y + b)
      const planks = new Set([...p.start, ...p.paths.flat(), ...p.decks.flat()].map((c) => at(...c)))
      for (const f of p.fields) for (const c of f.cells) expect(planks.has(at(...c)), `seed ${seed}`).toBe(false)
      for (const n of [...p.first, p.grave]) for (const c of p.isles[n].cells) expect(planks.has(at(...c)), `seed ${seed}`).toBe(false)
    }
  }, 60_000)

  it('ends as a garden that is still mostly sea, the same above as below, and can be walked all over', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const o = layGround(seed).site
      const p = laySea(seed, { kind: 'pyramid', x: o.x, y: o.y })
      const homes = p.isles.reduce((n, i) => n + i.homes.length, 0)
      expect(homes, `seed ${seed}`).toBeGreaterThan(9)
      const land = p.isles.reduce((n, i) => n + i.cells.length, 0)
      expect(land / (W * (H - TOP)), `seed ${seed}`).toBeLessThan(0.4)
      for (const i of p.isles) if (Math.abs(i.y - 12.8) > 0.01) expect(p.isles.some((j) => j.x === i.x && Math.abs(j.y + i.y - 25.6) < 0.01), `seed ${seed}`).toBe(true)
      const seen = new Set([0])
      for (const n of seen) for (const s of p.spans) if (s.to >= 0) { if (s.from === n) seen.add(s.to); if (s.to === n) seen.add(s.from) }
      expect(seen.size, `seed ${seed}`).toBe(p.isles.length)
      expect(p.spans.some((s) => s.to < 0), `seed ${seed}`).toBe(true)
    }
  }, 60_000)
})

describe('the age of water', () => {
  it('begins with the people left on the pyramid, and ends with a few who stay for the age of magma', () => {
    for (const seed of seeds.slice(0, 5)) {
      const land = run(newValley(seed), over)
      const ids = living(land).map((p) => p.id)
      const v = follow(land)
      expect(v.sea).toBeTruthy()
      expect(v.old).toEqual(land.site)
      expect(living(v).map((p) => p.id)).toEqual(ids)
      run(v, (o) => living(o).length < ids.length)
      expect(living(v).length).toBe(5)
      expect(living(v).every((p) => ids.includes(p.id))).toBe(true)
      expect(v.yard.length).toBe(0)
      run(v, over)
      expect(living(v).length).toBe(7)
      const left = living(v).map((p) => p.id)
      const next = follow(v)
      expect(next.sea).toBeUndefined()
      expect(next.magma).toBeTruthy()
      expect(next.old).toEqual(v.site)
      expect(living(next).map((p) => p.id)).toEqual(left)
    }
  }, 120_000)

  it('always gets to the end, in about two real weeks, and is as hard on them as the age before', () => {
    let first = 0
    let later = 0
    const long: number[] = []
    for (let seed = 1; seed <= 120; seed++) {
      const v = newSeaValley(seed)
      let was = false
      run(v, over, (o) => { if (o.empty !== null && !was) { if (o.peak < 9) first++; else later++ } was = o.empty !== null })
      expect(over(v), `seed ${seed}`).toBe(true)
      long.push(v.hour / DAY / 8)
      for (const n of v.news) expect(textWidth(n.text.toUpperCase()), n.text).toBeLessThan(190)
      expect(v.fell, `seed ${seed}`).not.toBe(null)
    }
    long.sort((a, b) => a - b)
    expect(long[60]).toBeGreaterThan(9)
    expect(long[60]).toBeLessThan(14)
    expect(first / 120).toBeGreaterThan(0.15)
    expect(first / 120).toBeLessThan(0.42)
    expect(later / 120).toBeLessThan(0.07)
  }, 240_000)

  it('carries on from a save as if nothing had happened, through both ages', () => {
    const now = 1_800_000_000_000
    const kept = begin(3, now)
    for (let day = 1; day <= 40; day++) catchUp(kept, now + day * 86_400_000, () => false)
    const back = begin(3, now)
    let other = back
    for (let day = 3; day <= 40; day += 0.5) { catchUp(other, now + day * 86_400_000, () => false); other = fromText(toText(other)) }
    expect(other.valley.hour).toBe(kept.valley.hour)
    expect(other.valley.seed).toBe(kept.valley.seed)
    expect(living(other.valley)).toEqual(living(kept.valley))
    expect(other.valley.sea).toEqual(kept.valley.sea)
  }, 60_000)
})

describe('the people of the age of water', () => {
  it('do nearly everything by hand, never jump about, and hardly ever swim', () => {
    for (const seed of seeds.slice(0, 5)) {
      const v = newSeaValley(seed)
      const was = new Map<unknown, [number, number]>()
      let swim = 0
      let all = 0
      let done = 0
      const c = watch(v, over, (c) => {
        for (const w of c.workers) {
          if (w.hidden) continue
          const p = was.get(w)
          if (p) expect(Math.hypot(w.x - p[0], w.y - p[1]), `seed ${seed}`).toBeLessThan(w.tossed ? 1 : 0.6)
          was.set(w, [w.x, w.y])
          all++
          if (w.swims) swim++
          // A boat goes where its rower goes, and holds only one.
          if (w.boat) { expect(w.boat.who).toBe(w.who); expect([w.boat.x, w.boat.y]).toEqual([w.x, w.y]) }
        }
        if (v.phase === 'flood' && !done) {
          done = 1
          const p = planOf(v)
          // The last days are rough, so one or two may never be finished.
          expect(p.isles.filter((_, n) => c.isle(n)[2] < 1).length <= 2, `seed ${seed}`).toBe(true)
          expect(p.spans.filter((_, n) => c.span(n) === 1).length, `seed ${seed}`).toBeGreaterThan(p.spans.length - 3)
          expect(c.planks.size, `seed ${seed}`).toBe(0)
        }
      }, 2.7)
      expect(done).toBe(1)
      expect(c.hurried / (c.byHand + c.hurried), `seed ${seed}`).toBeLessThan(0.03)
      expect(swim / all, `seed ${seed}`).toBeLessThan(0.1)
    }
  }, 240_000)

  it('mend what a storm breaks, and are never left without a way home', () => {
    for (const seed of seeds.slice(0, 8)) {
      const v = run(newSeaValley(seed), (o) => o.houses.length >= 8 && o.empty === null && !threat(o))
      v.nextEvent = 1e9
      TROUBLE.gale(v)
      const from = v.hour
      let broken = 0
      const c = watch(v, (o) => o.hour > from + 8 * DAY && !o.cold, () => { broken = Math.max(broken, v.sea!.torn.length) }, 1.5)
      if (v.news.some((n) => n.hour >= from && /breaks a pier/.test(n.text))) expect(broken).toBeGreaterThan(1)
      for (const [i, hour] of v.sea!.planks) if (v.hour - hour > 6 * DAY) expect(c.planks.has(i), `seed ${seed}`).toBe(true)
    }
  }, 120_000)

  it('lose nothing in the fall but what stood under it, and all find their way around it', () => {
    for (const seed of seeds.slice(0, 12)) {
      const v = run(newSeaValley(seed), (o) => o.phase === 'build' && o.fell === null && !threat(o) || o.fell !== null)
      if (v.fell === null) TROUBLE.fall(v)
      const old = v.old!
      for (const h of v.houses) { const p = v.plots[h.plot]; expect([[0, 0], [1, 0], [0, 1], [1, 1]].filter(([a, b]) => struck(old, p.x + a, p.y + b)).length, `seed ${seed}`).toBeLessThan(2) }
      const planks = new Set(v.sea!.planks.map((p) => p[0]))
      for (const i of planks) expect(tip(old, i % W, Math.floor(i / W))).toBe(false)
      const seen = new Set([at(...planOf(v).pot)])
      for (const i of seen) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = (i % W) + a; const j = i + a + b * W; if (x >= 0 && x < W && planks.has(j)) seen.add(j) }
      const cut = v.houses.filter((h) => !seen.has(at(v.plots[h.plot].x, v.plots[h.plot].y + 2)))
      expect(cut.length, `seed ${seed}`).toBeLessThan(2)
    }
  }, 120_000)

  it('are shown with everything that stands, whatever is going on when the page is opened', () => {
    for (const seed of seeds.slice(0, 4)) {
      const v = newSeaValley(seed)
      run(v, over, (o) => {
        if (o.hour % 61 || o.empty !== null || (o.phase !== 'grow' && o.phase !== 'build')) return
        const c = new Sailors()
        c.catchUp(o)
        for (const h of o.houses) expect(c.house(houseKey(h.plot, h.since))).toBe(1)
        for (const [i] of o.sea!.planks) expect(c.planks.has(i)).toBe(true)
        o.yard.forEach((_, k) => expect(c.has(graveKey(k))).toBe(true))
        o.farms.forEach((f, n) => { if (f.opened !== null && o.hour - f.opened > 30) expect(c.has(fieldKey(n, f.cells.length - 1))).toBe(true) })
      })
    }
  }, 120_000)
})
