import { describe, expect, it } from 'vitest'
import { H, SIZE, TOP, W, at, inLake, ring } from '../src/wonders/land'
import { textWidth } from '../src/core/font'
import { Camera } from '../src/city/camera'
import { Crew, fieldKey, graveKey, houseKey, lineAt, potAt, storeAt } from '../src/city/crew'
import { Seats } from '../src/city/seats'
import { golden, layGround } from '../src/city/layout'
import { DAY, TROUBLE, depth, famished, living, newValley, over, snow, step, threat, topple, wet, years, type Danger, type Valley } from '../src/city/sim'

const seeds = Array.from({ length: 40 }, (_, n) => n + 1)
const run = (v: Valley, until: (v: Valley) => boolean, each: (v: Valley) => void = () => {}) => {
  for (let n = 0; n < 260 * DAY && !until(v); n++) { step(v); each(v) }
  return v
}

describe('what is told', () => {
  /** Runs a valley with people on the map, and hands over each new piece of news as it comes. */
  const watch = (v: Valley, until: (v: Valley) => boolean, each: (crew: Crew, fresh: Valley['news']) => void) => {
    const crew = new Crew()
    crew.catchUp(v)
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
      const [from, start] = [v.news.length, v.hour]
      let most = 0
      const homes = v.houses.length
      run(v, (o) => o.high === null, (o) => { most = Math.max(most, flooded(o)) })
      expect(most, `seed ${seed}`).toBeGreaterThan(30)
      const gone = v.washed.filter((o) => o.hour >= start).length
      const said = v.news.slice(from).some((n) => /washed/.test(n.text))
      expect(said, `seed ${seed}`).toBe(gone > 0)
      if (said) washed++
      expect(gone, `seed ${seed}`).toBeLessThan(Math.max(2, homes * 0.55))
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

  it('shows everything that stands, whatever is going on when the page is opened', () => {
    for (const seed of seeds.slice(0, 4)) for (const id of ['cold', 'hunger', 'sick', 'sand', 'flood', 'fire', 'fall']) {
      const v = run(newValley(seed), (o) => o.houses.length >= 8 && o.empty === null && o.fell === null && !threat(o) || o.phase === 'gold')
      v.nextEvent = 1e9
      TROUBLE[id](v)
      const until = v.hour + 6 * DAY
      for (; v.hour < until && v.empty === null; step(v)) if (v.hour % 12 === 0) {
        const crew = new Crew()
        crew.catchUp(v)
        for (const h of v.houses) expect(crew.house(houseKey(h.plot, h.since)), `${id} ${seed}`).toBe(1)
        v.yard.forEach((_, k) => expect(crew.has(graveKey(k)), `${id} ${seed}`).toBe(true))
        // Except where rubble lies on a field.
        const under = new Set(v.rubble.map((c) => at(...c)))
        v.farms.forEach((f, n) => { if (f.opened !== null && v.hour - f.opened > 60 && !f.cells.some((c) => under.has(at(...c)))) expect(crew.has(fieldKey(n, f.cells.length - 1)), `${id} ${seed}`).toBe(true) })
      }
    }
  }, 120_000)
})
