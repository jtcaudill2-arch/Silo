/**
 * goals.mjs — the ladder, the jobs, the difficulty dials, the guide, starting
 * a new silo, and whether a player who does what the goals ask gets through
 * three chapters in thirty days.
 *
 * DAYS and SEEDS can be set from the environment; VERBOSE=1 prints the run.
 */

import { spawn } from 'node:child_process';
import { freePort } from '../tools/port.mjs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { browserPath } from '../tools/chromium.mjs';

import { BAL } from '../src/config/balance.js';
import { createNewGame } from '../src/core/newgame.js';
import { createStore } from '../src/core/store.js';
import { registerCoreReducers } from '../src/core/reducers.js';
import { Game } from '../src/core/game.js';
import { migrate } from '../src/core/save.js';
import * as goals from '../src/sim/goals.js';
import { CHAPTERS, GOALS, JOBS } from '../src/data/goals.js';
import { TUTORIAL, lessonRoom, leaveOneEmpty } from '../src/data/tutorial.js';
import { COLD_OPEN, BRIEFING, DIFFICULTIES } from '../src/data/briefing.js';
import { PARTIES } from '../src/data/arrivals.js';
import { lootGear } from '../src/sim/military.js';
import * as decisions from '../src/sim/decisions.js';
import * as build from '../src/sim/build.js';
import { autoAssign, bestCandidateFor, employableCitizens } from '../src/sim/jobs.js';
import { directives, topDirective } from '../src/sim/directives.js';
import { followOrder } from './autopilot.mjs';
import { manifestFor, sleepersOn } from '../src/data/sections.js';
import { takeTheDesk } from './opening.mjs';
import { getRoom } from '../src/data/rooms.js';
import { available, canStart } from '../src/sim/research.js';
import { inService } from '../src/sim/economy.js';
import { formSquad, equipGroup, squadMembers } from '../src/sim/military.js';
import { canLaunch, launch } from '../src/sim/expedition.js';
import { perform, bundleValue } from '../src/sim/diplomacy.js';
import { unlocked } from '../src/sim/unlocks.js';

registerCoreReducers();

