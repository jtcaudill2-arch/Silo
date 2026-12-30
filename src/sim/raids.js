/**
 * raids.js: when raiders come, who sent them, and how strong they are.
 *
 *   usual(state)       how strong the next ones are to be, with no luck in it
 *   isFirst(state)     nobody has been at the Gate yet: they are seen a day ahead, are weaker, and wreck nothing. After the update as well (core/to27.js)
 *   nextRaid(state)    the strength of those who are coming, or else the usual
 *   raidToday(state)   the raid of today, or null. What waits for raiders to be gone asks this and not
 *                      `raids.coming`: with a Watch post they are known of a day before, and life goes on until then
 *   isAngry(state, id) whether a silo has not forgotten that it was robbed: then whoever comes is stronger
 *   senders(state)     the silos that would send somebody now, as in data/silos.js
 *   warning(state)     what there is to say about those who are coming, the same words everywhere, or null:
 *                      {who, kind: 'many' | 'tough', name: 'Many', line: 'Many weak ones.', when: 'this evening', away: 'The Bells will not be back by then.' or '', text: all of it}
 *   day, part          {actions, news} or null
 *   payOff(state, fight)  scrap, and they go away: {ok, cost, why, short, actions, offer}
 *                      offer: only when it could go either way or worse, to people, and when it is not more than what they would do. Otherwise there is nothing to pay, and `why`
 */
import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { SILOS, theSilo } from '../data/silos.js';
import { getEnemy, kindOf, lineOf, KINDS, NOBODYS } from '../data/enemies.js';
import { headcount, doorStrength, ourSide, getIn, forecast, squads, squadsBy, squadName, upper } from './fights.js';
import { livesIn } from './guests.js';
import { notice } from './gate.js';
import { answer } from './build.js';
import { reckon } from './reckon.js';
import { count, named } from './people.js';

const R = BAL.raids;
const dial = (state) => BAL.difficulty[state.meta.difficulty] || BAL.difficulty.standard;

export const isFirst = (state) => !state.raids.count || !!state.flags.soft27; // core/reducers.js takes the flag away once it is over
/** Was this silo robbed lately, or did somebody try, and has it not been sent a present since? */
export const isAngry = (state, id) => { const s = state.silos[id]; return !!s.robbed && !s.taken && s.gifted < s.robbed && state.clock.day - s.robbed < R.angryDays; };

/** Raiders come for what a silo has, so a bigger one draws more of them, and so does every raid beaten in a row. */
export function usual(state) {
  const n = count(state), weight = Math.min(n, R.whole) + Math.max(0, n - R.whole) * R.half, steps = state.raids.row + (SILOS.some((s) => state.silos[s.id] && isAngry(state, s.id)) ? R.angry : 0);
  return Math.max(R.least, weight * Math.min(R.most, R.base + R.step * steps)) * dial(state).raid * (isFirst(state) ? R.first : 1);
}
export const nextRaid = (state) => state.raids.coming?.strength ?? usual(state);
export const raidToday = (state) => (state.raids.coming && state.raids.coming.day <= state.clock.day ? state.raids.coming : null);

/** Not your friends, and not the ones you hold. */
export function senders(state) {
  const n = state.raids.won, stage = n >= R.from.far ? 3 : n >= R.from.near ? 2 : 1;
  return SILOS.filter((s) => (s.raids && s.raids <= stage) || state.silos[s.id]?.stance === 'enemy')
    .filter((s) => { const m = state.silos[s.id]; return m && !m.taken && m.stance !== 'friend'; });
}

/**
 * Who it is this time: {from, enemy}. Every third is creatures. Of the silos,
 * whoever sends people here and has never been comes first; after that the dice
 * say Many or Tough, and then which of those. Strangers, if there is none left.
 */
function whoComes(state, rng) {
  const n = state.raids.count + 1, C = R.creatures, kind = rng.chance(R.many) ? 'many' : 'tough';
  if (!state.flags.soft27 && n >= C.from && (n - C.from) % C.every === 0) return { from: null, enemy: n === C.from ? NOBODYS.creatures.many[0] : rng.pick(NOBODYS.creatures[kind]) };
  const list = senders(state), fresh = list.filter((s) => s.raids && !state.silos[s.id].raided).sort((a, b) => a.raids - b.raids)[0], of = list.filter((s) => s.kind === kind);
  const s = fresh || (of.length && rng.weighted(of, (x) => (state.silos[x.id].stance === 'enemy' ? R.enemy : 1)));
  return s ? { from: s.id, enemy: s.sends } : { from: null, enemy: rng.pick(NOBODYS.strangers[kind]) };
}

/** "Raiders from Hollis", "Rippers" */
export const whoText = (raid) => (raid.from ? `Raiders from ${theSilo(raid.from)}` : upper(getEnemy(raid.enemy).name));

