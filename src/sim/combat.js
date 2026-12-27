/**
 * combat.js — auto-resolve. One function, called from four places:
 * expeditions (expedition.js), uprisings (order.js), silo defence (raid.js)
 * and the breach and hold stages of a conquest (conquest.js). That is the
 * spec's §13 list, less the siege — `diplomacy.js` still advances a conquest
 * through its gates rather than besieging anybody, which is by design: the
 * fighting happens on the approach runs.
 *
 * Two strengths, one die, and an outcome read off the ratio. What earns
 * auto-resolve its keep is the log: four to eight lines, naming citizens. The
 * writing does the work a tactical layer would have.
 *
 * Every roll comes from a stream keyed on (seed, purpose, battleId), so a
 * fight resolves identically whether the player watched it or it was replayed
 * during offline catch-up. There is no save-scumming.
 */

import { BAL } from '../config/balance.js';
import { doctrineMod } from './doctrine.js';
import { streamFor } from '../core/rng.js';
import { getItem, SUITS } from '../data/items.js';
import { fullName } from './population.js';
import { traitMod } from '../data/traits.js';
import { effects as researchEffects } from './research.js';
import { planMods, defaultPlan, downCount, fallLine, howMany } from './battle.js';

const C = BAL.combat;

// ------------------------------------------------------------- unit power ---

/**
 * One citizen's contribution. Exactly the spec's formula; every term is a
 * balance number, none are inline.
 */
export function unitPower(state, c, opts = {}) {
  const gear = c.gear || {};
  const weapon = gear.weapon ? state.military.gear[gear.weapon] : null;
  const armor = gear.armor ? state.military.gear[gear.armor] : null;

  const base =
    c.stats.str * C.weights.str +
    c.stats.agi * C.weights.agi +
    (c.skills.combat || 0) * C.weights.combat;

  // A weapon in poor repair is worth less than the item claims.
  const wear = weapon ? 0.6 + 0.4 * (weapon.durability / BAL.gear.durabilityMax) : 1;
  // `stats.power` off the item, not a tier index. For the crafted four these
  // are the numbers `gearTierMult` held; a looted piece can sit between two
  // rungs, which is the whole point of it.
  const weaponPower = weapon ? getItem(weapon.item)?.stats?.power ?? C.unarmedPower : C.unarmedPower;
  const weaponMult = weaponPower * (weapon ? wear : 1);
  // Likewise `stats.dr` — `1 + tier * 0.12` for the crafted ladder, and
  // nothing for a citizen with an empty armour slot.
  const armorMult = 1 + (armor ? getItem(armor.item)?.stats?.dr ?? 0 : 0);

  const research = researchEffects(state);

  return (
    base *
    weaponMult *
    armorMult *
    (c.health / 100) *
    (c.vitality / 100) *
    (opts.ammoFactor ?? 1) *
    (1 + (opts.leaderBonus ?? 0)) *
    (1 + (research.combatBonus || 0)) *
    traitMod(c.traits, 'combatPower') *
    traitMod(c.traits, 'combatEvade') *
    // Spearhead pays a small party; Wardens pays a party facing something
    // that is not people. Both come in through opts because neither is a fact
    // about the citizen: `unitPower` is also called with no context at all by
    // the conquest and raid previews, and there the identity is right — a
    // preview should not promise a bonus that depends on who turns up.
    (opts.partySize != null && opts.partySize <= C.spearheadMaxParty
      ? doctrineMod(state, 'smallPartyPower') : 1) *
    (opts.mutant ? doctrineMod(state, 'mutantPower') : 1)
  );
}

/**
 * Rounds per person per day this force actually wants, as a multiplier on
 * `supplies.ammoPerMemberPerDay`. A Slag Autogun is 2.0 of them and a Pipe Gun
 * is 0.8, so the hardest-hitting weapon in the game is also the one that can
 * leave a squad standing at the airlock.
 *
 * A member with nothing in the weapon slot reads 1.0 rather than 0. That is
 * deliberate and it is what the shipped game charged: a squad with no rifles
 * still draws its two rounds a head a day, and making bare hands free would
 * quietly cut the early silo's supply bill for a squad that cannot shoot.
 *
 * The single read of `?? 1` per member is what keeps the whole crafted-kit
 * baseline where it was: `service_rifle` is 1.0, so a squad carrying the
 * weapon everything else is priced against costs exactly what it always did.
 */
