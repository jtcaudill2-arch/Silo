/**
 * expedition.js — the wasteland.
 *
 * The determinism rule from spec §3.4 is the important one here. An
 * expedition in flight when the player closes the tab is **not** replayed
 * tick-by-tick during catch-up. It resolves once, at its scheduled return
 * day, from a stream seeded on the expedition id — so the result is the same
 * whether the player watched it, fast-forwarded past it, or was asleep. There
 * is no save-scumming, and catch-up stays cheap.
 *
 * That means `resolveExpedition` must be a pure function of
 * (seed, expeditionId, the squad as it left, the destination) — nothing about
 * *when* it is called may change the outcome.
 */

import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { poolFor, getEnemy } from '../data/encounters.js';
import { LOOT, getItem } from '../data/items.js';
import { ARTIFACTS } from '../data/research.js';
import { getRoom } from '../data/rooms.js';
import { fullName, makeCitizen } from './population.js';
import { effects as researchEffects } from './research.js';
import { rollEnemyForce, resolve as resolveCombat, applyResolution, ammoAppetite, averageSuitStat, odds } from './combat.js';
import { forecast as oddsInWords, inWords } from './battle.js';
import { squadMembers, readiness, lootGear } from './military.js';
import { isConquestRun, resolveRun as resolveConquestRun, canLaunchRun, accumulate } from './conquest.js';
import { doctrineMod, deconLeaves } from './doctrine.js';

export const BANDS = BAL.expedition.bands;

export function getBand(key) {
  return BANDS.find((b) => b.key === key) || BANDS[0];
}

export function bandIndex(key) {
  return Math.max(0, BANDS.findIndex((b) => b.key === key));
}

// ---------------------------------------------------------------- launch ---

export function airlockCapacity(state) {
  let cap = 0;
  for (const room of Object.values(state.silo.rooms)) {
    const def = getRoom(room.type);
    if (def?.provides?.airlock && room.powered && room.buildingUntilCycle === 0) {
      cap += def.provides.deconCapacity * room.level;
    }
  }
  return cap;
}

/**
 * What the airlock has to be able to hand over before it opens.
 *
 * `appetite` is the squad's mean `stats.ammo` — see `ammoAppetite` in
 * combat.js. Food, water and meds are per body and do not care what anybody is
 * carrying; ammunition is per *weapon*, which is the whole cost side of the
 * appetite stat. It defaults to 1.0, which is the Service Rifle, which is the
 * number the game charged for everybody before there were per-item stats.
 */
export function supplyCost(band, memberCount, appetite = 1) {
  const days = band.travelDays;
  const S = BAL.expedition.supplies;
  return {
    food: Math.ceil(S.foodPerMemberPerDay * memberCount * days),
    water: Math.ceil(S.waterPerMemberPerDay * memberCount * days),
    meds: Math.ceil(S.medsPerMemberPerDay * memberCount * days),
    ammo: Math.ceil(S.ammoPerMemberPerDay * memberCount * days * appetite),
  };
}

/** The squad as it will go out, for anything that needs their gear. */
function rosterCitizens(state, ids) {
  return ids.map((id) => state.citizens[id]).filter(Boolean);
}

/**
 * How far out a squad's worst suit will take it. The suit's own `stats.band`,
 * not its rank: they agree for the crafted four, and part company for the
 * Registry Skin, a tier-5 suit that opens the Scar and not some ground past it.
 */
export function suitBand(state, squadId) {
  const members = squadMembers(state, squadId);
  return members.length ? Math.min(...members.map((c) => getItem(state.military.gear[c.gear?.suit]?.item)?.stats?.band ?? 0)) : 0;
}

export function canLaunch(state, squadId, bandKey) {
  const sq = state.military.squads[squadId];
  if (!sq) return { ok: false, reason: 'No such squad.' };
  if (sq.deployed) return { ok: false, reason: `${sq.name} is already outside.` };

  const members = squadMembers(state, squadId);
  if (members.length < BAL.military.squadMin) {
    return { ok: false, reason: `A squad needs at least ${BAL.military.squadMin} people. ${sq.name} has ${members.length}.` };
  }

  const cap = airlockCapacity(state);
  if (cap <= 0) return { ok: false, reason: 'No working Airlock. Nothing leaves the silo without one.' };
  if (members.length > cap) {
    return {
      ok: false,
      reason: `The Airlock can decontaminate ${cap} at a time. ${sq.name} is ${members.length} strong — upgrade it or send fewer.`,
    };
  }

  const band = getBand(bandKey);
  const suits = members.map((c) => (c.gear?.suit ? state.military.gear[c.gear.suit] : null));
  const missing = suits.filter((s) => !s).length;
  if (missing) {
    return { ok: false, reason: `${missing} of the squad have no env-suit. Nobody goes out without one.` };
  }
  const worstTier = suitBand(state, squadId);
  if (worstTier < band.suitTier) {
    return {
      ok: false,
      reason: `${band.name} needs tier-${band.suitTier} suits. The worst one going out is tier ${worstTier}.`,
    };
  }

  const cost = supplyCost(band, members.length, ammoAppetite(state, members));
  for (const [k, v] of Object.entries(cost)) {
    if ((state.resources[k] || 0) < v) {
      return { ok: false, reason: `Not enough ${k} to supply ${members.length} for ${band.travelDays} days (needs ${v}).` };
    }
  }

  return { ok: true, cost, band, members };
}

