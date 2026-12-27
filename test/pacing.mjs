#!/usr/bin/env node
/**
 * pacing.mjs — when a played campaign reaches things.
 *
 * Drives the autopilot and prints the day each thing arrived beside the day it
 * was meant to. A late one is reported, not failed: a test that failed until
 * the numbers matched a table would be passed by tuning the game to the table.
 *
 * What it does fail on is breakage: a silo that dies, a crisis that never
 * fires, a tree or a surface that cannot be reached, or an opening that does
 * not hand its systems over in the first two hours.
 *
 * The tables were in the real hours of a ninety-second shift and a silo of 180
 * people, later 44. A day is two minutes now, twenty-two people start, and more
 * come to the door every couple of days, so both are in game days and the
 * population bands are those of a silo that lets people in.
 *
 * Run: node test/pacing.mjs [--days=300]
 */

import { Store } from '../src/core/store.js';
import { registerCoreReducers } from '../src/core/reducers.js';
import { createNewGame } from '../src/core/newgame.js';
import { Game } from '../src/core/game.js';
import { autoAssign } from '../src/sim/jobs.js';
import { autopilot } from './autopilot.mjs';
import { CRISIS_LIST } from '../src/data/events.js';
import { endingProgress } from '../src/sim/events.js';
import { ENDINGS } from '../src/data/events.js';
import { BAL, TIME } from '../src/config/balance.js';
import { inService } from '../src/sim/economy.js';

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v === undefined ? true : v];
  })
);
const DAYS = Number(args.days ?? 300);

const failures = [];
const notes = [];
const fail = (m) => failures.push(m);
const ok = (m) => console.log(`  ✓ ${m}`);
const note = (m) => notes.push(m);

registerCoreReducers();

const REAL_MINUTES_PER_DAY = (BAL.time.TICK_MS * TIME.ticksPerCycle * TIME.cyclesPerDay) / 60_000;
const hours = (day) => `${((day * REAL_MINUTES_PER_DAY) / 60).toFixed(1)}h`;

const STAGES = [
  { name: 'First hour', day: 30, pop: [40, 75] },
  { name: 'Second hour', day: 60, pop: [70, 120] },
  { name: 'Fourth hour', day: 120, pop: [110, 190] },
  { name: 'Tenth hour', day: 300, pop: [200, 400] },
];

// `by` is when it should have happened for a silo that spreads its attention.
// `must` is when its absence means something is broken.
const MILESTONES = {
  'first Laboratory': { by: 7, must: 30 },
  'standing squad': { by: 15, must: 60 },
  'first Suit Bay': { by: 15, must: 60 },
  'Radio Room online': { by: 20, must: 60 },
  'first Workshop': { by: 20, must: 60 },
  'first expedition home': { by: 30, must: 90 },
  'first contact': { by: 40 },
  'Mids opened': { by: 45 },
  'Lowers opened': { by: 120 },
  'Deeps opened': { by: 250 },
  'Foundations opened': { by: 400 },
};

// ---------------------------------------------------------------------- run --

const store = new Store(createNewGame({ seed: BAL.meta.defaultSeed, now: 1_700_000_000_000 }));
store.silent = true;
const game = new Game(store);
const s = store.state;
store.dispatchAll(autoAssign(s));

const marks = [];
const milestones = {};
const crisisDays = {};

function record(key, day) {
  if (milestones[key] === undefined) milestones[key] = day;
}

for (let d = 0; d < DAYS; d++) {
  game.runDays(1);
  // Real minutes elapsed at 1x, from the tick clock rather than from a
  // minutes-per-cycle assumption — a cycle is ticksPerCycle seconds, not one.
  for (let i = 0; i < 3; i++) store.dispatchAll(autopilot(s));

  const day = s.clock.day;
  const has = (t) => Object.values(s.silo.rooms).some((r) => r.type === t && inService(r));
  const dug = s.silo.floors.filter((f) => f.excavated).length;

  if (has('laboratory')) record('first Laboratory', day);
  if (has('workshop')) record('first Workshop', day);
  if (has('radio_room')) record('Radio Room online', day);
  if (has('airlock') && has('suit_bay')) record('first Suit Bay', day);
  for (const tier of BAL.silo.tiers) {
    if (tier.gate && dug >= tier.from) record(`${tier.name} opened`, day);
  }
  if (s.military.squadIds.length) record('standing squad', day);
  if (s.stats.expeditionsReturned > 0) record('first expedition home', day);
  if (Object.values(s.world.silos).some((x) => x.contact !== 'none')) record('first contact', day);
  for (const c of CRISIS_LIST) {
    if (s.flags.crises[c.id] !== undefined && crisisDays[c.id] === undefined) {
      crisisDays[c.id] = day;
    }
  }

  marks.push({ day, minutes: s.clock.cycle, pop: s.citizenIds.length });
  if (s.citizenIds.length === 0) break;
}

