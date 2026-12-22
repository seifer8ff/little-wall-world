import { defineSystem } from '../core/registry'
import { noise } from '../core/rng'
import { announce, modified, season, seasonProgress, yearOf } from '../core/world'

// Heights are in half steps and 8 is the everyday waterline.
// Events change the level with a 'waterLevel' modifier; the water follows slowly.
defineSystem({
  id: 'water',
  order: 10,
  init(w) { w.modules.water ??= { level: 8, ice: 0, told: '' } },
  tick(w) {
    const d = w.modules.water
    const s = season(w)
    const t = seasonProgress(w)
    const melt = 1.5 + 2 * noise(w.seed, 'melt', yearOf(w))
    const hill = Math.max(0, 1 - Math.abs(t - 0.45) / 0.45)
    const goal = modified(w, 'waterLevel', 8 + (s === 'spring' ? melt * hill : s === 'summer' ? -1.6 * Math.min(1, t * 2) : s === 'autumn' ? -1.6 * Math.max(0, 1 - t * 2) : 0))
    d.level += Math.max(-0.01, Math.min(0.01, goal - d.level))

    const cold = s === 'winter' ? Math.min(1, t * 2.5) : 0
    d.ice += Math.max(-0.002, Math.min(0.002, modified(w, 'ice', cold) - d.ice))

    const say = (id: string, text: string) => {
      if (d.told !== id) announce(w, { text, kind: 'water', importance: 1 })
      d.told = id
    }
    if (s === 'spring' && d.level > 9.8) say('high', 'The river is rising')
    if (s === 'winter' && d.ice > 0.8) say('ice', 'The lake has frozen')
    if (s === 'summer' && d.level < 6.8) say('low', 'The lake is low')
  },
})
