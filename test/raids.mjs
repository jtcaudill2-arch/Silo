/**
 * raids.mjs: raiders and the Gate. When they come and who they are, whether the
 * bar tells the truth, what they do when they get in and what they never do,
 * what a door and the things beside it are good for, what squads carry, the fight
 * as something to watch, what the report says about it and what the game says would
 * help. And thousands of odd silos through a whole raid, each in one of the ways
 * there are to go through one.
 *
 *   node test/raids.mjs            all of it
 *   node test/raids.mjs 5000       with so many odd silos
 */
import { BAL, TIME } from '../src/config/balance.js';
import { getRoom } from '../src/data/rooms.js';
import { PUSHES, PUSH, ENEMIES, KINDS, kindOf, lineOf } from '../src/data/enemies.js';
import { DOORS, SPOTS, GEAR } from '../src/data/treasures.js';
import { SILOS, getSilo } from '../src/data/silos.js';
import { getLegend } from '../src/data/legends.js';
import { apply } from '../src/core/reducers.js';
import { Rng } from '../src/core/rng.js';
import { roomOn, inUse, placesIn, emptyFloors } from '../src/sim/reckon.js';
import { everybody, canWork } from '../src/sim/people.js';
import { needs, underWay, readyWhen } from '../src/sim/needs.js';
import { build, raise, priceOf, floorCost, nextFloor, isOpenTo } from '../src/sim/build.js';
import * as fights from '../src/sim/fights.js';
import * as raids from '../src/sim/raids.js';
import * as gate from '../src/sim/gate.js';
import * as gear from '../src/sim/gear.js';
import { steps } from '../src/sim/helps.js';
import { send } from '../src/sim/outside.js';
import { allOf, whatHelpsThere } from '../src/sim/helpsThere.js';
import { whyLost } from '../src/sim/whys.js';
import { livesIn } from '../src/sim/guests.js';
import { tideAt } from '../src/sim/film.js';
import { newSilo, begin, again, ages, play, look, fight } from './sensible.mjs';
import { checkState, badWords, touch } from './rules.mjs';
import { ok, none, finish, isMain } from './harness.mjs';

const DAY = TIME.cyclesPerDay, R = BAL.raids, G = BAL.gate;
const rooms = (s, type = null) => Object.values(s.silo.rooms).filter((r) => !type || r.type === type);
const count = (s) => Object.keys(s.people).length;
const list = () => { const wrong = []; return { wrong, must: (is, what) => { if (!is) wrong.push(what); return is; } }; };
const run = (g, parts, each = null) => { for (let i = 0; i < parts; i++) { g.runParts(1); fight(g); each?.(g.state); } return g; };
/** Everybody is at home, nobody is at the Gate, and no raiders are due. */
const calm = (s) => { apply(s, [{ type: 'GROUP', group: null }]); for (const p of everybody(s)) p.out = null; s.trips = []; s.raids.coming = null; s.raids.next = 1e6; s.door = null; s.questions.open = null; s.flags.groupAt = s.clock.day; return touch(s); };
function put(s, n, type, more = {}) { apply(s, [{ type: 'BUILD', floor: n, to: type, until: 0 }, { type: 'ROOM', id: String(n), patch: { busyUntil: 0, was: null, fresh: false, paid: 0, ...more } }]); return roomOn(s, n); }
/** Light for whatever else is put there. */
function lit(s, n) { s.silo.floors[n - 1].open = true; put(s, n, 'generator_hall', { rank: 3 }); for (const p of everybody(s).filter((q) => canWork(q) && !q.pin && !q.out && s.silo.rooms[q.room]?.type !== 'barracks').slice(0, placesIn(roomOn(s, n)))) apply(s, [{ type: 'PLACE', who: p.id, room: String(n), pin: true }]); return touch(s); }
/** A fight at the Gate, with everybody who would be there. */
const atGate = (s, enemy, strength, more = {}) => ({ id: 100, where: 'door', place: 'airlock', who: fights.doorStrength(s, kindOf(enemy)).who, from: null, push: null, enemy: { id: enemy, count: fights.headcount(enemy, strength), strength }, ...more });

// ------------------------------------------------------------ when they come ---

function whenTheyCome(olds) {
  const { wrong, must } = list(), { state } = olds.at(-1);
  for (const watch of [false, true]) {
    const g = again(state), s = calm(g.state);
    s.gate.spots = [watch ? { what: 'watch', ready: 1, broken: false } : null, null, null];
    s.raids.next = s.clock.day + 3; s.raids.count = Math.max(1, s.raids.count); touch(s);
    const due = s.raids.next, about = raids.usual(s); let seen = null, when = null;
    for (let i = 0; i < 5 * DAY && !when; i++) { g.runParts(1); if (s.raids.coming && !seen) seen = { strength: s.raids.coming.strength, at: s.raids.coming.day, day: s.clock.day, shift: s.clock.shift }; if (s.fight) when = [s.clock.day, s.clock.shift]; else if (!s.raids.coming) calm(s).raids.next = due; }
    must(seen?.day === due - (watch ? G.notice : 0) && seen.shift === 0 && seen.at === due, `${watch ? 'with' : 'without'} a Watch post they were seen on day ${seen?.day}, for day ${seen?.at}, and were due on day ${due}`);
    must(Math.abs(seen.strength / about - 1) < R.spread + 0.1, `${seen.strength} strong, and it was to be about ${Math.round(about)}`);
    must(when?.join() === `${due},2` && s.wait === 'fight' && !s.fight.quiet, `they came on ${when}, and the clock waits for ${s.wait}`);
    must(s.diary.flatMap((d) => d.news).some((n) => /will be at the Gate (this|tomorrow) evening\. (Many weak ones|Strong ones, in armor|Big and strong)\./.test(n.text)), 'nobody said so');
    must(count(s) && s.fight.who.length <= BAL.fight.most, `${s.fight.who.length} of ours are there`);
    // It is the same fight after a save.
    const h = again(s); must(h.state.wait === 'fight' && JSON.stringify(h.state.fight) === JSON.stringify(s.fight), 'the fight was lost in a save');
    fight(h); must(!h.state.wait && !h.state.fight && h.state.raids.count === s.raids.count + 1 && h.state.raids.next > s.clock.day, 'and could not be fought');
  }
  { // The first come to everybody, a day ahead, and take little. With too few people for a Barracks there is one on offer from then on, and nobody else comes as long as there is none.
    const g = begin(newSilo({ seed: 12 })), s = g.state, at = getRoom('barracks').at, few = (x) => { for (const p of everybody(x).slice(at - 2)) apply(x, [{ type: 'LEAVE', who: p.id }]); x.stats.most = Math.min(x.stats.most, at - 1); }; let seen = null; must(!isOpenTo(s, 'barracks'), 'a Barracks on the first day');
    run(g, 30 * DAY, (x) => { few(x); if (x.raids.coming && !seen) seen = { day: x.clock.day, raid: x.raids.coming, open: isOpenTo(x, 'barracks') }; });
    must(seen?.day === R.firstWarning[1] && seen.raid.day === seen.day + 1 && seen.raid.from === 17 && seen.open, `the first were seen on day ${seen?.day}, for day ${seen?.raid.day}, from ${seen?.raid.from}, and a Barracks is ${seen?.open ? '' : 'not '}on offer`);
    must(s.raids.count === 1 && !s.raids.coming && !rooms(s).some((x) => x.wrecked) && !s.graves.some((x) => /raiders/.test(x.cause)), `${s.raids.count} raids on ${count(s)} people without a Barracks`);
    s.stats.most = at; run(g, 2 * DAY); must(s.raids.coming || s.raids.count > 1, 'and none once there are enough for one');
    // With enough people before that day it is so many days after it was on offer.
    const h = begin(newSilo({ seed: 12 })), t = h.state; t.stats.most = at; let from = 0, when = 0; for (let i = 0; i < 14 * DAY && !when; i++) { h.runParts(1); from ||= t.met.barracks || 0; if (t.raids.coming) when = t.clock.day; } must(from && when === Math.max(R.firstWarning[0], from + R.notice), `a Barracks on offer on day ${from}, and raiders on day ${when}`);
  }
  { // Whether any may come within so many days: with the day they are due, and not for too few people without a Barracks.
    const s = calm(again(state).state), may = () => [1, 2, 3, 4].map((n) => +raids.mayCome(touch(s), n)).join(''); s.raids.count = Math.max(1, s.raids.count); s.raids.next = s.clock.day + 3;
    must(may() === '0011', `due in three days, they may come within 1 to 4 days: ${may()}`); s.raids.coming = { day: s.clock.day + 1, enemy: 'rats', strength: 1, from: null }; must(may() === '1111', `on their way: ${may()}`); s.raids.coming = null;
    for (const x of rooms(s, 'barracks')) delete s.silo.rooms[x.id]; s.stats.most = getRoom('barracks').at - 1; must(may() === '0000', `too few people for a Barracks: ${may()}`);
  }
  // They are as strong as the Gate they come to, and as what the silo has taken on: never as the number of people in it.
  const s = calm(again(state).state), as = (to) => { to(s); return raids.usual(touch(s)); }; for (const x of Object.values(s.silos)) Object.assign(x, { robbed: 0, wins: 0, taken: false });
  Object.assign(s.raids, { count: 3, won: 3, row: 3 });
  const was = as(() => {}), beaten = Array.from({ length: 60 }, (_, i) => as(() => { s.raids.won = s.raids.count = i + 1; s.raids.row = i + 1; }));
  must(beaten.every((x, i) => !i || x >= beaten[i - 1]) && beaten[1] > beaten[0] && beaten[59] === beaten[58], `after each raid beaten they are ${beaten.map(Math.round)}`);
  as(() => { s.raids.won = s.raids.count = s.raids.row = 3; });
  const easy = as(() => { s.silos[17].wins = 1; }), hard = as(() => { s.silos[5] = { ...s.silos[17], wins: 1 }; }); must(was < easy && easy < hard, `${was}, with Hollis beaten ${easy}, and with the Anvil ${hard}`);
  const lost = as(() => { s.raids.count = 4; s.raids.row = 0; }); must(Math.abs(lost / hard - R.eased) < 0.01, `after they got in the next ones are ${lost}, and would have been ${hard}`);
  const idle = as(() => { s.raids.count = 3; s.raids.row = 3; for (const p of everybody(s).filter((x) => s.silo.rooms[x.room ?? x.last]?.type !== 'barracks').slice(0, 15)) apply(s, [{ type: 'LEAVE', who: p.id }]); }); must(Math.abs(idle / hard - 1) < 0.01, `with 15 fewer people who do not fight they are ${idle}, and were ${hard}`);
  const away = as(() => { for (const p of everybody(s).filter((x) => s.silo.rooms[x.room]?.type === 'barracks').slice(0, 2)) { p.hurt = 3; p.last = p.room; s.silo.rooms[p.room].staff = s.silo.rooms[p.room].staff.filter((id) => id !== p.id); p.room = null; } }); must(Math.abs(away / idle - 1) < 0.02, `with two fighters in bed they are ${away}, and were ${idle}`);
  const door = (d) => { const them = as(() => { roomOn(s, 1).rank = d; }); return [them, fights.doorStrength(s).strength / them]; }, old = door(1), heavy = door(3); must(heavy[0] > old[0] && heavy[1] > old[1] * 1.1, `a Heavy door is worth too little: ${old}, then ${heavy}`); // they grow with it, but by less
  // Nothing that is done for a night brings weaker raiders, and whatever stands by the next raid counts from the moment it is ordered.
  const all = calm(again(state).state), squad = fights.squads(all)[0]; all.sets = { ...all.sets, rifles: 1, armor: 1 }; for (const q of Object.values(all.squads)) q.gun = q.wear = null; Object.assign(all.squads[squad.id] ||= { name: 'Bells', wins: 0 }, { gun: 'rifles', wear: 'armor' });
  const carried = raids.usual(touch(all)); all.squads[squad.id].gun = all.squads[squad.id].wear = null; must(Math.abs(raids.usual(touch(all)) / carried - 1) < 0.02, `with the weapons put away they are ${raids.usual(all)}, and were ${carried}`);
  all.gate.spots = [null, null, null]; const bare = raids.usual(touch(all)); apply(all, gate.put(all, 0, 'bags').actions); const ordered = raids.usual(touch(all)); all.clock.day++; must(ordered > bare && Math.abs(raids.usual(touch(all)) / ordered - 1) < 0.01, `Sandbags: ${bare}, ordered ${ordered}, and there ${raids.usual(all)}`);
  // A win that brings stronger ones is said to, before and after, and an easy or a second one is not.
  for (const x of Object.values(all.silos)) Object.assign(x, { wins: 0, taken: false }); const more = (id) => raids.bringsMore(touch(all), id), anvil = raids.usual(all); must(more(5) && more(6) && SILOS.some((x) => more(x.id)), 'a hard silo brings nobody');
  const f = { ...atGate(all, 'warband', 1), where: 'silo', from: 5, trip: 1, who: fights.squads(all)[0].who }, told = () => fights.settle(all, f, { ...fights.resolve(all, f, PUSH), won: true, how: 'won', hurt: [], dead: [] }).lines.filter((l) => /stronger raiders/.test(l.text)).length; all.silos[5] ||= { ...all.silos[17] }; all.silos[5].wins = 0; must(told() === 1, 'a win at the Anvil says nothing of it');
  all.silos[5].wins = 1; must(raids.usual(touch(all)) > anvil * 1.2 && !more(6) && !more(5) && !told(), `with the Anvil beaten: ${anvil}, then ${raids.usual(all)}`);
  must(SILOS.filter((x) => x.raids).every((x) => ENEMIES[x.sends].kind === x.kind), 'a silo sends somebody who is not of its kind');
  none(wrong, 'raiders are heard of in the morning and come in the evening, a day ahead with a Watch post, the first to everybody and the next only where there can be a Barracks, and as strong as is said');
}

