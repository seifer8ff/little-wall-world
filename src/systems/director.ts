import { defineSystem, events, type PhaseDef } from '../core/registry'
import { rng } from '../core/rng'
import { days, hours } from '../core/time'
import type { ActiveEvent, World } from '../core/types'
import { announce, present } from '../core/world'

/** Starts an event now. Events and systems can call this too, not only chance. */
export function startEvent(w: World, id: string, data: Record<string, any> = {}) {
  const def = events.get(id)
  if (!def) throw new Error(`No event called "${id}"`)
  const e: ActiveEvent = { id, phase: '', until: 0, data }
  w.events.active.push(e)
  w.events.last[id] = w.time
  enter(w, e, def.phases[0])
}

function enter(w: World, e: ActiveEvent, p: PhaseDef) {
  e.phase = p.id
  e.until = w.time + p.lasts
  const source = e.id
  for (const key in p.modify) w.modifiers.push({ key, mul: p.modify[key], add: 0, until: e.until, source })
  for (const key in p.add) w.modifiers.push({ key, mul: 1, add: p.add[key], until: e.until, source })
  if (p.situation) w.situations.push({ id: p.situation[0], urgency: p.situation[1], until: e.until, source })
  if (p.remember) for (const o of present(w)) o.memories[p.remember] = w.time
  const a = typeof p.announce === 'function' ? p.announce(w) : p.announce
  if (a) announce(w, a)
  p.enter?.(w, e)
}

/** Everything the view should currently be showing. */
export const cues = (w: World): string[] =>
  w.events.active.flatMap((e) => events.get(e.id)?.phases.find((p) => p.id === e.phase)?.cue ?? [])

const struggling = (w: World) => present(w).length < w.slots.length - 1 || present(w).some((p) => p.health < 0.5)

defineSystem({
  id: 'director',
  order: 50,
  tick(w) {
    for (const e of [...w.events.active]) {
      const phases = events.get(e.id)?.phases
      const i = phases?.findIndex((p) => p.id === e.phase) ?? -1
      if (!phases || i < 0) { w.events.active = w.events.active.filter((o) => o !== e); continue }
      if (w.time < e.until) { phases[i].tick?.(w, e); continue }
      phases[i].exit?.(w, e)
      const next = phases[i].next ? phases.find((p) => p.id === phases[i].next!(w, e)) : phases[i + 1]
      if (next) enter(w, e, next)
      else {
        w.events.active = w.events.active.filter((o) => o !== e)
        for (const a of w.actors) if (a.event === e.id) a.leaving = true
      }
    }

    if (w.time < w.events.nextCheck) return
    const r = rng(w, 'director')
    w.events.nextCheck = w.time + hours(3) + r.int(hours(5))
    const running = new Set(w.events.active.map((e) => e.id))
    const lastMajor = Math.max(-1e9, ...events.all().filter((e) => e.scale === 'major').map((e) => w.events.last[e.id] ?? -1e9))
    const able = events.all().filter((e) =>
      !running.has(e.id) &&
      w.time - (w.events.last[e.id] ?? -1e9) > e.cooldown &&
      !e.conflictsWith?.some((c) => running.has(c)) &&
      !(e.scale === 'major' && (w.time - lastMajor < days(20) || struggling(w))) &&
      e.when(w))
    // "Nothing happens" always has a place in the draw. Quiet is part of the pace.
    const weights = able.map((e) => e.weight(w))
    let roll = r() * (2 + weights.reduce((a, b) => a + b, 0))
    for (let i = 0; i < able.length; i++) if ((roll -= weights[i]) < 0) return startEvent(w, able[i].id)
  },
})
