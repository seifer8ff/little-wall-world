import { noise } from '../core/rng'
import { H, TOP, W, at, type Cell } from '../wonders/land'
import { raging } from './blaze'
import type { Hand, Ways } from './brigade'
import { blizzard, isSick, living, stormy, years, type Valley } from './sim'
import { cover, warmth } from './winter'
import type { Woodfolk } from './woodfolk'

/** What somebody is doing about the snow, or because of it. */
export interface Chore {
  what: 'light' | 'shovel' | 'dump' | 'fir' | 'hang' | 'strike' | 'warm' | 'skate' | 'fish'
  /** The tile it's about. */
  i: number
  /** Seconds left of it, once they're there. */
  left: number
  there: boolean
  /** Out on the ice: which way they're going, and the bank they came from. */
  glide?: { to: Cell; vx: number; vy: number; bank: Cell; back: boolean; /** Clear of the bank by now? */ out?: boolean }
}
export interface Kid extends Hand { home: number; doing: 'roll' | 'fight' | 'home'; at: number; foe: number; wait: number; spin: number; coat: number }
export interface Snowman { x: number; y: number; id: number; /** A castle, on dry sand. */ castle?: boolean; /** From nothing to finished. */ grown: number; /** From standing to a puddle. */ gone: number }
export interface Snowball { x: number; y: number; tx: number; ty: number; t: number }

const N = W * H
/** Where the woods and the stacked logs are. */
const stocked = (v: Valley) => [...(v.wood?.trees ?? []).map((t) => t.i), ...(v.wood?.pile ? [at(...v.wood.pile), at(...v.wood.pile) + 1] : [])]
const clampX = (x: number) => Math.max(0, Math.min(W - 1, Math.round(x)))
const clampY = (y: number) => Math.max(TOP, Math.min(H - 1, Math.round(y)))
const spot = (w: { x: number; y: number }) => at(clampX(w.x), clampY(w.y))
/** The most lanterns on the tree, and children out at once. */
export const LANTERNS = 9
const KIDS = 6

/** Everyone out in the snow, in any age: clearing it, keeping the fires, and playing in it. Nothing changes until somebody has done it. */
export class Snowfolk<T extends Hand> {
  /** How clear people have shoveled each tile, from 0 to 1. */
  readonly bare = new Float32Array(N)
  /** Where the snow has been thrown, and how high it is by now. */
  readonly piles = new Map<number, number>()
  /** Bonfires somebody has lit, and the hour each was last fed. */
  readonly fires = new Map<number, number>()
  /** The tree: where it was put up, and how many lanterns are on it. */
  fir: { i: number; hung: number } | null = null
  readonly holes = new Set<number>()
  men: Snowman[] = []
  kids: Kid[] = []
  balls: Snowball[] = []
  /** The hour as it is seen, and how white it is. */
  private hour = 0
  white = 0
  slow = 1
  /** Dry sand to play in, when there's no snow. */
  private beach = false
  dark = 0
  private clock = 0
  private looked = -1
  private plan: number[] = []
  private heaps: number[] = []
  private ice: Uint8Array = new Uint8Array(N)
  private shore: Cell[] = []
  private claimed = new Set<number>()
  /** Skates leave a line. */
  onSkate: (x: number, y: number, u: number, w: number) => void = () => {}
  onDig: (x: number, y: number) => void = () => {}
  constructor(private ways: Ways<T>, private woodfolk: Woodfolk<T>) {}

  /** Nothing left of last winter? */
  get idle() { return this.white < 0.02 && !this.men.length && !this.kids.length && !this.piles.size && !this.fir }

  /** What happened before anybody was looking is found as it would have been left. */
  skip(v: Valley) {
    this.bare.fill(0)
    this.piles.clear()
    this.fires.clear()
    this.holes.clear()
    this.men = []
    this.kids = []
    this.balls = []
    this.fir = null
    this.plan = []
    this.white = cover(v)
    this.hour = v.hour
    if (!v.winter) return
    this.survey(v)
    const part = Math.min(1, (v.hour - v.winter.from) / 16)
    for (const i of this.plan.slice(0, Math.round(this.plan.length * part))) this.bare[i] = 1
    for (const i of this.heaps) this.piles.set(i, part)
    for (const f of v.winter.fires) if (v.hour > f.from) this.fires.set(f.i, v.hour)
    if (v.winter.tree !== null && part > 0.4) this.fir = { i: v.winter.tree, hung: Math.round(LANTERNS * part) }
    for (let k = 0; k < Math.floor(part * this.most(v)); k++) { const i = this.site(v, v.houses[k % Math.max(1, v.houses.length)]?.plot ?? 0); if (i >= 0) this.men.push({ x: i % W, y: Math.floor(i / W), id: k + v.winter.from, grown: 1, gone: 0 }) }
  }
  private most(v: Valley) { return Math.min(5, 1 + Math.floor(v.houses.length / 3)) }

