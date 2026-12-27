import { H, TOP, W, at, type Cell } from '../wonders/land'
import type { Hand, Ways } from './brigade'
import { potAt } from './crew'
import { DAY, type Valley } from './sim'
import { STUMP, treeAt, type Tree } from './wood'

/** What somebody is doing about wood: cutting a tree down, going back for the rest of it, or feeding the fire. */
export interface Timber { what: 'cut' | 'fetch' | 'pile' | 'log' | 'stoke'; i: number; left: number; there: boolean }

/** Logs in a tree, and the most that are ever stacked. */
export const LOGS = 3
export const STACK = 12
/** How many logs each kind of work takes from the stack. */
const TAKES: Record<string, number> = { house: 3, raise: 3, patch: 1, bridge: 1, boat: 2, stake: 1, light: 1, raft: 1, plank: 0.2, beacon: 1, weave: 0.2, span: 0.5 }
/** Hours between one log on the fire and the next. */
const FED = 7

const here = (w: { x: number; y: number }) => at(Math.max(0, Math.min(W - 1, Math.round(w.x))), Math.max(TOP, Math.min(H - 1, Math.round(w.y))))

/** Everyone who works with wood, in any age: they cut it, carry it to the stack, and fetch it from there for whatever they build. */
export class Woodfolk<T extends Hand> {
  /** Logs in the stack. Each was carried there by somebody. */
  stock = 0
  /** When each tree was seen to come down, and how much of it still lies there. */
  readonly down = new Map<number, { cut: number; at: number; logs: number }>()
  /** When somebody last put wood on the fire. */
  fed = -99
  slow = 1
  private dark = 0
  private clock = 0
  /** The clock when there was first too little for each kind of work. */
  private short = new Map<string, number>()
  private hour = 0
  private trips = new WeakMap<T, { left: number; job: unknown; took: boolean; logs: number }>()
  onDig: (x: number, y: number) => void = () => {}
  constructor(private ways: Ways<T>) {}

  /** What happened before anybody was looking. */
  skip(v: Valley) {
    this.down.clear()
    for (const t of v.wood?.trees ?? []) if (t.cut !== null && treeAt(v, t) < 1) this.down.set(t.i, { cut: t.cut, at: t.cut, logs: 0 })
    this.stock = v.houses.length ? Math.min(STACK, 3 + v.houses.length) : 0
    this.fed = v.hour
    this.hour = v.hour
  }

  // ---- What's there to see -------------------------------------------------------
  /** How much there is of a tree: 1 until somebody has really cut it down, and then whatever has grown back. */
  shows(v: Valley, t: Tree): number {
    if (t.lost) return treeAt(v, t, this.hour)
    const o = this.down.get(t.i)
    return !o ? 1 : Math.min(treeAt(v, t, this.hour), treeAt(v, { i: t.i, cut: o.at }, this.hour))
  }
  /** Is this person still on their way to fetch the wood for what they're about to do? */
  empty(w: Hand) { const o = this.trips.get(w as T); return !!o && !o.took }

  look(v: Valley, dt: number, hour: number, dark: number) {
    this.clock += dt
    this.hour = hour
    this.dark = dark
    for (const w of this.ways.hands()) {
      const o = this.trips.get(w)
      if (!o) continue
      if (o.job !== ((w as { job?: unknown }).job ?? w.chore)) { this.trips.delete(w); continue }
      if (!o.took && w.path.length <= o.left) { o.took = true; this.stock = Math.max(0, this.stock - o.logs) }
      if (!w.path.length) this.trips.delete(w)
    }
    // Grown again, even if the next one to cut it down is on their way already.
    for (const t of v.wood?.trees ?? []) { const o = this.down.get(t.i); if (o && (treeAt(v, t, hour) === 1 || o.cut !== t.cut)) this.down.delete(t.i) }
  }
  /** Is there wood for this, or has it been waited for long enough? Nothing is ever held up for long. */
  ready(v: Valley, what: string): boolean {
    // A leaking roof doesn't wait.
    if (!TAKES[what] || what === 'patch' || this.stock >= TAKES[what] || !v.wood?.pile) { this.short.delete(what); return true }
    const from = this.short.get(what) ?? this.clock
    this.short.set(what, from)
    return this.clock - from > 4 * this.slow + 4
  }

  /**
   * On the way to work that takes wood, they pass by the stack. `go` finds the
   * way there from wherever they are.
   */
  by(v: Valley, w: T, what: string, go: () => boolean): boolean {
    const pile = this.beside(v.wood?.pile ?? null, w)
    if (!TAKES[what] || !pile || this.stock < 1) return go()
    const [x, y] = [w.x, w.y]
    if (!this.ways.walk(w, pile)) return go()
    const [first, how] = [w.path, w.how ?? []];
    [w.x, w.y] = pile
    const found = go();
    [w.x, w.y] = [x, y]
    if (!found) return false
    // If either half is by boat, they go straight there.
    if (w.how && [...how, ...w.how].some((o) => o !== 'foot')) return go()
    if (w.how) w.how = [...how, ...w.how]
    this.trips.set(w, { left: w.path.length, job: null, took: false, logs: TAKES[what] })
    w.path = [...first, ...w.path]
    return true
  }
  /** Whatever they've taken on since is what the wood is for. */
  sets(w: T, job: unknown) { const o = this.trips.get(w); if (o) o.job = job }

