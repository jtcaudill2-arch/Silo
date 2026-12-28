/**
 * lives.mjs: the rules about people, one at a time. Best spots, children and
 * families, stars, the twelve everybody has heard of, lighting a room, what is
 * behind a door, and a clock that never stops for good.
 *
 *   node test/lives.mjs
 */
import { BAL, TIME } from '../src/config/balance.js';
import { getRoom, STORED } from '../src/data/rooms.js';
import { LEGENDS, getLegend, legendName } from '../src/data/legends.js';
import { SILOS } from '../src/data/silos.js';
import { levelPlan, asleepOn } from '../src/data/levels.js';
import { findOn } from '../src/data/finds.js';
import { RESEARCH } from '../src/data/research.js';
import { Rng } from '../src/core/rng.js';
import { Game } from '../src/core/game.js';
import { createStore } from '../src/core/store.js';
import { apply } from '../src/core/reducers.js';
import { reckon, placesIn, inUse, powerFor, moodOf, starsAt } from '../src/sim/reckon.js';
import { everybody, freePeople, canWork, isChild, makePerson } from '../src/sim/people.js';
import { bestSpots, undoSpots, spotsFor } from '../src/sim/spots.js';
import { light, open, place, unpin, refit, refitChoices, nextLevel, levelCost } from '../src/sim/build.js';
import { behind, behindWords } from '../src/sim/behind.js';
import * as lives from '../src/sim/lives.js';
import * as fights from '../src/sim/fights.js';
import { trade } from '../src/sim/rivals.js';
import { day as tripsHome } from '../src/sim/outside.js';
import { started } from '../src/sim/advice.js';
import { newSilo, playMorning, playDay } from './sensible.mjs';
import { checkState, listen, begin } from './rules.mjs';
import { ok, none, finish, isMain } from './harness.mjs';

const DAY = TIME.cyclesPerDay;
const touch = (s, patch = {}) => { Object.assign(s, patch); return apply(s, [{ type: 'FLAG', flags: {} }]); }; // it was changed by hand, so whatever was reckoned from it is out of date
const kind = (s, type) => Object.values(s.silo.rooms).filter((r) => r.type === type);
const levels = (s) => s.silo.floors.filter((f) => f.open).length;
/** The same silo again, to do something else with. */
function again(state) { const store = createStore(JSON.parse(JSON.stringify(state))); store.silent = true; return new Game(store); }
const fight = (g) => { while (g.state.fight) { const s = g.state, f = s.fight; g.choose({ ok: true, actions: fights.settle(s, f, fights.resolve(s, f, fights.bestTactic(f.enemy.id))).actions }); } };
const run = (g, parts) => { for (let i = 0; i < parts; i++) { g.runParts(1); fight(g); } return g; };

/** Silos of several ages, played by somebody ordinary. */
const AGES = [2, 5, 9, 14, 21, 33, 48];
function several(seeds) {
  const out = [];
  for (const seed of seeds) {
    const g = newSilo({ seed });
    for (let d = 1; d <= AGES.at(-1); d++) { g.learn(); playMorning(g); playDay(g); if (AGES.includes(d)) out.push({ seed, day: d + 1, state: JSON.parse(JSON.stringify(g.state)) }); }
  }
  return out;
}

// -------------------------------------------------------------- best spots ---

/** Ways a silo gets out of order. */
const MESS = {
  'as it was': () => {},
  shuffled(s, rng) {
    const who = rng.shuffle(everybody(s).filter((p) => canWork(p)));
    apply(s, who.map((p) => ({ type: 'UNPLACE', who: p.id })));
    for (const p of who) { const r = rng.pick(Object.values(s.silo.rooms).filter((x) => inUse(s, x) && getRoom(x.type).crew && x.staff.length < placesIn(x))); if (r) apply(s, [{ type: 'PLACE', who: p.id, room: r.id, pin: rng.chance(0.25) }]); }
  },
  'half in bed': (s, rng) => { for (const p of everybody(s)) if (p.room && !p.out && !p.home && rng.chance(0.35)) apply(s, [{ type: 'HURT', who: p.id }]); },
  'in the dark': (s, rng) => { for (const r of Object.values(s.silo.rooms)) if (r.lit && getRoom(r.type).crew && r.type !== 'barracks' && rng.chance(0.3)) apply(s, [...r.staff.map((who) => ({ type: 'UNPLACE', who })), { type: 'ROOM', id: r.id, patch: { lit: false } }]); },
};
const nets = (s) => { const r = reckon(s); return { food: r.food.net, water: r.water.net, power: r.spare }; };

