/**
 * advice.js: what the orange card says, and what is new this morning.
 *
 * The card names one need, says why, and points at a room. It never spends,
 * sends, lights or answers anything: that is the player's part.
 */
import { BAL } from '../config/balance.js';
import { LESSONS, getLesson } from '../data/lessons.js';
import { getGoal, nextGoal } from '../data/goals.js';
import { SUPPLIES, getRoom } from '../data/rooms.js';
import { reckon, daysLeft, placesIn, inUse } from './reckon.js';
import { fixesFor, supplyRoom, inTheWay, shutDoor, anybodyFor, RANK } from './fixes.js';
import { offers } from './research.js';
import { hurtPeople } from './people.js';
import { squadsHome, strengthOf } from './fights.js';
import { mendCost, shortBy, levelCost, nextLevel, depthAllowed } from './build.js';

const say = (v, state) => (typeof v === 'function' ? v(state) : v || '');

/**
 * Somebody wants to know what to do. {id, tone, need, why, targets, watch} or null.
 * If something stands in the way of the place it would point at, and the silo
 * already has what would clear it, the card says that and points there instead.
 */
export function advice(state) {
  const card = wanted(state);
  if (!card?.targets.length) return card;
  const block = inTheWay(state, card.targets[0], { urgent: card.tone === 'bad' });
  return block?.targets.length ? { ...card, ...block } : card;
}

