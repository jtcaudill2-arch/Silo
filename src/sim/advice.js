/**
 * advice.js: what the orange card says, and which new thing is next.
 *
 * The card names one need, says why, and points at a place. It never spends,
 * sends, lights or answers anything: that is the player's part.
 */
import { BAL } from '../config/balance.js';
import { LESSONS, getLesson } from '../data/lessons.js';
import { LEGENDS, getLegend, legendName, aimOf, isMet, isReady } from '../data/legends.js';
import { SUPPLIES, TALENTS, getRoom } from '../data/rooms.js';
import { asleepOn } from '../data/levels.js';
import { RESEARCH } from '../data/research.js';
import { reckon, daysLeft, inUse, shareOf, powerFor } from './reckon.js';
import { fixesFor, supplyRoom, inTheWay, shutDoor, darkRooms, gapsIn, betterRoom, roomsOf } from './fixes.js';
import { offers } from './research.js';
import { hurtPeople, freePeople, legendHere } from './people.js';
import { squadsHome, strengthOf, doorStrength } from './fights.js';
import { mendCost, levelCost, nextLevel, depthAllowed, digNeeds, light, rankCost } from './build.js';
import { behind, behindWords } from './behind.js';
import { spotsFor } from './spots.js';
import { readyCouples, childOf } from './lives.js';

const say = (v, state) => (typeof v === 'function' ? v(state) : v || '');
const card = (id, tone, need, why, targets, watch = null, more = {}) => ({ id, tone, need, why, targets, watch, ...more });

const memo = new WeakMap();
/**
 * Somebody wants to know what to do. {id, tone, need, why, targets, watch} or
 * null, with {title, text} as well while it is something new. If there is no
 * power for the room it would point at, it says so and points at the power.
 */
export function advice(state) {
  const had = memo.get(state);
  if (had && had.rev === state.rev) return had.out;
  let out = wanted(state);
  const block = out?.targets.length ? inTheWay(state, out.targets[0]) : null;
  if (block?.targets.length) out = { ...out, ...block };
  if (state.rev != null) memo.set(state, { rev: state.rev, out });
  return out;
}

/** What would put food, water or power right: Best spots if people are in the wrong places, and otherwise a room. */
function supplyFix(state, key) {
  const r = reckon(state), now = key === 'power' ? r.spare : r[key].net, after = spotsFor(state).after?.[key];
  if (state.shown.spots && after != null && after > now + 0.5) {
    return { why: after >= 0 ? 'People are in the wrong jobs. Best spots would put it right.' : `Best spots would help. ${SUPPLIES[key].name} ${sign(now)} to ${sign(after)}${key === 'power' ? '' : ' a day'}.`, targets: [{ button: 'spots' }] };
  }
  return fixesFor(state, supplyRoom(key));
}
const sign = (n) => { n = Math.round(n); return n < 0 ? `−${-n}` : `+${n}`; };

function wanted(state) {
  const r = reckon(state), { shown, lessons } = state;
  const lesson = lessons.now && !lessons.done[lessons.now] ? getLesson(lessons.now) : null;
  const taught = () => card(`lesson-${lesson.id}`, 'new', say(lesson.need, state), say(lesson.why, state), lesson.targets(state), lesson.watch, { title: lesson.title, text: lesson.text });
  if (lesson?.first) return taught();

  // A Farm with no power grows nothing, so this comes before food and water.
  if (r.spare < 0) {
    const f = supplyFix(state, 'power'), out = [...r.dark].filter((id) => inUse(state, state.silo.rooms[id])).length;
    return card('power-out', 'bad', 'The power is short.', `${out ? `${out === 1 ? 'A room has' : `${out} rooms have`} gone dark. ` : ''}${f.why}`, f.targets, 'power');
  }
  for (const key of ['water', 'food']) {
    if (!shown[key]) continue;
    const days = daysLeft(state, key);
    if (days > BAL.stores.lowDays) continue;
    const f = supplyFix(state, key);
    return card(`${key}-out`, 'bad', state.stores[key] < 1 ? `There is no ${key}.` : `${SUPPLIES[key].name} runs out ${days < 1 ? 'today' : days < 2 ? 'tomorrow' : `in ${Math.floor(days)} days`}.`, f.why, f.targets, key);
  }
  const raid = guards(state);
  if (raid) return raid;
  if (state.door) return card('legend', 'gold', `${legendName(getLegend(state.door.id))}, is at your door.`, 'Everybody has heard of them.', [{ button: 'door' }]);
  for (const key of ['water', 'food']) {
    if (!shown[key] || r[key].net >= 0) continue;
    const f = supplyFix(state, key);
    return card(`${key}-falling`, 'want', `${SUPPLIES[key].name} is falling.`, f.why, f.targets, key);
  }
  if (lessons.done.dig && r.scrap.net < 1 && state.stores.scrap < BAL.stores.lowScrap) {
    const f = supplyFix(state, 'scrap');
    if (!f.stuck) return card('scrap-out', 'bad', 'Nobody is making scrap.', `It opens every door, and you have ${Math.floor(state.stores.scrap)}. ${f.why}`, f.targets, 'scrap');
  }
  const wreck = Object.values(state.silo.rooms).find((x) => x.wrecked);
  if (wreck) return card('wreck', 'want', 'A room is wrecked.', `The ${getRoom(wreck.type).name} on level ${wreck.floor}. It takes ${mendCost(wreck)} scrap to put right.`, [{ room: wreck.id }]);
  if (lesson) return taught();

  if (shown.medicine && hurtPeople(state).length && state.stores.medicine < 1 && r.medicine.net < 0 && !legendHere(state, 'surgeon')) {
    const f = fixesFor(state, 'clinic'), n = hurtPeople(state).length;
    // They mend without it, only slowly, so a door is not worth it while there are places nobody takes.
    if (gapsIn(state) <= BAL.spots.gapsForDoor || f.targets.some((t) => !t.door)) return card('medicine', 'want', 'There is no medicine.', `${n === 1 ? 'One person is' : `${n} people are`} hurt, and will mend slowly without it. ${f.why}`, f.targets, 'medicine');
  }
  if (shown.research && !state.research.now && r.study > 0 && offers(state).some((o) => o.id && !o.why)) return card('study', 'want', 'Pick something to research.', 'The Laboratory has people in it, and nothing to work on.', [{ button: 'research' }]);
  if (!lessons.done.dig) return null;
  return sleepers(state) || idle(state) || crowded(state) || strangers(state, BAL.lodgers.saidFor) || families(state) || spend(state) || strangers(state) || aim(state);
}

