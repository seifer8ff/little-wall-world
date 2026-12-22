import { defineBehavior } from '../core/registry'
import { enterHome, act, work } from '../core/steps'
import { hour } from '../core/world'
import { eat, foodStock } from '../systems/needs'

defineBehavior({
  id: 'eat',
  tags: ['home'],
  stages: ['child', 'teen', 'adult', 'mature', 'elder'],
  icon: 'home',
  score(me, w) {
    if (foodStock(w) < 0.3 || me.hunger < 0.6) return 0
    const h = hour(w)
    const mealtime = (h > 6 && h < 9) || (h > 17.5 && h < 20)
    return Math.min(1, me.hunger * 0.7 + (mealtime ? 0.25 : 0))
  },
  plan: (me, w) => [...enterHome(me, w), act('meal'), work(25, 'sit')],
  acts: { meal: eat },
})
