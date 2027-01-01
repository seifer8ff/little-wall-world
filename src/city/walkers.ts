import { noise } from './rng'
import { H, TOP, W, at, type Cell, N, SIDES } from './land'
import type { Ways } from './brigade'
import { PACE, Folk, clampX, cellsWhere, farFrom, under, type Body, type Errand } from './folk'
import { OPEN as GROUND, PATH, way } from './steps'
import { door } from './layout'
import { Footing } from './trails'
import { harsh, hunger, type Valley } from './sim'

/**
 * People who get about on foot: what the ages after the water have in common.
 * Nothing is shown until one of them has gone and done it. Each age says what
 * there is to do, where the ground can be walked on, and what they like doing.
 */
export interface Walker extends Body {
  job: Task | null
  load?: 'pail' | 'in' | 'home' | 'stone' | 'sand' | 'glass' | 'lantern'
  /** Which color of lantern. */
  tint?: number
}
export type What = 'reap' | 'mason' | 'house' | 'patch' | 'path' | 'road' | 'field' | 'grave' | 'dike' | 'fill' | 'sweep' | 'clear' | 'strip' | 'dig' | 'bridge' | 'raise'
  | 'tend' | 'gather' | 'store' | 'fetch' | 'eat' | 'pick' | 'queue' | 'sit' | 'stroll' | 'warm' | 'cut' | 'melt' | 'stack' | 'lantern' | 'open' | 'brick' | 'pane' | 'join' | 'kiln' | 'mend' | 'raft' | 'scrub' | 'plant' | 'draw' | 'water' | 'rest' | 'lost'
  | 'pave' | 'fence' | 'pry' | 'statue' | 'watering' | 'stake' | 'retake' | 'fell' | 'chop' | 'hack' | 'rid' | 'hunt' | 'raid' | 'stunned' | 'cheer'
  | 'stoke' | 'visit' | 'pack' | 'roof' | 'dust' | 'angle' | 'bail' | 'douse'
export interface Task extends Errand { what: What; cap?: number; /** Up a ladder, in pixels on the map. */ perch?: [number, number] }

/** How much sooner some work is taken on, in tiles it's worth walking for it. */
const FIRST: Partial<Record<What, number>> = { house: 5, raise: 5, path: 3, open: 5, strip: 3, bridge: 3, kiln: 5 }
/** Work that makes the dirt fly. */
const DUSTY: What[] = ['dig', 'strip', 'clear', 'fill', 'dike', 'grave', 'field', 'open', 'join', 'plant', 'pave', 'pry', 'fence', 'stake', 'hack', 'retake', 'chop', 'rid']

export abstract class Walkers extends Folk<Walker> {
  protected ground(): Pick<Ways<Walker>, 'banks' | 'pools' | 'stands' | 'bears' | 'ice'> & Partial<Ways<Walker>> {
    return {
      banks: () => cellsWhere((i, x, y) => this.foot[i] === 1 && SIDES.some(([a, b]) => this.pool[at(clampX(x + a), Math.min(H - 1, y + b))])),
      pools: () => [],
      bears: (i) => !this.hot[i],
      stands: (i) => this.foot[i] === 1,
      ice: () => cellsWhere((i) => this.freezes && this.pool[i] === 1),
      waiting: () => this.jobs.reduce((n, j) => n + (this.done.has(j.key) ? 0 : this.urgent(j.what) ? 100 : this.taken.has(j.key) ? 0 : 1), 0),
    }
  }
  /** Where there's a path underfoot. */
  private footing = new Footing()
  /** Does the water here freeze over? */
  protected freezes = false
  /** Tiles that can be walked on, tiles that burn, and tiles of water. */
  foot = new Uint8Array(N)
  hot = new Uint8Array(N)
  pool = new Uint8Array(N)
  /** True once somebody has set out for good. */
  leaving = false

