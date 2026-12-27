/**
 * battle.mjs — the plan, the fight on the screen, the retreat, and the promise
 * that a silo nobody is watching fights exactly the same wars.
 */

import { createNewGame } from '../src/core/newgame.js';
import { createStore } from '../src/core/store.js';
import { registerCoreReducers } from '../src/core/reducers.js';
import { Game } from '../src/core/game.js';
import { streamFor } from '../src/core/rng.js';
import { BAL, TIME } from '../src/config/balance.js';
import { ENEMIES } from '../src/data/encounters.js';
import { TACTICS, STYLES, matchup } from '../src/data/tactics.js';
import { resolve, rollEnemyForce, odds } from '../src/sim/combat.js';
import {
  defaultPlan, toughest, frontSlots, planCost, planMods, choreograph, withdraw, forecast,
} from '../src/sim/battle.js';

const failures = [];
const ok = (m) => console.log(`  ok  ${m}`);
const check = (good, m) => (good ? ok(m) : failures.push(m));

registerCoreReducers();
const s = createNewGame({ seed: 3, scenario: 'sufficient', now: 1 });
s.resources.ammo = 999;
const ids = s.citizenIds.filter((i) => s.citizens[i].age > 18).slice(0, 8);
for (const id of ids) s.citizens[id].skills.combat = 45;
const members = ids.map((id) => s.citizens[id]);
const force = (e, i, power) => {
  const enemy = rollEnemyForce(streamFor(9, e, i), ENEMIES[e], { sizeScale: 0.9 });
  if (power) enemy.power = power;
  return enemy;
};

// ---- every enemy has an answer, and a wrong one -----------------------------
{
  const styled = Object.keys(ENEMIES).filter((id) => STYLES[id]);
  check(styled.length === Object.keys(ENEMIES).length, `all ${styled.length} enemies have a fighting style`);
  const stuck = styled.filter((e) => !TACTICS.some((t) => matchup(t.id, e) > 0) || !TACTICS.some((t) => matchup(t.id, e) < 0));
  check(!stuck.length, `each has a tactic that suits it and one that does not${stuck.length ? `: ${stuck}` : ''}`);
}

// ---- the plan decides a close fight ------------------------------------------
{
  const N = 160;
  const rate = (e, tactic) => {
    let won = 0;
    let lost = 0;
    for (let i = 0; i < N; i++) {
      const res = resolve(s, ids, force(e, i, 210), { battleId: e + i, plan: { ...defaultPlan(s, members), tactic } });
      won += res.outcome.win ? 1 : 0;
      lost += res.casualties.length;
    }
    return { won: won / N, lost: lost / N };
  };
  for (const e of ['scrappers', 'shamblers', 'rippers']) {
    const good = rate(e, TACTICS.find((t) => matchup(t.id, e) > 0).id);
    const bad = rate(e, TACTICS.find((t) => matchup(t.id, e) < 0).id);
    check(good.won > bad.won + 0.2 && good.lost < bad.lost,
      `${e}: the right tactic wins ${Math.round(good.won * 100)}%, the wrong one ${Math.round(bad.won * 100)}%`);
  }
}

// ---- standing in front is where people fall -----------------------------------
{
  const front = toughest(s, members);
  check(front.length === frontSlots(ids.length) && front.length < ids.length, `${front.length} of ${ids.length} stand in front`);
  let inFront = 0;
  let behind = 0;
  for (let i = 0; i < 300; i++) {
    const res = resolve(s, ids, force('rippers', i, 260), { battleId: `f${i}`, plan: { tactic: 'hold', front } });
    for (const id of res.casualties) front.includes(id) ? inFront++ : behind++;
  }
  check(inFront > behind * 1.8, `people in front fall more often: ${inFront} against ${behind}`);
}

// ---- kit ----------------------------------------------------------------------
{
  const plan = { ...defaultPlan(s, members), grenades: 2, medkits: 3 };
  const cost = planCost(plan);
  check(cost.ammo > 0 && cost.meds > 0 && !Object.keys(planCost(defaultPlan(s, members))).length, `kit is paid for: ${JSON.stringify(cost)}`);
  let saved = 0;
  let dead = 0;
  let deadWithout = 0;
  for (let i = 0; i < 200; i++) {
    const enemy = force('rippers', i, 260);
    const a = resolve(s, ids, enemy, { battleId: `m${i}`, plan: { ...plan, grenades: 0 } });
    const b = resolve(s, ids, enemy, { battleId: `m${i}`, plan: { ...plan, grenades: 0, medkits: 0 } });
    saved += a.saved?.length || 0;
    dead += a.casualties.length;
    deadWithout += b.casualties.length;
  }
  check(saved > 0 && dead < deadWithout, `medkits save people: ${dead} dead with them, ${deadWithout} without`);
  const enemy = force('rippers', 1);
  check(planMods({ ...plan, blind: true, tactic: TACTICS.find((t) => matchup(t.id, 'rippers') > 0).id }, enemy).matchup === 0,
    'the odds do not give away a matchup nobody has learned');
}

