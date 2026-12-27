/**
 * diplomacy.js — reputation, offers, treaties, and memory.
 *
 * The rule that gives the diplomatic layer teeth (spec §12.2): silos
 * remember. Every broken deal, every raid, every gift goes into `memory[]`
 * and decays about a point per ten days but never to zero. Break a treaty
 * with Ninefold and it is in the log forever, and their accept score carries
 * it for the rest of the campaign.
 */

import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { siloDef, ARCHETYPES, PLAYER_SILO_ID } from '../data/silos.js';
import { playerPower, specialtyResource } from './world.js';
import { readySquads } from './military.js';
import { callOff } from './rivals.js';

const D = BAL.diplomacy;

// ------------------------------------------------------------------ value ---

/** Rough market value of a resource bundle, in chits. */
const VALUE = {
  food: 1.0, water: 0.7, scrap: 0.8, parts: 3.0, alloy: 5.0, meds: 4.0,
  ammo: 2.0, fuel: 2.2, filters: 2.4, ore: 1.6, coolant: 3.0, chits: 1.0,
};

export const valueOf = (key) => VALUE[key] ?? 1;

export function bundleValue(bundle) {
  let total = 0;
  for (const [k, v] of Object.entries(bundle || {})) total += (VALUE[k] ?? 1) * v;
  return total;
}

/**
 * How badly this silo wants what you're offering. Returned as a divisor, so
 * lower means keener: a bundle made entirely of things on their needs list is
 * worth `needDiscount` more than the same value in something they already
 * have plenty of.
 */
export function needWeight(silo, bundle) {
  const entries = Object.entries(bundle || {});
  if (!entries.length) return 1;
  let total = 0;
  let wanted = 0;
  for (const [k, v] of entries) {
    const value = (VALUE[k] ?? 1) * v;
    total += value;
    if ((silo.needs || []).includes(k)) wanted += value;
  }
  const share = total > 0 ? wanted / total : 0;
  return 1 - share * BAL.diplomacy.needDiscount;
}

// ----------------------------------------------------------------- memory ---

export function remember(silo, entry) {
  return {
    type: 'SILO_MEMORY',
    siloId: silo.id,
    entry: { ...entry, weight: entry.weight ?? 0 },
  };
}

/** Net memory score: positive is goodwill, negative is grudge. */
export function memoryScore(silo) {
  let score = 0;
  for (const m of silo.memory || []) score += m.weight;
  return score;
}

export function dealsHonored(silo) {
  return (silo.memory || []).filter((m) => m.kind === 'honored').length;
}

export function dealsBroken(silo) {
  return (silo.memory || []).filter((m) => m.kind === 'broken').length;
}

// ------------------------------------------------------------ evaluation ---

/**
 * The accept score from spec §12.2, with every weight a balance number.
 * Returns the score plus the terms, so the UI can show the player *why*
 * an offer is being refused rather than just that it was.
 */
export function evaluate(state, silo, offer) {
  const mine = playerPower(state);
  const theirs = silo.power;

  const offerValue = bundleValue(offer.give);
  const askValue = bundleValue(offer.want);
  const net = offerValue - askValue;
  const weight = needWeight(silo, offer.give);

  const terms = {};
  // Generosity relative to the ask, not absolute value: offering 120 food for
  // 30 parts should read as a good deal whatever the numbers are. Divided by
  // how much they actually want what you're offering.
  terms.offer = ((net / Math.max(D.offerFloor, askValue + D.offerFloor)) * D.offerWeight) / weight;
  terms.reputation = silo.reputation * D.reputationWeight;
  terms.fear =
    theirs.military < mine.military
      ? D.fearBonus * (1 - theirs.military / Math.max(1, mine.military))
      : -D.aggressionPenaltyWeight * silo.disposition.aggression;
  terms.honesty = silo.disposition.honesty * Math.min(D.honestyDeals, dealsHonored(silo)) * D.honestyWeight;
  terms.memory = memoryScore(silo);

  // Paranoid silos hate watching you arm up.
  const growth = Math.max(0, mine.military - (state.world.lastPlayerMilitary ?? mine.military));
  terms.paranoia = -silo.disposition.paranoia * (growth / 100) * D.paranoiaWeight;

  // Some asks are just harder than others.
  terms.action = actionModifier(offer.action, silo, mine, theirs);

  const score = Object.values(terms).reduce((a, b) => a + b, 0);
  const threshold = D.thresholds[silo.archetype] ?? 50;

  return { score, threshold, terms, accepted: score > threshold };
}

