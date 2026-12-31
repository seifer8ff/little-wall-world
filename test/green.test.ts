import { describe, expect, it } from 'vitest'
import { lull } from '../src/city/winter'
import { fortsOf, within } from '../src/city/fort'
import { asleep, drowned, held, planOf } from '../src/city/green'
import { FLOWERS, TREES } from '../src/city/green-plan'
import { DAY, TROUBLE, ageOf, follow, living, newGreenValley, over, progress, step, threat, type Valley } from '../src/city/sim'
import { fromText, toText } from '../src/city/real'
import { stateOf } from '../src/city/side'
import { PRIES, Wardens, TURNED, chopKey, fellKey, plantKey, podKey, pryKey } from '../src/city/wardens'
import { H, TOP, W, at, ring, type Cell } from '../src/wonders/land'

const HOUSE: Cell[] = [[0, 0], [1, 0], [0, 1], [1, 1]]
const run = (v: Valley, until: (v: Valley) => boolean) => { while (!until(v) && v.hour < 420 * DAY) step(v); return v }
/** Runs the valley and its people together, as the page does. */
const watch = (v: Valley, hours: number, look: (c: Wardens) => void = () => {}, c = new Wardens(), until: () => boolean = () => false) => {
  let part = 0
  for (let t = 0; t < hours && !over(v) && !until(); t += 0.23 * lull(v)) { part += 0.23 * lull(v); while (part >= 1) { part--; if (!over(v)) step(v) } c.exact = v.hour + part; c.update(v, 0.05); look(c) }
  return c
}
const war = (seed: number, more: (v: Valley) => boolean = () => true) => run(newGreenValley(seed), (v) => v.phase === 'build' && v.hour > v.wild!.war! + 3 * DAY && more(v))

describe('the ground in the green age', () => {
  it('has a garden on dry land, a town around it, and a graveyard', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const v = newGreenValley(seed)
      const p = planOf(v)
      expect(p.plots.length, `plots ${seed}`).toBeGreaterThanOrEqual(7)
      expect(p.fields.length, `fields ${seed}`).toBeGreaterThanOrEqual(3)
      expect(p.graves.length, `graves ${seed}`).toBeGreaterThanOrEqual(12)
      expect(p.patches.length).toBeGreaterThan(100)
      for (const o of p.plots) for (const [a, b] of HOUSE) { expect(p.lake(o.x + a + 0.5, o.y + b + 0.5)).toBeGreaterThan(0); expect(p.garden[at(o.x + a, o.y + b)], `a house in the garden ${seed}`).toBeNull() }
      for (const [x, y] of p.graves) expect(drowned(v, x, y)).toBe(false)
      // All of it: water, stone, trees and flowers.
      const sorts = new Set(p.patches.map((o) => o.sort))
      for (const s of ['O', 'w', 's', 'f', 'b']) expect(sorts.has(s as 's'), `${s} ${seed}`).toBe(true)
      expect([...sorts].filter((s) => TREES.includes(s)).length).toBeGreaterThan(2)
      expect([...sorts].filter((s) => FLOWERS.includes(s)).length).toBeGreaterThan(2)
      expect(ring(p.site, ...p.heart)).toBeLessThanOrEqual(1)
    }
  }, 240_000)
  it('is laid out differently every time', () => { expect(new Set(Array.from({ length: 16 }, (_, k) => planOf(newGreenValley(k + 1)).garden.map((s) => s ?? '.').join(''))).size).toBe(16) }, 60_000)
})

