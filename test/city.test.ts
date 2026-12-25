import { describe, expect, it } from 'vitest'
import { H, SIZE, TOP, W, at, inLake, ring } from '../src/wonders/land'
import { textWidth } from '../src/core/font'
import { Camera } from '../src/city/camera'
import { Crew, clearKey, houseKey } from '../src/city/crew'
import { Seats } from '../src/city/seats'
import { golden, layGround } from '../src/city/layout'
import { DAY, TROUBLE, depth, living, newValley, over, snow, step, threat, topple, wet, years, type Danger, type Valley } from '../src/city/sim'

const seeds = Array.from({ length: 40 }, (_, n) => n + 1)
const run = (v: Valley, until: (v: Valley) => boolean, each: (v: Valley) => void = () => {}) => {
  for (let n = 0; n < 110 * DAY && !until(v); n++) { step(v); each(v) }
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
      expect(v.hour / DAY, `seed ${seed}`).toBeLessThan(90)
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
    const wait: Record<string, Danger> = { cold: 'cold', hunger: 'hunger', sick: 'sick', flood: 'flood' }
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
      expect(plots.length, `seed ${seed}`).toBeGreaterThan(11)
      expect(graves.length).toBeGreaterThan(7)
      expect(site.x + SIZE[site.kind][0]).toBeLessThanOrEqual(W)
    }
  }, 60_000)
})

describe('the people you see', () => {
  it('do nearly everything by hand, never walk on the lake, and stay in through a blizzard', () => {
    let hand = 0
    let hurried = 0
    for (const seed of seeds.slice(0, 6)) {
      const v = newValley(seed)
      const crew = new Crew()
      let carry = 0
      while (v.phase !== 'gold') {
        carry += 0.05 * 4.6
        for (; carry >= 1; carry--) step(v)
        crew.update(v, 0.05, null)
        for (const w of crew.workers) {
          if (w.hidden) continue
          expect(w.x >= 0 && w.x < W && w.y >= TOP && w.y < H).toBe(true)
          expect(inLake(w.x, w.y), `seed ${seed} at ${w.x},${w.y}`).toBe(false)
        }
        if (v.cold && v.hour === v.cold.peak + 40 && snow(v) > 0.9) expect(crew.workers.filter((w) => !w.hidden).length, `seed ${seed}`).toBeLessThan(4)
      }
      hand += crew.byHand
      hurried += crew.hurried
    }
    expect(hand / (hand + hurried), `${hand} by hand, ${hurried} hurried`).toBeGreaterThan(0.85)
  }, 240_000)

  it('are kept in the picture, by a camera that mostly keeps still', () => {
    let seen = 0
    let missed = 0
    let moves = 0
    let time = 0
    for (const seed of seeds.slice(0, 10)) {
      const v = newValley(seed)
      const crew = new Crew()
      const camera = new Camera()
      let carry = 0
      let was = camera.aim(v, [], time)
      while (v.phase === 'dust' || (v.phase === 'grow' && v.hour < 35 * DAY)) {
        carry += 0.05 * 4.6
        for (; carry >= 1; carry--) step(v)
        crew.update(v, 0.05, null)
        time += 0.05
        const f = camera.aim(v, crew.workers, time)
        if (f !== was) moves++
        was = f
        if (f.zoom > 1) for (const w of crew.workers) if (!w.hidden) { seen++; if (Math.abs(w.x + 0.5 - f.x) > W / 2 / f.zoom || Math.abs(w.y + 0.5 - f.y) > H / 2 / f.zoom) missed++ }
      }
    }
    expect(missed / seen).toBeLessThan(0.01)
    expect(time / moves).toBeGreaterThan(10)
  }, 240_000)

  it('carry on through high water at every size of valley', () => {
    for (const seed of seeds.slice(0, 8)) for (const size of [1, 4, 10]) {
      const v = run(newValley(seed), (o) => o.houses.length >= size && o.empty === null)
      const crew = new Crew()
      TROUBLE.flood(v)
      for (let n = 0; n < 5 * DAY; n++) { step(v); for (let k = 0; k < 4; k++) crew.update(v, 0.05, null) }
    }
  }, 120_000)

  it('lay the golden city by hand, and finish it in time', () => {
    for (const seed of seeds.slice(0, 8)) {
      const v = run(newValley(seed), (o) => o.phase === 'gold')
      const crew = new Crew()
      crew.catchUp(v)
      const g = golden(seed, v.site, v.standing)
      const all = g.tiles.flatMap((t, i) => (t ? [i] : []))
      let carry = 0
      while (v.phase === 'gold') {
        for (carry += 0.04 * 4.6; carry >= 1; carry--) step(v)
        crew.update(v, 0.04, v.rings ? g : null)
      }
      expect(all.filter((i) => crew.golden(i)).length / all.length, `seed ${seed}`).toBeGreaterThan(0.97)
      expect(crew.hurried / (crew.byHand + crew.hurried), `seed ${seed}`).toBeLessThan(0.08)
    }
  }, 240_000)
})