// ------------------------------------------------------------- when they get in ---

const NEVER = ['airlock', 'residences', 'barracks'], VITAL = ['generator_hall', 'hydroponics', 'water_reclaimer', 'recycling'];

function whenTheyGetIn(olds) {
  const { wrong, must } = list(); let wrecked = 0, dead = 0, broke = 0;
  for (const { state, day, seed } of olds) for (const [theirs, there] of [[1.05, true], [3, true], [3, false]]) for (let i = 0; i < 12; i++) {
    const s = calm(again(state).state), name = `seed ${seed} day ${day}, ${there ? theirs : 'nobody there'}, ${i}`; s.stores.scrap = 5000; s.raids.count = Math.max(3, s.raids.count);
    s.gate.spots = [{ what: 'turret', ready: 1, broken: false }, null, null]; touch(s);
    const us = fights.doorStrength(s, 'many').strength, f = atGate(s, 'scrappers', Math.max(1, Math.round(us * theirs)), { id: 100 + i, from: 17, ...(there ? {} : { who: [] }) });
    s.fight = f; s.wait = 'fight'; touch(s);
    const res = fights.resolve(s, f, PUSH); if (res.won) continue;
    const had = structuredClone(s), out = fights.settle(s, f, res); apply(s, out.actions); touch(s);
    const broken = rooms(s).filter((x) => x.wrecked), bad = there && res.how === 'little' ? R.floors.little : R.floors.badly, died = s.graves.length - had.graves.length, took = 5000 - s.stores.scrap;
    wrecked += broken.length; dead += died;
    must(broken.length <= bad && !broken.some((x) => NEVER.includes(x.type)), `${name}: they wrecked ${broken.map((x) => x.type)}`);
    must(out.floors.join() === broken.map((x) => x.floor).join() && out.scrap === took, `${name}: the report says floors ${out.floors} and ${out.scrap} scrap`);
    for (const t of VITAL) must(!rooms(had, t).some((x) => inUse(had, x)) || rooms(s, t).some((x) => inUse(s, x)), `${name}: the last ${t} is wrecked`);
    must(took > 0 && took <= 5000 * R.takeMost + 1 && s.silos[17].holds - had.silos[17].holds === took, `${name}: they took ${took}, and Hollis has ${s.silos[17].holds - had.silos[17].holds} more`);
    must(there ? died >= BAL.fight.dead[res.how][0] && died <= BAL.fight.dead[res.how][1] : died >= 1 && died <= BAL.fight.dead.badly[1], `${name}: lost ${there ? res.how : 'with nobody there'}, and ${died} died`);
    must(s.graves.slice(-died || s.graves.length).every((x) => x.name.includes(' ') && /raiders from Hollis/.test(x.cause)), `${name}: ${s.graves.at(-1)?.cause}`);
    must(out.reason && out.lines.every((l) => l.text && !badWords(l.text).length), `${name}: ${out.lines.map((l) => l.text).join(' ')}`);
    if (s.gate.spots[0].broken) { broke++; must(!gate.standing(s, 'turret'), `${name}: a broken Turret still counts`); }
    // Whoever worked there goes back when it is mended, all of it at once.
    const was = new Map(broken.flatMap((x) => had.silo.rooms[x.id].staff).filter((id) => s.people[id] && !s.people[id].hurt).map((id) => [id, had.people[id].room]));
    for (const [id, at] of was) must(s.people[id].last === at && !s.people[id].room, `${name}: ${s.people[id].firstName} has forgotten where they worked`);
    const m = gate.mendAll(s); must(m.ok && m.cost > 0 && m.floors.length === broken.length && m.spots.length === (s.gate.spots[0].broken ? 1 : 0), `${name}: it cannot be put right: ${m.why}`);
    apply(s, m.actions); touch(s); must(!rooms(s).some((x) => x.wrecked) && !s.gate.spots[0].broken, `${name}: mended, and it is not`);
    for (const [id, at] of was) must(s.people[id].room === at, `${name}: ${s.people[id].firstName} did not go back`);
    for (const t of checkState(s).filter((x) => !/nothing to do, and jobs open/.test(x))) must(false, `${name}: ${t}`);
  }
  ok(wrecked > 20 && dead > 10 && broke > 5, 'there are lost raids to look at', `${wrecked} floors, ${dead} dead, ${broke} broken`);
  none(wrong, 'raiders who get in take scrap and wreck two floors at most, never the Gate, Homes, a Barracks or the last of what people need; three die at most; and all of it can be mended');

  // The first ones of all wreck nothing and kill nobody. On Calm nobody dies at all. And nobody gets past a Sheriff.
  const soft = list(), { state } = olds.at(-1);
  for (let i = 0; i < 20; i++) for (const calmly of [false, true]) {
    const s = calm(again(state).state); s.meta.difficulty = calmly ? 'calm' : 'standard'; touch(s);
    const f = atGate(s, 'warband', 5000, { id: 300 + i, soft: !calmly }), out = fights.settle(s, f, fights.resolve(s, f, 'hard')), had = s.graves.length; apply(s, out.actions);
    soft.must(s.graves.length === had && rooms(s).filter((x) => x.wrecked).length <= (calmly ? 1 : 0), `${calmly ? 'Calm' : 'the first raid'}: ${s.graves.length - had} died, and ${out.floors} are wrecked`);
  }
  { const s = calm(again(state).state), n = rooms(s).filter((x) => x.floor > 1).sort((a, b) => a.floor - b.floor).find((x) => !NEVER.includes(x.type)).floor, x = put(s, n, 'sheriff'); lit(s, 40);
    for (const p of everybody(s).filter((q) => canWork(q) && !q.out && !q.pin).slice(0, 4)) apply(s, [{ type: 'PLACE', who: p.id, room: x.id, pin: true }]);
    soft.must(!fights.path(touch(s)).some((k) => k >= n), `past the Sheriff on floor ${n} to ${fights.path(s)}`); }
  none(soft.wrong, 'the first raid only costs scrap, nobody dies on Calm, and no raider gets past a Sheriff');

  { // In a bigger silo they run past some floors first, by the dice of that raid, and not in a small one. What is said before is what they do.
    const far = list(), t = calm(again(state).state), { from, wander, badly } = R.floors, open = (n) => { for (const f of t.silo.floors) f.open = f.n <= n || !!t.silo.rooms[f.n]; return touch(t).silo.floors.filter((f) => f.open).length; };
    const first = (n) => { const got = new Set(); for (let i = 0; i < 60; i++) { const f = { ...atGate(t, 'warband', 900, { id: 4000 + i }), who: [] }, x = fights.getIn(t, f); if (x.floors.length) { got.add(x.floors[0]); far.must(x.floors.length === Math.min(badly, fights.path(t).length) && x.floors.every((k) => fights.path(t).includes(k)) && fights.getIn(t, f).floors.join() === x.floors.join(), `${n} open: ${x.floors} of ${fights.path(t)}`); } } return got.size; };
    for (const r of rooms(t)) if (r.floor > 1 && !NEVER.includes(r.type)) r.wrecked = false; for (let n = 10; n <= 40; n++) { t.silo.floors[n - 1].open = true; if (!roomOn(t, n)) put(t, n, 'recycling'); }
    if (rooms(t).length < from && t.silo.floors.filter((f) => t.silo.rooms[f.n]).length < from) far.must(first(open(from - 1)) === 1, 'they run past some in a small silo'); const n = open(40); far.must(first(n) >= 5 && fights.path(t).length <= Math.floor(40 / wander) + badly, `with ${n} floors open they begin on one of ${first(n)}, and get to one of ${fights.path(t).length}`);
    none(far.wrong, 'in a big silo they run past some floors first, by the dice, and the same ones when it is asked before');
  }

  // Paying makes them go away, if they are people.
  const pay = list(), s = calm(again(state).state); s.raids.coming = { from: 17, day: s.clock.day, enemy: 'scrappers', count: 9, strength: Math.round(fights.doorStrength(s, 'many').strength * 1.2) }; s.clock.shift = 2; s.stores.scrap = 5; touch(s);
  apply(s, raids.part(s).actions); const { cost, ok: can, why, offer } = raids.payOff(touch(s), s.fight), n = count(s); pay.must(!can && offer && cost > 0 && why, `paying costs ${cost}`);
  { const easy = raids.payOff(s, { ...s.fight, enemy: { ...s.fight.enemy, strength: 5 } }); pay.must(!easy.ok && !easy.offer && easy.why, 'they can be paid when they would be beaten anyway'); }
  s.stores.scrap = cost + 100; apply(touch(s), raids.payOff(s, s.fight).actions); pay.must(!s.fight && !s.raids.coming && s.stores.scrap < 101 && count(s) === n && s.raids.next > s.clock.day, 'they were paid, and did not go');
  pay.must(!raids.payOff(s, { ...atGate(s, 'rippers', 30) }).ok, 'creatures take scrap');
  { // With nobody there it is offered only for something: not when they would take less, hurt nobody and wreck nothing.
    const t = calm(again(state).state), at = (soft, scrap) => { t.stores.scrap = scrap; const f = { ...atGate(t, 'scrappers', 50, { soft }), who: [] }; touch(t); return [raids.payOff(t, f), fights.getIn(t, f)]; };
    for (const scrap of [0, 10, 60, 400, 9000]) for (const soft of [true, false]) { const [p, does] = at(soft, scrap), worse = does.floors.length || does.hurt.length || does.dead.length; pay.must(p.offer === !!(worse || (p.cost && p.cost <= does.scrap)) && (p.offer || (!p.ok && p.why)), `${soft ? 'the first ones' : 'raiders'} with ${scrap} scrap: ${p.cost} against ${does.scrap}, offered ${p.offer}`); }
    pay.must(!at(true, 400)[0].offer && at(false, 400)[0].offer, 'the first ones can be paid more than they would take');
    pay.must(!/ 0 scrap/.test(fights.wouldTake(t, { ...atGate(touch(Object.assign(t, { stores: { ...t.stores, scrap: 0 } })), 'scrappers', 50), who: [] })), 'they take 0 scrap');
  }
  none(pay.wrong, 'scrap makes people go away when it could go either way, and creatures want none');
}

// ------------------------------------------------------------------ the bar ---

/** One bar, one sentence and one share, wherever they are read. */
function theBar(olds) {
  const { wrong, must } = list(), W = BAL.fight.words, SAY = ['You would hold.', 'You would most likely hold.', 'It could go either way.', 'They would most likely get in.', 'They will get in.'];
  for (const { state, seed, day } of olds) for (const id of ['scrappers', 'slag_crews']) for (const times of [0.4, 0.8, 1, 1.3, 2.5]) {
    const s = calm(again(state).state), kind = kindOf(id), us = fights.doorStrength(s, kind).strength, strength = Math.max(1, Math.round(us * times)), name = `seed ${seed} day ${day}, ${strength} ${id}`;
    s.raids.coming = { from: null, day: s.clock.day, enemy: id, count: 9, strength }; touch(s);
    const h = gate.hold(s), f = fights.forecast(s, atGate(s, id, strength), PUSH), need = needs(s).find((x) => x.id === 'safety');
    must(Math.abs(h.share - f.share) < 1e-9 && h.words === f.words, `${name}: the Gate says ${h.share.toFixed(2)}, and the fight ${f.share.toFixed(2)}`);
    must(h.words === SAY[h.share === 1 ? 0 : h.share >= W.likely ? 1 : h.share >= W.even ? 2 : h.share > 0 ? 3 : 4], `${name}: ${h.share.toFixed(2)}, "${h.words}"`);
    must(!need || (need.line === h.words && (need.level === 'good') === h.share >= W.likely && (need.level === 'short') === h.share < W.even), `${name}: ${h.share.toFixed(2)}, and Safety is ${need?.floor}`);
    must(h.why.length <= 4 && h.why.every((x) => x.n && x.text) && h.why.some((x) => x.n < 0), `${name}: because ${JSON.stringify(h.why)}`);
    const [hard, steady, cover] = PUSHES.map((p) => fights.forecast(s, atGate(s, id, strength), p.id));
    must(hard.share >= steady.share && steady.share >= cover.share && cover.hurt[1] <= steady.hurt[1] && (hard.share < 0.5 || hard.hurt[1] >= steady.hurt[1] - 1), `${name}: hard ${hard.share.toFixed(2)} ${hard.hurt}, steady ${steady.share.toFixed(2)} ${steady.hurt}, cover ${cover.share.toFixed(2)} ${cover.hurt}`);
  }
  { // A full bar is a promise, and before anybody knows who comes it is only full when nobody who may would get in.
    let full = 0, most = 0; must(W.sure === 0.95 && fights.winChance(100, 100 * (0.05 / 0.95) ** (1 / BAL.fight.steep) * 0.999) === 1 && fights.winChance(100, 100 * (0.05 / 0.95) ** (1 / BAL.fight.steep) * 1.001) < 0.95, 'the bar is full too soon or too late');
    for (const { state } of olds) for (let rank = 1; rank <= 4; rank++) for (const spots of [['turret', 'trap', 'bags'], ['trap', 'trap', 'trap'], ['turret', null, null]]) {
      const s = calm(again(state).state); s.raids.count = Math.max(1, s.raids.count); s.silo.rooms[1].rank = rank; s.gate.spots = spots.map((what) => what && { what, ready: 1, broken: false }); s.raids.row = 0; for (const p of everybody(s)) p.hurt = 0; touch(s);
      const h = gate.hold(s), worst = Math.min(...['scrappers', 'slag_crews'].map((id) => fights.forecast(s, atGate(s, id, raids.usual(s) * (1 + R.spread)), PUSH).share)); must((h.share === 1) === (worst === 1) && (h.words === SAY[0]) === (worst === 1), `"${h.words}" at ${h.share.toFixed(3)}, and the worst who may come: ${worst.toFixed(3)}`);
      if (h.share === 1) full++; else if (h.share >= W.sure) most++;
    }
    must(full > 3 && most, `${full} full bars, and ${most} that nearly are`);
  }
  { // Whoever is home again before they come is counted, and whoever is not is not.
    const s = calm(again(olds.at(-1).state).state), { day } = s.clock, q = fights.squadsHome(s)[0], all = gate.hold(s).share, out = (back) => { for (const id of q.who) s.people[id].out = 900; s.trips = [{ id: 900, squads: [q.id], who: q.who, silo: 17, left: day, fightDay: day, back }]; s.raids.next = day + 3; return gate.hold(touch(s)).share; };
    must(out(day + 2) === all && out(day + 4) < all && fights.doorStrength(s).who.length < BAL.fight.most + 1, `with a squad out: ${out(day + 2).toFixed(2)} and ${out(day + 4).toFixed(2)}, and with everybody ${all.toFixed(2)}`);
  }
  none(wrong, 'the Gate, the Safety bar and the fight itself say the same, in one of four sentences and at most four reasons, and pushing harder wins more');
}

