import { hash, noise } from '../core/rng'
import { W } from '../wonders/land'
import { pic, type Pic } from '../view/art'
import type { Hand } from './brigade'
import type { Queue } from './land-view'
import type { Valley } from './sim'
import type { View } from './view'
import type { Tree } from './wood'

/** How a tree looks when it's standing: its picture, where its foot is in pixels, and how big it is. */
interface Look { pic: Pic; x: number; y: number; z: number }
/** Seconds it takes to come down, and then to be cut into logs. */
const FALL = 1.1
const REST = 2.2
/** Mushrooms as tall as houses, in the age that has no trees. */
const STALKS = ['@W1q2Q354', '@W2q3Q456', '@W1q1Q253']
const LOG = 'T8,28'
const PALE = 'T8,28@rbRBOi'

/** Trees being cut down, what they leave behind, what grows back, and the logs people carry about. Alike in every age. */
export class WoodView {
  private looks = new Map<number, Look>()
  private trees = new Map<number, Tree>()
  private known: unknown = null
  /** Seconds since each tree was seen to start falling. */
  private falls = new Map<number, number>()
  private first = true
  constructor(private view: View) {}

  begin() {
    this.looks.clear()
    this.falls.clear()
    this.known = null
    this.first = true
  }
  private folk(v: Valley) { return this.view.hands(v).woodfolk }
  private listed(v: Valley) {
    if (!v.wood || this.known !== v.wood.trees) { this.known = v.wood?.trees ?? null; this.trees = new Map((v.wood?.trees ?? []).map((t) => [t.i, t])) }
    return this.trees
  }
  /** How much there is to see of whatever grows here: 1 for a whole tree, or for anything nobody cuts. */
  standing(v: Valley, i: number): number { const t = this.listed(v).get(i); return t ? this.folk(v).shows(v, t) : 1 }
  /** Whoever draws a tree says how it looks, so that this one falls, and its shoots come up, the same way. */
  look(i: number, p: Pic, x: number, y: number, z: number) { this.looks.set(i, { pic: p, x, y, z }) }
  /** The same for whoever draws them one by one. True if it's no tree at all just now, so that it's drawn here instead. */
  takes(v: Valley, i: number, p: Pic, x: number, y: number, z: number): boolean {
    if (!this.listed(v).has(i)) return false
    this.look(i, p, Math.round(x), Math.round(y), z)
    return this.standing(v, i) < 1
  }
  /** Something else is here now. */
  hide(i: number) { this.looks.delete(i) }

