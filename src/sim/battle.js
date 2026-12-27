/**
 * battle.js — the player's half of a fight.
 *
 * `combat.js:resolve` decides every battle in the game. This module adds what a
 * player who is present can do about one: a plan before it, an honest forecast
 * of that plan, a timeline to watch it by, the order to pull out, and the
 * report. A fight nobody planned is fought with `defaultPlan`, so the headless
 * game and the plan screen as it opens are the same fight.
 *
 * Pure and seeded, like the rest of sim/: the same plan always gives the same
 * fight, so reloading does not re-roll it.
 */

import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { getItem } from '../data/items.js';
import { fullName } from './population.js';
import { TACTIC_BY_ID, CARRY, matchup, styleOf } from '../data/tactics.js';

const B = BAL.battle;
const C = BAL.combat;

/** How many of the squad may stand in front. */
export function frontSlots(count) {
  return Math.max(1, Math.ceil(count * B.frontShare));
}

/** Who should stand in front: armed people who can take a hit. */
export function toughest(state, members) {
  const stat = (c, slot, key) => getItem(state.military.gear[c.gear?.[slot]]?.item)?.stats?.[key] ?? 0;
  const score = (c) => c.health / 100 + c.stats.str / 20 + (c.skills.combat || 0) / 100 +
    stat(c, 'armor', 'dr') * 2 + stat(c, 'weapon', 'power');
  return members.slice().sort((a, b) => score(b) - score(a) || a.id - b.id)
    .slice(0, frontSlots(members.length)).map((c) => c.id);
}

/** A complete, legal plan to start the player off with. */
export function defaultPlan(state, members) {
  return { tactic: 'hold', front: toughest(state, members), grenades: 0, medkits: 0 };
}

/** What the stores pay for the kit in a plan. */
export function planCost(plan) {
  const cost = {};
  for (const item of CARRY) {
    const n = plan?.[item.id] || 0;
    if (!n) continue;
    for (const [k, v] of Object.entries(item.cost)) cost[k] = (cost[k] || 0) + v * n;
  }
  return cost;
}

/** A plan as numbers the resolver can use. */
export function planMods(plan, enemy) {
  const t = TACTIC_BY_ID[plan.tactic] || TACTIC_BY_ID.hold;
  // `blind` is the plan screen asking before the silo has ever met these: the
  // odds it shows must not give away a matchup the player has not learned.
  const m = plan.blind ? 0 : matchup(t.id, enemy.id);
  const crowd = ['swarm', 'column', 'rabble'].includes(styleOf(enemy.id));
  const grenades = Math.min(B.maxCarry, plan.grenades || 0);
  return {
    power: (m > 0 ? B.goodPower : m < 0 ? B.badPower : 1) *
      (1 + grenades * (crowd ? B.grenadePowerCrowd : B.grenadePower)),
    losses: t.losses * (m > 0 ? B.goodLosses : m < 0 ? B.badLosses : 1),
    loot: t.loot,
    front: new Set(plan.front || []),
    medkits: Math.min(B.maxCarry, plan.medkits || 0),
  };
}

// ------------------------------------------------------------ the forecast ---

/** The normal distribution up to z, good to about one part in ten thousand. */
function normalBelow(z) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const tail = 0.3989423 * Math.exp((-z * z) / 2) *
    t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - tail : tail;
}

/** The chance of each outcome at this ratio, off the same die the fight throws. */
function outcomeOdds(ratio) {
  let above = 0;
  return C.outcomes.map((outcome) => {
    const z = Math.log(outcome.min / Math.max(1e-6, ratio)) / C.luck;
    const reach = !(z > -C.luckClamp) ? 1 : z > C.luckClamp ? 0 : 1 - normalBelow(z);
    const p = reach - above;
    above = reach;
    return { outcome, p };
  });
}

/**
 * How many of `count` go down: `roll` is where in the outcome's range it
 * landed, 0 to 1. The fight and the forecast both ask here.
 */
export function downCount(outcome, count, roll, losses, human) {
  const [lo, hi] = outcome.cas;
  let n = Math.round(count * (lo + (hi - lo) * roll) * losses);
  if (!outcome.win) return Math.min(n, count);
  // Raiders break rather than fight to the last, which caps how bad it gets.
  if (human) n = Math.min(n, Math.ceil(count * C.raiderFleeLossFraction));
  return Math.min(n, count - 1); // a fight that was won left somebody standing
}

