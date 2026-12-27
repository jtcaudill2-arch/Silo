/**
 * world.js — the other nineteen, ticked once per game day.
 *
 * Deliberately coarse. Each silo is five numbers and five disposition dials,
 * and the whole world costs a few hundred arithmetic operations a day. What
 * buys the feeling of a living world for that price is the radio: silos war
 * each other, collapse, and send refugees whether or not the player is
 * involved, and the player *hears about it*. A war you had nothing to do with,
 * reported over the radio, does more for the world than any amount of
 * simulation depth would.
 */

import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { siloDef, PLAYER_SILO_ID } from '../data/silos.js';
import { effects as researchEffects } from './research.js';
import { inService } from './economy.js';
import { raise } from './decisions.js';

const W = BAL.world;
const V = BAL.rivals;

/** Player strength, in the same 0-100 terms the world silos use. */
export function playerPower(state) {
  const pop = state.citizenIds.length;
  let soldiers = 0;
  for (const id of state.military.squadIds) {
    for (const cid of state.military.squads[id]?.members || []) {
      if (state.citizens[cid] && state.citizens[cid].status !== 'dead') soldiers++;
    }
  }
  // Rooms that are running. A sealed level full of dark ones is not wealth.
  const rooms = Object.values(state.silo.rooms).filter(inService).length;
  const research = state.research.completed.length;
  return {
    military: clamp(soldiers * 4 + (researchEffects(state).weaponTier || 0) * 8, 0, 100),
    economy: clamp(rooms * 2.2, 0, 100),
    science: clamp(research * 2.4, 0, 100),
    population: clamp(pop / 6, 0, 100),
    stability: clamp(state.order.value, 0, 100),
  };
}

// ---------------------------------------------------------- the table ---

/** One number for a whole silo. The same sum for them and for you. */
export function strengthOf(power) {
  let total = 0;
  for (const [k, w] of Object.entries(V.strength)) total += (power?.[k] || 0) * w;
  return Math.round(total);
}

/**
 * Every silo by strength, yours included, strongest first. Fallen ones go to
 * the bottom; the one nobody has ever heard from is not on it.
 */
export function league(state) {
  const rows = Object.values(state.world.silos)
    .filter((s) => s.status !== 'unknown')
    .map((s) => ({
      id: s.id, name: s.name, me: false, known: !!s.known,
      fallen: s.status === 'collapsed', held: s.contact === 'satellite',
      strength: s.status === 'collapsed' ? 0 : strengthOf(s.power),
    }));
  rows.push({ id: PLAYER_SILO_ID, name: 'Silo 12', me: true, known: true, fallen: false, held: false, strength: strengthOf(playerPower(state)) });
  rows.sort((a, b) => a.fallen - b.fallen || b.strength - a.strength || b.me - a.me || a.id - b.id);
  let rank = 0;
  for (const r of rows) r.rank = r.fallen ? null : ++rank;
  return rows;
}

// ------------------------------------------------------------ the day ---

const living = (s) => s.status !== 'collapsed' && s.status !== 'unknown';

/** Where a silo is heading: a little past its table figure, and creeping up. */
function ceilingOf(silo, key, day) {
  const table = siloDef(silo.id)?.power?.[key] ?? silo.power[key];
  return Math.min(100, table * V.growShare + day * V.ceilingPerDay);
}

function grow(silo, p, day) {
  const D = silo.disposition || {};
  const well = p.stability >= 30 ? 1 : -0.5; // a silo coming apart shrinks
  const by = {
    // Arms are bought, so a rich warlike silo arms fastest.
    military: (V.military[0] + V.military[1] * (D.aggression || 0)) * (0.4 + p.economy / 100),
    economy: V.economy[0] + V.economy[1] * (D.greed || 0),
    population: V.population[0] + V.population[1] * (1 - (D.paranoia || 0)),
  };
  for (const [k, rate] of Object.entries(by)) {
    const top = ceilingOf(silo, k, day);
    p[k] = p[k] < top ? Math.min(top, Math.max(0, p[k] + rate * well)) : Math.max(top, p[k] - 0.1);
  }
}

/**
 * One world day. Returns actions.
 *
 * The other silos grow by temperament, fight each other, win and lose outposts
 * and sometimes go under. What they do about you is in sim/rivals.js.
 */
