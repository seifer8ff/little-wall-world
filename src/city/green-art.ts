import { hash, noise } from '../core/rng'
import { building } from '../wonders/view'
import { canvas, pic, type Pic } from '../view/art'
import { mix, type RGB } from './land-view'

/**
 * Pictures for the green age that the pack hasn't got: vines and the ground
 * they tear open, trees with eyes, people with bark on them. The trees are the
 * pack's own, grown big and in other colors. Everything is painted once and kept.
 */
export type Skin = 'live' | 'frost' | 'dead'
type P2 = [number, number]
/** A picture, and where its foot is on it. */
export interface Stamp { pic: Pic; x: number; y: number }

const BARK: RGB[] = [[52, 32, 34], [98, 60, 46], [152, 98, 62]]
const LEAF: RGB[] = [[40, 60, 38], [78, 110, 52], [132, 172, 66], [190, 224, 96]]
const PINK: RGB = [236, 78, 150]
const AMBER: RGB = [255, 196, 70]
const INK: RGB = [20, 12, 18]
/** What the tree makes of the ground, and of whatever grows on it. */
interface Look {
  /** Under its own trees, and around them. */
  stain: RGB[]
  /** Two kinds of ground, dark and light, and the tips of the grass. */
  ground: RGB[]
  /** Where it ends, from the outside in. */
  edge: RGB[]
  /** Its thorns, and those that flower in spring. */
  thorn: RGB[][]
  bloom: RGB[][]
  tones: Record<string, RGB[]>
  /** The leaves of the great tree, and what's among them in spring. */
  crown: RGB[]
  spring: RGB[]
}
export type Grove = 'lush' | 'dark'
const GROVES: Record<Grove, Look> = {
  // Everything grows, far too much.
  lush: {
    stain: [[30, 62, 40], [96, 150, 60]],
    ground: [[24, 66, 44], [34, 84, 50], [22, 78, 62], [32, 96, 72], [118, 184, 74]],
    edge: [[150, 206, 84], [70, 136, 58]],
    thorn: [[[20, 62, 48], [38, 116, 66], [104, 178, 78]], [[16, 52, 56], [28, 96, 86], [72, 160, 112]], [[52, 84, 32], [112, 164, 48], [190, 224, 84]]],
    bloom: [[[142, 54, 96], [236, 122, 164], [255, 206, 222]], [[16, 52, 56], [28, 96, 86], [72, 160, 112]], [[160, 104, 46], [244, 190, 76], [255, 236, 150]]],
    tones: { fruit: [[24, 64, 40], [52, 124, 54], [128, 190, 72]], pine: [[16, 54, 54], [26, 98, 82], [78, 164, 108]], round: [[46, 80, 30], [106, 160, 46], [192, 226, 86]], bare: [[52, 34, 44], [98, 62, 60], [150, 98, 78]] },
    crown: [[22, 66, 48], [48, 128, 62], [132, 196, 78]],
    spring: [[126, 46, 86], [228, 108, 152], [255, 204, 220]],
  },
  // Now and then it's a dark one.
  dark: {
    stain: [[54, 46, 66], [104, 40, 62]],
    ground: [[36, 44, 42], [48, 62, 46], [54, 46, 66], [62, 44, 66], [84, 96, 70]],
    edge: [[104, 40, 62], [66, 32, 52]],
    thorn: [[[34, 26, 54], [72, 52, 98], [116, 84, 140]], [[24, 38, 46], [44, 74, 66], [84, 118, 74]], [[52, 26, 44], [104, 40, 66], [160, 66, 90]]],
    bloom: [[[34, 26, 54], [72, 52, 98], [116, 84, 140]], [[24, 38, 46], [44, 74, 66], [84, 118, 74]], [[104, 30, 70], [196, 62, 122], [250, 140, 180]]],
    tones: { fruit: [[34, 50, 44], [74, 104, 52], [132, 160, 68]], pine: [[24, 38, 50], [48, 82, 70], [92, 134, 84]], round: [[44, 32, 66], [90, 60, 114], [142, 96, 156]], bare: [[52, 34, 44], [98, 62, 60], [150, 98, 78]] },
    crown: [[42, 58, 62], [78, 116, 58], [136, 176, 74]],
    spring: [[104, 30, 70], [196, 62, 122], [250, 140, 180]],
  },
}
let worn: Grove = 'lush'
/** Everything after this is painted the way this valley's tree is. */
export const wear = (name: Grove) => { worn = name }
export const grove = () => GROVES[worn]
const SOIL: RGB[] = [[34, 22, 26], [74, 48, 40], [118, 80, 56], [160, 116, 78]]
const rgb = (c: RGB, a = 1) => `rgba(${c.map(Math.round).join()},${a})`
const even = (n: number) => Math.round(n / 2) * 2
const lum = (c: RGB) => c[0] * 0.35 + c[1] * 0.45 + c[2] * 0.2

