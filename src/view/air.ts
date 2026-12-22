import { standing, underWater, members } from '../core/houses'
import { noise } from '../core/rng'
import type { World } from '../core/types'
import { H, W, cellOf, daylight, hour, isIce, isWater, season, stock } from '../core/world'
import { canvas, css, type Pic } from './art'
import { isDry } from './land'
import { dryness, overcast, raining, sun } from './sky'

const PW = W * 16
const PH = H * 16
/** Shadows and beams are drawn in blocks this big, to match the tiles. */
const BLOCK = 4

/** Light and weather that drift over the land. */
export class Air {
  private cloud = clouds()
  private dawn = beams(true)
  private dusk = beams(false)

  /** Under the darkness of night. */
  below(g: CanvasRenderingContext2D, w: World, now: number) {
    this.chimneys(g, w, now)
    const light = sun(w)
    const gray = overcast(w)
    if (!gray && light > 0.8 && season(w) !== 'winter' && dryness(w) < 0.6) {
      const x = (Math.floor(now / 1400) * BLOCK) % (PW * 2)
      g.globalAlpha = 0.3 * Math.min(1, (light - 0.8) * 5)
      g.drawImage(this.cloud, x, 0)
      g.drawImage(this.cloud, x - PW * 2, 0)
      g.globalAlpha = 1
    }
    // Low sun, for about an hour at each end of a clear day.
    const low = daylight(w)
    if (!gray && low > 0 && low < 1) {
      const dawn = hour(w) < 12
      const strength = Math.sin(low * Math.PI)
      g.fillStyle = dawn ? `rgba(255,150,140,${0.07 * strength})` : `rgba(255,120,40,${0.09 * strength})`
      g.fillRect(0, 0, PW, PH)
      g.globalCompositeOperation = 'lighter'
      g.globalAlpha = strength
      g.drawImage(dawn ? this.dawn : this.dusk, 0, 0)
      g.globalAlpha = 1
      g.globalCompositeOperation = 'source-over'
      if (dawn && dryness(w) < 0.3) this.mist(g, w, now, strength)
    }
    if (gray && low > 0) { g.fillStyle = `rgba(40,46,66,${0.16 * low})`; g.fillRect(0, 0, PW, PH) }
    if (raining(w)) this.rain(g, now)
    else if (dryness(w) > 0.7) this.dust(g, now, low)
  }

  /** Over the darkness: things that shine. */
  above(g: CanvasRenderingContext2D, w: World, now: number) {
    const dark = 1 - daylight(w)
    if (dark < 0.7) return
    // Moonlight breaking on the water.
    for (let n = 0; n < 60; n++) {
      const i = Math.floor(noise('glint', n) * W * H)
      if (!isWater(w, i) || isIce(w, i)) continue
      const beat = (now / 1700 + noise('beat', n) * 9) % 5
      if (beat > 1.2) continue
      const { x, y } = cellOf(i)
      g.globalAlpha = (beat < 0.3 || beat > 0.9 ? 0.35 : 0.75) * dark
      g.fillStyle = css(beat > 0.3 && beat < 0.9 ? 'W' : 'B')
      g.fillRect(x * 16 + Math.floor(noise('gx', n) * 10), y * 16 + Math.floor(noise('gy', n) * 14), 4 + (n % 3) * 2, 1)
    }
    g.globalAlpha = 1
    if (overcast(w) || dryness(w) > 0.3 || (season(w) !== 'summer' && season(w) !== 'spring') || hour(w) < 12) return
    for (let n = 0; n < 30; n++) {
      const on = Math.sin(now / 800 + n * 2.1)
      if (on < 0) continue
      const x = Math.round(noise('fx', n) * (PW - 20) + 10 + Math.sin(now / 2600 + n) * 9)
      const y = Math.round(84 + noise('fy', n) * (PH - 100) + Math.cos(now / 3100 + n * 1.7) * 6)
      if (isWater(w, Math.floor(y / 16) * W + Math.floor(x / 16))) continue
      g.fillStyle = 'rgba(190,215,80,.28)'
      g.fillRect(x - 1, y, 4, 2)
      g.fillRect(x, y - 1, 2, 4)
      g.fillStyle = on > 0.5 ? 'rgb(240,244,140)' : 'rgb(170,186,84)'
      g.fillRect(x, y, 2, 2)
    }
  }

