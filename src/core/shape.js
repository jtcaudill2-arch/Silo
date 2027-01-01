/**
 * shape.js: is this a whole silo? Asked of every save before it is played.
 *
 * What a silo cannot be without, or what is something else than it should be,
 * is a reason to refuse a save: the one before it is still there, and whole
 * (core/save.js). What it can be without, it gets as a new silo has it. So
 * nothing opens that would stop the game some mornings later.
 */
import { BAL, TIME } from '../config/balance.js';
import { PUSH } from '../data/enemies.js';
import { getRoom, TALENTS } from '../data/rooms.js';
import { SILOS, getSilo } from '../data/silos.js';
import { GEAR, SPOTS, getTreasure } from '../data/treasures.js';
import { makePerson } from '../sim/people.js';
import { blankState, freshSilo } from './newgame.js';
import { newRoom } from './reducers.js';
import { Rng } from './rng.js';

const F = BAL.fight;
/** Nobody can make these up. */
const NEEDED = ['meta', 'meta.seed', 'clock', 'clock.day', 'clock.cycle', 'stores', 'stores.scrap', 'stores.coils', 'people', 'silo', 'silo.floors', 'silo.rooms'];
/** What there is of something that is not always there. */
const PARTS = {
  group: ['people'], door: ['id'], fight: ['where', 'who', 'enemy'], making: ['set'], study: ['silo'], line: ['silo'],
  'raids.coming': ['day', 'enemy', 'strength'], 'silo.digging': ['floor', 'to', 'until'], 'questions.open': ['id'],
};
/** Lists in which each is a thing of its own, and what it cannot be without. */
const LISTS = { graves: ['name'], hopes: ['after'], moods: ['n', 'text'], trips: ['squads', 'who'], guests: ['silo', 'count', 'at'], diary: ['news'] };
const kind = (v) => (v === null || v === undefined ? null : Array.isArray(v) ? 'list' : typeof v);
const no = (at, is) => { throw new Error(`This is not a whole silo: ${at} is ${is === undefined ? 'missing' : typeof is === 'number' ? is : JSON.stringify(is).slice(0, 60)}`); };

/** Whatever `like` has, `x` has too, and of the same kind. */
function fill(x, like, at) {
  for (const [k, l] of Object.entries(like)) {
    const path = at ? `${at}.${k}` : k, v = x[k];
    if (l === null) { if (v === undefined) x[k] = null; else if (v !== null && PARTS[path]) parts(v, PARTS[path], path); continue; }
    if (kind(v) === null) { if (NEEDED.includes(path)) no(path, v); x[k] = structuredClone(l); continue; }
    if (kind(v) !== kind(l)) no(path, v);
    if (LISTS[path]) for (const one of v) parts(one, LISTS[path], path);
    if (kind(l) === 'object') fill(v, l, path);
  }
}
const parts = (v, keys, path) => { if (kind(v) !== 'object' || keys.some((k) => kind(v[k]) === null)) no(path, v); };

/** Every number in it is one. */
function counted(x, at) {
  if (typeof x === 'number' && !Number.isFinite(x)) no(at, x);
  if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) counted(v, at ? `${at}.${k}` : k);
}

/** The same silo, whole; or it throws. */
export function shaped(s) {
  const { silos, ...like } = blankState({ seed: 0, now: 0 });
  if (kind(s) !== 'object') no('it', s);
  counted(s, '');
  fill(s, like, '');
  if (s.silo.floors.length !== BAL.silo.totalFloors) no('silo.floors', s.silo.floors.length);
  s.silos = kind(s.silos) === 'object' ? s.silos : {};
  for (const def of SILOS) fill(s.silos[def.id] ??= freshSilo(def), freshSilo(def), 'a silo');
  const person = makePerson(new Rng(1), 0), all = [...Object.values(s.people), ...(s.group?.people || [])];
  for (const p of all) { if (kind(p) !== 'object' || kind(p.firstName) !== 'string' || !TALENTS[p.talent ?? 'growing']) no('somebody', p); fill(p, person, 'somebody'); if (p.came && !getSilo(p.came)) p.came = null; }
  for (const d of s.diary) d.news = kind(d.news) === 'list' ? d.news.filter((x) => kind(x?.text) === 'string') : [];
  s.stats.died = Math.max(s.stats.died, s.graves.length); // from before they were counted
  s.nextPerson = Math.max(s.nextPerson, 1 + Math.max(0, ...Object.keys(s.people).map(Number), ...all.map((p) => p.id || 0))); // or two people would have one number, and one of them could be at the Gate still
  known(s);
  return s;
}

