# Deepwater

A city builder in **Silo 12** — a hundred and forty-four levels, about twenty
named people to start with, nineteen other silos that want what you have, and a
sky that kills in under an hour.

Nobody built it for you. You inherit it: three levels lit, the rest furnished
and dark. Open levels, light the rooms you can staff, refit the ones you do not
need, wake whoever is asleep behind the seals, and hold the door.

An installable PWA. Vanilla ES modules, no framework, no build step, no server,
no network. Canvas for the silo, DOM for everything you read.

---

## Running it

```bash
git clone -b claude/deepwater-game-design-5pml4z \
  https://github.com/jtcaudill2-arch/Silo.git
cd Silo
npm run serve      # http://localhost:8123
```

There is no `npm install` step and there are no dependencies — the game is
vanilla ES modules and runs exactly as it sits in the tree. ES modules and
service workers both refuse to load from `file://`, so it does need to be
served over http, and `tools/serve.mjs` is a fifty-line static server that
does nothing else. Any other static server works just as well.

Progress autosaves to IndexedDB continuously, and a page being closed leaves its
last moment in localStorage as well. A save this version cannot open is kept and
offered as a file on the title screen. Settings ⚙ has export/import if you want
the save as a file.

## Playing it on a phone

The layout is phone-first — 390×844 is the viewport the tests drive and the
screenshots are taken at — so the browser is a first-class way to play, not a
fallback.

**Over Wi-Fi, from your own machine.** `npm run serve` listens on every
interface and prints the LAN address:

```
  Deepwater — http://localhost:8123/

  On your phone, same Wi-Fi, open:
      http://192.168.1.24:8123/
```

Type that into the phone and play. The laptop has to stay awake and on the
same network; guest Wi-Fi with client isolation blocks it entirely, in which
case a personal hotspot from the phone with the laptop joined to it works.

**From a URL, with no laptop involved.** Pushing to the default branch runs
`.github/workflows/pages.yml`, which publishes to
`https://jtcaudill2-arch.github.io/Silo/`. GitHub Pages needs the repository
to be public, or an account with Pages enabled for private repositories.

That URL is HTTPS, which matters for more than privacy: browsers only grant
service workers and install prompts to a secure context, and a plain-http LAN
address is not one. So over Wi-Fi you get the game; from the Pages URL you
also get *Add to Home Screen* and genuine offline play afterwards.

A project site is served from `/Silo/`, not `/`. Every path in the game is
relative for that reason, and `node test/mobile.mjs` plays the whole game from
a subpath — boot, manifest scope, service worker scope, offline reload — so a
stray root-absolute path fails locally instead of on the live site.

Whichever route: the save lives in IndexedDB keyed to the origin, so a silo
started on the LAN address is a different silo from one started on the Pages
URL. Settings ⚙ → *Export save* moves one across.

## How it plays

Five things to keep: food, water, power, scrap and medicine. Fourteen rooms that
each do one plain thing. Five buttons.

1. **Best spots.** Everybody is good at one thing, has one to five stars in it,
   and earns more by doing it. One button puts them all where they do the most
   good; anybody you move yourself stays where you put them.
2. **The orange card** names one need, says why, and has a *Show me* button that
   goes to the place. It never does anything itself: you tap the room, choose,
   and see which number that changed.
3. **Dig.** A door is opened with scrap. Homes, stores, sleepers and finds are
   behind it, and lighting a room is free once there is power and somebody to
   go in.
4. **People come.** Visitors at the door, couples who start a family, children
   who grow up in sixteen minutes, and twelve legends who come when the silo is
   ready for them.
5. **Raiders come to the door**, with a day's warning. Pick one of three ways to
   fight, watch, and pull back if it goes wrong. Later, send squads out, and deal
   with the other silos.

A day is four minutes and the next follows straight on. The clock stops whenever
anything is open, when nobody has touched the screen for six minutes, and when
the game is closed. *Skip ahead* runs it fast to the next thing that is certain.

A new silo teaches this over its first weeks; the lessons are in
`src/data/lessons.js`, what the card says in `src/sim/advice.js`, and who there
is to aim for in `src/data/legends.js`.

## The art

Everything on screen is made by code in this repository. There are three kinds.

