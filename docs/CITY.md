# Little Wall World: the plan

One valley, one people. Two of them build a cabin, and if they last, their valley becomes a city that builds a wonder, shines for a while, and ends. There are five ages so far: the pyramid, the age of water, the age of magma, the polluted age and the green age. Run `npm run dev` and open the page, or `/?seed=7` for a sped-up copy of valley 7, and `/?seed=7&age=water`, `&age=magma`, `&age=polluted` or `&age=green` to start at a later age.

## The pyramid age

| Stage | Begins when | What you see |
|---|---|---|
| Two people | The first morning | They walk into a green valley, make a fire, and build a cabin before dark |
| The dust | Day 3 | Sand blows in from the left and the jungle dries around them |
| Hamlet | 3 houses | Footpaths that join the doors, the first fields |
| Village | 8 houses | Lanes, canals, more fields |
| The wonder | 14 people and four houses | Quarries and stone roads. Building slows or stops when people suffer |
| Golden age | The last stone | Stone comes in from the quarries, and people relay the city by hand from the wonder outward, into avenues, pools and gardens |
| The end | 24 days later | Rain, then a flood. A few live, on the pyramid and on rafts |

## Fire

`blaze.ts` decides everything about a fire: which tiles catch and when, which houses, and whose clothes. It spreads downwind through yards, ripe crops and planks, burns for two or three valley days, and takes a third of the houses at most. A few people may die of it once there are nine or more.

- `brigade.ts` moves the people, the same way in both ages. Those on fire run for water, or roll on the ground. Everyone else carries buckets, or shovels sand where water is far away.
- `flames.ts` draws it. Flames, smoke and glow move slowly and never flash.
- The ground stays black for ten days, about 30 hours on the wall, and grows over. Burnt houses leave a shell until somebody builds there again.
- On the water, planks burn through and are laid again afterward.
- **Water stops it.** At sea it only spreads between planks, gardens and houses that touch, and only to what was built before it began. When burning planks give way, the flames go out with a puff of steam.

## The age of water

It begins with the people the flood left on the pyramid, with the same faces, and ends when most of them walk away to find green land. Seven stay.

| Stage | Begins when | What you see |
|---|---|---|
| Rafts | The first morning | Most of them sail on. Five stay, and lean a cabin against the old pyramid. The drowned city shows through the water |
| Village | 8 houses | Houses on ragged planks, walkways between them, gardens on rafts, kelp, fishing boats with lamps at night |
| The ring | About 14 people | White stone comes by boat from the foot of the mountains. The wall holds the sea out |
| The pyramid falls | Partway through | It breaks up and slides under, with the nearest planks and houses. Its stones stay as a reef |
| The first gardens | The ring is a third done | They weave two round islands, carry earth onto them, and plant them |
| Golden age | The last stone | The town is taken up plank by plank, newest house first, and a garden island is woven wherever there's room. Bridges join them |
| The end | 24 days later | The sea runs out, the gardens wither, the boats lie on the sand, the mountain smokes, and they leave |

- **Boats are real.** Each stays where it was left, and whoever needs one walks to it. If there's none, they build one where they are. One boat too many is taken apart for its wood. A boat shut in by new planks is dragged over them.
- **Storms** take the place of sand and high water. A pier breaks, sometimes a house is carried off, and they mend the pier afterward.
- **Fog** rolls in and nobody goes fishing. Two or three boats are lost in it, with only their lanterns showing, and people light beacons at the ends of the planks. Most find their way home when it lifts. Now and then one never does.
- **The red tide** starts at one edge and stains the whole sea. The fish float up dead and the kelp dies, so it does the work of a famine.
- **A waterspout** crosses the map, right through the town. It tears up planks and gardens, takes up to three houses, throws boats, and carries off anyone too slow. They're dropped in the sea, and swim home. It kills nobody.
- **The great wave** comes at most once an age, and only to a village that can live through it. First the sea draws back: boats lie on the sand, and people go out to pick up the stranded fish. Then they run indoors, and it goes over everything. It takes up to a third of the houses, and a few people with them.
- **Swimming is for fun.** On calm, warm days a few people jump off the decks, swim about close by, or float on their backs. Otherwise they're only in the water because something has gone wrong: a fire, a wave, a waterspout.
- **Wood drifts past.** Tree trunks come in on the current, and somebody rows out for them.
- **Fish** swim in four shoals, and the boats go to where they are. In a hungry year there are fewer.
- **The dead** are laid on an island of their own, a plank at a time. In the golden age it's planted with white trees.
- **Houses are shared.** In the golden age about fifteen houses hold everyone, a big family in each.
- **The garden city** is the same above the middle line as below it, and more than half of it stays open water.