/** Raiders are on the way, and the door could be better guarded. */
function guards(state) {
  const raid = state.raids.coming;
  if (!raid || (state.lessons.now === 'raid' && !state.lessons.done.raid && !squadsHome(state).length)) return null; // the lesson says it
  const when = raid.day <= state.clock.day ? 'this evening' : 'tomorrow evening';
  if (!squadsHome(state).length) {
    const f = fixesFor(state, 'barracks');
    return card('raid', 'bad', `Raiders ${when}.`, `Nobody guards the door. ${f.why}`, f.targets);
  }
  const ours = Math.round(doorStrength(state).strength), { moves } = spotsFor(state);
  if (ours >= raid.strength || !moves.some((m) => m.to != null && state.silo.rooms[m.to].type === 'barracks')) return null;
  return card('raid-thin', 'bad', `Raiders ${when}.`, `They are ${raid.strength} strong and you are ${ours}. Best spots would send more people to guard the door.`, [{ button: 'spots' }]);
}

/** Somebody is still asleep behind a door that is open, and there is a bed for them. Nothing brings people sooner. */
function sleepers(state) {
  const beds = reckon(state).freeBeds, f = beds > 0 && state.silo.floors.find((x) => x.open && x.asleep && !x.lodgers);
  return f ? card('asleep', 'want', `${f.asleep === 1 ? 'Somebody is' : `${f.asleep} people are`} asleep on level ${f.n}.`, `Wake them up. You have ${beds} free ${beds === 1 ? 'bed' : 'beds'}.`, [{ floor: f.n }], 'freeBeds') : null;
}

/** A level that is paid for, and of no use until whoever lives there has gone. Only when the squads would win. `days`: only one opened in the last few. */
function strangers(state, days = Infinity) {
  if (!state.lessons.done.lodgers || state.raids.coming || !squadsHome(state).length) return null;
  const ours = strengthOf(state, squadsHome(state)).strength; // whoever only ever guards the door does not come down with them
  const f = state.silo.floors.find((x) => x.lodgers && x.lodgers.strength <= ours && state.clock.day - (x.opened || 0) < days);
  return f ? card('strangers', 'want', `Level ${f.n} is taken.`, 'Its rooms are no use to you until whoever lives there has gone. Your squads are strong enough.', [{ floor: f.n }]) : null;
}

