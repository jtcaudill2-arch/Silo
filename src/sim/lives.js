/**
 * lives.js: what happens to people while the clock runs. They get better at
 * what they do, children grow, couples start families, and people come to the
 * door. Every step runs once in each part of the day and gives back
 * {actions, news}; news is {kind, tone, text, who:[ids], goes}, and `goes` has
 * core/game.js add where they went to work.
 */
import { BAL, TIME } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { getRoom, TALENTS } from '../data/rooms.js';
import { LEGENDS, getLegend, isMet, isReady, legendName } from '../data/legends.js';
import { reckon, moodOf, isRunning, placesIn, inUse } from './reckon.js';
import { everybody, isChild, canWork, makePerson, firstNames, nameOf, legendHere } from './people.js';

const P = BAL.people, W = BAL.work, L = BAL.legends;
const STEP = 1 / TIME.cyclesPerDay;
const dice = (state, what) => streamFor(state.meta.seed, what, state.clock.cycle);

// ------------------------------------------------------------ getting better ---

/** Days at their own trade that the next star takes, or null with all five. */
export const daysToNext = (p) => W.starDays[p.stars - 1] ?? null;
/** At their own trade, so that today counts. A trip outside does; a day in bed or at home does not. */
export function learning(state, p) {
  const room = state.silo.rooms[p.room];
  return p.stars < 5 && !!room && !p.hurt && !p.home && !isChild(p) && getRoom(room.type).talent === p.talent && (!!p.out || isRunning(state, room));
}

export function learn(state) {
  const actions = [], news = [];
  for (const p of everybody(state)) {
    if (!learning(state, p)) continue;
    const learned = p.learned + STEP;
    if (learned < daysToNext(p)) { actions.push({ type: 'PERSON', id: p.id, patch: { learned } }); continue; }
    const stars = p.stars + 1, first = stars === 5 && p.born && !isMet(state, getLegend('own')) && !actions.some((a) => a.type === 'FLAG');
    actions.push({ type: 'PERSON', id: p.id, patch: { stars, learned: 0, ...(first ? { legend: 'own' } : {}) } });
    if (first) {
      actions.push({ type: 'FLAG', flags: { legend_own: state.clock.day } }, { type: 'NOTE', who: p.id, text: 'Five stars, and born here. Nobody had done both.' });
      news.push({ kind: 'legend', tone: 'good', who: [p.id], text: `${nameOf(p)} was born here and has 5 stars: the First of Ours. ${getLegend('own').power}` });
    } else news.push({ kind: 'star', stars, tone: 'good', who: [p.id], text: `${p.firstName} has ${stars} stars now.` });
  }
  return { actions, news };
}

// ----------------------------------------------------------------- children ---

export const parentsOf = (state, p) => Object.entries(p.bonds).filter(([, k]) => k === 'parent').map(([id]) => state.people[id]).filter(Boolean);

/** Whose trade a child will take up and how good they will start: the parent with more stars, or the one the player picked. One who has been taught a trade keeps that. {who, talent, stars} */
export function takesAfter(state, p) {
  const list = parentsOf(state, p).sort((a, b) => b.stars - a.stars || a.id - b.id), who = list.find((x) => x.id === p.after) || list[0] || null;
  const own = p.taught && !p.after;
  return { who: own ? null : who, talent: who && !own ? who.talent : p.talent, stars: Math.min(5, (who ? Math.ceil(who.stars / 2) : 1) + (legendHere(state, 'teacher') ? 1 : 0)) };
}
/** The child takes after this parent instead. */
export const takeAfter = (state, child, parent) => ({ ok: parentsOf(state, state.people[child]).some((p) => p.id === parent), cost: 0, why: '', actions: [{ type: 'PERSON', id: child, patch: { after: parent } }] });

const yearsAPart = (state) => P.worksFrom / (P.grownIn - (legendHere(state, 'own') ? P.grownSooner : 0));
/** Parts of a day, and so minutes, until a child starts work. */
export const partsToGrow = (state, p) => Math.ceil((P.worksFrom - p.age) / yearsAPart(state) - 1e-6);

export function grow(state) {
  const actions = [], news = [], more = yearsAPart(state);
  for (const p of everybody(state)) {
    if (!isChild(p)) continue;
    if (p.age + more < P.worksFrom - 1e-6) { actions.push({ type: 'PERSON', id: p.id, patch: { age: p.age + more } }); continue; }
    const t = takesAfter(state, p), like = t.who ? `, like ${t.who.firstName}` : '';
    actions.push({ type: 'PERSON', id: p.id, patch: { age: P.grownAge, talent: t.talent, stars: t.stars, learned: 0, grown: state.clock.day } }, { type: 'NOTE', who: p.id, text: `Grew up. ${TALENTS[t.talent].good}${like}.` }, { type: 'STAT', key: 'grown' });
    if (p.born) actions.push({ type: 'STAT', key: 'raised' });
    news.push({ kind: 'grown', tone: 'good', goes: true, who: [p.id], text: `${p.firstName} has grown up. ${TALENTS[t.talent].good}${like}.` });
  }
  return { actions, news };
}

