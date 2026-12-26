import { hash, noise } from '../core/rng'
import { H, TOP, W, at, ring, type Cell } from '../wonders/land'
import { DRAWN, canvas, css, pic, type Pic } from '../view/art'
import { rim } from './bubble'
import { Shell, portrait, shattered, type Gap } from './bubble-view'
import { clearKey, fieldKey, houseKey, pathKey, roadKey } from './crew'
import { Glaziers, KILN, WALL, bedKey, homeKey, lampKey, mendKey, plankKey, plantKey, raftKey, roofKey, runKey } from './glaziers'
import { Giant, geyser } from './jets'
import { GH, GW, LandView, N, PH, PW, mix, pack, seg, smooth, type Queue, type RGB } from './land-view'
import { lava } from './magma'
import { seedbed } from './patches'
import { green, planOf, poison, pooled, raining, sealed, since, smoggy, surge, tide } from './polluted'
import type { PollutedPlan } from './polluted-plan'
import { DAY, crop, hunger, living, progress, type House, type Valley } from './sim'
import { Toxic, creeps } from './toxic'
import type { Walker } from './walkers'

/** What the poison does to somebody's colors, a little at a time. */
const SICKLY = ['', '@SZ', '@SZWZYZ', '@SZWZBZOZYZRzrzbzkz']
const HOUSE: Cell[] = [[0, 0], [1, 0], [0, 1], [1, 1]]
Object.assign(DRAWN, {
  pail: '................ ................ ................ .....iiiiii..... ....i......i.... ...i........i... ...iiiiiiiiii... ...iBBWWBBBBi... ...ibbbbbbbbi... ...iiiiiiiiii... ....iIIiiiii.... ....iIIiiiii.... ....iIIiiiii.... .....iiiiii..... ................ ................',
  deer2: '................ n..n........n..n nn.n.n....n.n.nn .nnnn......nnnn. ..nN........Nn.. .NNNN......NNNN. kNkNNn....nNNkNk NNNNNnnnnnnNNNNN ..WNnnnnnnnnNW.. ..WNnnnnnnnnNW.. ...nnnnnnnnnn... ...nnnnnnnnnn... ...r.r....r.r... ...r.r....r.r... ...k.k....k.k... ................',
  shroom: '................ .....OOOOOO..... ...OOOWWOOOOO... ..OOOOWWOOOOOO.. .OWWOOOOOOWWOR.. .OWWOOOOOOWWOR.. OOOOOOWWOOOORR.. OOOOOOWWOOORRR.. .bbbbbNNnbbbb... ......NNNn...... ......NNNn...... ......NNNn...... ......NNNn...... .....NNNNnn..... .....NNNNnn..... ................',
  kiln: '................ ................ .....iiiiii..... ...iiBBBBBBii... ..iBBbBBBBbBBi.. ..iBBBBBBBBBBi.. .iBBBbkkkkbBBBi. .iBBbkRRRRkbBBi. .iBbkRROORRkbBi. .iBBkROSSORkBBi. .iBBkROSSORkBBi. .iBbkOSWWSOkbBi. .iBBkkkkkkkkBBi. .bbbbbbbbbbbbbb. ................ ................',
})
/** What grows here when it's healthy, and what the poison makes of it. */
const HEALTHY = ['T4,19@bzrn', 'T4,21@bzrn', 'T4,20@bzrn', 'T4,21@bzrn']
const LUSH = ['T4,19@bzrn', 'T4,20@bGGZrn', 'T4,21@bzrn', 'T4,19@bGGZrn']
const TWISTED = ['T1,19', 'T1,21', '=shroom', 'T2,18']
const ROOFS = ['T1,2@OYRnrk', 'T1,3@ORRnrk', 'T1,2@OGRnrk', 'T1,3@OBRnrk']
/** Clean ground, from dark to light, then where it has just been washed, and rich soil. */
const GRASS = [[64, 88, 58], [88, 116, 70]]
const FRESH = [112, 158, 78]
const BLOOMS = [[244, 212, 110], [246, 246, 250], [236, 130, 156]]
const DEEP = [28, 45, 100]
const SHALLOW = [40, 62, 118]
const LAVA = [[250, 196, 92], [150, 48, 28], [206, 78, 30], [250, 178, 72], [234, 116, 42]].map((c) => pack(c))
/** Seconds something takes to turn from one thing into another. */
const TURN = 2.4

/** Below this, the last geyser is no more than any other. */
const QUIET = 0.34

/** What the old furnace has turned into: bright parts red, and the rest cold iron. */
const forged = (c: RGB): RGB => {
  const l = (c[0] * 0.4 + c[1] * 0.45 + c[2] * 0.15) / 200
  return c[0] > 185 && c[1] > 90 ? mix([168, 38, 40], [240, 96, 62], Math.min(1, Math.max(0, l - 0.6) * 2.2)) : mix([18, 16, 26], [112, 108, 126], Math.min(1, l * 1.25))
}

interface Vent { x: number; y: number; power: number; kind: number; id: number }
interface Beast { x: number; y: number; to: [number, number] | null; rest: number; n: number }

/** Draws the polluted age: clean land and poisoned land, the bubble and its rooms, the weather outside, and the last geyser. */
export class PollutedView extends LandView<Glaziers> {
  crew = new Glaziers()
  /** The old furnace keeps its own colors, so it stands out against the land: iron gone dark, and red where it was brightest. */
  protected soil(g: CanvasRenderingContext2D, w: number, h: number) { this.recolor(g, 0, 0, w, h, forged) }
  private recolor(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, turn: (c: RGB, a: number, b: number) => RGB) {
    const im = g.getImageData(x, y, w, h)
    const d = im.data
    for (let k = 0; k < d.length; k += 4) if (d[k + 3]) { const c = turn([d[k], d[k + 1], d[k + 2]], ((k >> 2) % w) / w, Math.floor((k >> 2) / w) / h); for (let n = 0; n < 3; n++) d[k + n] = Math.round(c[n]) }
    g.putImageData(im, x, y)
  }
  /** Turns whatever has been drawn on this tile into poisoned colors, as far as the dirt has got, in eighths. */
  private taint(g: CanvasRenderingContext2D, X: number, Y: number, dirt: number) {
    const where = this.toxic.where(X / 16, Y / 16)
    this.recolor(g, X, Y, 16, 16, (c, a, b) => (creeps(a, b, dirt) ? this.toxic.color(c, where) : c))
  }
  private plan!: PollutedPlan
  private toxic = new Toxic(0)
  private ooze: number[] = []
  /** 1 where what flows is lava, and 0 where it's poison. */
  private kind = new Uint8Array(GW * GH)
  private keys: string[] = []
  private marks: string[] = []
  private arrives = new Float32Array(GW * GH)
  /** When the poison would get to each block if nothing were in its way, and how far out it is from the middle of the bubble. */
  private front = new Float32Array(GW * GH)
  private out = new Float32Array(GW * GH)
  private brink = new Set<number>()
  private hills: [Pic, Pic] | null = null
  private main = new Shell()
  private room = new Shell()
  private gap: Gap | null = null
  private giant = new Giant()
  /** Everything that comes and goes by degrees, from 0 to 1. */
  private wet = 0
  private burnt = 0
  private thick = 0
  private gloom = 0
  private jet = 0
  private tideAt: Float32Array | null = null
  private tideOf = -1
  private high = 0
  private tidal: { pic: Pic; g: CanvasRenderingContext2D; im: ImageData; at: number } | null = null
  private mask: { key: string; pic: Pic } | null = null
  private air: { pic: Pic; g: CanvasRenderingContext2D } | null = null
  private haze: Pic[] | null = null
  private puffs = new Map<string, Pic>()
  private outlines = new Map<string, Pic>()
  /** What each plant looks like now, and how far it has got in changing. */
  private wild: { look: string; to: string; t: number }[] = []
  private late: { x: number; y: number; size: number; look: number; turn: number }[] = []
  private vents: Vent[] = []
  private beasts: Beast[] = []
  private struck = new Map<number, number>()
  private small: { key: string; pic: Pic } | null = null

  begin(v: Valley) {
    const fresh = this.plan !== planOf(v)
    this.plan = planOf(v)
    this.clear(v)
    this.keys = []
    this.marks = []
    this.toxic = new Toxic(this.plan.hue)
    const o = this.toxic.hue.ooze
    const [low, body] = [this.toxic.color([40, 46, 40], 0.5), mix(o, this.toxic.hue.a[1], 0.2)]
    this.ooze = [mix(o, [255, 255, 255], 0.42), mix(o, low, 0.62), mix(o, low, 0.4), mix(body, [255, 255, 255], 0.2), body].map((c) => pack(c))
    if (fresh) for (let k = 0; k < GW * GH; k++) { const [x, y] = [((k % GW) + 0.5) / 8, (Math.floor(k / GW) + 0.5) / 8]; this.arrives[k] = y < TOP ? 0 : this.plan.arrives(x, y); this.front[k] = this.plan.front(x, y); this.out[k] = rim(this.plan.bubble, x, y, this.plan.bubble.lobes.slice(0, this.firsts)) }
    // Tiles the edge of the clean ground around the spring runs through.
    this.brink = new Set(Array.from({ length: N }, (_, i) => i).filter((i) => i >= TOP * W && new Set([0, 3, 7].flatMap((b) => [0, 3, 7].map((a) => this.out[(Math.floor(i / W) * 8 + b) * GW + (i % W) * 8 + a] < 1.02))).size === 2))
    this.hills = null
    this.gap = null
    this.wet = raining(v) ? 1 : 0
    this.burnt = v.polluted!.burnt ?? 0
    this.thick = smoggy(v)
    this.gloom = v.polluted!.storm ? 1 : 0
    this.jet = v.polluted!.jet
    this.tideOf = -1
    this.wild = []
    this.vents = []
    this.beasts = []
    this.struck.clear()
    for (const b of v.polluted!.storm?.bolts ?? []) if (v.hour >= b.hour) this.struck.set(b.hour, 99)
    this.late = this.seedlings(v)
    this.crew = new Glaziers()
    this.watch(this.crew)
    this.crew.spot = (room) => this.nextPane(v, room)
    this.crew.catchUp(v)
  }
  protected fire() { return this.plan.pot }
  protected molten(k: number) { return this.kind[k] ? LAVA : this.ooze }
  /** Is this spot, in tiles, poisoned as far as anyone can see? */
  private foul(x: number, y: number) { return y < TOP + 0.01 || this.crew.foul[at(Math.max(0, Math.min(W - 1, Math.floor(x))), Math.max(TOP, Math.min(H - 1, Math.floor(y))))] === 1 }
  /** Something people made, in its own colors, or as dirty as it is by now. */
  look(name: string, x: number, y: number): Pic { return this.foul(x, y) ? this.toxic.pic(name, x, y, this.dirt(at(Math.max(0, Math.min(W - 1, Math.floor(x))), Math.min(H - 1, Math.floor(y))))) : pic(name) }
  private dirt(i: number) { return Math.round(this.crew.grime(i) * 8) }
  /** Something that lives here: poisoned, drying out, or well. */
  private alive(name: string, x: number, y: number): Pic { return this.foul(x, y) ? this.toxic.pic(name, x, y) : this.toxic.dry(name, Math.round(this.parched(Math.min(GH - 1, Math.floor(y * 8)) * GW + Math.max(0, Math.min(GW - 1, Math.floor(x * 8)))) * 7)) }
  /** How dead the green is on this block, from 0 to 1: from the poison creeping up on it, or from the rain. */
  private parched(k: number): number {
    const v = this.of!
    if (v.polluted!.washed || this.crew.indoors(v, { x: (k % GW) >> 3, y: Math.floor(k / GW) >> 3 })) return 0
    const near = since(v, this.crew.soft, this.front[k])
    const spring = this.arrives[k] > 9e9
    // A patch browns from the outside in as it dries out.
    const [x, y] = [((k % GW) + 0.5) / 8, (Math.floor(k / GW) + 0.5) / 8]
    const ill = this.ailing(x, y)
    // Around the spring it's only the edge, and once there's a wall, that grows back.
    const edge = spring ? Math.max(0, Math.min(1, near + 1)) * Math.max(0, 1 - (1.02 - this.out[k]) * 2.6) * Math.max(0, Math.min(1, 1 - (progress(v) - WALL) * 5)) : near < 0 ? Math.max(0, 1 + near / 1.8) : 0
    return Math.max(edge, ill, this.burnt * 0.8)
  }
  roof(v: Valley, plot: number) { return ROOFS[plot ? hash(v.seed, 'roof', plot) % 4 : 0] }

