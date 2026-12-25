# Living Valley

A slow, cozy pixel-art world for a wall-mounted Amazon Fire HD 8 (10th gen). Two people build a cabin in the sand. If the weather, hunger and fever let them, their valley grows into a city that builds a pyramid, has its golden age, and is lost to a flood. The ruins of the age before stand beside them, until they fall.

**It still runs as a sped-up trial,** with buttons under the picture. Running on the real clock and saving aren't built yet.

- [docs/CITY.md](docs/CITY.md) is the plan, and says how the code is split.
- Open `/?seed=7` to see the same valley again.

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
| `npm test` | Checks the valley, its people, and that whatever is told is shown. Takes about half a minute |
| `npm run test:all` | The same, and the family valley too. Run it after changing `src/core` or `src/view` |
| `npm run sim -- --years 50 --seed 7` | Simulates years of the family version without a screen and reports the balance. Add `--log` for the story, or `--event birds` to force an event |
| `npm run build` | Builds the site into `dist` |
| `npm run deploy` | Builds, then pushes only `dist` to the `gh-pages` branch |

## The art

The tiles are from [Roguelike Asset Series: Overworld](https://iknowkingrabbit.itch.io/ras-overworld). The license doesn't allow sharing the art on its own, so **the `art` folder is not in git**. On a new computer, download the pack and save three of its sheets as:

- `art/tileset.png` (TilesetSpriteSheet)
- `art/characters.png` (CharactersSpriteSheet)
- `art/animated.png` (2FrameAnimTilesetSpriteSheet)

## Publishing

1. Create an empty repo on GitHub and add it as `origin`.
2. Push `main`, then run `npm run deploy`.
3. In the repo's settings, set Pages to serve the `gh-pages` branch.

## Credits

Pixel art by Aleksandr Makarov (IKnowKingRabbit)
https://iknowkingrabbit.itch.io/

## Older versions

Both still run from here.

- **The family valley** is at `/family.html`: one family through the seasons, on the real clock, with saving. It's described in [PLAN.md](PLAN.md) and [docs/ADDING.md](docs/ADDING.md), and is also kept as it was on the `family-valley` branch.
- **Ages of wonders** is at `/wonders.html`: one city, a wonder, and a flood. The main version still uses its ground plan (`src/wonders/land.ts`) and stone-by-stone wonders (`src/wonders/view.ts`).

### The family valley on the wall

- **The portraits** show whoever lives in the main house. People who move out leave the wall, but stay in the valley and in the news.
- **Tap a portrait** to see who it is.
- **Drag the map** to look around, on screens that can't show the whole valley.
- **Tap the message bar** for recent history.
- **Hold the message bar** for the hidden menu: a fast-forward test copy, event triggers, backups, and screen and speed readings.

The family is saved in the tablet's browser. Clearing the browser's data ends it, so make a backup from the hidden menu now and then. The address matters too: a family started on the dev server doesn't appear on the published site until you move it with a backup.
