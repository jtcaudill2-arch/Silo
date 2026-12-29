/**
 * to26.js: a silo from when every level had several small rooms on it, and food
 * and water were kept in stores. Schema 25 to 26.
 *
 * A new silo is laid out and everybody moves in, with their name, their face,
 * their family and their stars. core/levels26.js says what is on each level now;
 * here is all the rest. It uses no luck but the dice a new baby has always had,
 * so the same save always gives the same silo.
 */
import { BAL } from '../config/balance.js';
import { CHOICES } from '../data/rooms.js';
import { asleepOn } from '../data/levels.js';
import { getSilo } from '../data/silos.js';
import { blankState } from './newgame.js';
import { apply } from './reducers.js';
import { streamFor } from './rng.js';
import { Levels, nowOf } from './levels26.js';
import { placesIn, starsAt, anyRunning } from '../sim/reckon.js';
import { makePerson, firstNames, everybody, isChild } from '../sim/people.js';
import { findHomes } from '../sim/homes.js';
import { isOpenTo, nextLevels as doors } from '../sim/build.js';
import { squads, squadsHome, strengthOf, doorStrength, ourSide, headcount } from '../sim/fights.js';
import { raidStrength } from '../sim/raids.js';

const C = BAL.carried;
const pick = (from, keys) => Object.fromEntries(keys.filter((k) => from?.[k] !== undefined).map((k) => [k, from[k]]));
/** Only the fields that `like` has, with what `from` says of them. */
const over = (like, from) => Object.assign(like, pick(from, Object.keys(like)));

/** Schema 25 to 26. */
export function to26(given) {
  const old = structuredClone(given); // people, graves and the rest move over whole, and what was given stays as it was
  const s = blankState({ seed: old.meta.seed, now: old.meta.createdAt, slot: old.meta.slot, difficulty: old.meta.difficulty }), { day } = old.clock;
  over(s.meta, old.meta).schemaVersion = 26;
  over(s.clock, old.clock);
  over(s.settings, old.settings);
  for (const k of ['nextPerson', 'graves', 'nextTrip', 'door', 'silos', 'nextFight']) s[k] = old[k];
  over(s.questions, old.questions);
  over(s.raids, old.raids);
  over(s.stats, old.stats);
  s.research = { done: [...old.research.done], pages: old.research.pages };
  s.moods = old.moods.map((m) => (/^\S+ died$/.test(m.text) ? { ...m, n: BAL.mood.death, death: true } : m));
  s.diary = old.diary.slice(-BAL.meta.diaryDays).map((d) => ({ day: d.day, news: d.news.slice(-BAL.meta.newsADay).map(({ kind, tone, text, who }) => ({ kind, tone, text, who })) }));
  s.flags = Object.fromEntries(Object.entries(old.flags).filter(([k]) => /^legend(At$|_)/.test(k)));
  Object.assign(s.flags, { lit: true, thiefAt: day }); // no dark opening, and nobody hiding yet

  for (const [id, p] of Object.entries(old.people)) s.people[id] = { ...makePerson(streamFor(s.meta.seed, 'gap', id), p.id), ...p }; // whatever a damaged save has lost is made up
  bringBabies(s, old);
  s.stats.most = Math.max(s.stats.most, everybody(s).length);
  const stats = { ...s.stats, changed: old.stats.refits || 0 }; // putting the levels in order is not the player's doing

  for (const f of old.silo.floors) Object.assign(s.silo.floors[f.n - 1], pick(f, ['open', 'asleep', 'lodgers', 'opened']));
  const last = Math.max(1, ...s.silo.floors.filter((f) => f.open).map((f) => f.n));
  for (const f of s.silo.floors.slice(0, last)) f.open = true; // no door is shut above an open one
  const n = everybody(s).length;
  if (n && n < C.few && !s.silo.floors.some((f) => f.asleep && !f.lodgers)) s.silo.floors[last - 1].asleep = BAL.people.group.least;
  const asleep = s.silo.floors.reduce((k, f) => k + (f.lodgers ? 0 : f.asleep), 0);
  const levels = new Levels(s, old, Math.min(BAL.people.full, Math.ceil(n * (1 + C.room[0])) + C.room[1] + asleep));
  apply(s, [{ type: 'BUILD', floor: 1, to: 'airlock', until: 0 }, { type: 'BUILT', id: '1' }]);
  levels.lay();
  const raid = s.raids.coming;
  Object.assign(s.raids, { coming: null, before: s.raids.won }); // as weak as they can be, until it is known who will be there to meet them
  moveIn(s, old, levels);
  levels.standUp();
  const behind = old.silo.digging ? doors(s).reduce((k, f) => k + asleepOn(f, s.meta.seed, n), 0) : 0;
  if (behind) { levels.aim += behind; levels.standUp(); } // whoever is asleep there needs a bed soon as well
  apply(s, findHomes(s, { only: true })?.actions);

  s.stats = stats;
  for (const f of s.silo.floors) Object.assign(f, { thief: null, thiefSince: 0, opened: f.open ? (s.silo.rooms[f.n] && f.opened) || day : 0 }); // an empty level has only just become one
  if (old.silo.digging && doors(s).length) s.silo.digging = { floor: doors(s)[0], to: doors(s).at(-1), since: old.silo.digging.since, until: old.silo.digging.until, plans: {} }; // it was one level, and now it is three
  const { every, early, radio } = BAL.people.group, to = day + C.group;
  s.flags.groupAt = to - (anyRunning(s, 'radio_room') ? radio : every[to < early ? 0 : 1]);
  bringRaids(s, raid);
  bringTrips(s, old, levels.squads);
  bringFight(s, old.fight);
  news(s, old, levels.back());
  if (!n && !s.meta.gameOver) s.meta.gameOver = { day, reason: 'empty', text: `Nobody is left in ${s.meta.siloName}. The lights are still on.` };
  s.rev++;
  whole(s);
  return s;
}

