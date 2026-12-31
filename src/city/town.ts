import { H, HOUSE, TOP, W, at, inside, route, type Cell, type Plot } from './land'
import { noise, span } from './rng'

/** Every tile of the map, sky and all. It is shared, so nobody may sort it or change it. */
export const TILES: readonly Cell[] = Array.from({ length: W * H }, (_, i): Cell => [i % W, Math.floor(i / W)])
/** A block of tiles, `w` wide and `h` deep. */
export const block = (x: number, y: number, w: number, h: number): Cell[] => Array.from({ length: w * h }, (_, k): Cell => [x + (k % w), y + Math.floor(k / w)])
/** Whichever of these is nearest. */
export const closest = (list: Cell[], [x, y]: Cell) => list.reduce((a, b) => (span(b[0] - x, b[1] - y) < span(a[0] - x, a[1] - y) ? b : a))
/** Is there room for a house here, more than `gap` tiles from every other? With `loose`, exactly that far will do too, as long as they aren't in line. */
export const roomy = (plots: Plot[], x: number, y: number, gap: number, loose = true) => plots.every((p) => {
  const [a, b] = [Math.abs(p.x - x), Math.abs(p.y - y)]
  return a > gap || b > gap || (loose && ((a === gap && p.y !== y) || (b === gap && p.x !== x)))
})
/** The best places first, until one of them works. */
export const attempt = <T>(list: T[], cost: (t: T) => number, tries: number, works: (t: T) => boolean) => list.map((t): [T, number] => [t, cost(t)]).sort((a, b) => a[1] - b[1]).slice(0, tries).some(([t]) => works(t))

/** A town on dry land as it's laid out: what is taken, where the houses go, and the paths between them. */
export class Town {
  readonly plots: Plot[] = []
  readonly paths: Cell[][] = []
  readonly used = new Uint8Array(W * H)
  /** Tiles that have a path on them, and tiles that have something built on them. */
  readonly trodden = new Set<number>()
  readonly walls = new Set<number>()
  /** `open` says where anything may be put at all. */
  constructor(private seed: number, private open: (x: number, y: number) => boolean = () => true) {}

  free = (x: number, y: number) => inside(x, y) && !this.used[at(x, y)] && this.open(x, y)
  take = (x: number, y: number) => { if (inside(x, y)) this.used[at(x, y)] = 1 }
  /** Something two tiles wide and two deep is put up here. */
  build(x: number, y: number) { for (const [a, b] of HOUSE) { this.walls.add(at(x + a, y + b)); this.take(x + a, y + b) } }
  /** A path or a road goes along here. */
  tread(way: Cell[]) { for (const c of way) { this.trodden.add(at(...c)); this.take(...c) } }
  /** A house, and a path from its door to the nearest of the others, or of `ends`. False if there's no way, or none short enough. */
  settle([x, y]: Cell, ends: Cell[], shut: (x: number, y: number) => boolean, longest = Infinity): boolean {
    const from: Cell = [x, y + 2]
    const own = new Set(HOUSE.map(([a, b]) => at(x + a, y + b)))
    const doors = [...this.plots.map((p): Cell => [p.x, p.y + 2]), ...ends]
    const way = doors.length ? route(this.seed, from, closest(doors, from), (a, b) => shut(a, b) || own.has(at(a, b)), this.trodden) : [from]
    if (!way || way.length > longest) return false
    this.plots.push({ x, y, yard: [] })
    this.paths.push(way)
    this.build(x, y)
    this.tread(way)
    return true
  }
  /** Graves lie together, on whichever part of the lawn is best: `good` goes by the tile, and by how much lawn there is around it. */
  graves(lawn: Cell[], many: number, good: (c: Cell, thick: number) => number, instead: Cell, around = 2.6): Cell[] {
    const middle = lawn.length ? lawn.map((c): [Cell, number] => [c, good(c, lawn.reduce((n, o) => n + (span(o[0] - c[0], o[1] - c[1]) < around ? 1 : 0), 0))]).reduce((a, b) => (b[1] > a[1] ? b : a))[0] : instead
    return [...lawn].sort((a, b) => span(a[0] - middle[0], a[1] - middle[1]) - span(b[0] - middle[0], b[1] - middle[1])).slice(0, many)
  }
  /** Yards take what's left beside each house, but never the doorstep. */
  yards(goods: string[], much: number, shut: (x: number, y: number) => boolean = () => false, step = 2) {
    for (const p of this.plots) for (let b = -1; b <= 2; b++) for (let a = -1; a <= 2; a++) {
      const [x, y] = [p.x + a, p.y + b]
      if (!this.free(x, y) || shut(x, y) || (b === 2 && a >= 0 && a < step) || noise(this.seed, 'thing', x, y) > much) continue
      this.take(x, y)
      p.yard.push({ x, y, what: goods[Math.floor(noise(this.seed, 'good', x, y) * goods.length)] })
    }
  }
}
/** Places a house could go, from left to right and from the top down. */
export const lots = (ok: (x: number, y: number) => boolean): Cell[] => TILES.filter(([x, y]) => y > TOP && y < H - 2 && x < W - 1 && ok(x, y))
