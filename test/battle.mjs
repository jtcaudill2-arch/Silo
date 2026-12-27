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
import { resolve, rollEnemyForce, odds, applyResolution } from '../src/sim/combat.js';
import {
  defaultPlan, toughest, frontSlots, planCost, planMods, choreograph, withdraw, forecast, standing, aftermath,
} from '../src/sim/battle.js';
import * as raid from '../src/sim/raid.js';
import { fullName } from '../src/sim/population.js';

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

// ---- what a fair fight is worth, planned and not ------------------------------------
//
// Against every kind of enemy, how often a fight of this strength is won: as the
// screen opens, and with the tactic that suits them. The other silos size their
// raids by these, so a change here is a change to every raid in the game.
{
  const N = 150;
  for (const [fair, plain, planned] of [[1.8, 0.9, 0.98], [1.25, 0.7, 0.9], [1, 0.54, 0.8]]) {
    const won = { plain: 0, planned: 0 };
    let n = 0;
    for (const e of Object.keys(ENEMIES)) {
      const enemy = { ...force(e, 0), def: { ...ENEMIES[e], minWeaponTier: 0 }, modifier: null, power: 100 };
      enemy.power = (100 * odds(s, ids, enemy)) / fair;
      const suits = TACTICS.find((t) => matchup(t.id, e) > 0).id;
      for (let i = 0; i < N; i++, n++) {
        const at = { battleId: `${fair}:${e}:${i}` };
        won.plain += resolve(s, ids, enemy, at).outcome.win;
        won.planned += resolve(s, ids, enemy, { ...at, plan: { ...defaultPlan(s, members), tactic: suits } }).outcome.win;
      }
    }
    check(Math.abs(won.plain / n - plain) < 0.05 && Math.abs(won.planned / n - planned) < 0.05,
      `at ${fair} to 1 a fight is won ${Math.round((100 * won.plain) / n)}% as it opens and ${Math.round((100 * won.planned) / n)}% with the right tactic`);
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
    for (const id of res.fell) front.includes(id) ? inFront++ : behind++;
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
  const suited = { ...defaultPlan(s, members), tactic: TACTICS.find((t) => matchup(t.id, 'rippers') > 0).id };
  check(planMods({ ...suited, blind: true }, enemy).power === 1 && planMods(suited, enemy).power > 1,
    'the odds do not give away a matchup nobody has learned');
}

// ---- the forecast is honest -----------------------------------------------------
{
  const N = 400;
  let off = 0;
  let deathOff = 0;
  let inside = 0;
  let n = 0;
  for (const [e, power] of [['scrappers', 90], ['scrappers', 210], ['rippers', 150], ['hulks', 150], ['scrappers', 300], ['shamblers', 420]]) {
    for (const extra of [{}, { medkits: 2, tactic: 'rush' }]) {
      for (const away of [false, true]) {
        const enemy = force(e, 0, power);
        const plan = { ...defaultPlan(s, members), ...extra };
        const f = forecast(odds(s, ids, enemy, { plan }), ids.length, plan, enemy, away);
        let won = 0;
        let died = 0;
        for (let i = 0; i < N; i++, n++) {
          const res = resolve(s, ids, enemy, { battleId: `h${e}${power}:${i}`, plan, away });
          won += res.outcome.win;
          died += res.casualties.length > 0;
          inside += res.fell.length >= f.down[0] && res.fell.length <= f.down[1];
        }
        off = Math.max(off, Math.abs(won / N - f.chance));
        deathOff = Math.max(deathOff, Math.abs(died / N - f.death));
      }
    }
  }
  check(off < 0.075 && deathOff < 0.075, `the chances on the plan screen are the real ones: at most ${Math.round(100 * off)} points out on winning, ${Math.round(100 * deathOff)} on somebody dying`);
  check(inside / n >= 0.8, `and the number who go down is in the range given ${Math.round((100 * inside) / n)}% of the time`);
}

// ---- what is on the screen is what happened ---------------------------------------

/** Does this line of the log say that somebody died? */
const saysDead = (text) => /did not (get up|make it)|stayed down|could not reach|nobody left to carry/.test(text);
const named = (text) => ids.filter((id) => text.includes(fullName(s.citizens[id])));
{
  let bad = 0;
  let early = 0;
  let tooSoon = 0;
  let miscounted = 0;
  let n = 0;
  for (let i = 0; i < 160; i++) {
    const enemy = i % 2 ? force('scrappers', i, 230) : { ...force('warband', i, 230), count: 15 + (i % 9) };
    const plan = { ...defaultPlan(s, members), medkits: i % 3 };
    const res = resolve(s, ids, enemy, { battleId: `c${i}`, plan });
    const script = choreograph(s, res, { battleId: `c${i}`, memberIds: ids, enemy, plan });
    n++;
    const fell = script.beats.filter((b) => b.kind === 'down').map((b) => b.id).sort();
    if (JSON.stringify(fell) !== JSON.stringify([...res.fell].sort())) bad++;
    const gone = script.beats.filter((b) => b.kind === 'foe').length;
    if (res.outcome.win ? gone !== script.foes : gone >= script.foes) bad++;
    const downAt = new Map(script.beats.filter((b) => b.kind === 'down').map((b) => [b.id, b.t]));
    const backAt = new Map(script.beats.filter((b) => b.kind === 'saved').map((b) => [`u${b.id}`, b.t]));
    if (script.beats.some((b) => b.kind === 'shot' && b.t > (downAt.get(Number(b.from.slice(1))) ?? Infinity) && b.from[0] === 'u' && !backAt.has(b.from))) bad++;
    if (script.beats.at(-1).kind !== 'end' || script.length > BAL.battle.maxSeconds) bad++;
    if (script.beats.some((b, j) => j && b.t < script.beats[j - 1].t)) early++;
    // Nobody is said to be dead who is not down yet, or who lives.
    for (const b of script.beats) {
      if (b.kind !== 'line' || !saysDead(b.text)) continue;
      if (named(b.text).some((id) => !(downAt.get(id) <= b.t) || !res.casualties.includes(id))) tooSoon++;
    }
    const open = standing(script, 0, ids.length);
    const over = standing(script, script.length, ids.length);
    if (open.them !== enemy.count || over.them !== (res.outcome.win ? 0 : enemy.count - Math.round((gone / script.foes) * enemy.count))) miscounted++;
  }
  check(!bad && !early, `${n} fights drawn: the fallen are who went down and nobody shoots after falling`);
  check(!tooSoon, 'nobody is reported dead before they fall');
  check(!miscounted, 'the count of them is the real one, however few are drawn');
}

// ---- pulling out ---------------------------------------------------------------------
{
  let kept = 0;
  let meant = 0;
  let broken = 0;
  let slander = 0;
  for (let i = 0; i < 200; i++) {
    const enemy = force('rippers', i, 420);
    const plan = defaultPlan(s, members);
    const res = resolve(s, ids, enemy, { battleId: `w${i}`, plan });
    const script = choreograph(s, res, { battleId: `w${i}`, memberIds: ids, enemy, plan });
    const t = script.length * 0.45;
    const out = withdraw(s, res, script, t, `w${i}`);
    meant += res.fell.length;
    kept += out.fell.length;
    const fallen = script.beats.filter((b) => b.kind === 'down' && b.t <= t).map((b) => b.id);
    if (fallen.some((id) => !out.fell.includes(id))) broken++;
    if (out.casualties.some((id) => !res.casualties.includes(id))) broken++;
    if (out.injuries.length + out.casualties.length !== ids.length) broken++;
    if (out.outcome.win || out.loot) broken++;
    if (out.log.some((l) => saysDead(l) && named(l).some((id) => !out.casualties.includes(id)))) slander++;
  }
  check(!broken, 'a retreat loses the fight, brings nothing home and raises nobody from the dead');
  check(!slander, 'and its report calls nobody dead who got out');
  check(kept < meant * 0.75, `pulling out early saves people: ${kept} down instead of ${meant}`);
}

// ---- what stays with them ---------------------------------------------------------------
{
  let easy = 0;
  let marked = 0;
  let unsaid = 0;
  for (let i = 0; i < 400; i++) {
    const res = resolve(s, ids, force('rippers', i, i % 2 ? 60 : 300), { battleId: `p${i}` });
    const traits = res.injuries.filter((inj) => inj.trait);
    if (res.outcome.key === 'decisive') easy += traits.length;
    marked += traits.length;
    if (traits.some((inj) => !res.fell.includes(inj.id))) easy++;
    const logged = applyResolution(s, res).filter((a) => a.type === 'LOG').map((a) => a.entry.text);
    unsaid += traits.filter((inj) => !logged.some((l) => l.includes(fullName(s.citizens[inj.id])))).length;
  }
  check(marked > 0 && !easy, `an easy win marks nobody for life, and nor does a scratch (${marked} marked in hard fights)`);
  check(!unsaid, 'and everybody who is marked is named in the log');
}

// ---- who stands at the door -----------------------------------------------------------------
{
  const st = createNewGame({ seed: 7, scenario: 'sufficient', now: 1 });
  st.rivals.attack = { siloId: 5, day: 3, count: 6, band: 1, strength: 0.4, ready: true };
  const before = raid.defenders(st);
  const jailed = before.slice(0, 2);
  for (const id of jailed) st.citizens[id].status = 'imprisoned';
  const now = raid.defenders(st);
  check(before.length && now.length && !jailed.some((id) => now.includes(id)), 'nobody in the cells is sent to the door');

  st.world.pendingRaid = { siloId: 5, strength: 0.4, count: 6, day: st.clock.day - BAL.raid.graceDays };
  const bare = raid.forecast(st, st.world.pendingRaid).ratio;
  for (const [id, item, kind] of [['r1', 'pipe_gun', 'weapon'], ['r2', 'service_rifle', 'weapon'], ['r3', 'padded_vest', 'armor']]) {
    st.military.gear[id] = { id, item, kind, durability: 100, integrity: 100, assignedTo: null };
  }
  const fight = raid.raidFight(st);
  const lent = Object.values(fight.opts.loan).flatMap((l) => Object.values(l)).sort();
  const res = resolve(st, fight.memberIds, fight.enemy, { battleId: fight.battleId, ...fight.opts });
  check(JSON.stringify(lent) === '["r1","r2","r3"]' && raid.forecast(st, st.world.pendingRaid).ratio > bare * 1.1,
    'spare guns come off the rack for a fight at the door, and the forecast counts them');
  const worn = applyResolution(st, res, { context: 'raid' }).filter((a) => a.type === 'GEAR_WEAR').flatMap((a) => a.wear.map((w) => w.id));
  check(!Object.values(st.military.gear).some((g) => g.assignedTo) && worn.length + res.casualties.length > 0, 'they go back afterwards, a little worn');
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

// ---- the report says what is about to happen, and it happens once ---------------------------
{
  const play = async (seed, home, handler) => {
    const store = createStore(createNewGame({ seed, scenario: 'sufficient', now: 1 }));
    const g = new Game(store);
    const st = store.state;
    st.caps = { ...BAL.resources.baseCaps, scrap: 2000 };
    Object.assign(st.resources, { scrap: 900, parts: st.caps.parts - 2, food: 900, meds: 90, ammo: 600 });
    st.rivals.attack = { siloId: 5, day: 1, count: 8, band: 2, strength: 0.6, ready: home };
    if (!home) for (const r of Object.values(st.silo.rooms)) if (r.type === 'barracks') r.found = true;
    st.world.pendingRaid = { siloId: 5, strength: 0.6, count: 8, day: st.clock.day - BAL.raid.graceDays };
    const was = structuredClone(st);
    g.battleHandler = (b) => handler(b, st);
    await g.playBattles();
    return { st, was };
  };
  let wrong = 0;
  let lost = 0;
  let broke = 0;
  let full = 0;
  for (let seed = 1; seed <= 24; seed++) {
    // Every third one, nobody stands at the door at all.
    const home = seed % 3 !== 0;
    let did = null;
    const { st, was } = await play(seed, home, (b, state) => {
      const plan = home ? { ...defaultPlan(state, b.memberIds.map((id) => state.citizens[id])), medkits: 1 } : null;
      const res = home ? resolve(state, b.memberIds, b.enemy, { battleId: b.battleId, ...b.opts, plan }) : null;
      did = aftermath(state, b.after(res));
      return { res, plan };
    });
    const paid = home ? planCost({ medkits: 1 }).meds : 0;
    for (const k of BAL.raid.theftKeys) {
      const moved = (was.resources[k] || 0) - (st.resources[k] || 0) - (k === 'meds' ? paid : 0);
      if (Math.round(moved) !== (did.lost[k] || 0) + (did.wasted[k] || 0) - (did.gained[k] || 0)) wrong++;
    }
    const dead = was.citizenIds.filter((id) => !st.citizenIds.includes(id));
    if (JSON.stringify(dead.sort()) !== JSON.stringify([...did.dead].sort())) wrong++;
    for (const h of did.hurt) if (st.citizens[h.id].health !== h.health) wrong++;
    for (const d of did.damaged) if (st.silo.rooms[d.id].condition !== d.condition || d.condition < BAL.raid.damageFloor) wrong++;
    if (Object.keys(did.lost).length) lost++;
    broke += did.damaged.length;
    full += (did.wasted.parts || 0) > 0;
  }
  check(!wrong, 'every store, room, wound and death in a raid report is what then happens');
  check(full > 0, 'including what there was no room for');
  check(lost > 4 && broke > 4, `a lost raid costs stores and a room (${lost} robbed, ${broke} rooms broken in 24)`);

  // The app closed on the report: the same fight comes back decided.
  let first = null;
  let opened = 0;
  const { st } = await play(3, true, async (b, state) => {
    const plan = { ...defaultPlan(state, b.memberIds.map((id) => state.citizens[id])), tactic: 'rush' };
    first = resolve(state, b.memberIds, b.enemy, { battleId: b.battleId, ...b.opts, plan });
    b.decide(plan, first);
    const saved = createStore(structuredClone(state));
    const again = new Game(saved);
    again.battleHandler = (b2) => { opened++; return b2.decided; };
    const shown = again.nextBattle();
    await again.playBattles();
    check(shown.battleId === b.battleId && !saved.state.battle && !saved.state.world.pendingRaid, 'a stored result is settled, not fought again');
    check(saved.state.citizenIds.length === state.citizenIds.length - first.casualties.length, 'and it is the result that was stored');
    return null;
  });
  check(opened === 1 && st.battle === null && !st.world.pendingRaid, 'and nothing is left waiting afterwards');
}

console.log('');
if (failures.length) {
  for (const f of failures) console.error(`  FAIL  ${f}`);
  console.error(`\n  ${failures.length} failure(s)\n`);
  process.exit(1);
}
console.log('  PASS — battles\n');
