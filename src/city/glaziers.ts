import { raging } from './blaze'
import { noise } from '../core/rng'
import { H, TOP, W, at, ring, type Cell } from '../wonders/land'
import { edge, rim } from './bubble'
import { clearKey, fieldKey, graveKey, houseKey, patchKey, roadKey } from './crew'
import { lava } from './magma'
import { FALLS, ROOTS, kept, seedbed } from './patches'
import { cover } from './winter'
import { choking, planOf, poison, pooled, raining, sealed, smoggy, surge, tide } from './polluted'
import type { PollutedPlan } from './polluted-plan'
import { cleared, famished, hauling, living, progress, type Valley } from './sim'
import { laying, trailKey } from './trails'
import { HOUSE, N, SIDES, Walkers, type Task, type Walker, type What } from './walkers'

export const roofKey = (plot: number, hour: number) => `o${plot}:${hour}`
export const mendKey = (hour: number) => `m${hour}`
export const openKey = (room: number) => `e${room}`
export const brickKey = (room: number, k: number) => `q${room}:${k}`
export const paneKey = (room: number, k: number) => `n${room}:${k}`
export const joinKey = (room: number) => `j${room}`
export const runKey = (room: number, k: number) => `u${room}:${k}`
export const plankKey = (room: number, k: number) => `b${room}:${k}`
export const homeKey = (room: number, k: number) => `g${room}:${k}`
export const bedKey = (room: number, k: number) => `v${room}:${k}`
export const raftKey = (k: number) => `z${k}`
export const lampKey = (k: number) => `l${k}`
export const plantKey = (site: number, hour: number, k: number) => `w${site}:${hour}.${k}`
export const KILN = 'kiln'
/** Hours until something new out in the poison is covered in it. */
const GRIMY = 150
/** Paths, where people walk all day, take longer. */
const TRODDEN = 2.4
/** How many tiles of a path are swept at a time. */
const SWEEP = 4

/** How poisoned someone is, from 0 to 1, when they stop what they're doing, and when they'd rather rest first than go out again. */
const SICK = 0.55
const SHAKY = 0.4

/** In how many goes the glass of a small bubble is put in. */
export const PANES = 10
/** How much of the first bubble's stones are wall. The rest is glass. */
export const WALL = 0.2

/**
 * The people of the polluted age. Sand is dug at the pit, melted at the
 * furnace, or at a kiln once the furnace is gone, and every pane is carried to
 * the bubble and set by somebody on a ladder. Once there's a wall, the only way through is the door.
 */
export class Glaziers extends Walkers {
  private plan!: PollutedPlan
  /** Which part of the bubble each tile is in: 0 outside, 1 the first, and then the rooms. */
  private zone = new Uint8Array(N)
  private safe = false
  /** The tiles just inside each part's wall, and for a room, where its wall stands. */
  private feet: Cell[][] = []
  bricks: Cell[][] = []
  /** Which tiles of each stream have planks over them. */
  planks: number[][] = []
  rafts: Cell[] = []
  /** Where lanterns are put up once it's all one bubble. */
  posts: Cell[] = []
  private arrives = new Float64Array(N)
  /** Tiles that are poisoned now. */
  foul = new Uint8Array(N)
  /** Whatever people have made, by the tiles it's on: houses, stretches of path, fields and graves. */
  private things = new Map<number, string>()
  /** How dirty each of those is, from 0 to 1, how often it has been cleaned, and where to stand to do it. */
  private dirt = new Map<string, number>()
  private washes = new Map<string, number>()
  private spots = new Map<string, Cell>()
  private aired = 0
  /** How much poison is in each of them, from 0 to 1. */
  private poison = new Map<number, number>()
  /** Clean ground to rest on, and which of it is on each patch. */
  private lawn: Cell[] = []
  private grass: Cell[][] = []
  private walled = false
  private broken = false
  private shut: boolean[] = []
  private one: boolean[] = []
  private known: Valley | null = null
  private seenAt = -99
  /** Where on the picture the next pane goes, in the first bubble or in a room, if whoever draws them knows. */
  spot: (room: number) => [number, number] | null = () => null