export function warning(state, raid = state.raids.coming) {
  if (!raid) return null;
  const { day } = state.clock, kind = kindOf(raid.enemy), who = whoText(raid), when = raid.day > day ? 'tomorrow evening' : 'this evening', name = KINDS[kind].name, there = squadsBy(state, raid.day);
  const out = squads(state).filter((s) => s.away && !there.some((q) => q.id === s.id)).map((s) => squadName(s.name)), away = out.length ? `${upper(named(out, 2))} will not be back by then.` : '';
  return { who, kind, name, line: lineOf(raid.enemy), when, away, text: [`${who} will be at the Gate ${when}. ${lineOf(raid.enemy)}`, away].filter(Boolean).join(' ') };
}
/** "Raiders from Hollis are at the Gate.", and "The Broodmother is": `one` is said of somebody who comes alone. */
const says = (raid, one, more, rest) => `${whoText(raid)} ${raid.count === 1 ? one : more} ${rest}`;
export const turnedBack = (raid) => says(raid, 'has', 'have', 'turned back.');
export const atTheGate = (raid) => says(raid, 'is', 'are', 'at the Gate.');
/** One line of news about them, and never two on one day. */
const heard = (state, raid) => ({ kind: 'raid', tone: 'bad', who: [], text: warning(state, raid).text });
/** Whoever sent them has become a friend since they set out, or is yours now. */
const calledBack = (state, raid) => !!raid.from && ['friend', 'taken'].includes(state.silos[raid.from]?.stance);
/** It counts for nothing: neither as a raid nor as one that was beaten. */
const turnBack = (state, raid) => ({ actions: [{ type: 'RAIDS', patch: { coming: null, next: state.clock.day + R.every } }], news: [{ kind: 'gift', tone: 'good', who: [], text: turnedBack(raid) }] });

/**
 * The morning they are heard of: that of the day they come, or the one before
 * with a Watch post, and then it is said again on the day itself. The first ones
 * of all are always seen a day ahead, and not before a Barracks has been on
 * offer for some days.
 */
export function day(state) {
  const { coming, count: n } = state.raids, { day } = state.clock;
  if (coming) return calledBack(state, coming) ? turnBack(state, coming) : coming.day === day ? { actions: [], news: [heard(state, coming)] } : null;
  const due = state.raids.next ?? Math.max(R.firstWarning, (state.met.barracks ?? Infinity) + R.notice) + 1;
  if (day < due - (isFirst(state) ? 1 : notice(state))) return null;
  const rng = streamFor(state.meta.seed, 'raid', n, day), { from, enemy } = whoComes(state, rng), strength = Math.max(1, Math.round(usual(state) * (isFirst(state) ? 1 : rng.float(1 - R.spread, 1 + R.spread))));
  const raid = { from, day: Math.max(due, day), enemy, count: headcount(enemy, strength, from ? Math.floor(livesIn(state, from) / 2) : Infinity), strength };
  return { actions: [{ type: 'RAIDS', patch: { coming: raid } }], news: [heard(state, raid)] };
}

/** The evening they come. */
export function part(state) {
  const raid = state.raids.coming, { day, shift } = state.clock;
  if (!raid || state.fight || day < raid.day || (day === raid.day && shift < 2)) return null;
  if (calledBack(state, raid)) return turnBack(state, raid);
  return { actions: [{ type: 'FIGHT', fight: {
    where: 'door', place: 'airlock', who: doorStrength(state, kindOf(raid.enemy)).who,
    enemy: { id: raid.enemy, count: raid.count, strength: raid.strength }, from: raid.from, soft: isFirst(state),
    story: atTheGate(raid),
  } }] };
}

/** What there is in the stores, but not less and not more than so many days of scrap, and they are gone. What is no silo wants none, and nobody pays those they would beat. */
export function payOff(state, fight) {
  const { scrap } = reckon(state), least = scrap * R.payLeast, most = scrap * R.payDays, no = (why) => ({ ...answer(state, 0, why, []), offer: false });
  if (!getEnemy(fight.enemy.id).human) return no('They do not want scrap.');
  if (forecast(state, fight).chance >= BAL.fight.words.likely) return no('There is no need to.');
  const cost = Math.max(1, Math.floor(Math.max(least, Math.min(most, state.stores.scrap)) / R.payRound)) * R.payRound;
  if (!ourSide(state, fight).who.length) { // and it is only what they would do, not a fight
    const { scrap: takes, floors, hurt, dead } = getIn(state, fight);
    if (cost > takes && !floors.length && !hurt.length && !dead.length) return no('It is more than they would take.');
  }
  return answer(state, cost, '', [
    { type: 'RAIDS', patch: { coming: null, next: state.clock.day + R.every, count: state.raids.count + 1 } },
    ...(fight.from ? [{ type: 'SILO', id: fight.from, patch: { met: true, raided: state.clock.day } }] : []),
    ...(state.wait === 'fight' ? [{ type: 'WAIT', for: null }] : []), { type: 'FIGHT', fight: null },
  ], { offer: true });
}