function actionModifier(action, silo, mine, theirs) {
  switch (action) {
    case 'hail': return 60; // almost always answered
    case 'gift': return 45;
    case 'share_intel': return 30;
    case 'trade': return 10;
    case 'trade_agreement': return -5;
    case 'nap': return 0;
    case 'defense_pact': return -18 - silo.disposition.paranoia * 20;
    case 'alliance': return -30 - silo.disposition.paranoia * 25;
    case 'tribute':
      // They pay tribute only if they are frightened of you.
      return theirs.military < mine.military * 0.5 ? 20 : -70;
    case 'threaten':
      return theirs.military < mine.military * 0.7 ? 10 : -60;
    case 'peace': return 15 - silo.disposition.aggression * 30;
    default: return 0;
  }
}

// -------------------------------------------------------------- actions ---

export const ACTIONS = [
  { id: 'hail', label: 'Hail', desc: 'Open a channel. Costs nothing but the transmission.', needs: 'none' },
  { id: 'gift', label: 'Send a gift', desc: 'Give something and ask for nothing. Buys reputation.', needs: 'radio', give: true },
  { id: 'trade', label: 'Propose a trade', desc: 'A one-off exchange.', needs: 'radio', give: true, want: true },
  { id: 'share_intel', label: 'Share intel', desc: 'Hand over one piece of survey data your expeditions found.', needs: 'radio' },
  { id: 'trade_agreement', label: 'Trade agreement', desc: 'A recurring exchange, every few days.', needs: 'trade', give: true, want: true },
  { id: 'nap', label: 'Non-aggression pact', desc: 'Neither silo raids the other.', needs: 'radio' },
  { id: 'defense_pact', label: 'Defence pact', desc: 'Neither silo raids the other, and they send people to your door when you are attacked.', needs: 'trade' },
  { id: 'alliance', label: 'Full alliance', desc: 'A defence pact, and more of them come. They will call on you too, and saying no ends it.', needs: 'trade' },
  { id: 'tribute', label: 'Demand tribute', desc: 'Only works if they are afraid of you.', needs: 'radio', hostile: true },
  { id: 'threaten', label: 'Threaten', desc: 'Lower their disposition, raise their fear.', needs: 'radio', hostile: true },
  { id: 'war', label: 'Declare war', desc: 'Ends every pact and trade with them. They come for you more often.', needs: 'radio', hostile: true },
  { id: 'peace', label: 'Sue for peace', desc: 'Ask them to stop.', needs: 'war' },
];

/** Pacts that make another one pointless: it is signed, or a stronger one is. */
const COVERS = {
  nap: ['nap', 'defense', 'alliance'],
  defense_pact: ['defense', 'alliance'],
  alliance: ['alliance'],
  trade_agreement: ['trade_agreement'],
};
const signed = (silo, action) => (COVERS[action] || []).some((k) => hasTreaty(silo, k, PLAYER_SILO_ID));

export function availableActions(state, silo) {
  // At war *with you*, not at war with anybody.
  //
  // `hasTreaty(silo, 'war')` with no `withId` matches a war between two other
  // silos, and `WORLD_WAR` writes that treaty onto both of them. So when two
  // neighbours started fighting each other, your radio panel for each of them
  // collapsed to "Sue for peace" — refused, because you were not at war —
  // and every other option disappeared. Measured on day 175 of one campaign:
  // both raid-capable silos locked out at once, one of them raiding the
  // player sixteen days later.
  const atWar = hasTreaty(silo, 'war', PLAYER_SILO_ID);
  return ACTIONS.filter((a) => {
    if (a.needs === 'war') return atWar;
    if (atWar && a.id !== 'peace' && a.id !== 'threaten') return false;
    if (a.id === 'hail') return silo.contact === 'none';
    if (signed(silo, a.id)) return false;
    if (a.needs === 'trade') return silo.contact === 'trade' || silo.contact === 'allied';
    if (a.needs === 'radio') return silo.contact !== 'none';
    return true;
  });
}

