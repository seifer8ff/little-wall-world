import { at } from './land'
import type { Body, Folk } from './folk'
import { clearKey, fieldKey, houseKey } from './keys'
import { crop, type Valley } from './sim'
import { joined } from './trails'

/** What everyone can be seen to have done, whatever the age. The message bar holds its news for this. Null if it's something only one age knows. */
export function seen<T extends Body>(v: Valley, crew: Folk<T>, what: string, n: string): boolean | null {
  switch (what) {
    case 'house': { const h = v.houses.find((o) => o.plot === Number(n)); return !!h && crew.house(houseKey(h.plot, h.since)) >= 0 }
    case 'field': return crew.has(fieldKey(Number(n), 0))
    case 'joined': return v.houses.slice(0, 4).every((h) => joined(v, h.plot, (key) => crew.has(key)))
    case 'bonfire': return crew.snowfolk.fires.size > 0
    case 'alight': return crew.brigade.caught
    case 'store': return crew.stock === 0
    case 'picked': return crew.picked.size > 3
    case 'berries': return crew.regrown || !crew.picked.size
    case 'clear': return v.rubble.some((c) => crew.has(clearKey(at(...c))))
    case 'dying': return v.farms.some((f) => f.cells.some((_, k) => crop(v, f, k) === 'dead'))
    case 'green': return v.farms.some((f) => f.cells.some((_, k) => { const c = crop(v, f, k); return typeof c === 'number' && c > 0.1 }))
  }
  return null
}
/** News must never wait for something that nobody watches for. */
export function unknown(what: string) { console.warn('Nothing shows when this has happened:', what); return true }
