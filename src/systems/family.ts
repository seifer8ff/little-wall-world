import { NAMES } from '../content/names'
import { door, finish, houseById, middle, members } from '../core/houses'
import { defineSystem, traits } from '../core/registry'
import { hash, rng, type Rng } from '../core/rng'
import { DAY, HOUR, days, hours } from '../core/time'
import type { House, Look, Person, World } from '../core/types'
import { EDGE, HOME, LIFE, age, alive, announce, at, cellOf, hour, kind, learn, present, setTile, stage, stageAt, tilesOf } from '../core/world'
import { startEvent } from './director'

/** How many portraits hang on the wall. */
export const FRAMES = 6
/** The valley drifts toward this many people, and never far past it. */
const GOAL = 9
const MOST = 11
const HAIR = ['r', 'O', 'k', 'r', 'O']
const CLOTH = ['R', 'G', 'b', 'B', 'O']

/** Days until the next birth. A small valley hurries, a full one waits. */
const birthGap = (n: number) => (n < 6 ? 1.7 : n < 8 ? 2.6 : n < GOAL ? 3.8 : 5.5)
/** Couples can have children until gray hair turns white. */
const fertile = (p: Person, w: World) => ['adult', 'mature'].includes(stage(p, w))

function endOfLife(w: World, r: Rng, born: number): number {
  const t = born + days(26) + r.int(days(8))
  // Deaths come in the daytime, when the news is likely to be seen.
  const local = (((w.startMinute + t + w.utcOffset) % DAY) + DAY) % DAY
  return t - local + hours(10) + r.int(hours(8))
}

export function newPerson(w: World, r: Rng, born: number, parents: Person[], sex?: 'f' | 'm'): Person {
  const women = w.people.filter((p) => p.sex === 'f').length
  sex ??= r.chance(women * 2 > w.people.length ? 0.35 : women * 2 < w.people.length ? 0.65 : 0.5) ? 'f' : 'm'
  const used = new Set([...w.people.map((p) => p.name), ...w.graves.map((g) => g.name)])
  const free = NAMES[sex].filter((n) => !used.has(n))
  const from = (key: 'hair' | 'cloth', list: string[]) => (parents.length && r.chance(0.8) ? r.pick(parents).look[key] : r.pick(list))
  const look: Look = { hair: from('hair', HAIR), cloth: r.chance(0.6) ? r.pick(CLOTH) : from('cloth', CLOTH), scarf: r.pick(['R', 'W', 'G', 'B']), beard: r.chance(0.6) }
  const list = traits.all().map((t) => t.id)
  const p: Person = {
    id: w.nextId++, household: parents[0]?.household ?? w.mainHouse, kin: [...new Set(parents.flatMap((o) => [o.id, ...o.kin]))].slice(0, 8),
    spouse: null, bond: null, highWater: 8, grown: stageAt(w.time - born), levels: {},
    name: r.pick(free.length ? free : NAMES[sex]), sex, born, diesAt: 0, status: 'present', look,
    traits: [...new Set([parents.length && r.chance(0.5) ? r.pick(parents).traits[0] : r.pick(list), r.pick(list)])], skills: {}, memories: {},
    x: HOME.x, y: HOME.y, inside: true, walked: [], hunger: 0.3, health: 1, carry: {}, behavior: null, score: 0, plan: [], last: {},
  }
  p.diesAt = Math.max(w.time + days(1), endOfLife(w, r, born))
  const years = Math.max(0, (w.time - born) / LIFE - 0.25)
  for (const id of ['farm', 'chop', 'fish', 'build', 'forage']) learn(p, id, Math.min(0.7, years * r.range(0.2, 1)))
  w.people.push(p)
  return p
}