// ------------------------------------------------------ the door, and what they carry ---

function theDoor(olds) {
  const { wrong, must } = list(), s = calm(again(olds.at(-1).state).state), strong = (kind = null) => fights.doorStrength(touch(s), kind).strength, step = (n) => { s.silo.rooms[1].rank = n; return touch(s); };
  s.stores.scrap = 1e6; s.gate.spots = [null, null, null]; s.won = {}; delete s.met.spot; delete s.flags.legend_wall; step(1); const bare = strong();
  for (const [n, d] of DOORS.entries()) if (d) {
    step(n); must(strong() - bare === G.door[n - 1] && gate.spotsOpen(s) === G.spots[n - 1], `the ${d.name} adds ${strong() - bare}, with ${gate.spotsOpen(s)} spots`);
    const { next, needs: wants } = gate.door(s), a = gate.better(s);
    if (G.opens[n]) { must(!next && wants === G.opens[n] && !a.ok, `the ${DOORS[n + 1].name} is for sale, and nobody has won it`); apply(s, [{ type: 'WON', id: wants }]); touch(s); }
    const b = gate.better(s); must(n === 4 ? !b.ok : b.ok && b.cost === G.price[n], `after the ${d.name}: ${b.cost} ${b.why}`);
    // The right thing beside it is worth about three of the wrong one, whatever the door.
    const add = (what, kind) => { s.gate.spots[0] = { what, ready: 1, broken: false }; const x = strong(kind); s.gate.spots[0] = null; return x - strong(kind); };
    must(add('turret', 'many') === G.right[n - 1] && add('turret', 'tough') === G.wrong[n - 1] && add('trap', 'tough') === G.right[n - 1] && add('trap', 'many') === G.wrong[n - 1], `beside the ${d.name}: ${['turret', 'trap'].flatMap((w) => ['many', 'tough'].map((k) => `${w} ${k} ${add(w, k)}`))}`);
    must(add('bags', 'many') === G.bags[n - 1] && add('watch', 'many') === G.watch[n - 1], `beside the ${d.name}: Sandbags ${add('bags', 'many')}, a Watch post ${add('watch', 'many')}`);
  }
  step(2); let a = gate.put(s, 0, 'turret'); const bareNow = strong('many');
  must(a.ok && a.cost === 0, `the first thing of all costs ${a.cost}`); apply(s, a.actions); must(strong('many') === bareNow && gate.spotsOf(s)[0].building, 'it stands there the same day');
  must(fights.doorStrength(s, 'many', s.clock.day + 1).strength > bareNow && fights.doorStrength(s, 'many', s.clock.day).strength === bareNow, 'raiders of tomorrow evening meet it, and those of today do not');
  // Changing one's mind about the free one is free, and it is no second free one.
  a = gate.put(touch(s), 0, 'bags'); must(a.ok && a.cost === 0 && gate.put(s, 1, 'trap').cost === G.spot[1], `another free one costs ${a.cost}`); apply(s, a.actions); a = gate.put(touch(s), 0, 'turret'); must(a.cost === 0, 'and back again it does not'); apply(s, a.actions); touch(s);
  s.clock.day += G.ready; must(strong('many') > bareNow && !gate.spotsOf(s)[0].building, 'and not the next morning');
  a = gate.put(s, 1, 'trap'); must(a.ok && a.cost === G.spot[1], `the second costs ${a.cost}`); must(!gate.put(s, 2, 'trap').ok, 'a third thing beside a Steel door');
  must(!gate.put(s, 0, 'turret').ok && gate.put(s, 0, 'bags').cost === G.spot[1] && gate.put(s, 0, null).ok, 'it cannot be changed or cleared');
  must(Object.values(SPOTS).every((x) => gate.put(s, 0, x.id).ok || x.id === 'turret'), 'there is something that cannot be put there');
  { // What stands there stays until the new thing is ready, and until then every order can be taken back.
    const had = strong('many'), tough = strong('tough'), { scrap } = s.stores, is = () => gate.spotsOf(touch(s))[0]; apply(s, gate.put(s, 0, 'trap').actions);
    must(strong('many') === had && strong('tough') === tough && is().what === 'turret' && is().next === 'trap' && !is().building && gate.standing(s, 'turret') === 1, `ordered, and at once ${JSON.stringify(is())}`);
    must(fights.doorStrength(s, 'tough', s.clock.day + 1).strength > tough && !gate.put(s, 0, 'trap').ok, 'and it is not there tomorrow, or can be ordered twice');
    let b = gate.put(s, 0, 'bags'); must(b.ok && b.cost === 0, `something else in place of what was ordered costs ${b.cost} more`); apply(s, b.actions); must(is().what === 'turret' && is().next === 'bags', 'and then the old thing is gone');
    b = gate.put(s, 0, 'turret'); must(b.ok && !b.cost, `keeping the Turret: ${b.why} ${b.cost}`); apply(s, b.actions); must(is().what === 'turret' && !is().next && !is().building && s.stores.scrap === scrap && strong('many') === had, `it was kept, and ${scrap - s.stores.scrap} scrap is missing`);
    apply(s, gate.put(s, 0, 'trap').actions); apply(touch(s), gate.takeBack(s, 0).actions); must(s.stores.scrap === scrap && is().what === 'turret' && !is().next && !gate.takeBack(s, 0).ok, 'taken back, and it is not as it was');
    // Broken things are no use until then, and come back broken. And raiders who break what is to be replaced do not break what replaces it.
    const old = { what: 'turret', ready: 1, broken: true }; s.gate.spots[0] = { ...old }; apply(touch(s), gate.put(s, 0, 'trap').actions); must(is().building && is().what === 'trap', 'a broken Turret still stands there'); apply(s, gate.takeBack(s, 0).actions); must(is().broken && is().what === 'turret' && s.stores.scrap === scrap, 'and is as good as new, taken back');
    s.gate.spots = [{ what: 'turret', ready: 1, broken: false }, null, null]; apply(touch(s), gate.put(s, 0, 'trap').actions); const f = { ...atGate(s, 'warband', 5000, { id: 77 }) }, out = fights.settle(touch(s), f, fights.resolve(s, f, PUSH)); must(out.lines.some((l) => l.text === 'The Turret is broken.'), out.lines.map((l) => l.text).join(' ')); apply(s, out.actions); must(is().building && is().what === 'trap' && !is().broken, `broken before it was there: ${JSON.stringify(is())}`); s.clock.day++; must(gate.standing(touch(s), 'trap') === 1 && !gate.standing(s, 'turret'), 'and the next morning it is not there'); s.clock.day--;
    // One order after another, and each taken back in turn.
    s.gate.spots = [{ what: 'bags', ready: 1, broken: false }, null, null]; const n0 = s.stores.scrap; apply(touch(s), gate.put(s, 0, 'trap').actions); const one = s.gate.spots[0]; apply(touch(s), gate.put(s, 0, 'watch').actions); apply(touch(s), gate.takeBack(s, 0, one).actions); must(is().next === 'trap' && s.stores.scrap === n0 - G.spot[1], `back to the order before: ${JSON.stringify(is())}, ${n0 - s.stores.scrap}`); apply(s, gate.takeBack(s, 0).actions); must(is().what === 'bags' && s.stores.scrap === n0, 'and then to what was there');
    // An order in a silo from before has none of this, and is just an order.
    s.gate.spots = [{ what: 'trap', ready: s.clock.day + 1, broken: false }, null, null]; must(is().building && !is().next && gate.put(s, 0, 'bags').cost === G.spot[1], JSON.stringify(is()));
  }
  none(wrong, 'each door and each thing beside it adds what the numbers say, the first is free and stands there in the morning, what was there stays until then, any order can be taken back, and nothing that must be won is for sale');
}

/** The best of all squads fight, whichever they are in: more people, or a better Barracks, never make the Gate weaker. */
function whoFights(olds) {
  const { wrong, must } = list(); let more = 0, mixed = 0;
  for (const { state, day } of olds) for (let i = 0; i < 12; i++) {
    const s = calm(again(state).state), rng = new Rng(day * 50 + i); for (const p of everybody(s)) p.hurt = 0;
    while (rooms(s, 'barracks').length < 4) { const x = rooms(s).find((r) => ['recycling', 'market', 'park', 'residences'].includes(r.type) && r.floor > 1); if (!x) break; put(s, x.floor, 'barracks', { rank: rng.int(1, 2) }); }
    const free = everybody(s).filter((p) => canWork(p) && !p.out && !p.legend); for (const p of free) if (rng.chance(0.4)) Object.assign(p, { talent: 'fighting', stars: rng.int(1, 3) });
    const fill = () => { for (const x of rooms(s, 'barracks')) for (const p of free) { if (x.staff.length >= placesIn(x)) break; if (roomOn(s, Number(p.room))?.type !== 'barracks') apply(s, [{ type: 'PLACE', who: p.id, room: x.id, pin: true }]); } touch(s); };
    fill(); for (const set of Object.keys(s.sets)) s.sets[set] = Object.values(s.squads).filter((q) => q.gun === set || q.wear === set).length; /* none lies there unused: raiders count those */ const bare = Object.values(s.squads).filter((q) => !q.gun).slice(0, i % 3); s.sets.rifles = (s.sets.rifles || 0) + bare.length; bare.forEach((q) => { q.gun = 'rifles'; }); touch(s);
    for (const kind of [null, 'many', 'tough']) {
      const all = fights.squadsHome(s), go = fights.chosen(s, all, kind), ids = go.flatMap((q) => q.who), each = all.flatMap((q) => q.who.map((id) => ({ id, n: fights.addsTo(s, q.id, s.people[id], kind) }))).sort((a, b) => b.n - a.n), sum = (l) => l.reduce((n, x) => n + x.n, 0);
      must(ids.length === Math.min(BAL.fight.most, each.length) && new Set(ids).size === ids.length && Math.abs(sum(each.filter((x) => ids.includes(x.id))) - sum(each.slice(0, BAL.fight.most))) < 1e-9, `day ${day}: ${ids.length} fight, worth ${sum(each.filter((x) => ids.includes(x.id)))}, and the best ones ${sum(each.slice(0, BAL.fight.most))}`);
      must(go.every((q) => all.find((x) => x.id === q.id && q.who.every((id) => x.who.includes(id)))), 'somebody fights in a squad they are not in'); if (each.length > BAL.fight.most && go.length === all.length) mixed++;
    }
    const before = gate.hold(s).share, at = rng.pick(rooms(s, 'barracks').filter((x) => x.rank < 3)); if (!at) continue; at.rank++; touch(s); const same = gate.hold(s).share; fill(); more++;
    must(same >= before - 1e-9 && gate.hold(s).share >= before - 1e-9, `day ${day} ${i}: a better Barracks takes the bar from ${before.toFixed(3)} to ${gate.hold(s).share.toFixed(3)}`);
  }
  must(more > 20 && mixed > 5, `${more} Barracks made better, ${mixed} times more than can fight`);
  none(wrong, 'the best people of all squads fight, as many as there is room for, and a better Barracks never makes the Gate weaker');
}

