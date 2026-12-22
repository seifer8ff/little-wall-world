import { BAR_WIDTH, glyph, textWidth } from '../core/font'
import { days, hours } from '../core/time'
import type { News, NewsKind, World } from '../core/types'
import { canvas, css } from './art'

const COLORS: Record<NewsKind, string> = { good: 'Y', death: 'B', water: 'W', fire: 'O', strange: 'S' }
export const newsColor = (k: NewsKind) => css(COLORS[k])
const HOLD = 20_000
/** Matches the transition in style.css. */
const FADE = 1600

/** The message bar. News waits its turn, then the most important item stays. */
export class Bar {
  readonly pic: HTMLCanvasElement
  private g: CanvasRenderingContext2D
  private queue: News[] = []
  private current: News | null = null
  private since = 0
  private seen = -1
  private shown = ''
  private fading = 0

  /** Called when fresh news appears, not when old news returns. */
  onNews: (n: News) => void = () => {}

  constructor() { [this.pic, this.g] = canvas(BAR_WIDTH + 4, 13) }

  /** Start again on a new world, or after catching up on missed time. */
  reset(w: World, seen: number) {
    this.queue = []
    const missed = w.news.filter((n) => n.t > seen)
    this.current = pick(missed) ?? pick(w.news.filter((n) => n.t > w.time - days(1))) ?? w.news[w.news.length - 1] ?? null
    this.seen = w.time
    // Anything new may appear straight away.
    this.since = performance.now() - HOLD
  }

  latest() { return this.current }

  update(w: World, now: number) {
    const fresh = w.news.filter((n) => n.t > this.seen)
    if (fresh.length) {
      this.seen = w.time
      this.queue.push(...fresh.sort((a, b) => b.importance - a.importance))
      if (this.queue.length > 4) this.queue = this.queue.sort((a, b) => b.importance - a.importance).slice(0, 4)
    }
    if (this.queue.length && now - this.since > HOLD) {
      const n = this.queue.shift()!
      this.show(n, now)
      this.onNews(n)
    }
    else if (!this.queue.length && this.current && now - this.since > HOLD) {
      // Small news gives way to the last big news after a little while.
      const best = pick(w.news.filter((n) => n.t > w.time - hours(12)))
      const settled = w.time - this.current.t > (this.current.importance === 1 ? 15 : 60)
      if (best && best !== this.current && settled && best.importance > this.current.importance) this.show(best, now)
    }
    this.draw(this.current?.text ?? '', this.current?.kind ?? 'good', now)
  }
  private show(n: News, now: number) { this.current = n; this.since = now }

  /** News never flashes. The old message fades away and the new one fades in. */
  private draw(text: string, kind: NewsKind, now: number) {
    if (this.shown === text + kind) return
    if (this.shown && !this.fading) { this.fading = now; this.pic.style.opacity = '0' }
    if (this.fading && now - this.fading < FADE) return
    this.fading = 0
    this.shown = text + kind
    this.pic.style.opacity = '1'
    this.g.clearRect(0, 0, this.pic.width, this.pic.height)
    this.g.fillStyle = newsColor(kind)
    let x = Math.max(0, Math.floor((this.pic.width - textWidth(text)) / 2))
    for (const c of text) {
      if (c === ' ') { x += 4; continue }
      const rows = glyph(c)
      rows.forEach((r, y) => [...r].forEach((b, dx) => b === '1' && this.g.fillRect(x + dx, y + 3, 1, 1)))
      x += rows[0].length + 1
    }
  }
}
/** The most important news, and the latest of those. */
const pick = (list: News[]): News | null => list.reduce<News | null>((a, b) => (!a || b.importance >= a.importance ? b : a), null)
