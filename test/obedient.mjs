#!/usr/bin/env node
/**
 * obedient.mjs — does following the game's own advice keep you alive?
 *
 * The autopilot in test/autopilot.mjs is a competent player using its own
 * judgement. That proves the silo is survivable. It does not prove the game is
 * teachable, because the autopilot never reads a word the game says.
 *
 * This player has no judgement at all. It looks in, lets in everybody who asks,
 * presses the button on the standing order, and does nothing else. The button
 * is `directiveVerb`, the same table the shell uses, so an order that cannot be
 * followed fails here before a player meets it.
 *
 * What changed when the opening was rebuilt, and why the old checks went:
 *
 *  - It ran one seed for 200 days at three presses a day. A day is two minutes
 *    now, so 200 days is over six hours. It runs three seeds for sixty days,
 *    which is the two hours somebody decides in, looking in every shift.
 *  - It counted ranks bought. Upgrades are the sink for later: a silo that
 *    spends its first two hours lighting rooms has not missed anything.
 *  - "Savings raided" went with the order that saved up. An order the stores
 *    cannot cover now stands aside instead of holding the card.
 *
 * Run: node test/obedient.mjs [--days=60] [--seeds=1,2,3] [--quiet]
 */

import { createStore } from '../src/core/store.js';
import { registerCoreReducers } from '../src/core/reducers.js';
import { createNewGame } from '../src/core/newgame.js';
import { Game } from '../src/core/game.js';
import { autoAssign, LIFE } from '../src/sim/jobs.js';
import { topDirective } from '../src/sim/directives.js';
import { inService, powerPicture } from '../src/sim/economy.js';
import * as goals from '../src/sim/goals.js';
import { GOALS } from '../src/data/goals.js';
import { BAL } from '../src/config/balance.js';
import { followOrder, answerAll } from './autopilot.mjs';

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v === undefined ? true : v];
  })
);
const DAYS = Number(args.days ?? 60);
const SEEDS = String(args.seeds ?? '1,2,3').split(',').map(Number);
const SHIFTS = BAL.time.CYCLES_PER_DAY;

const failures = [];
const fail = (m) => failures.push(m);
const ok = (m) => console.log(`  ok    ${m}`);

registerCoreReducers();

const spare = (s) => { const p = powerPicture(s); return p.capacity - p.demand; };

