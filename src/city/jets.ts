import { noise } from '../core/rng'
import { canvas, type Pic } from '../view/art'

/** Clean water thrown into the air, in the pack's white and two blues, the way the waterspout at sea is drawn. */
const WHITE = 'rgba(249,245,239,.92)'
const BLUE = 'rgba(138,143,196,.9)'
const DEEP = 'rgba(70,86,142,.86)'
const FRAMES = 5
/** How long each picture of it stays, in thousandths of a second. */
const BEAT = 150
type Dot = (x: number, y: number, w: number, h: number, c: string) => void
const dots = (g: CanvasRenderingContext2D): Dot => (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(Math.round(x / 2) * 2, Math.round(y / 2) * 2, w, h) }

/** One geyser: a ragged jet that opens at the top and falls all around in broken threads. `cx`, `cy` is its foot, and it's `up` tiles tall and `wide` tiles to each side. */
function spray(dot: Dot, cx: number, cy: number, up: number, wide: number, f: number) {
  const tall = up * 16
  const half = (q: number) => (2.4 + up * 0.62) * (0.7 + q * 1.35)
  const falls = (front: boolean) => {
    const n = Math.round(14 + wide * 7)
    for (let k = 0; k < n; k++) {
      if ((k % 2 === 0) !== front) continue
      const land = (((k + 0.5) / n) * 2 - 1) * wide * 16 * (0.8 + noise('land', k) * 0.3)
      const depth = (front ? 1 : -1) * (0.2 + noise('depth', k) * 0.8) * wide * 3.6
      const top = cy - tall * (0.9 + noise('top', k) * 0.12)
      for (let t = 0; t < 1; t += 5 / tall) {
        if (noise('gap', k, Math.floor((t * tall) / 9 - f * 1.6 + 20)) < 0.3 + t * 0.42) continue
        dot(cx + land * (1 - (1 - t) ** 1.9), top - Math.sin(Math.min(1, t * 3.2) * Math.PI) * up * 1.6 + (cy + depth - top) * t * t, t < 0.3 ? 4 : 2, t < 0.3 ? 4 : 6, k % 5 === 0 ? DEEP : k % 5 < 3 ? BLUE : WHITE)
      }
    }
  }
  falls(false)
  column(dot, cx, cy, cy - tall, half, f)
  for (let k = 0; k < 16 + up * 6; k++) { const a = noise('cap', k, f) * 2 - 1; dot(cx + a * half(1) * 1.9 - 3, cy - tall - (1 - a * a) * up * 1.5 + noise('cape', k, f) * up * 1.6, 4 + (k % 3) * 2, 4, k % 3 === 2 ? BLUE : WHITE) }
  falls(true)
  for (let k = 0; k < 12 + wide * 9; k++) { const a = noise('foam', k, f >> 1) * Math.PI * 2; const r = 0.35 + noise('foamy', k) * 0.75; dot(cx + Math.cos(a) * r * wide * 16, cy + Math.sin(a) * r * wide * 4.6, 6 - (k % 3) * 2, 2, k % 3 ? WHITE : BLUE) }
}
/** The jet itself, streaming upward. */
function column(dot: Dot, cx: number, from: number, to: number, half: (q: number) => number, f: number) {
  const tall = from - to
  for (let b = 0; b < tall; b += 2) {
    const h = half(b / tall)
    const [l, r] = [h * (0.8 + noise('left', (b >> 2) - f) * 0.4), h * (0.8 + noise('right', (b >> 2) - f) * 0.4)]
    for (let a = -l; a < r; a += 2) {
      const lane = Math.round((a / h) * 5)
      if (Math.min(a + l, r - a) < 3 && noise('edge', a | 0, (b >> 1) - f) < 0.4) continue
      const n = noise('lane', lane, Math.floor((b + 200 - f * 7 + noise('off', lane) * 40) / (10 + (lane & 1) * 6)))
      dot(cx + a, from - b, 2, 2, n < 0.42 ? WHITE : n < 0.77 ? BLUE : DEEP)
    }
  }
}
const made = new Map<string, Pic[]>()
/** Draws a geyser with its foot here. Each size is drawn once, and kept. */
export function geyser(g: CanvasRenderingContext2D, x: number, y: number, up: number, wide: number, now: number) {
  const [u, w] = [Math.max(1, Math.round(up * 2) / 2), Math.max(0.5, Math.round(wide * 2) / 2)]
  const key = `${u},${w}`
  const [cx, cy] = [Math.ceil(w * 9) * 2 + 16, Math.ceil(u * 10) * 2 + 8]
  let set = made.get(key)
  if (!set) { set = Array.from({ length: FRAMES }, (_, f) => { const [p, q] = canvas(cx * 2, cy + Math.ceil(w * 5) + 10); spray(dots(q), cx, cy, u, w, f); return p }); if (made.size > 24) made.clear(); made.set(key, set) }
  g.drawImage(set[Math.floor(now / BEAT) % FRAMES], Math.round(x) - cx, Math.round(y) - cy)
}

