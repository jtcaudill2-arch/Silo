/**
 * questions.js: who wants a word, what the answers cost, and what comes of it.
 *
 * An effect is plain data, so the button can say what it costs and a test can
 * read every one of them:
 *   stores {scrap: 5}  mood [n, why, days]   join n   leave 'a'   hurt 'a'
 *   heal 'a'   liking [siloId, n]   note 'text' on their page   talent 'science' (for a)
 *   star 'a'  one more    cousin 'radio' | 'raid'  how the one who is asked for gets here
 * Amounts of scrap grow with the silo. Nobody comes to live here without a bed.
 * A question may be about another silo, `open.silo`: then liking ['silo', n] is
 * theirs, and whoever joins with `came: true` is from there.
 */
import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { QUESTIONS, getQuestion } from '../data/questions.js';
import { reckon, canCome, bedDays } from './reckon.js';
import { TALENTS } from '../data/rooms.js';
import { getSilo, theSilo } from '../data/silos.js';
import { everybody, isChild, makeGroup, freePeople, apart } from './people.js';
import { like } from './rivals.js';
import { setOut } from './guests.js';
import { raidToday } from './raids.js';

const Q = BAL.questions;
/** An amount as big as this silo is: {scrap: 60} of {scrap: 15} with four times as many people. No more goes than there is. */
function sized(state, amounts, have = state.stores.scrap) {
  const by = Math.max(1, reckon(state).people / Q.size), big = (n) => (by > 1 ? Math.round((n * by) / 5) * 5 || Math.sign(n) * 5 : n);
  return Object.fromEntries(Object.entries(amounts || {}).map(([k, n]) => [k, Math.max(big(n), -Math.floor(have))]).filter(([, n]) => n));
}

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
  const who = (id) => state.people[id] || state.graves.find((g) => g.id === id), [a, b] = [who(open.a), who(open.b)], [one, other] = a && b ? apart([a, b].map((p) => ({ lastName: p.name?.split(' ').at(-1), ...p }))) : [a?.firstName, b?.firstName];
  const home = state.people[open.a]?.came ?? open.silo;
  return text.replace(/\{a\}/g, one || 'Somebody').replace(/\{b\}/g, other || 'Somebody').replace(/\{silo\}/g, () => theSilo(open.silo)).replace(/\{Silo\}/g, () => getSilo(open.silo).name).replace(/\{home\}/g, () => theSilo(home));
}

/** The question that is waiting, ready to show: {id, a, b, text, answers:[{label, cost, risk, ok, why}]}. */
export function waiting(state) {
  const open = state.questions.open, q = open && getQuestion(open.id);
  if (!q) return null;
  return {
    ...open, icon: q.icon || null, text: words(state, q.text, open),
    answers: q.answers.map((a) => {
      const cost = a.cost ? sized(state, a.cost, 0) : null, short = Object.entries(cost || {}).find(([k, n]) => state.stores[k] < n);
      const why = short ? `You have ${Math.floor(state.stores[short[0]])} ${short[0]}.` : a.effect?.join > canCome(state) ? 'There is no bed for them.' : a.unless?.(state, open) || '';
      return { label: words(state, a.label, open), cost, risk: a.risk?.in10 || 0, does: tells(state, a.effect, open), later: !!a.later, ok: !why, why };
    }),
  };
}

/** Which silo an effect is about. */
const likes = (effect, open) => (effect.liking?.[0] === 'silo' ? open.silo : effect.liking?.[0]);

/** Turn an effect into actions. */
function effectActions(state, effect, open, rng, have) {
  if (!effect) return [];
  const out = [], id = (k) => open[k];
  if (effect.stores) out.push({ type: 'STORES', add: sized(state, effect.stores, have) });
  if (effect.mood) out.push({ type: 'MOOD', n: effect.mood[0], text: effect.mood[1], days: effect.mood[2] });
  const from = effect.came ? open.silo : null;
  if (effect.join) out.push({ type: 'JOIN', people: makeGroup(state, rng, effect.join, { came: from }), how: words(state, effect.how || 'You said yes.', open) }, ...(from ? [{ type: 'SILO', id: from, patch: { gone: state.silos[from].gone + effect.join } }] : []));
  if (effect.star && state.people[id(effect.star)]) out.push({ type: 'PERSON', id: id(effect.star), patch: { stars: Math.min(5, state.people[id(effect.star)].stars + 1), learned: 0 } });
  if (effect.cousin && state.people[open.a]) out.push(effect.cousin === 'radio' ? setOut(state, 'radio', state.people[open.a].came, 1, BAL.silos.invite.days, open.a) : { type: 'FLAG', flags: { cousin: { silo: state.people[open.a].came, of: open.a } } });
  if (effect.leave && state.people[id(effect.leave)] && !state.people[id(effect.leave)].legend) out.push({ type: 'LEAVE', who: id(effect.leave) });
  if (effect.hurt && state.people[id(effect.hurt)]) out.push({ type: 'HURT', who: id(effect.hurt), days: bedDays(state) });
  if (effect.heal && state.people[id(effect.heal)]) out.push({ type: 'HEAL', who: id(effect.heal), by: Infinity });
  if (effect.talent && state.people[open.a]) out.push({ type: 'PERSON', id: open.a, patch: { talent: effect.talent, ...(isChild(state.people[open.a]) ? { taught: true } : {}) } }); // a child who has learned a trade keeps it
  const them = likes(effect, open);
  if (them && state.silos[them]) out.push(like(state, them, effect.liking[1]));
  if (effect.note && state.people[open.a]) out.push({ type: 'NOTE', who: open.a, text: words(state, effect.note, open) });
  return out;
}