/** One silo, one player who looks in `perDay` times and presses up to `presses`. */
function play(seed, perDay = SHIFTS, days = DAYS, { presses = 2, claim = false } = {}) {
  const store = createStore(createNewGame({ seed, now: 1_700_000_000_000 }));
  store.silent = true;
  const game = new Game(store);
  const s = store.state;
  store.dispatchAll(autoAssign(s));

  const run = { seed, s, first: {}, rows: [], dead: new Map(), dry: 0, driest: 0, idle: 0, looks: 0, presses: 0, peak: 0, fell: 0, red: [], plants: 0, twice: [] };
  const mark = (key) => { run.first[key] ??= s.clock.day; };
  const every = SHIFTS / perDay;

  for (let shift = 0; shift < days * SHIFTS; shift++) {
    if (shift % every === 0) {
      store.dispatchAll(answerAll(s));
      if (claim) for (const c of goals.claimable(s)) store.dispatchAll(goals.claim(s, c.key));
      let pressed = 0;
      let last = null;
      for (let press = 0; press < presses; press++) {
        const order = topDirective(s);
        const actions = followOrder(s, order);
        if (!actions) {
          // Nothing affordable is an answer. A button that does nothing is not.
          if (!order.blocked && !order.wait) run.dead.set(order.id, (run.dead.get(order.id) || 0) + 1);
          break;
        }
        const type = order.room || s.silo.rooms[order.roomId]?.type;
        const had = spare(s);
        store.dispatchAll(actions);
        pressed++;
        if (order.id === 'launch') mark('trip outside');
        // What a silo dies without is worth running short for. Nothing else is.
        const when = `day ${s.clock.day}, ${order.text}`;
        if (spare(s) < 0 && spare(s) < had - 0.01 && !LIFE.has(type)) run.red.push(when);
        if (s.clock.day < 2 && type === 'recycling' && ['upgrade', 'refit', 'build'].includes(order.verb)) run.plants++;
        const same = JSON.stringify([order.id, order.text, order.roomId, order.floor, order.slot, order.squadId]);
        if (same === last) run.twice.push(when);
        last = same;
      }
      run.looks++;
      run.presses += pressed;
      run.dry = pressed ? 0 : run.dry + 1;
      run.driest = Math.max(run.driest, run.dry);
      if (!pressed) run.idle++;
    }
    game.runCycles(1);
    if (s.meta.ending && s.meta.gameOver) store.dispatch({ type: 'KEEP_PLAYING' });
    if (!s.citizenIds.length) break;
    if ((shift + 1) % SHIFTS) continue;

    for (const type of ['laboratory', 'armory', 'airlock', 'training_yard', 'radio_room', 'sheriffs_office']) {
      if (Object.values(s.silo.rooms).some((r) => r.type === type && inService(r))) mark(type);
    }
    if (s.military.squadIds.some((id) => s.military.squads[id].members.length >= BAL.military.squadMin)) mark('squad');
    if (s.research.completed.length) mark('research');
    run.peak = Math.max(run.peak, s.citizenIds.length);
    run.fell = Math.max(run.fell, 1 - s.citizenIds.length / run.peak);
    const day = (shift + 1) / SHIFTS;
    if (day === 1 || day % 10 === 0) run.rows.push(row(s));
  }
  run.floors = s.silo.floors.filter((f) => f.excavated).length;
  run.lit = Object.values(s.silo.rooms).filter(inService).length;
  run.research = s.research.completed.length;
  return run;
}

function row(s) {
  const r = s.resources;
  const net = (k) => {
    const n = (s.flows[k]?.in ?? 0) - (s.flows[k]?.out ?? 0);
    return `${Math.round(r[k])} (${n < 0 ? '' : '+'}${n.toFixed(1)})`.padEnd(13);
  };
  return `    day ${String(s.clock.day).padStart(3)}   level ${String(s.silo.floors.filter((f) => f.excavated).length).padStart(2)}   ` +
    `${String(s.citizenIds.length).padStart(3)} people   scrap ${net('scrap')} parts ${net('parts')} water ${net('water')} food ${net('food')}`;
}

console.log('');
console.log('  DEEPWATER: a player who only does what they are told');
console.log(`  ${DAYS} days, everybody let in, the order's button pressed up to twice a shift`);

const runs = SEEDS.map((seed) => play(seed));
for (const r of runs) {
  if (args.quiet) break;
  console.log('');
  console.log(`  seed ${r.seed}`);
  for (const line of r.rows) console.log(line);
  console.log(`    first: ${Object.entries(r.first).sort((a, b) => a[1] - b[1]).map(([k, d]) => `${k} d${d}`).join(', ')}`);
  console.log(`    deaths: ${Object.entries(r.s.stats.causes || {}).map(([k, n]) => `${k} x${n}`).join(', ') || 'none'}`);
  console.log(`    ${(r.presses / DAYS).toFixed(1)} presses a day, ${Math.round((r.idle / r.looks) * 100)}% of looks had nothing to press, longest ${(r.driest / SHIFTS).toFixed(1)} days`);
}
console.log('');

const each = (label, test) => {
  const bad = runs.map((r) => [r, test(r)]).filter(([, m]) => m);
  for (const [r, m] of bad) fail(`seed ${r.seed}: ${m}`);
  if (!bad.length) ok(label);
};

each('nobody who follows the orders loses the silo', (r) => {
  const n = r.s.citizenIds.length;
  if (!n) return `everybody was dead by day ${r.s.clock.day}`;
  if (r.fell > 0.15) return `${Math.round(r.fell * 100)}% of the silo died off from its peak of ${r.peak}`;
  return n < BAL.citizens.startPopulation * 2 ? `only ${n} people after ${DAYS} days with the door open` : null;
});

