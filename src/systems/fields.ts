import { defineSystem } from '../core/registry'
import { days, hours, years } from '../core/time'
import { announce, isWater, modified, season, seasonProgress, setTile, tilesOf, yearOf } from '../core/world'

/** Minutes from sowing to harvest in ordinary conditions. */
const GROW = hours(86)

defineSystem({
  id: 'fields',
  order: 20,
  init(w) {
    if (w.modules.fields) return
    w.modules.fields = { reaped: 0, told: 0 }
    for (const i of tilesOf(w, 'f')) w.crops[i] = 1
  },
  tick(w) {
    const s = season(w)
    const rate = modified(w, 'cropGrowth') / GROW
    for (const key in w.crops) {
      const i = Number(key)
      if (isWater(w, i)) delete w.crops[key]
      else if (s !== 'winter') w.crops[key] = Math.min(1, w.crops[key] + rate)
      else if (seasonProgress(w) > 0.3) delete w.crops[key]
    }
    // Felled trees come back over a year: stump, then sapling, then tree.
    if (w.time % 60 === 0) {
      for (const key in w.tiles) {
        const t = w.tiles[key]
        if (t.kind === 'R' && w.time - t.since > days(7) + (Number(key) % 5) * 300) setTile(w, Number(key), 't')
        else if (t.kind === 'l' && w.time - t.since > days(90)) setTile(w, Number(key), '.')
        else if (t.kind === 's' && w.time - t.since > years(0.5)) setTile(w, Number(key), 't')
        else if (t.kind === 't' && w.time - t.since > years(0.6)) setTile(w, Number(key), 'T')
      }
    }
    const d = w.modules.fields
    if (s === 'autumn' && d.reaped > 8 && d.told !== yearOf(w) && !Object.values(w.crops).some((g) => g >= 1)) {
      announce(w, { text: 'The harvest is in', kind: 'good', importance: 2, at: { x: 21, y: 18 } })
      d.reaped = 0
      d.told = yearOf(w)
    }
  },
})
