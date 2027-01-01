/**
 * lives.js: what happens to people while the clock runs. They get better at
 * what they do, meet somebody, have children, the children grow up, and the old
 * rest and die in their time. Nobody is told to do any of it: the player makes
 * the places where it happens. Every step gives back {actions, news}; news is
 * {kind, tone, text, who: [ids]}, and `today: true` when it only stands in Today.
 */
import { BAL, TIME } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { getRoom, theRoom, aRoom, isOrAre, TALENTS, CHOICES } from '../data/rooms.js';
import { LEGENDS, getLegend, isMet, isReady, legendName } from '../data/legends.js';
import { GEAR, getTreasure } from '../data/treasures.js';
import { theSilo } from '../data/silos.js';
import { reckon, canBeBorn, isRunning, anyRunning, bedsIn } from './reckon.js';
import { comforts } from './comfort.js';
import { canFeed } from './hands.js';
import { everybody, isChild, isOld, canWork, makePerson, firstNames, call, apart, named, nameOf, legendHere, partnerOf, parentsOf, childrenOf, related } from './people.js';
import { groupNext } from './groups.js';
import { raidToday } from './raids.js';
import { upper, low, squadName } from './fights.js';
import { homeAt } from './outside.js';
import { lineRuns, peopleBy, couldLeave, gateOn } from './guests.js';
import { treasureOf } from './treasure.js';
import { word } from './film.js';

const P = BAL.people, W = BAL.work, L = BAL.legends;
const STEP = 1 / TIME.cyclesPerDay;
const dice = (state, what) => streamFor(state.meta.seed, what, state.clock.cycle);
const EVENING = 2;

// ------------------------------------------------------------ getting better ---

