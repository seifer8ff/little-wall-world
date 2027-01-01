import type { Pastime } from './pastimes'
import { clampX } from './folk'
import { doorOf, lotOf } from './golden'
import { raging } from './blaze'
import { noise } from './rng'
import { SIDES, H, TOP, W, at, ring, type Cell, HOUSE, N } from './land'
import { clearKey, fieldKey, graveKey, houseKey, patchKey, roadKey } from './keys'
import { FESTIVAL, LETS, ashen, ashy, capAt, lava, planOf } from './magma'
import type { MagmaPlan } from './magma-plan'
import { DAY, cleared, famished, harsh, hauling, living, type Valley } from './sim'
import { laying } from './trails'
import { Walkers, type Task, type Walker, type What } from './walkers'

export const dikeKey = (from: number, i: number) => `k${from}:${i}`
export const fillKey = (hour: number, i: number) => `c${hour}:${i}`
export const sweepKey = (from: number, i: number) => `a${from}:${i}`
export const digKey = (n: number, k: number) => `d${n}:${k}`
export const bridgeKey = (n: number, k: number) => `b${n}:${k}`
const stripKey = (plot: number) => `s${plot}`
/** Which canal each one is filled from, and how far that one has to be full first. */
const FEEDS: [number, number][] = [[-1, 0], [0, 1], [1, 0.5], [2, 0.45], [2, 0.45], [2, 0.7], [2, 0.7]]

/** The people of the age of magma. They go everywhere on foot, and never over lava. */
export class Diggers extends Walkers {
  /** How far each canal has filled with lava, from 0 to 1. */
  full: number[] = []
  onLantern: (x: number, y: number, tint: number) => void = () => {}
  /** Lanterns in the air right now, if whoever draws them says so. */
  aloft = 0
  released = 0
  private plan!: MagmaPlan
  private bridged = new Set<number>()
  private sprung = -1
  private poured = -1

  protected begin(v: Valley) {
    this.plan = planOf(v)
    if (!this.full.length) this.full = this.plan.ducts.map(() => 0)
  }
  protected settle(v: Valley) {
    if (v.phase === 'gold') this.full = this.full.map((q, n) => (v.rings > LETS[n] + 0.3 ? 1 : q))
    else if (v.phase === 'flood' || v.phase === 'after') this.full.fill(1)
  }
  protected hearth() { return this.plan }
  protected left(v: Valley) { return v.magma!.left }
  protected urgent(what?: What) { return what === 'dike' }
  /** Before there is a house, in the shelter of the ring. */
  protected shelter(v: Valley): Cell[] {
    const o = v.old!
    const lee: Cell[] = []
    for (let y = o.y - 1; y <= Math.min(H - 1, o.y + 7); y++) for (let x = Math.max(0, o.x); x < Math.min(W, o.x + 9); x++) if (ring(o, x, y) === 1 && this.foot[at(x, y)] && y > o.y + 4) lee.push([x, y])
    return lee
  }
  /** Which mushrooms are up, nearest the springs first. */
  up(v: Valley): number[] { return this.plan.caps.map((_, k) => k).filter((k) => capAt(v, this.plan.caps[k].by, this.plan.caps[k].turn, k) > 0 && !this.picked.has(k)) }
  protected plant(k: number): Cell { const c = this.plan.caps[k]; return [Math.floor(c.x), Math.min(H - 1, Math.floor(c.y - 0.1))] }
  /** How far a mushroom is from somebody. */
  protected off2(w: Walker, k: number) { return Math.hypot(this.plan.caps[k].x - w.x, this.plan.caps[k].y - w.y) }
  stripped(plot: number) { return this.done.has(stripKey(plot)) }
  private feast(v: Valley) { const h = v.hour % DAY; return v.phase === 'gold' && v.rings > FESTIVAL && h >= 19 && h < 23 }
  protected festive(v: Valley, id: number) { return this.feast(v) && noise('feast', id) < 0.75 }
  protected shifted(v: Valley) {
    const flowing = v.magma!.flows.some((f) => this.soft > f.from - 3 && (f.stop === null ? this.soft < f.from + (f.cells.length + 2) * f.pace : true))
    const [sprung, poured] = [v.magma!.open.filter((o) => o !== null).length, this.full.filter(Boolean).length]
    if (!flowing && this.sprung === sprung && this.poured === poured) return false
    this.sprung = sprung
    this.poured = poured
    return true
  }
  protected finished(v: Valley, w: Walker, j: Task) {
    if (j.what === 'lantern') { w.load = undefined; this.released++; this.onLantern(w.x, w.y, w.tint ?? 0) }
    const i = at(j.x, j.y)
    if (j.what === 'dust') for (const [a, b] of [[0, 0], ...SIDES]) this.brushed.set(at(clampX(j.x + a), Math.min(H - 1, j.y + b)), this.soft)
    else if (j.what === 'roof') { for (const h of this.built(v)) if (at(...this.step(v, h.plot)) === i) this.brushed.set(-1 - h.plot, this.soft) } else return
    this.onDig(j.x, j.y)
  }
  /** Ground, and then roofs, where the last ash has been swept off, and when. It goes on falling. */
  private brushed = new Map<number, number>()
  /** How clean it still is there, from 0 to 1. */
  clean(i: number) { const t = this.brushed.get(i); return t === undefined ? 0 : Math.max(0, 1 - (this.soft - t) / 8) }
  cleanRoof(plot: number) { return this.clean(-1 - plot) }
  /** The ash goes on falling, and they go on sweeping, for as long as they're here. */
  protected pastimes(v: Valley, w: Walker): Pastime[] {
    const some = Math.ceil(this.workers.length / 3)
    return [
      this.spell(w, 'dust', some, this.swept(v, v.magma!.gloom).filter((i) => this.clean(i) < 0.3).map((i): Cell => [i % W, Math.floor(i / W)]), 20),
      this.spell(w, 'roof', some, this.built(v).filter((h) => this.cleanRoof(h.plot) < 0.4).map((h) => this.step(v, h.plot)), 24),
      ...super.pastimes(v, w),
    ]
  }