function wanted(state) {
  const r = reckon(state), shown = state.shown;
  const lesson = state.lessons.now && !state.lessons.done[state.lessons.now] ? getLesson(state.lessons.now) : null;
  const card = (id, tone, need, why, targets, watch = null) => ({ id, tone, need, why, targets, watch });

  const raid = state.raids.coming;
  if (raid) {
    const when = raid.day <= state.clock.day ? 'this evening' : 'tomorrow evening';
    const home = squadsHome(state), ours = Math.round(strengthOf(state, home).strength);
    if (!home.length) {
      const f = fixesFor(state, 'barracks', { need: RANK.power });
      return card('raid', 'bad', `Raiders ${when}.`, `Nobody guards the door. ${f.why}`, f.targets);
    }
    // It stays on the raid until the squad is full, or a match for them, or nobody is left to ask.
    const gap = ours < raid.strength && anybodyFor(state, 'barracks', RANK.power) && home.find((q) => q.room.staff.length < placesIn(q.room));
    if (gap) return card('raid-thin', 'bad', `Raiders ${when}.`, `They are ${raid.strength} strong and you are ${ours}. The Barracks on level ${gap.room.floor} has room for ${placesIn(gap.room) - gap.room.staff.length} more.`, [{ room: gap.id }]);
  }
  // A Farm with no power grows nothing, so this comes before food and water.
  if (r.spare < 0) {
    const f = fixesFor(state, 'generator_hall', { need: RANK.power }), out = [...r.dark].filter((id) => inUse(state, state.silo.rooms[id])).length;
    return card('power-out', 'bad', 'The power is short.', `${out ? `${out === 1 ? 'A room has' : `${out} rooms have`} gone dark. ` : ''}${f.why}`, f.targets, 'power');
  }
  for (const key of ['water', 'food']) {
    if (!shown[key]) continue;
    const days = daysLeft(state, key);
    if (days > BAL.stores.lowDays) continue;
    const f = fixesFor(state, supplyRoom(key), { need: RANK.out });
    return card(`${key}-out`, 'bad', state.stores[key] < 1 ? `There is no ${key}.` : `${SUPPLIES[key].name} runs out ${days < 1 ? 'today' : days < 2 ? 'tomorrow' : `in ${Math.floor(days)} days`}.`, f.why, f.targets, key);
  }
  // Nothing can be lit, opened or changed without it, so this comes before whatever else is wanted.
  if (shown.scrap && r.scrap.net < 1 && state.stores.scrap < BAL.stores.lowScrap && (state.lessons.done.dig || lesson?.id !== 'crew')) {
    const f = fixesFor(state, 'recycling', { need: RANK.scrap });
    if (!f.stuck) return card('scrap-out', 'bad', 'Nobody is making scrap.', `Lights and doors cost scrap, and you have ${Math.floor(state.stores.scrap)}. ${f.why}`, f.targets, 'scrap');
  }
  const wreck = Object.values(state.silo.rooms).find((x) => x.wrecked);
  if (wreck) return card('wreck', 'want', 'A room is wrecked.', `The ${getRoom(wreck.type).name} on level ${wreck.floor}. It takes ${mendCost(wreck)} scrap to put right.`, [{ room: wreck.id }]);
  if (lesson) return card(`lesson-${lesson.id}`, 'new', say(lesson.need, state), say(lesson.why, state), lesson.targets(state), lesson.watch);

  const thief = Object.values(state.silo.rooms).find((x) => x.thief);
  if (thief && state.lessons.done.thief) return card('thief', 'bad', 'A thief is hiding.', `They are in the dark ${getRoom(thief.type).name} on level ${thief.floor}. Light it and they run.`, [{ room: thief.id }]);
  for (const key of ['water', 'food']) {
    if (!shown[key] || r[key].net >= 0) continue;
    const f = fixesFor(state, supplyRoom(key), { need: RANK.falling });
    return card(`${key}-falling`, 'want', `${SUPPLIES[key].name} is falling.`, f.why, f.targets, key);
  }
  if (shown.medicine && hurtPeople(state).length && state.stores.medicine < 1 && r.medicine.net < 0) {
    const f = fixesFor(state, 'clinic', { need: RANK.some }), n = hurtPeople(state).length;
    return card('medicine', 'want', 'There is no medicine.', `${n === 1 ? 'One person is' : `${n} people are`} hurt and will not get better. ${f.why}`, f.targets, 'medicine');
  }
  if (shown.power && r.spare < 1) {
    const f = fixesFor(state, 'generator_hall', { need: RANK.some });
    if (!f.stuck) return card('power-none', 'want', 'No power to spare.', `Nothing new can be lit. ${f.why}`, f.targets, 'power');
  }
  if (shown.people && r.freeBeds <= 0 && (shown.power || r.spare > 1)) { // not while what stops it is a thing they have not been told of
    const f = fixesFor(state, 'residences');
    return card('beds', 'want', 'The beds are full.', `Nobody new can come until one is free. ${f.why}`, f.targets, 'freeBeds');
  }

  const down = nextLevel(state);
  if (down && down <= depthAllowed(state) && levelCost(down) > r.cap) {
    const f = fixesFor(state, 'storage_depot');
    return card('stores', 'want', 'Your stores are too small.', `Level ${down} costs ${levelCost(down)} scrap and you can only hold ${r.cap}. ${f.why}`, f.targets, 'room');
  }

  if (shown.research && !state.research.now && r.study > 0 && offers(state).some((o) => o.id && !o.why)) return card('study', 'want', 'Pick something to research.', 'The Laboratory has people in it, and nothing to work on.', [{ button: 'research' }]);

  const goal = state.lessons.done.dig ? getGoal(state.goal.now) : null;
  if (!goal) return null;
  const have = Math.floor(goal.have(state)), need = `${goal.need.charAt(0).toLowerCase()}${goal.need.slice(1)}`;
  // It is paid in the morning. Until then there is nothing to go and look at.
  if (state.goal.met || have >= goal.want) return card(`goal-${goal.id}`, 'goal', 'You did it.', `${goal.need}: done.${goal.pay ? ` You get ${goal.pay} scrap in the morning.` : ''}`, []);
  const pays = goal.pay ? ` It pays ${goal.pay} scrap.` : '';
  if (goal.id.startsWith('level_') && nextLevel(state)) {
    const next = nextLevel(state), dig = state.silo.digging, shut = shutDoor(state);
    if (shut && !dig) return card(`goal-${goal.id}`, 'goal', `Goal: ${need}.`, shut.why, shut.targets);
    return card(`goal-${goal.id}`, 'goal', `Goal: ${need}.`, dig ? `The crew is cutting level ${dig.floor} open.` : `Level ${next} costs ${levelCost(next)} scrap. ${shortBy(state, levelCost(next)) || 'You have enough.'}`, goal.targets(state));
  }
  return card(`goal-${goal.id}`, 'goal', `Goal: ${need}.`, `${goal.id === 'happy' || goal.want === 1 ? '' : `${have} of ${goal.want}. `}${goal.how(state)}${pays}`, goal.targets(state));
}

