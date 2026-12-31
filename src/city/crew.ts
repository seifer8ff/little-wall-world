import { noise } from './rng'
import { H, SIZE, TOP, W, at, inLake, ring, type Cell, HOUSE, SIDES, inside } from './land'
import { door, given, rafts, type Golden } from './layout'
import { raging } from './blaze'
import type { Ways } from './brigade'
import { Folk, PACE, cellsWhere, farFrom, nearest, under, type Body, type Errand, type Post } from './folk'
import { lotOf } from './golden'
import { growth, lineAt, potAt, storeAt } from './home'
import { canalKey, clearKey, digKey, downKey, fenceKey, fieldKey, graveKey, houseKey, laneKey, palmKey, patchKey, raiseKey, relayKey, rescueKey, roadKey, spanKey, tornKey } from './keys'
import { OPEN as GROUND, PATH, way } from './steps'
import { Footing, laying } from './trails'
import { DAY, STONES, cleared, depth, famished, harsh, hauling, hunger, living, stormy, wet, type Valley } from './sim'

/** The people of the first age, among the dunes. */
export interface Worker extends Body {
  job: Job | null
  /** On the wonder's steps, or on a raft: a place of their own, in tiles, off the ground. */
  aloft?: boolean
  /** Which place on the steps is theirs, in the last flood. */
  perch?: number
  /** Buried up to the arm, until somebody digs them out. */
  held?: boolean
  /** Which raft they're lashing together. */
  raft?: number
}
export type What = 'reap' | 'cut' | 'stack' | 'mason' | 'mine' | 'dig' | 'fence' | 'palm' | 'rescue' | 'dump' | 'level' | 'strip' | 'clear' | 'grave' | 'lay' | 'raise' | 'road' | 'canal' | 'field' | 'house' | 'patch' | 'path' | 'bridge' | 'tend' | 'forage' | 'gather' | 'store' | 'fetch' | 'eat' | 'pick' | 'queue' | 'sit'
export interface Job extends Errand { what: What; /** Tiles of one long job, done one after another. */ cells?: Cell[]; /** When it was decided, for digging. */ hour?: number }

/** Work that nobody gets dusty from. */
const CLEAN: What[] = ['house', 'patch', 'raise', 'store', 'fetch', 'eat', 'pick', 'gather', 'queue', 'sit', 'forage']
/** Does what they're doing kick up dust? */
const dusty = (w: Worker) => !!w.job && !CLEAN.includes(w.job.what)
/** How much sooner some work is taken on, in tiles it's worth walking for it. */
const FIRST: Partial<Record<What, number>> = { rescue: 99, house: 5, raise: 5, road: 3, clear: 4, bridge: 9, patch: 3, dig: 1 }

export class Crew extends Folk<Worker> {
  protected ground(): Pick<Ways<Worker>, 'banks' | 'pools' | 'stands' | 'bears' | 'ice'> & Partial<Ways<Worker>> {
    return {
      banks: () => DRY.filter(([x, y]) => !this.pond(at(x, y)) && SIDES.some(([a, b]) => inside(x + a, y + b) && this.pond(at(x + a, y + b)))),
      pools: () => DRY.filter((c) => this.water.has(at(...c))).concat(LAKE),
      bears: () => true,
      stands: (i) => { const [x, y] = [i % W, Math.floor(i / W)]; return inside(x, y) && !this.pond(i) && !walled(this.now!, x, y) },
      ice: () => LAKE,
      waiting: () => this.jobs.reduce((n, j) => n + (j.what === 'dig' || this.taken.has(j.key) || this.done.has(j.key) ? 0 : 1), 0),
    }
  }
  /** Is there water here, besides what a flood brings? */
  pond(i: number) { return inLake(i % W, Math.floor(i / W)) || this.water.has(i) }
  /** Tiles of the golden city that somebody has laid. */
  private laid = new Set<number>()
  /** Rafts finished so far, in the order rafts() gives. */
  lashed = new Set<number>()
  /** How far up the sand ramp goes, in the same measure as the pyramid. Every basket of it is carried there. */
  ramp = 0
  /** Which tile somebody lies buried under, and whether the last one has been dug out. */
  trapped: number | null = null
  freed = true

  /** Has this old house been taken down? */
  stripped(plot: number) { return this.done.has(downKey(plot)) }
  /** Has this tile been made golden? */
  golden(i: number) { return this.laid.has(i) }