export function simulateDay(state) {
  const actions = [];
  const day = state.clock.day;
  const rng = streamFor(state.meta.seed, 'world', day);
  const silos = Object.values(state.world.silos);
  const transmissions = [];

  // Worked out on copies, so a war settled today sees both sides as they are.
  const next = new Map();
  for (const silo of silos) {
    if (!living(silo)) continue;
    const p = { ...silo.power };
    grow(silo, p, day);

    const target = clamp(p.economy * 0.6 + p.population * 0.2 + (100 - p.military) * 0.2, 0, 100);
    p.stability = clamp(p.stability + Math.sign(target - p.stability) * W.stabilityDrift, 0, 100);
    if ((silo.treaties || []).some((t) => t.kind === 'war' && t.with !== PLAYER_SILO_ID)) {
      p.stability = clamp(p.stability - W.warStabilityDrain, 0, 100);
      p.military = clamp(p.military - W.warMilitaryDrain, 0, 100);
    }
    next.set(silo.id, { silo, p, holdings: silo.holdings ?? 2, falls: false });
  }

  actions.push(...fightWars(state, day, next, transmissions));

  let left = [...next.values()].filter((n) => !n.falls).length;
  const patches = [];
  for (const n of next.values()) {
    const { silo, p } = n;
    // There is always somebody left to trade with, or be afraid of.
    if (!n.falls && p.stability <= W.collapseAtStability) {
      if (left > V.minLiving) { n.falls = true; left--; } else p.stability = 1;
    }
    let status;
    if (n.falls) status = 'collapsed';
    else if (p.stability < 30) status = 'struggling';
    else if (p.stability > 70 && p.economy > 60) status = 'thriving';
    else status = 'stable';

    if (n.falls) actions.push(...collapseSilo(state, rng, silo, n.takenBy));
    else if (status !== silo.status && silo.known) {
      transmissions.push({ day, siloId: silo.id, text: statusChangeText(silo, status) });
    }
    patches.push({ id: silo.id, power: p, status, holdings: n.holdings });
  }

  // ---- wars the player has nothing to do with ---------------------------
  actions.push(...maybeStartWar(state, rng, silos, day, transmissions));

  // ---- radio traffic ------------------------------------------------------
  if (state.world.radioTier > 0 && rng.chance(W.radioIntelChancePerDay)) {
    const heard = overheard(state, rng, silos, day);
    if (heard) transmissions.push(heard);
  }

  if (patches.length) actions.push({ type: 'WORLD_PATCH', patches, emit: false });
  for (const t of transmissions) {
    actions.push({ type: 'TRANSMISSION', transmission: t });
  }

  // ---- satellites contribute, and cost -----------------------------------
  actions.push(...tickSatellites(state));

  return actions;
}

/**
 * Wars between two other silos. Every so often one takes an outpost off the
 * other, and after a few weeks somebody has won.
 */
function fightWars(state, day, next, transmissions) {
  const actions = [];
  const seed = state.meta.seed;
  const say = (silo, text) => {
    if (silo.known) transmissions.push({ day, siloId: silo.id, kind: 'war', text });
  };

  for (const one of next.values()) {
    for (const t of one.silo.treaties || []) {
      if (t.kind !== 'war' || t.with === PLAYER_SILO_ID || t.with < one.silo.id) continue;
      const two = next.get(t.with);
      const over = { type: 'WORLD_PEACE', a: one.silo.id, b: t.with };
      if (!two || one.falls || two.falls) { actions.push(over); continue; }

      const age = day - (t.since ?? day);
      const length = streamFor(seed, 'war-length', one.silo.id, t.with, t.since ?? 0).int(V.warDays[0], V.warDays[1]);
      const clash = age > 0 && age % V.warClashEveryDays === 0;
      if (age < length && !clash) continue;

      const rng = streamFor(seed, 'war-clash', one.silo.id, t.with, day);
      const roll = (n) => (n.p.military + n.p.economy * 0.3) * rng.gaussianClamped(1, 0.25, 0.5, 1.5);
      const [won, lost] = roll(one) >= roll(two) ? [one, two] : [two, one];

      if (lost.holdings > 0) {
        lost.holdings--;
        won.holdings++;
        lost.p.economy = Math.max(0, lost.p.economy - V.holdingEconomy);
        won.p.economy = Math.min(100, won.p.economy + V.holdingEconomy * 0.75);
        if (age < length) say(won.silo.known ? won.silo : lost.silo, `${won.silo.name} has taken an outpost from ${lost.silo.name}.`);
      }
      if (age < length) continue;

      // Over. The winner goes home with part of what the loser had.
      for (const k of ['military', 'economy']) {
        const taken = lost.p[k] * V.warSpoils;
        lost.p[k] -= taken;
        won.p[k] = Math.min(100, won.p[k] + taken * 0.6);
      }
      lost.p.stability = Math.max(0, lost.p.stability - 6);
      actions.push(over);
      const alive = [...next.values()].filter((n) => !n.falls).length;
      if (lost.holdings <= 0 && alive > V.minLiving && strengthOf(lost.p) < strengthOf(won.p) * 0.7) {
        lost.falls = true;
        lost.takenBy = won.silo;
        won.holdings++;
      } else {
        say(won.silo.known ? won.silo : lost.silo, `${won.silo.name} has beaten ${lost.silo.name}. The shooting has stopped.`);
      }
    }
  }
  return actions;
}