  /** How dry the patch here is, from 0 to 1. */
  private ailing(x: number, y: number): number {
    const { sites } = this.plan
    let worst = 0
    this.of!.polluted!.patches?.forEach((o, k) => {
      if (!o.out || o.reach <= 0 || this.of!.polluted!.washed) return
      const s = sites[k]
      const deep = o.reach + 0.4 - Math.hypot(x - s.x, (y - s.y) * 1.35)
      if (deep > 0) worst = Math.max(worst, Math.min(0.95, Math.max(0, (o.planted === null ? 1 - o.life : 0.2) * 1.25 - deep * 0.16), Math.max(0, 1 - o.life) * 1.3))
    })
    return worst
  }

  // ---- The bubble -------------------------------------------------------------
  /** The first bubble with every room that has been joined to it. */
  private lobes() { const { bubble, rooms } = this.plan; const first = bubble.lobes.length - rooms.length; return bubble.lobes.filter((_, k) => k < first || this.crew.joined(k - first)) }
  private get firsts() { return this.plan.bubble.lobes.length - this.plan.rooms.length }
  private nextPane(v: Valley, room: number): [number, number] | null {
    if (room < 0) { const p = (progress(v) - WALL) / (1 - WALL); return p > 0 && p < 1 ? this.main.next(p)[0] ?? null : null }
    return this.room.next(this.crew.glazed(room) + 0.05, this.firsts + room)[0] ?? null
  }
  private shells(v: Valley, queue: Queue) {
    const { bubble, rooms } = this.plan
    const { crew } = this
    const p = v.polluted!
    const g = this.view.g
    const built = progress(v)
    if (!built) return
    const lobes = this.lobes()
    const [l] = bubble.lobes
    const crown: [number, number] = [l.x, l.y - l.h + 0.25]
    const blown = v.phase === 'flood' ? (this.jet > 0.05 ? 1 : 0) : v.phase === 'after' ? 1 : 0
    // After the crown goes, the rest follows from the top down, a pane at a time. If the water stays, some of it does too.
    const hours = v.hour - v.since
    const falls = !blown ? 1 : v.phase === 'flood' ? 1 - Math.max(0, hours / (4 * DAY) - 0.35) * 0.9 : p.drains === null ? 0.4 : Math.max(0, 0.4 - hours / DAY / 6)
    const glass = Math.round(Math.max(0, Math.min(1, (built - WALL) / (1 - WALL))) * falls * 220) / 220
    const wall = Math.round(Math.min(1, built / WALL) * 80) / 80
    const h = p.hole && crew.soft > p.hole.hour + 0.4 && !crew.has(mendKey(p.hole.hour)) ? p.hole : null
    this.gap = blown ? shattered(crown[0], crown[1], 2.6, 6.5) : h ? shattered(h.x, h.y, 1.15, 5) : null
    const ruined = v.phase === 'after'
    this.main.paint(bubble, lobes, { wall, glass, gap: this.gap, ruined }, `${wall}|${glass}|${h?.hour ?? ''}|${blown}|${ruined}`)
    const layer = (s: Shell) => {
      queue.push({ y: s.head * 16 + 2, draw: () => g.drawImage(s.back, 0, 0, PW, PH) })
      queue.push({ y: s.foot * 16 + 3, draw: () => g.drawImage(s.front, 0, 0, PW, PH) })
    }
    layer(this.main)
    if (h) queue.push({ y: this.main.foot * 16 + 4, draw: () => this.cracks(h) })
    const k = rooms.findIndex((_, n) => crew.opened(n) && !crew.joined(n))
    if (k >= 0 && !blown) {
      const all = [...bubble.lobes.slice(0, this.firsts), ...bubble.lobes.filter((_, n) => n >= this.firsts && crew.joined(n - this.firsts)), bubble.lobes[this.firsts + k]]
      const part = crew.bricks[k].filter((_, n) => crew.has(`q${k}:${n}`)).length / Math.max(1, crew.bricks[k].length)
      this.room.paint(bubble, all, { wall: part, glass: crew.glazed(k), only: all.length - 1 }, `${k}|${part}|${crew.glazed(k)}`)
      if (part) layer(this.room)
    }
  }
  /** Lines running out from the hole, and pieces lying where they fell. */
  private cracks(h: { x: number; y: number; hour: number }) {
    const g = this.view.g
    g.fillStyle = 'rgba(255,255,255,.85)'
    for (let k = 0; k < 9; k++) {
      let a = (k / 9) * Math.PI * 2 + 0.2
      let [x, y] = [h.x + Math.cos(a) * 1.2, h.y + Math.sin(a) * 1.1]
      for (let q = 0; q < 16; q++) { if (q % 5 === 0) a += (noise('crack', k, q) - 0.5) * 1.2; x += Math.cos(a) * 0.09; y += Math.sin(a) * 0.09; if (this.main.over(x, y)) g.fillRect(Math.round(x * 16), Math.round(y * 16), 1, 1) }
    }
    const low = this.plan.bubble.lobes[0].y
    g.fillStyle = 'rgba(214,234,246,.8)'
    for (let k = 0; k < 8; k++) { const [x, y, z] = [(h.x + (noise('sx', k, h.hour) - 0.5) * 3) * 16, (low + 0.4 + noise('sy', k, h.hour) * 1.5) * 16, 2 + (k % 3)]; for (let b = 0; b < z; b++) g.fillRect(Math.round(x), Math.round(y) + b, b + 1, 1) }
  }
  /** What the side panel shows: this very bubble, as far as it's built. */
  portrait(v: Valley): Pic {
    const lobes = this.lobes()
    const built = Math.floor(progress(v) * 100) / 100
    const key = `${v.seed}|${lobes.length}|${built}`
    if (this.small?.key !== key) this.small = { key, pic: portrait(this.plan.bubble, lobes, built) }
    return this.small.pic
  }

  // ---- Is it on the screen yet? ----------------------------------------------------
  ready(v: Valley, waits: string): boolean {
    const [what, n] = waits.split(':')
    const known = this.seen(v, what, n)
    if (known !== null) return known
    const { crew, plan } = this
    const p = v.polluted!
    const joined = plan.rooms.filter((_, k) => crew.joined(k)).length
    switch (what) {
      case 'poison': return crew.foul.some((f) => f === 1)
      case 'rain': return this.wet > 0.4
      case 'water': return crew.workers.some((w) => w.working && w.job?.what === 'water')
      case 'plant': return p.patches?.[Number(n)].planted != null && crew.has(plantKey(Number(n), p.patches[Number(n)].planted!, 0))
      case 'rooted': return (p.patches?.[Number(n)].reach ?? 0) > 1.5
      case 'lost': return (p.patches?.[Number(n)].reach ?? 9) < plan.sites[Number(n)].size * 0.6
      case 'fallen': return crew.workers.some((w) => w.who === p.stray?.id && w.down)
      case 'burnt': return this.burnt > 0.5 && crew.foul.some((f, i) => !f && i >= TOP * W)
      case 'scrub': return crew.workers.some((w) => w.working && w.job?.what === 'scrub')
      case 'smog': return this.thick > 0.12
      case 'dark': return this.gloom > 0.4
      case 'wave': return this.high > 0.12
      case 'lava': return this.warm.some((k) => this.kind[k] === 1)
      case 'hole': return !!this.gap
      case 'mended': return crew.has(mendKey(Number(n)))
      case 'gush': return p.gush.some((g) => v.hour - g.from < 30)
      case 'deer': return this.beasts.some((b) => b.x > 0 && b.x < W)
      case 'bolt': return [...this.struck.values()].some((t) => t < 6)
      case 'roof': return p.roofs.some((o) => o.plot === Number(n) && !crew.has(roofKey(o.plot, o.hour)))
      case 'built': return progress(v) >= Number(n)
      case 'inside': return crew.workers.some((w) => !w.hidden && crew.indoors(v, w))
      case 'open': return crew.opened(Number(n))
      case 'wall': return crew.closed(Number(n))
      case 'joined': return n === 'all' ? joined === plan.rooms.length : crew.joined(Number(n))
      case 'lamps': return crew.has(lampKey(2))
      case 'burst': return this.jet > 0.3
      case 'washed': return !crew.foul.some((f) => f === 1)
      case 'raft': return crew.has(raftKey(0))
      case 'rich': return v.farms.some((_, k) => k >= plan.fields.length && crew.has(fieldKey(k, 0)))
    }
    return true
  }

