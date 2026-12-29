/**
 * rooms.js: the fourteen rooms there were.
 *
 *   makes   the supply that goes up, if it makes one
 *   does    what its number counts, if it makes no supply
 *   rate    how much of that one person did in a day
 *   crew    people who worked in each bay (0: nobody did)
 *   flat    counted by the bay and not by the person (beds, room in the stores)
 *   talent  what somebody had to be good at to do the rate again for each of their stars
 */
export const ROOMS = {
  hydroponics: { makes: 'food', rate: 3, crew: 2, talent: 'growing' },
  water_reclaimer: { makes: 'water', rate: 3, crew: 2, talent: 'machines' },
  generator_hall: { makes: 'power', rate: 2, crew: 2, talent: 'machines' },
  recycling: { makes: 'scrap', rate: 3, crew: 2, talent: 'machines' },
  clinic: { makes: 'medicine', rate: 1, crew: 2, talent: 'medicine' },
  residences: { does: 'beds', rate: 6, crew: 0, flat: true },
  storage_depot: { does: 'room', rate: 50, crew: 0, flat: true },
  cafeteria: { does: 'meals', rate: 5, crew: 2, talent: 'growing' },
  barracks: { does: 'strength', rate: 5, crew: 2, talent: 'fighting' },
  armory: { does: 'arms', rate: 1, crew: 2, talent: 'machines' },
  laboratory: { does: 'study', rate: 1, crew: 2, talent: 'science' },
  radio_room: { does: 'silos', rate: 1, crew: 2, talent: 'science' },
  sheriffs_office: { does: 'search', rate: 1, crew: 2, talent: 'fighting' },
  airlock: { does: 'door', rate: 0, crew: 0, flat: true, fixed: true },
};

export const getRoom = (id) => ROOMS[id] || null;

export const TALENTS = ['growing', 'machines', 'medicine', 'science', 'fighting'];

export const STORED = ['food', 'water', 'scrap', 'medicine'];
