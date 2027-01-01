/**
 * rooms.js: the places a floor can be. Every floor holds one of them, wall to
 * wall, and `line` is what it does in words somebody can say back.
 *
 *   makes    'food', 'water', 'power' or 'scrap'
 *   each     how much of that one person makes in a day; `star` more for each star
 *            if it is their trade, and so many times that at each level: BAL.work
 *   jobs     'many', 'few' (BAL.work) or none
 *   talent   the trade it is
 *   nice     people like to live near it: one more level for the Homes it reaches,
 *            and it reaches as many floors as its own level
 *   far      and so many more
 *   meet     people go there in the evening
 *   noisy    one level less for the Homes right next to it
 *   one      one of them is enough: there is never a second
 *   at       the most people the silo must ever have had before it can be built
 *   sooner   what is said when it can be built before that: build.js knows when
 *   opens    or the treasure that has to come home first (data/treasures.js), and then `at` is never.
 *            isOpenTo() in sim/build.js knows both ways, and nobody else should ask
 *   price    scrap. What every level after the first costs is the same for all of them: BAL.cost
 *   share    of what it would make otherwise
 *   better   what the next level gives, and `steps` the same for each of them where that says more: betterTo()
 */
import { BAL } from '../config/balance.js';

const NEVER = Infinity, NEW = BAL.places, FARTHER = 'It reaches one more floor.';

export const ROOMS = {
  airlock: {
    name: 'The Gate', fixed: true, wall: 'surface', price: 100, at: 0, color: '#8c9aa6',
    line: 'The way in. Everybody comes and goes here.', better: 'Harder to break, and room for more beside it.',
  },
  residences: {
    name: 'Homes', many: true, wall: 'civic', price: 40, at: 0, color: '#e0a052',
    line: 'Beds. They grow by themselves where it is nice to live.', better: 'More beds.',
  },
  hydroponics: {
    name: 'Farm', makes: 'food', each: 4, star: 1, jobs: 'many', talent: 'growing', wall: 'life', price: 40, at: 0, color: '#6cbf4b',
    line: 'Feeds people.', better: 'More jobs, and everybody grows more.',
  },
  water_reclaimer: {
    name: 'Water Plant', makes: 'water', each: 4, star: 1, jobs: 'many', talent: 'machines', wall: 'life', price: 40, at: 0, color: '#3fb0b5',
    line: 'Clean water.', better: 'More jobs, and everybody cleans more.',
  },
  generator_hall: {
    name: 'Generator', makes: 'power', each: 1, star: 1, jobs: 'many', talent: 'machines', noisy: true, wall: 'production', price: 40, at: 0, color: '#f0c23a',
    line: 'Power for the other floors. Noisy.', better: 'More jobs, and everybody makes more.',
  },
  recycling: {
    name: 'Scrapyard', makes: 'scrap', each: 5, star: 1, jobs: 'many', talent: 'machines', noisy: true, wall: 'production', price: 40, at: 0, color: '#c9662f',
    line: 'Makes scrap, which pays for everything. Noisy.', better: 'More jobs, and everybody makes more.',
  },
  park: {
    name: 'Park', nice: true, meet: true, wall: 'life', price: 40, at: 0, color: '#8fd66a',
    line: 'Grass and trees. Homes near it are nicer.', better: FARTHER,
  },
  cafeteria: {
    name: 'Canteen', nice: true, jobs: 'few', talent: 'growing', meet: true, wall: 'civic', price: 60, at: 24, color: '#ea8fae',
    line: 'Hot meals and company. Homes near it are nicer.', better: FARTHER,
  },
  barracks: {
    name: 'Barracks', jobs: 'many', talent: 'fighting', wall: 'security', price: 60, at: 30, color: '#7f8a4c',
    line: 'One squad. They guard the Gate, or go outside for you.', better: 'A bigger squad.', sooner: 'You can have a Barracks now. Somebody should be at the Gate when they come.',
  },
  market: {
    name: 'Market', nice: true, makes: 'scrap', jobs: 'few', talent: 'science', meet: true, wall: 'civic', price: 80, at: 38, color: '#f58f3a',
    line: 'Homes near it are nicer, and the people there bring you scrap.', better: FARTHER,
  },
  schoolhouse: {
    name: 'School', nice: true, jobs: 'few', talent: 'science', wall: 'science', price: 80, at: 45, color: '#59a9e0',
    line: 'Children near it grow up educated, and with one more star.', better: FARTHER,
  },
  workshop: {
    name: 'Workshop', one: true, jobs: 'few', talent: 'machines', wall: 'production', price: 100, at: 45, color: '#2f8a62',
    line: 'Winds coils out of old wire. Nothing big runs without one.', better: 'A coil takes them fewer days.', steps: BAL.workshop.days.slice(1).map((n) => (n === 1 ? 'A coil every day.' : `A coil every ${n} days.`)),
    sooner: 'Somebody took the coil apart to see how it is made. You can have a Workshop now.',
  },
  music_hall: {
    name: 'Music hall', nice: true, jobs: 'few', talent: 'science', meet: true, wall: 'civic', price: 100, at: 70, color: '#a86fd0',
    line: 'Homes near it are nicer, and more couples meet.', better: FARTHER,
  },
  armory: {
    name: 'Armory', one: true, jobs: 'few', talent: 'machines', wall: 'security', price: 100, at: 80, color: '#b5794a',
    line: 'Makes armor, bandages, and more of any weapon you have won.', better: 'Sets cost less.', steps: ['a tenth less', 'a quarter less', 'two fifths less', 'half'].map((x) => `Every set costs ${x}.`),
  },
  clinic: {
    name: 'Clinic', jobs: 'few', talent: 'medicine', wall: 'science', price: 100, at: 90, color: '#8fdcc4',
    line: 'Hurt people are up a day sooner, wherever they live.', better: 'Hurt people are up sooner still.', steps: BAL.people.clinic.slice(1).map((n) => `Hurt people are up ${n} days sooner.`),
  },
  radio_room: {
    name: 'Radio Room', jobs: 'few', talent: 'science', wall: 'science', price: 100, at: 110, color: '#5a6fd0',
    line: 'Talks to other silos.', better: 'It reaches more silos.', steps: BAL.work.radio.slice(1).map((n) => `It reaches ${n} silos.`),
  },
  sheriff: {
    name: 'Sheriff', jobs: 'few', talent: 'fighting', wall: 'security', price: 150, at: 160, color: '#4f7fa8',
    line: 'Raiders who get in do not get past this floor. Thieves stay away.', better: 'Thieves stay away from more floors.', steps: NEW.sheriff.reach.slice(1).map((n) => `No thieves for ${n} floors up and down.`),
  },
  // Won, not grown into.
  pool: {
    name: 'Pool', nice: true, far: NEW.pool.far, meet: true, wall: 'civic', price: 150, at: NEVER, opens: 'pool', color: '#4fc3dc',
    line: 'People swim here. Homes near it are nicer, and it reaches two floors more than other places.', better: FARTHER,
  },
  orchard: {
    name: 'Orchard', makes: 'food', each: 4, star: 1, share: NEW.orchard.share, nice: true, jobs: 'many', talent: 'growing', meet: true, wall: 'life', price: 80, at: NEVER, opens: 'orchard', color: '#e58a5c',
    line: 'Feeds people, a little less than a Farm. Homes near it are nicer.', better: 'More fruit, and it reaches one more floor.',
  },
  laboratory: {
    name: 'Laboratory', one: true, jobs: 'few', talent: 'science', wall: 'science', price: 150, at: NEVER, opens: 'laboratory', color: '#7fb7e8',
    line: 'Works out what a friend has, without a fight.', better: 'It takes them fewer days.', steps: NEW.laboratory.share.slice(1).map((n) => `It takes them ${n} days.`),
  },
  station: {
    name: 'Station', one: true, jobs: 'few', talent: 'machines', wall: 'production', price: 300, at: NEVER, opens: 'station', color: '#b0a08a',
    line: 'A train to one friend. People come with it, and squads are back the same evening.', better: 'More people come with each train.',
  },
};
for (const [id, r] of Object.entries(ROOMS)) r.id = id;

