import { hash, noise } from '../core/rng'
import { building, letters } from '../wonders/view'
import { COLOR, canvas, css, pic, type Pic } from '../view/art'
import { LOOKS } from './crew'
import { DAY, hunger, isSick, living, progress, stage, threat, type Danger, type Person, type Stage, type Valley } from './sim'
import { fog } from './view'

type RGB = [number, number, number]
const rgb = (c: RGB | readonly number[], m = 1) => `rgb(${c.map((v) => Math.min(255, Math.round(v * m))).join()})`
const TOPS = { wonder: 14, percent: 152, crowd: 206, count: 478, house: 558 }
const CROWD_H = 262

/** The wonder, everyone who lives here, and the house that shows what they're up against. */
export class Side {
  readonly pic: Pic
  private g: CanvasRenderingContext2D
  private wonder = ''
  private crowd = ''
  private faces: Pic
  private fg: CanvasRenderingContext2D
  /** Where bubbles rise from. */
  private ill: [number, number][] = []
  private home = new Home()
  private drawn = 0
  constructor() {
    [this.pic, this.g] = canvas(158, 800);
    [this.faces, this.fg] = canvas(158, CROWD_H + 6)
  }

  draw(v: Valley, now: number) {
    this.progress(v)
    const moved = this.people(v)
    if (now - this.drawn < 66 && !moved) return
    this.drawn = now
    const g = this.g
    if (moved || this.ill.length) {
      g.clearRect(0, TOPS.crowd - 6, 158, CROWD_H + 10)
      g.drawImage(this.faces, 0, TOPS.crowd)
      // Sickness drifts up off the people who have it.
      this.ill.forEach(([x, y], n) => {
        for (let k = 0; k < 3; k++) {
          const q = (now / 3600 + k / 3 + n * 0.37) % 1
          const z = k === 0 && q < 0.6 ? 4 : 2
          g.fillStyle = rgb([190, 232, 84], 1 - q * 0.55)
          g.fillRect(((x - 6 + k * 5 + Math.sin(q * 6 + n) * 4) >> 1) * 2, Math.max(TOPS.crowd - 4, ((TOPS.crowd + y + 6 - q * 30) >> 1) * 2), z, z)
        }
      })
    }
    this.home.draw(g, v, now)
  }

  private progress(v: Valley) {
    const p = progress(v)
    const key = `${v.seed},${Math.floor(p * 200)}`
    if (key === this.wonder) return
    this.wonder = key
    const g = this.g
    g.clearRect(0, 0, 158, TOPS.crowd - 8)
    const b = building(v.site.kind)
    const z = 4
    const left = 79 - (b.art.width * z) / 2
    g.globalAlpha = p ? 0.3 : 0.2
    g.drawImage(b.art, left, TOPS.wonder, b.art.width * z, b.art.height * z)
    g.globalAlpha = 1
    for (const s of b.stones.slice(0, Math.floor(b.stones.length * p + 1e-6))) g.drawImage(b.art, s.x * 2, s.y * 2, 2, 2, left + s.x * 2 * z, TOPS.wonder + s.y * 2 * z, 2 * z, 2 * z)
    if (p) letters(g, `${Math.floor(p * 100)}%`, 79, TOPS.percent, 4, css('S'))
    g.fillStyle = css('b')
    g.fillRect(14, 190, 130, 4)
    g.fillRect(14, 516, 130, 4)
  }

