/**
 * goals.js — what the player is working towards, and what finishing pays.
 *
 * The ladder and the jobs are written in data/goals.js. Everything here is a
 * question about the state or a list of actions; a goal that has been reached
 * stays reached, whatever happens to the number afterwards.
 */

import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { CHAPTERS, GOALS, JOBS, JOB_PAY, RECORDS } from '../data/goals.js';
import { PARTIES } from '../data/arrivals.js';
import { manifestFor } from '../data/sections.js';
import { inService } from './economy.js';
import { raise, open as openDecisions } from './decisions.js';
import { readySquads, squadMembers, lootGear } from './military.js';
import { airlockCapacity } from './expedition.js';
import { endingProgress } from './events.js';
import { fullName } from './population.js';
import { bundleValue } from './diplomacy.js';
import { boosts } from './layout.js';
import { league } from './world.js';

const G = () => BAL.goals;
const PLAYER = 12;
const PACTS = ['nap', 'defense', 'alliance'];

// ------------------------------------------------------------- measuring ---

const finished = (room) => inService(room) && !room.buildingUntilCycle;
const workingRooms = (s) => Object.values(s.silo.rooms).filter(finished);
const silos = (s) => Object.values(s.world.silos);

/**
 * Rooms that are not what the builders put there. Counted by the bays they
 * planned, so an extension of the room next door counts as well.
 */
const PLANS = new Map();
function refitted(s) {
  let n = 0;
  for (const floor of s.silo.floors) {
    if (!floor.excavated) continue;
    if (!PLANS.has(floor.n)) PLANS.set(floor.n, manifestFor(floor.n));
    for (const m of PLANS.get(floor.n)) {
      const now = floor.slots.slice(m.slot, m.slot + m.width).map((id) => s.silo.rooms[id]);
      if (now.some((r) => r && r.type !== m.type)) n++;
    }
  }
  return n;
}

/** Every count a goal, a job or a record can be about. */
export const METRICS = {
  opened: (s) => s.silo.floors.filter((f) => f.excavated).length,
  lit: (s) => new Set(workingRooms(s).map((r) => r.floor)).size,
  running: (s) => workingRooms(s).length,
  labs: (s) => workingRooms(s).filter((r) => r.type === 'laboratory').length,
  refits: refitted,
  people: (s) => s.citizenIds.length,
  crowd: (s) => s.stats.peakPopulation || 0,
  squad: (s) => Math.max(0, ...s.military.squadIds.map((id) => squadMembers(s, id).length)),
  soldiers: (s) => s.military.squadIds.reduce((n, id) => n + squadMembers(s, id).length, 0),
  fights: (s) => s.stats.fightsWon || 0,
  raids: (s) => s.stats.raidsRepelled || 0,
  trips: (s) => s.stats.expeditionsReturned || 0,
  reach: (s) => s.doctrine?.frontier || 0,
  research: (s) => s.research.completed.length,
  endings: (s) => new Set([...(s.meta.endings || []), s.meta.ending].filter(Boolean)).size,
  first: (s) => (league(s)[0].me ? 1 : 0),
  origin: (s) => (s.research.completed.includes('origin_record') ? 1 : 0),
  trades: (s) => s.stats.tradesCompleted || 0,
  contacts: (s) => silos(s).filter((x) => x.contact && x.contact !== 'none').length,
  bonds: (s) =>
    s.world.satellites.length +
    silos(s).filter((x) => (x.treaties || []).some((t) => t.with === PLAYER && PACTS.includes(t.kind))).length,
  road: (s) =>
    s.meta.ending ? 100 : Math.min(99, Math.round(100 * Math.max(...endingProgress(s).map((e) => e.progress)))),
  jobsDone: (s) => s.goals?.jobsDone || 0,
  paired: (s) => workingRooms(s).filter((r) => boosts(s, r).some((b) => !b.bad)).length,
  topRank: (s) => workingRooms(s).filter((r) => r.level >= BAL.silo.upgrade.maxLevel).length,
  sorties: (s) => s.stats.sortiesWon || 0,
  births: (s) => s.stats.births || 0,
};