export function ammoAppetite(state, members) {
  if (!Array.isArray(members) || !members.length) return 1;
  let total = 0;
  for (const c of members) {
    const gid = c?.gear?.weapon;
    const item = gid ? getItem(state.military.gear[gid]?.item) : null;
    total += item?.stats?.ammo ?? 1;
  }
  return total / members.length;
}

/**
 * The squad's mean value of one env-suit stat, by citizen id.
 *
 * It lives here rather than in expedition.js because conquest.js needs it too
 * and conquest.js is imported *by* expedition.js — putting it there would
 * close the cycle. Both already import this module.
 *
 * Somebody with no suit reads the tier-1 figure, which is what the old
 * rounded-tier version did with a missing suit; `canLaunch` refuses to send a
 * bare body outside in the first place.
 *
 * Averaging the stat rather than rounding the average *tier* also removes a
 * cliff: a squad in tier-5 suits rounded to tier 5, indexed past the end of
 * the four-entry `degradePerHourOutside` array, and fell back to 0.55 — the
 * worst value in it. The best suits in the game read as the worst.
 */
export function averageSuitStat(state, roster, key) {
  const worst = SUITS[0].stats[key];
  if (!roster?.length) return worst;
  let total = 0;
  for (const id of roster) {
    const gid = state.citizens[id]?.gear?.suit;
    const item = gid ? getItem(state.military.gear[gid]?.item) : null;
    total += item?.stats?.[key] ?? worst;
  }
  return total / roster.length;
}

/**
 * Ammunition multiplier for the whole force. Takes the members rather than a
 * count, because what they are carrying decides how much they need.
 */
export function ammoFactor(state, members) {
  const count = Array.isArray(members) ? members.length : members;
  const need = count * BAL.expedition.supplies.ammoPerMemberPerDay * ammoAppetite(state, members);
  const have = state.resources.ammo;
  if (have >= need) return C.ammoFactorFull;
  if (need <= 0) return C.ammoFactorFull;
  const ratio = Math.max(0, have / need);
  const factor = C.ammoFactorEmpty + (C.ammoFactorFull - C.ammoFactorEmpty) * ratio;
  // Door Cache: rounds sealed at the airlock and counted separately, so a
  // fight never opens dry. A floor rather than a bonus — it does nothing at
  // all for a silo with full stores, and everything for one that has just been
  // sacked, which is the silo that is about to be raided again.
  return Math.max(factor, doctrineMod(state, 'ammoFloor') * C.ammoFactorFull);
}

/** Leader bonus applies to the whole squad. */
export function leaderBonus(leader) {
  if (!leader) return 0;
  return leader.stats.cha / C.leaderChaDivisor + (leader.skills.combat || 0) / C.leaderCombatDivisor;
}

// ------------------------------------------------------------- enemy side ---

/**
 * Roll a concrete enemy force from a roster entry. Mutation level rises with
 * distance band and with elapsed days — the wasteland gets worse (spec §11).
 */
export function rollEnemyForce(rng, enemyDef, { bandIndex = 0, dayIndex = 0, sizeScale = 1 } = {}) {
  const M = BAL.mutation;
  const count = Math.max(1, Math.round(rng.int(enemyDef.count[0], enemyDef.count[1]) * sizeScale));

  let level = 1;
  let modifier = null;
  if (!enemyDef.human) {
    const shift = bandIndex * M.bandShift + (dayIndex / 100) * M.dayShiftPer100Days;
    const weights = [
      Math.max(0.02, M.baseWeights[0] - shift * 1.4),
      M.baseWeights[1] + shift * 0.5,
      M.baseWeights[2] + shift * 0.9,
    ];
    level = rng.weighted([1, 2, 3], (_v, i) => weights[i]);
    if (rng.chance(M.modifierChance)) modifier = rng.pick(M.modifiers);
  }

  const levelMult = M.levels[level - 1] ?? 1;
  let power = enemyDef.power * count * levelMult;
  if (modifier?.damageMult) power *= modifier.damageMult;

  return {
    id: enemyDef.id,
    name: enemyDef.name,
    def: enemyDef,
    count,
    level,
    modifier,
    power,
    human: !!enemyDef.human,
    displayName:
      level > 1 || modifier
        ? `${modifier ? modifier.name + ' ' : ''}${enemyDef.name}${level > 1 ? ` (mutation ${level})` : ''}`
        : enemyDef.name,
  };
}

