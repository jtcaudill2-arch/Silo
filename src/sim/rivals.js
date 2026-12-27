/**
 * rivals.js — the other silos as opponents: who comes for you, when, with how
 * many, and where you stand among them. How they grow is in sim/world.js; the
 * fight at the door is sim/raid.js.
 *
 * One attack at a time, and always announced: `state.rivals.attack` is made
 * days ahead, shown as a countdown, and only becomes a raid the day before.
 */

import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { PLAYER_SILO_ID } from '../data/silos.js';
import { RAIDERS } from '../data/encounters.js';
import { raise } from './decisions.js';
import { forecast as raidForecast } from './raid.js';
import { dial } from './difficulty.js';
import { league, playerPower } from './world.js';
import { hasTreaty } from './diplomacy.js';
import { enlist, formSquad, squadMembers, unassignedGear, volunteers } from './military.js';

const V = BAL.rivals;

const of = (state) => state.rivals || {};
const ordinal = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const pact = (silo) => ['nap', 'defense', 'alliance'].some((k) => hasTreaty(silo, k, PLAYER_SILO_ID));
const ANVIL = 5;
/** She has been paid to stay at home, and nobody has gone to war since. */
const quiet = (state, silo, day = state.clock.day) =>
  silo.id === ANVIL && day < (of(state).quietUntil ?? 0) && !hasTreaty(silo, 'war', PLAYER_SILO_ID);

// ------------------------------------------------------------- who comes ---

/** How far a silo is, in the only distance this world has. */
export const distance = (silo) => Math.abs(silo.id - PLAYER_SILO_ID);

export function inReach(silo, day) {
  return distance(silo) <= V.reach + day * V.reachPerDay;
}

/** Could this silo send anybody at all: standing, its own master, and not sworn or paid to leave you alone. */
export function mayCome(state, silo, day = state.clock.day) {
  return !!silo && silo.status !== 'collapsed' && silo.status !== 'unknown' && silo.contact !== 'satellite' &&
    !pact(silo) && !quiet(state, silo, day);
}

/** Silos sworn to come when you are attacked, and still able to. */
export function allies(state) {
  return Object.values(state.world.silos).filter((s) => s.status !== 'collapsed' && s.contact !== 'satellite' &&
    ['defense', 'alliance'].some((k) => hasTreaty(s, k, PLAYER_SILO_ID)));
}

/**
 * Every silo that might attack you, and how badly each wants to. Aggression is
 * the rate, not the gate: a peaceful silo you have wronged comes too.
 */
export function enemies(state, day = state.clock.day) {
  const out = [];
  for (const silo of Object.values(state.world.silos)) {
    if (!mayCome(state, silo, day) || !inReach(silo, day)) continue;
    const aggression = silo.disposition?.aggression || 0;
    const war = hasTreaty(silo, 'war', PLAYER_SILO_ID);
    const grudge = silo.reputation < V.grudgeReputation;
    let want = (war ? 3 : 0) + (grudge ? 1 + (V.grudgeReputation - silo.reputation) / 40 : 0) + (silo.heat || 0);
    if (aggression >= V.warlike) want += aggression;
    if (want < 0.25) continue;
    out.push({
      silo, war, grudge,
      // Whoever came last is licking their wounds.
      weight: want * (0.3 + aggression) * (day - (silo.lastClash ?? -99) < V.restDays ? 0.3 : 1),
      why: war ? 'at war with you' : grudge || silo.heat > 0.4 ? 'has a score to settle' : 'wants your stores',
    });
  }
  return out;
}

/** How well armed a silo is, around 1. */
const armsOf = (silo) => V.force.military[0] + V.force.military[1] * ((silo?.power?.military ?? 40) / 100);

/**
 * What a silo can send, as points of force. It follows the day, their arms,
 * what you have worth taking, and the difficulty.
 */
export function forceOf(state, silo, { day = state.clock.day, wealth = true } = {}) {
  const F = V.force;
  const theirs = armsOf(silo);
  const size = Math.max(F.smallest, Math.min(1, state.citizenIds.length / F.people) ** F.bySize);
  const yours = wealth ? size * (F.wealth[0] + F.wealth[1] * (playerPower(state).economy / 100)) : 1;
  return Math.min(F.max, (F.base + F.perDay * day) * theirs * yours * dial(state, 'raid'));
}

