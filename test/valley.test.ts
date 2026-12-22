import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { NAMES } from '../src/content/names'
import { fits, textWidth } from '../src/core/font'
import { createWorld, fromText, tick, toText } from '../src/core/index'
import { behaviors, events, systems } from '../src/core/registry'
import { days, YEAR } from '../src/core/time'
import type { World } from '../src/core/types'
import { door, finish, homeless, houseAt, houseById, mainHouse, members, ruin, standing } from '../src/core/houses'
import { H, W, addGoods, announce, at, kind, modified, present, stage, waterLevel } from '../src/core/world'
import { startEvent } from '../src/systems/director'
import { die, marry } from '../src/systems/family'
import { baby, next, reach, start, type Trial } from '../src/view/trials'
import { split } from '../src/core/font'
import { ART, LINE, arrange, type Box } from '../src/view/layout'

const START = 29_800_000
const run = (w: World, minutes: number, each?: (w: World) => void) => {
  for (let n = 0; n < minutes; n++) { tick(w); each?.(w) }
  return w
}
const fresh = (seed = 1) => createWorld(seed, START, -480)

describe('the same save always has the same future', () => {
  it('repeats exactly', () => {
    expect(toText(run(fresh(), days(6)))).toBe(toText(run(fresh(), days(6))))
  })
  it('is not changed by saving and loading along the way', () => {
    const straight = run(fresh(5), days(4))
    let w = fresh(5)
    for (let n = 0; n < 16; n++) w = fromText(toText(run(w, days(4) / 16)))
    expect(toText(w)).toBe(toText(straight))
  })
  it('differs between seeds', () => {
    expect(toText(run(fresh(1), 500))).not.toBe(toText(run(fresh(2), 500)))
  })
})

describe('family life', () => {
  it('begins with six people of different ages', () => {
    const w = fresh()
    expect(w.people).toHaveLength(6)
    expect(new Set(w.people.map((p) => stage(p, w))).size).toBeGreaterThanOrEqual(5)
  })
  it('stays healthy and staggered for 25 years', () => {
    const w = fresh(3)
    let varied = 0
    let samples = 0
    let deaths = 0
    run(w, 25 * YEAR, (v) => {
      if (v.time % 1440) return
      samples++
      if (new Set(present(v).map((p) => stage(p, v))).size >= 4) varied++
      expect(present(v).length).toBeGreaterThanOrEqual(4)
      deaths = Math.max(deaths, v.graves.length)
      expect(v.tiles && Object.keys(v.tiles).length).toBeLessThan(300)
    })
    expect(varied / samples).toBeGreaterThan(0.85)
    expect(deaths).toBeGreaterThan(10)
  }, 120_000)
  it('has weddings, and children born to the couple', () => {
    const w = run(fresh(3), 3 * YEAR)
    expect(w.news.some((n) => /WED!|WEDDING/.test(n.text))).toBe(true)
    const child = w.people.find((p) => p.kin.length > 0 && p.born > fresh(3).time)
    expect(child).toBeDefined()
  })
  it('never marries close family', () => {
    const w = fresh(6)
    run(w, 8 * YEAR, (v) => {
      for (const p of v.people) {
        const s = v.people.find((o) => o.id === p.spouse)
        if (s) { expect(p.kin).not.toContain(s.id); expect(s.spouse).toBe(p.id) }
      }
    })
  }, 60_000)
  it('frees a widow to grieve and remarry', () => {
    const w = run(fresh(), 60)
    const a = w.people.find((p) => p.spouse !== null)!
    die(w, w.people.find((p) => p.id === a.spouse)!)
    expect(a.spouse).toBe(null)
    const b = w.people.find((p) => p !== a)!
    marry(w, a, b)
    expect(b.spouse).toBe(a.id)
  })
  it('feels real hunger when there is no food', () => {
    const w = fresh()
    run(w, days(3), (v) => { v.goods.grain = 0; v.goods.fish = 0; for (const p of v.people) p.carry = {} })
    expect(present(w).some((p) => p.health < 1)).toBe(true)
  })
  it('the valley is settled again even if everyone dies', () => {
    const w = run(fresh(), 60)
    for (const p of [...w.people]) die(w, p)
    run(w, days(6))
    expect(present(w).length).toBeGreaterThanOrEqual(3)
    expect(members(w, w.mainHouse).length).toBeGreaterThan(0)
  })
  it('nobody ever freezes in place or leaves the map', () => {
    const w = fresh(8)
    const still = new Map<number, number>()
    run(w, days(10), (v) => {
      for (const p of present(v)) {
        expect(p.x >= 0 && p.x < W && p.y >= 0 && p.y < H).toBe(true)
        still.set(p.id, p.plan.length || p.behavior ? 0 : (still.get(p.id) ?? 0) + 1)
        expect(still.get(p.id)).toBeLessThan(5)
      }
    })
  }, 60_000)
})

