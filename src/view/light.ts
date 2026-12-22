import { houseById, shelter, standing, underWater } from '../core/houses'
import type { World } from '../core/types'
import { H, HEARTH, W, at, cellOf, hour, present, stock } from '../core/world'
import { cues } from '../systems/director'

/** Firelight on each tile, from 0 to 1. It only matters when the sun is low. */
export function firelight(w: World): Float32Array {
  const out = new Float32Array(W * H)
  const glow = (cx: number, cy: number, r: number, s: number) => {
    for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(H - 1, cy + r); y++)
      for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(W - 1, cx + r); x++) {
        const d = Math.sqrt((x - cx) ** 2 + ((y - cy) * 1.15) ** 2) / r
        if (d < 1) out[at(x, y)] = Math.max(out[at(x, y)], s * (1 - d * d * 0.85))
      }
  }
  const show = cues(w)
  const h = hour(w)
  const late = h > 23 || h < 5
  if (stock(w, 'wood') > 0) glow(HEARTH.x, HEARTH.y, show.includes('bonfire') ? 8.5 : show.includes('feast') ? 6.5 : late ? 3.6 : 5.2, late ? 0.75 : 1)
  // A lit window means someone is home and awake.
  const lit = new Set(present(w).filter((p) => p.inside && p.behavior !== 'sleep').map((p) => shelter(w, p)?.id))
  for (const id of lit) {
    const o = id === undefined ? undefined : houseById(w, id)
    if (standing(o) && !underWater(w, o)) glow(o.x + o.w / 2 - 0.5, o.y + 1, o.w === 4 ? 4 : 3.2, 0.85)
  }
  if (show.includes('lanterns')) for (const v of w.graves) glow(cellOf(v.tile).x, cellOf(v.tile).y, 1.6, 0.8)
  if (show.includes('lava')) glow(27.5, 3, 5, 1)
  for (const key in w.tiles) if (w.tiles[key].kind === 'L' || w.tiles[key].kind === 'X') glow(cellOf(Number(key)).x, cellOf(Number(key)).y, 1.7, 0.7)
  return out
}