  /** The golden city, stretch by stretch. A house goes up once all the ground under it is laid. */
  private renewal(v: Valley, g: Golden, past = false): Job[] {
    const out: Job[] = this.shovel(v)
    this.undo(v)
    // Nobody builds while something burns.
    if (raging(v) && !past) return out
    if (this.ramp > 0) out.push({ key: `q${Math.ceil(this.ramp * LAYERS)}`, ...foot(v), takes: 1.4, what: 'level' })
    v.yard.forEach((_, k) => { if (!this.done.has(graveKey(k))) out.push({ key: graveKey(k), x: v.graves[k][0], y: v.graves[k][1], takes: 0.9, what: 'grave' }) })
    for (let i = 0; i < g.ring.length; i++) if (g.tiles[i] && v.rings > g.ring[i] + 0.5 && (g.ring[i] === 0 || given(v.standing, i % W, Math.floor(i / W)))) this.laid.add(i)
    // An old house is taken down before anything is laid where it stood.
    const up = new Set<number>()
    for (const h of v.houses) if (h.left !== undefined && !this.stripped(h.plot)) {
      const p = v.plots[h.plot]
      for (const [a, b] of HOUSE) up.add(at(p.x + a, p.y + b))
      out.push({ key: downKey(h.plot), x: door(p)[0], y: door(p)[1], takes: 1.6, what: 'strip' })
    }
    g.strips.forEach((s, n) => {
      if (s.ring > v.rings || this.done.has(`s${n}`) || s.cells.some((c) => up.has(at(...c)))) return
      out.push({ key: `s${n}`, x: s.cells[0][0], y: s.cells[0][1], takes: 0, what: 'lay', cells: s.cells })
    })
    for (const [i, hour] of v.broken ?? []) if (!this.laid.has(i) && !this.done.has(relayKey(i, hour))) out.push({ key: relayKey(i, hour), x: i % W, y: Math.floor(i / W), takes: 0, what: 'lay', cells: [[i % W, Math.floor(i / W)]] })
    const raise = (key: string, x: number, y: number, w: number) => {
      if (this.done.has(key)) return
      for (let k = 0; k < w * 2; k++) if (!this.laid.has(at(x + (k % w), y + Math.floor(k / w)))) return
      out.push({ key, x, y: Math.min(H - 1, y + 2), takes: 3, what: 'raise' })
    }
    g.things.forEach((o, n) => { if (o.what === 'palace') raise(raiseKey(n), o.x, o.y, 3) })
    for (const h of v.houses) if (lotOf(v, h.plot)) raise(houseKey(h.plot, h.since), v.plots[h.plot].x, v.plots[h.plot].y, 2)
    return out
  }
  /** What the water tore up is gone until somebody has laid it again. */
  private undo(v: Valley) { for (const [i, hour] of v.broken ?? []) if (!this.done.has(tornKey(i, hour))) { this.done.add(tornKey(i, hour)); this.laid.delete(i) } }
  /** Whoever is under the sand comes first, and then the sand itself. */
  private shovel(v: Valley): Job[] {
    const s = v.sand
    const out: Job[] = []
    if (!s) return out
    if (s.under) { const { i, hour } = s.under; for (const [k, [x, y]] of beside(v, i).entries()) if (!this.done.has(rescueKey(hour, k))) out.push({ key: rescueKey(hour, k), x, y, takes: 2.4, what: 'rescue' }) }
    for (const o of s.dug) { const cells = o.cells.filter((c) => !this.done.has(digKey(at(...c), o.hour))); if (cells.length) out.push({ key: `d${o.hour}:${at(...o.cells[0])}`, x: cells[0][0], y: cells[0][1], takes: 0, what: 'dig', cells, hour: o.hour }) }
    return out
  }
  /** What has been decided on that nobody has done yet. Things in a line are done in order. `past` is for what was done long ago. */
  private wanted(v: Valley, past = false): Job[] {
    // Nothing new is laid on ground that rubble still covers.
    const under = (this.covered = new Set(v.fell === null ? [] : v.rubble.map((c) => at(...c)).filter((i) => !this.done.has(clearKey(i)))))
    const out: Job[] = []
    const add = (what: What, key: string, [x, y]: Cell, takes: number) => {
      if (this.done.has(key)) return false
      out.push({ key, x, y, takes, what })
      return true
    }
    const line = (what: What, key: (k: number) => string, cells: Cell[], upTo: number, takes: number, gangs = 1) => {
      for (let k = 0, open = 0; k < cells.length && k < upTo && open < gangs; k++) if (!under.has(at(...cells[k])) && add(what, key(k), cells[k], takes)) open++
    }
    const s = v.sand
    const sand = this.shovel(v)
    out.push(...sand.filter((j) => j.what === 'rescue'))
    // Nobody has the strength to build, or the time while something burns. They still bury their dead.
    if ((famished(v) || raging(v)) && !past) { v.yard.forEach((_, k) => add('grave', graveKey(k), v.graves[k], 0.9)); return out }
    for (const h of v.houses) {
      const p = v.plots[h.plot]
      // One that stood there before is still there, with rubble up against it.
      if (!(past && h.since <= v.fell!) && (under.has(at(p.x, p.y)) || under.has(at(p.x + 1, p.y)) || under.has(at(p.x, p.y + 1)) || under.has(at(p.x + 1, p.y + 1)))) continue
      add('house', houseKey(h.plot, h.since), door(p), 3)
      if (!h.worn && !this.done.has(patchKey(h.plot, v.again)) && v.again) add('patch', patchKey(h.plot, v.again), door(p), 2)
    }
    if (s) {
      out.push(...sand.filter((j) => j.what === 'dig'))
      s.fences.forEach((f, n) => { line('fence', (k) => fenceKey(n, k), f.cells, 9, 0.9); if (past || this.done.has(fenceKey(n, f.cells.length - 1))) line('palm', (k) => palmKey(n, k), f.palms, 9, 0.8) })
    }
    let open = 0
    for (const [key, c] of laying(v, (key) => past || this.done.has(key))) if ((past || open < 4) && !under.has(at(...c)) && add('path', key, c, 0.15)) open++
    v.farms.forEach((f, n) => line('field', (k) => fieldKey(n, k), f.cells, f.opened === null ? 0 : (v.hour - f.opened) / 3, 0.45, 2))
    v.canals.forEach((c, n) => line('canal', (k) => canalKey(n, k), c, v.dug[n], 0.6))
    // Planks go over it as soon as there's water to cross.
    for (const [i, key] of this.spans(v)) if (this.done.has(canalKey(...key))) add('bridge', spanKey(i), [i % W, Math.floor(i / W)], 0.6)
    if (v.fell !== null) {
      let k = 0
      for (const row of v.heaps) {
        k += row.length
        if (k > cleared(v) + 5) break
        const key = `z${at(...row[0])}`
        if (!this.done.has(key)) out.push({ key, x: row[0][0], y: row[0][1], takes: 0.5, what: 'clear', cells: row })
      }
    }
    v.yard.forEach((_, k) => add('grave', graveKey(k), v.graves[k], 0.9))
    if (v.phase === 'build' || v.stones > 0) v.roads.forEach((r, n) => line('road', (k) => roadKey(n, k), [...r].reverse(), 99, 0.25, 2))
    const n = v.houses.length
    if (n >= 10) line('road', (k) => laneKey(at(...v.lanes[k])), v.lanes, v.quarter === null ? (n - 9) * 9 : 999, 0.25, 3)
    return out
  }