  /** One face for each person. They get smaller as there are more. */
  private people(v: Valley): boolean {
    const all = living(v)
    const n = all.length
    const starving = hunger(v)
    const hungry = (p: Person) => starving > 0.35 && noise('thin', p.id) < (starving - 0.2) * 1.15
    const sick = new Set(all.filter((p) => isSick(v, p)))
    const child = (p: Person) => v.hour - p.born < 5 * DAY
    const small = v.people.length > 24
    const cast = small ? v.people : all
    const key = cast.map((p) => (p ? `${p.id}${sick.has(p) ? 's' : hungry(p) ? 'h' : ''}${child(p) ? 'c' : ''}` : '-')).join()
    if (key === this.crowd) return false
    this.crowd = key
    const g = this.fg
    g.clearRect(0, 0, 158, CROWD_H + 6)
    this.ill = []
    const face = (p: Person, x: number, y: number, size: number) => {
      const bad = sick.has(p)
      if (bad) { g.fillStyle = 'rgb(54,72,24)'; g.fillRect(x - 1, y - 2, size + 2, size + 2); this.ill.push([x + size / 2, y + 4]) }
      const tint = bad ? '@SZWZOZYZRzrzBzbzGZ' : hungry(p) ? '@SgWgOhYhRarkBhbaGh' : ''
      g.drawImage(pic(portrait(p, child(p)) + tint), x, y, size, size)
    }
    if (n && n <= 2) all.forEach((p, k) => face(p, 10 + k * 70 + (n === 1 ? 35 : 0), (CROWD_H - 64) / 2, 64))
    else if (n <= 6) all.forEach((p, k) => face(p, n % 2 && k === n - 1 ? 55 : 24 + (k % 2) * 62, Math.floor((CROWD_H - Math.ceil(n / 2) * 60) / 2) + Math.floor(k / 2) * 60, 48))
    else if (!small) all.forEach((p, k) => face(p, 9 + (k % 4) * 36, Math.floor((CROWD_H - Math.ceil(n / 4) * 38) / 2) + Math.floor(k / 4) * 38, 32))
    else {
      const total = cast.length
      const z = total <= 45 ? 3 : 2
      const per = z === 3 ? 5 : 8
      const rows = Math.ceil(total / per)
      const step = Math.min(z === 3 ? 28 : 19, Math.floor((CROWD_H - 20) / Math.max(1, rows - 1)))
      const top = Math.max(0, Math.floor((CROWD_H - rows * step) / 2))
      const packed = total > 110
      cast.forEach((p, k) => {
        if (!p) return
        const row = Math.floor(k / per)
        const x = (k % per) * (z === 3 ? 28 : packed ? 17 : 18) + (z === 3 ? 11 : 8) + (packed && row % 2 ? 7 : 0)
        const y = top + row * step
        const bad = sick.has(p)
        if (bad) { g.fillStyle = 'rgb(66,90,26)'; g.fillRect(x - 1, y - 1, 8 * z + 2, 9 * z + 1); this.ill.push([x + 4 * z, y]) }
        mini(g, p.id, x, y, z, bad ? 'sick' : hungry(p) ? 'hungry' : '')
      })
    }
    this.g.clearRect(0, TOPS.count - 8, 158, 40)
    if (n) letters(this.g, String(n), 79, TOPS.count, 3, css('B'))
    return true
  }
}

const HAIR = ['r', 'O', 'b', 'r', 'k']
const CLOTH = ['G', 'R', 'b', 'O']
/** A face from the pack or one of ours, always the same for the same person. */
function portrait(p: Person, child: boolean): string {
  const [h, c] = [HAIR[hash('hair', p.id) % HAIR.length], CLOTH[hash('cloth', p.id) % CLOTH.length]]
  if (child) return p.id % 3 === 0 ? `=baby@Hr${`C${'BGO'[p.id % 3]}`}Db` : `=${p.id % 2 ? 'girl' : 'boy'}@H${h}C${c}`
  // The one you see on the map wears the same clothes.
  const look = LOOKS[p.id % LOOKS.length]
  return look === 10 || (p.id % 5 === 3 && look !== 7) ? `=woman@H${h}C${c}` : `C0,${look}`
}
/** A face small enough for a crowd, eight dots wide. */
function mini(g: CanvasRenderingContext2D, id: number, x: number, y: number, z: number, mood: string) {
  const s = hash('mini', id)
  const pick = (from: string, shift: number) => COLOR[from[(s >>> shift) % from.length]]
  const fade = (c: readonly number[]) => (mood === 'hungry' ? rgb(Array(3).fill(((c[0] + c[1] + c[2]) / 3) * 0.6)) : rgb(c))
  const hair = fade(pick('rrObGhOW', 0))
  const skin = mood === 'sick' ? css('Z') : fade(COLOR.S)
  const dot = (a: number, b: number, w: number, h: number, c: string) => { g.fillStyle = c; g.fillRect(x + a * z, y + b * z, w * z, h * z) }
  dot(1, 0, 6, 3, hair)
  dot(1, 2, 6, 5, skin)
  const long = id % 2 ? 1 : 4
  dot(1, 2, 1, long, hair)
  dot(6, 2, 1, long, hair)
  if (id % 3) dot(2, 2, 4, 1, hair)
  dot(2, 4, 1, 1, css('k'))
  dot(5, 4, 1, 1, css('k'))
  dot(3, 6, 2, 1, mood === 'sick' ? css('r') : fade(COLOR.O))
  dot(0, 7, 8, 2, fade(pick('RbGBOrn', 4)))
}

