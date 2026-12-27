#!/usr/bin/env node
/**
 * rivals.mjs — the other silos as opponents: they grow, they announce, they
 * attack, they can be hit first, and there is a table to be on.
 *
 * Run: node test/rivals.mjs
 */

import { Store } from '../src/core/store.js';
import { registerCoreReducers } from '../src/core/reducers.js';
import { createNewGame, placeRoom } from '../src/core/newgame.js';
import { Game } from '../src/core/game.js';
import { on } from '../src/core/events.js';
import { streamFor } from '../src/core/rng.js';
import { autoAssign } from '../src/sim/jobs.js';
import { BAL } from '../src/config/balance.js';
import { PLAYER_SILO_ID } from '../src/data/silos.js';
import { RAIDERS } from '../src/data/encounters.js';
import { RIVAL_DECISIONS } from '../src/data/rivalDecisions.js';
import * as world from '../src/sim/world.js';
import * as rivals from '../src/sim/rivals.js';
import * as raid from '../src/sim/raid.js';
import * as sorties from '../src/sim/sorties.js';
import * as decisions from '../src/sim/decisions.js';
import * as diplomacy from '../src/sim/diplomacy.js';
import { resolveExpedition, riskPreview } from '../src/sim/expedition.js';

const failures = [];
const check = (pass, text, detail = '') => {
  console.log(`  ${pass ? 'ok   ' : 'FAIL '} ${text}${pass || !detail ? '' : ` (${detail})`}`);
  if (!pass) failures.push(text);
};

registerCoreReducers();
const SEEDS = [1, 2, 3, 0xbeef];
const fresh = (seed = 7, opts = {}) => {
  const store = new Store(createNewGame({ seed, ...opts }));
  store.silent = true;
  store.dispatchAll(autoAssign(store.state));
  return store;
};
const day = (game, n = 1) => { for (let i = 0; i < n * BAL.time.TICKS_PER_CYCLE * BAL.time.CYCLES_PER_DAY; i++) game.loop.stepOneTick(); };
const war = (s) => (s.treaties || []).some((t) => t.kind === 'war' && t.with !== PLAYER_SILO_ID);

/** A working room on a dug floor of its own. */
function room(s, type, level = 1) {
  const floor = s.silo.floors.findIndex((f, i) => i >= 40 && f.slots.every((x) => x == null));
  s.silo.floors[floor].excavated = true;
  return placeRoom(s, { type, floor: floor + 1, slot: 0, level, strict: true });
}

/** An airlock and a first watch, the least a sortie needs. */
function withDoor(store) {
  const s = store.state;
  room(s, 'airlock');
  store.dispatchAll(rivals.raiseWatch(s));
  store.dispatchAll(sorties.simulateDay(s));
  return s.military.squadIds[0];
}

console.log('\nrivals grow and fight each other');
{
  const store = fresh(3);
  const s = store.state;
  const start = Object.fromEntries(Object.values(s.world.silos).map((x) => [x.id, { ...x.power, holdings: x.holdings }]));
  let longest = 0; let wars = 0; let moved = 0;
  for (let d = 1; d <= 200; d++) {
    s.clock.day = d;
    const acts = world.simulateDay(s);
    wars += acts.filter((a) => a.type === 'WORLD_WAR').length;
    const had = Object.fromEntries(Object.values(s.world.silos).map((x) => [x.id, x.holdings]));
    const quiet = !acts.some((a) => a.type === 'WORLD_PEACE');
    store.dispatchAll(acts);
    for (const x of Object.values(s.world.silos)) {
      if (quiet && x.holdings > had[x.id]) moved++;
      for (const t of x.treaties || []) if (t.kind === 'war') longest = Math.max(longest, d - t.since);
    }
    if (d === 40) {
      const arms = (id) => s.world.silos[id].power.military - start[id].military;
      check(arms(5) > 5, 'the Anvil arms itself in forty days', `+${arms(5).toFixed(1)}`);
      check(arms(5) > arms(6) * 1.5, 'and a warlike silo arms faster than a farming one', `${arms(5).toFixed(1)} against ${arms(6).toFixed(1)}`);
      check(s.world.silos[2].power.economy > start[2].economy + 2, 'a merchant silo gets richer');
    }
  }
  check(wars >= 3, `they go to war with each other: ${wars} wars in 200 days`);
  check(moved > 0, `and outposts change hands while they last: ${moved}`);
  check(longest <= BAL.rivals.warDays[1] + 1, `no war lasts for ever: the longest ran ${longest} days`);
}