/** What is being painted on just now. */
let g: CanvasRenderingContext2D
const dot = (x: number, y: number, c: RGB | string, w = 2, h = w) => { g.fillStyle = typeof c === 'string' ? c : rgb(c); g.fillRect(Math.round(x), Math.round(y), w, h) }
const stamps = new Map<string, Stamp>()
/** Paints something once, around its foot: `w` wide, `up` above it and `down` below. */
function stamp(name: string, w: number, up: number, down: number, paint: () => void): Stamp {
  const key = `${worn}|${name}`
  let s = stamps.get(key)
  if (s) return s
  const was = g
  const [p, c] = canvas(w, up + down)
  g = c
  g.translate(w / 2, up)
  paint()
  g = was
  s = { pic: p, x: w / 2, y: up }
  if (stamps.size > 900) stamps.clear()
  stamps.set(key, s)
  return s
}
export const put = (to: CanvasRenderingContext2D, s: Stamp, x: number, y: number) => to.drawImage(s.pic, Math.round(x - s.x), Math.round(y - s.y))
/** The same, coming up out of the ground: `up` goes from 0 to 1. */
export function rising(to: CanvasRenderingContext2D, s: Stamp, x: number, y: number, up: number) {
  if (up >= 1) { put(to, s, x, y); return }
  const tall = Math.round(s.y * Math.max(0.05, up))
  to.drawImage(s.pic, 0, 0, s.pic.width, s.y, Math.round(x - s.x), Math.round(y - tall), s.pic.width, tall)
  to.drawImage(s.pic, 0, s.y, s.pic.width, s.pic.height - s.y, Math.round(x - s.x), Math.round(y), s.pic.width, s.pic.height - s.y)
}

// ---- Recoloring ------------------------------------------------------------------
const made = new Map<string, Pic>()
/** A picture from the pack with every color put through something. */
export function turned(name: string, id: string, f: (c: RGB, x: number, y: number) => RGB | null): Pic {
  const key = `${name}~${id}`
  let p = made.get(key)
  if (p) return p
  const s = pic(name)
  let c: CanvasRenderingContext2D;
  [p, c] = canvas(s.width, s.height)
  c.drawImage(s, 0, 0)
  const im = c.getImageData(0, 0, s.width, s.height)
  const d = im.data
  for (let i = 0; i < d.length; i += 4) if (d[i + 3]) { const o = f([d[i], d[i + 1], d[i + 2]], (i >> 2) % s.width, Math.floor((i >> 2) / s.width)); if (!o) d[i + 3] = 0; else for (let n = 0; n < 3; n++) d[i + n] = o[n] }
  c.putImageData(im, 0, 0)
  if (made.size > 500) made.clear()
  made.set(key, p)
  return p
}
/** The same with a dark line around it. */
function inked(name: string, id: string, f: (c: RGB, x: number, y: number) => RGB | null, x: number, y: number, z: number) {
  const e = turned(name, `${id}ink`, (c, a, b) => (f(c, a, b) ? INK : null))
  const q = Math.max(1, z / 16)
  for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) g.drawImage(e, x + a * q, y + b * q, z, z)
  g.drawImage(turned(name, id, f), x, y, z, z)
}
const barky = (up: number) => (c: RGB, x: number, y: number) => ((15 - y) / 14 + noise('bk', x, y) * 0.16 - 0.08 < up ? BARK[lum(c) < 55 ? 0 : lum(c) < 125 ? 1 : 2] : c)

/** Dark, middle and light, for leaves: what's planted, what the seasons make of it, and what the tree does. */
const PAL: Record<string, RGB[]> = {
  T: [[30, 62, 44], [72, 118, 54], [136, 176, 76]], P: [[26, 54, 50], [54, 98, 62], [104, 150, 82]], u: [[36, 70, 42], [84, 132, 56], [150, 190, 82]], A: [[36, 70, 42], [88, 138, 58], [158, 196, 84]],
  p: [[132, 58, 96], [226, 122, 160], [252, 196, 212]], W: [[122, 128, 170], [222, 224, 240], [255, 252, 246]], V: [[78, 66, 132], [142, 128, 208], [204, 192, 246]], Y: [[150, 92, 44], [232, 176, 70], [252, 228, 130]], R: [[110, 40, 50], [206, 82, 64], [246, 150, 96]],
  fall0: [[132, 72, 40], [216, 138, 58], [246, 200, 100]], fall1: [[112, 44, 44], [196, 84, 58], [238, 146, 88]], fall2: [[96, 88, 44], [170, 158, 66], [222, 208, 110]],
  snow: [[108, 116, 158], [196, 204, 232], [246, 248, 255]],
  dust: [[88, 62, 46], [146, 108, 72], [196, 156, 104]], wilt: [[70, 60, 46], [122, 106, 70], [170, 150, 98]],
}
const colors = (pal: string) => (pal.startsWith('thorn') ? grove().thorn[Number(pal[5])] : pal.startsWith('bloom') ? grove().bloom[Number(pal[5])] : PAL[pal])
/** One of the pack's trees or bushes in some other colors, 18 pixels square, with a dark edge. */
export function leafy(tile: string, pal: string): Pic {
  const key = `leafy${worn}${tile}${pal}`
  let p = made.get(key)
  if (p) return p
  const f = (c: RGB): RGB => { if (c[0] > c[1] * 1.3) return lum(c) < 70 ? [70, 42, 40] : [122, 78, 54]; const l = lum(c); return colors(pal)[l < 85 ? 0 : l < 125 ? 1 : 2] }
  const was = g;
  [p, g] = canvas(18, 18)
  inked(tile, worn + pal, f, 1, 1, 16)
  g = was
  made.set(key, p)
  return p
}