function whatTheyCarry(olds) {
  const { wrong, must } = list(), s = calm(again(olds.at(-1).state).state);
  while (rooms(s, 'barracks').length < 2) put(s, rooms(s, 'recycling')[0].floor, 'barracks');
  const free = everybody(s).filter((p) => canWork(p) && !p.out && !p.legend); for (const x of rooms(s, 'barracks').slice(0, 2)) for (const p of free.splice(0, 5)) if (p.room !== x.id && x.staff.length < 6) apply(s, [{ type: 'PLACE', who: p.id, room: x.id, pin: true }]);
  for (const q of Object.values(s.squads)) Object.assign(q, { gun: null, wear: null }); for (const k of Object.keys(s.sets)) s.sets[k] = 0; delete s.won.plate; delete s.won.bags; touch(s);
  const [a, b] = fights.squadsHome(s), kinds = ['many', 'tough'], of = (id, kind) => { const q = fights.squads(touch(s)).find((x) => x.id === id); return fights.strengthOf(s, [q], kind).strength; }, n = a.who.length, bare = kinds.map((k) => of(a.id, k));
  must(!gear.give(s, a.id, 'rifles').ok, 'rifles nobody has');
  for (const set of ['rifles', 'magnetic', 'autoguns', 'armor']) {
    s.sets[set] = 1; const x = gear.give(touch(s), a.id, set); must(x.ok && x.from === null, `${set}: ${x.why}`); apply(s, x.actions); touch(s);
    const more = kinds.map((k, i) => of(a.id, k) - bare[i]), says = kinds.map((k) => n * (BAL.gear[set][k] ?? BAL.gear[set].adds)); must(more.join() === says.join() && gear.free(s, set) === 0, `${GEAR[set].name} add ${more}, and it was to be ${says}`);
    const y = gear.give(s, b.id, set); must(y.ok && y.from === a.id, `the other squad cannot have the ${set}: ${y.why}`); apply(s, y.actions); touch(s); must(!s.squads[a.id][GEAR[set].slot] && s.squads[b.id][GEAR[set].slot] === set, `two squads have one ${set}`);
    apply(s, gear.give(s, b.id, set === 'armor' ? null : 'pipe').actions); touch(s); must(gear.free(s, set) === 1, `the ${set} were put away, and are gone`);
  }
  s.sets.armor = 1; apply(touch(s), gear.give(s, a.id, 'armor').actions); s.won.plate = 1; must(gear.gearOf(touch(s), a.id).shown === 'plate' && of(a.id, 'many') - bare[0] === n * BAL.gear.plate.adds, 'Plate armor did not take the place of the padded one');
  // With a bag nobody in the squad dies, and they are up a day sooner.
  s.sets.bag = 1; apply(touch(s), gear.give(s, a.id, 'bag').actions); touch(s); let hurt = 0, died = 0, saved = 0;
  for (let i = 0; i < 300; i++) { const f = { ...atGate(s, 'warband', 900), id: 500 + i, who: [...a.who, ...b.who] }, r = fights.resolve(s, f, 'hard'); hurt += r.hurt.length; died += r.dead.length; saved += r.dead.filter((id) => a.who.includes(id)).length; must(r.dead.length <= BAL.fight.dead.badly[1], `${r.dead.length} died`); }
  must(hurt > 300 && died > 100 && !saved, `${hurt} hurt and ${died} dead in 300 lost fights, ${saved} of them with a bag`);
  none(wrong, 'a set is carried by one squad, changes hands at once, is worth what the numbers say, and with a bag nobody dies');
}

// ------------------------------------------------------------ the film, and the rest ---

const KNOWN = ['line', 'shot', 'down', 'fall', 'foe', 'knock', 'door', 'gun', 'trap', 'aid', 'broken', 'more', 'end'];
/** Everything that has to be so in any film. */
function checkFilm(s, f, res, film, must, name) {
  const { beats, length, door, enters, tide } = film, of = (kind) => beats.filter((x) => x.kind === kind), here = f.where === 'door', { who } = fights.ourSide(s, f);
  must(film.ours.length <= BAL.fight.mostShown && film.ours.every((x) => who.includes(x)) && film.foes <= BAL.fight.mostShown && film.count === f.enemy.count, `${name}: ${film.ours.length} of ours, ${film.foes} of theirs`);
  must(beats.every((x, k) => KNOWN.includes(x.kind) && x.t >= 0 && x.t <= length + 1e-9 && (!k || x.t >= beats[k - 1].t)) && beats.at(-1).kind === 'end' && of('end').length === 1, `${name}: beats out of order`);
  must(of('down').map((x) => x.id).sort().join() === [...res.hurt].sort().join() && of('down').every((x) => x.dead === res.dead.includes(x.id)), `${name}: ${res.hurt.length} are hurt, and ${of('down').length} fall`);
  must(of('line').every((x) => x.text && !badWords(x.text).length), `${name}: ${of('line').map((x) => badWords(x.text)).flat()}`);
  must(!here === !door && !here === !enters, `${name}: a door where there is none`);
  must(tide[0].t === 0 && Math.abs(tide.at(-1).t - length) < 1e-9 && tide.every((x, k) => x.at >= 0 && x.at <= 1 && (!k || x.t >= tide[k - 1].t)) && tide.at(-1).at === (res.won ? 1 : 0), `${name}: it stands ${JSON.stringify(tide)}`);
  for (const x of of('trap')) must(x.foes.length && x.foes.every((i) => x.t - enters[i] >= 0.8 && x.t - enters[i] <= 2.4), `${name}: the Trap goes off at ${x.t.toFixed(1)}, and they came in at ${x.foes.map((i) => enters[i].toFixed(1))}`);
  if (enters) { const first = Math.min(...enters.filter((t) => t != null)); must([...of('down'), ...of('fall')].every((x) => x.t >= first), `${name}: somebody falls before anybody is in`); }
  // Whoever is down, still outside, or gone does not shoot.
  const out = new Map(of('down').map((x) => [String(x.id), x.t])), gone = new Map(of('foe').map((x) => [String(x.i), x.t]));
  for (const x of of('shot')) {
    const [us, them] = x.side === 'us' ? [x.from, x.to] : [x.to, x.from], i = Number(them.slice(1));
    must(!(out.get(x.side === 'us' ? us.slice(1) : '') < x.t) && !(gone.get(x.side === 'them' ? them.slice(1) : '') < x.t), `${name}: ${x.from} shoots at ${x.t.toFixed(1)}, and is down`);
    if (enters) must(enters[i] != null && enters[i] <= x.t + 1e-9, `${name}: ${x.from} shoots ${x.to} at ${x.t.toFixed(1)}, who is outside until ${enters[i]}`);
  }
}

function theFilm(olds) {
  const { wrong, must } = list(), seen = {}, long = { easy: [], close: [] }; let ended = { shut: 0, open: 0, lost: 0 }, close = 0, lines = 0;
  for (const { state, day } of olds) for (const id of ['scrappers', 'slag_crews', 'broodmother']) for (let i = 0; i < 12; i++) {
    const s = calm(again(state).state); s.silo.rooms[1].rank = 1 + (i % 4); s.gate.spots = [{ what: i % 2 ? 'turret' : 'trap', ready: 1, broken: false }, i % 4 ? { what: 'bags', ready: 1, broken: i % 5 === 0 } : null, i % 4 === 3 ? { what: 'trap', ready: 1, broken: false } : null]; if (i % 3 === 0) Object.values(s.squads)[0].wear = 'bag'; touch(s);
    const where = i === 11 ? { where: 'floor', floor: 9 } : {}, us = fights.ourSide(s, { ...atGate(s, id, 10), ...where }).strength, f = atGate(s, id, Math.max(1, Math.round(us * (0.3 + i / 7))), { id: 700 + i, from: id === 'broodmother' ? null : 17, ...where }), res = fights.resolve(s, f, PUSH), film = fights.script(s, f, res), name = `day ${day}, ${id} ${i}`;
    checkFilm(s, f, res, film, must, name);
    for (const x of film.beats) seen[x.kind] = (seen[x.kind] || 0) + 1;
    must(JSON.stringify(fights.script(s, f, fights.resolve(s, f, PUSH))) === JSON.stringify(film), `${name}: another film the second time`);
    if (f.where === 'door') {
      const { door } = film, sure = res.won && res.chance >= BAL.fight.words.sure && f.enemy.count > 1;
      must(door.step === s.silo.rooms[1].rank && film.spots[0].what === s.gate.spots[0].what && (door.opensAt == null) === sure && (door.gapAt != null) === sure && (door.shutAt != null) === sure, `${name}: won ${res.won} at ${res.chance.toFixed(2)}, and the door ${JSON.stringify(door)}`);
      ended[!res.won ? 'lost' : sure ? 'shut' : 'open']++;
      if (sure) must(film.enters.some((t) => t == null) === film.beats.some((x) => x.outside), `${name}: some stay outside, and nobody runs`);
    }
    if (res.won) (res.chance >= 0.95 ? long.easy : res.chance > 0.35 && res.chance < 0.65 ? long.close : []).push(film.length);
    const said = film.beats.filter((x) => x.kind === 'line'); lines += said.length; close += said.filter((x, k) => k && x.t - said[k - 1].t < 1.2).length;
    must(said.length >= 3 && said.length <= film.length / 1.2, `${name}: ${said.length} lines in ${film.length.toFixed(0)} seconds`);
    // Pulled back at any moment it is lost, never worse than fighting on and never better for waiting; and the rest of the film says the same.
    let before = null;
    for (let t = 0; t <= film.length; t += 0.4) {
      const out = fights.pullOut(s, f, res, film, t), then = fights.pulled(s, f, out, film, t);
      must(!out.won && out.pulledOut && out.hurt.length <= res.hurt.length && out.dead.length <= res.dead.length && (!before || (before.hurt.every((x) => out.hurt.includes(x)) && before.dead.every((x) => out.dead.includes(x)))), `${name}: pulled out at ${t.toFixed(1)}: ${out.hurt.length} hurt, and ${before?.hurt.length} before`);
      before = out; checkFilm(s, f, out, then, must, `${name}, pulled out at ${t.toFixed(1)}`);
      must(then.length > t && then.length < t + 3 && (!then.door || then.door.opensAt != null) && JSON.stringify(then.beats.filter((x) => x.t < t)) === JSON.stringify(film.beats.filter((x) => x.t < t)) && Math.abs(tideAt(then, t) - tideAt(film, t)) < 1e-6, `${name}: pulled out at ${t.toFixed(1)}, and it is another fight`);
      if (wrong.length > 20) break;
    }
  }
  const mean = (x) => x.reduce((a, b) => a + b, 0) / x.length;
  must(KNOWN.every((k) => seen[k]) && Object.values(ended).every((n) => n > 3), `${JSON.stringify(seen)} ${JSON.stringify(ended)}`);
  must(mean(long.easy) < 11 && mean(long.close) > 15 && Math.max(...long.close) <= BAL.fight.seconds.close + 0.1, `easy ones take ${mean(long.easy).toFixed(1)} seconds, close ones ${mean(long.close).toFixed(1)}`);
  must(close < lines / 50, `${close} of ${lines} lines come before the one before them can be read`);
  none(wrong, 'the fight can be watched: everybody hurt is seen, the door only gives way when it is close or lost, nobody shoots who is down or outside, it is the same film every time, and they can be pulled back at any moment');
}

// ------------------------------------------------------------- what the report says ---

