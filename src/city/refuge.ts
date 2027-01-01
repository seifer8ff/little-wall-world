import { noise } from './rng'
import { SIZE, W, type Cell } from './land'
import type { What, Worker } from './crew'
import { rafts } from './layout'
import { pass, type Pastime } from './pastimes'
import { DAY, LASTS, waterline, type Valley } from './sim'

/** One part of what somebody is doing up there: where they go, and how long they stay. */
interface Leg {
  to: Cell
  what: What
  takes: number
  /** Sliding down the steps, in the water, stepping across to another raft, or out on the little raft. */
  how?: 'slip' | 'swim' | 'hop' | 'row'
  /** They go on as soon as this is true, if that's sooner. */
  until?: () => boolean
  then?: () => void
  /** They've come across from the steps to the rafts, or back. */
  over?: boolean
}
/** Somebody up on the steps, or on a raft. */
export interface Refugee { legs: Leg[]; /** How they're getting about, if not on foot. */ how?: Leg['how']; /** How far off the ground they are, in pixels. */ lift: number }
/** Something that lies on the steps or floats on the water. Places are in tiles, as for people. */
interface Thing { x: number; y: number; who: number | null }
interface Bundle extends Thing { step: number; side: number }

/** Each step is this many pixels high, and the top one is this far down. */
const RISE = 11
const TOPMOST = 19
/** Feet this far down the picture of the pyramid, in pixels, and this far from the middle of it, stand here. */
const stand = (v: Valley, down: number, aside: number): Cell => [v.site.x + 3.5 + aside / 16, v.site.y + (down - 12) / 16]
/** From the middle to the end of the front of a step, and to where its side meets the water. */
const halfway = (down: number) => down * 0.5 - 4
const brink = (down: number) => Math.min(60, down + 3)
/** Places to sit on the steps, from the top down, as pixels down and aside. The water stops well below the last. */
const SEATS = [0, 1, 2, 3, 4].map((k) => TOPMOST + k * RISE).flatMap((y) => { const n = Math.max(1, Math.floor((halfway(y) * 2) / 10) + 1); return Array.from({ length: n }, (_, k) => [y, n === 1 ? 0 : (k / (n - 1) - 0.5) * halfway(y) * 2]) })
/** Most of the wood there's room for, and how much of it is a fire. */
const PILE = 8
const LOW = 0.4

/** The last of them, on the steps of the pyramid and then on rafts, while everything else is under water. */
export class Refuge {
  /** Rafts finished so far, in the order rafts() gives. */
  lashed = new Set<number>()
  private begun = new Set<number>()
  /** What they brought up with them, what floats by, and what they've hauled out of the water. */
  bundles: Bundle[] = []
  drift: Thing[] = []
  wood = 0
  /** How well the fire at the top burns, from 0 to 1. */
  fuel = 0
  /** A little raft to go out on, once there is one. */
  skiff: Thing | null = null
  slips = 0
  private clock = 0
  private nextSlip = 0
  private nextLog = 0
  private logs = 0
  slow = 1
  onSplash: (x: number, y: number) => void = () => {}
  constructor(private hands: () => Worker[]) {}

  reset() { this.lashed.clear(); this.begun.clear(); this.bundles = []; this.drift = []; this.wood = this.fuel = this.slips = 0; this.skiff = null; this.nextSlip = this.nextLog = this.clock }
  /** After a jump in time everybody is up here already. */
  resume(v: Valley, people: Worker[]) {
    this.reset()
    people.forEach((w, k) => { [w.x, w.y] = this.seat(v, k); w.aloft = { legs: [], lift: 0 }; w.hidden = false })
    for (let k = 0; k < this.due(v); k++) this.lashed.add(k)
    for (let k = 0; k < 6; k++) this.bundles.push(this.place(v, { x: 0, y: 0, who: null, step: this.low(v), side: 0 }))
    this.fuel = 1
    this.wood = 3
  }
  /** Somebody has got here, with whatever they have in their arms. */
  welcome(v: Valley, w: Worker) { w.path = []; w.job = null; w.working = false; w.aloft = { legs: [], lift: 0 }; if (!w.load) w.aloft.legs.push(this.sit(v, w, 4)) }

