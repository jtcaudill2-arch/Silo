/**
 * acts.js: what somebody is doing, as a pose to draw and as words to read.
 *
 * Both come from the same place, so a page never says one thing about somebody
 * while the picture shows another.
 */
import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { isChild } from '../sim/people.js';
import { roomOn } from '../sim/reckon.js';
import { raidToday } from '../sim/raids.js';
import { floorOf, topOf } from './decks.js';
import { FEET } from './spots.js';
import { shiftFraction } from './lit.js';
import { citizenRole } from './roles.js';
import { follow } from './crowd.js';
import { own, MORNING, EVENING, NIGHT } from './dayplan.js';

const { crowd: C, growing: G } = BAL.render;

/** What the marks in the Music hall ask for, done to music. */
const BAND = { tend: 'strum', hammer: 'drum', talk: 'sing' };
/** Making a place better, or digging the next one, on open floor. */
const BUILDS = ['hammer', 'work', 'hammer', 'tend', 'carry', 'read'];
/** On the slide: up the ladder, a moment at the top, down it, and back through the water. */
const RIDE = { up: 'climb', top: 'sit', down: 'sit', in: 'cheer', back: 'swim' };
/** Ground covered by two steps of somebody who runs. */
const RUN = 27;
export const BY_HAND = { box: 'haul', crate: 'carry', goods: 'carry', bag: 'lug', sack: 'loot', tray: 'eat' };

/** Whose turn it is to speak, of the people standing together. */
function speaks(crowd, w, mates) {
  const all = (w.stop?.place || w.place).group.map((p) => crowd.held.get(p)).filter((q) => q === w || mates.includes(q));
  return all[Math.floor(crowd.now / C.turn + own(all[0].id, 62)) % all.length] === w;
}

