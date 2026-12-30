/**
 * to27.js: a silo from before raids could be lost. Schema 26 to 27.
 *
 * Nothing moves and nobody goes. What is new is filled in, and whatever the silo
 * had earned the old way it has the new way: a squad carries what its Barracks
 * gave it, the Gate keeps its rank as a door, and a silo that was taken has
 * handed over its treasure. Strength used to be counted in fives. No luck is
 * used, and doing it twice is the same as doing it once.
 *
 * Nobody has had a chance to look at their Gate yet, so the first raid after this
 * is like the first of a new silo: not at once, by people, and they only want
 * scrap (`flags.soft27`, read by sim/raids.js, and gone once it is over).
 *
 * core/to26.js works on the rules of today as well, and uses the same few
 * functions for silos that are older still.
 */
import { BAL } from '../config/balance.js';
import { getEnemy, kindOf } from '../data/enemies.js';
import { SILOS } from '../data/silos.js';
import { getTreasure, TREASURES, SETS } from '../data/treasures.js';
import { blankState, freshSilo } from './newgame.js';
import { apply } from './reducers.js';
import { squads, strengthOf, doorStrength, headcount } from '../sim/fights.js';
import { usual, turnedBack, atTheGate } from '../sim/raids.js';
import { everybody, legendHere, makePerson } from '../sim/people.js';
import { streamFor, Rng } from './rng.js';

const FIVES = 5; // a person, a star and a pipe gun's worth were five each
/** The plans there were, as how hard to push. */
const PUSHED = { crossfire: 'steady', focus: 'steady', hold: 'cover' };
const ANYBODY = Object.keys(makePerson(new Rng(1), 0)); // what there is to know of a person

/** Schema 26 to 27. */
export function to27(given) {
  const s = structuredClone(given), old = !s.gate, first = s.flags.news27 === undefined, was = old && yesterday(s), blank = blankState({ seed: s.meta.seed, now: s.meta.createdAt });
  s.meta.schemaVersion = 27;
  s.pages = Math.min(BAL.silos.toWin.pages, s.pages ?? s.research?.pages ?? 0);
  for (const k of ['gate', 'won', 'sets', 'making', 'study', 'line', 'guests']) if (s[k] === undefined) s[k] = blank[k];
  s.raids = only(blank.raids, s.raids);
  s.stats = only(blank.stats, s.stats);
  s.silos = Object.fromEntries(SILOS.map((def) => [def.id, only(freshSilo(def), s.silos[def.id])]));
  delete s.research; delete s.ui;
  for (const p of [...everybody(s), ...(s.group?.people || [])]) { p.came ??= null; mended(s, p); }
  if (first) quiet(s);
  if (old) {
    arm(s);
    earned(s);
    for (const f of s.silo.floors) if (f.lodgers) f.lodgers = { ...f.lodgers, strength: smaller(f.lodgers.strength) };
    s.trips = s.trips.map((t) => trip(s, t, was.trip(t)));
    if (s.fight) s.fight = fight(s, s.fight, was.who(s.fight));
  }
  if (first) { ruins(s); knows(s); renamed(s); }
  s.fight ??= null;
  s.wait = s.fight && !s.fight.quiet ? 'fight' : s.wait === 'start' ? 'start' : null;
  s.stats.most = Math.max(s.stats.most, everybody(s).length, ...Object.values(s.silo.rooms).filter((r) => r.floor > 1).map((r) => BAL.ranksFrom[r.rank - 1] || 0));
  if (s.clock.cycle) s.flags.lit ??= true; // whoever has lived here for a while has seen the lights come on
  s.flags.news27 ??= true; // src/ui/today.js says so, once
  s.rev = (s.rev || 0) + 1;
  return s;
}

/**
 * Whoever was on the way turns back, and nobody comes for some days. A raid used
 * to be written down by the day it was heard of, and is now by the day it comes.
 */
function quiet(s) {
  const { raids, met, clock: { day } } = s, heard = raids.next ?? (met.barracks ? Math.max(BAL.raids.firstWarning, met.barracks + BAL.raids.notice) : null);
  s.flags.soft27 = true;
  if (s.fight?.where === 'door') s.fight.soft = true; // those who are there already are the first
  else if (raids.coming) apply(s, [{ type: 'JOT', kind: 'gift', tone: 'good', text: turnedBack(raids.coming) }]);
  raids.coming = null;
  if (heard != null) raids.next = Math.max(heard + 1, day + BAL.carried.quiet);
}