  // ---- What there is to do ---------------------------------------------------------
  /** Where to stand to reach something. */
  private beside(c: Cell | null, w: { x: number; y: number }, wide = 2): Cell | null {
    if (!c) return null
    let best: Cell | null = null
    let near = 99
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= wide; a++) {
      const [x, y] = [c[0] + a, c[1] + b]
      if ((b === 0 && a >= 0 && a < wide) || (b !== 0 && (a < 0 || a >= wide)) || x < 0 || x >= W || y < TOP || y >= H || !this.ways.stands(at(x, y))) continue
      // The front of it, if there's nothing in it.
      const d = Math.hypot(x - w.x, y - w.y) + (wide === 1 && b ? 1.4 : 0) - b * 0.3
      if (d < near) { near = d; best = [x, y] }
    }
    return best
  }
  private give(w: T, what: Timber['what'], i: number, left: number, to: Cell | null): boolean {
    if (!to || (Math.hypot(to[0] - w.x, to[1] - w.y) > 0.4 && !this.ways.walk(w, to))) return false
    w.timber = { what, i, left, there: false }
    w.working = false
    w.busy = 0
    return true
  }
  private pace(s: number) { return s * Math.min(this.slow, 160) }
  /** Gives somebody something to do with wood. False if there's nothing, or enough people are at it. */
  take(v: Valley, w: T): boolean {
    const o = v.wood
    if (!o?.pile || w.ill || w.leaving || v.empty !== null || !this.ways.stands(here(w))) return false
    const busy = this.ways.hands().filter((h) => h.timber)
    // Somebody sees to the fire as it gets dark, and again late in the night.
    if (this.dark > 0.3 && this.stock > 1 && this.hour - this.fed > FED && !busy.length) { const [x, y] = o.pile; if (this.give(w, 'log', at(x, y), 0.6, this.beside(o.pile, w))) return true }
    if (this.dark > 0.6 || this.ways.waiting() >= 100) return false
    const out = this.ways.hands().filter((h) => !h.hidden).length
    // Fewer of them while there's a lot else to do, and none at all if there's enough.
    const most = this.ways.waiting() > 5 ? 1 : Math.min(4, Math.ceil(out / (this.stock < 3 ? 3 : 6)))
    if (busy.length >= Math.max(1, most) || this.stock >= STACK) return false
    const claimed = new Set(busy.map((h) => h.timber!.i))
    const far = (i: number) => Math.hypot((i % W) - w.x, Math.floor(i / W) - w.y)
    // What's already down comes before what isn't.
    const left = [...this.down].filter(([i, t]) => t.logs > 0 && !claimed.has(i)).map(([i]) => i).sort((a, b) => far(a) - far(b))
    for (const i of left.slice(0, 2)) if (this.give(w, 'fetch', i, 0.4, this.beside([i % W, Math.floor(i / W)], w, 1))) return true
    const next = o.trees.filter((t) => t.cut !== null && !t.lost && !claimed.has(t.i) && this.down.get(t.i)?.cut !== t.cut && this.hour - t.cut < STUMP * DAY).sort((a, b) => far(a.i) - far(b.i))
    for (const t of next.slice(0, 2)) if (this.give(w, 'cut', t.i, this.pace(1.5), this.beside([t.i % W, Math.floor(t.i / W)], w, 1))) return true
    return false
  }

  /** One moment of it. False once they're free for anything else. */
  act(v: Valley, w: T, dt: number): boolean {
    const c = w.timber!
    const quit = () => { w.timber = undefined; w.working = false; w.path = []; return false }
    const log = this.down.get(c.i)
    if ((c.what !== 'log' && c.what !== 'stoke' && this.ways.rest(v, w)) || this.ways.waiting() >= 100 || !this.ways.stands(here(w))) { if (c.what === 'pile' && log) log.logs++; return quit() }
    if (!c.there) {
      if (w.path.length) { this.ways.move(w, dt, c.what === 'pile' || c.what === 'stoke' ? 1.7 : 2.3); return w.timber === c || quit() }
      c.there = true
      w.working = true
    }
    const was = Math.floor(c.left)
    c.left -= dt
    if (c.what === 'cut' && Math.floor(c.left) !== was && Math.floor(c.left) % 2 === 0) this.onDig(c.i % W, Math.floor(c.i / W) - 0.2)
    if (c.left > 0) return true
    w.working = false
    if (c.what === 'cut') {
      const t = v.wood?.trees.find((o) => o.i === c.i)
      if (!t || t.cut === null) return quit()
      this.down.set(c.i, { cut: t.cut, at: this.hour, logs: LOGS })
      // They wait until it has come to rest, and then take the first log.
      w.timber = { what: 'fetch', i: c.i, left: 2.2, there: true }
      return true
    }
    if (c.what === 'fetch') { if (log && log.logs > 0 && v.wood?.pile && this.give(w, 'pile', c.i, 0.5, this.beside(v.wood.pile, w))) { log.logs--; return true } return quit() }
    if (c.what === 'pile') this.stock = Math.min(STACK, this.stock + 1)
    if (c.what === 'log' && this.stock > 0) {
      const [x, y] = potAt(v)
      if (this.give(w, 'stoke', at(x, y), 0.8, this.beside([x, y], w, 1))) { this.stock--; return true }
    }
    if (c.what === 'stoke') this.fed = this.hour
    return quit()
  }
  /** Is there a log on this person's shoulder? */
  loaded(w: Hand) { return w.timber?.what === 'pile' || w.timber?.what === 'stoke' }
}
