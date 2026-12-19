#!/usr/bin/env node
/**
 * hands.mjs — the things a mayor does by hand.
 *
 * Crates by the door, people behind the seals, asking a crew for more than a
 * shift, and whoever is standing outside the office. None of them run unless
 * somebody presses something, so none of the campaigns in this folder would
 * ever notice one of them breaking.
 *
 * Run: node test/hands.mjs
 */

import { createStore } from '../src/core/store.js';
import { registerCoreReducers } from '../src/core/reducers.js';
import { createNewGame } from '../src/core/newgame.js';
import { Game } from '../src/core/game.js';
import { autoAssign } from '../src/sim/jobs.js';
import { haulFor, collectHaul } from '../src/sim/haul.js';
import { canPush, push, pushRisk } from '../src/sim/push.js';
import { canWake, wake, totalSleeping } from '../src/sim/sleepers.js';
import { pendingCall, answer, context } from '../src/sim/calls.js';
import { CALLS } from '../src/data/calls.js';
import { manifestFor, sleepersOn } from '../src/data/sections.js';
import { streamFor } from '../src/core/rng.js';
import { getRoom } from '../src/data/rooms.js';
import { BAL } from '../src/config/balance.js';

registerCoreReducers();
const failures = [];
const fail = (m) => failures.push(m);
const ok = (m) => console.log(`  ✓ ${m}`);

console.log('\n  DEEPWATER — the things a mayor does by hand\n  ' + '─'.repeat(58) + '\n');

function fresh(seed = 0x1234, days = 0, levels = 0) {
  const store = createStore(createNewGame({ seed, now: 1_700_000_000_000 }));
  store.silent = true;
  const s = store.state;
  store.dispatchAll(autoAssign(s));
  const game = new Game(store);
  for (let n = BAL.silo.startExcavatedFloors + 1; n <= levels; n++) {
    store.dispatch({ type: 'EXCAVATION_COMPLETE', floor: n, outcome: {}, manifest: manifestFor(n), sleepers: sleepersOn(n) });
  }
  if (days) game.runDays(days);
  return { store, s, game };
}

/** Every number anywhere in the state, checked. A bad one poisons a save. */
function badNumbers(node, path = '', out = []) {
  if (typeof node === 'number') { if (Number.isNaN(node)) out.push(path); return out; }
  if (node && typeof node === 'object') for (const [k, v] of Object.entries(node)) badNumbers(v, `${path}.${k}`, out);
  return out;
}

// ---- 1. crates --------------------------------------------------------------
{
  const { store, s } = fresh(0x1234, 1, 6);
  const rooms = Object.values(s.silo.rooms);
  const ready = rooms.filter((r) => haulFor(s, r));
  const dark = rooms.filter((r) => r.found && haulFor(s, r));
  if (!ready.length) fail('a day in, no working room has set anything aside');
  if (dark.length) fail(`${dark.length} rooms that have never run are handing out crates`);
  let taken = 0;
  for (const r of ready) {
    const h = haulFor(s, r);
    if (!(h.amount > 0)) fail(`the ${r.type} set aside ${h.amount}`);
    store.dispatchAll(collectHaul(s, r.id));
    if (haulFor(s, r)) fail(`the ${r.type} gave its crate twice`);
    taken++;
  }
  if (badNumbers(s).length) fail(`collecting left a number that is not one at ${badNumbers(s)[0]}`);
  if (store.unknownActionTypes?.size) fail(`no reducer for ${[...store.unknownActionTypes].join(', ')}`);
  if (!failures.length) ok(`${taken} crates taken once each, none from a dark room`);
}