describe('the crowd', () => {
  it('gives everyone a seat of their own, and lets them keep it', () => {
    for (const seed of seeds.slice(0, 10)) {
      const seats = new Seats()
      let was = new Map<number, unknown>()
      let moves = 0
      run(newValley(seed), (o) => o.phase === 'flood', (v) => {
        seats.update(v)
        const now = new Map(seats.seats.filter((s) => s.who).map((s) => [s.who!.id, s]))
        expect(now.size, `seed ${seed} day ${v.hour / DAY}`).toBe(living(v).length)
        if (seats.moves === moves) for (const [id, s] of now) if (was.has(id)) expect(was.get(id)).toBe(s)
        moves = seats.moves
        was = now
      })
      // Everyone changes places only when the faces have to change size.
      expect(moves, `seed ${seed}`).toBeLessThan(16)
    }
  }, 240_000)

  it('sits families together', () => {
    let near = 0
    let any = 0
    let n = 0
    for (const seed of seeds.slice(0, 10)) {
      const v = run(newValley(seed), (o) => o.phase === 'build' && o.stones > 500 && o.empty === null)
      const seats = new Seats()
      seats.update(v)
      const all = seats.seats.filter((s) => s.who)
      for (const a of all) for (const b of all) if (a !== b) {
        const d = Math.hypot(a.col - b.col, a.row - b.row)
        if (a.who!.home === b.who!.home) { near += d; n++ }
        any += d / (all.length * (all.length - 1)) / 10
      }
    }
    expect(near / n).toBeLessThan(any * 0.5)
  }, 120_000)

  it('is born, grows up, goes gray and dies', () => {
    const ages = new Set<string>()
    const v = run(newValley(8), (o) => o.phase === 'build' && o.stones > 500, (o) => living(o).forEach((p) => ages.add(years(o, p))))
    expect(ages.size).toBe(4)
    for (const p of living(v)) expect((v.hour - p.born) / DAY).toBeLessThan(38)
  }, 60_000)
})