/** Nobody goes to the ruins any more. Whoever is there has nobody left to fight, and comes home on their day with what they found. */
function ruins(s) {
  s.trips = s.trips.map((t) => (t.silo || t.fought ? t : { ...t, fought: true, won: true }));
  if (s.fight?.where === 'out') s.fight = null;
}

/**
 * Only what the player really knows counts as known, and everything else is told
 * like anybody, one thing a day, from tomorrow on (sim/guide.js). But whoever has
 * a squad reads today that it can go to other silos, so they know the way to one:
 * to Hollis, who come first, or once they have rifles, which is all there is to be
 * had from those, to somebody else as well.
 */
function knows(s) {
  const { met, clock: { day } } = s, others = SILOS.filter((def) => s.silos[def.id].met || s.silos[def.id].taken);
  const meet = (treasure) => { s.silos[SILOS.find((def) => def.treasure === treasure).id].met = true; };
  if (s.won.rifles && others.every((def) => def.treasure === 'rifles')) meet('pool');
  else if (!others.length && Object.keys(s.squads).length) meet('rifles');
  if (SILOS.some((def) => s.silos[def.id].met || s.silos[def.id].taken)) met.world ??= day; // "What is new" says it today
  if (others.some((def) => s.silos[def.id].taken)) met.take ??= day;
  s.flags.newAt = day;
}

/** The Slag Crews have another name now, also where somebody wrote it down. */
function renamed(s) {
  const { name, one } = getEnemy('slag_crews'), say = (x, k) => { if (typeof x?.[k] === 'string') x[k] = x[k].replace(/Slag Crew(s?)/g, (_, many) => (many ? name : one)); };
  for (const n of (s.diary || []).flatMap((d) => d?.news || [])) say(n, 'text');
  for (const h of everybody(s).flatMap((p) => p.history || [])) say(h, 'text');
  for (const g of s.graves || []) say(g, 'cause');
}

/** The fields that `like` has, with what `from` says of them. */
const only = (like, from = {}) => { for (const k of Object.keys(like)) if (from[k] !== undefined) like[k] = from[k]; return like; };
/** Whatever a damaged save has lost of somebody is made up. */
function mended(s, p) {
  if (ANYBODY.every((k) => p[k] !== undefined)) return;
  const like = makePerson(streamFor(s.meta.seed, 'gap', p.id), p.id);
  for (const k of Object.keys(like)) if (p[k] === undefined) p[k] = like[k];
}
/** What was so strong in fives. */
export const smaller = (n) => Math.max(1, Math.round(n / FIVES));

// ----------------------------------------------------------- what they have ---

/** Every squad has the weapon its Barracks gave it: rifles in a Better one, magnetic rifles in the Best. Those are owned, and count as won. So has one whose Barracks is being turned into something else, which can still be taken back. */
export function arm(s) {
  const GUNS = [null, 'rifles', 'magnetic'], armed = (q, rank) => ({ name: q.name, wins: q.wins || 0, gun: GUNS[(rank || 1) - 1] || null, wear: q.wear || null }), left = Object.values(s.silo.rooms).map((r) => r.was).filter((was) => was?.squad);
  for (const [id, q] of Object.entries(s.squads)) s.squads[id] = armed(q, s.silo.rooms[id]?.rank);
  for (const was of left) was.squad = armed(was.squad, was.rank);
  for (const set of SETS) {
    s.sets[set] = [...Object.values(s.squads), ...left.map((was) => was.squad)].filter((q) => q.gun === set || q.wear === set).length;
    if (s.sets[set] && getTreasure(set)) s.won[set] ??= s.clock.day; else delete s.won[set];
  }
  s.rev = (s.rev || 0) + 1;
}

/**
 * The best Gate there was is the Heavy door now, and a silo that was taken gives
 * what it had. One that was only robbed keeps it. The last page of the Record is
 * not found in an update: a squad brings it home, as long as there is one to be had.
 */
