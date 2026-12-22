import { defineSystem } from '../core/registry'
import { rng } from '../core/rng'
import { days, hours, years } from '../core/time'
import type { World } from '../core/types'
import { H, HEARTH, W, addGoods, announce, at, height, inMap, isWater, kind, modified, season, seasonProgress, setTile, situation, waterLevel, yearOf } from '../core/world'

/** Minutes from sowing to harvest in ordinary conditions. */
const GROW = hours(86)

/** One patch of plowed land. `wet` land is watered by hand, so drought can't touch it. */
interface Plot { x: number; y: number; w: number; h: number; year: number; wet: boolean; fence: number[] }

const SHAPES = [[4, 3], [5, 3], [3, 4], [6, 2], [4, 2], [5, 2], [3, 3], [7, 2], [2, 5], [4, 4]]
const cells = (p: { x: number; y: number; w: number; h: number }) =>
  Array.from({ length: p.w * p.h }, (_, n) => at(p.x + (n % p.w), p.y + Math.floor(n / p.w)))

/** Rest the old soil: it lies fallow for half a year, then goes back to grass. */
function retire(w: World, p: Plot) {
  for (const i of cells(p)) if (kind(w, i) === 'f') { delete w.crops[i]; setTile(w, i, height[i] < 8 ? null : 'u') }
  for (const i of p.fence) if (kind(w, i) === '=') setTile(w, i, null)
}

/** Finds new ground: near the fire, out of reach of ordinary floods, and not used lately. */
function breakGround(w: World, year: number, salt: number): Plot | null {
  const r = rng(w, 'plot', salt)
  const dry = situation(w, 'drought') > 0
  const low = dry ? waterLevel(w) : 11
  let best: Plot | null = null
  let top = -Infinity
  for (const [sw, sh] of SHAPES) {
    for (let y = 5; y + sh <= H; y++) for (let x = 1; x + sw < W; x++) {
      const p = { x, y, w: sw, h: sh, year, wet: false, fence: [] }
      const tiles = cells(p)
      if (tiles.some((i) => !(dry ? '.tsuT~' : '.tsuT').includes(kind(w, i)) || height[i] < low || isWater(w, i))) continue
      const [cx, cy] = [x + sw / 2 - 0.5, y + sh / 2 - 0.5]
      const away = Math.abs(cx - HEARTH.x) + Math.abs(cy - HEARTH.y)
      if (away < 5 || away > 14 || (y < 16 && y + sh > 11 && x < 26 && x + sw > 17)) continue
      let crowd = 0
      let water = 99
      for (let b = y - 3; b < y + sh + 3; b++) for (let a = x - 3; a < x + sw + 3; a++) {
        if (!inMap(a, b)) continue
        const k = kind(w, at(a, b))
        const gap = Math.max(x - a, a - x - sw + 1, y - b, b - y - sh + 1)
        if ((k === 'H' || k === 'B') && gap < 2) crowd += 9
        if (k === 'f' && gap === 1) crowd += 0.15
        if (isWater(w, at(a, b))) water = Math.min(water, gap)
      }
      if (crowd >= 9 || (dry && water > 3)) continue
      const count = (k: string) => tiles.filter((i) => kind(w, i) === k).length
      const score = r() * 7 + sw * sh * 0.18 - away * 0.3 - count('T') * 0.9 - count('u') * 0.5 - crowd
      if (score > top) { top = score; best = { ...p, wet: dry } }
    }
  }
  return best
}

function plow(w: World, p: Plot, salt: number) {
  const r = rng(w, 'plow', salt)
  for (const i of cells(p)) {
    if (kind(w, i) === 'T') addGoods(w, 'wood', 2)
    setTile(w, i, 'f')
  }
  if (r.chance(0.6)) {
    const y = r.chance(0.5) ? p.y - 1 : p.y + p.h
    for (let x = p.x; x < p.x + p.w; x++) if (inMap(x, y) && 'ut.'.includes(kind(w, at(x, y))) && !isWater(w, at(x, y))) { setTile(w, at(x, y), '='); p.fence.push(at(x, y)) }
  }
  w.modules.fields.plots.push(p)
}