describe('what is told', () => {
  /** Runs a valley with people on the map, and hands over each new piece of news as it comes. */
  const watch = (v: Valley, until: (v: Valley) => boolean, each: (crew: Crew, fresh: Valley['news']) => void) => {
    const crew = new Crew()
    if (v.phase !== 'dust') crew.catchUp(v)
    let carry = 0
    let told = v.news.length
    for (let n = 0; n < 90_000 && !until(v); n++) {
      for (carry += 0.05 * 4.6; carry >= 1; carry--) step(v)
      crew.update(v, 0.05, null)
      each(crew, v.news.slice(told))
      told = v.news.length
    }
    return crew
  }
  const flooded = (v: Valley) => Array.from({ length: W * H }, (_, i) => i).filter((i) => i >= TOP * W && !inLake(i % W, Math.floor(i / W)) && wet(v, i)).length

  it('is true of the lake: it always rises, and a house is only washed away if one is', () => {
    let washed = 0
    for (const seed of seeds.slice(0, 14)) for (const size of [3, 12]) {
      const v = run(newValley(seed), (o) => o.houses.length >= size && o.empty === null && !threat(o))
      v.nextEvent = 1e9
      TROUBLE.flood(v)
      const from = v.news.length
      let most = 0
      const homes = v.houses.length
      run(v, (o) => o.high === null, (o) => { most = Math.max(most, flooded(o)) })
      expect(most, `seed ${seed}`).toBeGreaterThan(30)
      const said = v.news.slice(from).some((n) => /washed/.test(n.text))
      expect(said, `seed ${seed}`).toBe(v.washed.length > 0)
      if (said) washed++
      expect(v.washed.length, `seed ${seed}`).toBeLessThan(Math.max(2, homes * 0.55))
    }
    // It happens often enough to be seen, but it isn't every time.
    expect(washed).toBeGreaterThan(3)
    expect(washed).toBeLessThan(20)
  }, 240_000)

  it('has nobody working in deep water', () => {
    for (const seed of seeds.slice(0, 8)) {
      const v = run(newValley(seed), (o) => o.houses.length >= 6 && o.empty === null && !threat(o))
      v.nextEvent = 1e9
      TROUBLE.flood(v)
      watch(v, (o) => o.high === null, (crew) => {
        for (const w of crew.workers) if (w.working && !w.hidden) expect(depth(v, at(Math.round(w.x), Math.round(w.y))), `seed ${seed}`).toBeLessThan(0.4)
      })
    }
  }, 240_000)

  it('shows travelers walking in from the edge', () => {
    for (const seed of seeds.slice(0, 8)) {
      const v = run(newValley(seed), (o) => o.houses.length >= 5 && o.empty === null && !threat(o))
      v.nextEvent = 1e9
      const ids = new Set(living(v).map((p) => p.id))
      TROUBLE.families(v)
      const came = new Set<number>()
      const from = v.hour
      watch(v, (o) => o.hour > from + 40, (crew) => {
        for (const w of crew.workers) if (!ids.has(w.who) && w.hidden) { expect(w.x).toBe(0); came.add(w.who) }
      })
      expect(came.size, `seed ${seed}`).toBeGreaterThanOrEqual(5)
    }
  }, 120_000)

  it('has people climb the pyramid themselves, stay dry on it, and build every raft', () => {
    for (const seed of seeds.slice(0, 10)) {
      const v = run(newValley(seed), (o) => o.phase === 'flood')
      const crew = new Crew()
      crew.catchUp(v)
      let carry = 0
      const was = new Map<number, [number, number]>()
      let up = 0
      while (!over(v)) {
        for (carry += 0.05 * 4.6; carry >= 1; carry--) step(v)
        crew.update(v, 0.05, null)
        for (const w of crew.workers) {
          const p = was.get(w.who)
          // Nobody jumps from one place to another.
          if (p && !w.hidden) expect(Math.hypot(w.x - p[0], w.y - p[1]), `seed ${seed}`).toBeLessThan(0.6)
          was.set(w.who, [w.x, w.y])
          // The water reaches 58% of the way down from the top.
          if (w.aloft && w.raft === undefined && !w.path.length) expect(w.y - v.site.y, `seed ${seed}`).toBeLessThan(4)
        }
        up = Math.max(up, crew.workers.filter((w) => w.aloft).length)
      }
      expect(v.saved.length).toBe(16)
      expect(up, `seed ${seed}`).toBe(16)
      expect(living(v).length).toBe(16)
      expect(crew.lashed.size, `seed ${seed}`).toBeGreaterThan(9)
    }
  }, 240_000)

  it('digs a grave for the dead, more as more die, and never builds over one', () => {
    for (const seed of seeds.slice(0, 12)) {
      const v = run(newValley(seed), (o) => o.phase === 'gold')
      expect(v.yard.length).toBeGreaterThan(Math.min(v.graves.length, 10, v.buried) - 1)
      const g = golden(seed, v.site, v.standing, v.graves.slice(0, v.yard.length + 5))
      const built = new Set(g.things.filter((o) => o.what === 'house' || o.what === 'palace').flatMap((o) => [at(o.x, o.y), at(o.x + 1, o.y), at(o.x, o.y + 1), at(o.x + 1, o.y + 1)]))
      for (const c of v.graves.slice(0, v.yard.length)) { expect(g.tiles[at(...c)]).toBe('yard'); expect(built.has(at(...c))).toBe(false) }
      if (v.yard.length) expect(g.things.filter((o) => o.what === 'gate').length).toBe(1)
    }
  }, 120_000)
})

