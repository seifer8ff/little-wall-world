import { defineBehavior } from '../core/registry'
import type { Person, World } from '../core/types'
import { act, goTo, work } from '../core/steps'
import { learn, present, since, skill, stage } from '../core/world'
import { hours } from '../core/time'

/** Behaviors worth watching, and the skill each one teaches. */
const TEACHES: Record<string, string> = { harvest: 'farm', sow: 'farm', tend: 'farm', chop: 'chop', fish: 'fish', build: 'build', repair: 'build', forage: 'forage' }

const teacher = (me: Person, w: World) =>
  present(w)
    .filter((p) => p !== me && !p.inside && ['adult', 'mature', 'elder'].includes(stage(p, w)) && TEACHES[p.behavior ?? ''])
    .filter((p) => skill(p, TEACHES[p.behavior!]) > skill(me, TEACHES[p.behavior!]) + 0.1)
    .sort((a, b) => skill(b, TEACHES[b.behavior!]) - skill(a, TEACHES[a.behavior!]) || a.id - b.id)[0]

defineBehavior({
  id: 'learn',
  tags: ['outdoors', 'social'],
  stages: ['child', 'teen'],
  icon: 'book',
  score: (me, w) => (teacher(me, w) ? (stage(me, w) === 'teen' ? 0.62 : 0.4) * Math.min(1, since(me, 'learn', w) / hours(3)) : 0),
  plan(me, w) {
    const t = teacher(me, w)
    return t ? [goTo(t, { near: true }), work(45, 'stand'), act('watched', { skill: TEACHES[t.behavior!], from: skill(t, TEACHES[t.behavior!]) })] : null
  },
  acts: { watched: (me, _w, a: { skill: string; from: number }) => learn(me, a.skill, a.from * 0.06) },
})