export const ROOM_LIST = Object.values(ROOMS);
export const getRoom = (id) => ROOMS[id] || null;
/** What making it better is for, in one line: for one level, where that says more. */
export const betterTo = (id, rank) => ROOMS[id].steps?.[rank - 2] || ROOMS[id].better;

/** What a floor can be turned into: everything but the Gate, in the order they open. */
export const CHOICES = ROOM_LIST.filter((r) => !r.fixed).map((r) => r.id);
/** "a Farm", "Homes" */
export const aRoom = (id) => { const r = ROOMS[id]; return r.many || r.fixed ? r.name : `${/^[AEIOU]/.test(r.name) ? 'an' : 'a'} ${r.name}`; };
/** "Farms", "Homes", "Barracks" */
export const several = (id) => ROOMS[id].name.replace(/([^s])$/, '$1s');

/** In the middle of a sentence: "the Farm", or the name the player gave it. */
export const theRoom = (room) => room.name || `the ${ROOMS[room.type].name.replace(/^The /, '')}`;
/** And what goes with it: the Homes are ready, and Kettle Lane is. */
export const isOrAre = (room) => (ROOMS[room.type].many && !room.name ? 'are' : 'is');

/** What a floor is called: the name the player gave it, or what it is and its level. The Gate says how good its door is itself. */
export const titleOf = (room) => room.name || (ROOMS[room.type].fixed ? ROOMS[room.type].name : atLevel(room.type, room.rank));
/** "Farm 3", and at the last level "Grand Farm". */
export const atLevel = (type, rank) => (rank === BAL.silo.ranks ? `Grand ${ROOMS[type].name}` : `${ROOMS[type].name} ${rank}`);

/** What somebody can be good at, and how to say it. */
export const TALENTS = {
  growing: { name: 'growing', good: 'Good at growing things' },
  machines: { name: 'machines', good: 'Good with machines' },
  medicine: { name: 'medicine', good: 'Good at medicine' },
  science: { name: 'science', good: 'Good with ideas' },
  fighting: { name: 'fighting', good: 'Good in a fight' },
};