// ----------------------------------------------------------------- families ---

const partnerOf = (state, p) => { const id = Object.keys(p.bonds).find((k) => p.bonds[k] === 'partner' && state.people[k]); return id ? state.people[id] : null; };

/** Every couple in the silo, and what stands in the way of a family today: [{a, b, why}], the ready ones first. */
export function couples(state) {
  const out = [];
  for (const a of everybody(state)) {
    const b = partnerOf(state, a);
    if (!b || a.id > b.id || isChild(a) || isChild(b)) continue;
    const kids = Object.keys(a.bonds).filter((id) => a.bonds[id] === 'child' && b.bonds[id] === 'child' && state.people[id]).map((id) => state.people[id]), small = kids.find(isChild);
    const away = [a, b].find((p) => !canWork(p));
    const why = a.home ? 'At home today.' : away ? `${away.firstName} is ${away.hurt ? 'hurt' : 'outside'}.` : small ? `${small.firstName} is still small.` : kids.filter((c) => c.born).length >= P.childrenEach ? 'They have two children.' : '';
    out.push({ a, b, why });
  }
  return out.sort((x, y) => !!x.why - !!y.why || y.a.stars + y.b.stars - x.a.stars - x.b.stars || x.a.id - y.a.id);
}
export const readyCouples = (state) => couples(state).filter((c) => !c.why).map((c) => [c.a, c.b]);

/** What a child of theirs would be: {talent, stars, who}. */
export const childOf = (state, a, b) => takesAfter({ ...state, people: state.people }, { bonds: { [a.id]: 'parent', [b.id]: 'parent' }, after: null, talent: a.talent });

/** Give a couple a day at home. The baby comes at the end of it. */
export function startFamily(state, a, b) {
  const no = (why) => ({ ok: false, cost: 0, why, actions: [] });
  const c = couples(state).find((x) => x.a.id === a && x.b.id === b);
  if (!c) return no('They are not a couple.');
  if (c.why) return no(c.why);
  if (state.families.length >= P.atHome) { const at = state.families[0]; return no(`${[at.a, at.b].map((id) => state.people[id]?.firstName).filter(Boolean).join(' and ')} are at home today.`); }
  if (reckon(state).freeBeds <= 0) return no('Every bed is taken. A baby needs one.');
  return { ok: true, cost: 0, why: '', actions: [{ type: 'FAMILY', a, b, until: state.clock.cycle + P.homeFor }, { type: 'STAT', key: 'families' }] };
}

export function births(state) {
  const actions = [], news = [], taken = firstNames(state);
  let next = state.nextPerson;
  for (const f of state.families) {
    if (state.clock.cycle < f.until) continue;
    const parents = [f.a, f.b].map((id) => state.people[id]).filter(Boolean);
    actions.push({ type: 'FAMILY_DONE', family: f });
    if (!parents.length) continue;
    const kin = [f.a, f.b, ...parents.flatMap((p) => p.kin.slice(0, 2))];
    const baby = makePerson(streamFor(state.meta.seed, 'baby', next), next++, { age: 0, lastName: parents[0].lastName, kin, day: state.clock.day, taken });
    baby.born = true;
    taken.add(baby.firstName);
    const names = parents.map((p) => p.firstName).join(' and ');
    actions.push({ type: 'JOIN', people: [baby], how: `Born on day ${state.clock.day} to ${names}.` }, ...parents.map((p) => ({ type: 'BOND', a: p.id, b: baby.id, kind: 'child', back: 'parent' })));
    news.push({ kind: 'born', tone: 'good', who: [baby.id], text: `${names} ${parents.length > 1 ? 'have' : 'has'} a baby: ${baby.firstName}.` });
  }
  return { actions, news };
}