/** A save that was damaged is better refused, and set aside whole, than opened with holes in it. */
function whole(x, at = 'the silo') {
  if (typeof x === 'number' && !Number.isFinite(x)) throw new Error(`This is not a whole silo: ${at} is ${x}`);
  if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) whole(v, `${at}, ${k}`);
}

// ------------------------------------------------------------- the people ---

/** A couple who had a day at home have their baby now. */
function bringBabies(s, old) {
  const { day } = s.clock;
  for (const p of everybody(s)) {
    if (isChild(p) && s.people[p.after]) Object.assign(p, { talent: s.people[p.after].talent, taught: true }); // the player chose whom they take after, and that still holds
    Object.assign(p, { room: null, wasIn: p.room ?? p.last ?? null, home: null, last: null });
  }
  for (const { a, b } of old.families) {
    const both = [s.people[a], s.people[b]].filter(Boolean);
    if (!both.length) continue;
    const id = s.nextPerson, names = both.map((p) => p.firstName).join(' and ');
    const baby = makePerson(streamFor(s.meta.seed, 'baby', id), id, { age: 0, lastName: both[0].lastName, kin: [...both.map((p) => p.id), ...both.flatMap((p) => p.kin.slice(0, 2))], day, taken: firstNames(s) });
    baby.born = true;
    apply(s, [{ type: 'JOIN', people: [baby], how: `Born here, to ${names}.` }, ...both.map((p) => ({ type: 'BOND', a: p.id, b: id, kind: 'child', back: 'parent' })),
      { type: 'JOT', kind: 'born', tone: 'good', who: [id, ...both.map((p) => p.id)], text: `${names} ${both.length > 1 ? 'have' : 'has'} a baby: ${baby.firstName}.` }]);
  }
}

/** Every squad to a Barracks of its own, and everybody else to the level where their work went, or the nearest like it. */
function moveIn(s, old, levels) {
  const was = (p) => old.silo.rooms[p.wasIn], place = (p, room) => {
    if (p.hurt) { p.last = room.id; return; } // they go back to it
    room.staff.push(p.id); p.room = room.id;
  };
  const full = (room) => room.staff.length + everybody(s).filter((p) => p.last === room.id).length >= placesIn(room);
  const left = new Map(); // old room -> who was in it, the ones the player had put there first
  for (const p of everybody(s)) if (was(p) && !isChild(p)) left.set(p.wasIn, [...(left.get(p.wasIn) || []), p]);
  for (const who of left.values()) who.sort((a, b) => !!b.out - !!a.out || b.pin - a.pin || b.stars - a.stars || a.id - b.id);
  const wins = (id) => old.squads[id]?.wins || 0;
  const teams = [...left].filter(([id]) => old.silo.rooms[id].type === 'barracks')
    .sort(([a, x], [b, y]) => y.some((p) => p.out) - x.some((p) => p.out) || wins(b) - wins(a) || y.length - x.length || a - b).slice(0, Math.max(1, Math.floor(everybody(s).length / C.squadFor))) // more squads than that, and nobody would be left to work
    .sort(([a], [b]) => old.silo.rooms[a].floor - old.silo.rooms[b].floor || a - b);

  // First the levels that are a Barracks now, and then one more for each squad that has none.
  const mine = (id) => levels.rooms('barracks').find((r) => r.floor === old.silo.rooms[id].floor && ![...levels.squads.values()].includes(r));
  for (const [id] of teams) { const r = mine(id); if (r) levels.squads.set(id, r); }
  for (const [id] of teams) if (!levels.squads.has(id)) levels.squads.set(id, levels.rooms('barracks').find((r) => ![...levels.squads.values()].includes(r)) || levels.turn(levels.pick('barracks'), 'barracks'));
  s.squads = {};
  for (const [id, who] of teams) {
    const room = levels.squads.get(id);
    s.squads[room.id] = old.squads[id] || { name: `Squad ${room.id}`, wins: 0 };
    for (const p of who) if (p.out || !full(room)) place(p, room); // whoever is outside keeps their place, whatever happens
  }
  apply(s, [{ type: 'ROOM', id: '1', patch: {} }]); // and a name for the squads there have not been yet

  for (const [id, who] of left) for (const p of who) {
    if (p.room || p.last) continue;
    const r = old.silo.rooms[id], type = nowOf(r.type), room = type && levels.rooms(type).filter((x) => !full(x)).sort((a, b) => Math.abs(a.floor - r.floor) - Math.abs(b.floor - r.floor) || a.floor - b.floor)[0];
    if (room && (p.pin || starsAt(p, room.type))) place(p, room); else p.pin = false; // whoever was only filling in finds something better
  }
  for (const p of everybody(s)) { delete p.wasIn; delete p.after; if (p.room == null && p.last == null) p.pin = false; if (isChild(p)) p.pin = false; }
  s.rev++;
}