/** Exactly k of n, each with chance p. */
function binomial(n, k, p) {
  let ways = 1;
  for (let i = 0; i < k; i++) ways = (ways * (n - i)) / (i + 1);
  return ways * p ** k * (1 - p) ** (n - k);
}

/** The chance that at least one of `down` people who went down is dead at the end. */
function deathChance(outcome, count, down, medkits, away) {
  let safe = 0;
  for (let dying = 0; dying <= down; dying++) {
    // Everybody can be carried if there are enough left on their feet.
    if (away && !outcome.win && down - dying > count - down + dying) continue;
    let saved = 0;
    for (let k = dying; k <= medkits; k++) saved += binomial(medkits, k, B.medkitSaveChance);
    safe += binomial(down, dying, outcome.dies) * Math.min(1, saved);
  }
  return 1 - safe;
}

/**
 * What the odds mean: the real chance of winning, how many are likely to go
 * down (eight times in ten the number falls inside the range) and how likely
 * it is that somebody dies.
 */
export function forecast(ratio, count, plan, enemy, away = false) {
  const mods = planMods(plan || { tactic: 'hold' }, enemy);
  const steps = 20;
  const spread = new Array(count + 1).fill(0);
  let chance = 0;
  let death = 0;
  for (const { outcome, p } of outcomeOdds(ratio)) {
    if (outcome.win) chance += p;
    for (let i = 0; p > 0 && i < steps; i++) {
      const down = downCount(outcome, count, (i + 0.5) / steps, mods.losses, enemy.human);
      spread[down] += p / steps;
      death += (p / steps) * deathChance(outcome, count, down, mods.medkits, away);
    }
  }
  const at = (share) => {
    let sum = 0;
    return Math.max(0, spread.findIndex((p) => (sum += p) >= share));
  };
  return { chance, death, down: [at(0.1), at(0.9)], ...inWords(chance) };
}

/** A chance of winning as the player reads it, and how it should be coloured. */
export function inWords(chance, count = (n) => `You win about ${n} in 10.`) {
  const words = B.verdicts.find((v) => chance >= v.min);
  const sure = words === B.verdicts[0] || words === B.verdicts.at(-1);
  return { tone: words.tone, verdict: sure ? words.text : `${words.text} ${count(inTen(chance))}` };
}

const inTen = (p) => Math.max(1, Math.min(9, Math.round(p * 10)));

/** The two lines about people that go under a forecast. */
export function costInWords(f, count) {
  const [lo, hi] = f.down;
  const hurt = hi === 0 ? 'Nobody should be badly hurt.'
    : `Expect ${lo === hi ? hi : `${lo} to ${hi}`} of ${count} to go down badly hurt.`;
  const death = f.death < 0.05 ? 'Nobody should die.'
    : f.death > 0.95 ? 'Somebody will die.'
      : `About ${inTen(f.death)} in 10 that somebody dies.`;
  return `${hurt} ${death}`;
}

/** "3 Rippers", "1 Hulk", "5 Slag Crews", "4 of Selby's garrison". */
export function howMany(enemy) {
  if (/(garrison|rising)$/.test(enemy.displayName)) return `${enemy.count} of ${enemy.displayName}`;
  const name = (enemy.displayName || enemy.name).replace(/^the /i, '');
  return `${enemy.count} ${enemy.count === 1 ? name.replace(/s( \(|$)/, '$1') : name}`;
}

/** Has the silo met this kind of enemy before? The plan screen asks. */
export function known(state, enemyId) {
  return !!state.flags.fought?.[styleOf(enemyId)];
}

/** What is said as somebody goes down: dead, or hurt and pulled back. */
const FALLS = {
  dead: [
    (n) => `${n} was hit covering the others and did not get up.`,
    (n) => `${n} went down and stayed down.`,
    (n) => `They could not reach ${n}. They tried twice.`,
  ],
  hurt: [
    (n) => `${n} is down. Somebody has them by the collar.`,
    (n) => `${n} is hit and off their feet.`,
    (n) => `${n} goes down, badly hurt.`,
  ],
};

export function fallLine(rng, c, dead) {
  return rng.pick(FALLS[dead ? 'dead' : 'hurt'])(fullName(c));
}