// --------------------------------------------------------------- resolve ---

/** Our side, holding what they own and whatever was handed out for this fight. */
export function lineUp(state, ids, loan) {
  return ids.map((id) => state.citizens[id])
    .filter((c) => c && c.status !== 'dead')
    .map((c) => (loan?.[c.id] ? { ...c, gear: { ...c.gear, ...loan[c.id] } } : c));
}

/**
 * Resolve one battle.
 *
 * @param {object} state
 * @param {number[]} memberIds  our side, by citizen id
 * @param {object} enemy        from rollEnemyForce
 * @param {object} opts         { battleId, leaderId, ambush, terrain, suitIntegrity, plan, loan, away }
 *   loan  {[citizenId]: {weapon, armor}} handed out for this fight only
 *   away  nobody but them to carry the fallen home
 * @returns {object} `fell` is everybody who went down, `casualties` those of
 *   them who are dead, and `injuries` covers everybody else.
 */
export function resolve(state, memberIds, enemy, opts = {}) {
  const rng = streamFor(state.meta.seed, 'combat', opts.battleId ?? 'battle', opts.day ?? state.clock.day);
  const members = lineUp(state, memberIds, opts.loan);

  if (!members.length) {
    return {
      outcome: C.outcomes.at(-1), ratio: 0, casualties: [], fell: [], saved: [], injuries: [], loot: 0,
      log: ['Nobody was left to fight.'], gearLost: [], enemyKilled: 0,
    };
  }

  const leader = opts.leaderId != null ? state.citizens[opts.leaderId] : members[0];
  // Normally what is in the armoury at home. `ammoFactorOverride` is for a
  // fight where that is the wrong question: a squad five floors inside
  // somebody else's silo is carrying what it carried in, and the stores back
  // home are irrelevant to it. See sim/conquest.js, the hold stage.
  const af = opts.ammoFactorOverride ?? ammoFactor(state, members);
  const plan = planMods(opts.plan || defaultPlan(state, members), enemy);
  const { powers, strength } = ourStrength(state, members, enemy, { ...opts, leader, ammo: af, plan });

  const luck = Math.exp(C.luck * rng.gaussianClamped(0, 1, -C.luckClamp, C.luckClamp));
  const ratio = (strength * luck) / Math.max(0.001, theirStrength(state, members, enemy));
  const outcome = C.outcomes.find((o) => ratio >= o.min);
  const pierced = goesThrough(state, members, enemy);

  // ---- who goes down, weighted inversely to unit power --------------------
  const down = downCount(outcome, members.length, rng.next(), plan.losses, enemy.human);
  const fell = [];
  const standing = powers.slice();
  for (let i = 0; i < down && standing.length; i++) {
    // Weak members go down first, but roll it — it must not be deterministic.
    const pick = rng.weighted(standing, (u) =>
      Math.pow(1 / Math.max(0.2, u.p), C.casualtyWeightExponent) *
      (plan.front.has(u.c.id) ? BAL.battle.frontRisk : BAL.battle.backRisk));
    fell.push(pick.c);
    standing.splice(standing.indexOf(pick), 1);
  }

  // ---- and who of them is dead --------------------------------------------
  let dead = fell.filter(() => rng.chance(outcome.dies));
  // A medkit is a chance that somebody who would have died does not.
  const saved = [];
  for (let i = 0; i < plan.medkits && dead.length; i++) {
    if (rng.chance(BAL.battle.medkitSaveChance)) saved.push(dead.pop());
  }
  // Beaten a long way from home, each of them who can still walk can carry one.
  const left = [];
  if (opts.away && !outcome.win) {
    left.push(...fell.filter((c) => !dead.includes(c) && !saved.includes(c)).slice(standing.length + saved.length));
    dead = dead.concat(left);
  }

  // ---- everybody else: wounds, lasting marks, dose ------------------------
  const injuries = [];
  for (const c of members) {
    if (dead.includes(c)) continue;
    const badly = fell.includes(c);
    // `soak` is the fraction of a wound the plate takes instead of the person
    // wearing it. It is read *after* the outcome and the draw above, and it
    // consumes no rolls of its own — so armour decides how badly people come
    // home and cannot decide who dies or whether the fight was won.
    const soak = armorSoak(state, c);
    const [lo, hi] = badly ? C.injury.wound : C.injury.scratch;
    const hurt = Math.round(
      rng.int(lo, hi) *
        (badly ? 1 : outcome.win ? 0.7 : 1.2) *
        (1 - soak) *
        traitMod(c.traits, 'injuryTaken') * doctrineMod(state, 'injuryTaken')
    );
    const inj = { id: c.id, health: -hurt, rad: 0, trait: null, badly };
    if (enemy.modifier?.radOnHit) inj.rad += enemy.modifier.radOnHit;
    if (enemy.def?.ruptureRad) inj.rad += enemy.def.ruptureRad;
    if (badly && outcome.key !== 'decisive' && rng.chance(C.injury.permanentTraitChance)) {
      const marks = C.injury.permanentTraits;
      inj.trait = rng.weighted(Object.keys(marks).filter((t) => !c.traits.includes(t)), (t) => marks[t]) ?? null;
    }
    injuries.push(inj);
  }

  // ---- gear ---------------------------------------------------------------
  const gearLost = !outcome.gearLost ? [] : dead.flatMap((c) =>
    ['weapon', 'armor', 'suit'].map((slot) => c.gear?.[slot]).filter(Boolean));

  const told = writeCombatLog(rng, {
    members, fell, dead, left, enemy, outcome, leader, pierced, ammoFactor: af, ambush: opts.ambush ?? 0, gearLost,
  });

  return {
    outcome,
    ratio,
    casualties: dead.map((c) => c.id),
    fell: fell.map((c) => c.id),
    saved: saved.map((c) => c.id),
    injuries,
    loot: outcome.loot * plan.loot,
    gearLost,
    loan: opts.loan || null,
    told,
    log: [...told.open, ...told.fell, ...told.middle, told.close, ...told.tail],
    // Things do not run. People do, so a won fight against them leaves some.
    enemyKilled: outcome.win && !enemy.human ? enemy.count : Math.round(enemy.count * Math.min(1, ratio * 0.7)),
  };
}

