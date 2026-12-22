import { noise } from '../core/rng'
import { SEASONS, type Season } from '../core/time'
import type { World } from '../core/types'
import { houseAt } from '../core/houses'
import { H, W, cellOf, height, isIce, isWater, kind, season, seasonProgress, stock, waterLevel } from '../core/world'
import { canvas, css, pic, type Pic } from './art'
import { dryness } from './sky'

/** Seasons spread tile by tile, starting in the cold north. */
export function localSeason(w: World, i: number): Season {
  const s = season(w)
  // The ground under a house turns all at once.
  const whole = 'HB'.includes(kind(w, i))
  const turn = 0.08 + 0.3 * noise('turn', i) + 0.32 * (i / (W * H))
  const here = !whole && seasonProgress(w) < turn ? SEASONS[(SEASONS.indexOf(s) + 3) % 4] : s
  // No snow falls in a drought.
  return here === 'winter' && w.events.active.some((e) => e.id === 'drought') ? 'autumn' : here
}

/**
 * Lists the pictures that make up a tile, such as 'T7,30 A*,1'. A star is swapped
 * for 0 or 1 to animate. The tile is only redrawn when this text changes.
 */
export function look(w: World, i: number): string {
  const l = isDry(w, i) ? desert(w, i) ?? clean(w, i) : clean(w, i)
  return isAshy(w, i) ? dusty(w, i, l) : l
}

/** Ash and sand come and go in drifts, one tile at a time. */
const drift = (id: string) => Array.from({ length: W * H }, (_, i) => {
  const { x, y } = cellOf(i)
  const at = (a: number, b: number) => noise(id, a, b)
  const [u, v] = [x / 5, y / 4]
  const [a, b, s, t] = [Math.floor(u), Math.floor(v), u % 1, v % 1]
  const smooth = (at(a, b) * (1 - s) + at(a + 1, b) * s) * (1 - t) + (at(a, b + 1) * (1 - s) + at(a + 1, b + 1) * s) * t
  return Math.max(0, Math.min(0.99, 0.82 * smooth + 0.18 * noise(id, 'tile', i)))
})
const ASH = drift('ash')
const SAND = drift('sand')
export const isAshy = (w: World, i: number) => ASH[i] < ashfall(w)
export const isDry = (w: World, i: number) => SAND[i] < dryness(w)

/** The same tile under ash: gray ground, gray leaves, gray water, dull roofs. */
function dusty(w: World, i: number, l: string): string {
  const k = kind(w, i)
  if (k === 'L' || k === 'X' || k === 'F') return l
  const paint = (map: string) => l.split(' ').map((p) => (p && p[0] !== '#' ? `${p}@${map}` : p)).join(' ')
  if (k === 'V') return i >= W * 2 ? `#a ${l}` : l
  if (k === 'H') return `#a =ash1 ${paint('OgYgSg')}`
  if (k === 'B' || k === 'R') return `#a =ash1 ${l}`
  if (isWater(w, i)) return `#a ${paint('WgBhbaGh')}`
  if (k === 'M' || k === 'm') return `#a ${paint('WgBhba')}`
  const ground = `#a =ash${noise('look', i) < 0.5 ? 0 : 1}`
  if (k === '.' || k === 'l' || k === 'u') return i % 5 === 0 ? `${ground} ${paint('GhOhrkbhWgBg')}` : ground
  if (k === 'f') return `#a ${paint('GhYgrh')}`
  if (k === '#') return `${ground} ${paint('bgkg')}`
  return `${ground} ${paint('GhbkWgBgYgOh')}`
}

