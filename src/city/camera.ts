import { H, W } from '../wonders/land'
import { potAt, type Worker } from './crew'
import { DAY, SAND, type Valley } from './sim'

/** What the picture shows: its middle, in tiles, and how close it is. */
export interface Frame { x: number; y: number; zoom: number }
const WIDE: Frame = { x: W / 2, y: H / 2, zoom: 1 }
const ZOOMS = [2, 1.5, 1]
/** Seconds it stays put after a move, so it never fidgets, and how long someone may be out of the picture. */
const REST = 6
const MISSED = 0.4

/**
 * Close on the first cabin, and back as the valley fills. It keeps the houses
 * and everyone at work in the picture. It doesn't chase people: it moves only
 * when somebody is about to walk out of it, or when there's long been room to come closer.
 */
export class Camera {
  private frame = WIDE
  private valley: Valley | null = null
  private moved = -99
  private lost = 0
  private roomy = 0
  private last = 0

  aim(v: Valley, workers: Worker[], t: number): Frame {
    const dt = Math.min(0.3, Math.max(0, t - this.last))
    this.last = t
    if (v !== this.valley) { this.valley = v; this.frame = WIDE; this.moved = -99 }
    // It steps back to watch the sand blow in, and again for the wonder.
    if (v.phase !== 'grow' || (v.hour >= SAND && v.hour < SAND + 3.7 * DAY)) return (this.frame = WIDE)

    const xs: number[] = []
    const ys: number[] = []
    const see = (x: number, y: number, w: number, h: number) => { xs.push(x, x + w); ys.push(y, y + h) }
    for (const h of v.houses) { const p = v.plots[h.plot]; see(p.x - 0.5, p.y - 0.5, 3, 3) }
    const [px, py] = potAt(v)
    see(px, py, 1, 1)
    for (const w of workers) {
      if (w.hidden) continue
      see(w.x, w.y, 1, 1)
      // Where they're headed matters more than where they are.
      const end = w.path[w.path.length - 1]
      if (end) see(end[0], end[1], 1, 1)
    }
    const box = [Math.max(0, Math.min(...xs)), Math.max(0, Math.min(...ys)), Math.min(W, Math.max(...xs)), Math.min(H, Math.max(...ys))]
    const fits = (f: Frame, edge: number) => {
      const [a, b] = [W / 2 / f.zoom, H / 2 / f.zoom]
      return (box[0] >= f.x - a + edge || f.x - a < 0.01) && (box[2] <= f.x + a - edge || f.x + a > W - 0.01) && (box[1] >= f.y - b + edge || f.y - b < 0.01) && (box[3] <= f.y + b - edge || f.y + b > H - 0.01)
    }
    const at = (zoom: number): Frame => {
      const [a, b] = [W / 2 / zoom, H / 2 / zoom]
      return { zoom, x: Math.max(a, Math.min(W - a, (box[0] + box[2]) / 2)), y: Math.max(b, Math.min(H - b, (box[1] + box[3]) / 2)) }
    }
    const best = ZOOMS.map(at).find((f) => fits(f, 0.5) && (f.zoom < 2 || v.houses.length < 4)) ?? WIDE
    this.lost = fits(this.frame, 0) ? 0 : this.lost + dt
    this.roomy = best.zoom > this.frame.zoom ? this.roomy + dt : 0
    const first = this.moved < 0
    const since = t - this.moved
    if (first || (this.lost > MISSED && since > 1.5) || (this.roomy > 9 && since > REST)) {
      // Someone near an edge is no reason to swing about: when it has to move, it may as well step back.
      this.frame = best
      this.moved = t
      this.lost = this.roomy = 0
    }
    return this.frame
  }
}
