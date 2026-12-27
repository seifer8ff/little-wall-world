import { textWidth } from '../core/font'
import { hash, noise } from '../core/rng'
import { building, letters } from '../wonders/view'
import { COLOR, canvas, css, pic, type Pic } from '../view/art'
import { LOOKS } from './crew'
import { LAST } from './blaze'
import { blow } from './sea'
import type { WonderKind } from '../wonders/land'
import { choking } from './polluted'
import { HEIGHT, Seats, WIDTH, type Seat } from './seats'
import { barkFace } from './green-art'
import { ashen } from './magma'
import { mist } from './perils'
import { DAY, drifts, hunger, isSick, living, progress, snow, stormy, threat, villageDay, years, type Person, type Valley, type Years } from './sim'

type RGB = [number, number, number]
const rgb = (c: RGB | readonly number[], m = 1) => `rgb(${c.map((v) => Math.min(255, Math.round(v * m))).join()})`
const LEFT = 4
const TOP = 204
const COUNT = 746
const DAYS = 778
/** Days in a year. */
const YEAR = 8
/** What is happening to somebody, worst first. */
export type State = 'sick' | 'hungry' | 'cold' | 'sooty' | 'burning' | 'glad' | ''

export function stateOf(v: Valley, p: Person): State {
  if (isSick(v, p)) return 'sick'
  const starving = hunger(v)
  if (starving > 0.35 && noise('thin', p.id) < (starving - 0.2) * 1.15) return 'hungry'
  if (noise('chill', p.id) < (snow(v) - 0.2) * 1.4) return 'cold'
  if (v.blaze?.alight.some((a) => a.id === p.id && v.hour >= a.hour && v.hour < a.hour + LAST)) return 'burning'
  if ((p.soot && v.hour < p.soot) || noise('soot', p.id) < Math.max(ashen(v), choking(v)) - 0.2 || (v.magma && v.phase === 'flood' && noise('soot', p.id) < v.magma.gloom)) return 'sooty'
  return v.phase === 'gold' && noise('glad', p.id) < v.rings / 6 ? 'glad' : ''
}

/** The wonder, and everyone who lives here. Whatever happens to the valley happens to them. */
export class Side {
  readonly pic: Pic
  readonly seats = new Seats()
  private g: CanvasRenderingContext2D
  private wonder = ''
  private crowd = ''
  private count = -1
  private day: number | null = null
  private faces: Pic
  private fg: CanvasRenderingContext2D
  private ill: [number, number][] = []
  private burnt: [number, number][] = []
  /** Those whose clothes are burning. */
  private ablaze: [number, number, number][] = []
  private heat = 0
  private chilled: { seat: Seat; who: Person; state: State; age: Years }[] = []
  private moves = 0
  /** Fades out and in again when everyone has to move. */
  private light = 1
  private deep = { cold: 0, storm: 0, flood: 0, sand: 0, hunger: 0, fog: 0, ash: 0 }
  private was = 0
  /** Who is in bed, and how dark it is. */
  private sickly: (id: number) => boolean = () => false
  private sleeps: (id: number) => boolean = () => false
  /** Who has bark growing on them. */
  private rooted: (id: number) => boolean = () => false
  constructor() {
    [this.pic, this.g] = canvas(158, 800);
    [this.faces, this.fg] = canvas(WIDTH, HEIGHT)
  }

