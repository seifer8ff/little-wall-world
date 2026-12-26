import { noise } from '../core/rng'
import type { Cell } from '../wonders/land'
import { canvas, type Pic } from '../view/art'
import { edge, rim, type Bubble, type Lobe } from './bubble'
import { WALL } from './glaziers'
import { GH, GW, mix, pack, smooth, type RGB } from './land-view'

/** Height of the stone wall, in tiles. */
const TALL = 0.58
/** What can be seen of a bubble, for every block of the picture: which part is in front there, and which pane of it. */
interface Skin {
  w: number
  h: number
  /** The part in front, or -1. */
  lobe: Int8Array
  /** How far up it is, from 0 at the wall to 1 at the top, and how far around. */
  up: Float32Array
  round: Float32Array
  /** Blocks from the edge of its outline. */
  lip: Uint8Array
  /** The wall in front and behind: how high up in it this is, or -1. */
  wall: Float32Array
  far: Float32Array
  /** Which pane, whether it's a rib, and when it was put in. */
  pane: Int32Array
  rib: Uint8Array
  when: Float32Array
}
const light = (c: RGB, a: number) => ((pack(c) & 0xffffff) | (Math.round(Math.min(1, a) * 255) << 24)) >>> 0
const BRICK = { joint: [112, 112, 126], top: [236, 236, 238], foot: [104, 104, 120], face: [176, 176, 188] }