each('the lights, the water and the food are on at the end', (r) => {
  for (const key of ['water', 'food', 'fuel']) if (r.s.resources[key] <= 0) return `${key} is at zero`;
  if (r.s.air.quality < 60) return `the air is at ${Math.round(r.s.air.quality)}`;
  return r.s.power.generation < r.s.power.demand * 0.9
    ? `${Math.round(r.s.power.generation)} power against ${Math.round(r.s.power.demand)} wanted` : null;
});

// What the plan says an hour of play has to hold.
const BY = { laboratory: 7, armory: 7, squad: 10, airlock: 10, training_yard: 15, 'trip outside': 15, radio_room: 15, sheriffs_office: 24, research: 15 };
each('every system turns up on time, the first trip outside by day 15', (r) => {
  const late = Object.entries(BY).filter(([k, d]) => !(r.first[k] <= d));
  return late.length ? late.map(([k, d]) => `${k} ${r.first[k] ? `came on day ${r.first[k]}` : 'never came'}, wanted by day ${d}`).join('; ') : null;
});

each('no order has a button that does nothing', (r) =>
  (r.dead.size ? `pressing did nothing: ${[...r.dead].map(([id, n]) => `${id} x${n}`).join(', ')}` : null));

each('no order puts the lights out', (r) => (r.red.length ? `more power wanted than made after: ${r.red.join('; ')}` : null));
each('no order comes straight back after it was carried out', (r) => (r.twice.length ? r.twice.join('; ') : null));
each('the first two days are not spent on Recycling Plants', (r) => (r.plants > 2 ? `${r.plants} of them` : null));

each('there is usually something to press, and never a long wait', (r) => {
  if (r.idle > r.looks * 0.6) return `nothing to press on ${Math.round((r.idle / r.looks) * 100)}% of looks`;
  return r.driest > 5 * SHIFTS ? `${(r.driest / SHIFTS).toFixed(1)} days in a row with nothing to press` : null;
});

// Looking in more often has to be at worst neutral. It once was not: the order
// spent the salvage that kept the salvage coming. Averaged over the seeds: one
// silo against itself swings by five projects either way.
const calm = SEEDS.map((seed) => play(seed, 2));
const mean = (rs, key) => rs.reduce((n, r) => n + r[key], 0) / rs.length;
const [keen, slow] = [runs, calm].map((rs) => ({ lit: mean(rs, 'lit'), floors: mean(rs, 'floors'), research: mean(rs, 'research') }));
const said = (x) => `${x.lit.toFixed(0)} rooms, ${x.floors.toFixed(0)} levels, ${x.research.toFixed(0)} research`;
if (keen.lit < slow.lit - 5 || keen.floors < slow.floors - 3 || keen.research < slow.research - 1) {
  fail(`looking in every shift did worse than twice a day: ${said(keen)} against ${said(slow)}`);
} else {
  ok(`looking in every shift beats twice a day (${said(keen)} against ${said(slow)})`);
}
if (calm.some((r) => !r.s.citizenIds.length || r.fell > 0.15)) fail('a player who looks in twice a day loses the silo');
else ok(`and twice a day is enough to live on (${calm.map((r) => r.s.citizenIds.length).join(', ')} people)`);

// A goal is never far off, all the way to the last road.
const DRY = 25;
const long = play(SEEDS[0], SHIFTS, 180, { presses: 3, claim: true });
const done = GOALS.map((g) => long.s.goals.done[g.id]).filter((d) => d > 65).concat(180).sort((a, b) => a - b);
const gap = Math.max(...done.map((d, i) => d - (done[i - 1] ?? 65)));
if (gap > DRY) fail(`${gap} days with no goal finished, between day 65 and day 180`);
else ok(`a goal is finished at least every ${gap} days from day 65 to day 180`);

console.log('');
if (failures.length) {
  for (const f of failures) console.error(`  FAIL  ${f}`);
  console.error(`\n  ${failures.length} failure(s)\n`);
  process.exit(1);
}
console.log('  PASS\n');
