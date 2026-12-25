import { loadArt } from '../view/art'
import { newAge, over, progress, sandstorm, step, type Age, type Phase, PHASES } from './sim'
import { Bar, Side, View } from './view'

// A sped-up trial of one age. The real thing would run on the clock on the wall.
const $ = (id: string) => document.getElementById(id)!
const first = Number(new URLSearchParams(location.search).get('seed')) || Math.floor(Math.random() * 9000) + 1

let age: Age = newAge(first)
/** Hours of valley time for each second watched. */
let speed = 3.7
let paused = false
let carry = 0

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
  fit()

  const restart = (seed: number) => { age = newAge(seed); carry = 0 }
  const skipTo = (there: (a: Age) => boolean) => {
    if (there(age) || PHASES.indexOf(age.phase) > PHASES.indexOf('build')) restart(age.seed)
    for (let n = 0; n < 3000 && !there(age); n++) step(age)
  }
  const jumps: Record<string, () => void> = {
    camp: () => restart(age.seed),
    half: () => skipTo((a) => a.phase === 'build' && progress(a) > 0.5),
    storm: () => {
      if (age.phase !== 'build' || progress(age) < 0.3) skipTo((a) => a.phase === 'build' && progress(a) > 0.4)
      sandstorm(age)
    },
    gold: () => skipTo((a) => a.phase === 'gold'),
    end: () => skipTo((a) => a.phase === 'flood'),
    next: () => restart(age.seed + 1),
  }
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-jump]')) b.onclick = () => jumps[b.dataset.jump!]()
  const speeds = [...document.querySelectorAll<HTMLButtonElement>('[data-speed]')]
  for (const b of speeds) b.onclick = () => { speed = Number(b.dataset.speed); for (const o of speeds) o.setAttribute('aria-pressed', String(o === b)) }
  $('pause').onclick = () => { paused = !paused; $('pause').textContent = paused ? 'Play' : 'Pause' }

  const DAYS: Record<Phase, string> = { camp: 'The camp', settle: 'The city begins', build: 'Building', gold: 'Golden age', flood: 'The flood', crumble: 'The old wonder falls', after: 'The next age' }
  let last = performance.now()
  let drawn = 0
  const tick = (now: number) => {
    requestAnimationFrame(tick)
    if (now - drawn < 48) return
    drawn = now
    const dt = Math.min(0.25, (now - last) / 1000)
    last = now
    if (!paused) carry += dt * speed
    for (; carry >= 1; carry--) step(age)
    if (over(age)) restart(age.seed + 1)
    view.draw(age, now)
    side.draw(age)
    bar.update(age, now)
    $('day').textContent = `Day ${Math.floor(age.hour / 24) + 1} · ${DAYS[age.phase]}`
  }
  requestAnimationFrame(tick)
}
start().catch((e) => { $('day').textContent = `Something went wrong: ${e.message}` })
