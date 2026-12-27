/**
 * raid.js — somebody comes to you.
 *
 * Every other fight in this game is opt-in. The player decides to open the
 * airlock, picks the band, picks the squad, and reads a risk forecast first.
 * This is the one that arrives whether or not anybody is ready, which is what
 * makes keeping a squad *home* a decision rather than an oversight.
 *
 * Who comes, when, and how many is decided in sim/rivals.js, which announces
 * it days ahead. A scripted event can also put a party at the door directly.
 *
 * This is the resolver. It runs from the day loop, one day after the alert,
 * and it always ends with `RAID_RESOLVED` — a pending raid that cannot be
 * resolved is the bug this module exists to fix, so there is no path through
 * `simulateDay` that leaves one standing.
 *
 * Pure: (state) -> actions. No dispatch, no DOM.
 */

import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { doctrineFlag, doctrineMod } from './doctrine.js';
import { RAIDERS } from '../data/encounters.js';
import { rollEnemyForce, resolve as resolveCombat, applyResolution, odds } from './combat.js';
import { forecast as oddsInWords } from './battle.js';
import { fromTheRack, lootGear } from './military.js';
import { fullName } from './population.js';
import { inService } from './economy.js';
import { getRoom } from '../data/rooms.js';
import { PLAYER_SILO_ID } from '../data/silos.js';
import { afterRaid, allies } from './rivals.js';

const R = BAL.raid;

/**
 * Which of the four human bands turns up, from the attacker's strength.
 *
 * `strength` is the raiding silo's `power.military / 100`, so it is a rating
 * of them rather than a roll: The Anvil at military 95 sends a warband every
 * time, and a scavenger silo sends scrappers every time. Deliberately not
 * randomised — the world table tells the player who is dangerous, and a raid
 * that contradicted it would make that table a decoration.
 */
export function raiderBandFor(strength) {
  const s = Number.isFinite(strength) ? strength : 0.25;
  let i = 0;
  while (i < R.bandByStrength.length && s > R.bandByStrength[i]) i++;
  return RAIDERS[Math.min(i, RAIDERS.length - 1)];
}

/** Rooms of one kind that are running, counted by level. */
function levelsOf(state, type) {
  let n = 0;
  for (const r of Object.values(state.silo.rooms)) {
    if (r.type !== type || !inService(r) || (r.buildingUntilCycle || 0) > state.clock.cycle) continue;
    n += r.level || 1;
  }
  return n;
}

/**
 * What the silo itself adds to whoever is standing at the door: one line for
 * each room that helps, whether or not it is there yet, so the player can see
 * what to put on that level. `terrain` is the total in combat's own terms.
 */
export function siloDefence(state) {
  const D = R.defence;
  const parts = [];
  for (const type of ['airlock', 'armory', 'training_yard', 'sheriffs_office', 'holding_cells']) {
    const levels = Math.min(D.maxLevels, levelsOf(state, type));
    parts.push({ id: type, label: getRoom(type)?.name || type, levels, share: levels * D[type] });
  }
  const share = parts.reduce((a, p) => a + p.share, 0);
  // Work done for this one attack, and friends who come for it, multiply
  // whatever the rooms make of the door. Otherwise bracing would be worth less
  // the better the silo is built, and it is the one thing asked of the player.
  const attack = state.rivals?.attack;
  const V = BAL.rivals;
  const friends = attack?.unseen ? [] : allies(state);
  const sent = Math.min(V.allyMost, friends.reduce((a, s) =>
    a + V.allyAtDoor[(s.treaties || []).some((t) => t.kind === 'alliance' && t.with === PLAYER_SILO_ID) ? 'alliance' : 'defense'], 0));
  parts.push({ id: 'allies', label: friends.length ? friends.map((s) => s.name).join(', ') : 'Allies', levels: friends.length, share: sent });
  const braced = attack?.ready ? V.bracedDoor : 0;
  if (braced) parts.push({ id: 'braced', label: 'Door braced', levels: 1, share: braced });
  const swing = BAL.combat.terrainSwing;
  return {
    parts, share, allies: friends, reserves: reserveSeats(state),
    terrain: ((1 + R.homeTerrain * swing) * (1 + share) * (1 + sent) * (1 + braced) - 1) / swing,
  };
}