  protected begin(v: Valley) {
    this.plan = planOf(v)
    if (this.known === v) return
    this.known = v
    const { bubble, rooms, paths } = { ...this.plan, paths: v.paths }
    const { lobes } = bubble
    const main = lobes.slice(0, lobes.length - rooms.length)
    for (let i = 0; i < N; i++) {
      const [x, y] = [(i % W) + 0.5, Math.floor(i / W) + 0.5]
      this.zone[i] = rim(bubble, x, y, main) < 1 ? 1 : 1 + (rooms.findIndex((_, k) => edge(bubble, lobes[main.length + k], x, y) < 1) + 1 || -1)
      this.arrives[i] = this.plan.arrives(x, y)
    }
    const near = (z: number, to: (z: number) => boolean) => Array.from({ length: N }, (_, i) => i).filter((i) => this.zone[i] === z && SIDES.some(([a, b]) => { const [x, y] = [(i % W) + a, Math.floor(i / W) + b]; return x >= 0 && x < W && y >= TOP && y < H && to(this.zone[at(x, y)]) })).map((i): Cell => [i % W, Math.floor(i / W)])
    this.feet = [near(1, (z) => z === 0), ...rooms.map((_, k) => near(2 + k, (z) => z === 0))]
    // A wall goes up from the first bubble around and back to it.
    this.bricks = rooms.map((_, k) => { const l = lobes[main.length + k]; const [ax, ay] = [main[0].x - l.x, main[0].y - l.y]; return near(2 + k, (z) => z !== 2 + k && z !== 1).sort((a, b) => turn(a) - turn(b)); function turn([x, y]: Cell) { const [u, w] = [x + 0.5 - l.x, y + 0.5 - l.y]; const c = Math.atan2(u * ay - w * ax, u * ax + w * ay); return -Math.abs(c) } })
    // Planks where a path crosses, and here and there besides, so a stream is never in anyone's way.
    const trodden = new Set(paths.flat().map((c) => at(...c)))
    this.planks = rooms.map((r) => r.run.map((c, k) => (trodden.has(at(...c)) || k % 4 === 2 ? k : -1)).filter((k) => k >= 0))
    this.posts = [...paths.slice(this.plan.outside).map((p) => p[p.length >> 1]), ...rooms.flatMap((r) => r.homes.map(([x, y]): Cell => [x, Math.min(H - 1, y + 2)]))].filter((c, k, all) => c && this.zone[at(...c)] && all.findIndex((o) => o && o[0] === c[0] && o[1] === c[1]) === k)
    // The first to be laid out on a tile keeps it.
    this.things.clear()
    this.spots.clear()
    const own = (id: string, cells: Cell[], spot: Cell) => this.own(id, cells, spot)
    v.plots.forEach((p, n) => own(`h${n}`, [...HOUSE.map(([a, b]): Cell => [p.x + a, p.y + b]), ...p.yard.map((o): Cell => [o.x, o.y])], [p.x, Math.min(H - 1, p.y + 2)]))
    v.farms.forEach((f, n) => own(`f${n}`, f.cells, f.cells[f.cells.length >> 1]))
    v.roads.forEach((r, n) => this.stretch(`r${n}`, r))
    this.paced = 0
    own('y', v.graves, v.graves[0])
    // Three rafts, on whatever dry ground is nearest once there's a lake in the middle.
    const taken = new Set([...v.plots.flatMap((p) => [...HOUSE, [0, 2]].map(([a, b]) => at(p.x + a, Math.min(H - 1, p.y + b)))), ...rooms.flatMap((r) => r.homes.flatMap(([x, y]) => [...HOUSE, [0, 2]].map(([a, b]) => at(x + a, Math.min(H - 1, y + b)))))])
    const beds: { cells: Cell[]; far: number }[] = []
    for (let y = TOP + 1; y < H - 1; y++) for (let x = 0; x < W - 2; x++) {
      const cells = [0, 1, 2, 3, 4, 5].map((k): Cell => [x + (k % 3), y + Math.floor(k / 3)])
      if (cells.every((c) => this.plan.lake(c[0] + 0.5, c[1] + 0.5) > 0.6 && !taken.has(at(...c)))) beds.push({ cells, far: Math.hypot(x + 1 - main[0].x, (y - main[0].y) * 1.4) })
    }
    this.rafts = []
    for (const o of beds.sort((a, b) => a.far - b.far)) if (this.rafts.length < 18 && o.cells.every(([x, y]) => this.rafts.every(([a, b]) => Math.abs(a - x) > 2 || Math.abs(b - y) > 2))) this.rafts.push(...o.cells)
  }
  private own(id: string, cells: Cell[], spot: Cell) { this.spots.set(id, spot); for (const c of cells) if (!this.things.has(at(...c))) this.things.set(at(...c), id) }
  private stretch(id: string, cells: Cell[]) { for (let k = 0; k < cells.length; k += SWEEP) { const some = cells.slice(k, k + SWEEP); this.own(`${id}.${k}`, some, some[some.length >> 1]) } }
  /** How many of the paths there are have been counted among those things. */
  private paced = 0
  protected hearth() { return this.plan }
  protected left(v: Valley) { return v.polluted!.left }
  protected urgent(what?: What) { return what === 'mend' || what === 'raft' || what === 'plant' }
  /** When days go by in seconds they hurry, or they'd never get everything done between one trip and the next. */
  update(v: Valley, dt: number) { super.update(v, this.slow === 1 ? dt * 1.5 : dt) }
  protected eager(what: What) { return what === 'patch' ? 12 : what === 'scrub' ? -5 : super.eager(what) }
  protected idle() { return false }
  protected most(v: Valley): number { return v.phase === 'gold' || v.phase === 'flood' ? 36 : v.phase === 'after' ? 28 : 30 }
  /** Nobody idles on a doorstep that's out in it, if there's a better one. */
  protected doors(v: Valley): Cell[] { const all = super.doors(v); const good = all.filter((c) => !this.foul[at(...c)]); return good.length ? good : all }
  protected extra(): Cell[] { return this.plan.rooms.flatMap((r, k) => r.homes.flatMap(([x, y], n): Cell[] => (this.done.has(homeKey(k, n)) ? [[x, Math.min(H - 1, y + 2)]] : []))) }
  /** Before there's a cabin, beside the spring. */
  protected shelter(): Cell[] { return SIDES.map(([a, b]): Cell => [this.plan.pot[0] + a, this.plan.pot[1] + b]).filter(([x, y]) => x >= 0 && x < W && y < H && this.foot[at(x, y)]) }
  /** Nobody goes back to the houses outside once they've moved in under the glass. */
  protected built(v: Valley) { const all = super.built(v); const kept = all.filter((h) => !h.worn); return kept.length ? kept : all }

