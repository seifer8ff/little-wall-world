import { pole as stick, rod } from './tools'
import { hash, noise } from './rng'
import { H, SIZE, TOP, W, at, N, type Cell } from './land'
import { canvas, pic, type Pic } from './art'
import { flames } from './blaze'
import type { Hand } from './brigade'
import { GH, GW, PH, PW, mix, pack, smooth, type Queue, type RGB } from './land-view'
import { LINE } from './sea-plan'
import { shoe } from './prints'
import type { Valley } from './sim'
import { LANTERNS, type Kid, type Snowman } from './snowfolk'
import { WARM, cover } from './winter'
import type { View } from './view'

/** What each tile is, to the snow: nothing it can lie on, water that freezes, or ground, with how much of it the snow can cover. */
export type Surface = number
export const NONE: Surface = 0
export const LAND: Surface = 1
/** Rubble, and the tree's ground: it pokes out through the snow. */
export const ROUGH: Surface = 0.52
/** A bed or an island with a wooden edge of its own, where the snow ends just as neatly. */
export const FRAMED: Surface = 0.999
export const ICE: Surface = 2

const WHITE: RGB[] = [[200, 208, 236], [226, 231, 248], [250, 252, 255]]
const SHADE: RGB = [160, 170, 212]
/** A footprint in fresh snow, and in snow that everyone has walked over. */
const PRINT: RGB[] = [[134, 146, 196], [104, 112, 168]]
const INK = 'rgb(44,34,66)'
const FROZEN: RGB[] = [[140, 156, 212], [168, 182, 228]]
/** Coats for children and scarves for snowmen, and the lanterns on the tree. */
const COATS: RGB[] = [[206, 66, 66], [232, 160, 60], [84, 150, 84], [90, 96, 190], [214, 120, 170], [240, 220, 120]]
const LAMPS: RGB[] = [[255, 208, 96], [250, 120, 110], [130, 226, 240], [190, 240, 130], [250, 160, 220]]
/** Where lanterns hang on the tree, from its foot, lowest last. */
const HUNG = [[-4, -36], [5, -33], [-9, -25], [1, -27], [9, -22], [-13, -14], [-4, -16], [5, -14], [12, -14]]
/** How far down a wonder's picture it meets the ground, or the ice. */
const footOf = (v: Valley, o: Valley['site']) => (v.sea && o === v.standing[0] ? LINE : SIZE[o.kind][1] * 16)
type Fire = [x: number, y: number, far: number]
/** How warm it is here: above 0, no snow stays. */
export const warmth = (fires: Fire[], x: number, y: number) => fires.reduce((m, [a, b, far]) => Math.max(m, far - Math.hypot(a - x, (b - y) * 1.1)), -9)
const rgb = (c: RGB) => `rgb(${c.map(Math.round).join()})`
/** Tiles redrawn in one frame at most, so that a slow tablet never stalls. */
const BUDGET = 70

/** Is it cold enough for a hat? */
const chilly = (view: View) => view.valley !== null && cover(view.valley) > 0.02

/** The snow, and everything people do in it, drawn alike in every age. What happens is decided in `winter.ts`, and who does it in `snowfolk.ts`. */
export class SnowView {
  private low: Pic
  private g2: CanvasRenderingContext2D
  private image: ImageData
  private paint: Uint32Array
  private keys: string[] = []
  private kinds: Float32Array = new Float32Array(N)
  private etched: Pic
  private eg: CanvasRenderingContext2D
  private skated = 0
  /** How often each tile has been walked over lately. */
  private tramped = new Float32Array(N)
  private faded = 0
  private looked = -9
  private on = false
  private next = 0
  /** Every fire there is, whatever it's for: where it burns, and how far it melts the snow, in tiles. */
  private heat: Fire[] = []
  private lit: Fire[] = []
  /** Something burns here in this frame. */
  warm(x: number, y: number, far: number) { this.lit.push([x, y, far]) }
  /** The fires whose warmth gets this close to a place. */
  fires(x: number, y: number, close: number) { return this.heat.filter(([a, b, far]) => Math.hypot(a - x, b - y) < far + close) }
  constructor(private view: View) {
    [this.low, this.g2] = canvas(GW, GH);
    [this.etched, this.eg] = canvas(PW, PH)
    this.image = this.g2.createImageData(GW, GH)
    this.paint = new Uint32Array(this.image.data.buffer)
  }
  begin(v: Valley) {
    this.keys = []
    this.looked = -9
    this.on = false
    this.g2.clearRect(0, 0, GW, GH)
    this.eg.clearRect(0, 0, PW, PH)
    this.skated = 0
    this.tramped.fill(0)
    const folk = this.view.hands(v).snowfolk
    folk.onSkate = (x, y, u, w) => {
      this.skated++
      this.eg.fillStyle = 'rgba(255,255,255,.75)'
      this.eg.fillRect(Math.round(x * 16 + 5), Math.round(y * 16 + 13), 1, 1)
      this.eg.fillRect(Math.round(u * 16 + 10), Math.round(w * 16 + 13), 1, 1)
    }
    folk.onDig = (x, y) => { for (let k = 0; k < 2; k++) this.view.puff(x * 16 + 4 + k * 8, y * 16 + 8, 0.45, k + x, 'snow') }
  }