  // ---- The map as it is now ------------------------------------------------
  protected survey(v: Valley) {
    const { plan, foot, hot, pool } = this
    foot.fill(0)
    hot.fill(0)
    pool.fill(0)
    for (let i = TOP * W; i < N; i++) { const [x, y] = [i % W, Math.floor(i / W)]; if (!(v.stones > 0 && ring(v.site, x, y) === 0) && !v.standing.some((o) => ring(o, x, y) === 0)) foot[i] = 1 }
    plan.springs.forEach(([x, y], n) => { const o = v.magma!.open[n]; if (o !== null && this.soft >= o) for (let k = 0; k < 6; k++) { const i = at(x + (k % 3), y + Math.floor(k / 3)); foot[i] = 0; pool[i] = 1 } })
    const wall = (x: number, y: number) => { if (x >= 0 && x < W && y >= TOP && y < H) foot[at(x, y)] = 0 }
    for (const h of v.houses) if (!lotOf(v, h.plot) && this.house(houseKey(h.plot, h.since)) === 1 && !this.stripped(h.plot)) { const p = v.plots[h.plot]; for (const [a, b] of HOUSE) wall(p.x + a, p.y + b) }
    for (const h of v.houses) { const lot = lotOf(v, h.plot); if (!lot || !this.done.has(houseKey(h.plot, h.since))) continue; const [x, y] = lot.spot; for (let b = Math.floor(y); b <= y + 2; b++) for (let a = Math.floor(x); a <= x + 2; a++) if (a + 0.5 > x && a + 0.5 < x + 2 && b + 0.5 > y + 0.2 && b + 0.5 < y + 2) wall(a, b) }
    this.bridged.clear()
    plan.bridges.forEach((b, n) => { if (b.cells.every((_, k) => this.done.has(bridgeKey(n, k)))) for (const k of b.cells) this.bridged.add(at(...plan.ducts[b.canal].cells[k])) })
    plan.ducts.forEach((c, n) => { if (this.full[n] > 0) for (const o of c.cells) if (!this.bridged.has(at(...o))) { foot[at(...o)] = 0; hot[at(...o)] = 1 } })
    // Nobody steps where lava is, or is about to be.
    const now = lava(v, this.soft).hot
    const soon = lava(v, this.soft + 2.5).hot
    for (let i = TOP * W; i < N; i++) { if (now[i] >= 0) hot[i] = 1; if (now[i] >= 0 || soon[i] >= 0) foot[i] = 0 }
  }
  // ---- What there is to do -------------------------------------------------
  protected wanted(v: Valley, past = false): Task[] {
    const out: Task[] = []
    const { plan } = this
    const m = v.magma!
    const add = (what: What, key: string, [x, y]: Cell, takes: number, on = false) => {
      if (this.done.has(key)) return false
      out.push({ key, x, y, takes, what, on })
      return true
    }
    const some = (list: [What, string, Cell, number][], most: number) => { let n = 0; for (const [what, key, c, takes] of list) if (past || n < most) { if (add(what, key, c, takes)) n++ } else break }
    const cell = (i: number): Cell => [i % W, Math.floor(i / W)]
    for (const f of m.flows) if (f.dikes && (f.stop === null || past)) for (const i of f.dikes) add('dike', dikeKey(f.from, i), cell(i), 1)
    const graves = () => v.yard.forEach((_, k) => add('grave', graveKey(k), v.graves[k], 1))
    const golden = v.phase !== 'grow' && v.phase !== 'build'
    if (golden && v.phase !== 'gold' && !past) return out
    if (famished(v) && !past) { graves(); return out }
    if ((raging(v) || ashen(v) > 0.4) && !past) return out
    if (m.ash && v.hour >= m.ash.to) some(this.swept(v).map((i) => ['sweep', sweepKey(m.ash!.from, i), cell(i), 0.4]), 9)
    if (m.crack && v.hour > m.crack.hour + 9) some(m.crack.cells.map((i) => ['fill', fillKey(m.crack!.hour, i), cell(i), 0.7]), 4)
    if (v.fell !== null) some(v.rubble.slice(0, golden ? v.rubble.length : cleared(v)).map((c) => ['clear', clearKey(at(...c)), c, 0.5]), 7)
    if (v.phase !== 'grow') v.roads.forEach((r, n) => some(r.map((c, k) => ['road', roadKey(n, k), c, 0.4]), 4))
    for (const h of v.houses) {
      const p = v.plots[h.plot]
      const door: Cell = [p.x, Math.min(H - 1, p.y + 2)]
      if (golden && (this.stripped(h.plot) || lotOf(v, h.plot))) continue
      add('house', houseKey(h.plot, h.since), door, 3, true)
      if (!h.worn && v.again) add('patch', patchKey(h.plot, v.again), door, 2, true)
    }
    some(laying(v, (key) => past || this.done.has(key)).map(([key, c]) => ['path', key, c, 0.3]), 5)
    v.farms.forEach((f, n) => { if (f.opened !== null) some(f.cells.slice(0, Math.floor((v.hour - f.opened) / 3) + 1).map((c, k) => ['field', fieldKey(n, k), c, 0.8]), 2) })
    graves()
    if (!golden) return out
    for (const s of m.strip) if (v.rings >= s.step && v.houses.some((h) => h.plot === s.plot)) add('strip', stripKey(s.plot), [v.plots[s.plot].x, Math.min(H - 1, v.plots[s.plot].y + 2)], 2)
    const clear = (c: Cell) => !v.houses.some((h) => !this.stripped(h.plot) && HOUSE.some(([a, b]) => v.plots[h.plot].x + a === c[0] && v.plots[h.plot].y + b === c[1]))
    plan.ducts.forEach((d, n) => { if (v.rings >= m.digs[n]) some(d.cells.flatMap((c, k): [What, string, Cell, number][] => (clear(c) || past ? [['dig', digKey(n, k), c, 0.7]] : [])), 5) })
    plan.bridges.forEach((b, n) => { if (this.dug(b.canal)) some(b.cells.map((k, j) => ['bridge', bridgeKey(n, j), plan.ducts[b.canal].cells[k], 1]), 3) })
    for (const o of v.houses) {
      const lot = lotOf(v, o.plot)
      if (!lot) continue
      const [x, y] = lot.spot
      if (!past && v.houses.some((h) => !lotOf(v, h.plot) && !this.stripped(h.plot) && Math.abs(v.plots[h.plot].x - x) < 2.1 && Math.abs(v.plots[h.plot].y - y) < 2.3)) continue
      add('raise', houseKey(o.plot, o.since), doorOf(v, o.plot), 3)
    }
    return out
  }
  dug(n: number) { return this.plan.ducts[n].cells.every((_, k) => this.done.has(digKey(n, k))) }
  /** The ground around the houses, where ash is swept up. */
  private swept(v: Valley, level?: number): number[] {
    const out: number[] = []
    for (let i = TOP * W; i < N; i++) {
      const [x, y] = [i % W, Math.floor(i / W)]
      if (this.foot[i] && ashy(v, i, level) && (v.houses.some((h) => { const p = v.plots[h.plot]; return x >= p.x - 1 && x <= p.x + 2 && y >= p.y - 1 && y <= p.y + 3 }) || v.farms.some((f) => f.opened !== null && f.cells.some((c) => c[0] === x && c[1] === y)))) out.push(i)
    }
    return out
  }