/** A silo of a known age with a Gate and squads just so, for one reason after another. */
function theReport(olds) {
  const { wrong, must } = list(), base = olds.find((x) => count(x.state) > 90).state;
  const set = ({ rank = 1, spots = [], gun = null, away = false, squads: few = 9, ill = false }) => {
    const s = calm(again(base).state); for (const p of everybody(s)) p.hurt = 0; s.silo.rooms[1].rank = rank; s.gate.spots = [0, 1, 2].map((n) => (spots[n] ? { ready: 1, broken: false, ...spots[n] } : null)); s.won = {}; s.raids.count = 3; s.raids.won = s.raids.row = 0; s.stores.scrap = 400;
    for (const q of Object.values(s.squads)) Object.assign(q, { gun, wear: 'armor' }); s.sets.rifles = 9; s.sets.armor = 9;
    for (const x of rooms(s, 'barracks').slice(few)) for (const id of [...x.staff]) apply(s, [{ type: 'UNPLACE', who: id }]);
    if (ill) for (const x of rooms(s, 'barracks')) for (const id of [...x.staff]) apply(s, [{ type: 'HURT', who: id, days: 3, how: 'Hurt.' }]);
    touch(s);
    if (away) { const who = fights.squads(s).flatMap((q) => q.who); s.trips = [{ id: 900, squads: fights.squads(s).map((q) => q.id), who, silo: 17, left: s.clock.day, fightDay: s.clock.day, back: s.clock.day + 1, fought: true, won: false }]; for (const id of who) s.people[id].out = 900; }
    return touch(s);
  };
  const lost = (s, enemy, strength, more = {}) => { for (let i = 0; i < 400; i++) { const f = atGate(s, enemy, strength, { id: 40 + i, ...more }), res = fights.resolve(s, f, PUSH); if (!res.won) return { f, res, out: fights.settle(s, f, res) }; } return null; };
  const right = { what: 'trap' }, other = { what: 'turret' }, us = (s, kind) => fights.doorStrength(s, kind).strength;
  for (const [name, how, enemy, times, want] of [
    ['the wrong thing', { spots: [other], gun: 'rifles', rank: 2 }, 'slag_crews', 1.6, /were Tough, and there was no Trap/], ['an empty spot', { gun: 'rifles', rank: 2 }, 'scrappers', 1.6, /were Many, and there was no Turret/],
    ['something broken', { spots: [right, { ...right, broken: true }], gun: 'rifles', rank: 2 }, 'slag_crews', 1.6, /The Trap was broken/], ['nobody at home', { away: true, spots: [right] }, 'slag_crews', 0.5, /outside, and nobody else was there/],
    ['everybody ill', { ill: true, spots: [right] }, 'slag_crews', 0.5, /in bed/], ['nobody in the squads', { squads: 0, spots: [right] }, 'slag_crews', 0.5, /nobody in your squads/],
    ['pipe guns', { spots: [right, right, right], rank: 4 }, 'slag_crews', 1.6, /only pipe guns/],
  ]) {
    const s = set(how), kind = kindOf(enemy), got = lost(s, enemy, Math.max(4, Math.round(us(s, kind) * times)), { from: 17 }); if (!must(got, `${name}: it is never lost`)) continue;
    const { out, res } = got, text = out.lines.map((l) => l.text), all = text.join(' ');
    must(want.test(out.reason), `${name}: ${out.reason}`);
    must(text.filter((t) => t === out.reason).length === 1 && text.filter((t) => t === out.wish).length === (out.wish ? 1 : 0) && out.wish, `${name}: ${all}`);
    must(!out.scrap || all.split(String(out.scrap)).length === 2, `${name}: the same scrap twice: ${all}`);
    must(res.dead.every((id) => all.includes(`${s.people[id].firstName} ${s.people[id].lastName}`)) && (!res.dead.length || /killed by raiders from Hollis/.test(all)), `${name}: ${res.dead.length} died, and it says ${all}`);
  }
  { // Creatures and strangers: what they took is said, and the wish is what would have helped.
    const s = set({ gun: 'rifles', rank: 2 }), { out } = lost(s, 'slag_crews', Math.round(us(s, 'tough') * 1.2)); must(/^They took \d+ scrap\.$/.test(out.lines[0].text) && /^With a Trap .*(held|either way)\.$/.test(out.wish) && out.lines.some((l) => /stay away for a while/.test(l.text)), out.lines.map((l) => l.text).join(' '));
    const t = set({ gun: 'rifles', rank: 2, spots: [right, right] }), bad = lost(t, 'slag_crews', Math.round(us(t, 'tough') * 0.8)); must(/had no luck|On most days|went their way/.test(bad.out.reason), `lost at ${bad.res.chance.toFixed(2)}: ${bad.out.reason}`);
  }
  { // Nobody at the Gate, as on the evening after the update: what was taken is said all the same, and once.
    for (const from of [17, null]) for (const soft of [true, false]) {
      const s = set({ squads: 0 }), { out } = lost(s, 'scrappers', 20, { from, soft }), all = out.lines.map((l) => l.text).join(' ');
      must(out.scrap > 0 && all.split(String(out.scrap)).length === 2 && (from ? out.wish === `Hollis has your ${out.scrap} scrap.` : out.lines[0].text === `They took ${out.scrap} scrap.`), `nobody there, ${out.scrap} scrap taken: ${all}`);
    }
    // How it goes on comes after who was hurt.
    const s = set({ gun: 'rifles', rank: 2 }), { out } = lost(s, 'slag_crews', Math.round(us(s, 'tough') * 1.6)), at = (x) => out.lines.findIndex((l) => x.test(l.text)); must(at(/stay away for a while/) > at(/in bed\.$|killed by/), out.lines.map((l) => l.text).join(' '));
  }
  { // What would have helped is only said when it makes one of the four sentences better, and so never says what was said before the fight.
    const step = (t) => ['either way', 'most likely', 'would have'].findLastIndex((x) => t.includes(x) || (x === 'would have' && /you would have (held|won)/.test(t))); let with_ = 0, none_ = 0; const why = new Set();
    for (let i = 0; i < 300; i++) {
      const s = set({ rank: 1 + (i % 3), gun: i % 2 ? 'rifles' : null, spots: [i % 3 ? right : null, i % 4 ? { what: 'bags' } : null] }), enemy = i % 2 ? 'dust_runners' : 'slag_crews', f = atGate(s, enemy, Math.round(us(s, kindOf(enemy)) * (0.7 + (i % 9) / 10)), { id: 2000 + i }), res = fights.resolve(s, f, PUSH); if (res.won) continue;
      const { reason, remedy } = whyLost(s, f, res), before = res.chance >= 1 ? 2 : res.chance >= BAL.fight.words.likely ? 1 : res.chance >= BAL.fight.words.even ? 0 : -1; why.add(reason); if (!remedy) { none_++; continue; } with_++;
      must(/you would have (held|won)\./.test(remedy) ? before < 2 : step(remedy) > before, `at ${res.chance.toFixed(2)}: ${remedy}`);
    }
    must(with_ > 20 && none_ > 20 && why.size >= 7, `${with_} times it is said what would have helped, ${none_} times it is not, ${[...why].join(' ')}`);
    // Some outside, the others in bed: it says both.
    const s = set({ rank: 2 }), [q, ...rest] = fights.squads(s); for (const x of rest) for (const id of x.who) apply(s, [{ type: 'HURT', who: id, days: 3, how: 'Hurt.' }]); for (const id of q.who) s.people[id].out = 900; s.trips = [{ id: 900, squads: [q.id], who: q.who, silo: 17, left: s.clock.day, fightDay: s.clock.day, back: s.clock.day + 1, fought: true }]; touch(s);
    const f = atGate(s, 'slag_crews', 60); must(!rest.length || (!f.who.length && /outside, and the others were in bed\.$/.test(whyLost(s, f, fights.resolve(s, f, PUSH)).reason)), `${f.who.length} there: ${whyLost(s, f, fights.resolve(s, f, PUSH)).reason}`);
  }
  { // After the first win of all, and after the gentle raid however it went, it says that more will come: the bar falls then. The Safety bar is no alarm on that evening. And whoever sent them has fewer guards for a while.
    const s = set({ rank: 1, gun: 'rifles' }), f = atGate(s, 'scrappers', 8, { from: 17 }), said = (won) => { s.raids.won = won; return fights.settle(touch(s), f, fights.resolve(s, f, PUSH)); }, more = (o) => o.lines.some((l) => l.text === 'They will be more next time.');
    s.silos[17].robbed = 0; must(more(said(0)) && !more(said(1)) && said(1).lines.some((l) => l.text === 'Hollis has fewer guards for a few days.'), said(0).lines.map((l) => l.text).join(' ')); s.silos[17].robbed = s.clock.day - 1; must(!said(1).lines.some((l) => /fewer guards/.test(l.text)), 'and nobody can go there while they watch their door'); s.silos[17].robbed = 0;
    const gentle = (won, soft, strength = won ? 8 : 9000) => { s.raids.won = 3; const x = atGate(touch(s), 'scrappers', strength, { from: 17, soft }), res = fights.resolve(s, x, PUSH); must(res.won === won, `${strength} of them, and won is ${res.won}`); return fights.settle(s, x, res); };
    for (const won of [true, false]) for (const soft of [true, false]) { const o = gentle(won, soft); must(more(o) === soft && o.lines.filter((l) => /next time/.test(l.text)).length <= 1, `gentle ${soft}, won ${won}: ${o.lines.map((l) => l.text).join(' ')}`); }
    s.raids.won = 1;
    s.silos[5] = { ...s.silos[17], wins: 1 }; s.meta.difficulty = 'hard'; apply(s, said(1).actions); // somebody who has beaten the Anvil has worse coming than such a Gate can hold
    const floor = () => needs(touch(s)).find((x) => x.id === 'safety'); must(gate.hold(s).share < BAL.fight.words.even && floor().level === 'tight', `${gate.hold(s).share.toFixed(2)} after a win, and Safety is ${floor().floor}`); s.clock.day++; must(floor().level === 'short', `and the next morning it is ${floor().floor}`);
  }
  // After a win: something good about it, and it is so in the film as well.
  let praised = 0;
  for (let i = 0; i < 120; i++) {
    const s = set({ rank: 2 + (i % 2), gun: 'rifles', spots: [i % 3 ? right : other, i % 4 ? { what: 'bags' } : null] }), enemy = i % 2 ? 'scrappers' : 'slag_crews', f = atGate(s, enemy, Math.round(us(s, kindOf(enemy)) * (0.4 + (i % 7) / 10)), { id: 900 + i, from: 17 }), res = fights.resolve(s, f, PUSH); if (!res.won) continue;
    const { good, lines: said } = fights.settle(s, f, res), film = fights.script(s, f, res); if (!good) continue; praised++;
    must(said.filter((l) => l.is === 'good').length === 1 && !badWords(good).length, `${good}`);
    if (/Trap got/.test(good)) must(film.beats.some((x) => x.kind === 'foe' && x.by === 'trap'), `${good} Nobody was seen in it`);
    if (/Turret got/.test(good)) must(film.beats.some((x) => x.kind === 'foe' && x.by === 'gun'), `${good} And it hit nobody`);
    if (/gap/.test(good)) must(film.door.opensAt == null, `${good} And it was wide open`);
  }
  must(praised > 40, `${praised} fights had something good about them`);
  none(wrong, 'a lost raid gives one reason, the true one, and one wish, names the dead with the cause, and says no scrap twice; a won one says what was good about it');
}

// ------------------------------------------------------------- what would help ---

function whatWouldHelp(olds) {
  const { wrong, must } = list(), kinds = {}; let n = 0;
  { const s = calm(again(olds.at(-1).state).state); s.squads = {}; try { gate.whatHelps(touch(s)); gate.hold(s); needs(s); } catch (e) { must(false, `squads a save has lost: ${e.message}`); } }
  for (const { state, seed, day } of olds) for (let i = 0; i < 24; i++) {
    const s = calm(again(state).state), rng = new Rng(seed * 100 + day * 7 + i), known = i % 3, spot = () => (rng.chance(0.45) ? { what: rng.pick(Object.keys(SPOTS)), ready: 1, broken: rng.chance(0.25) } : null), name = `seed ${seed} day ${day} ${i}`;
    s.silo.rooms[1].rank = rng.int(1, 2); s.gate.spots = [spot(), s.silo.rooms[1].rank > 1 ? spot() : null, null]; s.stores.scrap = rng.pick([20, 300, 5000]); s.raids.won = Math.max(6, s.raids.won); s.raids.count = Math.max(s.raids.won, s.raids.count); s.raids.row = rng.int(0, 6);
    for (const q of Object.values(s.squads)) if (rng.chance(0.5)) Object.assign(q, { gun: null, wear: null }); if (rng.chance(0.3)) s.sets.rifles += 1; touch(s);
    if (known) s.raids.coming = { from: null, day: s.clock.day + (known === 1 ? 1 : 0), enemy: rng.pick(['scrappers', 'slag_crews']), count: 9, strength: Math.max(8, Math.round(raids.usual(s) * rng.float(0.8, 1.8))) }; else s.raids.next = s.clock.day + 4;
    touch(s);
    const now = gate.hold(s), help = gate.whatHelps(s), need = needs(s).find((x) => x.id === 'safety');
    must(help.length <= 3 && (now.share < 1 || !help.length), `${name}: ${help.length} things, at ${now.share.toFixed(2)}`);
    must(!need || need.level === 'good' || (need.more && !badWords(need.more).length && need.more.includes(help[0]?.line || '')), `${name}: ${need?.more}`);
    must(new Set(help.map((h) => h.act.kind)).size === help.length, `${name}: ${help.map((h) => h.what)}`);
    for (const h of help) {
      n++; kinds[h.act.kind] = (kinds[h.act.kind] || 0) + 1;
      must(h.what && h.text && [h.what, h.text, h.line].every((t) => !badWords(t).length) && h.share > 0 && h.words, `${name}: ${JSON.stringify(h)}`);
      const a = gate.carryOut(s, h.act); if (!a) { must(['barracks', 'people', 'home', 'armory'].includes(h.act.kind), `${name}: ${h.what} cannot be done`); continue; }
      must((a.ok || a.short) && a.cost === h.cost && a.ok === !h.short, `${name}: ${h.what} for ${h.cost}, and it is ${a.cost}: ${a.why}`); if (!a.ok) continue;
      // Done, and as soon as it is there, the bar is where it said.
      const t = again(s).state, late = known === 2 && h.late; apply(t, structuredClone(a.actions)); for (const x of t.gate.spots) if (x) x.ready = 1;
      if (h.act.make) { t.making = null; t.sets[h.act.set]++; apply(touch(t), gear.give(t, h.act.squad, h.act.set).actions); }
      if (late) { t.raids.next = t.raids.coming.day + R.every; t.raids.coming = null; }
      const then = gate.hold(touch(t)).share; must(Math.abs(then - h.share) < 1e-6 || late, `${name}: ${h.what} was to make it ${h.share.toFixed(3)}, and it is ${then.toFixed(3)}`);
      if (!late) must(then > now.share, `${name}: ${h.what} makes it no better`);
      must(!known || late || h.act.kind !== 'spot' || known === 1, `${name}: ${h.what} this evening, and it is not there before the morning`);
    }
  }
  // The free thing beside the door is offered as long as it can be there: until the night before, and it is.
  for (const { state } of olds) for (let shift = 0; shift < DAY; shift++) for (const evening of [0, 1]) {
    const s = calm(again(state).state), { day } = s.clock; s.gate.spots = [null, null, null]; delete s.met.spot; Object.assign(s.clock, { shift, cycle: (day - 1) * DAY + shift, tick: ((day - 1) * DAY + shift) * TIME.ticksPerCycle }); if (!evening && shift > 1) continue;
    s.raids.count = Math.max(1, s.raids.count); s.raids.coming = { from: 8, day: day + evening, enemy: 'slag_crews', count: 10, strength: raids.usual(s) * 1.2 }; s.raids.next = day + evening; const x = gate.whatHelps(touch(s)).find((h) => h.act.kind === 'spot'), at = `day ${day}, part ${shift}, raiders ${evening ? 'tomorrow' : 'today'}`;
    if (evening) must(x && !x.cost && !x.late, `${at}: ${x ? `${x.what}, ${x.cost}, ${x.late ? 'too late' : ''}` : 'nothing beside the door'}`); else must(!x || x.late, `${at}: ${x?.what} is not there in time`);
    if (x && evening) { apply(s, gate.carryOut(s, x.act).actions); must(Math.abs(gate.hold(touch(s)).share - x.share) < 1e-9, `${at}: ${x.what} makes it ${gate.hold(s).share}, and ${x.share} was said`); }
  }
  { // What has been ordered is not asked for again, on the Gate page, in the bar or in the list.
    const s = calm(newSilo({ seed: 77 }).state); s.stats.most = 200; s.stores.scrap = 5000; for (const f of s.silo.floors) if (f.n <= 14) f.open = true; const n = s.silo.floors.find((f) => f.open && !s.silo.rooms[f.n]).n, asks = () => gate.whatHelps(touch(s)).filter((h) => h.act.kind === 'barracks' && !h.act.ordered).length; s.raids.count = 1; s.raids.next = s.clock.day + 4;
    must(asks() === 1, 'nobody asks for a Barracks'); apply(s, build(s, n, 'barracks').actions); const [x] = underWay(touch(s), 'barracks'), says = needs(s).find((y) => y.id === 'safety').more;
    must(!asks() && x.floor === n && /^A Barracks will be ready this (afternoon|evening)\.$/.test(says), `ordered, and it says: ${says}`); s.clock.shift = 3; s.clock.cycle += 3; s.silo.rooms[n].busyUntil += 3; must(readyWhen(touch(s), underWay(s, 'barracks')[0]) === 'tomorrow', 'at night it is ready tomorrow');
    gate.put(s, 0, 'turret').actions.forEach((a) => apply(s, [a])); must(!gate.whatHelps(touch(s)).some((h) => h.act.kind === 'spot' && h.act.n === 0), 'something else is wanted where something was just ordered');
  }
  { // Somebody over seventy rests, and is not counted on at the Gate.
    const s = calm(again(olds.at(-1).state).state); for (const q of fights.squads(s).slice(1)) put(s, q.room.floor, 'recycling'); touch(s);
    const then = () => steps(touch(s), null, fights.squadsBy(s, s.clock.day + R.every)).filter((x) => ['people', 'barracks'].includes(x.act.kind)), guards = new Set(Object.values(s.squads).length ? fights.squads(s).flatMap((q) => q.who) : []);
    s.stores.scrap = 9000; s.silo.rooms[fights.squads(s)[0].room.floor].rank = 1; const could = then().length; for (const p of everybody(s)) if (!guards.has(p.id)) p.age = BAL.people.rests + 2;
    must(could && !then().length, `with everybody else over seventy, ${then().map((x) => x.what)} would help, and ${could} things before`);
  }
  must(n > 150 && ['spot', 'door', 'mend', 'gear', 'barracks'].every((k) => kinds[k]), `${n} things: ${JSON.stringify(kinds)}`);
  none(wrong, 'what would help is worked out: done, it makes the bar what was said, nothing is offered that is not there in time, and Safety says the first of it');
}