  // ---- What each age decides for itself -------------------------------------
  /** Looks up the plan for this valley. */
  protected abstract begin(v: Valley): void
  /** Marks where anyone can walk, what burns, and where there's water. */
  protected abstract survey(v: Valley): void
  /** What there is to do now, or with `past`, everything that should have been done already. */
  protected abstract wanted(v: Valley, past?: boolean): Task[]
  /** What somebody with nothing to carry and nothing to eat does next. */
  protected abstract choose(v: Valley, w: Walker, luck: number): void
  /** The fire they share, and the corner of the store. */
  protected abstract hearth(v: Valley): { pot: Cell; store: { x: number; y: number } }
  /** Wild food that can be picked now, the best first, and where to stand for each. */
  abstract up(v: Valley): number[]
  protected abstract plant(k: number): Cell
  /** Doorsteps besides those of the village, and where to shelter when there isn't one. */
  protected shelter(_v: Valley): Cell[] { return [] }
  /** Those who have left for good, and when. */
  protected abstract left(v: Valley): { id: number; hour: number }[]
  /** How many are out at once. */
  protected most(v: Valley): number { return v.phase === 'gold' ? 34 : v.phase === 'after' ? 24 : 22 }
  /** Is there a reason to stay up tonight? */
  protected festive(_v: Valley, _id: number) { return false }
  /** Has the ground changed by itself since the last look? */
  protected shifted(_v: Valley) { return false }
  /** After everything done long ago has been counted. */
  protected settle(_v: Valley) {}
  /** Is there a wall between these two tiles? */
  protected bars(_i: number, _j: number) { return false }
  /** How much harder a step onto this tile is, for whoever is choosing a way. */
  protected toll(_i: number) { return 0 }
  /** Is this person too weak to keep up, whatever they've eaten? */
  protected faint(_w: Walker) { return false }
  /** How much sooner this work is taken on, in tiles it's worth walking for it. */
  protected eager(what: What) { return FIRST[what] ?? 0 }
  /** Is this work that can't wait? */
  protected urgent(_what: What | undefined) { return false }
  /** Does this person want to be under a roof just now? */
  protected shelters(_v: Valley, _w: Walker) { return false }
  /** Everywhere that can be walked to from the fire. */
  protected reach(): Uint8Array {
    const seen = new Uint8Array(N)
    const next: number[] = []
    const from = this.doors(this.now!).concat([this.hearth(this.now!).pot]).find((c) => this.foot[at(...c)])
    if (from) { next.push(at(...from)); seen[at(...from)] = 1 }
    for (let n = 0; n < next.length; n++) for (const [dx, dy] of SIDES) { const [x, y] = [(next[n] % W) + dx, Math.floor(next[n] / W) + dy]; if (x >= 0 && x < W && y >= TOP && y < H && this.foot[at(x, y)] && !seen[at(x, y)] && !this.bars(next[n], at(x, y))) { seen[at(x, y)] = 1; next.push(at(x, y)) } }
    return seen
  }

  catchUp(v: Valley) {
    this.reset(v)
    this.begin(v)
    const up = this.up(v)
    if (hunger(v) > 0.3) for (const k of up.slice(0, Math.round(up.length * hunger(v) * 0.7))) this.picked.add(k)
    for (let round = 0; round < 6; round++) {
      this.survey(v)
      const more = this.wanted(v, true)
      if (!more.length) break
      for (const j of more) this.done.add(j.key)
    }
    this.settle(v)
    this.survey(v)
    this.snowfolk.skip(v)
    this.woodfolk.skip(v)
    if (this.workers.some((w) => !w.hidden && !this.foot[under(w)])) this.workers = []
  }

  // ---- Getting about -------------------------------------------------------
  /** The quickest way there on foot. `on` is false if a tile beside it will do. */
  protected go(w: Walker, to: Cell, on: boolean): boolean { return this.route(w, to, on, false) || (!!this.now?.blaze && this.route(w, to, on, true)) }
  /** Around the flames, or `through` them if that's the only way. */
  private route(w: Walker, [gx, gy]: Cell, on: boolean, through: boolean): boolean {
    const goal = at(gx, gy)
    const heat = this.brigade.hot
    const near = (i: number) => i === goal || (!on && Math.abs((i % W) - gx) + Math.abs(Math.floor(i / W) - gy) === 1)
    const start = under(w)
    const { foot, hot, footing: { trod } } = this
    const path = way(start, [gx, gy], (i) => near(i) && (foot[i] === 1 || i === start), (i, j) => {
      if (this.bars(i, j) || !(foot[j] || (!foot[i] && !hot[j])) || (!through && heat[j] && j !== goal && !heat[start])) return 0
      return (trod[j] ? PATH : GROUND) + this.toll(j)
    })
    if (path) w.path = path
    return !!path
  }
  protected clear(w: Walker, [x, y]: Cell) { return !(x >= 0 && x < W && this.hot[at(x, y)] && !this.hot[under(w)]) }