  // ---- The ground ------------------------------------------------------------------
  /**
   * Snow over whatever ground the age has drawn. `surface` says what each tile
   * is, and `hot` which blocks of two pixels nothing can settle on.
   */
  ground(v: Valley, now: number, surface: (i: number) => Surface, hot?: (k: number) => boolean) {
    this.heat = this.lit
    this.lit = []
    const folk = this.view.hands(v).snowfolk
    const level = folk.white
    if (level < 0.02 && !folk.piles.size) { if (this.on) { this.on = false; this.keys = []; this.g2.clearRect(0, 0, GW, GH); this.eg.clearRect(0, 0, PW, PH) } return }
    const first = !this.on
    this.on = true
    if (now - this.looked > 900 || first) { this.looked = now; for (let i = TOP * W; i < N; i++) this.kinds[i] = surface(i) }
    const deep = Math.round(level * 14) / 14
    const { piles } = folk
    // Whatever has burnt since it snowed is as bare as if it had been shoveled.
    const bare = Float32Array.from(folk.bare)
    for (const [i, hour] of v.scorch ?? []) if (v.winter && hour >= v.winter.from) bare[i] = 1
    for (const i of flames(v)) bare[i] = 1
    const wonder = [v.site, ...v.standing]
    let left = first ? N : BUDGET
    for (let n = 0; n < N - TOP * W && left > 0; n++) {
      const i = TOP * W + ((this.next + n) % (N - TOP * W))
      const [x, y] = [i % W, Math.floor(i / W)]
      const kind = this.kinds[i]
      let key = `${kind}`
      const beside = this.beside(x, y, kind)
      const fires = kind > 0 && (kind < ICE || beside.length) ? this.fires(x + 0.5, y + 0.5, 1.6) : []
      const shelf = kind === ICE && y > TOP && this.kinds[i - W] > 0 && this.kinds[i - W] < ICE
      if (shelf) key += 's'
      if (kind) {
        key += `|${deep}|${beside.join(';')}|`
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const j = at(Math.max(0, Math.min(W - 1, x + a)), Math.max(TOP, Math.min(H - 1, y + b))); key += `${Math.round(bare[j] * 4)}${piles.has(j) ? `p${Math.round(piles.get(j)! * 6)}` : ''}` }
        for (const f of fires) key += `f${f}`
        if (hot && this.near(i, hot)) key += `h${Math.floor(now / 3000)}`
      }
      if (key === this.keys[i]) continue
      this.keys[i] = key
      left--
      this.tile(x, y, kind, deep, bare, piles, fires, beside, wonder.map((o) => [o.x, o.y, o.x + SIZE[o.kind][0], o.y + footOf(v, o) / 16]).filter((_, k) => k > 0 || v.stones > 0), shelf ? (v.sea ? 2 : 1) : 0, hot)
      this.g2.putImageData(this.image, 0, 0, x * 8, y * 8, 8, 8)
      // Whatever has been shoveled takes the prints with it.
      if (this.tramped[i] && kind && kind < ICE) for (let b = y * 8; b < y * 8 + 8; b++) for (let a = x * 8; a < x * 8 + 8; a++) if (this.paint[b * GW + a] >>> 24 < 255) this.eg.clearRect(a * 2, b * 2, 2, 2)
      if (left === 0) this.next = i - TOP * W
    }
    const g = this.view.g
    g.imageSmoothingEnabled = false
    g.drawImage(this.low, 0, 0, PW, PH)
    if (this.skated) {
      // Old lines and footprints fill with new snow, slowly.
      if (now - this.faded > 5000 * Math.min(folk.slow, 12)) { this.faded = now; for (let i = 0; i < N; i++) this.tramped[i] *= 0.9; this.eg.globalCompositeOperation = 'destination-out'; this.eg.fillStyle = 'rgba(0,0,0,.07)'; this.eg.fillRect(0, 0, PW, PH); this.eg.globalCompositeOperation = 'source-over' }
      if (level > 0.35) { g.globalAlpha = Math.min(1, (level - 0.35) * 4); g.drawImage(this.etched, 0, 0); g.globalAlpha = 1 }
    }
    for (const i of folk.holes) {
      const [x, y] = [(i % W) * 16, Math.floor(i / W) * 16]
      for (const [a, b, w, h, c] of [[-10, 7, 14, 9, 'rgb(250,252,255)'], [-12, 9, 18, 5, 'rgb(250,252,255)'], [-8, 9, 10, 5, 'rgb(28,45,100)'], [-7, 9, 4, 1, 'rgb(48,72,126)'], [-16, 13, 6, 4, rgb(SHADE)], [-16, 12, 6, 2, 'rgb(250,252,255)']] as const) { g.fillStyle = c; g.fillRect(x + a, y + b, w, h) }
    }
  }
  /** A footprint in the snow, if there's snow there. Where many have gone, it's trodden down into a path. */
  print(x: number, y: number, dx: number, dy: number, small: boolean): boolean {
    if (!this.on) return false
    const i = at(Math.max(0, Math.min(W - 1, Math.floor(x / 16))), Math.max(TOP, Math.min(H - 1, Math.floor(y / 16))))
    const kind = this.kinds[i]
    if (kind === ICE) return true
    if (!kind || this.paint[(y >> 1) * GW + (x >> 1)] >>> 24 < 255) return false
    this.eg.fillStyle = rgb(mix(PRINT[0], PRINT[1], Math.min(1, (this.tramped[i] += 0.5) / 26)))
    shoe(this.eg, x, y, dx, dy, small)
    this.skated++
    return true
  }
  private near(i: number, hot: (k: number) => boolean) {
    const [x, y] = [i % W, Math.floor(i / W)]
    for (let b = -1; b <= 8; b += 3) for (let a = -4; a <= 12; a += 4) { const [p, q] = [x * 8 + a, y * 8 + b]; if (p >= 0 && p < GW && q >= 0 && q < GH && hot(q * GW + p)) return true }
    return false
  }
  /** Tiles around this one where snow on land would spill onto water, or the other way about. Whatever has a frame keeps its edge. */
  private beside(x: number, y: number, kind: Surface): Cell[] {
    if (!kind || kind === FRAMED) return []
    const out: Cell[] = []
    for (let b = Math.max(TOP, y - 1); b <= Math.min(H - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(W - 1, x + 1); a++) {
      const o = this.kinds[at(a, b)]
      if (kind === ICE ? o > 0 && o < ICE && o !== FRAMED : o === ICE || !o) out.push([a, b])
    }
    return out
  }
  private tile(tx: number, ty: number, kind: Surface, level: number, bare: Float32Array, piles: Map<number, number>, fires: Fire[], beside: Cell[], walls: number[][], shelf: number, hot?: (k: number) => boolean) {
    const clear = (x: number, y: number) => bare[at(Math.max(0, Math.min(W - 1, x)), Math.max(TOP, Math.min(H - 1, y)))]
    const blend = (x: number, y: number) => { const [p, q] = [x - 0.5, y - 0.5]; const [i, j] = [Math.floor(p), Math.floor(q)]; const [u, w] = [p - i, q - j]; return (clear(i, j) * (1 - u) + clear(i + 1, j) * u) * (1 - w) + (clear(i, j + 1) * (1 - u) + clear(i + 1, j + 1) * u) * w }
    const heaps: [number, number, number][] = []
    for (const [j, h] of piles) if (Math.abs((j % W) - tx) < 4 && Math.abs(Math.floor(j / W) - ty) < 3) heaps.push([(j % W) + 0.5, Math.floor(j / W) + 0.5, h])
    /** How high the snow lies above the rest of it: thrown there, or drifted against a wonder. */
    const high = (x: number, y: number) => {
      let h = 0
      for (const [px, py, top] of heaps) { const d = Math.hypot((x - px) / 1.9, (y - py) / 1.25) + (smooth('hp', x, y, 0.6) - 0.5) * 0.22; if (d < 1) h += top * (1 - d * d) ** 1.5 }
      for (const [a, b, c, d] of walls) { const e = Math.hypot(Math.max(a - x, 0, x - c), Math.max(b - y, 0, y - d)) + (smooth('de', x, y, 1.3) - 0.35) * 1.5; if (e < 2.1) h += Math.min(1, 1 - e / 2.1) * (0.5 + smooth('dw', x, y, 1.4) * 1.1) }
      return h
    }
    const tall = heaps.length > 0 || walls.some(([a, b, c, d]) => Math.hypot(Math.max(a - tx - 0.5, 0, tx + 0.5 - c), Math.max(b - ty - 0.5, 0, ty + 0.5 - d)) < 2.4)
    for (let b = ty * 8; b < ty * 8 + 8; b++) for (let a = tx * 8; a < tx * 8 + 8; a++) {
      const k = b * GW + a
      const [x, y] = [(a + 0.5) / 8, (b + 0.5) / 8]
      this.paint[k] = 0
      if (!kind) continue
      // Rough ground shows in whole patches, not in specks.
      const fine = kind <= ROUGH ? 0.1 : 0.38
      const rag = smooth('fall', x, y, 2.2) * (1 - fine) + noise('flake', a >> 1, b >> 1) * fine
      const speck = hash('sp', a, b) % 40
      // How far it is to the edge of the snow, in tiles. The edge wanders: here it hangs over, and there a bit of the ground looks out.
      let spill = 9
      let from = 0
      for (const [p, q] of beside) { const d = Math.hypot(Math.max(p - x, 0, x - p - 1), Math.max(q - y, 0, y - q - 1)); if (d < spill) { spill = d; from = at(p, q) } }
      const lip = spill < 9 ? (smooth('lip', x, y, 0.7) * 0.6 + smooth('lump', x, y, 0.32) * 0.4 - 0.55) * 1.25 : 0
      if (kind < ICE && spill < lip) continue
      const over = kind === ICE && spill < -lip && bare[from] < 0.5
      if (kind === ICE && !over) {
        // What stands above the ice has a side to it.
        if (shelf && b < ty * 8 + shelf && level > 0.4 && (shelf > 1 || smooth('lump', x, y, 0.32) < 0.5)) { this.paint[k] = pack(b === ty * 8 && shelf > 1 ? [98, 62, 60] : [118, 132, 190]); continue }
        if (rag * 0.92 < (level - 0.25) * 1.5) this.paint[k] = pack(noise('crk', x * 2 | 0, y * 3 | 0) < 0.03 && (a + b) % 5 === 0 ? [236, 240, 252] : mix(FROZEN[0], FROZEN[1], Math.round(smooth('ib', x, y, 1.7) * 3) / 3), speck < 2 ? 1.12 : 1)
        else continue
        // Loose snow blows out over the ice, and lies there in patches.
        if (spill < 1.2 && bare[from] < 0.5 && warmth(fires, x, y) < 0 && smooth('blown', x + y * 0.4, y * 1.6, 0.8) > 0.56 + spill * 0.3 + (1 - level) * 0.4) this.paint[k] = pack(spill < 0.5 ? WHITE[1] : WHITE[0])
        continue
      }
      const h = tall ? high(x, y) : 0
      // It lies longest where it's deepest.
      if (rag * 0.98 >= level * 1.3 * (over ? 1 : kind) + h * 0.8) continue
      if (hot) { let l = false; for (const [p, q] of [[0, 0], [5, 0], [-5, 0], [0, 4], [0, -4]]) { const [c, d] = [a + p, b + q]; if (c >= 0 && c < GW && d >= 0 && d < GH && hot(d * GW + c)) { l = true; break } } if (l) continue }
      let rim = false
      if (fires.length) {
        const w = warmth(fires, x, y) + (smooth('ml', x, y, 0.8) - 0.5) * 0.9
        if (w > 0) { if (w < 0.2) this.paint[k] = (150 << 24) | (74 << 16) | (78 << 8) | 96; continue }
      }
      const q = blend(x, y) + (smooth('cl', x, y, 0.7) - 0.5) * 0.45 - h * 0.6
      if (q > 0.46 && !over) {
        // Cleared by hand, in the shadow of the bank above it.
        if (blend(x, y - 0.3) + (smooth('cl', x, y - 0.3, 0.7) - 0.5) * 0.45 <= 0.46) this.paint[k] = (120 << 24) | (80 << 16) | (34 << 8) | 40
        continue
      }
      rim = q > 0.34
      // Long soft drifts, the way the wind blows.
      const d = smooth('wd', x + y * 0.4, y * 1.78, 1.9)
      let c = d > 0.62 ? WHITE[2] : d > 0.4 ? WHITE[1] : WHITE[0]
      if (h > 0.04) {
        // Light comes from the upper left, and the foot of it runs out into the rest.
        const slope = (high(x + 0.13, y + 0.13) - high(x - 0.13, y - 0.13)) * 3.4
        c = slope > 0.16 ? WHITE[2] : slope > -0.12 ? mix(c, WHITE[2], Math.min(1, h * 1.4)) : slope > -0.5 ? mix(WHITE[0], c, 0.25) : mix(SHADE, WHITE[0], 0.35)
      }
      if (rim) c = WHITE[2]
      // The underside of what hangs over.
      if (over && spill > -lip - 0.12) c = SHADE
      this.paint[k] = pack(c, speck < 2 ? 0.96 : 1)
    }
  }

  // ---- What stands in it ------------------------------------------------------------
  feed(v: Valley, queue: Queue, t: number) {
    const { view } = this
    const g = view.g
    const folk = view.hands(v).snowfolk
    for (const o of [v.site, ...v.standing]) if (folk.white > 0.1 && (o !== v.site || v.stones > 60) && /pyramid|tree/.test(o.kind) && !(v.wild && o === v.site)) this.banked(o, footOf(v, o), folk.white, queue)
    if (folk.idle && !folk.fires.size) return
    for (const [i, fed] of folk.fires) {
      const [x, y] = [(i % W) * 16 + 8, Math.floor(i / W) * 16 + 13]
      const size = Math.round((32 - Math.min(11, Math.max(0, v.hour - fed) * 0.9)) * Math.min(1, cover(v) * 2))
      view.fire(x, y - 3, 66, 1, WARM)
      queue.push({ y: y + 1, draw: () => {
        // On planks it's kept in a pot.
        if (v.sea) g.drawImage(pic('T5,28'), x - 9, y - 12, 18, 18)
        else {
          g.fillStyle = 'rgb(60,36,34)'; g.fillRect(x - 10, y - 4, 20, 5)
          g.fillStyle = 'rgb(150,96,60)'; g.fillRect(x - 9, y - 4, 16, 2)
          g.fillStyle = 'rgb(112,70,46)'; g.fillRect(x - 6, y - 7, 14, 2)
        }
        for (const [a, z, s] of [[-6, 0.7, 1], [5, 0.75, 2], [0, 1, 0]] as const) { const h = Math.round(size * z * (0.92 + 0.08 * Math.sin(t * 2 + i + s))); g.drawImage(pic(`A${Math.floor(t * 3 + s + i) % 2},18`), Math.round(x + a - (size * z) / 2), y - (v.sea ? 8 : 3) - h, Math.round(size * z), h) }
      } })
      if (hash('sm', i, Math.floor(t * 1.3)) % 3 === 0 && Math.floor(t * 1.3) !== this.smoked.get(i)) { this.smoked.set(i, Math.floor(t * 1.3)); view.smoke(x, y - size) }
    }
    if (folk.fir) this.tree(folk.fir, queue, t)
    for (const [i, h] of folk.piles) this.heap((i % W) * 16 + 8, Math.floor(i / W) * 16 + 14, 58, (a) => 26 * h ** 0.6 * Math.max(0, 1 - (Math.abs(a / 29 + (noise('lean', i) - 0.5) * 0.3)) ** 1.7) * (0.82 + smooth('knob', i + a / 13, i, 0.8) * 0.36), queue)
    for (const m of folk.men) if (m.castle) this.castle(m, queue); else this.snowman(m, queue)
    for (const k of folk.kids) this.kid(k, queue, t)
    for (const b of folk.balls) {
      const [x, y] = [b.x + (b.tx - b.x) * b.t, b.y + (b.ty - b.y) * b.t]
      queue.push({ y: y * 16 + 14, draw: () => { const [p, q] = [Math.round(x * 16 + 7), Math.round(y * 16 + 5 - Math.sin(b.t * Math.PI) * 11)]; g.fillStyle = rgb(SHADE); g.fillRect(p, q, 3, 3); g.fillStyle = 'rgb(255,255,255)'; g.fillRect(p, q, 2, 2) } })
      if (b.t > 0.93) for (let k = 0; k < 5; k++) queue.push({ y: 940, draw: () => { g.fillStyle = 'rgb(255,255,255)'; g.fillRect(Math.round(b.tx * 16 + 8 + (noise('b', b.x, k) - 0.5) * 14), Math.round(b.ty * 16 + 5 + (noise('c', b.y, k) - 0.5) * 10), 2, 2) } })
    }
  }
  /** Snow heaped up against the foot of a pyramid or a great tree. */
  private banked(o: Valley['site'], foot: number, level: number, queue: Queue) {
    const [w] = SIZE[o.kind]
    const wide = w * 16
    const y = o.y * 16 + foot + 3
    // In the sea it lies on the ice, and the walkways beside it are kept clear.
    const open = (a: number) => foot !== LINE || this.kinds[at(Math.max(0, Math.min(W - 1, Math.floor(o.x + w / 2 + a / 16))), Math.floor((y - 4) / 16))] === ICE
    // Deepest at the corners, and trodden down in front of the door.
    this.heap((o.x + w / 2) * 16, y, wide + 28, (a) => (open(a) ? level : 0) * Math.min(1, (wide / 2 + 14 - Math.abs(a)) / 12) * (5 + 17 * Math.min(1, Math.abs(a / wide) * 2) ** 1.5) * (0.65 + smooth('bank', o.x + a / 16, o.y, 1.1) * 0.7), queue)
  }
  /** Snow piled up in one place. Its foot is the same snow as all around it, so it grows out of the ground instead of standing on it. */
  private heap(x: number, y: number, wide: number, high: (a: number) => number, queue: Queue) {
    const g = this.view.g
    queue.push({ y, draw: () => {
      const tall = (a: number) => Math.round(Math.max(0, high(a)) / 2) * 2
      for (let a = -Math.floor(wide / 4) * 2; a < wide / 2; a += 2) {
        const t = tall(a + 1)
        if (t < 2) continue
        // Lit from the left, and shaded where it falls away to the right.
        const slope = tall(a + 5) - tall(a - 3)
        const [crest, side] = slope > 1 ? [WHITE[2], WHITE[2]] : slope > -2 ? [WHITE[2], WHITE[1]] : [WHITE[1], mix(SHADE, WHITE[0], 0.4)]
        for (let b = 0; b < t; b += 2) {
          const q = b / t
          const n = noise('heap', (x + a) >> 1, b >> 1)
          if (q < 0.3 && n < 0.55 - q * 1.6) continue
          g.fillStyle = rgb(b >= t - 2 ? crest : q > 0.45 + (n - 0.5) * 0.2 ? side : mix(side, WHITE[0], 0.6))
          g.fillRect(Math.round(x + a), y - b - 2, 2, 2)
        }
      }
    } })
  }
  private smoked = new Map<number, number>()
  private tree(o: { i: number; hung: number }, queue: Queue, t: number) {
    const g = this.view.g
    const [x, y] = [(o.i % W) * 16 + 8, Math.floor(o.i / W) * 16 + 14]
    for (let k = 0; k < o.hung; k++) this.view.lamp(x + HUNG[k][0], y + HUNG[k][1], 26, 0.7)
    queue.push({ y: y + 1, draw: () => {
      g.fillStyle = 'rgba(12,8,26,.32)'; g.fillRect(x - 14, y - 2, 28, 4)
      g.drawImage(pic('T4,20'), x - 24, y - 48, 48, 48)
      g.globalAlpha = 0.5; g.drawImage(pic('T2,20'), x - 24, y - 48, 48, 48); g.globalAlpha = 1
      for (let k = 0; k < o.hung; k++) {
        const [a, b] = HUNG[k]
        const sway = Math.round(Math.sin(t * 0.8 + k) * 0.5)
        g.fillStyle = INK; g.fillRect(x + a - 1 + sway, y + b - 1, 5, 6)
        g.fillStyle = rgb(LAMPS[k % 5]); g.fillRect(x + a + sway, y + b, 3, 4)
        g.fillStyle = 'rgb(255,255,255)'; g.fillRect(x + a + sway, y + b, 1, 1)
      }
      if (o.hung >= LANTERNS) { g.fillStyle = 'rgb(255,236,130)'; g.fillRect(x - 1, y - 54, 3, 9); g.fillRect(x - 4, y - 51, 9, 3); g.fillStyle = 'rgb(255,255,255)'; g.fillRect(x - 1, y - 51, 3, 3) }
    } })
  }
  /** Three towers and a wall, with a flag once it's finished. The wind takes them down again. */
  private castle(m: Snowman, queue: Queue) {
    const g = this.view.g
    const [x, y] = [m.x * 16 + 8, m.y * 16 + 14]
    const size = m.grown * (1 - m.gone)
    const put = (c: string, a: number, b: number, w: number, h: number) => { g.fillStyle = c; g.fillRect(x + a, y - b, w, h) }
    const tower = (a: number, high: number) => { const h = Math.round(high * size); if (h < 1) return; put('rgb(229,190,120)', a, h, 6, h); put('rgb(178,134,80)', a + 4, h, 2, h); if (size > 0.7) for (const k of [0, 4]) put('rgb(240,208,140)', a + k, h + 2, 2, 2) }
    queue.push({ y: y + 0.5, draw: () => {
      put('rgba(12,8,26,.25)', -11, 1, 22, 3)
      put('rgb(202,158,92)', -10, Math.round(2 + 5 * size), 20, Math.round(2 + 5 * size))
      tower(-10, 10); tower(4, 11); tower(-3, 15)
      if (size > 0.7) put('rgb(110,74,56)', -1, 4, 3, 4)
      if (m.grown >= 1 && m.gone < 0.25) { put(INK, 0, 23, 1, 6); put(rgb(COATS[m.id % 6]), 1, 23, 4, 3) }
    } })
  }
  private snowman(m: Snowman, queue: Queue) {
    const g = this.view.g
    const [x, y] = [m.x * 16 + 8, m.y * 16 + 14]
    queue.push({ y: y + 0.5, draw: () => {
      // It's rolled from the bottom up, and slumps the same way.
      const sag = m.gone
      const ball = (b: number, r: number) => { for (let q = -r; q <= r; q++) { const w = Math.round(Math.sqrt(r * r + r * 0.8 - q * q) * (1 + sag * 0.5)); g.fillStyle = 'rgb(112,122,176)'; g.fillRect(x - w - 1, b + q, w * 2 + 3, 1); g.fillStyle = rgb(q > r * 0.4 ? WHITE[0] : WHITE[2]); g.fillRect(x - w, b + q, w * 2 + 1, 1); g.fillStyle = rgb(SHADE); g.fillRect(x + w - 1, b + q, 2, 1) } }
      g.fillStyle = 'rgba(12,8,26,.3)'; g.fillRect(x - 8, y - 1, 17, 3)
      if (sag > 0.75) { g.fillStyle = rgb(WHITE[1]); const w = Math.round(9 * (1 - sag) * 4); g.fillRect(x - w, y - 2, w * 2, 3); return }
      const low = Math.max(2, Math.round(Math.min(1, m.grown / 0.5) * 6))
      ball(y - low, low)
      if (m.grown < 0.55) return
      const top = Math.max(2, Math.round(Math.min(1, (m.grown - 0.5) / 0.4) * 4))
      const head = Math.round(y - low * 2 - top + 1 + sag * 7)
      ball(head, top)
      if (m.grown < 1) return
      const coat = rgb(COATS[m.id % 6])
      const put = (c: string, a: number, b: number, w: number, h: number) => { g.fillStyle = c; g.fillRect(x + a, head + b, w, h) }
      for (let k = 0; k < 5; k++) { put('rgb(96,60,44)', -7 - k, 1 - k, 1, 1); put('rgb(96,60,44)', 7 + k, 1 - k, 1, 1) }
      put(coat, -4, 3, 9, 2); put(coat, 2, 5, 2, 5)
      put(INK, -2, -2, 1, 2); put(INK, 2, -2, 1, 2); put('rgb(240,140,50)', 0, 0, 4, 1)
      if (this.view.valley?.wild) { put('rgb(98,104,140)', -4, -8, 9, 4); put('rgb(150,160,200)', -5, -5, 11, 2) } else if (m.id % 2) { put(INK, -5, -6, 11, 2); put(INK, -3, -11, 7, 5) } else { put(coat, -4, -6, 9, 2); put(coat, -3, -8, 7, 2); put('rgb(255,255,255)', -1, -10, 3, 2) }
    } })
  }
  private kid(k: Kid, queue: Queue, t: number) {
    const g = this.view.g
    const [x, y] = [Math.round(k.x * 16 + 8), Math.round(k.y * 16 + 13)]
    const coat = COATS[k.coat]
    const walks = k.path.length > 0 || k.doing === 'roll'
    const beat = Math.floor(t * 5 + k.who) % 2
    queue.push({ y: y + 0.8, draw: () => {
      const put = (c: string, a: number, b: number, w: number, h: number) => { g.fillStyle = c; g.fillRect(x + a, y + b, w, h) }
      const up = walks && beat ? -1 : 0
      put('rgba(12,8,26,.3)', -4, 0, 8, 2)
      put(INK, -2, -2 - (walks && beat ? 1 : 0), 2, 2); put(INK, 1, -2 - (walks && !beat ? 1 : 0), 2, 2)
      put(rgb(coat), -3, -7 + up, 6, 5); put(rgb(mix(coat, [30, 20, 50], 0.35)), -3, -4 + up, 6, 2)
      put('rgb(244,208,150)', -3, -11 + up, 6, 4)
      if (chilly(this.view)) { put(rgb(mix(coat, [255, 255, 255], 0.25)), -3, -13 + up, 6, 2); put('rgb(255,255,255)', -1, -15 + up, 2, 2) } else put('rgb(98,58,44)', -3, -12 + up, 6, 2)
      put(INK, -1, -9 + up, 1, 1); put(INK, 2, -9 + up, 1, 1)
      const throws = k.working && k.wait > 0.6
      put(rgb(coat), 3, throws ? -11 : -7 + up, 1, 4); put(rgb(coat), -4, -7 + up, 1, 3)
    } })
  }
  /** What somebody has in their hands for it. */
  person(w: Hand, x: number, y: number, queue: Queue, t: number) {
    const c = w.chore
    if (!c || w.hidden) return
    const g = this.view.g
    const [X, Y] = [Math.round(x), Math.round(y)]
    const put = (col: string, a: number, b: number, p: number, q: number) => { g.fillStyle = col; g.fillRect(X + a, Y + b, p, q) }
    const pole = (...to: [number, number, number, number]) => stick(g, X, Y, ...to)
    queue.push({ y: y + 16.4, draw: () => {
      if (c.what === 'shovel' || c.what === 'dump') {
        const up = c.what === 'dump' ? !c.there || c.left > 0.4 : c.there && Math.floor(t * 1.6 + w.who) % 2 === 1
        if (up) { pole(11, 11, 1, 4); put('rgb(74,78,104)', -4, 1, 7, 4); put('rgb(255,255,255)', -4, -2, 7, 3); put(rgb(WHITE[1]), -3, -3, 4, 1) } else { pole(11, 7, 3, 14); put('rgb(74,78,104)', -3, 13, 6, 4) }
      } else if (c.what === 'light' && !c.there && !this.view.hands(this.view.valley!).woodfolk.empty(w)) g.drawImage(pic('T8,28'), X + 2, Y - 8, 12, 12)
      else if (c.what === 'fir' && !c.there) { g.save(); g.translate(X + 8, Y - 2); g.rotate(-Math.PI / 2); g.drawImage(pic('T4,20'), -14, -14, 28, 28); g.restore() } else if (c.what === 'hang') { put(INK, 12, c.there ? -4 : 6, 5, 6); put(rgb(LAMPS[w.who % 5]), 13, c.there ? -3 : 7, 3, 4) } else if (c.what === 'skate') { put('rgb(255,255,255)', 3, 16, 5, 1); put('rgb(255,255,255)', 9, 16, 5, 1) } else if (c.what === 'fish') {
        if (w.working) rod(g, X, Y); else pole(11, 12, 15, 0)
      }
    } })
  }
}