// ---- The ground torn open -----------------------------------------------------------
const oval = (X: number, Y: number, rx: number, ry: number, c: RGB | string, rough = 0, id = 0) => { for (let b = -ry; b <= ry; b += 2) { const h = Math.sqrt(Math.max(0, 1 - (b / (ry + 1)) ** 2)) * rx, l = even(h + (noise('ol', id, b) - 0.5) * rough), q = even(h + (noise('or', id, b) - 0.5) * rough); dot(even(X - l), even(Y + b), c, l + q, 2) } }
/** Stained turf, cracks and a dark hole; then, once whatever came up is painted, the soil heaped in front of it. */
function torn(X: number, Y: number, r: number, side: 'back' | 'front', skin: Skin, reach = 1, low = false) {
  const id = Math.round(X * 7 + Y + r)
  const S = skin === 'frost' ? SOIL.map((c) => mix(c, [150, 150, 190], 0.25)) : SOIL
  if (side === 'back') {
    oval(X, Y + 1, r * 1.75, r * 0.95, skin === 'live' ? grove().stain[1] : S[1], r * 0.7, id)
    oval(X, Y + 1, r * 1.45, r * 0.75, skin === 'live' ? grove().stain[0] : S[1], r * 0.5, id + 1)
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2 + noise('ca', id, k) * 0.7
      let [x, y] = [X + Math.cos(a) * r, Y + Math.sin(a) * r * 0.5]
      const n = Math.round((r * (0.9 + noise('cl', id, k) * 1.3) * reach) / 2)
      for (let i = 0; i < n; i++) { const b = a + (noise('cz', id + k, i >> 1) - 0.5) * 2; x += Math.cos(b) * 2; y += Math.sin(b) * 1.3; const w = i < n * 0.5 ? 4 : 2; dot(even(x), even(y) + 2, S[2], w, 2); dot(even(x), even(y), S[0], w, 2) }
    }
    for (let k = 0; k <= 10; k++) { const a = Math.PI + (k / 10) * Math.PI, h = 3 + Math.round(noise('bh', id, k) * 2) * 2, [x, y] = [even(X + Math.cos(a) * r * 1.15) - 2, even(Y + Math.sin(a) * r * 0.6)]; dot(x, y - h, S[1], 6, h + 2); dot(x, y - h, S[2], 4, 2) }
    oval(X, Y, r, r * 0.5, [14, 9, 14], 2, id)
    return
  }
  for (let k = 0; k <= 12; k++) { const a = (k / 12) * Math.PI, h = low ? 2 : 4 + Math.round(noise('fh', id, k) * (r / 4)) * 2, [x, y] = [even(X + Math.cos(a) * r * 1.15) - 3, even(Y + Math.sin(a) * r * 0.55)]; dot(x, y - h + 2, S[1], 6, h + 2); dot(x, y - h + 2, S[noise('fc', id, k) < 0.5 ? 2 : 3], 4, 2) }
  for (let k = 0; k < 8; k++) { const a = noise('ka', id, k) * Math.PI * 2, q = r * (1.4 + noise('kr', id, k) * 0.9); dot(X + Math.cos(a) * q, Y + Math.sin(a) * q * 0.5, S[2 - (k % 2)], k % 3 ? 2 : 4, k % 3 ? 2 : 4) }
}

