# The family valley: plan

This is the plan for the first version, now at `/family.html`. The main version is planned in [docs/CITY.md](docs/CITY.md).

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
| Great drought | About 20 days, then 7 to bloom |

### Family
- The valley holds about nine people, and never more than eleven, in up to four houses. **The wall shows the main house.**
- **Marriage:** single adults court someone unrelated, often a visitor who comes down the road. After a few days there is a wedding by the fire.
- **Births** go to married couples. The gap between births stretches as the valley fills, which keeps ages staggered.
- **Settlers** arrive if the valley is nearly empty, so it always recovers.
- After a death in the main house, the portrait frame holds a flame for 20 hours. Then the next person takes the place, if there is one.
- **Skills** have named levels: capable, good, master. Better workers are faster and bring home more. Masters are rare.
- Old graves crumble and become trees.

### Fields
- Each spring the family decides where to plant. Tired fields are left to go wild, and new ones are cleared, so no two years look the same. A field lasts two years at most.
- The number of fields follows the number of people. Some get a fence.
- In a drought, people plant beside the water that is left.

### Festivals
One on the second evening of each season: the planting feast, the midsummer fire, the harvest supper, and lanterns for the dead. A hungry valley goes without.

### Houses
- Built in visible stages from wood that is also needed for the fire.
- They wear out, faster when empty and fastest under water. Repairs help, but even a good house lasts only about 75 days.
- An empty house goes dark. If nobody claims it, it falls down and the forest covers it.
- When the main house is crowded, a young couple moves out. When it is too quiet, relatives come home.
- Once in a while the family builds a great house and moves in, leaving the old one for someone else.
- **New houses go somewhere new.** Recent sites are avoided, and each house gets one of five looks. A great house can have its wing on either side. Houses built in a drought are mud brick, and stay long after it ends.
- **People build above the highest water that anyone alive remembers,** and as near the river as that allows. A great flood is forgotten within a lifetime.

### Disasters
| | Great flood | Volcano | Great drought |
|---|---|---|---|
| How often | About every two months | About every four months | As rare as the volcano |
| Warning | None: spring's melt never drains | A day and a half of smoke | Three days while the land dries, tile by tile |
| At its worst | A year of high water, with fishing from boats | Eleven hours of lava, which **always reaches the main house** | The lake shrinks to an oasis, and sand covers the valley, and every house is patched with mud |
| Aftermath | A year of rich soil | A year of ash, a year of thin harvests, then a rich one | One day of rain, then a week of bloom |
| The family | Shelters in any dry house | Flees, then sleeps around the fire until a new house is built, usually for a night or two | Farms and fishes at the oasis, and explores the ruins |
| Leaves behind | Ruined houses | Cooled lava that lasts about 90 days | Mud brick houses. The wind uncovers a **buried pyramid**, then buries it again. Once everyone who saw it has died, it is forgotten |

### Light and weather
- **The ground has color where there is life:** around homes, fields, trees and water. The wild edges stay black.
- The clock sets how much color shows, and the season sets which: fresh green, deep green, russet, then almost black in winter. Ash is gray and drought is sand.
- The ground is plain tiles in four flat shades. Each tile changes by itself, one step at a time, so nothing fades or flashes.
- Dawn and dusk have about an hour of faint light beams. Clear days have slow cloud shadows. Now and then a day is overcast, with light rain outside winter.
- Night is deep blue, never fully black, with firelight, lit windows, moonlight on the water, and fireflies in spring and summer. Chimneys smoke in winter and at mealtimes.

### Screen
- **Any screen works.** `src/view/layout.ts` arranges it from the real size, and again when it changes or turns. The Fire is the reference, and always pixel-exact.
- **On the Fire (1280x800):** portraits on the left (160 px), map on the right (35x22 tiles, 16 px tiles at 2x), message bar below the map (1120x96).
- **Sideways screens** keep that shape, with one to six portraits depending on the height.
- **Upright screens** put up to four portraits in a row on top, then the map, then the news on two lines.
- When frames are left out, those with someone in them come first.
- A screen of another shape shows part of the valley, centered on home. It still moves to events, and dragging looks around for 45 seconds.
- Portraits are 16x16 pixel art at 7x (112 px), with an activity icon and 15 dots, each worth two days of life.
- Tapping can show information. It never changes the world.
- **When someone is in the news,** their portrait opens large beside the message for 15 seconds. The dead are shown one last time.
- **When news has a place,** the map slowly moves in to twice its size for 45 seconds, then back out. It moves aside while a portrait is open, and drifts back to center when the portrait closes. If the screen was asleep, big news from the last 12 hours still gets its moment. Tapping the map returns early. Everyday news never moves the view.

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
- **Jobs** *(with levees)*: shared work that several people can join, such as shoring up a levee or raising a house.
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
| Foraging | Behavior | *Built* |
| Village building | System + behaviors | *Built* |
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
- The hidden menu lists every registered event and behavior automatically, with a button to trigger it on a **test copy** of the world. Long events also have buttons for their best parts. A button that can't work says why.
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

**Status: steps 1 to 3 are built, except thin ice and levees. Step 1 still needs its check on the real tablet.**

1. **Tablet test.** Static map, portraits and message bar. Check scaling, sharpness and frame rate on the Fire.
2. **The valley comes alive.** Module system, seasons, day and night, food and wood, six aging people, the message bar, saving. The first behaviors are farm, chop wood, eat, sleep, teach and visit a grave. The first event is a **flock of birds**, because it tests the event system with nothing at stake.
3. **Life and danger.** Marriage, births, festivals, skills and houses, moving fields, then the great flood, the volcano and the great drought as ordinary event modules. *Still to come: thin ice, and levees as a shared job.*
4. **Memory.** Inherited skills and memories, and graves becoming trees.
5. **Shared family.** Snapshots in the repo.
6. **Growing the world.** Traders, blight, friendships and feuds, aliens.

**Test of the design:** the volcano and the flood needed no changes to how events run. New kinds of land (lava, burning trees) did need an entry each in the path costs and the picture list.

## 6. Risks to check early
- The Fire may report a smaller page than 1280x800, which would blur the pixels.
- The page must run for months: screen wake lock or a kiosk app, plus a quiet nightly reload.
- Many modules can interact in unexpected ways. The long automatic runs and the director's limits are the main protection.

## 7. Art
Roguelike Asset Series: Overworld, pixel art by Aleksandr Makarov (IKnowKingRabbit), https://iknowkingrabbit.itch.io/

The license allows edits and sharing finished projects with credit. Sharing the artwork on its own needs written permission, so the raw pack stays out of the public repo. The site is built locally and only the finished build is published.
