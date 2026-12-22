import type { Actor, ActiveEvent, Cell, NewsKind, Person, Stage, Step, World } from './types'

/** How the world works: food, water, aging. */
export interface SystemDef {
  id: string
  /** Lower runs first. */
  order: number
  /** Prepares this system's data in a new world, or in an old save that lacks it. */
  init?(w: World): void
  tick(w: World): void
}

/** What someone might do now. */
export interface BehaviorDef {
  id: string
  tags: string[]
  stages: Stage[]
  /** Which picture shows beside the portrait. */
  icon: string
  /** 0 is no interest, 1 is drop everything. */
  score(me: Person, w: World): number
  /** The steps to carry it out, or null if it can't be done right now. */
  plan(me: Person, w: World): Step[] | null
  /** Named effects that this behavior's plan can trigger with { do: 'act' }. */
  acts?: Record<string, (me: Person, w: World, arg: any) => void>
}

/**
 * `who` lists people by id: their portraits open beside the news. `at` is a place:
 * the view moves closer to it, if the news matters enough (importance 2 or 3).
 */
export interface Announcement { text: string; short?: string; kind: NewsKind; importance: 1 | 2 | 3; who?: number[]; at?: Cell }

export interface PhaseDef {
  id: string
  lasts: number
  /** A fact for behaviors to respond to: [id, urgency]. */
  situation?: [string, number]
  /** Multiplies a value for as long as the phase lasts. */
  modify?: Record<string, number>
  /** Adds to a value for as long as the phase lasts. */
  add?: Record<string, number>
  /** Tells the view to show something. Unknown cues are ignored. */
  cue?: string
  /** Gives this part its own button in the hidden menu. `after` is how long the land takes to show it. */
  part?: { name: string; after?: number }
  announce?: Announcement | ((w: World, e: ActiveEvent) => Announcement | null)
  /** A memory given to everyone present. */
  remember?: string
  enter?(w: World, e: ActiveEvent): void
  tick?(w: World, e: ActiveEvent): void
  exit?(w: World, e: ActiveEvent): void
  /** Chooses the next phase by id. Without it, the phases run in order. */
  next?(w: World, e: ActiveEvent): string | null
}

/** What happens to the world. */
export interface EventDef {
  id: string
  scale: 'ambient' | 'minor' | 'major'
  when(w: World): boolean
  weight(w: World): number
  cooldown: number
  conflictsWith?: string[]
  phases: PhaseDef[]
}

/** How one kind of step runs. `budget` is walking distance left this minute. */
export interface StepDef { id: string; run(me: Person, step: Step, w: World): 'done' | 'running' | 'failed' }

/** Animals and visitors. */
export interface ActorDef { id: string; tick(a: Actor, w: World): Cell | null }

export interface TraitDef {
  id: string
  /** Multiplies the score of behaviors with these ids or tags. */
  scores: Record<string, number>
}

function table<T extends { id: string }>(what: string) {
  const items = new Map<string, T>()
  let sorted: T[] | null = null
  return {
    define(item: T): T {
      if (items.has(item.id)) throw new Error(`Two ${what}s are called "${item.id}"`)
      items.set(item.id, item)
      sorted = null
      return item
    },
    get: (id: string) => items.get(id),
    has: (id: string) => items.has(id),
    /** Sorted by id, so load order never matters. */
    all: (): readonly T[] => (sorted ??= [...items.values()].sort((a, b) => (a.id < b.id ? -1 : 1))),
  }
}

export const systems = table<SystemDef>('system')
export const behaviors = table<BehaviorDef>('behavior')
export const events = table<EventDef>('event')
export const steps = table<StepDef>('step')
export const actorKinds = table<ActorDef>('actor')
export const traits = table<TraitDef>('trait')

/** Systems in the order they run. */
let running: SystemDef[] = []
export const systemsInOrder = () => {
  const all = systems.all()
  if (running.length !== all.length) running = [...all].sort((a, b) => a.order - b.order)
  return running
}

export const defineSystem = systems.define
export const defineBehavior = behaviors.define
export const defineEvent = events.define
export const defineStep = steps.define
export const defineActor = actorKinds.define
export const defineTrait = traits.define