/** People with nothing to do, and somewhere for them to do it. */
function idle(state) {
  const n = freePeople(state).length;
  if (!n) return null;
  const need = `${n === 1 ? '1 person has' : `${n} people have`} nothing to do.`, show = (why, targets) => card('idle', 'want', need, why, targets);
  const dark = darkRooms(state).filter((x) => getRoom(x.type).crew).sort((a, b) => wantedMore(state, a) - wantedMore(state, b) || powerFor(a) - powerFor(b)), can = dark.filter((x) => light(state, x.id).ok);
  if (can.length) return show(`There is a dark ${getRoom(can[0].type).name} on level ${can[0].floor}. Light it and they will go in.`, can.slice(0, 3).map((x) => ({ room: x.id })));
  if (dark.length) return show('', [{ room: dark[0].id }]); // no power for it: inTheWay says so
  if (state.silo.digging) return show(`Level ${state.silo.digging.floor} opens soon, and has ${behind(state, state.silo.digging.floor).jobs} jobs.`, [{ door: state.silo.digging.floor }]);
  const down = nextLevel(state), shut = shutDoor(state);
  if (shut) return show(shut.why, shut.targets);
  return down ? show(`Level ${down} has ${behind(state, down).jobs} jobs. It costs ${levelCost(down, state)} scrap.`, [{ door: down }]) : null;
}

/** Which dark room first: what is running short, then scrap for the next door, and more power only when there is little to spare. */
function wantedMore(state, room) {
  const r = reckon(state), key = getRoom(room.type).makes, { spare, plenty } = BAL.spots;
  if (key === 'food' || key === 'water') return r[key].net < spare ? 0 : 2;
  if (key === 'power') return r.spare < spare ? 0 : r.spare > plenty / 2 ? 3 : 2;
  return key === 'scrap' ? 1 : 2;
}

/** Nobody new can come. */
function crowded(state) {
  if (!state.shown.people || reckon(state).freeBeds > 0) return null;
  const f = fixesFor(state, 'residences'), waits = LEGENDS.some((l) => !l.own && !isMet(state, l) && isReady(state, l));
  return card('beds', 'want', 'The beds are full.', `${waits ? 'Somebody everybody has heard of is waiting for one.' : 'Nobody new can come until one is free.'} ${f.why}`, f.targets, 'freeBeds');
}

/** The first couple who could be away from work for a day without anybody going short. */
export function easyCouple(state) {
  const r = reckon(state), left = { food: r.food.net, water: r.water.net, power: r.spare };
  return readyCouples(state).find((two) => {
    const n = { ...left };
    for (const p of two) {
      const room = state.silo.rooms[p.room], key = room && getRoom(room.type).makes;
      if (room?.type === 'barracks' && state.raids.coming) return false;
      if (key in n) n[key] -= shareOf(state, room, p);
    }
    return Object.keys(n).every((k) => n[k] >= Math.min(0, left[k]));
  }) || null;
}
function families(state) {
  const beds = reckon(state).freeBeds, two = state.lessons.done.family && beds > 1 && !state.families.length && easyCouple(state);
  const home = two && roomsOf(state, 'residences').find((x) => x.lit);
  return home ? card('family', 'want', `${two[0].firstName} and ${two[1].firstName} could start a family.`, `Their child would be ${TALENTS[childOf(state, ...two).talent].good.toLowerCase()}. You have ${beds} free beds.`, [{ room: home.id }]) : null;
}

/**
 * Scrap to spare: a door, while there are people for what is behind it or people
 * asleep behind it, or else a better room for those who are here. When the next
 * door waits for research, it says so.
 */
function spend(state) {
  const r = reckon(state), down = nextLevel(state), cost = down ? levelCost(down, state) : 0;
  if (down && down <= depthAllowed(state) && cost > r.cap) {
    const f = fixesFor(state, 'storage_depot');
    return card('stores', 'want', 'Your stores are too small.', `Level ${down} costs ${cost} scrap and you can only hold ${r.cap}. ${f.why}`, f.targets, 'room');
  }
  const shut = down && digNeeds(state);
  if (shut && state.shown.research && !state.research.now && state.stores.scrap >= cost) { // until then the lesson says it, next morning
    const why = `${RESEARCH[shut].name} comes first.`, study = r.study > 0, f = study ? null : fixesFor(state, 'laboratory');
    if (study || f.targets.length) return card('shut', 'want', `Level ${down} needs research.`, study ? `${why} Your Laboratory is ready to start.` : `${why} ${f.why}`, study ? [{ button: 'research' }] : f.targets);
  }
  const busy = gapsIn(state) <= BAL.spots.gapsForDoor || (down && r.freeBeds > 0 && asleepOn(down, state.meta.seed) > 0);
  if (down && busy && !state.silo.digging && down <= depthAllowed(state) && state.stores.scrap >= cost) return card('door', 'want', `You can open level ${down}.`, `${cost} scrap. Behind it: ${behindWords(state, down)}.`, [{ door: down }]);
  const better = state.lessons.done.rank && !busy && betterRoom(state);
  if (better && state.stores.scrap >= rankCost(better)) return card('better', 'want', 'You have scrap to spare.', `The ${getRoom(better.type).name} on level ${better.floor} could be made better for ${rankCost(better)}. Nobody extra is needed.`, [{ room: better.id }]);
  return null;
}

