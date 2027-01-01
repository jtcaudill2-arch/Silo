/**
 * rules.mjs: what must always be true of a silo, and whether every button does
 * what it says. Silos are played sensibly, carelessly and by pressing anything
 * at all, and looked at after each part of the day and each choice. What
 * happens to people is tried in lives.mjs, and how silos grow in growth.mjs.
 *
 *   node test/rules.mjs            everything
 *   node test/rules.mjs --report   and how often each button was pressed
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { BAL, TIME } from '../src/config/balance.js';
import { getRoom, CHOICES } from '../src/data/rooms.js';
import { LEGENDS, getLegend, isMet } from '../src/data/legends.js';
import { SILOS } from '../src/data/silos.js';
import { PUSHES, PUSH, ENEMIES } from '../src/data/enemies.js';
import { TREASURES, DOORS, SPOTS, SETS, GEAR, getTreasure } from '../src/data/treasures.js';
import { getQuestion } from '../src/data/questions.js';
import { theFamily, SURNAMES } from '../src/data/names.js';
import { Rng, streamFor } from '../src/core/rng.js';
import { preview, glance, changes, tried } from '../src/core/preview.js';
import { Loop } from '../src/core/loop.js';
import { apply, addRoom } from '../src/core/reducers.js';
import { SCHEMA_VERSION } from '../src/core/schema.js';
import { reckon, roomOn, placesIn, bedsIn, isBusy, inUse, isEmpty, isNear, isUnfinished, isRunning, emptyFloors, goShort, staysAt, reachOf, jobsAt, powerFor, coilsIn, educatedFor, educatedLine, worksAs, bedsAt, fullMakes, crewOf } from '../src/sim/reckon.js';
import { where } from '../src/ui/where.js';
import { canWork, isChild, everybody, freePeople, makeGroup } from '../src/sim/people.js';
import { comforts, comfortAt, moodOf, wants } from '../src/sim/comfort.js';
import { needs, roomFor, mostWanted } from '../src/sim/needs.js';
import { canDo, wouldWork, findsHands } from '../src/sim/hands.js';
import { waiting as atGate, welcome, turnAway } from '../src/sim/groups.js';
import { suggest, opened, firstCard, arrows, helps } from '../src/sim/guide.js';
import * as build from '../src/sim/build.js';
import * as fights from '../src/sim/fights.js';
import * as rivals from '../src/sim/rivals.js';
import * as lives from '../src/sim/lives.js';
import { NEEDED, Board, toSpare, place, unpin, settle, changeJobs } from '../src/sim/spots.js';
import { findHomes, growHomes, homesAt, homesLine } from '../src/sim/homes.js';
import { nicer, wouldGrow, wouldMake } from '../src/sim/places.js';
import { send, callBack } from '../src/sim/outside.js';
import * as gate from '../src/sim/gate.js';
import * as gear from '../src/sim/gear.js';
import { study, has } from '../src/sim/treasure.js';
import { invite as ask, lineTo } from '../src/sim/guests.js';
import { catchThief, quiet } from '../src/sim/thieves.js';
import { night, nextCoil, part as wind } from '../src/sim/workshop.js';
import { answer } from '../src/sim/questions.js';
import { newSilo, begin, again, ages, play } from './sensible.mjs';
import { ok, none, finish, isMain } from './harness.mjs';

const BACK = { partner: 'partner', friend: 'friend', parent: 'child', child: 'parent' };
const rooms = (s) => Object.values(s.silo.rooms);
/** It was changed by hand, so whatever was reckoned from it is out of date. */
export const touch = (s, patch = {}) => { Object.assign(s, patch); s.rev += 1; return s; };

// ------------------------------------------------------------- a sound silo ---

/** Every rule this silo breaks, in words. An empty list is a sound silo. */
export function checkState(s) {
  const bad = [], say = (t) => bad.push(t), all = rooms(s), people = everybody(s), { floors, digging: dig } = s.silo, r = reckon(s);

  // ---- a number is a number, and nothing would be lost in a save
  const walk = (v, path) => {
    if (v === null || typeof v === 'string' || typeof v === 'boolean') return;
    if (typeof v === 'number') { if (!Number.isFinite(v)) say(`${path} is ${v}`); return; }
    if (typeof v !== 'object' || ![Object.prototype, Array.prototype].includes(Object.getPrototypeOf(v))) { say(`${path} is ${v === undefined ? 'undefined' : typeof v}, which a save would lose`); return; }
    for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
  };
  walk(s, 'state');
  if (s.meta.schemaVersion !== SCHEMA_VERSION) say(`schema ${s.meta.schemaVersion}`);

  // ---- the clock
  const c = s.clock;
  if (c.day < 1 || c.cycle !== (c.day - 1) * TIME.cyclesPerDay + c.shift) say(`the clock says day ${c.day}, part ${c.shift}, cycle ${c.cycle}`);
  if (![null, 'start', 'fight'].includes(s.wait) || (s.wait === 'start' && c.day > 1)) say(`waiting for ${s.wait}`);
  if (s.wait === 'fight' && (!s.fight || s.fight.quiet)) say(`waiting for a fight that is ${s.fight ? 'far away' : 'not there'}`);

  // ---- the floors
  const depth = floors.filter((f) => f.open).length;
  if (floors.length !== BAL.silo.totalFloors) say(`${floors.length} floors`);
  floors.forEach((f, i) => {
    const at = `floor ${i + 1}`;
    if (f.n !== i + 1) say(`${at} thinks it is ${f.n}`);
    if (f.open !== i < depth) say(`${at} is ${f.open ? 'open under a sealed one' : 'sealed above an open one'}`);
    if (f.thief && !(s.silo.rooms[f.n] ? isUnfinished(s.silo.rooms[f.n]) : f.open)) say(`${at} has a thief on it, and nowhere to hide`);
  });
  if (dig && (dig.floor !== depth + 1 || !getRoom(dig.to) || getRoom(dig.to).fixed || !build.isOpenTo(s, dig.to) || !(dig.paid >= 0) || !(dig.until > c.cycle))) say(`building ${dig.to} on floor ${dig.floor} for ${dig.paid} until ${dig.until}, with ${depth} open at ${c.cycle}`);

  // ---- what is on them
  const seen = new Set();
  for (const [id, x] of Object.entries(s.silo.rooms)) {
    const at = `${x.type} on floor ${x.floor}`;
    if (x.id !== id || Number(id) !== x.floor || !floors[x.floor - 1]?.open) { say(`${at} is numbered ${x.id}, and kept as ${id}`); continue; }
    if (!getRoom(x.type)) { say(`${at} is no kind of place`); continue; }
    if (x.floor === 1 ? !DOORS[x.rank] : !(Number.isInteger(x.rank) && x.rank >= 1 && x.rank <= BAL.silo.ranks)) say(`${at} is at level ${x.rank}`);
    if (x.type === 'residences' ? x.growing && (x.growing <= c.cycle || x.rank >= BAL.silo.ranks) : x.growing || x.good || x.bad) say(`${at} grows until ${x.growing}, after ${x.good} good mornings and ${x.bad} bad ones`);
    if (x.type === 'workshop' ? !(x.wound >= 0 && x.wound < 1) || x.night > c.day : x.wound || x.night) say(`${at} has wound ${x.wound} of a coil, and worked in the night of day ${x.night}`);
    if (!s.met[x.type] && !getRoom(x.type).fixed) say(`${at} has never been met`);
    if ((x.was || x.fresh || x.paid) && !isBusy(s, x)) say(`${at} is finished, and could still be put back`);
    if (x.wrecked && ['airlock', 'residences', 'barracks'].includes(x.type)) say(`${at} is wrecked`);
    if (getRoom(x.type).opens && !s.won[getRoom(x.type).opens]) say(`${at} stands there, and nobody ever won it`);
    if (getRoom(x.type).one && all.some((y) => y !== x && y.type === x.type)) say(`${at} is one of two`);
    if (x.staff.length > placesIn(x)) say(`${at} has ${x.staff.length} in ${placesIn(x)} jobs`);
    if (x.staff.length && !inUse(s, x)) say(`${at} has people at work in it and is ${x.wrecked ? 'wrecked' : 'being built'}`);
    for (const who of x.staff) {
      const p = s.people[who];
      if (seen.has(who)) say(`person ${who} is in two places`);
      seen.add(who);
      if (!p || p.room !== id) say(`${at} has ${p?.firstName ?? who}, who is in ${p?.room}`);
      else if (isChild(p) || p.hurt || (p.out && x.type !== 'barracks')) say(`${at} has ${p.firstName}, who is ${isChild(p) ? 'a child' : p.hurt ? 'hurt' : 'outside'}`);
    }
  }
  const gates = all.filter((x) => x.type === 'airlock');
  if (gates.length !== 1 || gates[0].floor !== 1) say(`${gates.length} Gates, on ${gates.map((x) => x.floor)}`);

  // ---- people
  const ids = new Set(), outside = new Map((s.group?.people || []).map((p) => [String(p.id), p])); // friends may be let in one after the other
  const own = (p) => { if (ids.has(p.id) || p.id >= s.nextPerson) say(`${p.firstName ?? p.name} is numbered ${p.id}, and the next is ${s.nextPerson}`); ids.add(p.id); };
  for (const [id, p] of Object.entries(s.people)) {
    const at = `${p.firstName} ${id}`;
    own(p);
    if (String(p.id) !== id || !p.firstName || !p.lastName || !(p.age >= 0 && p.age < 130)) say(`${at} is ${p.id}, ${p.lastName}, ${p.age}`);
    if (p.room != null && !s.silo.rooms[p.room]?.staff.includes(p.id)) say(`${at} thinks they work on ${p.room}`);
    if (p.last != null && !s.silo.rooms[p.last]) say(`${at} worked on ${p.last}, where there is nothing`);
    if (p.home != null && s.silo.rooms[p.home]?.type !== 'residences') say(`${at} lives on ${p.home}, a ${s.silo.rooms[p.home]?.type}`);
    if (!Number.isInteger(p.hurt * 2) || p.hurt < 0 || p.hurt > BAL.people.hurtDays) say(`${at} is hurt for ${p.hurt}`);
    if (p.out != null && !s.trips.some((t) => t.id === p.out && t.who.includes(p.id))) say(`${at} is out on trip ${p.out}, which is not`);
    if (p.pin && p.room == null && p.last == null && p.age < BAL.people.rests) say(`${at} is kept to a place they do not have`); // whoever rests keeps it, because the player chose their place
    if (p.history.length > BAL.meta.historyLines || p.history.some((h) => !h.text || !(h.day >= 0))) say(`${at} has a strange page`);
    for (const [other, kind] of Object.entries(p.bonds)) if (!BACK[kind] || (s.people[other] || outside.get(other))?.bonds[p.id] !== BACK[kind] || Number(other) === p.id) say(`${at} is ${kind} of ${other}, who says ${s.people[other]?.bonds[p.id]}`);
    if (Object.values(p.bonds).filter((k) => k === 'partner').length > 1) say(`${at} has two partners`);
    if (![1, 2, 3, 4, 5].includes(p.stars) || !(p.learned >= 0) || (p.learned && !(p.learned < BAL.work.starDays[p.stars - 1]))) say(`${at} has ${p.stars} stars and ${p.learned} days towards the next`);
    if (typeof p.educated !== 'boolean') say(`${at} went to School: ${p.educated}`);
    if (!Array.isArray(p.kin) || p.kin.some((x) => !Number.isInteger(x) || x === p.id)) say(`${at} has strange relatives: ${p.kin}`);
    if (p.legend && !(getLegend(p.legend) && s.flags[`legend_${p.legend}`] && p.stars === 5)) say(`${at} is ${p.legend}, with ${p.stars} stars, and has not been met`);
  }
  for (const h of all) if (h.type === 'residences' && people.filter((p) => p.home === h.id).length > bedsIn(h)) say(`too many people on floor ${h.floor}`);
  for (const l of LEGENDS) { const n = people.filter((p) => p.legend === l.id).length; if (isMet(s, l) ? n !== 1 && !s.graves.some((g) => g.name.includes(l.lastName)) : n) say(`${n} of ${l.name}, met: ${isMet(s, l)}`); }
  if (people.length > BAL.people.full + LEGENDS.length || s.hopes.some((h) => !h.after) || s.stats.most < people.length) say(`${people.length} people, and never more than ${s.stats.most}, and babies are hoped for after ${JSON.stringify(s.hopes)}`);
  // Nobody stands about while there is a job, but for those who will be wanted in what is being built, or sleeps on the stairs while there is a bed.
  if (all.some((x) => inUse(s, x) && x.staff.length < placesIn(x) && (toSpare(s) || settle(s).length)) && !s.meta.gameOver) say(`${freePeople(s).length} with nothing to do, and jobs open on ${all.filter((x) => inUse(s, x) && x.staff.length < placesIn(x)).map((x) => x.floor)}`);
  if (r.homeless.length && r.homes.some((h) => r.living.get(h.id).length < bedsIn(h)) && !s.meta.gameOver) say(`${r.homeless.length} without a bed, and there are beds`);
  if (s.door && (!getLegend(s.door.id) || getLegend(s.door.id).own || isMet(s, getLegend(s.door.id)))) say(`${s.door.id} is at the Gate`);
  for (const g of s.graves) { own(g); if (!g.name || !g.cause || !(g.day >= 1 && g.day <= c.day)) say(`the grave of ${g.name}: ${g.cause}, day ${g.day}`); }
  if (s.group) {
    if (!s.group.people.length || !['outside', 'raid', 'radio', 'train'].includes(s.group.from) || (s.group.silo != null && !s.silos[s.group.silo])) say(`a group of ${s.group.people.length} from ${s.group.from}`);
    for (const p of s.group.people) own(p);
  }

  // ---- squads, trips, fights and the others
  if (!(s.stores.scrap >= 0) || !Number.isInteger(s.stores.coils) || s.stores.coils < 0 || Object.keys(s.stores).length !== 2) say(`in the stores: ${JSON.stringify(s.stores)}`);
  if (Object.keys(s.squads).sort().join() !== all.filter((x) => x.type === 'barracks').map((x) => x.id).sort().join()) say(`squads ${Object.keys(s.squads)}, and Barracks on ${all.filter((x) => x.type === 'barracks').map((x) => x.id)}`);
  const names = Object.values(s.squads).map((q) => q.name);
  if (names.some((n) => !n) || new Set(names).size !== names.length) say(`squads called ${names}`);
  if (s.gate.spots.length !== 3 || s.gate.spots.some((x, n) => x && (!SPOTS[x.what] || !(x.ready <= c.day + BAL.gate.ready) || typeof x.broken !== 'boolean' || n >= gate.spotsOpen(s)))) say(`beside the door: ${JSON.stringify(s.gate.spots)}`);
  for (const [id, day] of Object.entries(s.won)) if (!getTreasure(id) || !(day >= 1 && day <= c.day)) say(`${id} was won on day ${day}`);
  const pages = TREASURES.filter((t) => t.kind === 'page' && s.won[t.id]).length;
  if (!(s.pages >= pages && s.pages <= BAL.silos.toWin.pages)) say(`${s.pages} pages of the Record, and ${pages} were won`);
  for (const set of SETS) {
    const n = Object.values(s.squads).filter((q) => q.gun === set || q.wear === set).length;
    if (n > s.sets[set]) say(`${n} squads carry ${set}, and there are ${s.sets[set]}`);
    if (s.sets[set] && getTreasure(set) && !s.won[set]) say(`there are ${set}, and nobody ever won them`);
  }
  for (const [id, q] of Object.entries(s.squads)) if ((q.gun && GEAR[q.gun]?.slot !== 'gun') || (q.wear && !['armor', 'bag'].includes(q.wear))) say(`squad ${id} carries ${q.gun} and ${q.wear}`);
  if (s.making && (!SETS.includes(s.making.set) || !(s.making.ready > 0))) say(`the Armory makes ${JSON.stringify(s.making)}`);
  if (s.study && !s.silos[s.study.silo]) say(`the Laboratory studies ${JSON.stringify(s.study)}`);
  if (s.line && !s.silos[s.line.silo]) say(`the train goes to ${JSON.stringify(s.line)}`);
  if (new Set(s.guests.map((g) => g.id)).size !== s.guests.length || s.guests.some((g) => !['raid', 'radio', 'train'].includes(g.from) || !s.silos[g.silo] || !(g.count > 0) || !(g.at >= 1))) say(`on the way here: ${JSON.stringify(s.guests)}`);
  if (s.trips.length > 1) say(`${s.trips.length} trips at once`);
  for (const t of s.trips) if (!s.silos[t.silo] || (t.treasure && !getTreasure(t.treasure))) say(`trip ${t.id} goes to ${t.silo}, for ${t.treasure}`);
  if (s.raids.won > s.raids.count || s.raids.row > s.raids.won) say(`${s.raids.won} raids won of ${s.raids.count}, ${s.raids.row} in a row`);
  for (const t of s.trips) for (const id of t.who) if (!s.people[id] || (s.people[id].out !== t.id && !t.fought)) say(`trip ${t.id} has ${s.people[id]?.firstName ?? id}, who is not on it`);
  if (s.fight && (!ENEMIES[s.fight.enemy.id] || !(s.fight.enemy.strength > 0) || s.fight.who.some((id) => !s.people[id]))) say('a strange fight');
  for (const def of SILOS) {
    const m = s.silos[def.id];
    if (!m) { say(`${def.name} is missing`); continue; }
    if (!rivals.STANCES[m.stance] || (m.stance === 'taken') !== m.taken || Math.abs(m.liking) > 100) say(`${def.name} is ${m.stance} at ${m.liking}, taken ${m.taken}`);
    else if (!m.taken && m.stance === 'friend' && m.liking < BAL.silos.friend) say(`${def.name} is a friend at ${m.liking}`);
  }

  // ---- what the player is told
  if (s.diary.length > BAL.meta.diaryDays || s.diary.some((d, i) => i && d.day <= s.diary[i - 1].day)) say(`a diary of ${s.diary.map((d) => d.day)}`);
  for (const d of s.diary) if (d.news.length > BAL.meta.newsADay) say(`${d.news.length} lines in the diary for day ${d.day}`);
  for (const n of s.diary.at(-1)?.news || []) for (const x of n.text ? badWords(n.text) : ['a line with nothing in it']) say(`in the diary: ${x}`);
  if (s.questions.open && !getQuestion(s.questions.open.id)) say(`question ${s.questions.open.id}`);
  return bad;
}