  catchUp(v: Valley, golden: Golden | null = null) {
    this.reset(v)
    this.ramp = v.phase === 'build' ? v.stones / STONES : 0
    this.setDown = []
    if (hunger(v) > 0.3) { const wild = this.wild(v); for (const c of wild.slice(0, Math.round(wild.length * hunger(v) * 0.6))) this.picked.add(at(...c)) }
    if (golden) for (let more = this.renewal(v, golden, true); more.length; more = this.renewal(v, golden, true)) for (const j of more) this.finish(j)
    for (let more = this.wanted(v, true); more.length; more = this.wanted(v, true)) for (const j of more) { this.done.add(j.key); if (j.what === 'clear' || j.what === 'dig') for (const c of j.cells!) this.tread(j, c) }
    this.snowfolk.skip(v)
    this.woodfolk.skip(v)
  }

  /** Canals, moats and pools that have been dug, which people walk around, and canals with nothing over them yet. */
  private water = new Set<number>()
  private ditch = new Set<number>()
  /** Ground that rubble still lies on. */
  private covered = new Set<number>()
  /** Where there's a path underfoot. */
  private footing = new Footing()
  /** Where planks go over a canal: wherever a path or a road crosses it, and here and there besides, so that it's never much out of anyone's way. */
  private spans(v: Valley): Map<number, [number, number]> {
    const out = new Map<number, [number, number]>()
    if (!v.dug.some(Boolean)) return out
    const over = new Set([...(v.trails ?? []).flatMap((t) => t.cells), ...(v.phase === 'grow' ? [] : v.roads.flat()), ...(v.houses.length >= 10 ? v.lanes : [])].map((c) => at(...c)))
    v.canals.forEach((c, n) => c.forEach((t, k) => { if (k < v.dug[n] && !inLake(...t) && (over.has(at(...t)) || k % 6 === 4)) out.set(at(...t), [n, k]) }))
    return out
  }
  private survey(v: Valley) {
    this.footing.look(v, (key) => this.done.has(key))
    for (const i of this.ditch) this.water.delete(i)
    this.ditch.clear()
    v.canals.forEach((c, n) => c.forEach((t, k) => { if (k < v.dug[n] && this.done.has(canalKey(n, k)) && !this.done.has(spanKey(at(...t))) && !this.laid.has(at(...t))) { this.ditch.add(at(...t)); this.water.add(at(...t)) } }))
  }

