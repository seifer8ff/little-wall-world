import { NAMES } from '../content/names'
import { defineSystem, traits } from '../core/registry'
import { hash, noise, rng, type Rng } from '../core/rng'
import { DAY, HOUR, days, hours } from '../core/time'
import type { Look, Person, Slot, World } from '../core/types'
import { EDGE, HOME, LIFE, age, announce, kind, present, setTile, stage, tilesOf } from '../core/world'

/** How many people the family has. The rest of the game never assumes six. */
export const FAMILY_SIZE = 6
const SPACING = LIFE / FAMILY_SIZE
const HAIR = ['r', 'O', 'k', 'r', 'O']
const CLOTH = ['R', 'G', 'b', 'B', 'O']

/**
 * When a life beginning now should end. Each place in the family has its own
 * turn, five days after the one before, so the ages stay staggered forever.
 */
function plannedDeath(w: World, slot: number, born: number): number {
  const first = w.modules.family.began + days(4) + slot * SPACING
  const turn = Math.round((born + LIFE - first) / LIFE)
  const wobble = Math.round((noise(w.seed, 'life', slot, turn) - 0.5) * days(3))
  const t = Math.min(born + days(34), Math.max(born + days(26), first + turn * LIFE + wobble))
  // Deaths come in the daytime, when the news is likely to be seen.
  const local = (((w.startMinute + t + w.utcOffset) % DAY) + DAY) % DAY
  return t - local + hours(10) + Math.floor(noise(w.seed, 'hour', slot, turn) * hours(8))
}

function newPerson(w: World, r: Rng, slot: Slot, born: number, parents: Person[]): Person {
  const women = w.people.filter((p) => p.sex === 'f').length
  const sex = r.chance(women * 2 > w.people.length ? 0.3 : women * 2 < w.people.length ? 0.7 : 0.5) ? 'f' : 'm'
  const used = new Set([...w.people.map((p) => p.name), ...w.graves.map((g) => g.name)])
  const free = NAMES[sex].filter((n) => !used.has(n))
  const from = (key: 'hair' | 'cloth', list: string[]) => (parents.length && r.chance(0.8) ? r.pick(parents).look[key] : r.pick(list))
  const look: Look = { hair: from('hair', HAIR), cloth: r.chance(0.5) ? r.pick(CLOTH) : from('cloth', CLOTH), scarf: r.pick(['R', 'W', 'G', 'B']), beard: r.chance(0.6) }
  const list = traits.all().map((t) => t.id)
  const mine = parents.length && r.chance(0.5) && r.pick(parents).traits[0]
  const p: Person = {
    id: w.nextId++, slot: slot.id, household: 0, name: r.pick(free.length ? free : NAMES[sex]), sex, born, diesAt: 0,
    status: 'present', look, traits: [...new Set([mine || r.pick(list), r.pick(list)])], skills: {}, memories: {},
    x: HOME.x, y: HOME.y, inside: true, walked: [], hunger: 0.3, health: 1, carry: {}, behavior: null, score: 0, plan: [], last: {},
  }
  slot.person = p.id
  w.people.push(p)
  w.people.sort((a, b) => a.slot - b.slot)
  return p
}

function giveSkills(p: Person, w: World, r: Rng) {
  const years = Math.max(0, age(p, w) / LIFE - 0.25)
  for (const id of ['farm', 'chop', 'fish']) p.skills[id] = Math.min(1, years * r.range(0.4, 1.4))
}

/** Every way of dying goes through here, so events can use it too. */
export function die(w: World, p: Person, text?: string) {
  const s = w.slots[p.slot]
  const natural = w.time >= p.diesAt
  const old = stage(p, w) === 'elder'
  announce(w, { text: text ?? (old ? `Old ${p.name} has died` : `${p.name} has died`), short: `${p.name} is gone`, kind: 'death', importance: 3 })
  s.person = null
  s.vacantUntil = w.time + hours(20 + rng(w, 'gap', p.id).int(8))
  // An early death is answered by a stranger of the same age, which mends the spacing.
  s.arrival = natural || age(p, w) < days(3) ? 'baby' : 'stranger'
  s.arrivalAge = age(p, w)
  s.diesAt = p.diesAt
  w.people = w.people.filter((o) => o !== p)
  bury(w, p)
  for (const o of present(w)) o.memories['lost:someone'] = w.time
}

function bury(w: World, p: Person) {
  let plot = tilesOf(w, 'g')[0]
  if (plot === undefined) {
    // The ground is full: the oldest grave gives up its place.
    const oldest = w.graves.shift()
    if (!oldest) return
    plot = oldest.tile
  }
  setTile(w, plot, 'G')
  w.graves.push({ tile: plot, name: p.name, born: p.born, died: w.time, style: hash(w.seed, p.id) % 4 })
}

function arrive(w: World, s: Slot) {
  const r = rng(w, 'arrive', s.id)
  const grown = present(w).filter((p) => ['adult', 'mature'].includes(stage(p, w)))
  // With no adults left to raise a child, a grown stranger finds the empty house.
  if (s.arrival === 'baby' && !grown.length) Object.assign(s, { arrival: 'stranger', arrivalAge: days(15), diesAt: plannedDeath(w, s.id, w.time - days(15)) })
  if (s.arrival === 'baby') {
    const p = newPerson(w, r, s, w.time, grown)
    p.diesAt = plannedDeath(w, s.id, w.time)
    announce(w, { text: `${p.name} is born!`, kind: 'good', importance: 3 })
  } else {
    const p = newPerson(w, r, s, w.time - s.arrivalAge, [])
    p.diesAt = Math.max(w.time + days(1), s.diesAt)
    giveSkills(p, w, r)
    Object.assign(p, EDGE, { inside: false })
    announce(w, { text: `${p.name} joins the family`, short: `${p.name} arrives`, kind: 'good', importance: 3 })
  }
}

defineSystem({
  id: 'family',
  order: 40,
  init(w) {
    if (w.modules.family) return
    w.modules.family = { began: w.time }
    const r = rng(w, 'founders')
    for (let id = 0; id < FAMILY_SIZE; id++) {
      const s: Slot = { id, person: null, vacantUntil: 0, arrival: 'baby', arrivalAge: 0, diesAt: 0 }
      w.slots.push(s)
      const born = w.time - (LIFE - days(4) - id * SPACING) + r.int(HOUR)
      const p = newPerson(w, r, s, Math.min(born, w.time), w.people.slice(1, 3))
      p.diesAt = plannedDeath(w, id, p.born)
      giveSkills(p, w, r)
    }
    announce(w, { text: 'A family settles here', kind: 'good', importance: 3 })
  },
  tick(w) {
    for (const p of [...w.people]) {
      if (p.status !== 'present') continue
      if (w.time >= p.diesAt) die(w, p)
      else if (p.health <= 0) die(w, p, `${p.name} died of ${p.hunger > 3 ? 'hunger' : 'cold'}`)
    }
    for (const s of w.slots) if (s.person === null && w.time >= s.vacantUntil) arrive(w, s)

    // Old graves become trees, and in time the ground is free again.
    if (w.time % HOUR === 0) {
      for (const g of w.graves) if (w.time - g.died > days(60) && kind(w, g.tile) === 'G') setTile(w, g.tile, 't')
      for (const g of w.graves) if (w.time - g.died > days(66) && kind(w, g.tile) === 't') setTile(w, g.tile, 'T')
    }
  },
})
