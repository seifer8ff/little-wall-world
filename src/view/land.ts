import { noise } from '../core/rng'
import { SEASONS, type Season } from '../core/time'
import type { World } from '../core/types'
import { H, W, cellOf, height, isIce, isWater, kind, season, seasonProgress, stock, waterLevel } from '../core/world'
import { canvas, css, pic, type Pic } from './art'

/** Seasons spread tile by tile, starting in the cold north. */
function localSeason(w: World, i: number): Season {
  const s = season(w)
  const turn = 0.08 + 0.3 * noise('turn', i) + 0.32 * (i / (W * H))
  return seasonProgress(w) < turn ? SEASONS[(SEASONS.indexOf(s) + 3) % 4] : s
}

/**
 * Lists the pictures that make up a tile, such as 'T7,30 A*,1'. A star is swapped
 * for 0 or 1 to animate. The tile is only redrawn when this text changes.
 */
export function look(w: World, i: number): string {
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
    const behind = y === 1 ? `T${(snow ? 5 : 7) + (x % 2)},${(snow ? 24 : 26) + 1} ` : ''
    return `${behind}Q7,22,${x - 26},${y - 1}`
  }
  if (k === 'H') return `Q1,3,${x - 19},${y - 10}`

  if (isWater(w, i)) {
    if (isIce(w, i)) return n < 0.35 ? '#b T4,30@bB' : n < 0.55 ? '#b T3,29@bW' : '#b'
    const waves = height[i] < 8 ? 'A*,4' : 'A*,4@WB'
    return k === 'T' && height[i] >= 8 ? `${waves} ${tree(i, s)}` : waves
  }
  switch (k) {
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
      if (l.includes('*')) this.moving.add(i)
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
    this.g.fillStyle = css('.')
    this.g.fillRect(px, py, 16, 16)
    for (const part of this.looks[i].split(' ')) {
      if (!part) continue
      if (part[0] === '#') { this.g.fillStyle = css(part[1]); this.g.fillRect(px, py, 16, 16) }
      else if (part[0] === 'Q') {
        // Big things: one tile's share of a picture drawn at double size.
        const [c, r, dx, dy] = part.slice(1).split(',').map(Number)
        const src = pic(`T${c + (dx >> 1)},${r + (dy >> 1)}`)
        this.g.drawImage(src, (dx % 2) * 8, (dy % 2) * 8, 8, 8, px, py, 16, 16)
      } else this.g.drawImage(pic(part.replace('*', String((this.frame + (x * 3 + y)) % 2))), px, py)
    }
  }
}
