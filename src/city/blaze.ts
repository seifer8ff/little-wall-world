import { noise, span } from '../core/rng'
import { H, TOP, W, at, inLake, ring, type Cell } from '../wonders/land'
import { lay, planOf } from './sea'
import { drowned, planOf as greenPlan } from './green'
import { lava, planOf as magmaPlan } from './magma'
import { planOf as pollutedPlan } from './polluted'
import { struck } from './sea-plan'
import { DAY, LONG, SAND, crop, die, living, once, roll, say, harsh, sound, wet, type House, type Valley } from './sim'

/** A fire, from the first spark until the last of it is out. */
export interface Blaze {
  from: number
  /** Every tile that has caught: which, when, and when it burns out. */
  tiles: [number, number, number][]
  /** People whose clothes caught, where they ran from, and whether they live. */
  alight: { id: number; plot: number; hour: number; dies: boolean }[]
  /** How many houses have caught. */
  houses: number
  dead: number
}
/** Hours a house burns, and hours until people get the better of it. */
const HOUSE = 40
const FOUGHT = 44
/** The most ground that ever burns at once in one fire. */
const MOST = 72
/** Days the ground stays black. */
export const BLACK = 10
/** Hours from someone catching fire to dying of it, if they do. */
export const LAST = 8
const NUMBERS = ['Nobody', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine']

export const lit = (v: Valley, h: House) => h.burning !== undefined && h.burning > v.hour && !!v.blaze
/** Tiles burning at this moment. */
export const flames = (v: Valley): number[] => (v.blaze ? v.blaze.tiles.filter(([, a, b]) => v.hour >= a && v.hour < b).map((t) => t[0]) : [])

/** A house catches fire. */
export function kindle(v: Valley, h: House) {
  const b = (v.blaze ??= { from: v.hour, tiles: [], alight: [], houses: 0, dead: 0 })
  h.burning = v.hour + HOUSE
  b.houses++
  const p = v.plots[h.plot]
  const had = new Set(b.tiles.map((t) => t[0]))
  for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) if (!had.has(at(p.x + x, p.y + y))) b.tiles.push([at(p.x + x, p.y + y), v.hour, v.hour + HOUSE])
  // Some of those inside don't get out in time.
  const n = living(v).length
  let most = n < 9 ? 0 : Math.max(1, Math.floor(n * 0.03))
  const home = living(v).filter((o) => o.home === h.plot && v.hour - o.born > 5 * LONG * DAY && !b.alight.some((a) => a.id === o.id))
  home.filter((o) => roll(v, 'catch', o.id) < 0.8).slice(0, 3).forEach((o, k) => {
    const dies = b.dead < most && roll(v, 'burnt', o.id) < 0.3
    if (dies) b.dead++
    b.alight.push({ id: o.id, plot: h.plot, hour: v.hour + 1 + k * 5, dies })
  })
}