export function hasTreaty(silo, kind, withId) {
  return (silo.treaties || []).some((t) => t.kind === kind && (withId === undefined || t.with === withId));
}

/**
 * Why a message cannot go out right now, or null. Everything that is not about
 * whether they would say yes: a silo answers one message of a kind at a time,
 * survey data has to be found before it can be handed over, and nobody sends a
 * hundred alloy for a thank-you.
 */
export function refusal(state, silo, action, offer = {}) {
  if (silo.status === 'collapsed') return 'Nobody answers there.';
  if (action === 'hail' && silo.contact !== 'none') return 'You are already talking to them.';
  if (signed(silo, action)) return 'That is already signed.';
  if (action === 'gift' && silo.reputation >= D.giftsUpTo) return 'They have had enough presents. Trade with them, or do them a favour.';
  const wait = waitFor(state, silo, action);
  if (wait > 0) {
    const days = `${wait} day${wait === 1 ? '' : 's'}`;
    return action === 'trade' ? `Their next cart is ready in ${days}.`
      : action === 'gift' ? `It is too soon for another gift. Try in ${days}.`
      : `They have given you their answer. Ask again in ${days}.`;
  }
  if (action === 'share_intel' && (state.stats?.intel || 0) < 1) {
    return 'You have nothing to tell them. Expeditions bring back survey data.';
  }
  for (const [k, v] of Object.entries(offer.give || {})) {
    if ((state.resources[k] || 0) < v) return `You do not have ${v} ${k}.`;
  }
  const ask = bundleValue(offer.want);
  const most = D.maxAskRatio[hasTreaty(silo, 'alliance', PLAYER_SILO_ID) ? 'ally' : 'other'];
  if (ask > 0 && ask > bundleValue(offer.give) * most) return 'You are asking for more than your offer is worth.';
  return null;
}

/** Days until a silo will listen to this again, or 0. */
export function waitFor(state, silo, action) {
  return Math.max(0, (silo.asked?.[action] ?? -Infinity) + (D.cooldownDays[action] ?? 0) - state.clock.day);
}

/** How a silo talks to you, from least to most. An offer never takes it down a step. */
const CLOSER = ['none', 'radio', 'trade', 'allied'];
const closer = (silo, to) => (CLOSER.indexOf(to) > CLOSER.indexOf(silo.contact) ? to : silo.contact);

/** "40 food and 10 meds" */
const listed = (bundle) => {
  const words = Object.entries(bundle).map(([k, v]) => `${Math.round(v)} ${k}`);
  return words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
};

/** A promise not to fight turns round anybody they had already sent. */
const turnBack = (state, silo) => (state.rivals?.attack?.siloId === silo.id
  ? { actions: callOff(state), text: ' The party they had sent has turned back.' }
  : { actions: [], text: '' });

/** Good standing earned today, held to what one day can earn. */
function earn(state, silo, amount) {
  const day = state.clock.day;
  const today = silo.earned?.day === day ? silo.earned.amount : 0;
  const got = Math.max(0, Math.min(amount, D.maxReputationPerDay - today));
  return [
    { type: 'SILO_REPUTATION', siloId: silo.id, amount: got },
    { type: 'SILO_PATCH', siloId: silo.id, patch: { earned: { day, amount: today + got } }, emit: false },
  ];
}