  // ---- Where things are ------------------------------------------------------
  private wall(v: Valley) { return waterline(v, v.site) }
  /** The lowest step that's dry. */
  private low(v: Valley) { return Math.max(0, Math.min(9, Math.floor((this.wall(v) - 6 - TOPMOST) / RISE))) }
  private down(step: number) { return TOPMOST + step * RISE }
  private seat(v: Valley, k: number): Cell { const [y, x] = SEATS[k % SEATS.length]; return stand(v, y, x) }
  /** Wood comes in from the side with more sea. */
  private near(v: Valley) { return v.site.x + 4 > W / 2 ? -1 : 1 }
  /** The little raft lies on the other side, or just beyond where the wood comes in, if there's no room. */
  private berth(v: Valley): { side: number; at: Cell } {
    const near = this.near(v)
    const [x, y] = this.off(v, -near)
    if (x > 0 && x < W - 1) return { side: -near, at: [x, y] }
    const [a, b] = this.off(v, near)
    return { side: near, at: [a + near, b] }
  }
  /** In the water, just off the steps. */
  private off(v: Valley, side: number): Cell { const y = this.wall(v) + 1; return stand(v, y, side * (brink(y) + 7)) }
  /** The end of the lowest dry step. */
  private edge(v: Valley, side: number): Cell { const y = this.down(this.low(v)); return stand(v, y, side * (brink(y) - 9)) }
  private pile(v: Valley): Cell { return stand(v, this.down(2), 2) }
  private hearth(v: Valley, side: number): Cell { return stand(v, TOPMOST, side * 7) }
  /** Is there water to fall into yet? */
  private wet(v: Valley) { return this.wall(v) < SIZE[v.site.kind][1] * 16 - 6 }
  private afloat(v: Valley, [, y]: Cell) { return this.lashed.size > 0 && y > stand(v, this.wall(v), 0)[1] + 0.3 }
  /** The same place, or the lowest dry step if that's under water by now. */
  private dry(v: Valley, c: Cell): Cell {
    const low = stand(v, this.down(this.low(v)), 0)
    return this.afloat(v, c) || c[1] <= low[1] ? c : [low[0] + ((c[0] - low[0]) * (low[1] - v.site.y)) / (c[1] - v.site.y), low[1]]
  }
  private onRaft(v: Valley, k: number): Cell { const [x, y] = rafts(v.site)[k]; return [x, y - 0.15] }
  /** How many rafts there are to be by now. */
  private due(v: Valley) {
    const f = (v.hour - v.since) / (LASTS.flood! * DAY)
    const most = v.phase === 'flood' ? Math.max(0, Math.ceil((f - 0.8) * 30)) : 7 + Math.floor((v.hour - v.since) / 6)
    return Math.min(rafts(v.site).length, most)
  }

  // ---- What goes on without them -----------------------------------------------
  update(v: Valley, dt: number) {
    this.clock += dt
    const wall = this.slow > 1
    this.fuel = Math.max(0, this.fuel - dt / (wall ? 800 : 30))
    // Wood from the drowned town drifts in, a piece at a time.
    if (v.water > 0.55 && this.clock > this.nextLog && this.drift.length < 3 && this.wood + this.drift.length < PILE) {
      const n = this.logs++
      const side = this.near(v)
      this.drift.push({ x: side > 0 ? W + 0.5 : -1.5, y: v.site.y + 2 + noise(v.seed, 'log', n) * 5, who: null })
      this.nextLog = this.clock + (wall ? 70 + noise(v.seed, 'next', n) * 90 : 0.35)
    }
    const [x, y] = this.off(v, this.near(v))
    this.drift.forEach((o, k) => {
      const far = Math.hypot(x - o.x, y - o.y)
      const pace = dt * (wall ? 0.45 : 7)
      // They wait their turn behind one another.
      if (far > k * 1.1 + pace) { o.x += ((x - o.x) / far) * pace; o.y += ((y - o.y) / far) * pace }
    })
    if (this.skiff && this.skiff.who === null) [this.skiff.x, this.skiff.y] = this.berth(v).at
  }
  /** Finds room for it on its step, beside the others. */
  private place(v: Valley, b: Bundle): Bundle {
    const width = halfway(this.down(b.step)) * 2
    const room = Math.max(1, Math.floor(width / 9))
    const taken = new Set(this.bundles.filter((o) => o !== b && o.step === b.step).map((o) => o.side))
    b.side = [...Array(room).keys()].find((k) => !taken.has(k)) ?? this.bundles.length % room
    ;[b.x, b.y] = stand(v, this.down(b.step), room === 1 ? 0 : (b.side / (room - 1) - 0.5) * width)
    return b
  }

