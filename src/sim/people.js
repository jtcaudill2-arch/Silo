/**
 * people.js: who lives here. Everybody has a name, a face, a family and one
 * thing they are good at. Nothing here changes the silo: it answers questions,
 * or hands back a list of actions.
 */
import { BAL } from '../config/balance.js';
import { makeName, pickGender } from '../data/names.js';
import { TALENTS } from '../data/rooms.js';
import { ABOUT } from '../data/about.js';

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
    home: null, // the level they live on
    room: null, // the level they work on, or the Barracks of their squad
    last: null, // where they worked before they were hurt
    hurt: 0, // days still to spend in bed
    out: null, // the trip they are away on
    bonds: {}, // id -> partner, child, parent, friend
    kin, // their parents and then their grandparents, living or not: nobody starts a family with a relative
    history: [],
    joined: day,
    stars: Math.min(5, stars || 1), // how good they are at it, 1 to 5
    learned: 0, // days of work towards the next star
    pin: false, // the player put them where they work, so they stay there
    born: false, // here
    legend: null, // one of the twelve in data/legends.js
  };
}

export const firstNames = (state) => new Set(Object.values(state.people).map((p) => p.firstName));
export const everybody = (state) => Object.values(state.people);
export const count = (state) => Object.keys(state.people).length;
export const nameOf = (p) => `${p.firstName} ${p.lastName}`;
/** "Ada", "Ada and Ben", "Ada, Ben and 4 more": the first `most` of them, and how many others. */
export const named = (names, most = 2) => { const n = names.length - most; return n > 1 ? `${names.slice(0, most).join(', ')} and ${n} more` : [names.slice(0, -1).join(', '), names.at(-1)].filter(Boolean).join(' and '); };
export const isChild = (p) => p.age < P.worksFrom;
export const canWork = (p) => !isChild(p) && !p.hurt && !p.out;
export const partnerOf = (state, p) => { const id = Object.keys(p.bonds).find((k) => p.bonds[k] === 'partner' && state.people[k]); return id ? state.people[id] : null; };
export const childrenOf = (state, p) => Object.keys(p.bonds).filter((k) => p.bonds[k] === 'child' && state.people[k]).map((k) => state.people[k]);
export const parentsOf = (state, p) => Object.keys(p.bonds).filter((k) => p.bonds[k] === 'parent' && state.people[k]).map((k) => state.people[k]);
/** As far as a grandparent they share. Two people who came here with one name may be related too. */
export const related = (a, b) => a.lastName === b.lastName || [a.id, ...a.kin].some((id) => id === b.id || b.kin.includes(id));
/** One of the twelve lives here, so what they do holds. */
export const legendHere = (state, id) => !!state.flags[`legend_${id}`];
export const isFree = (p) => canWork(p) && p.room == null;
export const freePeople = (state) => everybody(state).filter(isFree);
export const hurtPeople = (state) => everybody(state).filter((p) => p.hurt > 0);
export const aboutOf = (p) => ABOUT[p.about % ABOUT.length];

/** Two people one of whom might be the other's friend, partner or child. */
export function bondsOf(state, p) {
  return Object.entries(p.bonds).map(([id, kind]) => ({ kind, who: state.people[id] })).filter((b) => b.who);
}

/**
 * People who arrive together: families, couples and people on their own.
 * `of` says what each is likely to be good at, and how good. The same people in
 * what the screen shows and in what comes in.
 */
export function makeGroup(state, rng, n, { talentOf = () => undefined, starsOf = () => 1, how = '' } = {}) {
  const out = [], day = state.clock.day, taken = firstNames(state);
  let id = state.nextPerson;
  const add = (more) => {
    const p = makePerson(rng, id++, { day, taken, ...more });
    if (how) p.history.push({ day, text: how });
    taken.add(p.firstName);
    out.push(p);
    return p;
  };
  const adult = (more = {}) => add({ age: rng.float(...P.visitorAge), talent: talentOf(rng), stars: starsOf(rng), ...more });
  const link = (a, b, kind, back = kind) => { a.bonds[b.id] = kind; b.bonds[a.id] = back; };
  let before = null;
  while (out.length < n) {
    const left = n - out.length, a = adult();
    if (before) link(before, a, 'friend');
    before = a;
    if (left < 2 || !rng.chance(0.65)) continue;
    const b = adult({ age: Math.max(P.visitorAge[0], a.age + rng.float(-6, 6)), lastName: rng.chance(0.7) ? a.lastName : undefined });
    link(a, b, 'partner');
    const kids = Math.min(left - 2, Math.round(rng.float(0, P.childIn * 8)));
    for (let i = 0; i < kids; i++) {
      const c = add({ age: rng.float(1, Math.min(14, Math.min(a.age, b.age) - 17)), lastName: a.lastName, kin: [a.id, b.id] });
      link(a, c, 'child', 'parent'); link(b, c, 'child', 'parent');
    }
  }
  return out;
}
