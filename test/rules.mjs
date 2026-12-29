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
import { TACTICS, ENEMIES } from '../src/data/enemies.js';
import { getQuestion } from '../src/data/questions.js';
import { Rng, streamFor } from '../src/core/rng.js';
import { preview, glance, changes, tried } from '../src/core/preview.js';
import { Loop } from '../src/core/loop.js';
import { apply, addRoom } from '../src/core/reducers.js';
import { SCHEMA_VERSION } from '../src/core/schema.js';
import { reckon, roomOn, placesIn, bedsIn, isBusy, inUse, isEmpty, emptyLevels, goShort } from '../src/sim/reckon.js';
import { isChild, everybody, freePeople, makeGroup } from '../src/sim/people.js';
import { biggerWish, comforts, moodOf, wantMore, wants } from '../src/sim/comfort.js';
import { needs, roomFor, comesNext, mostWanted } from '../src/sim/needs.js';
import { canDo, wouldWork } from '../src/sim/hands.js';
import { waiting as atGate, welcome, turnAway } from '../src/sim/groups.js';
import { suggest } from '../src/sim/guide.js';
import * as build from '../src/sim/build.js';
import * as fights from '../src/sim/fights.js';
import * as rivals from '../src/sim/rivals.js';
import * as lives from '../src/sim/lives.js';
import { Board, place, unpin, settle, changeJobs } from '../src/sim/spots.js';
import { findHomes } from '../src/sim/homes.js';
import { send } from '../src/sim/outside.js';
import { clear, invite, catchThief, lodgersOn } from '../src/sim/thieves.js';
import { waiting as asked, answer } from '../src/sim/questions.js';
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
  if (s.wait === 'fight' && !s.fight) say('waiting for a fight that is not there');

  // ---- the levels
  const depth = floors.filter((f) => f.open).length;
  if (floors.length !== BAL.silo.totalFloors) say(`${floors.length} levels`);
  floors.forEach((f, i) => {
    const at = `level ${i + 1}`;
    if (f.n !== i + 1) say(`${at} thinks it is ${f.n}`);
    if (f.open !== i < depth) say(`${at} is ${f.open ? 'open under a sealed one' : 'sealed above an open one'}`);
    if (!Number.isInteger(f.asleep) || f.asleep < 0) say(`${at} has ${f.asleep} asleep`);
    if (f.lodgers && (!ENEMIES[f.lodgers.id] || !(f.lodgers.count > 0) || !(f.lodgers.strength > 0) || !f.lodgers.story || s.silo.rooms[f.n])) say(`${at} has strange lodgers`);
    if (f.thief && !isEmpty(s, f.n)) say(`${at} has a thief on it and is not empty`);
    if (f.opened > c.day) say(`${at} was opened on day ${f.opened}, and it is day ${c.day}`);
  });
  if (dig) {
    if (dig.floor !== depth + 1 || dig.to < dig.floor || dig.to >= dig.floor + BAL.silo.atOnce || !(dig.until > c.cycle)) say(`cutting levels ${dig.floor} to ${dig.to} until ${dig.until}, with ${depth} open at ${c.cycle}`);
    for (const [n, p] of Object.entries(dig.plans)) if (n < dig.floor || n > dig.to || !build.isOpenTo(s, p.to) || !(p.paid >= 0)) say(`${p.to} for ${p.paid} is planned for level ${n}`);
  }

  // ---- what is on them
  const seen = new Set();
  for (const [id, x] of Object.entries(s.silo.rooms)) {
    const at = `${x.type} on level ${x.floor}`;
    if (x.id !== id || Number(id) !== x.floor || !floors[x.floor - 1]?.open) { say(`${at} is numbered ${x.id}, and kept as ${id}`); continue; }
    if (!getRoom(x.type)) { say(`${at} is no kind of place`); continue; }
    if (![1, 2, 3].includes(x.rank)) say(`${at} is rank ${x.rank}`);
    if (!s.met[x.type] && !getRoom(x.type).fixed) say(`${at} has never been met`);
    if (x.grand && (x.rank < 3 || !getRoom(x.type).nice)) say(`${at} is Grand at rank ${x.rank}`);
    if ((x.was || x.fresh || x.paid) && !isBusy(s, x)) say(`${at} is finished, and could still be put back`);
    if (x.wrecked && ['airlock', 'residences'].includes(x.type)) say(`${at} is wrecked`);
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
  if (all.filter((x) => x.grand).length > BAL.grand.at.filter((n) => s.stats.most >= n).length) say(`${all.filter((x) => x.grand).length} Grand places with ${s.stats.most} people`);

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
    if (!Number.isInteger(p.hurt) || p.hurt < 0 || p.hurt > BAL.people.hurtDays) say(`${at} is hurt for ${p.hurt}`);
    if (p.out != null && !s.trips.some((t) => t.id === p.out && t.who.includes(p.id))) say(`${at} is out on trip ${p.out}, which is not`);
    if (p.pin && p.room == null && p.last == null) say(`${at} is kept to a place they do not have`);
    if (p.history.length > BAL.meta.historyLines || p.history.some((h) => !h.text || !(h.day >= 0))) say(`${at} has a strange page`);
    for (const [other, kind] of Object.entries(p.bonds)) if (!BACK[kind] || (s.people[other] || outside.get(other))?.bonds[p.id] !== BACK[kind] || Number(other) === p.id) say(`${at} is ${kind} of ${other}, who says ${s.people[other]?.bonds[p.id]}`);
    if (Object.values(p.bonds).filter((k) => k === 'partner').length > 1) say(`${at} has two partners`);
    if (![1, 2, 3, 4, 5].includes(p.stars) || !(p.learned >= 0) || (p.learned && !(p.learned < BAL.work.starDays[p.stars - 1]))) say(`${at} has ${p.stars} stars and ${p.learned} days towards the next`);
    if (!Array.isArray(p.kin) || p.kin.some((x) => !Number.isInteger(x) || x === p.id)) say(`${at} has strange relatives: ${p.kin}`);
    if (p.legend && !(getLegend(p.legend) && s.flags[`legend_${p.legend}`] && p.stars === 5)) say(`${at} is ${p.legend}, with ${p.stars} stars, and has not been met`);
  }
  for (const h of all) if (h.type === 'residences' && people.filter((p) => p.home === h.id).length > bedsIn(h)) say(`too many people on level ${h.floor}`);
  for (const l of LEGENDS) { const n = people.filter((p) => p.legend === l.id).length; if (n !== (isMet(s, l) ? 1 : 0)) say(`${n} of ${l.name}, met: ${isMet(s, l)}`); }
  if (people.length > BAL.people.full + LEGENDS.length || s.stats.most < people.length) say(`${people.length} people, and never more than ${s.stats.most}`);
  // Nobody stands about while there is a job, or sleeps on the stairs while there is a bed.
  if (freePeople(s).length && all.some((x) => inUse(s, x) && x.staff.length < placesIn(x)) && !s.meta.gameOver) say(`${freePeople(s).length} with nothing to do, and jobs open on ${all.filter((x) => inUse(s, x) && x.staff.length < placesIn(x)).map((x) => x.floor)}`);
  if (r.homeless.length && r.homes.some((h) => r.living.get(h.id).length < bedsIn(h)) && !s.meta.gameOver) say(`${r.homeless.length} without a bed, and there are beds`);
  if (s.door && (!getLegend(s.door.id) || getLegend(s.door.id).own || isMet(s, getLegend(s.door.id)))) say(`${s.door.id} is at the Gate`);
  for (const g of s.graves) { own(g); if (!g.name || !g.cause || !(g.day >= 1 && g.day <= c.day)) say(`the grave of ${g.name}: ${g.cause}, day ${g.day}`); }
  if (s.group) {
    if (!s.group.people.length || !['outside', 'asleep'].includes(s.group.from)) say(`a group of ${s.group.people.length} from ${s.group.from}`);
    for (const p of s.group.people) own(p);
  }

  // ---- squads, trips, fights and the others
  if (!(s.stores.scrap >= 0)) say(`${s.stores.scrap} scrap`);
  if (Object.keys(s.squads).sort().join() !== all.filter((x) => x.type === 'barracks').map((x) => x.id).sort().join()) say(`squads ${Object.keys(s.squads)}, and Barracks on ${all.filter((x) => x.type === 'barracks').map((x) => x.id)}`);
  const names = Object.values(s.squads).map((q) => q.name);
  if (names.some((n) => !n) || new Set(names).size !== names.length) say(`squads called ${names}`);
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
  if ((need('power').level === 'short') !== r.dark.size > 0) say(`power is ${need('power').level}, with ${r.dark.size} levels dark`);
  if ((need('homes').level === 'short') !== r.freeBeds <= 0) say(`homes are ${need('homes').level}, with ${r.freeBeds} beds free`);
  const red = mostWanted(s);
  if (list.some((n) => n.level === 'short') && red?.level !== 'short') say(`the most wanted is ${red?.id}, and something is short`);
  const room = roomFor(s);
  if (room.people !== r.people || room.room > r.beds) say(`${room.people} people, room for ${room.room}`);
  if (comesNext(s) && comesNext(s).at <= s.stats.most) say(`${comesNext(s).text} comes at ${comesNext(s).at}, and there have been ${s.stats.most}`);
  const mood = moodOf(s);
  for (const w of [...mood.why, ...wants(s)]) text(w.text, 'the mood');

  // The help button: something that can be done, where it says, for what it says.
  const h = suggest(s);
  text(h.title, 'help'); text(h.line, 'help');
  if (h.afford !== s.stores.scrap >= h.cost) say(`help: ${h.title} for ${h.cost}, with ${s.stores.scrap}`);
  const { to, type, floor } = h.goes || {};
  const can = !to || (to === 'gate' ? !!(s.door || s.group) : to === 'open' ? floor === build.nextLevel(s) && !s.silo.digging
    : to === 'build' ? !!type || isEmpty(s, floor) || !!s.silo.digging && floor >= s.silo.digging.floor && floor <= s.silo.digging.to : !!roomOn(s, floor));
  // More beds bring nobody while there are beds enough, for whoever is here and whoever waits.
  if (type === 'residences' && needs(s).find((x) => x.id === 'homes').level === 'good' && !(s.group && atGate(s).now < atGate(s).people.length)) say(`help: ${h.title} ${h.line} But there are ${r.freeBeds} free beds.`);
  if (!can) say(`help leads nowhere: ${h.title} ${h.line} ${JSON.stringify(h.goes)}`);
  if (to === 'swap' && h.goes.with && roomOn(s, h.goes.with)) { const now = comforts(s).happy, then = comforts(tried(s, build.swap(s, floor, h.goes.with).actions)).happy; if (then < now) say(`help: ${h.title} ${h.line} But ${then} would be happy, not ${now}.`); }
  if (type && to === 'build') { const a = build.build(s, floor, type); if (!a.ok && !a.short) say(`help: ${h.title} ${h.line} But: ${a.why}`); if (a.cost !== h.cost) say(`help: ${h.title} for ${h.cost}, and it costs ${a.cost}`); }
  return bad;
}

