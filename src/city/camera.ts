import { H, W } from './land'
import type { Worker } from './crew'
import { potAt } from './home'
import { DAY, SAND, ageOf, type Valley } from './sim'

/** What the picture shows: its middle, in tiles, and how close it is. */
export interface Frame { x: number; y: number; zoom: number }
const WIDE: Frame = { x: W / 2, y: H / 2, zoom: 1 }
const ZOOMS = [2, 1.5, 1]
/** Seconds it stays put after a move, so it never fidgets, and how long someone may be out of the picture. */
const REST = 14
const MISSED = 0.4
/** Seconds there has to have been room to come closer. */
const ROOMY = 18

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

  aim(v: Valley, workers: Pick<Worker, 'x' | 'y' | 'hidden' | 'path'>[], t: number): Frame {
    const dt = Math.min(0.3, Math.max(0, t - this.last))
    this.last = t
    if (v !== this.valley) { this.valley = v; this.frame = WIDE; this.moved = -99 }
    // It steps back to watch the sand blow in, and again for the wonder.
    if (v.phase !== 'grow' || (ageOf(v) === 'land' && !v.arid && v.hour >= SAND && v.hour < SAND + 3.7 * DAY) || ((v.magma || v.polluted || v.wild) && v.hour - v.founded! < 2.2 * DAY)) return (this.frame = WIDE)

    const xs: number[] = []
    const ys: number[] = []
    const see = (x: number, y: number, w: number, h: number) => { xs.push(x, x + w); ys.push(y, y + h) }
    for (const h of v.houses) { const p = v.plots[h.plot]; see(p.x - 0.5, p.y - 0.5, 3, 3) }
    const [px, py] = potAt(v)
    see(px, py, 1, 1)
    // What's left of the pyramid is half the view, while it stands.
    if (v.sea && v.fell === null) see(v.old!.x + 1, v.old!.y, 6, 5)
    if ((v.magma || v.polluted) && v.fell === null && v.houses.length < 5) see(v.old!.x, v.old!.y, 9, 6)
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
    const best = ZOOMS.map(at).find((f) => fits(f, 1) && (f.zoom < 2 || v.houses.length < 4)) ?? WIDE
    this.lost = fits(this.frame, 0) ? 0 : this.lost + dt
    this.roomy = best.zoom > this.frame.zoom ? this.roomy + dt : 0
    const first = this.moved < 0
    const since = t - this.moved
    if (first || (this.lost > MISSED && since > 1.5) || (this.roomy > ROOMY && since > REST)) {
      // Someone near an edge is no reason to swing about: when it has to move, it may as well step back.
      this.frame = best
      this.moved = t
      this.lost = this.roomy = 0
    }
    return this.frame
  }
}

/** Seconds it takes the picture to get most of the way to where it's going. */
const EASE = 1.5
/**
 * Moves the picture smoothly to wherever the camera wants it. It has weight: it
 * gathers speed, slows down, and if the camera changes its mind it bends toward
 * the new place without stopping or starting over.
 */
export class Glide {
  /** Middle, and zoom as a power of two, so coming closer looks as even as going back. */
  private at = [WIDE.x, WIDE.y, 0]
  private speed = [0, 0, 0]
  private goal = this.at
  private last = -1

  aim(f: Frame) { this.goal = [f.x, f.y, Math.log2(f.zoom)] }
  /** Goes there at once, for a new world. */
  jump() { this.at = [...this.goal]; this.speed = [0, 0, 0] }
  get moving() { return this.at.some((a, k) => Math.abs(a - this.goal[k]) > 0.002 || Math.abs(this.speed[k]) > 0.002) }

  step(t: number): Frame {
    let left = this.last < 0 ? 0 : Math.min(0.25, Math.max(0, t - this.last))
    this.last = t
    const w = 2 / EASE
    // In small steps, so a slow screen follows the same path as a quick one.
    while (left > 0) {
      const dt = Math.min(0.02, left)
      left -= dt
      for (let k = 0; k < 3; k++) {
        this.speed[k] += (w * w * (this.goal[k] - this.at[k]) - 2 * w * this.speed[k]) * dt
        this.at[k] += this.speed[k] * dt
      }
    }
    if (!this.moving) this.jump()
    // Never past the edge of the map.
    const zoom = 2 ** Math.max(0, this.at[2])
    const [a, b] = [W / 2 / zoom, H / 2 / zoom]
    return { zoom, x: Math.max(a, Math.min(W - a, this.at[0])), y: Math.max(b, Math.min(H - b, this.at[1])) }
  }
}