/** Everything the screen says about this silo that is not so. */
export function checkTold(s) {
  const bad = [], say = (t) => bad.push(t), r = reckon(s), list = needs(s), need = (id) => list.find((n) => n.id === id);
  const text = (t, where) => { for (const x of badWords(t)) say(`${where}: ${x}`); if (!t) say(`${where} says nothing`); };
  for (const n of list) {
    text(n.line, n.id);
    if (n.level !== 'good') text(n.more, n.id);
    if (!(n.share >= 0 && n.share <= 1) || n.build.some((t) => !getRoom(t))) say(`${n.id}: ${JSON.stringify(n)}`);
  }
  for (const key of ['food', 'water']) if ((need(key).level === 'short') !== goShort(s, key) > 0) say(`${key} is ${need(key).level}, and ${goShort(s, key)} go without`);
  if ((need('power').level === 'short') !== r.dark.size > 0) say(`power is ${need('power').level}, with ${r.dark.size} floors dark`);
  if (list.map((n) => n.id).join() !== (rooms(s).some((x) => x.type === 'barracks') || s.raids.coming || s.raids.count ? 'food,water,power,safety' : 'food,water,power')) say(`the bars are ${list.map((n) => n.id)}`);
  const red = mostWanted(s);
  if (list.some((n) => n.level === 'short') && red?.level !== 'short') say(`the most wanted is ${red?.id}, and something is short`);
  const room = roomFor(s);
  if (room.people !== r.people || room.room > r.beds) say(`${room.people} people, room for ${room.room}`);
  const mood = moodOf(s);
  for (const w of [...mood.why, ...wants(s)]) text(w.text, 'the mood');

  // The help button: something that can be done, where it says, for what it says.
  const h = suggest(s);
  text(h.title, 'help'); text(h.line, 'help');
  if (h.afford !== (s.stores.scrap >= h.cost && s.stores.coils >= h.coils)) say(`help: ${h.title} for ${h.cost} and ${h.coils} coils, with ${s.stores.scrap} and ${s.stores.coils}`);
  const { to, type, floor } = h.goes || {};
  const can = !to || (to === 'gate' ? !!(s.door || s.group) : to === 'gear' ? gear.free(s, h.goes.set) > 0 : to === 'world' ? s.silos[h.goes.silo].met && send(s, fights.squadsHome(s).map((q) => q.id), { silo: h.goes.silo }).ok && !!has(s, h.goes.silo) : to === 'build' ? !!type || isEmpty(s, floor) : !!roomOn(s, floor));
  if (type && isNear(type) && !findsHands(s, type, to === 'build' && s.silo.floors[floor - 1].open ? floor : 0)) say(`help: ${h.title} ${h.line} And nobody would work there.`);
  if (!can) say(`help leads nowhere: ${h.title} ${h.line} ${JSON.stringify(h.goes)}`);
  if (type && to === 'build') { const a = build.build(s, floor, type); if (!a.ok && !a.short) say(`help: ${h.title} ${h.line} But: ${a.why}`); if (a.cost !== h.cost) say(`help: ${h.title} for ${h.cost}, and it costs ${a.cost}`); }
  // The little arrows: three at the most, each can be paid, and what is short comes first.
  const up = arrows(s);
  if (up.length > 3 || up.some((x, i) => { const a = build.raise(s, x.floor); return !a.ok || a.cost !== x.cost || a.coils !== x.coils || a.to !== x.to || roomOn(s, x.floor).type === 'residences' || (x.need && i && !up[i - 1].need); })) say(`arrows: ${JSON.stringify(up)}`);
  for (const x of rooms(s)) if (x.type === 'residences') text(homesLine(s, x.floor), `the Homes on floor ${x.floor}`);
  return bad;
}

/** The levels of every kind of place, the best first, without Homes. */
const levels = (s) => rooms(s).filter((x) => !['residences', 'airlock'].includes(x.type)).reduce((o, x) => ({ ...o, [x.type]: [...(o[x.type] || []), x.rank].sort((a, b) => b - a) }), {});
/** Look at a silo after every part of its days, and at everything it says. A level never falls: not by raiders, nor in the dark, nor for want of people. */
function watched(game, days, kind, bad) {
  const { seed } = game.state.meta; let had = {};
  play(game, days, kind, (s) => {
    if (bad.length >= 40) return;
    for (const t of [...checkState(s), ...checkTold(s)]) bad.push(`${kind} ${seed}, day ${s.clock.day}.${s.clock.shift}: ${t}`);
    const now = levels(s);
    if (kind !== 'changer') for (const [type, list] of Object.entries(had)) if (list.some((n, i) => !(now[type]?.[i] >= n))) bad.push(`${kind} ${seed}, day ${s.clock.day}.${s.clock.shift}: ${type} was at ${list} and is at ${now[type]}`);
    had = now;
  });
  if (game.store.unknownActionTypes.size) bad.push(`no reducer for ${[...game.store.unknownActionTypes]}`);
}

function everyKind() {
  for (const [kind, days, seeds] of [['sensible', 45, [1, 2]], ['careless', 60, [3, 4, 5]], ['changer', 35, [6]], ['sender', 35, [7]], ['dearest', 40, [8]], ['alone', 40, [9]], ['half', 40, [14]], ['onlyHomes', 40, [10]], ['noisy', 25, [11]], ['none', 30, [12, 13]]]) {
    const bad = [];
    for (const seed of seeds) watched(newSilo({ seed }), days, kind, bad);
    none(bad, `${kind}: ${seeds.length > 1 ? `${seeds.length} silos` : 'a silo'} for ${days} days, and no rule broken`);
  }
}

// --------------------------------------------------------- pressing anything ---

/** Everything that could be pressed just now, wise or not: [what, a function that gives an answer]. */
function buttons(s, rng) {
  const out = [], all = rooms(s), some = (list, n = 3) => rng.sample(list, n), open = s.silo.floors.filter((f) => f.open).map((f) => f.n), dig = s.silo.digging;
  const add = (what, make) => out.push([what, make]);
  for (const n of some(emptyFloors(s))) add('build', () => build.build(s, n, rng.pick(CHOICES)));
  add('open', () => build.build(s, build.nextFloor(s), rng.pick(CHOICES)));
  for (const x of some(all)) { add('change', () => build.build(s, x.floor, rng.pick(CHOICES))); add('raise', () => build.raise(s, x.floor)); }
  if (raised) add('lower', () => build.lower(s, raised));
  for (const x of all) { if (x.paid || x.fresh) add('undo', () => build.undo(s, x.floor)); if (x.wrecked) add('mend', () => build.mend(s, x.floor)); }
  if (dig) add('undo the floor', () => build.undo(s, dig.floor));
  add('night', () => night(s));
  add('swap', () => build.swap(s, rng.pick(open), rng.pick(open)));
  for (const p of some(everybody(s))) add('place', () => place(s, p.id, rng.pick(all).id));
  for (const p of everybody(s).filter((x) => x.pin).slice(0, 2)) add('unpin', () => unpin(s, p.id));
  for (const f of s.silo.floors) if (f.thief) add('catch', () => catchThief(s, f.n));
  if (s.group) { add('welcome', () => welcome(s)); add('turn away', () => turnAway(s)); }
  if (s.door) add('let in', () => lives.letIn(s));
  const squads = Object.keys(s.squads), silo = rng.chance(0.5) ? rng.pick([6, 17]) : rng.pick(SILOS).id;
  if (squads.length) { const who = rng.sample(squads, rng.int(1, 2)); add('send', () => send(s, who, { silo, take: rng.chance(0.3), push: rng.pick(PUSHES).id })); add('give', () => gear.give(s, rng.pick(squads), rng.pick([...SETS, 'pipe', null]))); }
  add('door', () => gate.better(s));
  add('spot', () => gate.put(s, rng.int(0, 2), rng.pick([...Object.keys(SPOTS), null])));
  add('mend all', () => gate.mendAll(s));
  add('make', () => gear.make(s, rng.pick(SETS)));
  add('study', () => study(s, silo)); add('ask', () => ask(s, silo)); add('line', () => lineTo(s, rng.pick([silo, 6, null])));
  add('gift', () => rivals.gift(s, silo));
  if (s.questions.open) for (const n of [0, 1, 2]) add('answer', () => answer(s, n));
  return out;
}
let raised = null; // what 'raise' did last
const PAID = ['build', 'open', 'change', 'raise', 'mend', 'swap', 'door', 'spot', 'mend all', 'make', 'night'];
/** A copy with whatever this choice began finished, as the button shows it. */
function done(s, busy) {
  const now = structuredClone(s), find = () => { apply(now, findHomes(now, { only: true })?.actions || []); apply(now, settle(now)); };
  if (now.silo.digging && !busy.has(`floor ${now.silo.digging.floor}`)) apply(now, [{ type: 'DUG' }]);
  touch(now);
  for (const x of rooms(now)) if (isBusy(now, x) && !busy.has(`${x.id} ${x.busyUntil} ${x.type}`)) apply(now, [{ type: 'BUILT', id: x.id }]);
  find();
  return now;
}

/** Everything the others have is here, with somewhere to use it, and two of them are friends. */
function everythingWon(s) {
  apply(s, TREASURES.flatMap((t) => [{ type: 'WON', id: t.id }, ...(t.kind === 'set' ? [{ type: 'SETS', set: t.id }] : [])]));
  const free = [...emptyFloors(s), ...rooms(s).filter((x) => ['recycling', 'barracks', 'market'].includes(x.type) && !isBusy(s, x)).sort((a, b) => ['recycling', 'market', 'barracks'].indexOf(a.type) - ['recycling', 'market', 'barracks'].indexOf(b.type)).map((x) => x.floor)];
  for (const type of ['armory', 'laboratory', 'station', 'radio_room', 'workshop']) if (!rooms(s).some((x) => x.type === type)) { const floor = free.shift(); apply(s, [{ type: 'BUILD', floor, to: type, until: 0 }, { type: 'BUILT', id: String(floor) }]); s.met[type] ??= s.clock.day; }
  for (const id of [6, 17]) Object.assign(s.silos[id], { met: true, liking: 90, stance: 'friend' });
  delete s.won.orchard; delete s.won.rifles; // so there is something left to study
  s.sets.rifles = 0; for (const q of Object.values(s.squads)) if (q.gun === 'rifles') q.gun = null;
  touch(s); apply(s, settle(s)); touch(s);
}

function clumsily(olds) {
  const bad = [], wrong = [], money = [], pressed = {}, tried = {};
  for (const [i, { state }] of [{ state: begin(newSilo({ seed: 4 })).state }, ...olds].entries()) {
    const g = again(state), rng = new Rng(7919 + i);
    raised = null;
    if (i === olds.length) { g.state.stats.most = 500; for (const p of everybody(g.state)) p.educated = !isChild(p); everythingWon(g.state); touch(g.state); } // everybody has been to School, and every treasure is here

    for (let part = 0; part < 6 * TIME.cyclesPerDay && bad.length < 40; part++) {
      const s = g.state;
      if (rng.chance(0.3)) apply(s, [{ type: 'STORES', add: { scrap: reckon(s).scrap + (i === olds.length ? 900 : 100), coils: rng.int(0, 3) } }]); // or there is little to press
      for (let n = 0; n < 9; n++) {
        const all = buttons(s, rng), names = [...new Set(all.map(([k]) => k))], kind = names.includes('undo the floor') && !pressed['undo the floor'] ? 'undo the floor' : rng.chance(0.4) ? names.sort((a, b) => (pressed[a] || 0) - (pressed[b] || 0) || (tried[a] || 0) - (tried[b] || 0))[0] : rng.pick(names), [what, make] = rng.pick(all.filter(([k]) => k === kind)), a = make();
        tried[kind] = (tried[kind] || 0) + 1;
        if (!a.ok) { if (!a.why && what !== 'unpin') wrong.push(`${what} is refused without a reason`); for (const x of badWords(a.why || '')) wrong.push(`${what}: ${x}`); if (a.short && s.stores.scrap >= a.cost && s.stores.coils >= (a.coils || 0)) money.push(`${what} is too dear at ${a.cost}, with ${s.stores.scrap}`); continue; }
        const before = JSON.stringify(s), busy = new Set([...rooms(s).filter((x) => isBusy(s, x)).map((x) => `${x.id} ${x.busyUntil} ${x.type}`), ...s.gate.spots.map((x, i) => x && `spot ${i} ${x.ready}`), s.silo.digging && `floor ${s.silo.digging.floor}`]), had = s.stores.scrap, coils = s.stores.coils;
        let said;
        try { said = preview(s, a.actions).after; } catch (e) { wrong.push(`${what} cannot be shown first: ${e.message}`); }
        if (JSON.stringify(s) !== before) wrong.push(`showing ${what} changed the silo`);
        g.choose(a);
        if (a.raised || what === 'lower') raised = a.raised;
        pressed[what] = (pressed[what] || 0) + 1;
        if (PAID.includes(what) && !a.back && Math.abs(had - s.stores.scrap - a.cost) > 1e-6) money.push(`${what} said ${a.cost}, and took ${had - s.stores.scrap}`);
        if (PAID.includes(what) && !a.back && coils - s.stores.coils !== (what === 'night' ? -1 : a.coils || 0)) money.push(`${what} said ${a.coils} coils, and took ${coils - s.stores.coils}`);
        if (a.back && Math.abs(s.stores.scrap - had - a.back) > 1e-6) money.push(`${what} said ${a.back} back, and gave ${s.stores.scrap - had}`);
        for (const t of [...checkState(s), ...checkTold(s)]) bad.push(`day ${s.clock.day}, ${what}: ${t}`);
        const is = glance(done(s, busy)), off = said ? Object.keys(is).filter((k) => Math.abs(is[k] - said[k]) > 1e-6) : [];
        if (off.length) wrong.push(`${what}: said ${off.map((k) => `${k} ${said[k]}`)}, and it was ${off.map((k) => `${k} ${is[k]}`)}`);
        while (s.fight) { const f = s.fight, p = rng.pick(PUSHES).id; g.choose({ ok: true, actions: fights.settle(s, f, fights.resolve(s, f, p)).actions }); }
      }
      g.runParts(1);
      while (g.state.fight) { const f = g.state.fight; g.choose({ ok: true, actions: fights.settle(g.state, f, fights.resolve(g.state, f, rng.pick(PUSHES).id)).actions }); }
      for (const t of [...checkState(g.state), ...checkTold(g.state)]) bad.push(`day ${g.state.clock.day}.${g.state.clock.shift}: ${t}`);
      if (g.state.meta.gameOver) g.store.dispatch({ type: 'KEEP_PLAYING' });
    }
  }
  const n = Object.values(pressed).reduce((a, b) => a + b, 0);
  none(bad, `pressing anything at all, ${n} times, breaks no rule`);
  none([...new Set(wrong)], 'each choice did just what it was shown to do, or said why not');
  none([...new Set(money)], 'and cost what it said, to the last scrap');
  none(['build', 'open', 'change', 'raise', 'lower', 'undo', 'undo the floor', 'night', 'mend', 'swap', 'place', 'unpin', 'welcome', 'turn away', 'send', 'give', 'door', 'spot', 'mend all', 'make', 'study', 'ask', 'line', 'gift', 'answer'].filter((k) => !pressed[k]), 'every kind of button was pressed');
  return pressed;
}