/** Every spring the family decides which fields to rest and which new ground to break. */
export function planFields(w: World) {
  const d = w.modules.fields
  const r = rng(w, 'rotate')
  const year = yearOf(w)
  const dry = situation(w, 'drought') > 0
  const kept: Plot[] = []
  for (const p of d.plots as Plot[]) {
    const lost = cells(p).filter((i) => kind(w, i) !== 'f' || isWater(w, i)).length
    const tired = year - p.year >= 2 || r.chance(0.45)
    if (tired || lost > 2 || (dry && !p.wet) || (!dry && p.wet)) retire(w, p)
    else kept.push(p)
  }
  d.plots = kept
  const goal = Math.max(22, Math.min(34, Math.round(w.people.length * 3.1)))
  let have = kept.reduce((n, p) => n + p.w * p.h, 0)
  let first: Plot | null = null
  for (let n = 0; n < 6 && have < goal - 3; n++) {
    const p = breakGround(w, year, n)
    if (!p) break
    plow(w, p, n)
    first ??= p
    have += p.w * p.h
  }
  return first
}
/** The middle of the biggest field, for news about the harvest. */
const middle = (w: World) => {
  const p = [...(w.modules.fields.plots as Plot[])].sort((a, b) => b.w * b.h - a.w * a.h)[0]
  return p ? { x: p.x + p.w / 2 - 0.5, y: p.y + p.h / 2 - 0.5 } : HEARTH
}

defineSystem({
  id: 'fields',
  // After the houses exist, so the first fields leave room for them.
  order: 46,
  init(w) {
    if (w.modules.fields) return
    w.modules.fields = { reaped: 0, told: 0, planned: yearOf(w), plots: [] }
    planFields(w)
    for (const p of w.modules.fields.plots) for (const i of cells(p)) w.crops[i] = 1
  },
  tick(w) {
    const d = w.modules.fields
    const s = season(w)
    if (s === 'spring' && d.planned !== yearOf(w) && seasonProgress(w) > 0.14) {
      d.planned = yearOf(w)
      const p = planFields(w)
      if (p) announce(w, { text: 'New fields are cleared', kind: 'good', importance: 1, at: p })
    }

    const rate = modified(w, 'cropGrowth') / GROW
    const wet = new Set((d.plots as Plot[]).filter((p) => p.wet).flatMap(cells))
    for (const key in w.crops) {
      const i = Number(key)
      if (isWater(w, i) || kind(w, i) !== 'f') delete w.crops[key]
      else if (s !== 'winter') w.crops[key] = Math.min(1, w.crops[key] + (wet.has(i) ? Math.max(rate, 1 / GROW) : rate))
      else if (seasonProgress(w) > 0.3) delete w.crops[key]
    }

    // The land heals: rubble, stumps and tired soil all go back to what they were.
    if (w.time % 60 === 0) {
      for (const key in w.tiles) {
        const i = Number(key)
        const t = w.tiles[key]
        const age = w.time - t.since
        if (t.kind === 'R' && age > days(7) + (i % 5) * 300) setTile(w, i, 't')
        else if (t.kind === 'l' && age > days(90)) setTile(w, i, '.')
        else if (t.kind === 'u' && age > days(4) + (i % 7) * 200) setTile(w, i, '.')
        else if (t.kind === 's' && age > years(0.5)) setTile(w, i, 't')
        else if (t.kind === 't' && age > years(0.6)) setTile(w, i, 'T')
      }
    }

    if (s === 'autumn' && d.reaped > 8 && d.told !== yearOf(w) && !Object.values(w.crops).some((g) => g >= 1)) {
      announce(w, { text: 'The harvest is in', kind: 'good', importance: 2, at: middle(w) })
      d.reaped = 0
      d.told = yearOf(w)
    }
  },
})