/** Every way of dying goes through here, so events can use it too. */
export function die(w: World, p: Person, text?: string, short?: string) {
  w.people = w.people.filter((o) => o !== p)
  for (const f of w.frames) if (f.person === p.id) { f.person = null; f.until = w.time + hours(20) }
  for (const o of w.people) {
    if (o.spouse === p.id) { o.spouse = null; o.memories['lost:spouse'] = w.time }
    if (o.bond?.who === p.id) o.bond = null
    if (o.status === 'present') o.memories['lost:someone'] = w.time
  }
  let plot = tilesOf(w, 'g')[0]
  if (plot === undefined) {
    // The ground is full: the oldest grave gives up its place.
    const oldest = w.graves.shift()
    plot = oldest?.tile ?? at(31, 16)
  }
  setTile(w, plot, 'G')
  announce(w, { text: text ?? (stage(p, w) === 'elder' ? `Old ${p.name} has died` : `${p.name} has died`), short: short ?? `${p.name} is gone`, kind: 'death', importance: 3, who: [p.id], at: cellOf(plot) })
  w.graves.push({ tile: plot, name: p.name, born: p.born, died: w.time, style: hash(w.seed, p.id) % 4 })
}

function stranger(w: World, r: Rng, days_: number, sex?: 'f' | 'm'): Person {
  const p = newPerson(w, r, w.time - days(days_), [], sex)
  Object.assign(p, EDGE, { inside: false, highWater: 11 })
  return p
}

const related = (a: Person, b: Person) => {
  const ka = [a.id, ...a.kin]
  return [b.id, ...b.kin].some((k) => ka.includes(k))
}
const single = (p: Person, w: World) =>
  p.status === 'present' && p.spouse === null && !p.bond && age(p, w) > days(14.3) && age(p, w) < days(22) && w.time - (p.memories['lost:spouse'] ?? -1e9) > days(3)

/** Someone who is ready may find a sweetheart here, or one may come down the road. */
function matchmaking(w: World, r: Rng) {
  const ready = w.people.filter((p) => single(p, w))
  if (!ready.length) return
  const a = r.pick(ready)
  let b = ready.find((o) => o !== a && !related(a, o) && (o.sex !== a.sex || r.chance(0.1)))
  if (!b) {
    if (w.people.length >= MOST) return
    b = stranger(w, r, r.range(14, 17), r.chance(0.92) ? (a.sex === 'f' ? 'm' : 'f') : a.sex)
    b.household = a.household
    announce(w, { text: `${b.name} comes to visit`, short: `${b.name} arrives`, kind: 'good', importance: 1, who: [b.id] })
  }
  a.bond = { who: b.id, warmth: 0 }
  b.bond = { who: a.id, warmth: 0 }
}

/** Two people who could marry right now. When someone is missing, visitors come. For the menu's test copy. */
export function sweethearts(w: World, r: Rng): [Person, Person] {
  for (const a of present(w)) {
    const b = a.bond && alive(w, a.bond.who)
    if (b && a.spouse === null && b.spouse === null) return [a, b]
  }
  const ready = w.people.filter((p) => single(p, w))
  const visitor = (sex: 'f' | 'm') => Object.assign(stranger(w, r, r.range(15, 17), sex), { household: w.mainHouse })
  const a = ready[0] ?? visitor('f')
  const b = ready.find((o) => o !== a && !related(a, o) && o.sex !== a.sex) ?? visitor(a.sex === 'f' ? 'm' : 'f')
  return [a, b]
}

/** Called at the end of a wedding. */
export function marry(w: World, a: Person, b: Person) {
  a.spouse = b.id
  b.spouse = a.id
  a.bond = b.bond = null
  a.memories.wed = b.memories.wed = w.time
  b.household = a.household = [a, b].find((p) => p.household === w.mainHouse)?.household ?? a.household
}

export function birth(w: World, r: Rng, now = false): boolean {
  const couples = w.people
    .filter((p) => p.spouse !== null && p.id < p.spouse && p.status === 'present')
    .map((p) => [p, alive(w, p.spouse)!])
    .filter(([a, b]) => b && (now || (fertile(a, w) && fertile(b, w) && w.time - (a.memories.wed ?? -1e9) > days(1.5))))
    .map((c) => ({ c, n: w.people.filter((p) => p.kin.slice(0, 1).includes(c[0].id) || p.kin.includes(c[1].id)).length }))
    .sort((x, y) => x.n - y.n)
  if (!couples.length) return false
  const [a, b] = couples[0].c
  const p = newPerson(w, r, w.time, [a, b])
  const h = houseById(w, p.household)
  if (h) Object.assign(p, door(h))
  announce(w, { text: a.sex === b.sex ? `${p.name} is adopted!` : `${p.name} is born!`, kind: 'good', importance: 3, who: [p.id, a.id, b.id], at: h ? middle(h) : HOME })
  return true
}

