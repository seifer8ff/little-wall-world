import { ruin, houseAt } from '../core/houses'
import { defineEvent } from '../core/registry'
import { rng } from '../core/rng'
import { days, hours } from '../core/time'
import type { ActiveEvent, World } from '../core/types'
import { W, announce, at, cellOf, inMap, kind, present, setTile } from '../core/world'
import { die } from '../systems/family'

const FOOT = [at(27, 5), at(28, 5)]
/** Lava never reaches the fire or the graves. */
const reach = (i: number) => { const { x, y } = cellOf(i); return x >= 22 && x < W && y >= 5 && y <= 11 && !(x < 27 && y > 8) }

/** Lava creeps from the end of the flow, mostly downhill. */
function creep(w: World, e: ActiveEvent) {
  const r = rng(w, 'lava')
  const flow: number[] = e.data.flow
  if (w.time % 18 === 0 && flow.length < e.data.length) {
    const from = r.chance(0.75) ? flow[flow.length - 1] : r.pick(flow)
    const { x, y } = cellOf(from)
    const [dx, dy] = r.pick([[0, 1], [0, 1], [0, 1], [e.data.lean, 0], [e.data.lean, 0], [-e.data.lean, 0]])
    const i = at(x + dx, y + dy)
    if (inMap(x + dx, y + dy) && reach(i) && !flow.includes(i) && !'SWF=gGMmV'.includes(kind(w, i))) {
      const h = houseAt(w, i)
      if (h && !h.ruined) {
        ruin(w, h)
        announce(w, { text: 'Lava takes a house!', kind: 'fire', importance: 3 })
      }
      for (const p of present(w)) if (!p.inside && at(p.x, p.y) === i) die(w, p, `${p.name} is lost to lava`)
      flow.push(i)
      setTile(w, i, 'L')
      for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = at(x + dx + ax, y + dy + ay)
        if (inMap(x + dx + ax, y + dy + ay) && kind(w, n) === 'T' && r.chance(0.7)) setTile(w, n, 'X')
      }
    }
  }
  burnOut(w)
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
  when: (w) => w.time > days(24),
  weight: () => 0.35,
  cooldown: days(110),
  conflictsWith: ['flood'],
  phases: [
    { id: 'rumble', lasts: days(1.5), cue: 'smoke', announce: { text: 'The mountain is smoking', kind: 'fire', importance: 3 } },
    {
      id: 'erupt', lasts: hours(11), cue: 'lava', situation: ['danger', 1], modify: { light: 0.75 }, remember: 'survived:volcano',
      announce: { text: 'The volcano erupts!', kind: 'fire', importance: 3 },
      enter(w, e) {
        const r = rng(w, 'erupt')
        e.data.flow = [...FOOT]
        e.data.length = 18 + r.int(12)
        e.data.lean = r.chance(0.65) ? 1 : -1
        for (const i of FOOT) setTile(w, i, 'L')
      },
      tick: creep,
    },
    // Year one: gray skies and poor crops.
    { id: 'ash', lasts: days(7), cue: 'ash', situation: ['hardship', 0.8], modify: { cropGrowth: 0.55, light: 0.85, woodUse: 1.25 }, announce: { text: 'Ash covers the valley', kind: 'fire', importance: 2 }, tick: cool },
    // Year two: a thin harvest, then green shoots.
    { id: 'thin', lasts: days(8), cue: 'thin-ash', situation: ['hardship', 0.3], modify: { cropGrowth: 0.85 }, announce: { text: 'The sky is clearing', kind: 'good', importance: 2 }, tick: cool },
    { id: 'green', lasts: days(8), modify: { cropGrowth: 1.4 }, announce: { text: 'Green shoots in the ash', kind: 'good', importance: 3 } },
  ],
})
