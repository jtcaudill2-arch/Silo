/** thieves.js: people who hide where nobody goes: upstairs in a place that is not finished, and on empty floors. */
import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { reckon, roomOn, inUse, isEmpty, isRunning, isUnfinished, worksAs } from './reckon.js';
import { raidToday } from './raids.js';
import { canWork } from './people.js';

const T = BAL.thieves;
/** The Sheriff who keeps an eye on floor `n`, or nothing. */
const sheriffFor = (state, n) => Object.values(state.silo.rooms).filter((r) => r.type === 'sheriff' && Math.abs(r.floor - n) <= BAL.places.sheriff.reach[worksAs(state, r) - 1] && isRunning(state, r)).sort((a, b) => Math.abs(a.floor - n) - Math.abs(b.floor - n))[0];
export const guarded = (state, n) => !!sheriffFor(state, n);
/** Somebody could hide there: nobody has finished its upper half, or there is nothing on it at all. */
const dim = (state, n) => { const room = roomOn(state, n); return room ? inUse(state, room) && isUnfinished(room) : isEmpty(state, n); };
/** Floors where somebody could hide, and no Sheriff looks. */
export const quiet = (state) => state.silo.floors.filter((f) => dim(state, f.n) && !guarded(state, f.n)).map((f) => f.n);

export function day(state) {
  const { day } = state.clock, actions = [], news = [], rng = streamFor(state.meta.seed, 'thief', day);
  const hiding = state.silo.floors.filter((f) => f.thief), gone = (f) => actions.push({ type: 'FLOOR', floor: f.n, patch: { thief: null } });
  for (const f of hiding) {
    if (!dim(state, f.n)) { gone(f); continue; } // it is finished now, or wrecked, and no place to hide
    // Where a Sheriff looks nobody hides for long.
    const by = sheriffFor(state, f.n);
    if (by) {
      const p = state.people[rng.pick(by.staff.filter((id) => canWork(state.people[id])))];
      gone(f);
      if (p) actions.push({ type: 'NOTE', who: p.id, text: `Caught somebody hiding on floor ${f.n}.` });
      news.push({ kind: 'thief', tone: 'good', who: p ? [p.id] : [], floor: f.n, text: `${p ? `${p.firstName} from the Sheriff` : 'The Sheriff'} caught somebody hiding on floor ${f.n}.` });
      continue;
    }
    const leaving = day - f.thiefSince >= T.staysFor;
    if (leaving) gone(f);
    const n = Math.min(Math.floor(state.stores.scrap), Math.round(reckon(state).people * T.takes));
    if (n) { actions.push({ type: 'STORES', add: { scrap: -n } }); news.push({ kind: 'thief', tone: 'bad', who: [], floor: f.n, text: `${n} scrap went missing in the night. ${leaving ? `Whoever hid on floor ${f.n} has gone.` : `Somebody is hiding on floor ${f.n}${roomOn(state, f.n) ? ', upstairs in the dark' : ''}.`}` }); }
  }
  if (hiding.length || day < T.from || day - (state.flags.thiefAt || 0) < T.gap || raidToday(state)) return { actions, news };
  const list = quiet(state);
  if (list.length && rng.chance(1 - (1 - T.chance) ** list.length)) actions.push({ type: 'FLOOR', floor: rng.pick(list), patch: { thief: rng.int(1, 0xffffff), thiefSince: day } }, { type: 'FLAG', flags: { thiefAt: day } });
  return { actions, news };
}

/** Tapped where they hide: caught. */
export function catchThief(state, n) {
  const f = state.silo.floors[n - 1];
  return f?.thief ? { ok: true, cost: 0, why: '', actions: [{ type: 'FLOOR', floor: n, patch: { thief: null } }] } : { ok: false, cost: 0, why: 'Nobody is there.', actions: [] };
}