/**
 * That force as people: which of the raider bands, and how many of them. Past
 * `maxCount` they come better armed instead: `arms` is how much stronger each
 * of them is than the usual one.
 */
export function partyOf(force) {
  let band = 0;
  while (band < V.bandForce.length && force > V.bandForce[band]) band++;
  const count = Math.max(2, Math.min(V.maxCount, Math.round(force / RAIDERS[band].power)));
  // The strength raid.raiderBandFor reads back as this same band.
  const B = BAL.raid.bandByStrength;
  const strength = ((B[band - 1] ?? 0) + (B[band] ?? 1)) / 2;
  const arms = Math.round((force / (RAIDERS[band].power * count)) * 100) / 100;
  return { band, count, strength, ...(arms > 1.05 && count === V.maxCount ? { arms } : {}) };
}

/** A party as points of force again. */
export const powerOf = (party) => RAIDERS[party.band ?? 0].power * party.count * (party.arms ?? 1);

/**
 * What a silo sends at your door. They have had a look at it, and they plan for
 * the most people you could put on it: braced, volunteers and all. A silo that
 * would be beaten easily brings more, though never as many more as it would
 * take: a stronger door is always worth having, it just does not end the war.
 * Allies are not counted, because nobody sees them until they come.
 */
export function raidForce(state, silo, day = state.clock.day) {
  const S = V.scouted;
  const force = forceOf(state, silo, { day });
  const party = partyOf(force);
  const { ratio, defenders } = raidForecast(madeReady(state, { ...party, unseen: true }), party);
  const wanted = Math.max(S.ratio, S.early * Math.pow(S.falls, day)) / (armsOf(silo) * Math.pow(dial(state, 'raid'), S.dial));
  const sized = !defenders || ratio <= wanted ? force : force * Math.pow(ratio / wanted, S.answer);
  return Math.min(V.force.max, sized * (of(state).nerve ?? 1));
}

/** The state as it would be with the door braced and the volunteers out, for this attack or the one on its way. */
export const madeReady = (state, attack = of(state).attack) =>
  ({ ...state, rivals: { ...of(state), attack: { ...attack, ready: true } } });

/** The party this silo would send at you if it came now. */
export const couldSend = (state, silo) => partyOf(raidForce(state, silo));

// -------------------------------------------------------------- the attack ---

/** The attack on its way, with the days it has left, or null. */
export function attackOn(state) {
  const a = of(state).attack;
  if (!a) return null;
  const silo = state.world.silos[a.siloId];
  const days = Math.max(0, a.day - state.clock.day);
  const when = days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
  return {
    ...a, silo, days, when, name: silo?.name || 'Somebody',
    text: `${silo?.name || 'Somebody'} attacks ${when}, about ${a.count} people`,
  };
}

/** Announce one: the countdown, the log, and the question of what to do about it. */
export function announce(state, silo, party, day) {
  const attack = { siloId: silo.id, day, made: state.clock.day, ready: false, ...party };
  const days = day - state.clock.day;
  const text = `${silo.name} attacks in ${days} days, about ${party.count} people`;
  return [
    { type: 'RIVALS_PATCH', patch: { attack } }, // ui/rivalsView.js counts it down
    { type: 'WORLD_PATCH', patches: [{ id: silo.id, known: true }] },
    { type: 'LOG', entry: { kind: 'alert', text: `${text}.` } },
    ...ask(state, attack),
  ];
}

/** What to do about it: open until they are at the door. */
const ask = (state, attack) => raise(state, 'raid_warning', { siloId: attack.siloId, count: attack.count },
  { days: Math.max(1, attack.day - state.clock.day) });

/**
 * What going away costs you, in scrap and food. It rises every time, and it
 * starts at no more than they would have carried off.
 */
export function priceOf(state, attack) {
  const total = powerOf(attack) * V.payPerForce;
  const again = Math.pow(V.paidAgain, of(state).paid || 0);
  return Object.fromEntries(Object.entries(V.paySplit).map(([k, share]) => {
    const n = Math.min(total * share, (state.resources[k] || 0) * V.payMost) * again;
    return [k, Math.max(5, Math.round(n / 5) * 5)];
  }));
}