describe('houses', () => {
  it('are built, lived in and lost, and the wall always shows a living household', () => {
    const w = fresh(4)
    const seen = { sites: 0, ruins: 0, moved: 0 }
    run(w, 12 * YEAR, (v) => {
      if (v.time % 240) return
      seen.sites += v.houses.some((h) => h.built < 1) ? 1 : 0
      seen.ruins += v.houses.some((h) => h.ruined) ? 1 : 0
      seen.moved += v.people.some((p) => p.household !== v.mainHouse) ? 1 : 0
      for (const f of v.frames) if (f.person !== null) expect(v.people.find((p) => p.id === f.person)?.household).toBe(v.mainHouse)
      for (const h of v.houses) if (standing(h)) expect(kind(v, at(h.x, h.y))).toBe('H')
    })
    expect(Math.min(seen.sites, seen.ruins, seen.moved)).toBeGreaterThan(0)
  }, 60_000)
  it('losing every house is survivable', () => {
    const w = run(fresh(2), days(4))
    for (const h of w.houses) ruin(w, h)
    run(w, days(8))
    expect(present(w).length).toBeGreaterThan(3)
    expect(standing(mainHouse(w))).toBe(true)
  })
  it('doors can be reached', () => {
    const w = fresh()
    const h = mainHouse(w)!
    finish(w, h)
    expect(houseAt(w, at(h.x, h.y))).toBe(h)
    expect(door(h).y).toBe(h.y + 2)
  })
})

describe('disasters', () => {
  it('the great flood rises and falls, and the family lives', () => {
    const w = run(fresh(5), days(4.3))
    startEvent(w, 'flood')
    let top = 0
    run(w, days(9), (v) => { top = Math.max(top, waterLevel(v)) })
    expect(top).toBeGreaterThan(15)
    expect(waterLevel(w)).toBeLessThan(12)
    expect(present(w).length).toBeGreaterThan(4)
  }, 60_000)
  it('lava always takes the main house, and the family sleeps outside until they rebuild', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
      // Several valleys, at different ages.
      const w = run(fresh(seed), days(10 + seed * 4))
      w.events.active = []
      w.modifiers = []
      w.situations = []
      while (homeless(w)) run(w, 60)
      // They may move while the mountain smokes, so follow the main house until it erupts.
      let lost = -1
      startEvent(w, 'volcano')
      let outside = 0
      let rebuilt = -1
      run(w, days(9), (v) => {
        if (lost < 0 && v.events.active.some((e) => e.phase === 'erupt')) lost = v.mainHouse
        if (!homeless(v)) { if (outside && rebuilt < 0) rebuilt = v.time; return }
        for (const p of members(v, v.mainHouse)) if (p.behavior === 'sleep' && !p.inside) outside++
      })
      expect(lost, `seed ${seed}`).toBeGreaterThan(0)
      expect(standing(houseById(w, lost)), `seed ${seed}`).toBe(false)
      expect(w.news.some((n) => n.text === 'LAVA TAKES THE HOUSE!'), `seed ${seed}`).toBe(true)
      expect(outside, `seed ${seed}`).toBeGreaterThan(300)
      expect(rebuilt, `seed ${seed}`).toBeGreaterThan(0)
    }
  }, 120_000)
  it('lava changes the land, then cools', () => {
    const w = run(fresh(5), days(4))
    startEvent(w, 'volcano')
    run(w, days(2))
    expect(Object.values(w.tiles).filter((t) => t.kind === 'L').length).toBeGreaterThan(8)
    run(w, days(5))
    expect(Object.values(w.tiles).some((t) => t.kind === 'L')).toBe(false)
    expect(Object.values(w.tiles).filter((t) => t.kind === 'l').length).toBeGreaterThan(8)
    expect(present(w).length).toBeGreaterThan(4)
  }, 60_000)
})