/** The same tile in a drought. Null means it looks no different. */
function desert(w: World, i: number): string | null {
  const { x, y } = cellOf(i)
  const k = kind(w, i)
  const n = noise('look', i)
  if (k === 'M') return `T${7 + (x % 2)},${24 + (y % 2)}`
  if (k === 'm') { const [dx, dy] = x >= 30 ? [(x - 31) % 2, (y - 3) % 2] : [x % 2, y % 2]; return `T${7 + dx},${18 + dy}` }
  if (isWater(w, i)) return null
  // Palms crowd around what water is left.
  const shore = [i - 1, i + 1, i - W, i + W, i - W - 1, i + W + 1].some((o) => o >= 0 && o < W * H && isWater(w, o))
  if ((k === '.' || k === 'T' || k === '~') && shore && n < 0.5) return 'T0,18'
  switch (k) {
    case 'T': return n < 0.3 ? 'T6,3' : n < 0.55 ? 'T0,20' : n < 0.75 ? 'T1,20' : 'T4,18'
    case 't': return 'T7,3'
    case 's': return 'T1,20'
    case '#': return 'T8,30'
    case 'u': return n < 0.3 ? 'T8,29' : ''
    case 'l': case 'g': return ''
    case '=': { const l = clean(w, i); return l && `${l}@BObR` }
    case 'f': return w.crops[i] === undefined ? 'T8,29' : null
    case '~': return n < 0.05 ? 'T6,5' : shore && n < 0.8 ? 'T7,29' : ''
    case '.': return y < 4 ? '' : n < 0.04 ? 'T7,3' : n < 0.065 ? 'T6,3' : n < 0.085 ? 'T6,5' : ''
  }
  return null
}

function clean(w: World, i: number): string {
  const { x, y } = cellOf(i)
  const k = kind(w, i)
  const s = localSeason(w, i)
  const n = noise('look', i)
  const snow = s === 'winter'

  if (k === 'M') return `T${(snow ? 5 : 7) + (x % 2)},${(snow ? 24 : 26) + (y % 2)}`
  if (k === 'm') {
    const [dx, dy] = x >= 30 ? [(x - 31) % 2, (y - 3) % 2] : [x % 2, y % 2]
    return `T${(snow ? 5 : 7) + dx},${(snow ? 18 : 20) + dy}`
  }
  if (k === 'V') {
    // The range carries on behind the volcano's peak.
    const behind = y === 1 ? `T${(snow && !isDry(w, i) ? 5 : 7) + (x % 2)},${(isDry(w, i) ? 24 : snow ? 24 : 26) + 1} ` : ''
    return `${behind}${erupting(w) ? 'E' : 'Q7,22,'}${x - 26},${y - 1}`
  }

  if (k === 'H' || k === 'B' || k === 'R') return building(w, i, k)
  if (k === 'L') return 'A*,6'
  if (k === 'l') return n < 0.5 ? 'T6,29@rk T0,29' : 'T8,29@rk'

  if (isWater(w, i)) {
    if (isIce(w, i)) return n < 0.35 ? '#b T4,30@bB' : n < 0.55 ? '#b T3,29@bW' : '#b'
    const waves = height[i] < 8 ? 'A*,4' : 'A*,4@WB'
    return k === 'T' && height[i] >= 8 ? `${waves} ${tree(i, s)}` : waves
  }
  switch (k) {
    case 'X': return 'T4,18 A*,18'
    case 'T': return tree(i, s)
    case 't': return snow ? 'T2,18' : s === 'autumn' ? 'T1,18@GO' : 'T1,18'
    case 's': return snow ? 'T2,18' : 'T4,18'
    case '#': return snow ? 'T6,30' : 'T7,30'
    case '=': return 'T7,5'
    case 'S': return 'T2,2'
    case 'W': return 'T7,17'
    case 'F': return stock(w, 'wood') > 0 ? 'A*,19' : 'T5,2'
    case 'd': return 'T4,26'
    case 'o': return stock(w, 'wood') > (x === 16 ? 32 : 6) ? 'T4,26' : 'T0,29'
    case 'G': return `T${[3, 4, 3, 4][w.graves.find((g) => g.tile === i)?.style ?? 0]},${[2, 2, 3, 3][w.graves.find((g) => g.tile === i)?.style ?? 0]}`
    case 'u': return snow ? 'T5,29@br' : n < 0.4 ? 'T8,29@rk A0,1' : 'T8,29@rk'
    case 'P': {
      const p = w.events.active.find((e) => e.id === 'drought')
      const m = p?.data.monument
      if (!m) return ''
      // The wind works from the top down, over two days.
      const shown = (w.time - (w.tiles[i]?.since ?? 0)) / 720
      return y - m.y <= shown ? `Q2,4,${x - m.x},${y - m.y}` : 'T6,29'
    }
    case 'Z': return w.time - (w.tiles[i]?.since ?? 0) > 2880 ? (kind(w, i - W) === 'Z' ? 'T4,5' : 'T4,4') : 'T6,29'
    case 'f': {
      const g = w.crops[i]
      if (g === undefined) return snow ? 'T5,29' : 'T8,29'
      if (g >= 1) return 'T8,29 A*,2@OY'
      return g < 0.3 ? 'T8,29 =seedling' : g < 0.85 ? 'T8,29 A0,1' : 'T8,29 A*,1@GY'
    }
  }
  if (y < 4) return ''
  // Bare lake bed, when the water is low.
  if (height[i] < 8 && height[i] >= waterLevel(w)) return n < 0.5 ? 'T7,29' : 'T6,29'
  if (snow) return n < 0.4 ? 'T3,29@bB' : n < 0.65 ? 'T0,29' : ''
  if (s === 'autumn') return n < 0.1 ? 'A0,2' : n < 0.22 ? 'A0,3' : n < 0.5 ? 'T0,29' : ''
  const lush = s === 'spring' ? 0.2 : 0.28
  return n < lush ? 'A0,1' : n < 0.55 ? 'T0,29' : ''
}