// ------------------------------------------------------------ what is near ---

/** Homes, by floor: the sum of what is near them and what makes a noise. */
const nice = (s) => new Map(reckon(s).homes.map((h) => [h.floor, reckon(s).around(h.floor).reduce((n, x) => n + x.n, 0)]));

/** What a place would do for the Homes around it, said before it is built, is what it does. */
function reaching(olds) {
  const wrong = []; let tries = 0;
  for (const { state, seed, day } of olds) for (const type of CHOICES.filter((t) => t !== 'residences')) for (const rank of [1, 3, 5]) {
    const s = structuredClone(state), at = emptyFloors(s)[0] ?? rooms(s).find((x) => x.type === 'recycling')?.floor;
    apply(s, [{ type: 'ROOM', id: '1', patch: {} }]);
    for (const x of rooms(s)) if (x.floor !== at) Object.assign(x, { busyUntil: 0, was: null, fresh: false, paid: 0 });
    if (roomOn(s, at)) apply(s, [{ type: 'BUILD', floor: at, to: 'residences', until: 0 }]);
    if (rank > 1 && !getRoom(type).nice) continue;
    for (const p of everybody(s)) p.educated = !isChild(p); // or it would work like a lower level
    touch(s);
    // Compared with an empty floor, and with power for everything, or a lamp that goes out elsewhere is counted too.
    if (roomOn(s, at)) { for (const p of everybody(s)) if (p.home === String(at)) p.home = null; delete s.silo.rooms[at]; touch(s); }
    const power = reckon(s).power;
    if (power.made < power.used + rank) continue;
    const before = nice(s), said = build.wouldReach(s, at, type, { rank }), living = reckon(s).living;
    apply(s, [{ type: 'BUILD', floor: at, to: type, until: 0 }, { type: 'ROOM', id: String(at), patch: { rank, busyUntil: 0 } }]);
    const x = roomOn(s, at), hands = everybody(s).filter((p) => p.room && s.silo.rooms[p.room].type === 'recycling').slice(0, placesIn(x));
    apply(s, hands.map((p) => ({ type: 'PLACE', who: p.id, room: x.id })));
    if (placesIn(x) && x.staff.length < placesIn(x)) continue;
    tries++;
    const after = nice(s);
    for (const [n, was] of before) {
      const up = said.homes.includes(n), loud = said.noisy.includes(n), by = after.get(n) - was, name = `seed ${seed} day ${day}: a ${type} at level ${rank} on floor ${at}, for floor ${n}`;
      if (!up && !loud && by) wrong.push(`${name}: said nothing, and it was ${by}`);
      if (loud && !up && by !== BAL.comfort.noise && by) wrong.push(`${name}: said it would be noisier, and it was ${by}`);
      if (up && !loud && by !== BAL.comfort.lamp) wrong.push(`${name}: said one more nice place, and it was ${by}`);
    }
    const sum = (list) => list.reduce((n, f) => n + living.get(String(f)).length, 0);
    if (said.near !== sum(said.homes) || said.hear !== sum(said.noisy)) wrong.push(`${said.near} people near it, and ${sum(said.homes)} live there`);
  }
  none(wrong, `what a place would do for the Homes around it is what it does, ${tries} times`);
}

/** A silo with just these places in it, all floors down to 24 open, and nobody at home or at work: [[floor, kind, more]]. */
function only(list, { cycle = 9 } = {}) {
  const s = structuredClone(newSilo({ seed: 5 }).state);
  s.silo.rooms = {}; s.squads = {}; s.wait = null; s.guide.done = true;
  Object.assign(s.clock, { cycle, day: Math.floor(cycle / TIME.cyclesPerDay) + 1, shift: cycle % TIME.cyclesPerDay });
  for (const p of everybody(s)) Object.assign(p, { home: null, room: null, last: null });
  s.silo.floors.forEach((f) => { f.open = f.n <= 24; });
  for (const [n, type, more] of [[1, 'airlock'], ...list]) Object.assign(addRoom(s, n, type), more);
  return touch(s);
}
const NICE = CHOICES.filter((t) => getRoom(t).nice);

/** A nice place reaches as many floors as its level, one of a kind counts, and noise carries one floor. */
function distances() {
  const wrong = [], is = (what, a, b) => { if (a !== b) wrong.push(`${what}: ${a}, not ${b}`); };
  const level = (list, today = false) => { const s = only([[10, 'residences'], ...list]); return today ? reckon(s).levelAt(10) : staysAt(rooms(s), 10, s.clock.cycle); };
  for (const type of NICE) for (let rank = 1; rank <= BAL.silo.ranks; rank++) {
    const far = rank + (getRoom(type).far || 0);
    is(`how far a ${type} at level ${rank} reaches`, reachOf(type, rank), far);
    for (const n of [10 - far, 10 + far].filter((k) => k > 1)) is(`a ${type} at level ${rank}, ${far} floors away`, level([[n, type, { rank }]]), 2);
    for (const n of [10 - far - 1, 10 + far + 1].filter((k) => k > 1)) is(`a ${type} at level ${rank}, ${far + 1} floors away`, level([[n, type, { rank }]]), 1);
  }
  is('two Parks', level([[9, 'park'], [12, 'park', { rank: 5 }]]), 2);
  for (let k = 1; k <= NICE.length; k++) is(`${k} kinds of nice place`, level(NICE.slice(0, k).map((t, i) => [i % 2 ? 11 + (i >> 1) : 9 - (i >> 1), t, { rank: 5 }])), Math.min(BAL.silo.ranks, 1 + k));
  for (const type of CHOICES.filter((t) => getRoom(t).noisy)) {
    is(`a Park, and a ${type} next door`, level([[12, 'park', { rank: 2 }], [9, type]]), 1);
    is(`a Park, and a ${type} on both sides`, level([[12, 'park', { rank: 2 }], [9, type], [11, type]]), 1);
    is(`a Park, and a ${type} two floors away`, level([[12, 'park', { rank: 2 }], [8, type]]), 2);
    is(`a ${type} next door and nothing nice`, level([[9, type]]), 1);
  }
  is('the noisy ones', CHOICES.filter((t) => getRoom(t).noisy).sort().join(), 'generator_hall,recycling');
  // Today only what is there and works counts; but what they have they keep.
  is('a Park', level([[9, 'park']], true), 2);
  for (const [what, more] of [['nobody has finished', { busyUntil: 99 }], ['raiders wrecked', { wrecked: true }]]) { is(`a Park ${what}, today`, level([[9, 'park', more]], true), 1); is(`a Park ${what}, for what they keep`, level([[9, 'park', more]]), 2); }
  is('a Canteen with nobody in it, today', level([[9, 'cafeteria']], true), 1);
  is('a Canteen with nobody in it, for what they keep', level([[9, 'cafeteria']]), 2);
  none(wrong, 'a nice place reaches as many floors as its level, one of each kind counts, noise carries one floor, and five levels are the most');
}

/** Mornings go by, and nothing else but what Homes do: [the levels of the Homes after each]. */
function mornings(s, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    for (const [cycle, shift] of [[TIME.cyclesPerDay - s.clock.shift, 0], [1, 1]]) { s.clock.cycle += cycle; s.clock.day = Math.floor(s.clock.cycle / TIME.cyclesPerDay) + 1; s.clock.shift = shift; apply(touch(s), growHomes(s)?.actions || []); touch(s); }
    out.push(rooms(s).filter((x) => x.type === 'residences').map((x) => x.rank).join(''));
  }
  return out;
}
/** The same with a Generator at the bottom, and people at work in it. */
function lit(list, more) {
  const s = only([...list, [24, 'generator_hall', { rank: 3 }]], more);
  apply(s, everybody(s).filter((p) => !isChild(p)).slice(0, 12).map((p) => ({ type: 'PLACE', who: p.id, room: '24' })));
  return touch(s);
}
/** Homes grow by themselves when it is nice there, and only go back when the player has taken something away. */
function homesGrow() {
  const wrong = [], is = (what, a, b) => { if (String(a) !== String(b)) wrong.push(`${what}: ${a}, not ${b}`); };
  const fed = (s) => { s.short.food = s.short.water = 0; return s; };
  is('beside a Park', mornings(lit([[10, 'residences'], [9, 'park']]), 5), '1,2,2,2,2');
  is('three of them, two at level 2', mornings(lit([[8, 'residences', { rank: 2 }], [9, 'park'], [10, 'residences'], [14, 'residences'], [15, 'pool']]), 6), '211,221,222,222,222,222');
  is('with nothing nice', mornings(lit([[10, 'residences']]), 5), '1,1,1,1,1'); is('in the dark', mornings(only([[10, 'residences'], [9, 'park']]), 5), '1,1,1,1,1');
  { const s = lit([[10, 'residences'], [9, 'park']]); s.short.food = 2; is('while food is short', mornings(s, 4), '1,1,1,1'); is('and once there is enough', mornings(fed(s), 3), '1,2,2'); }
  // Two mornings in a row it is: one of them without the Park begins again.
  { const s = lit([[10, 'residences'], [9, 'park']]); mornings(s, 1); s.silo.rooms[9].wrecked = true; mornings(s, 1); s.silo.rooms[9].wrecked = false; is('with a bad morning between', mornings(s, 3), '1,2,2'); }
  // Raiders, the dark and empty jobs take nothing away.
  for (const [what, more, type] of [['a Park that raiders wrecked', { wrecked: true }, 'park'], ['a Canteen with nobody in it', {}, 'cafeteria'], ['a Park that is being made again', { busyUntil: 1e6 }, 'park']]) is(what, mornings((type === 'park' ? lit : only)([[10, 'residences', { rank: 2 }], [9, type, more]]), 12), Array(12).fill('2'));
  // The player does: the button says so, and it takes four mornings, and a level at a time.
  const lost = lit([[10, 'residences', { rank: 3 }], [9, 'park'], [11, 'pool'], [12, 'residences']]); lost.stores.scrap = 1e4; lost.stats.most = 500; touch(lost);
  const a = build.build(lost, 9, 'recycling'), b = build.build(lost, 11, 'clinic'), c = build.build(lost, 20, 'recycling'), d = build.swap(lost, 9, 20);
  is('a Scrapyard instead of the Park', JSON.stringify(a.falls), JSON.stringify([{ floor: 10, to: 1 }])); is('a Clinic instead of the Pool', JSON.stringify(b.falls), JSON.stringify([{ floor: 10, to: 2 }]));
  is('what the button says', b.warn, 'The Homes on floor 10 would go back to level 2.'); is('a Scrapyard far away', c.warn, undefined); is('the Park somewhere else', JSON.stringify(d.falls), JSON.stringify([{ floor: 10, to: 2 }]));
  apply(lost, a.actions); apply(lost, [{ type: 'BUILT', id: '9' }]); is('after that', mornings(lost, 9), '31,32,32,22,22,22,22,12,12');
  // Nobody loses a bed over it.
  { const s = lit([[10, 'residences', { rank: 2 }]]); apply(s, [{ type: 'JOIN', people: makeGroup(s, new Rng(3), 12), how: '' }]); apply(touch(s), findHomes(s).actions); is('with everybody in bed', [reckon(touch(s)).homeless.length, ...mornings(s, 8)], `0,${Array(8).fill('2')}`); addRoom(s, 12, 'residences'); is('and with more beds', mornings(s, 2), '11,11'); apply(touch(s), findHomes(s, { only: true })?.actions || []); is('and nobody is on the stairs', reckon(touch(s)).homeless.length, 0); }
  is('the next level of Homes', build.raise(lost, 10).why, 'Homes grow by themselves.');
  none(wrong, 'Homes grow after two good mornings, one of them a morning, and only go back when the player took something away, which the button says before, and never when a bed would be lost');
}

/** "36 people, room for 48": when that many live here, they have beds, and food and water. */
function roomFull(olds) {
  const wrong = []; let tries = 0;
  for (const { state, seed, day } of olds) {
    const g = again(state), s = g.state;
    for (const p of everybody(s)) if (p.hurt) g.store.dispatch({ type: 'HEAL', who: p.id, by: p.hurt });
    const { room, people } = roomFor(s);
    if (room <= people || s.trips.length) continue;
    tries++;
    g.store.dispatch({ type: 'JOIN', people: makeGroup(s, streamFor(seed, 'room', day), Math.min(room, BAL.people.full) - people) });
    g.settle();
    for (let i = 0; i < 40; i++) g.store.dispatchAll(changeJobs(s)?.actions || []);
    const r = reckon(s), without = Math.max(goShort(s, 'food'), goShort(s, 'water'));
    // Those who are new are not all growers, so a little less than was hoped for is fair.
    if (r.homeless.length || without > room * 0.06) wrong.push(`seed ${seed} day ${day}: room for ${room}, but then ${r.homeless.length} have no bed and ${without} go without`);
  }
  ok(tries >= 3, 'there are silos with room to spare', tries);
  none(wrong, `there is room for as many as it says, ${tries} times`);
}

/** Everybody has found the work they would find in a few days. */
const settled = (s, times = 40) => { apply(s, settle(s)); for (let i = 0; i < times; i++) { const a = changeJobs(s)?.actions; if (!a) break; apply(s, a); } return s; };

/** "Power for 14 floors", and so on: with the people who are here, once they have gone where they are needed, that is what there is. */
function byHand(olds) {
  const wrong = []; let tries = 0, more = 0;
  for (const { state, seed, day } of olds) {
    const s = structuredClone(state), can = canDo(s), light = Math.floor(can.power) - reckon(s).power.used;
    if (light <= 0 || s.raids.coming) continue;
    tries++;
    if (can.power > reckon(s).power.made + 1) more++;
    // As many more floors as it says there is light for: Homes, which need nobody to work there.
    for (const f of s.silo.floors.filter((x) => !roomOn(s, x.n)).slice(0, light)) { Object.assign(f, { open: true, thief: null }); addRoom(s, f.n, 'residences'); }
    settled(touch(s));
    const r = reckon(s);
    if (r.dark.size) wrong.push(`seed ${seed} day ${day}: light for ${light} more floors, and then ${r.dark.size} are dark`);
    for (const key of ['food', 'water']) if (goShort(s, key) > goShort(state, key)) wrong.push(`seed ${seed} day ${day}: and ${goShort(s, key)} without ${key}, and it was ${goShort(state, key)}`);
  }
  ok(tries >= 3 && more, 'there are silos with light to spare, and some where people would have to go and make it', `${tries} and ${more}`);
  none(wrong, `there is light for as many floors as it says, ${tries} times`);
}

/** Without scrap nothing can be mended or built, and nobody comes: so a few always work in the Scrapyard, in a silo that is too small for all its places too. */
function aFewForScrap() {
  const wrong = [];
  for (const n of [20, 26, 40]) {
    const s = only([[3, 'residences', { rank: 3 }], [6, 'recycling'], [7, 'generator_hall', { rank: 3 }], [8, 'hydroponics', { rank: 3 }], [9, 'water_reclaimer', { rank: 3 }], [10, 'barracks', { rank: 3 }], [11, 'barracks', { rank: 3 }], [12, 'barracks', { rank: 3 }], [13, 'cafeteria']]), crew = everybody(s).filter(canWork), at = (type) => rooms(s).filter((x) => x.type === type).reduce((k, x) => k + x.staff.length, 0);
    s.raids.count = 30; s.clock.day = 60; const more = makeGroup(s, new Rng(n), n - crew.length).map((p) => ({ ...p, age: 30 })); apply(s, [{ type: 'JOIN', people: more }]); crew.push(...more.map((p) => s.people[p.id])); for (const p of crew) p.educated = true;
    // Everybody is in the squads to begin with, and the squads are far weaker than what comes.
    crew.forEach((p, i) => apply(s, [{ type: 'PLACE', who: p.id, room: String(10 + (i % 3)) }])); settled(touch(s));
    if (at('recycling') < BAL.moving.scrap) wrong.push(`${everybody(s).filter(canWork).length} who can work, and ${at('recycling')} of them in the Scrapyard, ${at('barracks')} in the squads`);
    const r = reckon(touch(s)); if (r.dark.size || goShort(s, 'food') > r.people / 10 || goShort(s, 'water') > r.people / 10) wrong.push(`${n}: ${r.dark.size} dark, and ${goShort(s, 'food')} and ${goShort(s, 'water')} of ${r.people} go without food and water`);
    if (changeJobs(s)) wrong.push(`${n}: they never come to rest`);
  }
  none(wrong, 'a few always work in the Scrapyard, and nothing is short for it');
}

