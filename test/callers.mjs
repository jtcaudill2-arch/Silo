#!/usr/bin/env node
/**
 * callers.mjs — the people at the mayor's door.
 *
 * Three silos, one on each difficulty, played to days 5, 40 and 150. On each
 * of the nine, every caller asks, every answer is taken, and whatever comes
 * back is asked and answered too. Then the odds, and who is dropped when.
 *
 * Run: node test/callers.mjs
 */

import { Store } from '../src/core/store.js';
import { registerCoreReducers } from '../src/core/reducers.js';
import { createNewGame } from '../src/core/newgame.js';
import { Game } from '../src/core/game.js';
import { streamFor } from '../src/core/rng.js';
import { BAL } from '../src/config/balance.js';
import { INCIDENTS } from '../src/data/incidents.js';
import { CALLERS, CALLER_LIST } from '../src/data/callers.js';
import { DECISIONS } from '../src/data/decisions.js';
import { autoAssign } from '../src/sim/jobs.js';
import { topDirective } from '../src/sim/directives.js';
import { fullName } from '../src/sim/population.js';
import * as decisions from '../src/sim/decisions.js';
import * as events from '../src/sim/events.js';
import { followOrder, answerAll } from './autopilot.mjs';

let failed = 0;
const check = (cond, what, detail = '') => {
  if (!cond) failed++;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}${cond || !detail ? '' : ` (${detail})`}`);
};
/** One line for a list of complaints, the first few of them written out. */
const none = (bad, what) => check(!bad.length, what, `${bad.length}: ${[...new Set(bad)].slice(0, 6).join('; ')}`);

registerCoreReducers();

const words = (x) => JSON.stringify(x);
const clone = (s) => JSON.parse(words(s));
const at = (s) => { const store = new Store(clone(s)); store.silent = true; return { store, s: store.state }; };

// ------------------------------------------------------------- nine real silos ---
const DAYS = [5, 40, 150];
const silos = [];
for (const [i, difficulty] of Object.keys(BAL.difficulty).entries()) {
  const store = new Store(createNewGame({ seed: 71 + i, difficulty }));
  store.silent = true;
  const game = new Game(store);
  const s = store.state;
  store.dispatchAll(autoAssign(s));
  while (s.clock.day < 150 && !s.meta.gameOver) {
    store.dispatchAll(answerAll(s));
    for (let press = 0; press < 2; press++) store.dispatchAll(followOrder(s, topDirective(s)) || []);
    game.runCycles(1);
    if (s.meta.ending && s.meta.gameOver) store.dispatch({ type: 'KEEP_PLAYING' }); // it can be over by now, for somebody quick
    if (DAYS.includes(s.clock.day) && !silos.some((x) => x.difficulty === difficulty && x.day === s.clock.day)) silos.push({ difficulty, day: s.clock.day, state: clone(s) });
  }
}
check(silos.length === 9, 'three silos on three difficulties get to day 150', silos.map((x) => `${x.difficulty} ${x.day}`).join());

// ------------------------------------------------------------------ setting one up ---
const people = (s) => s.citizenIds.map((id) => s.citizens[id]).filter((c) => c.status !== 'dead');
const grown = (s) => people(s).filter((c) => c.age >= 18 && c.age < 60);
const rooms = (s, type) => Object.values(s.silo.rooms).filter((r) => r.type === type);
const light = (s, r) => {
  Object.assign(r, { condition: 80, found: false, derelict: false, disabled: false, breached: false, buildingUntilCycle: null });
  Object.assign(s.silo.floors[r.floor - 1], { excavated: true, occupied: null });
  r.staff = [grown(s).find((c) => c.squadId == null && c.status !== 'expedition').id];
};
/** A room of this type, made out of another one if there is none. */
const room = (s, type) => { const r = rooms(s, type)[0] || rooms(s, 'residences')[0]; r.type = type; light(s, r); return r; };
const shut = (s, n) => { s.silo.excavating = null; s.silo.floors.forEach((f) => { f.excavated = f.n < n; }); };
const squad = (s) => {
  const ids = grown(s).slice(-4).map((c) => c.id);
  s.military.squads = { 1: { id: '1', name: 'Bell', members: ids, leaderId: ids[0], assignment: 'garrison', deployed: false } };
  s.military.squadIds = ['1'];
  for (const c of people(s)) c.squadId = ids.includes(c.id) ? '1' : null;
};
const known = (s, id) => Object.assign(s.world.silos[id], { known: true, status: 'stable', contact: 'radio', treaties: [] });
const beside = (s, a, b) => {
  const f = s.silo.floors.find((x) => x.excavated && new Set(x.slots.filter((y) => y != null)).size >= 2);
  const [l, r] = [...new Set(f.slots.filter((y) => y != null))].map((id) => s.silo.rooms[id]);
  Object.assign(l, { type: a, slot: 0, width: 2 });
  Object.assign(r, { type: b, slot: 2, width: 2 });
  f.slots = f.slots.map((_, i) => (i < 2 ? l.id : i < 4 ? r.id : null));
  [l, r].forEach((x) => light(s, x));
};

/** What to change in a silo that has no reason for this one today. */
const STAGE = {
  knocking: (s) => shut(s, 9),
  hatch: (s) => rooms(s, 'airlock').forEach((r) => { r.condition = 0; r.found = true; }),
  two_rooms: (s) => room(s, 'hydroponics'),
  nine_tins: (s) => { people(s)[0].age = 9; },
  last_lesson: (s) => { grown(s)[0].age = 66; grown(s)[1].age = 22; },
  stuck_gauge: (s) => room(s, 'water_reclaimer'),
  wants_out: (s) => room(s, 'airlock'),
  wedding: (s) => {
    const [a, b] = grown(s).filter((c) => c.squadId == null && c.status !== 'expedition');
    Object.assign(a, { partnerId: b.id, parents: [], history: [] });
    Object.assign(b, { partnerId: a.id, parents: [], history: [] });
  },
  toll_table: (s) => { room(s, 'airlock'); s.world.pendingRaid = null; s.rivals.attack = null; },
  vent_child: (s) => { shut(s, 9); people(s)[0].age = 9; },
  voice: (s) => { s.world.radioTier = 0; Object.assign(s.world.silos[7], { known: false, status: 'stable', contact: 'none' }); s.world.silos[7].disposition.aggression = 0.1; },
  the_dead: (s) => { s.stats.deaths = 5; room(s, 'hydroponics'); },
  loud_wall: (s) => beside(s, 'residences', 'generator_hall'),
  hole_in_the_wall: (s) => beside(s, 'water_reclaimer', 'hydroponics'),
  first_post: (s) => { const [k, p] = grown(s); Object.assign(k, { age: 16, parents: [p.id], squadId: null }); p.age = 41; },
  the_name: (s) => { const [k, p, x] = people(s).filter((c) => c.status !== 'expedition'); Object.assign(k, { age: 0.4, parents: [p.id] }); p.age = 30; Object.assign(x, { status: 'dead', causeOfDeath: 'old age', deathDay: 3 }); },
  on_the_stair: (s) => { squad(s); s.goals.lastFight = { day: s.clock.day - 1, n: 1 }; },
  the_tag: (s) => { squad(s); known(s, 5).lastClash = s.clock.day - 1; },
  two_suppers: (s) => { shut(s, 9); rooms(s, 'residences').slice(0, 1).concat(Object.values(s.silo.rooms).filter((r) => r.floor < 9).slice(-3)).forEach((r) => { r.condition = 0; r.found = true; }); },
  the_ledger: (s) => { known(s, 5); s.world.radioTier = 1; },
  radio_draughts: (s) => { known(s, 2); room(s, 'radio_room'); },
  carried_in: (s) => { known(s, 5).treaties = [{ kind: 'war', with: 3 }]; known(s, 3).treaties = [{ kind: 'war', with: 5 }]; },
};

/** Ask this caller on this silo as it is, or staged if it has no reason to come today. */
function callOn(state, x, salt = 0) {
  let g = at(state);
  const deal = () => { for (let i = 0; i < 6; i++) { const d = x.setup(g.s, streamFor(1, 'test', x.id, salt, i)); if (d) return d; } return null; };
  let data = deal();
  if (!data) {
    g = at(state);
    if (g.s.clock.day < 15) g.s.clock.day = 15; // some of them wait a week or two
    STAGE[x.id]?.(g.s);
    data = deal();
  }
  return data && { ...g, data };
}

// ------------------------------------------------------------------ every answer ---
const texts = (q) => [q.eyebrow, q.title, q.text, ...q.options.flatMap((o) => [o.label, o.detail || ''])];
const BAD = /[—–]|undefined|NaN|null|\[object|Somebody Somebody|(^|\s)'s |  /;
const stated = (detail) => [...(detail || '').matchAll(/(\d+) in 10/g)].map((m) => Number(m[1]) / 10);
/** Dice that always fall one way, and remember what they were asked. */
const loaded = (yes) => {
  const asked = [];
  return { asked, chance: (p) => { asked.push(p); return yes; }, pick: (xs) => xs[0], sample: (xs, n) => xs.slice(0, n) };
};
const gambles = new Map(); // `id/option` => { s, x, data, option }
const bad = { asked: [], say: [], odds: [], death: [], lapse: [], store: [], back: [], hint: [] };
let answers = 0, returned = 0;

/** Read one question, take each of its answers on a copy, and follow what comes back. */
function examine(g, x, data, where, seen = []) {
  const kind = `incident_${x.id}`;
  const { s } = g;
  const decision = { id: 0, kind, day: s.clock.day, until: s.clock.day + 2, data };
  const q = decisions.describe(s, decision);
  const tag = `${where} ${x.id}`;
  if (q.options.length < 2 || q.options.length > 4) bad.say.push(`${tag}: ${q.options.length} options`);
  if (q.title.length >= 32 || q.options.some((o) => o.label.length > 44)) bad.say.push(`${tag}: too long for the card`);
  if (!q.people.every((c) => c.firstName && c.lastName)) bad.say.push(`${tag}: a face with no name`);
  if (!(x.cast || []).every((k) => q.people.includes(s.citizens[data[k]]))) bad.say.push(`${tag}: somebody's face is missing`);
  for (const t of texts(q)) if (!t || BAD.test(t)) bad.say.push(`${tag}: "${t}"`);

  const lapse = typeof x.lapse === 'function' ? x.lapse(s, data) : x.lapse;
  const out = q.options.find((o) => o.id === lapse);
  if (!out || out.cost || out.blocked) bad.lapse.push(`${tag}: cannot be ignored for nothing`);

  const done = new Set();
  for (const o of q.options) {
    const name = `${x.id}/${o.id}`;
    const dice = [loaded(true), loaded(false)];
    const before = words(s);
    const results = dice.map((roll) => x.answer(s, data, o.id, roll));
    if (words(s) !== before) bad.store.push(`${name} writes to the state`);
    // What it takes is on the card before it is picked.
    for (const a of results.flat()) {
      if (a.type === 'ORDER_DELTA' && a.amount < 0 && !/order falls|both fall|order rises.*it falls/i.test(o.detail)) bad.hint.push(`${name}: order ${a.amount}`);
      if (a.type === 'MORALE_ALL' && a.amount < 0 && !/mood|kill|dies?\b/i.test(o.detail)) bad.hint.push(`${name}: mood ${a.amount}`);
      if (a.type === 'SILO_REPUTATION' && !o.detail.includes(s.world.silos[a.siloId].name)) bad.hint.push(`${name}: ${s.world.silos[a.siloId].name} ${a.amount}`);
      if (a.type === 'CITIZENS_PATCH') {
        const hurt = a.patches.filter((c) => c.health < s.citizens[c.id].health);
        if (hurt.length && !/hurt|hungry|cut|flat on|worn out|kill|wall comes down|goes off|beside it|forgets/i.test(o.detail)) bad.hint.push(`${name}: hurts ${hurt.length}`);
        if (a.patches.some((c) => c.radiation > s.citizens[c.id].radiation) && !/dose/.test(q.text + o.detail)) bad.hint.push(`${name}: a dose`);
      }
      if (a.type === 'RESOURCE_DELTA') for (const [k, v] of Object.entries(a.deltas)) if (!o.detail.includes(String(Math.abs(v)))) bad.hint.push(`${name}: ${v} ${k}`);
    }
    done.add(words([o.cost || {}, results[0].filter((a) => a.type !== 'LOG')]));
    for (const actions of results) {
      const said = actions.map((a) => a.entry?.text || a.crime?.text).filter(Boolean);
      if (!said.length || said.some((t) => BAD.test(t))) bad.say.push(`${name}: "${said}"`);
      const deaths = actions.filter((a) => a.type === 'CITIZEN_DIE');
      if (deaths.length && (o.id === lapse || !/kill|dies?\b/.test(o.detail))) bad.death.push(`${name} kills without saying so`);
      if (deaths.some((a) => !a.cause || !a.text.includes(fullName(s.citizens[a.id])))) bad.death.push(`${name}: a death with no name or cause`);
    }
    if (dice.some((r) => r.asked.length)) {
      const odds = stated(o.detail);
      for (const p of dice.flatMap((r) => r.asked)) {
        if (!odds.includes(p)) bad.odds.push(`${name} says ${odds} and rolls ${p}`);
      }
      // A bet already placed is told on the next card, not on this one.
      if (words(results[0]) !== words(results[1]) && !/^Risky/.test(o.detail) && name !== 'radio_draughts/pride') bad.odds.push(`${name} does not say it is risky`);
      gambles.set(name, { s, x, data, option: o.id });
    } else if (/Risky| in 10/.test(o.detail)) bad.odds.push(`${name} says it is risky and rolls nothing`);

    // For real: the stores hold what it costs and no more.
    const h = at(s);
    for (const [k, v] of Object.entries(o.cost || {})) h.s.resources[k] = Math.max(v, h.s.resources[k] || 0);
    h.s.decisions.open = [];
    h.s.incidents.later = [];
    h.store.dispatchAll(decisions.raise(h.s, kind, data));
    const asked = decisions.open(h.s)[0];
    if (!asked) { bad.asked.push(`${tag} does not stand up`); continue; }
    if (decisions.describe(h.s, asked).options.find((p) => p.id === o.id).blocked) continue;
    const alive = people(h.s);
    h.store.dispatchAll(decisions.answer(h.s, asked.id, o.id));
    answers++;
    if (decisions.open(h.s).length) bad.asked.push(`${name} did not close`);
    if (h.store.unknownActionTypes.size) bad.store.push(`${name}: ${[...h.store.unknownActionTypes]}`);
    for (const [k, v] of Object.entries(h.s.resources)) if (!(v >= 0)) bad.store.push(`${name}: ${v} ${k}`);
    if (![h.s.order.value, ...people(h.s).flatMap((c) => [c.health, c.morale, c.radiation, ...Object.values(c.skills)])].every((v) => v >= 0 && v <= 100)) bad.store.push(`${name}: a number out of range`);
    for (const c of alive) if (h.s.citizens[c.id].status === 'dead' && !h.s.citizens[c.id].causeOfDeath) bad.death.push(`${name}: no cause on the record`);
    // Everybody new was on the card.
    const came = h.s.citizenIds.filter((id) => !s.citizens[id]).map((id) => fullName(h.s.citizens[id]));
    if (q.people.some((c) => c.id === 0) && !came.every((n) => q.people.some((c) => fullName(c) === n))) bad.say.push(`${name}: somebody else came in`);

    for (const item of h.s.incidents.later.filter((l) => l.what === 'caller')) {
      if (seen.includes(item.data.id)) { bad.back.push(`${name} goes round for ever`); continue; }
      const y = CALLERS[item.data.id];
      if (!y?.follow) { bad.back.push(`${name}: ${item.data.id} is not a follow-up`); continue; }
      // The day comes round, with nothing else on it, and they are the ones who ask.
      h.s.flags.crises = Object.fromEntries(events.dueCrises({ ...h.s, clock: { ...h.s.clock, day: 9999 }, flags: { crises: {} } }).map((c) => [c.id, 1]));
      for (h.s.clock.day = item.day; h.s.clock.day < item.day + 25 && !decisions.open(h.s).some((d) => d.kind === `incident_${y.id}`); h.s.clock.day++) {
        h.store.dispatchAll(events.simulateDay(h.s).filter((a) => /DECISION|LATER|INCIDENT/.test(a.type)));
        if (!decisions.open(h.s).some((d) => d.kind === `incident_${y.id}`)) h.s.decisions.open = [];
      }
      const again = decisions.open(h.s).find((d) => d.kind === `incident_${y.id}`);
      if (!again) { bad.back.push(`${name}: ${y.id} never came`); continue; }
      if (h.s.incidents.later.includes(item)) bad.back.push(`${y.id} is still waiting after it was asked`);
      const shared = (y.cast || []).filter((k) => (x.cast || []).includes(k));
      if (!shared.every((k) => again.data[k] === data[k])) bad.back.push(`${y.id} came back as somebody else`);
      returned++;
      examine(at(h.s), y, again.data, where, [...seen, x.id]);
    }
  }
  if (done.size !== q.options.length) bad.say.push(`${tag}: two answers do the same thing`);
}