const count = (state, metric) => METRICS[metric]?.(state) ?? 0;

// ---------------------------------------------------------------- ladder ---

const BY_ID = new Map(GOALS.map((g) => [g.id, g]));
export const getGoal = (id) => BY_ID.get(id) || null;

const doneSet = (state) => state.goals?.done || {};
const isDone = (state, id) => doneSet(state)[id] !== undefined;
const isClaimed = (state, id) => state.goals?.claimed?.[id] !== undefined;

/** Chapters the player can work on, first to last. */
export function openChapters(state) {
  const out = [];
  for (const c of CHAPTERS) {
    out.push(c);
    if (c.goals.filter((g) => !isDone(state, g.id)).length > G().leftBehind) break;
  }
  return out;
}

export function progressOf(state, goal) {
  const done = isDone(state, goal.id);
  const have = done ? goal.need : Math.min(goal.need, count(state, goal.metric));
  return { have, need: goal.need, part: have / goal.need, done, claimed: isClaimed(state, goal.id) };
}

/** Finished chapters are paid like a goal, under this id. */
export const chapterKey = (chapter) => `chapter:${chapter.id}`;
export const chapterDone = (state, chapter) => chapter.goals.every((g) => isDone(state, g.id));

/** The board: every open chapter with its goals measured. */
export function ladder(state) {
  return openChapters(state).map((chapter) => {
    const key = chapterKey(chapter);
    return {
      chapter,
      number: CHAPTERS.indexOf(chapter) + 1,
      goals: chapter.goals.map((goal) => ({ goal, ...progressOf(state, goal) })),
      bonus: { key, done: chapterDone(state, chapter), claimed: isClaimed(state, key) },
    };
  });
}

/** Everything finished and not yet collected, oldest first. */
export function claimable(state) {
  const out = [];
  for (const { chapter, number, goals, bonus } of ladder(state)) {
    for (const g of goals) {
      if (g.done && !g.claimed) out.push({ kind: 'goal', key: g.goal.id, title: g.goal.title, reward: g.goal.reward });
    }
    if (bonus.done && !bonus.claimed) {
      out.push({ kind: 'chapter', key: bonus.key, title: `Chapter ${number}: ${chapter.title}`, reward: chapter.bonus, text: chapter.bonus.text });
    }
  }
  for (const job of jobs(state)) {
    if (job.done) out.push({ kind: 'job', key: job.id, title: job.title, reward: job.pay });
  }
  return out;
}

/** What the open goals are counting, for the orders to point at. */
export const openGoals = (state) =>
  ladder(state).flatMap((row) => row.goals.filter((g) => !g.done).map((g) => g.goal.metric));

/** The one goal worth putting on the main screen. */
export function current(state) {
  const all = ladder(state);
  for (const row of all) {
    const goal = row.goals.find((g) => !g.done);
    if (goal) return { ...goal, chapter: row.chapter, number: row.number };
  }
  return null;
}

// ------------------------------------------------------------------ jobs ---

const range = (rng, [lo, hi]) => rng.int(lo, hi);
const tidy = (n) => (n >= 40 ? Math.round(n / 10) * 10 : n >= 10 ? Math.round(n / 5) * 5 : Math.round(n));

/** Have the other silos started asking? */
export const silosAsk = (state) =>
  isClaimed(state, chapterKey(CHAPTERS[1])) || (state.world.radioTier || 0) > 0;

export function jobProgress(state, job) {
  const now = job.stock ? state.resources[job.stock] || 0 : Math.max(0, count(state, job.metric) - job.base);
  const have = job.done !== undefined && job.done !== null ? job.need : Math.min(job.need, Math.floor(now));
  return { have, need: job.need, part: have / job.need };
}