/** "Nobody is free to work there yet." */
function nobodyFree(olds) {
  const wrong = [], said = { some: 0, none: 0 };
  for (const { state, seed, day } of olds) for (const type of CHOICES.filter((t) => getRoom(t).jobs && (getRoom(t).makes === 'scrap' || !getRoom(t).each || isNear(t)))) {
    const s = structuredClone(state), empty = emptyFloors(s)[0], at = empty ?? s.silo.floors.find((f) => !f.open).n, n = wouldWork(s, type, empty ?? 0);
    for (const x of rooms(s)) Object.assign(x, { busyUntil: 0, was: null, fresh: false, paid: 0 });
    s.silo.floors[at - 1].open = true;
    const x = addRoom(s, at, type);
    settled(touch(s));
    said[n ? 'some' : 'none']++;
    if (!!n !== x.staff.length > 0) wrong.push(`seed ${seed} day ${day}: ${n} would work in a new ${type}, and ${x.staff.length} do`);
  }
  ok(said.some && said.none, 'a new place would find people to work in it, or not', JSON.stringify(said));
  none(wrong, `and it is so, ${said.some + said.none} times`);
}

/** People move about on paper first (Board in spots.js). If somebody were worth more there than here, or less, they would be sent back and forth for ever. */
function onPaper(olds) {
  const wrong = []; let tries = 0;
  for (const { state, seed, day } of olds) for (const [type, rank] of [['barracks', 1], ['barracks', 2], ['barracks', 3], ['generator_hall', 1], ['generator_hall', 3]]) {
    const s = structuredClone(state), worth = (x) => (type === 'barracks' ? fights.doorStrength(x).strength : reckon(x).power.made);
    s.flags.legend_stoker = 1; for (const p of everybody(s)) p.educated = !isChild(p);
    for (const x of rooms(s)) if (x.type === type) x.rank = Math.max(x.rank, rank);
    touch(s);
    for (const x of rooms(s).filter((y) => y.type === type && inUse(s, y) && !y.staff.some((id) => s.people[id].out))) {
      const b = new Board(s), had = type === 'barracks' ? b.guard : b.made.power, go = b.crew.get(x.id).slice(type === 'barracks' ? 1 : 0), then = apply(structuredClone(s), go.map((p) => ({ type: 'UNPLACE', who: p.id })));
      for (const p of go) b.leave(p);
      if (go.length) tries++;
      const less = [had - (type === 'barracks' ? b.guard : b.made.power), worth(s) - worth(then)];
      if (Math.abs(less[0] - less[1]) > 1e-6) wrong.push(`seed ${seed} day ${day}: ${go.length} leave a ${type} of rank ${x.rank}, and that is ${less[0]} less on paper and ${less[1]} in the silo`);
    }
  }
  ok(tries > 10, 'there are squads and Generators to try it with', `${tries}`);
  none(wrong, `whoever leaves is missed as much as it was reckoned, ${tries} times`);
}

// ------------------------------------------------------- prices, and undoing ---

/** One list for every place: what it costs to build, the same for each of a kind, and what each level costs on top. */
const LEVELS = [null, null, [150, 0, 0], [400, 1, 2], [1000, 4, 5], [2500, 10, 10]];
function prices(olds) {
  const wrong = [], must = (is, what) => { if (!is) wrong.push(what); }, vital = ['residences', 'hydroponics', 'water_reclaimer', 'generator_hall', 'recycling'];
  for (const { state, day } of [{ state: newSilo({ seed: 5 }).state, day: 1 }, ...olds]) {
    const s = structuredClone(state), had = (t) => rooms(s).filter((x) => x.type === t).length + (s.silo.digging?.to === t ? 1 : 0);
    s.guide.done = true;
    for (const type of CHOICES) {
      const { price, at, opens, one } = getRoom(type);
      if (opens) apply(s, [{ type: 'WON', id: opens }]);
      touch(s).stores.scrap = 1e6;
      const n = emptyFloors(s)[0] ?? build.nextFloor(s), deep = s.silo.floors[n - 1].open ? 0 : build.floorCost(n, s), a = n && !(deep && s.silo.digging) && build.build(s, n, type);
      must(build.priceOf(s, type) === price, `day ${day}: the ${had(type) + 1}. ${type} costs ${build.priceOf(s, type)}, of ${price}`);
      if (a && one && had(type)) must(!a.ok && a.why === 'One is enough.', `day ${day}: a second ${type}: ${a.why}`);
      else if (a) must(opens || s.stats.most >= at || (type === 'workshop' && s.raids.won > 0) || (type === 'barracks' && (s.raids.coming || s.raids.count > 0)) ? a.ok && a.cost === price + deep && a.opens === deep : a.why === `At ${at} people.`, `day ${day}: ${type} at ${at}, with ${s.stats.most}: ${a.ok ? `on offer for ${a.cost}` : a.why}`);
      if (a?.ok) { s.stores.scrap = a.cost - 1; const b = build.build(touch(s), n, type), free = !had(type) && vital.includes(type); must(free ? b.ok && b.cost === deep : !b.ok && b.short && b.cost === a.cost && /^You have /.test(b.why), `day ${day}: ${type} for ${a.cost} with one less costs ${b.cost}: ${b.why}`); }
    }
    s.stores.scrap = 1e6; s.stores.coils = 99; for (const p of everybody(s)) p.educated = !isChild(p); touch(s);
    const next = gate.door(s), a = build.raise(s, 1), wants = BAL.gate.opens[next.step];
    must(next.step === 4 || (wants && !s.won[wants]) ? !a.ok && !next.next : a.ok && a.cost === BAL.gate.price[next.step] && !a.coils, `day ${day}: after the ${next.name} comes ${next.next?.name}, for ${a.cost}: ${a.why}`);
    for (const x of rooms(s).filter((y) => y.floor > 1 && y.type !== 'residences' && !isBusy(s, y) && !y.wrecked)) for (let k = 1; k <= BAL.silo.ranks; k++) {
      const t = structuredClone(s), y = t.silo.rooms[x.floor]; y.rank = k; touch(t);
      const a = build.raise(t, x.floor), [cost, coils, educated] = LEVELS[k + 1] || [], name = `day ${day}: ${x.type} from level ${k}`, edu = jobsAt(x.type) ? educated : 0;
      if (!cost) { must(!a.ok && a.why === 'It is as good as it can be.', `${name}: ${a.why}`); continue; }
      must(a.cost === cost && a.coils === coils && a.to === k + 1 && a.educated === edu, `${name} costs ${a.cost}, ${a.coils} coils and ${a.educated} educated`);
      must(a.ok || /^It needs \d+ educated people, and you have/.test(a.why), `${name}: ${a.why}`);
      if (!a.ok) continue;
      if (coils) { t.stores.coils = coils - 1; const b = build.raise(touch(t), x.floor); must(!b.ok && b.short && b.why === 'You need 1 more coil.', `${name}, a coil short: ${b.why}`); t.stores.coils = 99; }
      t.stores.scrap = cost - 1; { const b = build.raise(touch(t), x.floor); must(!b.ok && b.short && /^You have /.test(b.why), `${name}, a scrap short: ${b.why}`); }
      if (edu) { for (const p of everybody(t)) p.educated = false; t.stores.scrap = 1e6; const b = build.raise(touch(t), x.floor); must(!b.ok && !b.short && b.why === `It needs ${edu} educated people, and you have none to spare.`, `${name}, and nobody went to School: ${b.why}`); }
    }
    // What has opened stays open, however few are left.
    for (const p of everybody(s).slice(5)) apply(s, [{ type: 'LEAVE', who: p.id }]);
    if (emptyFloors(s)[0]) for (const type of CHOICES) if ((s.stats.most >= getRoom(type).at || s.won[getRoom(type).opens]) && !(getRoom(type).one && rooms(s).some((x) => x.type === type))) must(build.build(s, emptyFloors(s)[0], type).ok, `day ${day}: ${type} has closed again`);
  }
  // With none of what nobody can live without, and nothing to pay with, it costs nothing; anything else does.
  for (const type of CHOICES) for (const scrap of [0, 1e4]) {
    const s = newSilo({ seed: 5 }).state;
    for (const x of rooms(s)) if (x.type === type) { for (const p of everybody(s)) { if (p.room === x.id) p.room = null; if (p.home === x.id) p.home = null; } delete s.silo.rooms[x.id]; }
    s.stats.most = 500; s.stores.scrap = scrap; if (getRoom(type).opens) s.won[getRoom(type).opens] = 1; touch(s);
    const a = build.build(s, 4, type), must0 = vital.includes(type);
    must(a.cost === (must0 && !scrap ? 0 : getRoom(type).price) && a.ok === (must0 || scrap > 0), `the only ${type}, with ${scrap} scrap, costs ${a.cost}: ${a.why}`);
  }
  // One floor after another, dearer the deeper, and built on in the same press.
  const g = newSilo({ seed: 5 }), s = g.state; s.guide.done = true; s.wait = null; let before = 0, n = 7;
  for (let next = build.nextFloor(s); next; next = build.nextFloor(s)) {
    s.stores.scrap = 1e5; touch(s); const a = build.build(s, next, 'park'), opens = Math.max(20, Math.round(3 * (next - 6) ** 2 / 10) * 10);
    must(next === ++n && a.ok && a.opens === opens && a.cost === opens + 40 && a.cost >= before, `floor ${next} for ${a.cost}, after ${before}: ${a.why}`); before = a.cost;
    if (next < BAL.silo.totalFloors) must(build.build(s, next + 1, 'park').why === `Floor ${next} comes first.`, `floor ${next + 1} before floor ${next}: ${build.build(s, next + 1, 'park').why}`);
    apply(s, a.actions); touch(s);
    must(Math.round(1e5 - s.stores.scrap) === a.cost && s.silo.digging.floor === next && !s.silo.floors[next - 1].open && !build.build(s, next + 1, 'park').ok, `floor ${next} is not being opened`);
    apply(s, [{ type: 'DUG' }]); touch(s); must(s.silo.floors[next - 1].open && roomOn(s, next)?.type === 'park' && !isBusy(s, roomOn(s, next)), `floor ${next} is open with ${roomOn(s, next)?.type} on it`);
  }
  must(n === 40 && !build.build(s, 41, 'park').ok, `something below floor ${n}`);
  none([...new Set(wrong)], 'prices: the same for each of a kind, one list for the levels of every place, a floor opened and built on in one press, and nothing for the first thing nobody can live without');
}

/** All of a silo but what the clock does, so that two can be compared. */
const whole = (s) => {
  const { rev, met, diary, ...c } = structuredClone(s);
  for (const x of Object.values(c.silo.rooms)) x.staff.sort((a, b) => a - b);
  return c;
};
function firstDifference(a, b, path = 'state') {
  for (const k of new Set([...Object.keys(a || {}), ...Object.keys(b || {})])) {
    if (JSON.stringify(a?.[k]) === JSON.stringify(b?.[k])) continue;
    if (a?.[k] && b?.[k] && typeof a[k] === 'object') { const d = firstDifference(a[k], b[k], `${path}.${k}`); if (d) return d; continue; }
    return `${path}.${k} was ${JSON.stringify(a?.[k])} and is ${JSON.stringify(b?.[k])}`;
  }
  return '';
}

/** Thinking better of it, before it is done: everything is as it was. */
function thinkingBetter(olds) {
  const wrong = []; let tries = 0, floors = 0;
  for (const { state, seed, day } of olds) {
    const g = again(state), s = g.state, rng = new Rng(seed);
    g.settle();
    s.stores.scrap = 1e5; if (s.silo.digging) apply(s, [{ type: 'DUG' }]);
    // Somebody hurt, somebody the player placed, and a squad with a name, in as many places as can be.
    for (const x of rooms(s)) if (x.staff.length > 2 && !s.raids.coming && !x.staff.some((id) => s.people[id].out)) { apply(s, [{ type: 'PERSON', id: x.staff[0], patch: { pin: true } }, { type: 'PERSON', id: x.staff[1], patch: { pin: true } }, { type: 'HURT', who: x.staff[1] }]); g.settle(); }
    for (const id of Object.keys(s.squads)) apply(s, [{ type: 'SQUAD', id, patch: { name: `The Lamplighters ${id}`, wins: 3 } }]);
    touch(s);
    const had = whole(s), can = (n) => rng.shuffle([...CHOICES]).map((t) => build.build(s, n, t)).find((a) => a.ok);
    const open = s.silo.floors.filter((f) => f.open).map((f) => f.n);
    for (const n of open) {
      const other = rng.pick(open), a = can(n);
      if (!a) continue;
      g.choose(a);
      reckon(s); // the screen has looked in between
      const b = other !== n && rng.chance(0.5) ? can(other) : null; // and they have changed something else as well
      if (b) g.choose(b);
      tries++;
      if (!g.choose(build.undo(s, n))) wrong.push(`floor ${n} could not be put back`);
      if (b && !g.choose(build.undo(s, other))) wrong.push(`nor floor ${other}`);
      const off = firstDifference(had, whole(s));
      if (off) { wrong.push(`seed ${seed} day ${day}, floor ${n}, ${had.silo.rooms[n]?.type} to ${a.actions.at(-1).to}${b ? ` and floor ${other}` : ''}: ${off}`); break; }
    }
    // And so can the floor that is being opened.
    for (const a of CHOICES.map((t) => build.build(touch(s), build.nextFloor(s), t)).filter((x) => x.ok)) {
      const was = whole(s); floors++;
      if (!g.choose(a) || !s.silo.digging || !g.choose(build.undo(s, s.silo.digging.floor)) || firstDifference(was, whole(s))) wrong.push(`a ${a.actions.at(-1).to} on the next floor: ${firstDifference(was, whole(s))}`);
    }
    const n = open.find((k) => can(k));
    g.choose(can(n)); g.runParts(1);
    if (build.undo(s, n).ok) wrong.push(`floor ${n} can still be put back after it is done`);
    // What cost nothing can be put back as well.
    for (const x of rooms(s).filter((y) => y.type === 'recycling')) delete s.silo.rooms[x.id];
    for (const p of everybody(s)) if (p.room && !s.silo.rooms[p.room]) p.room = null;
    s.stores.scrap = 0; touch(s);
    const at = emptyFloors(s)[0] ?? Number(rooms(s).find((x) => x.type === 'park')?.floor), free = at && roomOn(s, at) ? null : build.build(s, at, 'recycling');
    if (!free) continue;
    if (!free.ok || free.cost || !g.choose(free) || !g.choose(build.undo(s, at)) || roomOn(s, at)) wrong.push(`a Scrapyard for nothing cannot be put back: ${free.why || build.undo(s, at).why}`);
  }
  none(wrong, `until it is done everything can be put back as it was, people and pins and squads and scrap: ${tries} times, and ${floors} times on a new floor`);
}

/** The next level of a place counts at once, and can be taken back with everything it cost for as long as it says. */
function makingBetter(olds) {
  const wrong = []; let tries = 0;
  for (const { state, seed, day } of olds) for (const { floor, type } of rooms(state).filter((x) => x.floor > 1 && x.type !== 'residences')) for (const rank of [1, 2, 3, 4]) {
    const g = again(state), s = g.state, name = `seed ${seed} day ${day}, ${type} on floor ${floor} from level ${rank}`, must = (is, what) => { if (!is) wrong.push(`${name}: ${what}`); }, x = roomOn(s, floor);
    Object.assign(x, { rank, busyUntil: 0, was: null, fresh: false, paid: 0, wrecked: false }); x.staff.splice(placesIn(x)).forEach((id) => { s.people[id].room = null; }); for (const p of everybody(s)) p.educated = !isChild(p);
    Object.assign(s.stores, { scrap: 1e5, coils: 20 }); touch(s); g.settle(); for (let i = 0; i < 30; i++) { const a = changeJobs(touch(s))?.actions; if (!a?.length) break; apply(s, a); } touch(s);
    const a = build.raise(s, floor), had = whole(s), said = changes(preview(s, a.actions)), was = { jobs: placesIn(x), power: powerFor(x) };
    if (!a.ok) { must(/educated/.test(a.why), a.why); continue; }
    if (x.staff.length && x.staff.length < educatedFor(type, rank + 1)) said.length = 0; // so few work there that it goes on as it was
    tries++;
    g.choose(a);
    must(roomOn(s, floor).rank === rank + 1 && placesIn(x) >= was.jobs && powerFor(x) >= was.power, 'it is not better');
    // Food, water and power share the same spare hands, and a better place takes more power: of what there is plenty of there may be a little less, and never of anything else.
    const plenty = NEEDED[type] && reckon(s)[NEEDED[type]].used * BAL.needs.full;
    must(!said.some((c) => ['beds', 'jobs', getRoom(type).makes].includes(c.key) && c.to < c.from && !(c.key === NEEDED[type] && c.to >= plenty)), `it gives less: ${JSON.stringify(said)}`);
    must(g.choose(build.lower(s, a.raised)) && !firstDifference(had, whole(s)), `taken back: ${firstDifference(had, whole(s))}`);
    must(!build.lower(s, a.raised).ok, 'taken back twice');
    g.choose(build.raise(s, floor)); g.runParts(1);
    while (s.fight) g.choose({ ok: true, actions: fights.settle(s, s.fight, fights.resolve(s, s.fight, PUSH)).actions });
    const late = structuredClone(s), b = build.lower(late, a.raised);
    if (b.ok) { apply(late, b.actions); apply(late, settle(late)); touch(late); for (const t of checkState(late)) must(false, `a part later: ${t}`); must(roomOn(late, floor).rank === rank, 'a part later it is not taken back'); }
    g.runParts(1);
    must(!build.lower(s, a.raised).ok, 'taken back a day later');
  }
  none(wrong, `a better place counts at once, and is taken back with all that it cost, ${tries} times`);
}