  /** Everything that can still be picked, nearest the houses first. */
  private wild(v: Valley): Cell[] {
    const homes = v.houses.map((h) => v.plots[h.plot])
    if (!homes.length) return []
    const lived = new Set(v.houses.filter((h) => v.hour - h.since > 2 * DAY).map((h) => h.plot))
    return growth(v).filter(({ cell, canal, plot }) => (plot === undefined || lived.has(plot)) && !this.picked.has(at(...cell)) && (!canal || this.done.has(canalKey(...canal))) && !deep(v, ...cell))
      .map(({ cell }) => ({ cell, far: homes.reduce((m, p) => Math.min(m, Math.hypot(p.x + 0.5 - cell[0], p.y + 0.5 - cell[1])), 99) }))
      .sort((a, b) => a.far - b.far).map((o) => o.cell)
  }
  protected step(v: Valley, plot: number): Cell { return door(v.plots[plot]) }
  protected doors(v: Valley): Cell[] { const all = this.built(v).map((h) => this.step(v, h.plot)); return all.length ? all : [this.step(v, 0)] }
  protected line(v: Valley) { return lineAt(v) }
  protected ripe(v: Valley) { return super.ripe(v).filter((c) => !deep(v, ...c)) }
  protected front(v: Valley, w: Worker): Cell | null { const o = storeAt(v); return o && [o.x + Math.floor(noise('front', w.who, this.clock) * o.w), Math.min(H - 1, o.y + o.h)] }
  /** One of the few doors nearest the store. */
  protected table(v: Valley, w: Worker): Cell { const { x, y } = storeAt(v)!; return this.pick(this.doors(v).sort((a, b) => farFrom({ x, y }, a) - farFrom({ x, y }, b)).slice(0, 6), w, 'eats') }
  protected stoop(v: Valley, w: Worker): Cell {
    const [x, y] = this.step(v, (v.houses.find((h) => h.plot === living(v).find((p) => p.id === w.who)?.home) ?? v.houses[0]).plot)
    return [x + (w.who % 2 && x + 1 < W && !inLake(x + 1, y) ? 1 : 0), y]
  }
  protected supply(v: Valley, w: Worker): boolean {
    const from = [this.ripe(v), growth(v).filter((o) => o.berries).map((o) => o.cell).filter((c) => !this.picked.has(at(...c)) && !wet(v, at(...c)))].find((l) => l.length)
    return !!from && this.task(w, 'gather', this.pick(from, w, 'from'), 1)
  }
  protected forage(v: Valley, w: Worker): boolean {
    const claimed = new Set(this.workers.flatMap((o) => (o.job?.what === 'pick' ? [at(o.job.x, o.job.y)] : [])))
    const near = this.wild(v).filter((c) => !claimed.has(at(...c))).slice(0, 8)
    return near.length > 0 && this.task(w, 'pick', nearest(near, w), 0.9)
  }
  protected tilled(farm: number, k: number) { return !this.city && super.tilled(farm, k) }
  /** Roads that stone comes along now: those that have been led all the way to the rock, as long as anybody's building with it. */
  private working(v: Valley): number[] { return hauling(v) || (this.city && v.rings < this.city.last) ? v.roads.flatMap((r, n) => (this.done.has(roadKey(n, r.length - 1)) && !wet(v, at(...r[0])) && !this.golden(at(...r[0])) ? [n] : [])) : [] }
  /** Where stone is set down along a road: at the wonder, or in golden times at the edge of what's been laid. */
  end(road: Cell[]): Cell { const k = road.findIndex((c) => this.golden(at(...c))); return road[Math.max(0, k < 0 ? road.length - 1 : k - 1)] }
  /** Stone that was set down on the way when people were too hungry, or the weather was too bad, to go on. */
  setDown: Cell[] = []
  /** Brings stone along the roads, and up the ramp if there is one. */
  private carry(v: Valley, w: Worker): boolean {
    const roads = this.working(v)
    if (w.load === 'stone') {
      if (!roads.length) { if (!this.city) this.setDown.push([Math.round(w.x), Math.round(w.y)]); w.load = undefined; return false }
      const up = !this.city && this.ramp > 0
      const { x, y } = foot(v)
      return this.handOver(w, up ? [[x, y]] : roads.map((n) => this.end(v.roads[n])), up ? 2 + this.ramp * 20 : 1.2)
    }
    return this.cart(w, this.setDown.length ? this.setDown : roads.map((n) => v.roads[n][0]), Math.min(this.city ? 9 : 7, Math.ceil(living(v).length / 13)))
  }
  protected stations(v: Valley): Post[] {
    const cut = this.working(v).flatMap((n): Post[] => [0, 1].map((side) => ({ what: 'mine', post: n * 2 + side, from: [v.roads[n][0]] })))
    return [...this.masons(v, (i) => !walled(v, i % W, Math.floor(i / W)) && !this.pond(i)), ...cut]
  }
  protected wakeful(v: Valley) { return drowning(v) }
  protected hides(v: Valley) { return stormy(v) || harsh(v) > 0.72 }
  protected most(v: Valley) { return v.phase === 'gold' ? 46 : v.fell !== null && v.quarter === null ? 26 : v.phase === 'build' ? 28 : 18 }
  // What's under water waits until it isn't, and sand lies there until somebody has really dug it up.
  protected open(v: Valley, j: Job) { return !deep(v, j.x, j.y) && (j.what !== 'dig' || this.spare()) }
  protected waits(v: Valley, j: Job) { return j.what === 'dig' || deep(v, j.x, j.y) || !this.woodfolk.ready(v, j.what) }
  /** There's more to do than dig. */
  private spare() { return this.workers.filter((o) => o.job?.what === 'dig' || o.load === 'sand').length < this.workers.length * 0.4 }
  protected fine(v: Valley) { return !stormy(v) && !raging(v) && super.fine(v) }
  protected rush(j: Job) { return j.what === 'dig' && this.ditch.has(at(j.x, j.y)) ? 9 : FIRST[j.what] ?? 0 }

