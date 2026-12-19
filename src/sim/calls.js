/**
 * calls.js — who is at the door, and what came of it.
 *
 * Pacing is the whole job here. A call that interrupts is a pop-up, and a call
 * that never comes is a game without a mayor in it, so: one at a time, a gap
 * between them, the first few chosen from the ones that say what this game is,
 * and they wait at the door rather than stopping the clock.
 *
 * They only come while somebody is at the desk. `Game.atDesk` is set by the
 * browser and by nothing else — a silo replaying its owner's absence does not
 * get to make his decisions for him, and neither does a test harness measuring
 * the economy.
 *
 * Every roll is off the seed and the tick the call was raised on, so reloading
 * to get a better answer gets the same one.
 */

import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { CALLS, getCall } from '../data/calls.js';
import { makeCitizen } from './population.js';

const K = BAL.calls;

export function freshCalls() {
  return { pending: null, next: K.firstAfter, history: [], due: [], answered: 0 };
}

/** The cast, as people rather than ids. Null if any of them is gone. */
function resolveCast(state, ids) {
  const out = {};
  for (const [k, id] of Object.entries(ids || {})) {
    if (k === 'room') {
      out.room = state.silo.rooms[id];
      if (!out.room) return null;
      continue;
    }
    const c = state.citizens[id];
    if (!c || c.status === 'dead') return null;
    out[k] = c;
  }
  return out;
}

/** Everything a call's copy and outcomes are allowed to read. */
export function context(state, pending) {
  const people = resolveCast(state, pending.cast);
  return people ? { s: state, ...people } : null;
}

export const say = (v, ctx) => (typeof v === 'function' ? v(ctx) : v);

/** The card, ready to draw. Null when there is nobody at the door. */
export function pendingCall(state) {
  const p = state.calls?.pending;
  const call = p && getCall(p.id);
  const ctx = call && context(state, p);
  if (!ctx) return null;
  return {
    id: call.id,
    title: call.title,
    text: say(call.text, ctx),
    face: ctx.a || ctx.k || null,
    shiftsLeft: Math.max(0, p.until - state.clock.cycle),
    options: call.options.map((o, i) => {
      const short = Object.entries(o.need || {}).find(([k, v]) => (state.resources[k] || 0) < v);
      return {
        i,
        label: say(o.label, ctx),
        hint: short ? `Needs ${short[1]} ${short[0]}. You have ${Math.floor(state.resources[short[0]] || 0)}.` : say(o.hint, ctx),
        blocked: !!short,
        face: o.who ? ctx[o.who] : null,
      };
    }),
  };
}

/** One shift at the desk. */
export function simulateCycle(state) {
  const C = state.calls;
  if (!C || state.meta.gameOver) return [];
  const now = state.clock.cycle;

  if (C.pending) {
    // Somebody in it died, or the room is gone: there is no question any more.
    if (!context(state, C.pending)) return [{ type: 'CALL_CLEAR', next: now + K.gapMin }];
    if (now < C.pending.until) return [];
    return [
      { type: 'CALL_CLEAR', next: now + K.gapMin, ignored: C.pending.id },
      { type: 'ORDER_DELTA', amount: K.ignoredOrder, reason: 'nobody answering' },
      { type: 'LOG', entry: { kind: 'plain', text: `${getCall(C.pending.id)?.title || 'Somebody'}: they waited outside your office, and then they stopped waiting.` } },
    ];
  }

  // A decision coming back outranks a new one.
  const due = (C.due || []).find((d) => now >= d.at);
  if (due) {
    const ids = raise(state, getCall(due.id), due.at);
    if (ids) return [{ type: 'CALL_RAISE', call: { id: due.id, cast: ids, at: state.clock.tick, until: now + K.waits }, fromDue: due.id }];
    return [{ type: 'CALL_DROP_DUE', id: due.id }];
  }
  if (now < C.next) return [];

  const seen = new Map((C.history || []).map((h) => [h.id, h.cycle]));
  const open = CALLS.filter((c) => {
    if (c.follow) return false;
    if (seen.has(c.id) && (c.once || now - seen.get(c.id) < (c.cool || K.cool))) return false;
    return !c.when || c.when(state);
  });
  // Early on, only the calls that say what this game is.
  const early = open.filter((c) => c.first && !seen.has(c.id));
  const pool = C.answered < K.introCalls && early.length ? early : open;
  if (!pool.length) return [{ type: 'CALL_CLEAR', next: now + K.gapMin }];

  const rng = streamFor(state.meta.seed, 'call', now);
  const call = rng.weighted(pool, (c) => c.weight);
  const ids = raise(state, call, now);
  if (!ids) return [{ type: 'CALL_CLEAR', next: now + 1 }];
  return [{ type: 'CALL_RAISE', call: { id: call.id, cast: ids, at: state.clock.tick, until: now + K.waits } }];
}

function raise(state, call, salt) {
  if (!call) return null;
  return call.cast ? call.cast(state, streamFor(state.meta.seed, `cast:${call.id}`, salt)) : {};
}

/**
 * Answer it. Returns { actions, text } — the text is read off the silo as it
 * was when the decision was made, before the actions touch it.
 */
export function answer(state, index) {
  const p = state.calls?.pending;
  const call = p && getCall(p.id);
  const ctx = call && context(state, p);
  const option = ctx && call.options[index];
  if (!option) return null;
  for (const [k, v] of Object.entries(option.need || {})) if ((state.resources[k] || 0) < v) return null;

  const rng = streamFor(state.meta.seed, `answer:${call.id}:${index}`, p.at);
  const people = (n, where, r) => {
    const out = [];
    for (let i = 0; i < n; i++) {
      const c = makeCitizen(r, { age: r.float(17, 46), health: Math.round(r.float(48, 76)), morale: 55, origin: 'sleeper' });
      c.history.push({ day: state.clock.day, text: `Found ${where}.` });
      out.push({ type: 'CITIZEN_JOIN', citizen: c });
    }
    return out;
  };
  const result = option.do({ ...ctx, rng, people });
  const text = say(result.text, ctx);
  const now = state.clock.cycle;
  const gap = K.gapMin + Math.floor(rng.next() * (K.gapMax - K.gapMin + 1));
  return {
    text,
    title: call.title,
    actions: [
      ...result.actions,
      {
        type: 'CALL_CLEAR', next: now + gap, answered: { id: call.id, choice: index, label: say(option.label, ctx) },
        due: result.later ? { id: result.later.id, at: now + result.later.in } : null,
      },
      { type: 'LOG', entry: { kind: 'plain', text: `${call.title}. You said: ${String(say(option.label, ctx)).toLowerCase()}. ${text}` } },
    ],
  };
}

export default { simulateCycle, pendingCall, answer, freshCalls };