  // ---- Which part of the bubble is finished ---------------------------------------
  closed(k: number) { return this.bricks[k].every((_, n) => this.done.has(brickKey(k, n))) }
  glazed(k: number) { let n = 0; while (n < PANES && this.done.has(paneKey(k, n))) n++; return n / PANES }
  joined(k: number) { return this.done.has(joinKey(k)) }
  opened(k: number) { return this.done.has(openKey(k)) }
  dug(k: number) { return this.plan.rooms[k].run.every((_, n) => this.done.has(runKey(k, n))) }
  /** Is this spot under finished glass? */
  indoors(v: Valley, w: { x: number; y: number }) { const z = this.zone[at(Math.max(0, Math.min(W - 1, Math.round(w.x))), Math.max(TOP, Math.min(H - 1, Math.round(w.y))))]; return !this.broken && ((z === 1 && sealed(v)) || (z > 1 && !!this.one[z - 2])) }

  protected bars(i: number, j: number) {
    const [a, b] = [this.zone[i], this.zone[j]]
    if (a === b || this.broken) return false
    const stands = (z: number) => (z === 0 ? false : z === 1 ? this.walled : this.shut[z - 2])
    if (a && b) return !stands(a) || !stands(b) ? stands(a) || stands(b) : false
    if (!stands(a || b)) return false
    const [p, q] = this.plan.gate.map((c) => at(...c))
    return !((i === p && j === q) || (i === q && j === p))
  }

  private blocked(w: Walker) {
    const tile = (x: number, y: number) => (x < 0 || x > W - 1 || y > H - 1 ? -1 : at(Math.round(x), Math.max(TOP, Math.round(y))))
    let from = tile(w.x, w.y)
    return w.path.some(([x, y]) => { const [i, j] = [from, tile(x, y)]; from = j; return i >= 0 && j >= 0 && i !== j && this.bars(i, j) })
  }