/** Silos on the morning raiders are heard of, played as a sensible player does. */
function onTheMorning(seeds, till) {
  const out = [];
  for (const seed of seeds) { const g = begin(newSilo({ seed })); while (g.state.clock.day <= till) { const s = g.state; if (s.clock.shift === 0 && s.raids.coming?.day === s.clock.day) out.push(structuredClone(s)); look(g); g.runParts(1); fight(g); } }
  return out;
}
/** A silo with one empty floor or with none, and with room for one more squad. */
const filled = (state, empty) => { const s = again(state).state; s.silo.digging = null; s.stores.scrap = 9000; for (const n of emptyFloors(s)) put(s, n, 'park'); for (const x of rooms(s, 'barracks').slice(Math.max(1, Math.ceil(count(s) / BAL.needs.guards) - 1))) put(s, x.floor, 'park'); if (empty) { const f = s.silo.floors.find((x) => !x.open); f.open = true; } return touch(s); };

/** On the day of a raid: what is said to be ready is there in the evening with as many as was said, what is not is not, and the price is all it takes. */
function readyInTime(mornings) {
  const { wrong, must } = list(); let there = 0, late = 0, opened = 0, better = 0;
  for (const state of mornings) for (const empty of [true, false]) for (const shift of [0, 1]) {
    const s = filled(state, empty), raid = s.raids.coming, { day } = s.clock, [n] = empty ? emptyFloors(s) : [nextFloor(s)], at = `day ${day}, part ${shift}, ${empty ? 'an empty floor' : 'none empty'}`, g = again(s); g.runParts(shift - g.state.clock.shift); if (g.state.clock.shift !== shift || g.state.fight) continue;
    const list = steps(g.state, raid, fights.squadsBy(g.state, day)), one = list.find((x) => x.act.kind === 'barracks' && x.act.floor == null && !x.act.ordered), arm = list.find((x) => x.act.kind === 'armory'), evening = (2 - shift) / DAY;
    if (arm) must(arm.days > evening && arm.cost === priceOf(g.state, 'armory') + (empty ? 0 : floorCost(n, g.state)) && arm.all === arm.cost + BAL.gear.armor.price && /armor costs extra\./.test(arm.text), `${at}: an Armory for ${arm.cost}, ${arm.all} in all, in ${arm.days} days: ${arm.text}`);
    if (one) {
      must(one.days <= evening, `${at}: ready in ${one.days} days`);
      const t = again(g.state), had = t.state.stores.scrap, squadsNow = fights.squads(t.state).length; must(t.choose(build(t.state, n, 'barracks')), `${at}: it cannot be built`); must(had - t.state.stores.scrap === one.cost, `${at}: ${one.cost} was said, and it took ${had - t.state.stores.scrap}`);
      if (one.days <= evening) { t.runParts(2 - shift); const q = fights.squads(t.state).find((x) => x.room.floor === n), h = gate.hold(t.state, raid).share, said = gate.hold(one.then, raid, one.from).share; if (empty) there++; else opened++; const heads = (x) => x.reduce((k, y) => k + y.who.length, 0); must(fights.squads(t.state).length === squadsNow + 1 && q && heads(fights.squads(t.state)) >= heads(one.from), `${at}: ${heads(fights.squads(t.state))} fighters in the evening, and ${heads(one.from)} were said`); /* whoever is free may fill up another squad first */ must(h > said - 0.02, `${at}: it was to make it ${said.toFixed(3)}, and it is ${h.toFixed(3)}`); } else late++;
    }
    const up = empty && list.find((x) => x.act.kind === 'barracks' && x.act.floor != null); if (up) { const t = again(g.state), said = gate.hold(up.then, raid, up.from).share; must(up.days <= evening && t.choose(raise(t.state, up.act.floor)), `${at}: ${up.what} is not ready`); t.runParts(2 - shift); better++; must(gate.hold(t.state, raid).share > said - 0.02, `${at}: ${up.what} was to make it ${said.toFixed(3)}, and it is ${gate.hold(t.state, raid).share.toFixed(3)}`); }
  }
  must(there >= 4 && opened >= 4 && better >= 3, `${there} in time, ${opened} on a floor to open, ${late} too late, ${better} made better`);
  // And the page itself offers it for this evening, on a morning with scrap and room and nothing better to be had.
  { const s = filled(mornings[0], true); s.silo.rooms[1].rank = 2; s.gate.spots = [null, null, null]; for (const q of fights.squads(s).slice(1)) for (const id of [...q.who]) apply(s, [{ type: 'UNPLACE', who: id }]); s.raids.coming.strength = Math.round(fights.doorStrength(touch(s), kindOf(s.raids.coming.enemy)).strength); const x = gate.whatHelps(touch(s)).find((h) => h.act.kind === 'barracks'); must(x && !x.late, `on the page: ${JSON.stringify(x)}`); }
  none(wrong, 'a Barracks ordered on the morning of a raid is there in the evening, on a floor that is still sealed too, and never with fewer than was said; an Armory is not; and the price is all that is paid');
}

/** On the day itself nobody is told to buy a second one of what stands there while the other kind is best against those who come. */
function theRightThing(olds) {
  const { wrong, must } = list(); let seen = 0, second = 0;
  for (const { state } of olds) for (const [enemy, right, other] of [['slag_crews', 'trap', 'turret'], ['scrappers', 'turret', 'trap']]) for (const k of [0.3, 0.6, 1, 1.4, 2, 3]) for (const there of [other, right, 'bags']) {
    const s = calm(again(state).state); s.silo.rooms[1].rank = 2; s.gate.spots = [{ what: there, ready: 1, broken: false }, null, null]; s.met.spot = 1; s.stores.scrap = 5000; s.raids.count = Math.max(1, s.raids.count); s.raids.row = 4; s.raids.won = Math.max(12, s.raids.won); // so many that the next ones might get in
    if (there === other) for (const q of Object.values(s.squads)) q.gun = right === 'trap' ? 'magnetic' : 'autoguns'; // well armed against those of today: against the ones after, one more of what stands there would do more
    s.raids.coming = { from: 8, day: s.clock.day, enemy, count: 9, strength: Math.round(raids.usual(s) * k) }; touch(s);
    const x = gate.whatHelps(s).find((h) => h.act.kind === 'spot'), all = steps(s, null, fights.squadsBy(s, s.clock.day + R.every)).filter((y) => y.act.thing === right && gate.hold(y.then, null, y.from).share - gate.hold(s, null, fights.squadsBy(s, s.clock.day + R.every)).share >= 0.01);
    if (!x) continue; seen++; must(x.late, 'it is not there this evening'); must(there === right || !all.length || x.act.thing !== there, `${enemy}, with ${SPOTS[there].name} there: ${x.what}. ${x.text}`); if (x.act.thing === there) second++;
  }
  must(seen > 10, `only ${seen} seen`);
  none(wrong, `on the day of a raid a second one of the same is not offered while what is best against them is missing (${seen} offers, ${second} of the same)`);
}

/** At the door of another silo: with more fighters than can go, what is offered does what it says, and nothing that would change nothing. */
function helpsOutThere(olds) {
  const { wrong, must } = list(); let seen = 0, crowded = 0, more = 0;
  for (const { state } of olds) for (const rank of [1, 2, 3]) for (const own of [0, 1]) {
    const s = calm(again(state).state); s.stores.scrap = 9000; s.stats.most = Math.max(s.stats.most, 200); for (const x of SILOS) if (s.silos[x.id]) Object.assign(s.silos[x.id], { met: true, stance: 'enemy', taken: false });
    for (const r of rooms(s, 'barracks')) r.rank = rank; const free = everybody(s).filter((p) => canWork(p) && s.silo.rooms[p.room]?.type !== 'barracks'); for (const r of rooms(touch(s), 'barracks')) while (r.staff.length < placesIn(r) && free.length) apply(s, [{ type: 'UNPLACE', who: free[0].id }, { type: 'PLACE', who: free.shift().id, room: r.id }]);
    for (const q of Object.values(s.squads)) Object.assign(q, { gun: null, wear: null }); s.sets = { ...s.sets, armor: own, rifles: own }; touch(s); const heads = fights.squadsHome(s).reduce((n, q) => n + q.who.length, 0); if (heads > BAL.fight.most) crowded++;
    for (const { id, name } of SILOS) {
      const now = allOf(s, id); if (!now) continue;
      { const t = again(s).state, [n] = emptyFloors(t); if (rank === 1 && n && build(t, n, 'barracks').ok) { apply(t, build(t, n, 'barracks').actions); must(!whatHelpsThere(touch(t), id).some((x) => x.act.kind === 'barracks' && x.act.floor == null), `${name}: one more Barracks, while one is being built`); } }
      for (const x of whatHelpsThere(s, id)) {
        seen++; if (x.act.kind === 'barracks' && x.act.floor == null) { more++; must(/^One more squad to send\./.test(x.text), `${name}: ${x.text}`); } must(!/at the Gate/.test(x.text), `${name}: ${x.text}`);
        const a = gate.carryOut(s, x.act); if (!a?.ok) continue; const t = again(s).state; apply(t, structuredClone(a.actions)); if (x.act.make) { t.making = null; t.sets[x.act.set]++; apply(touch(t), gear.give(t, x.act.squad, x.act.set).actions); }
        const then = allOf(touch(t), id).share; must(then > now.share && Math.abs(then - x.share) < 1e-6, `${name}, ${heads} fighters: ${x.what} was to make it ${x.share.toFixed(3)}, and it goes from ${now.share.toFixed(3)} to ${then.toFixed(3)}`);
      }
    }
  }
  must(seen > 20 && crowded >= 2 && more, `${seen} seen, ${crowded} silos with too many to go, ${more} Barracks`);
  none(wrong, `what would help at the door of another silo does what it says, also with more fighters than can go (${seen} of them), and speaks of whom to send`);
}

// ----------------------------------------------------------- thousands of odd ones ---