`sea-plan.ts` decides where things go, `sea.ts` holds the rules that differ, `perils.ts` the fog, red tide, waterspout and great wave, `sailors.ts` the people and boats, and `sea-view.ts` and `perils-view.ts` the drawing. The rules run an hour ahead of the picture, so a plank or a house is only lost on the screen when the wind or the wave is seen to reach it. Everything else is shared with the pyramid age. In `sim.ts`, `follow` decides which age comes next.

## The age of magma

It begins on the dry sea bed with the seven who stayed, and ends when the last of them leave to find the sun. Long after, the polluted age begins around what they built.

| Stage | Begins when | What you see |
|---|---|---|
| By the ring | The first morning | Seven people, two hot springs, and dead garden islands crumbling away. Lava starts down the mountain |
| Village | 8 houses | Cabins on black rock, fields beside the springs, and glowing mushrooms spreading out from the water |
| The furnace | About 14 people | Stone comes on foot from the mountains. First the legs, then the body, then the face, with dark eyes |
| The ring falls | Partway through | It lies as rubble until people have carried it off |
| Golden age | The last stone | The eyes light up and the river of lava goes still. People take down the old houses, dig canals, bridge them and raise pale houses. Then lava runs from the furnace's door into the canals, one after another |
| The lantern festival | Halfway through that | Every evening they carry paper lanterns to the square and let them go |
| The end | 24 days later | Ash covers the sun, the mushrooms turn gray one by one, the canals go dark from the far ends inward, the first snow falls, and they leave |

- **Lava creeps a tile at a time**, and everyone can outrun it. The town is planned clear of every way the rivers can take. Every two weeks or so a river goes cold and another finds a new path.
- **A breakout** is the exception: lava leaves its bed and heads for a house. People pile stones in its way. A little under half the time that saves the house.
- **Ashfall** is this age's first winter, and about one first family in eight doesn't live through it. Afterward the ash is swept up around the houses, and blows away everywhere else.
- **An earthquake** splits the ground, and up to two houses fall in. The crack is filled by hand.
- **Burning stones** fly out of the mountain. Most hit nothing, but one may set a house on fire.
- **Hot springs** are the only water. When everything beside the open ones has been planted, another bursts out of the ground.
- **Mushrooms** are the wild food, so in a famine they're stripped, and grow back later.

`magma-plan.ts` decides where things go, `magma.ts` holds the rules that differ, `diggers.ts` the people, and `magma-view.ts` the drawing. A canal only fills once all of it has been dug and its bridges stand.

## The polluted age

It begins long after, in a green valley where the old Furnace still smokes. A few people move in, and then poison leaks out of it.

| Stage | Begins when | What you see |
|---|---|---|
| Green valley | The first morning | Grass, trees, a spring, and smoke from the furnace |
| The poison | A few days in | It creeps out from the furnace, and the grass browns ahead of it. Trees turn into mushrooms, and the fields it reaches are lost. Crops only grow where the ground is green |
| Village | 4 houses | Homes around the spring, and on two or three green patches that people keep alive farther out |
| The bubble | About 14 people | Stone from the pit for a low wall, then glass, fired in the old furnace, and in a kiln once that has fallen. It's set pane by pane from ladders |
| The furnace falls | Partway through | It's carried off by hand |
| Golden age | The last pane | Outside, they open a geyser, wall it in and glaze it. When it's finished they take down the glass between, and it joins the first bubble. They dig a stream to it, and add houses and a field. Then the next one |
| The end | 24 days later | One giant geyser breaks the top of the bubble, rains down its sides, and washes the valley clean |

