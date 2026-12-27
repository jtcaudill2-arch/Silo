/**
 * sorties.js — short trips against other silos: a convoy, an outpost, a
 * raiding party caught on the road. One squad, home the same day.
 *
 * A sortie is a fight, so it goes through the same planning screen as every
 * other one. See `nextBattle` in core/game.js. Nobody needs a researched
 * env-suit for this: the basic suits hanging in the airlock last a day.
 */

import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { siloDef, PLAYER_SILO_ID } from '../data/silos.js';
import { RAIDERS } from '../data/encounters.js';
import { rollEnemyForce, applyResolution, odds } from './combat.js';
import { forecast as oddsInWords } from './battle.js';
import { squadMembers, readySquads, lootGear } from './military.js';
import { inService } from './economy.js';
import { dial } from './difficulty.js';
import { getRoom } from '../data/rooms.js';
import { hasTreaty, remember, valueOf } from './diplomacy.js';
import { specialtyResource } from './world.js';
import { forceOf, partyOf, powerOf, inReach, callOff, bestSquad } from './rivals.js';

const S = BAL.sorties;
const of = (state) => state.sorties || {};

export const KINDS = {
  convoy: { name: 'Supply convoy', enemy: 'Convoy guards', desc: 'Paid by the trip, and watching the wrong side of the road.', place: 'near', art: 'prop_crate', who: 'guards', line: 'Loaded, slow, and a day from help.' },
  outpost: { name: 'Outpost', enemy: 'Outpost guards', dugIn: true, desc: 'Behind sandbags they filled themselves, with one way in.', place: 'approach', art: 'prop_locker', who: 'defenders', line: 'Dug in. Taking it costs them ground.' },
  ambush: { name: 'Raiding party', place: 'near', art: 'threat_raider', who: 'raiders', line: 'On the road and looking the other way.' },
  aid: { name: 'Relief force', place: 'approach', art: 'threat_ash_company', who: 'attackers', line: 'They are at your ally\'s door.' },
};

/** What they carry home, by the band they were up against. */
const RACK = ['pipe_gun', 'service_rifle', 'breaching_carbine', 'breaching_carbine'];

// --------------------------------------------------------------- targets ---

/** Anything a pact or an occupation has not put off limits. */
function fairGame(state, silo) {
  return silo.status !== 'collapsed' && silo.status !== 'unknown' && silo.contact !== 'satellite' &&
    !['nap', 'defense', 'alliance', 'trade_agreement'].some((k) => hasTreaty(silo, k, PLAYER_SILO_ID));
}

function lootFor(rng, kind, silo, force) {
  const L = S.loot;
  const total = Math.min(S.lootMax, (L.base + L.perForce * force) * L[kind] * rng.float(0.85, 1.2));
  const special = kind === 'ambush' ? 'ammo' : specialtyResource(siloDef(silo.id)?.specialty) || 'parts';
  const loot = {};
  const put = (k, share) => {
    const n = Math.round((total * share) / valueOf(k));
    if (n > 0) loot[k] = (loot[k] || 0) + n;
  };
  put('scrap', 0.5);
  put(special, 0.3);
  put(kind === 'outpost' ? 'parts' : 'food', 0.2);
  return loot;
}

/** One target, made up from the silo, the day and the seed. */
export function makeTarget(state, silo, kind, rng, extra = {}) {
  const day = state.clock.day;
  const force = forceOf(state, silo, { wealth: false }) * S.force[kind] * rng.float(0.75, 1.3);
  const party = matched(state, kind, force, rng);
  return {
    kind, siloId: silo.id, ...party, made: day,
    until: day + rng.int(S.lastDays[0], S.lastDays[1]),
    loot: lootFor(rng, kind, silo, powerOf(party)),
    gear: kind === 'ambush' ? Math.max(1, Math.round(party.count / 3)) : 0,
    ...extra,
  };
}

/** The same party, or a bigger one if your best squad would walk over it. */
function matched(state, kind, force, rng) {
  const M = S.match;
  const [least, most] = M[kind];
  const kinder = 1 + M.early * Math.pow(M.falls, state.clock.day);
  const want = (rng.float(least, most) * kinder) / dial(state, 'raid');
  const party = partyOf(force);
  const squads = state.military.squadIds.filter((id) => squadMembers(state, id).length >= BAL.military.squadMin);
  if (!squads.length) return party;
  const ratio = chances(state, { kind, ...party }, bestSquad(state, squads))?.ratio ?? 0;
  return ratio <= want ? party : partyOf(force * Math.pow(ratio / want, M.answer));
}