  private chimneys(g: CanvasRenderingContext2D, w: World, now: number) {
    if (stock(w, 'wood') <= 0) return
    const h = hour(w)
    const cooking = (h > 6 && h < 8.5) || (h > 17 && h < 21)
    if (!cooking && season(w) !== 'winter') return
    for (const o of w.houses) {
      if (!standing(o) || underWater(w, o) || !members(w, o.id).length || o.style === 9 || o.style === 1 || isDry(w, o.y * W + o.x)) continue
      const x0 = (o.x + (o.flip ? 2 : 0)) * 16 + 18
      for (let n = 0; n < 5; n++) {
        const t = (now / 5200 + n / 5 + o.id * 0.37) % 1
        const size = 2 + Math.floor(t * 3)
        g.globalAlpha = 0.75 * (1 - t)
        g.fillStyle = css(n % 2 ? 'g' : 'h')
        g.fillRect(Math.round(x0 - t * t * 16 + Math.sin(t * 9 + n) * 1.5), Math.round(o.y * 16 - 1 - t * 20), size, size)
      }
    }
    g.globalAlpha = 1
  }
  private mist(g: CanvasRenderingContext2D, w: World, now: number, strength: number) {
    g.fillStyle = `rgba(205,200,228,${0.13 * strength})`
    for (let n = 0; n < 34; n++) {
      const x = Math.floor(noise('mx', n) * 15 * 4) * 4 + Math.floor(now / 6000 + n) % 6 * BLOCK
      const y = 200 + Math.floor(noise('my', n) * 36) * 4
      if (!isWater(w, Math.min(H - 1, y >> 4) * W + Math.min(W - 1, x >> 4))) continue
      g.fillRect(x, y, 32 + (n % 4) * 16, BLOCK)
      g.fillRect(x + 8, y - BLOCK, 16 + (n % 3) * 12, BLOCK)
    }
  }
  /** Heat, and thin trails of sand blowing low over the ground. */
  private dust(g: CanvasRenderingContext2D, now: number, light: number) {
    g.fillStyle = `rgba(255,170,80,${0.06 * light})`
    g.fillRect(0, 0, PW, PH)
    g.fillStyle = `rgba(240,212,150,${0.1 + 0.16 * light})`
    for (let n = 0; n < 26; n++) {
      const len = 10 + (n % 5) * 6
      const x = Math.floor(((now / 1000) * (14 + (n % 4) * 5) + noise('dust', n) * 900) % (PW + 80)) - 60
      const y = 66 + Math.floor(noise('dusty', n) * (PH - 70) + Math.sin(now / 2400 + n) * 3)
      g.fillRect(x, y, len, 1)
      g.fillRect(x + 6, y + 2, len >> 1, 1)
    }
  }
  private rain(g: CanvasRenderingContext2D, now: number) {
    g.fillStyle = 'rgba(138,143,196,.55)'
    for (let n = 0; n < 90; n++) {
      const fall = 260 + (n % 5) * 30
      const y = ((now / 1000) * fall + n * 71) % PH
      const x = (n * 97 - y * 0.12 + PW) % PW
      g.fillRect(Math.floor(x), Math.floor(y), 1, 5)
    }
  }
}

/** Two screens of drifting shadow, cut from small blocks. */
function clouds(): Pic {
  const cols = (PW * 2) / BLOCK
  const rows = PH / BLOCK
  const [small, sg] = canvas(cols, rows)
  sg.fillStyle = 'rgb(4,3,12)'
  for (let n = 0; n < 6; n++) {
    const cx = ((n + noise('cx', n) * 0.6) / 6) * cols
    const cy = 12 + noise('cy', n) * (rows - 16)
    for (let k = 0; k < 8; k++) {
      const x = cx + (noise('kx', n, k) - 0.5) * 34
      const y = cy + (noise('ky', n, k) - 0.5) * 8
      const r = 4 + noise('kr', n, k) * 5
      for (let dy = Math.ceil(-r * 0.6); dy <= r * 0.6; dy++) {
        const half = Math.round(Math.sqrt(Math.max(0, 1 - (dy / (r * 0.6)) ** 2)) * r)
        for (const off of [0, -cols, cols]) sg.fillRect(Math.round(x) - half + off, Math.round(y) + dy, half * 2, 1)
      }
    }
  }
  const [big, g] = canvas(PW * 2, PH)
  g.drawImage(small, 0, 0, PW * 2, PH)
  return big
}
/** A few faint slanting beams, in flat steps. */
function beams(dawn: boolean): Pic {
  const [small, sg] = canvas(PW / BLOCK, PH / BLOCK)
  const lean = dawn ? -0.8 : 0.85
  const id = dawn ? 'dawn' : 'dusk'
  for (let y = 9; y < PH / BLOCK; y++) for (let x = 0; x < PW / BLOCK; x++) {
    const u = (x - lean * (y - 9)) / 19
    const k = Math.floor(u)
    if (noise('beam', id, k) < 0.42) continue
    const across = Math.abs(u - k - 0.5) / (0.16 + 0.2 * noise('wide', id, k))
    const step = Math.ceil(Math.max(0, 1 - across) * 2) * (1 - Math.floor(((y - 9) / (PH / BLOCK)) * 4) / 4)
    if (step <= 0) continue
    sg.fillStyle = dawn ? `rgba(255,205,165,${step * 0.045})` : `rgba(255,160,80,${step * 0.05})`
    sg.fillRect(x, y, 1, 1)
  }
  const [big, g] = canvas(PW, PH)
  g.drawImage(small, 0, 0, PW, PH)
  return big
}