/**
 * Every line of the forecast at the door, in the order a player can act on
 * them: who would stand there, then what the rooms add. A line that is worth
 * nothing yet says what it would be worth.
 */
export function doorReport(state) {
  const D = R.defence;
  const n = (k) => `${k} ${k === 1 ? 'person' : 'people'}`;
  const all = defenders(state);
  const squads = state.military.squadIds
    .map((id) => state.military.squads[id])
    .filter((sq) => sq && !sq.deployed)
    .flatMap((sq) => sq.members)
    .filter((id) => all.includes(id)).length;
  const { parts, reserves } = siloDefence(state);
  const drilled = Math.min(reserves, all.length - squads);
  const others = all.length - squads - drilled;
  const pct = (x) => `+${Math.round(x * 100)}%`;
  return [
    { id: 'squads', label: 'Squads at home', value: n(squads), on: squads > 0 },
    { id: 'barracks', label: 'Barracks', on: drilled > 0, value: drilled ? n(drilled) : `${n(D.reservesPerBarracksLevel)} a level` },
    { id: 'volunteers', label: 'Volunteers', on: others > 0, value: others ? n(others) : 'when you make ready' },
    ...parts.map((p) => ({
      id: p.id, label: p.label, on: p.share > 0,
      value: p.share > 0 ? pct(p.share) : p.id === 'allies' ? 'with a defence pact' : `${pct(D[p.id])} a level`,
    })),
  ];
}

/** People a barracks can turn out besides the squads. */
function reserveSeats(state) {
  return Math.min(R.defence.maxReserves, levelsOf(state, 'barracks') * R.defence.reservesPerBarracksLevel);
}

/** Not somebody who can be asked to stand at the door. */
const AWAY = new Set(['dead', 'expedition', 'imprisoned']);

/** How much this person is needed where they are. A dark room needs nobody. */
function postOf(state, c) {
  const room = c.job && state.silo.rooms[c.job.roomId];
  if (!room || !room.powered) return 0;
  return BAL.rivals.postPenalty * (getRoom(room.type)?.category === 'life' ? 2 : 1);
}

/**
 * The best of whoever is in the silo, over working age and not in a squad.
 * People the silo can spare go first: one hurt generator hand is a brownout.
 */
function bestHands(state, n, taken) {
  if (n <= 0) return [];
  const [lo, hi] = BAL.rivals.volunteerAge;
  const worth = (c) => (c.skills?.combat || 0) + (c.stats.str + c.stats.agi) * 4 + c.health * 0.3 -
    postOf(state, c) - (c.health < BAL.rivals.hurtUnder ? BAL.rivals.hurtPenalty : 0);
  return state.citizenIds
    .map((id) => state.citizens[id])
    .filter((c) => c && !taken.has(c.id) && c.squadId == null && c.age >= lo && c.age <= hi &&
      !AWAY.has(c.status) && c.health > 40)
    .sort((a, b) => worth(b) - worth(a) || a.id - b.id)
    .slice(0, n)
    .map((c) => c.id);
}

/**
 * What standing here is likely to cost, before it is paid: the words and the
 * numbers of battle.js:forecast, for the plan the screen opens with. Consumes
 * no rng: a preview that drew from the raid's own stream would change the raid.
 *
 * Takes an attack ({strength, count}) or a bare strength.
 */
export function forecast(state, what) {
  const waiting = state.world.pendingRaid;
  const raid = typeof what === 'object' && what ? what
    : waiting?.strength === what ? waiting : { strength: what };
  const band = raiderBandFor(raid.strength);
  const count = raid.count ?? ((band.count[0] + band.count[1]) / 2) * R.sizeScale;
  const ours = defenders(state);
  if (!ours.length) return { ratio: 0, band, count, defenders: 0, verdict: null };
  const enemy = { id: band.id, def: band, count, power: band.power * count * (raid.arms ?? 1), human: true };
  const ratio = odds(state, ours, enemy, doorTerms(state, ours));
  return { ratio, band, count, defenders: ours.length, ...oddsInWords(ratio, ours.length, null, enemy) };
}

/** What the resolver is told about a fight at the door. */
function doorTerms(state, ours) {
  return { terrain: siloDefence(state).terrain, loan: fromTheRack(state, ours) };
}

