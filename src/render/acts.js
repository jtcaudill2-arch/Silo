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
import { shiftFraction } from './lit.js';
import { citizenRole } from './roles.js';
import { follow } from './crowd.js';
import { own, MORNING, EVENING, NIGHT } from './dayplan.js';

const { crowd: C, growing: G } = BAL.render;

/** What the marks in the Music hall ask for, done to music. */
const BAND = { tend: 'strum', hammer: 'drum', talk: 'sing' };
/** Making a level better, or cutting the next one, on open floor. */
const BUILDS = ['hammer', 'work', 'hammer', 'tend', 'carry', 'read'];
const BY_HAND = { box: 'haul', crate: 'carry', bag: 'lug', tray: 'eat' };

/** Whose turn it is to speak, of the people standing together. */
function speaks(crowd, w, mates) {
  const all = (w.stop?.place || w.place).group.map((p) => crowd.held.get(p)).filter((q) => q === w || mates.includes(q));
  return all[Math.floor(crowd.now / C.turn + own(all[0].id, 62)) % all.length] === w;
}

/** {pose, phase, ball}: how to draw them just now. */
export function poseOf(state, crowd, w) {
  const p = w.c, { shift } = state.clock, still = w.still || w.wait > 0, held = !!w.held && !still, stride = (w.along / C.stride) % 1;
  if (w.dead) return { pose: 'idle' };
  if (w.rise > 0) return { pose: 'stretch' };
  if (!still) {
    if (w.climbs) return { pose: 'climb', phase: stride };
    const phase = held || w.slow ? undefined : stride;
    if (p.hurt > 0) return { pose: 'injured', phase };
    if (w.baby) return { pose: 'cradle', phase };
    if (BY_HAND[w.load]) return { pose: BY_HAND[w.load], phase };
    if (phase == null) return { pose: 'idle' };
    return { pose: w.hail > crowd.now ? 'hail' : 'walk', phase };
  }
  const place = w.stop?.place || w.place, a = place?.a || 'idle', why = w.goal?.why, type = roomOn(state, w.n)?.type, mates = crowd.with(w), child = isChild(p), beat = Math.floor(crowd.now / 5 + own(p.id, 63) * 9);
  if (a === 'sleep') return { pose: 'sleep' };
  if (p.hurt > 0) return { pose: 'injured' };
  if (w.baby) return { pose: 'cradle' };
  if (w.load === 'box') return { pose: 'haul' };
  if (p.age < G.stands) return { pose: 'idle' };
  if (w.stop) return { pose: mates.length ? (speaks(crowd, w, mates) ? 'talk' : 'listen') : 'idle' };
  if (why === 'crew') return { pose: w.goal.at !== 'room' && !place?.extra ? a : BUILDS[(w.goal.i + beat) % BUILDS.length] };
  if (why === 'work') {
    if (w.load === 'crate') return { pose: 'carry' };
    if (type === 'music_hall') return { pose: BAND[a] || a, beat: true };
    if (a === 'talk') return { pose: beat % 3 ? 'talk' : 'read' };
    return { pose: w.off && a === 'idle' ? 'read' : a };
  }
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
  return citizenRole(w.c, why === 'work' ? roomOn(state, w.goal.n)?.type : why === 'errand' || why === 'patrol' ? state.silo.rooms[w.c.room]?.type : why === 'crew' ? 'site' : why === 'tend' ? 'park' : null);
}

// ---------------------------------------------------------------- in words ---

/** "at the Market", "in the Park", "at home". */
function at(type, n) {
  if (!type) return `on level ${n}`;
  if (type === 'residences') return 'at home';
  if (type === 'schoolhouse') return 'at School';
  const name = getRoom(type).name.replace(/^The /, '');
  return `${type === 'park' ? 'in' : 'at'} the ${name}`;
}
const upper = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** What they are doing this moment, in a few plain words, and the same as the picture shows. */
export function doingNow(state, person, cam) {
  if (person.out) return 'Outside';
  const crowd = follow(state, cam), w = crowd.who.get(person.id);
  if (!w || !w.goal) return person.hurt ? 'In bed' : 'At home';
  const { why, n } = w.goal, room = roomOn(state, n), type = room?.type, there = room?.name ? `at ${room.name}` : at(type, n), name = (id) => (state.people[id] || crowd.who.get(id)?.c)?.firstName;
  if (w.waits) return 'Waiting at the Gate';
  if (w.stop) { const who = name(w.stop.who); return who ? `Stopping for a word with ${who}` : 'Stopping for a word'; }
  if (w.n !== n || w.steps != null) { // on the way
    if (why === 'home' || why === 'bed') return w.load === 'bag' && crowd.fast === false && !w.served ? 'On the way home' : 'Going home';
    if (why === 'move') return 'Moving home';
    if (why === 'fetch') return 'Going back for their things';
    if (why === 'friend') return name(w.goal.who) ? `Going to see ${name(w.goal.who)}` : 'Going to see a friend';
    if (why === 'crew') return w.goal.at === 'stair' || w.goal.at === 'cut' ? 'Going to cut the next levels' : `Going to build on level ${n}`;
    if (why === 'out') return 'On the way out';
    if (why === 'errand') return `Taking a crate to ${there.replace(/^(at|in|on) /, '')}`;
    if (why === 'patrol') return 'On patrol';
    return `Walking to ${there.replace(/^(at|in|on) /, '')}`;
  }
  const { pose } = poseOf(state, crowd, w), mate = crowd.with(w)[0], friend = mate && name(mate.id), home = type === 'residences';
  if (why === 'cot') return 'In their cot';
  if (pose === 'sleep') return why === 'clinic' ? 'In bed at the Clinic' : person.hurt ? 'Hurt, and in bed' : 'Asleep';
  if (person.hurt) return 'Hurt, and resting';
  if (why === 'crew') return w.goal.at === 'stair' || w.goal.at === 'cut' ? 'Cutting the next levels' : `Building on level ${n}`;
  if (why === 'work') return type === 'barracks' ? 'On duty at the Barracks' : type === 'music_hall' ? 'Playing at the Music hall' : `Working ${there}`;
  if (why === 'tend') return 'Looking after the Park';
  if (why === 'patrol') return 'On patrol';
  if (why === 'errand') return `Bringing a crate to ${there.replace(/^(at|in|on) /, '')}`;
  if (why === 'move' || why === 'fetch') return 'Moving home';
  if (w.baby) return 'Holding the baby';
  if (w.place?.a === 'queue') return type === 'market' ? 'Waiting to buy something' : 'Waiting for a meal';
  if (pose === 'dance') return friend ? `Dancing with ${friend}` : 'Dancing';
  if (pose === 'eat' || pose === 'dine') return friend ? `Eating with ${friend}` : home ? 'Eating at home' : `Eating ${there}`;
  if (why === 'school') return 'At School';
  if (isChild(person) && person.age < G.teen && ['play', 'cheer', 'listen', 'talk'].includes(pose)) return friend ? `Playing with ${friend}` : 'Playing';
  if (friend) return `${pose === 'sit' || pose === 'chat' ? 'Sitting' : 'Talking'} with ${friend}`;
  if (why === 'gate') return 'Waiting for a bed';
  if (type === 'market') return 'Shopping';
  if (type === 'music_hall') return 'Listening to the band';
  if (pose === 'sit') return home ? 'Sitting at home' : `Sitting ${there}`;
  if (why === 'friend' && name(w.goal.who)) return `Visiting ${name(w.goal.who)}`;
  return upper(there);
}
