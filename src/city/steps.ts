import { H, TOP, W, at, type Cell } from '../wonders/land'

const N = W * H
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const TALL = [[0, 1], [0, -1], [1, 0], [-1, 0]]
const BACK = new Int16Array(N)
const COST = new Int32Array(N)

/** What a step onto a tile counts as. People keep to the paths wherever that isn't much farther. */
export const PATH = 2
export const OPEN = 3

/**
 * The easiest way on foot, whatever the age. `cost` is what a step from one
 * tile to the next counts as, in whole numbers, or 0 if nobody can take it.
 * `near` is true of every tile that will do to stop on.
 */
export function way(start: number, [gx, gy]: Cell, near: (i: number) => boolean, cost: (i: number, j: number) => number): Cell[] | null {
  BACK.fill(-2)
  BACK[start] = -1
  COST.fill(9e6)
  COST[start] = 0
  const rows: number[][] = [[start]]
  // The cheapest way comes first: tiles are looked at in order of how far they are.
  for (let far = 0, n = 0; far < rows.length; n++) {
    const row = rows[far]
    if (!row || n >= row.length) { far++; n = -1; continue }
    const i = row[n]
    if (COST[i] < far) continue
    if (near(i)) {
      const path: Cell[] = []
      for (let s = i; s !== start; s = BACK[s]) path.push([s % W, Math.floor(s / W)])
      return path.reverse()
    }
    const x = i % W
    const y = Math.floor(i / W)
    // Try the long way first, so it looks like someone walked it.
    for (const [dx, dy] of Math.abs(gx - x) > Math.abs(gy - y) ? SIDES : TALL) {
      const [a, b] = [x + dx, y + dy]
      if (a < 0 || a >= W || b < TOP || b >= H) continue
      const j = at(a, b)
      const step = cost(i, j)
      if (!step || COST[j] <= far + step) continue
      BACK[j] = i
      COST[j] = far + step;
      (rows[far + step] ??= []).push(j)
    }
  }
  return null
}
