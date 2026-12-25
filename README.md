# Living Valley

A slow, cozy pixel-art world for a wall-mounted Amazon Fire HD 8 (10th gen). One family farms, fishes, marries, builds and grows old, while the seasons change around them and, now and then, the river, the volcano or a long drought takes something back. A season lasts two real days, and a life lasts about a month.

See [PLAN.md](PLAN.md) for the full design and [docs/ADDING.md](docs/ADDING.md) for adding behaviors and events.

## Run it

You need Node 22 or newer.

```
npm install
npm run dev
```

`npm run dev` prints a Network address. Open that on the tablet, if it's on the same Wi-Fi.

| Command | What it does |
|---|---|
| `npm run dev` | Runs the site and reloads as you edit |
| `npm test` | Checks family life, saving, messages and every event |
| `npm run sim -- --years 50 --seed 7` | Simulates years without a screen and reports the balance. Add `--log` for the story, or `--event birds` to force an event |
| `npm run build` | Builds the site into `dist` |
| `npm run deploy` | Builds, then pushes only `dist` to the `gh-pages` branch |

## The art

The tiles are from [Roguelike Asset Series: Overworld](https://iknowkingrabbit.itch.io/ras-overworld). The license doesn't allow sharing the art on its own, so **the `art` folder is not in git**. On a new computer, download the pack and save three of its sheets as:

- `art/tileset.png` (TilesetSpriteSheet)
- `art/characters.png` (CharactersSpriteSheet)
- `art/animated.png` (2FrameAnimTilesetSpriteSheet)

## On the wall

- **The portraits** show whoever lives in the main house. People who move out leave the wall, but stay in the valley and in the news.
- **Tap a portrait** to see who it is.
- **Drag the map** to look around, on screens that can't show the whole valley.
- **Tap the message bar** for recent history.
- **Hold the message bar** for the hidden menu: a fast-forward test copy, event triggers, backups, and screen and speed readings.

The family is saved in the tablet's browser. Clearing the browser's data ends it, so make a backup from the hidden menu now and then. The address matters too: a family started on the dev server doesn't appear on the published site until you move it with a backup.

## Publishing

1. Create an empty repo on GitHub and add it as `origin`.
2. Push `main`, then run `npm run deploy`.
3. In the repo's settings, set Pages to serve the `gh-pages` branch.

## Credits

Pixel art by Aleksandr Makarov (IKnowKingRabbit)
https://iknowkingrabbit.itch.io/

## Ages of wonders (a trial)

`wonders.html` is a sped-up trial of a different idea: one city builds a wonder, reaches its golden age, and drowns. Run `npm run dev` and open `/wonders.html`. Add `?seed=7` to see the same valley again.

- `src/wonders/land.ts` finds ground for the wonder and lays out the city around it: winding lanes, plots with yards, and fields along the lake and its canals.
- `src/wonders/sim.ts` runs the age an hour at a time.
- `src/wonders/view.ts` draws it. The people walking about are only for show.

## Cabin to city (a trial)

`city.html` is a sped-up trial of the newest idea: two people build a cabin, and their valley grows into a golden city, if the weather, hunger and fever let it. Run `npm run dev` and open `/city.html`. The plan is in [docs/CITY.md](docs/CITY.md).