function spots(all) {
  const short = [], twice = [], moved = [], guards = [], back = [], said = [], better = [];
  let n = 0, people = 0;
  for (const { seed, day, state } of all) for (const [mess, make] of Object.entries(MESS)) for (const raid of [false, true]) {
    const g = again(state), s = g.state, rng = new Rng(seed * 100 + day), at = `seed ${seed} day ${day} ${mess}${raid ? ', raiders coming' : ''}`;
    make(s, rng);
    touch(s, { raids: { ...s.raids, coming: raid ? { from: SILOS.find((x) => x.raids).id, day: s.clock.day + 1, enemy: 'garrison', count: 9, strength: 40 + day * 4 } : null } });
    g.settle();
    const had = nets(s), was = new Map(everybody(s).map((p) => [p.id, { room: p.room, pin: p.pin, stay: p.pin || !canWork(p) || (raid && s.silo.rooms[p.room]?.type === 'barracks') }]));
    const a = bestSpots(s), { after, worth } = spotsFor(s);
    if (!a.ok) continue;
    n++; people += a.moves.length;
    g.choose(a);
    const now = nets(s);
    for (const k of Object.keys(now)) if (now[k] < Math.min(0, had[k]) - 1e-9) short.push(`${at}: ${k} went from ${had[k]} to ${now[k]}`);
    for (const k of Object.keys(now)) if (Math.abs(now[k] - after[k]) > 1e-9) said.push(`${at}: ${k} was to be ${after[k]} and is ${now[k]}`);
    if (Math.min(...Object.values(had)) >= 0 && worth < 0) better.push(`${at}: worth ${worth}`);
    for (const p of everybody(s)) if (was.get(p.id).stay && p.room !== was.get(p.id).room) (was.get(p.id).pin ? moved : guards).push(`${at}: ${p.firstName} went from ${was.get(p.id).room} to ${p.room}`);
    if (spotsFor(s).moves.length) twice.push(`${at}: ${spotsFor(s).moves.length} more would move`);
    for (const t of checkState(s)) said.push(`${at}: ${t}`);
    g.choose(undoSpots(s, a.moves));
    for (const p of everybody(s)) if (p.room !== was.get(p.id).room || p.pin !== was.get(p.id).pin) back.push(`${at}: ${p.firstName} was in ${was.get(p.id).room} and is in ${p.room}`);
  }
  none(short, `Best spots never leaves food, water or power worse off, ${n} times and ${people} people moved`);
  none(said, 'and does just what the button said it would');
  none(better, 'and is worth pressing');
  none(twice, 'a second press moves nobody');
  none(moved, 'nobody the player placed is ever moved');
  none(guards, 'nor anybody hurt, outside or at home, nor a squad once raiders are on the way');
  none(back, 'Undo puts everybody back');

  // Placed by the player, and let go again.
  const g = again(all.find((x) => x.day > 20).state), s = g.state, wrong = [];
  const p = everybody(s).find((x) => canWork(x) && s.silo.rooms[x.room]?.type === 'hydroponics'), to = kind(s, 'recycling').find((r) => r.lit);
  g.choose(place(s, p.id, to.id));
  if (p.room !== to.id || !p.pin) wrong.push(`${p.firstName} did not go`);
  g.choose(bestSpots(s)); run(g, 8);
  if (!p.hurt && (p.room !== to.id || !p.pin)) wrong.push(`${p.firstName} did not stay`);
  apply(s, [{ type: 'HURT', who: p.id, days: 1 }]); s.stores.medicine = 50; run(g, 8);
  if (p.hurt || p.room !== to.id || !p.pin) wrong.push(`${p.firstName} did not go back to where the player had put them, after a day in bed`);
  g.choose(unpin(s, [p.id]));
  if (p.pin) wrong.push(`${p.firstName} was not let go`);
  none(wrong, 'somebody put in a place stays there, even after a day in bed, until they are let go');
}

/** What is said of the next newcomer, against when they come. */
function newcomers(all) {
  const bad = [];
  let came = 0;
  for (const { seed, day, state } of all) {
    const g = again(state), s = g.state; g.log = [];
    for (let i = 0; i < 14; i++) {
      const said = lives.nextVisit(s), at = g.log.length;
      if (!(said > 0)) bad.push(`seed ${seed} day ${day}: in ${said} parts`);
      g.runParts(1);
      const here = g.log.slice(at).some((n) => n.kind === 'visitor');
      if (here) came++;
      if (here && said !== 1) bad.push(`seed ${seed} day ${day}: somebody came ${said - 1} parts too soon`);
      if (said === 1 && !here && s.lessons.done.beds && !lives.nobodyComes(s) && !s.fight) bad.push(`seed ${seed} day ${day}: nobody came on day ${s.clock.day}`);
      fight(g);
    }
  }
  none(bad, `newcomers come when it is said they will, ${came} of them`);
}

/** Anybody with nothing to do finds something, while there is a place for them. */
function findingAPlace(all) {
  const bad = [];
  let came = 0, grew = 0;
  for (const { seed, day, state } of all) {
    const g = again(state); g.log = [];
    run(g, 12);
    const s = g.state, room = (p) => Object.values(s.silo.rooms).some((r) => inUse(s, r) && getRoom(r.type).crew && r.staff.length < placesIn(r) && !reckon(s).dark.has(r.id));
    for (const p of freePeople(s)) if (room(p)) bad.push(`seed ${seed} day ${day}: ${p.firstName} stands about`);
    for (const n of g.log.filter((x) => ['visitor', 'grown'].includes(x.kind))) {
      if (n.kind === 'visitor') came++; else grew++;
      if (!/They (went to the|have nothing to do yet)/.test(n.text)) bad.push(`seed ${seed}: ${n.text}`);
    }
  }
  none(bad, `new people (${came}) and children who have grown up (${grew}) find a place by themselves`);
}

// ------------------------------------------------------ children and families ---

/** Whose child is whose, by the actions as they went by: the bonds of the dead are gone. */
function watchFamilies(g) {
  const up = new Map(), births = new Map(), out = { related: [], grew: [], beds: [], kids: [], born: 0 };
  const parent = (child, who) => up.set(child, [...(up.get(child) || []), who]);
  for (const p of everybody(g.state)) for (const [id, k] of Object.entries(p.bonds)) if (k === 'parent') parent(p.id, Number(id));
  const above = (id, n = 2) => [id, ...(n ? (up.get(id) || []).flatMap((x) => above(x, n - 1)) : [])];
  listen(g, 'JOIN', (a, s) => { for (const p of a.people) { if (p.born) { births.set(p.id, s.clock.cycle); out.born++; } for (const [id, k] of Object.entries(p.bonds)) if (k === 'parent') parent(p.id, Number(id)); } });
  listen(g, 'BOND', (a, s) => {
    if (a.kind === 'child') parent(a.b, a.a);
    if (a.kind === 'partner' && above(a.a).some((x) => above(a.b).includes(x))) out.related.push(`day ${s.clock.day}: ${s.people[a.a].firstName} and ${s.people[a.b].firstName} are a couple and related`);
  });
  listen(g, 'FAMILY', (a, s) => {
    if (reckon(s).freeBeds < 1) out.beds.push(`day ${s.clock.day}: a family with ${reckon(s).freeBeds} free beds`);
    const theirs = [...up].filter(([id, ps]) => ps.includes(a.a) && ps.includes(a.b) && births.has(id) && s.people[id]);
    if (theirs.length > 1 || theirs.some(([id]) => isChild(s.people[id]))) out.kids.push(`day ${s.clock.day}: ${s.people[a.a].firstName} and ${s.people[a.b].firstName} have ${theirs.length}`);
  });
  listen(g, 'PERSON', (a, s) => { if (a.patch.grown && births.has(a.id)) out.grew.push({ parts: s.clock.cycle - births.get(a.id), own: s.flags.legend_own, day: s.clock.day }); });
  return out;
}

