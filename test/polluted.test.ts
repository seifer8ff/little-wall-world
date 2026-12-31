import { describe, expect, it } from 'vitest'
import { lull } from '../src/city/winter'
import { edge, rim } from '../src/city/bubble'
import { Glaziers, KILN, mendKey, plantKey, roofKey } from '../src/city/glaziers'
import { ROOTS, kept, livable, seedbed } from '../src/city/patches'
import { planOf, poison, pooled } from '../src/city/polluted'
import { layPolluted } from '../src/city/polluted-plan'
import { DAY, TROUBLE, ageOf, follow, living, newMagmaValley, newPollutedValley, over, progress, step, threat, type Valley } from '../src/city/sim'
import { stateOf } from '../src/city/side'
import { HOUR_MS, SLOW, fromText, toText } from '../src/city/real'
import { H, TOP, W, at, ring, type Cell } from '../src/city/land'

const HOUSE: Cell[] = [[0, 0], [1, 0], [0, 1], [1, 1]]
const run = (v: Valley, until: (v: Valley) => boolean) => { while (!until(v) && v.hour < 420 * DAY) step(v); return v }
const town = (seed: number, more: (v: Valley) => boolean = () => true) => { const v = run(newPollutedValley(seed), (o) => o.houses.length >= 5 && living(o).length > 20 && o.empty === null && !threat(o) && more(o)); v.nextEvent = 1e9; return v }
/** Runs the valley and its people together, as the page does. */
const watch = (v: Valley, hours: number, look: (c: Glaziers) => void = () => {}, c = new Glaziers()) => {
  let part = 0
  for (let t = 0; t < hours && !over(v); t += 0.23 * lull(v)) { part += 0.23 * lull(v); while (part >= 1) { part--; if (!over(v)) step(v) } c.exact = v.hour + part; c.update(v, 0.05); look(c) }
  return c
}

describe('the ground in the polluted age', () => {
  it('has room for a town inside the first bubble, and for at least two more bubbles around it', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const old = newMagmaValley(seed).site
      const p = layPolluted(seed, old)
      const { lobes } = p.bubble
      const first = lobes.slice(0, lobes.length - p.rooms.length)
      expect(p.plots.length, `plots ${seed}`).toBeGreaterThanOrEqual(4)
      // Every house outside is on a patch, all of it, and so are its doorstep and a field.
      expect(p.sites.length, `patches ${seed}`).toBeGreaterThanOrEqual(2)
      expect(p.sites.flatMap((s) => s.plots).sort((a, b) => a - b)).toEqual(Array.from({ length: p.outside }, (_, k) => k))
      for (const s of p.sites) for (const n of s.plots) for (const [a, b] of [...HOUSE, [0, 2]]) expect(Math.hypot(p.plots[n].x + a + 0.5 - s.x, (p.plots[n].y + b + 0.5 - s.y) * 1.35)).toBeLessThan(s.size)
      expect(p.fields.length, `fields ${seed}`).toBeGreaterThanOrEqual(4)
      expect(p.rooms.length, `rooms ${seed}`).toBeGreaterThanOrEqual(2)
      // The first bubble stands clear of the furnace, and nothing of any of them is off the map.
      for (let y = TOP; y < H; y++) for (let x = 0; x < W; x++) if (rim(p.bubble, x + 0.5, y + 0.5, first) < 1) expect(ring(old, x, y)).toBeGreaterThan(0)
      for (const l of lobes) { expect(l.x - l.rx).toBeGreaterThan(0); expect(l.x + l.rx).toBeLessThan(W); expect(l.y - l.ry).toBeGreaterThan(TOP); expect(l.y + l.ry).toBeLessThan(H); expect(l.h, 'never tall and narrow').toBeLessThan(l.rx) }
      p.rooms.forEach((r, k) => {
        const l = lobes[first.length + k]
        expect(edge(p.bubble, l, r.spring[0] + 0.5, r.spring[1] + 0.5)).toBeLessThan(0.95)
        // A stream runs all the way to it from the water there already is.
        const wet = new Set([...p.pond, ...p.rooms.slice(0, k).flatMap((o) => o.run)].map((c) => at(...c)))
        for (const [x, y] of r.run) { expect([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => wet.has(at(x + a, y + b))), `a gap in the stream ${seed}`).toBe(true); wet.add(at(x, y)) }
        expect(wet.has(at(...r.spring))).toBe(true)
        for (const [x, y] of r.homes) for (const [a, b] of HOUSE) expect(wet.has(at(x + a, y + b)), `a house in the stream ${seed}`).toBe(false)
      })
    }
  }, 120_000)

  it('is never laid out the same way twice', () => {
    const plans = Array.from({ length: 16 }, (_, k) => layPolluted(k + 1, newMagmaValley(k + 1).site))
    expect(new Set(plans.map((p) => p.rooms.map((r) => r.spring.join()).join(';'))).size).toBe(16)
    expect(new Set(plans.map((p) => p.bubble.pattern)).size).toBeGreaterThan(2)
    expect(new Set(plans.map((p) => p.rooms.length)).size).toBeGreaterThan(1)
  }, 60_000)
})

