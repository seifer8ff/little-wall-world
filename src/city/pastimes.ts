import { noise } from './rng'
import type { Hand } from './brigade'

/** One of the things people do while there's nothing for it but to wait. */
export interface Pastime {
  what: string
  /** How many can be at it at once. */
  most: number
  /** Sets about it. False if there's no way to just now. */
  go: () => boolean
}
/** Somebody who may be passing the time, and how they last did. */
export interface Idler extends Hand { lately?: string; job: { key: string } | null }

/** Finds somebody something to do: any of these that there's still room at, and never what they've only just done. */
export function pass(w: Idler, hands: Idler[], list: Pastime[], clock: number): boolean {
  const at = (what: string) => hands.filter((o) => o !== w && !o.hidden && o.job && !o.job.key && o.lately === what).length
  const turn = (p: Pastime) => noise('pass', clock, w.who, p.what)
  for (const p of list.filter((p) => p.what !== w.lately && at(p.what) < p.most).sort((a, b) => turn(a) - turn(b))) if (p.go()) { w.lately = p.what; return true }
  return false
}