/** Look at a silo after every part of its days, and at everything it says. */
function watched(game, days, kind, bad) {
  const { seed } = game.state.meta;
  play(game, days, kind, (s) => { if (bad.length < 40) for (const t of [...checkState(s), ...checkTold(s)]) bad.push(`${kind} ${seed}, day ${s.clock.day}.${s.clock.shift}: ${t}`); });
  if (game.store.unknownActionTypes.size) bad.push(`no reducer for ${[...game.store.unknownActionTypes]}`);
}

function everyKind() {
  for (const [kind, days, seeds] of [['sensible', 45, [1, 2]], ['careless', 60, [3, 4, 5]], ['changer', 35, [6]], ['sender', 35, [7]], ['dearest', 40, [8]], ['alone', 40, [9]], ['onlyHomes', 40, [10]], ['noisy', 25, [11]], ['none', 30, [12, 13]]]) {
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
  for (const n of some(emptyLevels(s))) add('build', () => build.build(s, n, rng.pick(CHOICES)));
  if (dig) add('plan', () => build.build(s, rng.int(dig.floor, dig.to), rng.pick(CHOICES)));
  for (const x of some(all)) { add('change', () => build.build(s, x.floor, rng.pick(CHOICES))); add('raise', () => build.raise(s, x.floor)); add('raise all', () => build.raiseAll(s, x.type, x.rank, rng.pick([2, 3, Infinity]))); }
  if (raised) add('lower', () => build.lower(s, raised));
  for (const x of some(all.filter((y) => y.rank === 3))) add('grand', () => build.makeGrand(s, x.floor));
  for (const x of all) { if (x.paid || x.fresh) add('undo', () => build.undo(s, x.floor)); if (x.wrecked) add('mend', () => build.mend(s, x.floor)); }
  for (const n of Object.keys(dig?.plans || {})) add('undo a plan', () => build.undo(s, Number(n)));
  add('open', () => build.open(s));
  add('swap', () => build.swap(s, rng.pick(open), rng.pick(open)));
  for (const p of some(everybody(s))) add('place', () => place(s, p.id, rng.pick(all).id));
  for (const p of everybody(s).filter((x) => x.pin).slice(0, 2)) add('unpin', () => unpin(s, p.id));
  for (const f of s.silo.floors) { if (f.lodgers) { add('clear', () => clear(s, f.n)); add('invite', () => invite(s, f.n)); } if (f.thief) add('catch', () => catchThief(s, f.n)); }
  if (s.group) { add('welcome', () => welcome(s)); add('turn away', () => turnAway(s)); }
  if (s.door) add('let in', () => lives.letIn(s));
  const squads = Object.keys(s.squads), silo = rng.pick(SILOS).id;
  if (squads.length) { const who = rng.sample(squads, rng.int(1, 2)); add('send', () => send(s, who, { place: rng.pick(['near', 'waste', 'scar']) })); add('rob', () => send(s, who, { silo, take: rng.chance(0.5) })); }
  add('gift', () => rivals.gift(s, silo));
  if (s.questions.open) for (const n of [0, 1, 2]) add('answer', () => answer(s, n));
  return out;
}
let raised = null; // what 'raise all' did last
const PAID = ['build', 'plan', 'change', 'raise', 'raise all', 'mend', 'open', 'swap', 'grand'];
/** A copy with whatever this choice began finished, as the button shows it. */
function done(s, busy) {
  const now = structuredClone(s), find = () => { apply(now, findHomes(now, { only: true })?.actions || []); apply(now, settle(now)); };
  for (const x of rooms(now)) if (isBusy(now, x) && !busy.has(`${x.id} ${x.busyUntil} ${x.type}`)) apply(now, [{ type: 'BUILT', id: x.id }]);
  find();
  return now;
}

function clumsily(olds) {
  const bad = [], wrong = [], money = [], pressed = {};
  for (const [i, { state }] of [{ state: begin(newSilo({ seed: 4 })).state }, ...olds].entries()) {
    const g = again(state), rng = new Rng(7919 + i);
    raised = null;
    if (i === olds.length) { g.state.stats.most = 500; for (const x of rooms(g.state)) if (getRoom(x.type).nice && !isBusy(g.state, x)) x.rank = 3; touch(g.state); } // as many Grand places as there can be
    for (let part = 0; part < 6 * TIME.cyclesPerDay && bad.length < 40; part++) {
      const s = g.state;
      if (rng.chance(0.3)) apply(s, [{ type: 'STORES', add: { scrap: reckon(s).scrap + 100 } }]); // or there is little to press
      for (let n = 0; n < 7; n++) {
        const all = buttons(s, rng), names = [...new Set(all.map(([k]) => k))], kind = rng.chance(0.4) ? names.sort((a, b) => (pressed[a] || 0) - (pressed[b] || 0))[0] : rng.pick(names), [what, make] = rng.pick(all.filter(([k]) => k === kind)), a = make();
        if (!a.ok) { if (!a.why && what !== 'unpin') wrong.push(`${what} is refused without a reason`); for (const x of badWords(a.why || '')) wrong.push(`${what}: ${x}`); if (a.short && s.stores.scrap >= a.cost) money.push(`${what} is too dear at ${a.cost}, with ${s.stores.scrap}`); continue; }
        const before = JSON.stringify(s), busy = new Set(rooms(s).filter((x) => isBusy(s, x)).map((x) => `${x.id} ${x.busyUntil} ${x.type}`)), had = s.stores.scrap;
        let said;
        try { said = preview(s, a.actions).after; } catch (e) { wrong.push(`${what} cannot be shown first: ${e.message}`); }
        if (JSON.stringify(s) !== before) wrong.push(`showing ${what} changed the silo`);
        g.choose(a);
        if (a.raised || what === 'lower') raised = a.raised;
        pressed[what] = (pressed[what] || 0) + 1;
        if (PAID.includes(what) && Math.abs(had - s.stores.scrap - a.cost) > 1e-6) money.push(`${what} said ${a.cost}, and took ${had - s.stores.scrap}`);
        if (a.back && Math.abs(s.stores.scrap - had - a.back) > 1e-6) money.push(`${what} said ${a.back} back, and gave ${s.stores.scrap - had}`);
        for (const t of [...checkState(s), ...checkTold(s)]) bad.push(`day ${s.clock.day}, ${what}: ${t}`);
        const is = glance(done(s, busy)), off = said ? Object.keys(is).filter((k) => Math.abs(is[k] - said[k]) > 1e-6) : [];
        if (off.length) wrong.push(`${what}: said ${off.map((k) => `${k} ${said[k]}`)}, and it was ${off.map((k) => `${k} ${is[k]}`)}`);
        while (s.fight) { const f = s.fight, p = rng.pick(TACTICS).id; g.choose({ ok: true, actions: fights.settle(s, f, fights.resolve(s, f, p)).actions }); }
      }
      g.runParts(1);
      while (g.state.fight) { const f = g.state.fight; g.choose({ ok: true, actions: fights.settle(g.state, f, fights.resolve(g.state, f, rng.pick(TACTICS).id)).actions }); }
      for (const t of [...checkState(g.state), ...checkTold(g.state)]) bad.push(`day ${g.state.clock.day}.${g.state.clock.shift}: ${t}`);
      if (g.state.meta.gameOver) g.store.dispatch({ type: 'KEEP_PLAYING' });
    }
  }
  const n = Object.values(pressed).reduce((a, b) => a + b, 0);
  none(bad, `pressing anything at all, ${n} times, breaks no rule`);
  none([...new Set(wrong)], 'each choice did just what it was shown to do, or said why not');
  none([...new Set(money)], 'and cost what it said, to the last scrap');
  none(['build', 'plan', 'change', 'raise', 'raise all', 'lower', 'grand', 'undo', 'undo a plan', 'mend', 'open', 'swap', 'place', 'unpin', 'welcome', 'turn away', 'send', 'rob', 'gift', 'answer'].filter((k) => !pressed[k]), 'every kind of button was pressed');
  return pressed;
}

// ------------------------------------------------------------ what is near ---

/** Homes, by level: the sum of what is near them and what makes a noise. */
const nice = (s) => new Map(reckon(s).homes.map((h) => [h.floor, reckon(s).around(h.floor, h.rank).reduce((n, x) => n + x.n, 0)]));

/** What a level would do for the Homes around it, said before it is built, is what it does. */
function reaching(olds) {
  const wrong = []; let tries = 0;
  for (const { state, seed, day } of olds) for (const type of CHOICES.filter((t) => t !== 'residences')) for (const [rank, grand] of [[1, false], [3, true]]) {
    const s = structuredClone(state), at = emptyLevels(s)[0] ?? rooms(s).find((x) => x.type === 'recycling')?.floor;
    apply(s, [{ type: 'ROOM', id: '1', patch: {} }]);
    for (const x of rooms(s)) if (x.floor !== at) Object.assign(x, { busyUntil: 0, was: null, fresh: false, paid: 0 });
    if (roomOn(s, at)) apply(s, [{ type: 'BUILD', floor: at, to: 'residences', until: 0 }]);
    if (grand && !getRoom(type).nice) continue;
    touch(s);
    // Compared with an empty level, and with power for everything, or a lamp that goes out elsewhere is counted too.
    if (roomOn(s, at)) { for (const p of everybody(s)) if (p.home === String(at)) p.home = null; delete s.silo.rooms[at]; touch(s); }
    const power = reckon(s).power;
    if (power.made < power.used + 1) continue;
    const before = nice(s), said = build.wouldReach(s, at, type, { rank, grand }), living = reckon(s).living;
    apply(s, [{ type: 'BUILD', floor: at, to: type, until: 0 }, { type: 'ROOM', id: String(at), patch: { rank, grand, busyUntil: 0 } }]);
    const x = roomOn(s, at), hands = everybody(s).filter((p) => p.room && s.silo.rooms[p.room].type === 'recycling').slice(0, placesIn(x));
    apply(s, hands.map((p) => ({ type: 'PLACE', who: p.id, room: x.id })));
    if (placesIn(x) && x.staff.length < placesIn(x)) continue;
    tries++;
    const after = nice(s), had = (n) => { const o = Object.values(state.silo.rooms).filter((y) => y.type === type && y.floor !== at); return o.length; };
    for (const [n, was] of before) {
      const up = said.homes.includes(n), loud = said.noisy.includes(n), by = after.get(n) - was, name = `seed ${seed} day ${day}: a ${type} of rank ${rank} on level ${at}, for level ${n}`;
      if (!up && !loud && by) wrong.push(`${name}: said nothing, and it was ${by}`);
      if (loud && !up && by !== BAL.comfort.noise) wrong.push(`${name}: said it would be noisier, and it was ${by}`);
      if (up && !loud && !(by > 0 && by <= said.by && (had(n) || by === said.by))) wrong.push(`${name}: said up to ${said.by} nicer, and it was ${by}`);
    }
    const sum = (list) => list.reduce((n, f) => n + living.get(String(f)).length, 0);
    if (said.near !== sum(said.homes) || said.hear !== sum(said.noisy)) wrong.push(`${said.near} people near it, and ${sum(said.homes)} live there`);
  }
  none(wrong, `what a place would do for the Homes around it is what it does, ${tries} times`);
}

/** Near is three levels, twice that for a Grand place, only the best of a kind counts, and noise carries one. */
function distances() {
  const wrong = [], g = newSilo({ seed: 5 }), s = g.state, is = (what, a, b) => { if (a !== b) wrong.push(`${what}: ${a}, not ${b}`); };
  const put = (list) => {
    const c = structuredClone(s);
    c.silo.rooms = {}; c.clock.cycle = 9;
    for (const p of everybody(c)) Object.assign(p, { home: null, room: null, last: null });
    c.silo.floors.forEach((f) => { f.open = f.n <= 24; });
    for (const [n, type, more] of list) { apply(c, [{ type: 'BUILD', floor: n, to: type, until: 0 }]); Object.assign(c.silo.rooms[n], more); }
    return touch(c);
  };
  const at = (list) => nice(put([[10, 'residences'], ...list])).get(10);
  for (const d of [1, 2, 3]) for (const n of [10 - d, 10 + d]) is(`a Park ${d} levels away`, at([[n, 'park']]), 15);
  for (const n of [6, 14]) is('a Park four levels away', at([[n, 'park']]), 0);
  is('two Parks', at([[9, 'park'], [12, 'park']]), 15);
  is('a Park and a better one', at([[9, 'park'], [12, 'park', { rank: 2 }]]), 20);
  is('the best Park there is', at([[9, 'park', { rank: 3 }]]), 25);
  for (const n of [4, 16]) is('a Grand Park six levels away', at([[n, 'park', { rank: 3, grand: true }]]), 35);
  is('a Grand Park seven levels away', at([[17, 'park', { rank: 3, grand: true }]]), 0);
  is('a Park nobody has finished', at([[9, 'park', { busyUntil: 99 }]]), 0);
  is('a Park raiders wrecked', at([[9, 'park', { wrecked: true }]]), 0);
  is('a Canteen with nobody in it', at([[9, 'cafeteria'], [12, 'generator_hall']]), 0);
  for (const type of ['generator_hall', 'recycling']) { is(`a ${type} next door`, at([[9, type]]), BAL.comfort.noise); is(`a ${type} two levels away`, at([[12, type]]), 0); is(`a ${type} on both sides`, at([[9, type], [11, type]]), 2 * BAL.comfort.noise); }
  for (const type of ['hydroponics', 'water_reclaimer', 'barracks', 'clinic']) is(`a ${type} next door`, at([[9, type]]), 0);
  none(wrong, 'near is three levels, a Grand place reaches six, the best of a kind counts, and noise carries one');
}

/** People in a big silo want more of home, and are told so once. It never makes Homes Rough, or anybody unhappy. */
function biggerWishes(olds) {
  const wrong = [], must = (is, what) => { if (!is) wrong.push(what); }, steps = BAL.comfort.big, LINE = /^It is a big silo now\./;
  must(biggerWish(steps[0][0] - 1) === 0, 'a small silo wants more already');
  for (const [from, n] of steps) must(biggerWish(from) === -n && biggerWish(from - 1) < -n, `${from} people want ${biggerWish(from)} more`);
  let felt = 0, told = 0;
  for (const { state, seed, day } of olds) {
    const now = structuredClone(state), before = structuredClone(state), at = `seed ${seed} day ${day}`;
    BAL.comfort.big = [[1, steps.at(-1)[1]]]; const a = comforts(touch(now)), homes = [...a.homes];
    BAL.comfort.big = []; const b = comforts(touch(before));
    BAL.comfort.big = steps;
    must(a.unhappy === b.unhappy, `${at}: ${a.unhappy} are unhappy, and were ${b.unhappy}`);
    for (const [id, h] of homes) {
      const was = b.homes.get(id), line = h.why.filter((x) => LINE.test(x.text));
      must((h.word === 'Rough') === (was.word === 'Rough'), `${at}, level ${id}: ${was.word} homes are ${h.word}`);
      must(line.length === (was.value > h.value) + 0 || was.value === 100, `${at}, level ${id}: ${was.value} became ${h.value}, with ${line.length} lines about it`);
      felt += line.length;
    }
    const s = touch(structuredClone(state)), n = reckon(s).people, due = steps.filter(([from]) => n >= from);
    for (const [from] of steps) delete s.met[`wish_${from}`];
    const out = wantMore(s);
    must(!!out === due.length > 0 && (out?.news.length ?? 1) === 1, `${at}: ${n} people, and ${out?.news.length} lines of news`);
    if (out) { apply(s, out.actions); told++; must(!wantMore(touch(s)), `${at}: it is said twice`); }
  }
  ok(felt > 20 && told, 'there are Homes, and silos, big enough to tell', `${felt} Homes, ${told} silos`);
  none(wrong, 'a big silo wants more near home and is told so once, and that never makes Homes Rough or anybody unhappy');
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

/** "Power for 14 levels", and so on: with the people who are here, once they have gone where they are needed, that is what there is. */
function byHand(olds) {
  const wrong = []; let tries = 0, more = 0;
  for (const { state, seed, day } of olds) {
    const s = structuredClone(state), can = canDo(s), light = Math.floor(can.power) - reckon(s).power.used;
    if (light <= 0 || s.raids.coming) continue;
    tries++;
    if (can.power > reckon(s).power.made + 1) more++;
    // As many more levels as it says there is light for: Homes, which need nobody to work there.
    for (const f of s.silo.floors.filter((x) => !roomOn(s, x.n)).slice(0, light)) { Object.assign(f, { open: true, lodgers: null, thief: null }); addRoom(s, f.n, 'residences'); }
    settled(touch(s));
    const r = reckon(s);
    if (r.dark.size) wrong.push(`seed ${seed} day ${day}: light for ${light} more levels, and then ${r.dark.size} are dark`);
    for (const key of ['food', 'water']) if (goShort(s, key)) wrong.push(`seed ${seed} day ${day}: and ${goShort(s, key)} without ${key}`);
  }
  ok(tries >= 3 && more, 'there are silos with light to spare, and some where people would have to go and make it', `${tries} and ${more}`);
  none(wrong, `there is light for as many levels as it says, ${tries} times`);
}

/** "Nobody is free to work there yet." */
function nobodyFree(olds) {
  const wrong = [], said = { some: 0, none: 0 };
  for (const { state, seed, day } of olds) for (const type of CHOICES.filter((t) => getRoom(t).jobs && (getRoom(t).makes === 'scrap' || !getRoom(t).each))) {
    const s = structuredClone(state), at = emptyLevels(s)[0] ?? s.silo.floors.find((f) => !f.open).n, n = wouldWork(s, type, at);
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
    s.flags.legend_stoker = 1;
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

function prices(olds) {
  const wrong = [], must = (is, what) => { if (!is) wrong.push(what); };
  for (const { state, day } of [{ state: newSilo({ seed: 5 }).state, day: 1 }, ...olds]) {
    const s = structuredClone(state), had = (t) => rooms(s).filter((x) => x.type === t).length + Object.values(s.silo.digging?.plans || {}).filter((p) => p.to === t).length;
    for (const type of CHOICES) {
      const { price, at } = getRoom(type);
      touch(s).stores.scrap = 1e6;
      const cost = build.priceOf(s, type), n = emptyLevels(s)[0], a = n && build.build(s, n, type);
      must(cost % 5 === 0 && Math.abs(cost - price * (1 + had(type) / 4)) <= 2.5, `day ${day}: the ${had(type) + 1}. ${type} costs ${cost}, of ${price}`);
      if (a) must(s.stats.most >= at ? a.ok && a.cost === cost : a.why === `At ${at} people.`, `day ${day}: ${type} at ${at}, with ${s.stats.most}: ${a.ok ? 'on offer' : a.why}`);
      if (a?.ok) { s.stores.scrap = cost - 1; const b = build.build(touch(s), n, type), free = !had(type) && ['residences', 'hydroponics', 'water_reclaimer', 'generator_hall', 'recycling'].includes(type); must(free ? b.ok && b.cost === 0 : !b.ok && b.short && b.cost === cost && /^You have /.test(b.why), `day ${day}: ${type} for ${cost} with one less costs ${b.cost}: ${b.why}`); }
    }
    s.stores.scrap = 0; touch(s); // only the first of what nobody can live without is ever for nothing
    for (const type of CHOICES) if (had(type)) must(build.priceOf(s, type) > getRoom(type).price, `day ${day}: with no scrap at all, the ${had(type) + 1}. ${type} costs ${build.priceOf(s, type)}`);
    s.stores.scrap = 1e6; touch(s);
    for (const x of rooms(s)) {
      const a = build.raise(s, x.floor), from = BAL.ranksFrom[x.rank];
      if (x.rank === 3) must(!a.ok && /as good as/.test(a.why), 'a fourth rank');
      else if (!isBusy(s, x) && !x.wrecked) must(s.stats.most >= from ? a.ok && Math.abs(a.cost - getRoom(x.type).price * BAL.cost.rank[x.rank]) <= 2.5 : a.why === `At ${from} people.`, `day ${day}: ${x.type} to rank ${x.rank + 1} costs ${a.cost}: ${a.why}`);
    }
    // What has opened stays open, however few are left.
    for (const p of everybody(s).slice(5)) apply(s, [{ type: 'LEAVE', who: p.id }]);
    if (emptyLevels(s)[0]) for (const type of CHOICES) if (s.stats.most >= getRoom(type).at) must(build.build(s, emptyLevels(s)[0], type).ok, `day ${day}: ${type} has closed again`);
  }
  // With none of what nobody can live without, and nothing to pay with, it costs nothing; anything else does.
  for (const type of CHOICES) for (const scrap of [0, 1e4]) {
    const s = newSilo({ seed: 5 }).state;
    for (const x of rooms(s)) if (x.type === type) { for (const p of everybody(s)) { if (p.room === x.id) p.room = null; if (p.home === x.id) p.home = null; } delete s.silo.rooms[x.id]; }
    s.stats.most = 500; s.stores.scrap = scrap; touch(s);
    const vital = ['residences', 'hydroponics', 'water_reclaimer', 'generator_hall', 'recycling'].includes(type), a = build.build(s, 4, type);
    must(a.cost === (vital && !scrap ? 0 : getRoom(type).price) && a.ok === (vital || scrap > 0), `the only ${type}, with ${scrap} scrap, costs ${a.cost}: ${a.why}`);
  }
  // Three levels at once for one price, dearer the deeper.
  const s = newSilo({ seed: 5 }).state;
  let before = 0;
  s.stores.scrap = 1e6;
  for (let n = build.nextLevel(s); n; n = build.nextLevel(s)) {
    const a = build.open(touch(s)), list = a.floors || [];
    must(a.ok && a.cost > before && list[0] === n && list.length === Math.min(3, BAL.silo.totalFloors - n + 1), `levels ${list} for ${a.cost}, after ${before}`);
    before = a.cost;
    for (const f of list) apply(s, [{ type: 'LEVEL', floor: f }]);
  }
  must(!build.open(s).ok && build.nextLevels(s).length === 0, 'something below the last level');
  none([...new Set(wrong)], 'prices: a quarter more for each of a kind, ranks at 30 and 120 people, three levels for one price, and nothing for the first thing nobody can live without');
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
  const wrong = []; let tries = 0, plans = 0;
  for (const { state, seed, day } of olds) {
    const g = again(state), s = g.state, rng = new Rng(seed);
    g.settle();
    s.stores.scrap = 1e5;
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
      if (!g.choose(build.undo(s, n))) wrong.push(`level ${n} could not be put back`);
      if (b && !g.choose(build.undo(s, other))) wrong.push(`nor level ${other}`);
      const off = firstDifference(had, whole(s));
      if (off) { wrong.push(`seed ${seed} day ${day}, level ${n}, ${had.silo.rooms[n]?.type} to ${a.actions.at(-1).to}${b ? ` and level ${other}` : ''}: ${off}`); break; }
    }
    if (!s.silo.digging && build.open(s).ok) {
      g.choose(build.open(s));
      const { floor } = s.silo.digging, was = whole(s);
      for (const n of [floor, floor + 1]) { plans++; if (!g.choose(can(n)) || !s.silo.digging.plans[n] || !g.choose(build.undo(s, n)) || firstDifference(was, whole(s))) wrong.push(`a plan for level ${n}: ${firstDifference(was, whole(s))}`); }
    }
    const n = open.find((k) => can(k));
    g.choose(can(n)); g.runParts(1);
    if (build.undo(s, n).ok) wrong.push(`level ${n} can still be put back after it is done`);
    // What cost nothing can be put back as well.
    for (const x of rooms(s).filter((y) => y.type === 'recycling')) delete s.silo.rooms[x.id];
    for (const p of everybody(s)) if (p.room && !s.silo.rooms[p.room]) p.room = null;
    s.stores.scrap = 0; touch(s);
    const at = emptyLevels(s)[0], free = build.build(s, at, 'recycling');
    if (!free.ok || free.cost || !g.choose(free) || !g.choose(build.undo(s, at)) || roomOn(s, at)) wrong.push(`a Scrapyard for nothing cannot be put back: ${free.why || build.undo(s, at).why}`);
  }
  // Somebody lives behind the door, so what was going there is paid back, and it is not called a find.
  for (const { state } of olds) {
    const g = again(state), s = g.state, n = s.silo.floors.find((f) => !f.open && lodgersOn(s, f.n))?.n, had = s.stores.scrap;
    if (!n) continue;
    const { text } = g.openLevels({ floor: n, to: n, plans: { [n]: { to: 'recycling', paid: 60 } } });
    if (s.stores.scrap !== had + 60 || !text.includes('back the 60 scrap') || /There was/.test(text) || roomOn(s, n)) wrong.push(`level ${n} with somebody on it: ${text}`);
  }
  none(wrong, `until it is done everything can be put back as it was, people and pins and squads and scrap: ${tries} times, and ${plans} plans`);
}

/** Behind each of the first three doors there is something. */
function firstDoors() {
  const wrong = [], n = BAL.silo.atOnce;
  for (let seed = 1; seed <= 20; seed++) {
    const g = newSilo({ seed }), s = g.state;
    for (let i = 0; i < 3; i++) {
      const floor = BAL.silo.startOpen + 1 + i * n, had = s.stores.scrap, { text } = g.openLevels({ floor, to: floor + n - 1, plans: {} }), found = s.stores.scrap - had, asleep = s.silo.floors.some((f) => f.n >= floor && f.asleep);
      if (!(found > 0 || asleep) || found > 0 !== /There was \d+ scrap behind the doors\./.test(text)) wrong.push(`seed ${seed}: ${text} ${found}`);
    }
  }
  none(wrong, 'behind each of the first three doors there is scrap, or somebody asleep');
}

/** A whole kind made better at once: what each would cost, and all of it taken back as it was. */
function allAtOnce(olds) {
  const wrong = []; let tries = 0;
  for (const { state, seed, day } of olds) for (const type of [...new Set(rooms(state).map((x) => x.type))]) for (const rank of [1, 2, 3]) {
    const g = again(state), s = g.state, name = `seed ${seed} day ${day}, ${type} of rank ${rank}`, must = (is, what) => { if (!is) wrong.push(`${name}: ${what}`); };
    g.settle();
    s.stores.scrap = 1e6; touch(s);
    const can = rooms(s).filter((x) => x.type === type && x.rank === rank && build.raise(s, x.floor).ok).map((x) => x.floor), a = build.raiseAll(s, type, rank);
    if (!can.length) { must(!a.ok && a.why, `there is nothing to raise, and it says ${a.ok} ${a.why}`); continue; }
    tries++;
    must(a.ok && a.raised.floors.toSorted((x, y) => x - y).join() === can.join(), `${can} could be raised, and it is ${a.raised?.floors}`);
    must(a.cost === can.reduce((n, k) => n + build.raise(s, k).cost, 0), `it costs ${a.cost}, and one by one ${can.map((k) => build.raise(s, k).cost)}`);
    // Not enough for all of them: it says so, and some can be done.
    s.stores.scrap = a.cost - 1; touch(s);
    must(build.raiseAll(s, type, rank).short && /^You have /.test(build.raiseAll(s, type, rank).why), 'one scrap too few');
    if (can.length > 1) must(build.raiseAll(s, type, rank, can.length - 1).ok && build.raiseAll(s, type, rank, can.length - 1).cost === a.cost / can.length * (can.length - 1), 'all but one of them');
    if (type === 'residences') { const live = a.raised.floors.map((k) => reckon(s).living.get(String(k)).length); must(live.every((n, i) => !i || n <= live[i - 1]), `the fullest do not come first: ${live}`); }
    s.stores.scrap = 1e6; roomOn(s, can[0]).name = 'Kettle Lane'; touch(s);
    const had = whole(s), said = changes(preview(s, a.actions));
    g.choose(a);
    must(a.raised.floors.every((k) => roomOn(s, k).rank === rank + 1), 'some are as they were');
    must(roomOn(s, can[0]).name === 'Kettle Lane', 'it has lost its name');
    must(!build.raiseAll(s, type, rank).ok, 'the same ones twice');
    must(!said.some((c) => ['beds', 'jobs', getRoom(type).makes].includes(c.key) && c.to < c.from), `it gives less: ${JSON.stringify(said)}`);
    must(g.choose(build.lower(s, a.raised)) && !firstDifference(had, whole(s)), `taken back: ${firstDifference(had, whole(s))}`);
    must(!build.lower(s, a.raised).ok, 'taken back twice');
    // Later on nobody loses the bed they have, and after two parts of the day it stays.
    g.choose(build.raiseAll(s, type, rank));
    g.runParts(1);
    while (s.fight) g.choose({ ok: true, actions: fights.settle(s, s.fight, fights.resolve(s, s.fight, TACTICS[0].id)).actions });
    const out = reckon(s).homeless.length, late = structuredClone(s), b = build.lower(late, a.raised);
    if (b.ok) { apply(late, b.actions); apply(late, findHomes(late, { only: true })?.actions || []); apply(late, settle(late)); touch(late); must(reckon(late).homeless.length <= Math.max(out, a.raised.homeless), 'somebody lost their bed'); for (const t of checkState(late)) must(false, `a part later: ${t}`); }
    g.runParts(1);
    must(!build.lower(s, a.raised).ok, 'taken back a day later');
  }
  // One that is being built, or wrecked, is left out; and nothing before its time.
  const s = structuredClone(olds.at(-1).state), farms = rooms(s).filter((x) => x.type === 'residences');
  for (const x of farms) Object.assign(x, { rank: 1, busyUntil: 0, was: null, fresh: false, paid: 0 });
  s.stores.scrap = 1e6; farms[1].busyUntil = s.clock.cycle + 1; touch(s);
  if (build.raiseAll(s, 'residences', 1).raised.floors.length !== farms.length - 1) wrong.push('Homes that are still being built are made better');
  s.stats.most = 29; touch(s);
  if (build.raiseAll(s, 'residences', 1).why !== 'At 30 people.') wrong.push('better before 30 people');
  none(wrong, `a whole kind is made better for what each would cost, and taken back as it was, ${tries} times`);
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

/** Two levels change places, and everybody on them; and back again. */
function swapping(olds) {
  const wrong = []; let tries = 0;
  for (const { state, seed } of olds) {
    const g = again(state), s = g.state, rng = new Rng(seed), open = s.silo.floors.filter((f) => f.open).map((f) => f.n);
    s.stores.scrap = 1e5;
    const strip = (x) => { const c = whole(x); c.silo.floors.forEach((f) => { f.opened = 0; f.thief = null; }); return c; };
    for (let i = 0; i < 40; i++) {
      const [a, b] = rng.sample(open, 2), was = strip(s), x = roomOn(s, a), y = roomOn(s, b), who = (n) => everybody(s).filter((p) => p.home === String(n)).length;
      const says = [x?.type, y?.type, x?.staff.length, y?.staff.length, who(a), who(b), s.squads[a]?.name, s.squads[b]?.name], it = build.swap(s, a, b);
      if (!it.ok) continue;
      tries++;
      apply(s, it.actions); touch(s);
      const [p, q] = [roomOn(s, b), roomOn(s, a)], is = [p?.type, q?.type, p?.staff.length, q?.staff.length, who(b), who(a), s.squads[b]?.name, s.squads[a]?.name];
      if (JSON.stringify(says) !== JSON.stringify(is)) wrong.push(`levels ${a} and ${b}: ${says} became ${is}`);
      for (const t of checkState(s)) wrong.push(`levels ${a} and ${b}: ${t}`);
      apply(s, build.swap(s, b, a).actions); touch(s);
      s.stores.scrap = was.stores.scrap; s.stats.changed -= 2;
      const off = firstDifference(was, strip(s));
      if (off) { wrong.push(`levels ${a} and ${b}, and back: ${off}`); break; }
    }
  }
  ok(tries > 30, 'levels can change places', tries);
  none(wrong, `two levels change places with everybody on them, and back, ${tries} times`);
}

/** Few Grand places, and only the best of their kind. */
function grand(old) {
  const wrong = [], must = (is, what) => { if (!is) wrong.push(what); }, s = structuredClone(old.state), nicest = rooms(s).filter((x) => getRoom(x.type).nice);
  for (const x of rooms(s)) x.grand = false;
  for (const x of nicest) Object.assign(x, { rank: 3, busyUntil: 0, wrecked: false });
  s.stats.most = 149; touch(s);
  must(build.makeGrand(s, nicest[0].floor).why === 'At 150 people.', `at 149: ${build.makeGrand(s, nicest[0].floor).why}`);
  s.stats.most = 250; touch(s);
  for (const [i, x] of nicest.slice(0, 3).entries()) { const a = build.makeGrand(s, x.floor); must(a.ok === i < 2 && (a.ok || a.why === 'At 350 people.'), `number ${i + 1} at 250: ${a.why}`); if (a.ok) apply(s, a.actions); }
  must(!build.makeGrand(s, nicest[0].floor).ok, 'the same one twice');
  must(!build.makeGrand(s, rooms(s).find((x) => x.type === 'generator_hall').floor).ok, 'a Grand Generator');
  s.stores.scrap = 1e4; touch(s); apply(s, build.build(s, nicest[0].floor, 'recycling').actions);
  must(build.grandsLeft(s) === 0, 'one that may still be put back does not count'); apply(s, build.undo(s, nicest[0].floor).actions);
  s.stats.most = 500; touch(s);
  must(build.grandsLeft(s) === 2 && build.nextGrand(s) === null, `${build.grandsLeft(s)} left at 500`);
  Object.assign(nicest[2], { rank: 2 }); touch(s);
  must(!build.makeGrand(s, nicest[2].floor).ok, 'a Grand place that is only Better');
  none(wrong, 'one Grand place at 150, 250, 350 and 500 people, the best of its kind, and never the same twice');
}

// --------------------------------------------------------------- the words ---

const BANNED = /\b(dwellers?|vaults?|caps|overseers?|wasteland|lunchbox(es)?)\b/i;
/** What no line in the game may have in it. */
export function badWords(text) {
  const bad = [];
  if (/!/.test(text)) bad.push(`shouts: ${text}`);
  if (BANNED.test(text)) bad.push(`says "${BANNED.exec(text)[0]}": ${text}`);
  if (/ [-—] |—|undefined|NaN|\bnull\b|\[object|  /.test(text)) bad.push(`"${text}"`);
  if (/\b1 (people|days|beds|jobs|levels|places|stars|minutes|friends|lines|workers|raiders|couples)\b|\ban? Homes\b|\b1 (are|have|were|want)\b/.test(text)) bad.push(`"${text}"`);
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
  for (const strength of [30, 45, 55, 70, 90]) for (const { id } of TACTICS) {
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

/** What a button says it changes is only what changes. */
function onlyWhatMoves(old) {
  const s = again(old.state).state, x = rooms(s).find((y) => y.type === 'hydroponics' && y.rank < 3 && inUse(s, y));
  s.stores.scrap = 1e5; touch(s);
  const list = x ? changes(preview(s, build.raise(s, x.floor).actions)).map((c) => c.key) : [];
  ok(!x || (list.includes('food') && !list.includes('water') && !list.includes('beds')), 'a better Farm changes food, and not water or beds', list);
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
  const olds = ages([1, 2], [6, 14, 26, 40]), last = olds.at(-1);
  words();
  distances();
  honestOdds();
  prices(olds);
  grand(last);
  reaching(olds);
  biggerWishes(olds);
  roomFull(olds);
  byHand(olds);
  nobodyFree(olds);
  onPaper(olds);
  thinkingBetter(olds);
  firstDoors();
  allAtOnce(olds);
  noFreeFarm();
  swapping(olds);
  onlyWhatMoves(olds[1]);
  sameSeed();
  theClock();
  const pressed = clumsily(olds);
  everyKind();
  if (process.argv.includes('--report')) console.log('\nPressed:', pressed);
  finish();
}