describe('the old wonder', () => {
  it('is a ruin from the start, loses more all the time, and falls partway through the age', () => {
    const when: number[] = []
    for (const seed of seeds) {
      const v = newValley(seed)
      expect(v.fallen).toBeGreaterThan(0.1)
      let was = 0
      run(v, (o) => o.fell !== null, (o) => { expect(o.fallen).toBeGreaterThanOrEqual(was); was = o.fallen })
      expect(v.phase, `seed ${seed}`).not.toBe('gold')
      const fell = v.fell!
      // There's always a warning first.
      expect(fell - v.groaned!).toBeGreaterThanOrEqual(20)
      run(v, (o) => o.phase === 'after')
      when.push(fell / v.hour)
      expect(v.news.filter((n) => /tree falls/.test(n.text)).length).toBe(1)
    }
    when.sort((a, b) => a - b)
    expect(when[2]).toBeGreaterThan(0.3)
    expect(when[when.length - 1]).toBeLessThan(0.76)
  }, 240_000)

  it('kills only people who are under it, never everyone, and never says so if nobody died', () => {
    for (const seed of seeds.slice(0, 20)) {
      const v = run(newValley(seed), (o) => o.houses.length >= 10 && o.empty === null && o.fell === null || o.phase === 'build')
      if (v.fell !== null) continue
      const crew = new Crew()
      crew.catchUp(v)
      let carry = 0
      for (let n = 0; n < 200; n++) { for (carry += 0.23; carry >= 1; carry--) step(v); if (v.fell !== null) break; crew.update(v, 0.05, null) }
      if (v.fell !== null) continue
      const before = living(v).length
      const from = v.news.length
      crew.onLoss = (w) => { if (v.crushed.includes(w.who)) expect(v.rubble.some(([a, b]) => Math.abs(a - w.x) < 1.5 && Math.abs(b - w.y) < 1.5) || w.hidden, `seed ${seed} at ${w.x},${w.y}`).toBe(true) }
      topple(v)
      expect(living(v).length).toBe(before - v.crushed.length)
      expect(living(v).length).toBeGreaterThan(before * 0.6)
      expect(v.news.slice(from).some((n) => /in the rubble/.test(n.text))).toBe(v.crushed.length > 0)
      for (let n = 0; n < 20; n++) crew.update(v, 0.05, null)
    }
  }, 120_000)

  it('is cleared by hand, and nothing is built until it is', () => {
    for (const seed of seeds.slice(0, 10)) {
      const v = run(newValley(seed), (o) => o.fell !== null)
      const crew = new Crew()
      crew.catchUp(v)
      let carry = 0
      while (v.phase === 'grow' || v.phase === 'build') {
        for (carry += 0.23; carry >= 1; carry--) step(v)
        crew.update(v, 0.05, null)
        const left = new Set(v.rubble.map((c) => at(...c)).filter((i) => !crew.has(clearKey(i))))
        if (left.size) for (const h of v.houses) if (crew.house(houseKey(h.plot, h.since)) >= 0 && h.since > v.fell!) { const p = v.plots[h.plot]; expect(left.has(at(p.x, p.y)), `seed ${seed}`).toBe(false) }
      }
      expect(v.rubble.filter((c) => !crew.has(clearKey(at(...c)))).length, `seed ${seed}`).toBe(0)
      // New houses stand clear of the wonder, the water, and one another.
      expect(v.quarter).not.toBe(null)
      const solid = new Set<number>()
      for (const p of v.plots) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const i = at(p.x + a, p.y + b)
        expect(solid.has(i), `seed ${seed}`).toBe(false)
        solid.add(i)
        expect(ring(v.site, p.x + a, p.y + b)).toBeGreaterThan(0)
        expect(inLake(p.x + a, p.y + b)).toBe(false)
      }
    }
  }, 240_000)
})
