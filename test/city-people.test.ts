import { describe, expect, it } from 'vitest'
import { H, TOP, W, at, inLake, ring } from '../src/city/land'
import { Camera, Glide } from '../src/city/camera'
import { Crew } from '../src/city/crew'
import { lineAt, potAt, storeAt, storeTiles } from '../src/city/home'
import { clearKey, houseKey } from '../src/city/keys'
import { Seats } from '../src/city/seats'
import { door, golden } from '../src/city/layout'
import { DAY, LONG, TROUBLE, depth, famished, living, night, newValley, snow, step, stormy, threat, topple, years, type Valley } from '../src/city/sim'
import { HOUR_MS, SLOW } from '../src/city/real'
import { run, seedsTo } from './ages'

const seeds = seedsTo(40)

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
          // Unless their clothes were on fire a moment ago.
          if (w.ablaze === undefined && !w.soaked) expect(inLake(w.x, w.y), `seed ${seed} at ${w.x},${w.y}`).toBe(false)
        }
        if (v.cold && !v.cold.gentle && v.hour === v.cold.peak + 12 && snow(v) > 0.9) expect(crew.workers.filter((w) => !w.hidden).length, `seed ${seed}`).toBeLessThan(4)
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
      while ((v.phase === 'grow' && v.hour < 35 * DAY)) {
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
    // Now and then somebody goes a long way for wood.
    expect(missed / seen).toBeLessThan(0.025)
    expect(time / moves).toBeGreaterThan(10)
  }, 240_000)

  it('carry on through high water at every size of valley', () => {
    for (const seed of seeds.slice(0, 8)) for (const size of [1, 4, 10]) {
      const v = run(newValley(seed), (o) => o.houses.length >= size && o.empty === null)
      const crew = new Crew()
      TROUBLE.flood(v)
      for (let n = 0; n < 5 * DAY; n++) { step(v); for (let k = 0; k < 4; k++) crew.update(v, 0.05, null) }
      // Once it has gone down they're about again, on dry land.
      while (v.high || night(v.hour % 24) > 0.1 || threat(v)) { step(v); for (let k = 0; k < 20; k++) crew.update(v, 0.05, null) }
      if (v.empty === null) expect(crew.workers.some((w) => !w.hidden), `seed ${seed}, ${size} houses`).toBe(true)
      for (const w of crew.workers) if (!w.hidden) expect(depth(v, at(Math.max(0, Math.round(w.x)), Math.round(w.y)))).toBeLessThan(0.3)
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
    for (const p of living(v)) expect((v.hour - p.born) / DAY).toBeLessThan(38 * LONG)
  }, 60_000)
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
      for (const p of v.plots.slice(0, v.lots)) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const i = at(p.x + a, p.y + b)
        expect(solid.has(i), `seed ${seed}`).toBe(false)
        solid.add(i)
        expect(ring(v.site, p.x + a, p.y + b)).toBeGreaterThan(0)
        expect(inLake(p.x + a, p.y + b)).toBe(false)
      }
    }
  }, 240_000)
})

describe('the moving picture', () => {
  it('never jumps, however often it changes its mind, and settles', () => {
    const g = new Glide()
    const places = [{ x: 9, y: 6, zoom: 2 }, { x: 17.5, y: 11, zoom: 1 }, { x: 24, y: 14, zoom: 1.5 }, { x: 10, y: 14, zoom: 2 }]
    let was = g.step(0)
    let pace = 0
    for (let n = 1; n < 1200; n++) {
      if (n % 70 === 0) g.aim(places[(n / 70) % 4])
      const now = g.step(n / 30)
      const moved = Math.hypot(now.x - was.x, now.y - was.y)
      expect(moved).toBeLessThan(0.45)
      expect(Math.abs(Math.log2(now.zoom / was.zoom))).toBeLessThan(0.05)
      // It gathers speed and loses it, and never starts or stops dead.
      expect(Math.abs(moved - pace)).toBeLessThan(0.16)
      pace = moved
      was = now
    }
    g.aim(places[1])
    for (let n = 1200; n < 1500; n++) was = g.step(n / 30)
    expect(g.moving).toBe(false)
    expect(was).toEqual(places[1])
  })
})