  // ---- The map as it is now ------------------------------------------------
  protected survey(v: Valley) {
    const { plan, foot, hot, pool } = this
    const p = v.polluted!
    foot.fill(0)
    hot.fill(0)
    pool.fill(0)
    this.walled = progress(v) >= WALL
    this.broken = p.jet > 0 || v.phase === 'after'
    this.shut = plan.rooms.map((_, k) => this.closed(k))
    this.one = plan.rooms.map((_, k) => this.joined(k))
    // Whoever was on their way when a wall went up has to go around.
    for (const w of this.workers) if (this.blocked(w)) this.drop(w)
    this.seenAt = this.soft
    // Deep snow keeps the poison down, and for once they can go anywhere.
    const safe = (this.safe = cover(v, this.soft) > 0.7)
    const high = surge(v, this.soft)
    for (let i = TOP * W; i < N; i++) {
      const [x, y] = [i % W, Math.floor(i / W)]
      this.foul[i] = poison(v, x + 0.5, y + 0.5, this.soft, this.arrives[i]) > 0 && !(safe && !this.roofed(i)) ? 1 : 0
      if (v.standing.some((o) => ring(o, x, y) === 0) || (high > 0 && tide(v, x + 0.5, y + 0.5) < high + 0.06)) continue
      foot[i] = 1
      if (pooled(v, x, y)) { foot[i] = 0; pool[i] = 1 }
    }
    this.grass = plan.sites.map(() => [])
    this.lawn = []
    const wet = (c: Cell) => { foot[at(...c)] = 0; pool[at(...c)] = 1 }
    plan.pond.forEach(wet)
    plan.rooms.forEach((r, k) => {
      if (this.opened(k)) wet(r.spring)
      if (this.dug(k)) r.run.forEach((c, n) => { if (!this.done.has(plankKey(k, n))) wet(c) })
    })
    this.rafts.forEach((c, k) => { if (this.done.has(raftKey(k))) { foot[at(...c)] = 1; pool[at(...c)] = 0 } })
    if (this.done.has(KILN)) foot[at(...plan.kiln)] = 0
    const wall = ([x, y]: Cell) => { for (const [a, b] of HOUSE) foot[at(x + a, y + b)] = 0 }
    for (const h of v.houses) if (this.house(houseKey(h.plot, h.since)) === 1) wall([v.plots[h.plot].x, v.plots[h.plot].y])
    plan.rooms.forEach((r, k) => r.homes.forEach((c, n) => { if (this.done.has(homeKey(k, n))) wall(c) }))
    if (p.flows.length) {
      const [now, soon] = [lava(v, this.soft).hot, lava(v, this.soft + 2.5).hot]
      for (let i = TOP * W; i < N; i++) { if (now[i] >= 0) hot[i] = 1; if (now[i] >= 0 || soon[i] >= 0) foot[i] = 0 }
    }
    for (let i = TOP * W; i < N; i++) if (foot[i] && !this.foul[i]) {
      const c: Cell = [i % W, Math.floor(i / W)]
      this.lawn.push(c)
      if (this.zone[i] !== 1) plan.sites.forEach((o, k) => { if (Math.hypot(c[0] + 0.5 - o.x, (c[1] + 0.5 - o.y) * 1.35) < o.size + 0.3) this.grass[k].push(c) })
    }
  }
  /** Is there glass over this tile, or a wall to keep the drifts out? */
  roofed(i: number) { const z = this.zone[i]; return !this.broken && ((z === 1 && this.walled) || (z > 1 && this.shut[z - 2])) }
  /** The poison creeps, waves come and go, and the lake sinks. */
  protected shifted(v: Valley) {
    const p = v.polluted!
    return this.safe !== cover(v, this.soft) > 0.7 || this.walled !== progress(v) >= WALL || Math.abs(this.soft - this.seenAt) > (p.wave || p.flows.length ? 0.5 : v.phase === 'after' || v.phase === 'flood' ? 2 : 4)
  }