console.log('\nthe first attack');
for (const seed of SEEDS) {
  const store = fresh(seed);
  const s = store.state;
  const game = new Game(store);
  let told = null; let fought = null;
  for (let d = 1; d <= 7 && !fought; d++) {
    const had = s.rivals.attack;
    day(game);
    if (s.rivals.attack && !told) told = { on: d, ...s.rivals.attack };
    if (had && !s.rivals.attack) fought = { on: d, won: (s.stats.raidsRepelled || 0) > 0 };
  }
  const asked = s.decisions.answered?.raid_warning || s.decisions.open.some((x) => x.kind === 'raid_warning') || told;
  check(asked && told?.day - told?.on >= 2, `seed ${seed}: announced on day ${told?.on} for day ${told?.day}`);
  check(fought && fought.on >= 5 && fought.on <= 6 && told.count >= 2 && told.count <= 3,
    `seed ${seed}: ${told?.count} people on day ${fought?.on}`);
  check(fought?.won, `seed ${seed}: untrained volunteers turn them back, with nothing pressed`);
}

console.log('\nhow many come');
{
  const s = fresh(7).state;
  const anvil = s.world.silos[5];
  const small = rivals.forceOf(s, anvil, { day: 60 });
  while (s.citizenIds.length < BAL.rivals.force.people) s.citizenIds.push(s.citizenIds[0]);
  check(small < rivals.forceOf(s, anvil, { day: 60 }) * 0.6, 'twenty people are not worth an army');
  const power = (d) => { const p = rivals.partyOf(rivals.forceOf(s, anvil, { day: d })); return RAIDERS[p.band].power * p.count; };
  check(power(60) >= power(5) * 4, `day 60 is an assault and day 5 is not: ${power(60)} against ${power(5)}`);
  const poor = rivals.forceOf(s, anvil, { day: 30 });
  for (let i = 0; i < 20; i++) room(s, 'storage_depot');
  const rich = rivals.forceOf(s, anvil, { day: 30 });
  check(rich > poor * 1.15, 'a richer silo draws a bigger party', `${rich.toFixed(0)} against ${poor.toFixed(0)}`);
  s.meta.difficulty = 'easy';
  const easy = rivals.forceOf(s, anvil, { day: 30 });
  s.meta.difficulty = 'hard';
  check(rivals.forceOf(s, anvil, { day: 30 }) > easy * 1.2, 'and difficulty scales it');
  for (const force of [10, 60, 200, 500]) {
    const p = rivals.partyOf(force);
    check(raid.raiderBandFor(p.strength).id === RAIDERS[p.band].id, `a force of ${force} is the band it says: ${p.count} ${RAIDERS[p.band].name}`);
  }
  const who = (st) => rivals.enemies(st, 60).map((e) => e.silo.id);
  check(new Set(who(s)).size >= 4, `more than two silos may come: ${who(s).length} of them`);
  const [first] = who(s);
  s.world.silos[first].treaties.push({ kind: 'nap', with: PLAYER_SILO_ID, since: 0 });
  check(!who(s).includes(first), 'but never one you have a pact with');
}

