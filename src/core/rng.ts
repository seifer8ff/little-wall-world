import type { World } from './types'

// Integer-only, so every browser and Node give the same numbers.
export function hash(...parts: (number | string)[]): number {
  let h = 0x811c9dc5
  for (const p of parts) {
    if (typeof p === 'number' && p >= 0 && p < 1e9 && Math.floor(p) === p) {
      // The same as spelling the number out, without making a string of it.
      let unit = 1
      while (p >= unit * 10) unit *= 10
      for (let rest = p; unit >= 1; unit /= 10) {
        const digit = Math.floor(rest / unit)
        rest -= digit * unit
        h = Math.imul(h ^ (48 + digit), 0x01000193)
      }
    } else {
      const s = String(p)
      for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193)
    }
    h = Math.imul(h ^ 0x2f, 0x01000193)
  }
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b)
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b)
  return (h ^ (h >>> 16)) >>> 0
}
/** A fixed value from 0 to 1 for the given parts. */
export const noise = (...parts: (number | string)[]) => hash(...parts) / 4294967296

/**
 * How far apart, given the differences. Math.hypot may differ in its last digit
 * from one browser to another, and square roots never do.
 */
export const span = (x: number, y: number) => Math.sqrt(x * x + y * y)

export interface Rng {
  (): number
  int(n: number): number
  range(a: number, b: number): number
  pick<T>(list: readonly T[]): T
  chance(p: number): boolean
}
/**
 * A fresh random stream for one module at one moment. Because streams never
 * share state, adding a module cannot change what happens in any other.
 */
export function rng(w: World, ...id: (number | string)[]): Rng {
  let s = hash(w.seed, w.time, ...id)
  const next = (() => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }) as Rng
  next.int = (n) => Math.floor(next() * n)
  next.range = (a, b) => a + next() * (b - a)
  next.pick = (list) => list[next.int(list.length)]
  next.chance = (p) => next() < p
  return next
}
