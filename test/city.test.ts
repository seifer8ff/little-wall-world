import { describe, expect, it } from 'vitest'
import { H, SIZE, TOP, W, at, inLake, ring } from '../src/wonders/land'
import { textWidth } from '../src/core/font'
import { readFileSync } from 'node:fs'
import { HOUR_MS, begin, catchUp, fromText, join, readWorld, steady, toText, type Real } from '../src/city/real'
import { Camera } from '../src/city/camera'
import { Crew, clearKey, houseKey } from '../src/city/crew'
import { Seats } from '../src/city/seats'
import { golden, layGround } from '../src/city/layout'
import { DAY, TROUBLE, depth, living, newValley, over, snow, step, threat, topple, wet, years, type Danger, type Valley } from '../src/city/sim'

const seeds = Array.from({ length: 40 }, (_, n) => n + 1)
const run = (v: Valley, until: (v: Valley) => boolean, each: (v: Valley) => void = () => {}) => {
  for (let n = 0; n < 260 * DAY && !until(v); n++) { step(v); each(v) }
  return v
}

describe('one valley', () => {
  it('always tells the same story for the same seed', () => {
    const tell = () => run(newValley(7), over).news
    expect(tell()).toEqual(tell())
  }, 60_000)

  it('grows from two people to a finished wonder, and ends', () => {
    for (const seed of seeds) {
      const v = run(newValley(seed), (o) => o.phase === 'grow')
      expect(living(v).length).toBe(2)
      run(v, (o) => o.phase === 'gold')
      expect(v.phase, `seed ${seed}`).toBe('gold')
      expect(v.hour / DAY, `seed ${seed}`).toBeLessThan(150)
      expect(living(v).length, `seed ${seed}`).toBeGreaterThan(30)
      run(v, over)
      expect(over(v)).toBe(true)
      for (const n of v.news) expect(textWidth(n.text.toUpperCase()), n.text).toBeLessThan(190)
    }
  }, 120_000)

  it('loses about one first family in three, but seldom a village', () => {
    let first = 0
    let later = 0
    const many = 120
    for (let seed = 1; seed <= many; seed++) {
      const v = newValley(seed)
      let was = false
      run(v, (o) => o.phase === 'gold', (o) => {
        if (o.empty !== null && !was) { if (o.peak < 9) first++; else later++ }
        was = o.empty !== null
      })
    }
    expect(first / many).toBeGreaterThan(0.22)
    expect(first / many).toBeLessThan(0.45)
    expect(later / many).toBeLessThan(0.08)
  }, 240_000)

  it('is found again within three days, with everything still there, and soon recovers', () => {
    for (const seed of seeds.slice(0, 15)) {
      const v = run(newValley(seed), (o) => o.phase === 'build' && o.stones > 300)
      const [homes, stones, before] = [v.houses.length + v.flat.length, v.stones, living(v).length]
      v.people = []
      v.empty = v.hour
      const gone = v.hour
      run(v, (o) => o.empty === null)
      expect((v.hour - gone) / DAY).toBeLessThan(3)
      // Unless the old wonder came down on some.
      expect(v.houses.length).toBe(homes - v.flat.length)
      expect(v.stones).toBeGreaterThanOrEqual(stones)
      run(v, (o) => living(o).length >= before * 0.6)
      expect((v.hour - gone) / DAY, `seed ${seed}`).toBeLessThan(11)
    }
  }, 120_000)

  it('shows trouble well before it does its worst', () => {
    const wait: Record<string, Danger> = { hunger: 'hunger', sick: 'sick', flood: 'flood' }
    for (const seed of seeds.slice(0, 10)) for (const [id, kind] of Object.entries(wait)) {
      const v = run(newValley(seed), (o) => o.phase === 'build' && o.stones > 200 && !threat(o))
      v.nextEvent = 1e9
      TROUBLE[id](v)
      const from = v.hour
      let seen = 0
      let worst = 0
      let peak = 0
      run(v, (o) => o.hour > from + 5 * DAY, (o) => {
        const t = threat(o)
        if (t?.kind !== kind) return
        seen ||= o.hour
        if (t.level > peak) { peak = t.level; worst = o.hour }
      })
      expect(seen, `${id} ${seed}`).toBeGreaterThan(0)
      expect(worst - seen, `${id} ${seed}`).toBeGreaterThan(10)
    }
  }, 240_000)

  it('spreads a fever from house to house', () => {
    let most = 0
    for (const seed of seeds.slice(0, 12)) {
      const v = run(newValley(seed), (o) => o.phase === 'build' && o.stones > 200 && !threat(o))
      v.nextEvent = 1e9
      TROUBLE.sick(v)
      expect(v.houses.filter((h) => h.sick !== undefined).length).toBe(1)
      let caught = 1
      run(v, (o) => o.fever === null, (o) => { caught = Math.max(caught, o.houses.filter((h) => h.sick !== undefined).length) })
      if (caught >= v.houses.length * 0.3) most++
    }
    expect(most).toBeGreaterThan(7)
  }, 120_000)
})