- **The lake decides what comes next.** The water it leaves in the middle leaks away, by a different amount each time, and leaves mud and then rich ground, which people plant. The green age begins there, around what's left of it. About one time in three it never drains. It rises until people take to rafts, and the age of water begins, with the broken bubble as its ruin.
- **No two are alike.** `polluted-plan.ts` places everything from the seed: the bubble, its shape and the pattern of its panes, the pit, and where each geyser is and which way its bubble joins on. There are two to four of them.
- **Eight pairs of colors** take turns, one valley after another. The ground, trees and houses are the tileset's own, recolored. The furnace is dark iron and red in all of them. People keep their colors, and the sick turn green.
- **The poison makes people sick.** It builds up in them while they're out in it. They turn green and glow, more the sicker they are, on the map and in the crowd. They go around it if they can. Before it gets too bad they drop what they're doing and head for the nearest grass, and they rest there until their color comes back.
- **Green patches** are the only other places to live. Pail after pail is carried to them from the spring. Rain and smog set them back, and so does having too few hands. A patch dries out from its edge inward, and when it's lost, its field dies and its houses are left to the poison. About a week later they plant it again, and once it's green they mend the houses.
- **Now and then somebody goes too far**, mostly when a patch is lost, and falls out there.
- **Whatever people make starts clean** and gets dirty: houses, paths, fields and graves. They scrub it off with a pail, the dirtiest first, and it starts over. The houses they leave in the golden age aren't cleaned any more.
- **Acid rain** is common. It burns the grass brown wherever there's no glass over it, which takes about a day to grow back, and it helps the poison along. People run indoors. Now and then it eats a hole in a roof, and somebody patches it.
- **Smog** rolls in as two thin sheets that slide over each other, and nobody works in it.
- **Thunderstorms** set fires. The light swells and fades, and never flashes.
- **A wave of poison** climbs over the land from one edge. It flows around the bubble once that stands.
- **Magma** breaks through and runs for the edge of the map.
- **A pane may break.** Poison gets in around it until somebody has set a new one.
- **Smoke** rises from one to three vents, which come and go.
- **Clean geysers** open outside too. The bigger one is, the more ground it turns green. When it stops, the green dies back.

`bubble.ts` is the shape of the bubble, `polluted.ts` holds the rules that differ, `patches.ts` the green patches, `glaziers.ts` the people, and `polluted-view.ts` the drawing, with `bubble-view.ts` for the glass, `toxic.ts` for the colors and weather, and `jets.ts` for the geysers. The bubble, the geysers, the poison, the kiln, the giant mushrooms and the two-headed deer are drawn here, since the tileset has none.

## The green age

It begins where the polluted age's lake drained, inside what's left of the old bubble's wall. The golden age comes first here, and then the war.

| Stage | Begins when | What you see |
|---|---|---|
| Green valley | The first morning | Four people, open grass, some trees, the lake, and the old wall |
| Golden age | About 24 people | They take the old wall apart for its stone, dig a pool and channels, pave the paths, and plant the great garden bed by bed |
| Nobody planted this one | The garden is finished | A young tree comes up in the pool. People water it. The flowers near it die |
| War | About 6 days later | The garden turns on them. The great tree opens its eyes, dark ground spreads, and the trees get up |
| The end | It's burned down, or it's full grown | It burns, or it drinks the valley dry |