function collapseSilo(state, rng, silo, takenBy) {
  const actions = [
    {
      type: 'WORLD_PATCH',
      patches: [{ id: silo.id, status: 'collapsed', contact: 'none', treaties: [], takenBy: takenBy?.id ?? null }],
    },
  ];

  // A holding that collapses stops being a holding.
  //
  // Nothing removed the entry, so `tickSatellites` went on paying its yield
  // off a dead silo's `power.economy`, went on ticking its order, and it went
  // on counting toward `dominionSilosRequired` — a player could hold the
  // ending open with silos that had stopped transmitting. Reachable through
  // `warStabilityDrain` on a held silo.
  if ((state.world.satellites || []).some((s) => s.siloId === silo.id)) {
    actions.push({ type: 'SATELLITE_REVOLT', siloId: silo.id, cause: 'collapse' });
  }

  actions.push(
    {
      type: 'TRANSMISSION',
      transmission: {
        day: state.clock.day,
        siloId: silo.id,
        kind: 'collapse',
        text: takenBy
          ? `${silo.name} has fallen. ${takenBy.name} holds it now.`
          : `${silo.name} has fallen. The carrier is still up and nobody is answering it.`,
      },
    }
  );

  const roll = rng.next();
  if (roll < W.collapseRefugeeChance && silo.known) {
    // Refugees arrive at your airlock some days later.
    actions.push({
      type: 'WORLD_EVENT_QUEUE',
      event: {
        kind: 'refugees',
        fromSilo: silo.id,
        day: state.clock.day + rng.int(2, 6),
        count: rng.int(4, 14),
      },
    });
  } else if (roll < W.collapseRefugeeChance + W.collapseRaiderHostChance) {
    actions.push({
      type: 'TRANSMISSION',
      transmission: {
        day: state.clock.day,
        siloId: silo.id,
        kind: 'collapse',
        text: `Whatever is living in ${silo.name} now is not running a silo. Raider traffic on their frequency.`,
      },
    });
  }
  return actions;
}

function maybeStartWar(state, rng, silos, day, transmissions) {
  const actions = [];
  const active = silos.filter((s) => living(s) && s.contact !== 'satellite' &&
    !(s.treaties || []).some((t) => t.kind === 'war'));
  if (active.length < 2) return actions;

  for (let i = 0; i < 3; i++) {
    const a = rng.pick(active);
    const b = rng.pick(active);
    if (!a || !b || a.id === b.id) continue;

    const aggression = (a.disposition.aggression + b.disposition.greed) / 2;
    if (!rng.chance(W.warChancePerDayPerPair * (1 + aggression * 3))) continue;

    actions.push({ type: 'WORLD_WAR', a: a.id, b: b.id, at: day });
    if (a.known || b.known) {
      transmissions.push({ day, siloId: a.id, kind: 'war', text: `${a.name} has gone to war with ${b.name}.` });
    }
    break;
  }
  return actions;
}

/**
 * Something the radio picks up. Cheap, and it does more work than any of the
 * simulation above for making the world feel inhabited.
 */