/** Hours until whatever has been decided on at sea has surely been built. Before that there may be only water there. Nobody builds during a fire, so it's counted from when the fire began. */
const BUILT = 72
/** How well each tile burns, from 0 to 1. */
function fuel(v: Valley): Float64Array {
  const out = new Float64Array(W * H)
  const set = (c: Cell, f: number) => { if (c[0] >= 0 && c[0] < W && c[1] >= TOP && c[1] < H) out[at(...c)] = f }
  if (v.sea) for (const [i, hour] of v.sea.planks) out[i] = v.blaze!.from - hour < BUILT ? 0 : 0.7
  else if (v.magma || v.polluted) {
    // Bare rock doesn't burn, and neither does poisoned ground. Whatever grows near the houses does, a little.
    for (const h of v.houses) { const p = v.plots[h.plot]; for (let y = -1; y < 3; y++) for (let x = -1; x < 3; x++) set([p.x + x, p.y + y], 0.3) }
    for (const h of v.houses) for (const o of v.plots[h.plot].yard) set([o.x, o.y], 0.8)
  } else {
    // Dry grass and scrub near the houses, green leaves by the lake, and hardly anything out on the sand.
    for (let i = TOP * W; i < W * H; i++) out[i] = v.wild || (v.hour < SAND && !v.arid) ? 0.4 : 0.1
    for (const h of v.houses) {
      const p = v.plots[h.plot]
      for (let y = -2; y < 4; y++) for (let x = -2; x < 4; x++) set([p.x + x, p.y + y], 0.46)
    }
    for (const h of v.houses) for (const o of v.plots[h.plot].yard) set([o.x, o.y], 0.8)
  }
  for (const f of v.farms) f.cells.forEach((c, k) => { if (v.sea && (f.opened === null || v.blaze!.from - f.opened - k * 3 < BUILT)) return; const s = crop(v, f, k); if (s !== null) set(c, s === 'dead' || s === 'weeds' ? 0.95 : typeof s === 'number' && s > 0.25 ? 0.85 : 0.12) })
  if (v.sea) {
    const { store, pot } = planOf(v)
    for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) set([store.x + x, store.y + y], 0)
    set(pot, 0)
  } else if (v.wild) {
    const { store, pot, garden } = greenPlan(v)
    for (const h of v.houses) for (const c of v.paths[h.plot]) set(c, 0.16)
    for (let i = 0; i < W * H; i++) if ('wOB'.includes(garden[i] ?? '-') || drowned(v, i % W, Math.floor(i / W)) || (v.stones > 0 && ring(v.site, i % W, Math.floor(i / W)) === 0)) out[i] = 0
    for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) set([store.x + x, store.y + y], 0)
    set(pot, 0)
  } else if (v.magma || v.polluted) {
    const { store, pot } = v.magma ? magmaPlan(v) : pollutedPlan(v)
    const wet = v.magma ? magmaPlan(v).springs.flatMap(([x, y]) => Array.from({ length: 6 }, (_, k): Cell => [x + (k % 3), y + Math.floor(k / 3)])) : pollutedPlan(v).pond
    for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) set([store.x + x, store.y + y], 0)
    set(pot, 0)
    for (const c of wet) set(c, 0)
    const { hot } = lava(v)
    for (let i = 0; i < W * H; i++) { const [x, y] = [i % W, Math.floor(i / W)]; if (y < TOP || hot[i] >= 0 || (v.magma && ring(v.site, x, y) === 0) || v.standing.some((o) => ring(o, x, y) === 0)) out[i] = 0 }
  } else {
    for (const h of v.houses) for (const c of v.paths[h.plot]) set(c, 0.16)
    for (const c of [...v.roads.flat(), ...v.lanes]) set(c, 0.05)
    v.canals.forEach((cells, n) => { for (const c of cells.slice(0, v.dug[n])) set(c, 0) })
    for (let i = 0; i < W * H; i++) { const [x, y] = [i % W, Math.floor(i / W)]; if (y < TOP || inLake(x, y) || wet(v, i) || (v.stones > 0 && ring(v.site, x, y) === 0) || v.standing.some((o) => ring(o, x, y) === 0)) out[i] = 0 }
  }
  return out
}