  // ---- What each of them does ----------------------------------------------------
  act(v: Valley, w: Worker, dt: number, pace: number) {
    const a = w.aloft!
    if (!a.legs.length) this.choose(v, w)
    const leg = a.legs[0]
    if (!leg) return
    if (!w.job || w.job.what !== leg.what) w.job = { key: '', what: leg.what, x: leg.to[0], y: leg.to[1], takes: leg.takes }
    a.how = leg.how
    a.lift = 0
    if (!w.working) {
      // Between the steps and the rafts there's one way across.
      const landing = stand(v, this.down(this.low(v)), 0)
      const across = !leg.how && !leg.over && this.afloat(v, [w.x, w.y]) !== this.afloat(v, leg.to)
      const [x, y] = across ? (this.afloat(v, [w.x, w.y]) ? [landing[0], v.site.y + 4.85] : landing) : leg.how ? leg.to : this.dry(v, leg.to)
      const far = Math.hypot(x - w.x, y - w.y)
      const go = pace * (leg.how === 'slip' ? 1 : leg.how ? 0.45 : w.load || w.y > leg.to[1] + 0.2 ? 0.6 : 0.8)
      if (far > go) {
        w.x += ((x - w.x) / far) * go
        w.y += ((y - w.y) / far) * go
        // Down the steps on their behind, a bump for each of them.
        if (leg.how === 'slip') a.lift = Math.abs(Math.sin(((w.y - v.site.y) * 16 * Math.PI) / RISE)) * 5
        else if (leg.how === 'hop') a.lift = Math.sin(Math.min(1, far) * Math.PI) * 6
        w.path = [[Math.round(x), Math.round(y)]]
        if (leg.how === 'row') [this.skiff!.x, this.skiff!.y] = [w.x, w.y]
        return
      }
      [w.x, w.y] = [x, y]
      if (across) { leg.over = true; return }
      w.path = []
      w.working = true
      w.busy = leg.takes
    }
    // A step up, when the water gets to them.
    if (!leg.how && this.dry(v, [w.x, w.y])[1] < w.y - 0.05) { w.working = false; return }
    w.busy -= dt
    if (w.busy > 0 && !leg.until?.()) return
    w.working = false
    w.job = null
    a.legs.shift()
    leg.then?.()
  }
  /** Seconds it takes, when nothing slows it down and on the wall. */
  private lasts(short: number, wall: number) { return this.slow > 1 ? wall : short }
  private does(w: Worker, ...legs: Leg[]) { w.aloft!.legs.push(...legs); return true }
  private sit(v: Valley, w: Worker, takes: number): Leg { return { to: this.seat(v, Math.max(0, v.saved.indexOf(w.who))), what: 'sit', takes } }