  // ---- What the poison does to them ----------------------------------------
  /** They're slower than anyone else, with so much time spent getting better. */
  protected patience = 2.5
  /** Around it rather than through it, unless that's a very long way. */
  protected toll(i: number) { return this.foul[i] ? 6 : 0 }
  protected weak(w: Walker) { return (this.poison.get(w.who) ?? 0) > 0.75 }
  /** How sick it has made somebody, from 0 to 1. */
  poisoned(id: number) { return this.poison.get(id) ?? 0 }
  private under(w: Walker) { const i = at(Math.max(0, Math.min(W - 1, Math.round(w.x))), Math.max(TOP, Math.min(H - 1, Math.round(w.y)))); return this.foul[i] === 1 }
  /** It builds up while they're out in it, and goes again on the grass or indoors. */
  private breathe(v: Valley, dt: number) {
    const stray = v.polluted!.stray
    const easy = Math.min(this.slow, 15)
    const out = new Set<number>()
    for (const w of this.workers) {
      out.add(w.who)
      const was = this.poison.get(w.who) ?? 0
      if (stray?.id === w.who) { this.astray(v, w, was); continue }
      const foul = !w.hidden && this.under(w)
      const resting = w.job?.what === 'rest' && w.working
      const now = foul ? Math.min(0.96, was + dt / ((w.path.length ? 16 : 12 * Math.min(this.slow, 60)) * (v.phase === 'gold' ? 2.5 : 1))) : Math.max(0, was - dt / ((resting || w.hidden ? 5 : 20) * easy))
      this.poison.set(w.who, now)
      if (resting && now < 0.03) w.busy = 0
      // Too sick to go on: whatever they were doing has to wait.
      if (foul && now > (resting ? 0.1 : SICK) && !w.going && (resting || w.job?.what !== 'rest') && w.ablaze === undefined && !w.bucket) { this.drop(w); this.recover(w) }
    }
    for (const [id, was] of this.poison) if (!out.has(id)) { if (was > 0.01) this.poison.set(id, was - dt / (14 * easy)); else this.poison.delete(id) }
  }
  /** To the nearest grass with room on it, to sit until it has passed. */
  private recover(w: Walker) {
    const taken = new Set(this.workers.filter((o) => o !== w && o.job).map((o) => at(o.job!.x, o.job!.y)))
    const near = this.lawn.filter((c) => !taken.has(at(...c))).map((c): [Cell, number] => [c, Math.hypot(c[0] - w.x, c[1] - w.y) + noise('sit', w.who, c[0], c[1]) * 2.5]).sort((a, b) => a[1] - b[1]).slice(0, 4)
    return near.some(([c]) => this.task(w, 'rest', c, 60 * Math.min(this.slow, 15), true))
  }
  /** Someone has gone too far. They get worse with every step, and then they fall. */
  private astray(v: Valley, w: Walker, was: number) {
    const { from } = v.polluted!.stray!
    this.poison.set(w.who, Math.max(was, Math.min(1, (this.soft - from) / FALLS)))
    w.hidden = w.leaving = false
    if (w.job?.what === 'lost') { if (this.soft > from + FALLS - 1 && w.path.length) { w.path = []; w.job.x = Math.round(w.x); w.job.y = Math.round(w.y) } return }
    this.drop(w)
    w.load = undefined
    const far = this.edgeOut(w)
    if (far) this.task(w, 'lost', far, 9e5, true)
  }
  /** Bad ground a good way from any grass, but near enough to get to. */
  private edgeOut(w: Walker): Cell | null {
    let best: [Cell, number] | null = null
    for (let i = (TOP + 1) * W; i < N - W; i++) if (this.foul[i] && this.foot[i]) {
      const c: Cell = [i % W, Math.floor(i / W)]
      const score = Math.min(5, this.lawn.reduce((m, o) => Math.min(m, Math.abs(o[0] - c[0]) + Math.abs(o[1] - c[1])), 9)) - Math.abs(Math.hypot(c[0] - w.x, c[1] - w.y) - 7) * 0.5 + noise('far', w.who, i)
      if (!best || score > best[1]) best = [c, score]
    }
    return best && best[0]
  }
  /** One pail after another, from the spring to whichever patch needs it most. */
  private carry(v: Valley, w: Walker): boolean {
    const { patches } = v.polluted!
    if (!patches || w.ill || (v.phase !== 'grow' && v.phase !== 'build')) return false
    const need = patches.map((p, k) => (kept(p) && this.grass[k].length ? 1 + (1 - p.life) * 4 : 0))
    const on = (k: number) => this.workers.filter((o) => o !== w && (o.job?.what === 'draw' || o.job?.what === 'water' || o.load === 'pail') && o.job?.cap === k).length
    const most = need.map((n, k) => [n - on(k), k]).sort((a, b) => b[0] - a[0])[0]
    if (!most) return false
    const [short, k] = most
    if (w.load === 'pail') { if (need[k] > 0 && this.task(w, 'water', this.pick(this.grass[k], w, 'pour'), 1.8, false, undefined, k)) return true; w.load = undefined; return false }
    if (short <= 0 || this.workers.filter((o) => o.job?.what === 'draw' || o.job?.what === 'water' || o.load === 'pail').length >= Math.max(1, this.workers.length * 0.4)) return false
    return this.task(w, 'draw', this.pick(this.plan.pond, w, 'well'), 0.7, false, undefined, k)
  }