/** {pose, phase, ball}: how to draw them just now. */
export function poseOf(state, crowd, w) {
  const p = w.c, { shift } = state.clock, still = w.still || w.wait > 0, held = !!w.held && !still, stride = (w.along / C.stride) % 1;
  if (w.dead) return { pose: 'idle' };
  if (w.lined && w.goal?.why === 'out') return { pose: 'guard' }; // in the line before the door, until it is their turn
  if (crowd.greets > crowd.now && w.n === 1 && w.still && !w.newcomer && !['sleep', 'cradle'].includes(w.place?.a)) return { pose: w.id % 3 ? 'wave' : 'cheer' }; // somebody is coming in
  if (!still) {
    if (w.climbs) return { pose: 'climb', phase: stride };
    const phase = held || w.slow ? undefined : stride;
    if (w.goal?.why === 'flee' && !w.baby) return { pose: 'flee', phase: (w.along / RUN) % 1 };
    if (p.hurt > 0) return { pose: 'injured', phase };
    if (w.baby) return { pose: 'cradle', phase };
    if (BY_HAND[w.load]) return { pose: BY_HAND[w.load], phase };
    if (phase == null) return { pose: 'idle' };
    return { pose: w.hail > crowd.now ? 'hail' : 'walk', phase };
  }
  const place = w.stop?.place || w.place, a = place?.a || 'idle', why = w.goal?.why, type = roomOn(state, floorOf(w.n))?.type, mates = crowd.with(w), child = isChild(p), beat = Math.floor(crowd.now / 5 + own(p.id, 63) * 9);
  if (a === 'sleep' || (!place && w.steps == null && topOf(w.n) + FEET - w.y > BAL.render.crowd.steps)) return { pose: 'sleep' }; // whoever has just lost the bunk they are up in lies there until they climb down
  if (p.hurt > 0) return { pose: 'injured' };
  if (w.baby) return { pose: 'cradle' };
  if (w.load === 'box') return { pose: 'haul' };
  if (p.age < G.stands) return { pose: 'idle' };
  if (a === 'swim' || a === 'slide') { const pose = a === 'swim' ? 'swim' : RIDE[w.ride?.on] || 'swim'; return { pose, phase: pose === 'climb' ? stride : undefined }; }
  if (a === 'splash') return { pose: beat % 3 ? 'splash' : 'cheer' };
  if (w.stop) return { pose: mates.length ? (speaks(crowd, w, mates) ? 'talk' : 'listen') : 'idle' };
  if (why === 'crew') return { pose: w.goal.at !== 'room' && !place?.extra ? a : BUILDS[(w.goal.i + beat) % BUILDS.length] };
  if (why === 'work') {
    if (w.load === 'crate') return { pose: 'carry' };
    if (type === 'music_hall') return { pose: BAND[a] || a, beat: true };
    if (a === 'talk') return { pose: beat % 3 ? 'talk' : 'read' };
    return { pose: w.off && a === 'idle' ? 'read' : a };
  }
  if (why === 'hold') return { pose: 'ask' };
  if (why === 'flee') return { pose: beat % 2 ? 'listen' : 'idle' };
  if (why === 'guard') return { pose: raidToday(state) || beat % 3 ? 'guard' : 'idle' };
  if (why === 'patrol') return { pose: beat % 3 ? 'idle' : mates.length ? 'talk' : 'read' };
  if (place?.deep && a === 'talk') return { pose: beat % 3 === 0 ? 'splash' : mates.length ? (speaks(crowd, w, mates) ? 'talk' : 'listen') : 'swim' };
  if (why === 'tend') return { pose: a };
  if (w.load === 'crate') return { pose: 'carry' };
  if (a === 'queue') return { pose: place.turn ? 'idle' : 'talk' };
  const late = !child && ((shift === NIGHT && why !== 'work') || (shift === MORNING && shiftFraction(state) < 0.15)) && beat % 4 === 0;
  if (a === 'dance') return mates.length ? { pose: 'dance', phase: (crowd.now * 0.67) % 1 } : { pose: 'sway' };
  if (a === 'sit') {
    if (why === 'school') return { pose: beat % 4 ? 'type' : 'ask' };
    const meal = w.load === 'tray' || (type === 'residences' && ((shift === MORNING && shiftFraction(state) < 0.45) || shift === EVENING) && crowd.now < w.since + 14);
    if (meal && (!mates.length || !speaks(crowd, w, mates))) return { pose: 'dine' };
    return { pose: mates.length && speaks(crowd, w, mates) ? 'chat' : late ? 'yawn' : 'sit' };
  }
  if (w.load === 'tray') return { pose: 'eat' };
  if (child && p.age < G.teen) {
    if (mates.length) return { pose: speaks(crowd, w, mates) ? (beat % 2 ? 'cheer' : 'talk') : 'listen' };
    return own(p.id + w.turns, 64) < 0.5 ? { pose: 'play', ball: true } : { pose: beat % 3 ? 'idle' : 'cheer' };
  }
  if (a === 'talk') return { pose: mates.length ? (speaks(crowd, w, mates) ? 'talk' : 'listen') : late ? 'yawn' : type === 'music_hall' ? 'sway' : 'idle' };
  if (late) return { pose: 'yawn' };
  if (type === 'music_hall') return { pose: 'sway' };
  if (type === 'market' && a === 'carry') return { pose: w.load === 'bag' ? 'lug' : 'tend' };
  return { pose: place?.chore || a === 'read' ? a : 'idle' };
}

/** What they have on: their work clothes from when they set off for it until they leave. */
export function clothesOf(state, w) {
  const why = w.goal?.why;
  if (w.wet || (w.still && w.place?.wet)) return 'swimmer';
  if (why === 'flee' || why === 'hold') return citizenRole(w.c, w.goal.was ? state.silo.rooms[w.c.room]?.type : null);
  if (why === 'guard' || w.back || w.c.out) { const type = state.silo.rooms[w.c.room]?.type; return w.back && type === 'barracks' ? 'militia' : citizenRole(w.c, type); } // until they have put their things away, the hurt too
  return citizenRole(w.c, why === 'work' ? roomOn(state, w.goal.floor)?.type : why === 'errand' || why === 'patrol' ? state.silo.rooms[w.c.room]?.type : why === 'crew' ? 'site' : why === 'tend' ? 'park' : null);
}

// ---------------------------------------------------------------- in words ---