/** The attack on its way to you, met on the road instead of at the door. */
export function strikeTarget(state, attack) {
  const silo = state.world.silos[attack.siloId];
  const rng = streamFor(state.meta.seed, 'strike', attack.siloId, attack.day);
  return {
    ...makeTarget(state, silo, 'ambush', rng), id: `strike${attack.day}`, strike: true,
    band: attack.band, count: attack.count, strength: attack.strength, arms: attack.arms,
  };
}

/** Somebody at an ally's door. `siloId` is the ally. */
export function aidTarget(state, ally) {
  const rng = streamFor(state.meta.seed, 'aid', ally.id, state.clock.day);
  return { ...makeTarget(state, ally, 'aid', rng), id: `aid${state.clock.day}` };
}

function refill(state) {
  const day = state.clock.day;
  const have = (of(state).targets || []).filter((t) => day < t.until && state.world.silos[t.siloId] && fairGame(state, state.world.silos[t.siloId]));
  const dropped = have.length !== (of(state).targets || []).length;
  if (day < (of(state).refreshDay || 0) && have.length >= S.targets[0]) {
    return dropped ? [{ type: 'SORTIES_PATCH', patch: { targets: have }, emit: false }] : [];
  }
  const rng = streamFor(state.meta.seed, 'sorties', day);
  const want = rng.int(S.targets[0], S.targets[1]);
  const targets = have.slice();
  let nextId = of(state).nextId || 1;
  const taken = new Set(targets.map((t) => t.siloId));
  const near = Object.values(state.world.silos).filter((s) => fairGame(state, s) && inReach(s, day) && !taken.has(s.id));
  while (targets.length < want && near.length) {
    const silo = near.splice(rng.int(0, near.length - 1), 1)[0];
    // One easy one always, and one of each before two of any.
    const has = (k) => targets.some((t) => t.kind === k);
    const kind = !has('convoy') ? 'convoy' : rng.weighted(['convoy', 'outpost', 'ambush'], (k) => {
      if (k === 'outpost' && !((silo.holdings ?? 2) > 0)) return 0;
      if (k === 'ambush' && silo.disposition.aggression < BAL.rivals.warlike) return 0;
      return has(k) ? 1 : 6;
    });
    targets.push(makeTarget(state, silo, kind, rng, { id: String(nextId++) }));
  }
  return [{ type: 'SORTIES_PATCH', patch: { targets, nextId, refreshDay: day + S.refreshDays }, emit: false }];
}

export function simulateDay(state) {
  const actions = [];
  const order = of(state).order;
  // Nobody left to go, or they never went.
  if (order && order.day < state.clock.day) actions.push({ type: 'SORTIES_PATCH', patch: { order: null }, emit: false });
  if (state.clock.day >= 1) actions.push(...refill(state));
  return actions;
}

/** The targets on offer today, easiest first. */
export function targets(state) {
  const day = state.clock.day;
  return (of(state).targets || [])
    .filter((t) => day < t.until && state.world.silos[t.siloId] && fairGame(state, state.world.silos[t.siloId]))
    .sort((a, b) => powerOf(a) - powerOf(b));
}

// --------------------------------------------------------------- sending ---

/** An airlock that has been opened up. A brownout does not keep people in for a day trip. */
export function doorOpens(state) {
  return Object.values(state.silo.rooms).some((r) =>
    getRoom(r.type)?.provides?.airlock && inService(r) && (r.buildingUntilCycle || 0) <= state.clock.cycle);
}

/** Squads that could go today, the biggest first. */
export function squadsToSend(state) {
  return readySquads(state)
    .filter((id) => (of(state).sent?.[id] ?? -1) < state.clock.day)
    .sort((a, b) => squadMembers(state, b).length - squadMembers(state, a).length);
}

/** Can anybody go at all today, and if not, why not. */
export function canSend(state, squadId = null) {
  if (!doorOpens(state)) return { ok: false, need: 'airlock', reason: 'You need a working Airlock.' };
  if (of(state).order) return { ok: false, need: 'wait', reason: 'A squad is already on its way.' };
  if (!readySquads(state).length) {
    return { ok: false, need: 'squad', reason: `You need a squad of ${BAL.military.squadMin} at home.` };
  }
  const free = squadsToSend(state);
  if (!free.length || (squadId && !free.includes(squadId))) return { ok: false, need: 'wait', reason: 'They have been out today. Tomorrow.' };
  return { ok: true, squadId: squadId || bestSquad(state, free) };
}

