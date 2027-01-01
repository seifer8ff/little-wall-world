import { raging } from './blaze'
import { hash, noise } from './rng'
import { H, TOP, W, at, ring, type Cell, HOUSE, N, SIDES } from './land'
import { rim } from './bubble'
import { fieldKey, graveKey, houseKey, patchKey, roadKey } from './keys'
import { fortsOf, type Fort } from './fort'
import { LIES, PLANTED, asleep, behind, drowned, far, planOf, poured, scarred, whereabouts, type Foe } from './green'
import { FLOWERS, TREES, type GreenPlan, type Sort } from './green-plan'
import { DAY, famished, harsh, living, type Valley } from './sim'
import { laying } from './trails'
import { lookOf, nearest } from './folk'
import { Walkers, type Task, type Walker, type What } from './walkers'

export const plantKey = (k: number) => `g${k}`
export const againKey = (k: number) => `ga${k}`
export const railKey = (k: number) => `gr${k}`
export const lampKey = (k: number) => `gl${k}`
export const statueKey = (k: number) => `gs${k}`
export const PAVILION = 'pavilion'
/** A stretch of the old bubble's wall, taken apart for its stone. */
export const pryKey = (k: number) => `gw${k}`
export const PRIES = 24
/** Stretch `k` of a wall: which wall, and when it was begun. */
export const logKey = (ring: number, since: number, k: number) => `wl${ring}:${since}:${k}`
export const gapKey = (k: number, hour: number) => `wh${k}:${hour}`
export const fellKey = (id: number) => `wf${id}`
export const chopKey = (id: number) => `wc${id}`
export const podKey = (from: number, k: number) => `wp${from}:${k}`
export const sproutKey = (from: number, k: number) => `wg${from}:${k}`
export const ridKey = (plot: number, hour: number) => `wr${plot}:${hour}`
export const mendKey = (plot: number, hour: number) => `wm${plot}:${hour}`
export const waterKey = 'watering'
/** How a tree fights, for whoever draws it: where from, at whom, and for how many seconds now. */
export interface Shot { foe: Foe; x: number; y: number; to: [number, number]; t: number; n: number }
/** Someone knocked off their feet: where they were, and for how long they've been in the air. */
export interface Fling { x: number; y: number; t: number }
/** A seed that was thrown: the tile it lands on, whether that's a house, and for how many seconds now. */
export interface Pod { i: number; roof: boolean; t: number }
/** Someone a root has come up under: where, which clothes they have on, and for how many seconds, or less than none while they're still on their way. */
export interface Turning { who: number; x: number; y: number; look: number; t: number }
/** Seconds until there's a tree where somebody was. */
export const TURNED = 1.3
/** Seconds a blow takes, and somebody's flight. */
export const BLOW = 1.5
export const FLIGHT = 0.8
/** How near anyone has to come before it hits out at them, in tiles. */
const RANGE = 4.6
/** About how far the lost ground has come by the end, as `far` counts it. */
const WIDEST = 12
const WORK: Partial<Record<Sort, [What, number]>> = { O: ['dig', 0.7], w: ['dig', 0.6], s: ['pave', 0.5], B: ['bridge', 0.7], f: ['fence', 0.6] }

/**
 * The people of the green age. First they plant, pave and dig a garden, bed by
 * bed. Then everything they planted turns on them, and they cut, burn and
 * haul to hold on to what's left.
 */
export class Wardens extends Walkers {
  protected freezes = true
  private plan!: GreenPlan
  private known: Valley | null = null
  private grasp!: Float64Array
  /** Ground the tree has, as far as can be seen. It takes a tile by itself, but only people give one back. */
  lost = new Uint8Array(N)
  /** Ground it has ever had. Nothing that people built there is left. */
  overrun = new Uint8Array(N)
  /** Ground somebody has burned clear, or lightning has, and when. */
  charred = new Map<number, number>()
  /** Which piece of the garden is on each tile. */
  private pieces = new Map<number, number>()
  /** Where to stand to take each stretch of the old wall apart. */
  private wallFeet: Cell[] = []
  /** Trees lying where they fell, until somebody has chopped them up. */
  bodies = new Map<number, Foe>()
  shots: Shot[] = []
  flung = new Map<number, Fling>()
  private aim = new Map<number, number>()
  /** Seeds that have come down, and seconds since each was thrown. */
  pods = new Map<string, Pod>()
  /** Graves something has come up from, until it's cut down. */
  shoots = new Map<string, number>()
  /** Where each tree that's up can be seen to stand now, and whether it's walking. */
  stands = new Map<number, { x: number; y: number; walks: boolean }>()
  /** Those who are being turned into trees, by the number of the tree. */
  turning = new Map<number, Turning>()
  private seenAt = -99
  private stepped = 0
  private shots0 = 0