const INSIDE = new Set(['park', 'orchard', 'laboratory', 'armory']);
/** "at the Market", "in the Park", "at home". */
function at(type, n) {
  if (!type) return `on floor ${n}`;
  if (type === 'residences') return 'at home';
  if (type === 'schoolhouse') return 'at School';
  const name = getRoom(type).name.replace(/^The /, '');
  return `${INSIDE.has(type) ? 'in' : 'at'} the ${name}`;
}
const upper = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** What they are doing this moment, in a few plain words, and the same as the picture shows. */
export function doingNow(state, person, cam) {
  if (person.out) return 'Outside';
  const crowd = follow(state, cam), w = crowd.who.get(person.id);
  if (!w || !w.goal) return person.hurt ? 'In bed' : 'At home';
  const { why, floor } = w.goal, room = roomOn(state, floor), type = room?.type, there = room?.name ? `at ${room.name}` : at(type, floor), name = (id) => (state.people[id] || crowd.who.get(id)?.c)?.firstName;
  if (w.waits) return 'Waiting at the Gate';
  if (why === 'flee') return 'Getting out of the way';
  if (why === 'hold') return 'Holding the stair';
  if (w.stop) { const who = name(w.stop.who); return who ? `Stopping for a word with ${who}` : 'Stopping for a word'; }
  if (w.n !== w.goal.n || w.steps != null) { // on the way
    if (why === 'home' || why === 'bed') return w.load === 'bag' && crowd.fast === false && !w.served ? 'On the way home' : 'Going home';
    if (why === 'move') return 'Moving home';
    if (why === 'fetch') return 'Going back for their things';
    if (why === 'friend') return name(w.goal.who) ? `Going to see ${name(w.goal.who)}` : 'Going to see a friend';
    if (why === 'crew') return w.goal.at === 'stair' || w.goal.at === 'cut' ? 'Going to dig the next floor' : `Going to build on floor ${floor}`;
    if (why === 'out') return 'On the way out';
    if (why === 'errand') return `Taking a crate to ${there.replace(/^(at|in|on) /, '')}`;
    if (why === 'patrol') return 'On patrol';
    if (why === 'guard') return 'Going to guard the Gate';
    return `Walking to ${there.replace(/^(at|in|on) /, '')}`;
  }
  const { pose } = poseOf(state, crowd, w), mate = crowd.with(w)[0], friend = mate && name(mate.id), home = type === 'residences';
  if (why === 'cot') return 'In their cot';
  if (pose === 'sleep') return why === 'clinic' ? 'In bed at the Clinic' : person.hurt ? 'Hurt, and in bed' : 'Asleep';
  if (person.hurt) return 'Hurt, and resting';
  if (why === 'crew') return w.goal.at === 'stair' || w.goal.at === 'cut' ? 'Digging the next floor' : `Building on floor ${floor}`;
  if (why === 'guard') return 'Guarding the Gate';
  if (why === 'work') return type === 'barracks' ? 'On duty at the Barracks' : type === 'sheriff' ? 'Working for the Sheriff' : type === 'music_hall' ? 'Playing at the Music hall' : `Working ${there}`;
  if (why === 'tend') return 'Looking after the Park';
  if (why === 'bench' && w.place?.a === 'sit') return friend && pose === 'chat' ? `On a bench in the Park, with ${friend}` : 'On a bench in the Park';
  if (why === 'patrol') return 'On patrol';
  if (why === 'errand') return `Bringing a crate to ${there.replace(/^(at|in|on) /, '')}`;
  if (why === 'move' || why === 'fetch') return 'Moving home';
  if (w.baby) return 'Holding the baby';
  if (w.place?.a === 'queue') return type === 'market' ? 'Waiting to buy something' : 'Waiting for a meal';
  if (pose === 'dance') return friend ? `Dancing with ${friend}` : 'Dancing';
  if (pose === 'eat' || pose === 'dine') return friend ? `Eating with ${friend}` : home ? 'Eating at home' : `Eating ${there}`;
  if (why === 'school') return 'At School';
  if (pose === 'swim' || pose === 'splash' || (w.place?.a === 'slide' && w.still)) return pose === 'swim' ? 'Swimming' : w.place.a === 'slide' ? 'On the slide' : friend ? `Splashing ${friend}` : 'Splashing about';
  if (isChild(person) && person.age < G.teen && ['play', 'cheer', 'listen', 'talk'].includes(pose)) return friend ? `Playing with ${friend}` : 'Playing';
  if (friend) return `${pose === 'sit' || pose === 'chat' ? 'Sitting' : 'Talking'} with ${friend}`;
  if (why === 'gate') return 'Waiting for a bed';
  if (type === 'market') return 'Shopping';
  if (type === 'music_hall') return 'Listening to the band';
  if (pose === 'sit') return home ? 'Sitting at home' : `Sitting ${there}`;
  if (why === 'friend' && name(w.goal.who)) return `Visiting ${name(w.goal.who)}`;
  return upper(there);
}