describe('the ground plan', () => {
  it('keeps the golden city on the map, whole, and off the water and the wonders', () => {
    for (const seed of seeds) {
      const { site, standing, graves, plots } = layGround(seed)
      const g = golden(seed, site, standing)
      const used = new Set<number>()
      let homes = 0
      for (const o of g.things) {
        const [w, h] = o.what === 'house' ? [2, 2] : o.what === 'palace' ? [3, 2] : [1, 1]
        if (w > 1) homes++
        for (let y = o.y; y < o.y + h; y++) for (let x = o.x; x < o.x + w; x++) {
          expect(x >= 0 && x < W && y >= TOP && y < H, `seed ${seed}`).toBe(true)
          expect(ring(site, x, y)).toBeGreaterThan(0)
          for (const s of standing) expect(ring(s, x, y)).toBeGreaterThan(0)
          if (w > 1) { expect(used.has(at(x, y)), `seed ${seed} ${o.what} ${x},${y}`).toBe(false); used.add(at(x, y)); expect(inLake(x, y)).toBe(false) }
        }
      }
      expect(homes, `seed ${seed}`).toBeGreaterThan(9)
      expect(plots.length, `seed ${seed}`).toBeGreaterThan(10)
      expect(graves.length).toBeGreaterThan(7)
      expect(site.x + SIZE[site.kind][0]).toBeLessThanOrEqual(W)
    }
  }, 60_000)
})

describe('the clock on the wall', () => {
  const now = 1_800_000_000_000
  const full = (r: Real, at: number) => catchUp(r, at, () => false)

  it('runs sixteen days in the valley for each real one, and is the same however often it looks', () => {
    const once = begin(5, now)
    const often = begin(5, now)
    const at = now + 5 * 86_400_000
    full(once, at)
    for (let t = now; t <= at; t += 3_333_333) full(often, t)
    full(often, at)
    expect(once.valley.hour).toBe(6 + 5 * 16 * 24)
    expect(often.valley).toEqual(once.valley)
  })

  it('carries on from a save as if nothing had happened, through the end of an age', () => {
    const kept = begin(3, now)
    full(kept, now + 4 * 86_400_000)
    const back = fromText(toText(kept))
    const at = now + 8 * 86_400_000
    full(kept, at)
    full(back, at)
    expect(kept.valley.sea).toBeTruthy()
    expect(back.zero).toBe(kept.zero)
    expect(back.valley.hour).toBe(kept.valley.hour)
    expect(living(back.valley)).toEqual(living(kept.valley))
  })

  it('takes about six real days for an age', () => {
    const ages = seeds.slice(0, 20).map((seed) => (run(newValley(seed), over).hour * HOUR_MS) / 86_400_000).sort((a, b) => a - b)
    expect(ages[10]).toBeGreaterThan(5)
    expect(ages[10]).toBeLessThan(7)
  }, 60_000)

  it('is not upset by a clock that was wrong, or by a file that is something else', () => {
    const r = begin(5, now)
    full(r, now + 86_400_000)
    const hour = r.valley.hour
    for (const wrong of [now - 9e11, now + 9e11]) { steady(r, wrong); full(r, wrong); expect(r.valley.hour - hour).toBeLessThan(3) }
    expect(() => fromText('{}')).toThrow()
    expect(() => fromText('hello')).toThrow()
  })
})

describe('one world for everyone', () => {
  it('is worked out only with arithmetic that every browser does alike', () => {
    for (const f of ['src/city/sim.ts', 'src/city/layout.ts', 'src/city/sea.ts', 'src/city/sea-plan.ts', 'src/city/blaze.ts', 'src/city/perils.ts', 'src/city/magma.ts', 'src/city/magma-plan.ts', 'src/city/bubble.ts', 'src/city/polluted.ts', 'src/city/green.ts', 'src/city/green-plan.ts', 'src/city/fort.ts', 'src/city/winter.ts', 'src/city/sand.ts', 'src/city/trails.ts', 'src/city/wood.ts', 'src/city/patches.ts', 'src/city/polluted-plan.ts', 'src/wonders/land.ts']) {
      const code = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '')
      expect(code.match(/Math\.(?!min|max|floor|ceil|round|abs|sqrt|sign|trunc|imul)\w+|\*\*|\bDate\b|toLocale|\bIntl\b/g), f).toBe(null)
    }
  })

  it('is the same from a snapshot as from the beginning, whenever anyone turns up', () => {
    const now = 1_800_000_000_000
    const day = 86_400_000
    const first = begin(9, now)
    catchUp(first, now + 3 * day, () => false)
    const w = readWorld(JSON.stringify({ id: 'a', build: 'b', ...JSON.parse(toText(first)) }))
    const at = now + 20 * day
    const early = join(w, now + 4 * day, 'b')
    for (let t = now + 4 * day; t < at; t += day / 3) catchUp(early, t, () => false)
    catchUp(early, at, () => false)
    const late = join(w, at, 'b')
    catchUp(late, at, () => false)
    catchUp(first, at, () => false)
    // News that's long over is dropped from a snapshot. It has no bearing on anything.
    const same = (r: Real) => ({ ...r.valley, news: r.valley.news.slice(-1) })
    expect(same(late)).toEqual(same(early))
    expect(same(late)).toEqual(same(first))
  }, 60_000)
})
