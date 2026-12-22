import { hash } from '../core/rng'
import type { Person, World } from '../core/types'
import { season, stage } from '../core/world'
import { ashfall } from './land'
import { canvas, paint, readDrawn, readTile, recolor, type Grid, type Pic } from './art'

const swap = (g: Grid, c: string, to: (x: number, y: number) => string) => g.map((r, y) => r.map((k, x) => (k === c ? to(x, y) : k)))
const nose = (x: number, y: number) => y === 10 && (x === 7 || x === 8)

const asleep = (p: Person) => p.behavior === 'sleep' && p.plan[0]?.do === 'work'

/** What changes a portrait. It is only redrawn when this does. */
export function faceKey(p: Person, w: World): string {
  return [p.id, stage(p, w), asleep(p), season(w) === 'winter', p.hunger > 2, p.status, ashfall(w) > 0.6].join()
}

/** A portrait: pack art or our own, with inherited colors, age, season and sleep. */
export function drawFace(p: Person, w: World): Pic {
  const s = stage(p, w)
  const { hair, cloth, scarf, beard } = p.look
  const second = cloth === 'B' ? 'b' : 'B'
  const own = (name: string, h = hair) => recolor(readDrawn(name), { H: h, C: cloth, D: second })
  // Gray comes in at the temples first.
  const gray = (g: Grid) => swap(g, hair, (x, y) => (!nose(x, y) && (x < 4 || x > 11 || hash(p.id, x, y >> 1) % 6 === 0) ? 'B' : hair))
  const hooded = hash(p.id, 'hood') % 3 === 0
  let g: Grid
  if (s === 'baby') g = own('baby')
  else if (s === 'child') g = own(p.sex === 'f' ? 'girl' : 'boy')
  else if (s === 'teen') g = own(p.sex === 'f' ? 'teenGirl' : 'teenBoy')
  else if (p.sex === 'f') {
    if (hooded) g = swap(recolor(readTile('C', 0, 10), { B: cloth }), 'O', (x, y) => (nose(x, y) ? 'O' : s === 'elder' ? 'W' : hair))
    else g = own('woman', s === 'elder' ? 'W' : hair)
    if (s === 'mature') g = gray(g)
    if (s === 'elder') for (const [x, y] of [[4, 11], [11, 11], [3, 10], [12, 10]]) if (g[y][x] === 'S') g[y][x] = 'O'
  } else if (s === 'elder' && beard) g = recolor(readTile('C', 0, 7), { R: cloth })
  else {
    const top = s === 'elder' ? 'W' : hair
    g = readTile('C', 0, beard ? 5 : 1)
    g = g.map((r, y) => r.map((k, x) => (k === 'r' ? (y < 11 ? top : 'r') : k === 'O' && !nose(x, y) ? (y < 8 ? 'O' : top) : k === 'R' ? cloth : k)))
    if (s === 'mature') g = gray(g)
  }
  if (asleep(p)) {
    for (let x = 3; x < 13; x++) if (s !== 'elder' || !beard || p.sex === 'f' ? g[9][x] === 'W' || g[9][x] === '.' : g[9][x] === 'B') g[9][x] = 'O'
  }
  if (season(w) === 'winter' && s !== 'baby') {
    for (let x = 4; x < 12; x++) g[14][x] = scarf
    g[15][9] = g[15][10] = scarf
  }
  // Soot, while the ash is falling.
  if (ashfall(w) > 0.6) for (let n = 0; n < 11; n++) {
    const x = 3 + (hash(p.id, 'x', n) % 10)
    const y = 6 + (hash(p.id, 'y', n) % 8)
    if ('SOW'.includes(g[y][x])) g[y][x] = 'r'
  }
  if (p.hunger > 2 && s !== 'baby') for (const x of [5, 10]) if (g[10][x] === 'S') g[10][x] = 'B'
  return paint(g, true)
}

const bodies = new Map<string, Pic[]>()
/** The four poses of someone on the map: standing, stepping, reaching, lifting. */
export function body(p: Person, w: World): Pic[] {
  const s = stage(p, w)
  const { hair, cloth, beard } = p.look
  const key = [s, p.sex, hair, cloth, beard].join()
  let list = bodies.get(key)
  if (!list) {
    const old = s === 'elder'
    const row = p.sex === 'f' ? 10 : old ? 7 : beard && s !== 'child' && s !== 'teen' ? 5 : 1
    const map: Record<string, string> =
      row === 10 ? { W: cloth, B: cloth === 'b' ? 'B' : 'b', O: old ? 'W' : hair }
      : row === 7 ? { R: cloth }
      : row === 5 ? { R: cloth, r: s === 'mature' ? 'B' : hair }
      : { R: cloth, r: hair === 'k' ? 'b' : hair }
    list = [1, 2, 3, 4].map((c) => {
      const full = paint(recolor(readTile('C', c, row), map))
      const size = s === 'child' ? 11 : s === 'teen' ? 14 : 16
      return outline(full, size)
    })
    bodies.set(key, list)
  }
  return list
}

/** Adds a dark edge so people stand out against crops, water and snow. */
function outline(src: Pic, size: number): Pic {
  const [small, sg] = canvas(16, 16)
  sg.drawImage(src, 0, 0, 16, 16, Math.floor((16 - size) / 2), 16 - size, size, size)
  const [dark, dg] = canvas(16, 16)
  dg.drawImage(small, 0, 0)
  dg.globalCompositeOperation = 'source-in'
  dg.fillStyle = 'rgb(4,3,3)'
  dg.fillRect(0, 0, 16, 16)
  const [out, g] = canvas(18, 18)
  for (const [x, y] of [[0, 1], [2, 1], [1, 0], [1, 2]]) g.drawImage(dark, x, y)
  g.drawImage(small, 1, 1)
  return out
}

/** Someone asleep outside. */
export function bedroll(p: Person, w: World): Pic {
  const { hair, cloth } = p.look
  const old = stage(p, w) === 'elder'
  const key = ['bed', hair, cloth, old].join()
  let list = bodies.get(key)
  if (!list) {
    list = [paint(recolor(readDrawn('bedroll'), { H: old ? 'W' : hair === 'k' ? 'b' : hair, C: cloth, D: cloth === 'B' ? 'b' : 'B' }))]
    bodies.set(key, list)
  }
  return list[0]
}
