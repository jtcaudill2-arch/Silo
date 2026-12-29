/** roles.js: what somebody wears, and the marks on them. Derived, never stored. */
import { isChild, canWork } from '../sim/people.js';

const CLOTHES = {
  hydroponics: 'farmer', cafeteria: 'cook', market: 'grocer', schoolhouse: 'teacher', music_hall: 'band', park: 'gardener', water_reclaimer: 'mechanic', recycling: 'mechanic',
  generator_hall: 'engineer', clinic: 'medic', radio_room: 'deputy', barracks: 'militia', site: 'builder',
};
const ELDER = 60; // years, when somebody off work dresses for it

/** Which clothes. Being at work outranks age: what the picture answers is who is working. */
export function citizenRole(person, roomType = null) {
  if (person.out) return 'hazmat';
  if (roomType && canWork(person)) return CLOTHES[roomType] || 'base';
  if (isChild(person)) return 'child';
  return person.age >= ELDER ? 'elder' : 'resident';
}

/** Somebody from state.graves rather than state.people. */
export const isDead = (person) => !!person.dead || person.cause != null;

export const condition = (person) => ({ bandage: person.hurt > 0, pale: isDead(person) });
