import { defineBehavior, defineEvent, defineSystem } from '../core/registry'
import { rng } from '../core/rng'
import { act, goTo, work } from '../core/steps'
import { days } from '../core/time'
import type { ActiveEvent, World } from '../core/types'
import { H, HEARTH, W, announce, at, dist, inMap, kind, present, setTile, since } from '../core/world'

/** The pyramid is four tiles square, with a sphinx on its left. */
const monument = (x: number, y: number) => ({
  stone: Array.from({ length: 16 }, (_, n) => at(x + (n % 4), y + Math.floor(n / 4))),
  sphinx: [at(x - 1, y + 2), at(x - 1, y + 3)],
})

/** Wind strips the sand from something very old, always in the same place. */
function uncover(w: World, e: ActiveEvent) {
  const home = w.modules.legend.place ?? findPlace(w)
  if (!home) return
  w.modules.legend.place = home
  const m = monument(home.x, home.y)
  if ([...m.stone, ...m.sphinx].some((i) => !'.Ttsu'.includes(kind(w, i)))) return
  e.data.monument = home
  for (const i of m.stone) setTile(w, i, 'P')
  for (const i of m.sphinx) setTile(w, i, 'Z')
  announce(w, { text: 'Something in the sand', kind: 'strange', importance: 3, at: { x: home.x + 1.5, y: home.y + 1.5 } })
}
function findPlace(w: World) {
  const r = rng(w, 'monument')
  let best: { x: number; y: number } | null = null
  let top = -Infinity
  for (let y = 5; y <= H - 5; y++) for (let x = 4; x <= W - 5; x++) {
    const m = monument(x, y)
    if ([...m.stone, ...m.sphinx].some((i) => !'.Ttsu'.includes(kind(w, i)))) continue
    const away = dist({ x: x + 1.5, y: y + 1.5 }, HEARTH)
    if (away < 7) continue
    const score = r() * 5 - away * 0.2
    if (score > top) { top = score; best = { x, y } }
  }
  return best
}
function bury(w: World, e: ActiveEvent) {
  const m = e.data.monument && monument(e.data.monument.x, e.data.monument.y)
  if (!m) return
  for (const i of [...m.stone, ...m.sphinx]) if ('PZ'.includes(kind(w, i))) setTile(w, i, null)
  announce(w, { text: 'The sand takes it back', kind: 'strange', importance: 2, at: { x: e.data.monument.x + 1.5, y: e.data.monument.y + 1.5 } })
}

// Two and a half years without rain. The lake shrinks to an oasis, and the
// only fields that grow are the ones watered by hand beside it.
defineEvent({
  id: 'drought',
  scale: 'major',
  when: (w) => w.time > days(30),
  weight: () => 0.35,
  cooldown: days(120),
  conflictsWith: ['volcano', 'flood'],
  phases: [
    { id: 'dry', lasts: days(3), add: { waterLevel: -3 }, modify: { cropGrowth: 0.7, ice: 0 }, situation: ['drought', 0.4], cue: 'drying', announce: { text: 'The rains have failed', kind: 'fire', importance: 3 } },
    {
      id: 'desert', part: { name: 'desert', after: 1 }, lasts: days(5), add: { waterLevel: -5.2 }, modify: { cropGrowth: 0.12, ice: 0, fishing: 1.35 }, situation: ['drought', 0.8], cue: 'desert',
      announce: { text: 'The valley is a desert', kind: 'fire', importance: 3 }, remember: 'survived:drought',
    },
    {
      id: 'uncovered', part: { name: 'pyramid', after: days(2.5) }, lasts: days(11), add: { waterLevel: -5.2 }, modify: { cropGrowth: 0.12, ice: 0, fishing: 1.35 }, situation: ['drought', 0.8], cue: 'desert',
      enter: uncover,
      exit: bury,
    },
    { id: 'rain', part: { name: 'rain', after: 1 }, lasts: days(1), add: { waterLevel: 1 }, cue: 'rain', announce: { text: 'Rain at last!', kind: 'water', importance: 3 } },
    { id: 'bloom', lasts: days(7), modify: { cropGrowth: 1.35 }, announce: { text: 'The valley is in bloom', kind: 'good', importance: 2 } },
  ],
})

// Nobody can resist going to look.
defineBehavior({
  id: 'explore',
  tags: ['outdoors', 'fun'],
  stages: ['child', 'teen', 'adult', 'mature', 'elder'],
  icon: 'star',
  score(me, w) {
    const p = w.events.active.find((e) => e.id === 'drought')?.data.monument
    if (!p || w.time - w.tiles[at(p.x, p.y)]?.since < days(1)) return 0
    return me.memories['saw:pyramid'] === undefined ? 0.66 : since(me, 'explore', w) > days(1.5) ? 0.33 : 0
  },
  plan(me, w) {
    const p = w.events.active.find((e) => e.id === 'drought')?.data.monument
    if (!p) return null
    const spots = [0, 1, 2, 3].map((n) => ({ x: p.x + n, y: p.y + 4 })).filter((c) => inMap(c.x, c.y))
    return [goTo(spots.length ? spots[me.id % spots.length] : { x: p.x - 2, y: p.y + 3 }), work(30, 'stand'), act('wonder')]
  },
  acts: {
    wonder(me, w) {
      const d = w.modules.legend
      const p = w.events.active.find((e) => e.id === 'drought')?.data.monument
      if (!d.alive) announce(w, { text: `${me.name} finds a pyramid!`, short: 'A pyramid!', kind: 'strange', importance: 3, who: [me.id], at: p ? { x: p.x + 1.5, y: p.y + 1.5 } : undefined })
      d.alive = true
      me.memories['saw:pyramid'] = w.time
    },
  },
})

// The pyramid is remembered for exactly one lifetime.
defineSystem({
  id: 'legend',
  order: 55,
  init(w) { w.modules.legend ??= { alive: false } },
  tick(w) {
    const d = w.modules.legend
    if (w.time % 60 || !d.alive || w.events.active.some((e) => e.id === 'drought')) return
    if (present(w).some((p) => p.memories['saw:pyramid'] !== undefined)) return
    d.alive = false
    announce(w, { text: 'No one recalls the pyramid', short: 'The pyramid is forgotten', kind: 'strange', importance: 2 })
  },
})
