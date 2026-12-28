/** rivals.js: the other silos. Trading with them, being liked, and being raided. */
import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { SILOS, getSilo } from '../data/silos.js';
import { reckon } from './reckon.js';
import { legendHere } from './people.js';

const V = BAL.silos;
const clamp = (n) => Math.max(-100, Math.min(100, n));
export const stanceFor = (liking) => (liking >= V.friend ? 'friend' : liking <= V.enemy ? 'enemy' : 'wary');
export const STANCES = { friend: 'Friend', wary: 'Wary', enemy: 'Enemy', taken: 'Yours' };

/** The ones the Radio Room can hear, nearest first, and any already met. */
export function reached(state) {
  const n = reckon(state).silos;
  return SILOS.filter((s, i) => state.silos[s.id] && (i < n || state.silos[s.id].met || state.silos[s.id].taken)).map((def) => ({ ...def, ...state.silos[def.id], strength: state.silos[def.id].strength, near: SILOS.indexOf(def) < n }));
}

/** They think better of you, or worse, and it may make a friend or an enemy of them. */
export const like = (state, id, by) => { const liking = clamp(state.silos[id].liking + by); return { type: 'SILO', id, patch: { liking, stance: state.silos[id].taken ? 'taken' : stanceFor(liking), met: true } }; };

/** One swap a day with each. */
export function trade(state, id) {
  const def = getSilo(id), m = state.silos[id], get = (m.stance === 'friend' ? V.friendGet : V.get) + (legendHere(state, 'envoy') ? BAL.legends.swap : 0);
  const out = { give: { [def.wants]: V.give }, get: { [def.has]: get }, ok: false, why: '', actions: [] };
  if (m.taken) return { ...out, why: 'They already send you what they have.' };
  if (m.stance === 'enemy') return { ...out, why: 'They will not trade with an enemy.' };
  if (m.last === state.clock.day) return { ...out, why: 'Back again tomorrow.' };
  if (state.stores[def.wants] < V.give) return { ...out, why: `You have ${Math.floor(state.stores[def.wants])} ${def.wants}.` };
  if (Math.floor(reckon(state).cap - state.stores[def.has]) < 1) return { ...out, why: `Your stores are full of ${def.has}.` };
  return { ...out, ok: true, actions: [{ type: 'STORES', add: { [def.wants]: -V.give } }, { type: 'STORES', add: { [def.has]: get } }, like(state, id, V.trade), { type: 'SILO', id, patch: { last: state.clock.day } }, { type: 'STAT', key: 'trades' }] };
}

export function gift(state, id) {
  const def = getSilo(id), m = state.silos[id], out = { give: { [def.wants]: V.giftCost }, ok: false, why: '', actions: [] };
  if (m.taken) return { ...out, why: 'They are yours.' };
  if (m.gifted === state.clock.day) return { ...out, why: 'One gift a day is enough.' };
  if (state.stores[def.wants] < V.giftCost) return { ...out, why: `You have ${Math.floor(state.stores[def.wants])} ${def.wants}.` };
  return { ...out, ok: true, actions: [{ type: 'STORES', add: { [def.wants]: -V.giftCost } }, like(state, id, V.gift), { type: 'SILO', id, patch: { gifted: state.clock.day } }] };
}

/** Friends send things. The ones you took send what they make. */
export function day(state) {
  const actions = [], news = [], rng = streamFor(state.meta.seed, 'silos', state.clock.day);
  for (const s of reached(state)) {
    if (!s.met) actions.push({ type: 'SILO', id: s.id, patch: { met: true } });
    if (s.taken) actions.push({ type: 'STORES', add: { [s.has]: BAL.outside.silo.takenGives } });
    else if (s.stance === 'friend' && rng.chance(V.friendSends)) {
      actions.push({ type: 'STORES', add: { [s.has]: V.friendGift } });
      if (!news.length) news.push({ kind: 'gift', tone: 'good', text: `${s.name} sent ${V.friendGift} ${s.has}. That is what friends are for.` });
    }
  }
  return { actions, news };
}
