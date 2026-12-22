// Everything here is plain data, so a world can be saved as JSON and carried
// between devices. No classes, no functions, no browser features.

export type Stage = 'baby' | 'child' | 'teen' | 'adult' | 'mature' | 'elder'
export type NewsKind = 'good' | 'death' | 'water' | 'fire' | 'strange'
export interface Cell { x: number; y: number }

/** One step of a plan. `do` names a step type; the rest is that step's data. */
export interface Step { do: string; [key: string]: any }

export interface Look { hair: string; cloth: string; scarf: string; beard: boolean }

export interface Person {
  id: number
  slot: number
  household: number
  name: string
  sex: 'f' | 'm'
  born: number
  diesAt: number
  status: 'present' | 'away'
  look: Look
  traits: string[]
  skills: Record<string, number>
  /** Things lived through, by id, with the time they happened. */
  memories: Record<string, number>
  x: number
  y: number
  inside: boolean
  /** Tiles crossed during the last minute, for the view to animate. */
  walked: Cell[]
  hunger: number
  health: number
  carry: Record<string, number>
  behavior: string | null
  score: number
  plan: Step[]
  /** When each behavior last finished. */
  last: Record<string, number>
}

/** A place in the family. It outlives the people who fill it. */
export interface Slot { id: number; person: number | null; vacantUntil: number; arrival: 'baby' | 'stranger'; arrivalAge: number; diesAt: number }
export interface Grave { tile: number; name: string; born: number; died: number; style: number }
export interface Actor { id: number; kind: string; event: string; x: number; y: number; from: Cell; leaving: boolean; data: Record<string, any> }
export interface Modifier { key: string; mul: number; add: number; until: number; source: string }
export interface Situation { id: string; urgency: number; until: number; source: string; x?: number; y?: number }
export interface News { t: number; text: string; kind: NewsKind; importance: 1 | 2 | 3 }
export interface ActiveEvent { id: string; phase: string; until: number; data: Record<string, any> }
export interface TileEdit { kind: string; since: number }

export interface World {
  version: number
  seed: number
  /** Real-world minute (UTC) at which the world began. */
  startMinute: number
  /** Minutes to add to UTC for the family's local clock. */
  utcOffset: number
  time: number
  nextId: number
  people: Person[]
  slots: Slot[]
  goods: Record<string, number>
  /** Growth from 0 to 1 for each planted field tile. */
  crops: Record<string, number>
  tiles: Record<string, TileEdit>
  graves: Grave[]
  actors: Actor[]
  modifiers: Modifier[]
  situations: Situation[]
  news: News[]
  events: { active: ActiveEvent[]; last: Record<string, number>; nextCheck: number }
  /** Each module's private data, stored under its id. */
  modules: Record<string, any>
}