/** As far as a grandparent they share. Two people who came here with one name may be related too. */
export const related = (a, b) => a.lastName === b.lastName || [a.id, ...a.kin].some((id) => id === b.id || b.kin.includes(id));
/** Every few evenings, two single people who work in the same room may fall for each other. */
export function pairUp(state) {
  const { day, shift } = state.clock;
  if (shift !== 2 || day % P.pairEvery) return null;
  const pairs = [], single = (p) => p && canWork(p) && !(p.legend && p.legend !== 'own') && !partnerOf(state, p) && day - (p.grown || p.joined) >= P.pairAfter;
  for (const room of Object.values(state.silo.rooms)) {
    const here = room.staff.map((id) => state.people[id]).filter(single);
    here.forEach((a, i) => { for (const b of here.slice(i + 1)) if (!related(a, b)) pairs.push([a, b, getRoom(room.type).name]); });
  }
  const got = dice(state, 'pair').pick(pairs);
  if (!got) return null;
  const [a, b, where] = got;
  return {
    actions: [{ type: 'BOND', a: a.id, b: b.id, kind: 'partner' }, { type: 'NOTE', who: a.id, text: `Fell for ${b.firstName} in the ${where}.` }, { type: 'NOTE', who: b.id, text: `Fell for ${a.firstName} in the ${where}.` }],
    news: [{ kind: 'pair', tone: 'good', who: [a.id, b.id], text: `${a.firstName} and ${b.firstName} are a couple now.` }],
  };
}

// -------------------------------------------------------------- the door ---

/** They come in the last part of the day. Babies and children mostly come in the first, and not everything should happen at once. */
const EVENING = TIME.cyclesPerDay - 1;
/** Days between one newcomer and the next. */
export const visitDays = (state) => (Object.values(state.silo.rooms).some((r) => r.type === 'radio_room' && isRunning(state, r)) ? P.visitRadio : P.visitEvery);

/** Why nobody new is coming, or ''. */
export function nobodyComes(state) {
  const r = reckon(state);
  if (r.freeBeds <= 0) return 'Nobody comes while every bed is taken.';
  for (const key of ['food', 'water']) if (r[key].net < P.visitSpare) return `Nobody comes while there is no ${key} to spare.`;
  if (r.spare < 0) return 'Nobody comes while the power is short.';
  if (moodOf(state).word === 'Unhappy') return 'Nobody comes to an unhappy silo.';
  return '';
}
/** Parts of a day until the next newcomer, if nothing changes. */
export function nextVisit(state) {
  const { day, shift } = state.clock, every = visitDays(state);
  return (day % every || shift >= EVENING ? every - (day % every) : 0) * TIME.cyclesPerDay + EVENING - shift;
}

/** What somebody new is likely to be good at: whatever the silo has places for and nobody good to put in them. */
function wantedTrade(state, rng) {
  const r = reckon(state), enough = { hydroponics: r.food.net > P.wantedTo, water_reclaimer: r.water.net > P.wantedTo, generator_hall: r.spare > P.wantedTo };
  const want = Object.fromEntries(Object.keys(TALENTS).map((t) => [t, P.wanted.none]));
  for (const x of Object.values(state.silo.rooms)) {
    const def = getRoom(x.type);
    if (!def.crew || !inUse(state, x) || enough[x.type]) continue;
    want[def.talent] = Math.max(want[def.talent], P.wanted.some) + P.wanted.place * (placesIn(x) - x.staff.filter((id) => state.people[id]?.talent === def.talent).length);
  }
  return rng.weighted(Object.keys(want), (t) => want[t]);
}

/** Somebody walks in, takes a bed, and finds something to do. */
export function visitors(state) {
  if (state.clock.shift !== EVENING || state.clock.day % visitDays(state) || !state.lessons.done.beds || nobodyComes(state)) return null;
  const rng = dice(state, 'visitor'), stars = rng.weighted(P.visitorStars, (x) => x[1])[0] + (moodOf(state).word === 'Happy' ? 1 : 0) + (legendHere(state, 'voice') ? 1 : 0);
  const p = makePerson(rng, state.nextPerson, { age: rng.float(...P.visitorAge), day: state.clock.day, taken: firstNames(state), talent: wantedTrade(state, rng), stars });
  return { actions: [{ type: 'JOIN', people: [p], how: 'Came to the door and asked if there was a bed.' }], news: [{ kind: 'visitor', tone: 'good', goes: true, who: [p.id], text: `${nameOf(p)} came in.` }] };
}

/** One of the twelve as a person: for the picture at the door, and to let in. */
export function legendAs(state, id) {
  const l = getLegend(id), p = makePerson(streamFor(state.meta.seed, 'legend', id), state.nextPerson, { age: l.age, gender: l.gender, lastName: l.lastName, talent: l.talent, stars: 5, day: state.clock.day });
  return { ...p, firstName: l.firstName, legend: id };
}
/** Whoever is waiting at the door: {legend, person, since, until} or null. */
export const atDoor = (state) => (state.door ? { ...state.door, legend: getLegend(state.door.id), person: legendAs(state, state.door.id) } : null);

