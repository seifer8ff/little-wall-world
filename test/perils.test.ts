import { describe, expect, it } from 'vitest'
import { lull } from '../src/city/winter'
import { Sailors } from '../src/city/sailors'
import { front, mist, spoutAt, stain } from '../src/city/perils'
import { DAY, TROUBLE, living, newSeaValley, step, threat, type Valley } from '../src/city/sim'
import { H, TOP, W } from '../src/wonders/land'

const town = (seed: number): Valley => {
  const v = newSeaValley(seed)
  while (!(v.houses.length >= 10 && v.empty === null && !threat(v) && !v.cold && !v.winter)) step(v)
  v.nextEvent = 1e9
  return v
}
/** Runs the valley and the people in it together, as the page does. */
const watch = (v: Valley, hours: number, look: (c: Sailors) => void) => {
  const c = new Sailors()
  for (let t = 0; t < 4; t += 0.05) c.update(v, 0.05)
  return (id: string) => {
    TROUBLE[id](v)
    let part = 0
    for (let t = 0; t < hours; t += 0.23 * lull(v)) { part += 0.23 * lull(v); while (part >= 1) { part--; step(v) } c.exact = v.hour + part; c.update(v, 0.05); look(c) }
    return c
  }
}

describe('troubles at sea', () => {
  it('fog hides the way home, and the boats that were lost are really out there', () => {
    let gone = 0
    let shone = 0
    let unseen = 0
    for (let seed = 1; seed <= 12; seed++) {
      const v = town(seed)
      const out = new Set<number>()
      let lit = 0
      let lost: { id: number; back: boolean }[] = []
      const run = watch(v, 90, (c) => { if (v.sea!.fog?.lost.length) lost = v.sea!.fog.lost; for (const w of c.workers) if (w.lost && w.boat) out.add(w.who); if (v.sea!.fog) lit = Math.max(lit, c.beacons.filter((_, k) => c.has(`f${v.sea!.fog!.from}:${k}`)).length) })
      const c = run('fog')
      expect(lost.length).toBeGreaterThan(0)
      expect(out.size).toBeGreaterThan(0)
      if (lit) shone++
      for (const o of lost) if (!o.back) { gone++; expect(living(v).some((p) => p.id === o.id)).toBe(false); if (out.has(o.id) && !c.strayed) unseen++ }
      expect(c.workers.some((w) => w.lost)).toBe(false)
    }
    // A small town can have its hands full.
    expect(shone).toBeGreaterThan(9)
    expect(unseen).toBeLessThan(2)
    expect(gone).toBeGreaterThan(0)
  })
  it('the red tide spreads from one place, covers everything, and clears', () => {
    const v = town(3)
    TROUBLE.tide(v)
    const red = () => { let n = 0; for (let i = TOP * W; i < W * H; i++) if (stain(v, i) > 0.5) n++; return n / (W * (H - TOP)) }
    for (let n = 0; n < 12; n++) step(v)
    const early = red()
    expect(early).toBeGreaterThan(0)
    expect(early).toBeLessThan(0.4)
    for (let n = 0; n < 3 * DAY; n++) step(v)
    expect(red()).toBeGreaterThan(0.9)
    for (let n = 0; n < 8 * DAY; n++) step(v)
    expect(red()).toBe(0)
    expect(v.sea!.tide).toBeNull()
  })
  it('a waterspout takes only what it touches, never in jumps, and it is mended by hand', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const v = town(seed)
      const before = v.houses.length
      let last: [number, number] | null = null
      let far = 0
      const run = watch(v, 260, (c) => { const p = spoutAt(v, c.soft); if (p && last) far = Math.max(far, Math.hypot(p[0] - last[0], p[1] - last[1])); last = p })
      const c = run('spout')
      expect(far).toBeLessThan(1)
      expect(c.tears).toBeGreaterThan(0)
      expect(c.hurried).toBe(0)
      expect(before - v.houses.length).toBeLessThanOrEqual(3)
      expect(v.sea!.spout).toBeNull()
      expect(v.sea!.torn.filter((i) => c.planks.has(i)).length).toBeGreaterThan(v.sea!.torn.length * 0.5)
    }
  })
  it('nothing is swept away before the great wave gets there', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const v = town(seed)
      const people = living(v).length
      const had = new Set<number>()
      const run = watch(v, 60, (c) => {
        const w = v.sea!.wave
        if (!w) return
        if (v.hour < w.hit) { had.clear(); c.planks.forEach((i) => had.add(i)); return }
        const f = front(v, c.soft)
        if (f !== null) for (const i of had) if (w.way > 0 ? (i % W) > f + 0.5 : (i % W) < f - 1.5) expect(c.planks.has(i)).toBe(true)
      })
      const swept = v.buried
      const c = run('wave')
      expect(c.tears).toBeGreaterThan(5)
      expect(v.buried - swept).toBeLessThanOrEqual(Math.max(1, people * 0.12) + 2)
      expect(v.sea!.wave).toBeNull()
    }
  })
  it('a valley saved in the middle of any of them goes on the same', () => {
    for (const id of ['fog', 'tide', 'spout', 'wave']) {
      const v = town(4)
      TROUBLE[id](v)
      for (let n = 0; n < 20; n++) step(v)
      const w = JSON.parse(JSON.stringify(v)) as Valley
      for (let n = 0; n < 200; n++) { step(v); step(w) }
      expect(JSON.parse(JSON.stringify(w))).toEqual(JSON.parse(JSON.stringify(v)))
      const c = new Sailors()
      c.update(w, 0.05)
      expect(mist(w)).toBe(0)
    }
  })
})