// ---- the forecast is honest -----------------------------------------------------
{
  let wrong = 0;
  let n = 0;
  for (const power of [90, 150, 210, 300, 420]) {
    const enemy = force('scrappers', 0, power);
    const plan = defaultPlan(s, members);
    const f = forecast(odds(s, ids, enemy, { plan }), ids.length, plan, enemy);
    let won = 0;
    for (let i = 0; i < 120; i++) won += resolve(s, ids, enemy, { battleId: `h${power}:${i}`, plan }).outcome.win ? 1 : 0;
    n++;
    if (f.tone === 'good' && won < 84) wrong++;
    if (f.tone === 'bad' && won > 60) wrong++;
  }
  check(!wrong, `the words on the plan screen match how ${n} fights really go`);
}

// ---- what is on the screen is what happened ---------------------------------------
{
  let bad = 0;
  let early = 0;
  let n = 0;
  for (let i = 0; i < 120; i++) {
    const enemy = force('scrappers', i, 230);
    const plan = defaultPlan(s, members);
    const res = resolve(s, ids, enemy, { battleId: `c${i}`, plan });
    const script = choreograph(s, res, { battleId: `c${i}`, memberIds: ids, enemy, plan });
    n++;
    const fell = script.beats.filter((b) => b.kind === 'down').map((b) => b.id).sort();
    if (JSON.stringify(fell) !== JSON.stringify([...res.casualties].sort())) bad++;
    const gone = script.beats.filter((b) => b.kind === 'foe').length;
    if (res.outcome.win ? gone !== script.foes : gone >= script.foes) bad++;
    const downAt = new Map(script.beats.filter((b) => b.kind === 'down').map((b) => [`u${b.id}`, b.t]));
    if (script.beats.some((b) => b.kind === 'shot' && b.t > (downAt.get(b.from) ?? Infinity))) bad++;
    if (script.beats.at(-1).kind !== 'end' || script.length > BAL.battle.maxSeconds) bad++;
    if (script.beats.some((b, j) => j && b.t < script.beats[j - 1].t)) early++;
  }
  check(!bad && !early, `${n} fights drawn: the fallen are the casualty list and nobody shoots after falling`);
}

// ---- pulling out ---------------------------------------------------------------------
{
  let kept = 0;
  let meant = 0;
  let broken = 0;
  for (let i = 0; i < 200; i++) {
    const enemy = force('rippers', i, 420);
    const plan = defaultPlan(s, members);
    const res = resolve(s, ids, enemy, { battleId: `w${i}`, plan });
    const script = choreograph(s, res, { battleId: `w${i}`, memberIds: ids, enemy, plan });
    const t = script.length * 0.45;
    const out = withdraw(s, res, script, t, `w${i}`);
    meant += res.casualties.length;
    kept += out.casualties.length;
    const fallen = script.beats.filter((b) => b.kind === 'down' && b.t <= t).map((b) => b.id);
    if (fallen.some((id) => !out.casualties.includes(id))) broken++;
    if (out.casualties.some((id) => !res.casualties.includes(id))) broken++;
    if (out.outcome.win || out.loot) broken++;
  }
  check(!broken, 'a retreat loses the fight, brings nothing home and raises nobody from the dead');
  check(kept < meant * 0.75, `pulling out early saves people: ${kept} lost instead of ${meant}`);
}

const TRIP = 902;

// ---- watched or not, the same war ------------------------------------------------------
{
  const run = async (watched, id) => {
    const store = createStore(createNewGame({ seed: 5, scenario: 'sufficient', now: 1 }));
    const g = new Game(store);
    const st = store.state;
    const seen = [];
    if (watched) {
      g.battleHandler = async (b) => {
        seen.push({ kind: b.kind, held: g.loop.held });
        return null;
      };
    }
    const roster = st.citizenIds.filter((i) => st.citizens[i].age > 18).slice(0, 8);
    for (const i of roster) {
      st.citizens[i].skills.combat = 60;
      store.dispatch({ type: 'CITIZEN_STATUS', id: i, status: 'expedition' });
    }
    st.expeditions.active.push({
      id, squadId: null, band: 'deep', target: null, purpose: 'salvage', launchDay: st.clock.day,
      returnDay: st.clock.day + 5, roster, leaderId: roster[0], resolved: false,
    });
    const attacker = Object.values(st.world.silos)[0];
    st.world.pendingRaid = { siloId: attacker.id, day: st.clock.day + 1, strength: 30 };
    for (let d = 0; d < 8; d++) {
      for (let i = 0; i < TIME.ticksPerCycle * TIME.cyclesPerDay; i++) g.loop.stepOneTick();
      if (g.battling) await g.battling;
    }
    return { seen, held: g.loop.held, home: st.expeditions.history.length, active: st.expeditions.active.length, raid: st.world.pendingRaid, history: JSON.stringify(st.expeditions.history.map((h) => h.id)) };
  };
  // Not every trip meets somebody. This one does.
  const plain = await run(false, TRIP);
  const seen = await run(true, TRIP);
  check(plain.home === 1 && seen.home === 1 && !plain.active && !seen.active, 'the squad comes home whether or not anybody watched');
  check(!plain.raid && !seen.raid, 'and the raid at the door is over');
  check(seen.seen.some((b) => b.kind === 'raid') && seen.seen.some((b) => b.kind === 'expedition') && seen.seen.every((b) => b.held),
    `a player is shown all of it (${seen.seen.length} fights) with the clock stopped`);
  check(!seen.held, 'and the clock runs again afterwards');
}

console.log('');
if (failures.length) {
  for (const f of failures) console.error(`  FAIL  ${f}`);
  console.error(`\n  ${failures.length} failure(s)\n`);
  process.exit(1);
}
console.log('  PASS — battles\n');