  // ---- Keeping things clean ------------------------------------------------
  /** How dirty whatever is on this tile is, from 0 to 1. Whatever nobody made has long been full of it. */
  grime(i: number) { const id = this.things.get(i); return id === undefined ? 1 : (this.dirt.get(id) ?? 0) * (id === 'y' ? 0.4 : 1) }
  /** Everything that has been made, and is out where it can get dirty. */
  private made(v: Valley): string[] {
    const out: string[] = []
    // Only what leads to a house is worth keeping clean.
    const trails = (v.trails ?? []).filter((t) => t.cells.length && t.to[0] === 'h')
    for (const t of trails.slice(this.paced)) this.stretch(`p${t.to}`, t.cells)
    this.paced = trails.length
    for (const h of v.houses) if (this.done.has(houseKey(h.plot, h.since))) {
      out.push(`h${h.plot}`)
    }
    for (const t of trails) for (let k = 0; k < t.cells.length; k += SWEEP) if (this.done.has(trailKey(t.to, k))) out.push(`p${t.to}.${k}`)
    v.roads.forEach((r, n) => { for (let k = 0; k < r.length; k += SWEEP) if (this.done.has(roadKey(n, k))) out.push(`r${n}.${k}`) })
    v.farms.forEach((f, n) => { if (f.opened !== null) out.push(`f${n}`) })
    if (v.yard.length) out.push('y')
    return out.filter((id) => this.spots.has(id))
  }
  protected drift(v: Valley, dt: number) {
    this.breathe(v, dt)
    const hours = Math.max(0, Math.min(3, this.soft - this.aired))
    if (hours < 0.2) { if (this.soft < this.aired) this.aired = this.soft; return }
    this.aired = this.soft
    const p = v.polluted!
    const rate = (1 + (raining(v) ? 3 : 0) + smoggy(v) * 2 + (p.wave ? 4 : 0)) / GRIMY
    const busy = new Set(this.workers.filter((w) => w.working && w.job?.what === 'scrub').map((w) => w.job!.key.split(':')[1]))
    for (const id of this.made(v)) {
      const was = this.dirt.get(id) ?? 0
      const lost = id[0] === 'f' && v.farms[Number(id.slice(1))].weeds
      const [x, y] = this.spots.get(id)!
      // The air is bad everywhere out there, even over the grass.
      const airy = this.zone[at(x, y)] === 1 || !(this.soft - v.founded! > this.arrives[at(x, y)]) ? -0.1 : 0
      const far = airy || (lost ? 0.03 : busy.has(id) ? 0 : (rate * (this.foul[at(x, y)] ? 1 : 0.55) * (0.8 + noise('grime', id) * 0.5)) / (/[hf]/.test(id) ? 1 : TRODDEN))
      this.dirt.set(id, Math.max(0, Math.min(1, was + far * hours)))
    }
    // It comes off as they scrub.
    for (const id of busy) this.dirt.set(id, Math.max(0, (this.dirt.get(id) ?? 0) - (this.slow > 1 ? 0.7 : 0.16) * hours))
  }
  /** Coming back to it, everything is somewhere between clean and dirty. */
  protected settle(v: Valley, jump: boolean) {
    this.aired = v.hour
    if (!jump) return
    this.poison.clear()
    this.dirt.clear()
    const kept = v.phase === 'grow' || v.phase === 'build'
    for (const id of this.made(v)) if (this.foul[at(...this.spots.get(id)!)]) this.dirt.set(id, !kept || (id[0] === 'f' && v.farms[Number(id.slice(1))].weeds) ? 1 : noise(v.seed, 'dirt', id, Math.floor(v.hour / GRIMY)) * 0.7)
  }
  protected finish(j: Task) {
    super.finish(j)
    if (j.what !== 'scrub') return
    const id = j.key.split(':')[1]
    this.dirt.set(id, 0)
    this.washes.set(id, (this.washes.get(id) ?? 0) + 1)
  }
  /** The dirtiest few. */
  private grimy(v: Valley) {
    return this.made(v).filter((id) => (this.dirt.get(id) ?? 0) > 0.62 && !(id[0] === 'f' && v.farms[Number(id.slice(1))].weeds) && this.foot[at(...this.spots.get(id)!)]).sort((a, b) => this.dirt.get(b)! - this.dirt.get(a)!).slice(0, 9)
  }

