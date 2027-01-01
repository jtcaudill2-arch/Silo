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

export function makePerson(rng, id, { age, gender, lastName, talent, stars, kin = [], taken = null, day = 0, came = null } = {}) {
  const g = gender || pickGender(rng);
  const name = makeName(rng, g, taken, lastName);
  return {
    id,
    firstName: name.firstName,
    lastName: name.lastName,
    gender: g,
    portraitSeed: rng.int(0, 0xffffff),
    age: age ?? rng.float(...BAL.people.arrive),
    talent: talent || rng.weighted(Object.keys(TALENTS), (t) => BAL.people.trades[t]),
    about: rng.int(0, ABOUT.length - 1),
    home: null, // the floor they live on
    room: null, // the floor they work on, or the Barracks of their squad
    last: null, // where they worked before they were hurt, or before raiders wrecked it
    hurt: 0, // days still to spend in bed
    out: null, // the trip they are away on
    bonds: {}, // id -> partner, child, parent, friend
    kin, // their parents and then their grandparents, living or not: nobody starts a family with a relative
    history: [],
    joined: day,
    stars: Math.min(5, stars || 1), // how good they are at it, 1 to 5
    learned: 0, // days of work towards the next star
    educated: false, // they went to School: the best places need some of them
    pin: false, // the player put them where they work, so they stay there
    born: false, // here
    legend: null, // one of the twelve in data/legends.js
    came, // the silo they lived in before, if it was another
  };
}

/** Every name that is taken, by those who live here and those who stand at the Gate: the first names and the whole ones. For makePerson(); call() adds one more. */
export const firstNames = (state) => { const out = new Set(); for (const p of [...Object.values(state.people), ...(state.group?.people || [])]) call(out, p); return out; };
export const call = (taken, p) => taken.add(p.firstName).add(nameOf(p));
export const everybody = (state) => Object.values(state.people);
export const count = (state) => Object.keys(state.people).length;
export const nameOf = (p) => `${p.firstName} ${p.lastName}`;
/** Their first names, and the whole name of two who share one: in one line of news nobody is taken for somebody else. */
export const apart = (people) => people.map((p) => (people.some((q) => q !== p && q.firstName === p.firstName) ? nameOf(p) : p.firstName));
/** "Ada", "Ada and Ben", "Ada, Ben and 4 more": the first `most` of them, and how many others. */
export const named = (names, most = 2) => { const n = names.length - most; return n > 1 ? `${names.slice(0, most).join(', ')} and ${n} more` : [names.slice(0, -1).join(', '), names.at(-1)].filter(Boolean).join(' and '); };
export const isChild = (p) => p.age < P.worksFrom;
/** They have worked enough, and rest: no work and no squad. */
export const isOld = (p) => p.age >= P.rests;
export const canWork = (p) => !isChild(p) && !isOld(p) && !p.hurt && !p.out;
/** "8", and for the grown-ups, who take three days to a year, a word: Young, Grown, Getting on, Old. */
export const ageOf = (p) => (isChild(p) ? `${Math.floor(p.age)}` : p.age < 30 ? 'Young' : p.age < P.gettingOn ? 'Grown' : p.age < P.rests ? 'Getting on' : 'Old');
export const partnerOf = (state, p) => { const id = Object.keys(p.bonds).find((k) => p.bonds[k] === 'partner' && state.people[k]); return id ? state.people[id] : null; };
export const childrenOf = (state, p) => Object.keys(p.bonds).filter((k) => p.bonds[k] === 'child' && state.people[k]).map((k) => state.people[k]);
export const parentsOf = (state, p) => Object.keys(p.bonds).filter((k) => p.bonds[k] === 'parent' && state.people[k]).map((k) => state.people[k]);
/** As far as a grandparent they share. Two people who came here with one name may be related too. */
export const related = (a, b) => a.lastName === b.lastName || [a.id, ...a.kin].some((id) => id === b.id || b.kin.includes(id));
/** One of the twelve lives here or did: what they do holds, also after them. */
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
 * `talentOf` says what each is likely to be good at, and `starsOf` how good. A
 * third of them are children, now and then somebody is old, and some of the
 * grown-ups went to School. The same people in what the screen shows and in
 * what comes in.
 */
export function makeGroup(state, rng, n, { talentOf = () => undefined, starsOf = () => 1, how = '', came = null } = {}) {
  const out = [], day = state.clock.day, taken = firstNames(state);
  let id = state.nextPerson;
  const add = (more) => {
    const p = makePerson(rng, id++, { day, taken, came, ...more });
    if (how) p.history.push({ day, text: how });
    call(taken, p);
    out.push(p);
    return p;
  };
  const adult = (more = {}) => { const old = rng.chance(P.oldIn), p = add({ age: rng.float(...(old && !more.age ? P.visitorOld : P.visitorAge)), talent: talentOf(rng), stars: starsOf(rng), ...more }); p.educated = rng.chance(P.educatedIn); return p; };
  const link = (a, b, kind, back = kind) => { a.bonds[b.id] = kind; b.bonds[a.id] = back; };
  let before = null, kids = Math.round(n * P.childIn * rng.float(...P.group.spread)); // how many children there are among them all
  while (out.length < n) {
    const left = n - out.length, a = adult();
    if (before) link(before, a, 'friend');
    before = a;
    const some = Math.min(left - 2, kids, rng.int(1, 3)), family = some > 0 && a.age < P.visitorAge[1] + 1;
    if (left < 2 || (!family && !rng.chance(0.4))) continue;
    const b = adult({ age: Math.max(P.visitorAge[0], a.age + rng.float(-6, 6)), lastName: family || rng.chance(0.7) ? a.lastName : undefined });
    link(a, b, 'partner');
    if (!family) continue;
    for (let i = 0; i < some; i++) {
      const c = add({ age: rng.float(1, Math.max(2, Math.min(14, a.age - 18, b.age - 18))), lastName: a.lastName, kin: [a.id, b.id] });
      link(a, c, 'child', 'parent'); link(b, c, 'child', 'parent');
    }
    kids -= some;
  }
  return out;
}