describe('fields', () => {
  const spots = (w: World) => Object.keys(w.tiles).filter((k) => w.tiles[k].kind === 'f').sort().join()
  it('move from year to year, and stay big enough to feed everyone', () => {
    const w = fresh(7)
    const seen = new Set([spots(w)])
    for (let n = 0; n < 8; n++) {
      run(w, YEAR)
      seen.add(spots(w))
      if (!w.events.active.some((e) => ['flood', 'drought', 'volcano'].includes(e.id))) expect(spots(w).split(',').length).toBeGreaterThan(17)
    }
    expect(seen.size).toBeGreaterThanOrEqual(7)
  }, 60_000)
  it('are never plowed over a house, a grave or the fire', () => {
    const w = fresh(9)
    run(w, 6 * YEAR, (v) => {
      if (v.time % 720) return
      for (const h of v.houses) if (standing(h)) expect(kind(v, at(h.x, h.y))).toBe('H')
      expect(kind(v, at(21, 12))).toBe('F')
    })
  }, 60_000)
})

describe('the drought', () => {
  it('shrinks the lake, uncovers the pyramid, and ends in rain', () => {
    for (const seed of [2, 5, 11]) {
      const w = run(fresh(seed), days(16))
      w.events.active = []
      w.modifiers = []
      w.situations = []
      startEvent(w, 'drought')
      let low = 99
      let stone = 0
      run(w, days(20), (v) => { low = Math.min(low, waterLevel(v)); stone = Math.max(stone, Object.values(v.tiles).filter((t) => t.kind === 'P').length); v.events.nextCheck = Infinity })
      expect(low, `seed ${seed}`).toBeLessThan(4.5)
      expect(stone, `seed ${seed}`).toBe(16)
      expect(present(w).length, `seed ${seed}`).toBeGreaterThan(4)
      expect(w.news.some((n) => /PYRAMID/.test(n.text)), `seed ${seed}`).toBe(true)
      expect(Object.values(w.tiles).some((t) => 'PZ'.includes(t.kind)), `seed ${seed}`).toBe(false)
      // Within a lifetime, the last person who saw it is gone.
      run(w, days(36), (v) => { v.events.nextCheck = Infinity })
      expect(w.news.some((n) => /RECALLS|FORGOTTEN/.test(n.text)), `seed ${seed}`).toBe(true)
    }
  }, 120_000)
})

describe('old saves', () => {
  it('a family from the second version keeps its houses and its field', () => {
    const text = readFileSync(new URL('./saves/v2.json', import.meta.url), 'utf8')
    const old = JSON.parse(text)
    const w = fromText(text)
    expect(w.people.length).toBe(old.people.length)
    expect(w.houses.length).toBe(old.houses.length)
    expect(Object.values(w.tiles).filter((t) => t.kind === 'f').length).toBeGreaterThan(20)
    run(w, days(20))
    expect(present(w).length).toBeGreaterThan(4)
  }, 60_000)
  it('a family from the first version carries on', () => {
    const text = readFileSync(new URL('./saves/v1.json', import.meta.url), 'utf8')
    const old = JSON.parse(text)
    const w = fromText(text)
    expect(w.people.map((p) => p.name).sort()).toEqual(old.people.map((p: any) => p.name).sort())
    expect(standing(mainHouse(w))).toBe(true)
    run(w, days(20))
    expect(present(w).length).toBeGreaterThan(4)
  }, 60_000)
})