  // ---- What there is to do ---------------------------------------------------
  /** Doorsteps, paths and lanes, and where all of that snow can go. */
  private survey(v: Valley) {
    const want = new Set<number>()
    const add = (x: number, y: number) => { if (x >= 0 && x < W && y >= TOP && y < H && this.ways.stands(at(x, y))) want.add(at(x, y)) }
    for (const [x, y] of this.ways.doors()) { add(x, y); add(x + 1, y) }
    for (const t of v.trails ?? []) for (const c of t.cells) add(...c)
    if (v.sea) for (const h of v.houses) for (const c of v.paths[h.plot]) add(...c)
    this.ice.fill(0)
    for (const c of this.ways.ice()) this.ice[at(...c)] = 1
    this.shore = []
    for (let i = TOP * W; i < N; i++) if (this.ways.stands(i) && this.around(i).some((j) => this.ice[j])) this.shore.push([i % W, Math.floor(i / W)])
    const order = (i: number) => noise(v.winter?.from ?? 0, 'dig', i)
    this.plan = [...want].filter((i) => warmth(v, i % W, Math.floor(i / W)) < 0).sort((a, b) => order(a) - order(b)).slice(0, 120)
    if (this.heaps.length || !this.plan.length) return
    // Somewhere beside the paths that's in nobody's way, well apart from each other.
    const shut = new Set([...want, ...v.farms.flatMap((f) => f.cells.map((c) => at(...c))), ...v.graves.map((c) => at(...c)), v.winter?.tree ?? -1, ...stocked(v)])
    const open: [number, number][] = []
    for (let i = (TOP + 1) * W; i < N; i++) if (!shut.has(i) && this.ways.stands(i) && this.around(i).every((j) => this.ways.stands(j) || this.ice[j]) && warmth(v, i % W, Math.floor(i / W)) < -0.6) open.push([i, this.plan.reduce((m, p) => m + Math.hypot((p % W) - (i % W), Math.floor(p / W) - Math.floor(i / W)), 0) / this.plan.length + noise('heap', v.winter?.from ?? 0, i) * 5])
    for (const [i] of open.sort((a, b) => a[1] - b[1])) if (this.heaps.length < Math.min(3, 1 + Math.floor(v.houses.length / 5)) && this.heaps.every((o) => Math.hypot((o % W) - (i % W), Math.floor(o / W) - Math.floor(i / W)) > 6)) this.heaps.push(i)
  }
  private around(i: number) { const x = i % W; return [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W].filter((j) => j >= TOP * W && j < N) }

  look(v: Valley, dt: number, hour: number, dark: number) {
    this.clock += dt
    this.dark = dark
    const passed = Math.max(0, Math.min(3, hour - this.hour))
    this.hour = hour
    this.white = cover(v, hour)
    this.beach = !!v.sand && this.white < 0.02 && !v.storm
    if (!this.beach && this.white < 0.02 && !v.winter && this.idle) { if (this.heaps.length || this.fires.size) { this.heaps = []; this.fires.clear(); this.bare.fill(0); this.holes.clear() } return }
    // It keeps snowing a little, and in a blizzard a lot.
    const fresh = passed * (0.03 + blizzard(v) * 0.09)
    if (fresh) for (let i = TOP * W; i < N; i++) if (this.bare[i] > 0) this.bare[i] = Math.max(0, this.bare[i] - fresh)
    // Everything people made of it goes a few hours after the rest.
    if (this.white < 0.3) {
      // The wind wears a castle down in a day or two.
      for (const m of this.men) m.gone += m.castle ? (m.grown < 1 ? 0 : passed / (stormy(v) ? 8 : 34)) : passed / 16
      this.men = this.men.filter((m) => m.gone < 1)
      for (const [i, h] of this.piles) if (h - passed / 18 <= 0) this.piles.delete(i); else this.piles.set(i, h - passed / 18)
      if (this.white < 0.6) this.holes.clear()
    }
    for (const i of this.fires.keys()) if (!v.winter?.fires.some((f) => f.i === i)) this.fires.delete(i)
    for (const b of this.balls) b.t += dt * 1.9
    this.balls = this.balls.filter((b) => b.t < 1)
    if (this.clock - this.looked > 0.6) { this.looked = this.clock; if (v.winter) this.survey(v); this.callOut(v) }
    for (const k of [...this.kids]) this.play(v, k, dt)
  }