/** `scale` is blocks to a tile. The picture begins at `ox`, `oy`, in tiles. */
function skinOf(b: Bubble, lobes: Lobe[], scale = 8, ox = 0, oy = 0, w = GW, h = GH): Skin {
  const n = w * h
  const s: Skin = { w, h, lobe: new Int8Array(n).fill(-1), up: new Float32Array(n), round: new Float32Array(n), lip: new Uint8Array(n).fill(9), wall: new Float32Array(n).fill(-1), far: new Float32Array(n).fill(-1), pane: new Int32Array(n), rib: new Uint8Array(n), when: new Float32Array(n) }
  const y0 = Math.min(...lobes.map((l) => l.y - l.ry * 1.25))
  const y1 = Math.max(...lobes.map((l) => l.y + l.ry * 1.25))
  const high = Math.max(2, Math.round(TALL * scale))
  for (let a = 0; a < w; a++) {
    const x = (a + 0.5) / scale + ox
    const here = lobes.map((l, k) => [l, k] as const).filter(([l]) => Math.abs(l.x - x) < l.rx * 1.25)
    if (!here.length) continue
    let last = -1
    let was = false
    // From the front backward: whatever is reached first hides what's behind it.
    for (let y = y1; y >= y0; y -= 0.24 / scale) {
      let [best, part, z] = [9, 0, 0]
      for (const [l, k] of here) { const e = edge(b, l, x, y); if (e >= 1) continue; const u = l.h * Math.sqrt(1 - e * e); if (u > z) { z = u; best = e; part = k } }
      const inside = best < 1
      const row = Math.floor((y - z - oy) * scale)
      if (inside !== was) {
        const base = Math.floor((y - oy) * scale)
        for (let k = 0; k < high; k++) { const c = (base - k) * w + a; if (base - k < 0 || base - k >= h) continue; if (inside) { if (s.wall[c] < 0) s.wall[c] = k / high } else if (s.far[c] < 0) s.far[c] = k / high }
        last = row
      }
      was = inside
      if (!inside) continue
      const l = lobes[part]
      const turn = (Math.atan2((y - l.y) / l.ry, (x - l.x) / l.rx) + Math.PI) / (Math.PI * 2)
      for (let c = Math.min(row, last < 0 ? row : last); c <= Math.max(row, last < 0 ? row : last); c++) { const i = c * w + a; if (c < 0 || c >= h || s.lobe[i] >= 0) continue; s.lobe[i] = part; s.up[i] = Math.acos(best) / (Math.PI / 2); s.round[i] = turn }
      last = row
    }
  }
  for (let y = 0; y < h; y++) for (let a = 0; a < w; a++) {
    const c = y * w + a
    if (s.lobe[c] < 0) continue
    for (let r = 1; r < 7 && s.lip[c] === 9; r++) for (const [p, q] of [[r, 0], [-r, 0], [0, -r], [r, -r], [-r, -r]]) { const [u, v] = [a + p, y + q]; if (u < 0 || v < 0 || u >= w || s.lobe[v * w + u] < 0) { s.lip[c] = r; break } }
    glaze(b, lobes, s, c, scale)
  }
  return s
}
/** Which pane this is, whether it's a rib between two, and when it was laid. They go up in a slow spiral. */
function glaze(b: Bubble, lobes: Lobe[], s: Skin, k: number, scale: number) {
  // A small bubble has fewer panes, of the same size.
  const share = Math.pow(lobes[s.lobe[k]].rx / b.lobes[0].rx, 0.75)
  const rows = Math.max(3, Math.round(b.rows * share))
  const cols = Math.max(8, Math.round((b.cols * share) / 2) * 2)
  const t = s.up[k] * rows
  const a = s.round[k] * cols
  const squeeze = Math.max(0.25, Math.cos((s.up[k] * Math.PI) / 2))
  const near = (q: number, w = 1) => Math.abs(q - Math.round(q)) * w
  let [id, rib] = [9000, Math.abs(t - rows + 0.9) * 1.2]
  if (t <= rows - 0.9) {
    if (b.pattern === 'tri') { const [p, q] = [a + t * 0.5, a - t * 0.5]; rib = Math.min(near(t), near(p, squeeze), near(q, squeeze)); id = Math.floor(t) * 997 + Math.floor(p) * 31 + Math.floor(q) }
    else if (b.pattern === 'ribs') { rib = Math.min(near(a, squeeze * 1.3), near(t * 0.5, 2)); id = Math.floor(t * 0.5) * 997 + Math.floor(a) }
    else if (b.pattern === 'swirl') { const q = a + t * 0.9; const p = t * 0.55 - s.round[k]; rib = Math.min(near(q, squeeze * 1.2), near(p, 1.8)); id = Math.floor(p) * 997 + Math.floor(q) }
    else {
      let [n1, n2] = [99, 99]
      for (let r = Math.floor(t) - 1; r <= Math.floor(t) + 2; r++) for (let q = Math.floor(a) - 1; q <= Math.floor(a) + 2; q++) { const d = Math.hypot((a - q - (r & 1 ? 0.5 : 0)) * squeeze * 1.12, (t - r) * 0.98); if (d < n1) { n2 = n1; n1 = d; id = r * 997 + ((q % cols) + cols) % cols } else if (d < n2) n2 = d }
      rib = (n2 - n1) * 0.55
    }
  }
  s.pane[k] = id
  s.rib[k] = rib < 0.05 + 0.16 / scale || (k % s.w > 0 && s.lobe[k - 1] >= 0 && s.lobe[k - 1] !== s.lobe[k]) ? 1 : 0
  s.when[k] = Math.min(0.999, Math.max(0, (s.up[k] * (rows - 0.3) + ((s.round[k] + 0.75) % 1) * 1.5 + (noise('pw', id) - 0.5) * 0.5) / (rows + 1.2)))
}
/** The jagged edge of a gap: over 0 is out of the glass. */
export type Gap = (x: number, y: number) => number
export const shattered = (cx: number, cy: number, r: number, points: number): Gap => (x, y) => { const u = (Math.atan2(y - cy, x - cx) / Math.PI + 1) * points; return r * (0.75 + Math.abs((u % 1) - 0.5) * 1.1 + (noise('jag', Math.floor(u)) - 0.5) * 0.45) - Math.hypot(x - cx, y - cy) }

interface Look { /** How much of the wall stands, and how much of the glass is in. */ wall: number; glass: number; gap?: Gap | null; /** Only this part of it. */ only?: number; /** Gaps in the wall. */ ruined?: boolean }

