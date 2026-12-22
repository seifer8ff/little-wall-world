import type { Cell, News, Person, World } from '../core/types'
import { DAY } from '../core/time'
import { W, alive } from '../core/world'
import type { Pic } from './art'
import { describe } from './family'
import { drawFace, faceKey } from './people'

/** The map on screen, in the stage's 1280x800 layout. */
const VIEW = { w: 1120, h: 704 }
const TILE = VIEW.w / W
const CLOSER = 2
/** Tiles left of this can't be moved clear of a portrait on the left. */
const WEST = 11
const CARD_FOR = 15_000
const CLOSE_FOR = 45_000

/** Opens portraits when someone is in the news, and moves the map closer to where it happens. */
export class Spotlight {
  /** Everyone's latest face, kept a while so the dead can be shown once more. */
  private faces = new Map<number, { key: string; pic: Pic; name: string; born: number }>()
  private cardUntil = 0
  private closeUntil = 0
  /** What the map is close to, and which way it was last moved for it. */
  private subject: Cell | null = null
  private aim = ''

  constructor(private card: HTMLElement, private map: HTMLElement) {}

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
    if (people.length) this.open(people, w, now, n, n.at && n.importance > 1 ? n.at : null)
    else this.cardUntil = 0
    this.subject = n.at && n.importance > 1 ? n.at : null
    this.closeUntil = this.subject ? now + CLOSE_FOR : 0
  }
  tap(p: Person, w: World, now: number) { this.open([p.id], w, now) }

  /** Puts everything back. Tapping the map does this too. */
  clear() { this.cardUntil = this.closeUntil = 0; this.tick(1) }
  tick(now: number) {
    if (now > this.cardUntil) this.card.classList.remove('open')
    if (now > this.closeUntil) this.subject = null
    // The map makes room while a portrait is open, then drifts back to center.
    const aim = this.subject ? closer(this.subject, now <= this.cardUntil) : ''
    if (aim !== this.aim) this.map.style.transform = this.aim = aim
  }

  private open(ids: number[], w: World, now: number, n?: News, subject: Cell | null = this.subject) {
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
    // Grow out of the person's own frame when they have one.
    const slot = w.frames.findIndex((f) => f.person === ids[0])
    this.card.dataset.count = String(ids.length)
    const height = this.card.offsetHeight
    const top = Math.max(8, Math.min(VIEW.h - height - 8, (slot < 0 ? 1.5 : slot) * 133 - 40))
    this.card.style.top = `${top}px`
    // The map can't slide past its own edge, so far in the west the portrait gives way instead.
    this.card.classList.toggle('right', !!subject && subject.x < WEST)
    this.card.style.transformOrigin = `0 ${(slot < 0 ? 1.5 : slot) * 133 + 60 - top}px`
    this.card.classList.add('open')
    this.cardUntil = now + CARD_FOR
  }
}

/** Where the map moves to bring a tile close, leaving room for an open portrait. */
function closer({ x, y }: Cell, card: boolean): string {
  const keep = (v: number, size: number) => Math.round(Math.max(size - size * CLOSER, Math.min(0, v)))
  const middle = !card ? VIEW.w / 2 : x < WEST ? 280 : 850
  const tx = keep(middle - (x + 0.5) * TILE * CLOSER, VIEW.w)
  const ty = keep(VIEW.h / 2 - (y + 0.5) * TILE * CLOSER, VIEW.h)
  return `translate(${tx}px, ${ty}px) scale(${CLOSER})`
}
