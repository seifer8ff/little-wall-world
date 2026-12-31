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