/** A bubble, or one new part of it, painted on two layers: what's behind everyone inside, and what's in front. */
export class Shell {
  readonly back: Pic
  readonly front: Pic
  private bg: CanvasRenderingContext2D
  private fg: CanvasRenderingContext2D
  private skin: Skin | null = null
  private parts = ''
  private key = ''
  private lobes: Lobe[] = []
  constructor() {
    [this.back, this.bg] = canvas(GW, GH);
    [this.front, this.fg] = canvas(GW, GH)
  }
  /** Paints it again only if it looks different. `id` stands for everything in the look. */
  paint(b: Bubble, lobes: Lobe[], look: Look, id: string) {
    const parts = lobes.map((l) => `${l.x},${l.y},${l.rx}`).join(';')
    if (parts !== this.parts) { this.parts = parts; this.lobes = lobes; this.skin = skinOf(b, lobes); this.key = '' }
    if (id === this.key) return
    this.key = id
    shine(b, lobes, this.skin!, look, this.bg, this.fg)
  }
  /** Is any of it here, at this place on the picture in tiles? */
  over(x: number, y: number) { const k = this.block(x, y); return k >= 0 && this.skin!.lobe[k] >= 0 }
  /** The part of it that's here, how high up, and how far around, from 0 to 1. */
  spot(k: number) { const s = this.skin!; return s.lobe[k] < 0 || s.wall[k] >= 0 ? null : { part: s.lobe[k], up: s.up[k], round: s.round[k] } }
  private block(x: number, y: number) { const [a, b] = [Math.floor(x * 8), Math.floor(y * 8)]; return this.skin && a >= 0 && b >= 0 && a < GW && b < GH ? b * GW + a : -1 }
  /** How far down the picture its foot is, in tiles. */
  get foot() { return Math.max(...this.lobes.map((l) => l.y + l.ry)) }
  get head() { return Math.min(...this.lobes.map((l) => l.y - l.ry)) }
  /** Where the panes being put in now are, in pixels on the map. */
  next(built: number, only = -1): Cell[] {
    const s = this.skin
    const out: Cell[] = []
    if (!s) return out
    for (let t = 0; t < 900 && out.length < 6; t++) {
      const k = Math.floor(noise('next', t, Math.floor(built * 60)) * s.w * s.h)
      if (s.lobe[k] < 0 || s.wall[k] >= 0 || (only >= 0 && s.lobe[k] !== only) || Math.abs(s.when[k] - built) > 0.05) continue
      const p: Cell = [(k % s.w) * 2, Math.floor(k / s.w) * 2]
      if (out.every((o) => Math.abs(o[0] - p[0]) > 26)) out.push(p)
    }
    return out
  }
  /** Everywhere the glass covers, solid, to cut holes in the weather with. */
  mask(): Pic {
    const [p, g] = canvas(GW, GH)
    const im = g.createImageData(GW, GH)
    const d = new Uint32Array(im.data.buffer)
    for (let k = 0; k < d.length; k++) if (this.skin!.lobe[k] >= 0 || this.skin!.wall[k] >= 0) d[k] = 0xffffffff
    g.putImageData(im, 0, 0)
    return p
  }
}
function shine(b: Bubble, lobes: Lobe[], s: Skin, look: Look, bg: CanvasRenderingContext2D, fg: CanvasRenderingContext2D, scale = 8, ox = 0, oy = 0) {
  const [bi, fi] = [bg.createImageData(s.w, s.h), fg.createImageData(s.w, s.h)]
  const [back, front] = [new Uint32Array(bi.data.buffer), new Uint32Array(fi.data.buffer)]
  const door = lobes[0].x
  const others = look.only === undefined ? [] : lobes.filter((_, k) => k !== look.only)
  /** Does this bit of wall belong to the new part, and not to what was there before? */
  const own = (x: number, y: number) => { for (let q = 0; q < TALL + 0.1; q += 0.06) if (Math.abs(edge(b, lobes[look.only!], x, y + q) - 1) < 0.06 && rim(b, x, y + q, others) > 0.97) return true; return false }
  /** The wall goes up from the back around both sides to the door. */
  const laid = (x: number, y: number) => look.wall >= 1 || Math.abs(Math.atan2(x - lobes[look.only ?? 0].x, -(y - lobes[look.only ?? 0].y))) / Math.PI < look.wall
  const holed = (x: number) => look.ruined && noise('gaps', Math.floor(x * 0.8)) < 0.2
  for (let k = 0; k < s.w * s.h; k++) {
    const [wall, far, lobe] = [s.wall[k], s.far[k], s.lobe[k]]
    if (wall < 0 && far < 0 && lobe < 0) continue
    const a = k % s.w
    const [x, y] = [(a + 0.5) / scale + ox, (Math.floor(k / s.w) + 0.5) / scale + oy]
    const brick = (q: number) => (a % 7 === 0 ? BRICK.joint : q > 0.8 ? BRICK.top : q < 0.2 ? BRICK.foot : BRICK.face)
    const mine = look.only === undefined || ((wall >= 0 || far >= 0) && own(x, y))
    if (far >= 0 && mine && laid(x, y) && !holed(x)) back[k] = light(mix(brick(far), [70, 70, 90], 0.35), 1)
    if (wall >= 0 && mine && laid(x, y)) {
      if (holed(x) && Math.abs(x - door) > 1) continue
      const off = look.only === undefined ? Math.abs(x - door) : 9
      front[k] = light(off < 0.72 ? (off < 0.5 && wall < 0.85 ? [96, 70, 66] : [120, 136, 190]) : brick(wall), 1)
      continue
    }
    if (lobe < 0 || (look.only !== undefined && lobe !== look.only) || (look.glass < 1 && s.when[k] >= look.glass)) continue
    if (look.gap) { const e = look.gap(x, y); if (e > 0) continue; if (e > -0.2) { front[k] = light([255, 255, 255], 1); continue } }
    const lip = s.lip[k]
    const edgy = Math.max(0, 1 - lip / 7) ** 2
    const l = lobes[lobe]
    if (lip < 2) front[k] = light([246, 250, 255], 0.92)
    else if (s.rib[k]) front[k] = light([240, 247, 255], 0.25 + edgy * 0.5)
    else {
      // Faintly the colors of a soap bubble, and a glint where the light catches it.
      const [gx, gy] = [(x - l.x) / l.rx + 0.46, (y - l.y) / l.h + 0.62]
      if (look.glass > 0.8 && (gx * 0.8 + gy * 0.6) ** 2 / 0.0022 + (gx * 0.6 - gy * 0.8) ** 2 / 0.024 < 1) { front[k] = light([255, 255, 255], 0.6); continue }
      const hue = (s.up[k] * 1.4 + s.round[k] * 1.8 + smooth('soap', x, y, 4) * 0.8) % 1
      front[k] = light(hue < 0.5 ? mix([246, 190, 226], [170, 226, 240], hue * 2) : mix([170, 226, 240], [246, 200, 226], (hue - 0.5) * 2), 0.04 + noise('pt', s.pane[k]) * 0.07 + edgy * 0.62)
    }
  }
  bg.putImageData(bi, 0, 0)
  fg.putImageData(fi, 0, 0)
}