/** A silo made odd in one way or several. */
function odd(s, rng) {
  const did = [], one = (p, what, change) => { if (rng.chance(p)) { did.push(what); change(); } }, all = everybody(s), guards = () => fights.squads(s).flatMap((q) => q.who);
  s.meta.difficulty = rng.pick(['calm', 'standard', 'standard', 'hard']); did.push(s.meta.difficulty);
  s.silo.rooms[1].rank = rng.int(1, 4); s.gate.spots = [0, 1, 2].map((n) => (n < G.spots[s.silo.rooms[1].rank - 1] && rng.chance(0.6) ? { what: rng.pick(Object.keys(SPOTS)), ready: s.clock.day + rng.int(0, 1), broken: rng.chance(0.15) } : null));
  s.stores.scrap = rng.pick([0, 3, 150, 9000]); s.raids.count = rng.pick([0, 1, 5]); s.raids.won = Math.min(s.raids.won, s.raids.count); s.raids.row = rng.int(0, s.raids.won); touch(s);
  one(0.12, 'everybody ill', () => { for (const p of all) if (!p.hurt) apply(s, [{ type: 'HURT', who: p.id, days: rng.int(1, 4), how: 'Ill.' }]); });
  one(0.12, 'half the guards ill', () => { for (const id of guards()) if (rng.chance(0.5)) apply(s, [{ type: 'HURT', who: id, days: 2, how: 'Ill.' }]); });
  one(0.1, 'no squads', () => { for (const id of guards()) apply(s, [{ type: 'UNPLACE', who: id }]); });
  one(0.15, 'all of them out', () => { const list = fights.squadsHome(touch(s)); if (!list.length) return; const who = list.flatMap((q) => q.who); s.trips = [{ id: s.nextTrip, squads: list.map((q) => q.id), who, silo: 17, left: s.clock.day, fightDay: s.clock.day + 1, back: s.clock.day + 2, fought: false, won: false, take: false, push: PUSH, strength: 40, enemy: 'watchmen', treasure: null, guests: 0, scrap: 5 }]; s.nextTrip++; for (const id of who) s.people[id].out = s.trips[0].id; });
  one(0.1, 'half of them gone', () => { for (const p of all.slice(0, all.length >> 1)) if (!p.out && !p.legend) apply(s, [{ type: 'LEAVE', who: p.id }]); });
  one(0.15, 'a Sheriff', () => { const x = rooms(s).find((r) => r.floor > 2 && !NEVER.includes(r.type) && !r.wrecked && !r.staff.some((id) => s.people[id].out)); if (!x || rooms(s, 'sheriff').length) return; put(s, x.floor, 'sheriff'); for (const p of all.filter((q) => s.people[q.id] && canWork(q) && !q.legend).slice(0, 5)) apply(s, [{ type: 'PLACE', who: p.id, room: x.id }]); });
  one(0.1, 'Hollis a friend', () => { if (!s.silos[17].taken) Object.assign(s.silos[17], { met: true, stance: 'friend', liking: 60 }); });
  one(0.2, 'much wrecked', () => { for (const x of fights.path(touch(s)).slice(0, 4)) apply(s, [{ type: 'RAIDED', from: null, floors: [x], spot: null, scrap: 0 }]); });
  one(0.3, 'well armed', () => { for (const q of Object.values(s.squads)) Object.assign(q, { gun: rng.pick([null, 'rifles']), wear: rng.pick([null, 'armor', 'bag']) }); s.sets.rifles = s.sets.armor = s.sets.bag = 99; s.won.rifles ??= 1; });
  touch(s);
  return did.join(', ');
}
const WAYS = ['hard', 'steady', 'cover', 'pulled', 'paid', 'auto', 'gone'];
function oddOnes(olds, times) {
  const { wrong, must } = list(), seen = {}; let checked = 0;
  for (let i = 0; i < times && wrong.length < 12; i++) {
    const rng = new Rng(7000 + i), { state, seed, day } = olds[i % olds.length], s = calm(again(state).state), how = odd(s, rng), way = WAYS[i % WAYS.length], name = `${i}: seed ${seed} day ${day}, ${how}, ${way}`;
    const from = rng.pick([null, 17, 8, 16, 5]), enemy = from ? SILOS.find((x) => x.id === from).sends : rng.pick(['rippers', 'hulks', 'shamblers', 'bloats', 'dust_runners', 'slag_crews']), kind = kindOf(enemy), strength = Math.max(1, Math.round((fights.doorStrength(s, kind).strength || 30) * rng.pick([0.2, 0.7, 1, 1.4, 4])));
    s.raids.coming = { from, day: s.clock.day, enemy, count: fights.headcount(enemy, strength), strength }; s.clock.shift = 2; s.clock.cycle = (s.clock.day - 1) * DAY + 2; touch(s);
    const strange = i % 10 ? null : new Set(checkState(s)); // what was made odd here is nobody's fault afterwards
    const say = raids.warning(s), h = gate.hold(s); must(say && !badWords(say.text).length && say.when === 'this evening', `${name}: ${say?.text}`);
    const came = raids.part(s); if (!must(came, `${name}: they did not come`)) continue; if (came.actions[0].type === 'RAIDS') { apply(s, came.actions); seen.back = (seen.back || 0) + 1; continue; }
    apply(s, [...came.actions, { type: 'WAIT', for: 'fight' }]); touch(s);
    if (way === 'gone') { for (const id of s.fight.who.filter((x) => !s.people[x].legend && rng.chance(0.6))) apply(s, [rng.chance(0.5) ? { type: 'DIE', who: id, cause: 'Old age' } : { type: 'LEAVE', who: id }]); touch(s); } // between the choice and the fight
    const f = s.fight, had = structuredClone(s), odds = fights.forecast(s, f, PUSH), here = fights.ourSide(s, f).who;
    if (way !== 'gone') must(Math.abs(odds.share - h.share) < 1e-9, `${name}: the Gate said ${h.share.toFixed(2)}, and it is ${odds.share.toFixed(2)}`);
    must(here.length || odds.share === 0, `${name}: nobody there, and ${odds.share}`);
    let out;
    if (way === 'paid') { s.stores.scrap = 99999; const a = raids.payOff(touch(s), f); if (a.ok) { apply(s, a.actions); touch(s); must(!s.fight && !s.wait && count(s) === count(had) && s.raids.row === had.raids.row, `${name}: paid, and`); seen.paid = (seen.paid || 0) + 1; } else must(a.why && !a.offer, `${name}: ${a.why}`); }
    if (s.fight) {
      let res = fights.resolve(s, f, PUSHES.some((p) => p.id === way) ? way : PUSH); const film = fights.script(s, f, res);
      must(here.length || !res.won, `${name}: won, and nobody was there`);
      if (i % 5 === 0) checkFilm(s, f, res, film, must, name);
      if (way === 'pulled') { const t = rng.float(0, film.length); res = fights.pullOut(s, f, res, film, t); if (i % 5 === 0) checkFilm(s, f, res, fights.pulled(s, f, res, film, t), must, name); }
      out = fights.settle(s, f, res); const want = JSON.stringify(out.actions); must(way !== 'auto' || JSON.stringify(fights.autoFight(s)) === want, `${name}: nobody watched, and it went another way`);
      apply(s, out.actions); touch(s); seen[res.how] = (seen[res.how] || 0) + 1; if (out.stop) seen.stopped = (seen.stopped || 0) + 1;
      const died = s.graves.length - had.graves.length, fresh = rooms(s).filter((x) => x.wrecked && !had.silo.rooms[x.id].wrecked);
      must(out.lines.length && out.lines.length <= 9 && out.lines.every((l) => l.text && !badWords(l.text).length), `${name}: ${out.lines.map((l) => l.text).join(' ')}`);
      must(res.won ? !fresh.length && !out.reason : out.reason && fresh.length <= Math.min(R.floors.badly, had.meta.difficulty === 'calm' ? 1 : 9) && !fresh.some((x) => NEVER.includes(x.type)), `${name}: ${out.reason} They wrecked ${fresh.map((x) => x.type)}`);
      for (const t of VITAL) must(!rooms(had, t).some((x) => inUse(had, x)) || rooms(s, t).some((x) => inUse(s, x)), `${name}: the last ${t} is wrecked`);
      const law = rooms(had, 'sheriff').find((x) => x.staff.length && inUse(had, x)); if (law && !fresh.every((x) => x.floor < law.floor)) must(!out.stop, `${name}: past the Sheriff who stopped them`);
      must((had.meta.difficulty !== 'calm' && had.raids.count) || !died, `${name}: ${died} died`); must(died <= BAL.fight.dead.badly[1] && s.graves.slice(had.graves.length).every((x) => / /.test(x.name) && x.cause), `${name}: ${died} died, ${s.graves.at(-1)?.cause}`);
      must(s.stores.scrap >= 0 && s.raids.next > s.clock.day && s.raids.count === had.raids.count + 1, `${name}: ${s.stores.scrap} scrap, the next on day ${s.raids.next}`);
      const m = gate.mendAll(s); must(m.ok || m.short || !m.floors.length, `${name}: ${m.why}`); if (m.floors.length || m.spots.length) { must(m.brings && !badWords(m.brings).length, `${name}: ${m.brings}`); s.stores.scrap = 1e5; apply(touch(s), gate.mendAll(s).actions); touch(s); must(!rooms(s).some((x) => x.wrecked), `${name}: mended, and it is not`); }
    }
    if (strange) { checked++; for (const t of checkState(s).filter((x) => !strange.has(x) && !/nothing to do, and jobs open|without a bed/.test(x))) must(false, `${name}: ${t}`); }
  }
  must(['won', 'little', 'badly', 'paid', 'stopped', 'back'].every((k) => seen[k] > (times < 500 ? 0 : 2)) && checked > times / 20, `${JSON.stringify(seen)}, ${checked} looked at closely`);
  none(wrong, `${times} odd silos went through a raid, fought, pulled back, paid or slept through, and each came out whole`);
}

/** What the bar says comes true: 200 raids for each of the four sentences, and inside each as often as it says. */
function comesTrue(olds) {
  const MANY = 1000; // with 200 a run of luck is enough to look like a bar that lies
  const { wrong, must } = list(), W = BAL.fight.words, bands = [[W.sure, Infinity], [W.likely, W.sure], [W.even, W.likely], [0.05, W.even]];
  for (const [lo, hi] of bands) {
    let won = 0, said = 0, n = 0, died = 0, feared = 0;
    for (let i = 0; n < MANY && i < MANY * 20; i++) {
      const rng = new Rng(i * 31 + Math.round(lo * 100)), s = calm(again(olds[i % olds.length].state).state), id = rng.pick(['scrappers', 'slag_crews', 'rippers', 'hulks']), k = rng.float(lo, Math.min(hi, 0.99)), us = fights.doorStrength(s, kindOf(id)).strength;
      const f = atGate(s, id, Math.max(1, Math.round(us * ((1 - k) / k) ** (1 / BAL.fight.steep))), { id: 5000 + i }), { chance, dies, costs, mayWon } = fights.forecast(s, f, PUSH); if (chance < lo || chance >= hi) continue;
      const r = fights.resolve(s, f, PUSH); n++; said += chance; feared += dies; if (r.won) won++; if (r.dead.length) { died++; must(costs.some((x) => /may die/.test(x)) || dies < BAL.fight.mayDie, 'somebody died, and nothing was said'); }
      // Both ends of it are said before, and whichever it is, it came to that.
      must(costs.length === (chance === 1 ? 1 : 2) && costs.every((t) => !badWords(t).length), costs.join(' ')); const say = costs[r.won ? 0 : 1], nums = (say.match(/\d+/g) || [0]).map(Number), low = /up to|maybe/i.test(say) ? 0 : nums[0], high = nums.at(-1);
      must(r.hurt.length >= low && r.hurt.length <= high && (!r.dead.length || /somebody may die/.test(say)) && (r.won || /somebody may die/.test(say)) && /^If /.test(say) === chance < 1 && (!r.won || mayWon || !r.dead.length), `"${say}" and ${r.hurt.length} were hurt, ${r.dead.length} died`);
      if (chance === 1) must(r.won, 'the bar was full, and they got in');
    }
    const p = said / n; must(n === MANY && Math.abs(won / n - p) < 3 * Math.sqrt((p * (1 - p)) / n) + 0.005, `from ${lo} to ${hi}: ${won} of ${n} were won, and it was to be ${(p * n).toFixed(0)}`);
    const d = feared / n; must(Math.abs(died / n - d) < 3 * Math.sqrt((d * (1 - d)) / n) + 0.03, `from ${lo} to ${hi}: somebody died in ${died} of ${n}, and it was to be ${(d * n).toFixed(0)}`);
  }
  // With nobody there the page says all of it before they are let in.
  for (let i = 0; i < 60; i++) {
    const s = calm(again(olds[i % olds.length].state).state), f = { ...atGate(s, ['scrappers', 'hulks'][i % 2], 40, { id: 9000 + i }), who: [] }; s.fight = f;
    const text = fights.wouldTake(s, f), out = fights.settle(s, f, fights.resolve(s, f, PUSH)), k = (type) => out.actions.filter((a) => a.type === type).length;
    must(text.includes(` ${out.scrap} scrap`) && /will die/.test(text) === k('DIE') > 0 && /will be hurt/.test(text) === k('HURT') > 0, `${text} It came to ${k('DIE')} dead and ${k('HURT')} hurt`);
  }
  none(wrong, `of ${MANY} raids in each of the four sentences as many are won as the bar said, and somebody dies as often as was said`);
}

// ------------------------------------------------------- everything on one evening ---