// ------------------------------------------------------------ everything else ---

/** Nobody loses a fight by updating: no more of them than so many. */
function meet(enemy, most) {
  if (enemy.strength <= most) return;
  const strength = Math.max(1, Math.floor(most));
  Object.assign(enemy, { strength, count: Math.min(enemy.count, headcount(enemy.id ?? enemy.enemy, strength)) });
}

/** A fight that was on is still to be fought, by whoever is in the squads now if it is at the Gate. */
function bringFight(s, fight) {
  if (!fight) return;
  const { enemy, from, where } = fight, door = where === 'door';
  s.fight = fight;
  if (door) fight.who = squadsHome(s).flatMap((q) => q.who.filter((id) => !s.people[id].hurt));
  if (door && !fight.who.length) { s.fight = null; return; } // with nobody to meet them they think better of it
  meet(enemy, ourSide(s).strength * C.fight);
  if (door && from) fight.story = `${enemy.count} raiders from ${getSilo(from).name} are at the Gate.`;
  s.wait = 'fight';
}

/** The next raids are what the squads can meet: as many of the ones beaten count as that allows. */
function bringRaids(s, coming) {
  const { raids } = s, us = doorStrength(s).strength, n = everybody(s).length * (1 + C.room[0]), dial = BAL.difficulty[s.meta.difficulty].raid;
  let k = 0;
  while (k < raids.won && raidStrength(n, k + 1) * dial * C.squad <= us) k++;
  raids.before = raids.won - k;
  if (coming && us) { raids.coming = coming; meet(coming, us / C.squad); }
  else raids.next = Math.max(raids.next ?? BAL.raids.firstWarning, s.clock.day + BAL.raids.every * (us ? 1 : 2)); // and not before the player has had a look round
}

/** Whoever is outside goes on, and brings home scrap. */
function bringTrips(s, old, now) {
  const all = squads(s);
  s.trips = old.trips.map((t) => {
    const trip = { ...t, squads: t.squads.map((id) => now.get(id)?.id).filter(Boolean), haul: t.haul && Object.keys(t.haul).length ? { scrap: Math.round(inScrap(t.haul)) } : {} };
    const us = strengthOf(s, all.filter((q) => trip.squads.includes(q.id))).strength;
    if (!t.fought && us) trip.strength = Math.min(trip.strength, Math.floor(us * C.fight));
    return trip;
  });
}

const inScrap = (stores) => (stores.scrap || 0) + Object.entries(C.scrapFor).reduce((n, [k, each]) => n + (stores[k] || 0) * each, 0);

/** What the player is told and given, and what nobody has to tell them any more. */
function news(s, old, back) {
  const { day } = s.clock, found = Math.round(inScrap(old.stores) - old.stores.scrap + back);
  s.stores.scrap = old.stores.scrap + found;
  s.guide.done = true;
  for (const t of CHOICES) if (isOpenTo(s, t) || Object.values(s.silo.rooms).some((r) => r.type === t)) s.met[t] = day;
  for (const k of [2, 3]) if (s.stats.most >= BAL.ranksFrom[k - 1]) s.met[`rank_${k}`] = day;
  for (const n of BAL.grand.at) if (s.stats.most >= n) s.met[`grand_${n}`] = day;
  for (const [n] of BAL.comfort.big) if (s.stats.most >= n) s.met[`wish_${n}`] = day;
  s.flags.news26 = found || true; // src/ui/today.js says so, once
  // And in Today, the last of them on top, for whoever wonders later where it all came from.
  const count = (x) => x.silo.floors.filter((f) => f.open).length, more = count(s) - count(old), line = (kind, text) => ({ kind, tone: 'good', text, who: [] });
  if (s.diary.at(-1)?.day !== day) s.diary.push({ day, news: [] });
  s.diary.at(-1).news.push(
    ...(found > 0 ? [line('gift', `Only scrap is kept now. Everything else in your stores became ${found} scrap.`)] : []),
    ...(more > 0 ? [line('door', `${more} more ${more > 1 ? 'levels are' : 'level is'} open, and ${more > 1 ? 'they' : 'it'} cost nothing.`)] : []),
    line('room', 'Every level is one place now.'),
  );
}