let failed = 0;
const ok = (cond, label, detail = '') => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${label}${detail !== '' ? `  (${detail})` : ''}`);
  if (!cond) failed++;
};

function fresh(opts = {}) {
  const store = createStore(createNewGame({ seed: 7, now: 1, ...opts }));
  store.silent = true;
  return { store, game: new Game(store), s: store.state };
}

// ------------------------------------------------ somebody who plays it ---

const dark = (s) => Object.values(s.silo.rooms).filter((r) => r.found);
const price = (r) => build.repairCost(r, 100 - r.condition).scrap || 0;

/** The standing order, if it is one that can simply be done. */
function obey(s) {
  const d = topDirective(s);
  if (!d || d.wait) return [];
  // Stripping a dark room out is only worth it for the salvage.
  if (d.demolish) return s.resources.scrap < 60 && build.canDemolish(s, d.roomId).ok ? build.demolish(s, d.roomId) : [];
  const room = s.silo.rooms[d.roomId];
  if (room?.found || d.id === 'repair') return build.canRepair(s, d.roomId).ok ? build.repair(s, d.roomId) : [];
  if (d.id === 'upgrade' || d.id === 'power_rank') return build.canUpgrade(s, d.roomId).ok ? build.upgrade(s, d.roomId) : [];
  if (d.research) return canStart(s, d.research).ok ? [{ type: 'RESEARCH_SET_ACTIVE', active: { id: d.research, progress: 0, cycles: 0 } }] : [];
  return [];
}

const tried = new Set();

/** One thing towards each goal that is open. */
function pursue(store) {
  const s = store.state;
  const want = new Set(goals.ladder(s).flatMap((r) => r.goals.filter((g) => !g.done).map((g) => g.goal.metric)));
  const spare = employableCitizens(s).filter((c) => !c.job && c.squadId == null).length;

  if (want.has('lit') || want.has('running') || want.has('labs')) {
    const litFloors = new Set(Object.values(s.silo.rooms).filter(inService).map((r) => r.floor));
    const rooms = dark(s).filter((r) => build.canRepair(s, r.id).ok).sort((a, b) => price(a) - price(b));
    const lab = want.has('labs') && dark(s).find((r) => r.type === 'laboratory');
    // A silo short of power restores the plant before anything that draws on it.
    const plant = s.flags.brownout && dark(s).find((r) => r.type === 'generator_hall');
    const pick = plant || lab || rooms.find((r) => !litFloors.has(r.floor)) || (want.has('running') && spare > 0 && rooms[0]);
    if (pick && build.canRepair(s, pick.id).ok) store.dispatchAll(build.repair(s, pick.id));
    else if (build.canExcavate(s).ok && s.resources.scrap > 120) store.dispatchAll(build.startExcavation(s));
  }
  if (want.has('squad') && unlocked(s, 'military') && !s.military.squadIds.length) store.dispatchAll(formSquad(s));
  const sq = s.military.squadIds[0];
  if (sq && !s.military.squads[sq].deployed) {
    // Four of them, and a new one for anybody they lose.
    const best = employableCitizens(s).filter((c) => c.squadId == null).sort((a, b) => (b.skills.combat || 0) - (a.skills.combat || 0));
    for (const c of best.slice(0, Math.max(0, 4 - squadMembers(s, sq).length))) store.dispatch({ type: 'SQUAD_MEMBER', squadId: sq, citizenId: c.id });
  }
  if (sq) store.dispatchAll(equipGroup(s, squadMembers(s, sq).map((c) => c.id)));
  if (want.has('trips') && sq && !s.military.squads[sq].deployed) {
    if (!canLaunch(s, sq, 'near').ok) {
      const door = dark(s).find((r) => r.type === 'airlock');
      if (door && build.canRepair(s, door.id).ok) store.dispatchAll(build.repair(s, door.id));
    } else store.dispatchAll(launch(s, sq, 'near'));
  }
  if (want.has('contacts') && unlocked(s, 'radio')) {
    const quiet = Object.values(s.world.silos).find((x) => x.contact === 'none' && x.known && x.status !== 'collapsed' && !tried.has(x.id));
    if (quiet) { tried.add(quiet.id); store.dispatchAll(perform(s, quiet.id, 'hail')); }
  }
  if (want.has('trades')) {
    const to = Object.values(s.world.silos).find((x) => x.contact === 'radio' || x.contact === 'trade');
    if (to && s.resources.food > 200) store.dispatchAll(perform(s, to.id, 'trade', { give: { food: 60, water: 60 }, want: { chits: 10 } }));
  }
  if ((want.has('research') || want.has('contacts')) && !s.research.active) {
    const order = (n) => (want.has('contacts') && n.id === 'radio_range_1' ? 0 : n.cost);
    const node = available(s).filter((n) => canStart(s, n.id).ok).sort((a, b) => order(a) - order(b))[0];
    if (node) store.dispatch({ type: 'RESEARCH_SET_ACTIVE', active: { id: node.id, progress: 0, cycles: 0 } });
  }
  // "The labs are dark" and "The benches are empty", done by hand.
  const lab = Object.values(s.silo.rooms).find((r) => r.type === 'laboratory' && inService(r));
  if (want.has('research') && lab) {
    if (!lab.staff.length) {
      const c = bestCandidateFor(s, lab.id);
      if (c) store.dispatch({ type: 'CITIZEN_ASSIGN', citizenId: c.id, roomId: lab.id });
    }
    if (s.silo.powerPriority[0] !== lab.id) {
      store.dispatch({ type: 'SET_POWER_PRIORITY', order: [lab.id, ...s.silo.powerPriority.filter((id) => id !== lab.id)] });
    }
  }
  if (want.has('refits')) {
    // The bar asks for it once one of each kind is lit, so until then do what it says.
    const all = directives(s).filter((d) => !d.blocked && !d.wait);
    const order = all.find((d) => d.id === 'refit') || all.find((d) => d.id !== 'excavate');
    if (order) store.dispatchAll(followOrder(s, order) || []);
  }
}

/** Play `days`, doing what the goals say. Returns the day each goal was done. */
function play(seed, days, opts = {}) {
  const { store, game, s } = fresh({ seed, ...opts });
  tried.clear();
  store.dispatchAll(autoAssign(s));
  const seen = { raids: 0, jobs: new Set(), paid: 0 };
  for (let shift = 0; shift < 8 * days && !s.meta.gameOver; shift++) {
    for (const q of decisions.open(s).slice()) {
      const o = decisions.describe(s, q)?.options.find((x) => !x.blocked);
      if (o) store.dispatchAll(decisions.answer(s, q.id, o.id));
    }
    for (const c of goals.claimable(s)) {
      store.dispatchAll(goals.claim(s, c.key));
      if (c.kind === 'job') seen.paid++;
    }
    for (const j of goals.jobs(s)) {
      seen.jobs.add(j.kind);
      if (j.send) store.dispatchAll(goals.send(s, j.id));
    }
    if (shift % 2 === 0) store.dispatchAll(autoAssign(s));
    store.dispatchAll(obey(s));
    pursue(store);
    game.runCycles(1);
    if (process.env.VERBOSE && shift % 40 === 39) {
      console.log(`  seed ${seed} d${s.clock.day} ch${goals.openChapters(s).length} lit ${goals.METRICS.lit(s)} run ${goals.METRICS.running(s)} ` +
        `people ${s.citizenIds.length} scrap ${s.resources.scrap | 0} parts ${s.resources.parts | 0} food ${s.resources.food | 0} water ${s.resources.water | 0} ` +
        `order ${s.order.value | 0} research ${s.research.completed.length} jobs ${s.goals.jobsDone} | ${topDirective(s)?.text}`);
    }
  }
  return { store, s, seen };
}

// ------------------------------------------------------ what is written ---
{
  const words = [
    ...CHAPTERS.flatMap((c) => [c.title, c.text, c.bonus.text, ...c.goals.flatMap((g) => [g.title, g.hint])]),
    ...JOBS.map((j) => j.text),
    ...COLD_OPEN.dark, ...COLD_OPEN.lit, COLD_OPEN.button, COLD_OPEN.heading, COLD_OPEN.begin,
    ...BRIEFING.flatMap((p) => [p.heading, ...p.body]),
    ...DIFFICULTIES.flatMap((d) => [d.name, d.line]),
    ...TUTORIAL.map((t) => t.copy).filter((c) => typeof c === 'string'),
  ];
  ok(words.length > 80 && words.every((w) => w && !w.includes('\u2014')), 'every sentence is there and none has an em dash', words.filter((w) => !w || w.includes('\u2014')).join(' | '));
  const long = [...CHAPTERS, ...GOALS].filter((g) => g.title.length >= 30).map((g) => g.title);
  ok(!long.length, 'titles fit a phone', long.join(', '));
  ok(CHAPTERS.length >= 7 && CHAPTERS.every((c) => c.goals.length >= 3 && c.goals.length <= 4), 'chapters are three or four goals each', `${CHAPTERS.length} chapters, ${GOALS.length} goals`);
  ok(new Set(GOALS.map((g) => g.id)).size === GOALS.length, 'no goal is listed twice');
  ok([...GOALS, ...JOBS.filter((j) => j.metric)].every((g) => goals.METRICS[g.metric]), 'every goal and job is measured by something');
  const rewards = [...GOALS.map((g) => g.reward), ...CHAPTERS.map((c) => c.bonus)];
  const { s } = fresh();
  // The last goal is an ending, which is its own reward.
  ok(rewards.filter((r) => !goals.rewardText(r)).length <= 2 && goals.rewardText(CHAPTERS.at(-2).bonus), 'everything short of an ending pays');
  ok(rewards.every((r) =>
    Object.entries(r).every(([k, v]) => typeof v !== 'number' || k in s.resources) &&
    (r.gear || []).every((id) => lootGear(id)) &&
    (!r.people || PARTIES.some((p) => p.id === r.people))), 'and in things that exist');
  const count = (list) => list.join(' ').split(/\s+/).length;
  ok(COLD_OPEN.dark.length === 3 && count(COLD_OPEN.dark) <= 50 && count(COLD_OPEN.lit) <= 20, 'the opening is three short lines and one more', `${count(COLD_OPEN.dark)} and ${count(COLD_OPEN.lit)} words`);
}

// -------------------------------------------------------------- the ladder ---
{
  const { store, s } = fresh();
  const first = CHAPTERS[0];
  ok(goals.openChapters(s).length === 1, 'a new silo sees one chapter');
  ok(goals.current(s).goal.id === first.goals[0].id && goals.current(s).have === 3, 'and the first goal, already part done', `${goals.current(s).have}/${goals.current(s).need}`);

  store.dispatch({ type: 'STAT_BUMP', stats: { fightsWon: 1 } });
  store.dispatchAll(goals.check(s));
  ok(s.goals.done.fight1 !== undefined && s.goals.done.light6 === undefined, 'winning a fight finishes that goal and no other');
  s.stats.fightsWon = 0;
  ok(goals.ladder(s)[0].goals.find((g) => g.goal.id === 'fight1').done, 'a finished goal stays finished');

  const reward = goals.getGoal('fight1').reward;
  const [k, v] = Object.entries(reward).find(([, x]) => typeof x === 'number');
  const before = s.resources[k];
  store.dispatchAll(goals.claim(s, 'fight1'));
  ok(Math.abs(s.resources[k] - before - v) < 1e-6, 'claiming pays', `${v} ${k}`);
  store.dispatchAll(goals.claim(s, 'fight1'));
  ok(Math.abs(s.resources[k] - before - v) < 1e-6, 'once');
  ok(goals.claim(s, 'light6').length === 0, 'and never for something not done');

  // Full stores do not eat a reward, and nothing else is stacked on top of it.
  const full = fresh();
  full.game.runCycles(1);
  const cap = full.s.caps[k];
  full.s.resources[k] = cap;
  full.store.dispatch({ type: 'GOAL_DONE', id: 'fight1' });
  full.store.dispatchAll(goals.claim(full.s, 'fight1'));
  const over = full.s.resources[k];
  full.store.dispatch({ type: 'RESOURCE_DELTA', deltas: { [k]: 5 } });
  const topped = full.s.resources[k];
  full.store.dispatch({ type: 'RESOURCE_DELTA', deltas: { [k]: -5 } });
  ok(over === cap + v && topped === over && full.s.resources[k] === over - 5, 'a reward is paid in full into a full store', `${cap} and ${v} made ${over}`);
  ok(goals.rewardText({ gear: ['plate_harness', 'plate_harness', 'suit_1'] }) === '2 × Plate Harness and an Env-Suit I', 'kit is named in good English', goals.rewardText({ gear: ['plate_harness', 'plate_harness', 'suit_1'] }));

  for (const g of first.goals.slice(0, first.goals.length - 1)) store.dispatch({ type: 'GOAL_DONE', id: g.id });
  ok(goals.openChapters(s).length === 2, 'the next chapter opens with one goal still to do');
  ok(!goals.chapterDone(s, first), 'which does not finish the first');
  for (const g of first.goals) store.dispatch({ type: 'GOAL_DONE', id: g.id });
  store.dispatchAll(goals.check(s));
  const key = goals.chapterKey(first);
  ok(goals.claimable(s).some((c) => c.key === key), 'a whole chapter has its own reward');

  // The gear in a reward arrives, and people wait their turn at the door.
  const guns = Object.keys(s.military.gear).length;
  store.dispatchAll(goals.claim(s, 'light6'));
  ok(Object.keys(s.military.gear).length === guns + (goals.getGoal('light6').reward.gear || []).length && guns >= 0, 'weapons go to the armory');
  store.dispatchAll(decisions.raise(s, 'arrivals', { party: 'loner', n: 0, dirty: false }));
  store.dispatchAll(goals.claim(s, key));
  const paidPeople = CHAPTERS[0].bonus.people;
  ok(!paidPeople || s.goals.guests.length === 1, 'people sent by a reward wait while somebody else is at the door');
  store.dispatchAll(decisions.answer(s, decisions.open(s)[0].id, 'admit'));
  store.dispatchAll(goals.simulateDay(s));
  ok(!paidPeople || (s.goals.guests.length === 0 && decisions.open(s).some((d) => d.kind === 'arrivals')), 'and then they knock');
}

// ---------------------------------------------------------------- the jobs ---
{
  const { store, s } = fresh();
  const day = (n) => { s.clock.day = n; store.dispatchAll(goals.simulateDay(s)); };
  day(0);
  ok(goals.jobs(s).length === 0, 'nobody asks for anything on the first morning');
  for (let d = 1; d <= 4; d++) day(d);
  ok(goals.jobs(s).length === BAL.goals.jobs.slots, 'then there are two jobs at a time', goals.jobs(s).map((j) => j.title).join(', '));
  ok(goals.jobs(s).every((j) => j.have < j.need && j.daysLeft > 0 && goals.rewardText(j.pay) && j.asker), 'each has a size, a deadline, a face and a price');
  ok(new Set(goals.jobs(s).map((j) => j.kind)).size === goals.jobs(s).length, 'and no two the same');

  const old = goals.jobs(s).map((j) => j.id);
  const was = JSON.stringify([s.resources, s.order.value, s.stats]);
  const last = Math.max(...goals.jobs(s).map((j) => j.until));
  for (let d = 5; d <= last; d++) day(d);
  ok(goals.jobs(s).every((j) => !old.includes(j.id)), 'a job nobody did goes away');
  ok(JSON.stringify([s.resources, s.order.value, s.stats]) === was, 'and costs nothing');
  day(last + 1); day(last + 2);
  ok(goals.jobs(s).length === BAL.goals.jobs.slots, 'and somebody asks for something else');

  // One finished by hand, counted from when it was asked.
  store.dispatch({ type: 'GOAL_JOB_ADD', job: { id: 'jobX', kind: 'open', metric: 'opened', base: goals.METRICS.opened(s), need: 1, until: 99, title: 'x', pay: { scrap: 50 }, citizenId: s.citizenIds[0], asker: 'x' } });
  ok(goals.jobs(s).at(-1).have === 0, 'what was done before does not count');
  store.dispatch({ type: 'EXCAVATION_COMPLETE', floor: 4 });
  store.dispatchAll(goals.check(s));
  const scrap = s.resources.scrap;
  store.dispatchAll(goals.claim(s, 'jobX'));
  ok(s.resources.scrap === scrap + 50 && !goals.jobs(s).some((j) => j.id === 'jobX') && s.goals.jobsDone === 1, 'a job done is paid and closed');

  // One paid out of the stores for another silo.
  const friend = Object.values(s.world.silos)[0];
  const rep = friend.reputation || 0;
  store.dispatch({ type: 'GOAL_JOB_ADD', job: { id: 'jobY', kind: 'send', from: 'silo', stock: 'food', send: true, need: 100, until: 99, title: 'y', pay: { parts: 5 }, siloId: friend.id, asker: friend.name } });
  s.resources.food = 90;
  ok(goals.send(s, 'jobY').length === 0, 'nobody can send food they do not have');
  s.resources.food = 150;
  store.dispatchAll(goals.send(s, 'jobY'));
  store.dispatchAll(goals.claim(s, 'jobY'));
  ok(s.resources.food === 50 && (friend.reputation || 0) > rep, 'sending it costs the food and earns the friend');

  // Goods sent are paid for in something else, at a little over their worth.
  const deals = [];
  for (const k of Object.keys(s.resources)) s.resources[k] = 2000;
  s.goals.claimed[goals.chapterKey(CHAPTERS[1])] = 1;
  for (let n = 100; n < 400; n++) {
    s.goals.nextJob = n;
    s.clock.day = n % 150;
    s.goals.jobs = [];
    const j = goals.nextJob(s);
    if (j?.send) deals.push({ ...j, rate: bundleValue(j.pay) / bundleValue({ [j.stock]: j.need }) });
  }
  const odd = deals.filter((j) => j.stock in j.pay || j.rate < 1 || j.rate > 2.2);
  ok(deals.length > 20 && !odd.length, 'goods sent are never paid for in the same goods, nor at three times the price',
    odd.slice(0, 3).map((j) => `${j.need} ${j.stock} for ${JSON.stringify(j.pay)}`).join(' | ') || `${deals.length} jobs, x${Math.min(...deals.map((j) => j.rate)).toFixed(2)} to x${Math.max(...deals.map((j) => j.rate)).toFixed(2)}`);

  s.goals.claimed[goals.chapterKey(CHAPTERS[1])] = 1;
  s.goals.jobs = [];
  for (let d = 60; d < 66; d++) day(d);
  ok(goals.jobs(s).length === BAL.goals.jobs.slotsLater, 'three at a time once other silos ask', `${goals.jobs(s).length}`);
}

// ------------------------------------------------- somebody at the outer door ---
{
  const { store, s } = fresh();
  s.clock.day = 6;
  ok(!goals.simulateDay(s).some((a) => a.type === 'PENDING_RAID'), 'nobody tests a door with no squad behind it');
  store.dispatchAll(formSquad(s));
  for (const c of employableCitizens(s).slice(0, 4)) store.dispatch({ type: 'SQUAD_MEMBER', squadId: s.military.squadIds[0], citizenId: c.id });
  const raids = goals.simulateDay(s).filter((a) => a.type === 'PENDING_RAID');
  ok(raids.length === 1 && raids[0].strength <= 0.2, 'a squad with a fight to win gets a small one', `${raids[0]?.strength}`);
  for (const g of GOALS) if (g.metric === 'fights') s.goals.done[g.id] = 1;
  ok(!goals.simulateDay(s).some((a) => a.type === 'PENDING_RAID'), 'and nobody comes when no goal needs it');
}

{
  // Finishing the first goal opens the Squads panel, and nobody comes to the
  // door on its account while an attack is already on its way.
  const { store, s } = fresh();
  s.goals.done.light6 = 3;
  ok(unlocked(s, 'military'), 'the first goal opens Squads');
  store.dispatchAll(formSquad(s));
  for (const c of employableCitizens(s).slice(0, 4)) store.dispatch({ type: 'SQUAD_MEMBER', squadId: s.military.squadIds[0], citizenId: c.id });
  s.clock.day = 40;
  const comes = () => goals.simulateDay(s).filter((a) => a.type === 'PENDING_RAID').length;
  ok(comes() === 1, 'a goal that wants a fight brings one', `${comes()}`);
  s.rivals.attack = { siloId: 7, day: 42, count: 3, strength: 0.2 };
  ok(comes() === 0, 'but not on top of an attack that has been announced', `${comes()}`);
}

// ------------------------------------------------------------- difficulty ---
{
  const at = (difficulty) => {
    const { store, game, s } = fresh({ difficulty });
    store.dispatchAll(autoAssign(s));
    const worn = () => Object.values(s.silo.rooms).filter(inService).reduce((n, r) => n + r.condition, 0);
    const start = worn();
    game.runCycles(6);
    return { is: s.meta.difficulty, eaten: s.flows.food.out, made: s.flows.food.in, wear: start - worn() };
  };
  const [calm, standard, hard] = ['calm', 'standard', 'hard'].map(at);
  ok(calm.is === 'calm' && hard.is === 'hard' && fresh().s.meta.difficulty === 'standard', 'the choice is kept in the silo');
  ok(calm.eaten < standard.eaten && standard.eaten < hard.eaten, 'people eat more on Hard', [calm, standard, hard].map((x) => x.eaten.toFixed(2)).join(' '));
  ok(calm.made > standard.made && standard.made > hard.made, 'rooms make less', [calm, standard, hard].map((x) => x.made.toFixed(2)).join(' '));
  ok(calm.wear < standard.wear && standard.wear < hard.wear, 'and wear faster', [calm, standard, hard].map((x) => x.wear.toFixed(2)).join(' '));
  ok(DIFFICULTIES.map((d) => d.id).join() === Object.keys(BAL.difficulty).filter((k) => typeof BAL.difficulty[k] === 'object').join(), 'the title offers every difficulty there is');
}

// -------------------------------------------------------------- old saves ---
{
  const { store, game, s } = fresh();
  const old = JSON.parse(JSON.stringify(s));
  delete old.goals;
  delete old.stats.fightsWon;
  old.stats.raidsRepelled = 2;
  const back = migrate(old, 21);
  ok(back.goals && Array.isArray(back.goals.jobs) && back.stats.fightsWon === 2, 'an old silo gets its goals and keeps its fights');
  ok(goals.ladder(back).length === 1 && goals.check(back).length >= 1, 'and is credited for what it has done');
  delete s.goals;
  ok(goals.jobs(s).length === 0 && goals.simulateDay(s).length === 0 && goals.check(s).length === 0 && goals.ladder(s).length === 1, 'a state with no goals at all breaks nothing');
  void store; void game;
}

// --------------------------------------------- a first lesson that is safe ---
for (const seed of [1, 2, 3, 4]) {
  const { store, game, s } = fresh({ seed });
  store.dispatchAll(autoAssign(s));
  store.dispatchAll(leaveOneEmpty(s));
  const empty = Object.values(s.silo.rooms).filter((r) => inService(r) && r.type !== 'residences' && r.type !== 'storage_depot' && !r.staff.length);
  store.dispatchAll(build.startExcavation(s));
  game.runCycles(2);
  const room = lessonRoom(s);
  const lit = () => Object.values(s.silo.rooms).filter((r) => inService(r) && r.powered && r.staff.length).length;
  const { food, water } = s.resources;
  store.dispatchAll(build.repair(s, room.id));
  store.dispatchAll(autoAssign(s));
  const crewed = lit();
  game.runCycles(8);
  ok(empty.length === 1 && !room.found && crewed >= 5 && lit() >= 5 && s.resources.food > food && s.resources.water > water,
    `seed ${seed}: one room is left to crew, and the first restore turns nothing off`, `${empty[0]?.type}, ${room.type}`);
}

// ------------------------------------------------ hints that are true ---
{
  const wrong = [];
  let said = 0;
  for (const g of GOALS) {
    const m = /level (\d+)/i.exec(g.hint || '');
    if (!m) continue;
    const here = manifestFor(+m[1]).map((r) => r.type);
    const about = Object.keys(BAL.rooms ?? {}).concat(['generator_hall', 'laboratory', 'airlock', 'radio_room'])
      .filter((t) => getRoom(t) && (g.hint + g.title).includes(getRoom(t).name));
    if (!about.length) continue;
    said++;
    if (!about.some((t) => here.includes(t))) wrong.push(`${g.id}: ${g.hint}`);
  }
  ok(said >= 4 && !wrong.length, 'a hint that names a level names the right one', wrong.join(' | ') || `${said} hints`);
}

// ------------------------------------------- three chapters in thirty days ---
const SEEDS = (process.env.SEEDS || '7,2024,99').split(',').map(Number);
for (const seed of SEEDS) {
  const { s, seen } = play(seed, +(process.env.DAYS || 30));
  const days = CHAPTERS.slice(0, 3).map((c) => s.goals.done[goals.chapterKey(c)]);
  ok(days.every((d) => d <= 30), `seed ${seed}: chapters 1 to 3 are finished inside thirty days`, days.map((d) => d ?? 'never').join(', '));
  ok(s.citizenIds.length >= 30 && seen.paid >= 3, '  and it is a silo doing well', `${s.citizenIds.length} people, ${seen.paid} jobs paid`);
  if (process.env.VERBOSE) console.log(seed, JSON.stringify(s.goals.done), 'jobs', [...seen.jobs].join(','), 'deaths', JSON.stringify(s.stats.causes));
}

// ------------------------------------------- the first ten minutes, by hand ---
if (!process.env.NO_BROWSER) await byHand();

async function byHand() {
  const PORT = Number(process.env.PORT || await freePort());
  const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
  const server = spawn(process.execPath, [join(root, 'tools/serve.mjs'), '--root', root], { env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r) => server.stdout.once('data', r));
  const browser = await chromium.launch({ executablePath: browserPath(), args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    const ask = (f, a) => page.evaluate(f, a);
    const open = async () => {
      await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'load' });
      await page.waitForSelector('#title-primary:not([disabled])');
    };

    await open();
    ok(await page.locator('.title-diff-row').count() === 3, 'a new player is asked how hard');
    ok(await ask(() => window.DEEPWATER?.autosave.timer == null), 'nothing is saved while the title is up');
    await page.touchscreen.tap(190, 330);
    await page.waitForTimeout(150);
    ok(await page.locator('#title').count() === 1, 'and a stray tap does not answer for them');
    await page.tap('[data-difficulty="hard"]');
    await page.tap('#title-primary');
    await page.waitForSelector('.cold-open');
    ok(await ask(() => window.DEEPWATER.store.state.meta.difficulty) === 'hard', 'the silo starts on the difficulty picked');
    await takeTheDesk(page, (sel) => page.tap(sel));

    const at = await guide(page);
    ok(TUTORIAL.every((t, i) => at.steps.includes(i)), 'the guide goes through every step on real taps', at.steps.join(' '));
    ok(at.end === -1, 'and ends', `step ${at.end}`);
    const after = await ask(() => {
      const { store, game } = window.DEEPWATER;
      const s = store.state;
      return {
        cycle: s.clock.cycle, held: [...game.loop.holders], speed: game.loop.speed, people: s.citizenIds.length,
        lit: Object.values(s.silo.rooms).filter((r) => r.floor === 4 && !r.found).length,
        idle: Object.values(s.silo.rooms).filter((r) => r.type === 'recycling' && !r.staff.length && !r.found).length,
        on: Object.values(s.silo.rooms).some((r) => r.floor === 4 && r.powered),
        crates: s.stats.crates || 0,
        chip: document.getElementById('goal-chip').getBoundingClientRect().height,
        saving: window.DEEPWATER.autosave.timer != null,
      };
    });
    ok(after.lit === 1 && after.idle === 0 && after.people === BAL.citizens.startPopulation + sleepersOn(4) && after.on && after.crates === 1, 'a level is lit, a room is crewed, whoever slept there is up and a crate is in the stores', JSON.stringify(after));
    ok(after.cycle <= 4 && !after.held.length && after.speed === 1, 'the clock stood still for the reading and runs now', `shift ${after.cycle}`);
    ok(after.chip >= 40, 'the goal chip is big enough to hit', `${after.chip}px`);
    ok(after.saving, 'and the silo is being saved');

    // ---- another silo, over this one ----
    const seed = await ask(async () => {
      const { game, autosave, store } = window.DEEPWATER;
      game.battleHandler = null;
      game.runDays?.(4) ?? game.loop.runCycles(32);
      await autosave.saveNow();
      return store.state.meta.seed;
    });
    await open();
    ok(/continue/i.test(await page.textContent('#title-primary')), 'the title offers the silo back');
    await page.tap('#title-new');
    ok(await page.locator('.title-confirm').count() === 1 && await page.locator('.title-diff-row').count() === 3, 'a new one asks before it replaces the old, and how hard');
    await page.getByText('Keep it').tap();
    ok(await page.locator('.title-confirm').count() === 0 && await page.locator('#title').count() === 1, 'and can be told no');
    await page.tap('#title-new');
    await page.tap('[data-difficulty="calm"]');
    await page.getByText('Replace it').tap();
    await page.waitForSelector('.cold-open');
    const clean = await ask(() => {
      const { store, game, shell } = window.DEEPWATER;
      const before = { tick: game.loop.tick, changes: shell.changes.length, open: store.state.decisions.open.length, cards: document.getElementById('inbox').children.length };
      game.loop.runCycles(1);
      const s = store.state;
      return { ...before, day: s.clock.day, cycle: s.clock.cycle, seed: s.meta.seed, difficulty: s.meta.difficulty, floors: s.silo.floors.filter((f) => f.excavated).length };
    });
    ok(clean.tick < 5 && clean.day === 0 && clean.cycle === 1, 'the new silo starts on its own first morning', `tick ${clean.tick}, day ${clean.day}`);
    ok(clean.seed !== seed && clean.difficulty === 'calm' && clean.floors === BAL.silo.startExcavatedFloors, 'and is a different one, as easy as it was asked to be');
    ok(!clean.changes && !clean.open && !clean.cards, 'with nothing of the last one on the screen');

    // Look into a room while the dig is being sped up. The clock used to go on
    // at twelve times behind the window, with the guide hidden.
    await takeTheDesk(page, (sel) => page.tap(sel));
    await guide(page, 2);
    const fast = await ask(() => window.DEEPWATER.game.loop.speed);
    await page.waitForTimeout(450); // the view is still on its way to the dig
    const room = await ask(() => {
      const { renderer: r, store } = window.DEEPWATER;
      const c = r.canvas.getBoundingClientRect();
      // Any lit room with a bay of it on the screen and nothing over it.
      return Object.values(store.state.silo.rooms).filter((x) => !x.found)
        .flatMap((x) => Array.from({ length: x.width }, (_, i) => ({ x: c.left + r.screenX((x.slot + i + 0.5) * 64), y: c.top + r.screenY((x.floor - 0.5) * 48) })))
        .find((q) => q.x > c.left + 16 && q.y > c.top + 16 && document.elementFromPoint(q.x, q.y) === r.canvas);
    });
    await page.touchscreen.tap(room.x, room.y);
    await page.waitForSelector('.modal');
    await page.waitForTimeout(250);
    const behind = await ask(() => ({ speed: window.DEEPWATER.game.loop.speed, held: window.DEEPWATER.game.loop.holders.has('guide'), says: document.querySelector('.tut-copy').textContent }));
    ok(fast > 1 && behind.speed === 1 && behind.held && /close/i.test(behind.says), 'the clock stops for a room opened in the middle of the dig', `${fast}x to ${behind.speed}x, "${behind.says}"`);
    ok((await guide(page)).end === -1, 'and the guide shows the way out and carries on');
    ok(!errors.length, 'no errors on the page', errors[0]);
  } catch (err) {
    ok(false, 'the first ten minutes can be played', err.message.split('\n')[0]);
  } finally {
    await browser.close();
    server.kill();
  }
}

/** Do what the ring points at until the guide is over. */
async function guide(page, stopAt = -1) {
  const steps = [];
  const look = () => page.evaluate(() => {
    const step = window.DEEPWATER.store.state.flags.tutorialStep;
    const answer = [...document.querySelectorAll('.decision-option')].find((b) => !b.disabled);
    // A ring round a whole sheet or the whole order bar is about the button on it.
    const ring = document.querySelector('.tut-spot:not(.off)');
    const button = document.querySelector('.modal-foot .primary') || document.querySelector('.modal-foot .btn') ||
      (ring?.getBoundingClientRect().bottom < 130 && document.querySelector('#directive .act-btn'));
    const target = answer || document.querySelector('.goal-board .goal-close') || button || ring;
    const box = document.getElementById('tutorial-root').hidden && !answer && !document.querySelector('.goal-board') ? null : target?.getBoundingClientRect();
    return { step, box: box && box.width ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : null };
  });
  const until = Date.now() + 20000;
  while (Date.now() < until) {
    const { step, box } = await look();
    if (step === stopAt || step === -1) return { steps, end: step };
    if (Number.isInteger(step) && !steps.includes(step)) steps.push(step);
    if (box) await page.touchscreen.tap(box.x, box.y);
    await page.waitForTimeout(220);
  }
  return { steps, end: (await look()).step };
}

console.log(failed ? `\n${failed} failed` : '\nall ok');
process.exit(failed ? 1 : 0);
