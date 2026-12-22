import { TRADES, LIFE, age, alive, levelOf, stage } from '../core/world'
import { behaviors } from '../core/registry'
import { days } from '../core/time'
import type { Cell, Person, World } from '../core/types'
import { ICONS, canvas, css, pic } from './art'
import type { Layout } from './layout'
import { drawFace, faceKey } from './people'

const DOTS = 15

/** The column of portraits. Only faces that changed are redrawn. */
export class FamilyView {
  private rows: { el: HTMLElement; face: CanvasRenderingContext2D; icon: CanvasRenderingContext2D; dots: CanvasRenderingContext2D; key: string }[] = []
  private flame = 0
  private count = 6
  /** Which of the family's frames each portrait shows. */
  private slots: number[] = []
  private layout: Layout | null = null

  constructor(private root: HTMLElement, private onTap: (slot: number) => void) {}

  fit(l: Layout) { this.layout = l; this.count = l.count }
  private people: (number | null)[] = []
  /** The middle of someone's portrait on screen, if they have one. */
  frameOf(id: number): Cell | null {
    const n = this.people.indexOf(id)
    if (n < 0 || !this.layout) return null
    const { family, cell, tall } = this.layout
    return { x: family.x + cell.w * (tall ? n + 0.5 : 0.5), y: family.y + cell.h * (tall ? 0.5 : n + 0.5) }
  }

  update(w: World) {
    const all = w.frames.map((_, i) => i)
    // On a small screen, frames with someone in them come first.
    const used = (i: number) => w.frames[i].person !== null || w.frames[i].until > w.time
    this.slots = (this.count < all.length ? [...all.filter(used), ...all.filter((i) => !used(i))] : all).slice(0, this.count)
    this.people = this.slots.map((i) => w.frames[i].person)
    while (this.rows.length < this.slots.length) this.addRow()
    while (this.rows.length > this.slots.length) this.rows.pop()!.el.remove()
    this.rows.forEach((row, i) => {
      const f = w.frames[this.slots[i]]
      const p = alive(w, f.person)
      const icon = p ? (p.status === 'away' ? 'away' : behaviors.get(p.behavior ?? '')?.icon ?? '') : ''
      const lived = p ? Math.min(DOTS, Math.ceil((age(p, w) / LIFE) * DOTS)) : 0
      const key = [p ? faceKey(p, w) : f.until > w.time ? 'flame' : 'empty', icon, lived].join('|')
      if (key === row.key) return
      row.key = key
      row.face.clearRect(0, 0, 16, 16)
      if (p) row.face.drawImage(drawFace(p, w), 0, 0)
      row.el.classList.toggle('vacant', key.startsWith('empty'))
      row.el.classList.toggle('away', p?.status === 'away')
      row.icon.clearRect(0, 0, 16, 16)
      if (ICONS[icon]) row.icon.drawImage(pic(ICONS[icon]), 0, 0)
      row.dots.clearRect(0, 0, DOTS * 2, 1)
      for (let n = 0; p && n < DOTS; n++) { row.dots.fillStyle = css(n < lived ? 'Y' : 'r'); row.dots.fillRect(n * 2, 0, 1, 1) }
    })
  }
  /** Keeps the memorial flames burning. */
  animate() {
    this.flame ^= 1
    for (const r of this.rows) if (r.key.startsWith('flame')) { r.face.clearRect(0, 0, 16, 16); r.face.drawImage(pic(`A${this.flame},18`), 4, 5, 8, 8) }
  }
  private addRow() {
    const i = this.rows.length
    const el = document.createElement('button')
    el.className = 'person'
    el.setAttribute('aria-label', `Family member ${i + 1}`)
    const make = (cls: string, w: number, h: number) => { const [c, g] = canvas(w, h); c.className = cls; el.append(c); return g }
    this.rows.push({ el, face: make('face', 16, 16), icon: make('icon', 16, 16), dots: make('dots', DOTS * 2 - 1, 1), key: '' })
    el.onclick = () => this.onTap(this.slots[i])
    this.root.append(el)
  }
}

/** A few plain lines about someone, for when their portrait is tapped. */
export function describe(p: Person, w: World): string[] {
  const best = Object.entries(p.skills).sort((a, b) => b[1] - a[1])[0]
  const d = Math.floor(age(p, w) / days(1))
  const love = alive(w, p.spouse) ?? alive(w, p.bond?.who ?? null)
  const children = w.people.filter((o) => o.kin.includes(p.id) && !w.people.some((m) => m.kin.includes(p.id) && o.kin.includes(m.id))).length
  const level = best ? levelOf(best[1]) : 0
  return [
    p.name,
    `${{ baby: 'Baby', child: 'Child', teen: 'Teenager', adult: 'Adult', mature: 'Going gray', elder: 'Elder' }[stage(p, w)]}, ${d} ${d === 1 ? 'day' : 'days'} old`,
    p.traits.map((t) => t[0].toUpperCase() + t.slice(1)).join(' and '),
    level ? `${['', 'Capable', 'Good', 'Master'][level]} ${TRADES[best[0]] ?? best[0]}` : 'Still learning',
    ...(love ? [`${p.spouse === null ? 'Courting' : 'Married to'} ${love.name}`] : []),
    ...(children ? [`${children} ${children === 1 ? 'child' : 'children'} living`] : []),
  ]
}