function families() {
  const all = { related: [], grew: [], beds: [], kids: [] };
  let born = 0;
  for (const seed of [1, 5, 13, 42, 77, 101]) {
    const g = newSilo({ seed }), w = watchFamilies(g);
    for (let d = 0; d < 70; d++) { g.learn(); playMorning(g); playDay(g); }
    for (const k of Object.keys(all)) all[k].push(...w[k].map((x) => (typeof x === 'string' ? `seed ${seed} ${x}` : x)));
    born += w.born;
  }
  const { grownIn, grownSooner } = BAL.people, slow = all.grew.filter((x) => !x.own), quick = all.grew.filter((x) => x.own && x.day - x.own > grownIn / DAY);
  none(slow.filter((x) => x.parts !== grownIn).map((x) => `${x.parts} parts`), `a child grows up in ${grownIn} parts of a day, ${slow.length} of them`);
  none(all.grew.filter((x) => x.parts < grownIn - grownSooner || x.parts > grownIn).map((x) => `${x.parts} parts`), `and never in less than ${grownIn - grownSooner}, ${quick.length} of them with the First of Ours here`);
  none(quick.filter((x) => x.parts !== grownIn - grownSooner).map((x) => `${x.parts} parts`), 'who makes it one day less');
  none(all.beds, `a family needs a free bed, ${born} born`);
  none(all.kids, 'two children at most, and one small one at a time');
  none(all.related, 'and nobody falls for a relative, as far as a cousin');

  // What one couple can and cannot do, and that they come back from it.
  const wrong = [], must = (is, what) => { if (!is) wrong.push(what); };
  const g = run(begin(newSilo({ seed: 5 })), 12), s = g.state, [a, b] = lives.readyCouples(s)[0], jobs = [a.room, b.room];
  must(lives.startFamily(s, a.id, b.id).ok, `they can: ${lives.startFamily(s, a.id, b.id).why}`);
  g.choose(lives.startFamily(s, a.id, b.id));
  must(a.home && b.home && a.room == null && s.families.length === 1, 'they are at home');
  const other = lives.readyCouples(s)[0];
  must(other && !lives.startFamily(s, other[0].id, other[1].id).ok, 'one couple at a time');
  const beds = reckon(s).freeBeds; run(g, BAL.people.homeFor);
  const baby = everybody(s).find((p) => p.born);
  must(baby && !a.home && !b.home && !s.families.length, 'they are up and about again');
  // Somebody no worse at it may have taken their place, if there were people with nothing to do.
  [a, b].forEach((p, i) => must(p.room === jobs[i] || !starsAt(p, s.silo.rooms[jobs[i]].type), `${p.firstName} was in ${jobs[i]}, is good at it, and is in ${p.room}`));
  must(baby?.age === 0 && baby.bonds[a.id] === 'parent' && a.bonds[baby.id] === 'child' && baby.lastName === a.lastName && reckon(s).freeBeds === beds, 'with a baby, in the bed that was kept for it');
  must(/small/.test(lives.startFamily(s, a.id, b.id).why), 'no second one while the first is small');
  run(g, BAL.people.grownIn);
  must(!isChild(baby) && baby.stars === lives.takesAfter(s, baby).stars && [a.talent, b.talent].includes(baby.talent), 'who grows up good at what a parent is good at');
  while (reckon(s).freeBeds > 0) apply(s, [{ type: 'JOIN', people: [makePerson(new Rng(s.nextPerson), s.nextPerson, { age: 30 })] }]);
  must(/bed/.test(lives.startFamily(s, a.id, b.id).why), 'no baby without a bed');
  none(wrong, 'a couple goes home for a day and comes back with a baby');

  // Whatever happens to them in between, nobody is left at home.
  const stuck = [];
  for (const what of ['hurt', 'one is gone', 'both are gone', 'their room is dark', 'their room is something else', 'a raid']) {
    const h = run(begin(newSilo({ seed: 8 })), 12), t = h.state, [x, y] = lives.readyCouples(t)[0], room = t.silo.rooms[x.room];
    h.choose(lives.startFamily(t, x.id, y.id));
    if (what === 'hurt') apply(t, [{ type: 'HURT', who: x.id, days: 2 }]);
    if (what !== 'hurt' && /gone/.test(what)) apply(t, [x, ...(what === 'both are gone' ? [y] : [])].map((p) => ({ type: 'LEAVE', who: p.id })));
    if (what === 'their room is dark' && room) apply(t, [...room.staff.map((who) => ({ type: 'UNPLACE', who })), { type: 'ROOM', id: room.id, patch: { lit: false } }]);
    if (what === 'their room is something else' && room) h.choose(refit(t, room.id, refitChoices(t, room)[0]));
    if (what === 'a raid') touch(t, { raids: { ...t.raids, coming: { from: SILOS.find((q) => q.raids).id, day: 1, enemy: 'garrison', count: 5, strength: 30 } } });
    run(h, 30);
    for (const p of everybody(t)) if (p.home || (canWork(p) && p.room == null && t.families.length)) stuck.push(`${what}: ${p.firstName} is at home until ${p.home}, and it is ${t.clock.cycle}`);
    if (t.families.length) stuck.push(`${what}: a family that never ends`);
    for (const text of checkState(t)) stuck.push(`${what}: ${text}`);
  }
  none(stuck, 'and nobody is ever stuck at home, whatever happens meanwhile');
}

// ---------------------------------------------------------------- the stars ---