  // ---- Whoever has nothing better to do ------------------------------------------
  /** Gives somebody something to do. False if there's nothing, or enough people are at it. */
  take(v: Valley, w: T): boolean {
    const busy = this.ways.hands().filter((o) => o.chore)
    if (this.idle || w.ill || !this.ways.stands(spot(w)) || this.dark > 0.75 || blizzard(v) > 0.5) return false
    this.claimed = new Set(busy.filter((o) => o.chore!.what !== 'warm').map((o) => o.chore!.i))
    const give = (what: Chore['what'], i: number, left: number, to: Cell = [i % W, Math.floor(i / W)]) => {
      if (this.claimed.has(i) && what !== 'warm') return false
      const go = () => this.ways.walk(w, to)
      if (Math.hypot(to[0] - w.x, to[1] - w.y) > 0.4 && !(what === 'light' ? this.woodfolk.by(v, w, what, go) : go())) return false
      w.chore = { what, i, left, there: false }
      this.woodfolk.sets(w, w.chore)
      w.working = false
      return true
    }
    const s = Math.min(this.slow, 24)
    const beside = (i: number): Cell | null => this.nearest(this.around(i).filter((j) => this.ways.stands(j) && !this.fires.has(j)).map((j): Cell => [j % W, Math.floor(j / W)]), w)
    // The fires can't wait.
    for (const f of v.winter?.fires ?? []) if (this.hour > f.from - 1 && this.hour - (this.fires.get(f.i) ?? -99) > 7) { const to = beside(f.i); if (to && give('light', f.i, 1.6 * s, to)) return true }
    const luck = noise('chore', this.clock, w.who)
    // Their real work comes first.
    const jobs = this.ways.waiting()
    if (jobs >= 100 || busy.length >= this.ways.hands().filter((o) => !o.hidden).length * (jobs > 2 ? 0.2 : 0.55)) return false
    const tree = v.winter?.tree ?? null
    if (this.fir && tree !== this.fir.i) { const to = beside(this.fir.i); if (to && give('strike', this.fir.i, 1.4 * s, to)) return true }
    if (tree !== null && this.white > 0.6 && luck < 0.7) {
      const to = beside(tree)
      if (to && !this.fir && give('fir', tree, 2.4 * s, to)) return true
      if (to && this.fir && this.fir.hung < LANTERNS && give('hang', tree, 1.3 * s, to)) return true
    }
    // Now and then the ice comes before the shovel.
    const play = noise('play', this.clock, w.who) < 0.4
    if (play && this.outing(v, w, busy, luck, give)) return true
    if (this.white > 0.35 && luck < 0.72) {
      const left = this.plan.filter((i) => this.bare[i] < 0.45 && !this.claimed.has(i))
      const to = this.nearest(left.map((i): Cell => [i % W, Math.floor(i / W)]), w)
      if (to && give('shovel', at(...to), 1.1 * s, to)) return true
    }
    if (!play && this.outing(v, w, busy, luck, give)) return true
    const lit = [...this.fires.keys()]
    if (lit.length && busy.filter((o) => o.chore!.what === 'warm').length < 5 && noise('cold', this.clock, w.who) < 0.3) { const i = lit[Math.floor(luck * lit.length)]; const to = beside(i); if (to && give('warm', i, 7 + luck * 12, to)) return true }
    return false
  }
  /** Off to skate, or to fish through a hole. */
  private outing(v: Valley, w: T, busy: T[], luck: number, give: (what: Chore['what'], i: number, left: number, to?: Cell) => boolean): boolean {
    const out = busy.filter((o) => o.chore!.what === 'skate' || o.chore!.what === 'fish').length
    if (this.white > 0.85 && this.shore.length > 6 && out < (v.sea ? 11 : 7) && this.dark < 0.4 && luck < 0.9) {
      const bank = this.shore[Math.floor(noise('bank', this.clock, w.who) * this.shore.length)]
      const off = this.around(at(...bank)).find((j) => this.ice[j] && this.wide(j))
      const fishes = noise('rod', this.clock, w.who) < 0.4 && busy.filter((o) => o.chore!.what === 'fish').length < 3
      if (off !== undefined && give(fishes ? 'fish' : 'skate', off, fishes ? 34 + luck * 50 : 22 + luck * 30, bank)) return true
    }
    return false
  }
  /** Ice all round, so there's room to skate. */
  private wide(j: number) { return this.around(j).filter((k) => this.ice[k]).length >= 2 }
  private nearest(cells: Cell[], w: { x: number; y: number }) { return cells.length ? cells.reduce((a, b) => (Math.hypot(b[0] - w.x, b[1] - w.y) < Math.hypot(a[0] - w.x, a[1] - w.y) ? b : a)) : null }

