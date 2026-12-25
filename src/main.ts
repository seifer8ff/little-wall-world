import './view/style.css'
import { createWorld, fromText, tick, toText } from './core/index'
import type { World } from './core/types'
import { daylight, hour, season, yearOf } from './core/world'
import { loadArt } from './view/art'
import { Bar } from './view/bar'
import { FamilyView } from './view/family'
import { MapView } from './view/map'
import { arrange } from './view/layout'
import { Spotlight } from './view/spotlight'
import { showHistory, showMenu, type MenuActions } from './view/menu'

const KEY = 'little-wall-world-family'
/** What it was called before. Anything saved under that name still loads. */
const OLD = 'living-valley'
const MINUTE = 60_000
const $ = (id: string) => document.getElementById(id)!
const nowMinute = () => Math.floor(Date.now() / MINUTE)
const offset = () => -new Date().getTimezoneOffset()

/* ---- saving ---- */
function load(): { world: World; seen: number } {
  try {
    for (const key of [KEY, `${KEY}-backup`, OLD, `${OLD}-backup`]) {
      const text = localStorage.getItem(key)
      if (!text) continue
      try {
        const world = fromText(text)
        world.utcOffset = offset()
        return { world, seen: world.time }
      } catch (e) { console.warn('Could not read', key, e) }
    }
  } catch { /* storage is unavailable */ }
  return { world: createWorld(Math.floor(Math.random() * 1e9), nowMinute(), offset()), seen: -1 }
}
let lastBackup = 0
function save() {
  try {
    const text = toText(real)
    localStorage.setItem(KEY, text)
    if (real.time - lastBackup > 720) { localStorage.setItem(`${KEY}-backup`, text); lastBackup = real.time }
  } catch { /* storage is full or unavailable: the valley still runs */ }
}

/* ---- the two worlds: the real one, and a copy to play with ---- */
await loadArt()
const first = load()
let real = first.world
let test: { world: World; rate: number; carry: number } | null = null
const shown = () => test?.world ?? real

const map = new MapView()
$('map').append(map.pic)
const bar = new Bar()
$('bar').append(bar.pic)
const family = new FamilyView($('family'), showCard)
const spotlight = new Spotlight($('card'), map.pic, (id) => family.frameOf(id))
// In a fast test copy, everything is news, so only births, deaths and the like move the view.
bar.onNews = (n) => { if (!test || test.rate <= 2 || n.importance > 2) spotlight.news(n, shown(), performance.now()) }

/** Runs the real valley up to the present, a slice at a time so the screen never freezes. */
let behind = true
let seen = first.seen
function catchUp(limit: number): boolean {
  const target = nowMinute() - real.startMinute
  if (real.time >= target) { behind = false; return false }
  const stop = performance.now() + limit
  const before = real.time
  while (real.time < target && performance.now() < stop) tick(real)
  if (real.time >= target) {
    const caughtUp = behind || target - before > 5
    if (caughtUp) {
      bar.reset(real, seen)
      // Big news from while the screen was asleep still gets its moment.
      const missed = bar.latest()
      if (!test && missed && missed.importance > 2 && missed.t > Math.max(seen, real.time - 720)) { refresh(); spotlight.news(missed, real, performance.now()) }
    }
    seen = real.time
    behind = false
    if (caughtUp || real.time % 5 === 0) save()
  } else behind = true
  return true
}
function runTest(dt: number): boolean {
  if (!test) return false
  test.carry += (dt / 1000) * test.rate
  const stop = performance.now() + 25
  let moved = false
  while (test.carry >= 1 && performance.now() < stop) { tick(test.world); test.carry--; moved = true }
  test.carry = Math.min(test.carry, test.rate)
  return moved
}

/* ---- drawing ---- */
let last = 0
let minuteBegan = performance.now()
let flames = 0
let frames = 0
let fps = 0
let fpsSince = performance.now()
let worst = 0

function refresh() {
  const w = shown()
  map.update(w)
  family.update(w)
  spotlight.remember(w)
  $('stage').classList.toggle('night', daylight(w) < 0.3 && (hour(w) > 21.5 || hour(w) < 6))
}
function frame(now: number) {
  requestAnimationFrame(frame)
  // Twelve frames a second suits the art and keeps the tablet cool.
  if (now - last < 78) return
  const dt = Math.min(500, now - last)
  last = now
  const start = performance.now()
  const realMoved = catchUp(65)
  const moved = test ? runTest(dt) : realMoved && !behind
  if (moved) { minuteBegan = now; refresh() }
  const w = shown()
  // Between minutes, real time tells us how far along we are.
  const ms = test ? now - minuteBegan : Date.now() % MINUTE
  map.draw(w, now, ms, test ? 1000 / Math.min(12, test.rate) : MINUTE)
  bar.update(w, now)
  spotlight.tick(now)
  if (now - flames > 450) { flames = now; family.animate() }
  frames++
  worst = Math.max(worst, performance.now() - start)
  if (now - fpsSince > 5000) { fps = (frames * 1000) / (now - fpsSince); frames = 0; fpsSince = now }
}

