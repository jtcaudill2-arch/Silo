/**
 * daily.js: what the night does to people. Who went hungry, who is better, who
 * walked in, who was born, and who steps into an empty place.
 * Each step answers {actions, lines, people} for the morning card.
 */
import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { reckon, moodOf, placesIn, inUse } from './reckon.js';
import { getRoom } from '../data/rooms.js';
import { everybody, count, hurtPeople, isChild, makeGroup, makePerson, bestFor, firstNames, freePeople, nameOf } from './people.js';

const P = BAL.people;
const dice = (state, what) => streamFor(state.meta.seed, what, state.clock.day);

/** With nothing to eat or drink for long enough, somebody dies each morning. */
export function hunger(state) {
  const actions = [], people = [];
  for (const [key, from, cause] of [['water', P.thirstyDeathFrom, 'Died of thirst'], ['food', P.hungryDeathFrom, 'Starved']]) {
    const since = state.short[key];
    if (!since || state.clock.day - since < from) continue;
    const left = everybody(state).filter((p) => !actions.some((a) => a.who === p.id));
    const who = dice(state, `short-${key}`).pick(left.filter((p) => !isChild(p)).length ? left.filter((p) => !isChild(p)) : left);
    if (!who) continue;
    actions.push({ type: 'DIE', who: who.id, cause });
    people.push({ id: who.id, tone: 'bad', text: `${nameOf(who)} ${key === 'food' ? 'starved' : 'died of thirst'}.` });
  }
  return { actions, people };
}

/** Hurt people get one medicine each, as far as it goes. The rest mend by themselves, much more slowly. */
export function heal(state) {
  const hurt = hurtPeople(state), actions = [], people = [];
  // The day's medicine has been taken out of the stores already; with none left, nobody gets better.
  const r = reckon(state);
  let doses = state.stores.medicine > 0 ? hurt.length : Math.floor(r.medicine.made);
  const alone = state.clock.day % P.healsAlone === 0;
  for (const p of hurt) {
    if (doses-- <= 0 && !alone) continue;
    actions.push({ type: 'HEAL', who: p.id });
    if (p.hurt === 1) people.push({ id: p.id, tone: 'good', text: `${p.firstName} is well again.` });
  }
  return { actions, people };
}

/** People hear there are beds, and walk in. */
export function arrivals(state) {
  const beds = reckon(state).freeBeds, mood = moodOf(state).word, day = state.clock.day;
  if (!state.lessons.done.beds) return null; // nobody comes until the player has met beds
  if (mood === 'Unhappy') {
    const goes = dice(state, 'leaves').pick(freePeople(state).length ? freePeople(state) : everybody(state).filter((p) => !p.out));
    if (!goes || count(state) < 6) return null;
    return { actions: [{ type: 'LEAVE', who: goes.id }], people: [{ id: goes.id, tone: 'bad', text: `${nameOf(goes)} packed a bag and left. People are unhappy here.` }] };
  }
  if (beds <= 0 || day % P.arriveEvery || state.raids.coming) return null;
  const rng = dice(state, 'arrive');
  const group = makeGroup(state, rng, Math.min(beds, rng.int(...P.arrive[mood])));
  const names = group.map((p) => p.firstName);
  return {
    actions: [{ type: 'JOIN', people: group, how: 'Walked in. They had heard there were beds.' }],
    people: [{ id: group[0].id, more: group.slice(1).map((p) => p.id), tone: 'good', text: `${list(names)} walked in. You had beds.` }],
  };
}

/** Birthdays, babies and old age. */
export function years(state) {
  const rng = dice(state, 'years'), actions = [], people = [], day = state.clock.day;
  for (const p of everybody(state)) {
    const age = p.age + 1 / BAL.time.DAYS_PER_YEAR;
    actions.push({ type: 'PERSON', id: p.id, patch: { age } });
    if (Math.floor(age) === Math.floor(p.age)) continue;
    if (Math.floor(age) === P.worksFrom) people.push({ id: p.id, tone: 'good', text: `${p.firstName} is ${P.worksFrom} and can work now.` });
    if (age > P.oldAge && rng.chance(P.oldAgeChance)) {
      actions.push({ type: 'DIE', who: p.id, cause: `Died of old age at ${Math.floor(age)}` });
      people.push({ id: p.id, tone: 'bad', text: `${nameOf(p)} died in their sleep, aged ${Math.floor(age)}.` });
    }
  }
  if (count(state) >= P.childFrom && reckon(state).freeBeds > 0 && moodOf(state).word !== 'Unhappy' && rng.chance(P.childChance) && day > 5) {
    const mums = everybody(state).filter((p) => p.gender === 'f' && p.age > 19 && p.age < 42 && Object.values(p.bonds).includes('partner'));
    const mum = rng.pick(mums);
    if (mum) {
      const dad = state.people[Object.keys(mum.bonds).find((id) => mum.bonds[id] === 'partner')];
      const baby = makePerson(rng, state.nextPerson, { age: 0, lastName: mum.lastName, day, taken: firstNames(state) });
      actions.push({ type: 'JOIN', people: [baby], how: 'Born here.' }, { type: 'BOND', a: mum.id, b: baby.id, kind: 'child', back: 'parent' });
      if (dad) actions.push({ type: 'BOND', a: dad.id, b: baby.id, kind: 'child', back: 'parent' });
      people.push({ id: baby.id, tone: 'good', text: `${mum.firstName} had a baby: ${baby.firstName}.` });
    }
  }
  return { actions, people };
}

/** Somebody free steps into each place that was left empty by accident. */
export function stepIn(state) {
  const actions = [], lines = [], taken = new Set();
  for (const room of Object.values(state.silo.rooms)) {
    if (!inUse(state, room) || !getRoom(room.type).crew) continue;
    const gap = Math.min(room.want || 0, placesIn(room)) - room.staff.length;
    if (gap <= 0) continue;
    const went = bestFor(state, getRoom(room.type).talent, gap, freePeople(state).filter((x) => !taken.has(x.id)));
    for (const p of went) {
      taken.add(p.id);
      actions.push({ type: 'PLACE', who: p.id, room: room.id });
    }
    if (went.length) lines.push({ icon: 'people', tone: 'good', text: `${went.length > 3 ? `${went.length} people` : list(went.map((p) => p.firstName))} went to the ${getRoom(room.type).name}. It had ${went.length === 1 ? 'an empty place' : 'empty places'}.` });
  }
  return { actions, lines: lines.slice(0, 2) };
}

export const fade = () => ({ actions: [{ type: 'MOODS_FADE' }] });
export const list = (names) => (names.length < 2 ? names[0] || '' : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