/** Perform a diplomatic action. Returns actions. */
export function perform(state, siloId, action, offer = {}) {
  const silo = state.world.silos[siloId];
  if (!silo || refusal(state, silo, action, offer)) return [];
  const day = state.clock.day;
  const out = [];
  const asked = { ...(silo.asked || {}), [action]: day };

  const full = { action, give: offer.give || {}, want: offer.want || {} };

  // Hostile actions don't get evaluated — you're telling them, not asking.
  if (action === 'war') {
    if (hasTreaty(silo, 'war', PLAYER_SILO_ID)) return [];
    out.push({ type: 'SILO_TREATY', siloId, removeAll: true, with: PLAYER_SILO_ID });
    out.push({ type: 'SILO_TREATY', siloId, treaty: { kind: 'war', with: PLAYER_SILO_ID, since: day }, add: true });
    out.push({ type: 'SILO_PATCH', siloId, patch: { contact: 'war' } });
    out.push({ type: 'SILO_REPUTATION', siloId, amount: -50 });
    out.push(remember(silo, { day, kind: 'war_declared', weight: -30, text: 'Silo 12 declared war.' }));
    out.push({
      type: 'LOG',
      entry: { kind: 'diplomacy', text: `War declared on ${silo.name}. Every treaty with them is void.` },
    });
    // Everyone else notices.
    out.push({ type: 'BROADCAST_REPUTATION', amount: -6, except: [siloId], reason: 'declaring war' });
    return out;
  }

  const verdict = evaluate(state, silo, full);
  const rng = streamFor(state.meta.seed, 'diplomacy', siloId, day);

  if (!verdict.accepted) {
    out.push({
      type: 'LOG',
      entry: { kind: 'diplomacy', text: `${silo.name} declined. ${refusalText(silo, action, verdict)}` },
    });
    if (action === 'threaten' || action === 'tribute') {
      out.push({ type: 'SILO_REPUTATION', siloId, amount: -8 });
      out.push(remember(silo, { day, kind: 'threatened', weight: -8, text: 'Silo 12 tried to lean on us.' }));
    }
    out.push({ type: 'SILO_PATCH', siloId, patch: { asked, lastOffer: { day, action, accepted: false } } });
    return out;
  }

  // ---- accepted -----------------------------------------------------------
  switch (action) {
    case 'hail':
      out.push({ type: 'SILO_PATCH', siloId, patch: { contact: 'radio', known: true } });
      out.push({
        type: 'LOG',
        entry: { kind: 'diplomacy', text: `${silo.name} answered. ${greeting(silo)}` },
      });
      if (!state.flags.firstContact) {
        out.push({ type: 'FLAG_SET', flags: { firstContact: true } });
      }
      break;

    case 'gift': {
      const deltas = {};
      for (const [k, v] of Object.entries(full.give)) deltas[k] = -v;
      const value = bundleValue(full.give);
      out.push({ type: 'RESOURCE_DELTA', deltas });
      out.push(...earn(state, silo, Math.min(value * D.giftRepPerValue, D.giftsUpTo - silo.reputation)));
      out.push(remember(silo, { day, kind: 'gift', weight: value * 0.02, text: 'Silo 12 sent us something for nothing.' }));
      out.push({ type: 'LOG', entry: { kind: 'diplomacy', text: `${silo.name} accepted the gift: ${listed(full.give)}.` } });
      break;
    }

    case 'trade': {
      const deltas = {};
      for (const [k, v] of Object.entries(full.give)) deltas[k] = (deltas[k] || 0) - v;
      for (const [k, v] of Object.entries(full.want)) deltas[k] = (deltas[k] || 0) + v;
      out.push({ type: 'RESOURCE_DELTA', deltas });
      out.push(...earn(state, silo, D.tradeRepPerDeal));
      out.push({ type: 'SILO_PATCH', siloId, patch: { contact: closer(silo, 'trade') } });
      out.push(remember(silo, { day, kind: 'honored', weight: 2, text: 'We traded with Silo 12 and it went fine.' }));
      out.push({ type: 'STAT_BUMP', stats: { tradesCompleted: 1 } });
      out.push({ type: 'ORDER_DELTA', amount: BAL.order.tradeBonus, reason: 'a successful trade' });
      out.push({ type: 'LOG', entry: { kind: 'diplomacy', text: `Trade with ${silo.name} done: ${listed(full.give)} sent${Object.keys(full.want).length ? `, ${listed(full.want)} received` : ''}.` } });
      break;
    }

    case 'share_intel':
      out.push(...earn(state, silo, D.intelReputation));
      out.push({ type: 'STAT_BUMP', stats: { intel: -1 } });
      out.push(remember(silo, { day, kind: 'gift', weight: 3, text: 'Silo 12 shared survey data.' }));
      out.push({ type: 'LOG', entry: { kind: 'diplomacy', text: `${silo.name} took the survey data and thanked you for it.` } });
      break;

    case 'trade_agreement':
      out.push({
        type: 'SILO_TREATY',
        siloId,
        add: true,
        treaty: { kind: 'trade_agreement', with: PLAYER_SILO_ID, since: day, give: full.give, want: full.want, everyDays: 4 },
      });
      out.push({ type: 'SILO_PATCH', siloId, patch: { contact: closer(silo, 'trade') } });
      out.push({ type: 'LOG', entry: { kind: 'diplomacy', text: `${silo.name} signed a trade agreement: every 4 days, ${listed(full.give)} for ${listed(full.want) || 'nothing'}.` } });
      break;

    case 'nap':
    case 'defense_pact':
    case 'alliance': {
      const kind = action === 'nap' ? 'nap' : action === 'defense_pact' ? 'defense' : 'alliance';
      out.push({ type: 'SILO_TREATY', siloId, add: true, treaty: { kind, with: PLAYER_SILO_ID, since: day } });
      out.push({ type: 'SILO_PATCH', siloId, patch: { contact: closer(silo, kind === 'alliance' ? 'allied' : 'trade') } });
      out.push(...earn(state, silo, 10));
      const back = turnBack(state, silo);
      out.push(...back.actions);
      out.push({
        type: 'LOG',
        entry: {
          kind: 'diplomacy',
          text:
            (kind === 'alliance'
              ? `${silo.name} has allied with Silo 12. They will call on you, and refusing ends it.`
              : `${silo.name} signed a ${kind === 'nap' ? 'non-aggression pact' : 'defence pact'}.`) + back.text,
        },
      });
      break;
    }

    case 'tribute': {
      const take = tributeBundle(silo, rng);
      out.push({ type: 'RESOURCE_DELTA', deltas: take });
      out.push({ type: 'SILO_REPUTATION', siloId, amount: -18 });
      out.push(remember(silo, { day, kind: 'extorted', weight: -20, text: 'Silo 12 took tribute from us.' }));
      out.push({
        type: 'LOG',
        entry: {
          kind: 'diplomacy',
          text: `${silo.name} paid. ${Object.entries(take).map(([k, v]) => `${Math.round(v)} ${k}`).join(', ')}. They will not forget it.`,
        },
      });
      break;
    }

    case 'threaten':
      out.push({ type: 'SILO_REPUTATION', siloId, amount: -12 });
      out.push({ type: 'SILO_PATCH', siloId, patch: { disposition: { ...silo.disposition, paranoia: Math.min(1, silo.disposition.paranoia + 0.1) } } });
      out.push(remember(silo, { day, kind: 'threatened', weight: -12, text: 'Silo 12 threatened us and meant it.' }));
      out.push({ type: 'LOG', entry: { kind: 'diplomacy', text: `${silo.name} backed down. They will remember who made them.` } });
      break;

    case 'peace': {
      const back = turnBack(state, silo);
      out.push(...back.actions);
      out.push({ type: 'SILO_TREATY', siloId, remove: 'war', with: PLAYER_SILO_ID });
      out.push({ type: 'SILO_PATCH', siloId, patch: { contact: 'radio' } });
      out.push({ type: 'LOG', entry: { kind: 'diplomacy', text: `${silo.name} has agreed to stop. For now.${back.text}` } });
      break;
    }
  }

  out.push({ type: 'SILO_PATCH', siloId, patch: { asked, lastOffer: { day, action, accepted: true } } });
  return out;
}