/** When the next one is due. */
function nextRaid(state, { factor = 1, siloId, nerve = of(state).nerve ?? 1 } = {}) {
  const day = state.clock.day;
  const rng = streamFor(state.meta.seed, 'raid-gap', day, siloId ?? 0);
  const foes = enemies(state);
  const gap = rng.int(V.gapDays[0], V.gapDays[1]) * factor *
    (foes.some((f) => f.war) ? V.gapAtWar : 1) * (1 + V.gapEase * Math.max(0, 1 - nerve)) /
    (dial(state, 'raid') * (1 + V.gapPerEnemy * Math.max(0, foes.length - 1)));
  return day + Math.max(3, Math.round(gap));
}

/** Called by raid.settleRaid: the attack is over, one way or the other. */
export function afterRaid(state, siloId, win, dead = 0) {
  const R = of(state);
  const silo = state.world.silos[siloId];
  const N = V.nerve;
  const was = R.nerve ?? 1;
  const nerve = Math.max(N.min, Math.min(N.max,
    win ? was + (dead ? N.afterCostly : N.afterLoss) : was * N.afterWin));
  const actions = [{
    type: 'RIVALS_PATCH',
    patch: {
      ...over(state, { siloId, nerve, factor: !win ? V.gapAfterLoss : dead ? V.gapAfterCostly : 1 }),
      paid: win ? Math.max(0, (R.paid || 0) - 1) : R.paid || 0,
      nerve,
    },
  }];
  if (silo) {
    const patch = { lastClash: state.clock.day, heat: (silo.heat || 0) * 0.5 };
    if (win) patch.power = { ...silo.power, military: Math.max(0, silo.power.military - V.lossOnRepelled) };
    actions.push({ type: 'SILO_PATCH', siloId, patch });
  }
  return actions;
}

/**
 * An attack is finished with. One that a story sent changes nothing about the
 * attacks the other silos had planned: whoever it held up is next.
 */
function over(state, next) {
  const R = of(state);
  if (R.attack?.story) return { attack: R.waiting ? { ...R.waiting, ask: !R.waiting.ready } : null, waiting: null };
  return { attack: null, count: (R.count || 0) + 1, nextRaidDay: nextRaid(state, next) };
}

/** Called off: paid, beaten before they got here, or bound by a promise since. */
export function callOff(state, { paid = false } = {}) {
  const R = of(state);
  return [
    ...(state.world.pendingRaid ? [{ type: 'RAID_RESOLVED' }] : []),
    {
      type: 'RIVALS_PATCH',
      patch: {
        ...over(state, { siloId: R.attack?.siloId, factor: paid ? V.gapAfterPaying : 1 }),
        paid: (R.paid || 0) + (paid ? 1 : 0),
      },
    },
  ];
}

// --------------------------------------------------------------- the watch ---

/**
 * A first squad in one tap: the best four who are free, or as near to free as
 * the silo has, with whatever is in the rack.
 */
export function raiseWatch(state) {
  const make = formSquad(state);
  if (!make.length) return [];
  const squadId = String(state.military.nextSquadId);
  const people = volunteers(state, BAL.military.squadMin);
  if (people.length < BAL.military.squadMin) return [];
  const rack = { weapon: unassignedGear(state, 'weapon'), armor: unassignedGear(state, 'armor') };
  return [
    ...make,
    ...enlist(squadId, people),
    ...people.flatMap((c, i) => Object.entries(rack)
      .filter(([, pool]) => pool[i])
      .map(([slot, pool]) => ({ type: 'GEAR_ASSIGN', gearId: pool[i].id, citizenId: c.id, slot }))),
    { type: 'LOG', entry: { kind: 'plain', text: `${make[0].name} is formed: ${people.map((c) => c.firstName).join(', ')}.` } },
  ];
}

// ------------------------------------------------------------------- days ---