  /** The square in front of the furnace. */
  square(v: Valley): Cell[] {
    const { x, y } = v.site
    const out: Cell[] = []
    for (let b = y + 7; b <= y + 11; b++) for (let a = x + 1; a <= x + 7; a++) if (b < H && this.foot[at(a, b)] && Math.abs(a - x - 4) > 0) out.push([a, b])
    return out.length ? out : this.doors(v)
  }

  protected stations(v: Valley) { return this.masons(v, (i) => this.foot[i] === 1) }
  protected most(v: Valley) { return super.most(v) + (v.phase === 'build' ? 3 : 0) }
  protected choose(v: Valley, w: Walker, luck: number) {
    if (this.feast(v) && !w.ill) {
      // Each lets go of one or two a night, never all at the same moment.
      if (w.load === 'lantern') { if (this.task(w, 'lantern', this.pick(this.square(v), w, 'square'), (1 + luck * 3) * (this.slow > 100 ? 7 : 1), true)) return }
      else if (this.aloft < 22 && luck < 0.5) { w.load = 'lantern'; w.tint = [2, 4, 0, 2, 1, 3, 4][Math.floor(noise('tint', this.clock, w.who) * 7)]; w.busy = 0.5; return }
    } else if (w.load === 'lantern') w.load = undefined
    if (this.night(v, w, luck)) return
    if (w.load === 'stone') { this.stack(v, w); return }
    if (this.man(v, w) || this.work(v, w)) return
    if (this.scrape(v, w, luck)) return
    if (hauling(v) && harsh(v) < 0.4 && this.cart(w, this.face(), Math.min(9, Math.ceil(living(v).length / 10)), false)) return
    const plots = v.farms.flatMap((f, n) => (f.opened !== null ? f.cells.filter((_, k) => this.done.has(fieldKey(n, k))) : []))
    if (plots.length && luck < 0.6 && !w.ill) { if (this.task(w, 'tend', this.pick(plots, w, 'hoe'), this.slow > 1 ? 14 + luck * 40 : 2)) return }
    if (luck < 0.8) {
      // Warm water, and somebody to talk to.
      const pools = this.plan.springs.filter((_, n) => v.magma!.open[n] !== null)
      if (pools.length) { const [x, y] = this.pick(pools, w, 'bath'); if (this.task(w, 'warm', [x + Math.floor(luck * 29) % 3, y + (w.who % 2)], 4 + luck * 9)) return }
    }
    if (v.phase === 'gold' && luck < 0.92) { if (this.task(w, 'stroll', this.pick(this.square(v), w, 'plaza'), 2 + luck * 5, true)) return }
    if (this.task(w, 'stroll', this.pick(this.doors(v), w, 'door'), 1.5 + luck * 4, true)) return
    w.busy = 2
  }
  /** Where stone is cut, and the ground on either side. */
  private face(): Cell[] { const [x, y] = this.plan.quarry[0]; return [x - 1, x, x + 1].filter((a) => a >= 0 && a < W && this.foot[at(a, y)]).map((a): Cell => [a, y]).concat([[x, y]]) }
  /** Stone is handed up to the masons from beside the furnace. */
  private stack(v: Valley, w: Walker) {
    const { x, y } = v.site
    const spots = ([[x + 1, y + 6], [x + 3, y + 6], [x + 5, y + 6], [x + 7, y + 6], [x - 1, y + 4], [x + 9, y + 4], [x - 1, y + 2], [x + 9, y + 2]] as Cell[]).filter(([a, b]) => a >= 0 && a < W && b < H && this.foot[at(a, b)])
    this.handOver(w, spots, 1.2)
  }