/** Days at their own trade that the next star takes, or null with all five. */
export const daysToNext = (p) => W.starDays[p.stars - 1] ?? null;
/** At their own trade, so that today counts. A trip outside does; a day in bed does not. */
export function learning(state, p) {
  const room = state.silo.rooms[p.room];
  return p.stars < 5 && !!room && !p.hurt && !isChild(p) && getRoom(room.type).talent === p.talent && (!!p.out || isRunning(state, room));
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

/** Is there a School open near where this child lives? It is the day they grow up that counts. */
export const atSchool = (state, p) => { const home = state.silo.rooms[p.home]; return !!home && !!reckon(state).reaching(home.floor).schoolhouse; };

/** Whose trade a child will take up and how good they will start: the parent with more stars, and one more with a School or the Teacher. {who, talent, stars} */
export function takesAfter(state, p) {
  const who = parentsOf(state, p).sort((a, b) => b.stars - a.stars || a.id - b.id)[0] || null, own = p.taught;
  return { who: own ? null : who, talent: who && !own ? who.talent : p.talent, stars: Math.min(5, (who ? Math.ceil(who.stars / 2) : 1) + (atSchool(state, p) ? 1 : 0) + (legendHere(state, 'teacher') ? 1 : 0)) };
}

const yearsAPart = (state) => P.worksFrom / (P.grownIn - (legendHere(state, 'own') ? P.grownSooner : 0));
/** Parts of a day until a child starts work. */
export const partsToGrow = (state, p) => Math.ceil((P.worksFrom - p.age) / yearsAPart(state) - 1e-6);

export function grow(state) {
  const actions = [], news = [], more = yearsAPart(state);
  for (const p of everybody(state)) {
    if (!isChild(p)) continue;
    if (p.age + more < P.worksFrom - 1e-6) { actions.push({ type: 'PERSON', id: p.id, patch: { age: p.age + more } }); continue; }
    const t = takesAfter(state, p), like = t.who ? `, like ${apart([p, t.who])[1]}` : '', school = atSchool(state, p);
    actions.push({ type: 'PERSON', id: p.id, patch: { age: P.grownAge, talent: t.talent, stars: t.stars, learned: 0, grown: state.clock.day, ...(school ? { educated: true } : {}) } }, { type: 'NOTE', who: p.id, text: `Grew up${school ? ', and went to School' : ''}. ${TALENTS[t.talent].good}${like}.` });
    if (p.born) actions.push({ type: 'STAT', key: 'raised' });
    news.push({ kind: 'grown', tone: 'good', who: [p.id], text: `${p.firstName} has grown up${school ? ', and is educated' : ''}. ${TALENTS[t.talent].good}${like}.` });
  }
  return { actions, news };
}

// -------------------------------------------------------------- growing old ---

const share = (age) => P.dies.reduce((n, [from, k]) => (age >= from ? k : n), 0);
/** Who is told at once and not only in Today: the first few of all, whoever was here at the start, and whoever the player had given their place. */
const dear = (state, p, told) => told < P.told || p.joined <= 1 || p.pin;

/** Each morning the grown-ups are a little older. From seventy on they rest. */
export function ageing(state) {
  const actions = [], more = TIME.cyclesPerDay / P.yearIn;
  for (const p of everybody(state)) if (!isChild(p)) actions.push({ type: 'PERSON', id: p.id, patch: { age: p.age + more } });
  return { actions };
}
/** Whoever is old enough puts their work down, as soon as they are at home. */
export function rest(state) {
  const actions = [], news = [];
  for (const p of everybody(state)) {
    if (!isOld(p) || p.out || p.room == null) continue;
    actions.push({ type: 'UNPLACE', who: p.id }, ...(p.pin ? [{ type: 'PERSON', id: p.id, patch: { pin: true } }] : []), { type: 'NOTE', who: p.id, text: 'Put down the work, and rests now.' }); // the pin stays: somebody the player chose is not forgotten (dear)
    news.push({ kind: 'rests', tone: 'good', who: [p.id], today: true, text: `${p.firstName} has worked enough, and rests now.` });
  }
  return { actions, news };
}

/** "They leave two children and a grandchild." */
function leaves(state, p) {
  const kids = childrenOf(state, p), grand = new Set(kids.flatMap((c) => childrenOf(state, c)).map((c) => c.id)).size, them = partnerOf(state, p), count = (n, one, many) => (n === 1 ? `a ${one}` : `${word(n)} ${many}`);
  const list = [them && them.firstName, kids.length && count(kids.length, 'child', 'children'), grand && count(grand, 'grandchild', 'grandchildren')].filter(Boolean);
  return list.length ? ` They leave ${named(list, 3)}.` : '';
}

/** Those with a lamp at their door today, as they stand in state.graves: they died of old age in the night, and lived on `floor`. */
export const lamps = (state) => state.graves.filter((g) => g.old && g.day === state.clock.day);

/** In the night, and never more than a few of them in one. Nobody is unhappy about it: it was their time. */
export function oldAge(state) {
  const rng = dice(state, 'old age'), actions = [], news = [];
  let told = state.stats.aged;
  const go = everybody(state).filter((p) => !p.out && share(p.age) && rng.chance(share(p.age))).sort((a, b) => b.age - a.age).slice(0, P.diesMost);
  for (const p of go) {
    const loud = dear(state, p, told++);
    actions.push({ type: 'DIE', who: p.id, cause: 'Died of old age', old: true });
    news.push({ kind: 'old', tone: 'close', who: [p.id], floor: state.silo.rooms[p.home]?.floor ?? null, ...(loud ? { name: nameOf(p), age: Math.floor(p.age) } : { today: true }), text: `${nameOf(p)} died in the night, of old age.${leaves(state, p)}` });
  }
  return { actions, news };
}

// ----------------------------------------------------------------- families ---

/**
 * How likely a couple is to have a baby in this part of the day: {chance, why}.
 * `why` is what stands in the way. In better Homes more of them do; and after
 * somebody has died of old age it is soon, for one couple, whoever it is.
 */
export function hopes(state, a, b) {
  const kids = Object.keys(a.bonds).filter((id) => a.bonds[id] === 'child' && b.bonds[id] === 'child' && state.people[id]).map((id) => state.people[id]);
  const no = (why) => ({ chance: 0, why });
  if (!state.silo.rooms[a.home] || a.home !== b.home) return no('They need a home together.');
  if (reckon(state).people >= P.full) return no('The silo is full.');
  if (reckon(state).freeBeds <= 0) return no('There is no free bed for one.');
  if (Math.max(a.age, b.age) >= P.parentsTo) return no('They are past that.');
  if (kids.filter((c) => c.born).length >= P.childrenEach) return no('They have all the children they want.');
  if (kids.some((c) => c.age < P.apart)) return no('They have a little one.');
  if (state.short.food || state.short.water) return no('Not while people go without.');
  if (canFeed(state) < Math.min(P.full, reckon(state).people + P.baby.spare)) return no('There is not enough food and water to spare.');
  return { chance: P.baby.each[state.silo.rooms[a.home].rank - 1] * STEP, why: '' };
}
/** Every couple in the silo, once. */
export const couples = (state) => everybody(state).flatMap((a) => { const b = !isChild(a) && partnerOf(state, a); return b && a.id < b.id && !isChild(b) ? [[a, b]] : []; });

export function births(state) {
  const actions = [], news = [], rng = dice(state, 'baby');
  let next = state.nextPerson, beds = Math.min(canBeBorn(state), Math.floor(canFeed(state)) - reckon(state).people), taken = null; // not one more than there is food and water for, after whom it may be
  const more = new Map(); // babies on each floor so far
  const all = couples(state).map(([a, b]) => ({ a, b, roll: rng.next(), chance: a.out || b.out ? 0 : hopes(state, a, b).chance })), can = all.filter((x) => x.chance).sort((x, y) => x.roll - y.roll);
  const due = !state.stats.families && state.clock.cycle >= streamFor(state.meta.seed, 'first baby').int(...P.baby.first);
  const born = new Map(all.filter((x) => x.roll < x.chance).map((x) => [x, null]));
  if (due && can[0]) born.set(can[0], null);
  // One for each who died of old age, for whichever couple it is.
  const wait = state.hopes.filter(() => rng.chance(P.baby.after * STEP));
  for (const h of wait) { const x = [...born.keys()].find((y) => !born.get(y)) || can.find((y) => !born.has(y)); if (x) born.set(x, h); }
  for (const [{ a, b }, after] of born) {
    if (beds <= 0) break;
    taken ??= firstNames(state);
    const seed = streamFor(state.meta.seed, 'newborn', next), grave = after && state.graves.findLast((g) => g.name === after.after), first = grave?.firstName, same = first && !taken.has(`${first} ${a.lastName}`) && !taken.has(first);
    const baby = makePerson(seed, next++, { age: 0, lastName: a.lastName, kin: [a.id, b.id, ...a.kin.slice(0, 2), ...b.kin.slice(0, 2)], day: state.clock.day, taken, ...(same ? { gender: grave.gender } : {}) });
    Object.assign(baby, { born: true, home: reckon(state).living.get(a.home).length + (more.get(a.home) || 0) < bedsIn(state.silo.rooms[a.home]) ? a.home : null, ...(same ? { firstName: first } : {}) });
    more.set(a.home, (more.get(a.home) || 0) + 1);
    call(taken, baby); beds--;
    actions.push({ type: 'JOIN', people: [baby], how: `Born here, to ${apart([a, b]).join(' and ')}.` }, { type: 'STAT', key: 'families' }, ...[a, b].map((p) => ({ type: 'BOND', a: p.id, b: baby.id, kind: 'child', back: 'parent' })), ...(after ? [{ type: 'HOPED', after: after.after }] : []));
    news.push({ kind: 'born', tone: 'good', who: [baby.id, a.id, b.id], text: `${apart([a, b]).join(' and ')} have a baby: ${baby.firstName}${same ? `, after ${after.after}` : ''}.` });
  }
  return { actions, news };
}

/** Where people run into each other in the evening: the nearest place to be that reaches home, or home itself. */
export const MEET = CHOICES.filter((t) => getRoom(t).meet);
export function goesOut(state, p) {
  const home = state.silo.rooms[p.home];
  if (!home) return null;
  const near = reckon(state).reaching(home.floor), open = MEET.map((t) => near[t]).filter(Boolean);
  return open.length ? open[(p.id * 7 + state.clock.day * 3) % (open.length + 1)] || home : home; // some evenings they stay at home
}

/** Each evening, some of the single people who are in the same place may fall for each other. */
export function pairUp(state) {
  if (state.clock.shift !== EVENING) return null;
  const { day } = state.clock, rng = dice(state, 'pair'), places = new Map(), actions = [], news = [], gone = new Set();
  const single = (p) => canWork(p) && !(p.legend && p.legend !== 'own') && !partnerOf(state, p) && day - (p.grown || p.joined) >= P.pairAfter;
  const at = (room, p) => { if (room) (places.get(room.id) || places.set(room.id, { room, who: [] }).get(room.id)).who.push(p); };
  for (const p of everybody(state)) if (single(p)) { at(state.silo.rooms[p.room], p); const out = goesOut(state, p); if (out?.id !== p.room) at(out, p); }
  for (const { room, who } of places.values()) for (const a of who) {
    if (gone.has(a.id) || !rng.chance(P.pair.share * (room.type === 'music_hall' ? P.pair.music : 1))) continue;
    const b = rng.pick(who.filter((x) => x !== a && !gone.has(x.id) && !related(a, x) && Math.abs(a.age - x.age) < P.pair.years));
    if (!b) continue;
    gone.add(a.id); gone.add(b.id);
    const where = room.type === 'residences' ? 'at home' : ['park', 'orchard'].includes(room.type) && !room.name ? `in the ${getRoom(room.type).name}` : `at ${theRoom(room)}`;
    actions.push({ type: 'BOND', a: a.id, b: b.id, kind: 'partner' }, { type: 'NOTE', who: a.id, text: `Fell for ${apart([a, b])[1]} ${where}.` }, { type: 'NOTE', who: b.id, text: `Fell for ${apart([a, b])[0]} ${where}.` }, ...[[a, b], [b, a]].map(([p, q]) => ({ type: 'PERSON', id: p.id, patch: { date: { cycle: state.clock.cycle, floor: room.floor, who: q.id } } })));
    news.push({ kind: 'pair', tone: 'good', who: [a.id, b.id], text: `${apart([a, b]).join(' and ')} met ${where}. They are a couple now.`, floor: room.floor });
  }
  return { actions, news };
}

// -------------------------------------------------------------- the legends ---

/** One of the twelve as a person: for the picture at the Gate, and to let in. */
export function legendAs(state, id) {
  const l = getLegend(id), p = makePerson(streamFor(state.meta.seed, 'legend', id), state.nextPerson, { age: l.age, gender: l.gender, lastName: l.lastName, talent: l.talent, stars: 5, day: state.clock.day });
  return { ...p, firstName: l.firstName, legend: id };
}
/** Which of them is waiting at the Gate: {legend, person, since} or null. */
export const atDoor = (state) => (state.door ? { ...state.door, legend: getLegend(state.door.id), person: legendAs(state, state.door.id) } : null);

export function letIn(state) {
  const d = atDoor(state);
  if (!d) return { ok: false, cost: 0, why: 'Nobody is there.', actions: [], who: null };
  if (reckon(state).freeBeds <= 0) return { ok: false, cost: 0, why: 'There is no bed for them yet.', actions: [], who: d.person };
  return { ok: true, cost: 0, why: '', who: d.person, actions: [{ type: 'JOIN', people: [d.person], how: 'Came to the Gate, and stayed.' }, { type: 'FLAG', flags: { [`legend_${d.id}`]: state.clock.day, legendAt: state.clock.day } }, { type: 'DOOR', door: null }] };
}

/** The first of the twelve whose time has come, one at a time and some days apart. They wait until they are let in. */
export function legends(state) {
  const { cycle, day, shift } = state.clock;
  if (state.door || shift !== 1 || raidToday(state) || canBeBorn(state) <= 0 || day - (state.flags.legendAt || 0) < L.gap) return null;
  const l = LEGENDS.find((x) => !x.own && !isMet(state, x) && isReady(state, x));
  if (!l) return null;
  return { actions: [{ type: 'DOOR', door: { id: l.id, since: cycle } }], news: [{ kind: 'legend', tone: 'good', who: [], text: `${legendName(l)}, is at the Gate.` }] };
}

/** Days the silo has been happy in a row, for the Cook. */
export function happyDays(state) {
  if (state.clock.shift) return null;
  const n = state.stats.happyDays || 0, add = comforts(state).word === 'Happy' ? 1 : -n;
  return add ? { actions: [{ type: 'STAT', key: 'happyDays', add }] } : null;
}

// ------------------------------------------------------------- what is next ---

/** What is certain to happen, soonest first: [{kind, parts, text, who, floor}]. Today shows the first few. */
export function nextThings(state) {
  const { cycle, day, shift } = state.clock, out = [];
  const add = (kind, parts, text, more = {}) => out.push({ kind, parts: Math.max(1, Math.ceil(parts - 1e-6)), text, who: null, ...more });
  const from = (d, s) => (d - day) * TIME.cyclesPerDay + s - shift;
  const kids = everybody(state).filter(isChild).sort((a, b) => b.age - a.age).slice(0, 4);
  // Those who grow up together are one line, or there would be room for nothing else.
  const by = new Map(); for (const p of kids) { const at = partsToGrow(state, p); by.set(at, [...(by.get(at) || []), p]); }
  for (const [at, all] of by) add('grown', at, `${named(apart(all), 2)} ${all.length === 1 ? 'grows' : 'grow'} up`, { who: all[0].id });
  // With a train they are home on the same day, and else in the morning.
  for (const t of state.trips) add('home', homeAt(state, t) - cycle, t.won && t.treasure ? `A squad comes home with ${low(getTreasure(t.treasure).name)}` : 'A squad comes home', { who: t.who[0] ?? null });
  if (state.making && anyRunning(state, 'armory')) { const { set, for: whose } = state.making, name = GEAR[state.won[GEAR[set].better] ? GEAR[set].better : set].name, q = state.squads[whose]; add('gear', from(state.making.ready, 0), q ? `${name} for ${squadName(q.name)}` : `The Armory has made ${low(name)}`); }
  if (state.study && anyRunning(state, 'laboratory')) add('study', from(state.study.ready, 0), `The Laboratory has worked out ${low(treasureOf(state.study.silo).name)}`);
  if (state.line && lineRuns(state, state.line.silo) && peopleBy(state) && couldLeave(state, state.line.silo)) add('train', from(state.line.next, 0), `The train from ${theSilo(state.line.silo)}`);
  const walking = state.guests.filter((x) => x.from !== 'train' && x.at > day && gateOn(state, x) === x.at); // not while others go first
  for (const x of walking) add('group', from(x.at, 0), `${x.count} ${x.count === 1 ? 'person' : 'people'} from ${theSilo(x.silo)}`);
  const dig = state.silo.digging;
  if (dig) add('room', dig.until - cycle, `${upper(aRoom(dig.to))} on floor ${dig.floor} ${getRoom(dig.to).many ? 'are' : 'is'} ready`, { floor: dig.floor });
  for (const x of Object.values(state.silo.rooms)) {
    if (x.busyUntil > cycle) add('room', x.busyUntil - cycle, `${upper(theRoom(x))} on floor ${x.floor} ${isOrAre(x)} ready`, { floor: x.floor });
    if (x.growing > cycle) add('room', x.growing - cycle, `${upper(theRoom(x))} on floor ${x.floor} ${isOrAre(x)} a level better`, { floor: x.floor });
  }
  if (state.raids.coming && from(state.raids.coming.day, 2) > 0) add('raid', from(state.raids.coming.day, 2), 'Raiders at the Gate'); // once they are there it is not something to come
  const g = groupNext(state);
  if (g) add('group', g, 'More people at the Gate');
  return out.sort((a, b) => a.parts - b.parts);
}
