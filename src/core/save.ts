import { systems } from './registry'
import type { World } from './types'

export const VERSION = 1
/** Upgrades from version N to N+1. Never edit an old one: families depend on it. */
const upgrades: Record<number, (w: any) => void> = {}

export const toText = (w: World) => JSON.stringify(w)

export function fromText(text: string): World {
  const w = JSON.parse(text)
  if (typeof w?.version !== 'number' || !Array.isArray(w.people)) throw new Error('This is not a saved valley.')
  if (w.version > VERSION) throw new Error('This valley was saved by a newer version.')
  while (w.version < VERSION) { upgrades[w.version](w); w.version++ }
  return prepare(w)
}
/** Lets every system fill in data that this world doesn't have yet. */
export function prepare(w: World): World {
  for (const s of systems.all().sort((a, b) => a.order - b.order)) s.init?.(w)
  return w
}