function overheard(state, rng, silos, day) {
  const known = silos.filter((s) => s.known && s.status !== 'collapsed' && s.status !== 'unknown');
  if (!known.length) return null;
  const silo = rng.pick(known);
  const def = siloDef(silo.id);

  const lines = [
    `${silo.name} is broadcasting a manifest again. Either they have a surplus or they want you to think so.`,
    `Somebody on ${silo.name}'s frequency spent an hour reading names. A casualty list, probably.`,
    `${silo.name} has gone quiet on the open channel and moved to something encrypted.`,
    `${silo.name} is asking after ${rng.pick(known).name}. They did not say why.`,
    `A supply convoy left ${silo.name} heading somewhere they would not name.`,
    `${silo.mayorName || 'Their mayor'} made a speech. The parts you could hear were about rationing.`,
    `${silo.name} reports a hull breach on their lower floors. They report it as minor.`,
  ];

  if (silo.power.stability < 35) {
    lines.push(`There is shouting on ${silo.name}'s open channel. It went off the air mid-sentence.`);
  }
  if (silo.power.military > 70) {
    lines.push(`${silo.name} is running drills on an open frequency. That is a message, not an oversight.`);
  }
  if (def?.specialty) {
    lines.push(`${silo.name} is offering ${def.specialty} at a price that suggests they have too much of it.`);
  }

  return { day, siloId: silo.id, kind: 'chatter', text: rng.pick(lines) };
}

function statusChangeText(silo, status) {
  switch (status) {
    case 'thriving': return `${silo.name} sounds prosperous lately. Confident, even.`;
    case 'struggling': return `${silo.name} has started asking around for food. That is new.`;
    default: return `${silo.name} appears to have steadied.`;
  }
}

// ------------------------------------------------------------ satellites ---

/**
 * Conquered silos contribute at reduced efficiency and cost Order every day
 * (spec §12.3). Two is comfortable. Five will break you.
 */
function tickSatellites(state) {
  const actions = [];
  if (!state.world.satellites.length) return actions;

  // A garrison is a squad standing on the silo doing nothing else. There are
  // only so many of those, so past a certain number of satellites some of
  // them are held by nobody — and an ungarrisoned occupation slides toward
  // throwing you out. This is what stops Dominion being free: six silos is
  // six squads permanently off the board, fed and paid every day.
  const garrisons = state.military.squadIds.filter((id) => {
    const sq = state.military.squads[id];
    return sq && !sq.deployed && sq.assignment === 'garrison';
  }).length;

  const deltas = {};
  const orderShifts = [];
  const revolts = [];
  state.world.satellites.forEach((sat, i) => {
    const silo = state.world.silos[sat.siloId];
    if (!silo) return;
    const eff = BAL.conquest.satelliteEfficiency * (sat.order / 100);
    const scale = (silo.power.economy / 100) * eff;
    const def = siloDef(sat.siloId);
    const yieldKey = specialtyResource(def?.specialty);
    if (yieldKey) deltas[yieldKey] = (deltas[yieldKey] || 0) + BAL.conquest.satelliteYieldPerDay * scale;
    deltas.chits = (deltas.chits || 0) + BAL.conquest.satelliteChitsPerDay * scale;

    const held = i < garrisons;
    const shift = held ? BAL.conquest.satelliteWarmPerDay : BAL.conquest.satelliteDecayPerDay;
    if (!held && sat.order + shift <= BAL.conquest.revoltOrderThreshold) revolts.push(sat.siloId);
    else orderShifts.push({ siloId: sat.siloId, amount: shift });
  });

  if (Object.keys(deltas).length) actions.push({ type: 'RESOURCE_DELTA', deltas, emit: false });
  actions.push({
    type: 'ORDER_DELTA',
    amount: BAL.conquest.satelliteOrderPerDay * state.world.satellites.length,
    reason: 'occupation duty',
    emit: false,
  });
  if (orderShifts.length) actions.push({ type: 'SATELLITE_TICK', shifts: orderShifts, emit: false });
  for (const siloId of revolts) actions.push({ type: 'SATELLITE_REVOLT', siloId });
  return actions;
}

// ---------------------------------------------------------- world events ---

/**
 * A queued world event arriving at the silo. These are the moments the world
 * reaches in and touches the player: refugees at the door, an ally invoking
 * the pact, a raid that was set in motion days ago.
 */