/**
 * Everyone who is actually in the silo to fight.
 *
 * A squad that is outside is outside: an expedition's roster is frozen at
 * launch and its members are `status: 'expedition'`, and no amount of trouble
 * at home brings them back early. That is the cost this whole module puts a
 * price on — sending everybody out is a choice about the silo's own door.
 */
export function defenders(state) {
  const out = [];
  const seen = new Set();
  for (const id of state.military.squadIds) {
    const sq = state.military.squads[id];
    if (!sq || sq.deployed) continue;
    for (const cid of sq.members || []) {
      const c = state.citizens[cid];
      if (c && !AWAY.has(c.status) && !seen.has(cid)) {
        seen.add(cid);
        out.push(cid);
      }
    }
  }
  // Whoever a barracks has drilled, and whoever volunteered for this one.
  // Volunteers come on top of a squad: calling them has to be worth something
  // to a silo that already has one.
  const attack = state.rivals?.attack;
  const [least, most] = BAL.rivals.volunteers;
  const called = attack?.ready ? Math.max(least, Math.min(most, (attack.count || 0) + 2) - out.length) : 0;
  for (const seats of [reserveSeats(state), called]) {
    for (const id of bestHands(state, seats, seen)) {
      seen.add(id);
      out.push(id);
    }
  }

  // Muster: anyone who has carried a rifle or been trained to turns out, squad
  // or no squad.
  if (doctrineFlag(state, 'musterVeterans')) {
    for (const cid of state.citizenIds) {
      const c = state.citizens[cid];
      if (!c || seen.has(cid) || AWAY.has(c.status)) continue;
      if (c.age < BAL.citizens.workingAgeMin) continue;
      const trained = (c.skills?.combat || 0) >= BAL.military.trainedEnough;
      if (!c.traits.includes('veteran') && !trained) continue;
      seen.add(cid);
      out.push(cid);
    }
  }
  return out;
}

/** What a raid carries off: a share of the portable stores, rounded down. */
function theft(state, share) {
  const fraction = share * doctrineMod(state, 'raidTheft');
  const deltas = {};
  const taken = [];
  for (const k of R.theftKeys) {
    const have = Math.max(0, (state.resources[k] || 0) - (R.theftKeeps[k] || 0));
    const amount = Math.floor(have * fraction);
    if (amount > 0) {
      deltas[k] = -amount;
      taken.push(`${amount} ${k}`);
    }
  }
  return { deltas, taken };
}

/** What losing at the door costs, for the plan screen to say beforehand. */
export function atStake(state, count = 0) {
  const pct = Math.round(100 * R.theftOnLoss.defeat * doctrineMod(state, 'raidTheft'));
  return `If you lose, they take about ${pct}% of your stores and break ${count >= R.damageEvery ? `up to ${1 + Math.floor(count / R.damageEvery)} rooms` : 'a room'}.`;
}

/** One running room near the door, broken but never put out of use. */
function wreck(state, rng, count = 0) {
  const rooms = Object.values(state.silo.rooms).filter((r) =>
    inService(r) && (r.buildingUntilCycle || 0) <= state.clock.cycle && r.condition > R.damageFloor);
  const near = [...new Set(rooms.map((r) => r.floor))].sort((a, b) => a - b).slice(0, R.damageDepth);
  const reach = rooms.filter((r) => near.includes(r.floor));
  const hit = [];
  for (let n = 1 + Math.floor(count / R.damageEvery); n > 0 && reach.length; n--) {
    hit.push(...reach.splice(reach.indexOf(rng.pick(reach)), 1));
  }
  return hit.flatMap((room) => smash(room, Math.max(R.damageFloor, Math.round(room.condition - rng.int(R.damage[0], R.damage[1])))));
}

function smash(room, condition) {
  return [
    { type: 'ROOM_PATCH', id: room.id, patch: { condition } },
    {
      type: 'LOG',
      entry: {
        kind: 'bad', data: { floor: room.floor },
        text: `They broke what they could not carry. The ${getRoom(room.type)?.name || room.type} on level ${room.floor} is down to ${condition} of 100.`,
      },
    },
  ];
}

/** What a beaten party leaves in the corridor. */
function leftBehind(res) {
  const deltas = {};
  const taken = [];
  for (const [k, each] of Object.entries(R.leftBehind)) {
    const n = Math.round(each * (res.enemyKilled || 0));
    if (n > 0) { deltas[k] = n; taken.push(`${n} ${k}`); }
  }
  return { deltas, taken };
}