- **The garden** is different every time: four fenced parts, each planted with something else, around a pool, with stone paths, bridges, a pavilion, statues and lanterns. `green-plan.ts` lays it out in pieces small enough for one person.
- **Food comes from fighting.** Nothing they sow grows once the war is on, so they go after the trees. A tree that's cut down is food for days. One that's burned is safer to go near, and is no use to anyone.
- **The trees fight back.** Fruit trees throw fruit, pines shoot needles, round trees swing a branch and send people flying, and bare ones stab roots up through the ground.
- **It turns people into trees.** A root comes up around somebody, there's a burst of leaves, and a tree stands there in their clothes. That person is dead, and the tree fights like any other. When it's felled, they carry it home and bury it.
- **The fortress.** As soon as the war starts they wall off as much of the town as they can, from the mountains down, with a gate, watchtowers and torches. Then they build a smaller wall inside the big one. The tree takes no ground behind a wall that stands. Marching trees beat on it and leave gaps, which people mend. Now and then the big wall falls and they hold the small one, until they win the rest back in winter. `fort.ts` places both.
- **Too much of everything.** The tree's ground is dense and green, with blossom in spring and red leaves in autumn. About one valley in five has a dark purple one.
- **The year matters.** Everything attacks in spring and summer, slows in autumn, and sleeps under the snow in winter. That's when people chop and burn their way back. Now and then a winter has no snow.
- **Trouble of its own:** pollen that makes people sick, seeds as big as barrels, graves that sprout, thunderstorms that set the thorns on fire, trees that march on the walls, and days when the trees keep away and there's nothing to eat.
- **It's always decided by a night raid.** On a winter night fourteen of them go for the great tree with torches and axes. It can fail, and then the tree surges.
- **If people win,** the great tree burns and all its trees come down. They have about two weeks to bury, mend and plant. All that time fire creeps along its dead root toward the mountain, and when it gets there, lava pours back down the same way, and the age of magma begins around the burnt tree.
- **If the tree wins,** it drinks the lake, its leaves turn gold, and the valley turns to dust. They leave, and the pyramid age begins on the sand, around the dead tree. That happens about two times in three.
- **It's the deadliest age**, and it always leaves enough people to carry on.
- **In the sped-up copy** the raid, the building of the wall, and anyone being turned go by slower, or they'd be over in a second or two.

`green.ts` holds the rules that differ, `wardens.ts` the people, and `green-view.ts` the drawing. The vines, torn ground, eyes, legs, flowers in the beds, walls, towers and weapons are drawn in `green-art.ts`. The trees themselves, and the great tree, are the tileset's own, recolored.

## Time

Sixteen days go by in the valley for each real one, so every real day is two years there.

| In the valley | On the wall |
|---|---|
| A day | An hour and a half |
| The great wave crossing the map | An hour and a half |
| Sandstorm | 2 hours |
| Waterspout | 3 hours |
| Fog | 4 hours |
| Blizzard | 5 hours |
| High water | 7 hours |
| From one harvest of a field to the next | 8 hours |
| Red tide | 8 hours |
| Famine | 9 hours |
| Fever | 11 hours |
| Clearing the fallen wonder | Half a day |
| Golden age | A day and a half |
| A life | 3 to 4 days |
| An age | Six to seven days |

- `HOUR_MS` in `real.ts` sets the speed of everything. `LONG` in `sim.ts` stretches only the slow things: lives, growth, the pyramid and the golden age.
- Work takes longer here than in the sped-up copy. A house takes about 20 minutes, and rubble several minutes a tile. Between jobs, people hoe the fields and gather beside the lake.
- When the page opens, it runs through whatever was missed before it shows anything.

## Golden ages

A golden age lasts a day and a half, and nothing about it is safe.

- **For the first half day nothing goes wrong,** so the city can be seen going up. The avenues, houses and gardens around the pyramid are all there by then. The islands, canals and bubbles of later ages go on being added.
- **Then the weather and the trouble of that age come as they always do:** wind and drifting sand, snow, fever, fires, high water, waterspouts, lava, broken panes. One big thing at most, and a few small ones. In the last days they come closer together, and some of it is never mended.
- **A golden house is a house like any other.** `golden.ts` gives each one a plot when the wonder is finished, so it burns, floods, falls in and is built again by the same rules as every house before it. The old town's houses are marked as `left` and taken down.
- **Ground can be lost too.** High water lifts the paving, and storms and waves tear pieces out of the garden islands. `broken` keeps what was torn up and when, and the people lay it again tile by tile. Sand lies on the avenues until somebody sweeps it off.
- **About a third of the houses can be gone at once,** and never more than that by much. While more than a fifth of them are missing, nothing new happens. Nobody goes hungry, and the wonder itself is never harmed.
- **When there's nothing to mend,** people look after the gardens and walk the avenues, and in the evening they gather at the foot of the pyramid.

## One world for everyone

There's no server. The same starting point always plays out the same way, so every browser can work out the same world by itself.