  private choose(v: Valley, w: Worker) {
    const luck = noise('aloft', this.clock, w.who)
    const near = this.near(v)
    const others = this.hands().filter((o) => o !== w && o.aloft)
    const at = (what: What) => others.filter((o) => o.aloft!.legs.some((l) => l.what === what)).length
    // Whatever they have in their arms comes first.
    if (w.load === 'log') { this.does(w, { to: this.pile(v), what: 'stash', takes: 0.6, then: () => { w.load = undefined; this.wood++ } }); return }
    if (w.load === 'home') {
      // Never higher than it has to be, so that it has to be moved again.
      this.setDown(v, w, { x: 0, y: 0, who: null, step: this.low(v), side: 0 })
      return
    }
    w.load = undefined
    const wet = this.bundles.find((b) => b.who === null && b.step > 3 && this.down(b.step) > this.wall(v) - 13)
    if (wet) {
      wet.who = w.who
      this.does(w, { to: [wet.x, wet.y], what: 'stash', takes: 0.5, then: () => { this.bundles = this.bundles.filter((o) => o !== wet); wet.step = Math.max(3, Math.min(wet.step - 1, this.low(v))); wet.who = null; w.load = 'home'; this.setDown(v, w, wet) } })
      return
    }
    // What others are on their way to fetch is spoken for.
    const wood = this.wood - at('fetch')
    if (this.fuel < LOW && wood > 0 && !at('stoke')) {
      const side = luck < 0.5 ? 1 : -1
      this.does(w, this.take(v, w), { to: this.hearth(v, side), what: 'stoke', takes: this.lasts(0.6, 5), then: () => { w.load = undefined; this.fuel = 1 } })
      return
    }
    // Once there are a few rafts, somebody makes a little one to go out on.
    if (wood > 0 && !this.skiff && !at('lash') && this.lashed.size > 5) {
      this.does(w, this.take(v, w), { to: this.edge(v, this.berth(v).side), what: 'lash', takes: this.lasts(0.6, 40), then: () => { w.load = undefined; const [x, y] = this.berth(v).at; this.skiff = { x, y, who: null } } })
      return
    }
    // A raft is lashed on from the one beside it, or from the lowest dry step.
    if (wood > 0 && this.begun.size < (this.slow > 1 ? 1 : 3) && this.lashed.size + this.begun.size < this.due(v)) {
      const all = rafts(v.site)
      const k = all.findIndex((_, n) => !this.lashed.has(n) && !this.begun.has(n))
      this.begun.add(k)
      const by = all.findIndex(([a, b], n) => this.lashed.has(n) && Math.abs(a - all[k][0]) + Math.abs(b - all[k][1]) === 1)
      this.does(w, this.take(v, w), { to: by >= 0 ? this.onRaft(v, by) : stand(v, this.down(this.low(v)), 0), what: 'lash', takes: this.lasts(0.6, 40), then: () => { w.load = undefined; this.begun.delete(k); this.lashed.add(k) } })
      return
    }
    const log = this.drift[0]
    if (log && !at('haul') && Math.hypot(log.x - this.off(v, near)[0], log.y - this.off(v, near)[1]) < 1) {
      this.does(w, { to: this.edge(v, near), what: 'haul', takes: this.lasts(0.4, 4), then: () => { if (this.drift.shift()) { w.load = 'log'; this.splash(v, near) } } })
      return
    }
    if (this.clock > this.nextSlip && !this.afloat(v, [w.x, w.y]) && !at('slip')) { this.slip(v, w, others, luck); return }
    if (!pass(w, this.hands(), this.pastimes(v, w, luck), this.clock)) this.does(w, this.sit(v, w, 3))
  }
  /** Fetches a piece of wood from the pile. */
  private take(v: Valley, w: Worker): Leg { return { to: this.pile(v), what: 'fetch', takes: 0.5, then: () => { this.wood--; w.load = 'log' } } }
  private setDown(v: Valley, w: Worker, b: Bundle) {
    this.place(v, b)
    this.does(w, { to: [b.x, b.y], what: 'stash', takes: 0.5, then: () => { w.load = undefined; w.sacks = undefined; this.bundles.push(b) } })
  }
  private splash(v: Valley, side: number) { const [x, y] = this.off(v, side); for (let k = -1; k < 2; k++) this.onSplash(x * 16 + 6 + k * 5, y * 16 + 13 - (k ? 0 : 2)) }

  /** The steps are wet. Down they go, and somebody may come and give them a hand. */
  private slip(v: Valley, w: Worker, others: Worker[], luck: number) {
    this.nextSlip = this.clock + (this.slow > 1 ? 80 + luck * 80 : 4)
    this.slips++
    const side = this.near(v) * (this.skiff || luck < 0.7 ? 1 : -1)
    const wet = this.wet(v)
    const bottom = this.off(v, side)
    let back = false
    let hand: Worker | undefined
    const reached = () => !!hand && hand.working && hand.job?.what === 'reach'
    this.does(w,
      { to: bottom, what: 'slip', takes: 0, how: 'slip', then: () => { if (wet) this.splash(v, side) } },
      { to: bottom, what: 'slip', takes: this.lasts(0.4, 9), how: wet ? 'swim' : undefined, until: () => w.busy < this.lasts(0.2, 6) && reached() },
      { to: this.edge(v, side), what: 'climb', takes: this.lasts(0.2, 3), then: () => { back = true } },
      this.sit(v, w, this.lasts(0.5, 12)))
    w.lately = 'sit'
    if (luck * 7 % 1 > 0.55) return
    hand = others.filter((o) => o.aloft!.legs.length === 1 && o.aloft!.legs[0].what === 'sit').sort((a, b) => Math.hypot(a.x - bottom[0], a.y - bottom[1]) - Math.hypot(b.x - bottom[0], b.y - bottom[1]))[0]
    if (!hand) return
    hand.aloft!.legs = []
    hand.working = false
    hand.job = null
    const [x, y] = this.edge(v, side)
    this.does(hand, { to: [x - side * 0.5, y], what: 'reach', takes: 30, until: () => back })
  }