  /** `wonder` is a picture of it as it stands, for one that isn't built stone by stone. */
  draw(v: Valley, now: number, dark = 0, sleeps: (id: number) => boolean = () => false, wonder: Pic | null = null, sickly: (id: number) => boolean = () => false, rooted: (id: number) => boolean = () => false) {
    this.sickly = sickly
    this.rooted = rooted
    this.sleeps = sleeps
    this.progress(v, wonder)
    if (now - this.was < 50) return
    const dt = Math.min(0.3, (now - this.was) / 1000)
    this.was = now
    this.people(v, dt)
    const g = this.g
    const t = now / 1000
    g.clearRect(0, TOP - 8, 158, HEIGHT + 12)
    g.save()
    g.beginPath()
    g.rect(0, TOP - 8, 158, HEIGHT + 12)
    g.clip()
    g.translate(LEFT, TOP)
    g.globalAlpha = this.light
    g.drawImage(this.faces, 0, 0)
    g.globalAlpha = 1
    this.graves(g, v)
    // A few at a time shiver.
    for (const c of this.chilled) {
      if (Math.floor(t / 1.7 + c.who.id * 0.37) % 4) continue
      const [x, y] = this.seats.spot(c.seat)
      if (this.seats.plan.size >= BIG) { g.fillStyle = 'rgb(4,3,3)'; g.fillRect(x, y, this.seats.plan.size, this.seats.plan.size) }
      face(g, c.who, c.age, c.state, x + (Math.floor(t * 9) % 2 ? 1 : -1), y, this.seats.plan.size)
    }
    this.rising(g, t)
    this.weather(g, v, t, dt)
    if (dark > 0.02) { g.fillStyle = `rgba(8,10,34,${dark * 0.42})`; g.fillRect(-LEFT, -8, 158, HEIGHT + 12) }
    g.restore()
  }

  private progress(v: Valley, own: Pic | null) {
    const p = progress(v)
    const key = `${v.seed},${Math.floor(p * 200)}`
    if (key === this.wonder && own === this.own) return
    this.wonder = key
    this.own = own
    const g = this.g
    g.clearRect(0, 0, 158, TOP - 8)
    if (own) g.drawImage(own, 79 - own.width, 10, own.width * 2, own.height * 2)
    else this.stones(g, v.site.kind, p)
    if (p) letters(g, `${Math.floor(p * 100)}%`, 79, 152, 4, css('S'))
    g.fillStyle = css('b')
    g.fillRect(14, 188, 130, 4)
  }
  private own: Pic | null = null
  private stones(g: CanvasRenderingContext2D, kind: WonderKind, p: number) {
    const b = building(kind)
    // Whole, whatever its width.
    const z = Math.min(4, Math.floor(150 / b.art.width))
    const top = 14 + (4 - z) * 16
    const left = 79 - (b.art.width * z) / 2
    g.globalAlpha = p ? 0.3 : 0.2
    g.drawImage(b.art, left, top, b.art.width * z, b.art.height * z)
    g.globalAlpha = 1
    for (const s of b.stones.slice(0, Math.floor(b.stones.length * p + 1e-6))) g.drawImage(b.art, s.x * 2, s.y * 2, 2, 2, left + s.x * 2 * z, top + s.y * 2 * z, 2 * z, 2 * z)
  }