// ------------------------------------------------------------------ report --

console.log('');
console.log('  DEEPWATER: pacing');
console.log('  ' + '─'.repeat(66));
console.log(`  ${DAYS} game days is ${hours(DAYS)} at normal speed`);
console.log('');
console.log('  stage          day     expected people   actual');
for (const { name, day, pop: [lo, hi] } of STAGES) {
  const mark = marks.find((m) => m.day >= day);
  if (!mark) continue;
  const verdict = mark.pop < lo ? 'behind' : mark.pop > hi ? 'ahead' : 'on target';
  console.log(`  ${name.padEnd(13)} d${String(day).padEnd(4)} ${`${lo}-${hi}`.padStart(14)}   ${String(mark.pop).padStart(8)}   ${verdict}`);
  if (verdict !== 'on target') note(`${name}: ${mark.pop} people against ${lo}-${hi}.`);
}

console.log('');
console.log('  milestone                  reached        expected');
for (const [key, { by, must }] of Object.entries(MILESTONES)) {
  const day = milestones[key];
  const reached = day === undefined ? 'never' : `d${day} (${hours(day)})`;
  const late = !(day <= by) && DAYS >= by;
  console.log(`  ${key.padEnd(26)} ${reached.padEnd(14)} d${by}${late ? '   late' : ''}`);
  if (must && DAYS >= must && !(day <= must)) {
    fail(`${key}: ${day === undefined ? `never in ${DAYS} days` : `not until day ${day}`}, and it is part of the opening`);
  }
}

console.log('');
console.log('  scripted crises');
for (const c of CRISIS_LIST) {
  const day = crisisDays[c.id];
  const expectDay = c.atDay;
  console.log(
    `  ${c.name.padEnd(20)} ${(day === undefined ? '—' : `d${day}`).padEnd(8)} scheduled d${expectDay}` +
      (c.requires ? '  (gated)' : '')
  );
  if (day === undefined && DAYS >= expectDay + 3) {
    fail(`the ${c.name} crisis never fired, though it was due on day ${expectDay}`);
  } else if (day === undefined) {
    // Due after the window this run covers. Nothing to say.
  } else if (day < expectDay) {
    fail(`the ${c.name} crisis fired on day ${day}, ahead of its scheduled ${expectDay}`);
  } else if (!c.requires && day - expectDay > 4) {
    fail(`the ${c.name} crisis fired on day ${day}, scheduled for ${expectDay}`);
  }
  // A crisis with `requires` may be late: it waits until it means something,
  // the way the raider probe waits for somebody to put on the door.
}

console.log('');
console.log('  endings');
for (const e of endingProgress(s)) {
  console.log(`  ${e.name.padEnd(14)} ${String(Math.round(e.progress * 100) + '%').padStart(5)}  ${e.steps.map((s) => `${s.done ? '✓' : '○'} ${s.text}`).join(', ')}`);
}

// ------------------------------------------------------------------ checks --

console.log('');
if (s.citizenIds.length === 0) fail('the silo died under a competent player');
if (!Object.keys(milestones).length) fail('no milestone at all was reached');
if (s.research.completed.length < 8) {
  fail(`only ${s.research.completed.length} research nodes in ${DAYS} days — the tree is unreachable`);
} else {
  ok(`${s.research.completed.length} research nodes completed`);
}
if (s.stats.expeditionsReturned === 0) {
  fail('no expedition ever came home — the surface is unreachable in practice');
} else {
  ok(`${s.stats.expeditionsReturned} expeditions returned, ${s.stats.raidersKilled + s.stats.mutantsKilled} kills`);
}

// Every ending has to be reachable in principle: each one's requirements must
// all exist in the data, or it is decoration.
import('../src/data/research.js').then(({ RESEARCH }) => {
  for (const id of ['origin_record', 'env_suit_4']) {
    if (!RESEARCH[id]) fail(`ending requirement "${id}" is not in the research tree`);
  }
  if (ENDINGS.length !== 3) fail(`expected 3 endings, found ${ENDINGS.length}`);
  else ok(`all ${ENDINGS.length} endings are defined and their requirements exist`);

  console.log('');
  for (const n of notes) console.log(`  ! ${n}`);
  if (failures.length) {
    for (const f of failures) console.error(`  FAIL  ${f}`);
    console.error(`\n  ${failures.length} failure(s)\n`);
    process.exit(1);
  }
  console.log('\n  PASS\n');
});
