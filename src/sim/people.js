/**
 * people.js: who lives here. Everybody has a name, a face, a family and one
 * thing they are good at. Nothing here changes the silo: it answers questions,
 * or hands back a list of actions.
 */
import { BAL } from '../config/balance.js';
import { makeName, pickGender } from '../data/names.js';
import { TALENTS } from '../data/rooms.js';
import { ABOUT } from '../data/about.js';
import { streamFor } from '../core/rng.js';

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
    talent: talent || rng.weighted(Object.keys(TALENTS), (t) => BAL.people.trades[t]),
    about: rng.int(0, ABOUT.length - 1),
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

export const firstNames = (state) => new Set(Object.values(state.people).map((p) => p.firstName));
export const everybody = (state) => Object.values(state.people);
export const count = (state) => Object.keys(state.people).length;
export const nameOf = (p) => `${p.firstName} ${p.lastName}`;
export const crewNames = (state, room) => (room?.staff || []).map((id) => state.people[id]?.firstName).filter(Boolean).slice(0, 2).join(' and ');
export const isChild = (p) => p.age < P.worksFrom;
export const canWork = (p) => !isChild(p) && !p.hurt && !p.out && !p.home;
/** One of the twelve lives here, so what they do holds. */
export const legendHere = (state, id) => !!state.flags[`legend_${id}`];
export const isFree = (p) => canWork(p) && p.room == null;
export const freePeople = (state) => everybody(state).filter(isFree);
export const hurtPeople = (state) => everybody(state).filter((p) => p.hurt > 0);
export const aboutOf = (p) => ABOUT[p.about % ABOUT.length];

/** The best people for a job, free ones only: most stars in it first, then whoever would be least use anywhere else. */
export function bestFor(state, talent, n, among = freePeople(state)) {
  const at = (p) => (p.talent === talent ? p.stars : 0);
  return [...among].sort((a, b) => at(b) - at(a) || a.stars - b.stars || a.id - b.id).slice(0, Math.max(0, n));
}

/** Two people one of whom might be the other's friend, partner or child. */
export function bondsOf(state, p) {
  return Object.entries(p.bonds).map(([id, kind]) => ({ kind, who: state.people[id] })).filter((b) => b.who);
}

/** A group from outside: a family, or a few people who met on the way. */
export function makeGroup(state, rng, n) {
  const out = [];
  let id = state.nextPerson;
  const day = state.clock.day, taken = firstNames(state);
  const first = makePerson(rng, id++, { age: rng.float(20, 48), day, taken });
  taken.add(first.firstName);
  out.push(first);
  while (out.length < n) {
    const kin = rng.chance(0.5);
    const child = kin && out.length > 1 && rng.chance(0.5);
    const p = makePerson(rng, id++, {
      age: child ? rng.float(3, 15) : rng.float(18, 55),
      lastName: kin ? first.lastName : undefined,
      kin: child ? [first.id] : [], day, taken,
    });
    taken.add(p.firstName);
    const kind = child ? 'child' : kin && out.length === 1 ? 'partner' : 'friend';
    first.bonds[p.id] = kind;
    p.bonds[first.id] = kind === 'child' ? 'parent' : kind;
    out.push(p);
  }
  return out;
}

/** Whoever is woken on a level. The same people in what a button promises and in what it does. */
export const wokenOn = (state, { floor, count: n }) => makeGroup(state, streamFor(state.meta.seed, 'woken', floor, n, state.nextPerson), n);
