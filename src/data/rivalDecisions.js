/**
 * rivalDecisions.js — questions the other silos put to you. See data/decisions.js.
 */

import { BAL } from '../config/balance.js';
import { PLAYER_SILO_ID } from './silos.js';
import { fullName } from '../sim/population.js';
import { forecast, defenders } from '../sim/raid.js';
import { attackOn, priceOf, callOff, announce, partyOf, raidForce, madeReady } from '../sim/rivals.js';
import { canSend, send, strikeTarget, aidTarget, chances } from '../sim/sorties.js';
import { remember } from '../sim/diplomacy.js';
import { forecast as oddsInWords } from '../sim/battle.js';

const people = (n) => `${n} ${n === 1 ? 'person' : 'people'}`;
const log = (kind, text) => ({ type: 'LOG', entry: { kind, text } });
const nameOf = (s, d) => s.world.silos[d.siloId]?.name || 'Somebody';

const words = (ratio, n) => (n ? oddsInWords(ratio, n, null, { human: true }).verdict : 'Nobody is there to meet them.');

/** A squad order from a card, or why it cannot be one. */
function sendOption(s, target) {
  const can = canSend(s);
  if (!can.ok) return { blocked: can.reason };
  const sq = s.military.squads[can.squadId];
  return { detail: `${sq.name} goes today. ${chances(s, target, can.squadId)?.verdict || ''}` };
}

