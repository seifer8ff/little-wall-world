// Runs the valley without a screen.
//   npm run sim -- --years 50 --seed 7 --event birds
import { createWorld, fromText, tick, toText } from '../src/core/index'
import { events } from '../src/core/registry'
import { DAY, YEAR } from '../src/core/time'
import { present, season, stage } from '../src/core/world'
import { foodStock } from '../src/systems/needs'
import { startEvent } from '../src/systems/director'

const arg = (name: string, or: string) => {
  const i = process.argv.indexOf(`--${name}`)
  return i < 0 ? or : process.argv[i + 1]
}
const years = Number(arg('years', '20'))
const seed = Number(arg('seed', '1'))
const event = arg('event', '')
const log = process.argv.includes('--log')

let w = createWorld(seed, 29_800_000, -480)
const did: Record<string, number> = {}
const low: Record<string, { food: number; wood: number }> = {}
const causes: Record<string, number> = {}
const ran: Record<string, number> = {}
const told: Record<string, number> = {}
const size: Record<string, number> = {}
const wall: Record<string, number> = {}
const spans: Record<string, number> = {}
const started = performance.now()
const total = Math.round(years * YEAR)
let seen = w.time - 1
const news: Record<number, number> = { 1: 0, 2: 0, 3: 0 }
for (let n = 0; n < total; n++) {
  const before = new Set(w.events.active)
  tick(w)
  if (event && n === DAY) startEvent(w, event)
  for (const e of w.events.active) if (!before.has(e)) ran[e.id] = (ran[e.id] ?? 0) + 1
  for (const p of present(w)) if (p.behavior) did[p.behavior] = (did[p.behavior] ?? 0) + 1
  const s = (low[season(w)] ??= { food: Infinity, wood: Infinity })
  s.food = Math.min(s.food, foodStock(w))
  s.wood = Math.min(s.wood, w.goods.wood)
  for (const m of w.news) {
    if (m.t <= seen) continue
    if (log) console.log(`day ${(w.time / DAY).toFixed(1)}  ${season(w)}  ${m.text}`)
    if (/^OLD \w+ HAS|IS GONE$|HAS DIED/.test(m.text)) causes['old age'] = (causes['old age'] ?? 0) + 1
    const cause = /DIED OF (\w+)|(DROWNED|WATER)$|TO (LAVA)$/.exec(m.text)
    if (cause && m.kind === 'death') { const k = (cause[1] ?? cause[2] ?? cause[3]).toLowerCase(); causes[k] = (causes[k] ?? 0) + 1 }
    for (const [k, re] of Object.entries({ births: /IS BORN|ADOPTED/, weddings: /WED!|WEDDING/, visitors: /VISIT|ARRIVES/, settlers: /JOINS|FINDS/, 'moved out': /MOVES? OUT/, 'came home': /COMES HOME/, begun: /IS BEGUN/, built: /IS DONE/, fell: /FALLS DOWN|COLLAPSED/, 'houses flooded': /HOUSE.*FLOOD/, masters: /MASTER/, 'no feast': /NO FEAST/, 'lava took': /LAVA TAKES/, hungry: /HUNGRY/, 'no wood': /WOODPILE/ })) if (re.test(m.text)) told[k] = (told[k] ?? 0) + 1
    news[m.importance]++
  }
  seen = w.time
  if (n % DAY === 0) { size[w.people.length] = (size[w.people.length] ?? 0) + 1; const f = w.frames.filter((o) => o.person !== null).length; wall[f] = (wall[f] ?? 0) + 1; const k = [...new Set(present(w).map((p) => stage(p, w)))].length; spans[k] = (spans[k] ?? 0) + 1 }
  if (n % (10 * DAY) === 0) w = fromText(toText(w))
}
const ms = performance.now() - started
const busy = Object.values(did).reduce((a, b) => a + b, 0)
console.log(`${years} years (${Math.round(total / DAY)} real days), seed ${seed}: ${(ms / 1000).toFixed(1)} s, ${((ms / total) * 1000).toFixed(0)} microseconds a minute`)
console.log('deaths        ', causes)
console.log('stories       ', told)
console.log('news a day    ', Object.fromEntries(Object.entries(news).map(([k, v]) => [`importance ${k}`, +(v / (total / DAY)).toFixed(2)])))
console.log('people        ', size, ' portraits', wall)
console.log('houses now    ', w.houses.map((h) => `${h.ruined ? 'ruin' : h.built < 1 ? 'site' : 'house'}${h.w === 4 ? ' (great)' : ''} ${h.condition.toFixed(2)}`).join(', '))
console.log('stages at once', spans)
console.log('lowest stores ', Object.fromEntries(Object.entries(low).map(([k, v]) => [k, `food ${v.food.toFixed(0)}, wood ${v.wood.toFixed(0)}`])))
console.log('time spent    ', Object.fromEntries(Object.entries(did).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, `${((v / busy) * 100).toFixed(1)}%`])))
console.log('events        ', ran, ' known:', events.all().map((e) => e.id).join(', '))
console.log('now           ', Object.fromEntries(Object.entries(w.goods).map(([k, v]) => [k, +v.toFixed(1)])), ` save ${(toText(w).length / 1024).toFixed(0)} KB`)