export function launch(state, squadId, bandKey, opts = {}) {
  const check = canLaunch(state, squadId, bandKey);
  if (!check.ok) return [];
  const { cost, band, members } = check;
  const sq = state.military.squads[squadId];

  const deltas = {};
  for (const [k, v] of Object.entries(cost)) deltas[k] = -v;

  const id = state.expeditions.nextId;
  const expedition = {
    id,
    squadId,
    band: bandKey,
    target: opts.target ?? null,
    purpose: opts.purpose ?? 'salvage',
    launchDay: state.clock.day,
    returnDay: state.clock.day + band.travelDays,
    // The roster is frozen at launch: the outcome must not depend on anything
    // that happens in the silo while they're gone.
    roster: members.map((c) => c.id),
    leaderId: sq.leaderId ?? members[0].id,
    resolved: false,
  };

  return [
    { type: 'RESOURCE_DELTA', deltas },
    { type: 'EXPEDITION_LAUNCH', expedition },
    { type: 'SQUAD_PATCH', id: squadId, patch: { deployed: true, assignment: 'expedition' } },
    ...members.map((c) => ({ type: 'CITIZEN_STATUS', id: c.id, status: 'expedition' })),
    { type: 'STAT_BUMP', stats: { expeditionsLaunched: 1 } },
    {
      type: 'LOG',
      entry: {
        kind: 'expedition',
        text: `${sq.name} went out through the airlock: ${members.length} people, ${band.name}, back in ${band.travelDays} day${band.travelDays === 1 ? '' : 's'}.`,
      },
    },
  ];
}

/**
 * Send a squad against another silo, on whichever conquest stage is current.
 *
 * A conquest run is an ordinary expedition — same band, same suit tier, same
 * supplies, same airlock capacity, same days out — so it goes through
 * `launch` rather than around it. What makes it a conquest is the `target`
 * and `purpose` it carries, which `resolveExpedition` reads at the top to
 * send it to sim/conquest.js instead of into the salvage pipeline below.
 *
 * It lives here rather than in conquest.js because conquest.js is imported
 * *by* this module; putting the launcher there would close the cycle.
 *
 * Returns actions, or [] if either gate refuses — conquest's, for whether the
 * stage can be attempted at all, and `canLaunch`, for whether this squad can
 * go outside.
 */
export function launchConquest(state, squadId, siloId) {
  const gate = canLaunchRun(state, siloId);
  if (!gate.ok) return [];
  // One run at a time against one silo.
  //
  // Without this, two squads sent at the same target both froze the same
  // `purpose` and both read the same pre-dispatch state, and the results were
  // not merely redundant — they were wrong. Two clean scout runs both wrote
  // `scoutRuns: 1` and the ladder could not be finished; two won holds both
  // dispatched `SATELLITE_ADD` and `world.satellites` carried the same silo
  // twice, which paid its yield twice, mis-assigned garrisons, left the
  // duplicate never warming or decaying, and — because the Dominion ending
  // counts `satellites.length` — let three silos taken twice read as six and
  // fire an ending the player had not earned.
  //
  // Reachable by ordinary clicking: open the silo, send a squad, reopen the
  // panel, send the next one.
  const inFlight = state.expeditions.active.some(
    (e) => !e.resolved && e.target === siloId && e.purpose !== 'salvage'
  );
  if (inFlight) return [];
  return launch(state, squadId, BAL.conquest.band, { target: siloId, purpose: gate.stage });
}

// -------------------------------------------------------------- resolution ---

const NOBODY_LEFT = 'There was nobody left to carry anything home.';

/**
 * Resolve an expedition, deterministically, from its id. Safe to call at any
 * time on or after the return day; the result never depends on when.
 *
 * `results` lets a player fight part of it: a map of battleId to a result that
 * has already been played. Every battle on the run comes back in `fights`, in
 * order, so the caller can resolve once, play the first fight it has no result
 * for, and resolve again. Everything before a given fight is the same each time.
 */