const reached = new Set();
for (const { difficulty, day, state } of silos) {
  for (const x of CALLER_LIST.filter((c) => !c.follow)) {
    const where = `${difficulty} day ${day}`;
    const g = callOn(state, x);
    if (!g) { bad.asked.push(`${where}: ${x.id} cannot come`); continue; }
    reached.add(x.id);
    examine(g, x, g.data, where);
  }
}
const first = CALLER_LIST.filter((c) => !c.follow);
check(first.length === 28 && CALLER_LIST.length === 39 && reached.size === first.length, `${first.length} callers, and ${CALLER_LIST.length - first.length} more questions when they come back`);
check(!CALLER_LIST.some((c) => INCIDENTS[c.id]), 'none of them has the name of an incident');
none(bad.asked, 'every one of them can come to the door, on every silo');
none(bad.say, 'every card and every outcome reads as it should, with a name and a face');
none(bad.hint, 'every card says what each answer takes before it is picked');
none(bad.lapse, 'every one of them can be left alone for nothing');
none(bad.store, `${answers} answers taken: no store below nothing, no number out of range`);
none(bad.death, 'nobody dies of an answer that did not say so, or without a name and a cause');
none(bad.odds, `${gambles.size} gambles say what they roll`);
none(bad.back, `${returned} follow-ups came back, about the same people`);