export const RIVAL_DECISIONS = {
  raid_warning: {
    eyebrow: 'Attack coming',
    // One attack at a time, so the card is about that one, whoever it was raised for.
    title: (s, d) => `${attackOn(s)?.name || nameOf(s, d)} is coming`,
    text: (s, d) => {
      const a = attackOn(s);
      if (!a) return 'They are not coming any more.';
      const now = forecast(s, a);
      const from = a.siloId ? `from ${a.name} ` : '';
      return `About ${a.count}${a.arms ? ' well armed' : ''} people ${from}will be at the airlock ${a.when}. They want your stores. ` +
        (now.defenders ? `If you give no order, ${people(now.defenders)} will meet them. ${words(now.ratio, now.defenders)}`
          : 'If you give no order, nobody will be there to meet them.');
    },
    art: 'cutaway_airlock',
    days: 2,
    urgent: true,
    options: (s, d) => {
      const attack = s.rivals?.attack;
      if (!attack) return [{ id: 'ready', label: 'Stand down', detail: 'They are not coming any more.' }];
      const f = forecast(madeReady(s), attack);
      // On the last day they are past the road, and a party with no silo was never on it.
      const late = s.world.pendingRaid || !attack.siloId;
      return [
        {
          id: 'ready', label: 'Make ready', tone: 'good',
          detail: `${people(f.defenders)} at a braced door. ${words(f.ratio, f.defenders)}`,
        },
        ...(late ? [] : [{ id: 'strike', label: 'Strike first', ...sendOption(s, strikeTarget(s, attack)) }]),
        {
          id: 'pay', label: 'Pay them off', cost: priceOf(s, attack), tone: 'bad',
          detail: 'They go home. Next time they ask for more.',
        },
      ];
    },
    answer: (s, d, choice) => {
      const attack = s.rivals?.attack;
      if (!attack) return [];
      const name = attackOn(s).name;
      if (choice === 'pay') {
        return [
          ...callOff(s, { paid: true }),
          { type: 'SILO_REPUTATION', siloId: attack.siloId, amount: 3 },
          log('diplomacy', `You paid ${name} to stay away. They counted it twice.`),
        ];
      }
      if (choice === 'strike') return send(s, strikeTarget(s, attack), null);
      const before = new Set(defenders(s));
      const more = defenders(madeReady(s)).filter((id) => !before.has(id)).map((id) => fullName(s.citizens[id]));
      return [
        { type: 'RIVALS_PATCH', patch: { attack: { ...attack, ready: true } } },
        log('alert', `The door is braced.${more.length ? ` ${more.join(', ')} volunteered to stand at it.` : ''}`),
      ];
    },
    lapse: 'nothing', // no order given: whoever is on watch meets them, and the door is as it was
  },

  tithe: {
    eyebrow: 'The Anvil',
    title: 'The tithe is due',
    text: 'Marshal Sayen has sent a number. If you do not pay it, she sends people instead.',
    art: 'cutaway_radio_room',
    days: 2,
    urgent: true,
    options: (s, d) => [
      { id: 'pay', label: 'Pay it', cost: d.cost, detail: `The Anvil will not attack for ${BAL.rivals.titheEveryDays} days.` },
      { id: 'refuse', label: 'Refuse', tone: 'bad', detail: 'They attack within days, and in numbers.' },
    ],
    answer: (s, d, choice) => {
      const day = s.clock.day;
      const anvil = s.world.silos[d.siloId];
      if (choice === 'pay') {
        const until = day + BAL.rivals.titheEveryDays;
        return [
          // Announced since she asked: paying is what turns them round.
          ...(s.rivals?.attack?.siloId === d.siloId ? callOff(s) : []),
          { type: 'RIVALS_PATCH', patch: { titheDay: until, quietUntil: until } },
          { type: 'SILO_REPUTATION', siloId: d.siloId, amount: 4 },
          { type: 'ORDER_DELTA', amount: -2, reason: 'paying the Anvil' },
          log('diplomacy', `The tithe went out on a cart. The Anvil will leave you alone until day ${until}.`),
        ];
      }
      const party = partyOf(raidForce(s, anvil, day + 3) * BAL.rivals.titheRefusedSize);
      return [
        { type: 'SILO_REPUTATION', siloId: d.siloId, amount: -10 },
        log('diplomacy', 'You told the Anvil no. The channel closed before you had finished.'),
        // Already busy with somebody else: they are owed one.
        ...(s.rivals?.attack || s.world.pendingRaid
          ? [{ type: 'RIVALS_PATCH', patch: { titheDay: day + 4 } }]
          : [{ type: 'RIVALS_PATCH', patch: { titheDay: day + BAL.rivals.titheRefusedDays } }, ...announce(s, anvil, party, day + 3)]),
      ];
    },
    lapse: 'refuse',
  },

  call_to_arms: {
    eyebrow: 'An ally calls',
    title: (s, d) => `${nameOf(s, d)} needs you`,
    text: (s, d) => `${nameOf(s, d)} is under attack and wants the squad you promised.`,
    art: 'cutaway_radio_room',
    days: BAL.rivals.callDays,
    urgent: true,
    options: (s, d) => {
      const ally = s.world.silos[d.siloId];
      return [
        { id: 'go', label: 'Send a squad', tone: 'good', ...sendOption(s, aidTarget(s, ally)) },
        { id: 'refuse', label: 'Say no', tone: 'bad', detail: 'The alliance ends, and every silo hears why.' },
      ];
    },
    answer: (s, d, choice) => {
      const ally = s.world.silos[d.siloId];
      if (!ally || ally.status === 'collapsed') return [log('diplomacy', 'The call stopped before you could answer it.')];
      if (choice === 'go') return send(s, aidTarget(s, ally), null);
      const D = BAL.diplomacy;
      return [
        { type: 'SILO_REPUTATION', siloId: ally.id, amount: D.allyCallToArmsRefusalRep },
        { type: 'SILO_TREATY', siloId: ally.id, remove: 'alliance', with: PLAYER_SILO_ID },
        { type: 'SILO_PATCH', siloId: ally.id, patch: { contact: 'radio' } },
        remember(ally, { day: s.clock.day, kind: 'broken', weight: -35, text: 'We called and Silo 12 did not come.' }),
        { type: 'BROADCAST_REPUTATION', amount: D.allyCallToArmsBroadcastRep, except: [ally.id], reason: 'Silo 12 refusing a call to arms' },
        log('diplomacy', `Nobody went to ${ally.name}. The alliance is over and everyone heard.`),
      ];
    },
    lapse: 'refuse',
  },
};