export function jobs(state) {
  return (state.goals?.jobs || []).map((job) => ({
    ...job,
    ...jobProgress(state, job),
    done: job.done != null,
    daysLeft: Math.max(0, job.until - state.clock.day),
  }));
}

/** Silos that would ask us for something. */
function askers(state) {
  const seen = (state.world.radioTier || 0) > 0;
  return silos(state).filter((x) =>
    x.status !== 'collapsed' && x.archetype && (x.known || seen) &&
    !['war', 'hostile', 'satellite'].includes(x.contact) &&
    (x.disposition?.aggression ?? 1) <= G().jobs.friendly);
}

function canAsk(state, def) {
  if (def.after && !isDone(state, def.after)) return false;
  if (def.needs === 'airlock' && (airlockCapacity(state) <= 0 || !state.military.squadIds.length)) return false;
  if (def.needs === 'lab' && !METRICS.labs(state)) return false;
  if (def.from === 'silo' && (!silosAsk(state) || !askers(state).length)) return false;
  return !(state.goals.jobs || []).some((j) => j.kind === def.id);
}

/** The next job somebody asks for, or null when nobody has anything to ask. */
export function nextJob(state) {
  const J = G().jobs;
  const n = state.goals.nextJob || 1;
  const rng = streamFor(state.meta.seed, 'job', n);
  const pool = JOBS.filter((def) => canAsk(state, def));
  while (pool.length) {
    const def = rng.weighted(pool, (d) => d.weight);
    pool.splice(pool.indexOf(def), 1);
    const job = write(state, def, rng, n, J);
    if (job) return job;
  }
  return null;
}

function write(state, def, rng, n, J) {
  const day = state.clock.day;
  const job = { id: `job${n}`, kind: def.id, from: def.from, text: def.text, until: day + range(rng, J.days) };
  // What is asked for and what is paid both grow with the silo.
  const scale = Math.min(J.payMax, 1 + Math.max(0, state.citizenIds.length - J.payFrom) * J.payPerHead);

  if (def.stock) {
    const have = (k) => state.resources[k] || 0;
    // Enough to notice, not enough to hurt, and possible with the store there is.
    const sizes = Object.entries(def.stock).map(([k, least]) => {
      if (def.id === 'send') {
        const ask = [tidy(least * scale), least].find((n) => have(k) * J.sendCap >= n);
        return [k, ask, ask != null];
      }
      const want = tidy(Math.max(have(k) * rng.float(...J.bankOver), have(k) + least));
      return [k, want, want <= (state.caps[k] ?? BAL.resources.baseCaps[k] ?? 0) * J.bankCap];
    }).filter(([, , ok]) => ok);
    if (!sizes.length) return null;
    const [k, need] = rng.pick(sizes);
    Object.assign(job, { stock: k, need, send: def.id === 'send', title: def.title(need, k) });
  } else {
    const need = range(rng, def.n);
    Object.assign(job, { metric: def.metric, base: count(state, def.metric), need, title: def.title(need) });
  }

  const who = def.from === 'silo'
    ? rng.pick(askers(state))
    : rng.pick(state.citizenIds.map((id) => state.citizens[id]).filter((c) => c && c.age >= BAL.citizens.workingAgeMin));
  if (!who) return null;
  if (def.from === 'silo') Object.assign(job, { siloId: who.id, asker: who.name });
  else Object.assign(job, { citizenId: who.id, asker: fullName(who) });

  // Never paid in what was asked for, and goods are paid at a little over their worth.
  const lines = JOB_PAY[def.from].filter((p) => !(job.stock in p));
  const fits = lines.filter((p) => Object.keys(p).every((k) => (state.resources[k] || 0) < (state.caps[k] ?? Infinity) * J.payFull));
  const line = rng.pick(fits.length ? fits : lines);
  const rate = job.send ? (J.sendWorth * bundleValue({ [job.stock]: job.need })) / bundleValue(line) : scale;
  job.pay = Object.fromEntries(Object.entries(line).map(([k, v]) => [k, Math.max(1, tidy(v * rate))]));
  return job;
}

