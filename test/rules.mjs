/**
 * rules.mjs: what must always be true of a silo, and silos played in several
 * ways to see that it is: sensibly, clumsily, and not at all.
 *
 *   node test/rules.mjs            everything
 *   node test/rules.mjs --report   and the days the lessons came on
 */
import { BAL, TIME } from '../src/config/balance.js';
import { STORED, getRoom } from '../src/data/rooms.js';
import { RESEARCH } from '../src/data/research.js';
import { LESSONS, getLesson } from '../src/data/lessons.js';
import { GOALS, getGoal, nextGoal } from '../src/data/goals.js';
import { SILOS } from '../src/data/silos.js';
import { TACTICS, ENEMIES } from '../src/data/enemies.js';
import { QUESTIONS, getQuestion } from '../src/data/questions.js';
import { Rng, streamFor } from '../src/core/rng.js';
import { createNewGame } from '../src/core/newgame.js';
import { preview, glance } from '../src/core/preview.js';
import { apply } from '../src/core/reducers.js';
import { SCHEMA_VERSION } from '../src/core/schema.js';
import { reckon, placesIn, isBusy, daysLeft } from '../src/sim/reckon.js';
import { isChild, everybody, freePeople, makeGroup } from '../src/sim/people.js';
import { shutDoor, fixesFor, missed, RANK } from '../src/sim/fixes.js';
import * as build from '../src/sim/build.js';
import * as fights from '../src/sim/fights.js';
import * as research from '../src/sim/research.js';
import * as rivals from '../src/sim/rivals.js';
import { send } from '../src/sim/outside.js';
import { clear, invite } from '../src/sim/thieves.js';
import { waiting, answer } from '../src/sim/questions.js';
import { advice, goalStep, lessonStep } from '../src/sim/advice.js';
import { newSilo, playMorning, playDay, obey } from './sensible.mjs';
import { ok, none, finish, isMain } from './harness.mjs';

/** What one person in a Generator makes, by asking for the sum without them. */
function missedPower(s, p) {
  const copy = structuredClone(s);
  apply(copy, [{ type: 'UNPLACE', who: p.id }]);
  return reckon(s).spare - reckon(copy).spare;
}

const BACK = { partner: 'partner', friend: 'friend', parent: 'child', child: 'parent' };
const SHOWN = new Set(['food', 'scrap', 'power', 'water', 'medicine', 'people', 'squads', 'research', 'world', 'mood']);