const active = (w: World, id: string) => w.events.active.find((e) => e.id === id)
const erupting = (w: World) => active(w, 'volcano')?.phase === 'erupt'
/** How much of the valley is under ash, from 0 to 1. */
export function ashfall(w: World): number {
  const e = active(w, 'volcano')
  if (!e) return 0
  const left = (e.until - w.time) / 1440
  return e.phase === 'erupt' ? Math.max(0, 0.46 - left) * 1.4 : e.phase === 'ash' ? 1 : e.phase === 'thin' ? 0.12 + 0.8 * Math.min(1, left / 8) : 0
}

/** House styles: the main part, its wing, and how its colors are changed. */
const STYLES: Record<number, { main: string; wing: string; paint: string }> = {
  0: { main: '1,3', wing: '2,3', paint: '' },
  1: { main: '1,2', wing: '2,3', paint: '' },
  2: { main: '1,3', wing: '2,2', paint: 'OYRO' },
  3: { main: '1,3', wing: '2,3', paint: 'OBRb' },
  4: { main: '1,3', wing: '2,2', paint: 'OGBr' },
  // Mud brick, from the years without rain.
  9: { main: '5,4', wing: '5,5', paint: '' },
}
/** Which pictures make up a house, drawn at double size. */
function building(w: World, i: number, k: string): string {
  const h = houseAt(w, i)
  if (!h) return 'T6,29'
  const { x, y } = cellOf(i)
  const dx = x - h.x
  const dy = y - h.y
  const wing = h.w === 4 && (h.flip ? dx < 2 : dx > 1)
  const n = noise('rubble', i)
  // Without rain, every roof is patched with mud. Real mud brick outlasts the drought.
  const style = (isDry(w, h.y * W + h.x) ? STYLES[9] : STYLES[h.style]) ?? STYLES[0]
  const paint = style.paint ? `@${style.paint}` : ''
  const part = wing ? style.wing : style.main
  if (k === 'B') {
    // Logs and stakes first, then walls, then a ladder up to the roof.
    if (h.built < 0.25) return dy ? (n < 0.5 ? 'T7,29 T8,28' : 'T7,29') : 'T6,29'
    const walls = `Q${part},${dx % 2},1${paint}`
    if (h.built < 0.6) return dy ? walls : (dx % 2 ? 'T6,28' : 'T6,29')
    return dy ? walls : (dx % 2 ? 'T7,28' : 'T4,26')
  }
  if (k === 'R') return dy ? `Q${wing ? '7,2' : '6,2'},${dx % 2},1${n < 0.4 ? ' T0,29' : ''}` : n < 0.5 ? 'T6,29' : 'T8,28@Rr'
  const dark = h.emptySince !== null || h.condition < 0.22
  if (dark) return style === STYLES[9] ? `Q${part},${dx % 2},${dy}@YrOrRk` : `Q${wing ? '7,2' : '6,2'},${dx % 2},${dy}`
  // A worn house loses the light in its roof.
  return `Q${part},${dx % 2},${dy}${paint}${h.condition < 0.45 ? '@ORYOBbGk' : ''}`
}

