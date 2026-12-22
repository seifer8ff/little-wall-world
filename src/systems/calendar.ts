import { defineSystem } from '../core/registry'
import { SEASON } from '../core/time'
import { announce, season, situation } from '../core/world'

const TURN = {
  spring: { text: 'Spring is here', kind: 'good' },
  summer: { text: 'Summer is here', kind: 'good' },
  autumn: { text: 'The leaves are turning', kind: 'fire' },
  winter: { text: 'The first snow falls', kind: 'water' },
} as const

defineSystem({
  id: 'calendar',
  order: 0,
  tick(w) {
    if (w.time % SEASON) return
    if (season(w) === 'winter' && situation(w, 'drought')) announce(w, { text: 'A winter without snow', kind: 'fire', importance: 2 })
    else announce(w, { ...TURN[season(w)], importance: 2 })
  },
})