function stars() {
  const wrong = [], must = (is, what) => { if (!is) wrong.push(what); };
  const g = begin(newSilo({ seed: 5 })), s = g.state;
  const farm = kind(s, 'hydroponics').find((r) => r.lit), yard = kind(s, 'recycling').find((r) => r.lit);
  const list = everybody(s).filter((p) => canWork(p)), good = list.find((p) => p.talent === 'growing'), bad = list.find((p) => p.talent === 'science');
  Object.assign(good, { stars: 1, learned: 0 }); Object.assign(bad, { stars: 1, learned: 0 });
  apply(s, [{ type: 'UNPLACE', who: good.id }, { type: 'UNPLACE', who: bad.id }]);
  g.choose(place(s, good.id, farm.id)); g.choose(place(s, bad.id, yard.id));
  let days = 0;
  for (const want of BAL.work.starDays) {
    s.stores.food = s.stores.water = 200; s.raids.coming = null; s.raids.next = 999;
    const had = good.stars;
    run(g, want * DAY - 1); must(good.stars === had, `${good.stars} stars a part of a day too soon`);
    run(g, 1); must(good.stars === had + 1, `${good.stars} stars after ${want} more days`);
    days += want;
  }
  run(g, 40); must(good.stars === 5 && good.learned === 0, `${good.stars} stars in the end`);
  must(bad.stars === 1 && bad.learned === 0, `${bad.stars} stars in somebody else's trade`);
  none(wrong, `stars come from working at your own trade, all five in ${days} days, and never a sixth`);
}

// -------------------------------------------- the twelve everybody has heard of ---

/** What each of them comes for, made true by hand: once with one too few, and then enough. */
const COMES = {
  tinker: (s, n) => { while (everybody(s).length > n) apply(s, [{ type: 'LEAVE', who: everybody(s).findLast((p) => !p.legend).id }]); while (everybody(s).length < n) apply(s, [{ type: 'JOIN', people: [makePerson(new Rng(s.nextPerson), s.nextPerson, { age: 30 })] }]); },
  voice: (s, n) => COMES.tinker(s, n),
  teacher: (s, n) => { s.stats.raised = n; }, wall: (s, n) => { s.raids.won = n; }, cook: (s, n) => { s.stats.happyDays = n; },
  locksmith: (s, n) => { deeper(s, n); }, stoker: (s, n) => { deeper(s, 36); const list = Object.values(s.silo.rooms).sort((a, b) => getRoom(a.type).crew - getRoom(b.type).crew || b.staff.length - a.staff.length); list.forEach((r, i) => { r.lit = i < n; if (!r.lit) for (const id of r.staff.splice(0)) s.people[id].room = null; }); apply(s, [{ type: 'ROOM', id: list[0].id, patch: {} }]); },
  mapmaker: (s, n) => { s.stats.trips = n; }, reader: (s, n) => { s.research.done = Object.keys(RESEARCH).slice(0, n); s.research.now = null; }, surgeon: (s, n) => { s.stats.healed = n; },
  envoy: (s, n) => { if (n) Object.assign(s.silos[SILOS[0].id], { stance: 'friend', liking: 80, met: true }); },
};
function deeper(s, to) { while (levels(s) < to) apply(s, [{ type: 'LEVEL', floor: nextLevel(s), plan: levelPlan(nextLevel(s), s.meta.seed), asleep: 0, lodgers: null }]); }
/** Enough of everything, and nothing else going on. */
function quiet(s) {
  s.raids.coming = null; s.raids.next = 9999; s.questions.last = 9999; s.trips = []; s.lessons.now = null;
  for (const p of everybody(s)) Object.assign(p, { out: null, hurt: 0 });
  for (const k of STORED) s.stores[k] = reckon(s).cap;
  return touch(s);
}