/** A silo with these places and light enough for all of them, and so many more people with nothing to do. */
function powered(list, more = 0) {
  const s = only([...list, [20, 'generator_hall', { rank: 4 }]]), crew = makeGroup(s, new Rng(7), 12 + more);
  for (const p of crew) Object.assign(p, { age: 30, educated: true });
  apply(s, [{ type: 'JOIN', people: crew, how: '' }]); touch(s);
  for (const p of crew.slice(0, placesIn(s.silo.rooms[20]))) apply(s, [{ type: 'PLACE', who: p.id, room: '20' }]);
  return touch(s);
}
/** The same people get at least a quarter more done at level 2, every further level is as plain a step, and it has its people in the same step: whoever is free, and those it needs who went to School. */
function plenty() {
  const wrong = [], must = (is, what) => { if (!is) wrong.push(what); };
  for (const type of ['hydroponics', 'water_reclaimer', 'generator_hall', 'recycling']) for (const taught of [false, true]) for (const free of [false, true]) {
    const s = powered([[4, type], [6, 'residences'], [7, 'residences']], 30), x = s.silo.rooms[4], all = everybody(s).filter((p) => !isChild(p) && !p.room), crew = all.slice(0, placesIn(x));
    for (const p of crew) { p.educated = taught; apply(s, [{ type: 'PLACE', who: p.id, room: '4' }]); }
    all.slice(crew.length).forEach((p) => { p.age = free ? 30 : 75; p.educated = taught; });
    for (let rank = 1; rank < 5; rank++) {
      Object.assign(s.stores, { scrap: 1e5, coils: 50 }); touch(s);
      const at = `${type} from level ${rank}, ${taught ? 'all' : 'none'} of them went to School${free ? ', and some are free' : ''}`, { makes } = reckon(s), had = makes.get('4'), a = build.raise(s, 4), n = crewOf(s, x).length, said = wouldMake(s, x, rank + 1);
      if (!a.ok) { must(!taught && /educated/.test(a.why), `${at}: ${a.why}`); break; }
      apply(s, a.actions); const now = reckon(touch(s)).makes.get('4');
      must(Math.floor(now + 1e-6) === said, `${at}: it says ${said}, and makes ${now}`);
      must(free ? crewOf(s, x).length === placesIn(x) : crewOf(s, x).length >= n, `${at}: ${crewOf(s, x).length} of ${placesIn(x)} are at work in it at once`);
      if (taught && !free) must(now >= (rank > 1 ? 1.15 : 1.25) * had, `${at}: the same people make ${now / had} times as much`);
      const back = structuredClone(s); apply(back, build.lower(touch(back), a.raised).actions); must(Math.abs(reckon(touch(back)).makes.get('4') - had) < 1e-6, `${at}: taken back it makes ${reckon(back).makes.get('4')}, and not ${had}`);
    }
  }
  // Practised hands are not sent away for beginners who went to School where that would make less. Where it would make more they go, without work if need be, and come back with Undo.
  for (const type of ['hydroponics', 'water_reclaimer', 'generator_hall', 'recycling']) for (const stars of [5, 1]) for (const rank of [2, 3, 4]) {
    const s = powered([[4, type, { rank }], [6, 'residences'], [7, 'residences']], 30), x = s.silo.rooms[4], all = everybody(s).filter((p) => !isChild(p) && !p.room), crew = all.slice(0, placesIn(x)), at = `${type} from level ${rank} with hands of ${stars} stars`;
    for (const p of crew) { Object.assign(p, { educated: false, talent: getRoom(type).talent, stars }); apply(s, [{ type: 'PLACE', who: p.id, room: '4' }]); }
    all.slice(crew.length).forEach((p, i) => Object.assign(p, { age: i < 2 + jobsAt(type, rank + 1) - crew.length ? 30 : 75, educated: true, stars: 1, talent: 'care' }));
    Object.assign(s.stores, { scrap: 1e5, coils: 50 }); touch(s);
    const were = JSON.stringify(everybody(s).map((p) => p.room)), had = reckon(s).makes.get('4'), a = build.raise(s, 4); if (!a.ok) continue;
    apply(s, a.actions); touch(s); must(reckon(s).makes.get('4') >= had - 1e-6, `${at}: it made ${had} and makes ${reckon(s).makes.get('4')}`);
    const later = structuredClone(s); for (let i = 0; i < 4; i++) { touch(later); apply(later, changeJobs(later)?.actions || []); } const then = reckon(touch(later)).makes.get('4'), { made, used } = NEEDED[type] ? reckon(later)[NEEDED[type]] : { made: 0, used: 1 };
    must(then >= had - 1e-6 || made >= used * BAL.moving.spare, `${at}: a day later it makes ${then}, and not ${had}`);
    apply(s, build.lower(s, a.raised).actions); must(JSON.stringify(everybody(s).map((p) => p.room)) === were, `${at}: taken back, somebody is not where they were`);
  }
  for (const [i, k] of BAL.work.better.entries()) if (i) must(k - BAL.work.better[i - 1] >= 0.249, `level ${i + 1} is no step: ${k}`);
  // Whoever will be wanted in a place that is being built is not free, and does not go to a better one.
  const s = powered([[4, 'recycling'], [6, 'residences'], [7, 'residences'], [5, 'hydroponics', { busyUntil: 99 }]], 10), all = everybody(s).filter((p) => !isChild(p) && !p.room); all.forEach((p) => { p.age = 30; p.educated = false; });
  for (const p of all.slice(0, 6)) apply(s, [{ type: 'PLACE', who: p.id, room: '4' }]);
  s.stores.scrap = 1e5; for (const p of all.slice(6 + 7)) p.age = 75; must(build.raise(touch(s), 4).raised.moves.length === 1, `seven are free, and the Farm wants six of them: ${build.raise(s, 4).raised.moves.length} go to the Scrapyard`);
  none(wrong, 'the same people make at least a quarter more at level 2, and as plain a step at every other, and a better place has its people at once, and gives them back');
}

/** What stands near Homes and is of no use to them is named, and so is what is still being built. What is said of the noise is so. */
function shutOrComing() {
  const wrong = [], is = (what, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) wrong.push(`${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`); };
  const dark = only([[9, 'cafeteria'], [10, 'residences']]); is('in the dark', homesAt(dark, 10).shut, [{ type: 'cafeteria', floor: 9, why: 'dark' }]); is('a better one', nicer(dark, 10).filter((x) => x.type === 'cafeteria'), [{ how: 'open', type: 'cafeteria', floor: 9, why: 'dark' }]);
  const empty = powered([[9, 'cafeteria'], [10, 'residences']]); is('with nobody in it', homesAt(empty, 10).shut, [{ type: 'cafeteria', floor: 9, why: 'hands' }]); is('and its line', homesLine(empty, 10), 'The Canteen on floor 9 has too few people at work. One more nice place, and they grow.');
  const broken = powered([[9, 'park', { wrecked: true }], [10, 'residences']]); is('wrecked', homesAt(broken, 10).shut, [{ type: 'park', floor: 9, why: 'wrecked' }]);
  const soon = powered([[9, 'park', { busyUntil: 99 }], [10, 'residences']]); is('being built', [homesAt(soon, 10).coming, homesLine(soon, 10)], [[{ type: 'park', floor: 9 }], 'A Park near them will be ready soon. Then they grow.']);
  const noisy = powered([[11, 'recycling'], [10, 'residences']]); is('beside noise', [homesLine(noisy, 10), wouldGrow(noisy, 9, 'park')], ['No nice place reaches them yet. The Scrapyard next door is noisy. Two more nice places, and they grow.', []]);
  apply(noisy, [{ type: 'BUILD', floor: 9, to: 'park', until: 0 }, { type: 'BUILT', id: '9' }]); is('and a Park', [reckon(touch(noisy)).levelAt(10), homesLine(noisy, 10)], [1, 'A Park reaches them. The Scrapyard next door is noisy. One more nice place, and they grow.']);
  is('in place of the noise', wouldGrow(noisy, 11, 'cafeteria'), [10]);
  is('grand, and nothing near', homesLine(powered([[10, 'residences', { rank: 5 }]]), 10), 'No nice place reaches them yet. They will go back to level 1.');
  const far = powered([[10, 'residences'], [13, 'park']]); is('a Park too far away', nicer(far, 10).find((x) => x.type === 'park' && x.how === 'swap')?.with != null, true);
  none(wrong, 'what is shut or coming near Homes is named, what the noise costs is counted, and Grand Homes say when they will go back');
}

/** What people would have to do without is said in red before the only one of its kind is given away, and whoever does it all the same and then follows the help finds the way back. */
function theOnlyOne(olds) {
  const wrong = [], must = (is, what) => { if (!is) wrong.push(what); }, need = ['hydroponics', 'water_reclaimer', 'generator_hall', 'recycling'];
  const SAID = { hydroponics: /^There would be no food\./, water_reclaimer: /^There would be no water\./, generator_hall: /^It is your only Generator\. Without it every place stands still\./, recycling: /^(Nobody would make any scrap|You would make only \d+ scrap a day)\./ }; // a Market makes some
  const { state } = olds.find(({ day }) => day === 26);
  for (const type of need) for (const scrap of [0, 65, 130]) {
    const g = again(state), at = () => `no ${type} on day 26, and ${scrap} scrap`, had = everybody(g.state).length; g.state.stores.scrap = 1e5; touch(g.state);
    const all = rooms(g.state).filter((x) => x.type === type);
    for (const [i, x] of all.entries()) { const a = build.build(g.state, x.floor, 'residences'); must(a.ok && (i < all.length - 1 || SAID[type].test(a.warn || '')), `${at()}: ${a.why || a.warn || 'nothing is said'}`); g.choose(a); g.runParts(1); }
    g.state.stores.scrap = scrap; touch(g.state); // while it is being changed it can be put back, and after that it is gone
    must(build.priceOf(g.state, type) <= scrap || build.forNothing(g.state, type), `${at()}: one more costs ${build.priceOf(g.state, type)}`); const n = build.floorFor(g.state, type); must(n && build.build(g.state, n, type).ok, `${at()}: no floor for one`);
    play(g, 20, 'helped');
    must(!g.state.meta.gameOver && rooms(g.state).some((x) => x.type === type && !isBusy(g.state, x)) && everybody(g.state).length >= had * 0.8, `${at()}: 20 days later ${everybody(g.state).length} of ${had} are there, with ${JSON.stringify(levels(g.state)[type])}`);
  }
  // A wrecked one is none: it costs more to mend than there is.
  { const w = only([[4, 'recycling', { wrecked: true }], [5, 'recycling'], [9, 'residences']]); w.stores.scrap = 0; const a = build.build(touch(w), 5, 'residences'); must(!build.forNothing(w, 'recycling') && /^Nobody would make any scrap\./.test(a.warn || ''), `with the other one wrecked: ${a.warn || 'nothing is said'}`); w.silo.rooms[5].type = 'residences'; must(build.forNothing(touch(w), 'recycling'), 'with the only one wrecked and no scrap a new one costs something'); }
  // With less than is needed that is said too, and not where there is plenty.
  const s = only([[4, 'water_reclaimer'], [5, 'water_reclaimer'], [6, 'hydroponics'], [7, 'generator_hall'], [8, 'recycling'], [9, 'residences'], [10, 'residences']]); everybody(s).forEach((p) => { p.age = 30; }); apply(s, settle(s));
  const few = build.build(touch(s), 4, 'park').warn || '', more = makeGroup(s, new Rng(1), 30); must(!/Water/.test(few), `one of two Water Plants, and there is enough: ${few}`);
  apply(s, [{ type: 'JOIN', people: more, how: '' }]); const now = build.build(touch(s), 4, 'park').warn || ''; must(/^Water for only \d+ of \d+ people\./.test(now), `one of two Water Plants, for ${everybody(s).length}: ${now}`);
  none(wrong, 'before the only one of its kind goes it is said what would be missing, and the help finds the way back with next to no scrap');
}

/** Coils: they come back out of a place that becomes another, they come from raids that were won, and the Workshop makes them. */
function coils() {
  const wrong = [], is = (what, a, b) => { if (String(a) !== String(b)) wrong.push(`${what}: ${a}, not ${b}`); };
  for (const [rank, n] of [[1, 0], [2, 0], [3, 1], [4, 5], [5, 15]]) {
    const s = only([[9, 'park', { rank }], [12, 'residences']]); s.stores.scrap = 1e4; touch(s);
    is(`in a Park at level ${rank}`, coilsIn(s.silo.rooms[9]), n);
    apply(s, build.build(s, 9, 'hydroponics').actions); is('before it is done', s.stores.coils, 0);
    const back = structuredClone(s); apply(back, build.undo(touch(back), 9).actions); is('when it was put back', [back.stores.coils, back.silo.rooms[9].rank], [0, rank]);
    apply(s, [{ type: 'BUILT', id: '9' }]); is('once it is done', s.stores.coils, n);
  }
  // The Workshop: one in so many days, whoever is there, and one more for scrap, as often a day as it has levels.
  const s = only([[9, 'workshop'], [12, 'generator_hall', { rank: 3 }]]), crew = everybody(s).filter((p) => !isChild(p));
  s.stats.most = 100; s.stores.scrap = 2000;
  is('with nobody in it', [nextCoil(touch(s)).parts, night(s).why, wind(s)], [null, 'Nobody is at work in it.', null]);
  for (const [i, p] of crew.entries()) { p.educated = true; if (i < 15) apply(s, [{ type: 'PLACE', who: p.id, room: i < 12 ? '9' : '12' }]); }
  for (const [i, days] of [5, 4, 3, 2, 1].entries()) {
    const t = structuredClone(s), w = t.silo.rooms[9]; w.rank = i + 1; for (const p of crew.slice(0, 12)) if (!w.staff.includes(p.id)) { w.staff.push(p.id); t.people[p.id].room = '9'; } w.staff.splice(placesIn(w)).forEach((id) => { t.people[id].room = null; });
    touch(t); is(`at level ${i + 1}`, [worksAs(t, w), nextCoil(t).days, nextCoil(t).parts], [i + 1, days, days * TIME.cyclesPerDay]);
    let n = 0; for (; !t.stores.coils && n < 99; n++) apply(touch(t), wind(t).actions); is('parts of a day for one', n, days * TIME.cyclesPerDay);
  }
  is('through the night', [night(touch(s)).cost, night(s).ok], [600, true]); apply(s, night(s).actions); is('a coil for it', [s.stores.scrap, s.stores.coils], [1400, 1]);
  is('twice in one day', night(touch(s)).why, 'They need to sleep. Ask again tomorrow.'); s.clock.day++; is('the next day', night(touch(s)).ok, true);
  { const t = structuredClone(s); t.silo.rooms[9].rank = 3; t.stores.scrap = 9999; let n = 0; for (; n < 9 && night(touch(t)).ok; n++) apply(t, night(t).actions); is('at level 3', [n, t.stores.coils, night(t).why], [3, 4, 'They need to sleep. Ask again tomorrow.']); }  s.stores.scrap = 599; is('without the scrap', night(touch(s)).short, true);
  // And from a fight that was won.
  const q = withSquad(), fight = (where) => ({ id: 1, where, who: [...q.silo.rooms[4].staff], enemy: { id: 'scrappers', count: 4, strength: 1 }, ...(where === 'silo' ? { trip: 1, silo: 17 } : {}) });
  q.trips = [{ id: 1, squads: ['4'], who: [...q.silo.rooms[4].staff], silo: 17, take: false, push: PUSH, left: 1, fightDay: 9, back: 10, fought: false, won: false, strength: 1, enemy: 'scrappers', treasure: null, guests: 0, scrap: 0 }];
  const won = (f) => { let r; for (let i = 1; i < 50 && !r?.won; i++) r = fights.resolve(q, { ...f, id: i }, PUSH); return fights.settle(q, f, r); };
  { const t = structuredClone(q), had = t.stores.coils; apply(t, won(fight('door')).actions); is('raiders beaten at the Gate', t.stores.coils - had, 1); }
  none(wrong, 'coils come back out of a place, out of the Workshop by days or for a night’s work, and from raiders who were beaten');
}

