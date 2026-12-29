/**
 * people.js: who lives here. Everybody has a name, a face, a family and one
 * thing they are good at. Nothing here changes the silo: it answers questions,
 * or hands back a list of actions.
 */
import { BAL } from '../config/balance.js';
import { makeName, pickGender } from '../../data/names.js';
import { TALENTS } from '../data/rooms.js';

const P = BAL.people;

export function makePerson(rng, id, { age, gender, lastName, talent, stars, kin = [], taken = null, day = 0 } = {}) {
  const g = gender || pickGender(rng);
  const name = makeName(rng, g, taken);
  return {
    id,
    firstName: name.firstName,
    lastName: lastName || name.lastName,
    gender: g,
    portraitSeed: rng.int(0, 0xffffff),
    age: age ?? rng.float(18, 58),
    talent: talent || rng.weighted(TALENTS, (t) => BAL.people.trades[t]),
    about: rng.int(0, P.abouts - 1), // which line of data/about.js
    room: null, // where they work, or the Barracks of their squad
    last: null, // where they worked before they were hurt
    hurt: 0, // days still to spend in bed
    out: null, // the trip they are away on
    bonds: {}, // id -> partner, child, parent, friend
    kin, // their parents and then their grandparents, living or not: nobody starts a family with a relative
    history: [],
    joined: day,
    stars: Math.min(5, stars || 1), // how good they are at it, 1 to 5
    learned: 0, // days of work towards the next star
    pin: false, // the player put them where they are, so nobody else moves them
    home: 0, // at home with their partner until this part of the day
    after: null, // the parent a child takes after, if the player has said
    born: false, // here
    legend: null, // one of the twelve in data/legends.js
  };
}

export const everybody = (state) => Object.values(state.people);
export const isChild = (p) => p.age < P.worksFrom;
export const canWork = (p) => !isChild(p) && !p.hurt && !p.out && !p.home;
/** One of the twelve lives here, so what they do holds. */
export const legendHere = (state, id) => !!state.flags[`legend_${id}`];
export const isFree = (p) => canWork(p) && p.room == null;
export const freePeople = (state) => everybody(state).filter(isFree);