export function resolveExpedition(state, expedition, { results = {} } = {}) {
  // A run with a target silo and a purpose that is not salvage is a conquest
  // sortie, and none of what follows applies to it: no wasteland encounter
  // table, no loot, no artifacts, no recruits. sim/conquest.js owns it.
  if (isConquestRun(expedition)) return resolveConquestRun(state, expedition, { results });

  const seed = state.meta.seed;
  const band = getBand(expedition.band);
  const bi = bandIndex(expedition.band);
  const research = researchEffects(state);

  const journal = [];
  const actions = [];
  const loot = {};
  const artifacts = {};
  const recruits = [];
  const fights = [];
  const asks = [];
  const mood = { morale: 0, combat: 0 }; // what the choices did to them, settled once at home

  // Snapshot the squad as it left. Anyone who somehow died at home in the
  // meantime is simply not out there.
  const roster = expedition.roster.filter((id) => {
    const c = state.citizens[id];
    return c && c.status !== 'dead';
  });
  if (!roster.length) {
    return {
      actions: [
        { type: 'EXPEDITION_RESOLVE', id: expedition.id },
        { type: 'LOG', entry: { kind: 'expedition', text: 'The expedition never reported in. Nobody came back.' } },
      ],
      journal: ['Nobody came back.'],
      fights: [],
    };
  }

  let suitIntegrity = averageSuitIntegrity(state, roster);
  const radPerHour = band.radPerHour;
  const travelDays = band.travelDays * (1 - (research.travelSpeed || 0));
  let radAccrued = 0;
  const casualties = [];
  let extraDays = 0;

  // "days each way" was wrong, and it is where the twelve-day figure that
  // spread through conquest.js and research.js came from. `returnDay` is
  // `day + band.travelDays` and the wear and dose are billed at
  // `travelDays * hoursPerDay`, so this is the whole trip, not one leg.
  journal.push(
    `${band.name}. ${roster.length} out, ${Math.round(travelDays)} days there and back, ` +
      `${radPerHour} rad an hour on the surface.`
  );

  // Wounds, carried across the run's encounters by hand.
  //
  // The same defect the hold stage was fixed for, on the path that runs far
  // more often. `applyResolution` builds an *absolute* health from the citizen
  // it can see, nothing dispatches between a run's encounters, and the reducer
  // assigns — so two fights in one expedition both read the same pre-run
  // health and the later patch overwrote the earlier. Measured on the deep
  // band: 48 points of wounds landing as 35, and 47 as 24.
  //
  // Radiation was worse. The second patch's dose is `min(100, c.radiation +
  // this fight's rad)` off the original reading, so the first fight's dose was
  // not reduced, it was dropped.
  //
  // conquest.js used to say this mattered less here because "nothing depends
  // on the accumulation". That is not true of survival odds on a five-day run:
  // a squad that should be at 40 health going into the last fight goes in at
  // 75, and lives through fights it should not.
  const hurt = new Map();
  const outOfIt = new Set();

  // ---- one encounter per travel day ---------------------------------------
  // Days on which somebody actually shot at them. Counted because the rounds
  // they carried and did not fire come home in the pouch — see the refund
  // below.
  let fightDays = 0;
  const dayCount = Math.max(1, Math.round(travelDays));
  for (let day = 0; day < dayCount && roster.length; day++) {
    const rng = streamFor(seed, 'expedition-day', expedition.id, day);
    const pool = poolFor(expedition.band, expedition.launchDay ?? state.clock.day);
    const enc = rng.weighted(pool, (e) => e.weight);
    if (!enc) continue;

    journal.push(`Day ${day + 1}`);
    journal.push(enc.text);

    const ctx = {
      state, rng, expedition, band, bi, roster, journal, loot, artifacts,
      recruits, actions, casualties, day, hurt, outOfIt, results, fights, mood,
    };
    // Something the player can be asked about: see questionsDue below.
    if (enc.choices) asks.push({ day, on: clockDay(expedition, day), enc: enc.id });

    switch (enc.type) {
      case 'combat': {
        fightDays++;
        const res = runCombat(ctx, enc, suitIntegrity);
        suitIntegrity = Math.max(0, suitIntegrity - BAL.gear.suit.degradePerCombatHit);
        if (res) {
          for (const id of res.casualties) {
            casualties.push(id);
            const i = roster.indexOf(id);
            if (i >= 0) roster.splice(i, 1);
          }
          if (!roster.length) {
            journal.push(NOBODY_LEFT);
            // Their kit does not come home either, and nothing here has to
            // arrange that. CITIZEN_DIE hands a dead citizen's gear back to
            // the rack — right for a death in a corridor, wrong for one four
            // days into the waste — but a total wipe always ends on a defeat
            // or a rout, and both carry `outcome.gearLost`, which destroys
            // the casualties' kit already.
            //
            // That is arithmetic rather than luck: a winning outcome caps
            // casualties at 0.35 of the party, and `round(1 * 0.35)` is zero,
            // so a win can never kill the last person standing. Measured over
            // 400 seeds — 287 total wipes, and `gearLost` covered the kit in
            // every one of them.
            //
            // A `strandGear` helper was written for this and taken back out.
            // It was unreachable, and the mutation said so: deleting the call
            // changed nothing any test could see.
            day = dayCount; // abort the run
          }
        }
        break;
      }
      case 'scavenge':
        radAccrued += runScavenge(ctx, enc);
        extraDays += ctx.extraDays || 0;
        break;
      case 'survivor':
        runSurvivor(ctx, enc);
        if (!roster.length) {
          journal.push('There was nobody left to carry anything home.');
          day = dayCount;
        }
        break;
      case 'hazard': {
        const dmg = enc.suitDamage || 0;
        suitIntegrity = Math.max(0, suitIntegrity - dmg);
        if (enc.rad) radAccrued += enc.rad;
        if (enc.timeCost) extraDays += enc.timeCost;
        if (enc.injury) {
          const victim = rng.pick(roster);
          const c = state.citizens[victim];
          if (c) {
            const wound = rng.int(enc.injury[0], enc.injury[1]);
            // Through the accumulator, like every other wound on this run —
            // this is an absolute health computed from the same pre-run
            // reading, so on its own it would overwrite the fights.
            accumulate(hurt, [{ id: victim, health: Math.max(1, c.health - wound) }], state);
            journal.push(`${fullName(c)} came out of it worst.`);
          }
        }
        journal.push(dmg ? `Suit integrity down to ${Math.round(suitIntegrity)}.` : '');
        break;
      }
      case 'discovery':
        runDiscovery(ctx, enc);
        break;
      case 'moral':
        runMoral(ctx, enc);
        break;
    }
    if (!roster.length) break;
  }

  // ---- radiation from time outside ----------------------------------------
  const hoursOutside = (dayCount + extraDays) * BAL.expedition.hoursPerDay;
  // Two numbers off the suits themselves, where there used to be one array
  // indexed by a rounded average tier. Rounding the tier had a cliff in it —
  // a squad in tier-5 suits indexed past the end of the array and fell back to
  // 0.55, the *worst* value in it — and averaging the stat has no such edge.
  const shielding = averageSuitStat(state, expedition.roster, 'shielding');
  const wearRate = averageSuitStat(state, expedition.roster, 'wear');
  const breached = suitIntegrity <= 0;
  const doseRate = breached ? BAL.gear.suit.breachRadPerHour : radPerHour * shielding;
  radAccrued += doseRate * hoursOutside;
  suitIntegrity = Math.max(0, suitIntegrity - wearRate * hoursOutside * BAL.gear.suit.wearHoursFraction);

  if (breached) {
    journal.push('At least one suit failed outright. Everyone in it took the full dose.');
  }

  // ---- home ----------------------------------------------------------------
  const survivors = roster.slice();
  if (!survivors.length) {
    // Nobody to carry it. What was found out there stays out there.
    for (const k of Object.keys(loot)) delete loot[k];
    for (const k of Object.keys(artifacts)) delete artifacts[k];
    recruits.length = 0;
    for (let i = actions.length - 1; i >= 0; i--) if (actions[i].type === 'GEAR_CRAFT') actions.splice(i, 1);
  }
  const radEach = Math.round(radAccrued);

  // What the next suits are waiting on cannot be left to the dice for ever: so
  // many trips home without one, and the next brings one.
  const dry = { ...state.expeditions.dry };
  for (const [aid, { from, every }] of Object.entries(BAL.expedition.sure)) {
    if (!survivors.length || band.rewardTier < from) continue;
    const waited = (dry[aid] || 0) + 1;
    if (!artifacts[aid] && waited >= every) {
      artifacts[aid] = 1;
      journal.push(`Recovered: a ${aid.replace(/_/g, ' ')}, at the bottom of the pile.`);
    }
    dry[aid] = artifacts[aid] ? 0 : waited;
  }

  // The labs worked out where one lies, and this was the right ground.
  const { lead } = state.expeditions;
  const found = !!lead && survivors.length > 0 && LOOT[band.rewardTier]?.artifacts[lead] > 0;
  if (found) {
    artifacts[lead] = (artifacts[lead] || 0) + 1;
    journal.push(`Recovered: ${/^[AEIOU]/.test(ARTIFACTS[lead].name) ? 'an' : 'a'} ${ARTIFACTS[lead].name}, exactly where the labs said it would be.`);
  }

  // Nobody left to carry it: what they had picked up stays where they fell.
  if (!survivors.length) {
    for (const bag of [loot, artifacts]) for (const k of Object.keys(bag)) delete bag[k];
    recruits.length = 0;
    const lost = ['GEAR_CRAFT', 'MAP_REVEAL', 'SILO_DISCOVER', 'RESOURCE_DELTA'];
    const kept = actions.filter((a) => !lost.includes(a.type) && !(a.type === 'STAT_BUMP' && a.stats.intel));
    actions.splice(0, actions.length, ...kept);
    if (!journal.includes(NOBODY_LEFT)) journal.push(NOBODY_LEFT);
  }

  // Unfired ammunition comes back.
  //
  // Food and water are eaten and meds are used up, but a squad that walks to
  // the near ruins, finds nobody, and walks home again is carrying every round
  // it left with. The supply was being written off wholesale regardless of
  // what happened out there, which made a quiet patrol cost exactly as much as
  // a running battle — and ammunition is the one supply the silo can barely
  // make. Measured over 300 days: a squad blocked at the airlock for want of
  // rounds on 192 of them, while the weapons benches stood empty because the
  // silo was at full employment and had nobody to put in them. The demand was
  // the part that was wrong, not the supply.
  //
  // Charged by the day, from the same frozen roster the supply was bought for,
  // so re-resolving the same expedition always returns the same number.
  // Nobody left means nothing comes back: the refund used to read only the
  // fight count, so a squad annihilated on day one of four still posted 75% of
  // its ammunition home, one line after the journal said there was nobody left
  // to carry anything.
  // Off the same frozen roster and the same appetite the supply was bought
  // with, so a squad of autogunners gets its own oversized load back rather
  // than the baseline squad's.
  const carried = supplyCost(
    band,
    expedition.roster.length,
    ammoAppetite(state, rosterCitizens(state, expedition.roster))
  ).ammo;
  const unfired = survivors.length ? Math.floor(carried * (1 - fightDays / dayCount)) : 0;
  if (unfired > 0) {
    actions.push({ type: 'RESOURCE_DELTA', deltas: { ammo: unfired } });
    journal.push(
      fightDays === 0
        ? `Nobody fired a shot. All ${unfired} rounds came back.`
        : `${unfired} unfired rounds came back to the armoury.`
    );
  }

  // The wounds, once, at their true total — and only for people still alive to
  // carry them home.
  {
    const patches = [...hurt.entries()]
      .filter(([id]) => !casualties.includes(id))
      .map(([id, v]) => (v.rad ? { id, health: v.health, radiation: v.radiation } : { id, health: v.health }));
    if (patches.length) actions.push({ type: 'CITIZENS_PATCH', patches });
  }
  if (mood.morale || mood.combat) {
    const patches = survivors.map((id) => state.citizens[id]).filter(Boolean).map((c) => ({
      id: c.id,
      morale: Math.max(0, Math.min(100, c.morale + mood.morale)),
      skills: { ...c.skills, combat: Math.min(100, (c.skills.combat || 0) + mood.combat) },
    }));
    if (patches.length) actions.push({ type: 'CITIZENS_PATCH', patches });
  }

  actions.push({
    type: 'EXPEDITION_RESOLVE',
    id: expedition.id,
    survivors,
    casualties,
    loot,
    artifacts,
    radiation: radEach,
    suitIntegrity,
    recruits,
    journal,
    dry,
    found,
  });

  return { actions, journal, survivors, casualties, loot, artifacts, radiation: radEach, fights, asks };
}

