import { noise } from '../core/rng'
import type { World } from '../core/types'
import { daylight, season } from '../core/world'

const CLOUDY = { spring: 0.2, summer: 0.08, autumn: 0.22, winter: 0.12 }
const day = (w: World) => Math.floor((w.startMinute + w.time + w.utcOffset) / 1440)

/** How far into a drought the valley is, from 0 to 1. The land dries and recovers tile by tile. */
export function dryness(w: World): number {
  const e = w.events.active.find((o) => o.id === 'drought')
  if (!e) return 0
  const left = (e.until - w.time) / 1440
  return e.phase === 'dry' ? Math.max(0, 1 - left / 2.6) : e.phase === 'rain' ? 0.35 + 0.65 * left : e.phase === 'bloom' ? Math.max(0, 0.35 - (7 - left) * 0.12) : 1
}
/** The odd gray day. Only the light changes, never the family's plans. */
export const overcast = (w: World) =>
  w.events.active.some((e) => e.id === 'drought') ? w.events.active.some((e) => e.phase === 'rain') : noise(w.seed, 'sky', day(w)) < CLOUDY[season(w)]
export const raining = (w: World) =>
  w.events.active.some((e) => e.id === 'drought' && e.phase === 'rain') || (overcast(w) && season(w) !== 'winter' && noise(w.seed, 'rain', day(w)) < 0.6)
/** Sunlight on the ground, from 0 to 1. */
export const sun = (w: World) => daylight(w) * (overcast(w) ? 0.62 : 1)