/**
 * Which lesson should start now, if any. Each is said once. One that has not
 * been taken up after a few days is let go: the card still points at whatever
 * the silo needs.
 */
export function nextLesson(state) {
  const { done, now, since, last } = state.lessons, day = state.clock.day;
  const open = (l) => !done[l.id] && l.id !== now && day >= l.day && (!l.ready || l.ready(state)) && !l.done(state);
  const urgent = LESSONS.find((l) => l.urgent && open(l));
  if (urgent) return urgent;
  if (now && !done[now] && day - since < BAL.lessons.wait) return null;
  if (day > 1 && last && day - last < (day > BAL.lessons.everyDayTo ? BAL.lessons.gap : 1)) return null;
  if (state.raids.coming) return null; // a raid is enough to think about
  const r = reckon(state);
  if (['food', 'water'].some((k) => state.shown[k] && state.stores[k] < 1 && r[k].net < 0)) return null; // one worry at a time
  return LESSONS.find(open) || null;
}

/**
 * Tick off what has been used, whoever thought of it first. One that puts a new
 * number or button on the screen waits for the morning, where it is explained.
 */
export function learned(state, morning = false) {
  const { done, now } = state.lessons, day = state.clock.day;
  return LESSONS.filter((l) => !done[l.id] && (morning || day === 1 || now === l.id || !(l.shows || []).some((k) => !state.shown[k])) && (now === l.id || day >= l.day || (l.early && day > 1)) && (!l.ready || now === l.id || l.ready(state)) && l.done(state))
    .map((l) => ({ type: 'LESSON_DONE', id: l.id, shows: l.shows }));
}

/** The morning step: at most one new thing. */
export function lessonStep(state) {
  const { now, since } = state.lessons, day = state.clock.day;
  const actions = learned(state, true), done = { ...state.lessons.done };
  // Found out without being told: say what the new number or button is.
  const lines = actions.filter((a) => a.id !== now && (a.shows || []).some((k) => !state.shown[k])).map((a) => getLesson(a.id)).filter((l) => l.met)
    .map((l) => ({ icon: l.shows[0], tone: 'new', text: l.met }));
  for (const a of actions) { done[a.id] = day; a.told = lines.length > 0; }
  if (now && !done[now] && day - since >= BAL.lessons.wait) { actions.push({ type: 'LESSON_DONE', id: now }); done[now] = day; } // let go
  const next = nextLesson({ ...state, lessons: { ...state.lessons, done, now: done[now] ? null : now, last: lines.length ? day : state.lessons.last } }); // one new thing is enough for a morning
  if (!next) return { actions, lines };
  if (now && !done[now]) actions.push({ type: 'LESSON_DONE', id: now }); // something more urgent
  return { lines, actions: [...actions, { type: 'LESSON', id: next.id, shows: next.shows }], lesson: next.quiet ? null : { id: next.id, title: next.title, text: next.text } };
}

/** Once the card has said "You did it", it is owed, whatever the night brings. */
export const goalMet = (state) => { const g = getGoal(state.goal.now); return g && !state.goal.met && g.have(state) >= g.want ? [{ type: 'GOAL_MET' }] : []; };

/** A goal reached pays out, all of it, even into full stores. The next one takes its place; ones already met are passed over without a word. */
export function goalStep(state) {
  const goal = getGoal(state.goal.now), met = goal && (state.goal.met || goal.have(state) >= goal.want);
  const next = nextGoal(state, met ? [...state.goal.done, goal.id] : state.goal.done);
  if (!met) return next.now === state.goal.now ? null : { actions: [{ type: 'GOAL', ...next }] }; // it has to wait, or need not any longer
  return {
    actions: [{ type: 'GOAL', ...next }, ...(goal.pay ? [{ type: 'STORES', add: { scrap: goal.pay }, over: true }] : [])],
    lines: [{ icon: 'goal', tone: 'good', text: `${goal.need}: done.${goal.pay ? ` ${goal.pay} scrap for you.` : ''}` }],
  };
}