function allAtOnce(olds) {
  const { wrong, must } = list(), { state } = olds.at(-1);
  { // A squad is far away and gets there, and raiders are due: one after the other, and none of them is lost.
    const g = again(state), s = calm(g.state), [q] = fights.squadsHome(s), { day } = s.clock;
    s.trips = [{ id: s.nextTrip, squads: [q.id], who: [...q.who], silo: 17, left: day - 1, fightDay: day, back: day + 1, fought: false, won: false, take: false, push: PUSH, strength: 10, enemy: 'watchmen', treasure: null, guests: 0, scrap: 5, held: 0, coils: 0 }]; for (const id of q.who) s.people[id].out = s.nextTrip; s.nextTrip++;
    s.raids.coming = { from: 8, day, enemy: 'slag_crews', count: 4, strength: 30 }; s.raids.next = day; touch(s);
    const fought = []; for (let i = 0; i < 2 * DAY; i++) { g.runParts(1); if (s.fight) { fought.push(s.fight.where); if (s.fight.where === 'door') must(!s.fight.who.some((id) => q.who.includes(id)), 'whoever was far away was at the Gate as well'); } fight(g); must(!s.fight, 'a fight was left standing'); }
    must(fought.includes('door') && !s.trips.length && !s.raids.coming && s.raids.count === state.raids.count + 1, `they fought ${fought}, trips ${s.trips.length}, raiders ${JSON.stringify(s.raids.coming)}`);
    for (const t of checkState(s)) must(false, t);
  }
  // Whoever has become a friend since they set out turns back, whenever that was, and it counts as nothing.
  for (const at of [0, 2]) {
    const g = again(state), s = calm(g.state); s.raids.coming = { from: 8, day: s.clock.day + (at ? 0 : 1), enemy: 'slag_crews', count: 4, strength: 900 }; s.raids.next = s.raids.coming.day; Object.assign(s.silos[8], { liking: 60, stance: 'friend', met: true, taken: false }); touch(s);
    const { count: n, row } = s.raids; g.runParts(at ? 2 : DAY); must(!s.fight && !s.raids.coming && s.raids.count === n && s.raids.row === row && s.raids.next > s.clock.day + 3 && s.diary.at(-1).news.some((x) => /have turned back/.test(x.text)), `a friend came: ${JSON.stringify(s.raids)}`);
  }
  { // One line of news a day about them, the same words as everywhere, and it says who will not be back.
    const g = again(state), s = calm(g.state); s.gate.spots[0] = { what: 'watch', ready: 1, broken: false }; s.raids.next = s.clock.day + 2; const [q] = fights.squadsHome(s), said = [];
    for (let i = 0; i < 2 * DAY; i++) { g.runParts(1); if (i === DAY - 1) { s.trips = [{ id: 950, squads: [q.id], who: [...q.who], silo: 17, left: s.clock.day, fightDay: s.clock.day + 1, back: s.clock.day + 2, fought: true, won: false }]; for (const id of q.who) s.people[id].out = 950; touch(s); } }
    for (const d of s.diary.filter((x) => x.day > state.clock.day)) said.push(...d.news.filter((x) => /at the Gate (this|tomorrow) evening/.test(x.text)).map((x) => [d.day, x.text]));
    must(said.length === 2 && said[0][0] + 1 === said[1][0] && /tomorrow/.test(said[0][1]) && /this evening\. (Many weak ones|Strong ones, in armor|Big and strong)\. The .*will not be back by then\.$/.test(said[1][1]) && said[1][1].includes(said[0][1].match(/(Many weak ones|Strong ones, in armor|Big and strong)\./)[0]), JSON.stringify(said));
  }
  // Whoever is outside and counts for a raid is there when it comes, and nobody else of them; and the page says what the bar is about.
  for (const shift of [0, 1]) for (const evening of [0, 1, 2]) {
    const g = again(state), s = calm(g.state); run(g, shift); for (const p of everybody(s)) if (p.hurt) apply(s, [{ type: 'HEAL', who: p.id, by: 9 }]); must(gate.asks(touch(s)) === 'If raiders came now', `nobody is out: ${gate.asks(s)}`); s.silos[17].robbed = 0; const [q] = fights.squadsHome(touch(s)), a = send(s, [q.id], { silo: 17 }); if (!must(a.ok, `they cannot go: ${a.why}`)) continue;
    g.choose(a); must(gate.asks(s) === 'With everybody home', `somebody is out: ${gate.asks(s)}`);
    s.raids.coming = { from: 8, day: s.clock.day + evening, enemy: 'slag_crews', count: 4, strength: 30 }; s.raids.next = s.raids.coming.day; touch(s); must(gate.asks(s) === `Raiders from ${getSilo(8).name}, ${['this', 'tomorrow'][evening && 1]} evening`, gate.asks(s));
    const { day } = s.raids.coming, says = fights.homeBy(s, s.trips[0], day), counts = fights.squadsBy(s, day).some((x) => x.id === q.id); let there = null;
    for (let i = 0; i < 4 * DAY && there === null; i++) { g.runParts(1); if (s.fight?.where === 'door') there = s.fight.who.some((id) => q.who.includes(id)) || (says && q.who.every((id) => !s.people[id] || s.people[id].hurt)); else fight(g); } // or they are home, and in bed
    must(says === counts && there === (says && counts), `sent in part ${shift}, raiders in ${evening} days: home before them ${says}, counted ${counts}, at the Gate ${there}`);
  }
  { // What stands over the bar is true while fighters lie in bed, and the line below says how many and until when: the bar counts on them.
    const s = calm(again(state).state); for (const p of everybody(s)) p.hurt = 0; s.raids.next = s.clock.day + 9; touch(s); const [a, ...rest] = fights.squadsHome(s), other = everybody(s).find((p) => canWork(p) && p.room && roomOn(s, s.silo.rooms[p.room].floor).type !== 'barracks'), hurt = (id, days) => { apply(s, [{ type: 'HURT', who: id, days, how: 'Hurt.' }]); touch(s); }, says = () => `${gate.asks(s)} | ${gate.inBed(s)}`;
    must(says() === 'If raiders came now | ' && gate.asked(s) === 'If raiders came now.', says()); hurt(other.id, 3); must(says() === 'If raiders came now | ', `whoever is no fighter changes nothing: ${says()}`);
    hurt(a.who[0], 1); must(says() === 'With everybody up again | One of your fighters is in bed, and up again tomorrow.', says()); hurt(a.who[1], 1); must(says() === 'With everybody up again | Two of your fighters are in bed, and up again tomorrow.', says());
    hurt(a.who[2], 3); must(says() === 'With everybody up again | Three of your fighters are in bed, and all up again in 3 days.' && gate.asked(s) === says().replace(' |', '.'), says()); must(!badWords(gate.asked(s)).length, gate.asked(s));
    const all = again(s).state; for (const p of everybody(all)) if (p.hurt) apply(all, [{ type: 'HEAL', who: p.id, by: 9 }]); must(Math.abs(gate.hold(touch(all)).share - gate.hold(s).share) < 0.03, `with them up it is ${gate.hold(all).share.toFixed(3)}, and ${gate.hold(s).share.toFixed(3)} was said`);
    if (rest.length) { const q = rest[0]; s.trips = [{ id: 960, squads: [q.id], who: [...q.who], silo: 17, left: s.clock.day, fightDay: s.clock.day + 1, back: s.clock.day + 2, fought: true }]; for (const id of q.who) s.people[id].out = 960; touch(s); must(gate.asks(s) === 'With everybody home and up again', gate.asks(s));
      // And the bar means it: whoever was hurt out there counts as well, though the rest of their squad is not home yet.
      const later = s.raids.next, full = fights.squadsBy(s, later).find((x) => x.id === q.id).who.length, before = gate.hold(s).share; if (q.who.length > 1) { s.people[q.who[0]].out = null; hurt(q.who[0], 3); must(gate.asks(s) === 'With everybody home and up again' && fights.squadsBy(s, later).find((x) => x.id === q.id).who.length === full && Math.abs(gate.hold(s).share - before) < 0.03, `one of them hurt out there: ${gate.hold(s).share.toFixed(3)}, and it was ${before.toFixed(3)}`); s.people[q.who[0]].hurt = 0; } }
    s.raids.coming = { from: 8, day: s.clock.day, enemy: 'slag_crews', count: 4, strength: 30 }; touch(s); must(/ this evening\. Three of your fighters are in bed, and all up again in 3 days\.$/.test(gate.asked(s)), gate.asked(s));
  }
  { // Nobody on the way: with the gentle raid still to come it says what the bar counts on.
    const s = calm(again(state).state); s.raids.count = 3; must(gate.quiet(touch(s)) === 'Nobody is on the way.' && /before then\. What they wreck can be mended\.$/.test(gate.nothing(s)), `${gate.quiet(s)} ${gate.nothing(s)}`); s.raids.count = 0; must(gate.quiet(touch(s)) === 'The first ones only want scrap.', gate.quiet(s));
  }
  // What is said about them is so: only people wear armor.
  for (const e of Object.values(ENEMIES)) must(lineOf(e.id) === (e.kind === 'many' ? 'Many weak ones.' : e.human ? 'Strong ones, in armor.' : 'Big and strong.') && !/crew/i.test(e.name + e.one), `${e.name}: ${lineOf(e.id)}`);
  { // Whoever is up from bed before they come counts, and whoever is not does not.
    const s = calm(again(state).state); for (const p of everybody(s)) p.hurt = 0; touch(s); const whole = gate.hold(s).share, ids = fights.squadsHome(s).flatMap((q) => q.who); for (const id of ids) apply(s, [{ type: 'HURT', who: id, days: 2, how: 'Hurt.' }]);
    const at = (day) => { s.raids.next = s.clock.day + day; return gate.hold(touch(s)).share; }; must(Math.abs(at(4) - whole) < 1e-9 && at(1) === 0, `in bed for two days: ${at(1).toFixed(2)} tomorrow, ${at(4).toFixed(2)} in four days, and ${whole.toFixed(2)} before`);
  }
  none(wrong, 'a squad far away and raiders on one evening come one after the other; friends turn back; and there is one line of news a day about whoever comes');
}

/** Saved and opened again after every part of the day, through a raid that is lost and mended, it is the same silo. */
function savedAllTheWay(olds) {
  const { wrong, must } = list(), base = calm(again(olds.at(-1).state).state); base.raids.next = base.clock.day + 1; base.raids.row = 9; touch(base);
  const one = again(base); let two = again(base), fought = 0;
  for (let i = 0; i < 6 * DAY; i++) {
    one.runParts(1); two.runParts(1); two = again(two.state);
    for (const g of [one, two]) if (g.state.fight) { if (g === two) { two = again(two.state); must(two.state.wait === 'fight', 'the clock went on after a save'); } fight(g === two || g !== one ? two : one); fought++; }
    if (i % DAY === 3) for (const g of [one, two]) { const m = gate.mendAll(g.state); if (m.ok) g.choose(m); }
    const [a, b] = [one, two].map((g) => { const { rev, ...rest } = JSON.parse(JSON.stringify(g.state)); return JSON.stringify(rest); });
    if (!must(a === b, `part ${i}: it is another silo`)) break;
  }
  must(fought >= 2, 'nobody came');
  none(wrong, 'saved and opened at every step of a raid it is the same silo');
}

/** A legend goes to the place their story puts them, and stays there, unless the player says otherwise. */
function legendsGoHome(olds) {
  const { wrong, must } = list(), had = getLegend('stoker').place; getLegend('stoker').place = 'generator_hall'; let went = 0;
  for (const pin of [false, true]) {
    const g = again(olds.at(-1).state), s = calm(g.state), away = rooms(s).find((x) => x.type === 'recycling' && placesIn(x)), there = rooms(s).filter((x) => x.type === 'generator_hall' && inUse(s, x)); if (!must(away && there.length, 'no silo to try it in')) break;
    const id = away.staff[0], p = s.people[id]; Object.assign(p, { legend: 'stoker', talent: 'machines', stars: 4, pin }); touch(s); run(g, 4 * DAY);
    const at = s.silo.rooms[p.room]?.type; if (!pin && must(at === 'generator_hall', `the Stoker is at ${at}`)) went++; if (pin) must(at === 'recycling', `the player put the Stoker there, and now they are at ${at}`);
    let moves = 0, last = p.room; run(g, 6 * DAY, () => { if (p.room !== last) { moves++; last = p.room; } }); must(moves <= (pin ? 0 : 1), `they went from place to place ${moves} times`);
  }
  if (had) getLegend('stoker').place = had; else delete getLegend('stoker').place;
  none(wrong, 'a legend goes to the place their story puts them and stays, and whom the player placed is left where they are'); ok(went, 'and one of them did');
}

/** Everybody who can send raiders does, Hollis first, and creatures come in between. */
function whoComes() {
  const { wrong, must } = list(), from = [], kinds = { many: 0, tough: 0 }; let nobody = 0, n = 0;
  for (const seed of [61, 62]) { let last = 0; play(newSilo({ seed }), 80, 'sensible', (s) => { if (s.raids.coming && s.raids.count >= last) { last = s.raids.count + 1; n++; kinds[kindOf(s.raids.coming.enemy)]++; if (s.raids.coming.from) from.push(s.raids.coming.from); else nobody++; if (last === 1) must(s.raids.coming.from === 17, `the first come from ${s.raids.coming.from}`); must(s.raids.coming.count <= BAL.fight.countMost, `${s.raids.coming.count} of them`); } }); }
  // Never more of them than half of whoever lives there.
  { const s = again(ages([5], [40])[0].state).state; for (const x of SILOS) for (const strength of [30, 200, 900]) { calm(s); s.raids.count = 9; s.raids.won = 9; s.raids.next = s.clock.day; for (const y of SILOS) Object.assign(s.silos[y.id], { stance: y.id === x.id ? 'enemy' : 'friend', raided: 1, taken: false }); for (const p of everybody(s)) p.age = 30; s.raids.row = strength / 50; const a = raids.day(touch(s))?.actions[0].patch.coming; if (a?.from) must(a.count <= Math.max(2, livesIn(s, a.from) / 2), `${a.count} from ${a.from}, where ${livesIn(s, a.from)} live`); } }
  // Whoever comes alone is one, in every sentence there is about them.
  { const s = calm(again(ages([5], [40])[0].state).state); for (const enemy of Object.values(ENEMIES).filter((e) => e.unique)) { s.clock.shift = 2; s.raids.coming = { from: null, day: s.clock.day, enemy: enemy.id, count: fights.headcount(enemy.id, 200), strength: 200 }; const { story } = raids.part(touch(s)).actions[0].fight; must(/ is at the Gate\.$/.test(story) && / has turned back\.$/.test(raids.turnedBack(s.raids.coming)), story); } }
  must(raids.turnedBack({ from: 17, count: 9, enemy: 'scrappers' }) === 'Raiders from Hollis have turned back.', raids.turnedBack({ from: 17, count: 9, enemy: 'scrappers' }));
  must(new Set(from).size >= 4 && nobody >= 3 && kinds.many > n / 4 && kinds.tough > n / 4, `${n} raids, from silos ${from}, ${nobody} from nobody, ${JSON.stringify(kinds)}`);
  must(Object.keys(KINDS).join() === 'many,tough', 'there is another kind');
  none(wrong, 'Hollis comes first, then the others, with creatures in between, some Many and some Tough');
}

if (isMain(import.meta.url)) {
  const olds = ages([5, 6], [14, 28, 40]).sort((a, b) => a.day - b.day), mornings = onTheMorning([11, 12, 14, 18, 7, 8], 36);
  whenTheyCome(olds);
  whenTheyGetIn(olds.slice(1));
  theBar(olds);
  theDoor(olds);
  whoFights(olds);
  whatTheyCarry(olds);
  theFilm(olds);
  theReport(olds);
  whatWouldHelp(olds);
  readyInTime(mornings);
  theRightThing(olds);
  helpsOutThere(olds);
  comesTrue(olds);
  allAtOnce(olds);
  oddOnes(olds, Number(process.argv[2]) || 2000);
  savedAllTheWay(olds);
  legendsGoHome(olds);
  whoComes();
  finish();
}