// ---- The house ------------------------------------------------------------
const HW = 46
const HH = 62
const SKY: Record<Danger | 'none', RGB> = { cold: [40, 42, 74], flood: [30, 34, 62], sand: [92, 66, 42], fire: [46, 24, 26], sick: [48, 60, 34], hunger: [52, 42, 40], none: [44, 56, 72] }
const GROUND: Record<Danger | 'none', RGB> = { cold: [196, 200, 226], flood: [58, 70, 48], sand: [180, 134, 78], fire: [70, 50, 42], sick: [74, 78, 56], hunger: [126, 98, 64], none: [84, 112, 60] }
type Shape = 'tent' | 'cabin' | 'town' | 'grand'
const SHAPE: Record<Stage, Shape> = { camp: 'cabin', hamlet: 'cabin', village: 'cabin', city: 'town', golden: 'grand' }

/** One small house, with whatever threatens the valley happening to it. The more it's swallowed, the worse things are. */
class Home {
  private pic: Pic
  private g: CanvasRenderingContext2D
  private mist: ImageData
  private mp: Pic
  private mg: CanvasRenderingContext2D
  private kind: Danger | null = null
  private level = 0
  /** Fades to dark and back between one threat and the next. */
  private light = 1
  private was = 0
  constructor() {
    [this.pic, this.g] = canvas(HW, HH);
    [this.mp, this.mg] = canvas(HW, HH)
    this.mist = this.mg.createImageData(HW, HH)
  }
  private box(x: number, y: number, w: number, h: number, c: string | RGB, m = 1) {
    this.g.fillStyle = typeof c === 'string' ? css(c) : rgb(c, m)
    this.g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
  }

  draw(out: CanvasRenderingContext2D, v: Valley, now: number) {
    const dt = Math.min(0.3, (now - this.was) / 1000)
    this.was = now
    const t = now / 1000
    const next = threat(v)
    const settled = this.kind === (next?.kind ?? null)
    // The old trouble eases off before the new one shows.
    this.level += ((settled ? (next?.level ?? 0) : 0) - this.level) * Math.min(1, dt * (settled ? 0.9 : 2.4))
    if (!settled && this.level < 0.12) {
      this.light = Math.max(0, this.light - dt * 1.6)
      if (!this.light) { this.kind = next?.kind ?? null; this.level = 0 }
    } else this.light = Math.min(1, this.light + dt * 1.6)
    const nobody = v.phase === 'dust' || v.empty !== null
    const shape: Shape = !v.houses.length ? 'tent' : v.rings > 3 ? 'grand' : SHAPE[stage(v)]
    this.house(shape, this.kind, this.level, t, nobody)
    out.globalAlpha = 1
    out.fillStyle = 'rgb(4,3,3)'
    out.fillRect(10, TOPS.house, HW * 3, HH * 3)
    out.globalAlpha = 0.25 + 0.75 * this.light
    out.drawImage(this.pic, 10, TOPS.house, HW * 3, HH * 3)
    out.globalAlpha = 1
  }

