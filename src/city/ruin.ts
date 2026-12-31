import { SIZE, W, at, ring, type Wonder } from './land'
import { ART } from './monument'
import { hash, noise } from './rng'
import type { Valley } from './sim'
import type { View } from './view'

/** The wonder of the age before: how it loses pieces over the years, and comes down one day. The same on any dry land. */
export class Ruin {
  /** How much of it is gone, from 0 to 1. */
  down = 0
  /** There's nothing left of it but rubble. */
  settled = false
  /** Tiles that rubble has landed on. */
  cover = new Set<number>()
  private landing: { i: number; t: number; hid: boolean }[] | null = null
  constructor(private view: View) {}

  begin(v: Valley) {
    this.down = v.fallen
    this.landing = null
    this.settled = v.fell !== null
    this.cover = new Set(v.rubble.map((c) => at(...c)))
  }
  /** Loses pieces, and one day all of it. It comes down in a few seconds, whatever the speed of the clock. True in the moment when the last of it has landed. */
  topple(v: Valley, old: Wonder, dt: number, now: number): boolean {
    if (this.settled) return false
    const { billows } = this.view
    const [w, h] = SIZE[old.kind]
    const from = this.down
    this.down += Math.min(v.fallen - this.down, dt * (v.fell !== null ? 0.24 : 0.02))
    const puff = (n: number) => billows.push({ x: (old.x + noise('bx', n, now) * w + (v.fell !== null ? v.way * noise('bw', n, now) * 4 : 0)) * 16, y: (old.y + h - noise('by', n, now) * (v.fell !== null ? h * 0.8 : 1)) * 16, t: 0, n })
    if (v.fell === null) { if (this.down > from + 1e-5 && noise('bit', now) < 0.25) puff(1); return false }
    for (let n = 0; n < Math.min(5, dt * 70 + noise('puffs', now)); n++) puff(n)
    // The rubble comes down from the middle outward. Dust boils up over each tile first, and it lands unseen.
    this.landing ??= v.rubble.map(([x, y]) => ({ i: at(x, y), t: 0.45 + ring(old, x, y) * 0.26 + noise('lands', x, y) * 0.6, hid: false }))
    this.landing = this.landing.filter((o) => {
      o.t -= dt
      const [x, y] = [(o.i % W) * 16 + 8, Math.floor(o.i / W) * 16 + 8]
      if (!o.hid && o.t < 0.4) { o.hid = true; for (let n = 0; n < 3; n++) billows.push({ x: x + (noise('ox', o.i, n) - 0.5) * 14, y: y + 3 + (noise('oy', o.i, n) - 0.5) * 12, t: 0, n: hash('tone', o.i, n) % 12, thick: true }) }
      if (o.t > 0) return true
      this.cover.add(o.i)
      return false
    })
    if (this.down <= 0.985 || this.landing.length) return false
    this.begin(v)
    return true
  }
}
/** Pieces that have just come off a wonder start to fall, thrown sideways and up, and pushed whichever way it's going over. */
export function shed(view: View, w: Wonder, pieces: { x: number; y: number }[], now: number, push = 0, sunk = 0, line = 0) {
  const z = ART[w.kind].scale * 2
  const [X, Y] = [w.x * 16, w.y * 16]
  const deep = line ? { side: push ? 150 : 40, up: push ? 90 : 20, rise: 20, spread: 14 } : { side: 46, up: 26, rise: 12, spread: 10 }
  const floor = Y + (line || SIZE[w.kind][1] * 16) - 4
  for (const o of pieces.slice(0, 40)) {
    const y = Y + o.y * z + sunk
    if (line && y > Y + line) continue
    view.falling.push({ kind: w.kind, s: o, x: X + o.x * z, y, vx: (noise(o.x, o.y, now) - 0.5) * deep.side + (line ? 0 : push * (20 + noise(o.x, now) * 70)), vy: -deep.rise - noise(o.y, now) * deep.up, floor: floor + noise(now, o.x) * deep.spread })
  }
}
