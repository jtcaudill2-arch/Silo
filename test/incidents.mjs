#!/usr/bin/env node
/**
 * incidents.mjs — crises, incidents, choices on the road and occupied levels.
 *
 * Run: node test/incidents.mjs
 */

import { Store } from '../src/core/store.js';
import { registerCoreReducers } from '../src/core/reducers.js';
import { createNewGame } from '../src/core/newgame.js';
import { Game } from '../src/core/game.js';
import { streamFor } from '../src/core/rng.js';
import { BAL } from '../src/config/balance.js';
import { manifestFor } from '../src/data/sections.js';
import { getRoom } from '../src/data/rooms.js';
import { DECISIONS } from '../src/data/decisions.js';
import { CRISES, CRISIS_LIST } from '../src/data/events.js';
import { INCIDENTS, INCIDENT_LIST } from '../src/data/incidents.js';
import { ENCOUNTERS, getEnemy } from '../src/data/encounters.js';
import { autoAssign } from '../src/sim/jobs.js';
import { canRepair, allPlacements } from '../src/sim/build.js';
import { crimeOdds } from '../src/sim/order.js';
import * as occupied from '../src/sim/occupied.js';
import * as decisions from '../src/sim/decisions.js';
import * as events from '../src/sim/events.js';
import * as expedition from '../src/sim/expedition.js';
import { directives } from '../src/sim/directives.js';

