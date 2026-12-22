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
  /** The house they belong to. */
  household: number
  /** Parents and grandparents, so close family never marry. */
  kin: number[]
  spouse: number | null
  /** Someone they are courting, and how warmly, from 0 to 1. */
  bond: { who: number; warmth: number } | null
  /** The highest water they have lived through. They build with it in mind. */
  highWater: number
  /** The last stage of life and skill levels that were noticed. */
  grown: Stage
  levels: Record<string, number>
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

/** A picture frame on the wall. After a death it holds a flame until `until`. */
export interface Frame { person: number | null; until: number }
export interface House {
  id: number
  /** Top-left tile. Houses are two tiles high, and the door is below the second tile. */
  x: number
  y: number
  w: 2 | 4
  /** Building work done, 0 to 1. */
  built: number
  begun: number
  finished: number
  /** 1 is sound, 0 falls down. */
  condition: number
  ruined: boolean
  emptySince: number | null
  flooded: boolean
  style: number
  /** A great house with its wing on the left. */
  flip?: boolean
  path: number[]
}
export interface Grave { tile: number; name: string; born: number; died: number; style: number }
export interface Actor { id: number; kind: string; event: string; x: number; y: number; from: Cell; leaving: boolean; data: Record<string, any> }
export interface Modifier { key: string; mul: number; add: number; until: number; source: string }
export interface Situation { id: string; urgency: number; until: number; source: string; x?: number; y?: number }
/** `who` and `at` let the view show the people and the place the news is about. */
export interface News { t: number; text: string; kind: NewsKind; importance: 1 | 2 | 3; who?: number[]; at?: Cell }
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
  frames: Frame[]
  houses: House[]
  /** The house whose family is on the wall. */
  mainHouse: number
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
