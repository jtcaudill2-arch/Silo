/**
 * guests.js: people of other silos who would rather live here. They walk home
 * with a squad, come because somebody asked them by radio, or get off the train.
 * Everybody who sets out stands at the Gate one day, or is said to have stayed at home.
 * Nobody comes in without a yes: groups.js, which also counts the days to the next ordinary group.
 *
 *   mood(state, silo)          'Unhappy' | 'Fine' | 'Happy'
 *   livesIn(state, silo)       how many live there now
 *   couldLeave(state, silo)    how many of those might still go. Some never would, so that no silo is ever empty
 *   wouldCome(state, silo, how)  how many would come with a squad ('raid') or when asked ('radio'). No luck in it
 *   bedsFor(state, n)          {beds, noBeds, kept}: how many of so many there will be a bed for, '' or what to say about it before anybody sets out, and whether others have the rest
 *   setOut(state, from, silo, count, days, kin)  the action that sends them on their way. `kin`: whose cousin is with them
 *   stayHome(state, silo, n)   the action for so many who go back there after all, or null
 *   invite(state, silo)        ask them by radio: {ok, cost, why, short, actions, count, days, beds, noBeds, note}
 *   due(state)                 whoever's turn it is to stand at the Gate, or null: groups() in groups.js makes a group of them
 *   gateOn(state, g)           the day these stand at the Gate, or null while others go first
 *   lineTo(state, silo)        the train goes there from now on, or nowhere for null: {ok, cost, why, short, actions}
 *   lineRuns(state, silo)      does it go there today
 *   peopleBy(state)            is there room for anybody the train could bring
 *   onTrain(state)             [least, most] who get off each time: more in a better Station
 *   trainRuns(state)           is there a train: then squads are home the same evening, wherever they go
 *   day(state)                 {actions, news}: the train's people
 */
import { BAL, TIME } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { getSilo, theSilo } from '../data/silos.js';
import { anyRunning, bedsComing, byRank, reckon, roomLeft } from './reckon.js';
import { answer } from './build.js';
import { moodOf } from './comfort.js';
import { nobodyComes, usualGroup } from './groups.js';
import { raidToday } from './raids.js';
import { like, listens, talks, stanceFor } from './rivals.js';

const V = BAL.silos, T = BAL.places.station, STAY = V.guests.stay;
const STEPS = { Unhappy: 0, Fine: 1, Happy: 2 };
/** Of those who are here on one day, whoever walked the whole way comes before whoever rode. But whoever has been kept waiting for more than a day goes first. */
const TURN = { raid: 0, radio: 1, train: 2 };

export const mood = (state, id) => getSilo(id).mood;
export const livesIn = (state, id) => Math.max(0, getSilo(id).people - state.silos[id].gone);
export const couldLeave = (state, id) => Math.max(0, livesIn(state, id) - Math.ceil(getSilo(id).people * STAY));
/** Everybody who is on the way here or stands at the Gate. */
const onTheWay = (state) => state.guests.reduce((n, g) => n + g.count, 0) + (state.group?.people.length || 0);
/** How many more one silo can look after, once all of those are in. Some places are kept for children. */
const roomFor = (state) => Math.max(0, roomLeft(state) - onTheWay(state));

export function wouldCome(state, id, how = 'raid') {
  const share = V.guests[how][Math.max(0, STEPS[moodOf(state).word] - STEPS[mood(state, id)])];
  return share && Math.min(couldLeave(state, id), roomFor(state), V.guests.most, Math.max(1, Math.round(usualGroup(state) * share)));
}