function theTwelve(state) {
  const come = [], alone = [], power = [];
  const must = (list, is, what) => { if (!is) list.push(what); };
  /** A silo where only this one is still to come, `short` of what they come for. */
  const waitingFor = (id, short, more = 20) => {
    const g = again(state), s = g.state;
    s.door = null; s.flags = Object.fromEntries(Object.entries(s.flags).filter(([k]) => !/^legend/.test(k)));
    for (const p of everybody(s)) if (p.legend) apply(s, [{ type: 'LEAVE', who: p.id }]);
    for (const l of LEGENDS) if (l.id !== id && !l.own) { s.flags[`legend_${l.id}`] = 1; apply(s, [{ type: 'JOIN', people: [{ ...lives.legendAs(s, l.id) }] }]); }
    COMES[id]?.(s, getLegend(id).want - short);
    for (const r of kind(s, 'residences')) r.lit = true;
    const want = everybody(s).length + more;
    if (id !== 'stoker') while (reckon(touch(s)).beds < want) { deeper(s, levels(s) + 1); if (id === 'locksmith') break; }
    quiet(s); g.settle();
    return g;
  };
  for (const l of LEGENDS.filter((x) => !x.own)) {
    const no = waitingFor(l.id, 1);
    run(no, 1); quiet(no.state); COMES[l.id]?.(no.state, l.want - 1); touch(no.state);
    must(come, !lives.legends({ ...no.state, rev: undefined, clock: { ...no.state.clock, shift: 1 } }), `${l.name} comes with ${l.have(no.state)} of ${l.want}`);
    const g = waitingFor(l.id, 0), s = g.state; g.log = [];
    for (let i = 0; i < 5 && !s.door; i++) { if (l.id === 'cook') s.stats.happyDays = l.want; g.runParts(1); fight(g); }
    must(come, s.door?.id === l.id, `${l.name} does not come: ${l.have(s)} of ${l.want}, ${reckon(s).freeBeds} free beds, door ${s.door?.id}`);
    if (!s.door) continue;
    must(come, g.log.some((n) => n.kind === 'legend' && n.text === `${legendName(l)}, is at your door.`), `nobody says ${l.name} is there`);
    must(come, !s.wait, `the clock waits for ${l.name}`);
    const beds = reckon(s).freeBeds, met = again(s);
    run(g, BAL.legends.waits - 1); must(come, s.door, `${l.name} came in too soon`);
    run(g, 1);
    const who = everybody(s).find((p) => p.legend === l.id);
    must(come, who && !s.door && who.stars === 5 && who.talent === l.talent && who.firstName === l.firstName && who.lastName === l.lastName && s.flags[`legend_${l.id}`], `${l.name} did not come in by themselves`);
    must(come, g.log.some((n) => n.kind === 'came' && n.text.includes(l.power)), `and nothing is said of what ${l.name} does`);
    const { who: them, ...in_ } = lives.letIn(met.state);
    must(come, them.firstName === l.firstName && met.choose(in_) && everybody(met.state).filter((p) => p.legend === l.id).length === 1 && reckon(met.state).freeBeds === beds && !met.state.door, `${l.name} cannot be let in`);
    for (const t of [...checkState(s), ...checkState(met.state)]) come.push(`${l.name}: ${t}`);
  }
  none(come, 'each of the eleven comes to the door when it is time, and comes in with five stars whether met or not');

  { // Not without a bed, not with raiders coming, and not straight after another.
    const g = waitingFor('surgeon', 0), s = g.state, look = (patch) => lives.legends({ ...s, rev: undefined, clock: { ...s.clock, shift: 1 }, ...patch });
    must(alone, look({}), 'they would come');
    must(alone, !look({ people: { ...s.people, ...Object.fromEntries(Array.from({ length: reckon(s).freeBeds }, (_, i) => [90000 + i, { ...everybody(s)[0], id: 90000 + i }])) } }), 'without a bed');
    must(alone, !look({ raids: { ...s.raids, coming: { day: s.clock.day + 1 } } }), 'with raiders on the way');
    must(alone, !look({ flags: { ...s.flags, legendAt: s.clock.day - BAL.legends.gap + 1 } }), `${BAL.legends.gap - 1} days after another`);
    must(alone, look({ flags: { ...s.flags, legendAt: s.clock.day - BAL.legends.gap } }), `they would come ${BAL.legends.gap} days after another`);
    // All of them ready at once, for as long as it takes.
    const h = again(s), t = h.state, came = [];
    for (const l of LEGENDS) if (!l.own) { delete t.flags[`legend_${l.id}`]; const p = everybody(t).find((x) => x.legend === l.id); if (p) apply(t, [{ type: 'LEAVE', who: p.id }]); }
    deeper(t, 60); for (const id of ['teacher', 'wall', 'mapmaker', 'reader', 'surgeon', 'envoy']) COMES[id](t, getLegend(id).want);
    for (const r of kind(t, 'residences')) r.lit = true;
    touch(t);
    listen(h, 'DOOR', (a, x) => { if (a.door) came.push(x.clock.day); });
    for (let i = 0; i < 60 * DAY; i++) { t.raids.next = 9999; h.runParts(1); fight(h); if (i % DAY === 0) for (const k of STORED) t.stores[k] = reckon(t).cap; }
    must(alone, came.length >= 8 && came.every((d, i) => !i || d - came[i - 1] >= BAL.legends.gap), `they came on days ${came}`);
    for (const x of checkState(t)) alone.push(x);
  }
  none(alone, `only with a free bed, never with raiders on the way, one at a time and ${BAL.legends.gap} days apart`);

  // They never die and never leave.
  const lost = [];
  for (let n = 0; n < 40; n++) {
    const s = again(state).state, l = LEGENDS[n % 11], who = lives.legendAs(s, l.id);
    apply(s, [{ type: 'JOIN', people: [who] }, { type: 'FLAG', flags: { [`legend_${l.id}`]: 1 } }]);
    const res = fights.resolve(s, { id: 500 + n, where: 'door', who: [who.id], enemy: { id: 'garrison', count: 40, strength: 900 } }, fights.bestTactic('garrison'));
    if (res.dead.length || res.won) lost.push(`${l.name} ${res.won ? 'won alone' : 'died'}`);
  }
  {
    const g = waitingFor('surgeon', 0, 5), s = g.state, few = LEGENDS.filter((l) => !l.own && l.id !== 'surgeon').length;
    for (const p of everybody(s)) if (!p.legend) apply(s, [{ type: 'LEAVE', who: p.id }]);
    for (let i = 0; i < 25 * DAY; i++) { s.stores.food = s.stores.water = 0; s.moods = [{ n: -50, text: 'A bad day', until: 9999 }]; touch(s); g.runParts(1); fight(g); if (s.meta.gameOver) break; }
    const left = everybody(s).filter((p) => p.legend && p.legend !== 'surgeon').length;
    if (moodOf(s).word !== 'Unhappy' || left < few) lost.push(`${left} of ${few} are left in an unhappy, hungry silo (${moodOf(s).word}): ${s.graves.map((x) => `${x.name}, ${x.cause}`).slice(0, 3).join('; ')}`);
  }
  none(lost, 'none of them ever dies, or leaves');

  // What each of them does, with and without.
  const both = (id, prepare = () => {}) => [false, true].map((on) => {
    const g = again(state), s = g.state;
    s.door = null; for (const l of LEGENDS) delete s.flags[`legend_${l.id}`];
    s.flags.legendAt = 9999; if (on) s.flags[`legend_${id}`] = 1;
    quiet(s); prepare(s); touch(s); return g;
  });
  const by = (id, n, of, prepare) => { const [a, b] = both(id, prepare).map(of); must(power, Math.abs(b - a - n) < 1e-6 && n > 0, `${getLegend(id).name}: ${a} without, ${b} with, and it should be ${n} more`); };
  const L = BAL.legends, worked = (s, type) => kind(s, type).filter((r) => inUse(s, r) && r.staff.length && !reckon(s).dark.has(r.id)).length;
  {
    const [a, b] = both('tinker').map((g) => g.state), n = worked(b, 'recycling');
    must(power, n > 1 && Math.abs(reckon(b).scrap.net - reckon(a).scrap.net - n * L.yard) < 1e-6, `the Tinker: ${reckon(a).scrap.net} to ${reckon(b).scrap.net} with ${n} Scrapyards`);
    const [c, d] = both('stoker', (s) => { for (const r of Object.values(s.silo.rooms)) if (getRoom(r.type).crew && r.lit && r.type !== 'generator_hall') r.lit = false; const gen = kind(s, 'generator_hall').find((r) => r.lit) || kind(s, 'generator_hall')[0]; gen.lit = true; for (const p of everybody(s)) if (!gen.staff.includes(p.id)) p.room = null; for (const r of Object.values(s.silo.rooms)) if (r !== gen) r.staff = []; apply(s, [{ type: 'ROOM', id: gen.id, patch: {} }, { type: 'FILL', id: gen.id }]); }).map((g) => g.state), m = worked(d, 'generator_hall');
    must(power, m > 0 && Math.abs(reckon(d).spare - reckon(c).spare - m * L.stoke) < 1e-6, `the Stoker: ${reckon(c).spare} to ${reckon(d).spare} with ${m} Generators`);
  }
  by('wall', L.door, (g) => fights.doorStrength(g.state).strength);
  by('cook', L.meals, (g) => reckon(g.state).meals);
  by('reader', L.study, (g) => reckon(g.state).study);
  by('locksmith', L.lock, (g) => { deeper(g.state, 20); return -levelCost(nextLevel(g.state), g.state); });
  by('locksmith', L.lock, (g) => { deeper(g.state, 20); g.state.stores.scrap = 5000; g.state.silo.digging = null; for (const id of Object.keys(RESEARCH)) if (/^dig/.test(id) && !g.state.research.done.includes(id)) g.state.research.done.push(id); for (const r of kind(g.state, 'storage_depot')) r.rank = 3; touch(g.state); return open(g.state).actions.find((x) => x.type === 'STORES')?.add.scrap; });
  by('envoy', L.swap, (g) => { const def = SILOS[0]; Object.assign(g.state.silos[def.id], { last: 0, taken: false, met: true }); g.state.stores[def.has] = 0; g.state.stores[def.wants] = 200; touch(g.state); g.choose(trade(g.state, def.id)); return g.state.stores[def.has]; });
  by('voice', 1, (g) => visitorStars(g.state));
  by('teacher', 1, (g) => { const [a, b] = lives.couples(g.state)[0] ? [lives.couples(g.state)[0].a, lives.couples(g.state)[0].b] : []; return lives.childOf(g.state, { ...a, stars: 3 }, { ...b, stars: 2 }).stars; });
  by('mapmaker', L.map, (g) => {
    const s = g.state; s.stores.scrap = 0;
    apply(s, [{ type: 'TRIP', trip: { id: s.nextTrip, squads: [], who: [], place: 'near', silo: null, take: false, left: 1, fightDay: 1, back: s.clock.day, fought: true, won: true, haul: { scrap: 30 }, pages: 0, joins: 0, strength: 1 } }]);
    const had = s.stores.scrap;
    apply(s, tripsHome(s).actions); return s.stores.scrap - had;
  });
  { // In bed for a day and not three.
    const days = both('surgeon').map((g) => { const s = g.state, p = everybody(s).find((x) => canWork(x) && !x.legend); apply(s, [{ type: 'HURT', who: p.id }]); let n = 0; while (p.hurt && n < 60) { run(g, 1); n++; } return n; });
    must(power, days[0] > 2 * DAY && days[1] <= DAY, `the Surgeon: up after ${days[0]} parts without, ${days[1]} with`);
    const [, g] = both('surgeon'), p = everybody(g.state).find((x) => canWork(x) && !x.legend); // hurt before she came, and with no medicine
    p.hurt = 3; for (const r of Object.values(g.state.silo.rooms)) r.staff = r.staff.filter((id) => id !== p.id);
    p.room = null; g.state.stores.medicine = 0; touch(g.state); run(g, DAY);
    must(power, !p.hurt, `the Surgeon: ${p.hurt} days more for somebody who was hurt before she came`);
  }
  { // The First of Ours is somebody who lives here already.
    const [a, b] = both('own').map((g) => lives.partsToGrow(g.state, { age: 0 }));
    must(power, a === BAL.people.grownIn && b === BAL.people.grownIn - BAL.people.grownSooner, `the First of Ours: ${a} parts to grow without, ${b} with`);
    const g = again(state), s = g.state; g.log = [];
    for (const p of everybody(s)) if (p.legend === 'own') p.legend = null;
    s.flags.legend_own = 0; s.flags.legendAt = 9999; s.door = null; s.raids.next = 9999; s.raids.coming = null;
    const two = everybody(s).filter((p) => p.room != null && canWork(p) && !p.legend && getRoom(s.silo.rooms[p.room].type).talent === p.talent).slice(0, 2);
    for (const p of two) Object.assign(p, { born: true, stars: 4, learned: BAL.work.starDays[3] - 0.25, legend: null });
    for (const p of everybody(s)) if (p.born && p.stars === 5) p.stars = 4;
    touch(s); run(g, 1);
    must(power, two.filter((p) => p.stars === 5).length === 2 && two.filter((p) => p.legend === 'own').length === 1 && s.flags.legend_own === s.clock.day, 'the First of Ours: the first of two who were born here, and only one');
    must(power, g.log.filter((n) => n.kind === 'legend' && /First of Ours/.test(n.text)).length === 1 && !s.door, 'and it is said once, with nobody at the door');
    for (const x of checkState(s)) power.push(x);
  }
  none(power, 'and what each of the twelve changes is what it says');
}
/** The same visitor at the same door, with one star of their own. */
function visitorStars(s) {
  s.moods = []; s.lessons.done.beds ??= 1;
  for (let day = s.clock.day; day < s.clock.day + 60; day++) {
    const p = lives.visitors({ ...s, rev: undefined, clock: { ...s.clock, day, cycle: day * DAY - 1, shift: DAY - 1 } })?.actions[0].people[0];
    if (p) return p.stars;
  }
  return NaN;
}
// ------------------------------------------------------ rooms and what is below ---