describe('modules', () => {
  it('every behavior and event can be loaded', () => {
    expect(systems.all().length).toBeGreaterThan(4)
    expect(behaviors.all().length).toBeGreaterThan(9)
  })
  it('every event ends and leaves nothing behind', () => {
    for (const e of events.all()) {
      const w = run(fresh(2), days(1))
      w.events.active = []
      w.actors = []
      startEvent(w, e.id)
      const longest = e.phases.reduce((n, p) => n + p.lasts, 0)
      run(w, longest + 40, (v) => { v.events.nextCheck = Infinity })
      expect(w.events.active.filter((a) => a.id === e.id), e.id).toHaveLength(0)
      expect(w.modifiers.filter((m) => m.source === e.id), e.id).toHaveLength(0)
      expect(w.actors.filter((a) => a.event === e.id), e.id).toHaveLength(0)
    }
  }, 60_000)
  it('modifiers stack and expire without touching the base value', () => {
    const w = fresh()
    w.modifiers.push({ key: 'k', mul: 0.5, add: 0, until: w.time + 5, source: 'a' }, { key: 'k', mul: 0.5, add: 0, until: w.time + 10, source: 'b' })
    expect(modified(w, 'k', 8)).toBe(2)
    run(w, 6)
    expect(modified(w, 'k', 8)).toBe(4)
    run(w, 6)
    expect(modified(w, 'k', 8)).toBe(8)
  })
})

describe('messages', () => {
  it('fit the bar even with the widest names', () => {
    for (const name of [...NAMES.f, ...NAMES.m]) {
      expect(name.length).toBeLessThanOrEqual(8)
      for (const t of [`Old ${name} has died`, `${name} is born!`, `${name} died of hunger`, `${name} arrives`, `${name} is gone`, `${name} has drowned`, `${name} is lost to lava`, `${name} comes home`, `${name} moves out`, `${name} finds a pyramid!`]) expect(fits(t.toUpperCase()), t).toBe(true)
    }
  })
  it('about people and places say who and where', () => {
    const w = run(fresh(3), 4 * YEAR)
    const about = (re: RegExp) => w.news.filter((n) => re.test(n.text))
    for (const n of about(/ WED!|WEDDING/)) { expect(n.who).toHaveLength(2); expect(n.at).toBeDefined() }
    for (const n of about(/IS BORN|HAS DIED/)) { expect(n.who!.length).toBeGreaterThan(0); expect(n.at).toBeDefined() }
    expect(about(/ WED!|WEDDING/).length).toBeGreaterThan(0)
  })
  it('use the short wording when the long one is too wide', () => {
    const w = fresh()
    announce(w, { text: 'This message is far too long to fit the bar', short: 'Short one', kind: 'good', importance: 1 })
    expect(w.news[w.news.length - 1].text).toBe('SHORT ONE')
  })
  it('that were really announced all fit', () => {
    const w = fresh(9)
    const texts = new Set<string>()
    run(w, 6 * YEAR, (v) => v.news.slice(-3).forEach((n) => texts.add(n.text)))
    for (const t of texts) expect(fits(t), t).toBe(true)
  }, 60_000)
})

it('goods never go below zero', () => {
  const w = fresh()
  addGoods(w, 'grain', -999)
  expect(w.goods.grain).toBe(0)
  expect(at(34, 21)).toBe(W * H - 1)
})