console.log('\nwhat to do about it');
{
  const make = (seed = 7) => {
    const store = fresh(seed);
    const s = store.state;
    s.clock.day = 10;
    store.dispatchAll(rivals.announce(s, s.world.silos[10], { band: 0, count: 3, strength: 0.125 }, 13));
    return { store, s, q: s.decisions.open.find((x) => x.kind === 'raid_warning') };
  };
  {
    const { store, s, q } = make();
    const opts = Object.fromEntries(decisions.describe(s, q).options.map((o) => [o.id, o]));
    check(opts.ready && opts.strike && opts.pay, 'the card offers make ready, strike first and pay');
    check(/Airlock/.test(opts.strike.blocked || ''), 'striking without an airlock says why not');
    check(rivals.attackOn(s).text === `${s.world.silos[10].name} attacks in 3 days, about 3 people`, `the countdown reads: ${rivals.attackOn(s).text}`);
    const scrap = s.resources.scrap;
    const price = rivals.priceOf(s, s.rivals.attack);
    store.dispatchAll(decisions.answer(s, q.id, 'pay'));
    check(!s.rivals.attack && s.resources.scrap === scrap - price.scrap, `paying ${price.scrap} scrap calls it off`);
    check(s.rivals.nextRaidDay > 13, 'and buys some days');
    check(rivals.priceOf(s, { band: 0, count: 3 }).scrap > price.scrap, 'and costs more next time');
  }
  {
    const { store, s, q } = make();
    const none = raid.forecast(s, s.rivals.attack);
    store.dispatchAll(decisions.answer(s, q.id, 'ready'));
    const set = raid.forecast(s, s.rivals.attack);
    check(none.defenders === 0 && set.defenders >= 4 && set.ratio > 1.3, `making ready puts ${set.defenders} at the door, odds ${set.ratio.toFixed(1)}`);
    const vital = (id) => { const r = s.silo.rooms[s.citizens[id].job?.roomId]; return r?.powered && /generator|water|air_/.test(r.type); };
    const same = s.citizenIds.map((id) => s.citizens[id]).filter((c) => c.age >= 16 && c.age <= 60);
    for (const c of same) Object.assign(c, { skills: { ...c.skills, combat: 10 }, stats: { ...c.stats, str: 5, agi: 5 }, health: 90 });
    check(same.filter((c) => !vital(c.id)).length >= 4 && !raid.defenders(s).some(vital), 'between equals, nobody is taken off power, air or water');
    const [hurt] = raid.defenders(s);
    s.citizens[hurt].health = 60;
    check(!raid.defenders(s).includes(hurt), 'and the wounded are left to mend');
  }
  {
    const { store, s, q } = make();
    const sq = withDoor(store);
    const opt = decisions.describe(s, q).options.find((o) => o.id === 'strike');
    check(sq && !opt.blocked, 'with an airlock and a watch, striking is open');
    store.dispatchAll(decisions.answer(s, q.id, 'strike'));
    const fight = sorties.nextFight(s);
    check(fight?.enemy.count === 3 && fight.battleId, 'and it is a fight against that same party');
    const lost = structuredClone(s);
    const win = { outcome: { key: 'victory', win: true, loot: 1 }, loot: 1, casualties: [], injuries: [], gearLost: [], log: [], captured: [], enemyKilled: 2 };
    store.dispatchAll(sorties.settleFight(s, fight, win));
    check(!s.rivals.attack && !sorties.nextFight(s), 'winning it calls the attack off');
    const st2 = new Store(lost); st2.silent = true;
    st2.dispatchAll(sorties.settleFight(st2.state, sorties.nextFight(st2.state), { ...win, outcome: { key: 'defeat', win: false }, loot: 0, enemyKilled: 1 }));
    check(st2.state.rivals.attack?.count === 2, 'losing it still thins them out');
  }
}