  // ---- Everyday life -------------------------------------------------------
  protected built(v: Valley) { return super.built(v).filter((h) => h.burning === undefined) }
  protected step(v: Valley, plot: number): Cell { return door(v.plots[plot]) }
  protected doors(v: Valley): Cell[] {
    const good = this.built(v).map((h) => this.step(v, h.plot)).filter((c) => this.foot[at(...c)])
    if (good.length) return good
    const lee = this.shelter(v)
    return lee.length ? lee : [this.hearth(v).pot]
  }
  /** How far a wild plant is from somebody. */
  protected off2(w: Walker, k: number) { return farFrom(w, this.plant(k)) }
  protected alarmed(v: Valley) { return !!v.blaze || this.workers.some((w) => this.hot[under(w)]) }
  protected wakeful(v: Valley, id: number) { return v.phase === 'after' || this.festive(v, id) }
  protected hides(v: Valley, w: Walker) { return (harsh(v) > 0.72 && !this.idle(v)) || this.shelters(v, w) }
  protected weak(v: Valley, w: Walker) { return super.weak(v, w) || this.faint(w) }
  protected rush(j: Task) { return this.urgent(j.what) ? 60 : this.eager(j.what) }
  protected limp(w: Walker) { return super.limp(w) || w.job?.what === 'lost' || w.job?.what === 'stunned' }
  // Nobody takes their time when it matters.
  protected lasts(j: Task) { return this.urgent(j.what) ? j.takes * Math.min(10, this.slow) : /cut|melt|draw|water/.test(j.what) && !j.key ? j.takes * Math.min(6, this.slow) : super.lasts(j) }

  protected front(v: Valley, w: Walker): Cell { const { store } = this.hearth(v); return [store.x + (w.who % 2), Math.min(H - 1, store.y + 2)] }
  protected supply(v: Valley, w: Walker): boolean {
    const grain = this.ripe(v)
    if (grain.length && noise('grain', this.clock, w.who) < 0.75) return this.task(w, 'gather', this.pick(grain, w, 'from'), 1)
    // They take the tops, and what's left in the ground grows back.
    const up = this.up(v)
    return up.length > 0 && this.task(w, 'gather', this.plant(this.pick(up, w, 'cap')), 1.5)
  }
  protected forage(v: Valley, w: Walker): boolean {
    const claimed = new Set(this.workers.map((o) => o.job?.cap))
    const left = this.up(v).filter((k) => !claimed.has(k))
    if (!left.length) return false
    const cap = left.reduce((a, b) => (this.off2(w, b) < this.off2(w, a) ? b : a))
    return this.task(w, 'pick', this.plant(cap), 1, false, { cap })
  }
  /** Open ground near the pot, nearest first. */
  protected line(v: Valley): Cell[] {
    const { pot } = this.hearth(v)
    const out: Cell[] = []
    for (let y = pot[1] - 3; y <= pot[1] + 3; y++) for (let x = pot[0] - 4; x <= pot[0] + 4; x++) if (x >= 0 && x < W && y >= TOP && y < H && this.foot[at(x, y)] && !(x === pot[0] && y === pot[1])) out.push([x, y])
    return out.sort((a, b) => Math.hypot(a[0] - pot[0], a[1] - pot[1]) - Math.hypot(b[0] - pot[0], b[1] - pot[1])).slice(0, 9)
  }
  /** What to do when it's dark: sit by the fire, or stay in. Only work that can't wait goes on. */
  protected night(v: Valley, w: Walker, luck: number): boolean {
    if (this.dark <= 0.6 || this.jobs.some((j) => this.urgent(j.what) && !this.taken.has(j.key))) return false
    if (v.phase !== 'gold') { const seats = this.line(v).slice(0, 6); if (this.evening(v, w, seats, luck)) return true }
    w.busy = 4 + luck * 8
    return true
  }
  protected finish(j: Task) {
    super.finish(j)
    if (j.what === 'pick' && j.cap !== undefined) this.picked.add(j.cap)
    if (j.key && DUSTY.includes(j.what)) this.onDig(j.x, j.y)
  }
  protected look(v: Valley) {
    if (this.shifted(v) || this.changed || v.blaze || this.sank !== v.fell) { this.survey(v); this.changed = false }
    this.jobs = v.empty === null && !this.idle(v) ? this.wanted(v) : []
    this.footing.look(v, (key) => this.done.has(key))
  }
  update(v: Valley, dt: number) {
    super.update(v, dt)
    for (const w of this.workers) for (const key of this.footing.under(w)) { this.done.add(key); this.changed = true }
  }
  /** To the nearest safe ground, over anything that isn't burning. */
  protected escape(w: Walker): boolean {
    const start = under(w)
    BACK.fill(-2)
    BACK[start] = -1
    OPEN[0] = start
    for (let n = 0, end = 1; n < end; n++) {
      const i = OPEN[n]
      if (this.foot[i]) { w.path = []; for (let s = i; s !== start; s = BACK[s]) w.path.unshift([s % W, Math.floor(s / W)]); return true }
      for (const [dx, dy] of SIDES) { const [x, y] = [(i % W) + dx, Math.floor(i / W) + dy]; if (x >= 0 && x < W && y >= TOP && y < H && BACK[at(x, y)] === -2 && !this.hot[at(x, y)] && !this.bars(i, at(x, y))) { BACK[at(x, y)] = i; OPEN[end++] = at(x, y) } }
    }
    return false
  }
  protected match(v: Valley) {
    for (const o of this.left(v)) if (v.hour - o.hour < 20 && !this.off.has(o.id)) { this.off.add(o.id); if (this.setOut(v, o.id)) this.leaving = true }
    super.match(v)
  }
  private off = new Set<number>()

