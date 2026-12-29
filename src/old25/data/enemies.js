/** enemies.js: who could be behind a door, and what was said about it. */

/** `each` is roughly how much strength one of them is, which decides how many are drawn. */
export const ENEMIES = {
  scrappers: { each: 5 },
  dust_runners: { each: 8 },
  slag_crews: { each: 14 },
  warband: { each: 16 },
  garrison: { each: 12 },
  squatters: { each: 7 },
  shamblers: { each: 4 },
  rippers: { each: 9 },
  bloats: { each: 16 },
  hulks: { each: 40 },
  broodmother: { each: 200, one: true },
  husks: { each: 5 },
};
export const getEnemy = (id) => ENEMIES[id] || ENEMIES.scrappers;

/** What is met in each place, and what the squad says about it. */
export const MET = {
  near: [
    ['shamblers', 'They come out of the dust in ones and twos, and then not in ones and twos.'],
    ['scrappers', 'Movement in a collapsed stairwell. They have seen you.'],
    ['dust_runners', 'They were waiting behind the wall of a petrol station.'],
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
    ['husks', 'Grey and quiet and half asleep. They wake up when the lights do.'],
    ['shamblers', 'There is a hole in the wall, and they have been coming through it for years.'],
  ],
};