export function applyWorldEvent(state, event) {
  const rng = streamFor(state.meta.seed, 'world-event', event.kind, event.day);
  const silo = event.siloId != null ? state.world.silos[event.siloId] : null;
  const from = event.fromSilo != null ? state.world.silos[event.fromSilo] : null;

  switch (event.kind) {
    case 'refugees': {
      // Housing decides how many you can actually take. The rest is a choice
      // the player has already made by not building residences.
      const housing = state.air.capacity - state.citizenIds.length;
      const taken = Math.max(0, Math.min(event.count, Math.floor(housing)));
      const actions = [];
      for (let i = 0; i < taken; i++) {
        const r = makeRefugee(state, rng, from, i);
        actions.push({ type: 'CITIZEN_ADD', citizen: r });
      }
      actions.push({
        type: 'LOG',
        entry: {
          kind: 'alert',
          text:
            taken === 0
              ? `${event.count} refugees from ${from?.name || 'a dead silo'} reached the airlock. There was no air for them and they were turned away.`
              : taken < event.count
              ? `${event.count} refugees from ${from?.name || 'a dead silo'} reached the airlock. You could take ${taken}.`
              : `${taken} refugees from ${from?.name || 'a dead silo'} are inside. They arrived with nothing.`,
        },
      });
      if (taken < event.count) {
        actions.push({ type: 'ORDER_DELTA', amount: -4, reason: 'turning people away at the door' });
      }
      return actions;
    }

    // A question with a clock on it: see data/rivalDecisions.js.
    case 'call_to_arms':
    case 'call_to_arms_pending':
      return silo ? raise(state, 'call_to_arms', { siloId: silo.id }) : [];

    case 'raid': {
      const strength = (silo?.power.military || 40) / 100;
      return [
        {
          type: 'LOG',
          entry: {
            kind: 'alert',
            text: `${silo?.name || 'Somebody'} has put a raiding party on your airlock.`,
          },
        },
        { type: 'PENDING_RAID', siloId: event.siloId, strength },
      ];
    }

    default:
      return [];
  }
}

function makeRefugee(state, rng, from, index) {
  // Imported lazily via the factory the population module owns; refugees are
  // ordinary citizens with a worse start and a story.
  const { makeCitizen } = refugeeFactory;
  const c = makeCitizen(streamFor(state.meta.seed, 'refugee', from?.id ?? 0, state.clock.day * 100 + index), {
    age: rng.float(6, 55),
    origin: 'refugee',
    health: rng.int(40, 80),
    radiation: rng.int(0, 30),
    morale: rng.int(15, 40),
    traitChance: 0.55,
  });
  c.history.push({
    day: state.clock.day,
    text: `Walked here from ${from?.name || 'a silo that stopped answering'}.`,
  });
  return c;
}

/** Injected at boot to keep world.js free of an import cycle with population. */
export const refugeeFactory = { makeCitizen: null };
export function setRefugeeFactory(fn) {
  refugeeFactory.makeCitizen = fn;
}

export function specialtyResource(specialty) {
  switch (specialty) {
    case 'alloy': return 'alloy';
    case 'food': return 'food';
    case 'meds': return 'meds';
    case 'ammo': return 'ammo';
    case 'fuel': return 'fuel';
    case 'parts': return 'parts';
    case 'scrap': return 'scrap';
    case 'chits': return 'chits';
    default: return null;
  }
}

/** Which silos the radio can reach at the current tier. */
export function inRange(state, silo) {
  const tier = state.world.radioTier || 0;
  if (tier <= 0) return false;
  const limit = BAL.diplomacy.radioRangeTiers[Math.min(tier, BAL.diplomacy.radioRangeTiers.length) - 1];
  // Distance stands in for silo-number difference from 12 — a cheap and
  // stable ordering that makes range upgrades feel like reaching further out.
  return Math.abs(silo.id - PLAYER_SILO_ID) <= Math.ceil(limit / 2);
}

/** Turn the dish until somebody new answers, past any that never will. `would` says who that is. */
export function sweepBand(state, would = (s) => s.status !== 'collapsed') {
  const heard = Object.values(state.world.silos).filter((s) => !s.known && s.id !== PLAYER_SILO_ID && inRange(state, s));
  const first = heard.findIndex(would);
  const found = first < 0 ? heard : heard.slice(0, first + 1);
  return found.length ? [
    ...found.map((s) => ({ type: 'SILO_DISCOVER', siloId: s.id })),
    { type: 'RESOURCE_DELTA', deltas: { power: -BAL.diplomacy.sweepPower } },
  ] : [];
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export default { simulateDay, playerPower, strengthOf, league, inRange };