describe('hunger', () => {
  const famine = (seed: number, size: number, each: (crew: Crew, v: Valley) => void) => {
    const v = run(newValley(seed), (o) => o.houses.length >= size && o.empty === null && !threat(o) && o.farms.some((f) => f.opened !== null) && o.food > 4)
    v.nextEvent = 1e9
    const crew = new Crew()
    crew.catchUp(v)
    TROUBLE.hunger(v)
    const from = v.hour
    for (let carry = 0; v.hour < from + 16 * DAY && v.empty === null && v.phase !== 'gold';) { for (carry += 0.23; carry >= 1; carry--) step(v); crew.update(v, 0.05, null); each(crew, v) }
    return { crew, v }
  }

  it('empties the store by hand, and never says it is empty before it is', () => {
    let emptied = 0
    for (const seed of seeds.slice(0, 8)) for (const size of [5, 14]) {
      let was = -1
      let low = 99
      famine(seed, size, (crew) => {
        // Nothing comes or goes but what somebody carries, three at most.
        if (was >= 0 && crew.stock !== was) expect(Math.abs(crew.stock - was), `seed ${seed}`).toBeLessThanOrEqual(9)
        if (was > crew.stock) expect(crew.workers.some((w) => w.load === 'home'), `seed ${seed}`).toBe(true)
        was = crew.stock
        low = Math.min(low, crew.stock)
      })
      if (low <= 1) emptied++
    }
    expect(emptied).toBeGreaterThan(9)
  }, 120_000)

  it('strips the ground nearest the houses first, and it all grows back', () => {
    for (const seed of seeds.slice(0, 8)) {
      let most = 0
      const { crew, v } = famine(seed, 8, (c) => { most = Math.max(most, c.picked.size) })
      expect(most, `seed ${seed}`).toBeGreaterThan(7)
      if (v.empty !== null || v.phase !== 'build' || v.stones > 200) continue
      v.food = 6
      v.nextEvent = 1e9
      let carry = 0
      for (const from = v.hour; v.hour < from + 8 * DAY;) { v.food = 6; for (carry += 0.23; carry >= 1; carry--) step(v); crew.update(v, 0.05, null) }
      expect(crew.picked.size, `seed ${seed}`).toBeLessThan(most * 0.3)
    }
  }, 120_000)

  it('stops the building, and nobody waits, sits or stores food in the lake', () => {
    for (const seed of seeds) {
      const v = run(newValley(seed), (o) => o.houses.length > 1)
      const [x, y] = potAt(v)
      expect(inLake(x, y) || inLake(x + 1, y), `pot ${seed}`).toBe(false)
      const s = storeAt(v)!
      expect(s, `store ${seed}`).toBeTruthy()
      for (const i of storeTiles(v)) expect(inLake(i % W, Math.floor(i / W)), `store ${seed}`).toBe(false)
      expect(Math.hypot(s.x - x, s.y - y), `store ${seed}`).toBeLessThan(12)
      expect(lineAt(v).length, `line ${seed}`).toBeGreaterThan(2)
      for (const c of lineAt(v)) expect(inLake(...c), `line ${seed}`).toBe(false)
    }
    const v = run(newValley(4), (o) => o.phase === 'build' && o.stones > 100 && !threat(o))
    v.nextEvent = 1e9
    TROUBLE.hunger(v)
    let hungry = 0
    run(v, (o) => o.blight === null, (o) => { if (famished(o)) hungry++ })
    expect(hungry).toBeGreaterThan(12)
  }, 120_000)
})

describe('the night', () => {
  it('falls once a day, slowly, and never all at once', () => {
    expect(night(12)).toBe(0)
    expect(night(0)).toBe(1)
    for (let h = 0; h < 48; h += 0.05) expect(Math.abs(night(h + 0.05) - night(h))).toBeLessThan(0.05)
  })

  it('sends people home to bed on foot, a few at a time, and brings them all out again', () => {
    for (const seed of seeds.slice(0, 6)) for (const size of [1, 9]) {
      const v = run(newValley(seed), (o) => o.houses.length >= size && o.empty === null && !threat(o) && o.hour % DAY === 12)
      v.nextEvent = 1e9
      const crew = new Crew()
      crew.catchUp(v)
      crew.slow = 20
      const was = new Map<number, [number, number, boolean]>()
      let least = 99
      let day = 0
      let gone = 0
      for (let h = v.hour; h < v.hour + 1; h += 0.01) { crew.dark = night(h); crew.update(v, 0.05, null) }
      for (let n = 0; n < 24 * 40; n++) {
        if (n && n % 40 === 0) step(v)
        crew.dark = night(v.hour + (n % 40) / 40)
        const before = crew.workers.filter((w) => w.hidden).length
        for (let k = 0; k < 6; k++) crew.update(v, 0.05, null)
        gone = Math.max(gone, crew.workers.filter((w) => w.hidden).length - before)
        for (const w of crew.workers) {
          const p = was.get(w.who)
          if (p && !p[2] && !w.hidden) expect(Math.hypot(w.x - p[0], w.y - p[1]), `seed ${seed}`).toBeLessThan(1.6)
          // Whoever has just gone to bed was at somebody's door.
          if (p && !p[2] && w.hidden && !stormy(v)) expect(v.houses.some((o) => { const [x, y] = door(v.plots[o.plot]); return Math.hypot(x - w.x, y - w.y) < 1.6 }), `seed ${seed}`).toBe(true)
          was.set(w.who, [w.x, w.y, w.hidden])
        }
        const out = crew.workers.filter((w) => !w.hidden).length
        if (crew.dark === 1) least = Math.min(least, out)
        if (v.hour % DAY === 10) day = Math.max(day, out)
      }
      expect(least, `seed ${seed} ${size}`).toBeLessThan(size > 1 ? 7 : 3)
      expect(day, `seed ${seed} ${size}`).toBeGreaterThan(least)
      expect(gone, `seed ${seed}`).toBeLessThan(6)
    }
  }, 60_000)

  it('finds the first family with a roof over their heads', () => {
    for (const seed of seeds.slice(0, 12)) {
      const v = newValley(seed)
      expect(living(v).length).toBe(2)
      const crew = new Crew()
      crew.catchUp(v)
      crew.slow = SLOW
      while (v.hour < 21) { step(v); crew.dark = night(v.hour); for (let k = 0; k < HOUR_MS / 300; k++) crew.update(v, 0.3, null) }
      expect(crew.house(houseKey(v.houses[0].plot, v.houses[0].since)), `seed ${seed}`).toBe(1)
    }
  }, 60_000)
})
