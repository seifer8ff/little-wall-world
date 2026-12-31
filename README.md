# Little Wall World

A slow, cozy pixel-art world for a wall-mounted Amazon Fire HD 8 (10th gen). Two people walk into a green valley and build a cabin, and then the sand blows in. If the weather, hunger and fever let them, their valley grows into a city that builds a pyramid, has its golden age, and is lost to a flood. Then the few who are left begin again on the water, on rafts tied to the drowned pyramid, and end up with a floating garden. When the sea runs out, seven stay on in the ash and lava, and build a furnace that lights a city of mushrooms and lanterns. Long after, poison leaks out of that furnace, and people build a bubble of glass around the last clean spring, until a giant geyser washes the valley clean. In the green that follows they plant without end, until the garden turns on them. The ruins of the age before stand beside them, until they fall.

It keeps time with the real clock, even while nobody has it open. **Every real day is two years there:** sixteen days, about an hour and a half each. An age takes six or seven days.

- **Hold the message bar** for the menu: full screen, backups, and a sped-up copy where you can set off any kind of trouble. The real valley carries on behind it.
- Open `/?seed=7` to go straight to a sped-up copy of valley 7.
- [docs/CITY.md](docs/CITY.md) is the plan, and says how the code is split.

**Everyone who opens the site sees the same valley.** On the dev server there's no shared world, so the browser keeps a valley of its own instead, with backups and Start over in the menu.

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
| `npm test` | Checks the valley, its people, and that whatever is told is shown. Takes several minutes |
| `npm run build` | Builds the site into `dist` |
| `npm run deploy` | Publishes what you have now. The world everyone sees carries on |
| `npm run restart` | Publishes what you have now, with a new world for everyone. Add `-- --seed 7` to choose which |

## The art

The tiles are from [Roguelike Asset Series: Overworld](https://iknowkingrabbit.itch.io/ras-overworld). The license doesn't allow sharing the art on its own, so **the `art` folder is not in git**. On a new computer, download the pack and save three of its sheets as:

- `art/tileset.png` (TilesetSpriteSheet)
- `art/characters.png` (CharactersSpriteSheet)
- `art/animated.png` (2FrameAnimTilesetSpriteSheet)

## Publishing

The site goes on GitHub Pages from your own computer, because the art isn't in git and GitHub couldn't build it.

1. Create an empty repo on GitHub called `little-wall-world`. It has to be public, unless you have a paid plan.
2. `git remote add origin https://github.com/seifer8ff/little-wall-world.git`
3. `git push -u origin main`
4. `npm run deploy`
5. On GitHub, under Settings, Pages, choose the `gh-pages` branch.

After that, `npm run deploy` or `npm run restart` is all it takes. Screens that are already open follow within a few minutes.

## Credits

Pixel art by Aleksandr Makarov (IKnowKingRabbit)
https://iknowkingrabbit.itch.io/

## License

The code is under the [MIT License](LICENSE). **The artwork is not.** It belongs to Aleksandr Makarov, and may not be taken from this project or its site. See [ARTWORK.md](ARTWORK.md).

## An older version

The first one was [one family through the seasons](../../tree/e203521). It is still there in the history.
