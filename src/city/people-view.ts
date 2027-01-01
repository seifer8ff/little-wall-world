import { W, type Cell } from './land'
import { pic } from './art'
import { under, type Body } from './folk'
import { TOOLS } from './tools'
import type { Queue } from './land-view'
import type { Valley } from './sim'
import type { View } from './view'
import type { Woodfolk } from './woodfolk'

/** What somebody carries on the way to each kind of work, and what they're loaded with. */
const [WOOD, STONE, GLASS] = ['T8,28', 'T0,30', 'T0,30@BIbB']
const BRING: Record<string, string> = {
  house: WOOD, raise: WOOD, patch: WOOD, bridge: WOOD, raft: WOOD, stake: WOOD, plank: WOOD, beacon: WOOD, weave: WOOD, span: WOOD, boat: WOOD,
  lay: STONE, brick: STONE, kiln: STONE, dike: STONE, fill: STONE, mason: STONE, pane: GLASS, mend: GLASS,
  field: '=sack', plant: '=sack', soil: '=sack', lantern: '=sack', scrub: '=pail',
}
const LOADS: Record<string, string> = { pail: '=pail', stone: 'T0,30@BgbhIW', sand: 'T2,3', fish: '=fish', glass: GLASS, log: WOOD }
/** Nobody swings a tool at these. */
const REST = /^(stack|queue|stroll|lantern|sit|visit|look|hop|warm)$/
/** Work without an end that is still hard work. */
const HARD = /^(cut|tend|mason|mine|dump|lash|haul|bail|roof|dust|mop|chop|pack|stoke|cook|douse|drag|launch|grub)$/
const GREEN = '@SZWZBZOZYZRzrzbzkz'

/** People, drawn the same way in every age. Each age only adds what's its own. */
export class People {
  /** How far each mason has climbed, from 0 on the ground to 1 on the scaffolding, and which place there is theirs. */
  private readonly masons = new Map<number, { up: number; post: number }>()
  /** Where the masons stand, in pixels: the row being laid now. */
  scaffold: { left: number; right: number; y: number; base: number } | null = null
  /** The sand ramp, if there is one: how high it goes, and where on the picture each height of it is. */
  slope: { rise: number; at: (up: number) => [number, number] } | null = null
  /** How high up the ramp each carrier is, in pixels. */
  private readonly climbers = new Map<number, number>()
  private time = 0
  constructor(private view: View) {}

