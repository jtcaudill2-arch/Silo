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
import { raiderBandFor, forecast as raidForecast } from './raid.js';
import { dial } from './difficulty.js';
import { league, playerPower } from './world.js';
import { hasTreaty } from './diplomacy.js';
import { formSquad, squadMembers, unassignedGear } from './military.js';

const V = BAL.rivals;

const of = (state) => state.rivals || {};
const ordinal = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const pact = (silo) => ['nap', 'defense', 'alliance'].some((k) => hasTreaty(silo, k, PLAYER_SILO_ID));

// ------------------------------------------------------------- who comes ---

/** How far a silo is, in the only distance this world has. */
export const distance = (silo) => Math.abs(silo.id - PLAYER_SILO_ID);

export function inReach(silo, day) {
  return distance(silo) <= V.reach + day * V.reachPerDay;
}

/**
 * Every silo that might attack you, and how badly each wants to. Aggression is
 * the rate, not the gate: a peaceful silo you have wronged comes too.
 */
export function enemies(state, day = state.clock.day) {
  const out = [];
  for (const silo of Object.values(state.world.silos)) {
    if (silo.status === 'collapsed' || silo.status === 'unknown') continue;
    if (silo.contact === 'satellite' || pact(silo) || !inReach(silo, day)) continue;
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

/**
 * What a silo can send, as points of force. It follows the day, their arms,
 * what you have worth taking, and the difficulty.
 */
export function forceOf(state, silo, { day = state.clock.day, wealth = true } = {}) {
  const F = V.force;
  const theirs = F.military[0] + F.military[1] * ((silo?.power?.military ?? 40) / 100);
  const size = Math.max(F.smallest, Math.min(1, state.citizenIds.length / F.people) ** F.bySize);
  const yours = wealth ? size * (F.wealth[0] + F.wealth[1] * (playerPower(state).economy / 100)) : 1;
  return Math.min(F.max, (F.base + F.perDay * day) * theirs * yours * (of(state).nerve ?? 1) * dial(state, 'raid'));
}

/** That force as people: which of the raider bands, and how many of them. */
export function partyOf(force) {
  let band = 0;
  while (band < V.bandForce.length && force > V.bandForce[band]) band++;
  const count = Math.max(2, Math.min(V.maxCount, Math.round(force / RAIDERS[band].power)));
  // The strength raid.raiderBandFor reads back as this same band.
  const B = BAL.raid.bandByStrength;
  const strength = ((B[band - 1] ?? 0) + (B[band] ?? 1)) / 2;
  return { band, count, strength };
}

/**
 * They have had a look at the door. A silo that would be beaten easily brings
 * more, though never as many more as it would take: a stronger door is always
 * worth having, it just does not end the war.
 */
export function sizedUp(state, force, day = state.clock.day) {
  const S = V.scouted;
  const { ratio, defenders } = raidForecast(state, partyOf(force));
  if (!defenders || !(ratio > 0)) return force;
  const wanted = Math.max(S.ratio, S.early * Math.pow(S.falls, day)) / dial(state, 'raid');
  return ratio <= wanted ? force : Math.min(V.force.max, force * Math.pow(ratio / wanted, S.answer));
}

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
    ...raise(state, 'raid_warning', { siloId: silo.id, count: party.count, strength: party.strength, day },
      { days: Math.max(1, days - 1) }),
  ];
}

/** What going away costs them, in scrap and food. It rises every time. */
export function priceOf(state, attack) {
  const force = RAIDERS[attack.band ?? 0].power * attack.count;
  const total = force * V.payPerForce * Math.pow(V.paidAgain, of(state).paid || 0);
  return Object.fromEntries(Object.entries(V.paySplit).map(([k, share]) => [k, Math.max(5, Math.round((total * share) / 5) * 5)]));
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
  // A scripted party at the door is not the one that was announced.
  const announced = !!state.world.pendingRaid?.count || !R.attack;
  const N = V.nerve;
  const was = R.nerve ?? 1;
  const nerve = Math.max(N.min, Math.min(N.max,
    win && !dead ? was + N.afterLoss : was * (win ? N.afterCostly : N.afterWin)));
  const actions = [];
  if (announced) actions.push({
    type: 'RIVALS_PATCH',
    patch: {
      attack: null,
      count: (R.count || 0) + 1,
      paid: win ? Math.max(0, (R.paid || 0) - 1) : R.paid || 0,
      nerve,
      nextRaidDay: nextRaid(state, { siloId, nerve, factor: !win ? V.gapAfterLoss : dead ? V.gapAfterCostly : 1 }),
    },
  });
  if (silo) {
    const patch = { lastClash: state.clock.day, heat: (silo.heat || 0) * 0.5 };
    if (win) patch.power = { ...silo.power, military: Math.max(0, silo.power.military - V.lossOnRepelled) };
    actions.push({ type: 'SILO_PATCH', siloId, patch });
  }
  return actions;
}