/** Beds that are on their way count: what takes half a day is there before anybody who waits four. */
export function bedsFor(state, n) {
  const free = reckon(state).freeBeds + bedsComing(state).beds, beds = Math.max(0, Math.min(n, free - onTheWay(state), roomFor(state))), days = `${Math.round(BAL.people.group.guestsWait / TIME.cyclesPerDay)} days`;
  // Whoever sees free beds on another page, and none for these, is told whose they are.
  const kept = beds < n && free > beds && onTheWay(state) > 0, whose = `for those ${state.guests.length ? 'who are on their way' : 'at the Gate'}`;
  const how = beds ? `There ${beds === 1 ? 'is a bed' : 'are beds'} for ${beds} of them${kept ? `, and the rest are ${whose}` : ''}. The others` : kept ? `The free beds are ${whose}. These` : 'There is no free bed for them. They';
  return { beds, kept, noBeds: beds >= n ? '' : `${how} would wait ${days} at the Gate, and then go home.` };
}

export const setOut = (state, from, silo, count, days, kin = null) => ({ type: 'GUESTS', add: { id: `${from} ${silo} ${state.clock.day}${kin ? ' kin' : ''}`, from, silo, count, at: state.clock.day + days, ...(kin ? { kin } : {}) } });
export const stayHome = (state, silo, n) => (silo && n > 0 ? { type: 'SILO', id: silo, patch: { gone: Math.max(0, state.silos[silo].gone - n) } } : null);

export function invite(state, id) {
  const m = state.silos[id], I = V.invite, count = wouldCome(state, id, 'radio'), more = { count, days: I.days, ...bedsFor(state, count), note: '' }, no = (why) => ({ ...answer(state, 0, why, []), ...more });
  if (m.taken) return no('They are yours.');
  if (!talks(state, id)) return no('That takes a Radio Room that can reach them.');
  if (!listens(state, id)) return no('They are too angry to listen. A gift would help.');
  if (!roomFor(state)) return no('The silo is full.');
  if (nobodyComes(state)) return no(nobodyComes(state));
  if (!couldLeave(state, id)) return no('Whoever wanted to leave has left.');
  if (!count) return no(moodOf(state).word === mood(state, id) ? 'They are as happy as you are. Nobody would come.' : 'They are happier than you are. Nobody would come.');
  if (m.asked && state.clock.day - m.asked < I.again) return no(`You asked them on day ${m.asked}. Ask again on day ${m.asked + I.again}.`);
  if (state.guests.some((g) => g.from === 'radio')) return no('Somebody is on the way already.');
  const last = Math.max(...Object.values(state.silos).map((x) => x.asked || 0));
  if (last && state.clock.day - last < I.every) return no(`You asked on day ${last}. Ask again on day ${last + I.every}.`);
  // Nobody likes to be asked for their people: said before, and not found out after.
  const then = stanceFor(m.liking + I.liking);
  more.note = m.stance === 'friend' && then !== 'friend' ? `${getSilo(id).name} will not be your friend any more.${lineRuns(state, id) ? ' The train will stop.' : ''}` : then === 'enemy' && m.stance !== 'enemy' ? 'They will be your enemy after this.' : 'They will like you less.';
  return { ...answer(state, 0, '', [setOut(state, 'radio', id, count, I.days), like(state, id, I.liking), { type: 'SILO', id, patch: { asked: state.clock.day } }]), ...more };
}

const inTurn = (day) => (a, b) => { const late = (g) => day - g.at > 1; return late(b) - late(a) || (late(a) ? 0 : TURN[a.from] - TURN[b.from]) || a.at - b.at; };
export const due = (state) => state.guests.filter((g) => g.at <= state.clock.day).sort(inTurn(state.clock.day))[0] || null;
/** The day they stand there, or null while others go first: as it will be if nobody is let in, so that each group stays as long as it may. */
export function gateOn(state, g) {
  const D = TIME.cyclesPerDay, from = (x) => Math.max(state.clock.cycle + 1, (x.at - 1) * D), dayOf = (cycle) => Math.floor(cycle / D) + 1;
  for (let list = state.guests, free = state.group ? state.group.until + 1 : 0; list.length;) {
    const at = Math.max(free, Math.min(...list.map(from))), next = list.filter((x) => from(x) <= at).sort(inTurn(dayOf(at)))[0];
    if (!next) return null;
    if (next === g) return at === from(g) ? dayOf(at) : null;
    list = list.filter((x) => x !== next); free = at + BAL.people.group.guestsWait + 1;
  }
  return null;
}