  protected begin(v: Valley) {
    this.plan = planOf(v)
    if (this.known === v) return
    this.known = v
    this.grasp = far(v)
    this.pieces = new Map(this.plan.patches.flatMap((p, k) => p.cells.map((c) => [at(...c), k] as const)))
    const { bubble } = this.plan.was
    const { lobes } = bubble
    const edge = Array.from({ length: N }, (_, i): Cell => [i % W, Math.floor(i / W)]).filter(([x, y]) => y >= TOP && Math.abs(rim(bubble, x + 0.5, y + 0.5, lobes) - 1) < 0.14)
    const [l] = lobes
    // From the door around both sides to the back, the way it went up, but the other way.
    edge.sort((a, b) => Math.abs(Math.atan2(b[0] - l.x, l.y - b[1])) - Math.abs(Math.atan2(a[0] - l.x, l.y - a[1])))
    this.wallFeet = Array.from({ length: PRIES }, (_, k) => edge[Math.floor((k / PRIES) * edge.length)] ?? this.plan.heap)
  }
  protected hearth() { return this.plan }
  protected left(v: Valley) { return v.wild!.left }
  protected idle() { return false }
  protected feeds(v: Valley) { return v.phase !== 'flood' && !(v.phase === 'after' && v.wild!.end !== 'fire') }
  protected most(v: Valley): number { return v.phase === 'gold' ? 36 : v.phase === 'build' ? 34 : v.phase === 'after' ? 28 : 26 }
  protected patience = 2.2
  protected urgent(what?: What) { return what === 'fell' || what === 'stake' || what === 'lost' || what === 'raid' }
  protected eager(what: What) { return what === 'hack' || what === 'rid' || what === 'retake' ? 14 : what === 'stake' ? 18 : what === 'patch' ? 6 : super.eager(what) }
  /** Around the lost ground rather than through it. */
  protected toll(i: number) { return this.lost[i] ? 12 : 0 }
  protected festive(v: Valley, id: number) { const w = v.wild!; return !!w.raid?.who.includes(id) || w.caught?.id === id || (v.phase === 'flood' && w.end === 'fire' && id % 2 === 0) }
  protected doors(v: Valley): Cell[] { const all = super.doors(v); const good = all.filter((c) => !this.lost[at(...c)]); return good.length ? good : all }
  protected shelter(): Cell[] { return SIDES.map(([a, b]): Cell => [this.plan.pot[0] + a, this.plan.pot[1] + b]).filter(([x, y]) => x >= 0 && x < W && y < H && this.foot[at(x, y)]) }
  protected built(v: Valley) { const all = super.built(v); const kept = all.filter((h) => !h.worn); return kept.length ? kept : all }
  /** Is this piece of the garden there to be seen? */
  planted(k: number) { return this.done.has(plantKey(k)) }
  share() { return this.plan.patches.filter((_, k) => this.planted(k)).length / this.plan.patches.length }
  pieceAt(i: number) { return this.pieces.get(i) }
  /** How much of the old wall is left. */
  wall() { let n = 0; while (n < PRIES && this.done.has(pryKey(n))) n++; return 1 - n / PRIES }

  // ---- The map as it is now ------------------------------------------------
  private takes(v: Valley, i: number) { return v.wild!.hold > 0 && this.grasp[i] < v.wild!.hold && !scarred(v, i) && !behind(v, i) }
  protected settle(v: Valley) {
    this.charred.clear()
    this.pods.clear()
    this.shoots.clear()
    this.bodies.clear()
    this.stands.clear()
    this.shots = []
    this.flung.clear()
    this.turning.clear()
    for (let i = TOP * W; i < N; i++) this.lost[i] = this.takes(v, i) && !drowned(v, i % W, Math.floor(i / W)) ? 1 : 0
    for (const [i, hour] of v.wild!.scars) this.charred.set(i, hour)
    this.overrun = this.lost.map((o, i) => (o || (v.wild!.end && this.grasp[i] < WIDEST) ? 1 : 0))
  }
  protected survey(v: Valley) {
    const { plan, foot, hot, pool } = this
    const w = v.wild!
    foot.fill(0)
    hot.fill(0)
    pool.fill(0)
    this.seenAt = this.soft
    const dies = v.phase === 'flood' || v.phase === 'after'
    for (let i = TOP * W; i < N; i++) {
      const [x, y] = [i % W, Math.floor(i / W)]
      const wet = drowned(v, x, y)
      const k = this.pieces.get(i)
      const sort = plan.garden[i]
      const ditch = k !== undefined && this.planted(k) && (sort === 'O' || sort === 'w') && w.war === null
      if (wet || (ditch && !this.lost[i])) { pool[i] = 1; continue }
      foot[i] = 1
      if (this.takes(v, i)) { if (!this.lost[i]) { this.lost[i] = this.overrun[i] = 1; this.charred.delete(i) } }
      // At the end it lets go by itself.
      else if (this.lost[i] && dies) { this.lost[i] = 0; if (w.end === 'fire') this.charred.set(i, this.soft) }
      if (scarred(v, i) && this.lost[i]) { this.lost[i] = 0; this.charred.set(i, v.hour) }
    }
    if (w.sprout !== null && v.stones > 5) for (let i = TOP * W; i < N; i++) { const [x, y] = [i % W, Math.floor(i / W)]; const small = v.stones < 250; if (small ? Math.abs(x - plan.heart[0]) < 1 && Math.abs(y - plan.heart[1]) < 1 : ring(v.site, x, y) === 0 && y > v.site.y + 2) foot[i] = 0 }
    const wall = ([x, y]: Cell) => { for (const [a, b] of HOUSE) foot[at(x + a, y + b)] = 0 }
    for (const h of v.houses) if (this.house(houseKey(h.plot, h.since)) === 1) wall([v.plots[h.plot].x, v.plots[h.plot].y])
    if (w.flows.length) {
      const last = plan.root.length - 1
      const [now, soon] = [poured(v, this.soft), poured(v, this.soft + 2.5)]
      plan.root.forEach(([x, y], k) => { const i = at(x, y); if (last - k <= last * now) hot[i] = 1; if (last - k <= last * soon) foot[i] = 0 })
    }
    // Nobody walks through the walls, but for the gate and wherever they're broken.
    for (const c of this.logs(v)) if (c.up && !c.broken) foot[at(...c.at)] = 0
    if (plan.pavilion && this.done.has(PAVILION)) for (let a = 0; a < 3; a++) foot[at(plan.pavilion[0] + a, plan.pavilion[1])] = 0
  }
  protected shifted(v: Valley) { return Math.abs(this.soft - this.seenAt) > (v.phase === 'after' || v.phase === 'flood' ? 2 : 3) }