- **`world.json`** is published beside the page: the world as it stood when the site was last published. Every browser carries on from there.
- **An update changes only the future.** `rules.mjs`, the simulation on its own, is published too. The next `npm run deploy` first carries the world up to the present with the rules it was published with, and hands it to the new ones. If the new version can't take it through the next age, nothing is published.
- **`npm run restart`** publishes a new world instead.
- **Open pages** look for a new world every two minutes, and reload if there's a new version of the page.
- **What's shared** is everything in `sim.ts`: people, houses, weather, deaths and news. Where exactly each person is walking is up to each screen.
- **Only arithmetic that every browser does alike** is allowed in `sim.ts`, `sea.ts`, `layout.ts`, `land.ts`, and each age's plan and rules, so no `Math.hypot`, `Math.sin` or `**`. A test checks. Nothing that draws may change the valley.

## The wonder of the age before

It's a ruin when the age begins, and it goes on losing pieces. Between about a third and two thirds of the way through the age, it falls.

- **It never surprises anyone.** Pieces come away for weeks, and a day before the end it groans.
- **Those under it die,** and houses it lands on are crushed. Most lose about five people, some nobody, and never more than three in ten.
- **They clear the rubble by hand,** a row at a time, over nine or ten days. Nothing is built on ground that's still covered, and the new wonder goes up at half speed meanwhile.
- **Then the town is laid out again.** A lane runs through where it stood, with a new quarter of houses along it.

In `sim.ts`: `falls` is when it's due, `topple` brings it down, and `cleared` sets how fast the ground comes free.

## Day and night

The sun sets around seven and rises around five, valley time, so on the wall there's a night every three hours, and it's dark for about one of them.

- **People go home to bed,** each at their own time, and walk out again in the morning. A few sit up by the fire. Work stops, and a house half built waits.
- **Light comes from things that give light:** the fire, lamps in the houses, which go out one by one toward midnight, braziers in the golden city, and a house on fire. Night falls in steps, block by block, and never blinks.
- **In the side panel** the crowd dims, and whoever is asleep has their eyes closed.
- In the sped-up copy it's always day, except at "A minute a day". Any faster, the nights would flicker.
- The simulation only builds and hauls in working hours, and the old wonder only falls by day, when it can be seen.

## Winter

The same in every age. `winter.ts` has the rules, `snowfolk.ts` the people, and `snow-view.ts` the drawing.

- **When it comes.** In the ages of water and magma and the polluted age, most years have a winter, about two days long. The green age has had its own from the start. In the sand it snows overnight and is gone by the next evening, though it lies deeper and longer against the pyramid and the old tree.
- **Nobody has to hide from it.** Only a blizzard keeps people in, and those come to first families and on the water.
- **They clear it.** Doorsteps and paths are shoveled a tile at a time, and the snow is thrown on a few heaps. It keeps snowing a little, so they're never quite done.
- **Bonfires hold it back.** One or two stand beside each field, lit and fed by hand. Crops outside the circles die, and are sown again in spring.
- **Bonfires get away.** Under snow nothing burns, but around a bonfire everything is dry. From there it's a fire like any other: `blaze.ts` treats the ground, houses, the food store, the log wall, the big tree and people all alike. Places with fewer than twenty people are spared.
- **They enjoy it.** Children come out of their own doors to roll snowmen and throw snowballs. Grown people skate and cut holes to fish through wherever water freezes, and hang lanterns on a tree.
- **It covers the poison.** While the snow is deep in the polluted age, people can go anywhere.
- **It melts.** Snowmen slump, heaps shrink, and whoever is still on the ice walks in.

The children, snowmen, shovels, heaps, lanterns and ice are drawn here. The trees, fires, pots and grown people are from the tileset.

## Paths

The same in every age on land. `trails.ts` decides where they go, and `steps.ts` finds the way for anyone on foot.

- **One network.** Every house, field, quarry, store, woodpile, graveyard and warm spring gets a path to the nearest path there is already. It grows with the town, and there are never two pieces of it.
- **By hand, and by foot.** Somebody lays each tile, or it comes from people walking over it. Over the next days it's worn wider and barer. Everyone keeps to it where that isn't much farther.
- **Bridges.** A path that has to cross a canal gets planks, and so does every sixth tile of a canal. People walk around open water.
- "Footpaths join the houses" is only said once the first four houses really are joined.
- **Footprints.** Everyone leaves them, on any ground, and they fade within about ten seconds. In snow they last: where many have gone they run together into a trodden trail, and new snow slowly fills them. `prints.ts` draws them.

