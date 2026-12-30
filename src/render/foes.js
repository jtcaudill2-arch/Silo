/**
 * foes.js: who comes to the Gate, as they look. The one place that knows, for
 * the fight, the doorstep, our own stair and every page.
 *
 * Many are light and quick: cloth and straps, a little smaller than ours. Tough
 * ones are big, and in iron. That is seen before anything is read. Whoever was
 * sent by a silo wears its colour round the neck and the arm (`silo`, a number
 * from data/silos.js); whoever comes from nowhere does not.
 *
 *   foeLook(enemy, i, {silo, seed})   {beast} for a creature, a key of CREATURES; else {look, role, gun, band, sling, big} to spread into
 *                                     drawFigure or paintPerson, with `size: size * big`. `i` is which of them, the same one every time
 *   drawFoe(ctx, enemy, i, {silo, seed, size, t, action, flip, phase, kick, k, shadow, dots})
 *                                     at the origin, on their feet. `size` is how tall one of ours is. With `dots`, device pixels to a unit, from
 *                                     the pictures people.js keeps
 */
import { drawFigure } from './person.js';
import { paintPerson } from './people.js';
import { drawCreature } from './creatures.js';
import { lookOf } from './look.js';
import { bannerColour } from './banners.js';
import { kindOf } from '../data/enemies.js';

/** What each is dressed as, one after another: roles of OUTFITS in person.js. */
const PEOPLE = {
  scrappers: ['raider', 'runner', 'raider', 'runner'],
  dust_runners: ['duster', 'runner', 'duster'],
  squatters: ['trader', 'resident', 'resident'],
  watchmen: ['watchman'],
  slag_crews: ['ash', 'scrap', 'ash'],
  warband: ['scrap', 'ash', 'cultist', 'ash'],
  garrison: ['garrison'],
};
const BEASTS = { shamblers: ['shambler', 'husk', 'shambler'], husks: ['husk'], rippers: ['ravager'], bloats: ['bloater'], hulks: ['alpha'], broodmother: ['broodmother', 'shambler'] };
/** What they hold, keys of GUNS. */
const ARMS = {
  raider: ['pipe_gun'], runner: ['pipe_gun', 'service_rifle'], duster: ['service_rifle', 'pipe_gun'], watchman: ['garrison_rifle', 'service_rifle'], trader: ['club'], resident: ['club'],
  ash: ['slag_autogun', 'breaching_carbine'], scrap: ['breaching_carbine', 'slag_autogun'], cultist: ['rail_carbine'], garrison: ['garrison_rifle', 'breaching_carbine'],
};
const BIG = { many: 0.94, tough: 1.16 };
/** Creatures have fewer ways to move than people. */
const AS = { run: 'walk', rush: 'walk', loot: 'walk', charge: 'walk', flee: 'walk', fight: 'attack' };

const roll = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };

export function foeLook(enemy, i = 0, { silo = null, seed = i } = {}) {
  const wild = BEASTS[enemy];
  if (wild) return { beast: wild[enemy === 'broodmother' ? Math.min(i, 1) : i % wild.length], big: 1 };
  const list = PEOPLE[enemy] || PEOPLE.scrappers, role = list[i % list.length], arms = ARMS[role];
  return {
    look: lookOf({ portraitSeed: (seed + 3) * 7919, age: 22 + Math.floor(roll(seed + 3) * 30), gender: roll(seed + 11) < 0.45 ? 'f' : 'm' }),
    role, gun: arms[Math.floor(roll(i + 7) * arms.length)], band: bannerColour(silo), sling: true, big: enemy === 'squatters' ? 1 : BIG[kindOf(enemy)],
  };
}

export function drawFoe(ctx, enemy, i, { silo = null, seed = i, size = 24, t = 0, action = 'idle', dots = 0, ...how } = {}) {
  const foe = foeLook(enemy, i, { silo, seed });
  if (foe.beast) { drawCreature(ctx, foe.beast, { ...how, size, seed: seed + 1, t: ['rush', 'run'].includes(action) ? t * 1.7 : t, action: AS[action] || action }); return; }
  const o = { ...how, ...foe, action, t, seed, size: size * foe.big };
  if (dots) paintPerson(ctx, o, dots); else drawFigure(ctx, o);
}