/** Every rule this silo breaks, in words. An empty list is a sound silo. */
export function checkState(s) {
  const bad = [], say = (t) => bad.push(t);
  const { floors, rooms } = s.silo, all = Object.values(rooms), people = Object.values(s.people);

  // ---- numbers, all of them, wherever they are
  const walk = (v, path) => {
    if (typeof v === 'number' && !Number.isFinite(v)) say(`${path} is ${v}`);
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
  };
  walk(s, 'state');
  if (s.meta.schemaVersion !== SCHEMA_VERSION) say(`schema ${s.meta.schemaVersion}`);

  // ---- the clock
  const c = s.clock;
  if (c.day < 1 || c.cycle !== (c.day - 1) * TIME.cyclesPerDay + c.shift) say(`the clock says day ${c.day}, part ${c.shift}, cycle ${c.cycle}`);
  if (Math.floor(c.tick / TIME.ticksPerCycle) !== c.cycle) say(`tick ${c.tick} is not in cycle ${c.cycle}`);
  if (![null, 'morning', 'fight'].includes(s.wait)) say(`waiting for ${s.wait}`);

  // ---- levels and rooms
  if (floors.length !== BAL.silo.totalFloors) say(`${floors.length} levels`);
  const depth = floors.filter((f) => f.open).length, seen = new Set();
  floors.forEach((f, i) => {
    const at = `level ${i + 1}`;
    if (f.n !== i + 1) say(`${at} thinks it is ${f.n}`);
    if (f.open !== i < depth) say(`${at} is ${f.open ? 'open under a sealed one' : 'sealed above an open one'}`);
    if (f.slots.length !== BAL.silo.slotsPerFloor) say(`${at} has ${f.slots.length} bays`);
    if (f.slots.some((id) => id == null) === f.open) say(`${at} is ${f.open ? 'open with a gap in it' : 'sealed with rooms in it'}`);
    if (!Number.isInteger(f.asleep) || f.asleep < 0) say(`${at} has ${f.asleep} asleep`);
    if (f.lodgers && (!ENEMIES[f.lodgers.id] || !(f.lodgers.count > 0) || !(f.lodgers.strength > 0) || !f.lodgers.story)) say(`${at} has strange lodgers`);
    f.slots.forEach((id, slot) => { if (id != null && !(rooms[id]?.floor === f.n && slot >= rooms[id].slot && slot < rooms[id].slot + rooms[id].width)) say(`${at} bay ${slot} says room ${id}, which is not there`); });
  });
  for (const [id, r] of Object.entries(rooms)) {
    const at = `${r.type} ${id} on level ${r.floor}`;
    if (r.id !== id || Number(id) >= s.silo.nextRoom) say(`${at} is numbered ${r.id}`);
    if (!getRoom(r.type)) { say(`${at} is no kind of room`); continue; }
    if (!(r.width >= 1 && r.slot >= 0 && r.slot + r.width <= BAL.silo.slotsPerFloor)) say(`${at} is ${r.width} wide at ${r.slot}`);
    for (let i = 0; i < r.width; i++) if (floors[r.floor - 1].slots[r.slot + i] !== id) say(`${at} does not hold bay ${r.slot + i}`);
    if (![1, 2, 3].includes(r.rank)) say(`${at} is rank ${r.rank}`);
    if (r.lit && floors[r.floor - 1].lodgers) say(`${at} is lit, and somebody lives there`);
    if (r.thief && r.lit) say(`${at} has a thief in the light`);
    if (!s.met[r.type]) say(`${at} has never been met`);
    if (r.was && !isBusy(s, r)) say(`${at} still remembers what it was`);
    if (r.staff.length > placesIn(r)) say(`${at} has ${r.staff.length} in ${placesIn(r)} places`);
    if (r.staff.length && (!r.lit || r.wrecked || isBusy(s, r))) say(`${at} has people in it and is ${!r.lit ? 'dark' : r.wrecked ? 'wrecked' : 'being changed'}`);
    for (const who of r.staff) {
      const p = s.people[who];
      if (seen.has(who)) say(`person ${who} is in two places`);
      seen.add(who);
      if (!p) say(`${at} has nobody by the number ${who}`);
      else if (p.room !== id) say(`${at} has ${p.firstName}, who is in ${p.room}`);
      else if (isChild(p) || p.hurt || (p.out && r.type !== 'barracks')) say(`${at} has ${p.firstName}, who is ${isChild(p) ? 'a child' : p.hurt ? 'hurt' : 'outside'}`);
    }
  }
  const doors = all.filter((r) => r.type === 'airlock');
  if (doors.length !== 1 || doors[0].floor !== 1 || !doors[0].lit) say(`${doors.length} airlocks, on ${doors.map((r) => r.floor)}`);
  const dig = s.silo.digging;
  if (dig && (dig.floor !== depth + 1 || !(dig.until > dig.since))) say(`cutting level ${dig.floor} with ${depth} open`);

  // ---- people
  const ids = new Set();
  for (const [id, p] of Object.entries(s.people)) {
    const at = `${p.firstName} ${id}`;
    if (String(p.id) !== id || ids.has(p.id) || p.id >= s.nextPerson) say(`${at} is numbered ${p.id}, and the next is ${s.nextPerson}`);
    ids.add(p.id);
    if (!p.firstName || !p.lastName || !(p.age >= 0 && p.age < 130)) say(`${at} ${p.lastName}, ${p.age}`);
    if (p.room != null && !rooms[p.room]?.staff.includes(p.id)) say(`${at} thinks they are in ${p.room}`);
    if (!Number.isInteger(p.hurt) || p.hurt < 0) say(`${at} is hurt for ${p.hurt}`);
    if (p.last != null && !rooms[p.last]) say(`${at} was in ${p.last}`);
    if (p.out != null && !s.trips.some((t) => t.id === p.out && t.who.includes(p.id))) say(`${at} is out on trip ${p.out}, which is not`);
    if (p.history.length > BAL.meta.historyLines || p.history.some((h) => !h.text || !(h.day >= 0))) say(`${at} has a strange page`);
    for (const [other, kind] of Object.entries(p.bonds)) if (!BACK[kind] || s.people[other]?.bonds[p.id] !== BACK[kind] || Number(other) === p.id) say(`${at} is ${kind} of ${other}, who says ${s.people[other]?.bonds[p.id]}`);
    if (Object.values(p.bonds).filter((k) => k === 'partner').length > 1) say(`${at} has two partners`);
  }
  for (const g of s.graves) {
    if (ids.has(g.id)) say(`${g.name} is in a grave twice, or walking about`);
    ids.add(g.id);
    if (!g.name || !g.cause || !(g.day >= 1 && g.day <= c.day)) say(`the grave of ${g.name}: ${g.cause}, day ${g.day}`);
  }

  // ---- what there is
  for (const k of STORED) if (!(s.stores[k] >= 0)) say(`${s.stores[k]} ${k}`);
  for (const id of s.research.done) if (!RESEARCH[id]) say(`research ${id}`);
  if (new Set(s.research.done).size !== s.research.done.length) say('something was found out twice');
  if (s.research.now && (!RESEARCH[s.research.now.id] || s.research.done.includes(s.research.now.id))) say(`studying ${s.research.now.id}`);

  // ---- squads, trips, fights and the others
  const lit = all.filter((r) => r.type === 'barracks' && r.lit).map((r) => r.id).sort();
  if (Object.keys(s.squads).sort().join() !== lit.join()) say(`squads ${Object.keys(s.squads)} for Barracks ${lit}`);
  const names = Object.values(s.squads).map((q) => q.name);
  if (names.some((n) => !n) || new Set(names).size !== names.length) say(`squads called ${names}`);
  for (const t of s.trips) for (const id of t.who) if (!s.people[id] || (s.people[id].out !== t.id && !(t.fought && s.people[id].hurt))) say(`trip ${t.id} has ${s.people[id]?.firstName ?? id}, who is not on it`);
  if (s.fight && (!ENEMIES[s.fight.enemy.id] || !(s.fight.enemy.strength > 0) || s.fight.who.some((id) => !s.people[id]))) say('a strange fight');
  for (const def of SILOS) {
    const m = s.silos[def.id];
    if (!m) { say(`${def.name} is missing`); continue; }
    if (!rivals.STANCES[m.stance] || (m.stance === 'taken') !== m.taken || Math.abs(m.liking) > 100) say(`${def.name} is ${m.stance} at ${m.liking}, taken ${m.taken}`);
    else if (!m.taken && m.stance === 'friend' && m.liking < BAL.silos.friend) say(`${def.name} is a friend at ${m.liking}`);
    else if (m.stance === 'wary' && m.liking !== def.liking && rivals.stanceFor(m.liking) !== 'wary') say(`${def.name} is wary at ${m.liking}`);
  }

  // ---- what the player is told
  const { lessons, questions, goal } = s;
  if (lessons.now && !getLesson(lessons.now)) say(`lesson ${lessons.now}`);
  for (const id of Object.keys(lessons.done)) if (!getLesson(id)) say(`lesson ${id} is done`);
  for (const k of Object.keys(s.shown)) if (!SHOWN.has(k)) say(`${k} is shown`);
  if (goal.now !== null && !getGoal(goal.now)) say(`goal ${goal.now}`);
  if (goal.done.some((id) => !getGoal(id)) || goal.done.includes(goal.now) || new Set(goal.done).size !== goal.done.length) say(`goals done ${goal.done}, now ${goal.now}`);
  if (questions.open && !getQuestion(questions.open.id)) say(`question ${questions.open.id}`);
  return bad;
}