// ---- 2. the people behind the seals -----------------------------------------
{
  const before = failures.length;
  const { store, s } = fresh(0x1234, 1, 5);
  const asleep = totalSleeping(s);
  const n = s.silo.floors.find((f) => f.sleepers > 0)?.n;
  if (!asleep || !n) fail('nobody is asleep on the first two levels down');
  const was = s.citizenIds.length;
  const food = s.resources.food;
  const check = canWake(s, n);
  if (!check.ok) fail(`the first sleepers cannot be woken: ${check.reason}`);
  store.dispatchAll(wake(s, n));
  if (s.citizenIds.length !== was + check.n) fail(`woke ${check.n} and the silo grew by ${s.citizenIds.length - was}`);
  if (s.silo.floors[n - 1].sleepers) fail('the berths are still full');
  if (!(s.resources.food < food)) fail('waking them cost nothing');
  // Air is the one that stops it, because it is the one that kills everybody.
  const m = s.silo.floors.find((f) => f.sleepers > 0)?.n;
  if (m) {
    s.air.capacity = s.citizenIds.length;
    const no = canWake(s, m);
    if (no.ok || no.blockedBy !== 'air') fail('people can be woken into a silo that cannot breathe for them');
    if (wake(s, m).length) fail('and waking them anyway works');
  }
  if (failures.length === before) ok(`${asleep} asleep behind the first doors; waking them costs food and water, and stops at the air`);
}

// ---- 3. asking for more -----------------------------------------------------
{
  const before = failures.length;
  const { store, s } = fresh(0x1234, 1);
  const room = Object.values(s.silo.rooms).find((r) => r.type === 'recycling');
  const first = pushRisk(s, room);
  let won = 0;
  let hurt = 0;
  for (let i = 0; i < 40; i++) {
    const c = canPush(s, room.id);
    if (!c.ok) break;
    const got = push(s, room.id);
    store.dispatchAll(got.actions);
    if (got.won) won++; else hurt++;
    s.clock.tick += 7;
  }
  if (!(pushRisk(s, room) > first)) fail('pushing the same room again and again never gets more dangerous');
  if (pushRisk(s, room) > BAL.push.maxRisk) fail('the risk shown can pass its own ceiling');
  if (!won || !hurt) fail(`forty pushes came out ${won} good and ${hurt} bad, so one of the two never happens`);
  for (const r of Object.values(s.silo.rooms)) {
    const c = canPush(s, r.id);
    if (c.ok && !(c.amount > 0)) fail(`the ${r.type} offers ${c.amount} for a push`);
  }
  if (badNumbers(s).length) fail(`pushing left a number that is not one at ${badNumbers(s)[0]}`);
  if (failures.length === before) ok(`pushing a crew pays and hurts (${won} good, ${hurt} bad of 40), from ${Math.round(first * 100)}% up`);
}

