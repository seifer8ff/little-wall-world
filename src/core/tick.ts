import { rng } from './rng'
import { actorKinds, behaviors, steps, systems, traits, type BehaviorDef } from './registry'
import type { Person, World } from './types'
import { daylight, stage } from './world'

/** Finished steps of these kinds take no time, so the next one starts at once. */
const INSTANT = new Set(['act', 'store', 'enter'])

/** Moves the world forward one minute. This is the only way time passes. */
export function tick(w: World) {
  w.time++
  w.modifiers = w.modifiers.filter((m) => m.until > w.time)
  w.situations = w.situations.filter((s) => s.until > w.time)
  for (const s of systems.all().sort((a, b) => a.order - b.order)) s.tick(w)
  for (const p of w.people) {
    p.walked = []
    if (p.status === 'present') live(p, w)
  }
  for (const a of w.actors) {
    a.from = { x: a.x, y: a.y }
    const to = actorKinds.get(a.kind)?.tick(a, w)
    if (to) { a.x = to.x; a.y = to.y }
  }
}

/** How much someone wants to do something, after traits, darkness and mood. */
export function desire(b: BehaviorDef, me: Person, w: World): number {
  if (!b.stages.includes(stage(me, w))) return 0
  let s = b.score(me, w)
  if (s <= 0) return 0
  for (const id of me.traits) {
    const t = traits.get(id)
    if (t) for (const key in t.scores) if (key === b.id || b.tags.includes(key)) s *= t.scores[key]
  }
  if (b.tags.includes('outdoors')) s *= 0.1 + 0.9 * daylight(w)
  return s
}

function live(me: Person, w: World) {
  if (!me.plan.length) choose(me, w, 0)
  // Every ten minutes, consider dropping this for something clearly more urgent.
  else if ((w.time + me.id) % 10 === 0) choose(me, w, me.score + 0.25)

  while (me.plan.length) {
    const step = me.plan[0]
    const result = steps.get(step.do)?.run(me, step, w) ?? 'failed'
    if (result === 'running') return
    if (result === 'failed') { me.plan = []; break }
    me.plan.shift()
    if (!me.plan.length || !INSTANT.has(me.plan[0].do)) break
  }
  if (!me.plan.length && me.behavior) me.last[me.behavior] = w.time
}

function choose(me: Person, w: World, floor: number) {
  const r = rng(w, 'choose', me.id)
  const ranked = behaviors
    .all()
    .map((b) => ({ b, s: desire(b, me, w) }))
    .filter((c) => c.s > 0)
    .map((c) => ({ b: c.b, s: c.s + r() * 0.1 }))
    .sort((a, b) => b.s - a.s)
  for (const { b, s } of ranked) {
    if (s <= floor) return
    if (floor > 0 && b.id === me.behavior) return
    const plan = b.plan(me, w)
    if (plan?.length) {
      me.behavior = b.id
      me.score = s
      me.plan = plan
      return
    }
  }
}