/** "12 scrap, 4 parts and 30 food", or null if they found nothing worth taking. */
function theftText(taken) {
  if (!taken.length) return null;
  if (taken.length === 1) return taken[0];
  return `${taken.slice(0, -1).join(', ')} and ${taken[taken.length - 1]}`;
}

/**
 * Who dies when there is nobody to stop it.
 *
 * Not a squad and not a choice: whoever was nearest the door. Drawn from
 * living citizens who are in the silo, weighted by nothing at all, because
 * that is the point of the scene — an undefended raid is not a fight the
 * player lost, it is a fight the player did not have.
 */
function civilianLosses(state, rng, siloName) {
  const actions = [];
  if (!rng.chance(R.undefendedDeathChance)) return actions;

  const present = state.citizenIds.filter((id) => {
    const c = state.citizens[id];
    return c && c.status !== 'dead' && c.status !== 'expedition';
  });
  if (!present.length) return actions;

  const count = Math.min(rng.int(1, R.undefendedDeathsMax), present.length);
  const pool = present.slice();
  for (let i = 0; i < count; i++) {
    const idx = rng.int(0, pool.length - 1);
    const id = pool.splice(idx, 1)[0];
    const c = state.citizens[id];
    if (!c) continue;
    actions.push({
      type: 'CITIZEN_DIE',
      id,
      cause: 'a raid',
      text: `${fullName(c)}, ${Math.floor(c.age)}, was killed when ${siloName} came through the airlock.`,
    });
  }
  return actions;
}

/**
 * The raid at the door, if its grace has run out. One that a story sent has no
 * count until sim/rivals.js has sized it, later the same day or the next.
 */
export function dueRaid(state) {
  const pending = state.world.pendingRaid;
  if (!pending?.count || state.clock.day < pending.day + R.graceDays) return null;
  return pending;
}

/**
 * The raid as a fight: who is coming, who is standing there, and what the
 * resolver needs to be told. `simulateDay` resolves it directly; with a player
 * present, Game hands it to the battle screen instead and settles the result.
 */
export function raidFight(state) {
  const pending = dueRaid(state);
  if (!pending) return null;
  const attacker = state.world.silos[pending.siloId];
  const rng = streamFor(state.meta.seed, 'raid', pending.siloId, pending.day);
  const def = raiderBandFor(pending.strength);
  const armed = { ...def, power: def.power * (pending.arms ?? 1) };
  const enemy = pending.count
    ? rollEnemyForce(rng, { ...armed, count: [pending.count, pending.count] })
    : rollEnemyForce(rng, armed, { sizeScale: R.sizeScale });
  const memberIds = defenders(state);
  return {
    battleId: `raid:${pending.siloId}:${pending.day}`,
    memberIds,
    enemy,
    opts: doorTerms(state, memberIds),
    attacker: attacker?.name || 'Somebody',
    stake: atStake(state, pending.count),
  };
}

/** Resolve any raid that has come due. Always ends with `RAID_RESOLVED`. */
export function simulateDay(state) {
  const fight = raidFight(state);
  if (!fight) return [];
  const res = fight.memberIds.length
    ? resolveCombat(state, fight.memberIds, fight.enemy, { battleId: fight.battleId, ...fight.opts })
    : null;
  return settleRaid(state, fight, res);
}

/**
 * What a finished raid costs and leaves behind. `res` is null if nobody stood.
 * The same answer every time it is asked, so the report can ask first.
 */
