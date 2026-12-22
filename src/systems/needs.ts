import { GOODS } from '../content/goods'
import { defineSystem } from '../core/registry'
import { DAY } from '../core/time'
import type { Person, World } from '../core/types'
import { announce, daylight, modified, present, season, stage, stock } from '../core/world'

export const APPETITE = { baby: 0.3, child: 0.6, teen: 1, adult: 1, mature: 1, elder: 0.8 }
/** Wood burned per hour, by season. */
const BURN = { spring: 0.35, summer: 0.12, autumn: 0.4, winter: 1.1 }

// Hunger counts missed meals: 1 is hungry, 3 is dangerous.
defineSystem({
  id: 'needs',
  order: 30,
  init(w) {
    if (w.modules.needs) return
    w.modules.needs = { told: 0 }
    w.goods = { grain: 16, fish: 4, wood: 28 }
  },
  tick(w) {
    const s = season(w)
    const burn = (BURN[s] / 60) * (daylight(w) < 0.5 ? 1.3 : 0.8) * modified(w, 'woodUse')
    w.goods.wood = Math.max(0, stock(w, 'wood') - burn)
    for (const id in GOODS) if (GOODS[id].spoils) w.goods[id] = stock(w, id) * (1 - GOODS[id].spoils! / DAY)
    const cold = s === 'winter' && w.goods.wood <= 0

    for (const p of present(w)) {
      p.hunger += 2 / DAY
      const harm = (p.hunger > 3 ? 1 : 0) + (cold ? 0.35 : 0)
      p.health = Math.max(0, Math.min(1, p.health + (harm ? -harm / (3 * DAY) : 1 / (2 * DAY))))
      // Babies are fed and carried by whoever is home.
      if (stage(p, w) === 'baby' && p.hunger >= 1) eat(p, w)
    }
    const d = w.modules.needs
    if (w.time - d.told > DAY) {
      if (cold) { announce(w, { text: 'The woodpile is empty!', kind: 'water', importance: 2 }); d.told = w.time }
      else if (present(w).some((p) => p.hunger > 2.6)) { announce(w, { text: 'The family is hungry!', kind: 'fire', importance: 2 }); d.told = w.time }
    }
  },
})

export const foodStock = (w: World) => Object.keys(GOODS).reduce((n, id) => n + stock(w, id) * (GOODS[id].food ?? 0), 0)

/** One meal: half a day's food. The most plentiful food goes first. */
export function eat(p: Person, w: World) {
  let need = (APPETITE[stage(p, w)] / 2) * Math.min(2, Math.max(1, p.hunger))
  const full = need
  const foods = Object.keys(GOODS).filter((id) => GOODS[id].food).sort((a, b) => stock(w, b) - stock(w, a) || (a < b ? -1 : 1))
  for (const id of foods) {
    const take = Math.min(stock(w, id), need / GOODS[id].food!)
    w.goods[id] = stock(w, id) - take
    need -= take * GOODS[id].food!
  }
  if (full > 0) p.hunger *= need / full
}
