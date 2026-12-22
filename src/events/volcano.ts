import { houseAt, mainHouse, middle, ruin, standing, tilesOfHouse } from '../core/houses'
import { walkable } from '../core/path'
import { defineEvent } from '../core/registry'
import { rng } from '../core/rng'
import { days, hours } from '../core/time'
import type { ActiveEvent, World } from '../core/types'
import { H, HEARTH, W, announce, at, cellOf, dist, inMap, isWater, kind, present, setTile } from '../core/world'
import { die } from '../systems/family'

const FOOT = [at(27, 5), at(28, 5)]
const MOUTH = { x: 27.5, y: 3 }
/** Lava goes around the shed, the well, the fire and the graves. */
const solid = (w: World, i: number) => 'SWFgGMmVd'.includes(kind(w, i))
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const beside = (i: number) => SIDES.map(([x, y]) => ({ x: cellOf(i).x + x, y: cellOf(i).y + y })).filter((c) => inMap(c.x, c.y)).map((c) => at(c.x, c.y))

/** A wandering way down from the crater to the main house. It always arrives. */
function course(w: World): number[] {
  const main = mainHouse(w)
  const h = standing(main) ? main : w.houses.find((o) => standing(o))
  const r = rng(w, 'course')
  const rough = Array.from({ length: W * H }, () => 1 + r() * 4)
  const goals = new Set(h ? tilesOfHouse(h) : [at(18, 9)])
  const best = new Map<number, number>(FOOT.map((i) => [i, 0]))
  const from = new Map<number, number>()
  const open = [...FOOT]
  while (open.length) {
    open.sort((a, b) => best.get(b)! - best.get(a)! || a - b)
    const i = open.pop()!
    if (goals.has(i)) {
      const path = [i]
      while (from.has(path[0])) path.unshift(from.get(path[0])!)
      return path
    }
    for (const n of beside(i)) {
      if (solid(w, n)) continue
      const c = best.get(i)! + rough[n] + (isWater(w, n) ? 15 : 0)
      if (c < (best.get(n) ?? Infinity)) { best.set(n, c); from.set(n, i); if (!open.includes(n)) open.push(n) }
    }
  }
  return []
}
/** Open ground near the fire, and as far as possible from the lava. */
function refuge(w: World, path: number[]) {
  let top = -Infinity
  let place = HEARTH
  for (let i = 0; i < W * H; i++) {
    const c = cellOf(i)
    if (dist(c, HEARTH) > 13 || c.y > H - 4 || !walkable(w, i) || isWater(w, i)) continue
    const room = beside(i).filter((n) => walkable(w, n)).length
    const score = Math.min(9, ...path.map((p) => dist(cellOf(p), c))) + room - dist(c, HEARTH) * 0.3
    if (score > top) { top = score; place = c }
  }
  return place
}

function pour(w: World, e: ActiveEvent, i: number) {
  const r = rng(w, 'pour', i)
  const h = houseAt(w, i)
  if (h && !h.ruined) {
    const main = h.id === w.mainHouse
    const tiles = tilesOfHouse(h)
    ruin(w, h)
    for (const n of tiles) { setTile(w, n, 'L'); e.data.flow.push(n) }
    announce(w, { text: main ? 'Lava takes the house!' : 'Lava takes a house!', kind: 'fire', importance: 3, at: middle(h) })
  }
  for (const p of present(w)) if (!p.inside && at(p.x, p.y) === i) die(w, p, `${p.name} is lost to lava`)
  if (!e.data.flow.includes(i)) e.data.flow.push(i)
  setTile(w, i, 'L')
  for (const n of beside(i)) if (kind(w, n) === 'T' && r.chance(0.7)) setTile(w, n, 'X')
}

/** The flow reaches the house after about seven hours, spreading as it goes. */
function creep(w: World, e: ActiveEvent) {
  burnOut(w)
  const d = e.data
  if (!d.course) return
  const started = e.until - hours(11)
  const pace = Math.max(6, Math.floor(hours(7) / Math.max(1, d.course.length)))
  if ((w.time - started) % pace === 0 && d.next < d.course.length) pour(w, e, d.course[d.next++])
  if (w.time % 31 === 0) {
    const r = rng(w, 'lava')
    const wide = (d.flow.length ? beside(r.pick(d.flow as number[])) : []).filter((n) => !solid(w, n) && !d.flow.includes(n) && !houseAt(w, n) && dist(cellOf(n), HEARTH) > 1)
    if (wide.length) pour(w, e, r.pick(wide))
  }
}
function burnOut(w: World) {
  if (w.time % 15) return
  for (const key in w.tiles) if (w.tiles[key].kind === 'X' && w.time - w.tiles[key].since > hours(4)) setTile(w, Number(key), 's')
}
function cool(w: World, e: ActiveEvent) {
  burnOut(w)
  if (w.time % 60) return
  for (const i of e.data.flow ?? []) if (kind(w, i) === 'L' && w.time - w.tiles[i].since > days(2.5)) setTile(w, i, 'l')
}

defineEvent({
  id: 'volcano',
  scale: 'major',
  when: (w) => w.time > days(24) && standing(mainHouse(w)),
  weight: () => 0.35,
  cooldown: days(110),
  conflictsWith: ['flood', 'drought'],
  phases: [
    // Houses hold on until the end, so that the lava has something to take.
    { id: 'rumble', lasts: days(1.5), cue: 'smoke', modify: { wear: 0 }, announce: { text: 'The mountain is smoking', kind: 'fire', importance: 3, at: MOUTH } },
    {
      id: 'erupt', part: { name: 'eruption' }, lasts: hours(11), cue: 'lava', situation: ['danger', 1], modify: { light: 0.75, wear: 0 }, remember: 'survived:volcano',
      announce: { text: 'The volcano erupts!', kind: 'fire', importance: 3, at: MOUTH },
      enter(w, e) {
        const path = course(w)
        Object.assign(e.data, { flow: FOOT.filter((i) => !houseAt(w, i)), course: path, next: 0 })
        for (const i of e.data.flow) setTile(w, i, 'L')
        // Tell everyone where to run.
        const safe = refuge(w, path)
        for (const s of w.situations) if (s.source === e.id && s.id === 'danger') Object.assign(s, { x: safe.x, y: safe.y })
      },
      tick: creep,
    },
    // Year one: gray skies and poor crops.
    { id: 'ash', part: { name: 'ash', after: hours(12) }, lasts: days(7), cue: 'ash', situation: ['hardship', 0.8], modify: { cropGrowth: 0.55, light: 0.85, woodUse: 1.25 }, announce: { text: 'Ash covers the valley', kind: 'fire', importance: 2 }, tick: cool },
    // Year two: a thin harvest, then green shoots.
    { id: 'thin', lasts: days(8), cue: 'thin-ash', situation: ['hardship', 0.3], modify: { cropGrowth: 0.85 }, announce: { text: 'The sky is clearing', kind: 'good', importance: 2 }, tick: cool },
    { id: 'green', part: { name: 'green shoots', after: hours(12) }, lasts: days(8), modify: { cropGrowth: 1.4 }, announce: { text: 'Green shoots in the ash', kind: 'good', importance: 3 } },
  ],
})