  private house(shape: Shape, kind: Danger | null, lv: number, t: number, nobody: boolean) {
    const box = this.box.bind(this)
    const g = this.g
    const floor = 52
    const mood = kind ?? 'none'
    const ground = GROUND[mood]
    box(0, 0, HW, HH, SKY[mood])
    box(0, floor, HW, HH - floor, ground)
    for (let n = 0; n < 16; n++) box(hash('bit', n) % HW, floor + (hash('row', n) % 10), 2, 1, ground, n % 2 ? 0.8 : 1.18)
    let lit = nobody ? 'k' : kind === null || kind === 'cold' || lv < 0.5 ? 'Y' : kind === 'flood' || kind === 'sand' ? 'O' : 'r'
    if (kind === 'hunger') lit = lv < 0.5 ? 'O' : 'k'
    const wins: number[][] = []
    const win = (x: number, y: number, w = 8, h = 8) => { box(x - 1, y - 1, w + 2, h + 2, shape === 'grand' ? 'n' : 'r'); box(x, y, w, h, lit); wins.push([x, y, w, h]) }
    let door = [18, 38]
    let roof = [8, 26]
    let chimney = 0
    if (shape === 'tent') {
      for (let y = 0; y < 26; y++) {
        const w = Math.floor(3 + y * 1.25)
        box(23 - (w >> 1), floor - 26 + y, w, 1, y % 6 ? 'n' : 'O')
        if (y > 8) { const o = Math.floor((y - 8) * 0.55); box(23 - (o >> 1), floor - 26 + y, Math.max(1, o), 1, lit) }
      }
      box(22, floor - 29, 2, 4, 'O')
    } else if (shape === 'cabin') {
      box(9, 34, 28, 18, 'R')
      for (let y = 36; y < 52; y += 4) box(9, y, 28, 1, 'r')
      box(30, 15, 5, 12, 'b')
      box(29, 14, 7, 2, 'B')
      for (let y = 0; y < 15; y++) { const w = 6 + y * 2; box(23 - (w >> 1), 19 + y, w, 1, y % 4 ? 'O' : 'R') }
      box(5, 33, 36, 2, 'r')
      win(12, 38)
      box(23, 39, 10, 13, 'r')
      box(24, 40, 8, 12, 'O')
      box(30, 46, 1, 1, 'Y')
      roof = [5, 19]
      door = [24, 40]
      chimney = 14
    } else if (shape === 'town') {
      box(8, 22, 30, 30, 'n')
      for (const x of [8, 22, 37]) box(x, 22, 1, 30, 'R')
      box(8, 36, 30, 1, 'R')
      box(30, 4, 5, 12, 'b')
      box(29, 3, 7, 2, 'B')
      for (let y = 0; y < 12; y++) { const w = 10 + y * 2; box(23 - (w >> 1), 10 + y, w, 1, y % 4 ? 'R' : 'r') }
      box(6, 21, 34, 2, 'r')
      win(11, 26)
      win(27, 26)
      win(11, 40)
      box(25, 39, 10, 13, 'r')
      box(26, 40, 8, 12, 'O')
      box(32, 46, 1, 1, 'Y')
      roof = [6, 10]
      door = [26, 40]
      chimney = 3
    } else {
      box(5, 20, 36, 32, 'S')
      box(5, 20, 36, 2, 'Y')
      box(3, 16, 40, 4, 'O')
      box(3, 16, 40, 1, 'Y')
      box(9, 10, 28, 6, 'O')
      box(9, 10, 28, 1, 'Y')
      box(20, 3, 6, 7, 'R')
      box(22, 0, 2, 3, 'Y')
      for (const x of [5, 14, 30, 39]) box(x, 22, 3, 30, 'W')
      win(9, 25, 5, 8)
      win(32, 25, 5, 8)
      win(20, 25, 7, 8)
      box(17, 38, 12, 14, 'r')
      box(18, 39, 10, 13, 'O')
      box(22, 45, 2, 2, 'Y')
      box(0, 50, 46, 2, 'N')
      roof = [3, 10]
    }
    if (kind === null) this.calm(shape, t, chimney, nobody)
    else if (kind === 'hunger') this.hungry(shape, lv, t, roof)
    else if (kind === 'sick') this.sick(lv, t, wins, door, chimney)
    else if (kind === 'cold') {
      if (shape !== 'tent') for (let y = 0; y < 3; y++) { const w = shape === 'grand' ? 40 : 36 - (3 - y) * 8; box(23 - (w >> 1), roof[1] + (shape === 'cabin' ? 9 : 7) + y * 2, w, 2, 'W') }
      const top = floor + 4 - lv * (shape === 'cabin' ? 30 : 36)
      for (let x = 0; x < HW; x++) {
        const y = Math.round(top + Math.sin(x * 0.33 + 1) * 2 - Math.abs(x - 20) * 0.12 + (x % 5 ? 0 : 2))
        box(x, y, 1, HH - y, 'I')
        box(x, y, 1, 2, 'W')
        if (x % 4 === 0) box(x, y + 5 + (x % 7), 2, 1, 'B')
      }
      for (let n = 0; n < 14 + 34 * lv; n++) box((n * 17 + t * (2 + lv * 9)) % HW, (n * 23 + t * (7 + noise('f', n) * 9)) % HH, 1, 1, 'W')
    } else if (kind === 'flood') {
      const top = Math.round(HH - 5 - lv * 32)
      for (let n = 0; n < 12 + 20 * lv; n++) box((n * 13) % HW, (n * 19 + t * 60) % HH, 1, 3, 'B')
      g.fillStyle = 'rgba(38,58,122,.84)'
      g.fillRect(0, top, HW, HH - top)
      for (let y = top; y < HH; y += 5) for (let x = -10; x < HW; x += 10) box(x + (((y - top) / 5) % 2) * 5 + ((t * 2) % 10), y, 4, 1, y > top ? 'B' : 'W')
    } else if (kind === 'sand') {
      for (let x = 0; x < HW; x++) {
        const y = Math.round(floor + 3 - lv * (34 - x * 0.55) + Math.sin(x * 0.5) * 1.3)
        box(x, y, 1, HH - y, [214, 170, 102])
        box(x, y, 1, 1, 'S')
        if (x % 5 === 0) box(x, y + 4 + (x % 6), 3, 1, 'n')
      }
      for (let n = 0; n < 16 + 50 * lv; n++) box(((n * 29 + t * (30 + (n % 5) * 9)) % (HW + 6)) - 4, (n * 37) % HH, 2 + (n % 3), 1, 'N')
      g.fillStyle = `rgba(206,160,94,${0.1 + 0.2 * lv})`
      g.fillRect(0, 0, HW, HH)
    } else {
      for (let n = 0; n < 7; n++) { const q = (t * 0.22 + n / 7) % 1; box(20 + Math.sin(q * 5 + n) * 3 - q * 6 + (n % 3) * 5, roof[1] - 2 - q * 18, 3 + q * 5, 3 + q * 4, [84, 79, 86], 1 - q * 0.4) }
      const beat = Math.floor(t * 4) % 2
      if (lv > 0.25) for (let n = 0; n < (lv < 0.6 ? 1 : 3); n++) g.drawImage(pic(`A${(beat + n) % 2},18`), lv < 0.6 ? 17 : 6 + n * 11, roof[1] - 3 + (n % 2) * 4)
      if (lv > 0.8) for (const x of [8, 24]) g.drawImage(pic(`A${beat},18`), x, 34)
    }
  }

