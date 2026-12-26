import { noise, span } from '../core/rng'
import type { Cell } from '../wonders/land'

/** One round part of the bubble: its middle on the ground, how far it reaches, and how high it stands, in tiles. */
export interface Lobe { x: number; y: number; rx: number; ry: number; h: number }
/** How the panes are cut: triangles, honeycomb, long strips, or strips that twist. */
export type Pattern = 'tri' | 'hex' | 'ribs' | 'swirl'
/** Dents in the outline: how many go around, how deep, and which way the first one points. */
export type Dent = [number, number, Cell]
export interface Bubble { lobes: Lobe[]; dents: Dent[]; pattern: Pattern; rows: number; cols: number }

/**
 * How far out a point is from the middle of one part: under 1 is inside.
 * Going around by multiplying needs no sines, which browsers may round differently.
 */
export function edge(b: Bubble, l: Lobe, x: number, y: number): number {
  const [u, v] = [(x - l.x) / l.rx, (y - l.y) / l.ry]
  const far = span(u, v)
  if (!b.dents.length || far < 1e-6) return far
  const [c, s] = [u / far, v / far]
  let out = 1
  let [p, q] = [1, 0]
  let n = 0
  for (const [many, deep, [a, w]] of b.dents) {
    for (; n < many; n++) [p, q] = [p * c - q * s, p * s + q * c]
    out += deep * (p * a + q * w)
  }
  return far / out
}
/** The same for the whole bubble, wherever its parts have grown together. */
export function rim(b: Bubble, x: number, y: number, lobes = b.lobes): number {
  let best = 99
  for (const l of lobes) best = Math.min(best, edge(b, l, x, y))
  return best
}

const PATTERNS: Pattern[] = ['tri', 'hex', 'ribs', 'swirl']
const direction = (...id: (string | number)[]): Cell => { const [a, b] = [noise(...id, 'a') - 0.5, noise(...id, 'b') - 0.5]; const far = span(a, b) || 1; return [a / far, b / far] }
/** A new way to build one every time: how the panes are cut, and whether it's perfectly round, dented, or a little crooked. */
export function cut(seed: number): Omit<Bubble, 'lobes'> {
  const pattern = PATTERNS[Math.floor(noise(seed, 'panes') * PATTERNS.length)]
  const shape = noise(seed, 'shape')
  const dents: Dent[] = shape < 0.25 ? [] : shape < 0.6 ? [[2, 0.05, direction(seed, 'd2')], [3, 0.05, direction(seed, 'd3')]] : [[2, 0.05, direction(seed, 'd2')], [3, 0.04, direction(seed, 'd3')], [5, 0.035, direction(seed, 'd5')]]
  return { pattern, dents, rows: 6 + (noise(seed, 'rows') < 0.5 ? 1 : 0), cols: { tri: 18, hex: 24, ribs: 20, swirl: 14 }[pattern] + 2 * Math.floor(noise(seed, 'cols') * 3) }
}