// ------------------------------------------------------- encounter runners ---

/** The day on the silo's clock that day `n` of a run lands on. */
const clockDay = (expedition, n) => (expedition.launchDay ?? 0) + n + 1;

/** What the player told them to do here, or null when it was left to the squad. */
const told = (ctx, enc) => enc.choices?.find((c) => c.id === ctx.expedition.choices?.[ctx.day]) || null;

/** One battle on the run: played already, or resolved here. Recorded either way. */
function fight(ctx, battleId, enemy, opts, intro) {
  // Whoever went down earlier on this run is being carried, not fighting.
  const fit = ctx.roster.filter((id) => !ctx.outOfIt.has(id));
  const memberIds = fit.length ? fit : ctx.roster.slice();
  // On the day it happens, not the day it is worked out: the same fight has to
  // come out the same whether it is resolved as it lands or on the way home.
  const day = clockDay(ctx.expedition, ctx.day);
  opts = { ...opts, day, away: true };
  const res = ctx.results[battleId] ||
    resolveCombat(ctx.state, memberIds, enemy, { battleId, ...opts });
  for (const id of res.fell) ctx.outOfIt.add(id);
  const health = Object.fromEntries([...ctx.hurt].map(([id, v]) => [id, v.health]));
  ctx.fights.push({ battleId, memberIds, enemy, opts, res, intro, day, health, place: ctx.band.key });
  return res;
}