describe('the screen layout', () => {
  it('is exact on the Fire', () => {
    const l = arrange(1281, 801, 1.3312)
    expect(l).toMatchObject({ tall: false, count: 6, zoom: 2, letter: 7, cell: { scale: 1 } })
    expect(l.map).toMatchObject({ w: 1120, h: 704 })
  })
  it('keeps everything on screen, without overlaps, at any size', () => {
    for (const ratio of [1, 1.33, 2, 3]) for (let w = 200; w <= 4000; w += 190) for (let h = 200; h <= 4000; h += 170) {
      const l = arrange(w, h, ratio)
      const boxes: Box[] = [l.family, l.map, l.bar]
      const where = `${w}x${h} at ${ratio}`
      for (const b of boxes) {
        expect(Math.min(b.x, b.y, b.w, b.h), where).toBeGreaterThanOrEqual(0)
        expect(b.x + b.w, where).toBeLessThanOrEqual(w)
        expect(b.y + b.h, where).toBeLessThanOrEqual(h)
      }
      expect(l.map.y + l.map.h, where).toBeLessThanOrEqual(l.bar.y)
      if (l.tall) expect(l.family.y + l.family.h, where).toBeLessThanOrEqual(l.map.y)
      else expect(l.family.x + l.family.w, where).toBeLessThanOrEqual(l.map.x)
      expect(l.count, where).toBeGreaterThan(0)
      // At least about half the valley stays in view.
      expect((l.map.w * l.map.h) / (ART.w * ART.h * l.zoom ** 2), where).toBeGreaterThan(0.45)
      expect(l.letter * (l.tall ? LINE.tall : LINE.wide), where).toBeLessThanOrEqual(l.map.w + 1)
    }
  })
  it('shows fewer portraits when there is less room', () => {
    expect(arrange(1920, 1080, 1).count).toBe(6)
    expect(arrange(2532, 1170, 3).count).toBe(3)
    expect(arrange(480, 270, 1).count).toBe(2)
    expect(arrange(1170, 2532, 3)).toMatchObject({ tall: true, count: 3 })
    expect(arrange(801, 1281, 1.3312)).toMatchObject({ tall: true, count: 4 })
  })
  it('breaks every message into two lines that fit an upright screen', () => {
    const w = fresh(9)
    const texts = new Set<string>()
    run(w, 6 * YEAR, (v) => v.news.slice(-3).forEach((n) => texts.add(n.text)))
    for (const e of events.all()) for (const p of e.phases) if (p.announce && typeof p.announce !== 'function') texts.add(p.announce.text.toUpperCase())
    for (const t of texts) for (const line of split(t, LINE.tall)) expect(textWidth(line), t).toBeLessThanOrEqual(LINE.tall)
  }, 60_000)
})

describe('the menu', () => {
  /** What the page does with a button: null and some news, or a reason. */
  const attempt = (from: World, t: Trial) => {
    const w = fromText(toText(from))
    const why = t.ahead?.(w)
    if (why) return { why, w, news: [] }
    const since = w.time
    tick(w)
    return { why: t.now(w), w, news: w.news.filter((n) => n.t > since) }
  }
  it('always shows something, or says why not', () => {
    for (const seed of [3, 8]) {
      const w = run(fresh(seed), days(seed))
      const trials: [string, Trial][] = [['birth', baby], ['next', next()]]
      for (const e of events.all()) {
        trials.push([e.id, start(e.id)])
        for (const p of e.phases) if (p.part) trials.push([`${e.id} ${p.id}`, reach(e.id, p.id)])
      }
      for (const [name, t] of trials) {
        const { why, news } = attempt(w, t)
        expect(!!why || news.length > 0, `${name}, seed ${seed}`).toBe(true)
      }
    }
  }, 60_000)
  it('jumps to each part of a long event', () => {
    const w = run(fresh(4), days(1))
    for (const [id, part] of [['volcano', 'erupt'], ['flood', 'high'], ['drought', 'desert'], ['drought', 'uncovered']]) {
      const got = attempt(w, reach(id, part))
      expect(got.why).toBe(null)
      expect(got.w.events.active.find((e) => e.id === id)?.phase).toBe(part)
      expect(got.news.length).toBeGreaterThan(0)
    }
    const dry = attempt(w, start('drought')).w
    expect(attempt(dry, next()).w.events.active.some((e) => e.phase === 'desert')).toBe(true)
    expect(attempt(dry, start('volcano')).why).toMatch(/drought has to end/)
  }, 60_000)
  it('weds a real couple', () => {
    for (let seed = 1; seed < 9; seed++) for (const age of [0, 12]) {
      const from = run(fresh(seed), days(age))
      if (from.events.active.some((e) => e.id === 'wedding')) continue
      const got = attempt(from, start('wedding'))
      expect(got.why).toBe(null)
      expect(got.news.some((n) => /WEDS|WEDDING/.test(n.text))).toBe(true)
      run(got.w, 90)
      expect(got.w.news.some((n) => /WED!|A WEDDING IN/.test(n.text)), `seed ${seed}, day ${age}`).toBe(true)
    }
  }, 60_000)
  it('explains when nobody can have a baby', () => {
    const w = fresh(4)
    for (const p of w.people) p.spouse = null
    expect(attempt(w, baby).why).toMatch(/No one is married/)
  })
})