/** A small picture of the bubble as it really is, for the side panel: faint where it's still to be built. */
export function portrait(b: Bubble, lobes: Lobe[], built: number): Pic {
  const left = Math.min(...lobes.map((l) => l.x - l.rx)) - 0.6
  const right = Math.max(...lobes.map((l) => l.x + l.rx)) + 0.6
  const top = Math.min(...lobes.map((l) => l.y - Math.max(l.h, l.ry))) - 0.3
  const low = Math.max(...lobes.map((l) => l.y + l.ry)) + 0.4
  const [w, h] = [72, 62]
  const scale = Math.min(w / (right - left), h / (low - top))
  const [ox, oy] = [(left + right) / 2 - w / scale / 2, (top + low) / 2 - h / scale / 2]
  const s = skinOf(b, lobes, scale, ox, oy, w, h)
  const [p, g] = canvas(w, h)
  const [c1, g1] = canvas(w, h)
  const [c2, g2] = canvas(w, h)
  for (const [alpha, look] of [[built ? 0.3 : 0.2, { wall: 1, glass: 1 }], [1, { wall: built / WALL, glass: (built - WALL) / (1 - WALL) }]] as const) {
    if (alpha === 1 && !built) break
    shine(b, lobes, s, look, g1, g2, scale, ox, oy)
    // On black, clear glass would hardly show.
    g.globalAlpha = alpha
    if (alpha === 1) { g.globalCompositeOperation = 'source-over' }
    for (const c of [c1, c2, c2]) g.drawImage(c, 0, 0)
  }
  return p
}
