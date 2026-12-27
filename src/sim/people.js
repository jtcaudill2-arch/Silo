/**
 * people.js — who somebody is, in words, and where they would do best.
 *
 * Everything the citizen card and the roster say about a person that is not a
 * number. Read-only: it returns sentences and lists, never actions.
 */

import { BAL, TIME } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { POLICIES } from '../data/policies.js';
import { inService } from './economy.js';
import { openSlots } from './jobs.js';
import { fullName, workFactor, topSkill, moralePressures, awayFrom, readEnvironment } from './population.js';

const C = BAL.citizens;
const isAdult = (c) => c.age >= C.workingAgeMin;
const alive = (c) => !!c && c.status !== 'dead';
const COUNT = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const count = (n) => COUNT[n] || String(n);

// ---------------------------------------------------------------- family ---

/** The person they are with, or null. */
export function partnerOf(state, c) {
  const named = state.citizens[c.partnerId];
  if (alive(named) && named.partnerId === c.id) return named;
  // Couples from before the handover were never written down as one: they are
  // the two adults who are each other's closest.
  const best = closest(state, c);
  if (!best || best.v < C.birth.relationshipThreshold || closest(state, best.other)?.other !== c) return null;
  const free = (x) => isAdult(x) && !(alive(state.citizens[x.partnerId]) && state.citizens[x.partnerId].partnerId === x.id);
  return free(c) && free(best.other) && c.lastName !== best.other.lastName ? best.other : null;
}

function closest(state, c) {
  let best = null;
  for (const [id, v] of Object.entries(c.relationships || {})) {
    const other = state.citizens[id];
    if (!alive(other) || (best && v <= best.v)) continue;
    best = { other, v };
  }
  return best;
}

export function childrenOf(state, c) {
  return state.citizenIds.map((id) => state.citizens[id]).filter((x) => alive(x) && x.parents?.includes(c.id));
}

// ------------------------------------------------------------------ mood ---

const REASONS = {
  hunger: 'there is nothing to eat',
  thirst: 'there is nothing to drink',
  dark: 'the lights keep going out',
  beds: 'there are not enough beds',
  idle: 'there is nothing to do all day',
  tired: 'they have been on shift too long',
  smell: 'the vats can be smelled on every floor',
  cafeteria: 'there is hot food and company',
};

/**
 * The word for somebody's mood and the main reason for it. `env` is
 * readEnvironment(state); pass it when asking about a whole roster.
 */
export function moodOf(state, c, env = readEnvironment(state)) {
  const word = BAL.people.moods.find(([at]) => c.morale >= at)[1];
  const low = c.morale < BAL.people.moods[1][0];
  if (c.status === 'imprisoned') return { word, low, reason: 'the door is locked from the outside' };

  const lost = (c.traits || []).includes('bereaved')
    ? [...(c.history || [])].reverse().find((h) => /^Lost /.test(h.text))
    : null;
  if (lost) return { word, low, reason: `still grieving for ${lost.text.slice(5).replace(/\.$/, '')}` };

  const here = c.status === 'expedition' ? awayFrom(env) : env;
  const list = moralePressures(c, here).map((p) => ({ why: REASONS[p.id], amount: p.amount }));
  for (const id of state.order?.policies || []) {
    const perDay = POLICIES[id]?.effects?.moralePerDay;
    if (perDay) list.push({ why: `${POLICIES[id].name} is in force`, amount: perDay });
  }
  if (c.health < 45) list.push({ why: 'they are hurt', amount: -3 });
  const sided = list.filter((p) => (low ? p.amount < 0 : p.amount > 0));
  sided.sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
  return { word, low, reason: sided[0]?.why || (low ? 'nothing here has gone right for a while' : 'nothing much is wrong') };
}

// ----------------------------------------------------------------- story ---

const DOES = {
  farming: 'Grows and cooks in',
  mechanics: 'Keeps the machines turning in',
  engineering: 'Builds and mends in',
  medicine: 'Treats people in',
  science: 'Works the benches in',
  combat: 'Drills in',
  admin: 'Keeps the books in',
};