export function settleRaid(state, fight, res) {
  const pending = state.world.pendingRaid;
  const actions = [];
  const attacker = state.world.silos[pending.siloId];
  const siloName = fight.attacker;
  const { enemy, memberIds: ours } = fight;
  const rng = streamFor(state.meta.seed, 'raid-home', pending.siloId, pending.day);
  const def = enemy.def;

  if (!ours.length) {
    // Nobody home. This is the branch the coaching line promised and the game
    // never had.
    const { deltas, taken } = theft(state, R.undefendedTheft);
    const what = theftText(taken);
    if (Object.keys(deltas).length) actions.push({ type: 'RESOURCE_DELTA', deltas });
    actions.push(...civilianLosses(state, rng, siloName), ...wreck(state, rng, pending.count));
    actions.push({
      type: 'ORDER_DELTA',
      amount: R.orderOnSacked,
      reason: 'a raid nobody met',
    });
    actions.push({
      type: 'LOG',
      entry: {
        kind: 'alert',
        text:
          `${attacker ? `${enemy.count} of ${siloName}'s people` : `${enemy.count} raiders`} came through the airlock and nobody was standing there. ` +
          (what ? `They took ${what}.` : 'They found nothing worth carrying.'),
      },
    });
    actions.push({ type: 'STAT_BUMP', stats: { raidsLost: 1 } });
    actions.push({ type: 'RAID_RESOLVED' }, ...afterRaid(state, pending.siloId, false));
    return actions;
  }

  actions.push(
    ...applyResolution(state, res, { context: 'raid', kiaKind: 'killed defending the airlock' })
  );

  const { deltas, taken } = res.outcome.win
    ? leftBehind(res)
    : theft(state, R.theftOnLoss[res.outcome.key]);
  const what = theftText(taken);
  if (Object.keys(deltas).length) actions.push({ type: 'RESOURCE_DELTA', deltas });

  const spoils = [];
  if (res.outcome.win) {
    actions.push({ type: 'ORDER_DELTA', amount: R.orderOnRepelled, reason: 'a raid turned back' });
    actions.push({ type: 'STAT_BUMP', stats: { raidsRepelled: 1, raidersKilled: res.enemyKilled } });

    // What they left in the corridor.
    //
    // The same `drops` table an expedition rolls when it beats the same band
    // in the open — deliberately the same table, because it is the same
    // people. A Warband is a funeral in the wasteland (0-9% at every tier
    // measured) and a real fight at your own airlock on home terrain (83% at
    // tier 4), so this is where the table is actually paid, and it pays it to
    // a player who kept a squad home. Until now the only thing standing at the
    // door bought was losses that did not happen.
    for (const [gid, chance] of Object.entries(def.drops || {})) {
      if (!rng.chance(chance)) continue;
      const got = lootGear(gid);
      if (!got) continue;
      actions.push(got.action);
      spoils.push(got.item.name);
    }
  } else {
    actions.push({ type: 'STAT_BUMP', stats: { raidsLost: 1 } });
    // Held to a standstill or left the door open, they take what they can and go.
    if (res.outcome.gearLost) actions.push(...wreck(state, rng, pending.count));
  }

  // The round-by-round goes into the log as its own lines. `pushLog` keeps
  // `text` and `data` and drops anything else, and a raid has no return
  // report to carry a journal the way an expedition does — so the fight is
  // only readable if it is written here.
  const { allies: friends } = siloDefence(state);
  actions.push({
    type: 'LOG_MANY',
    entries: [
      {
        kind: 'alert',
        text:
          `${attacker ? `${enemy.count} of ${siloName}'s people` : `${enemy.count} raiders`} at the airlock, met by ${ours.length}` +
          `${friends.length ? ` and people from ${theftText(friends.map((s) => s.name))}` : ''}. ` +
          `${res.outcome.name}.` +
          (what ? (res.outcome.win ? ` They left ${what} behind.` : ` They got away with ${what}.`) : ''),
      },
      ...res.log.filter(Boolean).map((line) => ({ kind: 'combat', text: line })),
      // Named, always. A drop the player cannot read about is a drop that did
      // not happen as far as they know.
      ...(spoils.length
        ? [{
            kind: 'expedition',
            text: `Left in the corridor and carried to the Armory: ${theftText(spoils)}. ` +
              'Nobody here could have made any of it.',
          }]
        : []),
    ],
  });

  // Whoever sent them now knows what it costs.
  if (attacker) {
    actions.push({
      type: 'SILO_REPUTATION',
      siloId: pending.siloId,
      // Turning them back is the one moment a warlord silo reconsiders. Making
      // it cost standing as well turned every won raid into the next one.
      amount: res.outcome.win ? R.reputationOnRepelled : R.reputationOnSacked,
    });
  }

  actions.push({ type: 'RAID_RESOLVED' }, ...afterRaid(state, pending.siloId, res.outcome.win, res.fell.length));
  return actions;
}

export default { simulateDay, defenders, siloDefence, forecast, raiderBandFor, raidFight, settleRaid };