/** Whatever has a name in it, or a number, is something or somebody there is. What can be put right without making anything up is put right. */
function known(s) {
  const { clock: c, people, fight, raids } = s, is = (at, id, there) => { if (!there) no(at, id); }, some = (at, id, get) => id == null || is(at, id, get(id));
  Object.assign(c, { day: Math.floor(c.cycle / TIME.cyclesPerDay) + 1, shift: c.cycle % TIME.cyclesPerDay }); // the parts are the ones to believe
  for (const [n, r] of Object.entries(s.silo.rooms)) {
    is(`floor ${n}`, r, r && getRoom(r.type) && r.rank >= 1 && r.rank <= (getRoom(r.type).fixed ? BAL.gate.door.length : BAL.silo.ranks) && String(r.floor) === n && kind(r.staff) === 'list');
    fill(r, newRoom(r.floor, r.type, r.rank), `floor ${n}`);
    if (r.staff.some((id) => people[id]?.room !== r.id)) r.staff = r.staff.filter((id) => people[id]?.room === r.id);
  }
  const dig = s.silo.digging;
  if (dig) is('what is being built', dig.to, getRoom(dig.to) && dig.floor >= 1 && dig.floor <= BAL.silo.totalFloors && !s.silo.rooms[dig.floor]);
  for (const [n, q] of Object.entries(s.squads)) { is(`squad ${n}`, q, q && kind(q.name) === 'string'); some('a gun', q.gun, (id) => GEAR[id]); some('what they wear', q.wear, (id) => GEAR[id]); }
  const had = {}; // one set is for one squad: whoever comes second has nothing in that hand
  for (const q of Object.values(s.squads)) for (const k of ['gun', 'wear']) if (q[k] && (had[q[k]] = (had[q[k]] || 0) + 1) > s.sets[q[k]]) q[k] = null;
  some('what is being made', s.making?.set, (id) => GEAR[id]);
  if (s.making?.for != null && !s.squads[s.making.for]) s.making.for = null; // whoever it was for is no squad any more
  for (const x of s.gate.spots) { some('beside the door', x && x.what, (id) => SPOTS[id]); if (x?.was && !SPOTS[x.was]) x.was = null; if (x && 'paid' in x && !(x.paid >= 0)) x.paid = 0; if (x && 'worn' in x) x.worn = !!x.worn; }
  const r = s.flags.report; if (!(r?.enemy && kind(r.floors) === 'list' && kind(r.lines) === 'list')) delete s.flags.report; // the card of a raid that nobody has shut yet
  for (const x of [raids.coming, fight]) if (x?.from != null && !getSilo(x.from)) x.from = null; // strangers, then
  for (const id of [s.line?.silo, s.study?.silo, s.group?.silo, ...s.trips.map((t) => t.silo), ...s.guests.map((g) => g.silo)]) some('a silo', id, getSilo);
  for (const t of s.trips) is('a trip', t, kind(t.squads) === 'list' && kind(t.who) === 'list' && t.silo != null);
  for (const x of [...s.trips, fight]) if (x && (x.push != null || x.quiet) && !F.push[x.push]) x.push = PUSH; // nobody is asked about one far away
  for (const t of [...s.trips, fight]) some('a treasure', t?.treasure, getTreasure);
  if (fight) { is('who fights', fight.who, kind(fight.who) === 'list'); if (fight.who.some((id) => !people[id])) fight.who = fight.who.filter((id) => people[id]); }
}
