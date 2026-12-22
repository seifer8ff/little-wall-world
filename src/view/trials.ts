import { tick } from '../core/index'
import { events } from '../core/registry'
import { rng } from '../core/rng'
import { days } from '../core/time'
import type { News, World } from '../core/types'
import { announce, hour } from '../core/world'
import { startEvent } from '../systems/director'
import { birth, sweethearts } from '../systems/family'

/** Something to try on a test copy. Each half returns null, or the reason it can't be done. */
export interface Trial {
  /** Runs the copy ahead first, without showing the news on the way. */
  ahead?(w: World): string | null
  now(w: World): string | null
}
const LONG = days(30)

/** Why an event can't start now, if it can't. */
function blocked(w: World, id: string): string | null {
  const def = events.get(id)!
  for (const e of w.events.active) {
    if (e.id === id) return `The ${id} has already started.`
    if (def.conflictsWith?.includes(e.id) || events.get(e.id)?.conflictsWith?.includes(id)) return `The ${e.id} has to end first. Try "Skip to the next part", or go back to the real valley.`
  }
  return null
}

export const start = (id: string): Trial => ({
  now(w) {
    const why = blocked(w, id)
    if (why) return why
    if (id !== 'wedding') { startEvent(w, id); return null }
    const [a, b] = sweethearts(w, rng(w, 'menu'))
    startEvent(w, id, { a: a.id, b: b.id })
    return null
  },
})

export const baby: Trial = { now: (w) => (birth(w, rng(w, 'menu'), true) ? null : 'No one is married, so there can be no baby. Try a wedding first.') }
export const nothing: Trial = { now: () => null }

/** Runs on until an event's part changes, lets the land catch up, then repeats that part's news. */
function until(id: string, there: (phase: string | null) => boolean): Trial {
  let news: News | undefined
  return {
    ahead(w) {
      const phase = () => w.events.active.find((e) => e.id === id)?.phase ?? null
      for (let n = 0; !there(phase()); n++) {
        if (n > LONG || !phase()) return `The ${id} ended before that.`
        tick(w)
      }
      const now = phase()
      news = now ? w.news.find((n) => n.t === w.time && n.importance > 1) : undefined
      const after = events.get(id)!.phases.find((p) => p.id === now)?.part?.after ?? 0
      for (let n = 0; n < after && phase() === now; n++) tick(w)
      // Things worth looking at are shown by day.
      if (after) while (phase() === now && (hour(w) < 9 || hour(w) > 16)) tick(w)
      return null
    },
    now(w) {
      const on = w.events.active.some((e) => e.id === id)
      announce(w, news ?? { text: on ? `The ${id} goes on` : `The ${id} is over`, kind: 'good', importance: 3 })
      return null
    },
  }
}

/** Starts a long event if need be, and jumps straight to one part of it. */
export function reach(id: string, part: string): Trial {
  const go = until(id, (p) => p === part)
  return {
    ahead(w) {
      const { phases } = events.get(id)!
      const at = w.events.active.find((e) => e.id === id)
      if (!at) {
        const why = blocked(w, id)
        if (why) return why
        startEvent(w, id)
      } else if (phases.findIndex((p) => p.id === at.phase) >= phases.findIndex((p) => p.id === part)) return `The ${id} is already past that. Go back to the real valley to start over.`
      return go.ahead!(w)
    },
    now: go.now,
  }
}

export function next(): Trial {
  let go: Trial
  return {
    ahead(w) {
      const e = w.events.active.find((o) => events.get(o.id)?.scale === 'major')
      if (!e) return 'Nothing long is going on. Start a flood, volcano or drought first.'
      const was = e.phase
      go = until(e.id, (p) => p !== was)
      return go.ahead!(w)
    },
    now: (w) => go.now(w),
  }
}