/** Keeps the wall showing the main house: oldest first, after a time of mourning. */
function hang(w: World) {
  const home = members(w, w.mainHouse)
  for (const f of w.frames) if (f.person !== null && !home.some((p) => p.id === f.person)) f.person = null
  for (const f of w.frames) {
    if (f.person !== null || w.time < f.until) continue
    const next = home.filter((p) => !w.frames.some((o) => o.person === p.id)).sort((a, b) => a.born - b.born)[0]
    if (next) f.person = next.id
  }
}

function founders(w: World) {
  const r = rng(w, 'founders')
  const h: House = { id: w.nextId++, x: 19, y: 10, w: 2, built: 1, begun: w.time, finished: w.time, condition: 0.9, ruined: false, emptySince: null, flooded: false, style: 0, path: [] }
  w.houses.push(h)
  w.mainHouse = h.id
  finish(w, h)
  h.condition = 0.85
  h.emptySince = null
  const make = (d: number, parents: Person[], sex?: 'f' | 'm') => newPerson(w, r, w.time - days(d), parents, sex)
  const elder = make(25 + r(), [])
  const a = make(20, [elder], 'm')
  const b = make(16, [], 'f')
  a.spouse = b.id
  b.spouse = a.id
  make(11, [a, elder])
  make(6, [a, b])
  make(1, [a, b])
  for (const p of w.people) p.highWater = 11
  announce(w, { text: 'A family settles here', kind: 'good', importance: 3 })
}

defineSystem({
  id: 'family',
  order: 40,
  init(w) {
    if (!w.people.length && !w.houses.length) founders(w)
    w.modules.family ??= { nextBirth: w.time + days(1.5), nextMatch: w.time + days(0.5), nextStranger: 0 }
    while (w.frames.length < FRAMES) w.frames.push({ person: null, until: 0 })
    hang(w)
  },
  tick(w) {
    const d = w.modules.family
    for (const p of [...w.people]) {
      if (p.status !== 'present') continue
      p.highWater = Math.max(p.highWater, w.modules.water?.level ?? 8)
      if (w.time >= p.diesAt) die(w, p)
      else if (p.health <= 0) die(w, p, `${p.name} died of ${p.hunger > 3 ? 'hunger' : 'cold'}`)
    }

    const h = hour(w)
    if (w.time % 20 === 0 && h > 8.5 && h < 18) {
      const r = rng(w, 'family')
      const n = w.people.length
      if (w.time >= d.nextBirth && n < MOST && birth(w, r)) d.nextBirth = w.time + days(birthGap(n) * r.range(0.8, 1.2))
      if (w.time >= d.nextMatch) { matchmaking(w, r); d.nextMatch = w.time + days(r.range(0.4, 1.1)) }
      // A valley that is nearly empty draws new settlers.
      if (n < 5 && w.time >= d.nextStranger) {
        const p = stranger(w, r, r.range(14, 19))
        announce(w, { text: n ? `${p.name} joins the family` : `${p.name} finds the valley`, short: `${p.name} arrives`, kind: 'good', importance: 3, who: [p.id], at: EDGE })
        d.nextStranger = w.time + days(r.range(0.5, 1.2))
      }
      // Two people who are sure of each other marry that same afternoon.
      if (h > 15 && h < 16.5 && !w.events.active.some((e) => e.id === 'wedding')) {
        const a = present(w).find((p) => p.bond && p.bond.warmth >= 1)
        if (a) startEvent(w, 'wedding', { a: a.id, b: a.bond!.who })
      }
    }

    // Old graves become trees, and in time the ground is free again.
    if (w.time % HOUR === 0) {
      for (const g of w.graves) {
        if (w.time - g.died > days(66) && kind(w, g.tile) === 't') setTile(w, g.tile, 'T')
        else if (w.time - g.died > days(60) && kind(w, g.tile) === 'G') setTile(w, g.tile, 't')
      }
    }
  },
})

// Last of all, once everyone has been born, moved or lost.
defineSystem({ id: 'wall', order: 60, tick: hang })