/** Nobody comes in who was not let in, and nothing else is decided for the player at the Gate. */
function theGate() {
  const wrong = [], is = (what, a, b) => { if (String(a) !== String(b)) wrong.push(`${what}: ${a}, not ${b}`); }, came = { n: 0, people: 0, kids: 0, old: 0, grown: 0, educated: 0 }, days = [];
  for (let seed = 1; seed <= 12; seed++) {
    const g = newSilo({ seed }), s = g.state, had = new Set(Object.keys(s.people)); begin(g); let id = null;
    for (let i = 0; i < 40 * TIME.cyclesPerDay; i++) {
      s.raids.next = 1e6; g.runParts(1);
      for (const p of everybody(s)) if (!had.has(String(p.id)) && !p.born) wrong.push(`seed ${seed} day ${s.clock.day}: ${p.firstName} is in, and nobody opened the doors`);
      if (!s.group || s.group.id === id) continue;
      id = s.group.id; const list = s.group.people; if (seed === 1) days.push(s.clock.day);
      came.n++; came.people += list.length; came.kids += list.filter(isChild).length; came.old += list.filter((p) => p.age >= 60).length; came.grown += list.filter((p) => !isChild(p)).length; came.educated += list.filter((p) => p.educated).length;
      is(`seed ${seed}: how long they wait`, s.group.until - s.group.since, 2 * TIME.cyclesPerDay); if (list.length < 4 || list.length > 20) wrong.push(`${list.length} in a group`);
    }
  }
  is('the days they come', days.join(), '2,5,8,11,14,17,21,25,29,33,37,41');
  const pc = (a, b) => Math.round((100 * a) / b); if (Math.abs(came.people / came.n - 4) > 0.4) wrong.push(`${(came.people / came.n).toFixed(1)} in a group, where twenty live and nothing is nice`);
  if (Math.abs(pc(came.kids, came.people) - 33) > 6 || Math.abs(pc(came.old, came.people) - 6) > 4 || Math.abs(pc(came.educated, came.grown) - 6) > 3) wrong.push(`of 100 who come ${pc(came.kids, came.people)} are children, ${pc(came.old, came.people)} are old, and of the grown ${pc(came.educated, came.grown)} are educated`);
  // Too little food is said, and is no reason to keep the doors shut. Too few beds is, and then whole families come first.
  const g = newSilo({ seed: 9 }); begin(g); while (!g.state.group) g.runParts(1);
  const s = g.state, w = atGate(s), all = w.people.length, free = reckon(s).freeBeds; is('no beds for all', w.now < all || free >= all, true);
  { const t = structuredClone(s); addRoom(t, 2, 'residences'); for (const x of rooms(t)) if (x.type === 'hydroponics') x.staff.splice(0).forEach((id) => { t.people[id].room = null; }); touch(t); is('with nothing to eat', [welcome(t).ok, welcome(t).who.length], [true, all]); }
  { const t = structuredClone(s), a = welcome(touch(t)); is('with too few beds', a.ok && a.who.length <= free && a.who.length + a.rest === all, true); for (const p of a.who.filter(isChild)) if (Object.entries(p.bonds).some(([id, k]) => k === 'parent' && t.group.people.some((q) => String(q.id) === id) && !a.who.some((q) => String(q.id) === id))) wrong.push(`${p.firstName} came in, and a parent did not`); apply(t, a.actions); is('and the others go on waiting', t.group?.people.length ?? 0, a.rest); }
  { const t = structuredClone(s), n = everybody(t).length; apply(t, turnAway(t).actions); is('after a no', [t.group, everybody(t).length, moodOf(touch(t)).value], [null, n, moodOf(s).value]); }
  // Not past so many.
  { const t = structuredClone(s); t.group = null; for (let n = 2; n <= 6; n++) if (!roomOn(t, n)) addRoom(t, n, 'residences', 5); apply(touch(t), [{ type: 'JOIN', people: makeGroup(t, new Rng(4), BAL.people.full - BAL.people.keep - everybody(t).length), how: '' }]); touch(t); is('with 480 people', [everybody(t).length, needs(t).length > 0], [480, true]); t.group = structuredClone(s.group); touch(t); is('more of them', welcome(t).why, 'The silo is full.'); }
  none(wrong, `nobody came in by themselves in 40 days of 12 silos, and ${came.n} groups were as they should be`);
}

/** Nine years a month: a child grows up in eight days, works until seventy, and dies when they are old; and for each of those a baby comes. */
function growingOld() {
  const wrong = [], is = (what, a, b) => { if (String(a) !== String(b)) wrong.push(`${what}: ${a}, not ${b}`); }, P = BAL.people;
  // School: whoever grows up near one.
  for (const near of [true, false]) {
    const s = only([[10, 'residences'], [near ? 11 : 14, 'schoolhouse'], [13, 'generator_hall']]), child = everybody(s).find(isChild), crew = everybody(s).filter((p) => !isChild(p));
    child.home = '10'; child.age = P.worksFrom - 0.01; child.bonds = {}; child.kin = []; crew.slice(0, 4).forEach((p) => apply(s, [{ type: 'PLACE', who: p.id, room: near ? '11' : '14' }])); crew.slice(4, 8).forEach((p) => apply(s, [{ type: 'PLACE', who: p.id, room: '13' }]));
    for (const p of crew) p.educated = false;
    is(`is the School open, ${near}`, reckon(touch(s)).open.has(near ? '11' : '14'), true);
    for (let i = 0; i < 2 && isChild(child); i++) { s.clock.cycle++; apply(touch(s), lives.grow(s)?.actions || []); } is(`grown up ${near ? 'near a School' : 'far from one'}`, [isChild(child), child.educated, child.stars], near ? [false, true, 2] : [false, false, 1]);
  }
  // From birth to work is eight days.
  { const s = only([[10, 'residences']]); is('parts of a day to grow up', Math.round(lives.partsToGrow(s, { age: 0 }) / TIME.cyclesPerDay), 8); }
  // The old: never at work, and never too many in one morning.
  let born = 0, aged = 0, most = 0;
  for (const seed of [31, 32, 33]) {
    const g = newSilo({ seed }); play(g, 30); const s = g.state; for (const p of everybody(s).filter((q) => !isChild(q) && !q.legend).slice(0, 40)) p.age = 70 + (p.id % 20); touch(s);
    let had = s.stats.aged; const from = had;
    for (let d = 0; d < 40; d++) { play(g, 1); for (const p of everybody(s)) if (p.age >= P.rests && p.room != null && !p.legend && !p.out) wrong.push(`seed ${seed} day ${s.clock.day}: ${p.firstName} is ${Math.floor(p.age)} and at work`); most = Math.max(most, s.stats.aged - had); had = s.stats.aged; for (const t of checkState(s)) wrong.push(`seed ${seed} day ${s.clock.day}: ${t}`); }
    aged += had - from; born += had - from - s.hopes.length;
    for (const x of s.graves.filter((y) => y.cause === 'Died of old age')) if (x.age != null && x.age < 72) wrong.push(`${x.name} was ${x.age}`);
  }
  if (aged < 30 || most > P.diesMost || born < aged * 0.7) wrong.push(`${aged} died of old age, at most ${most} in one morning, and ${born} babies came after them`);
  none(wrong, `a child near a School is educated, whoever is seventy rests, and ${aged} died of old age, never more than ${P.diesMost} in a morning, with a baby for ${born} of them so far`);
}

/** What the pages say, they can ask for: nothing has to be worked out on the screen. */
function forThePages() {
  const wrong = [], is = (what, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) wrong.push(`${what}: ${JSON.stringify(a)}, not ${JSON.stringify(b)}`); };
  const s = only([[6, 'hydroponics'], [9, 'park'], [11, 'residences'], [12, 'residences'], [16, 'schoolhouse'], [20, 'schoolhouse'], [21, 'residences'], [7, 'generator_hall', { rank: 5 }]]), crew = everybody(s).filter((p) => !isChild(p));
  for (const p of crew) { p.educated = true; p.age = 30; } Object.assign(s.stores, { scrap: 9999, coils: 20 });
  // What a Farm makes with everybody at work, and the hearts from the Homes it did not reach before.
  is('a Farm at each level', [1, 2, 3, 4, 5].map((rank) => Math.round(fullMakes(s, 'hydroponics', rank))), [30, 59, 100, 164, 248]);
  for (const [rank, reaches] of [[1, [11]], [2, [12]], [3, []]]) { s.silo.rooms[9].rank = rank; const a = build.raise(touch(s), 9); is(`a Park from level ${rank}`, a.reaches, reaches); }
  // So many of them went to School, and so many more would have to.
  s.silo.rooms[6].rank = 4; const at = crew.slice(0, 8); at.forEach((p, i) => { p.educated = i < 2; apply(s, [{ type: 'PLACE', who: p.id, room: '6' }]); });
  is('two of five', educatedLine(touch(s), s.silo.rooms[6]), 'The Farm on floor 6 needs 3 more educated people.'); at[2].educated = at[3].educated = true; is('four of five', educatedLine(touch(s), s.silo.rooms[6]), 'The Farm on floor 6 needs 1 more educated person.'); at[4].educated = true; is('five of five', educatedLine(touch(s), s.silo.rooms[6]), '');
  // A lamp at the door for a day, and only for somebody who was old.
  const [a, b] = crew; a.home = '11'; a.room = null; a.last = '6'; b.home = '12'; apply(s, [{ type: 'DIE', who: a.id, cause: 'Died of old age', old: true }, { type: 'DIE', who: b.id, cause: 'Killed by raiders' }]);
  is('a lamp at the door', lives.lamps(s).map((g) => g.floor), [11]); is('the next day', lives.lamps({ ...s, clock: { ...s.clock, day: s.clock.day + 1 } }), []);
  // Every level of every place changes a number the page can show.
  const P = BAL.places, own = { residences: BAL.beds, workshop: BAL.workshop.days, clinic: BAL.people.clinic, armory: P.armory.share, radio_room: BAL.work.radio, sheriff: P.sheriff.reach, laboratory: P.laboratory.share, station: P.station.share.map(([a, b]) => a + b) };
  for (const type of CHOICES) { const list = own[type] || [1, 2, 3, 4, 5].map((k) => fullMakes(s, type, k) || (isNear(type) ? reachOf(type, k) : jobsAt(type, k))); is(`what five levels of ${type} give`, [list.length, new Set(list).size], [5, 5]); }
  // In the dark nobody is promised that Homes will grow.
  const dim = only([[9, 'park'], [10, 'residences']]); is('in the dark', homesLine(dim, 10), 'A Park reaches them. They grow once there is light again.');
  // The door can be taken back like everything else, but not with something beside it that needs it, and not once raiders have seen it.
  const door = only([[10, 'residences']]); door.stores.scrap = 1000; door.met.spot = true; const up = build.raise(touch(door), 1), left = door.stores.scrap; apply(door, up.actions); const full = structuredClone(door); apply(full, gate.put(touch(full), 1, 'trap').actions);
  is('with something beside it', build.lower(touch(full), up.raised).why, 'Something stands beside it that needs this door.'); is('after a raid', build.lower({ ...door, raids: { ...door.raids, count: door.raids.count + 1 }, rev: null }, up.raised).ok, false);
  apply(door, build.lower(touch(door), up.raised).actions); is('the door as it was', [door.silo.rooms[1].rank, door.stores.scrap], [1, left]);
  none(wrong, 'what a better place gives, who needs to have been to School, the children near each School, the lamp at a door and the door itself can all be asked for');
}

/** Somebody hides where nobody has finished the upper half, or nothing stands, and nowhere else; and not near a Sheriff. */
function hiding() {
  const wrong = [], is = (what, a, b) => { if (String(a) !== String(b)) wrong.push(`${what}: ${a}, not ${b}`); };
  const all = Array.from({ length: 23 }, (_, i) => i + 2), put = (more = []) => only(all.filter((n) => n !== 9 && !more.some(([k]) => k === n)).map((n) => [n, 'hydroponics', { rank: n % 2 ? 3 : 2 }]).concat(more), { cycle: 80 });
  is('where', quiet(put()).join(), [...all.filter((n) => n % 2 === 0), 9].sort((a, b) => a - b).join());
  { const s = put([[10, 'sheriff'], [20, 'generator_hall', { rank: 3 }], [22, 'generator_hall', { rank: 3 }], [24, 'generator_hall', { rank: 3 }]]), crew = everybody(s).filter((p) => !isChild(p)); crew.slice(0, 4).forEach((p) => apply(s, [{ type: 'PLACE', who: p.id, room: '10' }])); for (const x of rooms(s)) if (x.type === 'hydroponics') x.rank = 1; s.silo.rooms[20].staff = []; crew.slice(4, 16).forEach((p) => apply(s, [{ type: 'PLACE', who: p.id, room: '20' }])); touch(s);
    for (const [rank, far] of [[1, 1], [2, 2], [3, 3]]) { s.silo.rooms[10].rank = rank; if (!isRunning(touch(s), s.silo.rooms[10])) { apply(s, rooms(s).filter((x) => x.type === 'hydroponics' && Math.abs(x.floor - 10) > 4).map((x) => ({ type: 'ROOM', id: x.id, patch: { busyUntil: 1e6 } }))); } is(`near a Sheriff at level ${rank}`, isRunning(touch(s), s.silo.rooms[10]) ? quiet(s).filter((n) => Math.abs(n - 10) <= far).length : 'shut', 0); } }
  // Finished while somebody hides there: they have to go.
  { const s = put(); for (const p of everybody(s)) p.educated = true; for (const x of rooms(s)) x.rank = Math.min(2, x.rank); s.stores.scrap = 1e4; s.stores.coils = 5; s.silo.floors[3].thief = 7; apply(touch(s), build.raise(s, 4).actions); is('in a place that is finished', s.silo.floors[3].thief, null); }
  { const s = put(); s.silo.floors[3].thief = 7; apply(touch(s), catchThief(s, 4).actions); is('once caught', [s.silo.floors[3].thief, catchThief(touch(s), 4).ok], [null, false]); }
  none(wrong, 'thieves hide upstairs where nobody has finished it, and on empty floors, and not near a Sheriff');
}

/** Nobody can come by a free Farm by taking back what they did to the one they had. */
function noFreeFarm() {
  const s = newSilo({ seed: 5 }).state;
  apply(s, [{ type: 'GUIDE_DONE' }, { type: 'BUILD', floor: 4, to: 'hydroponics', until: 0 }, { type: 'BUILT', id: '4' }]);
  s.stores.scrap = 45; touch(s);
  apply(s, build.build(s, 4, 'park').actions); touch(s);
  const a = build.build(s, 5, 'hydroponics'), costs = a.cost;
  apply(s, [{ type: 'BUILT', id: '4' }]); touch(s);
  const b = build.build(s, 5, 'hydroponics');
  ok(!a.ok && a.short && costs === 40 && b.ok && !b.cost, 'a Farm is only free once the one there was cannot be put back', [a.why, costs, b.cost]);
}