describe('the green age', () => {
  it('ends in fire or in dust, never by itself, and the next age follows from which', () => {
    let [first, later, fire] = [0, 0, 0]
    const lasts: number[] = []
    for (let seed = 1; seed <= 40; seed++) {
      const v = newGreenValley(seed)
      expect(living(v).length).toBe(4)
      let died = 0
      let was = v.empty
      let raids = 0
      run(v, (o) => {
        if (o.empty !== null && was === null) died++
        was = o.empty
        if (o.wild!.raid?.from === o.hour) { raids++; expect(asleep(o)).toBe(true) }
        if (o.phase === 'build') expect(living(o).length, `nearly gone ${seed}`).toBeGreaterThan(12)
        return over(o)
      })
      expect(over(v), `stuck ${seed}`).toBe(true)
      if (died) first++
      later += Math.max(0, died - 1)
      lasts.push(v.hour / DAY)
      const next = follow(v)
      expect(next.seed).toBe(seed + 1)
      expect(next.old!.kind).toBe('tree')
      if (v.wild!.end === 'fire') { fire++; expect(raids, `no raid ${seed}`).toBeGreaterThan(0); expect(ageOf(next)).toBe('magma'); expect(living(next).length).toBe(7) } else { expect(ageOf(next)).toBe('land'); expect(next.arid).toBe(true) }
      for (let n = 0; n < 40 * DAY; n++) step(next)
    }
    expect(first).toBeLessThan(20)
    expect(later).toBeLessThan(4)
    expect(fire).toBeGreaterThan(3)
    expect(fire).toBeLessThan(22)
    expect(lasts.sort((a, b) => a - b)[20]).toBeGreaterThan(72)
    expect(lasts[39]).toBeLessThan(130)
  }, 120_000)

  it('the danger and the mood of every hour can be told', () => { run(newGreenValley(3), (v) => { threat(v); for (const p of living(v)) stateOf(v, p); return over(v) }) }, 60_000)

  it('carries on the same from a saved copy', () => {
    const v = war(4)
    const w = fromText(toText({ valley: v, zero: 0 })).valley
    v.news = []
    w.news = []
    for (let n = 0; n < 100 * DAY && !over(v); n++) { step(v); step(w) }
    expect(JSON.stringify(w)).toBe(JSON.stringify(v))
  }, 60_000)

  it('people take the old wall apart and plant the whole garden, and nobody ever jumps', () => {
    for (const seed of [2, 5, 9]) {
      const v = newGreenValley(seed)
      const c = new Wardens()
      let was = new Map<unknown, [number, number]>()
      watch(v, 400 * DAY, () => {
        for (const w of c.workers) { const p = was.get(w); if (p && !c.flung.has(w.who)) expect(Math.hypot(w.x - p[0], w.y - p[1]), `${w.job?.what}`).toBeLessThan(0.9) }
        was = new Map(c.workers.map((w) => [w, [w.x, w.y]]))
      }, c, () => v.phase === 'build')
      expect(c.share(), `planted ${seed}`).toBeGreaterThan(0.99)
      expect(c.byHand).toBeGreaterThan(200)
      expect(c.hurried, `hurried ${seed}`).toBeLessThan(c.byHand * 0.04)
      for (let k = 0; k < PRIES; k++) expect(c.has(pryKey(k)), `wall ${k} of ${seed}`).toBe(true)
      expect(planOf(v).patches.every((_, k) => c.has(plantKey(k)))).toBe(true)
    }
  }, 120_000)

  it('in the war every tree that falls is felled by somebody, and food is cut from it', () => {
    for (const seed of [2, 5]) {
      const v = war(seed)
      const c = new Wardens()
      const felled = new Set<number>()
      const chopped = new Set<number>()
      let [fights, blows, thrown, vanished] = [0, 0, 0, 0]
      watch(v, 20 * DAY, () => {
        for (const id of felled) if (!chopped.has(id) && !c.bodies.has(id) && !c.has(chopKey(id))) { felled.delete(id); vanished++ }
        for (const id of felled) if (c.has(chopKey(id))) chopped.add(id)
        for (const f of v.wild!.foes) { if (c.has(fellKey(f.id))) { expect(f.felled).not.toBeNull(); felled.add(f.id) } if (c.has(chopKey(f.id))) chopped.add(f.id) }
        fights = Math.max(fights, c.workers.filter((w) => w.working && w.job?.what === 'hunt').length)
        blows = Math.max(blows, c.shots.length)
        thrown = Math.max(thrown, c.flung.size)
      }, c)
      expect(vanished, `vanished ${seed}, of ${felled.size}`).toBeLessThan(2)
      expect(felled.size).toBeGreaterThan(3)
      expect(chopped.size).toBeGreaterThan(1)
      expect(fights).toBeGreaterThan(5)
      expect(blows).toBeGreaterThan(1)
      expect(thrown).toBeGreaterThan(0)
      expect(c.hurried).toBeLessThan(c.byHand * 0.1)
    }
  }, 60_000)

  it('whoever a root takes walks there, is seen to be taken, and only then is a tree', () => {
    let [taken, seen] = [0, 0]
    for (let seed = 1; seed <= 10; seed++) {
      const v = war(seed, (o) => !o.wild!.caught && !o.wild!.raid)
      TROUBLE.vines(v)
      const c = v.wild!.caught
      if (!c) continue
      const crew = new Wardens()
      let part = 0
      let watched = false
      // The copy goes by slower for this, as on the page.
      const end = v.hour + 26
      while (v.hour < end && !over(v)) {
        part += 0.08
        while (part >= 1) { part--; step(v) }
        crew.exact = v.hour + part
        crew.update(v, 0.05)
        const f = v.wild!.foes.find((o) => o.who === c.id)
        if (f && !crew.awake(f)) { if (crew.workers.some((w) => w.who === c.id && Math.hypot(w.x - c.x, w.y - c.y) < 1)) watched = true }
        if (f && crew.awake(f) && crew.turning.get(f.id)!.t > TURNED + 0.5) expect(crew.workers.some((w) => w.who === c.id), 'still there').toBe(false)
      }
      expect(living(v).some((p) => p.id === c.id)).toBe(false)
      taken++
      if (watched) seen++
    }
    expect(taken).toBeGreaterThan(5)
    expect(seen).toBeGreaterThan(taken * 0.7)
  }, 60_000)

  it('people build a wall around part of the town by hand, and the tree takes nothing behind it', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const v = run(newGreenValley(seed), (o) => o.phase === 'build')
      const forts = fortsOf(planOf(v))
      expect(forts.length, `no fort ${seed}`).toBeGreaterThan(0)
      for (const f of forts) for (const [x, y] of f.wall) for (const p of v.plots) expect(HOUSE.some(([a, b]) => p.x + a === x && p.y + b === y), `a wall through a house ${seed}`).toBe(false)
      const c = new Wardens()
      // The copy goes by slower for this, as on the page.
      for (let part = 0; v.hour < v.wild!.war! + 60; ) { part += 0.08 * Math.min(1, lull(v) * 3); while (part >= 1) { part--; step(v) } c.exact = v.hour + part; c.update(v, 0.05) }
      expect(c.logs(v).length, `built ${seed}`).toBeGreaterThan(forts[0].wall.length * 0.9)
      expect(c.hurried).toBeLessThan(5)
      run(v, (o) => o.phase !== 'build' || o.hour > o.wild!.war! + 30 * DAY)
      const { fort } = v.wild!
      if (v.phase === 'build') for (let i = TOP * W; i < W * H; i++) if (v.hour > fort!.since[fort!.ring] + 35 && within(forts[fort!.ring], i)) expect(held(v, i)).toBe(false)
    }
  }, 60_000)

  it('no trouble takes the town, and seeds are dug out by hand', () => {
    for (const id of ['pollen', 'sprouts', 'thunder', 'seeds', 'shy', 'march', 'raid', 'hunger', 'fire', 'sick']) for (let seed = 1; seed <= 4; seed++) {
      const v = war(seed, (o) => !threat(o) || o.hour > o.wild!.war! + 9 * DAY)
      if (!(id in TROUBLE)) continue
      v.nextEvent = 1e9
      TROUBLE[id](v)
      const seeds = v.wild!.seeds
      const c = watch(v, 6 * DAY)
      expect(v.empty, id).toBeNull()
      expect(living(v).length, `${id} ${seed}`).toBeGreaterThan(12)
      if (seeds) expect(seeds.lands.filter((_, k) => c.has(podKey(seeds.from, k))).length, `seeds ${seed}`).toBeGreaterThan(2)
      for (const o of [v.wild!.raid, v.wild!.pollen, v.wild!.storm]) expect(o).toBeNull()
    }
  }, 120_000)

  it('a raid is always seen before the tree burns, and can fail', () => {
    let [won, failed] = [0, 0]
    for (let seed = 1; seed <= 32; seed++) {
      const v = newGreenValley(100 + seed)
      run(v, (o) => { const r = o.wild!.raid; if (r && o.hour === r.to - 1) { if (r.wins) won++; else failed++ } return o.phase === 'flood' })
      if (v.wild!.end === 'fire') expect(won).toBeGreaterThan(0)
      expect(progress(v)).toBeGreaterThan(0.35)
    }
    expect(won).toBeGreaterThan(3)
    expect(failed).toBeGreaterThan(3)
  }, 120_000)

  it('the lake is gone at the end if the tree wins', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const v = run(newGreenValley(seed), over)
      let wet = 0
      for (let i = TOP * W; i < W * H; i++) if (drowned(v, i % W, Math.floor(i / W))) wet++
      if (v.wild!.end === 'drink') { expect(wet).toBe(0); expect(living(v).length).toBe(0) } else expect(wet).toBeGreaterThan(5)
    }
  }, 60_000)
})
