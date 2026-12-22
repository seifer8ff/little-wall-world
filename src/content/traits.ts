import { defineTrait } from '../core/registry'

// A trait never edits a behavior. It only leans on the scores.
defineTrait({ id: 'hardy', scores: { work: 1.2, rest: 0.8 } })
defineTrait({ id: 'dreamer', scores: { stroll: 2, work: 0.9 } })
defineTrait({ id: 'tender', scores: { grave: 1.5, learn: 1.2 } })
defineTrait({ id: 'angler', scores: { fish: 1.6 } })
defineTrait({ id: 'gardener', scores: { farm: 1.3 } })
defineTrait({ id: 'restless', scores: { stroll: 1.5, rest: 0.6 } })
defineTrait({ id: 'homebody', scores: { rest: 1.4, stroll: 0.5 } })