function runCombat(ctx, enc, suitIntegrity) {
  const { state, rng, expedition, bi, roster, journal, actions } = ctx;
  const def = getEnemy(enc.enemy);
  if (!def) return null;

  const enemy = rollEnemyForce(rng, def, {
    bandIndex: bi,
    dayIndex: expedition.launchDay ?? state.clock.day,
    sizeScale: 0.6 + roster.length / 12,
  });

  const res = fight(ctx, `${expedition.id}:${ctx.day}`, enemy, {
    leaderId: expedition.leaderId,
    ambush: def.ambush ? -def.ambush : rng.float(-0.2, 0.3),
    terrain: rng.float(-0.3, 0.3),
    suitIntegrity,
  }, enc.text);

  journal.push(...res.log);
  // Everything except the wounds; see `hurt` in resolveExpedition.
  for (const a of applyResolution(state, res, { context: 'expedition' })) {
    if (a.type === 'CITIZENS_PATCH') { accumulate(ctx.hurt, a.patches, state); continue; }
    actions.push(a);
  }
  actions.push({
    type: 'STAT_BUMP',
    stats: def.human ? { raidersKilled: res.enemyKilled } : { mutantsKilled: res.enemyKilled },
  });

  if (res.outcome.win && res.loot > 0) {
    addLoot(ctx, ctx.band.rewardTier, res.loot * 0.5);
  }
  // What the enemy itself was carrying, keyed on who they were rather than on
  // the ground they were standing on. A Warband met on the approach drops the
  // same table as a Warband met at your own airlock — see raid.js, which rolls
  // this one too.
  if (res.outcome.win) rollDrops(ctx, def);
  return res;
}

/** Roll an enemy's `drops` table once, for a fight that was won. */
function rollDrops(ctx, def) {
  for (const [gid, chance] of Object.entries(def?.drops || {})) {
    if (!ctx.rng.chance(chance)) continue;
    const got = lootGear(gid);
    if (!got) continue;
    ctx.actions.push(got.action);
    ctx.journal.push(`They stripped a ${got.item.name} off the dead and carried it back.`);
  }
}

function runScavenge(ctx, enc) {
  const { rng, journal } = ctx;
  const choice = told(ctx, enc) || pickScavengeChoice(rng, enc, ctx);
  sideEffects(ctx, choice);
  journal.push(`They ${choice.label.toLowerCase()}.`);

  if (choice.riskCollapse && rng.chance(choice.riskCollapse)) {
    const victim = rng.pick(ctx.roster);
    const c = ctx.state.citizens[victim];
    if (c) {
      accumulate(ctx.hurt, [{ id: victim, health: Math.max(1, c.health - rng.int(20, 45)) }], ctx.state);
      journal.push(`Part of it came down. ${fullName(c)} was under it.`);
    }
  }
  if (choice.riskFire && rng.chance(choice.riskFire)) {
    journal.push('One of the tanks went up. They lost most of what they had already loaded.');
    return (choice.rad || 0) + 6;
  }

  if (choice.loot > 0) {
    addLoot(ctx, ctx.band.rewardTier, choice.loot, choice.lootBias, choice.artifactBonus);
  }
  return choice.rad || 0;
}

