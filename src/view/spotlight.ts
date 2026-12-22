import type { Cell, News, Person, World } from '../core/types'
import { DAY } from '../core/time'
import { alive } from '../core/world'
import type { Pic } from './art'
import { describe } from './family'
import { ART, type Layout } from './layout'
import { drawFace, faceKey } from './people'

/** Where the view rests when the screen can't show the whole valley: home, with the mountains above. */
const HOME: Cell = { x: 19.5, y: 10 }
const CARD_FOR = 15_000
const CLOSE_FOR = 45_000

/** Opens portraits when someone is in the news, and moves the map closer to where it happens. */
export class Spotlight {
  /** Everyone's latest face, kept a while so the dead can be shown once more. */
  private faces = new Map<number, { key: string; pic: Pic; name: string; born: number }>()
  private cardUntil = 0
  private closeUntil = 0
  private subject: Cell | null = null
  /** Where someone has dragged the map to. */
  private looking: Cell | null = null
  private lookUntil = 0
  private aim = ''
  private layout!: Layout
  /** The open card's size, and whether it had to take the far side (right, or bottom). */
  private size = { w: 0, h: 0 }
  private far = false

  /** `frameOf` finds the middle of someone's portrait on screen. */
  constructor(private card: HTMLElement, private map: HTMLElement, private frameOf: (id: number) => Cell | null) {}

  /** Call when the screen changes shape. */
  fit(l: Layout) {
    this.layout = l
    this.map.style.width = `${ART.w * l.zoom}px`
    this.map.style.height = `${ART.h * l.zoom}px`
    this.cardUntil = 0
    this.looking = null
    this.aim = ''
    this.map.style.transition = 'none'
    this.tick(performance.now())
    void this.map.offsetWidth
    this.map.style.transition = ''
  }

  remember(w: World) {
    for (const p of w.people) {
      const key = faceKey(p, w)
      const old = this.faces.get(p.id)
      if (old?.key === key) continue
      this.faces.delete(p.id)
      this.faces.set(p.id, { key, pic: drawFace(p, w), name: p.name, born: p.born })
    }
    for (const id of this.faces.keys()) if (this.faces.size > 40) this.faces.delete(id)
  }

  news(n: News, w: World, now: number) {
    const people = (n.who ?? []).filter((id) => this.faces.has(id)).slice(0, 3)
    this.subject = n.at && n.importance > 1 ? n.at : null
    this.closeUntil = this.subject ? now + CLOSE_FOR : 0
    if (this.subject) this.looking = null
    if (people.length) this.open(people, w, now, n)
    else this.cardUntil = 0
  }
  tap(p: Person, w: World, now: number) { this.open([p.id], w, now) }

  /** Puts everything back. Tapping the map does this too. */
  clear() { this.cardUntil = this.closeUntil = this.lookUntil = 0; this.tick(1) }
  tick(now: number) {
    if (now > this.cardUntil) this.card.classList.remove('open')
    if (now > this.closeUntil) this.subject = null
    if (now > this.lookUntil) this.looking = null
    // The map makes room while a portrait is open, then drifts back to center.
    const v = this.subject ? this.closer(this.subject, now <= this.cardUntil) : this.view(this.looking ?? HOME, 1, this.middle())
    const aim = `translate(${v.x}px, ${v.y}px) scale(${v.scale})`
    if (aim !== this.aim) this.map.style.transform = this.aim = aim
  }

  /** Follows a finger, when part of the valley is off the screen. */
  drag(dx: number, dy: number, now: number) {
    if (this.subject) return
    const { map, zoom } = this.layout
    const tile = 16 * zoom
    const v = this.view(this.looking ?? HOME, 1, this.middle())
    this.looking = { x: (map.w / 2 - v.x - dx) / tile - 0.5, y: (map.h / 2 - v.y - dy) / tile - 0.5 }
    this.lookUntil = now + CLOSE_FOR
    this.tick(now)
  }

