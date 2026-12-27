import { noise } from '../core/rng'
import { W, at, type Cell } from '../wonders/land'
import { flames } from './blaze'
import { harsh, living, type Valley } from './sim'
import type { Chore } from './snowfolk'
import type { Timber } from './woodfolk'

/** What fighting a fire needs to know about someone, in either age. */
export interface Hand {
  who: number
  x: number
  y: number
  path: Cell[]
  /** How each step of it is made, where that isn't always on foot. */
  how?: string[]
  busy: number
  working: boolean
  hidden: boolean
  ill: boolean
  down: boolean
  leaving?: boolean
  /** What they're doing in the snow. */
  chore?: Chore
  /** What they're doing with wood. */
  timber?: Timber
  /** Seconds since their clothes caught fire. */
  ablaze?: number
  /** They've jumped into the water, and haven't climbed out yet. */
  soaked?: boolean
  /** Their part in putting the fire out. */
  bucket?: { full: boolean; /** Sand, where there's no water near. */ sand?: boolean; doing: 'walk' | 'dip' | 'throw'; to: number }
}
/** How people get about in one age. Whoever fights fires or clears snow needs to know no more than this. */
export interface Ways<T extends Hand> {
  hands: () => T[]
  /** Finds a way there. False if there isn't one. */
  walk: (w: T, to: Cell) => boolean
  move: (w: T, dt: number, pace: number) => void
  /** Leaves whatever they were doing. */
  drop: (w: T) => void
  /** Dry tiles beside water, where a bucket can be filled. */
  banks: () => Cell[]
  /** Water someone on fire can jump into. */
  pools: () => Cell[]
  /** Can somebody stand here? */
  stands: (i: number) => boolean
  /** Is there anything there to burn yet? */
  bears: (i: number) => boolean
  /** Brings someone out of the door of a burning house. */
  out: (id: number, plot: number) => T | null
  loose: (w: T) => boolean
  /** This turns out to be somebody else. */
  rename: (w: T, id: number) => void
  /** Water that freezes over in winter. */
  ice: () => Cell[]
  /** The doorsteps there are. */
  doors: () => Cell[]
  /** How many things are waiting to be built, dug or carried. Far more than there are, if one of them can't wait. */
  waiting: () => number
  /** Should this person be indoors now? */
  rest: (v: Valley, w: T) => boolean
  /** Is there sand underfoot? */
  sandy: boolean
}
/** How fast someone on fire runs, in tiles a second. */
const PANIC = 4.4

/** Everyone who's putting out a fire, and everyone who's on fire. Works the same for both ages. */
export class Brigade<T extends Hand> {
  private seen = new Set<string>()
  private clock = 0
  private looked = -1
  private burning: number[] = []
  private banks: Cell[] = []
  private pools: Cell[] = []
  hot = new Uint8Array(W * 22)
  slow = 1
  /** True once somebody has been seen on fire, until the fire is over. */
  caught = false
  onThrow: (x: number, y: number, tx: number, ty: number, sand: boolean) => void = () => {}
  onSteam: (x: number, y: number) => void = () => {}
  constructor(private ways: Ways<T>) {}

  /** What happened before anybody was looking isn't acted out again. */
  skip(v: Valley) { this.seen.clear(); for (const a of v.blaze?.alight ?? []) if (v.hour > a.hour + 2) this.seen.add(`${a.id}:${a.hour}`) }