  private pastimes(v: Valley, w: Worker, luck: number): Pastime[] {
    const near = this.near(v)
    const open = [...this.lashed].filter((k) => k % 5 !== 2 && k % 7 !== 3)
    const raft = open.length ? open[Math.floor(luck * 997) % open.length] : -1
    const long = (wall: number) => this.lasts(0.6, wall * (0.7 + luck * 0.6))
    const catches: Leg = { to: this.hearth(v, luck < 0.5 ? 1 : -1), what: 'cook', takes: long(8), then: () => { w.load = undefined } }
    const angle = (to: Cell): Leg => ({ to, what: 'angle', takes: long(50), then: () => { w.load = 'fish' } })
    const list: Pastime[] = [
      { what: 'sit', most: 3, go: () => this.does(w, raft >= 0 && luck > 0.5 ? { to: this.onRaft(v, raft), what: 'sit', takes: long(24) } : this.sit(v, w, long(24))) },
      { what: 'warm', most: 2, go: () => this.fuel > 0.1 && this.does(w, { to: stand(v, this.down(1), (luck - 0.5) * 14), what: 'sit', takes: long(20) }) },
      // From the top step there's the most to see.
      { what: 'look', most: 2, go: () => this.does(w, { to: this.hearth(v, luck < 0.5 ? 1 : -1), what: 'look', takes: long(10) }) },
      { what: 'visit', most: 2, go: () => { const o = this.hands().find((q) => q !== w && q.aloft?.legs[0]?.what === 'sit' && q.working); return !!o && this.does(w, { to: [o.x + (o.x > v.site.x + 3.5 ? -0.6 : 0.6), o.y], what: 'sit', takes: long(14) }) } },
    ]
    // Down to the edge of the water and back up, to see how far it's come.
    const step = (k: number) => this.down(Math.max(0, Math.min(this.low(v), k)))
    const any = (k: number, n: string): Cell => stand(v, step(k), (noise(n, this.clock, w.who) - 0.5) * 2 * (halfway(step(k)) - 3))
    list.push(
      { what: 'check', most: 3, go: () => this.does(w, { to: any(9, 'down'), what: 'look', takes: long(6) }, { to: any(2, 'up'), what: 'look', takes: long(3) }) },
      // The rain runs down the steps, and it's those who sweep it off who don't slip.
      { what: 'sweep', most: 3, go: () => this.does(w, ...[0, 1, 2].map((k): Leg => ({ to: any(Math.floor(luck * 3) + k, `s${k}`), what: 'mop', takes: long(9) }))) },
      { what: 'chop', most: 1, go: () => this.wood > 1 && this.does(w, { to: this.pile(v), what: 'chop', takes: long(18) }) },
      { what: 'mend', most: 2, go: () => { const b = this.bundles[Math.floor(luck * 31) % (this.bundles.length || 1)]; return !!b && this.does(w, { to: [b.x + 0.5, b.y], what: 'pack', takes: long(14) }) } })
    if (!this.wet(v)) return list
    list.push({ what: 'angle', most: 2, go: () => { const side = this.hands().some((o) => o !== w && o.aloft?.legs.some((l) => l.what === 'angle')) ? -near : near; return this.does(w, angle(this.edge(v, side)), catches) } })
    if (raft >= 0) list.push(
      { what: 'cast', most: 2, go: () => this.does(w, angle(this.onRaft(v, raft)), catches) },
      { what: 'bail', most: 2, go: () => this.does(w, { to: this.onRaft(v, raft), what: 'bail', takes: long(20) }) },
      { what: 'hop', most: 2, go: () => {
        const order = rafts(v.site)
        const way = [raft]
        for (let n = 0; n < 4; n++) { const [x, y] = order[way[way.length - 1]]; const next = open.filter((k) => !way.includes(k) && Math.abs(order[k][0] - x) + Math.abs(order[k][1] - y) === 1); if (next.length) way.push(next[Math.floor(noise('hop', this.clock, n) * next.length)]) }
        return way.length > 1 && this.does(w, ...way.map((k, n): Leg => ({ to: this.onRaft(v, k), what: 'stroll', takes: this.lasts(0.1, 1.2), how: n ? 'hop' : undefined })))
      } })
    const s = this.skiff
    if (s && s.who === null && v.phase === 'after') list.push({ what: 'row', most: 1, go: () => {
      s.who = w.who
      const home: Cell = [s.x, s.y]
      const { side } = this.berth(v)
      const out: Cell = [Math.max(0.3, Math.min(W - 1.3, home[0] + side * (2 + luck * 3))), home[1] + luck * 2.5]
      return this.does(w, { to: this.edge(v, side), what: 'stroll', takes: 0 }, { to: home, what: 'row', takes: 0, how: 'hop' }, { to: out, what: 'row', takes: 0, how: 'row' }, { ...angle(out), how: 'row' },
        { to: home, what: 'row', takes: 0, how: 'row', then: () => { s.who = null } }, catches)
    } })
    return list
  }
}
