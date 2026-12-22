import { events } from '../core/registry'
import { DAY, HOUR } from '../core/time'
import type { World } from '../core/types'
import { SEASONS } from '../core/time'
import { yearOf } from '../core/world'
import { newsColor } from './bar'

export interface MenuActions {
  world(): World
  testing(): boolean
  /** Runs a change on a copy, so the real family is never touched. */
  test(change: (w: World) => void, minutesPerSecond: number): void
  stopTest(): void
  save(): string
  load(text: string): void
  restart(): void
  stats(): string[]
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = '') => {
  const e = document.createElement(tag)
  e.textContent = text
  e.className = cls
  return e
}

/** Recent history, opened by tapping the message bar. */
export function showHistory(panel: HTMLElement, w: World) {
  panel.replaceChildren(el('h2', 'Recent history'))
  const list = el('ol')
  for (const n of w.news.slice(-60).reverse()) {
    const li = el('li')
    const when = { ...w, time: n.t }
    li.append(el('span', `Year ${yearOf(when)}, ${SEASONS[Math.floor(n.t / (2 * DAY)) % 4]}`, 'when'))
    const t = el('span', n.text)
    t.style.color = newsColor(n.kind)
    li.append(t)
    list.append(li)
  }
  panel.append(list, closer(panel))
  panel.hidden = false
}
const closer = (panel: HTMLElement) => {
  const b = el('button', 'Close', 'close')
  b.onclick = () => (panel.hidden = true)
  return b
}

/** The hidden menu, opened by holding the message bar. */
export function showMenu(panel: HTMLElement, a: MenuActions) {
  const button = (text: string, run: () => void) => { const b = el('button', text); b.onclick = run; return b }
  const row = (...items: HTMLElement[]) => { const r = el('div', '', 'row'); r.append(...items); return r }
  const done = () => (panel.hidden = true)
  const stats = el('pre', a.stats().join('\n'))
  const timer = setInterval(() => (panel.hidden ? clearInterval(timer) : (stats.textContent = a.stats().join('\n'))), 1000)

  const box = el('textarea')
  box.id = 'save-text'
  box.setAttribute('aria-label', 'Saved valley')
  box.placeholder = 'Paste a saved valley here, then press Load'
  const note = el('p')

  panel.replaceChildren(
    el('h2', 'Valley menu'),
    stats,
    el('h3', 'Try things on a test copy'),
    row(
      ...[['1 minute a second', 1], ['1 hour a second', HOUR], ['6 hours a second', 6 * HOUR]].map(([t, n]) => button(String(t), () => { a.test(() => {}, Number(n)); done() })),
      button('Back to the real valley', () => { a.stopTest(); done() }),
    ),
    // Every event appears here by itself.
    row(...events.all().map((e) => button(`Start: ${e.id}`, () => { a.test((w) => startSoon(w, e.id), 1); done() }))),
    el('h3', 'Backup'),
    row(
      button('Show save', () => { box.value = a.save(); box.select(); note.textContent = 'Copy this text and keep it somewhere safe.' }),
      button('Load', () => { try { a.load(box.value); done() } catch (e) { note.textContent = e instanceof SyntaxError ? 'That is not a saved valley.' : String((e as Error).message) } }),
      confirming('Start a new family', () => { a.restart(); done() }),
    ),
    box,
    note,
    closer(panel),
  )
  panel.hidden = false
}
let startSoon: (w: World, id: string) => void = () => {}
export const setStarter = (f: typeof startSoon) => (startSoon = f)

function confirming(text: string, run: () => void) {
  const b = el('button', text)
  let armed = false
  b.onclick = () => {
    if (armed) return run()
    armed = true
    b.textContent = 'Press again to end this family'
    setTimeout(() => { armed = false; b.textContent = text }, 4000)
  }
  return b
}
