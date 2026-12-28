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

/** The silos that would come now: not your friends, not the ones you hold, angriest first in line. */
export function senders(state) {
  const stage = state.raids.won >= R.from.far ? 3 : state.raids.won >= R.from.near ? 2 : 1;
  return SILOS.filter((s) => (s.raids && s.raids <= stage) || state.silos[s.id]?.stance === 'enemy')
    .filter((s) => { const m = state.silos[s.id]; return m && !m.taken && m.stance !== 'friend'; });
}

/** The morning before: a warning. */
export function morning(state) {
  const { coming, next, won, count } = state.raids, day = state.clock.day;
  if (coming || day < (next ?? R.firstWarning) || !state.silo.floors[4].open) return null;
  const rng = streamFor(state.meta.seed, 'raid', count, day);
  const list = senders(state);
  if (!list.length) return { actions: [{ type: 'RAIDS', patch: { next: day + R.every } }] };
  const from = count === 0 ? list[0] : rng.weighted(list, (s) => (state.silos[s.id].stance === 'enemy' ? 3 : 1));
  const strength = Math.round(raidStrength(won) * dial(state).raid * (count ? rng.float(1 - R.spread, 1 + R.spread) : 1));
  const enemy = from.sends || 'garrison', n = headcount(enemy, strength);
  const raid = { from: from.id, day: day + 1, enemy, count: n, strength };
  return { actions: [{ type: 'RAIDS', patch: { coming: raid } }], warn: { from: from.id, count: n, strength, day: day + 1, text: `${n} raiders from ${from.name} will be at your door tomorrow evening.` } };
}

/** The evening they come. */
export function part(state) {
  const raid = state.raids.coming;
  if (!raid || state.fight || state.clock.day < raid.day || (state.clock.day === raid.day && state.clock.shift < 2)) return null;
  return [{ type: 'FIGHT', fight: {
    where: 'door', place: 'airlock', who: squadsHome(state).flatMap((s) => s.who.filter((id) => !state.people[id].hurt)),
    enemy: { id: raid.enemy, count: raid.count, strength: raid.strength }, from: raid.from, soft: state.raids.count === 0,
    story: `${raid.count} raiders from ${getSilo(raid.from).name} are at the door.`,
  } }];
}
