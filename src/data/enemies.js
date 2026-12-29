/**
 * enemies.js: who you fight, and the three ways to fight them.
 *
 * They are either many or tough, and the card says which before you choose. One
 * plan hits harder against many, one against tough, and the third hits no
 * harder but brings more of your own people home. So there is always a choice
 * between winning more surely and hurting fewer.
 */
export const KINDS = {
  crowd: { name: 'Many', line: 'There are a lot of them, all in a bunch.' },
  armour: { name: 'Tough', line: 'They are hard to hurt.' },
};

export const TACTICS = [
  { id: 'crossfire', name: 'Crossfire', line: 'Hits harder when there are many.', right: 'crowd' },
  { id: 'focus', name: 'Focus fire', line: 'Hits harder when they are tough.', right: 'armour' },
  { id: 'hold', name: 'Hold the line', line: 'Half as many of you are hurt.', safe: true },
];
export const getTactic = (id) => TACTICS.find((t) => t.id === id) || TACTICS[0];

/** `each` is roughly how much strength one of them is, which decides how many are drawn. */
export const ENEMIES = {
  scrappers: { name: 'Scrappers', one: 'Scrapper', kind: 'crowd', each: 5, human: true },
  dust_runners: { name: 'Dust Runners', one: 'Dust Runner', kind: 'crowd', each: 8, human: true },
  slag_crews: { name: 'Slag Crews', one: 'Slag Crew', kind: 'armour', each: 14, human: true },
  warband: { name: 'a Warband', one: 'Warband', kind: 'armour', each: 16, human: true },
  garrison: { name: 'guards', one: 'guard', kind: 'armour', each: 12, human: true },
  squatters: { name: 'Squatters', one: 'Squatter', kind: 'crowd', each: 7, human: true },
  shamblers: { name: 'Shamblers', one: 'Shambler', kind: 'crowd', each: 4 },
  rippers: { name: 'Rippers', one: 'Ripper', kind: 'crowd', each: 9 },
  bloats: { name: 'Bloats', one: 'Bloat', kind: 'armour', each: 16 },
  hulks: { name: 'Hulks', one: 'Hulk', kind: 'armour', each: 40 },
  broodmother: { name: 'the Broodmother', one: 'Broodmother', kind: 'armour', each: 200, unique: true },
  husks: { name: 'Husks', one: 'Husk', kind: 'crowd', each: 5 },
};
for (const [id, e] of Object.entries(ENEMIES)) e.id = id;
export const getEnemy = (id) => ENEMIES[id] || ENEMIES.scrappers;

/** What is met in each place, and what the squad says about it. */
export const MET = {
  near: [
    ['shamblers', 'They come out of the dust in ones and twos, and then not in ones and twos.'],
    ['scrappers', 'Movement in a collapsed stairwell. They have seen you.'],
    ['dust_runners', 'They were waiting behind the wall of a gas station.'],
  ],
  waste: [
    ['rippers', 'Something fast crosses the road ahead. Then something fast crosses behind.'],
    ['slag_crews', 'A roadblock, properly set. Somebody is being paid to hold this ground.'],
    ['bloats', 'The smell arrives a full minute before they do.'],
  ],
  scar: [
    ['hulks', 'It stands up. It keeps standing up.'],
    ['broodmother', 'The floor of the crater is moving, and one thing in the middle of it is not.'],
    ['warband', 'Engines. Nobody out here has engines except the Anvil.'],
  ],
  level: [
    ['squatters', 'Cold, hungry, and holding kitchen knives. They have blocked the doors.'],
    ['husks', 'Gray and quiet and half asleep. They wake up when the lights do.'],
    ['shamblers', 'There is a hole in the wall, and they have been coming through it for years.'],
  ],
};

export const PLACES = {
  near: { name: 'Near ruins', line: 'A day there and back. Scrap, and sometimes people.' },
  waste: { name: 'The Waste', line: 'Two days there and back. Twice the haul, and worse things.' },
  scar: { name: 'The Scar', line: 'Three days there and back. Pages of the Origin Record are there, on how all this began.' },
};