function pickScavengeChoice(rng, enc, ctx) {
  const choices = enc.choices || [];
  if (!choices.length) return { label: 'moved on', loot: 0, rad: 0 };
  // Standing orders: take the risk when the squad is fresh, not when it isn't.
  const health = avg(ctx.roster.map((id) => ctx.state.citizens[id]?.health ?? 0));
  const bold = health > 70 ? 0 : health > 45 ? 1 : choices.length - 1;
  return choices[Math.min(bold, choices.length - 1)];
}

function runSurvivor(ctx, enc) {
  const { state, rng, journal, actions, recruits } = ctx;
  if (rng.chance(enc.trapChance ?? 0.1)) {
    journal.push('It was bait. They were waiting in the building behind.');
    const def = getEnemy('dust_runners');
    const enemy = rollEnemyForce(rng, def, { bandIndex: ctx.bi, dayIndex: ctx.expedition.launchDay ?? state.clock.day, sizeScale: 0.7 });
    const res = fight(ctx, `${ctx.expedition.id}:trap:${ctx.day}`, enemy, {
      leaderId: ctx.expedition.leaderId,
      ambush: -0.5,
    }, 'It was bait. They were waiting in the building behind.');
    journal.push(...res.log);
    for (const a of applyResolution(state, res, { context: 'expedition' })) {
      if (a.type === 'CITIZENS_PATCH') { accumulate(ctx.hurt, a.patches, state); continue; }
      actions.push(a);
    }
    for (const id of res.casualties) {
      ctx.casualties.push(id);
      const i = ctx.roster.indexOf(id);
      if (i >= 0) ctx.roster.splice(i, 1);
    }
    return;
  }

  if (!rng.chance(BAL.expedition.survivorRecruitChance)) {
    journal.push('They would not come. Some people out here have made their peace with it.');
    return;
  }

  const rng2 = streamFor(state.meta.seed, 'survivor', ctx.expedition.id, ctx.day);
  const recruit = makeCitizen(rng2, {
    age: rng2.float(17, 44),
    origin: 'survivor',
    statBonus: 1, // wasteland survivors are the best stats you can get
    radiation: rng2.int(BAL.expedition.survivorRadRange[0], BAL.expedition.survivorRadRange[1]),
    traitChance: 0.7,
  });
  if (rng2.chance(BAL.expedition.survivorDissidentChance + (enc.dissidentBonus || 0))) {
    if (!recruit.traits.includes('dissident')) recruit.traits.push('dissident');
  }
  if (enc.skillBias) {
    recruit.skills[enc.skillBias] = Math.min(100, (recruit.skills[enc.skillBias] || 0) + rng2.int(20, 45));
  }
  recruit.history.push({ day: state.clock.day, text: 'Found in the wasteland and brought inside.' });
  recruits.push(recruit);
  journal.push(
    `${fullName(recruit)} came back with them — ${Math.floor(recruit.age)}, ` +
      `carrying a dose of ${Math.round(recruit.radiation)}.`
  );
  if (enc.reputation) {
    actions.push({ type: 'SILO_REPUTATION', siloId: enc.reputation.silo, amount: enc.reputation.amount });
  }
}

function runDiscovery(ctx, enc) {
  const { state, rng, journal, actions } = ctx;
  if (enc.loot) addLoot(ctx, ctx.band.rewardTier, enc.loot);
  if (enc.reveals === 'map') {
    actions.push({ type: 'MAP_REVEAL', band: ctx.expedition.band });
    journal.push('The charts were good. More of the map is usable now.');
  }
  if (enc.reveals === 'silo') {
    const unknown = Object.values(state.world.silos).filter((s) => !s.known);
    if (unknown.length) {
      const found = rng.pick(unknown);
      actions.push({ type: 'SILO_DISCOVER', siloId: found.id, contact: enc.contact ? 'radio' : 'none' });
      journal.push(`They found ${found.name}. It is on the board now.`);
    }
  }
  if (enc.intel) actions.push({ type: 'STAT_BUMP', stats: { intel: enc.intel } });
}

function runMoral(ctx, enc) {
  const { rng, journal, actions, state } = ctx;
  const choices = enc.choices || [];
  if (!choices.length) return;
  // Without a live decision, the squad follows the silo's Order: a
  // high-Order silo behaves decently, a desperate one does not.
  const order = state.order.value;
  const idx = order > 60 ? 0 : order > 35 ? 1 : choices.length - 1;
  const given = told(ctx, enc);
  const choice = given || choices[Math.min(idx, choices.length - 1)];
  journal.push(`${given ? 'Your orders' : 'Standing orders'}: ${choice.label.toLowerCase()}.`);

  if (choice.cost) {
    const deltas = {};
    for (const [k, v] of Object.entries(choice.cost)) deltas[k] = -v;
    actions.push({ type: 'RESOURCE_DELTA', deltas });
  }
  sideEffects(ctx, choice);
  if (choice.order) actions.push({ type: 'ORDER_DELTA', amount: choice.order, reason: 'a decision on the surface' });
  if (choice.reputation) {
    actions.push({ type: 'SILO_REPUTATION', siloId: choice.reputation.silo, amount: choice.reputation.amount });
  }
  if (choice.recruit && rng.chance(choice.recruit)) {
    const rng2 = streamFor(state.meta.seed, 'moral-recruit', ctx.expedition.id, ctx.day);
    for (const [from, to] of choice.party || [[14, 50]]) {
      const recruit = makeCitizen(rng2, { age: rng2.float(from, to), origin: 'survivor', radiation: rng2.int(0, 20) });
      recruit.history.push({ day: state.clock.day, text: 'Taken in from the wasteland.' });
      ctx.recruits.push(recruit);
      journal.push(`${fullName(recruit)} walked back with them.`);
    }
  }
  if (choice.morale) {
    journal.push(
      choice.morale < 0
        ? 'Nobody in the squad talked about it on the way home.'
        : 'It was the right call and everyone knew it.'
    );
  }
}

