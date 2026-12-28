/**
 * questions.js: who wants a word, what the answers cost, and what comes of it.
 *
 * An effect is plain data, so the button can say what it costs and a test can
 * read every one of them:
 *   stores {food: 5}   mood [n, why, days]   join n   leave 'a'   hurt 'a'
 *   heal 'a'   friend true (a and b)   liking [siloId, n]   note 'text' on their page
 *   talent 'science' (for a)
 */
import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { QUESTIONS, getQuestion } from '../data/questions.js';
import { TALENTS } from '../data/rooms.js';
import { getSilo } from '../data/silos.js';
import { everybody, isChild, makeGroup, freePeople, legendHere } from './people.js';
import { reckon } from './reckon.js';
import { like } from './rivals.js';

const Q = BAL.questions;

function whoFor(state, q, rng) {
  if (!q.who) return {};
  if (typeof q.who === 'function') return { a: q.who(state, rng)?.id ?? null };
  const well = everybody(state).filter((p) => !p.hurt && !p.out), adults = well.filter((p) => !isChild(p));
  const [kind, what] = q.who.split(':');
  if (kind === 'pair') {
    const a = rng.pick(adults.filter((p) => Object.entries(p.bonds).some(([id, k]) => (!what || k === what) && adults.some((x) => x.id === Number(id)))));
    const b = a && rng.pick(Object.entries(a.bonds).filter(([id, k]) => (!what || k === what) && adults.some((x) => x.id === Number(id))));
    return { a: a?.id ?? null, b: b ? Number(b[0]) : null };
  }
  const list = {
    anybody: adults, worker: adults.filter((p) => p.room != null), free: freePeople(state), child: well.filter((p) => isChild(p) && p.age > 5),
    old: adults.filter((p) => p.age > 60), newcomer: adults.filter((p) => !p.born && !p.legend && p.joined > 1 && state.clock.day - p.joined < 5),
    talent: adults.filter((p) => p.talent === what), room: adults.filter((p) => state.silo.rooms[p.room]?.type === what),
  }[kind] || [];
  return { a: rng.pick(list)?.id ?? null };
}

/** The words with the names in. */
export function words(state, text, open) {
  const name = (id) => state.people[id]?.firstName || state.graves.find((g) => g.id === id)?.firstName || 'Somebody';
  return text.replace(/\{a\}/g, name(open.a)).replace(/\{b\}/g, name(open.b));
}

/** The question that is waiting, ready to show: {id, a, b, text, answers:[{label, cost, risk, ok, why}]}. */
export function waiting(state) {
  const open = state.questions.open, q = open && getQuestion(open.id);
  if (!q) return null;
  return {
    ...open, icon: q.icon || null, text: words(state, q.text, open),
    answers: q.answers.map((a) => {
      const short = Object.entries(a.cost || {}).find(([k, n]) => state.stores[k] < n);
      return { label: words(state, a.label, open), cost: a.cost || null, risk: a.risk?.in10 || 0, does: tells(state, a.effect, open), later: !!a.later, ok: !short, why: short ? `You have ${Math.floor(state.stores[short[0]])} ${short[0]}.` : '' };
    }),
  };
}

/** Turn an effect into actions. */
export function effectActions(state, effect, open, rng) {
  if (!effect) return [];
  const out = [], id = (k) => open[k];
  if (effect.stores) out.push({ type: 'STORES', add: effect.stores });
  if (effect.mood) out.push({ type: 'MOOD', n: effect.mood[0], text: effect.mood[1], days: effect.mood[2] });
  if (effect.join) out.push({ type: 'JOIN', people: makeGroup(state, rng, effect.join), how: effect.how || 'You said yes.' });
  if (effect.leave && state.people[id(effect.leave)] && !state.people[id(effect.leave)].legend) out.push({ type: 'LEAVE', who: id(effect.leave) });
  if (effect.hurt && state.people[id(effect.hurt)]) out.push({ type: 'HURT', who: id(effect.hurt), days: effect.days });
  if (effect.heal && state.people[id(effect.heal)]) out.push({ type: 'PERSON', id: id(effect.heal), patch: { hurt: 0 } });
  if (effect.friend && open.b != null) out.push({ type: 'BOND', a: open.a, b: open.b, kind: typeof effect.friend === 'string' ? effect.friend : 'friend' });
  if (effect.talent && state.people[open.a]) out.push({ type: 'PERSON', id: open.a, patch: { talent: effect.talent, ...(isChild(state.people[open.a]) ? { taught: true } : {}) } }); // a child who has learned a trade keeps it
  if (effect.liking && state.silos[effect.liking[0]]) out.push(like(state, ...effect.liking));
  if (effect.note && state.people[open.a]) out.push({ type: 'NOTE', who: open.a, text: words(state, effect.note, open) });
  return out;
}