function lighting(all) {
  const bad = [];
  let lit = 0, no = {};
  for (const { seed, day, state } of all) {
    const at = `seed ${seed} day ${day}`, names = Object.values(state.silo.rooms).filter((r) => !r.lit && !r.wrecked && !state.silo.floors[r.floor - 1].lodgers);
    for (const r of names) {
      const g = again(state), s = g.state, a = light(s, r.id), had = nets(s), room = s.silo.rooms[r.id];
      if (a.cost !== 0 || a.actions.some((x) => x.type === 'STORES')) bad.push(`${at}: the ${r.type} costs ${a.cost}`);
      if (!a.ok) { no[a.needs] = (no[a.needs] || 0) + 1; if (!['power', 'people'].includes(a.needs) || !a.why) bad.push(`${at}: the ${r.type} cannot be lit: ${a.why}`); if (a.needs === 'power' && had.power >= powerFor(room)) bad.push(`${at}: there is power for the ${r.type}`); continue; }
      const scrap = s.stores.scrap;
      g.choose(a); lit++;
      if (!room.lit || !room.staff.length || s.stores.scrap !== scrap) bad.push(`${at}: the ${r.type} has ${room.staff.length} in it`);
      const now = nets(s);
      for (const k of Object.keys(now)) if (now[k] < Math.min(0, had[k]) - 1e-9) bad.push(`${at}: lighting the ${r.type} took ${k} from ${had[k]} to ${now[k]}`);
    }
  }
  none(bad, `lighting is free, needs power and somebody to go in, and leaves nothing short (${lit} lit; no: ${JSON.stringify(no)})`);
}