  look(v: Valley, dt: number) {
    this.clock += dt
    if (!v.blaze) { if (this.burning.length) { this.burning = []; this.hot.fill(0); this.caught = false } return }
    if (this.clock - this.looked > 0.5) {
      this.looked = this.clock
      this.burning = flames(v).filter((i) => this.ways.bears(i))
      this.hot.fill(0)
      for (const i of this.burning) this.hot[i] = 1
      this.banks = this.ways.banks()
      this.pools = this.ways.pools()
    }
    for (const a of v.blaze.alight) {
      const key = `${a.id}:${a.hour}`
      if (v.hour < a.hour || this.seen.has(key)) continue
      this.seen.add(key)
      // Someone who was out there with it: whoever is closest to the flames turns out to be them.
      if (a.plot < 0) {
        const near = (w: T) => Math.min(99, ...this.burning.map((i) => Math.hypot((i % W) - w.x, Math.floor(i / W) - w.y)))
        const out = this.ways.hands().filter((o) => !o.hidden && this.ways.loose(o) && o.ablaze === undefined && living(v).some((p) => p.id === o.who || o.who === a.id))
        const w = out.length ? out.reduce((p, q) => (near(q) < near(p) ? q : p)) : null
        if (!w) { this.seen.delete(key); continue }
        const was = this.ways.hands().find((o) => o.who === a.id)
        if (was && was !== w) this.ways.rename(was, w.who)
        this.ways.rename(w, a.id)
        this.start(w)
        continue
      }
      // Whoever goes by that name elsewhere turns out to be somebody else: this one was in the house.
      const w = this.ways.hands().find((o) => o.who === a.id)
      if (w) {
        const free = living(v).map((p) => p.id).find((id) => !this.ways.hands().some((o) => o.who === id) && !v.blaze!.alight.some((o) => o.id === id))
        if (free !== undefined && !this.ways.loose(w)) { this.start(w); continue }
        if (free !== undefined) w.who = free; else { this.start(w); continue }
      }
      const out = this.ways.out(a.id, a.plot)
      if (out) this.start(out)
    }
  }
  private start(w: T) { this.ways.drop(w); w.chore = w.timber = undefined; w.hidden = false; w.leaving = false; w.ablaze = 0; w.bucket = undefined; w.busy = 0; this.caught = true }
  private close(cells: Cell[], w: T): Cell | null { return cells.length ? cells.reduce((a, b) => (Math.hypot(b[0] - w.x, b[1] - w.y) < Math.hypot(a[0] - w.x, a[1] - w.y) ? b : a)) : null }