  private calm(shape: Shape, t: number, chimney: number, nobody: boolean) {
    for (const x of [6, 12, 16, 20, 30, 36]) { this.box(x, 55 + (x % 3), 1, 3, 'G'); this.box(x - 1, 54 + (x % 3), 3, 1, 'YRWOYR'[x % 6]) }
    if (nobody) return
    if (chimney) for (let n = 0; n < 4; n++) { const q = (t * 0.12 + n / 4) % 1; this.box(31 + Math.sin(q * 6 + n) * 1.5, chimney - 2 - q * 16, 2 + q * 4, 2 + q * 2, [130, 134, 146], 1 - q * 0.45) }
    // Jars of food by the door.
    if (shape !== 'tent') for (const [x, y] of shape === 'grand' ? [[0, 50], [41, 50]] : [[1, 52], [1, 47], [37, 52], [41, 52], [39, 47]]) { this.box(x, y + 1, 4, 4, 'O'); this.box(x + 1, y, 2, 1, 'Y'); this.box(x, y + 1, 1, 3, 'Y') }
  }

  /** A bowl that empties, in front of a house that's losing its color. */
  private hungry(shape: Shape, lv: number, t: number, roof: number[]) {
    const g = this.g
    const box = this.box.bind(this)
    g.globalCompositeOperation = 'saturation'
    g.fillStyle = `rgba(128,128,128,${Math.min(0.88, lv * 0.92)})`
    g.fillRect(0, 0, HW, HH)
    g.globalCompositeOperation = 'source-over'
    g.fillStyle = `rgba(30,24,22,${lv * 0.25})`
    g.fillRect(0, 0, HW, HH)
    const spots = shape === 'cabin' ? [[18, 17], [31, 11], [11, 24], [27, 17]] : shape === 'town' ? [[14, 8], [31, 0], [8, 17], [26, 7]] : [[12, 8], [28, 8], [5, 14], [36, 14]]
    for (let n = 0; n < Math.floor(lv * 5 - 1); n++) {
      const [x, a] = spots[n % 4]
      const y = a + (Math.floor(t * 0.8 + n * 1.7) % 5 === 0 ? 1 : 0)
      box(x, y, 4, 2, 'k')
      box(x + (n % 2 ? 3 : 0), y - 1, 2, 2, 'k')
      box(x + (n % 2 ? 5 : -1), y, 1, 1, 'O')
      box(x + 1, y + 2, 1, 1, 'k')
    }
    void roof
    if (lv < 0.85) {
      const top = Math.floor(39 + lv * 15)
      for (let y = top; y < 52; y++) { const w = 28 * Math.min(1, ((y - top + 2) / (lv < 0.5 ? 11 : 5)) ** 0.5); box(23 - w / 2, y, w, 1, (y + top) % 3 ? 'Y' : 'O') }
      for (let n = 0; n < (lv < 0.5 ? 6 : 2); n++) box(12 + ((n * 7) % 22), lv < 0.5 ? top + 4 + ((n * 5) % 6) : 50, 2, 2, 'ROG'[n % 3])
    }
    if (lv < 0.5) for (let n = 0; n < 3; n++) for (let q = 0; q < 3; q++) box(15 + n * 8 + 1.5 * Math.sin(t * 1.6 + q * 1.9 + n), 36 - q * 3 - (n % 2), 1, 2, [190, 180, 170])
    box(6, 51, 34, 2, 'W')
    box(7, 53, 32, 3, 'B')
    box(10, 56, 26, 2, 'B')
    box(14, 58, 18, 2, 'b')
    if (lv >= 0.85) {
      box(8, 51, 30, 2, 'k')
      box(13, 50, 9, 1, 'W')
      box(12, 49, 2, 3, 'W')
      box(21, 49, 2, 3, 'W')
    }
  }

