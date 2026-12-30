/**
 * comfort.js: how nice each Homes level is to live in, and how everybody feels.
 *
 * Comfort is a sum from 0 to 100, said in one word: Rough, Plain or Lovely. The
 * page of the level shows every line of it: what is near, what makes a noise,
 * and what is wrong everywhere. Somebody is as happy as their home is
 * comfortable, and the mood of the silo is the average of them all.
 */
import { BAL } from '../config/balance.js';
import { getRoom, aRoom, CHOICES } from '../data/rooms.js';
import { isOpenTo } from './build.js';
import { reckon, goShort } from './reckon.js';
import { legendHere } from './people.js';

const C = BAL.comfort, M = BAL.mood;
const clamp = (n) => Math.max(0, Math.min(100, Math.round(n)));

/** What everybody feels wherever they live: [{n, text}]. */
export function everywhere(state) {
  const out = [];
  // The more people go without, the worse it is for everybody.
  for (const [key, most, text] of [['food', C.hungry, 'Not enough to eat'], ['water', C.thirsty, 'Not enough water']]) {
    const n = state.short[key] && state.clock.day - state.short[key] >= BAL.people.hungryFrom ? goShort(state, key) : 0;
    if (n) out.push({ n: Math.min(C.little, Math.round(most * Math.min(1, n / reckon(state).people / C.worst))), text });
  }
  if (legendHere(state, 'cook')) out.push({ n: C.cook, text: 'The Cook’s suppers' });
  if (state.won.dogs) out.push({ n: BAL.places.dogs, text: 'Four dogs about the place' });
  let deaths = 0;
  for (const m of state.moods) { if (m.death) deaths += m.n; else out.push({ n: m.n, text: m.text }); }
  if (deaths) out.push({ n: Math.max(M.deathMost, deaths), text: 'People have died' });
  return out;
}

const memo = new WeakMap();
/**
 * {homes: Map of level name -> {value, why: [{n, text, room}]}, mood, word, happy, unhappy}
 * `room` is the place a line is about, when there is one.
 */
export function comforts(state) {
  const had = memo.get(state);
  if (had && state.rev != null && had.rev === state.rev) return had;
  const r = reckon(state), all = everywhere(state), homes = new Map();
  for (const h of r.homes) homes.set(h.id, comfortAt(state, h.floor, h.rank, all));
  let sum = r.homeless.length * C.homeless, happy = 0, unhappy = r.homeless.length;
  for (const [id, who] of r.living) {
    const { value } = homes.get(id);
    sum += value * who.length;
    if (value >= C.happy) happy += who.length; else if (value < C.unhappy) unhappy += who.length;
  }
  const mood = r.people ? Math.round(sum / r.people) : C.start;
  const out = { rev: state.rev, homes, mood, word: wordFor(mood), happy, unhappy, all };
  if (state.rev != null) memo.set(state, out);
  return out;
}

/** How much more so many people want of home than the first few did. Never so much that it makes Homes Rough, or anybody unhappy. */
export const biggerWish = (people) => -(C.big.findLast(([from]) => people >= from)?.[1] || 0);

/** Each step of it is said once, when it comes, and on a day with nothing else that is new: guide.js. */
export function wantMore(state) {
  const n = reckon(state).people, steps = C.big.map(([from]) => from).filter((from) => n >= from && !state.met[`wish_${from}`]);
  if (!steps.length || state.flags.newAt === state.clock.day) return null;
  return { actions: [...steps.map((from) => ({ type: 'MET', key: `wish_${from}` })), { type: 'FLAG', flags: { newAt: state.clock.day } }], news: [{ kind: 'wish', tone: 'close', who: [], text: `${steps.at(-1)} people make a big silo. Everybody wants a little more near home now.` }] };
}

/** What Homes on level `n` are like to live in, or would be: {value, word, why}. `all`: what is felt everywhere, and, as {type, n}, what will be near them soon. */
export function comfortAt(state, n, rank = 1, all = everywhere(state)) {
  const r = reckon(state), why = r.around(n, rank), loud = [...why, ...all.filter((x) => x.type)].reduce((k, x) => k + x.n, C.start) < C.rough; // nobody new moves in there, however good the suppers are: reckon.js
  if (r.dark.has(String(n))) why.push({ n: C.dark, text: 'No power', room: null });
  for (const x of all) if (x.n) why.push({ n: x.n, text: x.text, room: null });
  why.sort((a, b) => b.n - a.n);
  const sum = why.reduce((s, x) => s + x.n, C.start), wish = loud ? 0 : Math.min(biggerWish(r.people), Math.max(0, sum - C.rough));
  if (wish) why.push({ n: -wish, text: 'It is a big silo now. People want more near home.', room: null });
  const value = Math.min(clamp(sum - wish), loud ? C.rough - 1 : Infinity);
  return { value, word: homeWord(value), why };
}
/** Homes, in a word. */
export const homeWord = (n) => (n >= C.lovely ? 'Lovely' : n < C.rough ? 'Rough' : 'Plain');
/** People, in a word. */
export const wordFor = (n) => (n >= C.happy ? 'Happy' : n < C.unhappy ? 'Unhappy' : 'Fine');
/** The mood of the silo: {value, word, why}: what most people would say about it. */
export function moodOf(state) {
  const c = comforts(state), r = reckon(state), sums = new Map();
  for (const [id, who] of r.living) for (const w of c.homes.get(id).why) { const k = w.room ? getRoom(state.silo.rooms[w.room].type).name : w.text; const s = sums.get(k) || { n: 0, noise: w.n < 0 && !!w.room }; s.n += (w.n * who.length) / Math.max(1, r.people); sums.set(k, s); }
  const why = [...sums].map(([k, s]) => ({ n: Math.round(s.n), text: s.noise ? `Noise from the ${k}` : k })).filter((x) => x.n);
  if (r.homeless.length) why.push({ n: -Math.round((r.homeless.length * (C.start - C.homeless)) / r.people) || -1, text: `${r.homeless.length} without a bed` });
  return { value: c.mood, word: c.word, why: why.sort((a, b) => Math.abs(b.n) - Math.abs(a.n)) };
}

/**
 * What people would like, counted in people, what would please the most of them most first:
 * [{kind: 'near' | 'quiet' | 'better', type, n, text}]. Nothing here has to be
 * done, and nothing says where: that is the player's to decide.
 */
export function wants(state) {
  const r = reckon(state), n = new Map(CHOICES.filter((t) => getRoom(t).nice && isOpenTo(state, t)).map((t) => [t, 0]));
  let quiet = 0;
  for (const h of r.homes) {
    const who = r.living.get(h.id).length, near = r.reaching(h.floor);
    for (const t of n.keys()) if (!near[t]) n.set(t, n.get(t) + who);
    if (r.around(h.floor).some((x) => x.n < 0)) quiet += who;
  }
  const list = [...n].map(([type, k]) => ({ kind: 'near', type, n: k, text: `${k === 1 ? '1 wants' : `${k} want`} ${aRoom(type)} near home.` }));
  if (quiet) list.push({ kind: 'quiet', type: null, n: quiet, text: `${quiet === 1 ? '1 wants' : `${quiet} want`} it quieter at home.` });
  const good = (x) => x.n * (x.type ? getRoom(x.type).nice[0] : -C.noise);
  return list.filter((x) => x.n).sort((a, b) => good(b) - good(a));
}
