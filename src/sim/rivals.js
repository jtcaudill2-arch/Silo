/** rivals.js: the other silos. Being liked, being feared, and what comes of it. */
import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { SILOS } from '../data/silos.js';
import { isRunning } from './reckon.js';
import { legendHere, count } from './people.js';
import { guardsOf } from './outside.js';

const V = BAL.silos;
const clamp = (n) => Math.max(-100, Math.min(100, n));
export const stanceFor = (liking) => (liking >= V.friend ? 'friend' : liking <= V.enemy ? 'enemy' : 'wary');
export const STANCES = { friend: 'Friend', wary: 'Wary', enemy: 'Enemy', taken: 'Yours' };

/** How many of them a Radio Room can talk to. */
export const heard = (state) => Object.values(state.silo.rooms).reduce((n, r) => (r.type === 'radio_room' && isRunning(state, r) ? Math.max(n, BAL.work.radio[r.rank - 1]) : n), 0);
/** The ones the Radio Room can hear, nearest first, and any already met. */
export function reached(state) {
  const n = heard(state);
  return SILOS.filter((s, i) => state.silos[s.id] && (i < n || state.silos[s.id].met || state.silos[s.id].taken)).map((def) => ({ ...def, ...state.silos[def.id], strength: guardsOf(state, def.id) }));
}

/** They think better of you, or worse, and it may make a friend or an enemy of them. */
export const like = (state, id, by) => { const liking = clamp(state.silos[id].liking + by); return { type: 'SILO', id, patch: { liking, stance: state.silos[id].taken ? 'taken' : stanceFor(liking), met: true } }; };

/** Scrap for a present: more is expected of a bigger silo. */
export const giftCost = (state) => Math.max(20, Math.round((count(state) * V.giftEach) / 5) * 5);
export function gift(state, id) {
  const m = state.silos[id], cost = giftCost(state), no = (why) => ({ ok: false, cost, why, actions: [] });
  if (m.taken) return no('They are yours.');
  if (m.gifted === state.clock.day) return no('One a day is enough.');
  if (state.stores.scrap < cost) return no(`You have ${Math.floor(state.stores.scrap)} scrap.`);
  const by = V.gift + (legendHere(state, 'envoy') ? V.gift : 0);
  return { ok: true, cost, why: '', by, actions: [{ type: 'STORES', add: { scrap: -cost } }, like(state, id, by), { type: 'SILO', id, patch: { gifted: state.clock.day } }] };
}

/** Friends send scrap now and then. The ones you took send it every day. */
export function day(state) {
  const actions = [], news = [], rng = streamFor(state.meta.seed, 'silos', state.clock.day);
  for (const s of reached(state)) {
    if (!s.met) actions.push({ type: 'SILO', id: s.id, patch: { met: true } });
    if (s.taken) actions.push({ type: 'STORES', add: { scrap: Math.round(count(state) * BAL.outside.silo.takenGives) } });
    else if (s.stance === 'friend' && rng.chance(V.friendSends)) {
      const n = Math.round((count(state) * V.friendGift) / 5) * 5;
      actions.push({ type: 'STORES', add: { scrap: n } });
      if (!news.length) news.push({ kind: 'gift', tone: 'good', who: [], text: `${s.name} sent ${n} scrap. That is what friends are for.` });
    }
  }
  return { actions, news };
}