/** Called off: paid, or beaten before they got here. */
export function callOff(state, { paid = false } = {}) {
  const R = of(state);
  return [{
    type: 'RIVALS_PATCH',
    patch: {
      attack: null,
      count: (R.count || 0) + 1,
      paid: (R.paid || 0) + (paid ? 1 : 0),
      nextRaidDay: nextRaid(state, { siloId: R.attack?.siloId, factor: paid ? V.gapAfterPaying : 1 }),
    },
  }];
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
  const worth = (c) => (c.skills.combat || 0) + (c.stats.str + c.stats.agi) * 4 + c.health * 0.3 - (c.job ? 25 : 0);
  const people = state.citizenIds
    .map((id) => state.citizens[id])
    .filter((c) => c && c.status !== 'dead' && c.status !== 'expedition' && c.squadId == null &&
      c.age >= BAL.citizens.workingAgeMin && c.age <= V.volunteerAge[1] && c.health > 40)
    .sort((a, b) => worth(b) - worth(a) || a.id - b.id)
    .slice(0, BAL.military.squadMin);
  if (people.length < BAL.military.squadMin) return [];
  const rack = { weapon: unassignedGear(state, 'weapon'), armor: unassignedGear(state, 'armor') };
  return [
    ...make,
    ...people.map((c) => ({ type: 'SQUAD_MEMBER', squadId, citizenId: c.id })),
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

  if (attack) {
    const silo = state.world.silos[attack.siloId];
    const waiting = state.world.pendingRaid;
    if (!silo || silo.status === 'collapsed' || silo.contact === 'satellite') {
      return [...callOff(state), { type: 'LOG', entry: { kind: 'plain', text: 'The party that was coming for you has turned back.' } }];
    }
    if (waiting) return waiting.count ? [] : [{ type: 'RIVALS_PATCH', patch: { attack: { ...attack, day: attack.day + 2 } } }];
    // On the road a day out: from here it is a raid.
    if (day >= attack.day - BAL.raid.graceDays) {
      actions.push({ type: 'PENDING_RAID', siloId: attack.siloId, strength: attack.strength, count: attack.count });
    }
    return actions;
  }
  const door = state.world.pendingRaid;
  if (door) {
    // A story event put them at the door directly. They get the same countdown.
    if (door.count) return [];
    const band = raiderBandFor(door.strength);
    const count = Math.max(2, Math.round(((band.count[0] + band.count[1]) / 2) * BAL.raid.sizeScale));
    return [
      { type: 'PENDING_RAID', siloId: door.siloId, strength: door.strength, count },
      {
        type: 'RIVALS_PATCH',
        patch: { attack: {
          siloId: door.siloId, day: day + BAL.raid.graceDays, made: day, ready: true,
          band: RAIDERS.indexOf(band), count, strength: door.strength,
        } },
      },
    ];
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
  let party = partyOf(sizedUp(state, forceOf(state, who.silo, { day: when }), when) * rng.float(0.85, 1.15));
  if (first) {
    // The first one is a scouting party: a few people come to look.
    const [lo, hi] = V.firstRaidCount;
    const count = Math.max(lo, Math.min(hi, Math.round(rng.int(lo, hi) * dial(state, 'raid'))));
    party = { ...partyOf(RAIDERS[0].power * count), count };
  }
  return [...actions, ...announce(state, who.silo, party, when)];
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
    if (silo.contact === 'satellite' || silo.reputation > V.declareWarReputation) continue;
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
  const anvil = state.world.silos[5];
  if (!state.flags.crises?.anvil_ultimatum || !anvil) return [];
  const due = of(state).titheDay;
  if (due == null) return [{ type: 'RIVALS_PATCH', patch: { titheDay: day + 3 } }];
  if (day < due || of(state).attack) return [];
  if (anvil.status === 'collapsed' || anvil.contact === 'satellite' || pact(anvil) || hasTreaty(anvil, 'war', PLAYER_SILO_ID)) return [];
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
