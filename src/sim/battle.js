/**
 * battle.js — the player's half of a fight.
 *
 * `combat.js:resolve` still decides every battle in the game. This module adds
 * the three things a player who is present can do about one: a plan before it,
 * a timeline to watch it by, and the order to pull out. A fight with no plan
 * resolves to exactly the numbers it always did, so the headless game, the
 * forecasts and every measured win rate are untouched.
 *
 * Pure and seeded, like the rest of sim/: the same plan always gives the same
 * fight, so reloading does not re-roll it.
 */

import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { getItem } from '../data/items.js';
import { TACTIC_BY_ID, CARRY, matchup, styleOf } from '../data/tactics.js';

const B = BAL.battle;

/** How many of the squad may stand in front. */
export function frontSlots(count) {
  return Math.max(1, Math.ceil(count * B.frontShare));
}

/** Who should stand in front: the ones who can take a hit. */
export function toughest(state, members) {
  const score = (c) => {
    const gid = c.gear?.armor;
    const armour = gid ? getItem(state.military.gear[gid]?.item)?.stats?.dr ?? 0 : 0;
    return c.health / 100 + c.stats.str / 20 + armour * 2;
  };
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

/**
 * A plan as numbers the resolver can use. Null in, null out — and the resolver
 * treats null as "no plan", which is every headless fight.
 */
export function planMods(plan, enemy) {
  if (!plan) return null;
  const t = TACTIC_BY_ID[plan.tactic] || TACTIC_BY_ID.hold;
  // `blind` is the plan screen asking before the silo has ever met these: the
  // odds it shows must not give away a matchup the player has not learned.
  const m = plan.blind ? 0 : matchup(t.id, enemy.id);
  const crowd = ['swarm', 'column', 'rabble'].includes(styleOf(enemy.id));
  const grenades = Math.min(B.maxCarry, plan.grenades || 0);
  return {
    matchup: m,
    power: t.power * (m > 0 ? B.goodPower : m < 0 ? B.badPower : 1) *
      (1 + grenades * (crowd ? B.grenadePowerCrowd : B.grenadePower)),
    losses: t.losses * (m > 0 ? B.goodLosses : m < 0 ? B.badLosses : 1),
    loot: t.loot,
    front: new Set(plan.front || []),
    medkits: Math.min(B.maxCarry, plan.medkits || 0),
  };
}

/**
 * What the odds mean, in words and as a range. Never one number: the two dice
 * in the resolver are worth about a fifth either way.
 */
export function forecast(ratio, count, plan, enemy) {
  const mods = planMods(plan, enemy);
  const at = (r) => BAL.combat.outcomes.find((o) => r >= o.min) || BAL.combat.outcomes.at(-1);
  const worst = at(ratio * (1 - B.forecastSpread));
  const best = at(ratio * (1 + B.forecastSpread));
  const losses = (share) => Math.round(count * share * (mods?.losses ?? 1));
  const lo = losses(best.cas[0]);
  const hi = losses(worst.cas[1]);
  const verdict = B.verdicts.find((v) => ratio >= v.min) || B.verdicts.at(-1);
  return { verdict: verdict.text, tone: verdict.tone, best, worst, losses: [lo, Math.max(lo, hi)] };
}

/** Has the silo met this kind of enemy before? The plan screen asks. */
export function known(state, enemyId) {
  return !!state.flags.fought?.[styleOf(enemyId)];
}

/**
 * The fight as something to watch: a list of timed beats, in seconds, built
 * from a result that is already decided. It invents nothing that matters —
 * whoever falls here is on the casualty list, and nobody else is.
 *
 * Beats: {t, kind, ...}
 *   shot    {side:'us'|'them', from, to, hit}   from/to are unit keys
 *   down    {id}                                one of ours, for good
 *   hurt    {id}                                one of ours, still standing
 *   saved   {id}                                a medkit got them back up
 *   foe     {i, fled}                           enemy number i is out of it
 *   grenade {from, x}
 *   line    {text}                              one line of the log
 *   end     {}
 */
export function choreograph(state, res, { battleId, memberIds, enemy, plan }) {
  const rng = streamFor(state.meta.seed, 'choreography', battleId);
  const foes = Math.min(B.maxFoesShown, enemy.count);
  const length = Math.min(B.maxSeconds, B.baseSeconds + foes * B.secondsPerFoe);
  const beats = [];
  const add = (t, kind, data = {}) => beats.push({ t: Math.min(t, length), kind, ...data });

  // Who is still up, over time, so nobody shoots after they have fallen.
  const outAt = new Map();
  const downs = res.casualties.slice();
  downs.forEach((id, i) => {
    const t = length * (0.28 + 0.6 * ((i + rng.next()) / Math.max(1, downs.length)));
    outAt.set(`u${id}`, t);
    add(t, 'down', { id });
  });
  for (const id of res.saved || []) {
    const t = length * rng.float(0.3, 0.8);
    add(t, 'saved', { id });
  }
  for (const inj of res.injuries || []) {
    if (inj.health < -B.hurtShownAt) add(length * rng.float(0.2, 0.9), 'hurt', { id: inj.id });
  }

  // Theirs. A win clears the field; people run at the end of it, things do not.
  const killed = res.outcome.win
    ? foes
    : Math.min(foes - 1, Math.round((res.enemyKilled / Math.max(1, enemy.count)) * foes));
  for (let i = 0; i < Math.max(0, killed); i++) {
    const t = length * (0.15 + 0.8 * ((i + rng.next() * 0.9) / Math.max(1, killed)));
    const fled = !!(enemy.human && res.outcome.win && i >= killed * (1 - B.fleeShare));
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

  // The log, spread across it, so the words land while the thing happens.
  const lines = (res.log || []).filter(Boolean);
  lines.forEach((text, i) => add(0.3 + (length - 1) * (i / Math.max(1, lines.length)), 'line', { text }));

  add(length, 'end');
  beats.sort((a, b) => a.t - b.t);
  return { length, foes, beats };
}

/** Which side is ahead at a moment, -1..1, for the bar over the fight. */
export function momentum(script, t, memberCount) {
  let us = 0;
  let them = 0;
  for (const b of script.beats) {
    if (b.t > t) break;
    if (b.kind === 'down') us++;
    if (b.kind === 'foe') them++;
  }
  const ours = 1 - us / Math.max(1, memberCount);
  const theirs = 1 - them / Math.max(1, script.foes);
  return Math.max(-1, Math.min(1, ours - theirs));
}

/**
 * Pull them out.
 *
 * Whoever had already fallen stays fallen. Whoever was about to has a good
 * chance of getting out hurt instead. The fight is lost whatever the rest of
 * it would have been, which is what makes the button a decision: a squad that
 * looks beaten sometimes was not.
 */
export function withdraw(state, res, script, t, battleId) {
  const rng = streamFor(state.meta.seed, 'withdraw', battleId);
  const fallen = new Set(script.beats.filter((b) => b.kind === 'down' && b.t <= t).map((b) => b.id));
  const casualties = [];
  const injuries = res.injuries.slice();
  for (const id of res.casualties) {
    if (fallen.has(id) || !rng.chance(B.withdrawSaveChance)) casualties.push(id);
    else injuries.push({ id, health: -rng.int(B.withdrawWound[0], B.withdrawWound[1]), rad: 0, trait: null });
  }
  const lost = new Set(casualties);
  const killed = script.beats.filter((b) => b.kind === 'foe' && b.t <= t).length;
  return {
    ...res,
    outcome: { key: 'withdrew', name: 'Withdrew', win: false, loot: 0, cas: [0, 0] },
    withdrew: true,
    casualties,
    injuries,
    loot: 0,
    captured: [],
    enemyKilled: killed,
    gearLost: res.gearLost.filter((gid) => casualties.some((id) => ownsGear(state, id, gid))),
    log: [
      ...script.beats.filter((b) => b.kind === 'line' && b.t <= t).map((b) => b.text),
      lost.size
        ? `The order came to pull out. ${lost.size} did not make it that far.`
        : 'The order came to pull out, and everybody who was sent came back.',
    ],
  };
}

function ownsGear(state, id, gid) {
  const g = state.citizens[id]?.gear || {};
  return g.weapon === gid || g.armor === gid || g.suit === gid;
}

export default { planMods, defaultPlan, planCost, choreograph, withdraw, momentum };
