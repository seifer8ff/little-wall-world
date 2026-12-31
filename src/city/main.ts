import { loadArt } from './art'
import { Bar } from './bar'
import { calm } from './perils'
import { hush } from './polluted'
import { pace, truce } from './green'
import { lull } from './winter'
import { begin, catchUp, clock, early, fromText, join, keep, load, readWorld, remembered, save, steady, toText, SLOW, type World } from './real'
import { Side } from './side'
import { DAY, PHASES, TROUBLE, ageOf, follow, living, newGreenValley, newMagmaValley, newPollutedValley, newSeaValley, newValley, over, progress, stage, step, villageDay, type Age, type Phase, type Valley } from './sim'
import { View } from './view'

// The valley on the wall, on the real clock. Holding the message bar opens a menu, with a sped-up copy to play with.
const $ = (id: string) => document.getElementById(id)!
const asked = Number(new URLSearchParams(location.search).get('seed'))
/** Each age can be begun by itself, in the copy. */
const BEGIN: Record<Age, (seed: number) => Valley> = { land: newValley, water: newSeaValley, magma: newMagmaValley, polluted: newPollutedValley, green: newGreenValley }
const param = new URLSearchParams(location.search).get('age') ?? ''
const first: Age = param in BEGIN ? (param as Age) : 'land'

declare const __BUILD__: string
/** The world everyone sees, or null where there isn't one and this browser keeps a valley of its own. */
let world: World | null = null
let real = begin(1, Date.now())
/** Asks the site for its world. Null means there is none here, and an error that the site can't be reached. */
async function ask(): Promise<World | null> {
  if (!location.protocol.startsWith('http')) return null
  // A new address every minute, so nothing along the way answers from memory.
  const r = await fetch(`./world.json?${Math.floor(Date.now() / 60_000)}`, { cache: 'no-store' })
  // Only the dev server has no world. Anywhere else, whatever isn't one is a hiccup, and it's asked for again.
  const found = r.ok && (r.headers.get('content-type') ?? '').includes('json')
  if (!found && import.meta.env.DEV) return null
  if (!found) throw new Error(`The site answered ${r.status}`)
  return readWorld(await r.text())
}
async function arrive() {
  for (;;) {
    try { world = await ask(); break } catch (e) {
      console.warn(e)
      if ((world = remembered())) break
      await new Promise((done) => setTimeout(done, 15_000))
    }
  }
  real = world ? join(world, Date.now(), __BUILD__) : load(Date.now())
}
const remember = () => (world ? keep(world, real, __BUILD__) : save(real))
/** A copy to play with. The real valley carries on behind it. */
let trial: Valley | null = asked ? BEGIN[first](asked) : null
/** Hours of valley time for each second watched, in the copy. */
let speed = 4.6
let paused = false
let carry = 0
/** When the old wonder is due to fall, if a button asked for it. */
let falling = 0
// For looking around from the console, and for tools that take pictures of it.
Object.defineProperty(window, 'valley', { get: () => trial ?? real.valley })

const PARTS: Record<Phase, string> = { grow: '', build: 'Building', gold: 'Golden age', flood: 'The flood', after: 'The next age' }
/** What the end is called, where it isn't a flood. */
const ENDS: Record<Age, Partial<Record<Phase, string>>> = { land: {}, water: { flood: 'The sea runs out', after: 'They leave' }, magma: { flood: 'Ash', after: 'The first snow' }, polluted: { flood: 'The last geyser', after: 'The lake' }, green: { build: 'War with the trees' } }
/** The green age can end two ways. */
const WILD: Record<'fire' | 'drink', Partial<Record<Phase, string>>> = { fire: { flood: 'The great tree burns', after: 'Peace' }, drink: { flood: 'The tree drinks everything', after: 'They leave' } }
const STAGES = { camp: 'First cabin', hamlet: 'Hamlet', village: 'Village', city: 'City', golden: 'Golden age' }
/** Years of eight days, as on the side panel. */
const when = (v: Valley) => { const d = villageDay(v); return !d ? '' : d <= 8 ? `Day ${d} · ` : `Year ${Math.floor((d - 1) / 8) + 1}, day ${((d - 1) % 8) + 1} · ` }
const describe = (v: Valley) => `${when(v)}${v.empty !== null ? 'Nobody left' : (v.wild?.end && WILD[v.wild.end][v.phase]) || ENDS[ageOf(v)][v.phase] || PARTS[v.phase] || STAGES[stage(v)]}`