function tributeBundle(silo, rng) {
  const def = siloDef(silo.id);
  const key = specialtyResource(def?.specialty) || 'chits';
  return { [key]: rng.int(30, 90), chits: rng.int(20, 60) };
}

function greeting(silo) {
  const arch = ARCHETYPES[silo.archetype]?.name || '';
  switch (silo.archetype) {
    case 'merchant': return 'They want to know what you have before they want to know who you are.';
    case 'warlord': return 'They took the call. That is not the same as being pleased about it.';
    case 'agrarian': return 'They sound relieved to hear another voice.';
    case 'archivist': return 'A single voice, unhurried, asking whether you have read the Compact.';
    case 'theocratic': return 'They opened with a blessing and then asked what you wanted.';
    case 'democratic': return 'Nine people took turns speaking. It took a while.';
    case 'slaver': return 'They asked, immediately, how many people you have.';
    case 'scientific': return 'They wanted your atmospheric readings before your name.';
    default: return `${arch}. Cautious, but talking.`;
  }
}

function refusalText(silo, action, verdict) {
  const worst = Object.entries(verdict.terms).sort((a, b) => a[1] - b[1])[0];
  switch (worst?.[0]) {
    case 'reputation': return 'They do not think much of Silo 12.';
    case 'memory': return 'They brought up something you did.';
    case 'paranoia': return 'They have noticed how fast you are arming.';
    case 'fear': return 'They are not frightened of you, and it shows.';
    case 'offer': return 'The offer was not worth what you asked for.';
    default: return 'No reason given.';
  }
}