  private sick(lv: number, t: number, wins: number[][], door: number[], chimney: number) {
    const box = this.box.bind(this)
    const d = this.mist.data
    for (let y = 0; y < HH; y++) for (let x = 0; x < HW; x++) {
      const o = (y * HW + x) * 4
      const a = Math.max(0, Math.min(1, fog(x, y, t, 0.55) * 1.5 - 0.3)) * Math.max(0, Math.min(1, (y - (54 - lv * 46)) / 14)) * (0.35 + 0.5 * lv)
      d[o] = 150
      d[o + 1] = 196
      d[o + 2] = 58
      d[o + 3] = Math.round(a * 5) * 51
    }
    this.mg.putImageData(this.mist, 0, 0)
    this.g.drawImage(this.mp, 0, 0)
    const spots = [...wins, [door[0] + 1, door[1] + 2, 8, 8]]
    spots.slice(0, Math.max(1, Math.ceil(spots.length * lv))).forEach(([x, y, w, h], n) => {
      box(x, y, w, h, 'k')
      const a = x + ((w - 6) >> 1)
      box(a, y + 1, 6, h - 1, 'Z')
      box(a, y + 1, 6, 2, 'rbO'[n % 3])
      box(a + 1, y + 4, 1, 1, 'k')
      box(a + 4, y + 4, 1, 1, 'k')
      box(a + 2, y + 6, 2, 1, 'R')
    })
    for (let n = 0; n < 6; n++) {
      const q = (t * 0.22 + n / 6) % 1
      const z = 3 + q * 6 * (0.5 + lv)
      box((chimney ? 31 : 22) + Math.sin(q * 5 + n) * 2 - q * 8, (chimney || 24) - 2 - q * (12 + 6 * lv), z, z, [150, 196, 58], 1 - q * 0.6)
    }
    for (let n = 0; n < 5 + lv * 14; n++) {
      const q = (t * 0.26 + n * 0.37) % 1
      box(((n * 17 + 5) % 44) + Math.sin(q * 6 + n) * 1.5, 58 - q * 40, n % 3 ? 1 : 2, n % 3 ? 1 : 2, [206, 236, 110], 1 - q * 0.45)
    }
    if (lv > 0.8) for (const x of [-2, 34]) this.g.drawImage(pic('T3,2'), x, 47)
  }
}
