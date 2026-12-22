# Living Valley: plan

A slow, cozy pixel-art world for a wall-mounted Amazon Fire HD 8 (10th gen). One family lives through the seasons, grows old, and is replaced, while floods, ice and a volcano shape the valley around them.

## 1. Design

### Time

| In the world | Real time |
|---|---|
| Day and night | Follow the local clock |
| Season | 2 days |
| Year | 8 days |
| Natural lifespan | 26 to 34 days, about 30 on average |
| Great flood | 8 days |
| Volcano aftermath | 16 days |

### Family
- Six people, with births spaced about five days apart, so nearly every stage of life is always present.
- When an elder dies, a baby is born. When someone dies young, a stranger of about the same age arrives, which repairs the spacing.
- With no adults left, a grown stranger arrives instead of a baby, so the valley is always settled again.
- After a death, the portrait frame holds only a flame for a while before the next person appears.
- Accidental deaths are rare: about one every month or two.
- Old graves crumble and become trees.

### Screen
- 1280x800. Portraits on the left (160 px), map on the right (35x22 tiles, 16 px tiles at 2x), message bar below the map (1120x96).
- Portraits are 16x16 pixel art at 7x (112 px), with an activity icon and 15 dots, each worth two days of life.
- Tapping can show information. It never changes the world.

### Message bar
- Shows the latest event in one line, such as "JONES ABDUCTED BY ALIEN!"
- Pixel capitals 49 px tall, about 6.6 mm on the Fire. One size only, so it always reads from across the room.
- A message must fit on one line, about 26 characters. Longer ones use a shorter backup wording.
- Color shows the kind of news: yellow for good, lavender for a death, white for water and ice, orange for fire, pale gold for the strange.
- Nothing flashes. The old message fades out and the new one fades in, then it stays until something else happens. It dims at night.
- When several things happen together, each shows for at least 20 seconds, most important first. The most important one then stays.
- After a catch-up, it shows only the most important thing that was missed.
- Tapping it opens the recent history.

## 2. Technology

| Piece | Choice |
|---|---|
| Language and build | TypeScript, Vite |
| Drawing | Canvas 2D: cached land layer, only changed tiles redrawn |
| Portraits | Six small canvases scaled by CSS |
| Map | A text file, `src/content/map.ts`, with a height layer that drives flooding |
| Tests | Vitest, plus a headless runner that simulates years quickly |
| Hosting | GitHub Pages |

No game engine, ECS or UI framework.

```
src/
  core/        clock, seeded random, registry, saves, modifiers, map edits
  systems/     food, water, aging, skills, (later) relationships
  behaviors/   one file per behavior
  events/      one file per event
  content/     goods, traits, names, map
  view/        land, actors, portraits, effects, hidden menu
tools/         headless runner, balance report
```

`core`, `systems`, `behaviors`, `events` and `content` never import from `view` or use browser features. That is what lets GitHub run the same world later.

## 3. Extensibility

**The rule: adding a feature means adding a file, not editing the engine.** Every behavior, event and system registers itself by id. If a new feature needs a change to `core`, we improve the extension point rather than adding a special case.

| Module | Answers | Examples |
|---|---|---|
| **System** | How does the world work? | food, water level, relationships |
| **Behavior** | What might someone do now? | harvest, forage, build, comfort |
| **Event** | What happens to the world? | volcano, blight, traders, birds |

### 3.1 How modules talk to each other
Modules never call each other. They share four things:

- **Situations:** facts with an urgency and a place, such as `flood.rising` or `crop.blight`. Events and systems raise them, and behaviors respond.
- **Modifiers:** temporary, named changes such as "crop growth x0.2 until day 40". Base values are never overwritten, so an event always cleans up after itself, even when several overlap.
- **Jobs** *(step 3)*: shared work that several people can join, such as shoring up a levee or raising a house.
- **Memories:** things a person lived through, such as `survived:flood`. They can fade, or be passed on to children.

So a new flood response only has to listen for `flood.rising`. The flood never needs to know it exists.

### 3.2 Behaviors

```ts
defineBehavior({
  id: 'forage',
  tags: ['work', 'outdoors', 'food'],
  stages: ['teen', 'adult', 'elder'],
  icon: 'sprout',

  // 0 = no interest, 1 = drop everything
  score: (me, w) => (foodStock(w) < 15 ? 0.6 : 0.2),

  // Built from shared steps
  plan(me, w) {
    const i = nearest(me, tilesOf(w, 'berries'), claimed(w, me))
    return i === null ? null : [goToTile(i, true), work(40), act('pick', i), ...store()]
  },
  acts: { pick: (me) => { me.carry.berries = 3 } },
})
```

- Each person scores the available behaviors and does the best one. A small bonus for the current task stops dithering.
- **Traits, skills and memories adjust scores from outside.** A `fearful` trait can lower every behavior tagged `ice` without editing any of them.
- **Steps are reusable** (`goTo`, `work`, `act`, `store`, `enter`), so most new behaviors need no new animation or movement code.
- Plans can be interrupted. An urgent situation makes a person reconsider at once.
- If a plan becomes impossible, the person drops it and chooses again. Nobody gets stuck.

**Unique responses** are ordinary behaviors with narrow conditions. For one flood, the family might shore up the levee, an elder might refuse to leave the graves, and a child might rescue the chickens.

### 3.3 Events

```ts
defineEvent({
  id: 'blight',
  scale: 'minor',                 // ambient | minor | major
  when: (world) => world.season === 'summer' && world.crops.count() > 8,
  weight: (world) => world.weather.wet ? 2 : 1,
  cooldown: years(3),
  conflictsWith: ['volcano'],

  phases: [
    { id: 'spots',  lasts: hours(12), situation: ['crop.blight', 0.4], cue: 'leaf-spots' },
    { id: 'spread', lasts: days(2),   situation: ['crop.blight', 0.8],
      modify: { cropGrowth: 0.2 }, tick: spreadToNeighbors },
    { id: 'after',  lasts: days(4),   modify: { soil: 0.8 }, remember: 'survived:blight' },
  ],
})
```