export function earned(s) {
  const { pages } = s, enough = BAL.silos.toWin.pages;
  const door = BAL.gate.opens[(s.silo.rooms[1]?.rank || 1) - 1];
  if (door) apply(s, [{ type: 'WON', id: door }]);
  for (const def of SILOS) if (s.silos[def.id].taken && !s.won[def.treasure]) apply(s, [{ type: 'WON', id: def.treasure }, ...(getTreasure(def.treasure).kind === 'set' ? [{ type: 'SETS', set: def.treasure, add: 1 }] : [])]);
  if (pages < enough && s.pages >= enough && TREASURES.some((t) => t.kind === 'page' && !s.won[t.id])) s.pages = enough - 1;
}

// ---------------------------------------------------------------- strengths ---

/** How strong everybody was by the rules of 26, which are nowhere else any more. {trip(t), who(fight)} */
function yesterday(s) {
  const sum = (list, ids = null) => list.reduce((n, room) => {
    const who = room.staff.map((id) => s.people[id]).filter((p) => p && !p.hurt && (!ids || ids.includes(p.id)));
    return n + who.reduce((k, p) => k + 5 + (p.talent === 'fighting' ? 5 * p.stars : 0) + [0, 5, 10][room.rank - 1] + 5 * (room.rank - 1), 0) + (who.length ? Math.min(5, s.squads[room.id]?.wins || 0) : 0);
  }, 0);
  const all = Object.values(s.silo.rooms).filter((r) => r.type === 'barracks' && !r.wrecked && r.busyUntil <= s.clock.cycle), door = [0, 40, 100][(s.silo.rooms[1]?.rank || 1) - 1] + (legendHere(s, 'wall') ? 40 : 0);
  return {
    trip: (t) => sum(all.filter((r) => t.squads.includes(r.id)), t.who),
    who: (f) => sum(all, f.who) + (f.where === 'door' ? door : 0),
  };
}
/** What we meet is as strong as the new rule says, and never harder than it was: `had` of theirs against `were` of ours, and we `are` so strong now. */
const fair = (rule, had, were, are) => Math.max(1, Math.min(Math.round(rule), were && are ? Math.floor((had / were) * are) : Infinity));

/** Whoever is on a trip finishes it as it was begun, with what was to be had there. `were`: how strong they were. */
export function trip(s, t, were = 0) {
  if (t.push) return t;
  const { haul, ...rest } = t, going = squads(s).map((q) => ({ ...q, who: q.who.filter((id) => t.who.includes(id)) })).filter((q) => q.who.length);
  const def = SILOS.find((x) => x.id === t.silo), prize = t.take && !t.fought && def && !s.won[def.treasure] ? def.treasure : null;
  return { ...rest, silo: t.silo ?? null, take: !!t.take, push: 'steady', strength: fair(smaller(t.strength), t.strength, were, strengthOf(s, going, t.enemy ? kindOf(t.enemy) : null).strength), treasure: prize, guests: 0, scrap: haul?.scrap || 0 };
}

/** A fight that waits is still to be fought. One far away waits its half a part of the day, and then goes on without anybody. */
export function fight(s, f, were = 0) {
  const { tactic, rob, pay, ...rest } = f, far = f.where === 'out' || f.where === 'silo', home = squads(s).map((q) => ({ ...q, who: q.who.filter((id) => f.who.includes(id)) })).filter((q) => q.who.length);
  const kind = kindOf(f.enemy.id), are = f.where === 'door' ? doorStrength(s, kind).strength : strengthOf(s, home, kind).strength, rule = f.where === 'door' ? usual(s) : smaller(f.enemy.strength), strength = fair(rule, f.enemy.strength, were, are);
  const door = f.where === 'door', count = door ? headcount(f.enemy.id, strength) : f.enemy.count, story = door ? { story: atTheGate({ from: f.from ?? null, enemy: f.enemy.id, count }) } : {}; // the old words had the old number in them
  return { ...rest, ...story, push: PUSHED[tactic] || (far ? 'steady' : null), enemy: { ...f.enemy, strength, count }, ...(far ? { quiet: true, until: s.clock.tick + BAL.fight.waits } : {}) };
}
