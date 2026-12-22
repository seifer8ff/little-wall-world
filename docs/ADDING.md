# Adding to the valley

Add a file to `src/behaviors`, `src/events` or `src/systems`. It is found automatically. Nothing in `src/core` should need to change; if it does, improve the extension point instead of adding a special case.

Three rules keep every device in step with the same family:

1. **Random numbers come from `rng(w, 'your-id')`**, never `Math.random`.
2. **No clocks and no browser features.** Time is `w.time`, in minutes. `npm run check` refuses browser code here.
3. **Stick to + - * / and `Math.floor`, `min`, `max`, `round`, `abs`.** `Math.sin` and `Math.pow` can differ between browsers.

## A behavior

```ts
import { defineBehavior } from '../core/registry'
import { act, goToTile, store, work } from '../core/steps'
import { claimed, nearest, situation, tilesOf } from '../core/world'

defineBehavior({
  id: 'glean',
  tags: ['work', 'outdoors', 'food'],
  stages: ['teen', 'adult', 'mature', 'elder'],
  icon: 'sprout',
  score: (me, w) => (situation(w, 'crop.blight') > 0 ? 0.7 : 0.25),
  plan(me, w) {
    const i = nearest(me, tilesOf(w, 'T'), claimed(w, me))
    return i === null ? null : [goToTile(i, true), work(40), act('pick'), ...store()]
  },
  acts: { pick: (me) => { me.carry.grain = 1 } },
})
```

- **Scores:** rest is about 0.26, everyday work 0.4 to 0.7, sleep at night 0.95. Gathering is 0.9. A task is dropped only for one that scores 0.25 higher.
- **Tags:** `outdoors` fades with the daylight. Traits lean on tags and ids, so good tags make traits work for free.
- **Plans** are saved as JSON, so steps hold data and never functions. Effects go in `acts`.
- **Memories:** set `me.memories.something = w.time`, and other behaviors can respond to it.

## An event

```ts
import { defineEvent } from '../core/registry'
import { days, hours, years } from '../core/time'
import { season } from '../core/world'

defineEvent({
  id: 'blight',
  scale: 'minor',
  when: (w) => season(w) === 'summer' && Object.keys(w.crops).length > 8,
  weight: () => 1,
  cooldown: years(3),
  phases: [
    { id: 'spots', lasts: hours(12), situation: ['crop.blight', 0.4],
      announce: { text: 'Spots on the wheat', kind: 'strange', importance: 2 } },
    { id: 'spread', lasts: days(1.5), situation: ['crop.blight', 0.8], modify: { cropGrowth: 0.1 } },
    { id: 'after', lasts: days(2), remember: 'survived:blight' },
  ],
})
```

- `modify` multiplies a value and `add` adds to it. Both end with the phase. Values so far: `cropGrowth`, `fishing`, `woodUse`, `light`, `wear` (of houses), `ice`, `waterLevel` (8 is normal, and each step is half a tile of height).
- Situations that people already answer: `gathering` (everyone comes to the fire), `danger` (everyone leaves the houses and waits at the situation's `x`, `y`, so set those in `enter`) and `hardship` (feasts are cancelled).
- The look of a disaster comes from its cues and phases. Ground colors are in `src/view/ground.ts`, weather in `src/view/sky.ts` and `src/view/air.ts`, and tile pictures in `src/view/land.ts`. `events/drought.ts` is the fullest example.
- `enter`, `tick` and `exit` run your own code. `next` chooses a different following phase.
- To kill someone, use `die(w, person, 'MESSAGE')` from `systems/family`, which handles the grave, the grief and the replacement. To take someone away, set `status` to `'away'`.
- Give a phase `part: { name: 'high water' }` for a menu button that jumps straight to it. `after` waits for the land to catch up.
- Try it from the hidden menu, where it appears by itself, or run `npm run sim -- --event blight --years 3 --log`.

## A visitor or animal

`defineActor({ id, tick })` returns the next position, or null to stay. Push actors into `w.actors` from an event's `enter`. When the event ends they are marked `leaving` and should remove themselves. `events/birds.ts` is a complete example. Drawing a new kind goes in `src/view/map.ts`.

## A system

`defineSystem({ id, order, init, tick })` runs every minute. Keep its data in `w.modules[id]`, created in `init` only if it's missing, so older families gain the new system safely.

## Houses

`core/houses.ts` has what you need: `shelter(w, person)` for where someone sleeps, `members(w, house)`, `ruin(w, house)` to destroy one, and `standing(house)`. Behaviors go home with `...enterHome(me, w)`.

## Changing what is saved

Add to `w.modules[id]` and nothing else is needed. If you change `core/types.ts`, raise `VERSION` in `core/save.ts` and add an upgrade, so living families carry on. `test/saves` holds real old saves that must keep loading.

## Messages

`announce(w, { text, short, kind, importance, who, at })`. `who` is a list of person ids whose portraits open, and `at` is a tile to move closer to (only for importance 2 and 3). Messages must fit about 26 characters, and `short` is used when `text` is too wide. Importance 1 gives way to bigger news after 15 minutes and 2 after an hour. 3 stays: births, weddings, deaths and disasters.

## The land

Edit `src/content/map.ts` by hand, or change tiles during play with `setTile(w, tile, kind)`. New kinds need a cost in `core/path.ts` and a picture in `view/land.ts`.
