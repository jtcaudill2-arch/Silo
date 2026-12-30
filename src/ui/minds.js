/**
 * minds.js: what somebody is doing just now, and what is on their mind.
 *
 * Nothing here is stored. Both follow from the silo as it is, so a thought is
 * always true: whoever says the Generator keeps them awake lives next to one.
 */
import { getRoom, aRoom, theRoom, CHOICES } from '../data/rooms.js';
import { reckon, starsAt, anyRunning } from '../sim/reckon.js';
import { comforts } from '../sim/comfort.js';
import { isOpenTo } from '../sim/build.js';
import { isChild, partnerOf, childrenOf, parentsOf, bondsOf } from '../sim/people.js';
import { goesOut, atSchool, learning } from '../sim/lives.js';
import { tripAt } from '../sim/outside.js';
import { says } from '../sim/talk.js';
import { doingNow } from '../render/citizens.js';
import { ui } from './ctx.js';
import { many } from './words.js';

const MORNING = 0, EVENING = 2, NIGHT = 3;
const BABY = 3; // years, and before that they have little to say

/** "Working at the Farm, on level 5". No full stop. Without the level for somebody who is in front of you. */
export function doing(state, p, { level = true } = {}) {
  const on = (room) => (room && level ? `, on level ${room.floor}` : ''), { shift } = state.clock, home = state.silo.rooms[p.home], room = state.silo.rooms[p.room];
  if (p.out) { const t = state.trips.find((x) => x.id === p.out); return t ? `Outside, ${tripAt(t)}` : 'Outside'; }
  if (p.hurt) return `Hurt, and in bed for ${many(Math.ceil(p.hurt), 'more day', 'more days')}`;
  // The picture knows better than the clock: some are late to bed, some stop for a word on the stair.
  const seen = doingNow(state, p, ui.renderer);
  if (seen) return seen;
  if (shift === NIGHT) return home ? `Asleep at home${on(home)}` : 'Asleep at the Gate';
  if (shift === EVENING) { const to = goesOut(state, p); return to && to !== home ? `Out at ${theRoom(to)}${on(to)}` : home ? `At home${on(home)}` : 'Looking for somewhere to sleep'; }
  if (p.age < BABY) return `Playing at home${on(home)}`;
  if (isChild(p)) return shift === MORNING && atSchool(state, p) && anyRunning(state, 'schoolhouse') ? 'At School' : `Playing${on(home)}`;
  return room ? `Working at ${theRoom(room)}${on(room)}` : 'Looking for something to do';
}

/** What is on their mind, as they would say it. A new thought with each part of the day. */
export function thinks(state, p) {
  if (p.age < BABY) return ['Ba. Ba ba.', 'Up. Up.', 'Again.'][(p.id + state.clock.cycle) % 3];
  if (p.out) return 'It is so bright out here.';
  if (p.hurt) return 'It hurts a little less today.';
  if (!state.silo.rooms[p.home]) return 'I have nowhere to sleep.';
  if (state.short.food) return 'I am still hungry.';
  if (state.short.water) return 'I am so thirsty.';
  const list = [...aboutHome(state, p), ...(isChild(p) ? asAChild(state, p) : [...aboutWork(state, p), ...aboutThem(state, p)]), ...says(state, p), ...aboutHere(state, p)];
  return list[(p.id * 5 + state.clock.cycle) % list.length];
}

/** The place they miss most near home, or null. */
export function misses(state, p) {
  const home = state.silo.rooms[p.home];
  if (!home) return null;
  const near = reckon(state).reaching(home.floor), list = CHOICES.filter((t) => getRoom(t).nice && isOpenTo(state, t) && !near[t]);
  return list.length ? list[p.id % list.length] : null;
}

function aboutHome(state, p) {
  const out = [], home = comforts(state).homes.get(p.home), noise = home?.why.find((w) => w.n < 0 && w.room), near = home?.why.find((w) => w.n > 0 && w.room), miss = misses(state, p);
  if (reckon(state).dark.has(p.home)) out.push('The lights are out at home.');
  if (noise) out.push(`I can hear ${theRoom(state.silo.rooms[noise.room])} all night.`);
  if (home?.word === 'Rough') out.push(isChild(p) ? 'I do not like it here at night.' : 'I would move, if there was somewhere nicer.');
  if (near) out.push(`I like living near ${theRoom(state.silo.rooms[near.room])}.`);
  if (miss) out.push(`I wish we lived near ${aRoom(miss)}.`);
  return out;
}

function aboutWork(state, p) {
  const room = state.silo.rooms[p.room];
  if (!room) return ['I would like something to do.'];
  if (!starsAt(p, room.type)) return ['Somebody has to do it. I am better at other things.'];
  return p.stars === 5 ? ['Nobody does this better than me.'] : learning(state, p) ? ['I am getting good at this.'] : [];
}

function aboutThem(state, p) {
  const out = [], dear = partnerOf(state, p), kids = childrenOf(state, p), small = kids.find((c) => c.age < BABY), kid = kids.find((c) => c.age >= BABY && isChild(c)), friend = bondsOf(state, p).find((b) => b.kind === 'friend')?.who;
  if (dear) out.push(`${dear.firstName} makes me laugh.`);
  if (small) out.push(`${small.firstName} kept us up all night.`);
  if (kid) out.push(`${kid.firstName} asked me how far down it goes.`);
  if (friend) out.push(`I should go and see ${friend.firstName}.`);
  return out;
}

function asAChild(state, p) {
  const parent = parentsOf(state, p)[0], out = ['I counted all the stairs today.'];
  if (parent) out.push(`I want to be like ${parent.firstName}.`);
  if (atSchool(state, p) && anyRunning(state, 'schoolhouse')) out.push('We drew the sky at School.');
  return out;
}

function aboutHere(state, p) {
  const out = [], { word } = comforts(state);
  if (state.raids.coming) out.push('They say raiders are coming.');
  if (p.joined > 1 && state.clock.day - p.joined < 4) out.push('I have not slept this well in years.');
  if (word === 'Unhappy') out.push('Some of my friends talk about leaving.');
  if (word === 'Happy') out.push('It is good to live here.');
  return out.length ? out : ['It is a quiet day. I like those.'];
}
