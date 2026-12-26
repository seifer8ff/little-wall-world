import { canvas, pic, type Pic } from '../view/art'
import { noise } from '../core/rng'
import { mix, smooth, type RGB } from './land-view'

/** Eight looks for poisoned land: two close tints that run into each other, from dark to pale, and the one bright color of poison itself. */
interface Hue { a: RGB[]; b: RGB[]; ooze: RGB }
export const HUES: Hue[] = [
  { a: [[26, 14, 44], [84, 40, 122], [204, 74, 168], [255, 206, 196]], b: [[20, 18, 54], [58, 52, 146], [150, 84, 204], [240, 200, 236]], ooze: [168, 230, 66] },
  { a: [[10, 26, 46], [22, 78, 118], [48, 170, 178], [214, 246, 208]], b: [[22, 20, 58], [54, 64, 150], [84, 134, 220], [214, 232, 250]], ooze: [246, 92, 160] },
  { a: [[34, 14, 40], [112, 40, 96], [232, 108, 98], [255, 226, 160]], b: [[36, 16, 56], [98, 46, 130], [218, 86, 150], [255, 206, 190]], ooze: [76, 226, 200] },
  { a: [[6, 30, 40], [16, 84, 96], [54, 176, 160], [222, 250, 214]], b: [[12, 24, 50], [30, 74, 124], [70, 150, 190], [214, 240, 246]], ooze: [255, 142, 48] },
  { a: [[16, 14, 48], [44, 44, 124], [112, 108, 214], [226, 214, 255]], b: [[26, 12, 50], [70, 40, 130], [150, 96, 210], [240, 214, 250]], ooze: [255, 208, 58] },
  { a: [[46, 10, 40], [134, 32, 98], [238, 96, 160], [255, 220, 214]], b: [[40, 12, 56], [106, 38, 126], [206, 88, 196], [250, 214, 240]], ooze: [70, 214, 246] },
  { a: [[44, 24, 22], [124, 74, 40], [230, 160, 72], [255, 240, 184]], b: [[46, 20, 34], [128, 58, 60], [232, 128, 92], [255, 226, 184]], ooze: [160, 104, 255] },
  { a: [[52, 18, 36], [150, 58, 66], [250, 142, 90], [255, 232, 170]], b: [[26, 14, 54], [76, 42, 136], [168, 88, 208], [246, 206, 236]], ooze: [178, 236, 70] },
]
const ramp = (r: RGB[], l: number) => { const k = Math.min(2.999, l * 3); const i = Math.floor(k); return mix(r[i], r[i + 1], k - i) }

/** Has the dirt got to this place on a picture, both from 0 to 1? It comes from the ground up, in patches. */
export const creeps = (x: number, y: number, dirt: number) => dirt >= 8 || smooth('gr', x * 16, y * 16, 3) * 0.55 + (1 - y) * 0.6 < (dirt / 8) * 1.15
/** The color of a leaf or a blade of grass once it's dead. */
export const withered = (c: RGB): RGB => { const l = Math.min(1, (c[0] * 0.3 + c[1] * 0.5 + c[2] * 0.2) / 190); return l < 0.5 ? mix([22, 14, 14], [112, 74, 46], l * 2) : mix([112, 74, 46], [206, 164, 98], l * 2 - 1) }

/** Turns the pack's own colors into poisoned ones. The shapes stay as they are. */
export class Toxic {
  readonly hue: Hue
  private cache = new Map<string, Pic>()
  constructor(readonly n: number) { this.hue = HUES[n] }
  /** Which of the two tints it is here, from 0 to 1. One slow change across the whole land. */
  where(x: number, y: number) { return Math.round(Math.max(0, Math.min(1, smooth(`wh${this.n}`, x, y * 1.4, 13) * 1.7 - 0.35)) * 6) / 6 }
  color(c: RGB, w: number): RGB { const l = Math.min(1, Math.pow((c[0] * 0.34 + c[1] * 0.46 + c[2] * 0.2) / 225, 0.92)); return mix(ramp(this.hue.a, l), ramp(this.hue.b, l), w) }
  /** Any picture, as it looks out there: dirty all over, or as far up as the dirt has got, in eighths. Each is worked out once. */
  pic(name: string, x: number, y: number, dirt = 8): Pic { const w = this.where(x, y); return dirt ? this.of(`${name}|${w}|${dirt}`, name, (c, a, b) => (creeps(a, b, dirt) ? this.color(c.map((v) => Math.min(255, v * 1.14 + 8)), w) : c)) : pic(name) }
  /** Something green, drying out, in eighths. */
  dry(name: string, far: number): Pic { return far ? this.of(`${name}|dry${far}`, name, (c, a, b) => (noise('dr', a, b) < far / 7 ? withered(c) : c)) : pic(name) }
  private of(key: string, name: string, turn: (c: RGB, x: number, y: number) => RGB): Pic {
    let t = this.cache.get(key)
    if (t) return t
    const p = pic(name)
    let g: CanvasRenderingContext2D;
    [t, g] = canvas(p.width, p.height)
    g.drawImage(p, 0, 0)
    const im = g.getImageData(0, 0, p.width, p.height)
    const d = im.data
    for (let k = 0; k < d.length; k += 4) if (d[k + 3]) {
      const dark = d[k] + d[k + 1] + d[k + 2] < 90
      const [a, b] = [((k >> 2) % p.width) / p.width, Math.floor((k >> 2) / p.width) / p.height]
      const c = turn(dark ? [6, 6, 6] : [d[k], d[k + 1], d[k + 2]], a, b)
      for (let q = 0; q < 3; q++) d[k + q] = Math.round(c[q])
    }
    g.putImageData(im, 0, 0)
    this.cache.set(key, t)
    return t
  }
}