/**
 * What a side is worth before the dice. Shared by the resolver and by the odds
 * the plan screen shows, so the two cannot drift apart.
 */
function ourStrength(state, members, enemy, opts) {
  const lb = leaderBonus(opts.leader);
  const powers = members.map((c) => ({
    c,
    p: unitPower(state, c, {
      ammoFactor: opts.ammo, leaderBonus: lb, partySize: members.length,
      mutant: enemy.def ? !enemy.def.human : false,
    }) * (opts.plan.front.has(c.id) ? BAL.battle.frontPower : 1),
  }));
  const total = powers.reduce((a, b) => a + b.p, 0);

  const avgMorale = members.reduce((a, c) => a + c.morale, 0) / members.length;
  const moraleMod = C.moraleModBase + (avgMorale / 100) * C.moraleModRange +
    traitMod(members.map((m) => m.traits).flat(), 'squadMorale') / 100;
  const sizeMod = 1 + Math.log2(Math.max(1, members.length)) * C.sizeModPerLog2;
  const ambushMod = 1 + (opts.ambush ?? 0) * C.ambushSwing; // -1 ambushed .. +1 ambushing
  const terrainMod = 1 + (opts.terrain ?? 0) * C.terrainSwing;
  const suitMod = opts.suitIntegrity !== undefined
    ? C.suitIntegrityMin + (1 - C.suitIntegrityMin) * (opts.suitIntegrity / 100)
    : 1;
  return {
    powers,
    strength: total * moraleMod * sizeMod * ambushMod * terrainMod * suitMod * opts.plan.power,
  };
}