  private people(v: Valley, dt: number) {
    const day = villageDay(v)
    if (day !== this.day) {
      this.day = day
      this.g.clearRect(0, DAYS - 4, 158, 24)
      if (day !== null) {
        // Days at first, and then years of eight days, two for each season.
        const parts = day <= YEAR ? ['DAY', day] : ['YEAR', Math.floor((day - 1) / YEAR) + 1, 'DAY', ((day - 1) % YEAR) + 1]
        const wide = parts.map((p) => textWidth(String(p)) * 2)
        let x = 79 - (wide.reduce((a, b) => a + b, 0) + (parts.length - 1) * 8) / 2
        parts.forEach((p, k) => { letters(this.g, String(p), x + wide[k] / 2, DAYS, 2, css(k % 2 ? 'W' : 'B')); x += wide[k] + 8 })
      }
    }
    const n = living(v).length
    if (n !== this.count) {
      this.count = n
      this.g.clearRect(0, TOP + HEIGHT + 4, 158, 29)
      if (n) {
        // How many, and of what.
        const [many, what] = [String(n), n === 1 ? 'PERSON' : 'PEOPLE']
        const [a, b] = [textWidth(many) * 3, textWidth(what) * 2]
        const left = 79 - (a + 10 + b) / 2
        letters(this.g, many, left + a / 2, COUNT, 3, css('W'))
        letters(this.g, what, left + a + 10 + b / 2, COUNT + 6, 2, css('B'))
      }
    }
    this.seats.update(v)
    if (this.seats.moves !== this.moves) { this.moves = this.seats.moves; this.light = 0 }
    this.light = Math.min(1, this.light + dt * 1.3)
    const cast = this.seats.seats.filter((s) => s.who).map((s) => ({ seat: s, who: s.who!, bark: this.rooted(s.who!.id), state: this.sickly(s.who!.id) ? ('sick' as State) : stateOf(v, s.who!), shut: this.sleeps(s.who!.id), age: years(v, s.who!) }))
    const key = `${this.moves}|${cast.map((c) => `${c.who.id}${c.state}${c.age}${c.shut ? 'z' : ''}${c.bark ? 'b' : ''}`).join()}`
    if (key === this.crowd) return
    this.crowd = key
    this.ill = []
    this.burnt = []
    this.ablaze = []
    this.chilled = cast.filter((c) => c.state === 'cold')
    const g = this.fg
    const { size } = this.seats.plan
    g.clearRect(0, 0, WIDTH, HEIGHT)
    // The sick sit in a green glow, which runs together where a fever has spread.
    for (const c of cast) if (c.state === 'sick') {
      const [x, y] = this.seats.spot(c.seat)
      g.fillStyle = 'rgb(48,66,22)'
      g.fillRect(x - 3, y - 4, size + 6, size + 7)
    }
    for (const c of cast) {
      const [x, y] = this.seats.spot(c.seat)
      if (c.bark) barkFace(g, x, y, size); else face(g, c.who, c.age, c.state, x, y, size, c.shut)
      if (c.state === 'sick') this.ill.push([x + size / 2, y + 4])
      if (c.state === 'burning') this.ablaze.push([x, y, size])
      if (c.state === 'sooty') this.burnt.push([x + size / 2, y + 2])
    }
  }

  /** Someone who died leaves a grave marker for a day, and then an empty place. */
  private graves(g: CanvasRenderingContext2D, v: Valley) {
    for (const o of v.lost) this.gone.has(o.id) || this.gone.set(o.id, o.hour)
    for (const [id, hour] of this.gone) if (v.hour - hour > DAY || v.hour < hour) this.gone.delete(id)
    for (const s of this.seats.seats) {
      if (s.who) { this.sat.set(s, s.who.id); continue }
      const id = this.sat.get(s)
      const hour = id === undefined ? undefined : this.gone.get(id)
      if (hour === undefined) continue
      const [x, y] = this.seats.spot(s)
      const { size } = this.seats.plan
      const old = (v.hour - hour) / DAY
      g.globalAlpha = Math.min(1, old * 5, (1 - old) * 3) * 0.9 * this.light
      g.drawImage(pic('T3,2'), x + size * 0.1, y + size * 0.1, size * 0.8, size * 0.8)
      g.globalAlpha = 1
    }
  }
  private gone = new Map<number, number>()
  private sat = new WeakMap<Seat, number>()

  /** Bubbles off the sick, and smoke off the burnt. */
  private rising(g: CanvasRenderingContext2D, t: number) {
    const many = this.ill.length > 40 ? 2 : 3
    this.ill.forEach(([x, y], n) => {
      for (let k = 0; k < many; k++) {
        const q = (t * 0.28 + k / many + n * 0.37) % 1
        const z = k === 0 && q < 0.6 ? 4 : 2
        g.fillStyle = rgb([190, 232, 84], 1 - q * 0.55)
        g.fillRect(((x - 6 + k * 5 + Math.sin(q * 6 + n) * 4) >> 1) * 2, ((y + 6 - q * 34) >> 1) * 2, z, z)
      }
    })
    this.ablaze.forEach(([x, y, size], n) => {
      for (const [a, b, z] of [[-0.12, -0.3, 0.72], [0.4, -0.42, 0.8], [0.12, 0.3, 0.8]]) g.drawImage(pic(`A${(Math.floor(t * 3.8) + n + Math.round(z * 10)) % 2},18`), x + a * size, y + b * size, z * size, z * size)
    })
    this.burnt.forEach(([x, y], n) => {
      for (let k = 0; k < 3; k++) {
        const q = (t * 0.2 + k / 3 + n * 0.29) % 1
        const z = 2 + Math.floor(q * 4) * 2
        g.fillStyle = `rgba(120,112,116,${0.75 * (1 - q)})`
        g.fillRect(((x + Math.sin(q * 5 + n + k) * 5) >> 1) * 2 - z / 2, ((y - q * 34) >> 1) * 2, z, z)
      }
    })
  }

