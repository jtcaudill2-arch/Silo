# Deepwater

A city builder in a silo: a hundred and forty-four levels under a ruined city,
twenty people to start with, and everything below the eighth level still sealed.

You decide what goes on every level. People come to live there, find their own
homes and work, have families, and say what they think of it. Put the right
things near each other, open more levels, and keep the Gate shut to raiders.

An installable web app for a phone. Vanilla ES modules, no framework, no build
step, no server, no network. Canvas for the silo, DOM for everything you read.

## Running it

```bash
npm run serve      # http://localhost:8123, and the address for a phone on the same Wi-Fi
```

There is nothing to install and there are no dependencies. The page does have to
be served over http, because modules and service workers do not load from
`file://`; `tools/serve.mjs` does that and nothing else.

Pushing to the default branch runs the tests and then publishes to
`https://jtcaudill2-arch.github.io/Silo/`. Only from there can the game be put on
the home screen and opened with no signal: a phone allows that over https only.
It is served from a folder, so every path in the game is relative.

A silo saves by itself, on the phone it is played on, for the address it was
opened at. Settings has *Export to a file* and *Import from a file* to move one.

## How it plays

- **Every level is one place**, wall to wall: Homes, a Farm, a Water Plant, a
  Generator, a Park, and so on, fourteen in all. There is one price, in scrap.
- **Where it goes matters.** People like to live near a Park or a Canteen, and
  not near a Scrapyard. Before you pay, the level shows what would change.
- **The bars at the top** are what people need: homes, food, water, power, work,
  and later safety. Tap one to see the two numbers behind it and what would help.
- **People come** to the Gate, in families and groups, if there are beds for
  them. They choose their homes and jobs themselves; you may move anybody.
- **More people bring more**: new places, better levels, squads, the world
  outside, other silos, and three ways the story can end. You can always play on.
- **Raiders** come with a day's warning. Pick one of three ways to fight and
  watch, or pay them to go away.

A day is four minutes. The clock has a pause and three speeds, and stands still
whenever a page is open and when nobody is there. Nothing happens while the game
is closed. The first minutes are two short cards; after that there is a help
button, and it only speaks when it is asked.

## The art

Everything on screen is made by code in this repository. There are three kinds.

**Rooms, the stair, the surface and the fight backdrops** are small 3D scenes,
modelled and lit in Blender from Python and saved as pictures. A place is
`tools/art3d/rooms/<type>.py`, built out of the shared pieces in `kit.py` and
`props.py`. Each is rendered in three finishes and in the dark, with a front
layer people can walk behind and a list of marks: where a lamp hangs, where
somebody stands to work, which bed is free.

```bash
python3 -m venv .venv && . .venv/bin/activate && pip install bpy pillow numpy
python tools/art3d/build.py render              # everything that has changed
python tools/art3d/build.py render clinic w=2   # just this
python tools/art3d/build.py pack                # into assets/rooms, and list everything in assets/art.json
node tools/gen-precache.mjs                     # so they work offline
```

The stair, the surface and the fights are one script each. Render them somewhere
else, copy the finished `.webp` files into `assets/pics`, then `pack`:

```bash
cd tools/art3d/scenes
python hatch.py /tmp/pics && python hatch.py /tmp/pics night
python surface.py /tmp/pics layer=far           # then mid, near, ground and cap
python rock.py /tmp/pics                        # and rock_relics, seal, cryo, title_name
python battle_places.py all pics=/tmp/pics
python ../stair.py /tmp/pics && python ../stair.py /tmp/pics dark
```

**People and creatures** are drawn live as shapes, jointed and moved by the
numbers in `src/render/person.js` and `creatures.js`. What somebody looks like
comes from their portrait seed (`look.js`), so the figure in the hall, the face
on the card and the soldier in the fight are the same person.

**Icons** are SVG, in `src/ui/icons.js`.

A picture that has not arrived is never a reason not to draw: a room without one
is a plain painted wall. `test/art.mjs` checks that nothing the game can ask for
is missing.

## Tests

```bash
npm test                          # every suite, a few at a time
npm run test:sim                  # the ones that need no browser, about half a minute
npm run test:browser              # the ones that open one: they need npm i and npx playwright install chromium
node test/all.mjs rules saves     # just these
node test/browser.mjs --shots     # and a picture of each step, in .shots/
npm run playthrough               # somebody plays for 30 days, to be read like a book
npm run playthrough -- 60 --table # how fast silos grow, for every kind of player
```

| Suite | What it asks |
|---|---|
| `rules` | Is anything ever untrue, stuck or unreachable, whoever is playing and whatever they press? |
| `growth` | Is there always something to buy and something to want, and does every way of playing work? |
| `lives` | Does what happens to people match what the player was told? |
| `crowd` | Do people walk, work and sleep like people, and never through a wall? |
| `look` | Is what is written on the levels true? |
| `art` | Is there a picture for everything the game can ask for? |
| `convert` | Does a silo from every older version open, with everybody in it? |
| `saves` | Closing at a bad moment, coming back, and saves that will not open. |
| `browser` | The game by finger: a new silo into its third day, then everything a player can do. |
| `mobile` | Every screen, on four sizes of phone, at four ages of silo, in usual and bigger text. |
| `update` | Installing, updating and opening with no signal, and a silo from the version before. |

Nothing is published unless all of them pass (`.github/workflows`).

## Tools

Run `npm run precache` after any change under `src/` or `assets/`. It writes the
list of files in `sw.js`, with a hash of each; with an old list nobody gets the new
version. `npm run build` puts what ships into `dist/`, and refuses if the list is
wrong or a path would not work from a folder.

`tools/gen-icons.mjs` draws the icon for the home screen, and
`tools/fetch-fonts.mjs` fetches the two typefaces. What they make is in the tree.

## Layout

```
index.html  sw.js  manifest.webmanifest
src/
  config/balance.js  every number that can be tuned
  core/              the clock, the state and its reducers, saving, old saves, chance
  sim/               the rules: state in, actions out. reckon.js is the only arithmetic
  data/              places, people's names, legends, questions, other silos, enemies
  render/            the silo, its people and fights, on canvas
  ui/                everything that is read or pressed, in plain DOM, out of kit.js
  old25/             the rules before every level was one place, only to open those silos
test/  tools/        neither is shipped
```

What the code holds to:

- **Every number that can be tuned is in `config/balance.js`.**
- **All chance comes from `core/rng.js`**, from a stream named for what it is for,
  so the same silo always goes the same way.
- **Rules are pure**: they read the state and answer with actions. Only the
  reducers change it, and drawing never does. So the tests run the same code as
  the phone.
- **Every death is written down**, with a name and a cause.
- **A change to the shape of the state** raises `SCHEMA_VERSION` and comes with the
  way an old silo gets there.

## Licence

Original work: names, silos and stories belong to this project. The typefaces,
Concert One and Nunito, are under the SIL Open Font License 1.1, in
`assets/fonts/LICENCE.txt`.