function enemyOf(state, target, exact = true) {
  const { enemy, desc, dugIn } = KINDS[target.kind];
  const def = { ...RAIDERS[target.band], ...(enemy ? { name: enemy, desc, dugIn } : {}), power: RAIDERS[target.band].power * (target.arms ?? 1) };
  if (!exact) return { id: def.id, def, count: target.count, power: powerOf(target), human: true };
  return rollEnemyForce(streamFor(state.meta.seed, 'sortie', target.id), { ...def, count: [target.count, target.count] });
}

/** How it is likely to go, in the same words the planning screen uses. */
export function chances(state, target, squadId) {
  const ids = squadMembers(state, squadId).map((c) => c.id);
  if (!ids.length) return null;
  const enemy = enemyOf(state, target, false);
  const ratio = odds(state, ids, enemy, { ambush: S.ambush[target.kind], leaderId: state.military.squads[squadId]?.leaderId ?? ids[0] });
  return { ratio, ...oddsInWords(ratio, ids.length, null, enemy, true) };
}

/** The dose each of them brings home, as a range. */
export function doseOf(state, target, squadId) {
  const suited = squadMembers(state, squadId).every((c) => c.gear?.suit);
  return S.dose[target.kind].map((d) => Math.round(d * (suited ? 0.5 : S.noSuitDose)));
}

/** Send them. The fight happens as soon as the caller calls playBattles(). */
export function send(state, target, squadId) {
  const check = canSend(state, squadId);
  if (!check.ok || !target) return [];
  const sq = state.military.squads[check.squadId];
  const silo = state.world.silos[target.siloId];
  return [
    {
      type: 'SORTIES_PATCH',
      patch: {
        order: { ...target, squadId: check.squadId, day: state.clock.day },
        targets: (of(state).targets || []).filter((t) => t.id !== target.id),
      },
    },
    { type: 'LOG', entry: { kind: 'expedition', text: `${sq.name} went out after ${whose(silo, target)}.` } },
  ];
}

const whose = (silo, target) => target.kind === 'aid'
  ? `the people attacking ${silo?.name || 'an ally'}`
  : `${/s$/.test(silo?.name || '') ? `${silo.name}'` : `${silo?.name || 'somebody'}'s`} ${KINDS[target.kind].name.toLowerCase()}`;

// ------------------------------------------------------------- the fight ---

/** The next sortie waiting to be fought, or null. Same shape as raidFight(). */
export function nextFight(state) {
  const order = of(state).order;
  if (!order) return null;
  const memberIds = squadMembers(state, order.squadId).filter((c) => c.status !== 'expedition').map((c) => c.id);
  if (!memberIds.length) return null;
  const sq = state.military.squads[order.squadId];
  const silo = state.world.silos[order.siloId];
  return {
    battleId: `sortie:${order.id}`,
    kind: 'sortie',
    memberIds,
    enemy: enemyOf(state, order),
    opts: { ambush: S.ambush[order.kind], leaderId: memberIds.includes(sq.leaderId) ? sq.leaderId : memberIds[0], day: order.day, away: true },
    intro: `${whose(silo, order)}. ${KINDS[order.kind].line}`.replace(/^./, (c) => c.toUpperCase()),
    place: KINDS[order.kind].place,
    squad: sq.name,
    order,
  };
}

/** What a won sortie carries home: stores by how well it went, and guns. */
export function haul(order, res) {
  const deltas = {};
  if (!res?.outcome.win) return { deltas, guns: 0, text: '' };
  const words = [];
  for (const [k, v] of Object.entries(order.loot || {})) {
    const n = Math.round(v * res.loot);
    if (n > 0) { deltas[k] = n; words.push(`${n} ${k}`); }
  }
  const guns = order.gear || 0;
  if (guns) words.push(`${guns} ${lootGear(RACK[order.band])?.item.name || 'gun'}${guns > 1 ? 's' : ''}`);
  return { deltas, guns, text: words.join(', ') };
}