  protected go(w: Worker, to: Cell): boolean { return this.walk(this.now!, w, to) }
  /** Finds a way on foot. False if there isn't one. */
  private walk(v: Valley, w: Worker, to: Cell, swim = false, through = false): boolean {
    const start = under(w)
    const goal = at(...to)
    // Around the flames, unless there's no other way.
    const hot = this.brigade.hot[start] || through ? null : this.brigade.hot
    const path = way(start, to, (i) => i === goal, (_, i) => {
      if (i === goal) return GROUND
      const [x, y] = [i % W, Math.floor(i / W)]
      if (inLake(x, y) || (hot && hot[i]) || walled(v, x, y) || (!swim && deep(v, x, y))) return 0
      // Through a ditch only where there's no other way at all.
      if (!swim && this.water.has(i)) return this.ditch.has(i) ? 200 : 0
      return this.footing.trod[i] ? PATH : GROUND
    })
    w.path = path ?? []
    return !!path || (!!v.blaze && !!hot && this.walk(v, w, to, swim, true))
  }

  /** Goes and does something in one of these places. In a flood there may be nowhere to go. */
  private about(w: Worker, what: What, cells: Cell[], takes: number): boolean {
    if (!cells.length || !this.task(w, what, this.pick(cells, w, 'spot'), takes)) w.busy = 1
    return true
  }
  protected next(v: Valley, w: Worker) {
    const luck = noise('stroll', this.clock, w.who, w.x, w.y)
    if (this.city && (this.carry(v, w) || this.man(v, w))) return
    if (this.city && !this.jobs.some((j) => !this.taken.has(j.key) && !this.done.has(j.key))) { this.enjoy(v, w, luck); return }
    if (deep(v, w.x, w.y)) {
      // Out of the water first, by the shortest way.
      const dry = DRY.filter(([x, y]) => depth(v, at(x, y)) <= 0)
      if (dry.length) this.walk(v, w, nearest(dry, w), true)
      w.busy = 0.2
      return
    }
    if (!w.load && (this.snowfolk.take(v, w) || (!this.city && this.woodfolk.take(v, w)))) return
    if (w.load === 'sand') { const { x, y } = foot(v); if (this.task(w, 'dump', [x, y], 0.7)) return; w.load = undefined }
    // A roof comes before anything else, while there are only a few of them.
    const roof = this.workers.length < 4 && !w.load && this.jobs.some((j) => j.what === 'house' && !this.taken.has(j.key) && !this.done.has(j.key))
    if (!roof && (this.dark < 0.6 || w.load) && this.larder(v, w)) return
    if (this.dark > 0.6 && !this.city) {
      // Whoever is still up sits by the fire.
      const [px, py] = potAt(v)
      const seats = [[-1, 0], [1, 1], [0, 1], [2, 0], [-1, 1], [2, 1]].map(([a, b]): Cell => [px + a, py + b]).filter(([x, y]) => inside(x, y) && !inLake(x, y))
      if (seats.length) { this.about(w, 'queue', seats, 12 + luck * 30); return }
    }
    if (this.man(v, w) || this.carry(v, w)) return
    if (this.work(v, w)) {
      // Nobody stands in the ditch they're digging.
      if ((w.job!.what === 'canal' || w.job!.what === 'bridge') && w.path.length > 1) w.path.pop()
      return
    }
    if (this.scrape(v, w, luck)) return
    // Nothing to build: bring in the harvest, pick berries, or wander.
    const grain = this.ripe(v)
    if (grain.length && luck < 0.55 && !w.ill) { this.about(w, 'tend', grain, 1.6); return }
    const bushes = BUSHES.filter(([x, y]) => !wet(v, at(x, y)))
    if (living(v).length < 26 && luck < 0.85 && !w.ill) { this.about(w, 'forage', bushes.slice(0, 40), 2.2); return }
    if (this.slow > 1 && !w.ill && !this.city) {
      // An ordinary day: hoeing and weeding, gathering beside the lake, and now and then a rest.
      const plots = v.farms.filter((f) => f.opened !== null && !f.weeds).flatMap((f) => f.cells).filter((c) => !deep(v, ...c))
      if (plots.length && luck < 0.6) { this.about(w, 'tend', plots, 14 + luck * 40); return }
      if (luck < 0.8) { this.about(w, 'forage', bushes, 8 + luck * 14); return }
    }
    this.go(w, this.pick(this.doors(v), w, 'home'))
    w.busy = 1.5 + luck * 4
  }
  /** Nothing left to build in the golden city just now, so they enjoy it. */
  private enjoy(v: Valley, w: Worker, luck: number) {
    const { tiles, ring: far } = this.city!
    const laid = (...what: string[]) => cellsWhere((i) => this.laid.has(i) && what.includes(tiles[i] as string))
    const walks = laid('avenue', 'plaza', 'bridge').filter((c) => far[at(...c)])
    const hour = v.hour % DAY
    // In the evening they come together at the foot of the pyramid. By day there are gardens to see to.
    const square = hour >= 19 && hour < 23 ? walks.filter(([x, y]) => ring(v.site, x, y) < 4) : []
    const beds = laid('lawn', 'field')
    const slow = this.slow > 1 ? 8 : 1
    if (square.length) this.about(w, 'queue', square, (2 + luck * 5) * slow)
    else if (luck < 0.45 && beds.length && !w.ill) this.about(w, 'tend', beds, (1.5 + luck * 4) * slow)
    else this.about(w, 'forage', walks, 1 + luck * 3)
  }

