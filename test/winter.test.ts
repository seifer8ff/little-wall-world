import { describe, expect, it } from 'vitest'
import { TOP, W, at } from '../src/city/land'
import { fireproof, flames } from '../src/city/blaze'
import { Crew } from '../src/city/crew'
import { Diggers } from '../src/city/diggers'
import { Glaziers } from '../src/city/glaziers'
import { fromText, toText } from '../src/city/real'
import { Sailors } from '../src/city/sailors'
import { buried } from '../src/city/sand'
import { DAY, TROUBLE, ageOf, crop, living, newMagmaValley, newPollutedValley, newSeaValley, newValley, step, type Valley } from '../src/city/sim'
import { cover, thawed } from '../src/city/winter'

const AGES = [['land', newValley], ['water', newSeaValley], ['magma', newMagmaValley], ['polluted', newPollutedValley]] as const
const quiet = (v: Valley) => { for (let n = 0; n < 200 * DAY && !(v.houses.length >= (v.polluted ? 5 : 9) && living(v).length > 24 && v.empty === null && !v.blaze && !v.cold && !v.fever && !v.blight && v.farms.filter((f) => f.opened !== null).length > 1 && (v.phase === 'grow' || v.phase === 'build')); n++) step(v); v.nextEvent = 1e9; return v }
const crewOf = (v: Valley) => { const age = ageOf(v); return age === 'land' ? new Crew() : age === 'water' ? new Sailors() : age === 'magma' ? new Diggers() : new Glaziers() }

