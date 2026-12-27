import { noise } from '../core/rng'
import { H, TOP, W, at, inLake } from '../wonders/land'
import { canvas, type Pic } from '../view/art'
import { PH, PW } from './land-view'
import { DAY, SAND, depth, type Valley } from './sim'
import type { View } from './view'

/** Tiles between one step and the next. */
const STRIDE = 0.6
/** Seconds a footprint is left alone at most, and as long again to fade away. */
const STAYS = 7

/** One footprint: a sole, and a heel behind it. */
export function shoe(g: CanvasRenderingContext2D, x: number, y: number, dx: number, dy: number, small: boolean) {
  const [sole, all] = small ? [2, 4] : [3, 6]
  const heel = small ? 1 : 2
  if (Math.abs(dx) > Math.abs(dy)) { g.fillRect(dx > 0 ? x + all - sole : x, y, sole, 2); g.fillRect(dx > 0 ? x : x + all - heel, y, heel, 2) }
  else { g.fillRect(x, dy > 0 ? y + all - sole : y, 2, sole); g.fillRect(x, dy > 0 ? y : y + all - heel, 2, heel) }
}

/** Everyone leaves footprints behind, in any age and on any ground, and they fade. In snow they last until it has snowed over them. */
export class Prints {
  /** The newest, and the ones before them, which are fading. */
  private fresh: [Pic, CanvasRenderingContext2D] = canvas(PW, PH)
  private old: [Pic, CanvasRenderingContext2D] = canvas(PW, PH)
  private turned = -99
  private feet = new WeakMap<object, { x: number; y: number; left: boolean }>()
  constructor(private view: View) {}
  begin() { for (const [, g] of [this.fresh, this.old]) g.clearRect(0, 0, PW, PH) }

  draw(v: Valley, t: number) {
    const { view } = this
    if (t - this.turned > STAYS || t < this.turned) {
      this.turned = t;
      [this.fresh, this.old] = [this.old, this.fresh]
      this.fresh[1].clearRect(0, 0, PW, PH)
    }
    const g = this.fresh[1]
    const crew = view.hands(v)
    // Pale on dark rock and in the grass, and dark on sand and planks.
    const grass = v.polluted || v.wild || (!v.sea && !v.arid && v.hour < SAND + DAY)
    g.fillStyle = v.magma ? 'rgba(178,174,204,.62)' : v.sea ? 'rgba(52,26,30,.5)' : grass ? 'rgba(160,154,98,.6)' : 'rgba(104,62,42,.72)'
    for (const w of crew.workers) if (!w.hidden && !w.chore?.glide && !('boat' in w && w.boat) && !('swims' in w && w.swims) && !('aloft' in w && w.aloft)) this.step(v, w, false, t)
    for (const k of crew.snowfolk.kids) this.step(v, k, true, t)
    view.g.globalAlpha = Math.max(0, 1 - (t - this.turned) / STAYS)
    view.g.drawImage(this.old[0], 0, 0)
    view.g.globalAlpha = 1
    view.g.drawImage(this.fresh[0], 0, 0)
  }
  private step(v: Valley, o: { who: number; x: number; y: number }, small: boolean, t: number) {
    const f = this.feet.get(o)
    if (!f) { this.feet.set(o, { x: o.x, y: o.y, left: false }); return }
    const [dx, dy] = [o.x - f.x, o.y - f.y]
    const far = Math.hypot(dx, dy)
    if (far < (small ? STRIDE * 0.7 : STRIDE)) return
    f.x = o.x
    f.y = o.y
    if (far > 1.5 || o.x < 0 || o.x > W - 1 || o.y < TOP || o.y > H - 1) return
    f.left = !f.left
    const side = f.left ? 1 : -1
    // Side by side, whichever way they're walking, and nobody quite in anybody else's.
    const off = side * 2.6 + (noise('gait', o.who) - 0.5) * 4 + (noise('pace', o.who, t) - 0.5) * 1.5
    const [x, y] = [Math.round(o.x * 16 + 5 - (dy / far) * off), Math.round(o.y * 16 + 11 + (dx / far) * off * 0.8)]
    const [a, b] = [Math.round(o.x), Math.round(o.y)]
    if (!v.sea && !v.magma && !v.polluted && !v.wild && (inLake(a, b) || depth(v, at(a, b)) > 0.1)) return
    if (this.view.snows.print(x, y, dx, dy, small)) return
    shoe(this.fresh[1], x, y, dx, dy, small)
  }
}