// --------------------------------------------------------------- rewards ---

/** A reward, as actions. `key` keeps the people in it the same every time. */
function pay(state, reward, key) {
  const out = [];
  const deltas = Object.fromEntries(Object.entries(reward).filter(([, v]) => typeof v === 'number'));
  if (Object.keys(deltas).length) out.push({ type: 'RESOURCE_DELTA', deltas, over: true });
  for (const item of reward.gear || []) {
    const got = lootGear(item);
    if (got) out.push(got.action);
  }
  if (reward.people) out.push({ type: 'GOAL_GUESTS', add: { party: reward.people, key } });
  return out;
}

/** Collect a finished goal, chapter or job. */
export function claim(state, key) {
  const item = claimable(state).find((c) => c.key === key);
  if (!item) return [];
  const out = [...pay(state, item.reward, key)];
  if (item.kind === 'job') {
    const job = state.goals.jobs.find((j) => j.id === key);
    out.push({ type: 'GOAL_JOB_CLOSE', id: key, paid: true });
    out.push(job.siloId
      ? { type: 'SILO_REPUTATION', siloId: job.siloId, amount: G().jobs.reputation }
      : { type: 'ORDER_DELTA', amount: G().jobs.order, reason: 'a promise kept' });
  } else {
    out.push({ type: 'GOAL_CLAIM', id: key });
  }
  out.push({ type: 'LOG', entry: { kind: 'plain', text: `${item.title}: done.${rewardText(item.reward) ? ` ${rewardText(item.reward)}.` : ''}` } });
  // Ask them in now if nobody else is waiting at the door.
  if (item.reward.people) out.push(...guests(state, [{ party: item.reward.people, key }]));
  return out;
}

/** Pay a `send` job out of the stores. */
export function send(state, id) {
  const job = jobs(state).find((j) => j.id === id);
  if (!job?.send || job.done || job.have < job.need) return [];
  return [
    { type: 'RESOURCE_DELTA', deltas: { [job.stock]: -job.need } },
    { type: 'GOAL_JOB_DONE', id },
  ];
}

/** Say no to a job. Somebody asks for something else tomorrow. */
export function drop(state, id) {
  const job = jobs(state).find((j) => j.id === id);
  return job && !job.done ? [{ type: 'GOAL_JOB_CLOSE', id }] : [];
}

/** People a reward sent, put to the player as soon as the door is free. */
function guests(state, list = state.goals?.guests || []) {
  if (!list.length || openDecisions(state).some((d) => d.kind === 'arrivals')) return [];
  const { party, key } = list[0];
  const asked = raise(state, 'arrivals', { party, n: `goal:${key}`, dirty: false }, { days: G().guestDays });
  return asked.length ? [...asked, { type: 'GOAL_GUESTS', done: key }] : [];
}

/** Names are left alone: there is no good plural of "Env-Suit I". */
const several = (n, name) => (n === 1 ? `${/^[AEIOU]/.test(name) ? 'an' : 'a'} ${name}` : `${n} × ${name}`);

/** "120 scrap, 4 × Pipe Gun and 4 people at the door". */
export function rewardParts(reward = {}) {
  const out = Object.entries(reward).filter(([, v]) => typeof v === 'number').map(([k, v]) => ({ kind: 'resource', key: k, n: v, text: `${v} ${k}` }));
  const gear = {};
  for (const id of reward.gear || []) gear[id] = (gear[id] || 0) + 1;
  for (const [id, n] of Object.entries(gear)) {
    out.push({ kind: 'gear', key: id, n, text: several(n, lootGear(id)?.item.name || id) });
  }
  if (reward.people) {
    const n = PARTIES.find((p) => p.id === reward.people)?.ages.length || 1;
    out.push({ kind: 'people', key: reward.people, n, text: n === 1 ? 'one person at the door' : `${n} people at the door` });
  }
  return out;
}

