/**
 * enemies.js: who you fight, and how hard you push.
 *
 * They are either Many or Tough, and two small pictures say which. A Turret and
 * Autoguns are for Many, a Trap and Magnetic rifles for Tough. That is chosen
 * days before; on the day there is only how hard to push.
 */
export const KINDS = {
  many: { name: 'Many', line: 'Many weak ones.', best: 'A Turret is best.' },
  tough: { name: 'Tough', line: 'Strong ones, in armor.', beasts: 'Big and strong.', best: 'A Trap is best.' }, // no creature wears armor
};

/** What each does is in BAL.fight.push. */
export const PUSHES = [
  { id: 'hard', name: 'Hit hard', line: 'Stronger. More of you are hurt.' },
  { id: 'steady', name: 'Steady', line: 'Not too hard, not too careful.' },
  { id: 'cover', name: 'Stay in cover', line: 'Weaker. Half as many are hurt.' },
];
export const PUSH = 'steady'; // picked already
export const getPush = (id) => PUSHES.find((t) => t.id === id) || PUSHES[1];

/** `each` is roughly how much strength one of them is, which decides how many are drawn. */
export const ENEMIES = {
  scrappers: { name: 'Scrappers', one: 'Scrapper', kind: 'many', each: 2, human: true },
  dust_runners: { name: 'Dust Runners', one: 'Dust Runner', kind: 'many', each: 3, human: true },
  slag_crews: { name: 'Breakers', one: 'Breaker', kind: 'tough', each: 8, human: true },
  warband: { name: 'a Warband', one: 'Warband', kind: 'tough', each: 10, human: true },
  watchmen: { name: 'guards', one: 'guard', kind: 'many', each: 3, human: true },
  garrison: { name: 'guards', one: 'guard', kind: 'tough', each: 8, human: true },
  squatters: { name: 'Squatters', one: 'Squatter', kind: 'many', each: 3, human: true },
  shamblers: { name: 'Shamblers', one: 'Shambler', kind: 'many', each: 2 },
  rippers: { name: 'Rippers', one: 'Ripper', kind: 'many', each: 3 },
  bloats: { name: 'Bloats', one: 'Bloat', kind: 'tough', each: 10 },
  hulks: { name: 'Hulks', one: 'Hulk', kind: 'tough', each: 20 },
  broodmother: { name: 'the Broodmother', one: 'Broodmother', kind: 'tough', each: 150, unique: true },
  husks: { name: 'Husks', one: 'Husk', kind: 'many', each: 2 },
};
for (const [id, e] of Object.entries(ENEMIES)) e.id = id;
export const getEnemy = (id) => ENEMIES[id] || ENEMIES.scrappers;
export const kindOf = (id) => getEnemy(id).kind;
/** What is said of them: not how many, that stands beside it. */
export const lineOf = (id) => { const e = getEnemy(id), k = KINDS[e.kind]; return (!e.human && k.beasts) || k.line; };
/** Who stands at the door of a silo, by its kind. */
export const guardsFor = (kind) => (kind === 'many' ? 'watchmen' : 'garrison');

/** Who comes to the Gate when no silo sent them. The first creatures of all are the first in their list. */
export const NOBODYS = {
  creatures: { many: ['rippers', 'shamblers'], tough: ['hulks', 'bloats'] },
  strangers: { many: ['dust_runners'], tough: ['slag_crews'] },
};

/** Who already lives behind a door, and what the squad says about it. */
export const LODGERS = [
  ['squatters', 'Cold, hungry, and holding kitchen knives. They have blocked the doors.'],
  ['husks', 'Gray and quiet and half asleep. They wake up when the lights do.'],
  ['shamblers', 'There is a hole in the wall, and they have been coming through it for years.'],
];

/** Where squads went before there was more to be had from other silos: only for whoever was still on the way there. */
export const PLACES = { near: { name: 'Near ruins' }, waste: { name: 'The Waste' }, scar: { name: 'The Scar' } };