/** One hour of it. */
export function burn(v: Valley) {
  v.scorch = v.scorch?.filter(([, hour]) => v.hour - hour < BLACK * DAY)
  v.shells = v.shells?.filter((s) => v.hour - s.hour < BLACK * DAY && !v.houses.some((h) => h.plot === s.plot))
  const b = v.blaze
  if (!b) return
  const age = v.hour - b.from
  // Buckets tell after a while, and snow at once.
  const damp = Math.max(0, Math.min(1, 1 - (age - FOUGHT * 0.45) / (FOUGHT * 0.55))) * (1 - harsh(v))
  const had = new Set(b.tiles.map((t) => t[0]))
  const roofs = new Map<number, House>()
  for (const h of v.houses) if (!h.worn && h.burning === undefined && !(v.sea && b.from - h.since < BUILT)) { const p = v.plots[h.plot]; for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) roofs.set(at(p.x + x, p.y + y), h) }
  const limit = v.houses.length <= 3 ? 1 : Math.min(6, Math.max(2, Math.floor((v.houses.length + b.houses - v.houses.filter((h) => h.burning !== undefined).length) * 0.36)))
  // The wind has a side for each fire.
  const wind = noise(b.from, 'wind') < 0.5 ? 1 : -1
  if (damp > 0 && b.tiles.length < MOST) {
    const wood = fuel(v)
    const next: number[] = []
    // Water stops it. At sea it only goes from one thing to another that touches it.
    const solid = (a: number, c: number) => a >= 0 && a < W && c >= TOP && c < H && (wood[at(a, c)] > 0 || had.has(at(a, c)) || roofs.has(at(a, c)))
    const joined = (x: number, y: number, dx: number, dy: number) => { if (dx && dy) return solid(x + dx, y) || solid(x, y + dy); for (let k = 1; k < Math.abs(dx); k++) if (!solid(x + Math.sign(dx) * k, y)) return false; return true }
    for (const [i, from, to] of [...b.tiles]) {
      if (v.hour < from + 2 || v.hour >= to) continue
      const [x, y] = [i % W, Math.floor(i / W)]
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1], [2 * wind, 0], [3 * wind, 0]]) {
        const [a, c] = [x + dx, y + dy]
        const j = at(a, c)
        if (a < 0 || a >= W || c < TOP || c >= H || had.has(j) || (v.sea && !joined(x, y, dx, dy))) continue
        const roof = roofs.get(j)
        const far = Math.abs(dx) + Math.abs(dy)
        const odds = (roof ? 0.5 : wood[j]) * damp * (dx * wind > 0 ? 0.12 : 0.055) / far
        if (noise(v.seed, 'spread', v.hour, i, j) >= odds) continue
        if (roof) {
          if (b.houses >= limit || h0(roof)) continue
          kindle(v, roof)
          for (const t of b.tiles) had.add(t[0])
          once(v, `sparks${b.from}`, 'The fire is spreading', 'bad')
        } else { had.add(j); next.push(j) }
      }
    }
    for (const j of next) if (b.tiles.length < MOST) b.tiles.push([j, v.hour, v.hour + 13 + Math.floor(noise(v.seed, 'long', j) * 12)])
  }
  function h0(h: House) { return h.burning !== undefined }

  // People.
  const first = b.alight.filter((a) => a.hour === v.hour)
  if (first.length) {
    const who = b.alight.filter((a) => a.hour >= b.from).length
    once(v, `alight${b.from}`, who === 1 ? 'Someone is on fire!' : 'People are on fire!', 'bad', 'alight')
  }
  for (const a of b.alight) {
    const p = living(v).find((o) => o.id === a.id)
    if (!p) continue
    if (a.hour === v.hour) p.soot = v.hour + 2 * DAY
    if (a.dies && v.hour === a.hour + LAST) die(v, p)
  }
  // Everyone nearby is black with smoke.
  for (const h of v.houses) if (lit(v, h)) for (const p of living(v)) if (p.home === h.plot) p.soot = Math.max(p.soot ?? 0, v.hour + 40)

  // What has burnt out.
  const out = b.tiles.filter((t) => t[2] === v.hour)
  if (out.length) {
    v.scorch = [...(v.scorch ?? []).filter(([i]) => !out.some((t) => t[0] === i)), ...out.map((t): [number, number] => [t[0], v.hour])]
    if (v.sea) { const gone = new Set(out.map((t) => t[0])); v.sea.planks = v.sea.planks.filter(([i]) => !gone.has(i)) }
    const lost = v.farms.reduce((n, f) => n + f.cells.filter((c) => out.some((t) => t[0] === at(...c))).length, 0)
    v.food = Math.max(Math.min(v.food, 1.8), v.food - lost * 0.04)
  }
  if (b.tiles.every((t) => v.hour >= t[2])) {
    if (b.dead && living(v).length) say(v, `${NUMBERS[b.dead] ?? 'Many'} ${b.dead === 1 ? 'dies' : 'die'} in the fire`, 'sad')
    if (living(v).length) say(v, 'The fire is out', 'good')
    if (v.sea) {
      // Whatever was planks before is planks again, as soon as somebody has laid them.
      const plan = planOf(v)
      const were = new Set([...plan.start, ...plan.decks.flat(), ...v.paths.flat()].map((c) => at(...c)))
      lay(v, b.tiles.filter((t) => were.has(t[0]) && (v.fell === null || !struck(v.old!, t[0] % W, Math.floor(t[0] / W)))).map((t): Cell => [t[0] % W, Math.floor(t[0] / W)]))
    }
    v.blaze = null
  }
}
/** Was this tile of a field burnt since it was last sown? */
export const singed = (v: Valley, i: number, sown: number) => !!v.scorch?.some((s) => s[0] === i && s[1] >= sown)
/** Sets one house alight, the one with most neighbors to catch from it. */
export function spark(v: Valley, luck: number) {
  const all = sound(v).filter((h) => h.burning === undefined)
  const old = all.filter((h) => !v.sea || v.hour - h.since >= BUILT)
  const homes = old.length ? old : all
  const near = (h: House) => homes.filter((o) => o !== h && span(v.plots[o.plot].x - v.plots[h.plot].x, v.plots[o.plot].y - v.plots[h.plot].y) < 5.5).length
  const h = homes.sort((a, b) => near(b) - near(a) || a.plot - b.plot)[Math.floor(luck * Math.min(4, homes.length))]
  if (h) kindle(v, h)
}