function doors() {
  const bad = [], poor = [], over = [];
  for (const seed of [1, 5, 8, 42]) {
    const s = newSilo({ seed }).state;
    for (let n = 4; n <= BAL.silo.totalFloors; n++) {
      const b = behind(s, n), plan = levelPlan(n, seed), find = findOn(n, seed);
      if (!(b.beds >= BAL.people.bedsPerBay) || !(b.jobs >= 2) || b.asleep > b.beds) poor.push(`seed ${seed} level ${n}: ${behindWords(s, n)}`);
      if (!b.asleep && !find) poor.push(`seed ${seed}: nothing is behind the door of level ${n}: ${behindWords(s, n)}`);
      if (plan.some((r) => r.lit !== !getRoom(r.type).crew)) bad.push(`seed ${seed} level ${n}: ${plan.map((r) => `${r.type} ${r.lit}`)}`);
      if (b.asleep !== asleepOn(n, seed)) bad.push(`level ${n} is said to have ${b.asleep} asleep`);
    }
  }
  none(poor, 'there is something behind every door: beds, jobs, and people asleep or a find');

  // Open one after another with full stores, and look at what came of it.
  for (const seed of [2, 5, 23]) {
    const g = begin(newSilo({ seed })), s = g.state;
    for (const id of Object.keys(RESEARCH)) apply(s, [{ type: 'FOUND_OUT', id }]);
    for (let n = 4; n <= 45; n++) {
      s.clock.day = Math.max(s.clock.day, 1); s.raids.next = 9999; s.raids.coming = null; s.stores.scrap = Math.max(s.stores.scrap, levelCost(n, s)); touch(s);
      const words = behind(s, n), a = open(s), scrap = s.stores.scrap;
      if (!a.ok && /hold/.test(a.why)) break;
      if (!g.choose(a)) { bad.push(`seed ${seed} level ${n}: ${a.why}`); break; }
      if (s.stores.scrap !== scrap - a.cost) bad.push(`level ${n} cost ${scrap - s.stores.scrap}, not ${a.cost}`);
      let had = null; const say = []; g.log = say;
      while (s.silo.digging) { for (const k of STORED) s.stores[k] = reckon(s).cap; touch(s); had = { ...s.stores, cap: reckon(s).cap }; g.runParts(1); fight(g); }
      const floor = s.silo.floors[n - 1], beds = [...new Set(floor.slots)].map((id) => s.silo.rooms[id]).filter((r) => !getRoom(r.type).crew);
      if (floor.asleep !== words.asleep) bad.push(`level ${n}: ${floor.asleep} asleep and not ${words.asleep}`);
      if (!floor.lodgers && beds.some((r) => !r.lit)) bad.push(`level ${n}: ${beds.map((r) => `${r.type} ${r.lit}`)}`);
      if (floor.lodgers) { apply(s, [{ type: 'FLOOR', floor: n, patch: { lodgers: null } }]); if (beds.some((r) => !r.lit)) bad.push(`level ${n}: still dark after they have gone`); }
      // All of the find is kept, however full the stores are, and nothing else ever goes over the top.
      for (const k of STORED) { const got = s.stores[k] - had[k], find = words.find?.[k] || 0; if (Math.abs(got - find) > 1e-6 && !(got < find && s.stores[k] <= had.cap)) over.push(`level ${n}: ${find} ${k} was found, and ${had[k]} became ${s.stores[k]}`); }
      const kept = { ...s.stores }; g.runParts(1); fight(g);
      for (const k of STORED) if (s.stores[k] > Math.max(kept[k], reckon(s).cap) + 1e-6) over.push(`level ${n}: ${k} grew on top of full stores, ${kept[k]} to ${s.stores[k]}`);
      for (const t of checkState(s)) bad.push(`seed ${seed} level ${n}: ${t}`);
    }
  }
  none(bad, 'what is behind a door is what the button said, and its beds and stores are lit');
  none(over, 'a find is never lost to full stores, and nothing else goes over the top');
}

// ---------------------------------------------------------------- the clock ---

/** The real clock, held or not as it would be on the screen, for so many minutes. True if it never stood still. */
function minutes(g, n) {
  g.holdIfWaiting();
  let still = 0;
  for (let i = 0; i < n * TIME.ticksPerCycle; i++) { const t = g.loop.tick; if (!g.loop.held) g.loop.advance(BAL.time.TICK_MS); g.frame(0); if (g.loop.tick === t) still++; if (g.state.fight) { fight(g); g.holdIfWaiting(); } }
  return still <= n; // a tick or two is lost when a fight stops the clock
}

