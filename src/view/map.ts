import type { Actor, Cell, Person, World } from '../core/types'
import { SEASON } from '../core/time'
import { H, HEARTH, HOME, W, daylight, hour, present, season, stock } from '../core/world'
import { canvas, css, pic, type Pic } from './art'
import { Land } from './land'
import { body } from './people'

const TILE_MS = 2800

/** Draws the valley, the people and the light. */
export class MapView {
  readonly pic: Pic
  private g: CanvasRenderingContext2D
  private land = new Land()
  private night: Pic
  private ng: CanvasRenderingContext2D
  private flip = 0
  private facing = new Map<number, boolean>()

  constructor() {
    [this.pic, this.g] = canvas(W * 16, H * 16)
    ;[this.night, this.ng] = canvas(W * 8, H * 8)
  }

  /** Call after the world has moved on. */
  update(w: World) {
    this.land.update(w)
    this.shade(w)
  }

  /** `ms` is time since the last minute began, and `length` is how long a minute lasts on screen. */
  draw(w: World, now: number, ms: number, length: number) {
    if (now - this.flip > 700) { this.flip = now; this.land.animate() }
    const g = this.g
    g.drawImage(this.land.pic, 0, 0)
    const people = present(w).map((p) => ({ p, ...this.where(p, ms, length) })).filter((o) => o.shown)
    people.sort((a, b) => a.y - b.y)
    for (const o of people) this.person(o.p, w, o.x, o.y, o.moving, now)
    for (const a of w.actors) this.actor(a, now, ms, length)
    g.drawImage(this.night, 0, 0, W * 16, H * 16)
    if (season(w) === 'winter' && w.time % SEASON < 900 && length > 1000) this.snow(now)
  }

  private where(p: Person, ms: number, length: number) {
    const path = p.walked
    if (path.length < 2) return { x: p.x, y: p.y, moving: false, shown: !p.inside }
    const each = Math.min(TILE_MS, (length * 0.95) / (path.length - 1))
    const at = ms / each
    const n = Math.floor(at)
    if (n >= path.length - 1) return { x: p.x, y: p.y, moving: false, shown: !p.inside }
    const [a, b] = [path[n], path[n + 1]]
    if (a.x !== b.x) this.facing.set(p.id, b.x > a.x)
    const part = Math.floor((at - n) * 8) / 8
    return { x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part, moving: true, shown: true }
  }

  private person(p: Person, w: World, x: number, y: number, moving: boolean, now: number) {
    const poses = body(p, w)
    const step = p.plan[0]
    const beat = Math.floor(now / 450 + p.id) % 4
    const pose = moving ? beat % 2 : step?.do === 'work' && step.anim === 'swing' ? [0, 3, 2, 3][beat] : beat === 0 && Math.floor(now / 5000 + p.id) % 3 === 0 ? 1 : 0
    this.sprite(poses[pose], x * 16 - 1, y * 16 - 1, this.facing.get(p.id) ?? false)
  }
  private sprite(src: Pic, x: number, y: number, flip: boolean) {
    const g = this.g
    x = Math.round(x)
    y = Math.round(y)
    if (!flip) return g.drawImage(src, x, y)
    g.save()
    g.translate(x + src.width, y)
    g.scale(-1, 1)
    g.drawImage(src, 0, 0)
    g.restore()
  }

  private actor(a: Actor, now: number, ms: number, length: number) {
    if (a.kind !== 'bird') return
    const far = Math.max(Math.abs(a.x - a.from.x), Math.abs(a.y - a.from.y))
    const t = far ? Math.min(1, Math.max(0, ms - (a.id % 9) * 260) / Math.min(length * 0.7, 900 + far * 420)) : 1
    const flying = t < 1
    const c: Cell = { x: a.from.x + (a.x - a.from.x) * t, y: a.from.y + (a.y - a.from.y) * t - (flying ? Math.min(t, 1 - t) * 2 : 0) }
    const beat = Math.floor(now / (flying ? 160 : 900) + a.id) % (flying ? 2 : 3)
    this.sprite(pic(flying ? `=bird${beat}` : `=perch${beat ? 0 : 1}`), c.x * 16, c.y * 16, a.x > a.from.x)
  }

  private snow(now: number) {
    this.g.fillStyle = css('W')
    for (let n = 0; n < 70; n++) {
      const speed = 9 + (n % 5) * 3
      const y = ((now / 1000) * speed + n * 53) % (H * 16)
      const x = (n * 97 + Math.sin(now / 1500 + n) * 5 + (now / 1000) * 3) % (W * 16)
      this.g.fillRect(Math.floor(x), Math.floor(y), 1, 1)
    }
  }

  /** Darkness is a half-size layer with holes cut around the fire and windows. */
  private shade(w: World) {
    const g = this.ng
    const dark = (1 - daylight(w)) * 0.62
    g.globalCompositeOperation = 'source-over'
    g.clearRect(0, 0, W * 8, H * 8)
    if (dark <= 0) return
    g.fillStyle = `rgba(6,4,22,${dark})`
    g.fillRect(0, 0, W * 8, H * 8)
    const hole = (c: Cell, r: number, strength: number) => {
      g.globalCompositeOperation = 'destination-out'
      for (const k of [1, 0.75, 0.5]) {
        g.fillStyle = `rgba(0,0,0,${strength * 0.45})`
        const n = Math.round(r * k)
        for (let y = -n; y <= n; y++) {
          const half = Math.floor(Math.sqrt(n * n - y * y))
          g.fillRect(c.x * 8 + 4 - half, c.y * 8 + 4 + y, half * 2 + 1, 1)
        }
      }
      g.globalCompositeOperation = 'source-over'
    }
    const h = hour(w)
    if (stock(w, 'wood') > 0) hole(HEARTH, 30, h > 23 || h < 5 ? 0.55 : 1)
    if (present(w).some((p) => p.inside && p.behavior !== 'sleep')) hole({ x: HOME.x - 0.5, y: HOME.y - 1.5 }, 14, 1)
  }
}