// -------------------------------------------------------------- daily AI ---

/**
 * Runs every three game days per contacted silo (spec §12.2): memory decays,
 * standing agreements pay out, and allies call for help.
 */
export function simulateTick(state) {
  const actions = [];
  const day = state.clock.day;
  if (day - (state.world.lastDiploDay || 0) < D.evaluateEveryDays) return actions;
  actions.push({ type: 'DIPLO_TICK', day, emit: false });

  const rng = streamFor(state.meta.seed, 'diplomacy-tick', day);

  for (const silo of Object.values(state.world.silos)) {
    if (silo.contact === 'none') continue;

    // Standing trade agreements pay out. Deadline-based rather than modulo:
    // the diplomacy tick runs every three days and the agreement runs every
    // four, so an exact-match test silently skips most payments.
    for (const t of silo.treaties || []) {
      if (t.kind !== 'trade_agreement' || silo.status === 'collapsed') continue;
      const due = t.nextDay ?? t.since + (t.everyDays || 4);
      if (day < due) continue;
      const deltas = {};
      let affordable = true;
      for (const [k, v] of Object.entries(t.give || {})) {
        if ((state.resources[k] || 0) < v) affordable = false;
        deltas[k] = -(v);
      }
      if (!affordable) {
        // Failing to hold up your end is remembered.
        actions.push({ type: 'SILO_TREATY', siloId: silo.id, remove: 'trade_agreement' });
        actions.push({ type: 'SILO_REPUTATION', siloId: silo.id, amount: D.treatyBreakRep });
        actions.push(
          remember(silo, { day, kind: 'broken', weight: -18, text: 'Silo 12 could not deliver on a standing agreement.' })
        );
        actions.push({
          type: 'LOG',
          entry: { kind: 'diplomacy', text: `The standing agreement with ${silo.name} has lapsed. You could not deliver.` },
        });
        continue;
      }
      for (const [k, v] of Object.entries(t.want || {})) deltas[k] = (deltas[k] || 0) + v;
      actions.push({ type: 'RESOURCE_DELTA', deltas, emit: false });
      actions.push({
        type: 'SILO_TREATY',
        siloId: silo.id,
        add: true,
        treaty: { ...t, nextDay: day + (t.everyDays || 4) },
      });
      actions.push(remember(silo, { day, kind: 'honored', weight: 1.5, text: 'A shipment arrived on time.' }));
    }

    // Allies call you in. Refusing is expensive and public.
    if (silo.status !== 'collapsed' && hasTreaty(silo, 'alliance', PLAYER_SILO_ID) && rng.chance(D.callToArmsChance)) {
      actions.push({
        type: 'WORLD_EVENT_QUEUE',
        event: { kind: 'call_to_arms', siloId: silo.id, day: day + 1 },
      });
    }

  }

  actions.push({ type: 'MEMORY_DECAY', rate: D.memoryDecayPer10Days / 10, emit: false });
  return actions;
}

// -------------------------------------------------------------- conquest ---

/**
 * The ladder, as the player reads it on the silo card.
 *
 * Each line says what the stage *buys*, not only what it costs. It used to
 * do the opposite, and stages one and two are 22 of every 28 sorties — 132 of
 * 168 squad-days in a measured campaign — with no loot, no artifacts and no
 * casualties by design. Escalation the player cannot see is paperwork.
 *
 * Scout gave only its cost ("Failure alerts them"). Undermine gave fiction —
 * "cut their power or water, turn a faction" — while the actual effect is a
 * flat `undermineDefenseReduction` off the garrison, which is the one number
 * that would make it feel like an achievement and was never shown. Breach
 * gave a requirements list rather than the fact that it opens the storerooms.
 */