// ---- Vines ----------------------------------------------------------------------------
const flower = (x: number, y: number, z = 2, c: RGB = PINK) => { dot(x - z, y, c, z); dot(x + z, y, c, z); dot(x, y - z, c, z); dot(x, y + z, c, z); dot(x, y, [255, 232, 130], z) }
/** Points along a smooth line, evenly spaced. */
export function along(pts: P2[], gap = 1.5): P2[] {
  const out: P2[] = []
  for (let k = 0; k + 1 < pts.length; k++) {
    const p = [pts[Math.max(0, k - 1)], pts[k], pts[k + 1], pts[Math.min(pts.length - 1, k + 2)]]
    const n = Math.max(2, Math.ceil(Math.hypot(p[2][0] - p[1][0], p[2][1] - p[1][1]) / gap))
    for (let i = 0; i < n; i++) { const u = i / n; const f = (q: 0 | 1) => 0.5 * (2 * p[1][q] + (p[2][q] - p[0][q]) * u + (2 * p[0][q] - 5 * p[1][q] + 4 * p[2][q] - p[3][q]) * u * u + (3 * p[1][q] - p[0][q] - 3 * p[2][q] + p[3][q]) * u * u * u); out.push([f(0), f(1)]) }
  }
  return out
}
interface VineLook { bloom?: number; id?: number; /** How much of it is brown root, from the foot up, or from both ends. */ root?: number; both?: boolean; taper?: number }
function vine(pts: P2[], t: number, skin: Skin, { bloom = 1, id = 0, root = 0, both = false, taper = 0.55 }: VineLook = {}) {
  const [V1, V2, TH]: RGB[] = skin === 'live' ? [LEAF[1], LEAF[2], [214, 74, 84]] : skin === 'frost' ? [[98, 92, 118], [190, 196, 224], [84, 60, 84]] : [[88, 62, 48], [136, 100, 70], [70, 46, 40]]
  const [R1, R2]: RGB[] = skin === 'frost' ? [[74, 62, 78], [120, 108, 124]] : [[98, 62, 46], [150, 100, 64]]
  const all = along(pts)
  const w = (i: number) => Math.max(2, even(t * (1 - (i / all.length) * taper)))
  const woody = (i: number) => { const u = i / all.length, d = both ? Math.min(u, 1 - u) : u; return root > 0 && d < root * (0.7 + noise('wd', id, i >> 1) * 0.6) }
  const corner = (i: number): P2 => [even(all[i][0]) - w(i) / 2, even(all[i][1]) - w(i) / 2]
  all.forEach((_, i) => { const [x, y] = corner(i); dot(x - 1, y + 1, INK, w(i) + 2, w(i) + 1) })
  all.forEach((_, i) => { const [x, y] = corner(i); dot(x, y, woody(i) ? R1 : V1, w(i)) })
  all.forEach((_, i) => { const [x, y] = corner(i); if (w(i) > 2) dot(x, y, woody(i) ? R2 : V2, Math.max(2, w(i) >> 1), 2) })
  all.forEach(([x, y], i) => { if (i % 7 === 3 && !woody(i)) dot(even(x) + (i % 14 === 3 ? 1 : -1) * (w(i) / 2 + 1) - 1, even(y) - 2, TH, 2, 3) })
  if (skin === 'live') all.forEach(([x, y], i) => { if (i % 26 === 15 && noise('fl', id, i) < bloom) flower(x, y, 2, noise('fc', id, i) < 0.75 ? PINK : [250, 214, 90]) })
}
function sprout(pts: P2[], t: number, skin: Skin, id = 0, bloom = 1, r = Math.max(4, t - 1)) {
  const [X, Y] = pts[0]
  torn(X, Y, r, 'back', skin)
  vine([[X, Y + 2], ...pts.slice(1)], t, skin, { bloom, id, root: 0.34 })
  torn(X, Y, r, 'front', skin)
}
/** A thick vine that comes up, arches over, and goes back under. The foot is halfway between. `w` and `h` are how far it goes. */
export const arch = (w: number, h: number, t: number, skin: Skin, id: number) => stamp(`arch${even(w)},${even(h)},${t},${skin},${id}`, Math.abs(w) + 60, 70, Math.abs(h) + 40, () => {
  const [a, b]: P2[] = [[-w / 2, -h / 2], [w / 2, h / 2]]
  const up = 16 + t * 1.6 + noise('rh', id) * 12
  torn(...a, t - 1, 'back', skin); torn(...b, t - 1, 'back', skin)
  vine([[a[0], a[1] + 2], [a[0] * 0.65, a[1] - up * 0.7], [0, -up], [b[0] * 0.65, b[1] - up * 0.7], [b[0], b[1] + 2]], t, skin, { id, root: 0.24, both: true, taper: 0 })
  torn(...a, t - 1, 'front', skin); torn(...b, t - 1, 'front', skin)
})
/** One that rears up at the end of its reach. */
export const rearing = (way: number, t: number, skin: Skin, id: number) => stamp(`rear${way},${t},${skin},${id % 3}`, 84, 52, 18, () => { sprout([[0, 0], [-way * 4, -16], [way * 2, -32], [way * 14, -31]], t, skin, id, 0.4); if (skin === 'live') flower(way * 15, -31, 3) })
/** A small one, on a grave or where a seed has come down. */
export const shoot = (id: number, skin: Skin = 'live') => stamp(`shoot${id % 4},${skin}`, 60, 34, 14, () => { const s = id % 2 ? 1 : -1; sprout([[0, 0], [s * 3, -10], [-s * 2, -19], [s * 8, -24 - (id % 4) * 2]], 6, skin, id, 0.6); sprout([[s * -9, 2], [s * -13, -6], [s * -9, -13]], 4, skin, id + 1, 0.4); if (skin === 'live') flower(s * 8, -24 - (id % 4) * 2, 3) })
/** What has hold of a house two tiles wide. Its foot is the middle of the house's. */
export const grip = (id: number, skin: Skin) => stamp(`grip${id % 3},${skin}`, 90, 60, 18, () => {
  sprout([[-22, 1], [-14, -14], [-2, -24], [12, -34]], 7, skin, id)
  sprout([[22, 1], [12, -12], [0, -18], [-12, -30]], 6, skin, id + 9)
  if (id % 3) sprout([[-6, 2], [0, -12], [-6, -28], [4, -42]], 7, skin, id + 5)
  if (skin === 'live') { flower(12, -34, 3); flower(-10, -16, 3); if (id % 3) flower(4, -42, 4) }
})

// ---- People the tree is after -------------------------------------------------------------
const puffs = (x: number, y: number, z: number) => g.drawImage(turned('T4,19', `puff${worn}`, (c) => (c[0] > c[1] * 1.25 && lum(c) < 110 ? null : grove().tones.round[lum(c) < 85 ? 0 : lum(c) < 118 ? 1 : 2])), 0, 0, 16, 11, x - 8 * z, y - 6 * z, 16 * z, 11 * z)
const limb = (a: P2, b: P2, c: RGB, w: number) => { const n = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let i = 0; i <= n; i++) dot(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n, c, w) }
/** Someone with roots around them, in the clothes they had on. */
export const caught = (look: number) => stamp(`caught${look}`, 96, 70, 22, () => {
  torn(0, 0, 14, 'back', 'live', 1.8)
  for (const s of [-1, 1]) vine([[s * 15, 2], [s * 25, -16], [s * 19, -38], [s * 2, -46]], 10, 'live', { bloom: 0, id: s + 2, root: 0.75, taper: 0.5 })
  inked(`C4,${look}`, 'as', (c) => c, -11, -25, 22)
  vine([[-16, -5], [-6, -10], [6, -7], [16, -12]], 6, 'live', { bloom: 0, id: 3, root: 1, taper: 0.1 })
  torn(0, 0, 14, 'front', 'live', 1, true)
})
/** Leaves thrown out in all directions, where somebody was a moment ago. `q` goes from 0 to 1. */
export function burst(to: CanvasRenderingContext2D, x: number, y: number, q: number, id: number) {
  g = to
  const all = [...grove().tones.round.slice(1), ...grove().tones.fruit.slice(1), PINK]
  for (let k = 0; k < 64; k++) {
    const a = noise('ba', id, k) * Math.PI * 2
    const far = (12 + noise('bb', id, k) * 52) * (1 - (1 - q) ** 3)
    const z = 2 + Math.round(noise('bz', id, k) * 2 * (1 - q * 0.5)) * 2
    dot(even(x + Math.cos(a) * far), even(y - 20 + Math.sin(a) * far * 0.72 + q * q * 22), rgb(all[k % all.length], Math.min(1, (1 - q) * 2.4)), z)
  }
}
/** Somebody who is a tree now. They still have their clothes on. */
const rooted = (look: number, mood: Mood) => {
  const walks = mood === 'walks'
  const asleep = mood === 'asleep'
  const up = walks ? 6 : 2
  if (walks) oval(0, 0, 15, 3, 'rgba(12,10,22,.36)'); else torn(0, 0, 12, 'back', asleep ? 'frost' : 'live')
  for (const s of [-1, 1]) for (const [w, c, d] of [[8, INK, 0], [6, BARK[1], 1], [2, BARK[2], 2]] as [number, RGB, number][]) limb([s * 5, -9 - up - d], [s * (walks && s < 0 ? 9 : 14), 1 - d], c, w)
  // Arms like branches, up in the air.
  for (const s of [-1, 1]) { for (const [w, c, d] of [[7, INK, 0], [5, BARK[1], 1], [2, BARK[2], 2]] as [number, RGB, number][]) { limb([s * 9, -20 - up - d], [s * 20, -29 - up - d], c, w); limb([s * 20, -29 - up - d], [s * 23, -40 - up - d], c, w - 1) } puffs(s * 24, -42 - up, 0.85) }
  const skin = (c: RGB) => (c[0] > 215 && c[1] > 170 && c[2] < 160 ? BARK[2] : c)
  inked(`C1,${look}`, 'bark', (c, _a, b) => (b < 5 || b > 13 ? null : skin(c)), -20, -39 - up, 40)
  for (const [a, b, z] of [[-11, -35, 1.5], [11, -35, 1.5], [0, -42, 2]]) puffs(a, b - up, z)
  for (const s of [-1, 1]) { if (asleep) { dot(s * 5 - 3, -28 - up, INK, 6, 2); continue } dot(s * 5 - 4, -31 - up, INK, 8, 7); dot(s * 5 - 3, -30 - up, AMBER, 6, 5); dot(s * 5 - 1, -29 - up, [255, 244, 190], 2, 3) }
  if (!asleep) for (const [a, b] of [[-18, -37], [6, -49], [17, -34], [-5, -44]]) flower(a, b - up)
  if (!walks) torn(0, 0, 12, 'front', asleep ? 'frost' : 'live', 1, true)
}