console.log('\nafterwards');
{
  // The same raid settled three ways, straight through the reducers.
  const settle = (win, dead, scrap = 500) => {
    const store = fresh(7);
    const s = store.state;
    s.clock.day = 20;
    s.resources.scrap = scrap;
    s.rivals = { ...s.rivals, count: 3, attack: { siloId: 10, day: 20, band: 0, count: 4, strength: 0.125, ready: true } };
    s.world.pendingRaid = { siloId: 10, strength: 0.125, count: 4, day: 19 };
    const fight = raid.raidFight(s);
    store.dispatchAll(raid.settleRaid(s, fight, {
      outcome: { key: win ? 'victory' : 'defeat', name: win ? 'Victory' : 'Defeat', win }, loot: win ? 1 : 0, log: [], captured: [], gearLost: [],
      casualties: s.citizenIds.slice(-dead || s.citizenIds.length), injuries: [], enemyKilled: 3,
    }));
    return s;
  };
  const clean = settle(true, 0);
  const costly = settle(true, 1);
  const lost = settle(false, 1);
  check(clean.resources.scrap > 500 && !clean.world.pendingRaid && !clean.rivals.attack, `a raid turned back leaves scrap behind: +${clean.resources.scrap - 500}`);
  check(lost.resources.scrap < 450, `and one that gets in takes it: ${lost.resources.scrap - 500}`);
  check(settle(false, 1, 40).resources.scrap === 40, 'but never the last of the repair stock');
  check(clean.rivals.nerve > 1 && costly.rivals.nerve < 1 && lost.rivals.nerve < costly.rivals.nerve, 'they come stronger only after a clean win, and weaker after a loss');
  check(lost.rivals.nextRaidDay > clean.rivals.nextRaidDay + 3, `and stay away longer once they have been in: day ${lost.rivals.nextRaidDay} against ${clean.rivals.nextRaidDay}`);
  const s = fresh(7).state;
  s.citizenIds.length = BAL.rivals.leaveAloneUnder - 1;
  Object.assign(s.rivals, { count: 1, nextRaidDay: 0 });
  check(!rivals.simulateDay(s).some((a) => a.patch?.attack), 'nobody raids a silo with almost nobody in it');
}

console.log('\nthe door');
{
  const store = fresh(7);
  const s = store.state;
  withDoor(store);
  const what = { band: 1, count: 5, strength: 0.4 };
  let last = raid.forecast(s, what).ratio;
  for (const type of ['armory', 'training_yard', 'sheriffs_office']) {
    room(s, type);
    const now = raid.forecast(s, what).ratio;
    const line = raid.doorReport(s).find((r) => r.id === type);
    check(now > last * 1.02 && line.on && /^\+\d+%$/.test(line.value), `${line.label} helps and says so: ${line.value}`, `${last.toFixed(2)} to ${now.toFixed(2)}`);
    last = now;
  }
  const people = raid.forecast(s, what).defenders;
  room(s, 'barracks');
  check(raid.forecast(s, what).defenders === people + BAL.raid.defence.reservesPerBarracksLevel, 'a barracks turns out two more people');
  check(raid.forecast(s, what).ratio > last, 'and the odds follow');
  const dark = Object.values(s.silo.rooms).find((r) => r.type === 'armory');
  const share = raid.siloDefence(s).share;
  dark.found = true;
  check(raid.siloDefence(s).share < share, 'a room that is not in service adds nothing');
}