  feed(v: Valley, queue: Queue, t: number, dt: number) {
    const { view } = this
    const g = view.g
    const folk = this.folk(v)
    const struck = new Set<number>()
    for (const w of view.hands(v).workers) if (w.timber?.what === 'cut' && w.timber.there) struck.add(w.timber.i)
    for (const [i, tree] of this.listed(v)) {
      const size = folk.shows(v, tree)
      const [tx, ty] = [i % W, Math.floor(i / W)]
      if (v.magma && !this.looks.has(i)) this.look(i, pic(`=glowcap${STALKS[hash('hue', i) % 3]}`), tx * 16 + 8, ty * 16 + 15, 26 + (hash('tall', i) % 4) * 3)
      const o = this.looks.get(i)
      if (!o) continue
      const lies = folk.down.get(i)
      if (lies && !this.falls.has(i)) this.falls.set(i, this.first ? 99 : 0)
      else if (!lies) this.falls.delete(i)
      if (size === 1) {
        if (!v.magma) continue
        const [X, Y] = [Math.round(o.x - o.z / 2), Math.round(o.y - o.z * 0.9)]
        const shake = struck.has(i) && Math.floor(t * 4) % 2 ? 1 : 0
        queue.push({ y: o.y, draw: () => { g.fillStyle = 'rgba(12,8,26,.34)'; g.fillRect(Math.round(o.x - o.z * 0.2), o.y - 2, Math.round(o.z * 0.4), 3); g.drawImage(o.pic, X + shake, Y, o.z, o.z) } })
        continue
      }
      const fell = lies ? this.falls.get(i)! : 99
      if (lies && fell < 99) this.falls.set(i, Math.min(99, fell + dt))
      const [x, y] = [Math.round(o.x), Math.round(o.y)]
      const way = noise('lean', i) < 0.5 ? -1 : 1
      if (fell < REST) {
        // Slowly at first, and then all at once.
        const q = Math.min(1, fell / FALL)
        if (q === 1 && fell - dt < FALL) for (let k = 0; k < 4; k++) view.puff(x + way * (6 + k * 4), y - 2, 0.1, k + i)
        queue.push({ y: y + 1, draw: () => { g.save(); g.translate(x + way * 2, y - 1); g.rotate(way * (Math.PI / 2) * q * q * q); g.drawImage(o.pic, Math.round(-o.z / 2 - way * 2), -o.z + 1, o.z, o.z); g.restore() } })
      }
      if (!tree.lost && size < 0.5) queue.push({ y: y - 1, draw: () => this.stump(x, y, v) })
      const logs = fell < REST ? 0 : lies?.logs ?? 0
      for (let k = 0; k < logs; k++) queue.push({ y: y + 1 + (k & 1), draw: () => g.drawImage(pic(this.log(v)), x + way * (4 + k * 6) - 6, y - 9 + (k & 1) * 2, 12, 12) })
      if (size > 0) {
        // A shoot first, and then a tree of its own kind, a little bigger every day.
        const z = Math.max(8, Math.round((o.z * (0.25 + size * 0.7)) / 2) * 2)
        const p = size < 0.35 && !v.magma ? pic('=seedling') : o.pic
        const d = p === o.pic ? z : 12
        queue.push({ y: y + 0.5, draw: () => g.drawImage(p, Math.round(x - d / 2), y - d + 1, d, d) })
      }
    }
    this.first = false
    this.pile(v, queue)
  }
  private log(v: Valley) { return v.magma ? PALE : LOG }
  private stump(x: number, y: number, v: Valley) {
    const g = this.view.g
    const [dark, bark, cut] = v.magma ? ['rgb(60,46,100)', 'rgb(146,114,202)', 'rgb(238,226,252)'] : ['rgb(44,26,34)', 'rgb(112,62,50)', 'rgb(216,160,104)']
    g.fillStyle = dark; g.fillRect(x - 5, y - 2, 10, 3)
    g.fillStyle = bark; g.fillRect(x - 4, y - 5, 8, 5)
    g.fillStyle = cut; g.fillRect(x - 4, y - 6, 8, 2)
    g.fillStyle = bark; g.fillRect(x - 1, y - 6, 2, 1)
  }
  /** The stack, a log at a time. */
  private pile(v: Valley, queue: Queue) {
    const at0 = v.wood?.pile
    const n = this.folk(v).stock
    if (!at0 || !n) return
    const g = this.view.g
    const [X, Y] = [at0[0] * 16, at0[1] * 16]
    queue.push({ y: Y + 14, draw: () => {
      g.fillStyle = 'rgba(12,8,26,.3)'
      g.fillRect(X + 1, Y + 13, Math.min(30, 12 + n * 5), 3)
      // Five along the ground, then four, then three.
      for (let k = 0, row = 0, col = 0; k < n; k++) { g.drawImage(pic(this.log(v)), X + col * 5 + row * 2, Y + 3 - row * 5, 12, 12); if (++col > 4 - row) { col = 0; row++ } }
    } })
  }
  /** An axe, or the log on somebody's shoulder. */
  person(v: Valley, w: Hand, x: number, y: number, queue: Queue, t: number) {
    const c = w.timber
    if (!c || w.hidden) return
    const g = this.view.g
    const [X, Y] = [Math.round(x), Math.round(y)]
    queue.push({ y: y + 16.4, draw: () => {
      if (this.folk(v).loaded(w)) { g.drawImage(pic(this.log(v)), X + 2, Y - 7, 12, 12); return }
      if (c.what !== 'cut') return
      // Short in the handle, and swung at whichever side the tree is.
      const side = (c.i % W) * 16 >= x ? 1 : -1
      const up = !c.there || Math.floor(t * 2.4 + w.who) % 2 === 0
      const put = (col: string, a: number, b: number, p: number, q: number) => { g.fillStyle = col; g.fillRect(side > 0 ? X + 8 + a : X + 8 - a - p, Y + b, p, q) }
      if (up) { put('rgb(150,96,60)', 5, 1, 1, 7); put('rgb(98,104,140)', 6, 1, 1, 3); put('rgb(214,220,240)', 7, 0, 2, 5) } else { put('rgb(150,96,60)', 4, 10, 6, 1); put('rgb(98,104,140)', 8, 11, 3, 1); put('rgb(214,220,240)', 7, 12, 5, 2) }
    } })
  }
}