  /** One moment of somebody's chore. False once they're free for anything else. */
  act(v: Valley, w: T, dt: number): boolean {
    const c = w.chore!
    // Night and blizzards end it, but nobody out on the ice is left there.
    if ((this.ways.rest(v, w) || w.leaving || (c.what !== 'light' && this.ways.waiting() >= 100)) && !c.glide) { this.quit(w); return false }
    // Lava or water is on its way here, and everything else can wait.
    if (!c.glide && w.x >= 0 && w.x <= W - 1 && w.y <= H - 1 && !this.ways.stands(spot(w))) { this.quit(w); return false }
    if (!c.there) {
      if (w.path.length) { this.ways.move(w, dt, 2.2); if (!w.path.length && !w.chore) return false; return true }
      if (w.chore !== c) return false
      c.there = true
      w.working = c.what !== 'warm' && c.what !== 'skate'
    }
    if (c.glide || c.what === 'skate' || c.what === 'fish') return this.onIce(v, w, c, dt)
    c.left -= dt
    if (c.left > 0) return true
    w.working = false
    if (c.what === 'light') { if (v.winter?.fires.some((f) => f.i === c.i)) this.fires.set(c.i, this.hour) }
    else if (c.what === 'fir') this.fir = { i: c.i, hung: 0 }
    else if (c.what === 'hang') { if (this.fir) this.fir.hung++ }
    else if (c.what === 'strike') this.fir = null
    else if (c.what === 'shovel') {
      this.bare[c.i] = 1
      for (const j of this.around(c.i)) if (this.plan.includes(j)) this.bare[j] = Math.min(1, this.bare[j] + 0.5)
      this.onDig(c.i % W, Math.floor(c.i / W))
      const heap = this.nearest(this.heaps.map((i): Cell => [i % W, Math.floor(i / W)]), w)
      const to = heap && this.nearest(this.around(at(...heap)).filter((j) => this.ways.stands(j)).map((j): Cell => [j % W, Math.floor(j / W)]), w)
      if (heap && to && this.ways.walk(w, to)) { w.chore = { what: 'dump', i: at(...heap), left: 0.7 * Math.min(this.slow, 6), there: false }; return true }
    } else if (c.what === 'dump') this.piles.set(c.i, Math.min(1, (this.piles.get(c.i) ?? 0) + 0.03))
    w.chore = undefined
    return false
  }
  /** Someone was still out there when it froze. They leave the boat and walk in over the ice. */
  ashore(w: T) {
    const bank = this.nearest(this.shore, w)
    if (bank) w.chore = { what: 'warm', i: at(...bank), left: 0, there: true, glide: { to: bank, vx: 0, vy: 0, bank, back: true } }
    return !!bank
  }
  private quit(w: T) { w.chore = undefined; w.working = false; w.path = [] }