/** Nothing needs doing: who might come next, and how near that is. */
function aim(state) {
  const l = getLegend(state.goal.now);
  if (l && !isMet(state, l) && !isReady(state, l)) {
    const down = nextLevel(state), digs = l.id === 'locksmith' && down && down <= depthAllowed(state) && !state.silo.digging; // the way there is a door, and this is what it costs
    if (digs) return card(`aim-${l.id}`, 'goal', `Next: ${lower(l.goal)}.`, `Level ${down} costs ${levelCost(down, state)} scrap. Behind it: ${behindWords(state, down)}.`, [{ door: down }]);
    return card(`aim-${l.id}`, 'goal', `Next: ${lower(l.goal)}.`, `${l.want > 1 ? `${Math.floor(l.have(state))} of ${l.want}. ` : ''}${l.own ? 'Nobody has done that yet.' : 'Then somebody comes that everybody has heard of.'}`, state.shown.people ? [{ button: 'people', tab: 'legends' }] : []);
  }
  if (aimOf(state) || state.meta.endings.length || !state.shown.world) return null;
  return card('ending', 'goal', 'Finish the story your way.', 'There are three ways, all listed under Other silos.', [{ button: 'world', tab: 'silos' }]);
}
const lower = (text) => `${text.charAt(0).toLowerCase()}${text.slice(1)}`;
/** Keep the card on one of them until that one has come. */
export function aimStep(state) {
  const now = aimOf(state)?.id ?? null;
  return now === state.goal.now ? null : { actions: [{ type: 'GOAL', now }] };
}

// ----------------------------------------------------------------- lessons ---

/** The first two jobs in a new silo are done, so the clock can start. A door being opened needs it to. */
export const started = (state) => !!state.lessons.done.food && (!!state.lessons.done.spots || !!state.silo.digging);

/**
 * Which new thing should start now, if any. Each is said once. One that has not
 * been taken up after a few days is let go: the card still points at whatever
 * the silo needs.
 */
export function nextLesson(state) {
  const { done, now, since, last } = state.lessons, { day } = state.clock;
  const open = (l) => !done[l.id] && l.id !== now && day >= l.day && (!l.ready || l.ready(state)) && !l.done(state);
  const urgent = LESSONS.find((l) => (typeof l.urgent === 'function' ? last !== day && l.urgent(state) : l.urgent) && open(l));
  if (urgent) return urgent;
  if (now && !done[now] && day - since < BAL.lessons.wait) return null;
  if (day > 1 && last && day - last < (day > BAL.lessons.everyDayTo ? BAL.lessons.gap : 1)) return null;
  if (state.raids.coming || state.door) return null; // enough to think about
  if (day > 1) { const r = reckon(state); if (r.spare < 0 || ['food', 'water'].some((k) => state.shown[k] && r[k].net < 0)) return null; } // one worry at a time
  return LESSONS.find(open) || null;
}

/**
 * Tick off what has been used, whoever thought of it first. One that puts a new
 * number or button on the screen waits for the next day, where the news says what it is.
 */
export function learned(state, dawn = false) {
  const { done, now } = state.lessons, { day } = state.clock;
  return LESSONS.filter((l) => !done[l.id] && (dawn || day === 1 || now === l.id || !(l.shows || []).some((k) => !state.shown[k])) && (now === l.id || day >= l.day || (l.early && day > 1)) && (!l.ready || now === l.id || l.ready(state)) && l.done(state))
    .map((l) => ({ type: 'LESSON_DONE', id: l.id, shows: l.shows }));
}

/** Once a day: at most one new thing. */
export function lessonStep(state) {
  const { now, since } = state.lessons, { day } = state.clock;
  const actions = learned(state, true), done = { ...state.lessons.done };
  // Found out without being told: say what the new number or button is.
  const news = actions.filter((a) => a.id !== now && (a.shows || []).some((k) => !state.shown[k])).map((a) => getLesson(a.id)).filter((l) => l.met)
    .map((l) => ({ kind: 'new', tone: 'new', text: l.met }));
  for (const a of actions) { done[a.id] = day; a.told = news.length > 0; }
  if (now && !done[now] && day - since >= BAL.lessons.wait) { actions.push({ type: 'LESSON_DONE', id: now, shows: getLesson(now)?.shows }); done[now] = day; } // let go
  const next = nextLesson({ ...state, rev: undefined, lessons: { ...state.lessons, done, now: done[now] ? null : now, last: news.length ? day : state.lessons.last } }); // one new thing is enough for a day
  if (!next) return { actions, news };
  if (now && !done[now] && next.urgent === true) actions.push({ type: 'LESSON_DONE', id: now }); // raiders are more urgent; anything else puts it off, and it is said again
  return { news, actions: [...actions, { type: 'LESSON', id: next.id, shows: next.shows }] };
}