console.log('\nsorties');
{
  const store = fresh(7);
  const s = store.state;
  s.clock.day = 6;
  check(sorties.canSend(s).need === 'airlock', 'no airlock, no sortie');
  const sq = withDoor(store);
  const list = sorties.targets(s);
  check(list.length >= 3 && list.length <= 5, `${list.length} targets on offer`);
  const easy = list.find((t) => t.kind === 'convoy' && sorties.chances(s, t, sq).tone === 'good');
  check(easy, 'one of them is a convoy a first watch can take');
  const sum = (kind) => { let force = 0, loot = 0; for (let i = 0; i < 40; i++) { const t = sorties.makeTarget(s, s.world.silos[10], kind, streamFor(1, 'x', kind, i)); force += RAIDERS[t.band].power * t.count; loot += diplomacy.bundleValue(t.loot); } return { force, loot }; };
  const [soft, hard] = [sum('convoy'), sum('outpost')];
  check(hard.force > soft.force * 1.2 && hard.loot > soft.loot * 1.5, 'an outpost is harder than a convoy and worth more');
  const victim = s.world.silos[easy.siloId];
  const before = { scrap: s.resources.scrap, rep: victim.reputation, rad: s.citizens[s.military.squads[sq].members[0]].radiation };
  store.dispatchAll(sorties.send(s, easy, sq));
  check(!sorties.targets(s).some((t) => t.id === easy.id), 'a target is only there once');
  new Game(store).fightUnwatched();
  check(s.resources.scrap > before.scrap, `it brings home stores: +${Math.round(s.resources.scrap - before.scrap)} scrap`);
  check(victim.reputation < before.rep && victim.heat > 0, 'and makes an enemy');
  check((s.citizens[s.military.squads[sq].members[0]]?.radiation ?? 99) > before.rad, 'and costs a dose');
  check(sorties.canSend(s, sq).ok === false, 'one sortie a day for a squad');
  s.clock.day = 7;
  check(sorties.canSend(s, sq).ok, 'and again tomorrow');
  const old = sorties.targets(s).map((t) => t.id);
  for (let d = 8; d <= 20; d++) { s.clock.day = d; store.dispatchAll(sorties.simulateDay(s)); }
  check(sorties.targets(s).length >= 3 && !sorties.targets(s).some((t) => old.includes(t.id)), 'targets are replaced every few days');
  const friend = s.world.silos[sorties.targets(s)[0].siloId];
  friend.treaties.push({ kind: 'nap', with: PLAYER_SILO_ID, since: 20 });
  check(!sorties.targets(s).some((t) => t.siloId === friend.id), 'nobody you have a pact with is a target');
}

console.log('\nthe league');
{
  const store = fresh(7);
  const s = store.state;
  const rows = world.league(s);
  check(rows.filter((r) => r.me).length === 1 && rows.length >= 15, `${rows.length} silos and you`);
  check(rows.filter((r) => !r.fallen).every((r, i, a) => !i || a[i - 1].strength >= r.strength), 'in order of strength');
  s.rivals.count = 1;
  store.dispatchAll(rivals.simulateDay(s));
  const said = [];
  on('alert', (a) => said.push(a.text));
  store.silent = false;
  const weak = s.world.silos[rows.filter((r) => !r.fallen && !r.me).at(-1).id];
  weak.power = { military: 0, economy: 0, population: 0, science: 0, stability: 60 };
  store.dispatchAll(rivals.simulateDay(s));
  check(said.some((t) => /You have passed/.test(t)), 'passing a silo is said out loud', said.join('; '));
  s.clock.day += BAL.rivals.newsEveryDays;
  weak.power = { military: 90, economy: 90, population: 90, science: 90, stability: 60 };
  weak.known = true;
  store.dispatchAll(rivals.simulateDay(s));
  check(said.some((t) => t.startsWith(`${weak.name} has overtaken you`)), 'and so is being overtaken');
  weak.status = 'collapsed';
  store.dispatchAll(rivals.simulateDay(s));
  check(said.some((t) => t.startsWith(`${weak.name} has fallen`)), 'and a silo above you falling');
  store.silent = true;

  const t = fresh(7).state;
  const lit = world.playerPower(t);
  for (let i = 0; i < 10; i++) room(t, 'storage_depot').found = true;
  check(world.playerPower(t).economy === lit.economy, 'dark rooms do not count towards your strength');
}