/** The parts of a choice that are not loot, a dose or a recruit. */
function sideEffects(ctx, choice) {
  const { actions, journal } = ctx;
  if (choice.timeCost) ctx.extraDays = (ctx.extraDays || 0) + choice.timeCost;
  if (choice.chits) actions.push({ type: 'RESOURCE_DELTA', deltas: { chits: choice.chits } });
  if (choice.intel) {
    const points = BAL.incidents.intelResearch * choice.intel;
    actions.push({ type: 'STAT_BUMP', stats: { intel: choice.intel } }, { type: 'RESEARCH_POINTS', amount: points });
    journal.push(`What they learned went to the Laboratory. ${points} research.`);
  }
  ctx.mood.morale += choice.morale || 0;
  ctx.mood.combat += choice.hardens || 0;
}

// --------------------------------------------------------------- loot ---

function addLoot(ctx, tier, mult, bias, artifactBonus = 0) {
  const table = LOOT[tier] || LOOT[1];
  const { rng, loot, artifacts, journal, state } = ctx;
  const taken = [];
  // Full Pockets weighs the crates; Prospectors reads the labels. They are
  // kept on separate terms on purpose: one node makes a run pay more tonnage
  // and the other makes it pay more research, and a player choosing between
  // them is choosing which of those the silo is short of. Neither touches the
  // gear chance below, which is priced against a measured yield of its own.
  const lootMult = mult * doctrineMod(state, 'lootMult');
  for (const [res, range] of Object.entries(table.resources)) {
    let amount = rng.int(range[0], range[1]) * lootMult;
    if (bias === res) amount *= 1.8;
    amount = Math.round(amount);
    if (amount <= 0) continue;
    loot[res] = (loot[res] || 0) + amount;
    taken.push(`${amount} ${res}`);
  }
  for (const [aid, chance] of Object.entries(table.artifacts)) {
    if (rng.chance(chance * mult * doctrineMod(state, 'artifactMult') + artifactBonus)) {
      artifacts[aid] = (artifacts[aid] || 0) + 1;
      taken.push(`a ${aid.replace(/_/g, ' ')}`);
    }
  }
  if (taken.length) journal.push(`Recovered: ${taken.join(', ')}.`);
  // Gear, in the same loop and on the same `mult`, but on its own line: a
  // rifle nobody in the silo could have built is not an item in a list of
  // scrap tonnages. `artifactBonus` deliberately does not apply — that is a
  // scavenge choice's bet on the archive, not on the armoury.
  for (const [gid, chance] of Object.entries(table.gear || {})) {
    if (!rng.chance(chance * mult)) continue;
    const got = lootGear(gid);
    if (!got) continue;
    ctx.actions.push(got.action);
    journal.push(`A ${got.item.name} came back with them. Nothing in the silo could have made one.`);
  }
}

// ------------------------------------------------------------------ daily ---

/** Runs that are due home today and are not standing about waiting for an answer. */
export function dueExpeditions(state) {
  return state.expeditions.active.filter((e) => !e.resolved && state.clock.day >= e.returnDay && !waiting(state, e));
}

/** Has this squad asked something that still has time to be answered? */
export function waiting(state, exp) {
  return (state.decisions?.open || []).some(
    (d) => d.kind === 'road' && d.data.exp === exp.id && state.clock.day < d.until
  );
}

/**
 * Choices that have come up on the road and nobody has been asked about yet:
 * [{exp, day, enc}]. A run with no answer behaves as the squad would have.
 */
export function questionsDue(state) {
  const out = [];
  for (const exp of state.expeditions.active) {
    if (exp.resolved || isConquestRun(exp) || waiting(state, exp)) continue;
    const { asks = [] } = resolveExpedition(state, exp, { results: exp.results || {} });
    const ask = asks.find((a) => a.on === state.clock.day && exp.choices?.[a.day] === undefined);
    if (ask) out.push({ exp: exp.id, day: ask.day, enc: ask.enc });
  }
  return out;
}

/**
 * The next battle a player should be asked about: the first on any run whose
 * day has come and which has not been played yet.
 */
export function nextFight(state) {
  for (const exp of state.expeditions.active) {
    if (exp.resolved) continue;
    const results = exp.results || {};
    const { fights } = resolveExpedition(state, exp, { results });
    // In order: what happens after an unplayed fight is a guess until it is
    // played, because who is left to fight the next one depends on it.
    const fight = (fights || []).find((f) => !results[f.battleId]);
    if (fight && state.clock.day >= fight.day) return { expedition: exp, fight };
  }
  return null;
}

/**
 * Resolve every expedition whose return day has arrived. Battles the player
 * fought are already on the run; anything else is resolved here.
 */
export function simulateDay(state) {
  const actions = [];
  for (const exp of dueExpeditions(state)) {
    const { actions: a } = resolveExpedition(state, exp, { results: exp.results || {} });
    actions.push(...a);
  }
  return actions;
}