  /** Tiles at the edge of the map that can be walked to. */
  protected edges(): Cell[] {
    const near = this.reach()
    return cellsWhere((i, x, y) => near[i] === 1 && y > TOP && (x === 0 || x === W - 1 || y === H - 1))
  }
  protected enter(v: Valley, id: number, afar: boolean): Walker {
    const w: Walker = { ...this.body(v, id), job: null, load: undefined }
    const edge = afar ? this.edges() : []
    if (edge.length) {
      const [x, y] = edge[Math.floor(noise('edge', id, v.hour) * edge.length)];
      [w.x, w.y] = x === 0 ? [-1.4, y] : x === W - 1 ? [W + 0.4, y] : [x, H + 0.4]
      w.path = [[x, y]]
      w.busy = this.workers.filter((o) => o.x < 0 || o.x > W - 1 || o.y > H - 1).length * 0.8
    } else this.atHome(v, w)
    this.workers.push(w)
    return w
  }

  protected act(v: Valley, w: Walker, dt: number) {
    const tile = under(w)
    if ((v.blaze || w.ablaze !== undefined || w.bucket) && !w.going && this.brigade.act(v, w, dt)) return
    if (w.chore && !w.going && this.snowfolk.act(v, w, dt)) return
    if (w.timber && !w.going && this.woodfolk.act(v, w, dt)) return
    const pace = PACE
    // Lava is on its way here.
    if (!w.hidden && !this.foot[tile] && w.x >= 0 && w.x <= W - 1 && w.y <= H - 1 && !w.going) {
      if (w.job || !w.path.length || !this.foot[under({ x: w.path[w.path.length - 1][0], y: w.path[w.path.length - 1][1] })]) { this.drop(w); this.escape(w) }
      this.move(w, dt, pace * 1.3)
      return
    }
    if (w.going) {
      if (w.busy > 0) { w.busy -= dt; return }
      if (w.x < -1 || w.x > W || w.y > H) { this.gone.add(w); return }
      if (!w.path.length) {
        if (w.x < 0.1 || w.x > W - 1.1) w.path = w.x < 1 ? [[-1, Math.round(w.y)], [-2, Math.round(w.y)]] : [[W, Math.round(w.y)], [W + 1, Math.round(w.y)]]
        else if (w.y > H - 1.1) w.path = [[Math.round(w.x), H], [Math.round(w.x), H + 1]]
        else {
          const edge = this.edges()
          const off = (c: Cell) => farFrom(w, c) + noise('way', w.who, ...c) * 9
          const to = edge.length ? edge.reduce((a, b) => (off(b) < off(a) ? b : a)) : null
          if (!to || !this.go(w, to, true) || !w.path.length) { w.busy = 1; if (!edge.length) this.gone.add(w); return }
        }
      }
      this.move(w, dt, pace * 0.75)
      return
    }
    if (this.retire(v, w) || this.goIn(v, w, dt, pace)) return
    if (w.path.length && w.busy > 0 && (w.x < 0 || w.x > W - 1 || w.y > H - 1)) { w.busy -= dt; return }
    this.toil(v, w, dt, pace * (this.weak(v, w) ? 0.55 : this.urgent(w.job?.what) ? 1.4 : 1))
  }
  protected next(v: Valley, w: Walker) {
    if (!w.load && (this.snowfolk.take(v, w) || this.woodfolk.take(v, w))) return
    if (!this.larder(v, w)) this.choose(v, w, noise('stroll', this.clock, w.who, w.x, w.y))
  }
}
const BACK = new Int16Array(N)
const OPEN = new Int16Array(N)