export const CONQUEST_STAGES = [
  {
    id: 'scout',
    name: 'Scout',
    desc: `${BAL.conquest.scoutRunsRequired} clean approach runs to map their defences. Nothing comes home but the map, and failure alerts them.`,
  },
  {
    id: 'undermine',
    name: 'Undermine',
    desc: `Cut their power, turn a faction, starve their trade. Takes ${Math.round(BAL.conquest.undermineDefenseReduction * 100)}% off their garrison for every fight that follows.`,
  },
  {
    id: 'breach',
    name: 'Breach',
    desc: `The whole garrison at the door. Forcing it opens their storerooms, about ${Math.round(BAL.conquest.sack.breachShare * 100)}% of what they hold. Needs breaching charges, ${BAL.conquest.breachSquadsRequired}+ crewed squads and tier-${BAL.conquest.breachSuitTier} suits.`,
  },
  {
    id: 'hold',
    name: 'Hold',
    desc: `${BAL.conquest.holdCombats} more fights inside with what they carried in. Winning them all takes the silo, the rest of its stores and whatever is in its archive. Then ${BAL.conquest.holdGarrisonDays} days of garrison, or they throw you out.`,
  },
];

export function conquestState(state, siloId) {
  const silo = state.world.silos[siloId];
  return silo?.conquest || { stage: null, scoutRuns: 0, undermined: false, defenseMult: 1 };
}

export function canAdvance(state, siloId) {
  const silo = state.world.silos[siloId];
  if (!silo) return { ok: false, reason: 'No such silo.' };
  if (silo.status === 'collapsed') return { ok: false, reason: 'There is nothing left there to take.' };
  const c = conquestState(state, siloId);
  const research = state.research.completed;

  if (!c.stage || c.stage === 'scout') {
    if (c.scoutRuns < BAL.conquest.scoutRunsRequired) {
      return {
        ok: false,
        stage: 'scout',
        reason: `${c.scoutRuns}/${BAL.conquest.scoutRunsRequired} approach runs completed. Send another.`,
      };
    }
    return { ok: true, stage: 'undermine' };
  }
  if (c.stage === 'undermine') {
    if (!c.undermined) return { ok: false, stage: 'undermine', reason: 'Their defences are still intact.' };
    return { ok: true, stage: 'breach' };
  }
  if (c.stage === 'breach') {
    if (!research.includes('breaching_charges')) {
      return { ok: false, stage: 'breach', reason: 'Breaching charges are not researched.' };
    }
    const ready = readySquads(state).length;
    if (ready < BAL.conquest.breachSquadsRequired) {
      return { ok: false, stage: 'breach', reason: `Needs ${BAL.conquest.breachSquadsRequired} squads standing by; ${ready} are.` };
    }
    return { ok: true, stage: 'hold' };
  }
  // The stage this function never had. A won breach writes stage 'hold', and
  // every value that is not scout/undermine/breach fell through to "Already
  // taken." — so a silo whose door had just been forced reported itself as
  // conquered and refused the assault that actually takes it. It never showed
  // up because nothing in the game wrote 'hold' in the first place: the only
  // caller was a test that stopped at breach.
  //
  // Note the contract, which the rest of this function set and which is
  // asserted in test/conquest.mjs: on success `stage` is the stage you may
  // now *reach*, not the one you are on. `ok: false` means "this stage is not
  // finished", not "you may not attempt it" — see `canLaunchRun` in
  // sim/conquest.js, which is what actually gates sending a squad.
  if (c.stage === 'hold') {
    const ready = readySquads(state).length;
    if (!ready) return { ok: false, stage: 'hold', reason: 'Every squad is already out.' };
    return { ok: true, stage: 'hold' };
  }
  return { ok: false, reason: 'Already taken.' };
}

export default { evaluate, perform, refusal, simulateTick, availableActions, bundleValue, conquestState };