function planAttack(state) {
  const R = of(state);
  const day = state.clock.day;
  const actions = [];
  const attack = R.attack;
  const door = state.world.pendingRaid;

  if (door && !door.count) return atTheDoor(state, door);
  if (attack) {
    // `siloId` 0 is nobody in particular, and nobody in particular turns back.
    if (attack.siloId && !mayCome(state, state.world.silos[attack.siloId])) {
      return [...callOff(state), { type: 'LOG', entry: { kind: 'plain', text: 'The party that was coming for you has turned back.' } }];
    }
    if (door) return [];
    if (attack.ask) {
      const { ask: _, ...kept } = attack;
      actions.push({ type: 'RIVALS_PATCH', patch: { attack: kept } }, ...ask(state, attack));
    }
    // On the road a day out: from here it is a raid.
    if (day >= attack.day - BAL.raid.graceDays) {
      actions.push({ type: 'PENDING_RAID', siloId: attack.siloId, strength: attack.strength, count: attack.count, arms: attack.arms });
    }
    return actions;
  }

  const rng = streamFor(state.meta.seed, 'raid-plan', day);
  const first = !(R.count > 0);
  const due = R.nextRaidDay ?? (first ? streamFor(state.meta.seed, 'first-raid').int(V.firstRaidDay[0], V.firstRaidDay[1]) : day + V.gapDays[0]);
  if (R.nextRaidDay == null) actions.push({ type: 'RIVALS_PATCH', patch: { nextRaidDay: due } });
  const lead = first ? 3 : streamFor(state.meta.seed, 'raid-lead', due).int(V.leadDays[0], V.leadDays[1]);
  if (day < due - lead) return actions;

  const empty = state.citizenIds.length < V.leaveAloneUnder;
  const who = empty ? null : rng.weighted(enemies(state), (e) => e.weight);
  if (!who) {
    actions.push({ type: 'RIVALS_PATCH', patch: { nextRaidDay: day + lead + 2 } });
    return actions;
  }
  const when = Math.max(due, day + 2);
  let party = partyOf(raidForce(state, who.silo, when) * rng.float(0.85, 1.15));
  if (first) {
    // The first one is a scouting party: a few people come to look.
    const [lo, hi] = V.firstRaidCount;
    const count = Math.max(lo, Math.min(hi, Math.round(rng.int(lo, hi) * dial(state, 'raid'))));
    party = { ...partyOf(RAIDERS[0].power * count), count };
  }
  return [...actions, ...announce(state, who.silo, party, when)];
}

/**
 * A story event put somebody at the door with only a strength to go by. They
 * are sized like any other attack, get the same warning, and anybody who was
 * already on the way lets them go first.
 */
function atTheDoor(state, door) {
  const day = state.clock.day;
  const silo = state.world.silos[door.siloId];
  const siloId = mayCome(state, silo) ? silo.id : 0; // raiders, and nobody's in particular
  const party = partyOf(raidForce(state, silo) * Math.min(1, door.strength * V.storySize));
  const attack = { siloId, day: day + BAL.raid.graceDays, made: day, ready: false, story: true, ...party };
  const next = of(state).attack;
  return [
    { type: 'PENDING_RAID', siloId, strength: party.strength, count: party.count, arms: party.arms },
    { type: 'RIVALS_PATCH', patch: { attack, waiting: next ? { ...next, day: Math.max(next.day, day + 3) } : null } },
    ...ask(state, attack),
  ];
}

/** Wars with you: some start by themselves, and all of them burn out. */
function wars(state) {
  const actions = [];
  const day = state.clock.day;
  for (const silo of Object.values(state.world.silos)) {
    if (silo.status === 'collapsed') continue;
    if (silo.heat > 0.01) actions.push({ type: 'SILO_PATCH', siloId: silo.id, patch: { heat: silo.heat * V.heatDecay }, emit: false });
    const war = (silo.treaties || []).find((t) => t.kind === 'war' && t.with === PLAYER_SILO_ID);
    if (war) {
      if (day - Math.max(war.since ?? 0, silo.lastClash ?? 0) < V.warFizzlesAfterDays || of(state).attack?.siloId === silo.id) continue;
      actions.push(
        { type: 'SILO_TREATY', siloId: silo.id, remove: 'war', with: PLAYER_SILO_ID },
        { type: 'SILO_PATCH', siloId: silo.id, patch: { contact: 'radio', reputation: Math.max(silo.reputation, -30), heat: 0 } },
        { type: 'LOG', entry: { kind: 'diplomacy', text: `The war with ${silo.name} has burned out. Nobody signed anything.` } }
      );
      continue;
    }
    if (silo.contact === 'satellite' || silo.reputation > V.declareWarReputation || quiet(state, silo)) continue;
    if ((silo.disposition?.aggression || 0) < V.warlike || !inReach(silo, day)) continue;
    if (!streamFor(state.meta.seed, 'their-war', silo.id, day).chance(V.declareWarChance)) continue;
    actions.push(
      { type: 'SILO_TREATY', siloId: silo.id, removeAll: true, with: PLAYER_SILO_ID },
      { type: 'SILO_TREATY', siloId: silo.id, add: true, treaty: { kind: 'war', with: PLAYER_SILO_ID, since: day } },
      { type: 'SILO_PATCH', siloId: silo.id, patch: { contact: 'war', known: true } },
      { type: 'RIVALS_PATCH', patch: {}, alert: { kind: 'bad', glyph: '⚑', text: `${silo.name} has declared war on you`, panel: 'radio' } },
      { type: 'LOG', entry: { kind: 'diplomacy', text: `${silo.name} has declared war on Silo 12.` } }
    );
  }
  return actions;
}

