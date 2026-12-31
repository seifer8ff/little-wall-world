import { textWidth } from './font'
import { letters } from './monument'
import { canvas, css, type Pic } from './art'
import { DAY, type Kind, type News, type Valley } from './sim'

const INK: Record<Kind, string> = { good: 'Y', gold: 'S', bad: 'O', sad: 'B', water: 'B', sick: 'Z' }
/** News that can't wait. */
const URGENT = new Set<Kind>(['bad', 'sad', 'water', 'sick'])
/** Seconds a message stays up, at least: the usual, and when something urgent is waiting. */
const STAY = 3.4
const RUSH = 1.5
/** News that has waited this long is no longer true enough to tell. */
const STALE = 6

/**
 * The latest news, one message at a time. Nothing is told before it can be
 * seen, and nothing is told once it's over.
 */
export class Bar {
  readonly pic: Pic
  private g: CanvasRenderingContext2D
  private valley: Valley | null = null
  private seen = 0
  private queue: { news: News; ready: number | null; since: number }[] = []
  private shown = -99
  /** Seconds to wait for something to be seen before giving up on telling it. */
  patience = 40
  constructor() { [this.pic, this.g] = canvas(1120, 94) }

  /** `ready` says whether what a message waits for is on the screen yet. */
  update(v: Valley, now: number, ready: (waits: string) => boolean) {
    const t = now / 1000
    if (v !== this.valley) {
      this.valley = v
      this.queue = []
      this.seen = v.news.length
      // When the page is opened, only what has just happened is news, or what's still waiting to be seen.
      for (const news of v.news) if (v.hour - news.hour < (news.waits ? DAY : 2)) this.queue.push({ news, ready: null, since: t })
    }
    // After a jump, only the newest is worth telling.
    if (v.news.length - this.seen > 6) { this.seen = v.news.length - 1; this.queue = []; this.shown = -99 }
    for (; this.seen < v.news.length; this.seen++) this.queue.push({ news: v.news[this.seen], ready: null, since: t })
    for (const q of this.queue) if (q.ready === null && (!q.news.waits || ready(q.news.waits))) q.ready = t
    this.queue = this.queue.filter((q) => (q.ready === null ? t - q.since < this.patience : t - q.ready < STALE))
    const can = this.queue.filter((q) => q.ready !== null)
    if (!can.length) return
    const next = can.find((q) => URGENT.has(q.news.kind)) ?? can[0]
    if (t - this.shown < (URGENT.has(next.news.kind) ? RUSH : STAY)) return
    this.queue.splice(this.queue.indexOf(next), 1)
    this.shown = t
    this.write(next.news.text, INK[next.news.kind])
  }
  /** Fades out what's there, and puts this in its place. */
  write(text: string, ink = 'W') {
    this.pic.style.opacity = '0'
    setTimeout(() => {
      this.g.clearRect(0, 0, 1120, 94)
      const big = text.toUpperCase()
      if (big) letters(this.g, big, 560, 24, Math.min(7, Math.floor(1100 / textWidth(big))), css(ink))
      this.pic.style.opacity = '1'
    }, 350)
  }
}