console.log('\ndiplomacy');
{
  const store = fresh(7);
  const s = store.state;
  store.dispatch({ type: 'RADIO_TIER', tier: 4 });
  const silo = s.world.silos[6];
  Object.assign(silo, { contact: 'radio', known: true });
  const rep = silo.reputation;
  for (let i = 0; i < 30; i++) store.dispatchAll(diplomacy.perform(s, 6, 'share_intel'));
  check(silo.reputation === rep, 'nothing found, nothing to share');
  s.stats.intel = 20;
  for (let i = 0; i < 30; i++) store.dispatchAll(diplomacy.perform(s, 6, 'share_intel'));
  check(s.stats.intel === 19 && silo.reputation - rep <= BAL.diplomacy.maxReputationPerDay, 'one piece of intel, one answer a day');
  check(/answered/.test(diplomacy.refusal(s, silo, 'share_intel') || ''), 'and the panel is told why');
  s.resources.scrap = 5000;
  for (let i = 0; i < 20; i++) store.dispatchAll(diplomacy.perform(s, 6, 'gift', { give: { scrap: 200 } }));
  for (let i = 0; i < 5; i++) store.dispatchAll(diplomacy.perform(s, 6, 'alliance'));
  check(!diplomacy.hasTreaty(silo, 'alliance', PLAYER_SILO_ID), 'no alliance on the first day, whatever you send');
  check(diplomacy.perform(s, 2, 'trade', { give: { scrap: 10 }, want: { meds: 90 } }).length === 0, 'nobody hands over far more than they get');

  silo.treaties = [{ kind: 'nap', with: PLAYER_SILO_ID, since: 0 }, { kind: 'trade_agreement', with: PLAYER_SILO_ID, since: 0 }];
  store.dispatchAll(diplomacy.perform(s, 6, 'war'));
  check(silo.treaties.length === 1 && diplomacy.hasTreaty(silo, 'war', PLAYER_SILO_ID), 'declaring war voids every pact with them');
  let ended = null;
  for (let d = 1; d <= 90 && !ended; d++) {
    s.clock.day = d;
    s.rivals = { ...s.rivals, attack: null, nextRaidDay: 999 };
    store.dispatchAll(rivals.simulateDay(s));
    if (!diplomacy.hasTreaty(silo, 'war', PLAYER_SILO_ID)) ended = d;
  }
  check(ended && ended <= BAL.rivals.warFizzlesAfterDays + 1, `a war nobody fights ends by itself, on day ${ended}`);

  const two = Object.values(s.world.silos).filter((x) => x.status !== 'collapsed' && x.id !== 6).slice(0, 2);
  two[0].treaties = [{ kind: 'war', with: two[1].id, since: 0 }];
  check(war(two[0]) && !diplomacy.hasTreaty(two[0], 'war', PLAYER_SILO_ID), 'a war between two others is not yours');
}
{
  // A call to arms and the tithe are questions with consequences.
  const store = fresh(7);
  const s = store.state;
  const ally = s.world.silos[6];
  const promise = () => { ally.treaties = [{ kind: 'alliance', with: PLAYER_SILO_ID, since: 0 }]; ally.reputation = 60; };
  promise();
  store.dispatchAll(decisions.raise(s, 'call_to_arms', { siloId: 6 }));
  s.clock.day += BAL.rivals.callDays + 1;
  store.dispatchAll(decisions.simulateDay(s));
  check(!ally.treaties.length && ally.reputation <= 25, 'ignoring a call to arms ends the alliance');
  promise();
  withDoor(store);
  store.dispatchAll(decisions.raise(s, 'call_to_arms', { siloId: 6 }));
  const q = s.decisions.open.find((x) => x.kind === 'call_to_arms');
  store.dispatchAll(decisions.answer(s, q.id, 'go'));
  check(sorties.nextFight(s)?.order.kind === 'aid', 'answering it is a real fight');
  new Game(store).fightUnwatched();
  check(ally.treaties.length === 1 && ally.reputation > 60, 'and they are grateful');

  s.flags.crises = { anvil_ultimatum: 1 };
  s.rivals = { ...s.rivals, attack: null, titheDay: s.clock.day, count: 3, nextRaidDay: 999 };
  s.world.silos[5].treaties = [];
  store.dispatchAll(rivals.simulateDay(s));
  const t = s.decisions.open.find((x) => x.kind === 'tithe');
  check(t, 'the Anvil sends for its tithe');
  store.dispatchAll(decisions.answer(s, t.id, 'refuse'));
  check(s.rivals.attack?.siloId === 5, 'and refusing brings the Anvil');
}