  /** True if the fire is all this person has on their mind. */
  act(v: Valley, w: T, dt: number): boolean {
    if (w.ablaze !== undefined) { this.panic(v, w, dt); return true }
    const useful = v.blaze && this.burning.length && !w.ill && !w.leaving && !w.hidden && !w.chore?.glide && harsh(v) < 0.7 && noise('brave', w.who) < Math.min(0.85, 0.3 + this.burning.length * 0.05)
    if (!useful) {
      if (w.bucket) { w.bucket = undefined; w.path = []; w.busy = 0.3; w.working = false }
      return false
    }
    if (!w.bucket) { this.ways.drop(w); w.bucket = { full: false, doing: 'walk', to: -1 }; w.path = [] }
    const b = w.bucket
    if (w.path.length) { w.working = false; this.ways.move(w, dt, w.path.length > 2 ? 3.2 : 2.6); return true }
    w.busy -= dt
    if (w.busy > 0) return true
    w.working = false
    if (b.doing === 'dip') { b.full = true; b.doing = 'walk' }
    else if (b.doing === 'throw') { b.full = false; b.doing = 'walk'; this.onThrow(w.x, w.y, b.to % W, Math.floor(b.to / W), !!b.sand) }
    if (b.full) {
      // As near as anybody dares, and never into the flames.
      const near = (i: number) => Math.max(Math.abs((i % W) - w.x), Math.abs(Math.floor(i / W) - w.y))
      const hit = this.burning.filter((i) => near(i) <= 2.1)
      if (hit.length) { b.to = hit[Math.floor(noise('aim', this.clock, w.who) * hit.length)]; b.doing = 'throw'; w.working = true; w.busy = 0.7; return true }
      const to = this.burning[Math.floor(noise('which', this.clock, w.who) * this.burning.length)]
      const spots: Cell[] = []
      for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) { const [a, c] = [(to % W) + x, Math.floor(to / W) + y]; if (a >= 0 && a < W && c >= 4 && c < 22 && !this.hot[at(a, c)] && this.ways.stands(at(a, c))) spots.push([a, c]) }
      const spot = this.close(spots, w)
      if (!spot || !this.ways.walk(w, spot)) w.busy = 0.6
      return true
    }
    // Too far from any water, they shovel sand onto it.
    const fire = this.close(this.burning.map((i): Cell => [i % W, Math.floor(i / W)]), w)!
    const wet = this.close(this.banks, { ...w, x: fire[0], y: fire[1] })
    b.sand = this.ways.sandy && (!wet || Math.hypot(wet[0] - fire[0], wet[1] - fire[1]) > 9)
    if (b.sand) {
      const far = Math.max(Math.abs(fire[0] - w.x), Math.abs(fire[1] - w.y))
      if (far > 1.4 && far < 4.6) { b.doing = 'dip'; w.working = true; w.busy = 0.9; return true }
      const near: Cell[] = []
      for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) { const [a, c] = [fire[0] + x, fire[1] + y]; if (Math.max(Math.abs(x), Math.abs(y)) > 1 && a >= 0 && a < W && c >= 4 && c < 22 && !this.hot[at(a, c)] && this.ways.stands(at(a, c))) near.push([a, c]) }
      const spot = near.length ? near[Math.floor(noise('dig', this.clock, w.who) * near.length)] : null
      if (!spot || !this.ways.walk(w, spot)) w.busy = 0.6
      return true
    }
    const spots = [...this.banks].sort((p, q) => Math.hypot(p[0] - w.x, p[1] - w.y) - Math.hypot(q[0] - w.x, q[1] - w.y)).slice(0, 5)
    const bank = spots[w.who % Math.max(1, Math.min(3, spots.length))]
    if (!bank) { w.busy = 1; return true }
    if (Math.hypot(bank[0] - w.x, bank[1] - w.y) < 1.6) { b.doing = 'dip'; w.working = true; w.busy = 0.8; return true }
    if (!this.ways.walk(w, bank)) w.busy = 0.6
    return true
  }

  private panic(v: Valley, w: T, dt: number) {
    w.ablaze! += dt
    const fate = v.blaze?.alight.find((a) => a.id === w.who)
    const long = this.slow > 1 ? 9 : 5
    // In the water at last.
    if (!fate?.dies && this.pools.some((c) => Math.abs(c[0] - w.x) < 0.5 && Math.abs(c[1] - w.y) < 0.5)) { w.soaked = true; this.out(w); return }
    // Some fall, and don't get up again.
    if (fate?.dies) { if (w.ablaze! > long * 0.7) { w.path = []; w.down = true; return } }
    else if (w.ablaze! > long) {
      // Rolling on the ground puts it out as well.
      w.path = []
      w.down = true
      if (w.ablaze! > long + 1.6) this.out(w)
      return
    }
    w.down = false
    if (!w.path.length) {
      const pool = fate?.dies ? null : this.close(this.pools, w)
      if (!pool || Math.hypot(pool[0] - w.x, pool[1] - w.y) > 13 || !this.ways.walk(w, pool)) {
        // No water near: this way and that.
        for (let k = 0; k < 8 && !w.path.length; k++) {
          const [a, b] = [Math.round(w.x + (noise('wild', this.clock, w.who, k) - 0.5) * 9), Math.round(w.y + (noise('wild', w.who, this.clock, k) - 0.5) * 6)]
          if (a >= 0 && a < W && b >= 4 && b < 22 && this.ways.stands(at(a, b))) this.ways.walk(w, [a, b])
        }
      }
    }
    this.ways.move(w, dt, PANIC)
  }
  private out(w: T) { w.ablaze = undefined; w.down = false; w.busy = 1.2; w.path = []; this.onSteam(w.x, w.y) }
}