  /** The golden city, while there is one. */
  private city: Golden | null = null
  update(v: Valley, dt: number, golden: Golden | null = null) {
    this.city = golden
    this.patience = this.slow > 1 ? 1 : 0.15
    super.update(v, dt, golden)
    // Not in a ditch, and not under rubble.
    if (!drowning(v)) for (const w of this.workers) if (!this.water.has(under(w)) && !this.covered.has(under(w))) for (const key of this.footing.under(w)) this.done.add(key)
  }
  protected seasons(v: Valley, dt: number) { if (!drowning(v)) super.seasons(v, dt) }
  protected look(v: Valley) {
    this.jobs = v.empty !== null || drowning(v) ? [] : v.phase === 'gold' ? (this.city ? this.renewal(v, this.city) : []) : this.wanted(v)
    this.survey(v)
    if (this.city) for (const i of this.laid) if (this.city.tiles[i] === 'moat' || this.city.tiles[i] === 'pool') this.water.add(i)
  }
  protected clearing() { return DRY }
  protected drift(v: Valley) { this.unearth(v) }

  /** Somebody caught by a storm lies where they fell until enough hands have dug there. */
  private unearth(v: Valley) {
    // The pyramid can't get far ahead of the way up it.
    if (v.phase === 'build') this.ramp = Math.max(this.ramp, v.stones / STONES - 0.1)
    const o = v.sand?.under
    const w = this.workers.find((q) => q.held)
    if (o && this.trapped === null && !this.done.has(`u${o.hour}`)) {
      if (!this.workers.some((q) => q.who === o.id) && living(v).some((p) => p.id === o.id)) this.enter(v, o.id, false)
      const q = this.workers.find((k) => k.who === o.id)
      if (!q) return
      this.drop(q)
      Object.assign(q, { x: o.i % W, y: Math.floor(o.i / W), held: true, hidden: true, leaving: false, load: undefined })
      this.trapped = o.i
      this.freed = false
    } else if (this.trapped !== null && (!o || beside(v, o.i).every((_, k) => this.done.has(rescueKey(o.hour, k))))) {
      if (o) this.done.add(`u${o.hour}`)
      if (w) { w.held = w.hidden = false; w.busy = 1.5; for (let k = 0; k < 4; k++) this.onDig(w.x + (k % 2) * 0.6 - 0.3, w.y - (k >> 1) * 0.3) }
      this.trapped = null
      this.freed = true
    }
  }

  protected match(v: Valley) {
    if (!drowning(v)) { super.match(v); return }
    // Nobody new comes out now. Those who reach the top are out first.
    for (const id of v.saved) if (!this.workers.some((w) => w.who === id) && living(v).some((p) => p.id === id)) this.enter(v, id, false)
    for (const w of this.workers) w.leaving = false
  }

  /** Someone steps out of a door, or walks in from the left, above or below the lake. */
  protected enter(v: Valley, id: number, afar: boolean): Worker {
    const w: Worker = { ...this.body(v, id), job: null }
    if (afar) {
      const high = this.step(v, 0)[1] < 12
      w.y = high ? 7 : 16
      if (wet(v, at(0, w.y))) w.y = high ? TOP : H - 1
      w.hidden = true
      w.busy = (this.workers.filter((o) => o.hidden).length + 1) * 0.7
    } else this.atHome(v, w)
    this.workers.push(w)
    return w
  }

  /** One tile of a long job is done: a street laid, or rubble or sand cleared. */
  private tread(j: Job, c: Cell) {
    // However often it was asked for, a tile only has to be dug out once.
    if (j.what === 'dig') { for (const o of this.now?.sand?.dug ?? []) if (o.cells.some((q) => at(...q) === at(...c))) this.done.add(digKey(at(...c), o.hour)); this.done.add(digKey(at(...c), j.hour!)) } else if (j.what === 'clear') this.done.add(clearKey(at(...c))); else this.laid.add(at(...c))
  }