  // ---- On the ice ---------------------------------------------------------------
  private onIce(v: Valley, w: T, c: Chore, dt: number): boolean {
    const off = this.white < 0.7 || this.ways.rest(v, w)
    c.glide ??= { to: [c.i % W, Math.floor(c.i / W)], vx: 0, vy: 0, bank: [w.x, w.y], back: false }
    const g = c.glide
    c.left -= dt
    if (c.what === 'fish') {
      const at0 = Math.hypot(g.to[0] - w.x, g.to[1] - w.y)
      if (c.left <= 0 || off) g.back = true
      if (!g.back && at0 < 0.1) { w.working = true; this.cut(c.i); return true }
      w.working = false
    } else if (c.left <= 0 || off) g.back = true
    const to = g.back ? g.bank : g.to
    const [dx, dy] = [to[0] - w.x, to[1] - w.y]
    const far = Math.hypot(dx, dy)
    if (g.back && far < 0.25) { [w.x, w.y] = g.bank; this.quit(w); return false }
    if (c.what === 'skate' && !g.back && far < (g.out ? 0.7 : 0.15)) { g.out = true; g.to = this.next(w, g, [c.i % W, Math.floor(c.i / W)]); return true }
    // Skaters lean into it, and come round in curves.
    const fast = c.what === 'skate' ? 2.6 : 1.3
    const turn = Math.min(1, dt * (c.what === 'fish' || g.back ? 9 : 2.1))
    g.vx += ((dx / (far || 1)) * fast - g.vx) * turn
    g.vy += ((dy / (far || 1)) * fast - g.vy) * turn
    const [nx, ny] = [w.x + g.vx * dt, w.y + g.vy * dt]
    const next = at(clampX(nx), clampY(ny))
    if (this.ice[next] || !g.out || g.back) {
      if (c.what === 'skate') this.onSkate(w.x, w.y, nx, ny);
      [w.x, w.y] = [nx, ny]
    } else { g.vx = g.vy = 0; g.to = this.next(w, g, [c.i % W, Math.floor(c.i / W)]) }
    return true
  }
  /** A hole in the ice. Old ones freeze over. */
  private cut(i: number) {
    if (this.holes.has(i)) return
    this.holes.add(i)
    const inUse = new Set(this.ways.hands().map((o) => o.chore?.i))
    for (const j of this.holes) if (this.holes.size > 4 && !inUse.has(j)) this.holes.delete(j)
  }
  /** Somewhere else on the ice with nothing in between. */
  private next(w: T, g: { vx: number; vy: number }, home: Cell): Cell {
    for (let k = 0; k < 12; k++) {
      const a = Math.atan2(g.vy, g.vx) + (noise('turn', w.who, this.clock, k) - 0.5) * (2 + k * 0.5)
      const far = 1.5 + noise('far', w.who, this.clock, k) * 4
      const [x, y] = [w.x + Math.cos(a) * far, w.y + Math.sin(a) * far * 0.7]
      let clear = x > 0 && x < W - 1 && y > TOP && y < H - 1
      for (let t = 0.2; t <= 1 && clear; t += 0.2) clear = this.ice[at(clampX(w.x + (x - w.x) * t), clampY(w.y + (y - w.y) * t))] === 1
      if (clear) return [x, y]
    }
    return home
  }