// ---- Trees that have got up ----------------------------------------------------------------
type Tree = { tile: string; size: number; eye: number }
const TREES: Record<string, Tree> = {
  fruit: { tile: 'T4,21', size: 48, eye: 25 },
  pine: { tile: 'T4,20', size: 52, eye: 24 },
  round: { tile: 'T4,19', size: 48, eye: 28 },
  bare: { tile: 'T2,18', size: 48, eye: 20 },
}
export type Mood = 'awake' | 'walks' | 'asleep' | 'dead'
/** One of them on its feet. */
export const foe = (kind: string, mood: Mood, look = 0) => stamp(`foe${kind},${mood},${kind === 'turned' ? look : 0}`, 84, 70, 20, () => {
  if (kind === 'turned') { rooted(look, mood); return }
  const { tile, size, eye } = TREES[kind]
  const tone = grove().tones[kind]
  const bare = kind === 'bare'
  const U = bare ? -2 : -9
  const colors = mood === 'asleep' ? tone.map((c, k) => mix(c, [214, 220, 244], 0.35 + k * 0.25)) : mood === 'dead' ? tone.map((c) => mix(c, [70, 56, 58], 0.45)) : tone
  if (mood !== 'dead' && mood !== 'walks') { oval(0, 0, 26, 9, mood === 'asleep' ? 'rgba(70,64,100,.5)' : grove().stain[1], 8, 3); oval(0, 0, 22, 7, mood === 'asleep' ? 'rgba(60,54,86,.5)' : grove().stain[0], 6, 4) }
  if (mood !== 'dead') oval(0, 0, size * 0.4, 3, 'rgba(12,10,22,.36)')
  if (!bare || mood === 'walks') for (const q of [-1, 1]) for (const [w, c, d] of [[6, INK, 0], [4, BARK[1], 1]] as [number, RGB, number][]) limb([q * 6, -8 - d], [q * (mood === 'walks' && q < 0 ? 12 : 17), 1 - d], c, w)
  if (!bare) { dot(-9, -17, INK, 18, 19); dot(-8, -17, BARK[1], 16, 18); dot(-8, -17, BARK[0], 4, 18); dot(5, -17, BARK[2], 3, 18); for (let k = 0; k < 4; k++) dot(-2 + (k % 2) * 4, -13 + k * 3, BARK[0], 2, 3) }
  inked(tile, `foe${worn}${kind}${mood}`, (c) => (!bare && c[0] > c[1] * 1.3 ? (lum(c) < 70 ? BARK[0] : BARK[1]) : colors[lum(c) < 85 ? 0 : lum(c) < 125 ? 1 : 2]), -size / 2, U - size, size)
  if (kind === 'fruit' && mood !== 'asleep') for (const [a, b] of [[-16, -36], [-6, -42], [7, -40], [15, -32], [-12, -20], [12, -20]]) { dot(a, U + b, [90, 24, 28], 6, 6); dot(a, U + b, [232, 74, 62], 5, 5); dot(a + 1, U + b, [255, 170, 130], 2, 1) }
  const open = mood === 'awake' || mood === 'walks'
  for (const s of [-1, 1]) {
    if (!open) { dot(s * 6 - 3, U - eye + 1, INK, 7, 2); continue }
    dot(s * 6 - 3, U - eye - 1, INK, 7, 6); dot(s * 6 - 2, U - eye, AMBER, 5, 4); dot(s * 6 - 1 + (s > 0 ? -1 : 1), U - eye + 1, [255, 244, 190], 2, 2); dot(s * 9 - 2, U - eye - 2, INK, 4, 2)
  }
  if (open) for (let k = 0; k < 5; k++) dot(-7 + k * 3, U - eye + 7 + (k % 2) * 2, INK, 3, 3)
  if (mood === 'awake') torn(0, 0, 11, 'front', 'live', 1, true)
})
/** Lying where it came down, on its side. */
export const toppled = (kind: string, way: 1 | -1, look = 0) => stamp(`fell${kind},${way},${look}`, 130, 34, 34, () => { const s = foe(kind, kind === 'turned' ? 'walks' : 'dead', look); g.save(); g.translate(way * -18, 2); g.rotate((Math.PI / 2) * way); g.drawImage(s.pic, -s.x, -s.y + 10); g.restore() })
/** Three roots, sharp as stakes. */
export const spikes = () => stamp('spikes', 50, 36, 16, () => {
  torn(0, 0, 9, 'back', 'live', 1.4)
  for (const [a, h] of [[-7, 18], [1, 28], [8, 20]]) for (let k = 0; k < h; k += 2) { const w = Math.max(2, Math.round(8 * (1 - k / h))); const x = a - w / 2 + k * 0.12; dot(x - 1, -k, INK, w + 2, 3); dot(x, -k, BARK[1], w, 2); dot(x, -k, BARK[2], 2, 2) }
  torn(0, 0, 9, 'front', 'live')
})
/** A branch swung like an arm, `q` of the way through. */
export function swing(to: CanvasRenderingContext2D, x: number, y: number, tx: number, ty: number, q: number) {
  g = to
  const way = Math.sign(tx - x) || 1
  const a = (-1.9 + q * 2.3)
  const r = Math.min(44, Math.hypot(tx - x, ty - y) + 6)
  const [ex, ey] = [x + way * Math.sin(a + 1.2) * r, y - Math.cos(a + 1.2) * r * 0.9 + 6]
  const P = along([[x, y], [(x + ex) / 2 + way * 4, (y + ey) / 2 - 10], [ex, ey]], 2)
  P.forEach(([p, s], i) => { const w = Math.round(9 - (i / P.length) * 4); dot(p - w / 2 - 1, s - w / 2 - 1, INK, w + 2) })
  P.forEach(([p, s], i) => { const w = Math.round(9 - (i / P.length) * 4); dot(p - w / 2, s - w / 2, BARK[1], w); dot(p - w / 2, s - w / 2, BARK[2], w, 2) })
  for (let k = 1; k < 9; k++) { const b = a + 1.2 - k * 0.09; dot(x + way * Math.sin(b) * (r + 5), y - Math.cos(b) * (r + 5) * 0.9 + 6, `rgba(255,255,255,${0.5 - k * 0.05})`, 3) }
}
/** A seed as big as a barrel. */
export const pod = () => stamp('pod', 24, 18, 6, () => { dot(-7, -13, [44, 34, 62], 14, 13); dot(-6, -14, [140, 60, 110], 12, 13); dot(-3, -13, PINK, 5, 5); for (const [a, b] of [[-9, -9], [8, -10], [0, -17], [-5, 0], [5, -1]]) dot(a, b, [214, 74, 84], 3) })
const LOG: RGB[] = [[52, 32, 32], [112, 70, 46], [168, 106, 62], [226, 172, 106]]
/** One log, sharp at the top. */
const post = (x: number, y: number, h: number, snowy: boolean) => { dot(x, y - h, LOG[0], 6, h + 1); dot(x + 1, y - h, LOG[1], 4, h); dot(x + 1, y - h, LOG[2], 2, h); dot(x + 1, y - h - 2, snowy ? [246, 248, 255] : LOG[3], 4, 3); dot(x + 2, y - h - 4, snowy ? [246, 248, 255] : LOG[3], 2, 2) }
/** A tile's width of wall, seen from the front, or running down the map. */
export const logs = (side: boolean, id: number, snowy: boolean) => stamp(`logs${side}${id % 4}${snowy}`, 24, 34, 4, () => {
  if (side) { for (const y of [-8, 0]) for (let k = 0; k < 3; k++) post(-9 + k * 6, y + (k % 2), 17 + ((k * 5 + id + (y ? 2 : 0)) % 3) * 2, snowy); return }
  for (let k = 0; k < 3; k++) post(-9 + k * 6, 0, 23 + ((k * 7 + id) % 3) * 2, snowy)
  for (const y of [-17, -7]) { dot(-9, y, LOG[0], 18, 4); dot(-9, y, LOG[3], 18, 2) }
})
/** What's left of it once the trees have been through. */
export const splinters = (id: number) => stamp(`splinters${id % 4}`, 40, 20, 10, () => {
  for (let k = 0; k < 3; k++) { const h = 3 + ((k * 5 + id) % 3) * 3; dot(-9 + k * 6, -h, LOG[0], 6, h + 1); dot(-8 + k * 6, -h, LOG[1], 4, h); dot(-8 + k * 6 + (k % 2) * 2, -h - 2, LOG[3], 2, 3) }
  for (const [a, b, c, d] of [[-14, 5, 2, 1], [-2, 7, 14, 3]]) { limb([a, b], [c, d], LOG[0], 5); limb([a, b], [c, d], LOG[2], 2) }
})
/** A watchtower on four legs, with a roof of thatch. */
export const tower = (snowy: boolean) => stamp(`tower${snowy}`, 44, 66, 6, () => {
  for (const s of [-1, 1]) { limb([s * 11 - 2, 0], [s * 8 - 2, -30], LOG[0], 6); limb([s * 11 - 1, 0], [s * 8 - 1, -30], LOG[2], 3) }
  limb([-10, -4], [8, -22], LOG[0], 4); limb([10, -4], [-8, -22], LOG[1], 3)
  dot(-15, -36, LOG[0], 30, 10); for (let k = 0; k < 7; k++) { dot(-14 + k * 4, -39 + (k % 2), LOG[1], 4, 11); dot(-14 + k * 4, -39 + (k % 2), LOG[k % 3 ? 2 : 3], 2, 11) }
  dot(-15, -30, LOG[0], 30, 2)
  dot(-12, -48, LOG[1], 3, 11); dot(9, -48, LOG[1], 3, 11)
  for (let k = 0; k < 7; k++) { const w = 6 + k * 5; dot(-w / 2 - 1, -62 + k * 2, INK, w + 2, 3) }
  for (let k = 0; k < 7; k++) { const w = 6 + k * 5; dot(-w / 2, -62 + k * 2, snowy && k < 5 ? [226, 230, 246] : k % 2 ? [196, 140, 70] : [226, 176, 94], w, 2) }
})
/** The beam over the gate, with a banner. */
export const lintel = () => stamp('lintel', 40, 50, 4, () => { for (const s of [-1, 1]) post(s * 14 - 3, 0, 36, false); dot(-17, -34, LOG[0], 34, 7); dot(-16, -33, LOG[2], 32, 3); dot(-6, -28, [92, 26, 34], 12, 13); dot(-5, -28, [206, 62, 58], 10, 11); dot(-2, -25, [250, 208, 100], 4, 5) })
/** Pollen, thick as snow. */
export const pollen = (k: number) => stamp(`pollen${k % 4}`, 100, 40, 40, () => { for (let i = 0; i < 90; i++) { const a = noise('pq', k % 4, i) * Math.PI * 2, d = Math.pow(noise('pr', k % 4, i), 0.6); dot(even(Math.cos(a) * d * 46), even(Math.sin(a) * d * 36), i % 4 ? [240, 214, 84] : [255, 244, 170], i % 7 ? 2 : 4) } })
/** A dark body under a white cloth, carried to the graves. */
export const bier = () => stamp('bier', 28, 18, 2, () => { dot(-11, -2, [120, 78, 52], 22, 2); dot(-9, -7, [150, 150, 170], 18, 6); dot(-9, -8, [236, 236, 240], 18, 4); dot(-1, -9, BARK[1], 2, 3) })