function theirStrength(state, members, enemy) {
  let power = enemy.power;
  if (enemy.modifier?.incomingMult) power /= enemy.modifier.incomingMult; // carapace = harder to hurt
  // A Hulk is immune to weapons below tier 3 (spec §11). What gets through is
  // the weapon's own `pierce`, not its rank.
  if (!goesThrough(state, members, enemy)) power *= 3.5;
  return power;
}

/**
 * The ratio before the die is thrown; battle.js turns it into a chance.
 * Consumes no rng, so looking at a fight never changes it.
 */
export function odds(state, memberIds, enemy, opts = {}) {
  const members = lineUp(state, memberIds, opts.loan);
  if (!members.length) return 0;
  const leader = opts.leaderId != null ? state.citizens[opts.leaderId] : members[0];
  const ammo = opts.ammoFactorOverride ?? ammoFactor(state, members);
  const plan = planMods(opts.plan || defaultPlan(state, members), enemy);
  const { strength } = ourStrength(state, members, enemy, { ...opts, leader, ammo, plan });
  return strength / Math.max(0.001, theirStrength(state, members, enemy));
}

/** What is counting against them before a shot is fired, in the player's words. */
export function handicaps(state, memberIds, enemy, opts = {}) {
  const members = lineUp(state, memberIds, opts.loan);
  const out = [];
  const bare = members.filter((c) => !c.gear?.weapon).length;
  if (bare) out.push(bare === members.length ? 'None of them has a weapon.' : `${bare} of ${members.length} ${bare === 1 ? 'has' : 'have'} no weapon.`);
  if ((opts.ammoFactorOverride ?? ammoFactor(state, members)) < C.ammoFactorFull) out.push('There is not enough ammunition to go round.');
  if (!goesThrough(state, members, enemy)) out.push(`Nothing they carry will go through it. That takes a tier-${enemy.def.minWeaponTier} weapon.`);
  return out;
}

/** Can anything they carry get through its hide? */
function goesThrough(state, members, enemy) {
  return !enemy.def?.minWeaponTier || bestPierce(state, members) >= enemy.def.minWeaponTier;
}

/** The fraction of a wound this citizen's armour absorbs. Bare skin is 0. */
function armorSoak(state, c) {
  const gid = c.gear?.armor;
  if (!gid) return 0;
  return getItem(state.military.gear[gid]?.item)?.stats?.soak ?? 0;
}

/** The best `stats.pierce` anybody in the squad is carrying. Nothing is 0. */
function bestPierce(state, members) {
  let best = 0;
  for (const c of members) {
    const gid = c.gear?.weapon;
    if (!gid) continue;
    const item = getItem(state.military.gear[gid]?.item);
    if (item) best = Math.max(best, item.stats?.pierce ?? item.tier);
  }
  return best;
}

// ------------------------------------------------------------- the writer ---