  // ---- Children --------------------------------------------------------------------
  /** Children come out of their own doors when there's snow and it's light. */
  private callOut(v: Valley) {
    const out = (this.white > 0.4 || this.beach) && this.dark < 0.45 && blizzard(v) < 0.5 && !raging(v) && v.empty === null
    if (!out) { for (const k of this.kids) if (k.doing !== 'home') { k.doing = 'home'; k.path = [] } return }
    // Whoever has grown up in the meantime goes in, and comes out to work.
    for (const k of this.kids) if (k.doing !== 'home' && !living(v).some((p) => p.id === k.who && years(v, p) === 'child')) { k.doing = 'home'; k.path = [] }
    if (this.kids.length >= (this.beach ? 3 : KIDS)) return
    const p = living(v).find((o) => years(v, o) === 'child' && !isSick(v, o) && !this.kids.some((k) => k.who === o.id) && !this.ways.hands().some((w) => w.who === o.id))
    if (!p) return
    const plot = v.plots[p.home]
    const door = plot && this.nearest(this.ways.doors(), { x: plot.x, y: plot.y + 2 })
    if (!door || Math.hypot(door[0] - plot.x, door[1] - plot.y - 2) > 1.6) return
    this.kids.push({ who: p.id, x: door[0], y: door[1], path: [], busy: 0, working: false, hidden: false, ill: false, down: false, home: p.home, doing: 'fight', at: -1, foe: -1, wait: 0.5, spin: 0, coat: p.id % 6 })
  }
  /** A place for a snowman, near this house. */
  private site(v: Valley, plot: number): number {
    const p = v.plots[plot]
    if (!p) return -1
    const shut = new Set([...this.plan, ...v.farms.flatMap((f) => f.cells.map((c) => at(...c))), ...v.graves.map((c) => at(...c)), ...this.heaps, v.winter?.tree ?? -1, ...stocked(v), ...v.houses.flatMap((h) => v.plots[h.plot].yard.map((o) => at(o.x, o.y)))])
    let best = -1
    let top = Infinity
    for (let y = Math.max(TOP, p.y - 3); y < Math.min(H, p.y + 6); y++) for (let x = Math.max(1, p.x - 4); x < Math.min(W - 1, p.x + 6); x++) {
      const i = at(x, y)
      if (shut.has(i) || !this.ways.stands(i) || warmth(v, x, y) > -0.8 || this.men.some((m) => Math.hypot(m.x - x, m.y - y) < 3)) continue
      const score = Math.hypot(x - p.x - 0.5, y - p.y - 2.5) + noise('man', v.winter?.from ?? 0, i) * 2.5
      if (score < top) { top = score; best = i }
    }
    return best
  }
  private play(v: Valley, k: Kid, dt: number) {
    if (!living(v).some((p) => p.id === k.who)) { this.kids = this.kids.filter((o) => o !== k); return }
    const kid = k as unknown as T
    if (k.path.length) { this.ways.move(kid, dt, k.doing === 'home' ? 2.8 : 2.1); return }
    k.wait -= dt
    if (k.doing === 'home') {
      const plot = v.plots[k.home]
      const door = this.nearest(this.ways.doors(), { x: plot.x, y: plot.y + 2 })
      if (!door || Math.hypot(door[0] - k.x, door[1] - k.y) < 0.6 || !this.ways.walk(kid, door)) this.kids = this.kids.filter((o) => o !== k)
      return
    }
    const man = this.men.find((m) => m.grown < 1 && at(m.x, m.y) === k.at)
    if (k.doing === 'roll' && man) {
      // Round and round it goes, and gets bigger.
      k.spin += dt * 1.5
      const r = 0.95
      const [tx, ty] = [man.x + Math.cos(k.spin) * r, man.y + 0.1 + Math.sin(k.spin) * r * 0.55]
      const q = Math.min(1, dt * 4)
      k.x += (tx - k.x) * q
      k.y += (ty - k.y) * q
      man.grown = Math.min(1, man.grown + dt / (9 * Math.min(this.slow, 30)))
      if (man.grown >= 1) { k.doing = 'fight'; k.x = Math.round(k.x); k.y = Math.round(k.y); k.wait = 1 }
      return
    }
    if (k.wait > 0) return
    if ((this.white > 0.6 || this.beach) && this.men.length < this.most(v) && noise('build', k.who, this.clock) < 0.5) {
      const i = this.site(v, k.home)
      if (i >= 0 && this.ways.walk(kid, [i % W, Math.floor(i / W)])) { k.doing = 'roll'; k.at = i; k.spin = 0; this.men.push({ x: i % W, y: Math.floor(i / W), id: k.who + (v.winter?.from ?? 0), grown: 0.02, gone: 0, ...(this.beach ? { castle: true } : {}) }); return }
    }
    // Snowballs, at whoever is near enough, or else off to find somebody.
    k.doing = 'fight'
    const near = [...this.kids.filter((o) => o !== k && o.doing === 'fight'), ...this.ways.hands().filter((o) => !o.hidden && !o.ill)].filter((o) => Math.hypot(o.x - k.x, o.y - k.y) < 4.2 && Math.hypot(o.x - k.x, o.y - k.y) > 1)
    if (near.length && !this.beach && noise('throw', k.who, this.clock) < 0.75) {
      const o = near[Math.floor(noise('aim', k.who, this.clock) * near.length)]
      this.balls.push({ x: k.x, y: k.y, tx: o.x, ty: o.y, t: 0 })
      k.working = true
      k.wait = 0.8 + noise('rest', k.who, this.clock) * 2
      return
    }
    k.working = false
    const mate = this.kids.find((o) => o !== k && o.doing === 'fight')
    const [cx, cy] = mate ? [mate.x, mate.y] : [k.x, k.y]
    const to: Cell = [clampX(cx + (noise('kx', k.who, this.clock) - 0.5) * 6), clampY(cy + (noise('ky', k.who, this.clock) - 0.5) * 5)]
    if (!this.ways.stands(at(...to)) || this.men.some((m) => at(m.x, m.y) === at(...to)) || !this.ways.walk(kid, to)) k.wait = 0.4
    else k.wait = 0.6
  }
  /** Is this tile on the way of nothing but snow? */
  frozen(w: { x: number; y: number }) { return this.white > 0.7 && this.ice[spot(w)] === 1 }
}
