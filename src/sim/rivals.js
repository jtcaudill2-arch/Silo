/**
 * rivals.js: the other silos. Being liked, being feared, and what comes of it.
 *
 *   heard(state)       how many of them the Radio Room there is reaches by itself
 *   reached(state)     the ids of all it can talk to: those, and past them the next unhappy ones until there is one we have never robbed,
 *                      so that there is always somebody to ask for people
 *   talks(state, id)   whether it can talk to this one
 *   known(state)       every silo anybody here knows of, the nearest first: what data/silos.js says, what state.silos says, and
 *                      `guard`, how strong their guards are today, and `heardOn`, the day they were first heard of, or 0 for long ago.
 *                      Known is whoever was at the Gate, was shown to us, or is heard
 *   like(state, id, by)  the action that makes them think better or worse of us
 *   gift(state, id)    {ok, cost, why, short, actions, by}. It ends the anger of a silo that was robbed at once
 *   listens(state, id) whether they would hear us out when we ask for people: everybody but an enemy, and an enemy after a gift
 *   sendsUs(state, id) the scrap a silo that is ours sends every morning, and sends(state) [{id, name, n}] for all of them
 *   day(state)         {actions, news}: what they send, and once they are friends the scrap they had taken
 */
import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { SILOS, theSilo } from '../data/silos.js';
import { getRoom } from '../data/rooms.js';
import { isRunning, hasPlenty, worksAs, reckon } from './reckon.js';
import { answer } from './build.js';
import { legendHere, count, named } from './people.js';
import { guards, wouldSend } from './outside.js';

const V = BAL.silos;
const clamp = (n) => Math.max(-100, Math.min(100, n));
export const stanceFor = (liking) => (liking >= V.friend ? 'friend' : liking <= V.enemy ? 'enemy' : 'wary');
export const STANCES = { friend: 'Friend', wary: 'Wary', enemy: 'Enemy', taken: 'Yours' };

export const heard = (state) => Object.values(state.silo.rooms).reduce((n, r) => (r.type === 'radio_room' && isRunning(state, r) ? Math.max(n, BAL.work.radio[worksAs(state, r) - 1]) : n), 0);
export function reached(state) {
  const n = heard(state), near = SILOS.slice(0, n), asks = (s) => { const m = state.silos[s.id]; return s.mood === 'Unhappy' && m && !m.robbed && !m.taken; };
  // Whoever was reached once stays within reach: robbed as well, they can still be sent a gift.
  if (n && !near.some(asks)) for (const s of SILOS.slice(n).filter((x) => x.mood === 'Unhappy')) { near.push(s); if (asks(s)) break; }
  return near.map((s) => s.id);
}
export const talks = (state, id) => reached(state).includes(id);
export function known(state) {
  const near = reached(state);
  return SILOS.filter((s) => state.silos[s.id] && (near.includes(s.id) || state.silos[s.id].met || state.silos[s.id].taken)).map((def) => ({ ...def, ...state.silos[def.id], guard: guards(state, def.id), heardOn: state.flags[`heard_${def.id}`] || 0 }));
}

/** They think better of you, or worse, and it may make a friend or an enemy of them. */
export const like = (state, id, by) => { const liking = clamp(state.silos[id].liking + by); return { type: 'SILO', id, patch: { liking, stance: state.silos[id].taken ? 'taken' : stanceFor(liking), met: true } }; };

/** Scrap for a present: more is expected of a bigger silo. */
export const giftCost = (state) => Math.max(20, Math.round((count(state) * V.giftEach) / 5) * 5);
export function gift(state, id) {
  const m = state.silos[id], cost = giftCost(state), by = V.gift + (legendHere(state, 'envoy') ? V.gift : 0), no = (why) => ({ ...answer(state, cost, why, []), by });
  if (m.taken) return no('They are yours.');
  if (!talks(state, id)) return no('That takes a Radio Room that can reach them.');
  if (m.gifted === state.clock.day) return no('One a day is enough.');
  return { ...answer(state, cost, '', [like(state, id, by), { type: 'SILO', id, patch: { gifted: state.clock.day } }]), by };
}

/** What happened to them since is said, and not only how they feel: a gift counts for one call, and for nothing once they are robbed again. */
export function listens(state, id) { const m = state.silos[id]; return m.stance !== 'enemy' || (m.gifted > 0 && m.gifted >= m.robbed && m.gifted > m.asked); }

export const sendsUs = (state, id) => (state.silos[id]?.taken ? wouldSend(state) : 0);
/** What the scrap grows by in a day, as the rows of its page add up: every place in whole numbers, and what your silos send. */
export const scrapADay = (state) => { const { makes } = reckon(state); return Object.values(state.silo.rooms).reduce((n, x) => n + (getRoom(x.type).makes === 'scrap' ? Math.floor(makes.get(x.id) || 0) : 0), 0) + sends(state).reduce((n, x) => n + x.n, 0); };
export const sends = (state) => SILOS.map((s) => ({ id: s.id, name: s.name, n: sendsUs(state, s.id) })).filter((s) => s.n);

/** Friends send scrap now and then, while there is a use for it here. The ones you took send it every day. */
export function day(state) {
  const actions = sends(state).map((s) => ({ type: 'STORES', add: { scrap: s.n } })), from = [], back = [], rng = streamFor(state.meta.seed, 'silos', state.clock.day), plenty = hasPlenty(state); let sent = 0;
  for (const s of known(state)) {
    if (!s.met) actions.push({ type: 'SILO', id: s.id, patch: { met: true } });
    if (s.stance === 'friend' && s.holds) {
      actions.push({ type: 'STORES', add: { scrap: s.holds } }, { type: 'SILO', id: s.id, patch: { holds: 0 } });
      back.push({ kind: 'gift', tone: 'good', who: [], text: `${s.name} sent back the ${s.holds} scrap they took from you.` });
    }
    if (!s.taken && s.stance === 'friend' && rng.chance(V.friendSends) && !plenty) {
      const n = Math.round((count(state) * V.friendGift) / 5) * 5;
      actions.push({ type: 'STORES', add: { scrap: n } });
      from.push(from.length ? theSilo(s.id) : s.name); sent += n;
    }
  }
  return { actions, news: [...back, ...(sent ? [{ kind: 'gift', tone: 'good', who: [], text: `${named(from, 3)} sent ${sent} scrap. That is what friends are for.` }] : [])] };
}

/** Whoever has been heard of since: the day is kept, so that the page of the world can show who is new. An old silo knew several already. */
export function hear(state) {
  const all = known(state).filter((s) => state.flags[`heard_${s.id}`] === undefined), old = all.length > 4 && !SILOS.some((s) => state.flags[`heard_${s.id}`] !== undefined);
  return all.length ? { actions: [{ type: 'FLAG', flags: Object.fromEntries(all.map((s) => [`heard_${s.id}`, old ? 0 : state.clock.day])) }] } : null;
}