// ---- The great tree --------------------------------------------------------------------------
export type Heart = 'war' | 'spring' | 'winter' | 'burn' | 'gold' | 'dead'
const CROWN: Partial<Record<Heart, RGB[]>> = { winter: [[84, 88, 122], [150, 158, 200], [226, 230, 246]], burn: [[40, 22, 24], [124, 48, 34], [220, 104, 44]], gold: [[122, 70, 40], [200, 128, 56], [238, 196, 92]] }
const clump = (x: number, y: number, z: number, mood: Heart, k: number) => {
  const bloom = mood === 'spring' && k % 3 !== 0
  g.drawImage(turned('T4,19', `clump${worn}${mood}${bloom}`, (c) => { const l = lum(c); return c[0] > c[1] * 1.25 && l < 110 ? null : (bloom ? grove().spring : CROWN[mood] ?? grove().crown)[l < 85 ? 0 : l < 118 ? 1 : 2] }), 0, 0, 16, 11, Math.round(x - 8 * z), Math.round(y - 6 * z), Math.round(16 * z), Math.round(11 * z))
}
/** `z` is its size, 3 when it's full grown, and `crown` how many of its leaves it has, from 0 to 1. `cut` is how deep people have got into it. */
export const greatTree = (z: number, crown: number, mood: Heart, cut = 0) => stamp(`great${z.toFixed(2)},${crown.toFixed(2)},${mood},${cut.toFixed(1)}`, Math.ceil(120 * z), Math.ceil(66 * z), Math.ceil(8 * z), () => {
  const { art } = building('tree')
  const [w, h] = [Math.round(art.width * z), Math.round(art.height * z)]
  const r = w * 0.56
  const top = -h * 0.86
  g.fillStyle = 'rgba(10,8,18,.4)'
  for (let b = -5; b < 6; b++) { const q = Math.sqrt(1 - (b / 6) ** 2) * w * 0.52; g.fillRect(-q, b * z, q * 2, z) }
  // Each clump keeps its place, and gets bigger as the tree does. The outermost come last and go first.
  const near = Array.from({ length: 26 }, (_, k) => k).sort((a, b) => noise('gr', a) - noise('gr', b))
  const all = near.slice(0, Math.round(26 * crown)).map((k): [number, number, number, number] => { const a = noise('ga', k) * Math.PI * 2, q = Math.sqrt(noise('gr', k)); return [Math.cos(a) * q * r * 1.25, top - z * 7 * crown + Math.sin(a) * q * r * 0.62, z * (0.75 + noise('gz', k) * 0.35), k] })
  const behind = (k: number) => k % 9 < 4
  if (mood !== 'dead') for (const [x, y, s, k] of [...all].sort((a, b) => a[1] - b[1])) if (behind(k)) clump(x, y, s, mood, k)
  const tint = mood === 'burn' ? 'rgba(20,10,14,.45)' : mood === 'winter' ? 'rgba(80,80,130,.4)' : mood === 'dead' ? 'rgba(24,18,24,.72)' : ''
  const [trunk, t] = canvas(art.width, art.height)
  t.drawImage(art, 0, 0)
  if (tint) { t.globalCompositeOperation = 'source-atop'; t.fillStyle = tint; t.fillRect(0, 0, 99, 99) }
  g.drawImage(trunk, -w / 2, -h, w, h)
  if (cut > 0) for (const s of [-1, 1]) for (let k = -4; k < 5; k++) { const d = Math.round((5 - Math.abs(k)) * 4 * cut); if (d > 0) dot(s < 0 ? -13 * z : 13 * z - d, -7 * z + k * 2, mood === 'dead' || mood === 'burn' ? (k < 0 ? [92, 58, 48] : [64, 40, 40]) : k < 0 ? [250, 218, 150] : [214, 150, 90], d, 2) }
  if (mood !== 'dead') for (const [x, y, s, k] of [...all].sort((a, b) => a[1] - b[1])) if (!behind(k)) { clump(x, y, s, mood, k); if ((mood === 'war' || mood === 'spring') && k % 2) flower(x + s * 3, y + s) }
})
/** Its eyes: two slanted holes with something behind them. `open` goes from 0 to 1. */
export function eyes(to: CanvasRenderingContext2D, x: number, y: number, z: number, open: number) {
  if (open <= 0.02) return
  g = to
  const [w, h] = [48 * z, 32 * z]
  for (const s of [-1, 1]) {
    const [ex, ey] = [x + s * w * 0.135, y - h * 0.63]
    for (const [r, a] of [[9, 0.12], [6, 0.22], [4, 0.3]]) dot(ex - (r * z) / 2, ey - (r * z) / 2.6, `rgba(255,120,40,${a * open})`, r * z, (r * z) / 1.3)
    for (let k = 0; k < 4; k++) { const tall = z * 1.6 * open; dot(ex + s * (k - 1.5) * z, ey - (k - 1.5) * z * 0.6 + (z * 1.6 - tall) / 2, k === 1 || k === 2 ? [255, 240, 170] : AMBER, Math.ceil(z), Math.max(1, tall)) }
  }
}
/** Before it looks like anything much: a young tree, taller each day. */
export const sapling = (z: number) => stamp(`sapling${z}`, 60, 50, 6, () => { oval(0, 0, z * 0.3, 3, 'rgba(12,10,22,.36)'); inked('T4,21', 'sap', (c) => (c[0] > c[1] * 1.3 ? BARK[lum(c) < 70 ? 1 : 2] : LEAF[lum(c) < 85 ? 1 : lum(c) < 125 ? 2 : 3]), -z / 2, -z, z); if (z > 20) for (const [a, b] of [[-0.2, -0.6], [0.2, -0.75], [0.1, -0.45]]) flower(a * z, b * z) })
/** The garden, for the side panel, until there is a tree. */
export const gardenView = (part: number) => stamp(`view${Math.round(part * 10)}`, 72, 60, 0, () => {
  g.globalAlpha = 0.3 + part * 0.7
  for (const [tile, pal, x, y] of [['T4,19', 'T', -34, 14], ['T4,21', 'p', 18, 14], ['T4,21', 'W', -24, 22], ['T4,19', 'T', 10, 22]] as [string, string, number, number][]) g.drawImage(leafy(tile, pal), x, y - 60 + 6, 20, 20)
  for (let b = 0; b < 2; b++) for (let a = 0; a < 3; a++) g.drawImage(pic(`T${6 + a},${14 + b}@bz`), -24 + a * 16, -42 + b * 16)
  'royil'.split('').forEach((c, k) => stick(bed(c, k), -24 + k * 12, 0))
  g.globalAlpha = 1
})
const stick = (s: Stamp, x: number, y: number) => put(g, s, x, y)
/** How it looks in the side panel. */
export const portrait = (part: number, mood: Heart) => stamp(`portrait${Math.round(part * 40)},${mood}`, 72, 60, 0, () => {
  const { art } = building('tree')
  const n = Math.round(4 + part * 34)
  if (mood !== 'dead') for (let k = 0; k < n; k++) clump((noise('pa', k) - 0.5) * (22 + part * 36), -39 + (noise('pb', k) - 0.5) * (10 + part * 12), 1, mood, k)
  if (mood === 'dead') g.globalAlpha = 0.35
  g.drawImage(art, -24, -36)
  g.globalAlpha = 1
  if (mood === 'war' || mood === 'spring') { dot(-8, -25, AMBER, 3); dot(5, -25, AMBER, 3) }
})
/** Flowers packed into a bed, for one tile of the garden. */
const FLOWER: Record<string, RGB[]> = { r: [[222, 66, 72], [246, 130, 120]], y: [[250, 208, 78], [255, 236, 150]], l: [[150, 134, 224], [204, 192, 250]], i: [[250, 246, 238], [226, 228, 246]], o: [[240, 138, 60], [252, 186, 104]] }
export const bed = (sort: string, id: number, wilted = false) => stamp(`bed${sort}${id % 5}${wilted}`, 16, 16, 0, () => {
  const [low, a1, a2]: RGB[] = wilted ? [[62, 48, 42], [98, 76, 54], [122, 98, 66]] : [[40, 72, 42], [70, 112, 50], [98, 144, 60]]
  dot(-8, -15, low, 16, 15)
  for (let k = 0; k < 14; k++) dot(-8 + (hash('lfa', id % 5, k) % 8) * 2, -15 + (hash('lfb', id % 5, k) % 7) * 2, k % 2 ? a1 : a2)
  for (let k = 0; k < 6; k++) {
    const [x, y] = [-6 + (k % 3) * 5 + (hash('fa', id % 5, k) % 3) - 1, -13 + (k > 2 ? 7 : 0) + (hash('fb', id % 5, k) % 3)]
    if (wilted) { dot(x, y, [146, 116, 78], 3); continue }
    dot(x - 1, y, FLOWER[sort][0], 5, 3); dot(x, y - 1, FLOWER[sort][0], 3, 5); dot(x, y, FLOWER[sort][1], 3); dot(x + 1, y + 1, sort === 'y' ? [186, 104, 44] : [255, 226, 110], 1)
  }
})