export function rewardText(reward) {
  const parts = rewardParts(reward).map((p) => p.text);
  return parts.length < 2 ? parts[0] || '' : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
}

// --------------------------------------------------------------- records ---

export function records(state) {
  return RECORDS.map((r) => {
    const value = count(state, r.metric);
    const medals = r.steps.filter((s) => value >= s).length;
    return { ...r, value, medals, next: r.steps[medals] ?? null };
  });
}

/** Whoever has been here longest, and of those the oldest. */
export function longestServing(state) {
  let best = null;
  for (const id of state.citizenIds) {
    const c = state.citizens[id];
    if (!c || c.status === 'dead') continue;
    const since = c.history?.[0]?.day ?? 0;
    if (!best || since < best.since || (since === best.since && c.age > best.citizen.age)) best = { citizen: c, since };
  }
  return best && { ...best, days: state.clock.day - best.since };
}

// --------------------------------------------------------------- the day ---

/** Mark what has been reached. Cheap enough to ask every shift. */
export function check(state) {
  if (!state.goals || (state.meta.gameOver && !state.meta.ending)) return [];
  const out = [];
  for (const chapter of openChapters(state)) {
    let left = 0;
    for (const goal of chapter.goals) {
      if (isDone(state, goal.id)) continue;
      if (count(state, goal.metric) >= goal.need) out.push({ type: 'GOAL_DONE', id: goal.id });
      else left++;
    }
    if (!left && !isDone(state, chapterKey(chapter))) out.push({ type: 'GOAL_DONE', id: chapterKey(chapter) });
  }
  for (const job of jobs(state)) {
    if (!job.done && !job.send && job.have >= job.need) out.push({ type: 'GOAL_JOB_DONE', id: job.id });
  }
  return out;
}

export function simulateDay(state) {
  if (!state.goals) return [];
  const J = G().jobs;
  const day = state.clock.day;
  const out = [...guests(state)];

  // Jobs nobody did go away without a word said about it.
  const open = state.goals.jobs || [];
  const gone = open.filter((j) => j.done == null && day >= j.until);
  for (const j of gone) out.push({ type: 'GOAL_JOB_CLOSE', id: j.id });

  const slots = silosAsk(state) ? J.slotsLater : J.slots;
  if (day >= J.firstDay && open.length - gone.length < slots && day >= (state.goals.nextJobDay ?? 0)) {
    const job = nextJob(state);
    if (job) out.push({ type: 'GOAL_JOB_ADD', job });
  }

  // A goal that asks for fights has to be able to get them. If nobody else has
  // picked one lately, somebody comes to the door, once there is a squad there.
  const D = G().doorstep;
  const fought = METRICS.fights(state) + (state.stats.raidsLost || 0);
  const last = state.goals.lastFight || { day: -Infinity, n: 0 };
  if (fought !== last.n) {
    out.push({ type: 'GOAL_FIGHT', day, n: fought });
  } else if (day - last.day >= D.everyDays && !state.world.pendingRaid && !state.rivals?.attack && readySquads(state).length) {
    const step = openChapters(state).findIndex((c) => c.goals.some((g) => g.metric === 'fights' && !isDone(state, g.id)));
    if (step >= 0) {
      out.push({ type: 'PENDING_RAID', siloId: 0, strength: Math.min(D.strengthMax, D.strength + step * D.strengthPerChapter) });
      out.push({ type: 'GOAL_FIGHT', day, n: fought });
      out.push({ type: 'LOG', entry: { kind: 'alert', text: 'Somebody has been testing the outer door. They will be back in two days, and your squad will be standing there.' } });
    }
  }
  return out;
}

export default { simulateDay, check, ladder, current, claimable, claim, jobs, send, drop, records };