/** What an effect does, in the fewest words: "+20 scrap. People are happier for 3 days." */
export function tells(state, effect, open) {
  if (!effect) return '';
  const name = (id) => words(state, `{${id}}`, open), days = (n) => `${n} ${n === 1 ? 'day' : 'days'}`, out = [];
  for (const [k, n] of Object.entries(effect.stores || {})) {
    const room = Math.max(0, Math.floor(reckon(state).cap - state.stores[k]));
    out.push(n < 0 ? `−${-n} ${k}.` : !room ? `Your stores are full of ${k}.` : room < n ? `+${room} ${k}, and then your stores are full.` : `+${n} ${k}.`);
  }
  if (effect.mood) out.push(`People are ${effect.mood[0] > 0 ? 'happier' : 'less happy'} for ${days(effect.mood[2])}.`);
  if (effect.join) out.push(effect.join === 1 ? 'One more person lives here.' : `${effect.join} more people live here.`);
  if (effect.leave) out.push(`${name(effect.leave)} leaves.`);
  if (effect.hurt) out.push(`${name(effect.hurt)} is hurt for ${days(legendHere(state, 'surgeon') ? 1 : effect.days || BAL.people.hurtDays)}.`);
  if (effect.heal) out.push(`${name(effect.heal)} is well again.`);
  if (effect.friend === true || effect.friend === 'friend') out.push(`${name('a')} and ${name('b')} are friends.`);
  if (effect.talent) out.push(`${name('a')} is ${TALENTS[effect.talent].good.toLowerCase()} now.`);
  if (effect.liking) out.push(`${getSilo(effect.liking[0]).name} likes you ${effect.liking[1] > 0 ? 'more' : 'less'}.`);
  return out.join(' ');
}

/** The player has answered: {ok, actions, say, went}. */
export function answer(state, n) {
  const open = state.questions.open, q = open && getQuestion(open.id), a = q?.answers[n];
  if (!a || !waiting(state).answers[n].ok) return { ok: false, actions: [], say: '' };
  const rng = streamFor(state.meta.seed, 'answer', q.id, open.day, n);
  const other = a.risk && rng.chance(a.risk.in10 / 10) ? a.risk : null, took = other || a;
  const say = words(state, took.say, open);
  const actions = [
    ...(a.cost ? [{ type: 'STORES', add: Object.fromEntries(Object.entries(a.cost).map(([k, v]) => [k, -v])) }] : []),
    ...effectActions(state, took.effect, open, rng),
    ...(open.a != null && state.people[open.a] && took.effect?.leave !== 'a' ? [{ type: 'NOTE', who: open.a, text: say }] : []),
    ...(open.b != null && state.people[open.b] && took.effect?.leave !== 'b' ? [{ type: 'NOTE', who: open.b, text: say }] : []),
    ...(a.later && !other ? [{ type: 'ASK_LATER', item: { id: q.id, n, a: open.a ?? null, b: open.b ?? null, day: state.clock.day + a.later.days } }] : []),
    { type: 'ASK', question: null },
  ];
  return { ok: true, actions, say, went: other ? 'bad' : 'good', did: [Object.entries(a.cost || {}).map(([k, n]) => `−${n} ${k}.`).join(' '), tells(state, took.effect, open), a.later && !other ? 'You will hear more about it.' : ''].filter(Boolean).join(' ') };
}

/** The afternoon, or the evening if there was no chance before, that somebody comes to the edge of the screen. */
export function part(state) {
  const { day, shift } = state.clock, { open, last, asked } = state.questions;
  if ((shift !== 1 && shift !== 2) || open || day < Q.from || (last && day - last < Q.every)) return null;
  if (state.raids.coming || state.fight || state.door || state.lessons.last === day) return null;
  const rng = streamFor(state.meta.seed, 'question', day);
  const list = QUESTIONS.filter((q) => day >= (q.from || Q.from) && (!asked[q.id] || day - asked[q.id] >= Q.again) && (!q.when || q.when(state)));
  for (const q of rng.shuffle(list).sort((a, b) => (asked[a.id] ? 1 : 0) - (asked[b.id] ? 1 : 0))) {
    const who = whoFor(state, q, rng);
    if (q.who && (who.a == null || (q.who.startsWith?.('pair') && who.b == null))) continue;
    return { actions: [{ type: 'ASK', question: { id: q.id, day, ...who } }] };
  }
  return null;
}

/** What came of old answers; and somebody who has waited too long goes away. */
export function day(state) {
  const actions = [], news = [], { day } = state.clock, { open, later } = state.questions;
  if (open && (day - open.day >= Q.waits || (open.a != null && !state.people[open.a]))) actions.push({ type: 'ASK', question: null });
  const due = later.find((x) => day >= x.day);
  if (due) {
    actions.push({ type: 'LATER_DONE', item: due });
    const l = getQuestion(due.id)?.answers[due.n]?.later;
    if (l && (due.a == null || state.people[due.a])) {
      const rng = streamFor(state.meta.seed, 'later', due.id, day);
      actions.push(...effectActions(state, l.effect, due, rng));
      news.push({ kind: 'later', tone: l.tone || 'good', who: due.a != null ? [due.a] : [], text: [words(state, l.say, due), tells(state, l.effect, due)].filter(Boolean).join(' ') });
    }
  }
  return { actions, news };
}
