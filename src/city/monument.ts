import { noise } from './rng'
import { glyph } from './font'
import { canvas, css, pic, readTile, type Pic } from './art'
import { H, SIZE, W, type Cell, type Wonder, type WonderKind } from './land'

const PW = W * 16
const PH = H * 16
/** Where each wonder is in the tileset, and how much bigger it's drawn. */
export const ART: Record<WonderKind, { x: number; y: number; w: number; h: number; scale: number }> = {
  pyramid: { x: 2, y: 4, w: 2, h: 2, scale: 4 },
  ring: { x: 0, y: 16, w: 3, h: 2, scale: 3 },
  spires: { x: 3, y: 14, w: 3, h: 2, scale: 3 },
  furnace: { x: 3, y: 8, w: 3, h: 2, scale: 3 },
  angel: { x: 0, y: 4, w: 2, h: 2, scale: 3 },
  tree: { x: 6, y: 6, w: 3, h: 2, scale: 3 },
  // Not in the pack. It's put together below.
  bubble: { x: 0, y: 0, w: 2, h: 2, scale: 4 },
}

/** A dome of glass on a ring of stone, in the pack's own colors: ribs, panes, and a door. */
function dome(): string[][] {
  return Array.from({ length: 32 }, (_, y) => Array.from({ length: 32 }, (_, x) => {
    const [u, v] = [(x - 15.5) / 15.5, (26 - y) / 21]
    if (y > 25) return Math.abs(x - 15.5) > 15 - (y - 26) * 0.4 || y > 30 ? '.' : Math.abs(x - 15.5) < 2.5 ? 'r' : (x + (y > 28 ? 3 : 0)) % 6 === 0 ? 'b' : y === 26 ? 'W' : 'i'
    const far = Math.hypot(u, v)
    if (far > 1) return '.'
    const [row, turn] = [Math.asin(v) * 3.4, (u / Math.sqrt(1 - v * v || 1e-9)) * 3.2]
    const rib = Math.min(Math.abs(row - Math.round(row)) * 2, Math.abs(turn + row / 2 - Math.round(turn + row / 2)) * 2, Math.abs(turn - row / 2 - Math.round(turn - row / 2)) * 2)
    return far > 0.93 ? 'W' : rib < 0.26 ? 'i' : 'b'
  }))
}
/** A wonder as loose stones, two tileset pixels wide, so it can rise and fall piece by piece. */
interface Stone { x: number; y: number }
class Building {
  readonly art: Pic
  readonly stones: Stone[] = []
  readonly rows: number
  constructor(readonly kind: WonderKind) {
    const a = ART[kind]
    const g: string[][] = kind === 'bubble' ? dome() : Array.from({ length: a.h * 16 }, () => [])
    if (kind !== 'bubble') for (let ty = 0; ty < a.h; ty++) for (let tx = 0; tx < a.w; tx++) readTile('T', a.x + tx, a.y + ty).forEach((r, y) => g[ty * 16 + y].push(...r))
    // Clear only the black around the outside, so doorways stay dark.
    const open: Cell[] = []
    g.forEach((r, y) => r.forEach((_, x) => { if (!x || !y || x === r.length - 1 || y === g.length - 1) open.push([x, y]) }))
    while (open.length) {
      const [x, y] = open.pop()!
      if (g[y]?.[x] !== '.') continue
      g[y][x] = ''
      open.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1])
    }
    const [c, ctx] = canvas(a.w * 16, a.h * 16)
    g.forEach((r, y) => r.forEach((k, x) => { if (k) { ctx.fillStyle = css(k); ctx.fillRect(x, y, 1, 1) } }))
    this.art = c
    this.rows = a.h * 8
    // Laid from the ground up, and from both ends toward the middle.
    for (let y = this.rows - 1; y >= 0; y--) {
      const row: Stone[] = []
      for (let x = 0; x < a.w * 8; x++) if (g[y * 2][x * 2] || g[y * 2][x * 2 + 1] || g[y * 2 + 1][x * 2] || g[y * 2 + 1][x * 2 + 1]) row.push({ x, y })
      row.sort((p, q) => Math.abs(q.x + 0.5 - a.w * 4) - Math.abs(p.x + 0.5 - a.w * 4))
      this.stones.push(...row)
    }
  }
}
const buildings = new Map<WonderKind, Building>()
export const building = (k: WonderKind) => buildings.get(k) ?? buildings.set(k, new Building(k)).get(k)!