  /** Lava runs into a canal only when all of it has been dug and bridged, and nobody is still down there. */
  protected drift(v: Valley, dt: number) {
    this.plan.ducts.forEach((d, n) => {
      // What has been let in goes on running, whatever else happens.
      if (this.full[n] >= 1 || (!this.full[n] && v.phase !== 'gold')) return
      const [from, share] = FEEDS[n]
      if (!this.full[n]) {
        if (v.rings < LETS[n] || (from >= 0 && this.full[from] < share) || !this.dug(n) || this.plan.bridges.some((b, k) => b.canal === n && !b.cells.every((_, j) => this.done.has(bridgeKey(k, j))))) return
        const inside = new Set(d.cells.map((c) => at(...c)))
        for (const c of d.cells) if (!this.bridged.has(at(...c))) this.foot[at(...c)] = 0
        const slow = this.workers.filter((w) => !w.hidden && w.x >= 0 && w.x < W && inside.has(at(Math.round(w.x), Math.round(w.y))) && !this.bridged.has(at(Math.round(w.x), Math.round(w.y))))
        if (slow.length) { this.changed = false; for (const w of slow) if (!w.path.length || w.job) { this.drop(w); this.escape(w) } return }
      }
      this.full[n] = Math.min(1, this.full[n] + dt / (d.cells.length * 1.1 * Math.min(12, this.slow)))
    })
  }
}