/**
 * The fight as something to watch: a list of timed beats, in seconds, built
 * from a result that is already decided. It invents nothing that matters —
 * whoever goes down here went down in the result, and nobody else does.
 *
 * Beats: {t, kind, ...}
 *   shot    {side:'us'|'them', from, to, hit}   from/to are unit keys
 *   down    {id, dead}                          one of ours is out of it
 *   hurt    {id}                                one of ours, still standing
 *   saved   {id}                                a medkit got them back up
 *   foe     {i, fled}                           enemy number i is out of it
 *   grenade {from, x}
 *   line    {text}                              one line of the log
 *   end     {}
 *
 * Nobody is named as down before they are, and nothing says how it came out
 * until it has: the player is deciding whether to pull them out.
 */
export function choreograph(state, res, { battleId, memberIds, enemy, plan }) {
  const rng = streamFor(state.meta.seed, 'choreography', battleId);
  const foes = Math.min(B.maxFoesShown, enemy.count);
  const length = Math.min(B.maxSeconds, B.baseSeconds + foes * B.secondsPerFoe);
  const beats = [];
  const add = (t, kind, data = {}) => beats.push({ t: Math.min(t, length), kind, ...data });

  // How it opened, over the first few seconds.
  const { open, close } = res.told;
  open.forEach((text, i) => add(0.3 + i * Math.min(2.6, (length * 0.4) / open.length), 'line', { text }));

  // Who is still up, over time, so nobody shoots after they have fallen.
  const outAt = new Map();
  const saved = new Set(res.saved);
  const downs = res.fell.slice();
  downs.forEach((id, i) => {
    const t = length * (0.28 + 0.6 * ((i + rng.next()) / Math.max(1, downs.length)));
    const dead = res.casualties.includes(id);
    add(t, 'down', { id, dead });
    add(t, 'line', { text: fallLine(rng, state.citizens[id], dead) });
    if (saved.has(id)) add(t + 1.2, 'saved', { id });
    else outAt.set(`u${id}`, t);
  });
  for (const inj of res.injuries) {
    if (!inj.badly && inj.health < -B.hurtShownAt) add(length * rng.float(0.2, 0.9), 'hurt', { id: inj.id });
  }

  // Theirs. A win clears the field; people run at the end of it, things do not.
  const beaten = res.outcome.win
    ? foes
    : Math.min(foes - 1, Math.round((res.enemyKilled / Math.max(1, enemy.count)) * foes));
  for (let i = 0; i < Math.max(0, beaten); i++) {
    const t = length * (0.15 + 0.8 * ((i + rng.next() * 0.9) / Math.max(1, beaten)));
    const fled = !!(enemy.human && res.outcome.win && i >= beaten * (1 - B.fleeShare));
    outAt.set(`f${i}`, t);
    add(t, 'foe', { i, fled });
  }

  const grenades = Math.min(B.maxCarry, plan?.grenades || 0);
  for (let i = 0; i < grenades; i++) {
    add(length * (0.1 + i * 0.12), 'grenade', { from: rng.pick(memberIds), x: rng.float(0.25, 0.8) });
  }

  // The shooting, which is most of what is on screen.
  const alive = (key, t) => (outAt.get(key) ?? Infinity) > t;
  const ours = memberIds.map((id) => `u${id}`);
  const theirs = Array.from({ length: foes }, (_v, i) => `f${i}`);
  for (let t = 0.8; t < length - 0.4; t += rng.float(B.shotEvery[0], B.shotEvery[1])) {
    const us = rng.chance(ours.length / (ours.length + theirs.length * 0.7));
    const from = rng.pick((us ? ours : theirs).filter((k) => alive(k, t)));
    const to = rng.pick((us ? theirs : ours).filter((k) => alive(k, t)));
    if (!from || !to) continue;
    add(t, 'shot', { side: us ? 'us' : 'them', from, to, hit: rng.chance(0.55) });
  }

  // How it came out, once there is nothing left to come.
  add(length, 'line', { text: close });
  add(length, 'end');
  beats.sort((a, b) => a.t - b.t);
  return { length, foes, count: enemy.count, beats };
}

/** Who is still up at a moment. Theirs are counted in people, not in drawings. */
export function standing(script, t, memberCount) {
  let us = memberCount;
  let out = 0;
  let fled = 0;
  for (const b of script.beats) {
    if (b.t > t) break;
    if (b.kind === 'down') us--;
    if (b.kind === 'saved') us++;
    if (b.kind === 'foe') { out++; if (b.fled) fled++; }
  }
  const share = (n) => Math.round((n / script.foes) * script.count);
  return { us, them: script.count - share(out), fled: share(fled) };
}