function jobLine(state, c) {
  const squad = c.squadId != null ? state.military.squads[c.squadId] : null;
  const room = c.job ? state.silo.rooms[c.job.roomId] : null;
  if (c.status === 'expedition') return `Outside with ${squad?.name || 'the squad'}`;
  if (c.status === 'imprisoned') {
    const left = Math.max(0, (c.releaseDay ?? 0) - state.clock.day);
    return left ? `In holding for ${left} more day${left === 1 ? '' : 's'}` : 'In holding, and due to be let out';
  }
  if (room) {
    const def = getRoom(room.type);
    return `${DOES[def?.staff?.skill] || 'Works in'} the ${def?.name || 'room'} on floor ${room.floor}`;
  }
  if (squad) return `Stands guard with ${squad.name}`;
  if (c.status === 'school') return 'In school';
  if (!isAdult(c)) {
    const days = Math.ceil((C.workingAgeMin - c.age) * TIME.daysPerYear);
    return `Too young for a post for another ${days} day${days === 1 ? '' : 's'}`;
  }
  return 'Has no post';
}

function familyLine(state, c) {
  const parents = (c.parents || []).map((id) => state.citizens[id]).filter(alive);
  if (!isAdult(c)) {
    if (parents.length) return `Child of ${parents.map((p) => p.firstName).join(' and ')}`;
    return c.parents?.length ? 'Has nobody left' : null;
  }
  const partner = partnerOf(state, c);
  const kids = childrenOf(state, c).length;
  const kidsText = kids ? `${count(kids)} child${kids === 1 ? '' : 'ren'}` : '';
  if (partner) return `Partner to ${fullName(partner)}${kidsText ? `, with ${kidsText}` : ''}`;
  if (state.citizens[c.partnerId]?.status === 'dead') {
    return `Lost ${fullName(state.citizens[c.partnerId])}${kidsText ? `, and has ${kidsText}` : ''}`;
  }
  if (kidsText) return `Has ${kidsText}`;
  const friend = closest(state, c);
  if (friend && friend.v >= C.relationships.friendThreshold) return `Closest to ${fullName(friend.other)}`;
  return null;
}

/** One short account of who somebody is today: work, family, mood and why. */
export function storyOf(state, c, env) {
  if (c.status === 'dead') {
    return c.causeOfDeath === 'exiled' ? 'Put outside, and not seen again.' : `Died of ${c.causeOfDeath}, aged ${Math.floor(c.age)}.`;
  }
  const mood = moodOf(state, c, env);
  const word = mood.word[0].toUpperCase() + mood.word.slice(1);
  return [jobLine(state, c), familyLine(state, c), `${word}: ${mood.reason}`]
    .filter(Boolean)
    .map((t) => `${t}.`)
    .join(' ');
}

// ----------------------------------------------------------------- posts ---

/** Can this person be given a post at all? */
export function canPost(c) {
  if (!alive(c)) return { ok: false, reason: 'They are dead.' };
  if (c.status === 'expedition') return { ok: false, reason: 'They are outside the silo.' };
  if (c.status === 'imprisoned') return { ok: false, reason: 'They are in holding.' };
  if (!isAdult(c)) return { ok: false, reason: `Too young to work. Posts start at ${C.workingAgeMin}.` };
  if (c.status === 'school') return { ok: false, reason: 'They are still in school.' };
  return { ok: true };
}

/**
 * Every open post in a running room, best fit for this person first. `fit` is
 * the output they would work at, 0..1; `empty` marks a room with nobody in it,
 * which makes nothing at all until somebody comes.
 */
export function openPostsFor(state, c) {
  if (!canPost(c).ok) return [];
  return openSlots(state)
    .filter((s) => s.roomId !== c.job?.roomId && inService(s.room))
    .map((s) => ({
      roomId: s.roomId,
      name: s.def.name,
      floor: s.room.floor,
      skill: s.skill,
      level: Math.round(c.skills[s.skill] || 0),
      fit: workFactor(c, s.skill),
      free: s.free,
      empty: !s.room.staff.some((id) => alive(state.citizens[id])),
    }))
    .sort((a, b) => b.fit - a.fit || b.empty - a.empty || a.floor - b.floor || Number(a.roomId) - Number(b.roomId));
}

export { topSkill };
export default { storyOf, moodOf, openPostsFor, canPost, partnerOf, childrenOf };
