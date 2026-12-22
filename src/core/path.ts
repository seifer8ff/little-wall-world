import type { Cell, World } from './types'
import { H, W, at, cellOf, inMap, isIce, isWater, kind } from './world'

// Cost of entering each kind of tile. Deep trouble is slow, never impossible,
// so nobody can be trapped by a flood or a growing forest.
const COST: Record<string, number> = { '#': 2, '.': 3, d: 2, f: 4, F: 30, T: 14, s: 4, t: 6, o: 9, g: 5, u: 4, P: 90, Z: 60, '=': 40, G: 12, R: 9, X: 50, L: 300, l: 5 }
const BLOCKED = new Set(['M', 'm', 'V', 'H', 'B', 'S', 'W'])

export function cost(w: World, i: number): number {
  const k = kind(w, i)
  if (BLOCKED.has(k)) return Infinity
  if (isWater(w, i)) return isIce(w, i) ? 60 : 45
  return COST[k] ?? 4
}
export const walkable = (w: World, i: number) => cost(w, i) < 10

/** The cheapest way from a to b, without the starting tile. `near` stops one tile short. */
export function findPath(w: World, a: Cell, b: Cell, near = false): Cell[] | null {
  const goal = at(b.x, b.y)
  const start = at(a.x, a.y)
  if (start === goal) return []
  const best = new Float64Array(W * H).fill(Infinity)
  const prev = new Int16Array(W * H).fill(-1)
  best[start] = 0
  // Costs are small whole numbers, so tiles wait in one list per distance.
  const waiting: number[][] = [[start]]
  search: for (let d = 0; d < waiting.length; d++) {
    for (const i of waiting[d] ?? []) {
      if (best[i] !== d) continue
      if (i === goal) break search
      const { x, y } = cellOf(i)
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!inMap(x + dx, y + dy)) continue
        const n = at(x + dx, y + dy)
        const c = d + (n === goal && near ? 1 : cost(w, n))
        if (c >= best[n]) continue
        best[n] = c
        prev[n] = i
        ;(waiting[c] ??= []).push(n)
      }
    }
  }
  if (best[goal] === Infinity) return null
  const path: Cell[] = []
  for (let i = goal; i !== start; i = prev[i]) path.unshift(cellOf(i))
  if (near) path.pop()
  return path
}