// --------------------------------------------------------------------- the odds ---
{
  const off = [];
  const N = 1500;
  for (const [name, { s, x, data, option }] of gambles) {
    const tally = new Map(); // which roll of the answer it was => [asked, came up]
    for (let day = 0; day < N; day++) {
      const roll = streamFor(s.meta.seed, 'outcome', x.id, option, day);
      const real = roll.chance.bind(roll);
      let nth = 0;
      roll.chance = (p) => {
        const hit = real(p);
        const t = tally.get(`${nth}:${p}`) || [0, 0, p];
        tally.set(`${nth++}:${p}`, [t[0] + 1, t[1] + hit, p]);
        return hit;
      };
      x.answer(s, data, option, roll);
    }
    for (const [n, hits, p] of tally.values()) if (Math.abs(hits / n - p) > (n > 1000 ? 0.045 : 0.09)) off.push(`${name} says ${p}, rolls ${(hits / n).toFixed(3)}`);
  }
  none(off, `and ${N} rolls of each come out as they say`);
}

// ----------------------------------------------------------- when they do not come ---
{
  const lost = [], kept = [], stale = [];
  const waited = new Set();
  const base = silos.find((x) => x.day === 40).state;
  const quiet = (g) => { g.s.flags.crises = Object.fromEntries(events.dueCrises({ ...g.s, clock: { ...g.s.clock, day: 9999 }, flags: { crises: {} } }).map((c) => [c.id, 1])); g.s.decisions.open = []; };
  const pass = (g, days) => { for (let i = 0; i < days; i++) { g.s.clock.day++; g.store.dispatchAll([...decisions.simulateDay(g.s), ...events.simulateDay(g.s)].filter((a) => /DECISION|LATER|INCIDENT/.test(a.type))); } };
  for (const x of first) {
    const g = callOn(base, x);
    for (const k of x.cast || []) {
      // The card is on the screen when they die.
      const h = at(g.s);
      quiet(h);
      h.store.dispatchAll(decisions.raise(h.s, `incident_${x.id}`, g.data));
      const id = h.s.decisions.open[0].id;
      h.store.dispatch({ type: 'CITIZEN_DIE', id: g.data[k], cause: 'illness', text: 'x' });
      if (decisions.get(h.s, id)) stale.push(`${x.id}: ${k} is dead and still asking`);
      h.store.dispatchAll(decisions.simulateDay(h.s));
      if (h.s.decisions.open.some((d) => d.id === id)) stale.push(`${x.id}: the card stays up`);
    }
    for (const o of x.options(g.s, g.data)) {
      const h = at(g.s);
      quiet(h);
      h.s.incidents = { last: {}, later: [] };
      for (const [k, v] of Object.entries(o.cost || {})) h.s.resources[k] = v;
      h.store.dispatchAll(decisions.raise(h.s, `incident_${x.id}`, g.data));
      h.store.dispatchAll(decisions.answer(h.s, h.s.decisions.open[0].id, o.id));
      const item = h.s.incidents.later.find((l) => l.what === 'caller');
      const y = CALLERS[item?.data.id];
      for (const k of y?.cast || []) {
        waited.add(y.id);
        const gone = at(h.s);
        gone.store.dispatch({ type: 'CITIZEN_DIE', id: item.data[k], cause: 'illness', text: 'x' });
        pass(gone, 12);
        if (gone.s.incidents.last[y.id] !== undefined || gone.s.incidents.later.some((l) => l.what === 'caller')) lost.push(`${y.id} without ${k}`);
        const away = at(h.s);
        const c = away.s.citizens[item.data[k]];
        c.status = 'expedition';
        pass(away, 12);
        const early = away.s.incidents.last[y.id] !== undefined;
        c.status = 'idle';
        pass(away, 12);
        if (early || away.s.incidents.last[y.id] === undefined) kept.push(`${y.id} without ${k}${early ? ', asked while away' : ', forgotten'}`);
      }
    }
  }
  none(stale, 'a question goes when one of its people dies');
  none(lost, `a follow-up about somebody who has died is dropped, and nothing is said (${waited.size} of them)`);
  none(kept, 'a follow-up about somebody outside waits until they are home');

  // Nobody knocks from behind an open level, and nobody runs the hatch past an airlock.
  const g = callOn(base, CALLERS.knocking);
  quiet(g);
  g.store.dispatchAll(decisions.raise(g.s, 'incident_knocking', g.data));
  g.s.silo.floors[g.data.floor - 1].excavated = true;
  check(!decisions.open(g.s).length, 'the knocking is over once the level is open');
  const h = callOn(silos.find((x) => x.day === 5).state, CALLERS.hatch);
  quiet(h);
  h.store.dispatchAll(decisions.raise(h.s, 'incident_hatch', h.data));
  room(h.s, 'airlock');
  check(!decisions.open(h.s).length && !CALLERS.hatch.setup(h.s, streamFor(1, 'x')), 'nobody runs the hatch once there is an airlock');
}