/** What an effect does, in the fewest words: "+20 scrap. People are happier for 3 days." */
export function tells(state, effect, open, have) {
  if (!effect) return '';
  const name = (id) => words(state, `{${id}}`, open), days = (n) => `${n} ${n === 1 ? 'day' : 'days'}`, out = [];
  for (const [k, n] of Object.entries(sized(state, effect.stores, have))) out.push(n < 0 ? `−${-n} ${k}.` : `+${n} ${k}.`);
  if (effect.mood) out.push(`People are ${Math.abs(effect.mood[0]) < Q.little ? 'a little ' : ''}${effect.mood[0] > 0 ? 'happier' : 'less happy'} for ${days(effect.mood[2])}.`);
  if (effect.join) out.push(effect.join === 1 ? 'One more person lives here.' : `${effect.join} more people live here.`);
  if (effect.leave) out.push(`${name(effect.leave)} leaves.`);
  if (effect.hurt) out.push(`${name(effect.hurt)} is hurt for ${days(bedDays(state))}.`);
  if (effect.heal) out.push(`${name(effect.heal)} is well again.`);
  if (effect.talent) out.push(`${name('a')} is ${TALENTS[effect.talent].good.toLowerCase()} now.`);
  if (effect.star) out.push(`${name(effect.star)} has one more star.`);
  if (effect.cousin) out.push(effect.cousin === 'radio' ? `They are here in ${days(BAL.silos.invite.days)}.` : 'They come home with the next squad that wins there.');
  if (effect.liking) out.push(`${getSilo(likes(effect, open)).name} likes you ${Math.abs(effect.liking[1]) < BAL.silos.gift ? 'a little ' : ''}${effect.liking[1] > 0 ? 'more' : 'less'}.`);
  return out.join(' ');
}

/** The player has answered: {ok, actions, say, went}. */
export function answer(state, n) {
  const open = state.questions.open, q = open && getQuestion(open.id), a = q?.answers[n], shown = waiting(state)?.answers[n];
  if (!shown?.ok) return { ok: false, why: shown?.why || 'Nobody is asking.', actions: [], say: '' };
  const rng = streamFor(state.meta.seed, 'answer', q.id, open.day, n);
  const other = a.risk && rng.chance(a.risk.in10 / 10) ? a.risk : null, took = other || a;
  const say = words(state, took.say, open), have = state.stores.scrap - (shown.cost?.scrap || 0);
  const actions = [
    ...(shown.cost ? [{ type: 'STORES', add: Object.fromEntries(Object.entries(shown.cost).map(([k, v]) => [k, -v])) }] : []),
    ...effectActions(state, took.effect, open, rng, have),
    ...(open.a != null && state.people[open.a] && took.effect?.leave !== 'a' ? [{ type: 'NOTE', who: open.a, text: say }] : []),
    ...(open.b != null && state.people[open.b] && took.effect?.leave !== 'b' ? [{ type: 'NOTE', who: open.b, text: say }] : []),
    ...(a.later && !other ? [{ type: 'ASK_LATER', item: { id: q.id, n, a: open.a ?? null, b: open.b ?? null, silo: open.silo ?? null, day: state.clock.day + a.later.days } }] : []),
    { type: 'ASK', question: null },
  ];
  return { ok: true, actions, say, went: other ? 'bad' : 'good', did: [Object.entries(shown.cost || {}).map(([k, n]) => `−${n} ${k}.`).join(' '), tells(state, took.effect, open, have), a.later && !other ? 'You will hear more about it.' : ''].filter(Boolean).join(' ') };
}

/** The afternoon, or the evening if there was no chance before, that somebody comes to the edge of the screen. */
export function part(state) {
  const { day, shift } = state.clock, { open, last, asked } = state.questions;
  if ((shift !== 1 && shift !== 2) || open || day < Q.from || (last && day - last < Q.every)) return null;
  if (raidToday(state) || state.fight || state.door || state.group || !state.guide.done || state.flags.newAt === day) return null; // enough for one day
  const rng = streamFor(state.meta.seed, 'question', day);
  const list = QUESTIONS.filter((q) => day >= (q.from || Q.from) && (!asked[q.id] || day - asked[q.id] >= Q.again) && (!q.when || q.when(state)));
  // Those nobody has asked yet first, and of these the ones about something that has just happened.
  for (const q of rng.shuffle(list).sort((a, b) => (asked[a.id] ? 2 : a.soon ? 0 : 1) - (asked[b.id] ? 2 : b.soon ? 0 : 1))) {
    const who = whoFor(state, q, rng), silo = q.silo ? q.silo(state, rng) : null;
    if ((q.who && (who.a == null || (q.who.startsWith?.('pair') && who.b == null))) || (q.silo && silo == null)) continue;
    return { actions: [{ type: 'ASK', question: { id: q.id, day, ...who, ...(silo == null ? {} : { silo }) } }] };
  }
  return null;
}

/** What came of old answers; and somebody who has waited too long goes away. */
export function day(state) {
  const actions = [], news = [], { day } = state.clock, { open, later } = state.questions;
  if (open && day - open.day >= Q.waits) actions.push({ type: 'ASK', question: null });
  const due = later.find((x) => day >= x.day);
  if (due) {
    actions.push({ type: 'LATER_DONE', item: due });
    const l = getQuestion(due.id)?.answers[due.n]?.later;
    if (l && (due.a == null || state.people[due.a])) {
      const rng = streamFor(state.meta.seed, 'later', due.id, day), full = l.effect?.join > canCome(state), effect = full ? null : l.effect;
      actions.push(...effectActions(state, effect, due, rng));
      news.push({ kind: 'later', tone: 'good', who: due.a != null ? [due.a] : [], text: [words(state, l.say, due), full ? 'There was no bed for them, and they went on.' : tells(state, effect, due)].filter(Boolean).join(' ') });
    }
  }
  return { actions, news };
}