/* ---- fitting the screen ---- */
let layout = arrange(1280, 800, 1)
function fit() {
  // Work in real pixels, so the art lands exactly on the screen's grid even
  // when the browser reports a smaller page, as the Fire does.
  const ratio = window.devicePixelRatio || 1
  const w = Math.max(1, Math.round(innerWidth * ratio))
  const h = Math.max(1, Math.round(innerHeight * ratio))
  const l = (layout = arrange(w, h, ratio))
  const stage = $('stage')
  stage.classList.toggle('tall', l.tall)
  Object.assign(stage.style, { width: `${w}px`, height: `${h}px`, transform: `scale(${1 / ratio})` })
  const vars = { u: l.unit, menu: l.menu, face: l.cell.scale, cellw: l.cell.w, cellh: l.cell.h }
  for (const [k, v] of Object.entries(vars)) stage.style.setProperty(`--${k}`, String(v))
  for (const id of ['family', 'map', 'bar'] as const) {
    const b = l[id]
    Object.assign($(id).style, { left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px` })
  }
  Object.assign($('tag').style, { top: `${l.map.y + 12 * l.menu}px`, right: `${w - l.map.x - l.map.w + 12 * l.menu}px` })
  bar.fit(l)
  family.fit(l)
  spotlight.fit(l)
  refresh()
}
addEventListener('resize', fit)
fit()

/* ---- touch ---- */
function showCard(frame: number) {
  const w = shown()
  const p = w.people.find((o) => o.id === w.frames[frame]?.person)
  if (p) spotlight.tap(p, w, performance.now())
}
// Tap the map to put the view back, or drag it when the valley is bigger than the screen.
let finger: { x: number; y: number; moved: boolean } | null = null
$('map').addEventListener('pointerdown', (e) => { finger = { x: e.clientX, y: e.clientY, moved: false }; $('map').setPointerCapture(e.pointerId) })
$('map').addEventListener('pointermove', (e) => {
  if (!finger || (!finger.moved && Math.abs(e.clientX - finger.x) + Math.abs(e.clientY - finger.y) < 8)) return
  $('map').classList.add('dragging')
  spotlight.drag((e.clientX - finger.x) * devicePixelRatio, (e.clientY - finger.y) * devicePixelRatio, performance.now())
  finger = { x: e.clientX, y: e.clientY, moved: true }
})
$('map').addEventListener('pointerup', () => { if (finger && !finger.moved) spotlight.clear() })
for (const e of ['pointerup', 'pointercancel']) $('map').addEventListener(e, () => { finger = null; $('map').classList.remove('dragging') })

const actions: MenuActions = {
  world: shown,
  testing: () => !!test,
  test(trial, rate) {
    const w = fromText(toText(shown()))
    const why = trial.ahead?.(w)
    if (why) return why
    const since = w.time
    tick(w) // so that news from the trial counts as new
    const cant = trial.now(w)
    if (cant) return cant
    test = { world: w, rate, carry: 0 }
    spotlight.clear()
    bar.reset({ ...w, time: since }, since)
    $('tag').hidden = false
    refresh()
    return null
  },
  stopTest() { test = null; spotlight.clear(); $('tag').hidden = true; bar.reset(real, real.time); refresh() },
  save: () => toText(real),
  load(text) { const w = fromText(text); w.utcOffset = offset(); real = w; actions.stopTest(); save() },
  restart() { real = createWorld(Math.floor(Math.random() * 1e9), nowMinute(), offset()); actions.stopTest(); bar.reset(real, -1); save() },
  stats: () => {
    const w = shown()
    const h = hour(w)
    return [
      `Year ${yearOf(w)}, ${season(w)}, ${Math.floor(h)}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`,
      `Stores: ${Object.entries(w.goods).map(([k, v]) => `${Math.round(v)} ${k}`).join(', ')}`,
      `Screen: page ${innerWidth}x${innerHeight}, pixel ratio ${devicePixelRatio}, ${layout.tall ? 'upright' : 'sideways'}, ${layout.count} portraits, map scale ${layout.zoom.toFixed(2)}${Number.isInteger(layout.zoom) ? ' (sharp)' : ''}`,
      `Speed: ${fps.toFixed(1)} frames a second, slowest ${worst.toFixed(0)} ms`,
      `Browser: ${/Chrome\/(\d+)/.exec(navigator.userAgent)?.[1] ?? 'unknown'}`,
    ]
  },
}

let hold = 0
let held = false
const barButton = $('bar')
barButton.addEventListener('pointerdown', () => { held = false; hold = window.setTimeout(() => { held = true; showMenu($('panel'), actions) }, 1200) })
for (const e of ['pointerup', 'pointerleave', 'pointercancel']) barButton.addEventListener(e, () => clearTimeout(hold))
barButton.onclick = () => { if (!held) showHistory($('panel'), shown()) }
addEventListener('contextmenu', (e) => e.preventDefault())

/* ---- staying on for months ---- */
let lock: WakeLockSentinel | null = null
async function stayAwake() {
  if (document.visibilityState !== 'visible' || (lock && !lock.released)) return
  try { lock = await navigator.wakeLock.request('screen') } catch { /* needs a kiosk app or a tap */ }
}
document.addEventListener('visibilitychange', () => (document.visibilityState === 'hidden' ? save() : stayAwake()))
addEventListener('pointerdown', stayAwake)
addEventListener('pagehide', save)
stayAwake()

// A quiet reload at 4 in the morning clears memory and picks up new versions,
// but only when the site can be reached.
const opened = Date.now()
setInterval(async () => {
  if (new Date().getHours() !== 4 || Date.now() - opened < 6 * 60 * MINUTE || test) return
  try {
    if ((await fetch(location.href, { cache: 'no-store' })).ok) { save(); location.reload() }
  } catch { /* offline: try again later */ }
}, 10 * MINUTE)

bar.reset(real, first.seen)
save()
refresh()
requestAnimationFrame(frame)