// ------------------------------------------------------------------ how often they come ---
{
  // The same deck draw each day whatever is in it, so one a day is still the most there is.
  let days = 0, deck = 0, callers = 0, twice = 0;
  const again = new Map();
  const soon = [];
  for (const seed of [7, 311, 4660]) {
    const store = new Store(createNewGame({ seed }));
    store.silent = true;
    const game = new Game(store);
    const real = store.dispatch.bind(store);
    const today = [];
    store.dispatch = (a) => { if (a.type === 'INCIDENT_SEEN') today.push(a.id); return real(a); };
    for (let d = 0; d < 60 && !store.state.meta.gameOver; d++) {
      today.length = 0;
      game.runDays(1);
      store.dispatchAll(autoAssign(store.state));
      days++;
      deck += today.length;
      callers += today.filter((id) => CALLERS[id]).length;
      if (today.length > 1) twice++;
      for (const id of today) {
        const key = `${seed}:${id}`;
        const gap = d - (again.get(key) ?? -999);
        if (gap < (CALLERS[id]?.once ? 999 : CALLERS[id]?.gap ?? BAL.incidents.repeatAfter)) soon.push(key);
        again.set(key, d);
      }
    }
  }
  check(twice === 0 && deck / days <= BAL.incidents.chancePerDay, 'never two in a day, and no more often than the setting', `${(deck / days).toFixed(2)} a day`);
  check(callers / deck > 0.25 && callers / deck < 0.75, 'they share the days with the incidents', `${callers} of ${deck}`);
  check(!soon.length, 'none comes round again too soon', soon.join(' '));
}
check(CALLER_LIST.every((c) => DECISIONS[`incident_${c.id}`]?.stands), 'every one of them can go stale');

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