/** Two floors change places, and everybody on them; and back again. */
function swapping(olds) {
  const wrong = []; let tries = 0;
  for (const { state, seed } of olds) {
    const g = again(state), s = g.state, rng = new Rng(seed), open = s.silo.floors.filter((f) => f.open).map((f) => f.n);
    s.stores.scrap = 1e5;
    const strip = (x) => { const c = whole(x); c.silo.floors.forEach((f) => { f.thief = null; }); return c; };
    for (let i = 0; i < 40; i++) {
      const [a, b] = rng.sample(open, 2), was = strip(s), x = roomOn(s, a), y = roomOn(s, b), who = (n) => everybody(s).filter((p) => p.home === String(n)).length;
      const says = [x?.type, y?.type, x?.staff.length, y?.staff.length, who(a), who(b), s.squads[a]?.name, s.squads[b]?.name], it = build.swap(s, a, b);
      if (!it.ok) continue;
      tries++;
      apply(s, it.actions); touch(s);
      const [p, q] = [roomOn(s, b), roomOn(s, a)], is = [p?.type, q?.type, p?.staff.length, q?.staff.length, who(b), who(a), s.squads[b]?.name, s.squads[a]?.name];
      if (JSON.stringify(says) !== JSON.stringify(is)) wrong.push(`floors ${a} and ${b}: ${says} became ${is}`);
      for (const t of checkState(s)) wrong.push(`floors ${a} and ${b}: ${t}`);
      apply(s, build.swap(s, b, a).actions); touch(s);
      s.stores.scrap = was.stores.scrap;
      const off = firstDifference(was, strip(s));
      if (off) { wrong.push(`floors ${a} and ${b}, and back: ${off}`); break; }
    }
  }
  ok(tries > 30, 'floors can change places', tries);
  none(wrong, `two floors change places with everybody on them, and back, ${tries} times`);
}

// --------------------------------------------------------------- the words ---