  // ---- What there is to do -------------------------------------------------
  protected wanted(v: Valley, past = false): Task[] {
    const out: Task[] = []
    const { plan } = this
    const p = v.polluted!
    const add = (what: What, key: string, [x, y]: Cell, takes: number, on = false, room = -1) => {
      if (this.done.has(key)) return false
      out.push({ key, x, y, takes, what, on, perch: what === 'pane' ? this.spot(room) ?? undefined : undefined })
      return true
    }
    const some = (list: [What, string, Cell, number][], most: number) => { let n = 0; for (const [what, key, c, takes] of list) if (past || n < most) { if (add(what, key, c, takes)) n++ } else break }
    const golden = v.phase !== 'grow' && v.phase !== 'build'
    if (p.drains === null && v.phase === 'after') { some(this.rafts.map((c, k) => ['raft', raftKey(k), c, 0.6]), 8); if (!past) return out }
    const graves = () => v.yard.forEach((_, k) => add('grave', graveKey(k), v.graves[k], 1))
    if (p.hole && (past ? v.hour > p.hole.hour + 26 : this.soft > p.hole.hour + 3)) add('mend', mendKey(p.hole.hour), this.foot2([p.hole.x, p.hole.y], 0), 3)
    if (v.phase === 'flood' && !past) return out
    if (famished(v) && !past) { graves(); return out }
    if ((raging(v) || choking(v) > 0.4) && !past) return out
    if (v.fell !== null && (golden || v.hour > v.fell + 8)) add('kiln', KILN, plan.kiln, 2)
    if (v.fell !== null) some(v.rubble.slice(0, golden ? v.rubble.length : cleared(v)).map((c) => ['clear', clearKey(at(...c)), c, 0.5]), 7)
    if (v.phase !== 'grow') v.roads.forEach((r, n) => some(r.map((c, k) => ['road', roadKey(n, k), c, 0.4]), 4))
    for (const h of v.houses) {
      if (h.mended) add('patch', roofKey(h.plot, h.mended), [v.plots[h.plot].x, Math.min(H - 1, v.plots[h.plot].y + 2)], 2.5, true)
      const q = v.plots[h.plot]
      const door: Cell = [q.x, Math.min(H - 1, q.y + 2)]
      add('house', houseKey(h.plot, h.since), door, 3, true)
      if (golden && h.worn && !past) continue
      if (!h.worn && v.again) add('patch', patchKey(h.plot, v.again), door, 2, true)
      if (this.done.has(houseKey(h.plot, h.since)) || past) for (const o of p.roofs) if (o.plot === h.plot && o.hour > h.since) add('patch', roofKey(o.plot, o.hour), door, 1.5, true)
    }
    some(laying(v, (key) => past || this.done.has(key)).map(([key, c]) => ['path', key, c, 0.3]), 5)
    v.farms.forEach((f, n) => { if (f.opened !== null && (!f.weeds || past)) some(f.cells.slice(0, Math.floor((v.hour - f.opened) / 3) + 1).map((c, k) => ['field', fieldKey(n, k), c, 0.8]), 2) })
    graves()
    if (!golden) p.patches?.forEach((o, k) => { if (o.planted !== null && (!past || v.hour > o.planted + ROOTS / 2)) seedbed(v, k).forEach((c, n) => add('plant', plantKey(k, o.planted!, n), c, 0.8)) })
    if (!golden && !past && !raining(v)) for (const id of this.grimy(v)) add('scrub', `s:${id}:${this.washes.get(id) ?? 0}`, this.spots.get(id)!, 1.2)
    if (v.phase === 'gold' || past) this.expand(v, past, add, some)
    return out
  }
  /** One geyser at a time: it's opened, walled in, glazed, and then joined to what's already there. */
  private expand(v: Valley, past: boolean, add: (what: What, key: string, c: Cell, takes: number, on?: boolean, room?: number) => boolean, some: (list: [What, string, Cell, number][], most: number) => void) {
    const late = v.phase === 'flood' || v.phase === 'after'
    v.polluted!.wakes.forEach((from, k) => {
      if (!late && (v.rings < from || (k > 0 && this.glazed(k - 1) < 1 && !past))) return
      const r = this.plan.rooms[k]
      add('open', openKey(k), r.spring, 1.5)
      if (!past && !this.opened(k)) return
      if (!past && v.rings < from + 0.15) return
      some(this.bricks[k].map((c, n) => ['brick', brickKey(k, n), c, 0.3]), 12)
      if (!past && !this.closed(k)) return
      for (let n = 0, open = 0; n < PANES && (past || open < 6); n++) if (add('pane', paneKey(k, n), this.foot2(this.spot(k) ?? [this.bricks[k][n % this.bricks[k].length][0], 0], k + 1), 0.9, false, k)) open++
      if (!past && this.glazed(k) < 1) return
      add('join', joinKey(k), this.seam(k), 1.2)
      if (!past && !this.joined(k)) return
      some(this.planks[k].map((n) => ['bridge', plankKey(k, n), r.run[n], 0.5]), 4)
      some(r.run.map((c, n) => ['dig', runKey(k, n), c, 0.4]), 6)
      r.homes.forEach(([x, y], n) => add('raise', homeKey(k, n), [x, Math.min(H - 1, y + 2)], 3, true))
      if (k === this.plan.rooms.length - 1) some(this.posts.map((c, n) => ['lantern', lampKey(n), c, 0.5]), 3)
      some(r.bed.map((c, n) => ['field', bedKey(k, n), c, 0.8]), 2)
    })
  }
  /** Where to stand below something high up, given in tiles. */
  private foot2([x]: [number, number], part: number): Cell { const all = this.feet[part]?.length ? this.feet[part] : [this.plan.gate[0]]; return all.reduce((a, b) => (Math.abs(b[0] + 0.5 - x) * 3 - b[1] < Math.abs(a[0] + 0.5 - x) * 3 - a[1] ? b : a)) }
  /** Where a room touches the first bubble. */
  private seam(k: number): Cell { const [run] = [this.plan.rooms[k].run]; return run.find((c) => this.zone[at(...c)] === 2 + k) ?? this.plan.rooms[k].spring }

  // ---- Everyday life -------------------------------------------------------
  protected shelters(v: Valley, w: Walker) { return raining(v) && v.polluted!.stray?.id !== w.who && !this.indoors(v, w) && this.soft > v.polluted!.rain!.from + 0.5 && !this.urgent(w.job?.what) }
  asleep(v: Valley, id: number) { return v.polluted!.stray?.id !== id && !(v.phase === 'after' && v.polluted!.drains === null) && super.asleep(v, id) }
  /** Bushes with clean berries on them. */
  up(v: Valley): number[] { void v; return this.plan.growth.map((_, k) => k).filter((k) => { const g = this.plan.growth[k]; const i = at(Math.floor(g.x), Math.min(H - 1, Math.floor(g.y))); return g.bush && !this.foul[i] && this.foot[i] === 1 && !this.picked.has(k) }) }
  protected plant(k: number): Cell { const g = this.plan.growth[k]; return [Math.floor(g.x), Math.min(H - 1, Math.floor(g.y))] }