// ---------------------------------------------------------------- helpers ---

function averageSuitIntegrity(state, roster) {
  const vals = roster
    .map((id) => state.citizens[id]?.gear?.suit)
    .map((gid) => (gid ? state.military.gear[gid]?.integrity ?? 100 : 0))
    .filter((v) => v > 0);
  return vals.length ? avg(vals) : 0;
}


function avg(arr) {
  if (!arr.length) return 0;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

/**
 * Risk preview for the launch screen: the strength as a range, and how many of
 * the fights out there they would win.
 */
export function riskPreview(state, squadId, bandKey) {
  const band = getBand(bandKey);
  const members = squadMembers(state, squadId);
  if (!members.length) return null;
  const ready = readiness(state, squadId);
  const bi = bandIndex(bandKey);

  // The resolver's own arithmetic against an average party of each thing that
  // walks this band, so weapons, armour and ammunition count here exactly as
  // much as they will out there.
  const pool = poolFor(bandKey, state.clock.day).filter((e) => e.type === 'combat' && getEnemy(e.enemy));
  const totalW = pool.reduce((a, e) => a + e.weight, 0) || 1;
  const ids = members.map((c) => c.id);
  let ratio = 0;
  let chance = 0;
  for (const e of pool) {
    const def = getEnemy(e.enemy);
    const count = Math.max(1, Math.round(((def.count[0] + def.count[1]) / 2) * (0.6 + ids.length / 12)));
    const enemy = { def, count, power: def.power * count, human: def.human };
    const r = odds(state, ids, enemy, { leaderId: state.military.squads[squadId]?.leaderId ?? ids[0] });
    ratio += (e.weight / totalW) * r;
    chance += (e.weight / totalW) * oddsInWords(r, ids.length, null, enemy).chance;
  }
  const luck = Math.exp(BAL.combat.luck); // two fights in three land inside this

  // On top of what they carry already, and on the scale a person is measured
  // on: past the maximum a dose is only the maximum.
  const carried = members.reduce((a, c) => a + (c.radiation || 0), 0) / members.length;
  const outside = band.radPerHour * band.travelDays * BAL.expedition.hoursPerDay;
  const dose = [0.2, 0.6].map((part) => Math.min(BAL.citizens.radiation.max, carried + outside * part));

  return {
    band,
    members: members.length,
    readiness: ready,
    ratioRange: [ratio / luck, ratio * luck],
    verdict: inWords(chance, (n) => `They win about ${n} fights in 10 out there.`).verdict,
    radRange: dose.map(Math.round),
    radAfterDecon: dose.map((d) => Math.round(d * deconLeaves(state))),
    supplies: supplyCost(band, members.length, ammoAppetite(state, members)),
    encounters: Math.max(1, Math.round(band.travelDays)),
    bandIndex: bi,
  };
}

/**
 * What the silo gives up while they are outside.
 *
 * The launch screen forecast everything about the ground and nothing about
 * home. It showed strength against the enemy, expected encounters, the dose on
 * return and the supplies — and never mentioned that the people walking out
 * are the people running the rooms.
 *
 * They are, almost always. A squad member is eligible for a bench —
 * `SQUAD_MEMBER` strips their job when they enlist, which puts them straight
 * back in `autoAssign`'s pool — and this silo runs at zero spare labour from
 * about day 30, so the pool is empty and a soldier gets posted like anyone
 * else. Measured across ten 400-day campaigns: every one of 198 launches took
 * somebody off a post, and 100 of them left a room with nobody working at all.
 * 34 laboratories, 28 chem labs, 17 generator halls, and seven between the
 * water reclaimer and hydroponics. A generator hall dark for a week is a
 * brownout, and a brownout sheds the labs — so some of the frozen research the
 * silo now complains about starts at this button.
 *
 * A post is held for the trip rather than released, deliberately (see
 * `EXPEDITION_LAUNCH`), so nothing can relieve these rooms until the squad is
 * home. That makes it a cost the player is committing to, which is precisely
 * the kind of thing a launch screen is for.
 *
 * Preferring civilians for posts was tried first and is not the answer: it
 * moved 100 emptied rooms to 97, because when a soldier takes a bench there
 * was nobody else to take it. The silo is not choosing wrongly. It is short of
 * people, and this says so at the moment it matters.
 */
export function homeCost(state, squadId) {
  const going = new Set(squadMembers(state, squadId).map((c) => c.id));
  const out = { posts: 0, stopping: [] };
  if (!going.size) return out;

  for (const room of Object.values(state.silo.rooms || {})) {
    const def = getRoom(room.type);
    if (!def?.staff || room.buildingUntilCycle > 0) continue;
    const held = (room.staff || []).filter((cid) => going.has(cid));
    if (!held.length) continue;
    out.posts += held.length;
    // The same test `roomCapability` applies: a room works if somebody in it
    // is at work, and the roster is not the same question.
    const left = (room.staff || []).filter((cid) => {
      const c = state.citizens[cid];
      return c && !going.has(cid) && (c.status === 'working' || c.status === 'training');
    });
    if (!left.length) out.stopping.push({ id: room.id, name: def.name, floor: room.floor });
  }
  out.stopping.sort((a, b) => a.floor - b.floor);
  return out;
}

export default { launch, canLaunch, resolveExpedition, simulateDay, questionsDue, riskPreview, homeCost, airlockCapacity };