  // ---- The ground ----------------------------------------------------------------
  /** Everything that decides how the ground looks is put into a word for each tile. Only tiles whose word has changed are painted again. */
  private ground(v: Valley, now: number) {
    if (now - this.looked < 220) return
    this.looked = now
    const { crew, plan } = this
    const p = v.polluted!
    const hour = crew.soft
    const word: string[] = new Array(N).fill('')
    const say = (x: number, y: number, r: number, s: string) => { for (let b = Math.max(TOP, y - r); b <= Math.min(H - 1, y + r); b++) for (let a = Math.max(0, x - r); a <= Math.min(W - 1, x + r); a++) word[at(a, b)] += s }
    const steps: number[][] = []
    const trail = (cells: Cell[], key: (k: number) => string, id: string) => cells.forEach(([x, y], k) => { if (!crew.has(key(k))) return; const j = k + 1 < cells.length && crew.has(key(k + 1)) ? k + 1 : k; const dirty = this.dirt(at(x, y)); steps.push([x + 0.5, y + 0.5, cells[j][0] + 0.5, cells[j][1] + 0.5, dirty]); say(x, y, 1, `t${id}.${k}${j > k}${dirty}`) })
    for (const h of v.houses) if (crew.house(houseKey(h.plot, h.since)) >= 0) trail(v.paths[h.plot], (k) => pathKey(h.plot, k), String(h.plot))
    v.roads.forEach((r, n) => trail(r, (k) => roadKey(n, k), `r${n}`))
    // Poison runs out of the furnace, and lava out of the ground, a tile at a time.
    const flows: number[][] = []
    const line = (cells: Cell[], shown: number, half: number, kind: number, id: string) => cells.forEach(([x, y], k) => {
      const q = Math.round(Math.max(0, Math.min(1, shown - k)) * 5) / 5
      if (!q) return
      const [a, b] = cells[Math.max(0, k - 1)]
      flows.push([a + 0.5, b + 0.5, a + 0.5 + (x - a) * q, b + 0.5 + (y - b) * q, half, kind])
      say(x, y, 1, `${id}${k}.${q}`)
    })
    line(plan.river, (hour - v.founded! - 58) / 2.5, 0.5, 0, 'O')
    p.flows.forEach((f, n) => { if (f.stop === null || hour < f.stop + 8) line(f.cells.map((i): Cell => [i % W, Math.floor(i / W)]), (hour - f.from) / f.pace, 0.46, 1, `L${n}.`) })
    const cold = p.flows.length ? lava(v, hour).cold : null
    // Water: tile by tile, whoever or whatever put it there.
    const water = new Set<number>()
    for (const c of plan.pond) water.add(at(...c))
    plan.rooms.forEach((r, k) => r.run.forEach((c, n) => { if (crew.has(runKey(k, n))) water.add(at(...c)) }))
    if (p.sunk < 8) for (let i = TOP * W; i < N; i++) if (pooled(v, i % W, Math.floor(i / W))) water.add(i)
    const lake = v.phase === 'after' && p.drains !== null
    const wave = Math.floor(now / 900) % 2
    const front = (k: number) => { const s = since(v, hour, this.front[k]); return s < -2 ? 'c' : s > 2 ? 'f' : String(Math.floor(hour / 1.5)) }
    const tended = plan.sites.map((s, k) => ({ ...s, ...p.patches?.[k] })).filter((s) => s.out && (s.reach ?? 0) > 0)
    const greens = p.gush.map((o) => ({ ...o, ...green(o, hour) })).filter((o) => o.reach > 0)
    const hole = p.hole && this.gap ? Math.round(Math.min(1, (hour - p.hole.hour) / 8) * 4) / 4 : 0
    let any = false
    for (let i = TOP * W; i < N; i++) {
      const [x, y] = [i % W, Math.floor(i / W)]
      const far = poison(v, x + 0.5, y + 0.5, hour, this.arrives[(y * 8 + 4) * GW + x * 8 + 4])
      const held = tended.find((s) => Math.hypot(x + 0.5 - s.x, (y + 0.5 - s.y) * 1.35) < s.reach! + 1.6)
      let key = this.brink.has(i) ? `B${far > 0}${front((y * 8 + 4) * GW + x * 8 + 4)}` : far > 1.6 ? 'F' : far < -2.4 ? 'C' : `E${Math.floor(hour / 1.5)}`
      if (hole && Math.abs(x + 0.5 - p.hole!.x) < 3.4 && Math.abs(y - plan.bubble.lobes[0].y) < 3.4) key = `H${hole}`
      if (key[0] !== 'F') key += `a${Math.round(this.parched((y * 8 + 4) * GW + x * 8 + 4) * 8)}`
      if (held) key += `q${held.reach!.toFixed(1)}`
      if (key[0] !== 'F') for (const o of greens) if (Math.hypot(x + 0.5 - o.x - 0.5, (y - o.y) * 1.35) < o.reach + 1) key += `g${Math.round(o.wilt * 10)}`
      if (p.washed) key += far < 0 ? 'w' : ''
      else if (v.phase === 'gold' && far < 1.6 && (this.arrives[(y * 8 + 4) * GW + x * 8 + 4] < 9e9 || v.rings > 1)) key += 'n'
      if (lake && plan.lake(x + 0.5, y + 0.5) < 1.2) key += `l${Math.round(p.sunk * 6)}`
      if (cold && cold[i] >= 0) key += `k${Math.min(8, Math.floor(cold[i] / DAY))}`
      const flood = water.has(i)
      if (flood) key = `W${[[1, 0], [-1, 0], [0, 1], [0, -1]].every(([a, b]) => y + b < TOP || y + b >= H || x + a < 0 || x + a >= W || water.has(at(x + a, y + b))) ? 'd' : 's'}`
      else key += word[i]
      if (key !== this.keys[i]) { this.keys[i] = key; any = true; this.tile(v, x, y, key, flood, hour, greens, steps, flows, hole, cold ? cold[i] : -1) }
      this.mark(v, i, flood, wave)
    }
    if (any) { this.warm = []; for (let k = 0; k < GW * GH; k++) if (this.deep[k] < 0) this.warm.push(k); this.flowed = -9; this.g2.putImageData(this.image, 0, 0) }
  }
  private tile(v: Valley, tx: number, ty: number, key: string, flood: boolean, hour: number, greens: { x: number; y: number; reach: number; wilt: number }[], steps: number[][], flows: number[][], hole: number, cold: number) {
    const { plan, toxic } = this
    const p = v.polluted!
    const beside = (s: number[]) => Math.min(s[0], s[2]) < tx + 1.6 && Math.max(s[0], s[2]) > tx - 0.6 && Math.min(s[1], s[3]) < ty + 1.6 && Math.max(s[1], s[3]) > ty - 0.6
    const [mySteps, myFlows] = [flood ? [] : steps.filter(beside), flood ? [] : flows.filter(beside)]
    const tone = Math.round((smooth('sn', tx, ty, 4) * 0.8 + noise('st', tx, ty) * 0.2) * 3) / 3
    const [sure, dirty] = [key[0] === 'C' || key[0] === 'F', key[0] === 'F']
    const [l] = plan.bubble.lobes
    const lakes = v.phase === 'after' && p.drains !== null && !flood
    const slab = cold >= 0 ? cold / DAY : 9
    for (let b = ty * 8; b < ty * 8 + 8; b++) for (let a = tx * 8; a < tx * 8 + 8; a++) {
      const k = b * GW + a
      const [x, y] = [(a + 0.5) / 8, (b + 0.5) / 8]
      this.deep[k] = 9
      let c: RGB
      if (flood) {
        c = key[1] === 'd' ? DEEP : SHALLOW
        const q = hash('wsp', a, b) % 46
        this.paint32[k] = pack(c, q < 3 ? 1.14 : q < 5 ? 0.86 : 1)
        continue
      }
      let foul = sure ? dirty : poison(v, x, y, hour, this.arrives[k]) > 0
      if (hole && !foul && Math.hypot(x - p.hole!.x, (y - l.y - 0.8) * 1.5) + (smooth('spill', x, y, 0.8) - 0.5) * 0.9 < 2.5 * hole) foul = true
      const trod = mySteps.find((s) => seg(x, y, s[0], s[1], s[2], s[3]) < 0.3 + (noise('tr', a >> 1, b >> 1) - 0.5) * 0.12)
      if (foul) {
        const e = Math.abs(((((smooth('rg', x, y, 2.4) * 4.6 + hash('rgx', tx >> 2) % 1) % 1) + 1) % 1) - 0.5) * 2
        c = trod ? (smooth('gp', x, y, 0.7) * 0.7 + noise('gq', a >> 1, b >> 1) * 0.3 < trod[4] / 8 ? toxic.color([104, 88, 74], toxic.where(x, y)) : noise('ps', a >> 1, b >> 1) > 0.8 ? [168, 136, 100] : [146, 114, 84]) : toxic.color(mix([44, 50, 44], [62, 72, 58], tone * 0.5 + (e > 0.5 ? 0.5 : 0)), Math.min(1, toxic.where(x, y) + (e > 0.5 ? 0.3 : 0)))
      } else {
        c = mix(GRASS[0], GRASS[1], tone)
        const g = greens.find((o) => Math.hypot(x - o.x - 0.5, (y - o.y - 0.5) * 1.35) < o.reach + 0.6)
        const fresh = !!g || !!p.washed || key.includes('n')
        if (fresh) {
          c = mix(c, FRESH, 0.62)
          if ((!g || g.wilt < 0.2) && hash('fz', a >> 1, b >> 1) % (p.washed ? 70 : g ? 26 : 44) === 0) c = BLOOMS[hash('fk', a >> 1, b >> 1) % 3]
        }
        if (g && g.wilt > 0.05) { const q = smooth('wl', x, y, 1.1) * 0.7 + noise('wm', a >> 1, b >> 1) * 0.3; c = mix(c, q < g.wilt * 0.8 ? [104, 86, 62] : [132, 122, 70], q < g.wilt * 1.25 ? 0.85 : 0.3 * g.wilt) }
        const dead = this.parched(k)
        if (dead > 0.02) { const q = smooth('dd', x, y, 1.1) * 0.75 + noise('de', a >> 1, b >> 1) * 0.25; c = q < dead * 0.95 ? (q < dead * 0.45 ? [84, 58, 42] : [112, 80, 52]) : mix(c, [148, 134, 68], Math.min(0.7, dead * 1.2)) }
        if (trod) c = noise('ps', a >> 1, b >> 1) > 0.8 ? [150, 122, 92] : [128, 100, 76]
        else if (!fresh && smooth('fl', x, y, 1.3) > 0.68 && hash('fw', a, b) % 13 === 0) c = BLOOMS[hash('fc', a >> 3, b >> 3) % 3]
        // Where a lake has been: mud at its edge, and then the richest ground there is.
        if (lakes) {
          const was = plan.lake(x, y)
          if (was < 0) { const e = was + p.sunk + (noise('ri', a >> 1, b >> 1) - 0.5) * 0.9; const n = noise('rj', a >> 1, b >> 1); c = e < 0.8 ? (n > 0.75 ? [92, 68, 52] : [74, 54, 44]) : e < 1.3 ? (n > 0.5 ? [74, 54, 44] : [66, 104, 48]) : n > 0.955 ? BLOOMS[hash('rk', a >> 1, b >> 1) % 3] : n > 0.6 ? [78, 128, 52] : [66, 112, 46] }
        }
      }
      if (slab < 9 && noise('worn', a >> 1, b >> 1) > (slab - 4) / 5) c = smooth('slab', x, y, 0.9) > 0.5 ? [46, 43, 55] : [32, 30, 40]
      const s = hash('sp', a, b) % 40
      if (s < 3) c = mix(c, [255, 235, 225], 0.08); else if (s < 6) c = mix(c, [0, 0, 0], 0.18)
      let [near, kind] = [9, 0]
      if (myFlows.length) {
        const wob = (smooth('wob', x, y, 1.3) - 0.5) * 0.5 + (noise('ed', a >> 1, b >> 1) - 0.5) * 0.1
        for (const f of myFlows) { if (!f[5] && !foul) continue; const d = seg(x, y, f[0], f[1], f[2], f[3]) - f[4] + wob; if (d < near) { near = d; kind = f[5] } }
        if (near >= 0 && near < 0.36) c = kind ? (near < 0.12 ? [122, 44, 32] : near < 0.24 ? [74, 38, 36] : mix(c, [46, 26, 34], 0.6)) : near < 0.12 ? mix(toxic.color([40, 46, 40], toxic.where(x, y)), [8, 4, 16], 0.55) : mix(c, mix(toxic.color([40, 46, 40], toxic.where(x, y)), toxic.hue.ooze, 0.22), 0.6)
      }
      this.deep[k] = near < 0 ? near : 9
      this.kind[k] = kind
      if (near < 0) { const f = myFlows[0]; this.run[k * 2] = Math.sign(Math.round((f[2] - f[0]) * 3)); this.run[k * 2 + 1] = Math.sign(Math.round((f[3] - f[1]) * 3)) || 1 }
      this.paint32[k] = pack(c)
    }
  }
  /** Tufts, fields, planks, ripples and rubble. */
  private mark(v: Valley, i: number, flood: boolean, wave: number) {
    const { crew } = this
    const [x, y] = [i % W, Math.floor(i / W)]
    const bad = this.foul(x, y) ? `x${this.dirt(i)}` : ''
    const own = this.fieldAt.get(i)
    let key = ''
    if (flood) key = `w${noise('rip', x, y) < 0.7 ? (x + y + wave) % 2 : ''}`
    else if (this.cover.has(i) && !crew.has(clearKey(i))) key = `rubble|${bad}`
    else if (own && crew.has(fieldKey(...own))) {
      const c = crop(v, v.farms[own[0]], own[1])
      key = `f${bad}|${c === 'dead' ? 'A0,2@OrYnRr' : c === 'weeds' ? 'A0,1@Gn' : typeof c === 'number' ? (c < 0.07 ? '' : c < 0.35 ? '=seedling' : c < 0.85 ? 'A0,1' : 'A0,2@GOYS') : ''}`
    } else if (this.beds.has(i) && crew.has(this.beds.get(i)!)) key = `f|${noise('bed', i) < 0.5 ? 'A0,2@GOYS' : 'A0,1'}`
    else if (!/[trOLk]/.test(this.keys[i].replace(/^E\d+/, ''))) { const n = noise('mk', x, y); key = n < 0.09 ? `p${bad}|A0,1` : n < 0.12 ? `p${bad}|T1,29@kG` : '' }
    const plank = this.boards.get(i)
    if (plank && crew.has(plank) && v.polluted!.sunk > 8) key += '+'
    if (key === (this.marks[i] ?? '')) return
    this.marks[i] = key
    const g = this.bg
    const [X, Y] = [x * 16, y * 16]
    g.clearRect(X, Y, 16, 16)
    const art = (name: string) => this.alive(name, x + 0.5, y + 0.5)
    const [head, name] = key.replace('+', '').split('|')
    if (head === 'rubble') { this.view.wreck(g, i, X, Y); this.recolor(g, X, Y, 16, 16, forged) }
    else if (head[0] === 'w' && head[1]) { g.globalAlpha = 0.6; g.drawImage(pic(`A${head[1]},4`), X, Y); g.globalAlpha = 1 }
    else if (head[0] === 'f') { g.fillStyle = 'rgb(70,50,44)'; g.fillRect(X, Y, 16, 16); g.drawImage(pic('T8,29'), X, Y); if (name) g.drawImage(pic(name), X, Y); if (bad) this.taint(g, X, Y, this.dirt(i)) }
    else if (head[0] === 'p') { g.globalAlpha = 0.55; g.drawImage(art(name), X, Y); g.globalAlpha = 1 }
    if (key.endsWith('+')) g.drawImage(pic('T4,26'), X, Y)
  }
  /** Which job puts vegetables, or planks, on each tile. */
  private beds = new Map<number, string>()
  private boards = new Map<number, string>()

