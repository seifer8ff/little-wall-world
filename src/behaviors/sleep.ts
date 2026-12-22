import { defineBehavior } from '../core/registry'
import { rng } from '../core/rng'
import { enterHome, work } from '../core/steps'
import { hour, stage } from '../core/world'

const BED = { baby: 19, child: 20, teen: 21.5, adult: 21.5, mature: 21, elder: 20.5 }
const UP = { baby: 7, child: 6.8, teen: 7, adult: 6, mature: 5.8, elder: 5.5 }

defineBehavior({
  id: 'sleep',
  tags: ['home'],
  stages: ['baby', 'child', 'teen', 'adult', 'mature', 'elder'],
  icon: 'moon',
  score(me, w) {
    const s = stage(me, w)
    const h = hour(w)
    if (h >= BED[s] || h < UP[s]) return 0.95
    return s === 'baby' ? 0.3 : 0
  },
  plan(me, w) {
    const s = stage(me, w)
    const h = hour(w)
    const night = h >= BED[s] || h < UP[s]
    const left = night ? (UP[s] - h + 24) % 24 : 1
    return [...enterHome(me, w), work(left * 60 + rng(w, 'wake', me.id).int(40), 'sleep')]
  },
})