  protected finish(j: Job) {
    super.finish(j)
    if (j.cells) for (const c of j.cells) this.tread(j, c)
  }

  /** The last flood. They run for the wonder, climb it, and lash rafts together at the waterline. */
  private flee(v: Valley, w: Worker, dt: number) {
    const f = v.phase === 'flood' ? (v.hour - v.since) / (4 * DAY) : 1
    const pace = PACE * dt * 1.9
    const [sx, sy] = [v.site.x, v.site.y]
    w.hidden = false
    w.down = false
    const rank = v.saved.indexOf(w.who)
    const go = (x: number, y: number): boolean => {
      const far = Math.hypot(x - w.x, y - w.y)
      if (far <= pace) { [w.x, w.y] = [x, y]; return true }
      w.x += ((x - w.x) / far) * pace
      w.y += ((y - w.y) / far) * pace
      return false
    }
    if (w.aloft) {
      const order = rafts(v.site)
      // Rafts are lashed on one after another, each from the one before.
      const due = f < 0.8 ? 0 : v.phase === 'flood' ? Math.ceil((f - 0.8) * 30) : 7 + (v.hour - v.since) / 6
      if (w.raft === undefined && this.lashed.size < due) {
        const next = order.findIndex((_, k) => !this.lashed.has(k) && !this.workers.some((o) => o.raft === k))
        // Whoever stands lowest goes, so the top stays full.
        if (next >= 0 && next < due && (next === 0 || this.lashed.has(next - 1) || next < 3) && !this.workers.some((o) => o.aloft && o.raft === undefined && o.y > w.y + 0.01 && !o.leaving)) { w.raft = next; w.busy = 1.1; w.working = false }
      }
      if (w.raft !== undefined) {
        const [x, y] = order[w.raft]
        // They work from the raft beside it, or from the lowest dry step.
        const from = order.findIndex(([a, b], k) => this.lashed.has(k) && Math.abs(a - x) + Math.abs(b - y) === 1)
        const [u, b] = this.lashed.has(w.raft) ? [x, y] : from >= 0 ? order[from] : [sx + 3.5, sy + 4.1]
        if (!go(u, b - 0.15)) { w.working = false; w.path = [[Math.round(u), Math.round(b)]]; return }
        w.path = []
        if (this.lashed.has(w.raft)) { w.working = false; return }
        w.working = true
        w.busy -= dt
        if (w.busy <= 0) { this.lashed.add(w.raft); w.working = false }
        return
      }
      const [x, y] = PERCH[(w.perch ??= rank < 0 ? PERCH.length - 1 : rank % PERCH.length)]
      w.path = go(sx + x, sy + y) ? [] : [[sx, sy]]
      return
    }
    // The water has them.
    const here = at(Math.round(w.x), Math.min(H - 1, Math.round(w.y)))
    if (rank < 0 && depth(v, here) > 0.75) { this.onLoss(w, 'swept'); this.gone.add(w); return }
    if (f < 0.1 + noise('flee', w.who) * 0.12 + (rank < 0 ? 0.12 : 0)) return
    if (!w.path.length) {
      // To the foot of the nearest side, and then up.
      const feet = [[sx + 3, sy + 8], [sx + 4, sy + 8], [sx - 1, sy + 7], [sx + 8, sy + 7], [sx - 1, sy + 5], [sx + 8, sy + 5]].filter(([x, y]) => inside(x, y) && !v.standing.some((o) => ring(o, x, y) === 0)) as Cell[]
      const near = nearest(feet, w)
      if (Math.hypot(near[0] - w.x, near[1] - w.y) < 0.1) { if (rank >= 0) { w.aloft = true; w.path = [[sx, sy]]; this.climbed = true } return }
      w.job = null
      w.working = false
      if (!this.walk(v, w, near) && !this.walk(v, w, near, true)) w.path = [near]
      if (!w.path.length) w.path = [near]
    }
    const [x, y] = w.path[0]
    if (go(x, y)) w.path.shift()
  }
  /** True once somebody is on their way up. */
  climbed = false