console.log('\nexpeditions and squads');
{
  let wiped = 0; let carried = 0;
  for (let i = 1; i <= 160; i++) {
    const s = fresh(900 + (i % 4)).state;
    const ids = s.citizenIds.filter((id) => s.citizens[id].age >= 20).slice(0, 2);
    const out = resolveExpedition(s, { id: i, band: 'deep', purpose: 'salvage', launchDay: 0, returnDay: 5, roster: ids, leaderId: ids[0] });
    if (out.survivors?.length !== 0) continue;
    wiped++;
    const home = out.actions.find((a) => a.type === 'EXPEDITION_RESOLVE');
    if (Object.keys(home.loot).length || Object.keys(home.artifacts).length || home.recruits.length ||
      out.actions.some((a) => a.type === 'GEAR_CRAFT' || a.type === 'RESOURCE_DELTA')) carried++;
  }
  check(wiped > 10 && carried === 0, `a party that never came back brings nothing: ${wiped} of them`, `${carried} did`);

  const store = fresh(7);
  const s = store.state;
  const sq = withDoor(store);
  const bare = riskPreview(s, sq, 'near').ratioRange[0];
  const ids = s.military.squads[sq].members.slice();
  for (const id of ids) {
    const gearId = String(s.military.nextGearId);
    store.dispatch({ type: 'GEAR_CRAFT', item: 'service_rifle', loot: true });
    store.dispatch({ type: 'GEAR_ASSIGN', gearId, citizenId: id, slot: 'weapon' });
  }
  check(riskPreview(s, sq, 'near').ratioRange[0] > bare * 1.2, 'the expedition forecast can see weapons');
  store.dispatch({ type: 'SQUAD_MEMBER', squadId: sq, citizenId: ids[3], remove: true });
  check(!s.citizens[ids[3]].gear.weapon, 'standing somebody down puts the kit back on the rack');
  s.citizens[ids[2]].status = 'dead';
  store.dispatch({ type: 'SQUAD_MEMBER', squadId: sq, citizenId: ids[3] });
  check(!s.military.squads[sq].members.includes(ids[2]), 'nobody dead holds a place');
  store.dispatch({ type: 'SQUAD_DISBAND', id: sq });
  check(Object.values(s.military.gear).filter((g) => g.assignedTo === ids[0]).length === 0, 'and disbanding does the same for everybody');
}

console.log('\nthe words');
{
  const store = fresh(7);
  const s = store.state;
  store.dispatchAll(rivals.announce(s, s.world.silos[10], { band: 0, count: 3, strength: 0.125 }, 5));
  const bad = [];
  for (const [kind, data] of [['raid_warning', { siloId: 10, count: 3 }], ['tithe', { siloId: 5, cost: { scrap: 10 } }], ['call_to_arms', { siloId: 18 }]]) {
    const q = decisions.describe(s, { id: 1, kind, data, due: 9 });
    if (q.title.length >= 30) bad.push(`${kind} title is ${q.title.length} long`);
    if (JSON.stringify(q).includes('\u2014')) bad.push(`${kind} has an em dash`);
    if (!RIVAL_DECISIONS[kind].lapse) bad.push(`${kind} never lapses`);
  }
  check(!bad.length, 'titles fit and read plainly', bad.join(', '));
}

console.log(failures.length ? `\n  ${failures.length} failure(s)\n` : '\n  PASS: rivals\n');
process.exit(failures.length ? 1 : 0);