  /** Every stretch of both walls: how much of it there is to see. The one they've lost lies about in splinters. */
  logs(v: Valley): { at: Cell; ring: number; up: boolean; broken: boolean }[] {
    const f = v.wild!.fort
    if (!f) return []
    return fortsOf(this.plan).flatMap((o: Fort, ring) => o.wall.flatMap((c, k) => {
      const since = f.since[ring]
      if (!this.done.has(logKey(ring, since, k)) || this.done.has(`x${logKey(ring, since, k)}`)) return []
      const hole = f.ring === ring && f.hurt.some((h) => h.k === k && !this.done.has(gapKey(k, h.hour)))
      return [{ at: c, ring, up: true, broken: ring < f.ring || hole }]
    }))
  }

  // ---- What goes on without anyone being told to ----------------------------------
  protected drift(v: Valley, dt: number) {
    const w = v.wild!
    // Trees walk a tile at a time, and wait in between.
    for (const f of w.foes) if (this.done.has(fellKey(f.id)) && !this.done.has(chopKey(f.id))) this.bodies.set(f.id, f)
    for (const id of this.bodies.keys()) if (this.done.has(chopKey(id))) this.bodies.delete(id)
    const here = new Set([...w.foes.map((f) => f.id), ...this.bodies.keys()])
    for (const id of this.stands.keys()) if (!here.has(id)) this.stands.delete(id)
    for (const f of w.foes) {
      const down = this.done.has(fellKey(f.id))
      const [tx, ty] = whereabouts(f, Math.floor((this.soft - f.from) / f.pace) * f.pace + f.from + 0.001)
      const s = this.stands.get(f.id)
      if (!s) { const [x, y] = whereabouts(f, this.soft); this.stands.set(f.id, { x, y, walks: false }); continue }
      const gap = Math.hypot(tx - s.x, ty - s.y)
      s.walks = !down && gap > 0.05
      if (!s.walks) continue
      const step = Math.min(gap, dt * (this.slow > 1 ? 0.75 : 2.6))
      s.x += ((tx - s.x) / gap) * step
      s.y += ((ty - s.y) / gap) * step
    }
    // At the end they come down by themselves.
    if (v.phase === 'flood' || v.phase === 'after') for (const f of w.foes) if (f.felled !== null && this.soft >= f.felled) this.done.add(fellKey(f.id))
    this.strike(v, dt)
    // Seeds in the air.
    if (w.seeds) w.seeds.lands.forEach((o, k) => { const key = podKey(w.seeds!.from, k); if (this.soft >= o.hour && !this.done.has(key)) if (!this.pods.has(key)) this.pods.set(key, { i: o.i, roof: o.plot !== undefined, t: 0 }) })
    else if (this.pods.size && [...this.pods.keys()].every((k) => this.done.has(k))) this.pods.clear()
    // One that comes down on lost ground is only another thorn.
    for (const [key, o] of this.pods) { o.t += dt; if (o.t > 3 && this.lost[o.i]) this.done.add(key) }
    if (w.sprouts) { const { from, graves } = w.sprouts; if (this.soft > from + 0.5) for (const k of graves) this.shoots.set(sproutKey(from, k), k) }
    else if ([...this.shoots.keys()].every((k) => this.done.has(k))) this.shoots.clear()
    for (const [id, f] of this.flung) { f.t += dt; if (f.t > FLIGHT + 3) this.flung.delete(id) }
    for (const [i, hour] of this.charred) if (this.soft > hour + 5 * DAY) this.charred.delete(i)
    this.grab(v, dt)
    this.storm(v)
  }
  /** Trees that are awake hit out at whoever comes near, each in its own way. */
  private strike(v: Valley, dt: number) {
    const w = v.wild!
    this.shots = this.shots.filter((s) => (s.t += dt) < BLOW)
    if (v.phase !== 'build' || asleep(v)) return
    for (const f of w.foes) {
      const s = this.stands.get(f.id)
      if (!s || !this.awake(f) || this.done.has(fellKey(f.id)) || f.felled !== null && this.soft > f.felled + 6) continue
      const wait = (this.aim.get(f.id) ?? 1) - dt
      this.aim.set(f.id, wait)
      if (wait > 0) continue
      const near = this.workers.filter((o) => !o.hidden && !o.leaving && !o.going && Math.hypot(o.x - s.x, o.y - s.y) < RANGE && !this.flung.has(o.who) && o.job?.what !== 'lost')
      this.aim.set(f.id, 2.2 + noise('aim', f.id, this.clock) * 2.6)
      if (!near.length) continue
      const o = near[Math.floor(noise('at', f.id, this.clock) * near.length)]
      this.shots.push({ foe: f, x: s.x, y: s.y, to: [o.x, o.y], t: 0, n: this.shots0++ })
      // About one in three is knocked off their feet. They get up again.
      if (noise('hit', f.id, this.clock) < 0.36 && o.ablaze === undefined) this.throw(o, s.x, s.y)
    }
  }
  private throw(w: Walker, x: number, y: number) {
    const [a, b] = [w.x - x || 0.5, w.y - y]
    const far = Math.hypot(a, b) || 1
    for (const d of [2.2, 1.5, 0.8]) {
      const [tx, ty] = [w.x + (a / far) * d, w.y + (b / far) * d * 0.8]
      const [i, j] = [Math.round(tx), Math.round(ty)]
      if (i < 0 || i >= W || j < TOP || j >= H || !this.foot[at(i, j)]) continue
      this.flung.set(w.who, { x: w.x, y: w.y, t: -0.5 })
      this.drop(w)
      w.job = { key: '', x: i, y: j, takes: 1, what: 'stunned', on: true }
      w.working = true
      w.busy = FLIGHT + 2.4
      ;[w.x, w.y] = [i, j]
      return
    }
  }
  /** Whoever a root is waiting for goes there, not knowing. When they get there it comes up, and in a moment there's a tree in their clothes. */
  private grab(v: Valley, dt: number) {
    const c = v.wild!.caught
    if (c && v.phase === 'build') {
      const w = this.workers.find((o) => o.who === c.id)
      if (!w) this.comes(v, c.id, [c.x, c.y])
      else {
        w.hidden = w.leaving = false
        if (w.job?.what !== 'lost') {
          this.drop(w)
          w.load = undefined
          if (!this.task(w, 'lost', [c.x, c.y], 9e5, true)) { [w.x, w.y] = [c.x, c.y]; w.job = { key: '', x: c.x, y: c.y, takes: 9e5, what: 'lost', on: true }; w.working = true; w.busy = 9e5 }
        }
      }
    }
    for (const f of v.wild!.foes) {
      if (f.kind !== 'turned' || f.who === undefined || this.turning.has(f.id)) continue
      const w = this.workers.find((o) => o.who === f.who)
      const [x, y] = [f.cells[0] % W, Math.floor(f.cells[0] / W)]
      this.turning.set(f.id, { who: f.who, x, y, look: w?.look ?? lookOf(f.who), t: w && v.hour < f.from + 9 ? -30 * Math.max(1, this.slow / 20) : 99 })
    }
    for (const [id, o] of this.turning) {
      if (!v.wild!.foes.some((f) => f.id === id) && !this.bodies.has(id)) { this.turning.delete(id); continue }
      const w = this.workers.find((q) => q.who === o.who)
      if (o.t < 0 && (!w || (!w.path.length && Math.hypot(w.x - o.x, w.y - o.y) < 0.6))) o.t = 0
      o.t += dt
    }
  }
  /** They aren't seen to die: a root has them. */
  protected fate(_v: Valley, w: Walker): 'stays' | 'gone' | null { for (const o of this.turning.values()) if (o.who === w.who) return o.t < TURNED ? 'stays' : 'gone'; return this.known?.wild?.foes.some((f) => f.who === w.who) ? 'stays' : null }
  /** Has this one got up yet, as far as anyone can see? */
  awake(f: Foe) { return f.kind !== 'turned' || (this.turning.get(f.id)?.t ?? 99) >= TURNED }
  /** Someone who was indoors steps out of the door nearest to where they're needed. */
  private comes(v: Valley, id: number, to: Cell) {
    if (!living(v).some((p) => p.id === id)) return
    const w = this.enter(v, id, false)
    const door = nearest(this.doors(v), { x: to[0], y: to[1] })
    if (this.foot[at(...door)]) [w.x, w.y] = door
  }
  /** By night, with torches and axes, along the way they burn. */
  private storm(v: Valley) {
    const r = v.wild!.raid
    if (!r) { for (const w of this.workers) if (w.job?.what === 'raid') this.drop(w); return }
    const flee = !r.wins && this.soft > r.to - 3
    // One after another, out of every door.
    const next = flee ? undefined : r.who.find((id) => !this.workers.some((o) => o.who === id))
    if (next !== undefined && this.clock - this.stepped > 0.25) { this.stepped = this.clock; this.comes(v, next, nearest(this.doors(v), { x: r.trail[0] % W, y: Math.floor(r.trail[0] / W) })) }
    for (const w of this.workers) {
      if (!r.who.includes(w.who) || w.going) continue
      w.leaving = false
      if (w.hidden) { w.hidden = false; w.busy = 0 }
      if (flee) { if (w.job?.what === 'raid') { this.drop(w); this.go(w, nearest(this.doors(v), w), true) } continue }
      for (const i of r.trail) if (Math.hypot((i % W) - w.x, Math.floor(i / W) - w.y) < 1.3 && !this.charred.has(i)) { this.charred.set(i, this.soft); this.lost[i] = 0 }
      if (w.job?.what === 'raid') continue
      this.drop(w)
      w.load = undefined
      const place = r.who.indexOf(w.who)
      const { x, y } = v.site
      // Around its foot: half of them cut, and the others burn.
      const ringed: Cell[] = [[x + 1, y + 6], [x + 7, y + 6], [x - 1, y + 5], [x + 9, y + 5], [x + 2, y + 7], [x + 6, y + 7], [x + 4, y + 7], [x - 1, y + 4], [x + 9, y + 4], [x, y + 6], [x + 8, y + 6], [x + 3, y + 7], [x + 5, y + 7], [x + 4, y + 6]]
      const spot = ringed.slice(place % ringed.length).concat(ringed).find(([a, b]) => a >= 0 && a < W && b < H && this.foot[at(a, b)])
      if (spot) this.task(w, 'raid', spot, 9e5, true, { cap: place % 2 })
    }
  }