async function start() {
  await Promise.all([loadArt(), arrive()])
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
  const play = (v: Valley | null) => { trial = v; carry = 0; falling = 0; $('tools').hidden = !v; bar.patience = v ? 40 : 5_400; fit() }
  /** Each age has troubles of its own. */
  const suit = () => { for (const b of document.querySelectorAll<HTMLElement>('[data-only]')) b.hidden = !b.dataset.only!.split(' ').includes(ageOf(trial)) }
  play(trial)
  /** From the beginning of the age it's in. */
  const restart = (seed: number, age = ageOf(trial)) => play(BEGIN[age](seed))
  const skipTo = (there: (v: Valley) => boolean, again = PHASES.indexOf(trial!.phase) > PHASES.indexOf('build')) => {
    if (again || there(trial!)) restart(trial!.seed)
    for (let n = 0; n < 9000 && !there(trial!); n++) step(trial!)
  }
  const jumps: Record<string, () => void> = {
    start: () => restart(trial!.seed),
    hamlet: () => skipTo((v) => v.houses.length >= 5 && v.empty === null && !v.stones, trial!.houses.length >= 5),
    city: () => skipTo((v) => v.phase === 'build' && progress(v) > 0.45),
    gold: () => skipTo((v) => v.phase === 'gold', trial!.phase !== 'grow' && (!!trial!.wild || trial!.phase !== 'build')),
    end: () => skipTo((v) => v.phase === 'flood'),
    next: () => restart(trial!.seed + 1),
    ...Object.fromEntries((Object.keys(BEGIN) as Age[]).map((age) => [age, () => restart(trial!.seed, age)])),
  }
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-jump]')) b.onclick = () => jumps[b.dataset.jump!]()
  // Trouble on demand, in whatever valley is on the screen.
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-trouble]')) b.onclick = () => {
    const { phase } = trial!
    // A garden at peace has only the troubles every town has.
    const fits = phase === 'build' || (phase === 'grow' && !trial!.wild) || (phase === 'gold' && (!trial!.wild || /^(sick|fire|thunder|gone)$/.test(b.dataset.trouble!)))
    if (!fits || trial!.empty !== null || !trial!.houses.length) jumps.city()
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
    else { trial!.winter = null; trial!.cold = trial!.blight = trial!.fever = trial!.storm = trial!.high = null; calm(trial!); if (trial!.magma) trial!.magma.ash = null; if (trial!.polluted) hush(trial!.polluted); if (trial!.wild) truce(trial!.wild); TROUBLE[id](trial!) }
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
    $('now').textContent = `${describe(v)}, ${living(v).length} people. Two years go by here every real day.${world ? ' Everyone who opens this page sees the same valley.' : ''}`
    for (const id of ['save', 'load', 'fresh']) $(id).hidden = !!world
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
    link.download = `little-wall-world-${new Date().toISOString().slice(0, 10)}.json`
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
  let waits = false
  /** Is there more to catch up on than fits in one frame? */
  let behind = false
  const tick = (now: number) => {
    requestAnimationFrame(tick)
    view.pan(now)
    // Twenty frames a second suit the art, and keep a tablet on a wall cool.
    if (now - drawn < (trial && cost < 7 ? 12 : trial && cost < 22 ? 30 : 48)) return
    drawn = now
    const began = performance.now()
    const dt = Math.min(0.25, (now - last) / 1000)
    last = now
    // After a night asleep there's a lot to catch up on. It's done a slice at a time, before anything is shown.
    const there = catchUp(real, Date.now(), () => performance.now() - began > 60)
    // Once is enough: if even the snapshot is ahead of it, this device's clock is slow, and it waits.
    const ahead = !!world && early(real, Date.now())
    if (ahead && !waits) real = fromText(world!.text)
    waits = ahead
    if (there && real.valley.hour !== hour) { hour = real.valley.hour; remember() }
    if (!trial && there === behind) { behind = !there; bar.write(behind ? 'Catching up' : '') }
    if (trial) {
      if (!paused) carry += dt * speed * Math.min(pace(trial), lull(trial))
      for (; carry >= 1; carry--) step(trial)
      if (falling && now > falling) { falling = 0; TROUBLE.fall(trial) }
      if (over(trial)) play(follow(trial))
    } else if (!there) return
    const v = trial ?? real.valley
    // Sped up, the nights would go by like a blinking light, so there it's always day, except at the slowest speed.
    const hours = !trial ? clock(real, Date.now()) : speed < 1 ? trial.hour + carry : null
    view.draw(v, now, trial ? speed / 5 : 1, trial ? (speed < 1 ? 20 : 1) : SLOW, hours)
    view.aim(v)
    side.draw(v, now, view.dark, (id) => view.hands(v).asleep(v, id), v.polluted ? view.polluted.portrait(v) : v.wild ? view.green.portrait(v) : null, (id) => !!v.polluted && view.polluted.crew.poisoned(id) > 0.3)
    bar.update(v, now, (waits) => view.ready(v, waits))
    if (trial) { $('day').textContent = describe(v); suit() }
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
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') remember(); else { stayAwake(); check() } })
  addEventListener('pointerdown', stayAwake)
  addEventListener('pagehide', remember)
  stayAwake()
  // ---- News from the site ---------------------------------------------------------
  const reload = () => { remember(); location.reload() }
  /** Looks for a new world, or a new version of the page. Either one turns up here within a few minutes. */
  async function check() {
    if (!world) return
    try {
      const w = await ask()
      if (!w || (w.id === world.id && w.build === __BUILD__)) return
      if (w.build !== __BUILD__) {
        // The page itself can lag a little behind, so try again for as long as it takes, but not over and over.
        const tried = Number(sessionStorage.getItem('reloaded') ?? 0)
        if (Date.now() - tried > 60_000) { sessionStorage.setItem('reloaded', String(Date.now())); location.reload() }
        return
      }
      world = w
      real = fromText(w.text)
      hour = -1
    } catch { /* offline: try again later */ }
  }
  setInterval(check, 120_000)
  if (world && world.build !== __BUILD__) setTimeout(check, 5_000)
  // A quiet reload at four in the morning clears memory, but only when the site can be reached.
  const opened = Date.now()
  setInterval(async () => {
    if (new Date().getHours() !== 4 || Date.now() - opened < 6 * 3_600_000 || trial) return
    try { if ((await fetch(location.href, { cache: 'no-store' })).ok) reload() } catch { /* offline: try again later */ }
  }, 600_000)
}
start().catch((e) => {
  $('tools').hidden = false
  $('day').textContent = `Something went wrong: ${e.message}`
})