  private middle() { return { x: this.layout.map.w / 2, y: this.layout.map.h / 2 } }
  /** Puts a tile at a point on the map's window, as nearly as the valley's edges allow. */
  private view(c: Cell, scale: number, to: Cell) {
    const { map, zoom } = this.layout
    const tile = 16 * zoom * scale
    const keep = (v: number, window: number, size: number) => Math.round(size <= window ? (window - size) / 2 : Math.max(window - size, Math.min(0, v)))
    return {
      x: keep(to.x - (c.x + 0.5) * tile, map.w, ART.w * zoom * scale),
      y: keep(to.y - (c.y + 0.5) * tile, map.h, ART.h * zoom * scale),
      scale,
    }
  }
  /** Moves in on a tile, into the part of the map that an open portrait leaves clear. */
  private closer(c: Cell, card: boolean, far = this.far) {
    const { map, zoom, tall } = this.layout
    // About eighteen tiles across, but always a real step closer.
    const scale = Math.max(1.4, Math.min(2, map.w / (17.5 * 16 * zoom)))
    const to = this.middle()
    if (card) {
      if (tall) to.y += ((far ? -1 : 1) * this.size.h) / 2
      else to.x += ((far ? -1 : 1) * this.size.w) / 2
    }
    return this.view(c, scale, to)
  }
  /** The map can't slide past its own edge, so sometimes the portrait has to take the other side. */
  private hidden(c: Cell): boolean {
    const v = this.closer(c, true, false)
    const tile = 16 * this.layout.zoom * v.scale
    return this.layout.tall ? v.y + (c.y - 0.5) * tile < this.size.h : v.x + (c.x - 0.5) * tile < this.size.w
  }

  private open(ids: number[], w: World, now: number, n?: News) {
    this.card.replaceChildren(...ids.map((id) => {
      const f = this.faces.get(id)!
      const p = alive(w, id)
      const box = document.createElement('div')
      box.className = 'who'
      const pic = document.createElement('canvas')
      pic.width = pic.height = 16
      pic.getContext('2d')!.drawImage(f.pic, 0, 0)
      const text = document.createElement('div')
      const [name, ...lines] = p ? describe(p, w) : [f.name, `Lived ${Math.max(1, Math.round(((n?.t ?? w.time) - f.born) / DAY))} days`]
      const strong = document.createElement('strong')
      strong.textContent = name
      text.append(strong)
      // With company, only the most telling lines fit.
      for (const l of ids.length > 1 ? lines.slice(0, 2) : lines) text.append(Object.assign(document.createElement('div'), { textContent: l }))
      box.append(pic, text)
      return box
    }))
    const { map, tall, unit, cell } = this.layout
    const s = this.card.style
    this.card.dataset.count = String(ids.length)
    // Shrink to fit, leaving part of the map to see.
    const margin = Math.round(16 * unit)
    s.setProperty('--u', String(unit))
    const fit = Math.min(1, (map.h * (tall ? 0.62 : 1) - margin) / this.card.offsetHeight, (map.w * (tall ? 1 : 0.62) - margin) / this.card.offsetWidth)
    if (fit < 1) s.setProperty('--u', String(unit * fit))
    const width = this.card.offsetWidth
    const height = this.card.offsetHeight
    this.size = { w: width + margin, h: height + margin }
    this.far = !!this.subject && this.hidden(this.subject)
    // Grow out of the person's own frame when they have one.
    const from = this.frameOf(ids[0]) ?? { x: cell.w / 2, y: cell.h * 1.5 }
    const keep = (v: number, start: number, room: number, own: number) => Math.round(Math.max(start + margin / 2, Math.min(start + room - own - margin / 2, v)))
    const left = tall ? keep(from.x - width / 2, map.x, map.w, width) : this.far ? map.x + map.w - width - margin : map.x + margin
    const top = tall ? (this.far ? map.y + map.h - height - margin / 2 : map.y + margin / 2) : keep(from.y - height / 2, map.y, map.h, height)
    s.left = `${left}px`
    s.top = `${top}px`
    s.transformOrigin = `${from.x - left}px ${from.y - top}px`
    this.card.classList.add('open')
    this.cardUntil = now + CARD_FOR
  }
}
