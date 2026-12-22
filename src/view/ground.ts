import { members, standing } from '../core/houses'
import { hash, noise } from '../core/rng'
import type { World } from '../core/types'
import { H, HEARTH, W, at, cellOf, height, isIce, isWater, kind, waterLevel } from '../core/world'
import { canvas, type Pic } from './art'
import { localSeason, isAshy, isDry } from './land'
import { firelight } from './light'
import { sun } from './sky'

type RGB = [number, number, number]
const COLORS: Record<string, RGB> = {
  spring: [44, 66, 36], summer: [34, 54, 33], autumn: [66, 43, 27], winter: [24, 25, 42],
  soil: [56, 37, 28], sand: [168, 122, 70], bed: [70, 48, 36], water: [27, 40, 76], fire: [74, 47, 26],
}
const BLACK: RGB = [4, 3, 3]
/** Four flat shades. Black is the land asleep, or empty. */
const SHADES = [0, 0.38, 0.68, 0.95]
/** Sand is bright all over, with only gentle dunes. */
const DUNES = [0, 0.4, 0.82, 0.92]
const shade = (d: number) => (d > 0.62 ? 3 : d > 0.4 ? 2 : d > 0.2 ? 1 : 0)
const DEPTH = { spring: 1, summer: 1, autumn: 0.95, winter: 0.3 }

/** How alive the land is around each tile, from 0 to 1. Color gathers where life is. */
function life(w: World): Float32Array {
  const out = new Float32Array(W * H)
  const spread = (cx: number, cy: number, r: number, s: number) => {
    for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(H - 1, cy + r); y++)
      for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(W - 1, cx + r); x++) {
        const d = Math.sqrt((x - cx) ** 2 + ((y - cy) * 1.15) ** 2) / r
        const i = at(x, y)
        if (d < 1) out[i] = 1 - (1 - out[i]) * (1 - s * (1 - d * d))
      }
  }
  spread(HEARTH.x, HEARTH.y, 7, 0.95)
  for (const h of w.houses) if (standing(h) && members(w, h.id).length) spread(h.x + h.w / 2 - 0.5, h.y + 1, 6, 0.9)
  for (let i = 0; i < W * H; i++) {
    const { x, y } = cellOf(i)
    const k = kind(w, i)
    if (k === 'T') spread(x, y, 2.3, 0.3)
    else if (k === 'f') spread(x, y, 2.6, w.crops[i] === undefined ? 0.16 : 0.32)
    else if (height[i] < waterLevel(w)) spread(x, y, 2.6, 0.2)
    else if (k === 'G') spread(x, y, 2, 0.25)
  }
  return out
}

/** The colored ground under everything. Each tile is one flat shade, and changes one step at a time. */
export class Ground {
  readonly pic: Pic
  private g: CanvasRenderingContext2D
  private keys: string[] = new Array(W * H).fill('')
  constructor() { [this.pic, this.g] = canvas(W * 16, H * 16) }

  update(w: World) {
    const alive = life(w)
    const fire = firelight(w)
    const light = sun(w)
    for (let i = 0; i < W * H; i++) {
      const { x, y } = cellOf(i)
      const wild = (noise('wild', i) - 0.5) * 0.09
      let color: string
      let n: number
      if (y < 2) { color = 'winter'; n = 0 }
      else if (isWater(w, i) && !isIce(w, i)) {
        // Water never goes quite black: there is always a little moonlight.
        color = 'water'
        n = Math.max(1, shade(light * 0.95 + wild * 2))
      } else {
        const s = localSeason(w, i)
        const dry = isDry(w, i)
        const bare = height[i] < 8 && height[i] >= waterLevel(w)
        // In a drought the lake bed turns to sand too, but for a damp edge.
        const under = kind(w, i) === 'f' ? 'soil' : bare && (!dry || shore(w, i)) ? 'bed' : dry ? 'sand' : s
        color = under
        // Sand covers everything, in long low dunes.
        let d = dry ? 0.5 + 0.3 * noise('dune', Math.floor((x + y * 2) / 5), y >> 1) : average(alive, x, y) * DEPTH[s]
        if (under === 'soil') d = Math.max(d, 0.5)
        if (y < 4 && !dry) d *= y < 3 ? 0 : 0.7
        n = shade(d * light + wild)
        if (isAshy(w, i)) n = 0
      }
      const warm = shade(fire[i] * 0.8 * (1 - 0.55 * light) + wild)
      if (warm > n && color !== 'water') { color = 'fire'; n = warm }
      const key = color + n
      if (key === this.keys[i]) continue
      this.keys[i] = key
      this.tile(x, y, i, COLORS[color], (color === 'sand' ? DUNES : SHADES)[n], color === 'sand')
    }
  }
  private tile(x: number, y: number, i: number, c: RGB, m: number, sand: boolean) {
    const css = (t: number) => `rgb(${c.map((v, j) => Math.round(BLACK[j] + (v * t - BLACK[j]) * m)).join()})`
    const g = this.g
    g.fillStyle = css(1)
    g.fillRect(x * 16, y * 16, 16, 16)
    if (!m) return
    if (sand) {
      // Wind ripples run on from tile to tile.
      for (let b = y * 16; b < y * 16 + 16; b++) for (let a = x * 16; a < x * 16 + 16; a++) {
        const v = (((b + Math.floor(a * 0.28 + Math.sin(a / 23 + b / 31) * 3)) % 9) + 9) % 9
        if (v > 1) continue
        g.fillStyle = css(v ? 1.1 : 0.84)
        g.fillRect(a, b, 1, 1)
      }
    }
    for (let n = 0; n < (sand ? 3 : 8); n++) {
      const h = hash('speck', i, n)
      g.fillStyle = css(n < 5 ? 1.2 : 0.82)
      g.fillRect(x * 16 + (h % 8) * 2, y * 16 + ((h >> 4) % 8) * 2, 2, 2)
    }
  }
}
/** Beside the water. */
const shore = (w: World, i: number) => [i - 1, i + 1, i - W, i + W].some((o) => o >= 0 && o < W * H && isWater(w, o))
/** Smooths over the neighbors, so patches of color have good shapes. */
function average(v: Float32Array, x: number, y: number): number {
  let sum = 0
  let n = 0
  for (let b = Math.max(2, y - 1); b <= Math.min(H - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(W - 1, x + 1); a++) {
    const k = a === x && b === y ? 3 : 1
    sum += v[at(a, b)] * k
    n += k
  }
  return n ? sum / n : 0
}