/** What was in the stores, and what they held, to look at the next time. */
export const storesOf = (s) => ({ ...s.stores, cap: reckon(s).cap });
/** A store may hold more than there is room for (a Store Room has gone dark, or is something else now), but it never grows then. */
export function checkStores(s, was = {}) {
  const cap = Math.max(reckon(s).cap, was.cap ?? 0);
  return STORED.filter((k) => s.stores[k] > Math.max(cap, was[k] ?? 0) + 0.001).map((k) => `${s.stores[k]} ${k} in stores that hold ${cap}, up from ${was[k]}`);
}

/** The orange card must say something, and what it points at must be there to be tapped. */
export function checkCard(s, card = advice(s)) {
  if (!card) return [];
  const bad = [], at = `[${card.id}]`;
  for (const k of ['need', 'why']) if (/undefined|NaN|null|Infinity|\[object|—/.test(card[k])) bad.push(`${at} says "${card[k]}"`);
  if (!card.need || !card.id) bad.push(`${at} says nothing`);
  if (!card.targets.length && card.tone !== 'goal') bad.push(`${at} points at nothing: ${card.need}`);
  if (/turned into/.test(card.why) && !(s.lessons.done.refit || s.lessons.now === 'refit' || s.stats.refits)) bad.push(`${at} wants a room turned into another, before there is a button for it`);
  const into = /The .+ on level \d+ could be turned into (?:an? )?(.+?)\.(?: It pays \d+ scrap\.)?$/.exec(card.why)?.[1], from = s.silo.rooms[card.targets[0]?.room];
  if (into && !(from && build.refitChoices(s, from).some((t) => getRoom(t).name === into))) bad.push(`${at} wants a room turned into ${into}, which is not on offer`);
  for (const t of card.targets) {
    const [kind, v] = Object.entries(t)[0];
    const there = kind === 'room' ? !!s.silo.rooms[v] : kind === 'door' ? v === build.nextLevel(s) : kind === 'floor' ? !!s.silo.floors[v - 1]?.open
      : kind === 'person' ? !!s.people[v] : kind === 'button' ? (v === 'ask' ? !!s.questions.open : ['people', 'squads', 'research', 'world'].includes(v) && !!s.shown[v]) : false;
    if (!there) bad.push(`${at} points at ${kind} ${v}`);
    // Nor at something the player has not been told of yet, so there would be no button for it, or no knowing why it is off.
    const why = kind === 'room' && there && !s.silo.rooms[v].lit ? build.light(s, v).why : '';
    if (card.tone === 'want' && !s.shown.power && /power/.test(why || '')) bad.push(`${at} points at a room that needs power, before there is any such thing`);
  }
  return bad;
}

const checkAll = (s, was) => [...checkState(s), ...checkStores(s, was), ...checkCard(s)];

// ------------------------------------------------------------------ the runs ---

/**
 * What was in the stores when they were last looked at: {was}. Two things may go
 * over the top: what a goal pays, and scrap that was over it before a room was
 * changed and changed back.
 */
export function watchStores(game) {
  const had = { was: storesOf(game.state) }, most = (n) => { had.was = { ...had.was, scrap: Math.max(had.was.scrap, n) }; };
  listen(game, 'STORES', (a, s) => { if (a.over) most(Math.max(had.was.scrap, s.stores.scrap) + a.add.scrap); });
  listen(game, 'REFIT_UNDO', (a, s) => most(s.silo.rooms[a.id].was?.held ?? 0));
  return had;
}

/** One silo played for `days`, looked at after every part of the day and every choice of the player's. */
function play(game, days, { morning = () => {}, plan = (s, f) => fights.bestTactic(f.enemy.id), watch = () => {} } = {}) {
  const bad = [];
  const had = watchStores(game);
  const look = (when) => {
    const s = game.state;
    for (const t of checkAll(s, had.was)) bad.push(`seed ${s.meta.seed} day ${s.clock.day}.${s.clock.shift} ${when}: ${t}`);
    had.was = storesOf(s);
  };
  look('at the start');
  for (let d = 0; d < days && !game.state.meta.gameOver && bad.length < 40; d++) {
    morning(game); look('after the morning');
    game.startDay();
    for (let i = 0; i < TIME.cyclesPerDay; i++) {
      game.runParts(1); look('');
      while (game.state.fight) {
        const s = game.state, res = fights.resolve(s, s.fight, plan(s, s.fight));
        game.choose({ ok: true, actions: fights.settle(s, s.fight, res).actions }); look('after a fight');
      }
    }
    watch(game.state);
  }
  return bad;
}

/** Every action of one kind, as it goes by. */
function listen(game, type, fn) {
  const { store } = game, dispatch = store.dispatch.bind(store);
  store.dispatch = (a) => { if (a?.type === type) fn(a, store.state); dispatch(a); };
}

const SEEDS = [1, 2, 3, 5, 8, 11, 13, 23, 37, 42, 77, 101];

/** Doing just what the card says must never undo what it said before. */
function byTheCard() {
  const bad = [], round = []; let done = 0;
  for (const seed of [...SEEDS, 16, 70, 71]) {
    const game = newSilo({ seed });
    bad.push(...play(game, 45, { morning(g) {
      const seen = new Set(), said = []; let last = '';
      g.learn();
      for (let n = 0; n < 20; n++) {
        const c = advice(g.state), key = c && JSON.stringify([c.id, c.why, c.targets[0]]);
        if (!c || key === last) break;
        said.push(`${c.need} ${c.why}`);
        if (seen.has(key)) { round.push(`seed ${seed} day ${g.state.clock.day}: ${said.slice(-4).join(' > ')}`); break; }
        seen.add(key); last = key;
        if (obey(g, c)) done++;
      }
    } }));
  }
  none(bad, `a player who only does what the card says breaks no rule`);
  none(round, `and is never sent round in a circle, in ${done} things done`);
}

function sensibly() {
  const bad = [], wrong = [], came = Object.fromEntries(LESSONS.map((l) => [l.id, []])), ends = [];
  for (const seed of SEEDS) {
    const game = newSilo({ seed }), said = [], done = {};
    listen(game, 'LESSON', (a, s) => said.push({ id: a.id, day: s.clock.day }));
    listen(game, 'LESSON_DONE', (a, s) => { done[a.id] ??= s.clock.day; });
    bad.push(...play(game, 60, { morning(g) { g.learn(); playMorning(g); } }));
    if (game.store.unknownActionTypes.size) bad.push(`no reducer for ${[...game.store.unknownActionTypes]}`);
    said.forEach(({ id, day }, i) => {
      const l = getLesson(id), before = said[i - 1], gap = day > BAL.lessons.everyDayTo ? BAL.lessons.gap : 1;
      if (said.findIndex((x) => x.id === id) !== i) wrong.push(`seed ${seed}: ${id} again on day ${day}`);
      if (day < l.day) wrong.push(`seed ${seed}: ${id} on day ${day}, before its day`);
      if (before && day > 1 && !l.urgent && day - before.day < gap) wrong.push(`seed ${seed}: ${id} on day ${day}, straight after ${before.id} on day ${before.day}`);
    });
    for (const l of LESSONS) came[l.id].push(Math.min(said.find((x) => x.id === l.id)?.day ?? Infinity, done[l.id] ?? Infinity));
    ends.push(game.state);
  }
  none(bad, `${SEEDS.length} silos played sensibly for 60 days break no rule`);
  none(wrong, 'new things come one at a time, on or after their day, and never twice');
  const never = Object.entries(came).filter(([, days]) => days.every((d) => d === Infinity)).map(([id]) => id);
  none(never, 'every lesson is reached in some silo by day 60');
  // Lodgers may not have moved in, and rank waits on research, so those two have no day.
  const late = Object.entries(came).filter(([id]) => !['lodgers', 'rank'].includes(id)).flatMap(([id, days]) => days.map((d, i) => (d > 45 ? `seed ${SEEDS[i]}: ${id} on day ${d}` : null)).filter(Boolean));
  none(late, 'and all but two of them in every silo by day 45');
  none(ends.filter((s) => s.meta.gameOver?.reason === 'empty' || s.graves.some((g) => /thirst|Starved/.test(g.cause))).map((s) => `seed ${s.meta.seed}`), 'and nobody in them goes hungry or thirsty to death');
  return { came, ends };
}

/** Nothing pressed but "Start the day". Raids still have to be watched. */
function doingNothing(days = 20) {
  const bad = [], ends = [];
  for (const seed of SEEDS) {
    const game = newSilo({ seed }), dry = {};
    bad.push(...play(game, days, { watch(s) { for (const k of ['food', 'water']) if (s.short[k]) dry[k] ??= s.short[k]; } }));
    ends.push({ s: game.state, dry });
  }
  none(bad, `a player who does nothing for ${days} days breaks no rule`);
  none(ends.filter(({ s }) => s.meta.gameOver).map(({ s }) => `seed ${s.meta.seed}: ${s.meta.gameOver.reason} on day ${s.meta.gameOver.day}`), 'and still has a silo');
  return ends;
}

// --------------------------------------------------------- pressing anything ---

/** Everything that could be pressed just now, wise or not. Each is a function that gives an answer. */
function buttons(s, rng) {
  const rooms = Object.values(s.silo.rooms), people = everybody(s), some = (list, n = 4) => rng.sample(list, n);
  const out = [];
  for (const r of some(rooms.filter((x) => !x.lit))) out.push(['light', () => build.light(s, r.id, { crew: rng.chance(0.5) })]);
  for (const r of some(rooms)) {
    const to = rng.pick(build.refitChoices(s, r));
    if (to) out.push(['refit', () => build.refit(s, r.id, to)]);
    out.push(['raise', () => build.raise(s, r.id)]);
  }
  for (const r of rooms) {
    if (r.was) out.push(['undo', () => build.undoRefit(s, r.id)]);
    if (r.wrecked) out.push(['mend', () => build.mend(s, r.id)]);
  }
  out.push(['open', () => build.open(s)]);
  for (const f of s.silo.floors) {
    if (f.asleep) out.push(['wake', () => build.wake(s, f.n)]);
    if (f.lodgers) out.push(['clear', () => clear(s, f.n)], ['invite', () => invite(s, f.n)]);
  }
  for (const p of some(people, 6)) {
    const r = rng.pick(rooms);
    out.push(['place', () => build.place(s, p.id, r.id, rng.chance(0.3) ? rng.pick(r.staff) ?? null : null)], ['unplace', () => build.unplace(s, p.id)]);
  }
  const squads = Object.keys(s.squads);
  if (squads.length) {
    const who = rng.sample(squads, rng.int(1, 2)), silo = rng.pick(SILOS).id;
    out.push(['send', () => send(s, who, { place: rng.pick(['near', 'waste', 'scar']) })], ['rob', () => send(s, who, { silo, take: rng.chance(0.5) })]);
  }
  for (const m of some(SILOS, 2)) out.push(['trade', () => rivals.trade(s, m.id)], ['gift', () => rivals.gift(s, m.id)]);
  for (const o of research.offers(s)) if (o.id) out.push(['study', () => research.start(s, o.id)]);
  if (waiting(s)) for (const n of [0, 1]) out.push(['answer', () => answer(s, n)]);
  return out;
}

const same = (a, b) => Object.keys(a).every((k) => Math.abs(a[k] - b[k]) < 1e-6);

function clumsily() {
  const bad = [], wrong = [], pressed = {}, count = (k) => { pressed[k] = (pressed[k] || 0) + 1; };
  for (const seed of [4, 6, 9, 14, 21, 33, 51, 64]) {
    const game = newSilo({ seed }), rng = new Rng(seed * 7919);
    // Half of them take over a silo that has more in it to press.
    if (seed % 2) { for (let d = 0; d < 30; d++) { game.learn(); playMorning(game); playDay(game); } apply(game.state, [{ type: 'FOUND_OUT', id: 'home_2' }, { type: 'FOUND_OUT', id: 'fight_2' }]); }
    bad.push(...play(game, 40, {
      plan(s, f) { return rng.pick(TACTICS).id; },
      morning(g) {
        const s = g.state;
        if (rng.chance(0.3)) apply(s, [{ type: 'STORES', add: { scrap: 150, medicine: 20 } }]); // or there is little to press
        for (let i = 0; i < 25; i++) {
          const all = buttons(s, rng), kind = rng.pick([...new Set(all.map(([k]) => k))]);
          const [what, make] = rng.pick(all.filter(([k]) => k === kind)), a = make();
          if (!a.ok) { if (a.actions.length && !a.why) wrong.push(`${what} is refused without a reason`); continue; }
          const asked = JSON.stringify(s);
          let said;
          try { said = preview(s, a.actions).after; } catch (e) { wrong.push(`${what} cannot be shown first: ${e.message}`); }
          if (JSON.stringify(s) !== asked) wrong.push(`showing ${what} changed the silo`);
          const stood = storesOf(s), held = a.actions.find((x) => x.type === 'REFIT_UNDO');
          if (held) stood.scrap = Math.max(stood.scrap, s.silo.rooms[held.id].was?.held ?? 0); // it was over the top before, too
          g.choose(a);
          count(what);
          for (const t of [...checkAll(s, stood)]) bad.push(`seed ${seed} day ${s.clock.day}, ${what}: ${t}`);
          while (s.fight) { const f = s.fight, p = rng.pick(TACTICS).id; g.choose({ ok: true, actions: fights.settle(s, f, fights.resolve(s, f, p)).actions }); }
          // A room being changed is shown as it will be, so look at it finished.
          const now = structuredClone(s);
          for (const r of Object.values(now.silo.rooms)) if (isBusy(now, r) && a.actions.some((x) => x.type === 'REFIT' && x.id === r.id)) apply(now, [{ type: 'WORK_DONE', id: r.id }]);
          if (said && what !== 'clear' && !same(said, glance(now))) wrong.push(`${what}: said ${JSON.stringify(said)}\n         but ${JSON.stringify(glance(now))}`);
        }
      },
    }));
  }
  const n = Object.values(pressed).reduce((a, b) => a + b, 0);
  none(bad, `pressing anything at all, ${n} times, breaks no rule`);
  none([...new Set(wrong)], 'and each choice did just what it was shown to do');
  none(['light', 'refit', 'undo', 'open', 'wake', 'place', 'unplace', 'send', 'trade', 'gift', 'study', 'answer', 'mend', 'raise'].filter((k) => !pressed[k]), 'every kind of button was pressed');
  return pressed;
}

// ------------------------------------------------------------- small things ---

function sameSeed() {
  const run = () => { const g = newSilo({ seed: 23 }); for (let d = 0; d < 40; d++) { g.learn(); playMorning(g); playDay(g); } return JSON.stringify(g.state); };
  ok(run() === run(), 'the same seed played the same way is the same silo');
}

/** A squad of four against more and more of them: as often as it is said, so it goes. */
function honestOdds() {
  const game = newSilo({ seed: 5 }), s = game.state, off = [];
  const room = Object.values(s.silo.rooms).find((r) => r.type !== 'airlock' && r.width >= 2 && r.type !== 'residences');
  apply(s, [{ type: 'REFIT', id: room.id, to: 'barracks', until: 0 }, { type: 'WORK_DONE', id: room.id }, { type: 'FILL', id: room.id }]);
  const who = [...room.staff];
  for (const strength of [30, 45, 55, 70, 90]) for (const { id } of TACTICS) {
    const fight = (n) => ({ id: n, where: 'door', who, enemy: { id: 'scrappers', count: 8, strength } });
    const f = fights.forecast(s, fight(1), id), tries = 1500;
    let won = 0, low = Infinity, high = 0;
    for (let n = 1; n <= tries; n++) {
      const r = fights.resolve(s, fight(n), id);
      won += r.won;
      if (r.won === f.chance >= 0.5) { low = Math.min(low, r.hurt.length); high = Math.max(high, r.hurt.length); }
    }
    if (Math.abs(won / tries - f.chance) > 0.045) off.push(`${id} against ${strength}: said ${f.chance.toFixed(2)}, won ${(won / tries).toFixed(2)}`);
    if (low < f.hurt[0] || high > f.hurt[1]) off.push(`${id} against ${strength}: said ${f.hurt} hurt, had ${low} to ${high}`);
  }
  ok(who.length === placesIn(room), 'there is a squad to try it with');
  none(off, 'a fight goes as often as it was said to');
}

/** What the card says in a tight corner, and what must hold there. Each of these once sent somebody round in circles. */
function tightCorners() {
  const wrong = [], must = (is, what, s) => { if (!is) wrong.push(`${what}${s ? `: [${advice(s)?.id}] ${advice(s)?.need} ${advice(s)?.why} ${JSON.stringify(advice(s)?.targets)}` : ''}`); };
  const kind = (s, type) => Object.values(s.silo.rooms).filter((r) => r.type === type);
  /** A silo that has met everything, `days` old, with everybody at work. */
  const grown = (days, seed = 5) => {
    const game = newSilo({ seed }), s = game.state;
    for (let d = 0; d < days; d++) { game.learn(); playMorning(game); playDay(game); }
    for (const l of LESSONS) s.lessons.done[l.id] ??= 1;
    s.lessons.now = null; s.raids.coming = null;
    for (const k of ['power', 'water', 'scrap', 'people', 'medicine', 'squads', 'research', 'world', 'mood']) s.shown[k] = true;
    return game;
  };
  const busy = (s) => { const yard = kind(s, 'recycling')[0]; for (const p of freePeople(s)) { p.room = yard.id; yard.staff.push(p.id); } }; // more than fit, but nobody is free
  const touch = (s) => apply(s, [{ type: 'FLAG', flags: {} }]);

  { // The power is short, the Generator is half empty and nobody is free.
    const s = grown(12).state, gen = kind(s, 'generator_hall').filter((r) => r.lit);
    for (const g of gen) for (const id of g.staff.splice(1)) s.people[id].room = null;
    for (const r of Object.values(s.silo.rooms)) if (r.type !== 'generator_hall') r.lit = true;
    s.stores.food = 1; busy(s); touch(s);
    const card = advice(s), room = s.silo.rooms[card.targets[0]?.room];
    must(card.id === 'power-out' && room?.type === 'generator_hall' && room.lit && /leave another job/.test(card.why), 'short of power with nobody free', s);
  }
  { // Raiders wrecked the only Farm.
    const s = grown(12).state, farms = kind(s, 'hydroponics');
    farms.forEach((r, i) => { r.wrecked = i === 0; r.lit = i === 0; });
    s.stores.food = 5; touch(s);
    must(advice(s).targets[0]?.room === farms[0].id && /mend/.test(advice(s).why), 'the Farm is wrecked and food is short', s);
  }
  { // Something it wants lit needs power that is not there.
    const s = grown(12).state, gens = kind(s, 'generator_hall'), farm = kind(s, 'hydroponics');
    for (const r of gens) r.lit = r === gens[0];
    for (const r of Object.values(s.silo.rooms)) if (r.type !== 'generator_hall') r.lit = false;
    for (const p of Object.values(s.people)) p.room = null;
    for (const r of Object.values(s.silo.rooms)) r.staff = [];
    s.stores.food = 5; touch(s);
    must(farm.length && s.silo.rooms[advice(s).targets[0]?.room]?.type === 'generator_hall' && /needs \d power/.test(advice(s).why), 'a dark Farm needs power first', s);
  }
  { // A goal that is met says so, points at nothing, and pays all of it into full stores.
    const s = grown(12).state, pay = getGoal('level_6').pay;
    while (s.silo.floors.filter((f) => f.open).length < 6) apply(s, [{ type: 'LEVEL', floor: build.nextLevel(s), plan: [], asleep: 0, lodgers: null }]);
    s.goal = { now: 'level_6', since: 1, met: false, done: ['level_5'] }; s.stores.scrap = reckon(s).cap; touch(s);
    const step = goalStep(s), had = s.stores.scrap;
    must(step && step.lines.length === 1 && step.lines[0].text.includes(`${pay} scrap`), 'a goal that is met has one line');
    apply(s, step?.actions || []);
    must(s.stores.scrap === had + pay, 'and pays what it says');
  }
  { // The next door waits for research.
    const s = grown(14).state;
    for (const f of s.silo.floors) if (f.n <= 10) f.open = true;
    s.goal = { now: 'level_15', since: 1, met: false, done: [] }; s.research = { ...s.research, done: [] }; s.silo.digging = null; touch(s);
    const shut = shutDoor(s);
    must(build.nextLevel(s) === 11 && /Cutting torches/.test(shut?.why) && shut.targets[0]?.button === 'research', `level 11 says what it needs: ${JSON.stringify(shut)}`);
    const card = advice(s);
    must(!/door|look on the next level/.test(card?.why || '') || !card.targets.some((t) => t.door), 'and nothing points at a door that cannot be opened', s);
  }
  { // What the card has promised is paid, even when the night takes it back.
    const s = grown(12).state;
    s.goal = { now: 'happy', since: 1, met: false, done: [] };
    s.goal.met = true; touch(s);
    const low = getGoal('happy').have(s) < getGoal('happy').want, had = s.stores.scrap, step = goalStep(s);
    must(low && advice(s) && step?.lines?.[0]?.text.includes('happy silo: done'), `a goal once met is paid (mood ${getGoal('happy').have(s)})`);
    apply(s, step?.actions || []);
    must(s.stores.scrap === had + getGoal('happy').pay && s.goal.done.includes('happy') && !s.goal.met, 'and is not paid twice');
  }
  { // With no raiders on the way, winning at the door is not what to do today. When they come, it is.
    const s = grown(12).state;
    s.raids.coming = null; s.raids.won = 0;
    const before = GOALS.slice(0, GOALS.findIndex((g) => g.id === 'raid_1')).map((g) => g.id), next = nextGoal(s, before);
    must(next.now !== 'raid_1' && !next.done.includes('raid_1'), `the raid goal waits: ${next.now}`);
    s.raids.coming = { from: SILOS.find((x) => x.raids).id, day: s.clock.day + 1, enemy: 'garrison', count: 5, strength: 20 };
    must(nextGoal(s, before).now === 'raid_1', 'and comes back with the raiders');
  }
  { // A room the crew is changing is on its way: do not ask for another.
    const s = grown(12).state, room = kind(s, 'recycling')[0];
    for (const r of kind(s, 'barracks')) { r.type = 'recycling'; delete s.squads[r.id]; r.staff = []; }
    for (const p of Object.values(s.people)) if (p.room && s.silo.rooms[p.room].staff.indexOf(p.id) < 0) p.room = null;
    apply(s, [{ type: 'REFIT', id: room.id, to: 'barracks', until: s.clock.cycle + 2 }]); touch(s);
    const fix = fixesFor(s, 'barracks');
    must(fix.targets[0]?.room === room.id && /^The crew is making a Barracks on level/.test(fix.why), `a Barracks on its way is what there is to see: ${fix.why}`);
  }
  { // Never a door the stores are too small to pay for, when it is bigger stores that are wanted.
    const s = grown(14).state;
    for (const r of kind(s, 'storage_depot')) r.type = 'recycling';
    s.research = { ...s.research, done: Object.keys(RESEARCH) }; s.silo.digging = null; touch(s);
    for (const f of s.silo.floors) if (f.n <= 60) f.open = true;
    touch(s);
    must(build.levelCost(build.nextLevel(s)) > reckon(s).cap, 'the next door costs more than the stores hold');
    for (const kindOf of ['storage_depot', 'barracks', 'hydroponics']) must(!fixesFor(s, kindOf).targets.some((t) => t.door), `and no card points at it for a ${kindOf}`, s);
  }
  { // Two new things never come on one morning.
    const s = grown(14).state;
    delete s.lessons.done.research; delete s.shown.research; delete s.lessons.done.mood; s.lessons.now = null; s.lessons.last = 0;
    const lab = kind(s, 'laboratory')[0] || Object.values(s.silo.rooms).find((r) => r.type === 'recycling');
    lab.type = 'laboratory'; lab.lit = true; touch(s);
    const step = lessonStep(s);
    must(!(step?.lines?.length && step?.lesson), `one new thing a morning, not ${step?.lines?.[0]?.text} and ${step?.lesson?.title}`);
  }
  { // Those who would be missed least are asked first; those who keep the lights on say so.
    const s = grown(12).state, r = reckon(s), at = (type) => Object.values(s.people).find((p) => s.silo.rooms[p.room]?.type === type && s.silo.rooms[p.room].lit);
    const gen = at('generator_hall'), was = missed(s, gen);
    must((was.n === RANK.power) === (r.spare < missedPower(s, gen)) && (was.n < RANK.power || /power/.test(was.why)), `taking ${gen.firstName} from the Generator: ${JSON.stringify(was)} with ${r.spare} to spare`);
    must(missed(s, gen, 'generator_hall').n > RANK.guards, 'moving from one Generator to another is no help');
  }
  { // Trading into full stores is refused, and never costs anything.
    const s = grown(12).state, def = SILOS.find((x) => x.has && x.wants && !x.raids), m = s.silos[def.id];
    Object.assign(m, { met: true, stance: 'wary', taken: false, last: 0 });
    s.stores[def.has] = reckon(s).cap; s.stores[def.wants] = reckon(s).cap; touch(s);
    const a = rivals.trade(s, def.id);
    must(!a.ok && /are full of/.test(a.why), `no swap for what will not fit: ${a.why}`);
  }
  { // Nobody shares a first name, or most lines about them would be a riddle.
    for (const seed of [10, 13, 21, 34]) {
      const s = createNewGame({ seed }), names = Object.values(s.people).map((p) => p.firstName);
      must(new Set(names).size === names.length, `seed ${seed} starts with two people of one name`);
      apply(s, [{ type: 'JOIN', people: makeGroup(s, streamFor(seed, 'names'), 6) }]);
      const all = Object.values(s.people).map((p) => p.firstName);
      must(new Set(all).size === all.length, `seed ${seed} has two people of one name after six more came`);
    }
  }
  { // A lesson nobody takes up is let go, even with nothing after it.
    const s = grown(3).state, day = s.clock.day;
    delete s.lessons.done.medicine; s.lessons.now = 'medicine'; s.lessons.since = day - BAL.lessons.wait; touch(s);
    must(lessonStep(s).actions.some((a) => a.type === 'LESSON_DONE' && a.id === 'medicine'), 'a lesson nobody takes up is let go');
  }
  { // A Barracks that is still being built has no squad; and a squad sent at night is not home a day early.
    const s = grown(12).state, room = kind(s, 'recycling')[0], n = fights.squads(s).length;
    apply(s, [{ type: 'REFIT', id: room.id, to: 'barracks', until: s.clock.cycle + 2 }]);
    must(fights.squads(s).length === n, 'a Barracks that is not finished has no squad');
    apply(s, [{ type: 'WORK_DONE', id: room.id }, { type: 'FILL', id: room.id }]);
    const day = send(s, [room.id], { place: 'near' }).actions[0]?.trip.back, night = structuredClone(s);
    night.clock.shift = 3; night.rev = -1;
    must(send(night, [room.id], { place: 'near' }).actions[0]?.trip.back === day + 1, 'a squad sent at night is home a day later');
  }
  none(wrong, 'in a tight corner the card points at what would help');
}

/** Thinking better of a room: everything is as it was. */
function thinkingBetter() {
  const wrong = [];
  for (const type of ['recycling', 'hydroponics', 'storage_depot', 'barracks']) for (const full of [false, true]) {
    const game = newSilo({ seed: 5 }), s = game.state;
    apply(s, [{ type: 'STORES', add: { scrap: 500 } }]);
    let room = Object.values(s.silo.rooms).find((r) => r.type === type && r.lit);
    if (!room) {
      room = Object.values(s.silo.rooms).find((r) => r.type === (type === 'barracks' ? 'recycling' : 'residences') && r.lit);
      apply(s, [{ type: 'REFIT', id: room.id, to: type, until: 0 }, { type: 'WORK_DONE', id: room.id }]);
    }
    if (type === 'barracks') apply(s, [{ type: 'SQUAD', id: room.id, patch: { name: 'The Lamplighters', wins: 3 } }]);
    apply(s, [{ type: 'ROOM', id: room.id, patch: { rank: 2 } }]);
    if (full) apply(s, [{ type: 'STORES', add: { scrap: 5000 } }]);
    const keep = () => JSON.stringify([Object.values(s.silo.rooms).map((r) => ({ ...r, fresh: !!r.fresh })), s.stores, s.squads, s.stats, Object.values(s.people).map((p) => [p.id, p.room, p.last])]);
    const had = keep(), to = build.refitChoices(s, room).find((t) => t !== 'barracks');
    if (!game.choose(build.refit(s, room.id, to))) { wrong.push(`${type} would not change: ${build.refit(s, room.id, to).why}`); continue; }
    reckon(s); // the screen has looked in between
    if (!room.was || room.type !== to) wrong.push(`${type} did not change`);
    if (!game.choose(build.undoRefit(s, room.id))) wrong.push(`${type} would not change back`);
    if (keep() !== had) wrong.push(`${type}${full ? ', stores full' : ''}: ${firstDifference(JSON.parse(had), JSON.parse(keep()))}`);
    game.choose(build.refit(s, room.id, to));
    game.startDay(); game.runParts(2);
    if (room.was || build.undoRefit(s, room.id).ok) wrong.push(`${type} can still be put back after it is done`);
  }
  none(wrong, 'a room can be put back while they are still working on it, with everybody and all the scrap');
}
function firstDifference(a, b, path = '') {
  for (const k of new Set([...Object.keys(a || {}), ...Object.keys(b || {})])) {
    if (JSON.stringify(a?.[k]) === JSON.stringify(b?.[k])) continue;
    if (a?.[k] && b?.[k] && typeof a[k] === 'object') return firstDifference(a[k], b[k], `${path}.${k}`);
    return `${path}.${k} was ${JSON.stringify(a?.[k])} and is ${JSON.stringify(b?.[k])}`;
  }
  return 'the same';
}

if (isMain(import.meta.url)) {
  const { came, ends } = sensibly();
  const idle = doingNothing();
  const pressed = clumsily();
  sameSeed();
  honestOdds();
  tightCorners();
  byTheCard();
  thinkingBetter();
  if (process.argv.includes('--report')) {
    const mid = (l) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)];
    console.log('\nThe morning each lesson came or was done: middle, latest, silos that had not met it by day 60');
    for (const [id, d] of Object.entries(came)) { const seen = d.filter((x) => x < Infinity); console.log(`  ${id.padEnd(9)} ${String(mid(d)).padStart(8)} ${String(Math.max(...seen)).padStart(4)} ${d.length - seen.length || ''}`); }
    console.log('\nPlayed sensibly, day 60:');
    for (const s of ends) console.log(`  seed ${String(s.meta.seed).padEnd(4)} ${Object.keys(s.people).length} people, ${s.silo.floors.filter((f) => f.open).length} levels, won ${s.stats.won}, lost ${s.stats.lost}, ${s.graves.length} dead, goal ${s.goal.now}${s.meta.gameOver ? `, ${s.meta.gameOver.reason} ${s.meta.ending} on day ${s.meta.gameOver.day}` : ''}`);
    console.log('\nDoing nothing, day 20:');
    for (const { s, dry } of idle) console.log(`  seed ${String(s.meta.seed).padEnd(4)} ${Object.keys(s.people).length} people, food ${Math.floor(s.stores.food)} (${Math.round(reckon(s).food.net)}), water ${Math.floor(s.stores.water)} (${Math.round(reckon(s).water.net)}), scrap ${Math.floor(s.stores.scrap)}, ran out of ${JSON.stringify(dry)}, raids ${s.raids.count}, ${s.graves.map((g) => `${g.cause} day ${g.day}`).join('; ')}`);
    console.log('\nPressed:', pressed);
  }
  finish();
}
