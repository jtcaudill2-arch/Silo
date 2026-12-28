/**
 * rooms.js: the fourteen rooms. Each does one thing, and `line` is that thing
 * in words somebody can say back.
 *
 *   makes   the supply that goes up, if it makes one
 *   does    what its number counts, if it makes no supply
 *   rate    how much of that one person does in a day
 *   crew    people who work in each bay (0: nobody does)
 *   flat    counted by the bay and not by the person (beds, room in the stores)
 *   talent  what somebody has to be good at to do half as much again
 *   friend  the room that helps it from next door
 *   again   why you would want a second one
 */
export const ROOMS = {
  hydroponics: {
    name: 'Farm', makes: 'food', rate: 6, crew: 2, talent: 'growing', friend: 'water_reclaimer',
    line: 'Grows food. Everybody eats 1 a day.',
    again: 'More people came and food is falling.', wall: 'life',
  },
  water_reclaimer: {
    name: 'Water Plant', makes: 'water', rate: 6, crew: 2, talent: 'machines', friend: 'hydroponics',
    line: 'Cleans water. Everybody drinks 1 a day.',
    again: 'More people came and water is falling.', wall: 'life',
  },
  generator_hall: {
    name: 'Generator', makes: 'power', rate: 4, crew: 2, talent: 'machines', friend: 'recycling',
    line: 'Makes power. Every other lit room uses some.',
    again: 'There is no power to spare, so nothing new can be lit.', wall: 'production',
  },
  recycling: {
    name: 'Scrapyard', makes: 'scrap', rate: 12, crew: 2, talent: 'machines', friend: 'generator_hall',
    line: 'Makes scrap. Scrap pays for everything you build.',
    again: 'You keep waiting for scrap.', wall: 'production',
  },
  clinic: {
    name: 'Clinic', makes: 'medicine', rate: 2, crew: 2, talent: 'medicine', friend: 'laboratory',
    line: 'Makes medicine. A hurt person needs 1 a day.',
    again: 'More people are hurt than one Clinic can look after.', wall: 'science',
  },
  residences: {
    name: 'Homes', many: true, does: 'beds', rate: 6, crew: 0, flat: true,
    line: 'Beds. New people come when one is free.',
    again: 'Every bed is taken, so nobody new can come.', wall: 'civic',
  },
  storage_depot: {
    name: 'Store Room', does: 'room', rate: 50, crew: 0, flat: true,
    line: 'Holds more of everything.',
    again: 'Something costs more than your stores can hold.', wall: 'storage',
  },
  cafeteria: {
    name: 'Canteen', does: 'meals', rate: 10, crew: 2, talent: 'growing', friend: 'residences',
    line: 'Hot meals. Happy silos draw more people.',
    again: 'Some people are going without a hot meal.', wall: 'civic',
  },
  barracks: {
    name: 'Barracks', does: 'strength', rate: 10, crew: 2, talent: 'fighting', friend: 'armory',
    line: 'Home of one squad. They guard the door.',
    again: 'A second squad can go out while the first stays home.', wall: 'security',
  },
  armory: {
    name: 'Armory', does: 'arms', rate: 1, crew: 2, talent: 'machines',
    line: 'Better guns. Each person here arms one squad.',
    again: 'A squad of yours still carries pipe guns.', wall: 'security',
  },
  laboratory: {
    name: 'Laboratory', does: 'study', rate: 2, crew: 2, talent: 'science', friend: 'clinic',
    line: 'Works out new things, one at a time.',
    again: 'Research takes half as long.', wall: 'science',
  },
  radio_room: {
    name: 'Radio Room', does: 'silos', rate: 2, crew: 2, talent: 'science',
    line: 'Talks to other silos.',
    again: 'It reaches more of them.', wall: 'science',
  },
  sheriffs_office: {
    name: 'Sheriff', does: 'search', rate: 2, crew: 2, talent: 'fighting',
    line: 'Finds thieves hiding in dark rooms.',
    again: 'You have more than one thief.', wall: 'security',
  },
  airlock: {
    name: 'Airlock', does: 'door', rate: 0, crew: 0, flat: true, fixed: true,
    line: 'The only door. Everybody comes and goes here.',
    again: '', wall: 'surface',
  },
};
for (const [id, r] of Object.entries(ROOMS)) r.id = id;

export const ROOM_LIST = Object.values(ROOMS);
export const getRoom = (id) => ROOMS[id] || null;

/** What the player may turn a room into. Everything but the door. */
export const CHOICES = ROOM_LIST.filter((r) => !r.fixed).map((r) => r.id);

/** What somebody can be good at, and how to say it. */
export const TALENTS = {
  growing: { name: 'growing', good: 'Good at growing' },
  machines: { name: 'machines', good: 'Good with machines' },
  medicine: { name: 'medicine', good: 'Good at medicine' },
  science: { name: 'science', good: 'Good at science' },
  fighting: { name: 'fighting', good: 'Good in a fight' },
};

export const SUPPLIES = {
  food: { name: 'Food', from: 'hydroponics' },
  water: { name: 'Water', from: 'water_reclaimer' },
  power: { name: 'Power', from: 'generator_hall' }, // never stored: the number is what is spare
  scrap: { name: 'Scrap', from: 'recycling' },
  medicine: { name: 'Medicine', from: 'clinic' },
};
export const STORED = ['food', 'water', 'scrap', 'medicine'];

export default ROOMS;