  // ---- What the weather does to them. It never covers more than half the crowd.
  private weather(g: CanvasRenderingContext2D, v: Valley, t: number, dt: number) {
    const danger = threat(v)
    const want = {
      cold: v.empty === null ? snow(v) : 0,
      flood: danger?.kind === 'flood' && !v.polluted ? danger.level : 0,
      storm: v.empty !== null ? 0 : v.sea?.wave ? (v.hour < v.sea.wave.hit - 5 ? 0 : 1) : v.sea?.spout ? 0.6 : blow(v),
      fog: v.empty === null ? mist(v) : 0,
      sand: v.empty === null ? (stormy(v) ? 0.25 + drifts(v) * 0.75 : drifts(v) * 0.8) : 0,
      hunger: v.empty === null ? hunger(v) : 0,
      ash: v.empty === null ? Math.max(ashen(v), choking(v), v.phase === 'flood' ? v.magma?.gloom ?? 0 : 0) : 0,
    }
    for (const k of ['cold', 'storm', 'flood', 'sand', 'hunger', 'fog', 'ash'] as const) this.deep[k] += (want[k] - this.deep[k]) * Math.min(1, dt * 0.8)
    // Sparks and a red glow from below, while something burns.
    this.heat += ((danger?.kind === 'fire' || danger?.kind === 'lava' ? danger.level : 0) - this.heat) * Math.min(1, dt * 0.8)
    if (this.heat > 0.02) {
      const low = TOP + HEIGHT
      for (let k = 0; k < 7; k++) { g.fillStyle = `rgba(200,70,26,${0.1 * this.heat * (1 - k / 9)})`; g.fillRect(0, low - (k + 1) * 26, 158, (k + 1) * 26) }
      for (let k = 0; k < 34 * this.heat; k++) {
        const q = (t * (0.09 + (k % 5) * 0.014) + k * 0.137) % 1
        g.fillStyle = `rgba(${k % 3 ? '232,130,50' : '248,214,110'},${(1 - q) * 0.95})`
        g.fillRect((((k * 53) % 150 + 4 + Math.sin(q * 9 + k) * 7) >> 1) * 2, ((low - q * 330) >> 1) * 2, k % 4 ? 2 : 4, k % 4 ? 2 : 4)
      }
    }
    const rows = this.seats.seats.filter((s) => s.who).map((s) => this.seats.spot(s)[1])
    if (!rows.length) return
    const top = Math.min(...rows)
    const middle = (top + Math.max(...rows) + this.seats.plan.size) / 2
    /** Where the surface is. It fills from the floor up to the middle of the crowd. */
    const level = (k: number) => HEIGHT + 4 - Math.min(1, k) * (HEIGHT + 4 - middle - 2)
    // A storm at sea looks like high water, and rougher.
    const { cold, storm, sand, hunger: hungry } = this.deep
    const flood = Math.max(this.deep.flood, storm)
    const z = 3
    if (cold > 0.02) {
      const y0 = level(cold)
      for (let x = 0; x < WIDTH + z; x += z) {
        const y = Math.round((y0 + Math.sin(x * 0.07 + 1) * 6 + Math.sin(x * 0.19) * 3) / z) * z
        g.fillStyle = css('I')
        g.fillRect(x, y, z, HEIGHT + 6 - y)
        g.fillStyle = css('W')
        g.fillRect(x, y, z, z * 2)
        if ((x / z) % 4 === 0) { g.fillStyle = css('i'); for (let b = y + 15 + ((x * 7) % 21); b < HEIGHT; b += 36) g.fillRect(x, b, z * 2, z) }
      }
      g.fillStyle = css('W')
      for (let n = 0; n < 12 + 60 * cold; n++) {
        const u = noise('panel', n)
        g.fillRect(Math.round((n * 53 + t * (4 + 22 * cold) * (0.5 + u)) % WIDTH), Math.round((n * 71 + t * (20 + 34 * u)) % (HEIGHT + 6)) - 4, n % 4 ? 2 : 3, n % 4 ? 2 : 3)
      }
    }
    if (this.deep.ash > 0.02) {
      // It heaps up in front of them the way snow would, but gray.
      const { ash } = this.deep
      const y0 = level(ash * 0.8)
      for (let x = 0; x < WIDTH + z; x += z) {
        const y = Math.round((y0 + Math.sin(x * 0.06 + 2) * 7 + Math.sin(x * 0.23) * 3) / z) * z
        g.fillStyle = 'rgb(104,100,112)'
        g.fillRect(x, y, z, HEIGHT + 6 - y)
        g.fillStyle = 'rgb(142,138,150)'
        g.fillRect(x, y, z, z * 2)
        if ((x / z) % 4 === 0) { g.fillStyle = 'rgb(78,74,86)'; for (let b = y + 15 + ((x * 7) % 21); b < HEIGHT; b += 36) g.fillRect(x, b, z * 2, z) }
      }
      for (let n = 0; n < 12 + 60 * ash; n++) {
        const u = noise('panel', n)
        g.fillStyle = n % 3 ? 'rgb(150,146,158)' : 'rgb(98,94,106)'
        g.fillRect(Math.round((n * 53 + WIDTH * 99 - t * (3 + 5 * u)) % WIDTH), Math.round((n * 71 + t * (9 + 13 * u)) % (HEIGHT + 6)) - 4, n % 4 ? 2 : 3, n % 4 ? 2 : 3)
      }
    }
    if (flood > 0.02) {
      const y0 = Math.round(level(flood) / z) * z
      g.fillStyle = 'rgba(38,58,122,.72)'
      g.fillRect(-LEFT, y0, WIDTH + LEFT * 2, HEIGHT + 6 - y0)
      for (let y = y0, n = 0; y < HEIGHT; y += 18, n++) for (let x = -30; x < WIDTH; x += 30) {
        g.fillStyle = n ? 'rgba(138,143,196,.75)' : css('W')
        g.fillRect(Math.round((x + (n % 2) * 15 + ((t * 6) % 30)) / z) * z, y + (Math.sin(t * (1.3 + storm) + x * 0.05 + n) > 0 ? z * (storm > 0.4 ? 3 : 1) : 0), 12, z)
      }
      g.fillStyle = 'rgba(138,143,196,.7)'
      for (let n = 0; n < 26 * flood; n++) g.fillRect((n * 41) % WIDTH, ((n * 67 + t * 210) % (y0 + 20)) - 10, 2, 9)
    }
    if (this.deep.fog > 0.02) {
      // Low banks drift across in front of them, thickest at the floor.
      for (let k = 0; k < 11; k++) {
        const wide = 60 + (k % 4) * 22
        const y = HEIGHT - 10 - k * 21 * this.deep.fog
        const x = ((k * 61 + t * (5 + (k % 3) * 3)) % (WIDTH + wide)) - wide
        for (const [a, b, c, h] of [[0, 6, 1, 12], [0.14, 0, 0.72, 24], [0.3, -6, 0.36, 36]]) { g.fillStyle = `rgba(206,213,234,${0.26 * this.deep.fog})`; g.fillRect(Math.round((x + a * wide) / z) * z, Math.round((y + b) / z) * z, Math.round((c * wide) / z) * z, h) }
      }
    }
    if (sand > 0.02) {
      for (let x = 0; x < WIDTH + z; x += z) {
        // It drifts in from the left, as it does in the valley.
        const y = Math.round((level(sand * (1.12 - (x / WIDTH) * 0.62)) + Math.sin(x * 0.12) * 3) / z) * z
        g.fillStyle = 'rgb(214,170,102)'
        g.fillRect(x, y, z, HEIGHT + 6 - y)
        g.fillStyle = css('S')
        g.fillRect(x, y, z, z)
        if ((x / z) % 5 === 0) { g.fillStyle = css('n'); for (let b = y + 12 + ((x * 5) % 24); b < HEIGHT; b += 39) g.fillRect(x, b, z * 3, z) }
      }
      const gale = stormy(v) ? 1 : 0.15
      g.fillStyle = 'rgba(240,208,146,.85)'
      for (let n = 0; n < 60 * gale; n++) g.fillRect(((n * 47 + t * (120 + (n % 5) * 34)) % (WIDTH + 30)) - 15, (n * 83 + Math.sin(t + n) * 6) % HEIGHT, 6 + (n % 3) * 3, 2)
      if (gale === 1) { g.fillStyle = 'rgba(206,160,94,.2)'; g.fillRect(-LEFT, -8, 158, HEIGHT + 12) }
    }
    if (hungry > 0.4) {
      // Crows wait along the top of the crowd.
      const heads = new Map<number, number>()
      for (const s of this.seats.seats) if (s.who) { const [x, y] = this.seats.spot(s); heads.set(x, Math.min(heads.get(x) ?? 9999, y)) }
      const perches = [...heads].sort((a, b) => a[1] - b[1] || a[0] - b[0])
      const big = 32
      for (let n = 0; n < Math.min(perches.length, Math.floor(hungry * 5 - 1)); n++) {
        const [x, y] = perches[(n * 2) % perches.length]
        g.drawImage(pic(`=perch${Math.floor(t * 0.7 + n * 0.37) % 4 ? 0 : 1}@WgBhbh`), x + this.seats.plan.size / 2 - 16 + (n >= perches.length / 2 ? 6 : 0), Math.max(-6, y - big + 6), big, big)
      }
    }
  }
}

