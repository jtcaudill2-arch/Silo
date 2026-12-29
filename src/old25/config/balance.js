/**
 * balance.js: the numbers of schema 25 that a silo still needs on its way here.
 * They are what they were and are never tuned again: src/config/balance.js has
 * the numbers of the game.
 */
export const BAL = {
  meta: { historyLines: 12 }, // things remembered on a person's page

  silo: {
    totalFloors: 144, slotsPerFloor: 6, startFloors: 3,
    depth: { start: 10, dig_1: 20, dig_2: 48, dig_3: 100, dig_4: 144 }, // how far down each piece of research let you go
    digShifts: [[10, 1], [20, 2], [144, 4]], // [down to this level, parts of a day]
  },

  cost: {
    levelSquare: 2, levelTo: 20, levelThen: 100, // a door was twice its level times itself, to the nearest 10. Below level 20, 100 more each
    rankPerBay: { 2: 60, 3: 150 },
  },

  work: {
    flatRank: { 1: 0, 2: 0.5, 3: 1 }, // rooms nobody worked in: this much more
    starDays: [2, 6, 14, 30], // days at their own trade for the second star, the third, the fourth and the fifth
  },

  // Best spots. Food, water and power should each make what is used, this much more, and one more for every so many people.
  spots: {
    spare: 2, perPeople: 10,
    plenty: 12, // past this much more, whoever could be spared did something else
    guards: 1.1, // how much stronger than the raiders was enough
    looks: 8, // times it goes over it, until nobody would move
    swapFor: 2, // this many more stars, and somebody in the wrong job takes the place of somebody in the right one
  },

  stores: {
    base: 200, // held with no store room at all
    found: 200, // once, by a silo from before people had stars
  },

  people: {
    abouts: 48, // lines in data/about.js to be given one of
    worksFrom: 16,
    bedsPerBay: 6,
    trades: { growing: 5, machines: 5, fighting: 4, science: 4, medicine: 2 }, // how often somebody was good at each
  },

  legends: { yard: 10, stoke: 10, door: 40, lock: 150, meals: 40, study: 6 }, // what each added

  // Five for each person, five for each star in a fight, and what they carried on top.
  fight: {
    person: 5, star: 5, perWin: 1, mostWins: 5,
    guns: { 0: 0, 1: 5, 2: 10, 3: 20 }, // pipe guns; then what an Armory gave; then research
  },

  raids: {
    strength: [30, 80, 170, 300, 450, 650, 850], more: 200, // by how many had been beaten
    carried: 1.1, // a fight that was on when an older silo was brought over: they are at most this many times as strong as us
  },

  outside: { near: { strength: [18, 34], eachTrip: 3 } },
  silos: { friend: 40, enemy: -40 }, // liking, from -100 to 100
  lodgers: { strength: [20, 4] }, // at least, and for each level
  difficulty: { calm: { raid: 0.7 }, standard: { raid: 1 }, hard: { raid: 1.3 } },
};

/** Parts of a day, and ticks in one. */
export const TIME = { ticksPerCycle: 60, cyclesPerDay: 4 };