/** "Wren Hale", "Wren Hale and Kest Pyle", "Wren Hale, Kest Pyle and Ada Crane". */
function nameAll(people) {
  const names = people.map(fullName);
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/**
 * Four to eight lines, naming people. This is where auto-resolve earns its
 * keep, so the lines are built from the *actual* resolution — who died, who
 * led, whether the ammunition held — not from a generic template.
 *
 * In parts, because the screen shows them at different moments: how it opened,
 * who went down, and only at the very end how it came out.
 */
function writeCombatLog(rng, { members, fell, dead, left, enemy, outcome, leader, pierced, ammoFactor: af, ambush, gearLost }) {
  const survivors = members.filter((m) => !dead.includes(m));
  const hurt = fell.filter((m) => !dead.includes(m));
  const them = howMany(enemy);

  const opening =
    ambush < 0
      ? `${them} hit the squad before anyone saw them, already inside the line.`
      : ambush > 0
      ? `The squad had the ground first. ${them} walked into it.`
      : enemy.def?.dugIn ? `${them}, behind their own sandbags. The squad had to cross open ground.`
      : `${them}. No cover worth the name on either side.`;

  const command = leader
    ? rng.pick([
        `${fullName(leader)} put people along the left wall and held them there.`,
        `${fullName(leader)} called it early and moved everyone off the open ground.`,
        `${fullName(leader)} took the front.`,
        `${fullName(leader)} split them and took the flank personally.`,
      ])
    : 'Nobody was in charge of it, and it showed.';

  // How the middle of it went. It gives the result away, so it is only read afterwards.
  const middle = {
    decisive: ['The first volley did most of the work.', 'They never got close enough to be a problem.'],
    victory: ['It turned on the second push, and it turned the right way.', 'The line bent twice and held both times.'],
    costly: ['Close work in the middle of it, and then it broke our way.', 'The line bent twice and held both times.'],
    stalemate: ['It went on far longer than it should have, and neither side gained a metre.'],
    defeat: ['The line came apart in the middle and never formed again.', 'They were flanked, and spent the rest of it falling back.'],
    rout: ['They were flanked inside a minute.', 'The line came apart almost at once.'],
  }[outcome.key];

  const colour = [];
  if (!pierced) colour.push(`Nothing they were carrying will go through it. It takes a tier-${enemy.def.minWeaponTier} weapon.`);
  if (af < 0.8) {
    colour.push(
      af < 0.55
        ? 'They ran dry in the first minute and went on with whatever was to hand.'
        : 'Ammunition ran short halfway through.'
    );
  }
  if (enemy.def?.swarm) colour.push('They kept coming in twos and threes long after it should have stopped.');
  if (enemy.def?.bleed) colour.push('Everything they touched kept bleeding.');
  if (enemy.def?.ruptureRad) colour.push('The first one to die came apart, and every dosimeter went over together.');
  if (enemy.def?.spawns) colour.push('Every time the squad cleared ground, more of them came up out of it.');
  if (enemy.modifier) colour.push(modifierLine(enemy.modifier));

  // The dead, by name. Never summarised into a count alone.
  const kept = dead.filter((c) => !left.includes(c));
  const named = kept.slice(0, 2).map((c) => fallLine(rng, c, true));
  if (kept.length > 2) named.push(`${nameAll(kept.slice(2))} did not get up either.`);
  if (left.length) named.push(`There was nobody left to carry ${nameAll(left)}.`);
  if (hurt.length) named.push(`${nameAll(hurt)} came back badly hurt.`);

  const close = {
    decisive: 'Over almost before it started.',
    victory: 'The line held.',
    costly: 'They won it slowly, and they paid for every metre.',
    stalemate: 'Neither side could finish it, and in the end our people let go.',
    defeat: 'They lost the ground and fell back.',
    rout: 'The line broke, and everybody who could still run did.',
  }[outcome.key] + (gearLost.length ? ' What the dead were carrying is gone.' : '');

  const tail =
    survivors.length && !outcome.win ? [`${fullName(rng.pick(survivors))} got the rest of them out.`] : [];

  // The fixed lines and the named dead are never cut; colour is trimmed to fit.
  const budget = Math.max(pierced ? 0 : 1, 8 - 4 - named.length - tail.length);
  return { open: [opening, command, ...colour.filter(Boolean).slice(0, budget)], fell: named, middle: [rng.pick(middle)], close, tail };
}

function modifierLine(mod) {
  switch (mod.key) {
    case 'irradiated': return 'They were hot. Everyone downwind took a dose.';
    case 'carapaced': return 'Rounds came off them flat. Twice the shooting for half the effect.';
    case 'frenzied': return 'They did not slow down, and they did not appear to feel any of it.';
    default: return '';
  }
}

/**
 * Where a death happened, by the context that produced the fight.
 *
 * This used to be a ternary on `context === 'uprising'`, with everything else
 * falling through to "on the surface". That was true while the only two
 * callers were expeditions and uprisings; it stopped being true the moment
 * somebody could die defending the airlock, which is inside, or on the fifth
 * floor of somebody else's silo, which is neither.
 *
 * A death log that says the wrong place is worse than one that says nothing:
 * the log is the only record a player has of who this person was and what
 * happened to them, and it is read long after the event.
 */
const LOSS_PLACE = {
  expedition: 'losses on the surface',
  uprising: 'losses putting down an uprising',
  raid: 'losses defending the airlock',
  conquest: 'losses taking another silo',
  clearance: 'losses clearing one of our own levels',
};

const DEATH_PLACE = {
  expedition: 'was killed in action on the surface.',
  uprising: 'was killed holding the admin floor.',
  raid: 'was killed holding the airlock.',
  conquest: 'was killed inside somebody else’s silo.',
  clearance: 'was killed clearing one of our own levels.',
};

/** What is said when a fight leaves somebody with one of these for life. */
export const MARKED = {
  crippled: 'will not walk right again. They are crippled, and much less use in a fight or at work.',
  scarred: 'is scarred for life. It has not slowed them down.',
  shellshocked: 'is shell-shocked, and will be less use in a fight from now on.',
};

/**
 * Turn a resolution into actions. Kept separate from resolve() so the report
 * can say what a result will do before it is done.
 */
export function applyResolution(state, res, { context = 'expedition', kiaKind = 'killed in action' } = {}) {
  const actions = [];

  for (const id of res.casualties) {
    const c = state.citizens[id];
    if (!c) continue;
    actions.push({
      type: 'CITIZEN_DIE',
      id,
      cause: kiaKind,
      text: `${fullName(c)}, ${Math.floor(c.age)}, ${DEATH_PLACE[context] || DEATH_PLACE.expedition}`,
    });
  }
  if (res.casualties.length) {
    actions.push({
      type: 'ORDER_DELTA',
      amount: BAL.order.kiaPenalty * res.casualties.length,
      // The same correction `DEATH_PLACE` above exists for. This said "on the
      // surface" for people killed at the airlock and on the fifth floor of
      // another silo. Nothing reads `reason` today, which is precisely why it
      // was able to rot.
      reason: LOSS_PLACE[context] || LOSS_PLACE.expedition,
    });
    actions.push({ type: 'STAT_BUMP', stats: { kia: res.casualties.length } });
  }

  const patches = [];
  for (const inj of res.injuries) {
    const c = state.citizens[inj.id];
    if (!c) continue;
    const patch = { id: inj.id, health: Math.max(1, c.health + inj.health) };
    if (inj.rad) patch.radiation = Math.min(100, c.radiation + inj.rad);
    patches.push(patch);
    if (inj.trait) {
      actions.push(
        { type: 'CITIZEN_TRAIT', id: inj.id, trait: inj.trait },
        { type: 'LOG', entry: { kind: 'combat', text: `${fullName(c)} ${MARKED[inj.trait]}`, data: { citizenId: inj.id } } }
      );
    }
  }
  if (patches.length) actions.push({ type: 'CITIZENS_PATCH', patches });

  for (const gid of res.gearLost) actions.push({ type: 'GEAR_DESTROY', id: gid });

  // A fight wears out what was carried through it, and worn kit fights worse
  // (unitPower), until the Armory mends it. That is what makes the Armory a
  // room worth staffing.
  //
  // Survivors only. The casualties' kit is either destroyed above or handed
  // back to the rack by CITIZEN_DIE, and wearing a piece that is about to be
  // deleted is a write nobody can see. Weapons and armour only: a suit's
  // condition is `integrity`, and EXPEDITION_RESOLVE already writes that from
  // the hours spent outside.
  const wear = [];
  for (const inj of res.injuries) {
    const c = state.citizens[inj.id];
    if (!c) continue;
    for (const slot of ['weapon', 'armor']) {
      const gid = res.loan?.[inj.id]?.[slot] ?? c.gear?.[slot];
      if (gid && state.military.gear[gid]) {
        wear.push({ id: gid, durability: BAL.gear.durabilityLossPerCombat });
      }
    }
  }
  if (wear.length) actions.push({ type: 'GEAR_WEAR', wear, emit: false });

  if (res.outcome.win) {
    actions.push({ type: 'ORDER_DELTA', amount: BAL.order.victoryBonus, reason: 'a victory' });
    actions.push({ type: 'STAT_BUMP', stats: { fightsWon: 1 } });
  }

  return actions;
}

export default { resolve, odds, unitPower, rollEnemyForce, applyResolution, ammoFactor, ammoAppetite };
