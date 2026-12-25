import { loadArt } from '../view/art'
import { Bar } from './bar'
import { Side } from './side'
import { DAY, PHASES, TROUBLE, living, newValley, over, progress, stage, step, villageDay, type Phase, type Valley } from './sim'
import { View } from './view'

// A sped-up trial of one age, from two people to a golden city. The real thing would run on the clock on the wall.
const $ = (id: string) => document.getElementById(id)!
const first = Number(new URLSearchParams(location.search).get('seed')) || Math.floor(Math.random() * 9000) + 1

let valley: Valley = newValley(first)
/** Hours of valley time for each second watched. */
let speed = 4.6
let paused = false
let carry = 0
/** When the old wonder is due to fall, if a button asked for it. */
let falling = 0
// For looking around from the console, and for tools that take pictures of it.
Object.defineProperty(window, 'valley', { get: () => valley })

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
  fit()

  const restart = (seed: number) => { valley = newValley(seed); carry = 0; falling = 0 }
  const skipTo = (there: (v: Valley) => boolean, again = PHASES.indexOf(valley.phase) > PHASES.indexOf('build')) => {
    if (again || there(valley)) restart(valley.seed)
    for (let n = 0; n < 4000 && !there(valley); n++) step(valley)
  }
  const jumps: Record<string, () => void> = {
    start: () => restart(valley.seed),
    hamlet: () => skipTo((v) => v.houses.length >= 5 && v.empty === null && !v.stones, valley.houses.length >= 5),
    city: () => skipTo((v) => v.phase === 'build' && progress(v) > 0.45),
    gold: () => skipTo((v) => v.phase === 'gold'),
    end: () => skipTo((v) => v.phase === 'flood'),
    next: () => restart(valley.seed + 1),
  }
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-jump]')) b.onclick = () => jumps[b.dataset.jump!]()
  // Trouble on demand, in whatever valley is on the screen.
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-trouble]')) b.onclick = () => {
    if ((valley.phase !== 'grow' && valley.phase !== 'build') || valley.empty !== null || !valley.houses.length) jumps.city()
    const id = b.dataset.trouble!
    // It only falls once an age, so go back to when it still stood.
    if (id === 'fall' && valley.fell !== null) {
      restart(valley.seed)
      for (let n = 0; n < 17 * DAY || (n < 40 * DAY && valley.houses.length < 7 && valley.fell === null); n++) step(valley)
      // Long enough to see it standing.
      falling = performance.now() + 2500
      return
    }
    if (id === 'gone') { for (const p of living(valley)) valley.people[valley.people.indexOf(p)] = null; valley.people = []; valley.empty = valley.hour; valley.news.push({ hour: valley.hour, text: 'The houses stand empty', kind: 'sad' }) }
    else { valley.cold = valley.blight = valley.fever = valley.storm = valley.high = null; TROUBLE[id](valley) }
    valley.nextEvent = Math.max(valley.nextEvent, valley.hour + 9 * DAY)
  }
  const speeds = [...document.querySelectorAll<HTMLButtonElement>('[data-speed]')]
  for (const b of speeds) b.onclick = () => { speed = Number(b.dataset.speed); for (const o of speeds) o.setAttribute('aria-pressed', String(o === b)) }
  $('pause').onclick = () => { paused = !paused; $('pause').textContent = paused ? 'Play' : 'Pause' }

  const PARTS: Record<Phase, string> = { dust: 'The dust', grow: '', build: 'Building', gold: 'Golden age', flood: 'The flood', after: 'The next age' }
  const STAGES = { camp: 'First cabin', hamlet: 'Hamlet', village: 'Village', city: 'City', golden: 'Golden age' }
  let last = performance.now()
  let drawn = 0
  /** How long drawing takes here, on average. A quick screen gets every frame, a slow one every other. */
  let cost = 8
  const tick = (now: number) => {
    requestAnimationFrame(tick)
    if (now - drawn < (cost < 7 ? 12 : cost < 22 ? 30 : 48)) return
    drawn = now
    const began = performance.now()
    const dt = Math.min(0.25, (now - last) / 1000)
    last = now
    if (!paused) carry += dt * speed
    for (; carry >= 1; carry--) step(valley)
    if (falling && now > falling) { falling = 0; TROUBLE.fall(valley) }
    if (over(valley)) restart(valley.seed + 1)
    view.draw(valley, now, speed / 5)
    view.aim(valley)
    side.draw(valley, now)
    bar.update(valley, now, (waits) => view.ready(valley, waits))
    $('day').textContent = `${villageDay(valley) ? `Day ${villageDay(valley)} · ` : ''}${valley.empty !== null ? 'Nobody left' : PARTS[valley.phase] || STAGES[stage(valley)]}`
    cost += (performance.now() - began - cost) * 0.05
  }
  requestAnimationFrame(tick)
}
start().catch((e) => { $('day').textContent = `Something went wrong: ${e.message}` })
