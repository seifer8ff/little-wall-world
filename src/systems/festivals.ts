import { defineSystem } from '../core/registry'
import { announce, hour, present, season, seasonProgress, situation, yearOf } from '../core/world'
import { startEvent } from './director'
import { foodStock } from './needs'

const FEASTS = { spring: 'planting-feast', summer: 'midsummer', autumn: 'harvest-supper', winter: 'lantern-night' } as const

// One feast on the second evening of each season, if there is enough to share.
defineSystem({
  id: 'festivals',
  order: 48,
  init(w) { w.modules.festivals ??= { last: '' } },
  tick(w) {
    const d = w.modules.festivals
    const id = `${yearOf(w)}-${season(w)}`
    if (d.last === id || seasonProgress(w) < 0.45 || w.time % 5) return
    const h = hour(w)
    if (h < 17 || h > 18 || situation(w, 'gathering') || situation(w, 'danger')) return
    d.last = id
    if (foodStock(w) < present(w).length * 1.2 || situation(w, 'hardship') > 0.7) announce(w, { text: 'No feast this season', kind: 'death', importance: 1 })
    else startEvent(w, FEASTS[season(w)])
  },
})