/** Which side is ahead at a moment, -1..1, for the bar over the fight. */
export function momentum(script, t, memberCount) {
  const { us, them } = standing(script, t, memberCount);
  return Math.max(-1, Math.min(1, us / Math.max(1, memberCount) - them / Math.max(1, script.count)));
}

/**
 * Pull them out.
 *
 * Whoever had already gone down stays as they were. Each of those still to go
 * down has a good chance of getting out with a scratch instead. The fight is
 * lost whatever the rest of it would have been, which is what makes the button
 * a decision: a squad that looks beaten sometimes was not.
 */
export function withdraw(state, res, script, t, battleId) {
  const rng = streamFor(state.meta.seed, 'withdraw', battleId);
  const before = new Set(script.beats.filter((b) => b.kind === 'down' && b.t <= t).map((b) => b.id));
  const clear = new Set(res.fell.filter((id) => !before.has(id) && rng.chance(B.withdrawSaveChance)));
  const fell = res.fell.filter((id) => !clear.has(id));
  const casualties = res.casualties.filter((id) => !clear.has(id));
  const injuries = res.injuries.filter((inj) => !clear.has(inj.id)).concat(
    [...clear].map((id) => ({ id, health: -rng.int(B.withdrawWound[0], B.withdrawWound[1]), rad: 0, trait: null })));
  const names = (ids) => ids.map((id) => fullName(state.citizens[id])).join(', ');
  const late = casualties.filter((id) => !before.has(id));
  const { them, fled } = standing(script, t, 0);
  const wasTheirs = (gid) => casualties.some((id) => {
    const gear = { ...state.citizens[id]?.gear, ...res.loan?.[id] };
    return Object.values(gear).includes(gid);
  });
  return {
    ...res,
    outcome: { key: 'withdrew', name: 'Pulled out', win: false, loot: 0 },
    withdrew: true,
    casualties,
    fell,
    saved: res.saved.filter((id) => !clear.has(id)),
    injuries,
    loot: 0,
    enemyKilled: script.count - them - fled,
    gearLost: res.gearLost.filter(wasTheirs),
    log: [
      ...script.beats.filter((b) => b.kind === 'line' && b.t <= t).map((b) => b.text),
      'The order came to pull out.',
      late.length ? `${names(late)} did not make it that far.` : casualties.length ? '' : 'Everybody got clear.',
    ].filter(Boolean),
  };
}

// -------------------------------------------------------------- the report ---

/**
 * What a list of actions does to the silo, in the terms a report needs. Read
 * off the very actions that settle the fight, so the report cannot leave out
 * something that is about to happen.
 */
export function aftermath(state, actions) {
  const out = { lost: {}, gained: {}, wasted: {}, gear: [], gearLost: [], dead: [], hurt: [], marked: [], damaged: [], dose: 0 };
  for (const a of actions.flat(Infinity)) {
    if (a.type === 'RESOURCE_DELTA') {
      for (const [k, v] of Object.entries(a.deltas)) {
        const into = v < 0 ? out.lost : out.gained;
        into[k] = (into[k] || 0) + Math.abs(v);
      }
    } else if (a.type === 'GEAR_CRAFT') out.gear.push(getItem(a.item)?.name || a.item);
    else if (a.type === 'GEAR_DESTROY') out.gearLost.push(getItem(state.military.gear[a.id]?.item)?.name || 'something');
    else if (a.type === 'CITIZEN_DIE') out.dead.push(a.id);
    else if (a.type === 'CITIZEN_TRAIT' && !a.remove) out.marked.push({ id: a.id, trait: a.trait });
    else if (a.type === 'ROOM_PATCH' && a.patch.condition != null) out.damaged.push({ id: a.id, condition: a.patch.condition });
    else if (a.type === 'SORTIE_DONE') out.dose = a.dose;
    else if (a.type === 'CITIZENS_PATCH') {
      for (const p of a.patches) if (p.health < state.citizens[p.id]?.health) out.hurt.push({ id: p.id, health: p.health });
    }
  }
  // Full stores take nothing more in, whatever was carried to them.
  const caps = state.caps || BAL.resources.baseCaps;
  for (const [k, v] of Object.entries(out.gained)) {
    const over = Math.round(Math.min(v, (state.resources[k] || 0) + v - (caps[k] ?? Infinity)));
    if (over > 0) out.wasted[k] = over;
  }
  return out;
}

export default { planMods, defaultPlan, planCost, choreograph, withdraw, momentum, forecast, aftermath };
