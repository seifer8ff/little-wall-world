import { events } from '../core/registry'
import { DAY, HOUR } from '../core/time'
import type { World } from '../core/types'
import { SEASONS } from '../core/time'
import { yearOf } from '../core/world'
import { newsColor } from './bar'
import { baby, next, nothing, reach, start, type Trial } from './trials'

export interface MenuActions {
  world(): World
  testing(): boolean
  /** Tries something on a copy, so the real family is never touched. Returns why it couldn't, or null. */
  test(trial: Trial, minutesPerSecond: number): string | null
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

  const said = el('p', '', 'said')
  said.setAttribute('role', 'status')
  const attempt = (text: string, trial: () => Trial, rate = 1) => button(text, () => {
    const t = trial()
    const go = () => {
      const why = a.test(t, rate)
      said.textContent = why ?? ''
      if (!why) done()
    }
    if (!t.ahead) return go()
    // Running ahead can take the tablet a few seconds, so say so first.
    said.textContent = 'Running ahead\u2026'
    setTimeout(go, 60)
  })
  const title = (id: string) => id[0].toUpperCase() + id.slice(1).replace('-', ' ')

  panel.replaceChildren(
    el('h2', 'Valley menu'),
    stats,
    el('h3', 'Try things on a test copy'),
    row(
      ...[['1 minute a second', 1], ['1 hour a second', HOUR], ['6 hours a second', 6 * HOUR]].map(([t, n]) => attempt(String(t), () => nothing, Number(n))),
      button('Back to the real valley', () => { a.stopTest(); done() }),
    ),
    said,
    // Every event appears here by itself, and so do the parts of long ones.
    row(attempt('Birth', () => baby), ...events.all().filter((e) => e.scale !== 'major').map((e) => attempt(title(e.id), () => start(e.id)))),
    ...events.all().filter((e) => e.scale === 'major').map((e) => row(
      attempt(title(e.id), () => start(e.id)),
      ...e.phases.flatMap((p) => (p.part ? [attempt(`${title(e.id)}: ${p.part.name}`, () => reach(e.id, p.id))] : [])),
    )),
    row(attempt('Skip to the next part', next)),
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