describe('the polluted age', () => {
  it('always gets to its end in about two real weeks, and then to a green valley or the sea', () => {
    let first = 0
    let later = 0
    let green = 0
    const lasts: number[] = []
    for (let seed = 1; seed <= 40; seed++) {
      const v = newPollutedValley(seed)
      expect(living(v).length).toBe(4)
      let died = 0
      let was = v.empty
      run(v, (o) => { if (o.empty !== null && was === null) died++; was = o.empty; return over(o) })
      expect(over(v), `stuck ${seed}`).toBe(true)
      if (died) first++
      later += Math.max(0, died - 1)
      lasts.push(v.hour / DAY)
      const next = follow(v)
      if (v.polluted!.drains !== null) { green++; expect(ageOf(next)).toBe('green'); expect(next.seed).toBe(seed); expect(living(v).length).toBe(0) }
      else { expect(ageOf(next)).toBe('water'); expect(next.seed).toBe(seed + 1); expect(living(next).length).toBe(14); for (let n = 0; n < 40 * DAY; n++) step(next) }
    }
    expect(first).toBeLessThan(18)
    expect(later).toBeLessThan(4)
    expect(green).toBeGreaterThan(18)
    expect(green).toBeLessThan(34)
    expect(lasts.sort((a, b) => a - b)[20]).toBeGreaterThan(72)
    expect(lasts[39]).toBeLessThan(150)
  }, 120_000)

  it('the danger and the mood of every hour can be told', () => { run(newPollutedValley(3), (v) => { threat(v); for (const p of living(v)) stateOf(v, p); return over(v) }) }, 60_000)

  it('carries on the same from a saved copy', () => {
    const v = run(newPollutedValley(4), (o) => o.hour > 30 * DAY)
    const w = fromText(toText({ valley: v, zero: 0 })).valley
    v.news = []
    w.news = []
    for (let n = 0; n < 100 * DAY && !over(v); n++) { step(v); step(w) }
    expect(JSON.stringify(w)).toBe(JSON.stringify(v))
  }, 60_000)

  it('people do all the work, one bubble after another, and never walk through a wall', () => {
    for (const seed of [2, 4, 7]) {
      const v = newPollutedValley(seed)
      const { rooms, bubble, gate } = planOf(v)
      const first = bubble.lobes.slice(0, bubble.lobes.length - rooms.length)
      const inside = (i: number) => rim(bubble, (i % W) + 0.5, Math.floor(i / W) + 0.5, first) < 1
      const c = new Glaziers()
      let was = new Map<unknown, [number, number]>()
      watch(v, 400 * DAY, () => {
        for (const w of c.workers) {
          const p = was.get(w)
          if (!p) continue
          expect(Math.hypot(w.x - p[0], w.y - p[1])).toBeLessThan(0.6)
          if (v.phase !== 'build' || progress(v) < 0.22 || w.x < 0 || w.x > W - 1 || w.y > H - 1) continue
          const [a, b] = [at(Math.round(p[0]), Math.round(p[1])), at(Math.round(w.x), Math.round(w.y))]
          if (inside(a) !== inside(b)) expect(gate.some((g) => at(...g) === a || at(...g) === b), `through the wall ${seed}`).toBe(true)
        }
        was = new Map(c.workers.map((w) => [w, [w.x, w.y]]))
        // Each is walled in before it's glazed, and glazed before it's joined. The next is never begun before that.
        if (v.phase === 'gold') rooms.forEach((_, k) => { if (c.joined(k)) { expect(c.glazed(k)).toBe(1); expect(c.closed(k)).toBe(true) } if (k && c.opened(k)) expect(c.glazed(k - 1)).toBe(1) })
      }, c)
      expect(c.byHand).toBeGreaterThan(250)
      expect(c.hurried).toBeLessThan(c.byHand * 0.02)
      expect(c.has(KILN)).toBe(true)
      rooms.forEach((_, k) => expect(c.joined(k), `room ${k} of ${seed}`).toBe(true))
    }
  }, 120_000)

  it('poison spreads over everything but the spring, and the last geyser washes all of it away', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const v = run(newPollutedValley(seed), (o) => o.phase === 'build')
      const [x, y] = planOf(v).spring
      let foul = 0
      for (let i = TOP * W; i < W * H; i++) if (poison(v, (i % W) + 0.5, Math.floor(i / W) + 0.5) > 0) foul++
      expect(foul).toBeGreaterThan(200)
      expect(poison(v, x + 0.5, y + 0.5)).toBeLessThanOrEqual(0)
      run(v, (o) => o.phase === 'after')
      for (let i = TOP * W; i < W * H; i++) expect(poison(v, (i % W) + 0.5, Math.floor(i / W) + 0.5)).toBeLessThanOrEqual(0)
    }
  }, 60_000)

  it('what people build out in the poison starts clean, gets dirty, and is scrubbed clean again by hand', () => {
    for (const seed of [2, 4]) {
      const v = run(newPollutedValley(seed), (o) => o.houses.length >= 4)
      const houses = planOf(v).plots.slice(0, planOf(v).outside).map((p) => at(p.x, p.y))
      const seen = new Map(houses.map((i) => [i, { high: 0, washed: 0 }]))
      const c = new Glaziers()
      let left = 0
      watch(v, 60 * DAY, () => {
        if (v.phase !== 'grow' && v.phase !== 'build') return
        for (const [i, o] of seen) { const d = c.grime(i); expect(d).toBeGreaterThanOrEqual(0); expect(d).toBeLessThanOrEqual(1); if (d > 0.5) o.high = d; else if (d < 0.05 && o.high) { o.high = 0; o.washed++ } }
        left = Math.max(left, c.workers.filter((w) => w.job?.what === 'scrub').length)
      }, c)
      expect(left).toBeGreaterThan(0)
      expect([...seen.values()].reduce((n, o) => n + o.washed, 0), `scrubbed ${seed}`).toBeGreaterThan(3)
      expect(c.hurried).toBeLessThan(5)
    }
  }, 60_000)

  it('people sicken in the poison, get better on the grass, and give up work before it kills them', () => {
    for (const seed of [2, 9]) {
      const v = run(newPollutedValley(seed), (o) => o.hour > 24 * DAY && o.houses.length > 3)
      const c = new Glaziers()
      const was = new Map<number, number>()
      const near = new Map<number, number>()
      let [worst, sicker, better, poured, odd] = [0, 0, 0, 0, 0]
      watch(v, 30 * DAY, () => {
        for (const w of c.workers) {
          const now = c.poisoned(w.who)
          const i = at(Math.max(0, Math.min(W - 1, Math.round(w.x))), Math.max(TOP, Math.min(H - 1, Math.round(w.y))))
          if (was.has(w.who) && v.polluted!.stray?.id !== w.who) {
            if (now > was.get(w.who)!) { sicker++; if (!c.foul[i] && !c.foul[near.get(w.who)!]) odd++ }
            if (now < was.get(w.who)!) { better++; if (!w.hidden && c.foul[i] && c.foul[near.get(w.who)!]) odd++ }
            worst = Math.max(worst, now)
          }
          if (w.working && w.job?.what === 'water') poured++
          was.set(w.who, now)
          near.set(w.who, i)
        }
      }, c)
      expect(sicker).toBeGreaterThan(100)
      // Only while they're out in it, but for the moment when the ground under them changes.
      expect(odd).toBeLessThan(sicker * 0.01)
      expect(better).toBeGreaterThan(100)
      expect(poured).toBeGreaterThan(20)
      expect(worst).toBeGreaterThan(0.5)
      expect(worst).toBeLessThan(1)
    }
  }, 60_000)

  it('a patch lives while somebody waters it, and houses are only lived in where it is green', () => {
    let [lost, planted, early, back] = [0, 0, 0, 0]
    for (let seed = 1; seed <= 16; seed++) {
      const v = newPollutedValley(seed)
      let had = new Set<number>()
      const grown = new Set<string>()
      const c = new Glaziers()
      watch(v, 90 * DAY, () => {
        if (v.phase !== 'grow' && v.phase !== 'build') return
        v.polluted!.patches!.forEach((p, k) => {
          expect(p.life).toBeGreaterThanOrEqual(0)
          if (had.has(k) && !kept(p)) { lost++; for (const h of v.houses) if (planOf(v).sites[k].plots.includes(h.plot) && v.houses.some((o) => !o.worn && !planOf(v).sites[k].plots.includes(o.plot))) expect(h.worn).toBeTruthy() }
          if (p.planted !== null && p.reach > 0.5 && !grown.has(`${k}:${p.planted}`)) { grown.add(`${k}:${p.planted}`); planted++; if (!seedbed(v, k).some((_, n) => c.has(plantKey(k, p.planted!, n)))) early++ }
        })
        had = new Set(v.polluted!.patches!.flatMap((p, k) => (kept(p) ? [k] : [])))
        for (const h of v.houses) if (h.since === v.hour) expect(livable(v, h.plot)).toBe(true)
        if (v.houses.some((h) => h.mended && v.hour === h.mended)) back++
      }, c)
    }
    expect(lost).toBeGreaterThan(4)
    expect(planted).toBeGreaterThan(4)
    // With days going by in seconds, now and then nobody gets there in time.
    expect(early).toBeLessThan(planted * 0.2)
    expect(back).toBeGreaterThan(0)
  }, 120_000)

  it('on the wall, nothing grows where nobody has planted it', () => {
    const v = run(newPollutedValley(2), (o) => o.polluted!.patches!.some((p) => p.planted === o.hour))
    const k = v.polluted!.patches!.findIndex((p) => p.planted === v.hour)
    const from = v.hour
    const c = new Glaziers()
    c.slow = SLOW
    const hour = HOUR_MS / 1000
    c.catchUp({ ...v, hour: v.hour })
    let t = 0
    let done = false
    while (v.hour < from + ROOTS && !done) { t += 0.5; if (t >= hour) { t -= hour; step(v) } c.exact = v.hour + t / hour; c.update(v, 0.5); done = c.workers.some((w) => w.working && w.job?.what === 'plant') }
    expect(v.polluted!.patches![k].reach).toBeLessThan(0.5)
    expect(done).toBe(true)
  }, 60_000)

  it('rain burns what is green, gives the poison a push, and the green comes back', () => {
    const v = town(3)
    v.polluted!.rain = null
    v.polluted!.burnt = 0
    const before = v.polluted!.eaten ?? 0
    TROUBLE.rain(v)
    v.polluted!.nextRain = 1e9
    let most = 0
    for (let n = 0; n < 14; n++) { step(v); most = Math.max(most, v.polluted!.burnt!) }
    expect(most).toBeGreaterThan(0.9)
    expect(v.polluted!.eaten!).toBeGreaterThan(before)
    v.polluted!.nextRain = 1e9
    for (let n = 0; n < 30; n++) step(v)
    expect(v.polluted!.burnt).toBe(0)
  })

  it('the lake goes down by a different amount each time, or covers everything', () => {
    const left: number[] = []
    let sea = 0
    for (let seed = 1; seed <= 24; seed++) {
      const v = run(newPollutedValley(seed), over)
      const tiles = Array.from({ length: W * (H - TOP) }, (_, i) => i + TOP * W).filter((i) => pooled(v, i % W, Math.floor(i / W))).length
      if (v.polluted!.drains === null) { sea++; expect(tiles).toBe(W * (H - TOP)) } else left.push(tiles)
    }
    expect(sea).toBeGreaterThan(2)
    expect(Math.max(...left) - Math.min(...left)).toBeGreaterThan(30)
    expect(Math.max(...left)).toBeLessThan(200)
  }, 60_000)

  it('no trouble takes the town, and whatever it breaks is mended by hand', () => {
    // Now and then one still waits its turn.
    let late = 0
    for (const id of ['smog', 'thunder', 'wave', 'lava', 'rain', 'hunger', 'fire']) for (let seed = 1; seed <= 5; seed++) {
      const v = town(seed)
      const n = v.houses.length
      TROUBLE[id](v)
      const c = watch(v, 9 * DAY)
      expect(v.empty, id).toBeNull()
      expect(v.houses.length, `${id} ${seed}`).toBeGreaterThan(n * 0.5)
      expect(v.polluted!.smog ?? v.polluted!.storm ?? v.polluted!.wave).toBeNull()
      expect(c.hurried).toBeLessThan(3)
      watch(v, 10 * DAY, () => { v.polluted!.nextRain = 1e9 }, c)
      // Roofs wait until the snow has gone.
      while (v.cold) watch(v, 2 * DAY, () => { v.polluted!.nextRain = 1e9 }, c)
      for (const o of v.polluted!.roofs) if (v.houses.some((h) => h.plot === o.plot && !h.worn && h.since < o.hour)) expect(c.has(roofKey(o.plot, o.hour)) || c.workers.some((w) => w.job?.key === roofKey(o.plot, o.hour)) || late++ < 2, `roof ${seed}`).toBe(true)
    }
    for (let seed = 1; seed <= 6; seed++) {
      const v = town(seed, (o) => progress(o) > 0.7)
      TROUBLE.pane(v)
      const { hour } = v.polluted!.hole!
      expect(watch(v, 100).has(mendKey(hour)), `pane ${seed}`).toBe(true)
    }
  }, 120_000)
})