// ---- 4. every answer to every caller ----------------------------------------
{
  const before = failures.length;
  let answers = 0;
  const never = [];
  const ids = new Set();
  for (const call of CALLS) {
    if (ids.has(call.id)) fail(`two calls are named ${call.id}`);
    ids.add(call.id);
    if (call.options.length < 2) fail(`${call.id} has one answer, which is not a question`);
    let staged = null;
    // A silo it can happen in: try a few, from the first days to a deep one.
    for (const [seed, days, levels] of [[11, 2, 4], [77, 14, 8], [501, 30, 12], [4660, 45, 20]]) {
      const f = fresh(seed, days, levels);
      for (const k of ['scrap', 'parts', 'food', 'water', 'meds', 'alloy', 'filters', 'ammo', 'fuel', 'chits']) f.s.resources[k] = Math.max(f.s.resources[k] || 0, 400);
      for (const r of Object.values(f.s.silo.rooms)) if (r.found) f.store.dispatch({ type: 'ROOM_PATCH', id: r.id, patch: { found: false, condition: 70, powered: true } });
      f.store.dispatchAll(autoAssign(f.s));
      const cast = call.cast ? call.cast(f.s, streamFor(seed, `cast:${call.id}`, 1)) : {};
      if (!cast) continue;
      staged = { ...f, cast, days, levels, seed, fits: !call.when || call.when(f.s) };
      if (staged.fits) break;
    }
    if (!staged) { never.push(call.id); continue; }
    for (let i = 0; i < call.options.length; i++) {
      const { store, s } = fresh(staged.seed, staged.days, staged.levels);
      for (const k of Object.keys(staged.s.resources)) s.resources[k] = Math.max(s.resources[k] || 0, 400);
      for (const r of Object.values(s.silo.rooms)) if (r.found) store.dispatch({ type: 'ROOM_PATCH', id: r.id, patch: { found: false, condition: 70, powered: true } });
      store.dispatchAll(autoAssign(s));
      const cast = call.cast ? call.cast(s, streamFor(staged.seed, `cast:${call.id}`, 1)) : {};
      store.dispatch({ type: 'CALL_RAISE', call: { id: call.id, cast, at: s.clock.tick, until: s.clock.cycle + 8 } });
      const card = pendingCall(s);
      if (!card || !card.text || !card.title) { fail(`${call.id} cannot be drawn`); break; }
      if (/undefined|NaN|\[object/.test(card.text + card.options.map((o) => o.label + o.hint).join(' '))) fail(`${call.id} reads "${card.text}"`);
      if (card.options.some((o) => !o.hint)) fail(`${call.id} has an answer that does not say what it costs`);
      const got = answer(s, i);
      if (!got) { fail(`${call.id} answer ${i + 1} did nothing`); continue; }
      if (!got.text || /undefined|NaN|\[object/.test(got.text)) fail(`${call.id} answer ${i + 1} reads "${got.text}"`);
      store.dispatchAll(got.actions);
      if (s.calls.pending) fail(`${call.id} answer ${i + 1} left them standing there`);
      if (store.unknownActionTypes?.size) { fail(`${call.id}: no reducer for ${[...store.unknownActionTypes].join(', ')}`); break; }
      const bad = badNumbers(s);
      if (bad.length) fail(`${call.id} answer ${i + 1} left a number that is not one at ${bad[0]}`);
      for (const [k, v] of Object.entries(s.resources)) if (v < 0) fail(`${call.id} answer ${i + 1} took ${k} to ${v}`);
      answers++;
    }
  }
  if (never.length) fail(`${never.join(', ')} could not be cast in any of four silos`);
  // And one whose answer comes back has to name a call that exists.
  for (const id of CALLS.filter((c) => c.follow).map((c) => c.id)) if (!ids.has(id)) fail(`${id} follows nothing`);
  if (failures.length === before) ok(`${CALLS.length} callers, ${answers} answers, every one of them drawn, costed and survived`);
}

// ---- 5. somebody does come to the door --------------------------------------
{
  const before = failures.length;
  const { store, s, game } = fresh(0xbeef, 0, 4);
  game.atDesk = true;
  let first = null;
  const seen = [];
  for (let c = 0; c < 8 * 20; c++) {
    game.runCycles(1);
    if (s.calls.pending) {
      first ??= s.clock.cycle;
      seen.push(s.calls.pending.id);
      const card = pendingCall(s);
      const pick = card?.options.find((o) => !o.blocked);
      if (pick) store.dispatchAll(answer(s, pick.i).actions);
    }
  }
  if (!seen.length) fail('twenty days at the desk and nobody knocked');
  else if (first > 8 * 2) fail(`the first knock came on shift ${first}, two days in`);
  else if (new Set(seen).size < 4) fail(`twenty days brought the same ${new Set(seen).size} callers round and round`);
  if (failures.length === before) ok(`the first knock is on shift ${first}, and twenty days bring ${seen.length} callers, ${new Set(seen).size} of them different`);

  // Not while the player is away. Coming back to a ruling made by nobody is
  // the one way this could feel like a punishment.
  const away = fresh(0xbeef, 0, 4);
  away.game.atDesk = false;
  away.game.runDays(5);
  if (away.s.calls.pending || away.s.calls.history?.length) fail('people came to the door of an empty office');
  else ok('and nobody waits outside an empty office');
}

console.log('');
if (failures.length) {
  console.log(`✗ hands: ${failures.length} failure(s)`);
  for (const f of failures) console.log(`  - ${f}`);
  process.exit(1);
}
console.log('  PASS — everything there is to press does something\n');