function clock(all) {
  const bad = [], must = (is, what) => { if (!is) bad.push(what); };
  // A new silo, whatever is done first.
  const farm = (g) => { const d = kind(g.state, 'hydroponics').find((r) => !r.lit); return d && light(g.state, d.id); };
  const FIRST = {
    'as the card says': [farm, (g) => bestSpots(g.state)], 'the spots first': [(g) => bestSpots(g.state), farm], 'the door first': [(g) => open(g.state), farm], 'the door and no spots': [farm, (g) => open(g.state)],
    'the Farm made into something else': [(g) => refit(g.state, kind(g.state, 'hydroponics').find((r) => !r.lit).id, 'recycling'), (g) => bestSpots(g.state)],
    'another room made into a Farm': [(g) => refit(g.state, kind(g.state, 'storage_depot')[0].id, 'hydroponics'), (g) => bestSpots(g.state)],
    'everybody kept where they are': [(g) => { for (const p of everybody(g.state)) if (p.room) p.pin = true; return touch(g.state) && farm(g); }, (g) => bestSpots(g.state), (g) => { g.choose(open(g.state)); return null; }],
    'by hand': [(g) => { const p = freePeople(g.state)[0]; return place(g.state, p.id, kind(g.state, 'recycling')[0].id); }, farm, (g) => bestSpots(g.state)],
  };
  for (const seed of [1, 5, 23]) for (const [name, steps] of Object.entries(FIRST)) {
    const g = newSilo({ seed }), s = g.state;
    g.learn(); g.holdIfWaiting();
    must(s.wait === 'start' && !minutes(g, 2) && s.clock.cycle === 0, `${name}: a new silo waits`);
    for (const step of steps) { must(s.wait === 'start' || started(s), `${name}: started too soon`); const a = step(g); if (a) g.choose(a); }
    must(!s.wait && !g.loop.held, `seed ${seed}, ${name}: the clock never starts. ${JSON.stringify(s.lessons.done)}`);
    must(minutes(g, 6) && s.clock.day === 2, `seed ${seed}, ${name}: it is day ${s.clock.day} after 6 minutes`);
  }
  // Every way it can be stopped, and none of the rest.
  for (const { seed, day, state } of all.filter((x) => x.day > 5)) {
    const raid = { from: SILOS.find((x) => x.raids).id, day: state.clock.day, enemy: 'garrison', count: 9, strength: 60 };
    const WAYS = {
      'as it was': () => {}, 'raiders coming': (s) => { s.raids.coming = raid; }, 'a legend at the door': (s) => { s.door ||= LEGENDS.filter((l) => !l.own && !s.flags[`legend_${l.id}`]).map((l) => ({ id: l.id, since: s.clock.cycle, until: s.clock.cycle + 4 }))[0] || null; },
      'both at once': (s) => { WAYS['raiders coming'](s); WAYS['a legend at the door'](s); }, 'nobody free or fit': (s) => { for (const p of everybody(s)) if (!p.out && !p.home) apply(s, [{ type: 'HURT', who: p.id, days: 3 }]); },
      'a question open': (s) => { s.questions.open = { id: 'cake', day: s.clock.day, a: everybody(s)[0].id }; }, 'a word from an older version': (s) => { s.wait = 'morning'; }, 'a fight that is over': (s) => { s.wait = 'fight'; s.fight = null; }, 'waiting to start, on a later day': (s) => { s.wait = 'start'; },
      'a fight nobody waits for': (s) => { s.fight = { id: s.nextFight++, tactic: null, where: 'door', place: 'airlock', who: [], enemy: { id: 'garrison', count: 9, strength: 60 }, from: raid.from }; s.raids.coming = raid; s.wait = null; },
      'people being woken': (s) => { s.wakeUp = { floor: 4, count: 1 }; },
    };
    for (const [name, make] of Object.entries(WAYS)) {
      const text = JSON.parse(JSON.stringify(state)); make(text);
      const g = again(text), s = g.state, from = s.clock.cycle, at = `seed ${seed} day ${day}, ${name}`;
      must([null, 'fight'].includes(s.wait) && (s.wait === 'fight') === !!s.fight, `${at}: waits for ${s.wait}`);
      if (s.fight) { g.holdIfWaiting(); must(g.loop.held, `${at}: the clock runs through a fight`); fight(g); }
      must(minutes(g, 9), `${at}: the clock stood still`);
      must(s.clock.cycle >= from + 8 && s.clock.day >= Math.floor((from + 8) / DAY) + 1, `${at}: from ${from} to ${s.clock.cycle}`);
      for (const t of checkState(s)) bad.push(`${at}: ${t}`);
    }
  }
  none(bad, 'the clock only ever waits for the start and for a fight, and one day runs on into the next');

  // Shut the game at any moment and open it again.
  const lost = [];
  let saves = 0;
  for (const seed of [3, 42]) {
    // It is saved the moment a fight begins or is over, in the middle of whatever else is going on, and otherwise between two things.
    const g = newSilo({ seed }), { store, choose, part } = g, dispatch = store.dispatch.bind(store), kept = [], keep = (type) => kept.push({ type, text: JSON.stringify(store.state) });
    store.dispatch = (a) => { dispatch(a); if (a?.type === 'FIGHT') keep(a.fight ? 'a fight begins' : 'a fight is over'); };
    g.choose = (a) => { const did = choose.call(g, a); if (did && kept.length % 3) keep(a.actions[0]?.type); else kept.push({ type: '', text: '' }); return did; };
    g.part = (n) => { part.call(g, n); if (n % 3 === 0) keep('a part of the day'); };
    for (let d = 0; d < 40; d++) { g.learn(); playMorning(g); playDay(g); }
    for (const { type, text } of kept.filter((k) => k.text)) {
      const h = again(JSON.parse(text)), s = h.state, from = s.clock.cycle; saves++;
      if (s.meta.gameOver) continue;
      if (s.wait === 'start') begin(h);
      fight(h);
      if (!minutes(h, 5) || s.clock.cycle < from + 4) lost.push(`seed ${seed}, saved after ${type} on day ${s.clock.day}: ${from} to ${s.clock.cycle}, waits for ${s.wait}`);
      for (const t of checkState(s)) lost.push(`seed ${seed}, saved after ${type} on day ${s.clock.day}: ${t}`);
    }
  }
  none(lost, `and goes on from wherever it was saved, tried at ${saves} moments`);
}

if (isMain(import.meta.url)) {
  const all = several([1, 5, 13, 42]);
  spots(all);
  findingAPlace(all);
  newcomers(all);
  families();
  stars();
  theTwelve(all.find((x) => x.seed === 5 && x.day === 22).state);
  lighting(all);
  doors();
  clock(all.filter((x) => x.seed !== 13));
  finish();
}