## Sand

`sand.ts` moves it, `sand-view.ts` draws it, and `crew.ts` digs.

- **Real grains.** Every block of two pixels has a number of grains on it. Every three hours the wind picks some up and carries them on. They settle in the shelter of something higher, or against a wall, and a pile that's too steep slides. Nobody draws a dune.
- **Never the same.** Each valley has a wind of its own, from the left or the right. Gusts come and go in bands, new sand comes in at a few places along the edge, and some ground holds it better.
- **A storm** blows every hour and drops sand all over the valley, more here than there. Afterward it takes days to dig out.
- **People decide with shovels.** As many as can be spared clear what matters most: a house in danger, canals, doorsteps, paths, and then the fields, the nearest first. Whatever they don't get to in time is lost: crops under it die, and past a choked canal the fields dry out.
- **Nothing goes by itself.** A tile stays covered on screen until somebody has dug there. While they build, what they dig up is carried to the pyramid, for the ramp the stones go up. In the golden age the ramp is dug away.
- **Fences** of reeds with palms behind them go up on the windy side, and hold until the sand is as high as they are.
- **Edge houses.** Now and then a dune leans on one. They dig it free, or leave it, and later the wind may give it back. The middle of town is never lost.
- **After a storm** somebody may be buried. Three others dig them out, in time or not.
- **Old things** lie in the ground, and are found once a dune has passed over them. Children build castles, and the wind wears them down.

## Wood

`wood.ts` decides which tree is cut next, `woodfolk.ts` has the people, and `wood-view.ts` draws it.

- **Cut, carried, stacked, used.** A tree is chopped down, falls, and becomes three logs, which are carried one at a time to a stack near the fire. Houses, roofs, bridges, boats, stakes and bonfires take logs from it, and so does the fire every evening.
- **The woods move back.** The nearest trees go first. A stump sends up a shoot after four days, and it's a tree again after eleven.
- **Nothing waits for it.** With no trees near they walk farther, and with none at all they build anyway, so an age is as long as it was.
- **What there is.** Trees in the green valley, dead ones in the sand, giant mushrooms among the lava, whatever still grows in the poison, and driftwood at sea. Fire and lava take trees too, and leave no logs.

The stumps and axes are drawn here, and so are the giant mushrooms. The trees and logs are from the tileset.

## Threats

Only one comes at a time, and each builds up before it hurts.

| Threat | In the valley | How it hurts |
|---|---|---|
| Blizzard | Snow covers the land, and everyone stays in | Deadly to a first family |
| Hunger | The food store empties, fields go bare, people strip the bushes, crows gather | Kills slowly once the food is gone |
| Sickness | Green mist spreads from house to house | Worst in a crowded city |
| Flood | The lake climbs over fields and low houses | Takes houses and crops |
| Sand | A storm buries fields, canals and lanes | Stops work, ruins crops |
| Acid rain, smog, thunder, the poison wave, magma, a broken pane | Only in the polluted age, described there | Roofs, houses, work and health |
| Pollen, roots, seeds, marching trees, sprouting graves | Only in the green age, described there | Lives, houses, health and food |
| Fog, red tide, waterspout, great wave | Only in the age of water, described there | Boats, food, houses and planks |
| Fire | A house or a bonfire starts it, and sparks jump to whatever is dry | Takes houses, fields, food, log walls and people |

**Hunger never touches the colors of the valley.** You see it in the food, and in what people do about it:

- **The store** stands near the first cabin. It holds as many sacks and baskets as there's food for, in good times too. Every one is carried in by somebody, and carried off by somebody.
- **The fields** die from one corner outward: brown stalks first, then bare soil.
- **The bushes and gardens** are stripped, those nearest the houses first. They take up to six days to grow back once everyone is fed.
- **Work stops** when it gets bad. Stones and tools are left where they were put down, a line forms at the pot, and people sit in their doorways.