function tree(i: number, s: Season): string {
  const n = noise('tree', i)
  const shape = noise('grove', Math.floor(cellOf(i).x / 4), Math.floor(cellOf(i).y / 3))
  if (shape < 0.25 || n < 0.08) return s === 'winter' ? 'T2,20' : 'T4,20'
  const row = shape < 0.62 ? 19 : 21
  if (s === 'autumn') return `T${n < 0.45 ? 1 : 2},${row}`
  if (s === 'winter') return n < 0.6 ? `T0,${row}` : 'T2,18'
  return s === 'spring' && n > 0.8 ? 'T1,18' : `T4,${row}`
}

export class Land {
  readonly pic: Pic
  private g: CanvasRenderingContext2D
  private looks: string[] = new Array(W * H).fill('?')
  private moving = new Set<number>()
  private frame = 0

  constructor() { [this.pic, this.g] = canvas(W * 16, H * 16) }

  /** Redraws only the tiles that changed. */
  update(w: World) {
    for (let i = 0; i < W * H; i++) {
      const l = look(w, i)
      if (l === this.looks[i]) continue
      this.looks[i] = l
      if (l.includes('*') || l.includes('E')) this.moving.add(i)
      else this.moving.delete(i)
      this.draw(i)
    }
  }
  /** Flips water, fire and wheat to their other frame. */
  animate() {
    this.frame ^= 1
    for (const i of this.moving) this.draw(i)
  }
  private draw(i: number) {
    const { x, y } = cellOf(i)
    const px = x * 16
    const py = y * 16
    this.g.clearRect(px, py, 16, 16)
    for (const part of this.looks[i].split(' ')) {
      if (!part) continue
      if (part[0] === '#') { this.g.fillStyle = css(part[1]); this.g.fillRect(px, py, 16, 16) }
      else if (part[0] === 'Q') {
        // Big things: one tile's share of a picture drawn at double size.
        const [numbers, ...maps] = part.slice(1).split('@')
        const [c, r, dx, dy] = numbers.split(',').map(Number)
        const src = pic(`T${c + (dx >> 1)},${r + (dy >> 1)}${maps.map((m) => `@${m}`).join('')}`)
        this.g.drawImage(src, (dx % 2) * 8, (dy % 2) * 8, 8, 8, px, py, 16, 16)
      } else if (part[0] === 'E') {
        // The erupting volcano has two frames of its own.
        const [dx, dy] = part.slice(1).split(',').map(Number)
        this.g.drawImage(pic(`A${dx >> 1},${7 + this.frame * 2 + (dy >> 1)}`), (dx % 2) * 8, (dy % 2) * 8, 8, 8, px, py, 16, 16)
      } else this.g.drawImage(pic(part.replace('*', String((this.frame + (x * 3 + y)) % 2))), px, py)
    }
  }
}
