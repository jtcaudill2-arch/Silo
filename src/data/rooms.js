/**
 * rooms.js: the places a level can be. Every level holds one of them, wall to
 * wall, and `line` is what it does in words somebody can say back.
 *
 *   makes    'food', 'water', 'power' or 'scrap'
 *   each     how much of that one person makes in a day; `star` more for each star
 *            if it is their trade, and `rank` more for each rank above the first
 *   jobs     'many', 'few' (BAL.work) or none
 *   talent   the trade it is
 *   nice     how much more comfortable the Homes near it are, by its rank
 *   meet     people go there in the evening
 *   noisy    Homes right next to it are less comfortable
 *   at       the most people the silo must ever have had before it can be built
 *   price    scrap
 *   better   what a higher rank gives
 */
export const ROOMS = {
  airlock: {
    name: 'The Gate', fixed: true, wall: 'surface', price: 100, at: 0, color: '#8c9aa6',
    line: 'The way in. Everybody comes and goes here.', better: 'A stronger Gate for your squads to guard.',
  },
  residences: {
    name: 'Homes', many: true, wall: 'civic', price: 40, at: 0, color: '#e0a052',
    line: 'Beds. People move in where it is nicest.', better: 'More beds, and nicer to live in.',
  },
  hydroponics: {
    name: 'Farm', makes: 'food', each: 3, star: 1, rank: 1, jobs: 'many', talent: 'growing', wall: 'life', price: 40, at: 0, color: '#6cbf4b',
    line: 'Feeds people.', better: 'More jobs, and everybody grows more.',
  },
  water_reclaimer: {
    name: 'Water Plant', makes: 'water', each: 5, star: 1, rank: 1, jobs: 'many', talent: 'machines', wall: 'life', price: 40, at: 0, color: '#3fb0b5',
    line: 'Clean water.', better: 'More jobs, and everybody cleans more.',
  },
  generator_hall: {
    name: 'Generator', makes: 'power', each: 1, star: 1, rank: 1, jobs: 'many', talent: 'machines', noisy: true, wall: 'production', price: 40, at: 0, color: '#f0c23a',
    line: 'Power for the other levels. Noisy.', better: 'More jobs, and everybody makes more.',
  },
  recycling: {
    name: 'Scrapyard', makes: 'scrap', each: 7, star: 1, rank: 1, jobs: 'many', talent: 'machines', noisy: true, wall: 'production', price: 40, at: 0, color: '#c9662f',
    line: 'Makes scrap, which pays for everything. Noisy.', better: 'More jobs, and everybody makes more.',
  },
  park: {
    name: 'Park', nice: [15, 20, 25], meet: true, wall: 'life', price: 40, at: 0, color: '#8fd66a',
    line: 'Grass and trees. Homes near it are much nicer.', better: 'Homes near it are nicer still.',
  },
  cafeteria: {
    name: 'Canteen', nice: [10, 15, 20], jobs: 'few', talent: 'growing', meet: true, wall: 'civic', price: 60, at: 28, color: '#ea8fae',
    line: 'Hot meals and company. Homes near it are nicer.', better: 'Homes near it are nicer still.',
  },
  barracks: {
    name: 'Barracks', jobs: 'many', talent: 'fighting', wall: 'security', price: 60, at: 35, color: '#7f8a4c',
    line: 'One squad. They guard the Gate, or go outside for you.', better: 'A bigger squad, with better weapons.',
  },
  market: {
    name: 'Market', nice: [10, 15, 20], makes: 'scrap', jobs: 'few', talent: 'science', meet: true, wall: 'civic', price: 80, at: 45, color: '#f58f3a',
    line: 'Homes near it are nicer, and the people there bring you scrap.', better: 'Homes near it are nicer still.',
  },
  schoolhouse: {
    name: 'School', nice: [5, 8, 11], jobs: 'few', talent: 'science', wall: 'science', price: 80, at: 60, color: '#59a9e0',
    line: 'Children near it grow up with one more star.', better: 'Homes near it are nicer still.',
  },
  music_hall: {
    name: 'Music hall', nice: [10, 15, 20], jobs: 'few', talent: 'science', meet: true, wall: 'civic', price: 100, at: 80, color: '#a86fd0',
    line: 'Homes near it are nicer, and more couples meet.', better: 'Homes near it are nicer still.',
  },
  clinic: {
    name: 'Clinic', jobs: 'few', talent: 'medicine', wall: 'science', price: 100, at: 100, color: '#8fdcc4',
    line: 'Hurt people are up a day sooner, wherever they live.', better: 'More jobs, and hurt people are up sooner still.',
  },
  radio_room: {
    name: 'Radio Room', jobs: 'few', talent: 'science', wall: 'science', price: 100, at: 120, color: '#5a6fd0',
    line: 'Groups come more often. Talks to other silos.', better: 'It reaches more silos.',
  },
};
for (const [id, r] of Object.entries(ROOMS)) r.id = id;

export const ROOM_LIST = Object.values(ROOMS);
export const getRoom = (id) => ROOMS[id] || null;

/** What a level can be turned into: everything but the Gate, in the order they open. */
export const CHOICES = ROOM_LIST.filter((r) => !r.fixed).map((r) => r.id);
/** The kinds that make the Homes near them nicer. */
export const REACHING = ROOM_LIST.filter((r) => r.nice).map((r) => r.id);
/** "a Farm", "Homes" */
export const aRoom = (id) => { const r = ROOMS[id]; return r.many || r.fixed ? r.name : `${/^[AEIOU]/.test(r.name) ? 'an' : 'a'} ${r.name}`; };
/** "Farms", "Homes", "Barracks" */
export const several = (id) => ROOMS[id].name.replace(/([^s])$/, '$1s');

/** In the middle of a sentence: "the Farm", or the name the player gave it. */
export const theRoom = (room) => room.name || `the ${ROOMS[room.type].name.replace(/^The /, '')}`;
/** And what goes with it: the Homes are ready, and Kettle Lane is. */
export const isOrAre = (room) => (ROOMS[room.type].many && !room.name ? 'are' : 'is');

/** What a level is called: the name the player gave it, or what it is, and how good. */
export const titleOf = (room) => room.name || `${room.grand ? 'Grand ' : ['', '', 'Better ', 'Best '][room.rank]}${ROOMS[room.type].name.replace(/^The /, room.rank > 1 ? '' : 'The ')}`;

/** What somebody can be good at, and how to say it. */
export const TALENTS = {
  growing: { name: 'growing', good: 'Good at growing things' },
  machines: { name: 'machines', good: 'Good with machines' },
  medicine: { name: 'medicine', good: 'Good at medicine' },
  science: { name: 'science', good: 'Good with ideas' },
  fighting: { name: 'fighting', good: 'Good in a fight' },
};