// ---- Faces ----------------------------------------------------------------
const HAIR = ['r', 'O', 'b', 'r', 'k']
const CLOTH = ['G', 'R', 'b', 'O']
const TINT: Record<State, string> = {
  sick: '@SZWZOZYZRzrzBzbzGZkz', hungry: '@SgWgOhYhRarkBhbaGhNgng', cold: '@SBOBYB', sooty: '@SnNnWgOrYn', burning: '@SOWSYOBOIR', glad: '', '': '',
}
const BIG = 32
/** Draws one person, however old they are and whatever is happening to them. */
export function face(g: CanvasRenderingContext2D, p: Person, age: Years, state: State, x: number, y: number, size: number, shut = false) {
  if (size < BIG) { mini(g, p.id, age, state, x, y, shut); return }
  const [h, c] = [age === 'old' ? 'g' : HAIR[hash('hair', p.id) % HAIR.length], CLOTH[hash('cloth', p.id) % CLOTH.length]]
  // The one you see on the map wears the same clothes.
  const look = LOOKS[p.id % LOOKS.length]
  const woman = look === 10 || p.id % 5 === 3
  const name = age === 'baby' ? `=baby@Hr${['CB', 'CG', 'CO'][p.id % 3]}Db`
    : age === 'child' ? `=${p.id % 2 ? 'girl' : 'boy'}@H${h}C${c}`
      : woman ? `=woman@H${h}C${c}` : age === 'old' ? 'C0,7' : `C0,${look}`
  g.drawImage(pic(name + TINT[state]), x, y, size, size)
  const u = size / 16
  const dot = (a: number, b: number, w: number, d: number, color: string) => { g.fillStyle = css(color); g.fillRect(x + a * u, y + b * u, w * u, d * u) }
  const crown = age === 'baby' ? 4 : age === 'child' ? 3 : 0
  const small = age === 'baby' || age === 'child'
  if (shut) {
    // Eyes closed.
    const [row, a, b, w] = age === 'baby' ? [9, 5, 9, 2] : small ? [8, 5, 9, 2] : [8, 4, 9, 3]
    const skin = state === 'sick' ? 'Z' : state === 'cold' ? 'B' : state === 'hungry' ? 'g' : state === 'sooty' ? 'n' : 'S'
    for (const e of [a, b]) { dot(e, row, w, 2, skin); dot(e, row + 1, w, 1, 'r') }
  }
  // Below the eyes.
  const cheek = small ? 10 : 9
  if (state === 'hungry') { dot(small ? 4 : 3, cheek, 1, 2, 'k'); dot(small ? 11 : 12, cheek, 1, 2, 'k') }
  if (state === 'sooty') { dot(5, cheek + 1, 2, 1, 'k'); dot(10, cheek - 1, 2, 1, 'k'); dot(6, crown + 4, 1, 1, 'k'); dot(9, crown + 1, 3, 1, 'k') }
  if (state === 'cold') { dot(small ? 4 : 3, crown, small ? 8 : 10, 2, 'W'); dot(small ? 3 : 2, crown + 1, small ? 10 : 12, 2, 'W'); dot(4, crown + 3, 2, 1, 'I'); dot(9, crown + 3, 3, 1, 'I') }
  if (state === 'glad') {
    // A gold band with a jewel, and a smile.
    dot(small ? 4 : 3, crown + 2, small ? 8 : 10, 1, 'Y')
    dot(7, crown + 1, 2, 2, p.id % 2 ? 'R' : 'B')
    if (age !== 'baby') { const m = small ? 12 : 11; dot(6, m, 4, 1, 'W'); dot(5, m - 1, 1, 1, 'R'); dot(10, m - 1, 1, 1, 'R') }
  }
}