  /** The mountains, in their own colors until the poison reaches the foot of them. */
  private range(v: Valley, g: CanvasRenderingContext2D) {
    // What a geyser washes clean down here makes no difference up there, until the last one.
    const bad = (x: number) => (v.polluted!.washed ? this.foul(x + 0.5, TOP + 0.5) : this.crew.soft - v.founded! > this.arrives[(TOP * 8 + 4) * GW + x * 8 + 8])
    if (!this.hills) {
      const [p, m] = canvas(PW, TOP * 16)
      for (let y = 0; y < 2; y++) for (let x = 0; x < W; x++) { m.fillStyle = 'rgb(20,18,26)'; m.fillRect(x * 16, y * 16, 16, 16); m.drawImage(pic(`T${7 + (x % 2)},${26 + (y % 2)}`), x * 16, y * 16) }
      m.fillStyle = 'rgb(58,60,70)'
      m.fillRect(0, 32, PW, 32)
      for (let x = 0; x < W; x += 2) { if ([8, 18, 24, 26, 28].includes(x)) continue; for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) m.drawImage(pic(`T${7 + a},${20 + b}`), (x + a) * 16, 32 + b * 16) }
      for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) m.drawImage(pic(`T${7 + a},${20 + b}`), 25 * 16 + a * 32, b * 32 + 2, 32, 32)
      const [q, s] = canvas(PW, TOP * 16)
      s.drawImage(p, 0, 0)
      const im = s.getImageData(0, 0, PW, TOP * 16)
      for (let y = 0; y < TOP * 16; y++) for (let x = 0; x < PW; x++) { const k = (y * PW + x) * 4; const c = this.toxic.color([im.data[k] * 0.8, im.data[k + 1] * 0.8, im.data[k + 2] * 0.8], this.toxic.where(x / 16, 5 + y / 64)); for (let n = 0; n < 3; n++) im.data[k + n] = Math.round(c[n]) }
      s.putImageData(im, 0, 0)
      this.hills = [p, q]
    }
    // A mountain is two tiles wide, and turns as one.
    for (let x = 0; x < W; x += 2) g.drawImage(this.hills[bad(x) ? 1 : 0], x * 16, 0, 32, TOP * 16, x * 16, 0, 32, TOP * 16)
  }

  // ---- One frame -------------------------------------------------------------------
  draw(v: Valley, now: number, dt: number, haste: number, slow: number) {
    const { view, crew, plan } = this
    const g = view.g
    crew.haste = haste
    crew.slow = slow
    crew.dark = view.dark
    if (v.empty !== null) for (const h of v.houses) if (h.worn) view.ruins.set(h.plot, h.worn)
    // Fields can turn up later here, where a lake has been.
    if (this.fieldAt.size !== v.farms.reduce((n, f) => n + f.cells.length, 0)) v.farms.forEach((f, n) => f.cells.forEach((c, k) => this.fieldAt.set(at(...c), [n, k])))
    if (!this.boards.size || this.of !== v) { this.of = v; this.beds = new Map(plan.rooms.flatMap((r, k) => r.bed.map((c, n) => [at(...c), bedKey(k, n)] as const))); this.boards = new Map(plan.rooms.flatMap((r, k) => crew.planks[k].map((n) => [at(...r.run[n]), plankKey(k, n)] as const))) }
    const t = now / 1000
    crew.update(v, dt)
    this.ease(v, dt)
    this.ground(v, now)
    this.flow(now)
    const jolt = this.shaking(v, t)
    g.save()
    if (jolt) g.translate(jolt, 0)
    g.imageSmoothingEnabled = false
    g.drawImage(this.low, 0, 0, PW, PH)
    g.drawImage(this.bits, 0, 0)
    this.range(v, g)
    if (this.high > 0) this.swell(v, now, g)
    view.flames.ground(v, dt)
    const frame = Math.floor(now / 260) % 2
    const starving = hunger(v)
    const queue: Queue = []
    const put = (name: string, x: number, y: number, z = 16) => { const p = this.look(name, x / 16 + 0.5, y / 16 + 0.9); queue.push({ y: y + z - 1, draw: () => g.drawImage(p, Math.round(x), Math.round(y), z, z) }) }
    this.crumble(v, queue, now, dt)
    this.growths(v, queue, dt)
    for (const h of v.houses) this.homestead(v, h, queue, frame, t, starving)
    this.rooms(v, queue)
    view.flames.feed(v, queue, t)
    this.yards(v, put)
    if (!pooled(v, ...plan.pot)) this.hearth(v, put, frame, starving)
    if (!pooled(v, plan.store.x, plan.store.y)) view.larder(v, queue)
    this.graves(v, put)
    this.kiln(v, queue, now)
    this.springs(v, queue, now)
    this.pillars(v, queue, t)
    this.animals(v, queue, dt)
    crew.workers.forEach((w, n) => this.person(v, w, n, queue, frame, t))
    this.shells(v, queue)
    if (this.jet > QUIET) this.last(v, queue, now)
    for (const q of queue.sort((a, b) => a.y - b.y)) q.draw()
    if (this.high > 0.02) this.splash(v, g)
    view.lost(v, dt, t)
    view.dusting(dt)
    view.rubble(v, dt)
    view.flames.air(v, t, dt)
    view.murder(v, t, dt, starving)
    view.sickness(v, now)
    this.weather(v, t, dt)
    if (this.jet > QUIET) this.giant.draw(g, now, true)
    g.restore()
    this.lights(v)
    view.nightfall(v, now)
  }
  private of: Valley | null = null

  /** Whatever changes by degrees, eased so that nothing snaps. */
  private ease(v: Valley, dt: number) {
    const p = v.polluted!
    const to = (a: number, b: number, s: number) => a + Math.max(-dt * s, Math.min(dt * s, b - a))
    this.burnt = to(this.burnt, p.burnt ?? 0, 0.3)
    this.wet = to(this.wet, raining(v) ? 1 : 0, 0.5)
    this.thick = to(this.thick, smoggy(v), 0.2)
    this.gloom = to(this.gloom, p.storm ? 1 : 0, 0.3)
    this.jet = to(this.jet, p.jet, 0.25)
    this.high = surge(v, this.crew.soft)
  }
  private shaking(v: Valley, t: number) {
    // When the old furnace comes down, and before the last geyser. Only a pixel.
    if (this.shake >= 0) this.shake = this.shake > 4 ? -1 : this.shake + 0.05
    const rumble = (v.phase === 'gold' && v.told.includes('rumble')) || (v.phase === 'flood' && this.jet < 0.4)
    return rumble ? Math.round(Math.sin(t * 23) * Math.max(0, Math.sin(t * 0.7)) * 0.9) : this.shake >= 0 && this.shake < 2.6 ? Math.round(Math.sin(this.shake * 26) * (1 - this.shake / 2.6) * 1.6) : 0
  }

  // ---- What stands on the ground -------------------------------------------------------
  /** Trees and bushes. Each shrinks away and comes up as something else when the ground under it changes. */
  private growths(v: Valley, queue: Queue, dt: number) {
    const { crew, plan } = this
    const g = this.view.g
    const washed = v.polluted!.washed > 0
    const covered = (x: number, y: number) => { const i = at(Math.floor(x), Math.min(H - 1, Math.floor(y))); return this.cover.has(i) || crew.hot[i] === 1 || crew.pool[i] === 1 || (washed && this.crew.rafts.some((c) => at(...c) === i)) || this.keys[i]?.includes('k') }
    const show = (k: number, x: number, y: number, want: string, size: number) => {
      const s = (this.wild[k] ??= { look: want, to: want, t: 1 })
      if (s.to !== want && s.t >= 1) { s.to = want; s.t = -1 }
      if (s.t < 1) { s.t = Math.min(1, s.t + (dt / TURN) * 2); if (s.t >= 0 && s.look !== s.to) s.look = s.to }
      const z = Math.round((size * (s.look === '=shroom' && size > 30 ? 1.8 : 1) * Math.abs(s.t)) / 2) * 2
      if (!s.look || z < 4) return
      const p = this.alive(s.look, x, y)
      queue.push({ y: y * 16, draw: () => { g.fillStyle = 'rgba(12,8,26,.34)'; g.fillRect(Math.round(x * 16 - z * 0.3), Math.round(y * 16) - 2, Math.round(z * 0.6), 3); g.drawImage(p, Math.round(x * 16 - z / 2), Math.round(y * 16 - z), z, z) } })
    }
    plan.growth.forEach((o, k) => {
      const bad = this.foul(o.x, o.y)
      const own = this.fieldAt.get(at(Math.floor(o.x), Math.min(H - 1, Math.floor(o.y))))
      const looks = bad ? TWISTED[o.look] : o.bush ? (crew.picked.has(k) ? 'A0,1' : 'T1,18') : washed ? LUSH[o.look] : HEALTHY[o.look]
      show(k, o.x, o.y, covered(o.x, o.y) || own ? '' : looks, o.bush && !bad ? 18 : o.size)
    })
    // A geyser wakes seeds that have been waiting, and in the end everything grows.
    this.late.forEach((o, n) => {
      const green0 = v.polluted!.gush.some((q) => { const { reach, wilt } = green(q, crew.soft); return Math.hypot(o.x - q.x - 0.5, (o.y - q.y - 0.5) * 1.35) < reach - 0.6 && wilt < 0.4 + o.turn * 0.5 && crew.soft - q.from > 6 + o.turn * 14 })
      const up = washed ? !this.foul(o.x, o.y) && (v.phase === 'after' || v.polluted!.washed > 12 + o.turn * 22) : n % 2 === 0 && green0
      show(1000 + n, o.x, o.y, up && !this.foul(o.x, o.y) && !covered(o.x, o.y) && !this.fieldAt.has(at(Math.floor(o.x), Math.min(H - 1, Math.floor(o.y)))) ? (washed ? LUSH : HEALTHY)[o.look] : '', washed ? o.size : 18)
    })
  }
  /** Where more could grow: anywhere out of everyone's way. */
  private seedlings(v: Valley) {
    const { plan } = this
    const out: PollutedView['late'] = []
    const shut = new Set([...v.plots.flatMap((p) => [...HOUSE, [0, 2], [1, 2]].map(([a, b]) => at(p.x + a, Math.min(H - 1, p.y + b)))), ...v.paths.flat().map((c) => at(...c)), ...v.graves.map((c) => at(...c)), ...plan.pond.map((c) => at(...c)), ...plan.rooms.flatMap((r) => [...r.run, ...r.bed, ...r.homes.flatMap(([x, y]) => [...HOUSE, [0, 2]].map(([a, b]): Cell => [x + a, y + b]))]).map((c) => at(...c)), ...plan.gate.map((c) => at(...c))])
    for (let k = 0; k < 4000 && out.length < 110; k++) {
      const [x, y] = [0.5 + noise(v.seed, 'ca', k) * (W - 1), TOP + 1 + noise(v.seed, 'cb', k) * (H - TOP - 1.2)]
      if (shut.has(at(Math.floor(x), Math.floor(y))) || Math.abs(rim(plan.bubble, x, y) - 1) < 0.09 || [...plan.growth, ...out].some((o) => Math.hypot(o.x - x, (o.y - y) * 1.4) < 1.3)) continue
      out.push({ x, y, size: 22 + (k % 3) * 5, look: k % 4, turn: noise(v.seed, 'cc', k) })
    }
    return out
  }
  private homestead(v: Valley, h: House, queue: Queue, frame: number, t: number, starving: number) {
    const { view, crew } = this
    const g = view.g
    const p = v.plots[h.plot]
    if (pooled(v, p.x, p.y + 1) && crew.house(houseKey(h.plot, h.since)) === 1) { this.drowned(queue, p.x, p.y); return }
    // Left to the poison, it's a ruin until somebody has been and mended it.
    if (h.worn) view.ruins.set(h.plot, h.worn)
    view.house(v, h, queue, frame, t, starving)
    const hole = v.polluted!.roofs.find((o) => o.plot === h.plot && o.hour > h.since && !crew.has(roofKey(o.plot, o.hour)))
    if (!hole || h.worn || h.burning !== undefined) return
    const o = this.toxic.hue.ooze
    queue.push({ y: p.y * 16 + 31.8, draw: () => {
      for (let k = 0; k < 3; k++) {
        const [x, y] = [Math.round(p.x * 16 + 7 + k * 6 + noise('hx', h.plot, k) * 3), Math.round(p.y * 16 + 5 + noise('hy', h.plot, k) * 7)]
        g.fillStyle = 'rgb(16,8,28)'
        g.fillRect(x, y, 4, 3)
        for (let q = 0; q < 4; q++) { const s = (t * 0.3 + q / 4 + k * 0.3) % 1; g.fillStyle = `rgba(${o.join()},${0.55 * (1 - s)})`; g.fillRect(x + (q % 2), Math.round(y - 2 - s * 16), 3, 3) }
      }
    } })
  }
  /** A roof seen through the water. */
  private drowned(queue: Queue, x: number, y: number) { const g = this.view.g; queue.push({ y: 1, draw: () => { g.globalAlpha = 0.34; g.drawImage(pic('T5,4@OBYBRbrb'), x * 16, y * 16, 32, 32); g.globalAlpha = 1 } }) }
  /** The houses in the rooms, planks, rafts, and lanterns along the lanes. */
  private rooms(v: Valley, queue: Queue) {
    const { view, crew, plan } = this
    const g = view.g
    plan.rooms.forEach((r, k) => r.homes.forEach(([x, y], n) => {
      const up = crew.house(homeKey(k, n))
      if (up < 0) return
      if (pooled(v, x, y + 1)) { this.drowned(queue, x, y); return }
      const lit = up === 1 && view.dark > 0.2 && view.lit(hash('home', k, n) % 997)
      if (lit) view.lamp(x * 16 + 16, y * 16 + 26, 34, 0.8)
      queue.push({ y: y * 16 + 31, draw: () => {
        g.fillStyle = 'rgba(4,3,3,.28)'
        g.fillRect(x * 16 + 2, y * 16 + 28, 30, 5)
        g.drawImage(pic(up < 0.5 ? 'T6,28' : up < 1 ? 'T2,2' : ROOFS[(k * 2 + n + 1) % 4]), x * 16, y * 16, 32, 32)
        if (lit) { g.fillStyle = css('O'); g.fillRect(x * 16 + 10, y * 16 + 20, 11, 8); g.fillStyle = css('S'); g.fillRect(x * 16 + 12, y * 16 + 22, 7, 6) }
      } })
    }))
    // Seedlings, until the grass has spread over them.
    v.polluted!.patches?.forEach((o, k) => { if (o.planted !== null && o.reach < 2.4) seedbed(v, k).forEach(([x, y], n) => { if (crew.has(plantKey(k, o.planted!, n))) queue.push({ y: y * 16 + 12, draw: () => { g.fillStyle = 'rgb(84,60,44)'; g.fillRect(x * 16 + 2, y * 16 + 9, 12, 5); g.fillStyle = 'rgb(62,44,34)'; g.fillRect(x * 16 + 4, y * 16 + 12, 9, 2); g.drawImage(pic('=seedling'), x * 16, y * 16 - 2) } }) }) })
    crew.rafts.forEach(([x, y], k) => { if (crew.has(raftKey(k))) queue.push({ y: y * 16 + 1, draw: () => { g.fillStyle = 'rgba(8,12,40,.55)'; g.fillRect(x * 16, y * 16 + 14, 16, 4); g.drawImage(pic('T4,26'), x * 16, y * 16) } }) })
    crew.posts.forEach(([x, y], k) => {
      if (!crew.has(lampKey(k)) || pooled(v, x, y)) return
      const [X, Y] = [x * 16 + 13, y * 16 + 14]
      if (view.dark > 0.1) view.lamp(X, Y - 6, 30, 0.85)
      queue.push({ y: Y, draw: () => { g.fillStyle = 'rgb(66,48,44)'; g.fillRect(X, Y - 6, 1, 7); g.fillStyle = view.dark > 0.2 ? 'rgb(255,226,140)' : 'rgb(214,150,74)'; g.fillRect(X - 1, Y - 10, 3, 4); g.fillStyle = 'rgb(66,48,44)'; g.fillRect(X - 1, Y - 11, 3, 1) } })
    })
  }
  private kiln(v: Valley, queue: Queue, now: number) {
    const t = now / 1000
    const g = this.view.g
    const lit = v.phase === 'build' || (v.phase === 'gold' && this.crew.raising() >= 0)
    const smoke = (x: number, y: number) => { for (let k = 0; k < 7; k++) { const q = (t * 0.12 + k / 7) % 1; const z = 3 + Math.round(q * 5) * 2; g.fillStyle = `rgba(150,140,156,${0.45 * (1 - q) * Math.min(1, q * 5)})`; g.fillRect(Math.round((x + q * 12 + Math.sin(q * 5 + k) * 3 - z / 2) / 2) * 2, Math.round((y - q * 34) / 2) * 2, z, Math.round(z * 0.7)) } }
    if (this.crew.has(KILN)) {
      const [x, y] = this.plan.kiln
      if (pooled(v, x, y)) return
      const p = pic(`=kiln${lit ? '' : '@OkSkRkWk'}`)
      queue.push({ y: y * 16 + 14, draw: () => { g.fillStyle = 'rgba(4,3,3,.3)'; g.fillRect(x * 16 - 1, y * 16 + 11, 20, 4); g.drawImage(p, x * 16 - 3, y * 16 - 8, 22, 22) } })
      if (lit) { this.view.lamp(x * 16 + 8, y * 16 + 6, 46, 0.9); queue.push({ y: 980, draw: () => smoke(x * 16 + 9, y * 16 - 6) }) }
    }
    if (v.fell !== null) return
    // The old furnace never went out. Poison runs from its door.
    const [x, y] = [v.old!.x * 16 + 72, v.old!.y * 16]
    // The same as the river it feeds, a block at a time, down from the dark of the doorway.
    const down = Math.round(Math.max(0, Math.min(1, (this.crew.soft - v.founded! - 46) / 12)) * 18)
    const run = Math.floor(now / 1100)
    const ink = this.ooze.map((c) => `rgb(${c & 255},${(c >> 8) & 255},${(c >> 16) & 255})`)
    if (down) queue.push({ y: y + 90, draw: () => { for (let b = 0; b < down; b++) for (let a = -5; a < 5; a++) {
      const n = this.plate((a + 64) & 127, (b - (run >> 1)) & 127)
      g.fillStyle = ink[(a === -5 || a === 4) && b < 15 ? 0 : n > 0.61 ? 1 : n > 0.53 ? 2 : n < 0.4 ? 3 : 4]
      g.fillRect(x + a * 2, y + 66 + b * 2, 2, 2)
      if (b < 3) { g.fillStyle = `rgba(14,10,22,${0.6 - b * 0.2})`; g.fillRect(x + a * 2, y + 66 + b * 2, 2, 2) }
    } } })
    queue.push({ y: 979, draw: () => { for (let k = 0; k < 22; k++) { const q = (t * 0.045 + noise('fq', k)) % 1; const z = Math.round((6 + q * 26) / 2) * 2; g.fillStyle = `rgba(${mix(this.toxic.hue.a[1], this.toxic.hue.a[2], noise('fc', k) * 0.7).map(Math.round).join()},${0.55 * (1 - q) * Math.min(1, q * 8)})`; g.fillRect(Math.round((x + (50 + noise('fl', k) * 60) * q * q + (noise('fx', k) - 0.5) * (18 + q * 40) - z / 2) / 2) * 2, Math.round((y + 4 - q * 110 - z / 2) / 2) * 2, z, Math.round(z * 0.8)) } } })
    this.view.lamp(x, y + 82, 60, 0.7)
  }
  /** The pack's own spring where water comes up quietly, and a geyser where it doesn't. */
  private springs(v: Valley, queue: Queue, now: number) {
    const { crew, plan } = this
    const g = this.view.g
    const p = v.polluted!
    const calm = (x: number, y: number, z: number) => queue.push({ y: y * 16 + 12, draw: () => g.drawImage(pic('A0,13'), Math.round(x * 16 + 8 - z / 2), Math.round(y * 16 + 14 - z), z, z) })
    const spout = (x: number, y: number, up: number, wide: number) => { if (up < 1.2) calm(x, y, 32); else queue.push({ y: y * 16 + 12, draw: () => geyser(g, x * 16 + 8, y * 16 + 11, up, wide, now) }) }
    const still = v.phase === 'flood' || v.phase === 'after'
    if (still && this.jet > 0.02 && this.jet <= QUIET) spout(...plan.spring, 1 + this.jet * 17, 0.5 + this.jet * 8)
    else if (this.jet <= 0.02) calm(...plan.spring, 36)
    plan.rooms.forEach((r, k) => {
      if (!crew.opened(k) || (still && this.jet > 0.1)) return
      const under = crew.glazed(k) === 1
      if (pooled(v, ...r.spring) && still) return
      spout(...r.spring, under ? 1 : crew.closed(k) ? 2.6 : 4, under ? 1 : crew.closed(k) ? 1.3 : 2)
    })
    for (const o of p.gush) {
      const age = crew.soft - o.from
      if (age < 0) continue
      const power = Math.min(1, age / 1.5) * Math.max(0, Math.min(1, (24 + o.size * 3 - age) / 6))
      const { reach } = green(o, crew.soft)
      if (power > 0.05) spout(o.x, o.y, (o.size * 1.05 + 0.6) * power, (o.size * 0.5 + 0.3) * power)
      else if (reach > 0.5) calm(o.x, o.y, 24)
    }
  }
  private last(v: Valley, queue: Queue, now: number) {
    const [l] = this.plan.bubble.lobes
    const [sx, sy] = this.plan.spring
    const glass = v.phase === 'flood' && this.gap ? { over: (x: number, y: number) => this.main.over(x, y), spot: (k: number) => this.main.spot(k), hole: (x: number, y: number) => this.gap!(x, y) > 0 } : null
    this.giant.make([sx * 16 + 8, sy * 16 + 12], [Math.round(l.x * 16), Math.round((l.y - l.h + 0.4) * 16)], this.jet, glass, PW, PH)
    queue.push({ y: sy * 16 + 12, draw: () => this.giant.draw(this.view.g, now, false) })
  }

  // ---- People and animals ------------------------------------------------------------
  /** Up a ladder at the glass, or on the ground with a dark line around them if they're out in the poison. */
  protected person(v: Valley, w: Walker, n: number, queue: Queue, frame: number, t: number) {
    const spot = w.working && !w.path.length ? w.job?.perch : undefined
    if (spot && !w.hidden) {
      const g = this.view.g
      const [x, y] = [Math.round(spot[0]) - 8, Math.round(spot[1])]
      const foot = Math.min(PH, Math.round(w.y * 16 + 12))
      queue.push({ y: this.main.foot * 16 + 5, draw: () => {
        for (let b = y + 8; b < foot; b += 16) g.drawImage(pic('T6,28'), 0, 0, 16, Math.min(16, foot - b), x, b, 16, Math.min(16, foot - b))
        g.drawImage(this.outlined(`C${3 + ((frame + n) % 2)},${w.look}`), x - 1, y - 8)
        if (w.load === 'glass') g.drawImage(pic('T0,30@BIbB'), x + 9, y - 9, 9, 9)
      } })
      return
    }
    super.person(v, w, n, queue, frame, t)
  }
  /** How sick somebody looks, from 0 to 1, whether it's the poison or a fever. */
  private illness(w: Walker) { return w.ill || w.down ? 1 : this.crew.poisoned(w.who) }
  /** Whoever is sick glows, softly, more the sicker they are. It swells and sinks slowly. */
  private glow(w: Walker, x: number, y: number) {
    const bad = this.illness(w)
    if (bad < 0.12) return
    const g = this.view.g
    const swell = 0.8 + 0.2 * Math.sin(this.last0 / 900 + w.who)
    const [X, Y] = [x + 8, y + 9]
    for (const [r, a] of [[16, 0.12], [13, 0.2], [10, 0.28], [6, 0.34]]) {
      g.fillStyle = `rgba(168,255,72,${a * swell * (0.45 + bad * 0.55)})`
      for (let b = -r; b < r; b += 2) { const half = Math.round(Math.sqrt(r * r - b * b) / 2) * 2; g.fillRect(X - half, Y + b, half * 2, 2) }
    }
    if (this.view.dark > 0.1) this.view.lamp(X, Y, 20 * bad + 8, 0.5 * bad)
  }
  protected carries(w: Walker, x: number, y: number) {
    const g = this.view.g
    const [X, Y] = [Math.round(x), Math.round(y)]
    const t = this.last0 / 1000
    const j = w.working ? w.job?.what : ''
    if (j === 'water') {
      g.fillStyle = 'rgb(110,154,236)'
      for (let k = 0; k < 6; k++) { const q = (t * 1.6 + k / 6) % 1; g.fillRect(X + 12 + Math.round(q * 6), Y - 1 + Math.round(q * q * 15), 2, 2) }
      g.fillStyle = 'rgb(214,234,255)'
      g.fillRect(X + 16 + (Math.floor(t * 3) % 3), Y + 14, 2, 1)
    }
    const bad = this.illness(w)
    // Color comes back a little at a time.
    if (j === 'rest' || bad > 0.25) for (let k = 0; k < 4; k++) {
      const q = (t * 0.4 + k / 4 + w.who * 0.21) % 1
      g.fillStyle = j === 'rest' ? `rgba(250,250,214,${1 - q})` : `rgba(196,250,96,${1 - q})`
      g.fillRect(Math.round(X + 7 + Math.sin(q * 6 + k * 2) * 6), Math.round(Y + 4 - q * 18), 2, 2)
    }
  }
  protected figure(plain: string, w: Walker, x: number, y: number) {
    const bad = this.illness(w)
    const name = plain.split('@')[0] + SICKLY[bad > 0.55 ? 3 : bad > 0.3 ? 2 : bad > 0.12 ? 1 : 0]
    this.glow(w, x, y)
    if (this.foul(w.x + 0.5, w.y + 0.8)) this.view.g.drawImage(this.outlined(name), x - 1, y - 1); else super.figure(name, w, x, y)
  }
  private outlined(name: string): Pic {
    let p = this.outlines.get(name)
    if (p) return p
    const [k, kg] = canvas(16, 16)
    kg.drawImage(pic(name), 0, 0)
    kg.globalCompositeOperation = 'source-in'
    kg.fillStyle = 'rgb(14,8,26)'
    kg.fillRect(0, 0, 16, 16)
    let g: CanvasRenderingContext2D;
    [p, g] = canvas(18, 18)
    for (const [a, b] of [[0, 1], [2, 1], [1, 0], [1, 2]]) g.drawImage(k, a, b)
    g.drawImage(pic(name), 1, 1)
    this.outlines.set(name, p)
    return p
  }
  /** Deer keep to the woods. In time, the ones out there aren't quite deer any more. */
  private animals(v: Valley, queue: Queue, dt: number) {
    const g = this.view.g
    const { crew } = this
    const odd = v.hour - v.founded! > 17 * DAY
    const free = (x: number, y: number) => { const i = at(Math.max(0, Math.min(W - 1, Math.floor(x))), Math.max(TOP, Math.min(H - 1, Math.floor(y)))); return x > 0.5 && x < W - 1 && y > TOP + 1 && y < H - 0.3 && crew.foot[i] === 1 && rim(this.plan.bubble, x, y) > 1.12 && !this.cover.has(i) }
    while (this.beasts.length < 3) { const n = this.beasts.length; this.beasts.push({ x: n % 2 ? W + 1 : -1, y: TOP + 3 + noise(v.seed, 'by', n) * 12, to: null, rest: n * 5 + 1, n }) }
    for (const b of this.beasts) {
      b.rest -= dt
      if (!b.to && b.rest <= 0) for (let k = 0; k < 8 && !b.to; k++) {
        const [x, y] = [b.x < 0 || b.x > W ? (b.x < 0 ? 2 : W - 2) + (noise('ax', this.last0, k, b.n) - 0.5) * 2 : b.x + (noise('ax', this.last0, k, b.n) - 0.5) * 9, b.y + (noise('ay', this.last0, k, b.n) - 0.5) * 5]
        const long = Math.max(1, Math.hypot(x - b.x, y - b.y) * 2)
        if (free(x, y) && Array.from({ length: Math.ceil(long) }, (_, q) => q / long).every((q) => { const px = b.x + (x - b.x) * q; return px < 0.6 || px > W - 1 || free(px, b.y + (y - b.y) * q) })) b.to = [x, y]
      }
      if (b.rest < -3 && !b.to) b.rest = 3
      if (b.to) {
        const far = Math.hypot(b.to[0] - b.x, b.to[1] - b.y)
        const step = dt * 0.9
        if (far <= step) { [b.x, b.y] = b.to; b.to = null; b.rest = 5 + noise('graze', this.last0, b.n) * 14 } else { b.x += ((b.to[0] - b.x) / far) * step; b.y += ((b.to[1] - b.y) / far) * step }
      }
      if (this.high > 0 && !free(b.x, b.y)) { b.to = null; b.rest = 4 }
      if (b.x < -0.8 || b.x > W + 0.4 || (this.high > 0.1 && !free(b.x, b.y)) || crew.pool[at(Math.max(0, Math.min(W - 1, Math.floor(b.x))), Math.min(H - 1, Math.floor(b.y)))]) continue
      const foul = this.foul(b.x, b.y)
      const [x, y, hop] = [Math.round(b.x * 16) - 11, Math.round(b.y * 16) - 20, b.to ? Math.floor(this.last0 / 260 + b.n) % 2 : 0]
      const p = this.alive(foul && odd ? '=deer2' : 'T7,4', b.x, b.y)
      queue.push({ y: b.y * 16, draw: () => { g.fillStyle = 'rgba(12,8,26,.34)'; g.fillRect(x + 4, y + 18, 14, 3); g.drawImage(p, x, y - hop, 22, 22) } })
    }
    this.last0 += dt * 1000
  }
  private last0 = 0

  // ---- Smoke, and what falls from the sky ------------------------------------------------
  /** One puff, lit from above: 0 is gray, 1 the color of poison, 2 the color of the land, and 3 a thundercloud. */
  private puff(kind: number, r: number): Pic {
    const key = `${kind}|${r}`
    let p = this.puffs.get(key)
    if (p) return p
    const { a, b, ooze } = this.toxic.hue
    const base = kind === 0 ? [112, 98, 116] : kind === 3 ? mix(a[1], b[1], 0.5) : kind === 1 ? mix(ooze, [255, 255, 255], 0.06) : mix(a[2], [255, 255, 255], 0.08)
    const cols = [mix(base, [255, 255, 255], kind ? 0.3 : 0.18), base, mix(base, a[1], 0.4), mix(base, a[1], 0.62)]
    let g: CanvasRenderingContext2D;
    [p, g] = canvas(r * 2 + 4, r * 2 + 4)
    for (let y = -r; y < r; y += 2) for (let x = -r; x < r; x += 2) {
      const e = Math.hypot((x + 1) / r, (y + 1) / (y < 0 ? r * 0.9 : r * 0.66)) + (noise('pf', r, x + 40, y + 40) - 0.5) * 0.1
      if (e > 1) continue
      const c = y > r * 0.42 ? cols[3] : y > r * 0.2 ? cols[2] : y < -r * 0.1 && e > 0.72 ? cols[0] : cols[1]
      g.fillStyle = `rgb(${c.map(Math.round).join()})`
      g.fillRect(x + r + 2, y + r + 2, 2, 2)
    }
    this.puffs.set(key, p)
    return p
  }
  /** Smoke comes up through cracks in the ground: a few at a time, each for a day or so, and never the same ones for long. */
  private pillars(v: Valley, queue: Queue, t: number) {
    const g = this.view.g
    const { crew } = this
    const hour = crew.soft
    const slots = v.phase === 'flood' || v.phase === 'after' ? 0 : 3
    this.vents = []
    for (let n = 0; n < slots; n++) {
      const long = 46 + n * 17
      const turn = Math.floor((hour + n * 31) / long)
      const part = ((hour + n * 31) / long) % 1
      const power = Math.min(1, part / 0.18, (0.86 - part) / 0.2) * (0.45 + noise(v.seed, 'strong', n, turn) * 0.55)
      if (power <= 0.04) continue
      for (let k = 0; k < 12; k++) {
        const [x, y] = [1.5 + noise(v.seed, 'vx', n, turn, k) * (W - 4), TOP + 3 + noise(v.seed, 'vy', n, turn, k) * (H - TOP - 4)]
        const i = at(Math.floor(x), Math.floor(y))
        if (!crew.foul[i] || rim(this.plan.bubble, x, y) < 1.25 || v.standing.some((o) => ring(o, Math.floor(x), Math.floor(y)) < 2) || v.houses.some((h) => Math.abs(v.plots[h.plot].x + 1 - x) < 2 && Math.abs(v.plots[h.plot].y + 1 - y) < 2.4) || this.boardsNear(i) || this.vents.some((o) => Math.hypot(o.x - x, o.y - y) < 7) || (progress(v) > WALL && [2, 4, 6].some((q) => this.main.over(x, y - q)))) continue
        this.vents.push({ x, y, power, kind: [0, 1, 2, 0][hash(v.seed, 'kind', n, turn) % 4], id: n * 7 + turn })
        break
      }
    }
    for (const o of this.vents) {
      const [X, Y] = [Math.round(o.x * 16), Math.round(o.y * 16)]
      const { a, ooze } = this.toxic.hue
      const glow = o.kind === 0 ? [176, 150, 160] : o.kind === 1 ? ooze : a[2]
      queue.push({ y: Y - 4, draw: () => { for (let b = -4; b <= 4; b++) for (let c = -8; c <= 8; c++) { const e = Math.hypot(c / 8, b / 4) + (noise('vt', o.id, c + 9, b + 5) - 0.5) * 0.3; if (e > 1) continue; g.fillStyle = `rgb(${(e > 0.62 ? mix(a[1], [30, 18, 40], 0.45) : e > 0.4 ? glow.map((q) => q * 0.8) : [14, 8, 20]).map(Math.round).join()})`; g.fillRect(X + c, Y + b, 1, 1) } } })
      queue.push({ y: Y, draw: () => {
        const many = Math.round(6 + o.power * 12)
        const move = (t * 0.55) % 1
        for (let k = many - 1; k >= 0; k--) {
          const q = (k + move) / 18
          const r = Math.max(2, Math.round((4.8 + q * 15) * (0.55 + o.power * 0.6)))
          const id = k - Math.floor(t * 0.55)
          const fade = Math.min(1, (many - k - move) / 5) * (o.kind ? 0.84 : 0.78) * Math.min(1, (k + move) * 2)
          if (fade <= 0) continue
          g.globalAlpha = fade
          g.drawImage(this.puff(o.kind, r), Math.round((X + (q * q * 3.4 + (noise('pl', o.id, id + 9000) - 0.5) * (0.25 + q * 0.9)) * 16) / 2) * 2 - r - 2, Math.round((Y - 4 - (k + move) * 6.7) / 2) * 2 - r - 2)
        }
        g.globalAlpha = 1
      } })
    }
  }
  private boardsNear(i: number) { return this.crew.pool[i] === 1 || !this.crew.foot[i] }

  private weather(v: Valley, t: number, dt: number) {
    const g = this.view.g
    const { crew } = this
    const o = this.toxic.hue.ooze
    if (this.thick > 0.01) this.smother(v, t)
    if (this.gloom > 0.01) {
      this.outdoors(v, (q) => { q.fillStyle = `rgba(8,6,26,${0.42 * this.gloom})`; q.fillRect(0, 0, PW, PH) })
      // Clouds along the top, heavy and slow.
      g.globalAlpha = Math.min(1, this.gloom * 1.2)
      for (let k = 0; k < 26; k++) { const r = 26 + (k % 4) * 6; const x = ((noise('cx', k) * (PW + 120) + t * (3 + (k % 3))) % (PW + 120)) - 60; g.drawImage(this.puff(3, r), Math.round(x) - r, Math.round(noise('cy', k) * 34 - 30 * (1 - this.gloom)) - r) }
      g.globalAlpha = 1
    }
    const heavy = Math.max(this.wet, this.gloom * 0.9)
    if (heavy > 0.02) {
      const drops = Math.round(230 * heavy)
      g.fillStyle = `rgba(${o.join()},.75)`
      for (let k = 0; k < drops; k++) {
        const y = (t * (210 + (k % 5) * 26) + k * 71) % (PH + 20)
        const x = (k * 97 - y * 0.3 + PW * 2) % PW
        const n = 4 + (k % 3) * 2
        if (y < 20 || (progress(v) >= 1 && this.gap === null && this.main.over(x / 16, (y + n * 2) / 16))) continue
        g.fillRect(Math.round(x), Math.round(y), 1, n)
        g.fillRect(Math.round(x) - 1, Math.round(y) + n, 1, n)
      }
      // Where it lands on something green, it hisses.
      if (this.wet > 0.3) for (let k = 0; k < 90; k++) {
        const turn = t * 0.7 + noise('sz', k)
        const [q, id] = [turn % 1, Math.floor(turn)]
        const [x, y] = [noise('sx', k, id) * W, TOP + 0.5 + noise('sy', k, id) * (H - TOP - 0.6)]
        if (this.foul(x, y) || crew.pool[at(Math.floor(x), Math.floor(y))] || (sealed(v) && this.main.over(x, y))) continue
        const [X, Y] = [Math.round(x * 8) * 2, Math.round(y * 8) * 2]
        if (q < 0.35) { g.fillStyle = `rgb(${o.join()})`; g.fillRect(X, Y, 4, 2) }
        g.fillStyle = `rgba(232,226,206,${0.5 * (1 - q)})`
        for (let n = 0; n < 3; n++) g.fillRect(X + Math.round(Math.sin(q * 6 + n * 2) * 1.5) * 2, Y - 2 - Math.round(q * 7 + n * 2) * 2, 4 - (n >> 1) * 2, 2)
      }
      // On the glass it runs down.
      if (progress(v) > 0.7) for (let k = 0; k < 40 * heavy; k++) {
        const [x, y0] = [noise('gx', k) * W, (noise('gy', k) * H + t * (0.5 + noise('gs', k) * 0.5)) % H]
        for (let q = 0; q < 7; q++) { const y = y0 + q / 8; if (!this.main.over(x, y)) continue; g.fillStyle = `rgba(${o.join()},${0.2 + q * 0.09})`; g.fillRect(Math.round(x * 8) * 2, Math.round(y * 8) * 2, 2, 2) }
      }
    }
    const s = v.polluted!.storm
    for (const b of s?.bolts ?? []) {
      if (crew.soft < b.hour && v.hour < b.hour + 1) continue
      const age = (this.struck.get(b.hour) ?? -dt) + dt
      this.struck.set(b.hour, age)
      if (age < 5) this.bolt(b.i, b.hour, age, t)
    }
    if (!s && this.gloom < 0.05) this.struck.clear()
  }
  /** One stroke. It comes up quickly and dies away over a second or two, and never flickers. */
  private bolt(i: number, id: number, age: number, t: number) {
    const g = this.view.g
    const [tx, ty] = [(i % W) + 0.5, Math.floor(i / W) + 0.8]
    const a = Math.min(1, age / 0.25) * Math.max(0, 1 - (age - 0.4) / 1.6)
    if (a > 0) {
      const c = mix(this.toxic.hue.b[2], [255, 255, 255], 0.35).map(Math.round).join()
      for (let k = 5; k > 0; k--) { g.fillStyle = `rgba(${c},${0.07 * a})`; g.fillRect(Math.round(tx * 16 - k * 18), Math.round(ty * 16 - k * 13), k * 36, k * 26) }
      let [x, y] = [tx + (noise('bx', id) - 0.5) * 5, 2.4]
      const steps = 8
      for (let k = 0; k < steps; k++) {
        const q = (k + 1) / steps
        const [u, w] = [x + (tx - x) * (1 / (steps - k)) + (k < steps - 1 ? (noise('bj', id, k) - 0.5) * 2.4 : 0), 2.4 + (ty - 2.4) * q]
        const n = Math.ceil(Math.hypot(u - x, w - y) * 8)
        for (const [z, col] of [[6, `rgba(255,255,255,${0.3 * a})`], [2, `rgba(255,252,240,${a})`]] as const) { g.fillStyle = col; for (let m = 0; m <= n; m++) g.fillRect(Math.round((x + ((u - x) * m) / n) * 8) * 2 - z / 2, Math.round((y + ((w - y) * m) / n) * 8) * 2, z, 2) }
        x = u
        y = w
      }
      this.view.lamp(tx * 16, ty * 16, 90 * a, a)
    }
    g.globalAlpha = Math.max(0, Math.min(1, age * 2, (5 - age) / 1.5))
    g.drawImage(pic(`A${Math.floor(t * 3) % 2},18`), Math.round(tx * 16) - 8, Math.round(ty * 16) - 16)
    g.globalAlpha = 1
  }
  /** Draws something over everything but what's under finished glass. */
  private outdoors(v: Valley, draw: (g: CanvasRenderingContext2D) => void) {
    if (progress(v) < 1 || this.gap) { draw(this.view.g); return }
    const key = `${v.seed}|${this.lobes().length}`
    if (this.mask?.key !== key) this.mask = { key, pic: this.main.mask() }
    this.air ??= (([p, g]) => ({ pic: p, g }))(canvas(PW, PH))
    const q = this.air.g
    q.globalCompositeOperation = 'source-over'
    q.clearRect(0, 0, PW, PH)
    draw(q)
    q.globalCompositeOperation = 'destination-out'
    q.drawImage(this.mask.pic, 0, 0, PW, PH)
    q.globalCompositeOperation = 'source-over'
    this.view.g.drawImage(this.air.pic, 0, 0)
  }
  /** Two thin sheets of smog, one behind the other. They roll in from the left and keep sliding over each other, so it's never still, and the town shows through. */
  private smother(v: Valley, t: number) {
    this.haze ??= [0, 1].map((n) => this.sheet(n))
    const s = v.polluted!.smog
    const leaves = !s || v.hour > s.peak + (s.to - s.peak) * 0.6
    const x = leaves ? -PW * 0.3 + (1 - this.thick) * PW * 1.35 : -PW * 1.6 + this.thick * PW * 1.3
    this.outdoors(v, (g) => this.haze!.forEach((p, n) => g.drawImage(p, Math.round((x + Math.sin(t * (n ? 0.045 : 0.07) + n * 2.4) * (n ? 74 : 48)) / 2) * 2, Math.round(Math.sin(t * 0.11 + n * 2) * 3) * 2, PW * 1.6, PH)))
  }
  /** One sheet, in blocks: thin all over, thicker in long banks, and torn at both ends. */
  private sheet(n: number): Pic {
    const [w, h] = [Math.round(GW * 1.6), GH]
    const [p, g] = canvas(w, h)
    const im = g.createImageData(w, h)
    const d = new Uint32Array(im.data.buffer)
    const D = this.toxic.hue
    const base = mix(mix(D.a[2], D.a[3], 0.5), [188, 186, 176], 0.55)
    const cols = [mix(base, D.a[1], 0.2), base, mix(base, [255, 255, 255], 0.22), mix(base, [255, 255, 255], 0.4)].map((c) => pack(c) & 0xffffff)
    for (let y = TOP * 6; y < h; y++) for (let x = 0; x < w; x++) {
      const ends = Math.min(1, x / 60, (w - x) / 60, (y - TOP * 6) / 22)
      const q = smooth(`hz${n}`, x, y * 2.1, 42) * 0.55 + smooth(`hy${n}`, x, y * 1.7, 17) * 0.3 + smooth(`hx${n}`, x, y * 1.4, 6) * 0.15 - (1 - ends) * 0.55
      const k = q > 0.66 ? 3 : q > 0.54 ? 2 : q > 0.42 ? 1 : q > 0.3 ? 0 : -1
      if (k >= 0) d[y * w + x] = cols[k] | ([26, 52, 80, 104][k] << 24)
    }
    g.putImageData(im, 0, 0)
    return p
  }

  // ---- The wave -----------------------------------------------------------------------
  /** Poison coming in over the land. When it reaches each block is worked out once, and then it only has to be compared. */
  private swell(v: Valley, now: number, g: CanvasRenderingContext2D) {
    const w = v.polluted!.wave
    if (!w) return
    if (this.tideOf !== w.from) {
      this.tideOf = w.from
      this.tideAt = Float32Array.from({ length: (GW / 2) * (GH / 2) }, (_, k) => { const [x, y] = [((k % (GW / 2)) + 0.5) / 4, (Math.floor(k / (GW / 2)) + 0.5) / 4]; return y < TOP + 0.2 ? 9 : tide(v, x, y) })
      if (this.tidal) this.tidal.at = -9e9
    }
    this.tidal ??= (([p, q]) => ({ pic: p, g: q, im: q.createImageData(GW, GH), at: -9e9 }))(canvas(GW, GH))
    const T = this.tidal
    if (now - T.at > 240) {
      T.at = now
      const d = new Uint32Array(T.im.data.buffer)
      d.fill(0)
      const [rim0, low, mid, hi, body] = this.ooze
      const run = Math.floor(now / 240) * w.way
      for (let b = TOP * 8; b < GH; b++) for (let a = 0; a < GW; a++) {
        const k = b * GW + a
        const at0 = this.tideAt![(b >> 1) * (GW / 2) + (a >> 1)] + (noise('lap', a >> 1, b >> 1) - 0.5) * 0.03
        const e = this.high - at0
        if (e <= 0) continue
        const n = this.plate((a - run) & 127, b & 127)
        d[k] = e < 0.022 ? rim0 : n > 0.66 ? low : n > 0.58 ? mid : n < 0.37 ? hi : body
      }
      T.g.putImageData(T.im, 0, 0)
    }
    g.drawImage(T.pic, 0, 0, PW, PH)
  }
  private plate(a: number, b: number) { return this.plates ? this.plates[b * 128 + a] : smooth('plate', a / 8, b / 8, 1) }
  /** Where it breaks on the bubble it climbs the glass, highest where it hit. */
  private splash(v: Valley, g: CanvasRenderingContext2D) {
    const w = v.polluted!.wave
    if (!w || progress(v) < WALL) return
    const [l] = this.plan.bubble.lobes
    const lobes = this.lobes()
    const hi = `rgb(${mix(this.toxic.hue.ooze, [255, 255, 255], 0.72).map(Math.round).join()})`
    const body = `rgb(${mix(this.toxic.hue.ooze, this.toxic.hue.a[1], 0.12).map(Math.round).join()})`
    const push = Math.max(0, (this.high - 0.5) * 2)
    const t = Math.floor(this.last0 / 240)
    for (let k = 0; k < 340; k++) {
      const a = (k / 340) * Math.PI * 2
      const [dx, dy] = [Math.cos(a), Math.sin(a) * 0.55]
      const turn = (1 + w.way * dx) / 2
      if (turn > 0.42) continue
      let f = 4
      while (f < 16 && rim(this.plan.bubble, l.x + dx * f, l.y + dy * f, lobes) < 1.01) f += 0.12
      const [x, y] = [l.x + dx * f, l.y + dy * f]
      if (y > H || x < 0 || x > W) continue
      const high = push * Math.max(0, 1 - turn / 0.42) ** 0.8 * (1 + smooth('hi', k * 0.13 + t * 0.12, 0, 2) * 2.2 + smooth('hj', k * 0.2 - t * 0.2, 0, 0.8))
      const n = Math.round(high * 8)
      const X = Math.round(x * 8) * 2
      for (let q = 0; q < n; q += 1) { g.fillStyle = q > n - 3 ? hi : body; g.fillRect(X - 2 + w.way * Math.min(6, Math.round((q / 8) ** 1.5 * 1.3) * 2), Math.round(y * 8) * 2 - q * 2, 4, 2) }
      if (k % 9 === 0 && n > 8) for (let q = 0; q < 2; q++) { g.fillStyle = q ? hi : body; g.fillRect(Math.round((x + (noise('dx', k, q, t >> 1) - 0.5) * 1.6) * 8) * 2, Math.round((y - n / 8 - noise('dy', k, q, t >> 1) * 1.3) * 8) * 2, 2, 2) }
    }
  }

  // ---- Light ------------------------------------------------------------------------------
  private lights(v: Valley) {
    if (this.view.dark < 0.02) return
    const { view } = this
    // Whatever flows shines by itself.
    for (let y = TOP; y < H; y++) for (let x = 0; x < W; x++) if (this.deep[(y * 8 + 4) * GW + x * 8 + 4] < 0) view.lamps.push([x * 16 + 8, y * 16 + 8, 36, 0.8])
    if (living(v).length && progress(v) >= 1 && v.phase === 'gold') for (const l of this.lobes()) view.lamps.push([l.x * 16, l.y * 16 - 8, l.rx * 20, 0.42])
  }
}