  protected act(v: Valley, w: Worker, dt: number) {
    if (drowning(v)) { this.flee(v, w, dt); return }
    if (w.held) return
    if (w.soaked && !inLake(w.x, w.y)) w.soaked = false
    if ((v.blaze || w.ablaze !== undefined || w.bucket) && this.brigade.act(v, w, dt)) return
    if (w.chore && this.snowfolk.act(v, w, dt)) return
    if (w.timber && this.woodfolk.act(v, w, dt)) return
    if (this.retire(v, w) || this.goIn(v, w, dt, PACE)) return
    // The water has reached them: they leave everything.
    if (v.high && w.job && deep(v, w.x, w.y) && !w.leaving) this.drop(w)
    else if (v.high && w.path.length && !deep(v, w.x, w.y) && deep(v, ...w.path[0])) { this.drop(w); w.busy = 0.3 }
    // They stay a while at every tile of a long job.
    if (w.path.length && w.working && w.busy > 0) { this.toils(v, w, dt); w.busy -= dt; return }
    this.toil(v, w, dt, PACE * (this.weak(v, w) || w.load === 'stone' ? 0.55 : w.working ? 0.9 : 1))
  }
  protected start(w: Worker) {
    const fresh = !w.working
    super.start(w)
    if (fresh && w.job!.cells) w.path = w.job!.cells.slice(1)
  }
  protected lasts(j: Job) { return j.cells ? (this.slow > 1 ? (j.what === 'clear' ? 1.3 : j.what === 'dig' ? 0.8 : 0.42) * this.slow : 0) : super.lasts(j) }
  /** Laying a street, or clearing one: each tile is done as they step off it. */
  protected treads(w: Worker, [x, y]: Cell) {
    const cells = w.working ? w.job?.cells : undefined
    if (!cells) return false
    const k = cells.findIndex(([a, b]) => a === x && b === y)
    if (k > 0) this.tread(w.job!, cells[k - 1])
    this.onDig(x, y)
    w.busy = this.lasts(w.job!)
    return w.busy > 0
  }
  protected toils(_v: Valley, w: Worker, dt: number) {
    // It's set down at the top, and they come back with nothing.
    if (w.job?.what === 'stack' && w.busy < w.job.takes / 2) w.load = undefined
    const beat = this.slow > 1 ? 0.5 : 2
    if (w.working && dusty(w) && Math.floor(w.busy * beat) !== Math.floor((w.busy - dt) * beat)) this.onDig(w.x, w.y)
  }
  protected finished(v: Valley, w: Worker, j: Job) {
    if (j.what === 'cut') this.setDown = this.setDown.filter(([a, b]) => a !== j.x || b !== j.y)
    else if (j.what === 'dump') { w.load = undefined; this.ramp = Math.min(v.stones / STONES, this.ramp + 0.05) }
    else if (j.what === 'level') this.ramp = Math.max(0, (Math.ceil(this.ramp * LAYERS) - 1) / LAYERS)
    // What's dug up isn't wasted.
    else if (j.what === 'dig' && v.phase === 'build' && this.ramp < v.stones / STONES) w.load = 'sand'
    // This tile, and whatever they can reach from it.
    else if (j.what === 'pick') for (const [a, b] of this.wild(v)) if (Math.abs(a - j.x) + Math.abs(b - j.y) <= 1) this.picked.add(at(a, b))
  }
}
/** Is the wonder here, or an old one? */
const walled = (v: Valley, x: number, y: number) => v.standing.some((o) => ring(o, x, y) === 0) || (v.stones > 0 && ring(v.site, x, y) === 0)
/** Too deep to work or walk in. */
const deep = (v: Valley, x: number, y: number) => (v.high !== null || v.water > 0) && depth(v, at(Math.round(x), Math.max(TOP, Math.min(H - 1, Math.round(y))))) > 0.3
const DRY: Cell[] = cellsWhere((_, x, y) => inside(x, y) && !inLake(x, y))
const LAKE: Cell[] = cellsWhere((_, x, y) => inside(x, y) && inLake(x, y))
const drowning = (v: Valley) => v.phase === 'flood' || v.phase === 'after'
/** Dry places on the steps, from the top down, in tiles from the wonder's corner. The water stops well below the last. */
export const PERCH: Cell[] = [8, 19, 30, 41, 52, 62].flatMap((y) => {
  const half = y * 0.5 - 4
  const n = Math.max(1, Math.floor((half * 2) / 10) + 1)
  return Array.from({ length: n }, (_, k): Cell => [3.5 + (n === 1 ? 0 : (k / (n - 1) - 0.5) * half * 2) / 16, (y - 12) / 16])
})

/** How many times over they dig at the ramp before it's gone. */
const LAYERS = 10
/** Where sand for the ramp is tipped out, and stones start up it: the near corner of the pyramid. */
export const foot = (v: Valley) => ({ x: Math.max(0, v.site.x - 1), y: Math.min(H - 1, v.site.y + SIZE[v.site.kind][1]) })
/** Room for three to dig, around somebody buried. */
const beside = (v: Valley, i: number): Cell[] => [[-1, 0], [1, 0], [0, 1], [0, -1], [1, 1], [-1, 1]].map(([a, b]): Cell => [(i % W) + a, Math.floor(i / W) + b]).filter((c) => inside(...c) && !inLake(...c) && !v.canals.flat().some((o) => o[0] === c[0] && o[1] === c[1])).slice(0, 3)
/** Ground beside the lake where berries grow. */
const BUSHES: Cell[] = DRY.filter(([x, y]) => Math.sqrt((x - 3) ** 2 / 9 + (y - 12) ** 2 / 3) < 1.9)
