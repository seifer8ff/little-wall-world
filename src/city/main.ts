import { loadArt } from '../view/art'
import { Bar } from './bar'
import { begin, catchUp, clock, fromText, load, save, steady, toText } from './real'
import { Side } from './side'
import { DAY, PHASES, TROUBLE, living, newValley, over, progress, stage, step, villageDay, type Phase, type Valley } from './sim'
import { View } from './view'

// The valley on the wall, on the real clock. Holding the message bar opens a menu, with a sped-up copy to play with.
const $ = (id: string) => document.getElementById(id)!
const asked = Number(new URLSearchParams(location.search).get('seed'))

let real = load(Date.now())
/** A copy to play with. The real valley carries on behind it. */
let trial: Valley | null = asked ? newValley(asked) : null
/** Hours of valley time for each second watched, in the copy. */
let speed = 4.6
let paused = false
let carry = 0
/** When the old wonder is due to fall, if a button asked for it. */
let falling = 0
// For looking around from the console, and for tools that take pictures of it.
Object.defineProperty(window, 'valley', { get: () => trial ?? real.valley })

const PARTS: Record<Phase, string> = { grow: '', build: 'Building', gold: 'Golden age', flood: 'The flood', after: 'The next age' }
const STAGES = { camp: 'First cabin', hamlet: 'Hamlet', village: 'Village', city: 'City', golden: 'Golden age' }
/** Years of eight days, as on the side panel. */
const when = (v: Valley) => { const d = villageDay(v); return !d ? '' : d <= 8 ? `Day ${d} · ` : `Year ${Math.floor((d - 1) / 8) + 1}, day ${((d - 1) % 8) + 1} · ` }
const describe = (v: Valley) => `${when(v)}${v.empty !== null ? 'Nobody left' : PARTS[v.phase] || STAGES[stage(v)]}`