**Rooms, the stair, the surface and the fight backdrops** are small 3D scenes,
modelled and lit in Blender from Python and saved as pictures. A room is
`tools/art3d/rooms/<type>.py`, built out of the shared pieces in `kit.py` and
`props.py`. Each is rendered at every width it can have, in three finishes and
in the dark, with a front layer people can walk behind and a list of marks:
where a lamp hangs, where somebody stands to work, which bed is free.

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
npm test                        # every suite, a few at a time
npm run test:sim                # the ones that need no browser
npm run test:browser            # the ones that open one
node test/all.mjs rules saves   # just these
node test/browser.mjs --shots   # and pictures of it, in .shots/
npm run playthrough             # play by finger, doing only what the card says, and print it
```

| Suite | What it asks |
|---|---|
| `rules` | Play many silos, sensibly and by pressing anything at all. Is anything ever untrue, stuck or unreachable? |
| `convert` | Do silos from every version before this one still open, with everybody in them? |
| `art` | Is there a picture for everything the game can ask for? |
| `browser` | The real page on three sizes of phone: the first day, every sheet, the clock, a fight, a save. |
| `mobile` | The built site, by finger, from a folder of its own the way Pages serves it, and with no signal. |
| `update` | Installing and updating while the connection comes and goes. |
| `saves` | Closing at a bad moment, reloading, and saves that will not open. |

Those that open a browser need `npm i -D playwright`; the rest are plain Node.

## Build tools

None are required to play. These regenerate committed artefacts:

```bash
node tools/gen-precache.mjs   # rewrite the service worker's precache list
node tools/gen-icons.mjs      # regenerate the PWA icons
node tools/fetch-fonts.mjs    # vendor the woff2 files into assets/fonts
npm run build                 # assemble dist/ for a static host
npm run serve:dist            # build, then serve it at /Silo/ like Pages does
```

`build-site.mjs` copies rather than bundles — nothing is transpiled and
`npm run serve` still needs no prior command. What it adds is the check: it
fails if a precached path is missing from the shipped tree, if a shipped
module is missing from the precache list, or if a root-absolute path crept
into the HTML, manifest or worker. Each of those produces a game that works
locally and breaks on a host, or works online and dies offline.

Run `gen-precache` after changing or adding any file under `src/` or `assets/`.
The list carries a hash of every file, and the worker refuses to install a
version whose files do not match it, so with a stale list nobody gets the new
version or can play offline.

---

## Layout

```
index.html  sw.js  manifest.webmanifest
src/
  config/balance.js    EVERY tunable number. No exceptions.
  core/                loop, store, reducers, save, convert, preview, rng, game
  sim/                 pure (state) -> actions. No DOM, no mutation.
                       reckon is the only arithmetic; build, people, lives,
                       spots (Best spots), behind (what a door hides), daily,
                       fights, raids, outside, rivals, research, questions,
                       advice (the card), fixes (what would help)
  render/              the silo, people, fights and the depth strip, on canvas
  ui/                  the sheets, in plain DOM, out of the pieces in kit.js
  data/                rooms, research, silos, lessons, legends, questions, names
```

### The rules this codebase actually enforces

- **Every tunable number lives in `config/balance.js`.** If a number changes
  how the game plays, it is not allowed to be inline.
- **All randomness routes through `core/rng.js` with an explicit seed.**
  Callers derive a named stream from `(seed, purpose, entityId, tick)`, so a
  fight resolves identically however often it is replayed. There is no
  save-scumming.
- **Sim modules are pure.** They take state and return actions. They never
  touch the DOM and never mutate. That's what makes the headless harness able
  to exercise exactly the code the browser runs.
- **Reducers are the only writers.** `CITIZEN_DIE` writes its own log entry
  with a name and a cause, so a death can't go unrecorded by accident.
- **No feature ships without a save migration.** Bump `SCHEMA_VERSION` and
  write the migration in the same commit.

---

## Design

1. Every decision costs somebody something.
2. You should always be able to say why a number is moving.
3. You are the mayor, not the hand of god.
4. Time passes while you play, and stops when you stop.

---

## Licence & attribution

Original work. Names, silos, factions and lore are original to this project.

Bundled fonts, Concert One and Nunito, are SIL Open
Font License 1.1; see `assets/fonts/LICENCE.txt`.