/** What the result does: loot, wounds, dose, standing, and what they lost. */
export function settleFight(state, fight, res) {
  const { order } = fight;
  const silo = state.world.silos[order.siloId];
  const win = !!res?.outcome.win;
  const kind = KINDS[order.kind];
  const name = silo?.name || 'Somebody';
  const rng = streamFor(state.meta.seed, 'sortie-home', order.id);
  const actions = [];
  const home = haul(order, res);

  actions.push(...applyResolution(state, res, { context: 'expedition', kiaKind: `killed on a sortie against ${name}` }));
  actions.push({ type: 'STAT_BUMP', stats: { raidersKilled: res.enemyKilled, sorties: 1, ...(win ? { sortiesWon: 1 } : {}) } });

  if (win) {
    actions.push({ type: 'RESOURCE_DELTA', deltas: home.deltas });
    // Guns off a raiding party go straight to whoever is empty-handed.
    const bare = fight.memberIds.filter((id) => !res.casualties.includes(id) && !state.citizens[id]?.gear?.weapon);
    for (let i = 0; i < home.guns; i++) {
      const got = lootGear(RACK[order.band]);
      if (!got) continue;
      actions.push(got.action);
      if (bare[i]) actions.push({ type: 'GEAR_ASSIGN', gearId: String(state.military.nextGearId + i), citizenId: bare[i], slot: 'weapon' });
    }
    actions.push({ type: 'ORDER_DELTA', amount: S.order, reason: 'a squad home with something to show' });
  }

  // What it does to them, and to how they feel about you.
  if (silo && order.kind === 'aid') {
    actions.push(
      { type: 'SILO_REPUTATION', siloId: silo.id, amount: win ? BAL.rivals.callReputation : Math.round(BAL.rivals.callReputation / 3) },
      remember(silo, { day: state.clock.day, kind: 'honored', weight: win ? 20 : 10, text: 'Silo 12 came when we called.' })
    );
  } else if (silo) {
    actions.push(
      { type: 'SILO_REPUTATION', siloId: silo.id, amount: S.reputation[order.kind] },
      remember(silo, { day: state.clock.day, kind: 'raided', weight: S.reputation[order.kind], text: `Silo 12 went after our ${kind.name.toLowerCase()}.` })
    );
    if (win) {
      const p = { ...silo.power };
      const patch = { lastClash: state.clock.day };
      if (order.kind === 'convoy') p.economy = Math.max(0, p.economy - 2);
      if (order.kind === 'ambush') p.military = Math.max(0, p.military - 4);
      if (order.kind === 'outpost') {
        p.economy = Math.max(0, p.economy - BAL.rivals.holdingEconomy);
        p.military = Math.max(0, p.military - 2);
        patch.holdings = Math.max(0, (silo.holdings ?? 1) - 1);
      }
      actions.push({ type: 'SILO_PATCH', siloId: silo.id, patch: { ...patch, power: p } });
      // Whoever is fighting them hears about it, and approves.
      for (const t of silo.treaties || []) {
        if (t.kind === 'war' && t.with !== PLAYER_SILO_ID) {
          actions.push({ type: 'SILO_REPUTATION', siloId: t.with, amount: S.enemyOfMyEnemy });
        }
      }
    }
  }

  // The attack that was on its way.
  if (order.strike) {
    const attack = state.rivals?.attack;
    if (win) actions.push(...callOff(state));
    else if (attack) {
      actions.push({ type: 'RIVALS_PATCH', patch: { attack: { ...attack, count: Math.max(2, attack.count - res.enemyKilled) } } });
    }
  }

  const dose = rng.int(...doseOf(state, order, order.squadId));
  const sq = state.military.squads[order.squadId]?.name || 'The squad';
  const text = order.strike && win ? `${sq} broke up the attack from ${name}.`
    : win ? `${sq} hit ${whose(silo, order)}.` : `${sq} was beaten back by ${name}.`;
  actions.push(
    { type: 'LOG', entry: { kind: 'expedition', text: `${text}${home.text ? ` They brought home ${home.text}.` : ''}` } },
    {
      type: 'SORTIE_DONE', squadId: order.squadId, day: state.clock.day, dose,
      members: fight.memberIds.filter((id) => !res.casualties.includes(id)),
      siloId: order.siloId, heat: order.kind === 'aid' ? 0 : BAL.rivals.heatPerSortie, win,
      text: win ? 'Came home from a sortie with something to show for it.' : 'Came home from a sortie that went wrong.',
      alert: { kind: win ? 'good' : 'warn', glyph: '⚔', text: home.text ? `${sq} is home with ${home.text}` : text, panel: 'airlock' },
    }
  );
  return actions;
}

export default { nextFight, settleFight, simulateDay, targets, canSend, send, chances, squadsToSend };