async function start() {
  await loadArt()
  const view = new View()
  const side = new Side()
  const bar = new Bar()
  $('map').append(view.pic)
  $('side').append(side.pic)
  $('bar').append(bar.pic)

  const fit = () => {
    const room = innerHeight - $('tools').offsetHeight
    const s = Math.min(innerWidth / 1280, room / 800)
    $('stage').style.transform = `translate(${Math.max(0, (innerWidth - 1280 * s) / 2)}px, ${Math.max(0, (room - 800 * s) / 2)}px) scale(${s})`
  }
  addEventListener('resize', fit)
  // The buttons can wrap onto another row at any time, and must never cover the picture.
  new ResizeObserver(fit).observe($('tools'))

  // ---- The copy to play with ----------------------------------------------
  const play = (v: Valley | null) => { trial = v; carry = 0; falling = 0; $('tools').hidden = !v; bar.patience = v ? 40 : 10_800; fit() }
  play(trial)
  const restart = (seed: number) => play(newValley(seed))
  const skipTo = (there: (v: Valley) => boolean, again = PHASES.indexOf(trial!.phase) > PHASES.indexOf('build')) => {
    if (again || there(trial!)) restart(trial!.seed)
    for (let n = 0; n < 9000 && !there(trial!); n++) step(trial!)
  }
  const jumps: Record<string, () => void> = {
    start: () => restart(trial!.seed),
    hamlet: () => skipTo((v) => v.houses.length >= 5 && v.empty === null && !v.stones, trial!.houses.length >= 5),
    city: () => skipTo((v) => v.phase === 'build' && progress(v) > 0.45),
    gold: () => skipTo((v) => v.phase === 'gold'),
    end: () => skipTo((v) => v.phase === 'flood'),
    next: () => restart(trial!.seed + 1),
  }
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-jump]')) b.onclick = () => jumps[b.dataset.jump!]()
  // Trouble on demand, in whatever valley is on the screen.
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-trouble]')) b.onclick = () => {
    if ((trial!.phase !== 'grow' && trial!.phase !== 'build') || trial!.empty !== null || !trial!.houses.length) jumps.city()
    const id = b.dataset.trouble!
    // It only falls once an age, so go back to when it still stood.
    if (id === 'fall' && trial!.fell !== null) {
      restart(trial!.seed)
      for (let n = 0; n < 40 * DAY || (n < 110 * DAY && trial!.houses.length < 7 && trial!.fell === null); n++) step(trial!)
      // Long enough to see it standing.
      falling = performance.now() + 2500
      return
    }
    if (id === 'gone') { for (const p of living(trial!)) trial!.people[trial!.people.indexOf(p)] = null; trial!.people = []; trial!.empty = trial!.hour; trial!.news.push({ hour: trial!.hour, text: 'The houses stand empty', kind: 'sad' }) }
    else { trial!.cold = trial!.blight = trial!.fever = trial!.storm = trial!.high = null; TROUBLE[id](trial!) }
    trial!.nextEvent = Math.max(trial!.nextEvent, trial!.hour + 9 * DAY)
  }
  const speeds = [...document.querySelectorAll<HTMLButtonElement>('[data-speed]')]
  for (const b of speeds) b.onclick = () => { speed = Number(b.dataset.speed); for (const o of speeds) o.setAttribute('aria-pressed', String(o === b)) }
  $('back').onclick = () => play(null)
  $('pause').onclick = () => { paused = !paused; $('pause').textContent = paused ? 'Play' : 'Pause' }

  // ---- The menu -------------------------------------------------------------
  let frames = 0
  let fps = 0
  let slowest = 0
  let since = performance.now()
  const show = (open: boolean) => {
    $('menu').hidden = !open
    if (!open) return
    const v = real.valley
    $('fresh').textContent = 'Start over'
    $('now').textContent = `${describe(v)}, ${living(v).length} people. A year goes by here every real day.`
    $('stats').textContent = `Page ${innerWidth} x ${innerHeight}, pixel ratio ${devicePixelRatio}. ${fps.toFixed(0)} frames a second, slowest ${slowest.toFixed(0)} ms. Browser ${/Chrome\/(\d+)/.exec(navigator.userAgent)?.[1] ?? 'unknown'}.`
    slowest = 0
  }
  let hold = 0
  $('bar').addEventListener('pointerdown', () => { hold = window.setTimeout(() => show(true), 1200) })
  for (const e of ['pointerup', 'pointerleave', 'pointercancel']) $('bar').addEventListener(e, () => clearTimeout(hold))
  addEventListener('contextmenu', (e) => e.preventDefault())
  $('close').onclick = () => show(false)
  $('menu').onclick = (e) => { if (e.target === $('menu')) show(false) }
  $('play').onclick = () => { play(fromText(toText(real)).valley); show(false) }
  $('full').onclick = () => { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}); show(false) }
  $('save').onclick = () => {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([toText(real)], { type: 'application/json' }))
    link.download = `living-valley-${new Date().toISOString().slice(0, 10)}.json`
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
  }
  const file = $('file') as HTMLInputElement
  $('load').onclick = () => file.click()
  file.onchange = async () => {
    try {
      const r = fromText(await file.files![0].text())
      steady(r, Date.now())
      real = r
      save(real)
      play(null)
      show(false)
    } catch { $('now').textContent = "That file isn't a valley backup. Nothing was changed." }
    file.value = ''
  }
  $('fresh').onclick = () => {
    if ($('fresh').textContent === 'Start over') { $('fresh').textContent = 'Tap again to end this valley'; return }
    real = begin(real.valley.seed + 1 + Math.floor(Math.random() * 9000), Date.now())
    save(real)
    play(null)
    show(false)
  }

  // ---- One frame --------------------------------------------------------------
  let last = performance.now()
  let drawn = 0
  /** How long drawing takes here, on average. */
  let cost = 8
  let hour = -1
  const tick = (now: number) => {
    requestAnimationFrame(tick)
    // Twenty frames a second suit the art, and keep a tablet on a wall cool.
    if (now - drawn < (trial && cost < 7 ? 12 : trial && cost < 22 ? 30 : 48)) return
    drawn = now
    const began = performance.now()
    const dt = Math.min(0.25, (now - last) / 1000)
    last = now
    // After a night asleep there's a lot to catch up on. It's done a slice at a time, before anything is shown.
    const there = catchUp(real, Date.now(), () => performance.now() - began > 60)
    if (there && real.valley.hour !== hour) { hour = real.valley.hour; save(real) }
    if (trial) {
      if (!paused) carry += dt * speed
      for (; carry >= 1; carry--) step(trial)
      if (falling && now > falling) { falling = 0; TROUBLE.fall(trial) }
      if (over(trial)) restart(trial.seed + 1)
    } else if (!there) return
    const v = trial ?? real.valley
    // Sped up, the nights would go by like a blinking light, so there it's always day, except at the slowest speed.
    const hours = !trial ? clock(real, Date.now()) : speed < 1 ? trial.hour + carry : null
    view.draw(v, now, trial ? speed / 5 : 1, trial ? (speed < 1 ? 20 : 1) : 400, hours)
    view.aim(v)
    side.draw(v, now, view.dark, (id) => view.crew.now.asleep(v, id))
    bar.update(v, now, (waits) => view.ready(v, waits))
    if (trial) $('day').textContent = describe(v)
    const took = performance.now() - began
    cost += (took - cost) * 0.05
    slowest = Math.max(slowest, took)
    frames++
    if (now - since > 5000) { fps = (frames * 1000) / (now - since); frames = 0; since = now }
  }
  requestAnimationFrame(tick)

  // ---- Staying on for months ----------------------------------------------------
  let lock: WakeLockSentinel | null = null
  const stayAwake = async () => {
    if (document.visibilityState !== 'visible' || (lock && !lock.released)) return
    try { lock = await navigator.wakeLock.request('screen') } catch { /* needs a kiosk app, or a tap */ }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(real); else stayAwake() })
  addEventListener('pointerdown', stayAwake)
  addEventListener('pagehide', () => save(real))
  stayAwake()
  // A quiet reload at four in the morning clears memory and picks up new versions, but only when the site can be reached.
  const opened = Date.now()
  setInterval(async () => {
    if (new Date().getHours() !== 4 || Date.now() - opened < 6 * 3_600_000 || trial) return
    try {
      if ((await fetch(location.href, { cache: 'no-store' })).ok) { save(real); location.reload() }
    } catch { /* offline: try again later */ }
  }, 600_000)
}
start().catch((e) => {
  $('tools').hidden = false
  $('day').textContent = `Something went wrong: ${e.message}`
})