**How cruel it is:** about one first family in three dies out. Once there's a village, losing everyone is rare. A whole city is never lost without days of visible trouble first.

**When everyone is gone,** the houses stay. After two or three days a new family finds them, patches them up and carries on. Paths, fields and the wonder are kept, so it costs about a week at most.

## The side panel

1. **The wonder**, as a dark outline until it's begun.
2. **The crowd**, one face for each person, with the number of people below it, and how long the village has stood. It counts days for the first year, then years and days. A year is eight days, two for each season. Two faces fill the space, and a city packs it. The crowd is the valley: whatever happens there happens to them.
   - **Each face shows what's happening to that person.** The sick turn green and bubble, the hungry go gray and hollow, the cold turn blue under a cap of snow, and those whose house has burned are sooty. In the golden age they smile and wear gold.
   - **Weather falls on all of them.** Snow and ash pile up from the bottom, floodwater rises, and sand drifts in with the wind. The more of the crowd it swallows, the worse it is, but never more than half.
   - **Families sit together,** and neighbors sit near neighbors, so a fever spreads through the crowd in patches as it does through the streets. People keep their seats.
   - **The dead leave a grave marker for a day,** then an empty place until a baby takes it.
   - **Lives are visible.** A life lasts about a hundred days: a baby, a child at 7, grown at 15, gray at about 70.

## Nothing is told unless it happens

A rule for everything added here: if a message says it, it must be on the screen, when it's said.

- The simulation can tag a message with what it `waits` for, and the message bar holds it until the view says it can be seen.
- Urgent news goes ahead of the rest, and old news is dropped.
- People don't appear or vanish. They come in from the edge or out of a door, go home, or are seen to die.

## The graveyard

The first ten dead each get a grave, and after that one stands for every three, up to 40 where there's room. Somebody digs each one. New graves are bare earth and a cross, and old ones weather to stone among weeds. The golden city is planned around them, as a garden with a wall and a gate.

## The camera

It starts close on the first two people, steps back to watch the sand blow in, and pulls back again as the valley grows. Up close it keeps everyone in the picture, but it stays still until somebody is about to walk out of it.

## How the code is split

- `src/city/sim.ts` runs the valley an hour at a time and knows nothing about drawing. The same seed always tells the same story.
- `src/city/layout.ts` decides where things go: houses, footpaths, graves, and the golden city.
- `src/city/golden.ts` turns the golden city's houses into real ones, and keeps track of what has to be built again.
- `src/city/trails.ts` decides where footpaths go, and `src/city/wood.ts` which trees are cut.
- `src/city/folk.ts` holds the people you see working, in every age: how they take on work and leave it, build a house, bring in the harvest, stand on the scaffolding, eat, sleep, come and go. Nothing is shown as built until one of them has done it. `people-view.ts` draws them, and `seen.ts` tells the message bar what they've been seen to do.
- `src/city/crew.ts` adds what only the first age needs: sand, canals, the golden streets and the climb in the last flood. `sailors.ts` adds boats and swimming.
- `src/city/keys.ts` names every piece of work, `home.ts` finds the pot, the store and wild food, and `plans.ts` finds the plan of any age. `hearth.ts` places the pot and the store on the first map, and `town.ts` holds what the plans of the other ages share.
- `src/city/ruin.ts` brings down the old wonder in any age, and `land-view.ts` has the mountains, graves and clouds they all draw.
- `test/ages.ts` runs a valley of any age with its people, and `test/ages.test.ts` holds what must be true in all of them.
- `src/city/walkers.ts` is what the people of the ages of magma, poison and trees share, and `src/city/land-view.ts` how their land is drawn. `diggers.ts`, `glaziers.ts` and `wardens.ts`, and `magma-view.ts`, `polluted-view.ts` and `green-view.ts`, add only what's different.
- `src/city/bar.ts` is the message bar.
- `src/city/camera.ts` decides what the picture shows.
- `src/city/view.ts` draws the valley, `src/city/side.ts` the panel, `src/city/seats.ts` decides who sits where in it, `src/city/real.ts` keeps time and saves, and `src/city/main.ts` runs the page and its menu.


## Not here yet

The age of ice, the ring becoming the next age's ruin, and the tall layout.