  // ---- What there is to do -------------------------------------------------
  protected wanted(v: Valley, past = false): Task[] {
    const out: Task[] = []
    const w = v.wild!
    const add = (what: What, key: string, [x, y]: Cell, takes: number, on = false) => {
      if (this.done.has(key)) return false
      out.push({ key, x, y, takes, what, on })
      return true
    }
    const some = (list: [What, string, Cell, number][], most: number) => { let n = 0; for (const [what, key, c, takes] of list) if (past || n < most) { if (add(what, key, c, takes)) n++ } else break }
    const [early, war] = [v.phase === 'grow', v.phase === 'build']
    if (v.phase === 'flood' && !past) return out
    // Whoever needs help comes before anything else.
    if (war || past) {
      for (const f of w.foes) {
        const [x, y] = whereabouts(f, this.soft).map(Math.round)
        if (f.felled !== null && (past || this.soft >= f.felled)) add('fell', fellKey(f.id), [x, y], 0.7)
        if (past && f.felled !== null && v.hour > f.felled + LIES * 0.45) add('chop', chopKey(f.id), [x, y], 1.6)
      }
    }
    for (const f of this.bodies.values()) if (!past && this.soft > f.felled! + (f.kind === 'turned' ? 1 : LIES * 0.45)) add('chop', chopKey(f.id), whereabouts(f, this.soft).map(Math.round) as Cell, 1.6)
    const graves = () => v.yard.forEach((_, k) => add('grave', graveKey(k), v.graves[k], 1))
    if (famished(v) && !past) { graves(); return out }
    if ((raging(v) || harsh(v) > 0.4) && !past) return out
    graves()
    if (!early) v.roads.forEach((r, n) => some(r.map((c, k) => ['road', roadKey(n, k), c, 0.4]), 4))
    for (const h of v.houses) {
      const q = v.plots[h.plot]
      const door: Cell = [q.x, Math.min(H - 1, q.y + 2)]
      add('house', houseKey(h.plot, h.since), door, 3, true)
      const s = w.seized.find((o) => o.plot === h.plot)
      if (s) { if (v.phase === 'after') add('rid', ridKey(h.plot, s.hour), door, 1.6); continue }
      if (h.mended) add('patch', mendKey(h.plot, h.mended), door, 2.5, true)
      else if (!h.worn && v.again) add('patch', patchKey(h.plot, v.again), door, 2, true)
    }
    some(laying(v, (key) => past || this.done.has(key)).map(([key, c]) => ['path', key, c, 0.3]), 5)
    v.farms.forEach((f, n) => { if (f.opened !== null && (!f.weeds || past)) some(f.cells.slice(0, Math.floor((v.hour - f.opened) / 3) + 1).map((c, k) => ['field', fieldKey(n, k), c, 0.8]), 2) })
    if (!early) this.gardening(v, past, add, some)
    if (war || past) this.defending(v, past, add, some)
    if (v.phase === 'after' && w.end === 'fire') this.again(v, past, add)
    return out
  }
  /** Water, stone, fences and trees, from the middle outward. */
  private gardening(v: Valley, past: boolean, add: (what: What, key: string, c: Cell, takes: number, on?: boolean) => boolean, some: (list: [What, string, Cell, number][], most: number) => void) {
    const { plan } = this
    const late = v.phase !== 'gold'
    if (late && !past) return
    const due = late ? 1 : Math.min(1, v.rings / PLANTED)
    // Stone from the old wall first. It won't be needed there.
    some(this.wallFeet.slice(0, Math.ceil(PRIES * Math.min(1, due * 1.6))).map((c, k) => ['pry', pryKey(k), this.beside(c), 1]), 3)
    let open = 0
    plan.patches.forEach((p, k) => {
      if (p.turn > due || (!past && open > 11)) return
      const [what, takes] = WORK[p.sort] ?? ['plant', 0.45]
      const c = p.cells[p.cells.length >> 1]
      if (add(what, plantKey(k), c, takes * (0.5 + p.cells.length * 0.3))) open++
    })
    if (plan.pavilion && due > 0.5) add('raise', PAVILION, [plan.pavilion[0] + 1, plan.pavilion[1] + 2], 4)
    if (due > 0.75) { some(plan.statues.map((c, k) => ['statue', statueKey(k), c, 1.2]), 1); some(plan.lanterns.map((c, k) => ['lantern', lampKey(k), c, 0.5]), 2) }
    if (due > 0.6 || past) some(plan.rail.map((c, k) => ['fence', railKey(k), c, 0.4]), 2)
    if (v.wild!.sprout !== null && !past) add('watering', `${waterKey}${Math.floor(this.clock / Math.max(5, this.slow / 6))}`, this.beside(plan.heart, 5), 1.6)
  }
  /** The tile just inside a wall. */
  private indoors(f: Fort, [x, y]: Cell): Cell {
    const c: Cell = [x === f.x0 ? x + 1 : x === f.x1 ? x - 1 : x, y === f.y0 ? y + 1 : y === f.y1 ? y - 1 : y]
    return this.foot[at(...c)] ? c : this.beside(c)
  }
  /** Somewhere to stand by a tile that may be under water. */
  private beside([x, y]: Cell, r = 3): Cell {
    let best: Cell = [x, y]
    let near = 99
    for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) { const [p, q] = [x + a, y + b]; const d = Math.hypot(a, b) + noise('beside', p, q) * 0.4; if (p >= 0 && p < W && q >= TOP && q < H && this.foot[at(p, q)] && d < near) { near = d; best = [p, q] } }
    return best
  }
  /** Stakes, seeds, graves and houses, and in winter the ground itself, a patch at a time. */
  private defending(v: Valley, past: boolean, add: (what: What, key: string, c: Cell, takes: number, on?: boolean) => boolean, some: (list: [What, string, Cell, number][], most: number) => void) {
    const w = v.wild!
    if (w.fort) {
      const { ring, since, hurt } = w.fort
      fortsOf(this.plan).forEach((f, n) => { if (n >= ring && v.hour >= since[n] + (past ? 34 : 0)) some(f.wall.map((c, k) => ['stake', logKey(n, since[n], k), this.indoors(f, c), 0.3]), 9) })
      for (const h of hurt) if (past ? v.hour > h.hour + 30 : true) add('stake', gapKey(h.k, h.hour), this.indoors(fortsOf(this.plan)[ring], fortsOf(this.plan)[ring].wall[h.k]), 1.2)
    }
    if (past) {
      w.seeds?.lands.forEach((o, k) => { if (v.hour > o.hour + 12) add('hack', podKey(w.seeds!.from, k), [o.i % W, Math.floor(o.i / W)], 0.8) })
      if (w.sprouts && v.hour > w.sprouts.from + 18) for (const k of w.sprouts.graves) add('hack', sproutKey(w.sprouts.from, k), v.graves[k], 0.9)
      return
    }
    for (const [key, o] of this.pods) if (o.t > 3) add('hack', key, [o.i % W, Math.floor(o.i / W) + (o.roof ? 2 : 0)], 0.8)
    for (const [key, k] of this.shoots) if (!w.sprouts || this.soft > w.sprouts.from + 6) add('hack', key, v.graves[k], 0.9)
    // Only what the tree has already let go of can be taken back.
    let n = 0
    const near = this.workers.filter((o) => !o.hidden)
    const free = Array.from({ length: N }, (_, i) => i).filter((i) => this.lost[i] && !this.takes(v, i) && this.foot[i])
    const blocks = new Map<string, number[]>()
    for (const i of free) { const key = `${(i % W) >> 1},${Math.floor(i / W) >> 1}`; (blocks.get(key) ?? blocks.set(key, []).get(key)!).push(i) }
    const away = (b: number[]) => near.reduce((m, o) => Math.min(m, Math.hypot(o.x - (b[0] % W), o.y - Math.floor(b[0] / W))), 99) - this.grasp[b[0]]
    for (const [key, b] of [...blocks].sort((p, q) => away(p[1]) - away(q[1]))) { if (n++ > 9) break; const c: Cell = [b[0] % W, Math.floor(b[0] / W)]; add('retake', `wb${key}:${this.turns.get(key) ?? 0}`, c, 0.7) }
  }
  /** How often each patch of ground has been taken back. */
  private turns = new Map<string, number>()
  /** After the war: whatever was planted away from the burnt tree is planted again. */
  private again(v: Valley, past: boolean, add: (what: What, key: string, c: Cell, takes: number, on?: boolean) => boolean) {
    const days = (v.hour - v.since) / DAY
    let open = 0
    // They take the walls down for their logs, to mend the houses with.
    const f = v.wild!.fort
    if (f && days > 0.6) fortsOf(this.plan).forEach((o, ring) => { let n = 0; o.wall.forEach((c, k) => { const key = logKey(ring, f.since[ring], k); if (this.done.has(key) && (past || n < 3) && (!past || days > 5)) { if (add('pry', `x${key}`, this.indoors(o, c), 0.8)) n++ } }) })
    this.plan.patches.forEach((p, k) => {
      if (!/[a-zA-Z]/.test(p.sort) || 'sOwBf'.includes(p.sort) || hash('again', k) % 5 > 1) return
      const [x, y] = p.cells[0]
      if (Math.abs(x - this.plan.heart[0]) < 6 && Math.abs(y - this.plan.heart[1] + 2) < 5) return
      if (days < 1.5 + (hash('turn', k) % 90) / 9 || (!past && open > 5)) return
      if (add('plant', againKey(k), p.cells[0], 0.6)) open++
    })
  }
  protected finish(j: Task) {
    super.finish(j)
    if (j.what === 'retake') {
      const key = j.key.slice(2, j.key.lastIndexOf(':'))
      this.turns.set(key, (this.turns.get(key) ?? 0) + 1)
      const [a, b] = key.split(',').map((n) => Number(n) * 2)
      for (const [x, y] of [[a, b], [a + 1, b], [a, b + 1], [a + 1, b + 1]]) if (x < W && y < H && this.known && !this.takes(this.known, at(x, y))) { if (this.lost[at(x, y)] && hash('burn', x >> 1, y >> 2) % 3 > 0) this.charred.set(at(x, y), this.soft); this.lost[at(x, y)] = 0 }
    }
  }

  // ---- Everyday life -------------------------------------------------------
  /** Food lies where a tree came down. */
  protected ripe(v: Valley): Cell[] {
    if (v.phase !== 'build') return super.ripe(v)
    return v.wild!.foes.filter((f) => f.felled !== null && !f.burnt && f.kind !== 'turned' && this.done.has(fellKey(f.id)) && !this.done.has(chopKey(f.id))).map((f) => whereabouts(f, this.soft).map(Math.round) as Cell)
  }
  up(v: Valley): number[] { void v; return this.plan.growth.map((_, k) => k).filter((k) => this.plan.growth[k].bush && !this.picked.has(k) && this.stood(k)) }
  /** Is this still growing where it always has: not in the way of the garden, or taken? */
  stood(k: number) { const g = this.plan.growth[k]; const i = at(Math.floor(g.x), Math.min(H - 1, Math.floor(g.y))); const p = this.pieces.get(i); return !(p !== undefined && this.planted(p)) && !this.lost[i] && this.foot[i] === 1 && !this.charred.has(i) }
  protected plant(k: number): Cell { const g = this.plan.growth[k]; return [Math.floor(g.x), Math.min(H - 1, Math.floor(g.y))] }

  /** The tree they're after now, if it's nearly time. */
  prey(v: Valley): Foe[] { return v.wild!.foes.filter((f) => !this.done.has(fellKey(f.id)) && this.awake(f) && f.due !== null && this.soft > f.due - (this.slow > 1 ? 7 : 16) && this.soft > f.from + 2) }
  protected choose(v: Valley, w: Walker, luck: number) {
    const s = v.wild!
    if (v.phase === 'build' && this.battle(v, w, luck)) return
    if (v.phase === 'flood') { this.watch(v, w, luck); return }
    if (this.night(v, w, luck)) return
    if (w.load === 'stone') { if (this.handOver(w, [this.plan.heap], 0.8, false)) return }
    const paving = v.phase === 'gold' && v.rings < PLANTED * 0.8
    if (paving && luck < 0.5 && this.cart(w, [this.plan.quarry], 5, false)) return
    if (this.work(v, w)) return
    if (this.scrape(v, w, luck)) return
    const plots = v.phase === 'build' ? [] : v.farms.flatMap((f, n) => (f.opened !== null && !f.weeds ? f.cells.filter((_, k) => this.done.has(fieldKey(n, k))) : []))
    if (plots.length && luck < 0.45 && !w.ill && this.task(w, 'tend', this.pick(plots, w, 'hoe'), this.slow > 1 ? 14 + luck * 40 : 2)) return
    if (v.phase === 'gold' && luck < 0.85) {
      // There's always something to water, and it's a fine place for a walk.
      const beds = this.plan.patches.filter((p, k) => this.planted(k) && (FLOWERS.includes(p.sort) || TREES.includes(p.sort)))
      const lanes = this.plan.patches.filter((p, k) => this.planted(k) && (p.sort === 's' || p.sort === 'B'))
      if (s.sprout !== null && luck < 0.55 && this.around(w, this.plan.heart, 2, 'warm', 5 + luck * 12)) return
      if (beds.length && luck < 0.66 && !w.ill && this.task(w, 'water', this.pick(beds, w, 'bed').cells[0], 1.4 * Math.min(6, this.slow), false)) return
      if (lanes.length && this.task(w, 'stroll', this.pick(lanes, w, 'lane').cells[0], 2 + luck * 6, true)) return
    }
    if (luck < 0.8 && this.task(w, 'warm', this.pick(this.line(v).length ? this.line(v) : [this.plan.pot], w, 'fire'), 3 + luck * 8)) return
    if (this.task(w, 'stroll', this.pick(this.doors(v), w, 'door'), 1.5 + luck * 4, true)) return
    w.busy = 2
  }
  /** Finds room to stand near somewhere, `r` tiles out. */
  private around(w: Walker, [x, y]: Cell, r: number, what: What, takes: number, cap?: number): boolean {
    const taken = new Set(this.workers.filter((o) => o !== w && o.job).map((o) => at(o.job!.x, o.job!.y)))
    const spots: [Cell, number][] = []
    const far = Math.ceil(r) + 1
    for (let b = -far; b <= far; b++) for (let a = -far; a <= far; a++) {
      const [p, q] = [x + a, y + b]
      const d = Math.hypot(a, b)
      if (p < 0 || p >= W || q < TOP || q >= H || d < r - 0.6 || d > r + 0.7 || !this.foot[at(p, q)] || taken.has(at(p, q))) continue
      spots.push([[p, q], Math.hypot(p - w.x, q - w.y) + noise('spot', w.who, p, q) * 2])
    }
    return spots.sort((a, b) => a[1] - b[1]).slice(0, 4).some(([c]) => this.task(w, what, c, takes, true, { cap }))
  }
  /** Trees that have come too near, someone in the vines, or dinner. */
  private battle(v: Valley, w: Walker, luck: number): boolean {
    const s = v.wild!
    if (w.ill || s.raid?.who.includes(w.who)) return false
    if (w.load) return false
    // What can't wait, and what's already on the ground.
    const now = this.jobs.filter((j) => (this.urgent(j.what) || ((j.what === 'hack' || j.what === 'chop') && Math.hypot(j.x - w.x, j.y - w.y) < 12)) && !this.taken.has(j.key) && !this.done.has(j.key)).sort((a, b) => Math.hypot(a.x - w.x, a.y - w.y) - Math.hypot(b.x - w.x, b.y - w.y))
    for (const j of now.slice(0, 2)) if (this.go(w, [j.x, j.y], j.on ?? true)) { this.taken.add(j.key); w.job = j; return true }
    // Everyone sees to the one that's nearest to coming down.
    const prey = this.prey(v).sort((a, b) => a.due! - b.due!)
    for (const f of prey) {
      const on = this.workers.filter((o) => o !== w && o.job?.what === 'hunt' && o.job.cap === f.id)
      const must = s.struck?.id === w.who && s.struck.foe === f.id
      if (on.length >= 7 && !must) continue
      const p = this.stands.get(f.id)
      if (!p) continue
      const bows = on.filter((o) => (o.job!.slot ?? 0) === 2).length
      const from = !must && bows < 2 && luck < 0.4
      if (this.around(w, [Math.round(p.x), Math.round(p.y)], from ? 3 : 1, 'hunt', this.slow > 1 ? 9 + luck * 6 : 1.2, f.id)) { w.job!.slot = from ? 2 : 1; return true }
    }
    // And there's always one near enough to be driven back. In winter there's ground to win.
    if (luck < (asleep(v) ? 0.25 : 0.7)) {
      const [f] = s.foes.flatMap((o) => { const p = this.stands.get(o.id); return p && !this.done.has(fellKey(o.id)) && this.workers.filter((q) => q !== w && q.job?.what === 'hunt' && q.job.cap === o.id).length < 3 ? [{ ...p, id: o.id, far: Math.hypot(p.x - w.x, p.y - w.y) }] : [] }).filter((o) => o.far < 15).sort((a, b) => a.far - b.far)
      if (f && this.around(w, [Math.round(f.x), Math.round(f.y)], luck < 0.2 ? 3 : 1, 'hunt', this.slow > 1 ? 7 + luck * 8 : 2, f.id)) { w.job!.slot = luck < 0.2 ? 2 : 1; return true }
    }
    // In the season, somebody keeps watch at the stakes.
    const posts = s.fort ? fortsOf(this.plan)[s.fort.ring].wall : []
    if (posts.length && !asleep(v) && luck > 0.86 && this.dark < 0.6) return this.around(w, posts[Math.floor(luck * 991) % posts.length], 1, 'warm', 6 + luck * 8)
    return false
  }
  /** They watch it burn, from a safe way off, or look at what's left of the lake. */
  private watch(v: Valley, w: Walker, luck: number) {
    const { heart } = this.plan
    if (v.wild!.end === 'fire') { 
      // Some of them cheer, and the rest see that no spark takes a house.
      const cheer = { what: 'cheer', most: Math.ceil(this.workers.length * 0.35), go: () => this.around(w, [heart[0], heart[1]], 7 + (w.who % 3), 'cheer', 6 + luck * 14) }
      if (this.larder(v, w) || this.pass(w, [cheer, this.spell(w, 'douse', Math.ceil(this.workers.length / 5), this.doors(v), 9), ...this.pastimes(v, w).filter((p) => p.what !== 'pack')])) return
    } else {
      const banks = Array.from({ length: N }, (_, i) => i).filter((i) => this.foot[i] && SIDES.some(([a, b]) => { const [x, y] = [(i % W) + a, Math.floor(i / W) + b]; return x >= 0 && x < W && y >= TOP && y < H && this.pool[at(x, y)] }))
      if (banks.length && luck < 0.7) { const i = this.pick(banks, w, 'bank'); if (this.task(w, 'draw', [i % W, Math.floor(i / W)], 2 + luck * 4, true)) return }
    }
    if (this.task(w, 'stroll', this.pick(this.doors(v), w, 'door'), 2 + luck * 4, true)) return
    w.busy = 2
  }
  protected finished(_v: Valley, w: Walker, j: Task) {
    if (j.what === 'stack') w.load = undefined
    else if (j.what === 'cut') w.load = 'stone'
  }
}