- **Phases** give each event a warning, a peak and an aftermath. A phase can lead to different next phases, depending on what happened.
- **A director** picks events using their conditions, weights and cooldowns. It allows only one major event at a time, guarantees quiet stretches, and can hold back when the family is already struggling.
- **Three scales:** `ambient` is only atmosphere, `minor` affects a few days, and `major` changes the valley.
- Events can also be started by other events or by a system, not only by chance.

### 3.4 Visitors and animals
People, animals, traders and aliens are all **actors**. An event can bring in actors with their own behaviors and remove them afterward. That covers wandering traders, wolves and bird flocks without separate movement code.

### 3.5 Visual effects
The simulation only emits named cues such as `ash-fall` or `beam-of-light`. The view decides how to draw them. A cue with no artwork yet is skipped with a warning during development, so rules can be written before the art exists.

### 3.6 Messages
Any module can announce news. The bar only displays it, so new events get messages without any interface work.

```ts
announce({
  text: '{name} ABDUCTED BY ALIEN!',
  short: '{name} IS GONE!',        // used if the first is too wide
  kind: 'strange',                 // sets the color
  importance: 3,                   // 1 = everyday, 2 = notable, 3 = major
})
```

- Event phases can include an `announce` line directly.
- Everyday actions are never announced. If the bar changes constantly, people stop reading it.
- Every message goes into a saved history, which later supplies the commit messages for the shared family.
- An automatic check tests every message with the longest allowed name (8 letters).

### 3.7 How your examples fit

| Idea | Module | What it uses |
|---|---|---|
| Foraging | Behavior | Berry and mushroom spots, existing steps |
| Village building | Behavior + content | Building plans as data, shared jobs, map edits |
| Unique flood responses | Behaviors | `flood.*` situations, traits, memories |
| Social systems | System + behaviors | Relationship scores that adjust other choices |
| Farm blight | Event | Crop modifiers, `crop.blight` situation |
| Alien abduction | Event | Visitor, light cue, a person marked `away`, a strange new trait on return |
| Wandering traders | Event + behavior | Visitor with goods, `trade` behavior |
| Flock of birds | Event (ambient) | Visitors and a cue, no effect on the rules |

### 3.8 Groundwork needed from the start
These are cheap now and painful to add later:

- **People can be `present`, `away` or `dead`.** Abductions, journeys and lost sailors all need `away`.
- **People belong to a household.** There is only one at first. A village adds more, and the portraits show the featured household.
- **Population size is a setting,** not a hard-coded six.
- **Goods have a general inventory,** not fixed `food` and `wood` fields.
- **All map changes go through one edit function,** so they are saved, drawn and reversible.
- **Every module has its own random stream,** so adding birds doesn't change who dies next week.
- **Saves store each module's data under its id, with a version.** New modules start fresh in an old world, and removed ones are cleaned up safely.

### 3.9 Working on new modules
- The hidden menu lists every registered event and behavior automatically, with a button to trigger it on a **test copy** of the world.
- `npm run sim -- --years 50 --event blight` reports deaths, stores, and how often each behavior and event occurred.
- `npm test` runs 25 years with every module switched on. It fails if the family shrinks too far, someone gets stuck, or an event leaves anything behind. The headless runner covers longer spans.
- `docs/ADDING.md` has a template for each module type.

## 4. Saving

### First: on the tablet
- Saved in the browser as plain JSON.
- If the tablet was off, the world catches up in one-minute steps.
- Export and import are in the hidden menu, as a backup.

### Later: the family lives in the repo
- The tablet's family is exported and becomes the first snapshot.
- A daily GitHub Action advances the world and commits a snapshot, with a commit message that reads like a chronicle.
- Devices load the latest snapshot and calculate forward to now, so they all show the same family.
- If the Action fails, devices carry on from the last snapshot.
- Rule changes and new modules apply from the next snapshot onward.

This needs the same save to give the same future on every device: seeded randomness only, and no math that can differ between browsers.

## 5. Build order

**Status: steps 1 and 2 are built. Step 1 still needs its check on the real tablet.**

1. **Tablet test.** Static map, portraits and message bar. Check scaling, sharpness and frame rate on the Fire.
2. **Living valley.** Module system, seasons, day and night, food and wood, six aging people, the message bar, saving. The first behaviors are farm, chop wood, eat, sleep, teach and visit a grave. The first event is a **flock of birds**, because it tests the event system with nothing at stake.
3. **Danger.** Spring floods, thin ice, the great flood and the volcano, all as ordinary event modules.
4. **Memory.** Inherited skills and memories, and graves becoming trees.
5. **Shared family.** Snapshots in the repo.
6. **Growing the world.** Foraging, traders, blight, social systems, village building, aliens.

**Test of the design:** if step 3 needs changes to `core` to make the volcano work, the event system isn't finished.

## 6. Risks to check early
- The Fire may report a smaller page than 1280x800, which would blur the pixels.
- The page must run for months: screen wake lock or a kiosk app, plus a quiet nightly reload.
- Many modules can interact in unexpected ways. The long automatic runs and the director's limits are the main protection.

## 7. Art
Roguelike Asset Series: Overworld, pixel art by Aleksandr Makarov (IKnowKingRabbit), https://iknowkingrabbit.itch.io/

The license allows edits and sharing finished projects with credit. Sharing the artwork on its own needs written permission, so the raw pack stays out of the public repo. The site is built locally and only the finished build is published.