/** What the giant geyser needs to know about the glass: is it here, and if so which part, how high up, and how far around? */
export interface Glass { over: (x: number, y: number) => boolean; spot: (k: number) => { part: number; up: number; round: number } | null; hole: (x: number, y: number) => boolean }
/** The last geyser. It breaks out through the top of the bubble, rains down all around, and runs off down the glass. */
export class Giant {
  private under: Pic[] = []
  private above: Pic[] = []
  private key = ''
  /** `foot` is where it comes out of the ground and `crown` where it breaks the glass, in pixels. `power` runs from 0 to 1. */
  make(foot: [number, number], crown: [number, number], power: number, glass: Glass | null, w: number, h: number) {
    const level = Math.round(power * 6) / 6
    const key = `${foot}|${crown}|${level}|${!!glass}`
    if (key === this.key) return
    this.key = key
    const layers = (list: Pic[], draw: (dot: Dot, g: CanvasRenderingContext2D, f: number) => void) => Array.from({ length: FRAMES }, (_, f) => { const [p, g] = list[f] ? [list[f], list[f].getContext('2d')!] : canvas(w, h); g.clearRect(0, 0, w, h); draw(dots(g), g, f); return p })
    const top = foot[1] - (foot[1] - 14) * (0.35 + level * 0.65)
    const thick = (q: number) => (11 + q * 13) * (0.55 + level * 0.45)
    const cx = crown[0]
    this.under = layers(this.under, (dot, _, f) => column(dot, cx, foot[1], glass ? crown[1] : Math.min(foot[1], top), thick, f))
    this.above = layers(this.above, (dot, g, f) => {
      if (level < 0.15) return
      if (glass) for (let k = 0; k < (w * h) / 4; k++) {
        const s = glass.spot(k)
        if (!s) continue
        const [x, y] = [(k % (w / 2)) * 2, Math.floor(k / (w / 2)) * 2]
        if (glass.hole((x + 1) / 16, (y + 1) / 16)) continue
        // Rivulets, each finding its own way down.
        const lanes = s.part ? 16 : 30
        const lane = Math.floor(s.round * lanes)
        const [n, down] = [noise('rill', s.part, lane), 1 - s.up]
        if (noise('drop', s.part, lane, Math.floor(down * 10 + n * 9 - f * 0.4 + 20)) > (s.part ? 0.6 : 0.8 - down * 0.2) * level) continue
        const off = Math.abs(((s.round * lanes) % 1) - 0.3 - n * 0.4 - (noise('wander', lane, Math.floor(down * 9)) - 0.5) * 0.12)
        if ((off / lanes) * Math.max(0.12, Math.sin((down * Math.PI) / 2)) > (s.part ? 0.0045 : 0.003)) continue
        g.fillStyle = n < 0.4 ? 'rgba(249,245,239,.86)' : n < 0.8 ? 'rgba(138,143,196,.8)' : 'rgba(70,86,142,.7)'
        g.fillRect(x, y, 2, 2)
      }
      const from = glass ? crown[1] + 10 : foot[1]
      if (from > top) column(dot, cx, from, top, () => thick(1), f)
      for (let k = 0; k < 200 * level + 30; k++) { const a = noise('plume', k, f) * 2 - 1; const q = Math.sign(a) * Math.abs(a) ** 1.25; dot(cx + q * 104 * level - 4, top + 6 - (1 - q * q) * 13 + q * q * 12 + noise('plumes', k, f) * 15, 6 + (k % 3) * 2, 4, k % 4 === 3 ? DEEP : k % 4 === 2 ? BLUE : WHITE) }
      const threads = Math.round(64 * (0.4 + level * 0.6))
      for (let k = 0; k < threads; k++) {
        const s = ((k + 0.5) / threads) * 2 - 1
        const far = s * 232 * level * (0.86 + noise('far', k) * 0.24)
        const floor = foot[1] + (noise('floor', k) - 0.45) * 100
        if (Math.abs(far) < 36) continue
        let hit = 0
        for (let t = 0; t < 1; t += 0.011) {
          const [x, y] = [cx + far * (1 - (1 - t) ** 2.1), top + 4 + Math.abs(s) * 8 + (floor - top) * t ** 1.9]
          if (glass && Math.abs(x - cx) > 30 && glass.over(x / 16, y / 16) && ++hit > 2 + noise('lands', k) * 9) { dot(x - 4, y, 8, 2, WHITE); break }
          if (noise('thread', k, Math.floor(t * 34 - f + 20)) < 0.24 + t * 0.26) continue
          dot(x, y, t < 0.35 ? 4 : 2, t < 0.35 ? 4 : 8, k % 5 === 0 ? DEEP : k % 5 < 3 ? BLUE : WHITE)
        }
      }
    })
  }
  draw(g: CanvasRenderingContext2D, now: number, front: boolean) { const p = (front ? this.above : this.under)[Math.floor(now / BEAT) % FRAMES]; if (p) g.drawImage(p, 0, 0) }
}