  protected choose(v: Valley, w: Walker, luck: number) {
    const p = v.polluted!
    if (v.phase === 'after' && p.drains === null) {
      // Onto the rafts, before the water gets there.
      const dry = this.rafts.filter((_, k) => this.done.has(raftKey(k)))
      if (this.work(w)) return
      if (dry.length && this.task(w, 'queue', this.pick(dry, w, 'raft'), 8 + luck * 20, true)) return
      w.busy = 2
      return
    }
    if (this.night(v, w, luck)) return
    if (w.load === 'stone' || w.load === 'glass' || w.load === 'sand') { this.deliver(v, w); return }
    if (w.load === 'pail' && this.carry(v, w)) return
    // Not out again before they're better.
    if ((this.poison.get(w.who) ?? 0) > SHAKY && this.lawn.length && this.recover(w)) return
    // There's always somebody at the pit while there's something to build.
    const busy = hauling(v) || (v.phase === 'gold' && this.raising() >= 0 && !p.wave && !raining(v))
    const cutters = this.workers.filter((o) => o !== w && (o.job?.what === 'cut' || (o.load && /stone|sand|glass/.test(o.load)))).length
    if (busy && !w.ill && (luck < 0.4 || !cutters) && cutters < Math.min(9, Math.ceil(living(v).length / 10)) && (v.fell === null || this.done.has(KILN)) && this.task(w, 'cut', this.plan.pit, 2.5)) return
    // About half of them see to what's waiting first, so the grass never takes everyone.
    if (luck < 0.55 ? this.work(w) || this.carry(v, w) : this.carry(v, w) || this.work(w)) return
    if (this.scrape(v, w, luck)) return
    // Where a clean geyser has turned the ground green, there's something to gather while it lasts.
    const fresh = p.gush.filter((g) => this.soft > g.from + 8 && this.soft < g.from + 60)
    if (fresh.length && luck < 0.45 && !w.ill && !p.wave && !raining(v)) {
      const g = fresh[Math.floor(luck * 97) % fresh.length]
      const spot: Cell = [Math.round(g.x + (noise('ga', this.clock, w.who) - 0.5) * g.size), Math.round(g.y + 1 + (noise('gb', this.clock, w.who) - 0.5) * g.size * 0.7)]
      if (spot[0] >= 0 && spot[0] < W && spot[1] > TOP && spot[1] < H && !this.foul[at(...spot)] && this.task(w, 'tend', spot, 3 + luck * 6)) return
    }
    // With a room to finish, nobody dawdles.
    const rest = this.raising() >= 0 ? 0.3 : 1
    const plots = v.farms.flatMap((f, n) => (f.opened !== null && !f.weeds ? f.cells.filter((c, k) => this.done.has(fieldKey(n, k)) && !this.foul[at(...c)]) : [])).concat(this.plan.rooms.flatMap((r, k) => r.bed.filter((_, n) => this.done.has(bedKey(k, n)))))
    if (plots.length && luck < 0.7 && !w.ill && this.task(w, 'tend', this.pick(plots, w, 'hoe'), this.slow > 1 ? (14 + luck * 40) * rest : 2 * rest)) return
    if (luck < 0.85 && this.task(w, 'warm', this.pick(this.plan.pond, w, 'bank'), (4 + luck * 9) * rest)) return
    if (this.task(w, 'stroll', this.pick(this.doors(v), w, 'door'), (1.5 + luck * 4) * rest, true)) return
    w.busy = 2
  }
  /** The room that's going up now, or -1. */
  raising() { return this.plan.rooms.findIndex((_, k) => this.opened(k) && !this.joined(k)) }
  /** Is it glass they need now, or still stone? */
  private glassy(v: Valley) { const k = this.raising(); return v.phase === 'gold' ? k >= 0 && this.closed(k) : progress(v) >= WALL }
  /** Sand to the fire, stone to the wall, and glass up a ladder to where it goes. */
  private deliver(v: Valley, w: Walker) {
    const o = v.old!
    if (w.load === 'sand') { const fire: Cell = v.fell === null ? [o.x + 4, Math.min(H - 1, o.y + 6)] : this.plan.kiln; if (this.task(w, 'melt', fire, 2.5)) return }
    else {
      const room = v.phase === 'gold' ? this.raising() : -1
      const perch = w.load === 'glass' ? this.spot(room) : null
      const to = perch ? this.foot2([perch[0] / 16, 0], room + 1) : this.near(this.feet[room + 1], w)
      if (this.task(w, 'stack', to, perch ? 4 : 1.2)) { if (perch) w.job!.perch = perch; return }
    }
    w.load = undefined
  }
  protected finished(v: Valley, w: Walker, j: Task) {
    if (j.what === 'stack' || j.what === 'water') w.load = undefined
    else if (j.what === 'draw') w.load = 'pail'
    else if (j.what === 'cut') w.load = this.glassy(v) ? 'sand' : 'stone'
    else if (j.what === 'melt') w.load = 'glass'
  }
}