/** One wonder on the map, redrawn only when a stone is added or lost. */
export class Standing {
  private pic: Pic
  private g: CanvasRenderingContext2D
  private key = ''
  private there = new Set<Stone>()
  readonly b: Building
  constructor(readonly w: Wonder) {
    this.b = building(w.kind)
    const [a, h] = SIZE[w.kind];
    [this.pic, this.g] = canvas(a * 16, h * 16)
  }
  /** `built` and `fallen` run from 0 to 1. Returns the stones that have just come loose. */
  update(built: number, fallen: number, aged: number): Stone[] {
    const { stones, rows } = this.b
    const n = Math.floor(stones.length * built + 1e-6)
    const key = `${n},${Math.floor(fallen * 400)},${aged}`
    if (key === this.key) return []
    const first = !this.key
    this.key = key
    const now = new Set<Stone>()
    // The top goes first, raggedly.
    for (let i = 0; i < n; i++) {
      const s = stones[i]
      const last = (s.y / rows) * 0.62 + noise('crack', this.w.kind, s.x, s.y >> 1) * 0.34 + 0.04
      if (last > fallen) now.add(s)
    }
    const lost = first ? [] : [...this.there].filter((s) => !now.has(s))
    this.there = now
    const { scale } = ART[this.w.kind]
    const z = scale * 2
    const g = this.g
    g.clearRect(0, 0, this.pic.width, this.pic.height)
    for (const s of now) g.drawImage(this.b.art, s.x * 2, s.y * 2, 2, 2, s.x * z, s.y * z, z, z)
    if (aged) {
      // Old wonders fade toward the color of the land, and gather moss.
      g.globalCompositeOperation = 'source-atop'
      g.fillStyle = `rgba(52,58,54,${0.32 + aged * 0.16})`
      g.fillRect(0, 0, this.pic.width, this.pic.height)
      for (let i = 0; i < 26 * aged; i++) g.drawImage(pic('T8,5'), Math.floor(noise('moss', i, this.w.kind) * (this.pic.width - 16)), Math.floor((1 - noise('mossy', i, this.w.kind) ** 1.6) * (this.pic.height - 16)))
      g.globalCompositeOperation = 'source-over'
    }
    return lost
  }
  draw(g: CanvasRenderingContext2D) { g.drawImage(this.pic, this.w.x * 16, this.w.y * 16) }
  /** The row now being laid, in map pixels, and how wide it is. */
  front(built: number) {
    const { stones } = this.b
    const s = stones[Math.min(stones.length - 1, Math.floor(stones.length * built))]
    const row = stones.filter((o) => o.y === s.y).map((o) => o.x)
    const z = ART[this.w.kind].scale * 2
    const x = this.w.x * 16
    return { y: this.w.y * 16 + s.y * z, left: x + Math.min(...row) * z, right: x + (Math.max(...row) + 1) * z, at: x + s.x * z, base: (this.w.y + SIZE[this.w.kind][1]) * 16 }
  }
}

/** A long bank of dust that joins up with itself, cut from small blocks. */
export function dustcloud(): Pic {
  const cols = (PW * 2) / 4
  const rows = PH / 4
  const [small, sg] = canvas(cols, rows)
  for (let n = 0; n < 46; n++) {
    const cx = noise('dx', n) * cols
    const cy = noise('dy', n) * rows
    sg.fillStyle = n % 3 ? 'rgba(222,180,112,.5)' : 'rgba(178,132,74,.5)'
    for (let k = 0; k < 5; k++) {
      const x = cx + (noise('dkx', n, k) - 0.5) * 44
      const y = cy + (noise('dky', n, k) - 0.5) * 10
      const r = 5 + noise('dkr', n, k) * 9
      for (let v = Math.ceil(-r * 0.45); v <= r * 0.45; v++) {
        const half = Math.round(Math.sqrt(1 - (v / (r * 0.45 + 0.01)) ** 2) * r)
        for (const off of [0, -cols, cols]) sg.fillRect(Math.round(x) - half + off, Math.round(y) + v, half * 2, 1)
      }
    }
  }
  const [big, g] = canvas(PW * 2, PH)
  g.drawImage(small, 0, 0, PW * 2, PH)
  return big
}

const PERCENT = ['11001', '11010', '00010', '00100', '01000', '01011', '10011']
/** Writes a line of capitals, centered. */
export function letters(g: CanvasRenderingContext2D, text: string, cx: number, y: number, z: number, color: string) {
  const width = [...text].reduce((n, c) => n + (c === '%' ? 6 : c === ' ' ? 4 : glyph(c)[0].length + 1), -1)
  let x = Math.round(cx - (width * z) / 2)
  g.fillStyle = color
  for (const c of text) {
    if (c === ' ') { x += 4 * z; continue }
    const rows = c === '%' ? PERCENT : glyph(c)
    rows.forEach((r, b) => [...r].forEach((v, a) => { if (v === '1') g.fillRect(x + a * z, y + b * z, z, z) }))
    x += (rows[0].length + 1) * z
  }
}