  art(w: Body, n: number, frame: number, t: number, tossed = false) {
    this.time = t
    const beat = (frame + n) % 2
    const what = w.job?.what ?? ''
    // Some work is done on the move.
    const busy = w.working && (!w.path.length || !!(w.job as { cells?: Cell[] } | null)?.cells) && !REST.test(what)
    const pose = w.ablaze !== undefined || tossed ? 3 + (Math.floor(t * 6 + n) % 2) : w.down ? 5 : w.working && w.bucket ? 3 : busy ? 3 + (w.job?.key || HARD.test(what) ? beat : 0) : w.path.length || (what === 'stack' && this.climbers.has(w.who)) ? 1 + beat : 1
    return `C${pose},${w.look}${w.ill ? GREEN : ''}`
  }
  /** Where somebody is on the picture. Masons climb to the scaffolding, and miners stand on either side of the rock. */
  place(w: Body, dt: number): { x: number; y: number; up: number } {
    const [x, y] = [w.x * 16, w.y * 16 - 3]
    const side = w.job?.post ?? 0
    const s = this.scaffold
    if (w.job?.what === 'mine' && w.working) return { x: Math.max(0, Math.min(W * 16 - 16, x + (side % 2 ? 11 : -11))), y: y + 1 + (side % 2) * 3, up: 0 }
    // Up the ramp with a stone, and back down again. If something calls them away, they're quick about it.
    const { slope } = this
    const high = this.climbers.get(w.who) ?? 0
    if (slope && (high || w.job?.what === 'stack')) {
      const q = w.job?.what === 'stack' && w.working ? 1 - w.busy / w.job.takes : null
      const h = Math.min(slope.rise, q === null ? high - dt * 60 : slope.rise * Math.min(1, 2 * q, 2 - 2 * q))
      if (h > 0) { this.climbers.set(w.who, h); const [a, b] = slope.at(h); return { x: a - 8, y: b - 15, up: 1 } }
      this.climbers.delete(w.who)
    }
    const to = s && w.job?.what === 'mason' && w.working ? 1 : 0
    const was = this.masons.get(w.who)
    if (!s || (!to && !was?.up)) { this.masons.delete(w.who); return { x, y, up: 0 } }
    const post = to ? side : was!.post
    const up = Math.max(0, Math.min(1, (was?.up ?? 0) + (to ? dt : -dt) * 0.7))
    this.masons.set(w.who, { up, post })
    return { x: x + (s.left + (s.right - s.left - 16) * (0.15 + 0.35 * post) - x) * up, y: y + (s.y - 15 - y) * up, up }
  }
  /** Whatever they have in their arms. */
  carries(w: Body, x: number, y: number, woodfolk: Pick<Woodfolk<Body>, 'empty'>) {
    const g = this.view.g
    const [X, Y] = [Math.round(x), Math.round(y)]
    const what = w.job?.what ?? ''
    const way = w.path.length && !w.working && what !== w.load && !woodfolk.empty(w)
    const thing = (w.load && LOADS[w.load]) || (way && BRING[what]) || (w.going && '=sack')
    if (w.working) TOOLS[what]?.(g, X, Y, Math.floor(this.time * 1.6 + w.who) % 2)
    if (thing) g.drawImage(pic(thing), X + 3, Y - 7, 11, 11)
    const sacks = w.sacks ?? 1
    if (w.load === 'in' || w.load === 'home') for (let k = 0; k < sacks; k++) g.drawImage(pic(w.load === 'in' ? '=crate' : '=sack'), X + 2 + [0, -4, 4][k], Y - 9 - (!k && sacks > 1 ? 5 : 0), 12, 12)
  }
  /** Up to the waist in the water. */
  wades(art: string, x: number, y: number, beat: number) {
    const g = this.view.g
    g.drawImage(pic(art), 0, 0, 16, 9, Math.round(x), Math.round(y + 6), 16, 9)
    g.fillStyle = 'rgba(249,245,239,.8)'
    g.fillRect(Math.round(x) + 1 + beat, Math.round(y) + 15, 13, 1)
  }
  /** Fire on their clothes, snow and wood in their hands, and the look of a fever. */
  around(v: Valley, w: Body, n: number, x: number, y: number, queue: Queue, t: number) {
    const { view } = this
    view.flames.person(w, x, y, queue, t)
    view.snows.person(w, x, y, queue, t)
    view.woods.person(v, w, x, y, queue, t)
    if (w.ill) queue.push({ y: 990, draw: () => {
      for (let k = 0; k < 4; k++) {
        const q = (t * 0.45 + k / 4 + n * 0.21) % 1
        view.g.fillStyle = `rgb(${200 - q * 60},${240 - q * 70},100)`
        view.g.fillRect(Math.round(x + 8 + Math.sin(q * 7 + k) * 5), Math.round(y + 4 - q * 24), k % 2 ? 2 : 3, k % 2 ? 2 : 3)
      }
    } })
  }
  /** Chips fly with every few blows of a miner. */
  chips(w: Body, t: number, dt: number) {
    if (w.job?.what !== 'mine' || !w.working || w.job.post! % 2) return
    const beat = (s: number) => Math.floor(s * 1.1 + w.job!.post! * 0.2)
    if (beat(t) !== beat(t - dt)) this.view.puff((under(w) % W) * 16 + 8, w.y * 16 + 12, 0.5, beat(t) * 7 + w.who)
  }
}