describe('winter', () => {
  for (const [age, make] of AGES) {
    it(`comes, is held back by bonfires, and goes: ${age}`, () => {
      let fires = 0
      for (let seed = 1; seed <= 8; seed++) {
        const v = quiet(make(seed))
        TROUBLE.snow(v)
        const from = v.hour
        let white = 0
        const spell = v.cold
        while (v.cold === spell) {
          step(v)
          if (cover(v) > 0.3) white++
          const proof = fireproof(v)
          for (const f of v.winter?.fires ?? []) {
            fires++
            if (v.hour === f.from) expect(proof[f.i], `seed ${seed}`).toBe(0)
            expect(v.farms.some((o) => o.cells.some((c) => at(...c) === f.i))).toBe(false)
          }
          for (const [i, hour] of v.nipped ?? []) if (hour === v.hour && !v.sand?.thirst.length && !buried(v, i)) expect(thawed(v, i)).toBe(false)
        }
        // In the sand it's gone within a day.
        expect(white).toBeGreaterThan(8)
        expect(white).toBeLessThan(age === 'land' ? 26 : 80)
        expect(v.hour - from).toBeLessThan(4 * DAY)
        step(v)
        expect(v.winter).toBe(null)
      }
      expect(fires).toBeGreaterThan(50)
    }, 120_000)

    it(`is cleared, lit and played in by people: ${age}`, () => {
      const seen = { lit: 0, bare: 0, piles: 0, men: 0, kids: 0, skates: 0 }
      for (let seed = 1; seed <= 4; seed++) {
        const v = quiet(make(seed))
        const c = crewOf(v)
        c.catchUp(v)
        TROUBLE.snow(v)
        const folk = c.snowfolk
        folk.onSkate = () => { seen.skates++ }
        let carry = 0
        let gone = v.hour
        let [lit, bare, piles, men, kids] = [0, 0, 0, 0, 0]
        for (let n = 0; n < 6000 && (v.cold || folk.men.length); n++) {
          for (carry += 0.025; carry >= 1; carry--) step(v)
          c.update(v, 0.05, null)
          lit = Math.max(lit, folk.fires.size)
          bare = Math.max(bare, folk.bare.filter((b) => b > 0.4).length)
          piles = Math.max(piles, folk.piles.size)
          men = Math.max(men, folk.men.filter((m) => m.grown === 1).length)
          kids = Math.max(kids, folk.kids.length)
          for (const k of folk.kids) expect(living(v).some((p) => p.id === k.who) || !v.hour).toBe(true)
          for (const f of folk.fires.keys()) expect(v.winter?.fires.some((o) => o.i === f)).toBe(true)
        }
        for (let n = 0; n < 4000 && (n < 1000 || cover(v) || v.hour - gone < 30); n++) { if (cover(v)) gone = v.hour; if (n % 20 === 0) step(v); c.update(v, 0.05, null) }
        // Nothing of it is left, and nobody is left out on the ice.
        expect(folk.men.filter((m) => !m.castle).length + (v.sand ? 0 : folk.kids.length) + folk.piles.size, `seed ${seed}`).toBe(0)
        expect(c.workers.some((w) => w.chore?.glide), `seed ${seed}`).toBe(false)
        seen.lit += lit; seen.bare += bare; seen.piles += piles; seen.men += men; seen.kids += kids
      }
      expect(seen.lit).toBeGreaterThan(0)
      expect(seen.bare).toBeGreaterThan(20)
      expect(seen.piles).toBeGreaterThan(2)
      expect(seen.men).toBeGreaterThan(2)
      expect(seen.kids).toBeGreaterThan(5)
      if (age === 'water') expect(seen.skates).toBeGreaterThan(100)
    }, 120_000)
  }

  it('lets fires get away, to the ground, houses and people, but never over the snow', () => {
    const got = { fires: 0, houses: 0, people: 0, stores: 0 }
    for (const [, make] of AGES.slice(1)) for (let seed = 1; seed <= 14; seed++) {
      const v = quiet(make(seed))
      TROUBLE.snow(v)
      const people = living(v).length
      if (people < 24) continue
      let began = false
      for (let n = 0; n < 6 * DAY; n++) {
        const before = new Set(v.blaze?.tiles.map((t) => t[0]))
        step(v)
        if (!v.blaze) continue
        if (!began && !v.blaze.houses) { began = true; got.fires++ }
        got.houses = Math.max(got.houses, v.blaze.houses)
        got.people += v.blaze.alight.filter((a) => a.hour === v.hour).length
        const roofs = new Set(v.houses.flatMap((h) => { const p = v.plots[h.plot]; const out: number[] = []; for (let y = -1; y < 3; y++) for (let x = -1; x < 3; x++) out.push(at(p.x + x, p.y + y)); return out }))
        if (cover(v) > 0.3) for (const i of flames(v)) if (!before.has(i)) expect(thawed(v, i) || roofs.has(i) || v.winter?.tree === i, `seed ${seed} tile ${i % W},${Math.floor(i / W)}`).toBe(true)
        for (const i of flames(v)) expect(i).toBeGreaterThanOrEqual(TOP * W)
      }
      expect(living(v).length).toBeGreaterThan(people * 0.8)
      if (v.news.some((n) => /food store/.test(n.text))) got.stores++
    }
    expect(got.fires).toBeGreaterThan(20)
    expect(got.houses).toBeGreaterThan(1)
    expect(got.people).toBeGreaterThan(5)
    expect(got.stores).toBeGreaterThan(1)
  }, 240_000)

  it('kills only what the fires do not reach, and it grows again', () => {
    const v = quiet(newMagmaValley(3))
    v.nipped = []
    TROUBLE.snow(v)
    while (!v.nipped?.length) step(v)
    const dead = v.farms.flatMap((f) => f.cells.map((c, k) => ({ i: at(...c), look: crop(v, f, k) }))).filter((o) => v.nipped!.some(([i]) => i === o.i))
    expect(dead.length).toBeGreaterThan(0)
    for (const o of dead) expect(o.look === 'bare' || o.look === null).toBe(true)
    const back = new Set<number>()
    for (let n = 0; n < 10 * DAY; n++) { step(v); for (const f of v.farms) f.cells.forEach((c, k) => { const o = crop(v, f, k); if (typeof o === 'number' && o > 0.3) back.add(at(...c)) }) }
    expect(dead.filter((o) => !back.has(o.i)).length, `${dead.length} died`).toBeLessThan(dead.length * 0.3)
  }, 60_000)

  it('is still there after saving', () => {
    const v = quiet(newPollutedValley(2))
    TROUBLE.snow(v)
    for (let n = 0; n < 20; n++) step(v)
    const o = fromText(toText({ valley: v, zero: 0 })).valley
    for (let n = 0; n < 5 * DAY; n++) { step(v); step(o) }
    expect({ ...o, news: [] }).toEqual({ ...v, news: [] })
  }, 60_000)
})