/** A face small enough for a crowd: eight dots wide. */
function mini(g: CanvasRenderingContext2D, id: number, age: Years, state: State, x: number, y: number, shut = false) {
  const s = hash('mini', id)
  const pick = (from: string, shift: number) => COLOR[from[(s >>> shift) % from.length]]
  const gray = (c: readonly number[]) => rgb(Array(3).fill(((c[0] + c[1] + c[2]) / 3) * 0.6))
  const plain = (c: readonly number[]) => (state === 'hungry' ? gray(c) : rgb(c))
  const small = age === 'baby' || age === 'child'
  const z = small ? 2 : 3
  // Little ones sit low, and grow up into their place.
  if (small) { x += 4; y += 8 }
  const hair = state === 'sick' ? css('z') : plain(age === 'old' ? (id % 2 ? COLOR.W : COLOR.g) : pick('rrObGkOr', 0))
  const skin = state === 'sick' ? css('Z') : state === 'cold' ? css('B') : state === 'sooty' ? css('n') : plain(COLOR.S)
  const dot = (a: number, b: number, w: number, h: number, c: string) => { g.fillStyle = c; g.fillRect(x + a * z, y + b * z, w * z, h * z) }
  dot(1, 0, 6, 3, hair)
  dot(1, 2, 6, 5, skin)
  if (age === 'baby') dot(0, 0, 8, 2, plain(COLOR.B))
  const long = id % 2 ? 1 : 4
  dot(1, 2, 1, long, hair)
  dot(6, 2, 1, long, hair)
  if (id % 3) dot(2, 2, 4, 1, hair)
  if (!shut) { dot(2, 4, 1, 1, css('k')); dot(5, 4, 1, 1, css('k')) } else { g.fillStyle = css('O'); g.fillRect(x + 2 * z, y + 5 * z - 1, z, 1); g.fillRect(x + 5 * z, y + 5 * z - 1, z, 1) }
  if (state === 'glad') { dot(3, 6, 2, 1, css('W')); dot(2, 5, 1, 1, css('O')); dot(5, 5, 1, 1, css('O')) } else dot(3, 6, 2, 1, state === 'sick' ? css('z') : state === 'cold' ? css('b') : plain(COLOR.O))
  dot(0, 7, 8, small ? 1 : 2, state === 'glad' && id % 3 === 0 ? css('Y') : state === 'sick' ? css('z') : plain(pick('RbGBOrn', 4)))
  if (state === 'hungry') { dot(1, 5, 1, 1, css('k')); dot(6, 5, 1, 1, css('k')) }
  if (state === 'cold') { dot(1, 0, 6, 1, css('W')); dot(0, 1, 8, 1, css('W')); dot(5, 2, 2, 1, css('W')) }
  if (state === 'sooty') { dot(2, 5, 1, 1, css('k')); dot(4, 3, 2, 1, css('k')); dot(1, 1, 3, 1, css('k')) }
  if (state === 'glad' && age !== 'baby') { dot(1, 1, 6, 1, css('Y')); if (id % 4 === 0) dot(3, 0, 2, 1, css('Y')) }
}