/** Say so when somebody passes you, or you pass them. */
function standings(state) {
  const R = of(state);
  const day = state.clock.day;
  const rows = league(state).filter((r) => !r.fallen);
  const me = rows.find((r) => r.me);
  const ahead = rows.filter((r) => !r.me && r.rank < me.rank).map((r) => r.id);
  const news = { ...(R.news || {}) };
  const actions = [];
  // Nobody follows a table they have not seen yet; see `radio` in unlocks.js.
  if (R.ahead && R.count > 0) {
    const was = new Set(R.ahead);
    const now = new Set(ahead);
    const standing = new Set(rows.map((r) => r.id));
    const place = `You are ${ordinal(me.rank)} of ${rows.length}.`;
    for (const r of rows) {
      if (r.me || was.has(r.id) === now.has(r.id) || day - (news[r.id] ?? -99) < V.newsEveryDays) continue;
      const passed = !now.has(r.id);
      const name = r.known ? r.name : `Silo ${r.id}`;
      const text = passed ? `You have passed ${name}. ${place}` : `${name} has overtaken you. ${place}`;
      news[r.id] = day;
      actions.push(
        { type: 'LOG', entry: { kind: 'diplomacy', text } },
        { type: 'RIVALS_PATCH', patch: {}, alert: { kind: passed ? 'good' : 'warn', glyph: '⚑', text, panel: 'radio' } }
      );
    }
    for (const id of R.ahead) {
      if (standing.has(id) || !state.world.silos[id]) continue;
      actions.push({
        type: 'RIVALS_PATCH', patch: {},
        alert: { kind: 'warn', glyph: '⚑', text: `${state.world.silos[id].name} has fallen. ${place}`, panel: 'radio' },
      });
    }
  }
  actions.push({ type: 'RIVALS_PATCH', patch: { ahead, news }, emit: false });
  return actions;
}

/** The Anvil said every twenty days, and meant it. */
function tithe(state) {
  const day = state.clock.day;
  const anvil = state.world.silos[ANVIL];
  if (!state.flags.crises?.anvil_ultimatum || !anvil) return [];
  const due = of(state).titheDay;
  if (due == null) return [{ type: 'RIVALS_PATCH', patch: { titheDay: day + 3 } }];
  if (day < due || of(state).attack) return [];
  if (!mayCome(state, anvil) || hasTreaty(anvil, 'war', PLAYER_SILO_ID)) return [];
  const total = forceOf(state, anvil) * V.titheForce;
  const cost = Object.fromEntries(Object.entries(V.paySplit).map(([k, s]) => [k, Math.max(10, Math.round((total * s) / 10) * 10)]));
  return raise(state, 'tithe', { siloId: anvil.id, cost });
}

export function simulateDay(state) {
  return [...planAttack(state), ...wars(state), ...tithe(state), ...standings(state)];
}

/** Your place in the table, for a line of text. */
export function placeOf(state) {
  const rows = league(state).filter((r) => !r.fallen);
  const rank = rows.find((r) => r.me).rank;
  return { rank, of: rows.length, text: `${ordinal(rank)} of ${rows.length}` };
}

/** The squad that would go if somebody had to: the one with the most people. */
export function bestSquad(state, ids) {
  return ids.slice().sort((a, b) => squadMembers(state, b).length - squadMembers(state, a).length)[0] ?? null;
}

export default { simulateDay, enemies, forceOf, partyOf, attackOn, afterRaid, callOff, raiseWatch };