const welcomeThere = (state, id) => state.silos[id].taken || state.silos[id].stance === 'friend';
/** There is one line, to one silo that is a friend or yours. */
export function lineTo(state, id) {
  const m = id && state.silos[id], no = (why) => answer(state, 0, why, []);
  if (!id) return answer(state, 0, state.line ? '' : 'The train goes nowhere now.', [{ type: 'LINE', line: null }]);
  if (!anyRunning(state, 'station')) return no('That takes a Station with people in it.');
  if (!m || !welcomeThere(state, id)) return no('Only a friend would have you.');
  if (state.line?.silo === id) return no('It goes there already.');
  return answer(state, 0, '', [{ type: 'LINE', line: { silo: id, next: state.clock.day + T.every } }]);
}
export const trainRuns = (state) => anyRunning(state, 'station');
export const lineRuns = (state, id) => state.line?.silo === id && welcomeThere(state, id) && trainRuns(state);

export const peopleBy = (state) => roomFor(state) > 0;
export const onTrain = (state) => byRank(state, 'station');

/**
 * Every third day it runs. It waits while the Station is shut, and stops for good
 * when they are friends no longer. While somebody stands at the Gate, or raiders
 * are on their way there, it comes a day later: whoever gets off asks at the Gate
 * too, and it is only said to be in when it is.
 */
export function day(state) {
  const { line } = state, { day } = state.clock;
  if (!line) return null;
  const { name } = getSilo(line.silo), news = (tone, text) => [{ kind: 'train', tone, who: [], silo: line.silo, text }], next = (day) => ({ type: 'LINE', line: { ...line, next: day } });
  if (!Object.values(state.silo.rooms).some((r) => r.type === 'station' || r.was?.type === 'station')) return { actions: [{ type: 'LINE', line: null }] };
  if (!welcomeThere(state, line.silo)) return { actions: [{ type: 'LINE', line: null }], news: news('close', `${name} is no friend of yours now, so the train does not go there any more.`) };
  if (!trainRuns(state)) return { actions: [next(line.next + 1)] };
  if (day < line.next) return null;
  if (state.group || raidToday(state) || due(state)) return { actions: [next(day + 1)] };
  const nobody = nobodyComes(state), most = Math.min(couldLeave(state, line.silo), roomFor(state)), n = nobody ? 0 : Math.min(most, streamFor(state.meta.seed, 'train', day).int(...onTrain(state))), from = theSilo(line.silo), first = !state.flags.train;
  if (n > 0) {
    return {
      actions: [next(day + T.every), setOut(state, 'train', line.silo, n, 0), ...(first ? [{ type: 'FLAG', flags: { train: day } }, { type: 'MOOD', n: BAL.mood.train, text: 'The first train', days: BAL.mood.trainDays }] : [])],
      news: news('good', `${first ? `The first train from ${from} is in.` : `The train from ${from} is in.`} ${n === 1 ? 'One person wants' : `${n} people want`} to stay.`),
    };
  }
  // Nobody gets off, and it says why: every time when something could be done about it, and once when nobody there would move any more, or no more fit in here.
  const full = roomFor(state) <= 0, key = full ? 'stay_full' : `stay_${line.silo}`, told = (full || !nobody) && !!state.flags[key], why = nobody || (couldLeave(state, line.silo) ? '' : `Whoever wanted to leave ${from} has left.`);
  return { actions: [next(day + T.every), ...((nobody && !full) || !why || told ? [] : [{ type: 'FLAG', flags: { [key]: day } }])], news: why && !told ? news('close', `The train from ${from} was empty. ${why}`) : [] };
}