export function letIn(state) {
  const d = atDoor(state);
  if (!d) return { ok: false, cost: 0, why: 'Nobody is there.', actions: [], who: null };
  return { ok: true, cost: 0, why: '', who: d.person, actions: [{ type: 'JOIN', people: [d.person], how: 'Came to the door, and stayed.' }, { type: 'FLAG', flags: { [`legend_${d.id}`]: state.clock.day, legendAt: state.clock.day } }, { type: 'DOOR', door: null }] };
}

/** The first of the twelve whose time has come, one at a time and some days apart. They wait to be met, and then come in by themselves. */
export function legends(state) {
  const { cycle, day, shift } = state.clock;
  if (state.door) {
    if (cycle < state.door.until && !state.raids.coming) return null;
    const d = atDoor(state), l = getLegend(d.id);
    return { actions: letIn(state).actions, news: [{ kind: 'came', tone: 'good', who: [d.person.id], text: `${legendName(l)}, came in. ${l.power}` }] };
  }
  if (shift !== 1 || state.raids.coming || reckon(state).freeBeds <= 0 || day - (state.flags.legendAt || 0) < L.gap) return null;
  const l = LEGENDS.find((x) => !x.own && !isMet(state, x) && isReady(state, x));
  if (!l) return null;
  return { actions: [{ type: 'DOOR', door: { id: l.id, since: cycle, until: cycle + L.waits } }], news: [{ kind: 'legend', tone: 'good', who: [], text: `${legendName(l)}, is at your door.` }] };
}

/** Days the silo has been happy in a row, for the Cook. */
export function happyDays(state) {
  if (state.clock.shift) return null;
  const n = state.stats.happyDays || 0, add = moodOf(state).word === 'Happy' ? 1 : -n;
  return add ? { actions: [{ type: 'STAT', key: 'happyDays', add }] } : null;
}

// ------------------------------------------------------------- what is next ---

const FIRST = ['raid', 'legend', 'grown', 'born', 'visitor', 'star', 'home', 'door', 'well', 'room'];
/**
 * What is certain to happen, soonest first: [{kind, parts, text, who, floor, room}].
 * "Skip ahead" says the first and stops there; Today shows the first few.
 */
export function nextThings(state) {
  const { cycle, day, shift } = state.clock, r = reckon(state), out = [], people = state.people;
  const add = (kind, parts, text, more = {}) => out.push({ kind, parts: Math.max(1, Math.ceil(parts - 1e-6)), text, who: null, ...more });
  const from = (d, s) => (d - day) * TIME.cyclesPerDay + s - shift; // parts until part `s` of day `d`
  for (const f of state.families) add('born', f.until - cycle, `A baby for ${[f.a, f.b].map((id) => people[id]?.firstName).filter(Boolean).join(' and ')}`, { who: f.a });
  for (const p of everybody(state)) {
    if (isChild(p)) add('grown', partsToGrow(state, p), `${p.firstName} grows up`, { who: p.id });
    else if (p.hurt && state.stores.medicine > 0) add('well', from(day + (legendHere(state, 'surgeon') ? 1 : Math.ceil(p.hurt)), 0), `${p.firstName} is up again`, { who: p.id });
    else if (p.stars >= 2 && learning(state, p)) add('star', (daysToNext(p) - p.learned) / STEP, `${p.firstName} earns a star`, { who: p.id });
  }
  for (const t of state.trips) add('home', from(t.back, 0), 'A squad comes home', { who: t.who[0] ?? null });
  if (state.silo.digging) add('door', state.silo.digging.until - cycle, `Level ${state.silo.digging.floor} opens`, { floor: state.silo.digging.floor });
  for (const x of Object.values(state.silo.rooms)) if (x.busyUntil > cycle) add('room', x.busyUntil - cycle, `The ${getRoom(x.type).name} is ready`, { room: x.id });
  if (state.raids.coming) add('raid', from(state.raids.coming.day, 2), 'Raiders at the door');
  if (state.door) add('legend', state.door.until - cycle, `${getLegend(state.door.id).firstName} comes in`);
  if (state.lessons.done.beds && !nobodyComes(state) && r) add('visitor', nextVisit(state), 'Somebody at the door');
  return out.sort((a, b) => a.parts - b.parts || FIRST.indexOf(a.kind) - FIRST.indexOf(b.kind));
}

/** In this order. A baby is born after the others have grown, so that it is not a year old at once, and before beds are counted for anybody else. */
export const LIVES = [grow, births, learn, pairUp, happyDays, visitors, legends];
