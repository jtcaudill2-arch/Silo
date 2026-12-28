/** raids.js: when raiders come, who sent them, and how strong they are. */
import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { SILOS, getSilo } from '../data/silos.js';
import { headcount, squadsHome } from './fights.js';

const R = BAL.raids;
const dial = (state) => BAL.difficulty[state.meta.difficulty] || BAL.difficulty.standard;

export function raidStrength(won) {
  return won < R.strength.length ? R.strength[won] : R.strength.at(-1) + (won - R.strength.length + 1) * R.more;
}

/** Raids beaten that say how strong the next is. Those from before the numbers changed do not: they were won against far weaker raiders. */
const beaten = (state) => state.raids.won - (state.raids.before || 0);
/** How strong the raiders are who are coming, or who will be next. */
export const nextRaid = (state) => state.raids.coming?.strength ?? raidStrength(beaten(state)) * dial(state).raid;
/** Of so many raids beaten by older rules, how many must not count for the next one to be no stronger than `most`. */
export function forgive(won, most) {
  let n = won;
  while (n > 0 && raidStrength(n) > most) n--;
  return won - n;
}

/** The silos that would come now: not your friends, not the ones you hold, angriest first in line. */
export function senders(state) {
  const n = beaten(state), stage = n >= R.from.far ? 3 : n >= R.from.near ? 2 : 1;
  return SILOS.filter((s) => (s.raids && s.raids <= stage) || state.silos[s.id]?.stance === 'enemy')
    .filter((s) => { const m = state.silos[s.id]; return m && !m.taken && m.stance !== 'friend'; });
}

/** The morning before: a warning. */
export function day(state) {
  const { coming, next, count } = state.raids, { day } = state.clock;
  if (coming || day < (next ?? R.firstWarning) || !state.silo.floors[4].open) return null;
  const rng = streamFor(state.meta.seed, 'raid', count, day);
  const list = senders(state);
  if (!list.length) return { actions: [{ type: 'RAIDS', patch: { next: day + R.every } }] };
  const from = count === 0 ? list[0] : rng.weighted(list, (s) => (state.silos[s.id].stance === 'enemy' ? 3 : 1));
  const strength = Math.round(raidStrength(beaten(state)) * dial(state).raid * (count ? rng.float(1 - R.spread, 1 + R.spread) : 1));
  const enemy = from.sends || 'garrison', n = headcount(enemy, strength);
  const raid = { from: from.id, day: day + 1, enemy, count: n, strength };
  return { actions: [{ type: 'RAIDS', patch: { coming: raid } }], news: [{ kind: 'raid', tone: 'bad', text: `${n} raiders from ${from.name} will be at your door tomorrow evening.` }] };
}

/** The evening they come. */
export function part(state) {
  const raid = state.raids.coming;
  if (!raid || state.fight || state.clock.day < raid.day || (state.clock.day === raid.day && state.clock.shift < 2)) return null;
  return { actions: [{ type: 'FIGHT', fight: {
    where: 'door', place: 'airlock', who: squadsHome(state).flatMap((s) => s.who.filter((id) => !state.people[id].hurt)),
    enemy: { id: raid.enemy, count: raid.count, strength: raid.strength }, from: raid.from, soft: state.raids.count === 0,
    story: `${raid.count} raiders from ${getSilo(raid.from).name} are at the door.`,
  } }] };
}
