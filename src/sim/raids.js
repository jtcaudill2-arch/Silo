/** raids.js: when raiders come, who sent them, and how strong they are. */
import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { SILOS, theSilo } from '../data/silos.js';
import { headcount, squadsHome } from './fights.js';
import { count } from './people.js';

const R = BAL.raids;
const dial = (state) => BAL.difficulty[state.meta.difficulty] || BAL.difficulty.standard;

/** Raiders come for what a silo has, so a bigger one draws more of them, and so does every raid it has beaten. */
export const raidStrength = (people, won) => Math.max(R.least, people * R.each * Math.min(R.most, 1 + won * R.won));

/** Raids beaten that say how strong the next is. Those from before the numbers changed do not count. */
const beaten = (state) => state.raids.won - (state.raids.before || 0);
const about = (state) => raidStrength(count(state), beaten(state)) * dial(state).raid * (state.raids.count ? 1 : R.first);
/** How strong the raiders are who are coming, or who will be next. */
export const nextRaid = (state) => state.raids.coming?.strength ?? about(state);

/** The silos that would come now: not your friends, not the ones you hold, angriest first in line. */
export function senders(state) {
  const n = beaten(state), stage = n >= R.from.far ? 3 : n >= R.from.near ? 2 : 1;
  return SILOS.filter((s) => (s.raids && s.raids <= stage) || state.silos[s.id]?.stance === 'enemy')
    .filter((s) => { const m = state.silos[s.id]; return m && !m.taken && m.stance !== 'friend'; });
}

/** The morning before: a warning. */
export function day(state) {
  const { coming, next, count: n } = state.raids, { day } = state.clock;
  if (coming || !state.met.barracks || day < Math.max(next ?? R.firstWarning, state.met.barracks + R.notice)) return null;
  const rng = streamFor(state.meta.seed, 'raid', n, day);
  const list = senders(state);
  if (!list.length) return { actions: [{ type: 'RAIDS', patch: { next: day + R.every } }] };
  const from = n === 0 ? list[0] : rng.weighted(list, (s) => (state.silos[s.id].stance === 'enemy' ? 3 : 1));
  const strength = Math.round(about(state) * (n ? rng.float(1 - R.spread, 1 + R.spread) : 1));
  const enemy = from.sends || 'garrison', many = headcount(enemy, strength);
  const raid = { from: from.id, day: day + 1, enemy, count: many, strength };
  return { actions: [{ type: 'RAIDS', patch: { coming: raid } }], news: [{ kind: 'raid', tone: 'bad', text: `${many} raiders from ${theSilo(from.id)} will be at the Gate tomorrow evening.` }] };
}

/** The evening they come. */
export function part(state) {
  const raid = state.raids.coming;
  if (!raid || state.fight || state.clock.day < raid.day || (state.clock.day === raid.day && state.clock.shift < 2)) return null;
  return { actions: [{ type: 'FIGHT', fight: {
    where: 'door', place: 'airlock', who: squadsHome(state).flatMap((s) => s.who.filter((id) => !state.people[id].hurt)),
    enemy: { id: raid.enemy, count: raid.count, strength: raid.strength }, from: raid.from, soft: state.raids.count === 0,
    story: `${raid.count} raiders from ${theSilo(raid.from)} are at the Gate.`,
  } }] };
}
