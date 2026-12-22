import { defineEvent } from '../core/registry'
import { rng } from '../core/rng'
import { days, hours } from '../core/time'
import type { World } from '../core/types'
import { at, isIce, isWater, present, season, seasonProgress, stage } from '../core/world'
import { die } from '../systems/family'

/** Working from a boat is dangerous, now and then. */
function peril(w: World) {
  const r = rng(w, 'peril')
  for (const p of present(w)) {
    const i = at(p.x, p.y)
    if (!p.inside && isWater(w, i) && !isIce(w, i) && stage(p, w) !== 'baby' && r.chance(0.00012)) return die(w, p, `${p.name} is lost to the water`, `${p.name} has drowned`)
  }
}

// The whole year: spring's melt never drains away.
defineEvent({
  id: 'flood',
  scale: 'major',
  when: (w) => season(w) === 'spring' && seasonProgress(w) < 0.6 && w.time > days(20),
  weight: () => 1.2,
  cooldown: days(55),
  conflictsWith: ['volcano', 'drought'],
  phases: [
    { id: 'rise', lasts: days(1), add: { waterLevel: 9 }, situation: ['hardship', 0.5], announce: { text: 'The great flood comes!', kind: 'water', importance: 3, at: { x: 13, y: 14 } }, tick: peril },
    { id: 'high', part: { name: 'high water', after: hours(6) }, lasts: days(5.5), add: { waterLevel: 9.5 }, modify: { fishing: 1.7 }, situation: ['hardship', 0.6], remember: 'survived:flood', tick: peril },
    { id: 'fall', lasts: days(1.5), add: { waterLevel: 3 }, modify: { fishing: 1.4 }, situation: ['hardship', 0.4], announce: { text: 'The water is falling', kind: 'water', importance: 3 } },
    // The river leaves good soil behind.
    { id: 'silt', lasts: days(8), modify: { cropGrowth: 1.25 } },
  ],
})
