import { hash } from '../core/rng'
import { living, type Person, type Valley } from './sim'

/** How big faces are, for how many people. */
export interface Rows { size: number; most: number; cols: number; rows: number; dx: number; dy: number }
export const WIDTH = 150
export const HEIGHT = 530
const PLANS: Rows[] = [
  { size: 128, most: 2, cols: 1, rows: 2, dx: 1, dy: 150 },
  { size: 64, most: 8, cols: 2, rows: 5, dx: 74, dy: 82 },
  { size: 48, most: 24, cols: 3, rows: 10, dx: 50, dy: 53 },
  { size: 32, most: 48, cols: 4, rows: 13, dx: 37, dy: 39 },
  { size: 24, most: 168, cols: 7, rows: 24, dx: 21, dy: 22 },
]
export interface Seat { col: number; row: number; who: Person | null; /** Someone sat here once. */ gap: boolean }

/**
 * Where everyone sits. People keep their seats, so the crowd doesn't shuffle
 * about. A newborn sits as near its family as it can, and takes the place of
 * someone who has died if there's one close by, so families stay together
 * and houses that stand together sit together too.
 */
export class Seats {
  plan = PLANS[0]
  seats: Seat[] = []
  /** Goes up whenever everyone has been moved, because the faces changed size. */
  moves = 0
  private valley: Valley | null = null

  update(v: Valley) {
    const people = living(v)
    if (v !== this.valley) {
      // The same people keep their seats from one age to the next.
      const same = (!!v.sea || !!v.magma) && this.valley?.seed === v.seed
      this.valley = v
      if (!same) this.seats = []
      else for (const s of this.seats) if (s.who) s.who = people.find((p) => p.id === s.who!.id) ?? null
    }
    if (!people.length && !v.lost.length) { this.seats = []; return }
    const here = new Set(people)
    for (const s of this.seats) if (s.who && !here.has(s.who)) { s.who = null; s.gap = true }
    // Faces shrink when there's no room, and grow back once there's plenty.
    const n = people.length
    const right = PLANS.findIndex((p) => n <= p.most)
    const now = PLANS.indexOf(this.plan)
    if (!this.seats.length || right > now || (right < now && n <= PLANS[now - 1].most * 0.7 && !v.lost.some((o) => v.hour - o.hour < 24))) this.deal(PLANS[right])
    const seated = new Set(this.seats.map((s) => s.who))
    for (const p of people) if (!seated.has(p)) this.sit(v, p)
  }

  private deal(plan: Rows) {
    this.plan = plan
    this.moves++
    this.seats = Array.from({ length: plan.cols * plan.rows }, (_, i) => ({ col: i % plan.cols, row: Math.floor(i / plan.cols), who: null, gap: false }))
  }

  private sit(v: Valley, p: Person) {
    const { cols, rows, dx, dy } = this.plan
    const free = this.seats.filter((s) => !s.who)
    if (!free.length) return
    const apart = (s: Seat, x: number, y: number) => Math.hypot((s.col - x) * dx, (s.row - y) * dy)
    const taken = this.seats.filter((s) => s.who)
    let near = taken.filter((s) => s.who!.home === p.home)
    const lone = !near.length
    if (lone && taken.length) {
      // A new household sits by the neighbors.
      const at = v.plots[p.home]
      const far = (s: Seat) => { const o = v.plots[s.who!.home]; return Math.hypot(o.x - at.x, o.y - at.y) }
      const close = Math.min(...taken.map(far))
      near = taken.filter((s) => far(s) === close)
    }
    const x = near.length ? near.reduce((n, s) => n + s.col, 0) / near.length : (cols - 1) / 2
    const y = near.length ? near.reduce((n, s) => n + s.row, 0) / near.length : (rows - 1) / 2
    const cost = (s: Seat) => apart(s, x, y) + apart(s, (cols - 1) / 2, (rows - 1) / 2) * 0.35 - (s.gap ? dx * 1.6 : 0) + (hash(p.id, s.col, s.row) % 10) * 0.2
    const best = free.reduce((a, b) => (cost(b) < cost(a) ? b : a))
    best.who = p
    best.gap = false
  }

  /** The top left corner of a seat's face. */
  spot(s: Seat): [number, number] {
    const { size, cols, rows, dx, dy } = this.plan
    return [Math.round((WIDTH - (cols - 1) * dx - size) / 2 + s.col * dx), Math.round((HEIGHT - (rows - 1) * dy - size) / 2 + s.row * dy)]
  }
}