let failed = 0;
const check = (cond, what, detail = '') => {
  if (!cond) failed++;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}${cond || !detail ? '' : ` (${detail})`}`);
};

registerCoreReducers();

function silo(seed = 7, patch = {}) {
  const store = new Store(createNewGame({ seed }));
  store.silent = true;
  const game = new Game(store);
  store.dispatchAll(autoAssign(store.state));
  store.dispatch({ type: 'RESOURCE_SET', values: { scrap: 900, food: 900, water: 900, parts: 300, meds: 200, chits: 300, filters: 100, fuel: 300, ammo: 200, alloy: 100, ...patch } });
  return { store, game, s: store.state };
}
const open = (g, floor, who) => g.store.dispatch({ type: 'EXCAVATION_COMPLETE', floor, manifest: manifestFor(floor), occupied: who });
const dead = (s) => Object.values(s.citizens).filter((c) => c.status === 'dead').length;
const words = (x) => JSON.stringify(x);

// ------------------------------------------------------------ who lives there ---
{
  let early = 0, late = 0, first = 0, hard = 0, floors = 0, held = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const { s } = silo(seed);
    for (let n = 1; n < BAL.occupied.firstFloor; n++) if (occupied.rollOccupants(s, n)) early++;
    let met = null;
    for (let n = BAL.occupied.firstFloor; n <= BAL.occupied.sureBy && !met; n++) met = occupied.rollOccupants(s, n);
    if (met) first++; else late++;
    if (met && (met.count < 2 || met.count > 3 || getEnemy(met.enemy).power > 8)) hard++;
    s.flags.metOccupants = true;
    for (let n = 7; n <= 60; n++) { floors++; if (occupied.rollOccupants(s, n)) held++; }
  }
  check(early === 0, 'nobody lives above floor 5');
  check(first === 60 && late === 0, 'somebody is met by floor 6 in every silo', `${first} of 60`);
  check(hard === 0, 'the first ones are two or three, and weak');
  check(held / floors > 0.2 && held / floors < 0.32, 'about one level in four after that', (held / floors).toFixed(2));
}

// ------------------------------------------------------------- a level is held ---
{
  const g = silo(11);
  open(g, 4);
  open(g, 5, { enemy: 'squatters', count: 3, level: 1, since: 0, tries: 0 });
  const room = Object.values(g.s.silo.rooms).find((r) => r.floor === 5);
  check(!canRepair(g.s, room.id).ok, 'nothing on a held level can be restored');
  check(!allPlacements(g.s, room.type).some((p) => p.floor === 5), 'nothing can be put on a held level');
  const feeding = crimeOdds(g.s).chance;
  const who = g.s.silo.floors[4].occupied;
  g.s.silo.floors[4].occupied = null;
  check(feeding > crimeOdds(g.s).chance, 'a held level feeds crime');
  g.s.silo.floors[4].occupied = who;
  check(directives(g.s).some((d) => d.id === 'clear_level' && d.floor === 5), 'clearing it is a standing order');
  const crew = occupied.parties(g.s, 5)[0];
  check(crew?.key === 'scratch' && crew.ids.length === 4, 'with no squad, the best four adults can go');
  check(crew.ids.every((id) => g.s.citizens[id].age >= 16), 'nobody on the scratch crew is a child');

  const before = { ...g.s.resources };
  g.store.dispatchAll(occupied.sendParty(g.s, 5));
  check(occupied.nextFight(g.s)?.place === 'silo', 'the fight is inside the silo');
  g.game.runDays(1);
  const o = occupied.occupantsOf(g.s, 5);
  check(o === null, 'a scratch crew clears two or three squatters');
  check(g.s.stats.levelsCleared === 1 && g.s.resources.parts > before.parts, 'the salvage comes up the stairs');
  check(canRepair(g.s, room.id).reason !== occupied.heldReason(g.s, 5) && occupied.heldReason(g.s, 5) === null, 'the level can be restored once it is clear');
}
{
  const g = silo(12);
  open(g, 4);
  open(g, 5, { enemy: 'dust_runners', count: 25, level: 1, since: 0, tries: 0 });
  g.store.dispatchAll(occupied.sendParty(g.s, 5));
  g.game.runDays(1);
  const o = occupied.occupantsOf(g.s, 5);
  check(o && o.tries === 1 && !o.sent, 'a lost fight leaves the level held and the party sent for nothing');
  check(Object.values(g.s.citizens).filter((c) => c.status === 'dead').every((c) => c.causeOfDeath), 'anybody lost has a cause on their record');
}
{
  // Left alone, they help themselves.
  const g = silo(13);
  open(g, 4);
  open(g, 5, { enemy: 'husks', count: 4, level: 1, since: 0, tries: 0 });
  let stolen = 0;
  for (let d = 1; d <= 9; d++) { g.s.clock.day = d; stolen += occupied.simulateDay(g.s).filter((a) => a.type === 'RESOURCE_DELTA').length; }
  check(stolen === 3, 'they raid the stores every few days', `${stolen}`);
}

// ----------------------------------------------------------- talking to them ---
{
  const g = silo(21);
  open(g, 4);
  open(g, 5, { enemy: 'squatters', count: 3, level: 1, since: 0, tries: 0 });
  g.store.dispatchAll(occupied.announce(g.s, 5));
  const d = decisions.open(g.s)[0];
  check(d?.kind === 'squatters' && decisions.describe(g.s, d).options.length === 4, 'squatters are a question with four answers');
  const people = g.s.citizenIds.length;
  const offered = decisions.describe(g.s, d).people.map((c) => c.firstName + c.lastName).join();
  g.store.dispatchAll(decisions.answer(g.s, d.id, 'join'));
  const came = g.s.citizenIds.slice(people).map((id) => g.s.citizens[id]);
  check(came.length === 3 && came.map((c) => c.firstName + c.lastName).join() === offered, 'the people on the card are the people who join');
  check(occupied.occupantsOf(g.s, 5) === null, 'and the level comes with them');

  let went = 0, stayed = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const h = silo(seed);
    open(h, 5, { enemy: 'squatters', count: 4, level: 1, since: 0, tries: 0 });
    h.store.dispatchAll(occupied.evict(h.s, 5));
    const o = occupied.occupantsOf(h.s, 5);
    if (!o) went++; else if (o.count === 5 && o.refused) stayed++;
  }
  check(went > 10 && stayed > 3 && went + stayed === 40, 'told to go, most go and some dig in', `${went} went, ${stayed} stayed`);
}

// ------------------------------------------------- every question holds together ---
// A stand-in for the dice, to see whether an answer looks at them at all.
const loaded = (yes) => {
  let used = 0;
  return { chance: () => { used++; return yes; }, int: (a) => a, float: (a) => a, pick: (xs) => xs[0], weighted: (xs) => xs[0], get used() { return used; } };
};
const texts = (q) => [q.eyebrow, q.title, q.text, ...q.options.flatMap((o) => [o.label, o.detail || ''])].join(' ');

/** Checks shared by crises and incidents. Returns the complaints. */
function inspect(s, kind, data, answerOf) {
  const bad = [];
  const q = decisions.describe(s, { id: 0, kind, day: s.clock.day, until: s.clock.day + 2, data });
  if (q.options.length < 2 || q.options.length > 4) bad.push(`${kind}: ${q.options.length} options`);
  if (q.title.length >= 30) bad.push(`${kind}: long title`);
  if (/[—–]|undefined|NaN|null|\[object/.test(texts(q))) bad.push(`${kind}: bad words: ${texts(q).match(/.{0,20}([—–]|undefined|NaN|null|\[object).{0,20}/)[0]}`);
  const lapse = DECISIONS[kind].lapse;
  const out = q.options.find((o) => o.id === lapse);
  if (!out || Object.keys(out.cost || {}).length || out.blocked) bad.push(`${kind}: nobody can afford to ignore it`);
  const seen = new Set();
  for (const o of q.options) {
    const [yes, no] = [loaded(true), loaded(false)];
    const a = answerOf(o.id, yes);
    const b = answerOf(o.id, no);
    if (!a.some((x) => x.entry?.text || x.crime?.text)) bad.push(`${kind}/${o.id}: says nothing`);
    if (/[—–]|undefined|NaN/.test(words(a) + words(b))) bad.push(`${kind}/${o.id}: bad words in the outcome`);
    if ([...a, ...b].some((x) => x.type === 'CITIZEN_DIE')) bad.push(`${kind}/${o.id}: kills somebody`);
    if (yes.used && words(a) !== words(b) && !/risky|\bmay\b|might/i.test(o.detail || '')) bad.push(`${kind}/${o.id}: a gamble that does not say so`);
    seen.add(words([o.cost || {}, a.filter((x) => x.type !== 'LOG')]));
  }
  if (seen.size !== q.options.length) bad.push(`${kind}: two answers do the same thing`);
  return bad;
}

{
  const { s } = silo(31);
  s.clock.day = 60;
  const bad = CRISIS_LIST.flatMap((c) => {
    const data = c.data ? c.data(s) : {};
    return inspect(s, `crisis_${c.id}`, data, (id, roll) => c.answer(s, data, id, roll));
  });
  check(bad.length === 0, `all ${CRISIS_LIST.length} crises have a price, a way out and a consequence`, bad.join('; '));
}

/** A silo with a bit of everything in it, so every incident has something to be about. */
function lived(seed) {
  const g = silo(seed);
  for (let n = 4; n <= 9; n++) open(g, n);
  for (const r of Object.values(g.s.silo.rooms)) if (r.floor <= 6) Object.assign(r, { condition: 60, derelict: false });
  g.store.dispatchAll(autoAssign(g.s));
  g.s.clock.day = 40;
  Object.values(g.s.world.silos).slice(0, 8).forEach((x) => { x.known = true; });
  g.s.citizenIds.slice(0, 6).forEach((id) => { g.s.citizens[id].health = 50; });
  g.s.citizenIds.slice(6, 11).forEach((id) => { g.s.citizens[id].origin = 'arrival'; });
  g.s.order.value = 45;
  return g;
}
{
  const met = new Map();
  for (let seed = 1; seed <= 12 && met.size < INCIDENT_LIST.length; seed++) {
    const { s } = lived(seed);
    for (const x of INCIDENT_LIST) {
      const data = !met.has(x.id) && x.setup(s, streamFor(seed, 'test', x.id));
      if (data) met.set(x.id, { s, data });
    }
  }
  const never = INCIDENT_LIST.filter((x) => !met.has(x.id)).map((x) => x.id);
  check(INCIDENT_LIST.length >= 14 && !never.length, `${INCIDENT_LIST.length} incidents, and every one of them can happen`, never.join());
  const bad = [...met].flatMap(([id, { s, data }]) =>
    inspect(s, `incident_${id}`, data, (o, roll) => INCIDENTS[id].answer(s, data, o, roll)));
  check(bad.length === 0, 'every incident has a price, a way out and a consequence', bad.join('; '));

  // Every answer, taken for real.
  const broke = [];
  for (const [id, { data }] of met) {
    for (const o of ['x', ...decisions.describe(met.get(id).s, { kind: `incident_${id}`, day: 40, until: 42, data }).options.map((p) => p.id)].slice(1)) {
      const g = lived([...met.keys()].indexOf(id) % 12 + 1);
      const d = INCIDENTS[id].setup(g.s, streamFor(1, 'again', id)) || null;
      if (!d) continue;
      g.store.dispatchAll(decisions.raise(g.s, `incident_${id}`, d));
      const asked = decisions.open(g.s).at(-1);
      const buried = dead(g.s);
      g.store.dispatchAll(decisions.answer(g.s, asked.id, o));
      if (dead(g.s) !== buried || g.s.citizenIds.some((c) => g.s.citizens[c].health < BAL.incidents.healthFloor)) broke.push(`${id}/${o} killed somebody`);
      if (Object.values(g.s.resources).some((v) => !(v >= 0))) broke.push(`${id}/${o} left a store below nothing`);
      if (g.store.unknownActionTypes.size) broke.push(`${id}/${o}: ${[...g.store.unknownActionTypes]}`);
    }
  }
  check(broke.length === 0, 'no answer to an incident kills anybody or breaks a store', broke.join('; '));
}

// ----------------------------------------------------------------- forty days ---
for (const seed of [7, 311, 4660]) {
  const g = silo(seed);
  const asked = [];
  const real = g.store.dispatch.bind(g.store);
  g.store.dispatch = (a) => {
    if (a.type === 'DECISION_ADD') asked.push([g.s.clock.day, a.decision.kind]);
    return real(a);
  };
  for (let d = 0; d < 40 && !g.s.meta.gameOver; d++) { g.game.runDays(1); g.store.dispatchAll(autoAssign(g.s)); }
  const mine = asked.filter(([, k]) => k.startsWith('incident_'));
  const last = {};
  const soon = mine.filter(([d, k]) => { const again = last[k] !== undefined && d - last[k] < 10; last[k] = d; return again; });
  check(!g.s.meta.gameOver, `seed ${seed}: the silo is standing after 40 days`, g.s.meta.gameOver || '');
  check(mine.length >= 24 && mine.length <= 40, `seed ${seed}: about one incident a day`, `${mine.length}`);
  check(soon.length === 0, `seed ${seed}: none twice in ten days`, soon.join(' '));
  check(asked.filter(([, k]) => k.startsWith('crisis_')).length === 4, `seed ${seed}: four crises in the first 40 days`, asked.filter(([, k]) => k.startsWith('crisis_')).join(' '));
  check(decisions.open(g.s).every((d) => d.until > g.s.clock.day), `seed ${seed}: nothing waits past its day`);
}

// ------------------------------------------------------------- crises get a turn ---
{
  // A silo that never does anything still meets every one of them by day 600.
  const { s } = silo(41);
  s.clock.day = 600;
  const due = new Set(events.dueCrises(s).map((c) => c.id));
  const missing = CRISIS_LIST.filter((c) => !due.has(c.id)).map((c) => c.id);
  check(missing.length === 0, 'no crisis can be missed for ever', missing.join());
  s.clock.day = 15;
  check(!events.dueCrises(s).some((c) => c.id === 'raider_probe'), 'the torch at the door waits a while for a squad');
}

{
  // And played: one long campaign, fed and aired by hand so that it lasts.
  const g = silo(42);
  const { food, water, fuel, filters } = { food: 3000, water: 3000, fuel: 2000, filters: 500 };
  while (g.s.clock.day < 565 && !g.s.meta.gameOver) {
    g.store.dispatch({ type: 'RESOURCE_SET', values: { food, water, fuel, filters } });
    g.s.air.quality = 100;
    g.s.order.value = 55;
    g.game.runDays(1);
  }
  const met = Object.entries(g.s.flags.crises);
  check(met.length === CRISIS_LIST.length, `all ${CRISIS_LIST.length} crises happen in one long campaign`, `day ${g.s.clock.day}, missing ${CRISIS_LIST.filter((c) => !g.s.flags.crises[c.id]).map((c) => c.id)}`);
  check(new Set(met.map(([, day]) => day)).size === met.length, 'never two on one day');
}

// ----------------------------------------------------------- things that come back ---
{
  const g = silo(51);
  g.s.clock.day = 10;
  g.store.dispatch({ type: 'LATER_ADD', item: { day: 12, what: 'raid', data: { siloId: 5, strength: 0.3, text: 'They are back.' } } });
  const deliver = () => events.simulateDay(g.s).filter((a) => a.type === 'PENDING_RAID' || a.type === 'LATER_SET');
  check(deliver().length === 0, 'nothing comes back before its day');
  g.s.clock.day = 12;
  g.s.world.pendingRaid = { siloId: 9, strength: 0.2, day: 12 };
  check(!deliver().some((a) => a.type === 'PENDING_RAID'), 'a second raid waits for the first');
  g.s.world.pendingRaid = null;
  const due = deliver();
  check(due.some((a) => a.type === 'PENDING_RAID') && due.some((a) => a.type === 'LATER_SET' && a.later.length === 0), 'then it comes, once');
}

// ----------------------------------------------------------------- on the road ---
const withChoices = ENCOUNTERS.filter((e) => e.choices);
check(withChoices.length === 7 && withChoices.every((e) => e.title && e.title.length < 30 && e.choices.length === 3 && e.choices.every((c) => c.detail)), 'all seven choices on the road have words');

/** A run whose first day is something with a choice in it. */
function onTheRoad(match) {
  for (let seed = 1; seed < 400; seed++) {
    const g = silo(seed);
    g.game.battleHandler = async () => null; // somebody is watching
    const roster = g.s.citizenIds.filter((id) => g.s.citizens[id].age >= 18).slice(0, 5);
    const exp = { id: 1, squadId: 1, band: 'near', target: null, purpose: 'salvage', launchDay: 0, returnDay: 1, roster, leaderId: roster[0], resolved: false };
    const { asks } = expedition.resolveExpedition(g.s, exp);
    if (asks?.length && match(asks[0].enc)) {
      g.s.expeditions.active.push(exp);
      roster.forEach((id) => { g.s.citizens[id].status = 'expedition'; });
      return { ...g, exp, ask: asks[0] };
    }
  }
  return null;
}
{
  const r = onTheRoad((enc) => enc === 'collapsed_hospital');
  const haul = () => {
    const x = expedition.resolveExpedition(r.s, r.exp);
    return Object.values(x.loot).reduce((n, v) => n + v, 0);
  };
  const auto = haul();
  r.exp.choices = { [r.ask.day]: 'leave' };
  check(auto > 0 && haul() === 0, 'told to leave the hospital, they leave it', `${auto} then ${haul()}`);
  r.exp.choices = { [r.ask.day]: 'squad' };
  check(haul() === auto, 'left to them, they do what they would have done');
  delete r.exp.choices;

  check(expedition.questionsDue(r.s).length === 0, 'nothing is asked before they get there');
  r.s.clock.day = 1;
  check(expedition.dueExpeditions(r.s).length === 1, 'without a question the run is due home today');
  r.store.dispatchAll(events.simulateDay(r.s).filter((a) => a.type === 'DECISION_ADD' && a.decision.kind === 'road'));
  const d = decisions.open(r.s).find((x) => x.kind === 'road');
  check(d && decisions.describe(r.s, d).options.length === 4, 'the squad asks on the day it finds something');
  check(expedition.dueExpeditions(r.s).length === 0, 'and waits for the answer');
  check(expedition.questionsDue(r.s).length === 0, 'it asks once');
  r.store.dispatchAll(decisions.answer(r.s, d.id, 'surface'));
  check(r.exp.choices?.[r.ask.day] === 'surface' && expedition.dueExpeditions(r.s).length === 1, 'answered, it gets on with it');
  check(expedition.questionsDue(r.s).length === 0, 'and does not ask again');
}
{
  const r = onTheRoad((enc) => enc === 'starving_family');
  const people = r.s.citizenIds.length;
  r.exp.choices = { [r.ask.day]: 'recruit' };
  r.store.dispatchAll(expedition.resolveExpedition(r.s, r.exp).actions);
  check(r.s.citizenIds.length === people + 4, 'bring all four back, and four come back', `${r.s.citizenIds.length - people}`);
}
{
  // An unanswered question lapses and the run comes home by itself.
  const r = onTheRoad(() => true);
  r.game.battleHandler = null;
  r.s.clock.day = 1;
  r.store.dispatchAll(events.simulateDay(r.s).filter((a) => a.type === 'DECISION_ADD' && a.decision.kind === 'road'));
  r.s.clock.day = 2;
  r.store.dispatchAll(decisions.simulateDay(r.s));
  check(r.exp.choices?.[r.ask.day] === 'squad' && expedition.dueExpeditions(r.s).length === 1, 'no answer, and they decide for themselves');
}
{
  // A squad that does not come back brings nothing back.
  let wiped = 0, carried = 0;
  for (let seed = 1; seed <= 250; seed++) {
    const { s } = silo(1000 + seed);
    const roster = s.citizenIds.filter((id) => s.citizens[id].age >= 18).slice(0, 1);
    const x = expedition.resolveExpedition(s, { id: 1, squadId: 1, band: 'deep', target: null, purpose: 'salvage', launchDay: 0, returnDay: 5, roster, leaderId: roster[0], resolved: false });
    if (x.survivors.length) continue;
    wiped++;
    const home = x.actions.find((a) => a.type === 'EXPEDITION_RESOLVE');
    if (Object.keys(home.loot).length || Object.keys(home.artifacts).length || home.recruits.length) carried++;
  }
  check(wiped > 20 && carried === 0, 'a squad that is lost carries nothing home', `${wiped} lost, ${carried} with loot`);
}

// ------------------------------------------------------------------- saves ---
{
  const g = silo(61);
  open(g, 5, { enemy: 'husks', count: 5, level: 1, since: 0, tries: 0 });
  g.store.dispatch({ type: 'INCIDENT_SEEN', id: 'fire' });
  const back = JSON.parse(JSON.stringify(g.s));
  check(back.silo.floors[4].occupied.count === 5 && back.incidents.last.fire === 0, 'held levels and seen incidents survive a save');
  check(!!getRoom('hydroponics') && !!CRISES.first_blight, 'the names used here still exist');
}

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