const BANNED = /\b(dwellers?|vaults?|caps|overseers?|wasteland|lunchbox(es)?)\b/i;
/** What no line in the game may have in it. */
export function badWords(text) {
  const bad = [];
  if (/!/.test(text)) bad.push(`shouts: ${text}`);
  if (BANNED.test(text)) bad.push(`says "${BANNED.exec(text)[0]}": ${text}`);
  if (/ [-—] |—|undefined|NaN|\bnull\b|\[object|  /.test(text)) bad.push(`"${text}"`);
  if (/\b1 (people|days|beds|jobs|levels|floors|coils|places|stars|minutes|friends|lines|workers|raiders|couples)\b|\ban? Homes\b|\b1 (are|have|were|want)\b/.test(text)) bad.push(`"${text}"`);
  if (/ and the [A-Z]\w+ and |, with the children [a-z]/.test(text)) bad.push(`a list that is not said like one: "${text}"`);
  return bad;
}
const source = (dir) => readdirSync(new URL(`../src/${dir}/`, import.meta.url)).filter((f) => f.endsWith('.js')).map((f) => [`${dir}/${f}`, readFileSync(new URL(`../src/${dir}/${f}`, import.meta.url), 'utf8')]);

/** The words between quotes in some code, without the comments and whatever is worked out in the middle of them. */
function quoted(code) {
  const out = [];
  let i = 0;
  const string = (q) => {
    let text = '';
    for (i++; i < code.length && code[i] !== q; i++) {
      if (code[i] === '\\') { text += code[++i] === 'n' ? ' ' : code[i]; continue; }
      if (q === '`' && code[i] === '$' && code[i + 1] === '{') { text += '0'; i += 2; body('}'); continue; }
      text += code[i];
    }
    out.push(text);
  };
  const body = (end) => {
    for (let last = ''; i < code.length && code[i] !== end; i++) {
      const c = code[i], two = c + code[i + 1];
      if (two === '//') { while (i < code.length && code[i] !== '\n') i++; } else if (two === '/*') { i = code.indexOf('*/', i) + 1; } else if (c === '/' && /[=(,:&|?!;[]/.test(last)) { // a pattern to match, not a division
        for (let set = false; ++i < code.length && (set || code[i] !== '/');) { if (code[i] === '\\') i++; else if (code[i] === '[') set = true; else if (code[i] === ']') set = false; }
      } else if ('\'"`'.includes(c)) string(c); else if (c === '{') { i++; body('}'); }
      if (/\S/.test(c)) last = c;
    }
  };
  body('');
  return out;
}

/** Everything the game can say, read out of the code itself. */
function words() {
  const bad = [];
  let n = 0;
  for (const [file, code] of ['data', 'sim', 'core', 'ui'].flatMap(source)) for (const text of quoted(code)) {
    if (!/[a-z] [a-z]|^[A-Z][a-z]+$/.test(text) || /store\]|^\[/.test(text)) continue; // names of things in the code, and notes to whoever reads the console
    n++;
    if (/!/.test(text.replace(/!=/g, ''))) bad.push(`${file} shouts: ${text}`);
    if (BANNED.test(text)) bad.push(`${file}: ${text}`);
  }
  none(bad, `nothing shouts, and no word is borrowed, in ${n} lines`);
  none(['sim', 'data'].flatMap(source).filter(([, code]) => /Math\.random|Date\.now|new Date/.test(code)).map(([f]) => f), 'no rule throws dice of its own or looks at the time');
  // The screen has to know every kind of news: how soon to say it, and what a tap on it opens.
  const kinds = new Set(['sim', 'core'].flatMap(source).flatMap(([, code]) => [...code.matchAll(/kind: '(\w+)'(?:, stars)?, tone/g)].map((m) => m[1])));
  const news = new URL('../src/ui/news.js', import.meta.url);
  if (existsSync(news)) { const code = readFileSync(news, 'utf8'); none([...kinds].filter((k) => k !== 'fight' && !new RegExp(`'${k}'`).test(code)), `the screen knows all ${kinds.size} kinds of news`); }
}

// ------------------------------------------------------------- small things ---

/** The same seed, played the same way, is the same silo, also when it is saved and opened again every day. */
function sameSeed() {
  const days = 22, one = newSilo({ seed: 23 }), two = newSilo({ seed: 23 });
  play(one, days);
  let g = two;
  for (let d = 0; d < days; d++) { play(g, 1); g = again(g.state); }
  const [a, b] = [one, g].map((x) => { const { rev, ...rest } = JSON.parse(JSON.stringify(x.state)); return rest; });
  ok(!firstDifference(a, b), 'the same seed played the same way is the same silo, saved and opened every day or not', firstDifference(a, b));
}

/** A squad against more and more of them: as often as it is said, so it goes. */
function honestOdds() {
  const s = newSilo({ seed: 5 }).state, off = [], safety = () => needs(s).find((n) => n.id === 'safety')?.level;
  apply(s, [{ type: 'BUILD', floor: 4, to: 'barracks', until: 0 }]);
  ok(safety() === 'tight', 'a Barracks with nobody in it yet is no alarm before the first raiders', safety());
  apply(s, [...everybody(s).filter((p) => !isChild(p)).slice(0, 6).map((p) => ({ type: 'PLACE', who: p.id, room: '4' }))]);
  const who = [...s.silo.rooms[4].staff];
  ok(who.length === placesIn(s.silo.rooms[4]), 'there is a squad to try it with');
  const us = fights.strengthOf(s, fights.squads(s), 'many').strength;
  for (const strength of [0.6, 0.85, 1, 1.2, 1.6].map((x) => Math.max(1, Math.round(us * x)))) for (const { id } of PUSHES) {
    const fight = (n) => ({ id: n, where: 'door', who, enemy: { id: 'scrappers', count: 8, strength } }), f = fights.forecast(s, fight(1), id), tries = 1500;
    let won = 0, low = Infinity, high = 0;
    for (let n = 1; n <= tries; n++) {
      const r = fights.resolve(s, fight(n), id);
      won += r.won;
      if (r.won === f.chance >= 0.5) { low = Math.min(low, r.hurt.length); high = Math.max(high, r.hurt.length); }
    }
    if (Math.abs(won / tries - f.chance) > 0.045) off.push(`${id} against ${strength}: said ${f.chance.toFixed(2)}, won ${(won / tries).toFixed(2)}`);
    if (low < f.hurt[0] || high > f.hurt[1]) off.push(`${id} against ${strength}: said ${f.hurt} hurt, had ${low} to ${high}`);
  }
  none(off, 'a fight goes as often as it was said to, and hurts as many');
}

/** What a button says it changes is only what changes: with a better Farm the hands that would have gone there may go to the water or the power. */
function onlyWhatMoves(old) {
  const s = again(old.state).state, x = rooms(s).find((y) => y.type === 'hydroponics' && y.rank < 3 && inUse(s, y));
  s.stores.scrap = 1e5; s.stores.coils = 5; touch(s);
  const list = x ? changes(preview(s, build.raise(s, x.floor).actions)) : [], by = (key) => list.reduce((n, c) => (c.key === key ? c.to - c.from : n), 0);
  ok(!x || (by('food') >= 0 && by('food') + by('water') + by('power') > 0 && Math.abs(by('water')) < 10 && !by('beds')), 'a better Farm gives more of what people need, and no beds', JSON.stringify(list));
}

/** A silo of twenty with a squad of four, and enough of everything they need. `radio`: and somebody at the radio. */
function withSquad(radio = false) {
  const s = newSilo({ seed: 5 }).state, put = (floor, to) => [{ type: 'BUILD', floor, to, until: 0 }];
  for (const n of [8, 9]) s.silo.floors[n - 1].open = true;
  apply(s, [{ type: 'GUIDE_DONE' }, ...put(4, 'barracks'), ...put(5, 'water_reclaimer'), ...put(2, 'hydroponics'), ...(radio ? put(9, 'radio_room') : [])]);
  for (const p of everybody(s)) { p.room = null; p.age = isChild(p) ? p.age : Math.min(p.age, 40); } for (const x of rooms(s)) x.staff = []; // nobody is too old for anything
  apply(s, everybody(s).filter((p) => !isChild(p)).slice(0, radio ? 7 : 4).map((p, i) => ({ type: 'PLACE', who: p.id, room: i < 4 ? '4' : '9' })));
  settled(touch(s));
  Object.assign(s.stores, { scrap: 500 }); s.clock.day = 9;
  return touch(s);
}

/**
 * Do what "?" says, again and again, with all of it ready at once and paid for, and people gone where they are needed: `see(h, before, after)` hears of each step.
 * It stops when there is nothing more to be said, or it says to go and see somebody. How many steps it was.
 */
function follow(s, see) {
  s.stats.most = Math.max(s.stats.most, everybody(s).length); s.stores.scrap = 1e6; s.stores.coils = 99; s.door = s.raids.coming = s.fight = null; s.trips = [];
  for (let n = 0; n < 400; n++) {
    s.group = null; touch(s);
    const h = suggest(s), { to, type, floor, with: other } = h.goes || {}, was = structuredClone(s);
    const a = !to || to === 'world' || to === 'gate' ? null : to === 'gear' ? gear.give(s, fights.squadsHome(s).find((q) => (GEAR[h.goes.set].slot === 'gun' ? q.gun !== h.goes.set : !q.wear)).id, h.goes.set) : to === 'swap' ? build.swap(s, floor, other) : to === 'build' ? build.build(s, floor, type || 'recycling') : h.id === 'mend' ? (floor === 1 ? gate.mendAll(s) : build.mend(s, floor)) : h.id === 'door' ? (gate.better(s).ok ? gate.better(s) : gate.put(s, gate.spotsOf(s).find((x) => x.open && !x.what)?.n ?? 0, 'bags')) : build.raise(s, floor);
    if (a?.ok) apply(s, a.actions);
    s.stores.scrap = 1e6; s.stores.coils = 99;
    if (s.silo.digging) apply(s, [{ type: 'DUG' }]);
    for (const x of rooms(s)) { x.busyUntil = 0; x.was = null; x.fresh = false; x.paid = 0; }
    for (let i = 0; i < 12; i++) { const a = changeJobs(touch(s))?.actions; if (!a?.length) break; apply(s, a); }
    if (see(h, was, touch(s)) === false || !a?.ok) return n;
  }
  return 400;
}
/** How nice everybody has it at home, all of them together. */
const allAtHome = (s) => [...reckon(s).living].reduce((n, [id, who]) => n + who.length * comforts(s).homes.get(id).value, 0);

/** "?" is where somebody goes who does not understand: raiders first, then what costs nothing, and never what would do no good. */
function whenAsked(olds) {
  const wrong = [], must = (is, what) => { if (!is) wrong.push(what); return !!is; }, says = (s) => { const h = suggest(touch(s)); return `${h.title} ${h.line} ${JSON.stringify(h.goes)}`; };
  const coming = (s, strength, day = s.clock.day) => { s.raids.coming = { enemy: 'scrappers', kind: 'many', from: 17, strength, day, told: true }; return s; };

  // Raiders tomorrow, nobody at the Gate, and people with nothing to do.
  const bare = withSquad(); delete bare.silo.rooms[4]; for (const p of everybody(bare)) if (p.room === '4') p.room = null; bare.squads = {}; bare.stats.most = 60;
  must(!/raid/i.test(says(bare)), `nobody is on the way: ${says(bare)}`);
  coming(bare, 8, bare.clock.day + 1);
  must(/^Raiders come tomorrow evening\. They will get in\. A Barracks would help most\./.test(says(bare)) && suggest(bare).goes?.type === 'barracks', `the evening before, with no squad: ${says(bare)}`);
  { const s = coming(structuredClone(bare), 60, bare.clock.day + 1); must(suggest(touch(s)).goes?.type === 'barracks', `so many that one squad would not stop them: ${says(s)}`); }
  // It is being built: that need not be said again.
  const built = structuredClone(bare); apply(built, build.build(touch(built), suggest(bare).goes.floor, 'barracks').actions);
  must(!/A Barracks would help/.test(says(built)) && /Raiders come tomorrow evening, and what would help most is on its way\.$/.test(suggest(built).line), `a Barracks is on its way: ${says(built)}`);

  // They come tonight, and nothing is ready that soon.
  const late = coming(withSquad(), 200); late.stores.scrap = 0;
  must(/^Raiders come this evening\. They would most likely get in\./.test(says(late)) && /Nothing you do now would be ready in time|There is nothing more you can do/.test(says(late)), `too late: ${says(late)}`);
  // They come, and all is well: that is said as well, behind whatever else there is to do.
  const calm = coming(withSquad(), 1);
  must(/Raiders come this evening, and you would hold\.$/.test(suggest(touch(calm)).line), `all is well: ${says(calm)}`);

  // They got in, and would again. Guests, wrecked places and people with nothing to do can wait.
  const lost = withSquad(); lost.met.spot = 1; Object.assign(lost.raids, { count: 1, won: 0, row: 0, next: lost.clock.day + 6 }); lost.stats.most = 200; lost.silo.rooms[6].wrecked = true;
  if (gate.hold(touch(lost)).tone !== 'good') must(/^If raiders came, /.test(suggest(lost).title), `the day after: ${says(lost)}`); else must(false, 'a silo that lost holds, so it tells nothing');

  // What would help at the Gate needs a floor, and there is none: then it is the next one, which is opened for it, and both are in the price.
  const packed = structuredClone(bare); for (const f of packed.silo.floors) { f.open = f.n < 9; if (f.open && !roomOn(packed, f.n)) addRoom(packed, f.n, 'recycling'); }
  { const h = suggest(touch(packed)); must(!emptyFloors(packed).length && h.goes?.to === 'build' && h.goes.floor === 9 && h.goes.type === 'barracks' && h.cost === build.floorCost(9, packed) + build.priceOf(packed, 'barracks'), `a place for the Gate, and no floor for it: ${says(packed)}`); for (const t of checkTold(packed)) must(false, t); }

  // What costs nothing comes before anything that does.
  const free = withSquad();
  must(suggest(free).title === 'The first thing beside the door is free.' && suggest(free).goes.floor === 1 && !suggest(free).cost, `the first thing beside the door: ${says(free)}`);
  apply(free, gate.put(free, 0, 'turret').actions); must(!/beside the door is free/.test(says(free)), `it stands there: ${says(free)}`);
  free.sets.rifles = 1;
  must(suggest(touch(free)).title === 'One set of rifles is waiting.' && suggest(free).goes.to === 'gear', `rifles nobody has: ${says(free)}`);
  apply(free, gear.give(free, '4', 'rifles').actions); must(!/is waiting/.test(says(free)), `they have them: ${says(free)}`);
  free.sets.armor = 1; free.won.plate = 1; must(suggest(touch(free)).title === 'One set of plate armor is waiting.', says(free)); free.sets.armor = 0;

  // More than one thing is broken: all of it with one button.
  const broken = withSquad(); broken.met.spot = 1; broken.silo.rooms[6].wrecked = broken.silo.rooms[4].wrecked = true; broken.stores.scrap = 1e4;
  must(/^2 places are broken\./.test(says(broken)) && suggest(broken).cost === gate.mendAll(broken).cost && suggest(broken).goes.floor === 1, `two are broken: ${says(broken)}`);

  // A place that could do nothing for anybody now: no arrow, and no gold.
  { const s = powered([[4, 'laboratory'], [6, 'park'], [8, 'recycling'], [9, 'hydroponics'], [10, 'water_reclaimer'], [14, 'residences'], [15, 'residences']], 40); s.stats.most = 500; s.silo.rooms[14].rank = 5; apply(s, settle(s)); Object.assign(s.stores, { scrap: 200, coils: 50 }); touch(s);
    const no = ['laboratory', 'park'].filter((t) => helps(s, rooms(s).find((x) => x.type === t))), yes = helps(s, s.silo.rooms[8]); must(!no.length && yes > 0, `better for somebody now: ${no}, and a Scrapyard for ${yes}`);
    s.stores.scrap = 1e5; must(!helps(touch(s), s.silo.rooms[8]), 'a better Scrapyard, with more scrap than anybody can use');
    // What needs people who went to School is no help while the only ones there are lie in bed.
    for (const type of ['workshop', 'recycling']) { const w = powered([[4, type, { rank: 2 }], [14, 'residences'], [15, 'residences']], 40); apply(w, settle(w)); touch(w); for (const p of everybody(w)) p.educated = false;
      const two = everybody(w).filter((p) => !isChild(p) && p.room !== '4').slice(0, BAL.work.educated[2]); for (const p of two) p.educated = true;
      const well = helps(touch(w), w.silo.rooms[4]); for (const p of two) p.hurt = w.clock.day + 9; must(well > 0 && !helps(touch(w), w.silo.rooms[4]), `a better ${type} is for ${well}, and with both in bed for ${helps(w, w.silo.rooms[4])}`); }
    // Nor is a bigger squad, once as many are in them as can stand at the door.
    const g24 = powered([[4, 'barracks', { rank: 3 }], [5, 'barracks', { rank: 3 }], [14, 'residences'], [15, 'residences'], [16, 'residences']], 60), fill = (x, n) => everybody(g24).filter((p) => !isChild(p) && !p.room).slice(0, n).forEach((p) => apply(g24, [{ type: 'PLACE', who: p.id, room: x }])); for (const p of everybody(g24)) p.educated = true; g24.silo.rooms[1].rank = 4;
    fill('4', 12); const few = helps(touch(g24), g24.silo.rooms[4]); fill('5', BAL.fight.most - 12); must(few > 0 && !helps(touch(g24), g24.silo.rooms[4]), `a better Barracks is for ${few}, and with ${BAL.fight.most} in the squads for ${helps(g24, g24.silo.rooms[4])}`);
    // A group before a legend, and whoever is in neither hurry may wait.
    const g = { ...structuredClone(s), rev: null, door: { id: 'tinker', since: s.clock.cycle }, group: { id: 1, from: 'outside', since: s.clock.cycle, until: s.clock.cycle + 3, people: makeGroup(s, new Rng(4), 2) } }; for (const k of ['hydroponics', 'water_reclaimer', 'generator_hall']) rooms(g).find((x) => x.type === k).rank = 5;
    must(/^2 people are at the Gate/.test(suggest(g).title), `two wait, and a legend: ${suggest(g).title} ${suggest(g).line}`); g.group = null; must(suggest(g).title === 'Somebody is at the Gate.', `a legend waits: ${suggest(g).title}`); }
  // A full silo: nobody would come to work on another floor, so none is asked for. And what could be better is something that somebody uses.
  const filled = ({ state }) => { const s = structuredClone(state); apply(s, [{ type: 'JOIN', people: makeGroup(s, new Rng(1), BAL.people.full - everybody(s).length), how: '' }]); return s; };
  let betters = 0, n = 0;
  for (const s of [...olds.map(({ state }) => structuredClone(state)), ...olds.map(filled)]) n += follow(s, (h, was) => {
    const at = `day ${s.clock.day}, ${everybody(s).length} people: ${h.title} ${h.line}`;
    if (h.id === 'better') { const x = roomOn(was, h.goes.floor), r = reckon(was); betters++; must(x.floor === 1 ? was.raids.count : helps(was, x) > 0 && (!isNear(x.type) || r.homes.some((y) => Math.abs(y.floor - x.floor) <= reachOf(x.type, x.rank + 1))), `${at} And nobody has anything of it.`); }
    if (/^near-/.test(h.id)) must(build.wouldReach(was, h.goes.floor, h.id.slice(5), { rank: h.goes.to === 'build' ? 1 : roomOn(was, h.goes.floor).rank + 1 }).near > 0, `${at} And nobody would live near it.`);
    if (h.id === 'beds') must(reckon(was).freeBeds < 0 || (reckon(was).people < BAL.people.full - BAL.people.keep && (!h.line.startsWith('Nobody new can come') || !reckon(was).freeBeds)), `${at} With ${reckon(was).freeBeds} beds free.`);
    return true;
  });
  must(betters > 1, `it never says that something could be better (${betters})`);
  // Raiders are on their way: it never says that nothing more can be done while the Gate itself knows of something.
  for (const { state } of olds) for (const scrap of [0, 220, 2000]) for (const strength of [40, 120, 400]) for (const on of [0, 1]) for (const out of [false, true]) {
    const s = structuredClone(state); s.stores.scrap = scrap; s.clock.shift = 0; s.raids.coming = { day: s.clock.day + on, strength, enemy: 'scrappers', kind: 'many', from: 17, told: true }; if (out) for (const p of everybody(s)) if (s.silo.rooms[p.room]?.type === 'barracks') p.hurt = s.clock.day + 9; touch(s);
    const h = suggest(s), can = gate.whatHelps(s).filter((x) => !x.late && x.act.kind !== 'home'); if (/nothing more you can do/.test(h.line)) must(!can.length, `${h.title} ${h.line} And ${can.map((x) => x.what)} would help.`);
  }
  // Nobody has been at the Gate yet, and there is nothing else to be made better: then it is not the Gate either.
  { const s = newSilo({ seed: 3 }).state; apply(s, [{ type: 'GUIDE_DONE' }]); s.stores.scrap = 100; must(suggest(touch(s)).goes?.floor !== 1, `on the first day: ${says(s)}`); }
  // With no floor left nothing goes in place of a Farm or a Water Plant that is needed, nor of the only Workshop, and one there is enough without may go.
  { const all = (fifth) => { const s = only([[2, 'hydroponics'], [3, 'water_reclaimer'], [4, 'generator_hall', { rank: 3 }], [5, fifth], [6, 'recycling']]); apply(s, settle(s)); return build.spareFloor(touch(s), 'recycling'); };
    must(all('recycling') === null && all('workshop') === null && [3, 5].includes(all('water_reclaimer')), `in place of something else: floor ${all('recycling')}, ${all('workshop')}, ${all('water_reclaimer')}`); }
  // Many have nothing to do, and there is no power left: then it is not one more Scrapyard, which would stay dark.
  { const s = only([[2, 'hydroponics', { rank: 5 }], [3, 'water_reclaimer', { rank: 5 }], [4, 'generator_hall', { rank: 2 }], [5, 'recycling'], ...[6, 7, 8].map((n) => [n, 'residences', { rank: 5 }])]);
    apply(s, [{ type: 'JOIN', people: makeGroup(s, new Rng(1), 120), how: '' }]); for (const p of everybody(s)) p.educated = true; s.stores.scrap = 100;
    const said = [];
    for (let f = 9; f < 26; f++) {
      for (let k = 0; k < 3; k++) apply(s, settle(touch(s)));
      const { made, used } = reckon(touch(s)).power; said.push([made - used, suggest(s).id]);
      addRoom(s, f, 'residences');
    }
    must(said.some(([, id]) => id === 'work') && said.every(([n, id]) => n >= BAL.needs.powerLow || id === 'power'), `people with nothing to do, by the power that is left: ${JSON.stringify(said)}`); }
  none(wrong, `the help button speaks of raiders first, then of what costs nothing, and is never at a loss (${n} times)`);
}

/** Who a question is about was there, and what it says of another silo is so. */
function whoItIsAbout() {
  const wrong = [], must = (is, what) => { if (!is) wrong.push(what); }, s = withSquad(true), rng = new Rng(3), banner = getQuestion('banner'), [a, b, c] = everybody(s).filter((p) => !isChild(p));
  s.silos[17].robbed = s.clock.day - 1; s.silos[17].wins = 1; s.silos[6].robbed = 2; s.silos[6].wins = 1;
  const home = (tone, who) => { s.diary = [{ day: s.clock.day, news: [{ kind: 'home', tone, text: '', who }] }]; touch(s); };
  home('good', [a.id, b.id]);
  must(banner.silo(s, rng) === 17 && [a, b].includes(banner.who(s, rng)), 'the banner is not theirs who won it');
  a.hurt = 2; must(Array.from({ length: 20 }, () => banner.who(s, rng)).every((p) => p === b), 'somebody in bed has come with a banner'); a.hurt = 0;
  home('close', [a.id]); must(banner.silo(s, rng) == null, 'a banner from a silo they lost at');
  home('good', [c.id]); s.trips = [{ id: 1, silo: 4, who: [], squads: [] }]; must(banner.silo(s, rng) == null, 'a banner while they are out there again'); s.trips = [];
  s.silos[17].taken = true; must(banner.silo(s, rng) == null, 'a banner of a silo that is ours'); s.diary = []; must(banner.silo(s, rng) == null, 'a banner out of nowhere');
  // Selby has had apples for longer than anybody.
  const from = SILOS.find((x) => x.treasure === 'orchard').id, q = getQuestion('first_apples');
  s.silo.rooms[9].rank = 3;
  for (const x of SILOS) Object.assign(s.silos[x.id], { met: true, taken: false, stance: 'friend' });
  touch(s);
  const asked = new Set(Array.from({ length: 200 }, () => q.silo(s, rng)));
  must(asked.size > 2 && !asked.has(from) && !asked.has(null), `the first apples go to ${[...asked]}`);
  none(wrong, 'whoever brings a banner was there, and nobody is sent apples who grew the trees');
  ok(theFamily('Hatch') === 'The Hatches' && theFamily('Goss') === 'The Gosses' && theFamily('Lund') === 'The Lunds' && theFamily('Ashby') === 'The Ashbys' && SURNAMES.every((x) => !/[sxz]s$|[cs]hs$/.test(theFamily(x))), 'a family is called the way one says it');
  none(LEGENDS.filter((l) => l.place && getRoom(l.place)?.talent !== l.talent).map((l) => `${l.name}: ${l.place}`), 'each legend belongs in a place of their own trade');
}

/** The last card of the first minutes goes by itself once what it speaks of is standing. */
function lastCard() {
  const game = newSilo({ seed: 5 }), s = () => game.state, there = [];
  for (const [floor, type] of [[4, 'hydroponics'], [5, 'water_reclaimer']]) game.choose(build.build(s(), floor, type));
  there.push(firstCard(s())?.id);
  for (let i = 0; i < 8 && Object.values(s().silo.rooms).some((r) => isBusy(s(), r)); i++) { there.push(!s().guide.done); game.runParts(1); }
  there.push(firstCard(s())?.id, s().guide.done);
  ok(/^yours(,true)+,,true$/.test(there.join()), 'the last card of the first minutes stays while both are being built, and then goes by itself', there.join());
}

/** What is new is told once, one thing a day; and nobody is sent back to the door they have just come home from. */
function oneThingADay() {
  const wrong = [], must = (is, what) => { if (!is) wrong.push(what); };
  const hears = (s, days) => { const out = []; for (let i = 0; i < days; i++) { s.clock.day++; s.clock.shift = 0; const a = opened(touch(s)); if (a) { apply(s, a.actions); out.push(...a.news.map((x) => x.text)); must(a.news.length <= 1, 'two things at once'); } } return out; };
  const said = () => { const s = withSquad(true); s.stats.most = 200; s.silos[17].met = true; s.silos[17].raided = 8; for (const t of CHOICES) s.met[t] = 1; return hears(s, 60).join('\n'); };
  const told = said();
  for (const text of ['Now you know where Hollis is', 'The Radio Room can talk to other silos', 'Somebody at the Gate knew the way to']) must(told.includes(text) && told.split(text).length <= 2 + (text.startsWith('Somebody') ? 20 : 0), `it is not told once: ${text}`);

  // Nobody is told that a squad could go there when one is on its way, or has been there: but it counts as told.
  { const s = withSquad(true), lines = () => { const u = structuredClone(s); return { said: hears(u, 20).join(), met: u.met.world }; }; for (const t of CHOICES) s.met[t] = 1; s.silos[17].met = true; s.silos[17].raided = 8;
    must(/Now you know where Hollis is/.test(lines().said), 'nobody says that a squad could go to Hollis');
    apply(s, send(touch(s), ['4'], { silo: 17 }).actions); must(s.trips.length === 1 && !/A squad could go there/.test(lines().said) && lines().met, `a squad is on its way to Hollis, and the news says: ${lines().said}`);
    const other = structuredClone(s), { liking, stance, robbed, met } = withSquad(true).silos[17], was = { cycle: other.clock.cycle, silo: { liking, stance, robbed, met: true } }, trip = other.trips[0], stay = callBack(touch(other), trip, was); apply(other, stay.actions);
    must(stay.ok && !other.trips.length && !everybody(other).some((p) => p.out) && other.silos[17].stance === stance && other.silos[17].liking === liking && other.silos[17].robbed === robbed, 'a squad that is called back is not at home, or Hollis still minds'); s.clock.cycle += 2; must(!callBack(s, trip, was).ok, 'a squad is called back from far away'); s.clock.cycle -= 2;
    s.trips = []; must(!/A squad could go there/.test(lines().said) && lines().met, `a squad has been to Hollis, and the news says: ${lines().said}`); }

  // The way to take a silo: not one that is watched, not a friend, and not one they would lose against.
  const s = withSquad(), take = () => { const u = structuredClone(s); return hears(u, 30).find((t) => /take a whole silo/.test(t)) || ''; };
  s.stats.most = 500; for (const t of CHOICES) s.met[t] = 1; s.silos[17].met = true; s.won.rifles = 1; s.gate.spots[0] = null;
  must(!take(), `four people with pipe guns are told to take a silo: ${take()}`);
  const more = everybody(s)[0], crew = makeGroup(s, new Rng(2), 20).map((p) => ({ ...p, talent: 'fighting', stars: 5, age: 30 })); apply(s, [{ type: 'JOIN', people: crew, how: '' }]);
  s.silo.rooms[4].rank = 3; for (const p of everybody(s).filter((x) => x.stars === 5 && x !== more).slice(0, 20)) { s.silo.rooms[4].staff.push(p.id); p.room = '4'; } s.sets.magnetic = 1; s.squads[4].gun = 'magnetic';
  must(/Hollis has nothing else you would want/.test(take()), `strong enough, and nobody says so: ${take()}`);
  s.silos[17].robbed = s.clock.day; { const u = structuredClone(s), at = hears(u, BAL.outside.wary - 1).join(); must(!/take a whole silo/.test(at), `on the morning after they were there: ${at}`); } s.silos[17].robbed = 0;
  Object.assign(s.silos[17], { stance: 'friend', liking: 90 }); must(!take(), `a friend is to be taken: ${take()}`);
  none(wrong, 'what is new is told once, and nobody is sent back to the door they came home from');
}

/** A slow phone keeps time, and a page that was asleep has not been played. */
function theClock() {
  let ticks = 0, drawn = 0;
  const loop = new Loop({ onTick: () => { ticks++; }, onCycle: () => {}, onFrame: (dt) => { drawn = Math.max(drawn, dt); } });
  const frames = (n, ms) => { ticks = 0; for (let i = 0; i < n; i++) loop.frame(loop.lastFrameTs + ms); return ticks; };
  Object.assign(loop, { running: true, schedule: () => {} });
  loop.setSpeed(8);
  const quick = frames(600, 1000 / 60), slow = frames(20, 500), asleep = frames(1, 60000);
  ok(Math.abs(quick - 80) <= 1 && Math.abs(slow - 80) <= 1, 'ten seconds are ten seconds, at 60 pictures a second and at two', `${quick} and ${slow} ticks`);
  ok(asleep <= 2 && drawn <= BAL.time.maxFrameMs, 'a minute asleep is not played', `${asleep} ticks`);
}

if (isMain(import.meta.url)) {
  const olds = ages([1, 2], [6, 14, 26, 40]);
  words();
  distances();
  honestOdds();
  prices(olds);
  homesGrow();
  reaching(olds);
  roomFull(olds);
  byHand(olds);
  aFewForScrap();
  nobodyFree(olds);
  onPaper(olds);
  thinkingBetter(olds);
  makingBetter(olds);
  plenty();
  shutOrComing();
  theOnlyOne(olds);
  coils();
  theGate();
  growingOld();
  forThePages();
  hiding();
  noFreeFarm();
  swapping(olds);
  onlyWhatMoves(olds[1]);
  whenAsked(olds);
  whoItIsAbout();
  lastCard();
  oneThingADay();
  sameSeed();
  theClock();
  const pressed = clumsily(olds);
  everyKind();
  if (process.argv.includes('--report')) console.log('\nPressed:', pressed);
  finish();
}
