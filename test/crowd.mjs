/**
 * crowd.mjs: whether people live a day the way people do. It follows everybody
 * in a silo, 16 ms at a time, at every speed, while homes are built and groups
 * come in, and holds that nobody jumps, stands in somebody else, in the wall of
 * the stair, in the air or in the dark; that they use the newest places, keep off
 * what stands at the Gate, run when raiders are inside, and go out and come home
 * by the big door when they are sent. No browser.
 *
 *   node test/crowd.mjs                       a silo it plays itself
 *   node test/crowd.mjs --silo=FILE           one of yours
 *   node test/crowd.mjs --follow=3            and what some of them did all day, in words
 */
import { readFileSync } from 'node:fs';
import { BAL } from '../src/config/balance.js';
import { createStore } from '../src/core/store.js';
import { registerCoreReducers } from '../src/core/reducers.js';
import { createNewGame } from '../src/core/newgame.js';
import { Game } from '../src/core/game.js';
import { on } from '../src/core/events.js';
import { build, open, bestLevels, raise, swap, isOpenTo } from '../src/sim/build.js';
import { squadsHome } from '../src/sim/fights.js';
import { send } from '../src/sim/outside.js';
import { waiting, welcome } from '../src/sim/groups.js';
import { letIn } from '../src/sim/lives.js';
import { needs } from '../src/sim/needs.js';
import { emptyLevels, roomOn, inUse } from '../src/sim/reckon.js';
import { CHOICES } from '../src/data/rooms.js';
import { adopt } from '../src/render/art.js';
import { atHatch, citizensInView, doingNow } from '../src/render/citizens.js';
import { joined } from '../src/render/comings.js';
import { litLevel } from '../src/render/dayplan.js';
import { FEET, RINGS, WATER } from '../src/render/spots.js';
import { startWalk, stopWalk, walkNow, timetable, foeAt } from '../src/render/walk.js';
import { lampsOn } from '../src/render/lit.js';
import { makeGroup } from '../src/sim/people.js';
import { streamFor } from '../src/core/rng.js';
import { ok, none, finish } from './harness.mjs';

adopt(JSON.parse(readFileSync(new URL('../assets/art.json', import.meta.url))));
registerCoreReducers();
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const R = BAL.render, C = R.crowd, FRAME = 16, MID = R.floorWidth / 2;
R.maxSpritesPerFrame = Infinity; // here every level is on the glass at once, which no phone has room for

// ---- somebody to play it -------------------------------------------------------
/** What is short first, then one of everything, then more homes. Whoever is at the Gate comes in. */
function play(game) {
  const s = () => game.state, have = (t) => Object.values(s().silo.rooms).some((r) => r.type === t);
  if (s().door) game.choose(letIn(s()));
  if (s().group && waiting(s()).now > 0) game.choose(welcome(s()));
  const want = [...needs(s()).filter((n) => n.level !== 'good').map((n) => n.build[0]), ...CHOICES.filter((t) => isOpenTo(s(), t) && !have(t)), 'residences'];
  for (const type of want.slice(0, 3)) { const n = bestLevels(s(), type)[0]; if (n) game.choose(build(s(), n, type)); }
  if (!emptyLevels(s()).length && !s().silo.digging) game.choose(open(s()));
  const plain = Object.values(s().silo.rooms).find((r) => inUse(s(), r) && raise(s(), r.floor).ok);
  if (plain) game.choose(raise(s(), plain.floor));
}
function silo() {
  if (arg('silo')) return new Game(createStore(JSON.parse(readFileSync(arg('silo')))), { auto: true });
  const game = new Game(createStore(createNewGame({ seed: 11, now: 1 })), { auto: true });
  for (let part = 0; part < 22 * 4; part++) { play(game); game.runParts(1); }
  return game;
}

// ---- somebody to watch it --------------------------------------------------------
/** As much of canvas.js as the crowd needs, with every level on the glass unless it is told otherwise. */
function glass(from = 1, to = BAL.silo.totalFloors) {
  return { time: 0, worldTime: 0, drawn: 0, moments: [], people: [], camY: (from - 1) * R.floorHeight, viewWorldH: () => (to - from + 1) * R.floorHeight, visibleFloorRange: () => ({ from, to }) };
}

const game = silo(), { state } = game, seen = { still: 0, stair: 0, frames: 0, talk: 0, cut: 0 };
game.loop.running = true; game.loop.schedule = () => {};
let ts = 0, cam = glass(), last = new Map(), jumps = [], wrong = new Set(), most = 0, watching = true;
game.onFrame((dt, simDt) => { cam.time += dt; cam.worldTime += simDt; });
on('action:JOIN', (a) => joined(cam, a));

const say = (it) => `${it.c.firstName} (${it.c.id}), ${it.pose}, ${it.w?.goal?.why} on level ${it.w?.goal?.n}, at ${it.x.toFixed(1)}, ${(it.y % R.floorHeight).toFixed(1)}`;
/** One frame, and how far everybody went in it. */
function frame(limit) {
  ts += FRAME;
  game.loop.frame(ts);
  const now = new Map(), list = cam.people = citizensInView(state, cam);
  for (const it of list) {
    if (!it.w) continue;
    const at = { x: it.x, y: it.y, alpha: it.alpha, lies: it.pose === 'sleep' }, was = last.get(it.c.id);
    now.set(it.c.id, at);
    if (!was) { if (watching && it.alpha > 0.1 && (it.w.steps ?? it.w.n) >= range().from && (it.w.steps ?? it.w.n) <= range().to) jumps.push(`${say(it)} came out of nowhere at ${it.x.toFixed(0)}, ${it.y.toFixed(0)}`); continue; }
    // Under the ceiling, whoever lies down or gets up has their feet below the bed: that once, half their height is not a jump.
    const far = Math.hypot(at.x - was.x, at.y - was.y), bunk = at.lies !== was.lies && at.x === was.x && far < R.personHeight * 0.55;
    // Fainter than a tenth nobody sees them, here as below: a small child who is carried fades out in one place and in again in another.
    if (!bunk && Math.min(at.alpha, was.alpha) > 0.1) { most = Math.max(most, far); if (far > limit) jumps.push(`${say(it)} went ${far.toFixed(1)} from ${was.x.toFixed(0)}, ${was.y.toFixed(0)} to ${at.x.toFixed(0)}, ${at.y.toFixed(0)}`); }
    if (Math.abs(at.alpha - was.alpha) > 0.1) jumps.push(`${say(it)} came or went at once`);
  }
  for (const [id, was] of last) if (!now.has(id) && was.alpha > 0.1 && (was.y / R.floorHeight + 1) >= range().from && was.y / R.floorHeight + 1 <= range().to + 1) jumps.push(`${state.people[id]?.firstName || 'somebody'} (${id}) was gone at once from ${was.x.toFixed(0)}, ${was.y.toFixed(0)}`);
  last = now;
  if (++seen.frames % 24 === 0) stand(list);
}
const range = () => cam.visibleFloorRange();

const inTheDark = new Map();
/** Where people are standing still: apart, on the floor, in the light, and not in the wall. */
function stand(list) {
  const by = new Map();
  for (const it of list) {
    const w = it.w;
    if (!w || it.alpha < 0.99) continue;
    if (w.steps != null) { seen.stair++; continue; }
    // The lamps have just failed: they have a moment to get up and go.
    const dark = w.still && !litLevel(state, w.n) ? (inTheDark.get(it.c.id) || 0) + 1 : 0;
    inTheDark.set(it.c.id, dark);
    if (dark > 3) wrong.add(`${say(it)} is in the dark on level ${w.n}`);
    if (!w.still || w.leaving) continue;
    seen.still++;
    if (w.goal?.at === 'cut') seen.cut++;
    if (['talk', 'listen', 'dance', 'chat', 'dine'].includes(it.pose)) seen.talk++;
    if (Math.abs(it.x - MID) < R.stairWidth / 2 + 4) wrong.add(`${say(it)} stands in the stair`);
    const up = (w.n - 1) * R.floorHeight + FEET - it.y;
    if (up > C.steps && it.pose !== 'sleep' && !(w.stop?.place || w.place)) wrong.add(`${say(it)} is ${up.toFixed(0)} off the floor`);
    for (const q of by.get(w.n) || []) if (Math.abs(q.x - it.x) < 6 && Math.abs(q.y - it.y) < 6 && q.pose !== 'sleep' && !it.under && !q.under) wrong.add(`${say(it)} is inside ${say(q)}`);
    (by.get(w.n) || by.set(w.n, []).get(w.n)).push(it);
  }
}

/** So many seconds of somebody watching at this speed. */
function watch(speed, seconds, each = null) {
  game.setSpeed(speed);
  // The quickest anybody can go: round and up the stair, at the speed life runs at.
  const life = Math.min(speed, BAL.time.lifeSpeed) || 0, limit = (Math.hypot(R.floorHeight, 2 * Math.PI * Math.max(...C.radius)) / C.quickest) * C.hurry * (FRAME / 1000) * life + 0.1;
  jumps = []; wrong.clear(); most = 0;
  for (let i = 0; i < (seconds * 1000) / FRAME; i++) { if (each && i % 500 === 0) each(); frame(limit); }
  return limit;
}

// ---- a day of it -------------------------------------------------------------------
console.log(`     ${Object.keys(state.people).length} people, ${state.silo.floors.filter((f) => f.open).length} levels, day ${state.clock.day}`);
frame(Infinity); // everybody finds their place
const some = arg('follow') ? citizensInView(state, cam).filter((_, i) => i % 29 === 3).slice(0, Number(arg('follow'))).map((it) => it.c) : [], diary = new Map(some.map((p) => [p, []]));
const note = () => { for (const [p, d] of diary) { const words = doingNow(state, p, cam); if (d.at(-1)?.[1] !== words) d.push([`${state.clock.shift}.${String(state.clock.tickOfCycle).padStart(2, '0')}`, words]); } };

let part = state.clock.cycle;
const busy = () => { if (state.clock.cycle !== part) { part = state.clock.cycle; play(game); } note(); };
const homes = () => { // some of them move house, whatever they are doing
  const free = Object.values(state.silo.rooms).filter((r) => r.type === 'residences' && inUse(state, r));
  Object.values(state.people).filter((p) => p.home != null && p.id % 9 === state.clock.cycle % 9).forEach((p, i) => game.store.dispatch({ type: 'HOME', who: p.id, floor: free[i % free.length].floor }));
};
const dig = () => { game.store.dispatch({ type: 'STORES', add: { scrap: 9999 } }); if (!state.silo.digging) game.choose(open(state)); };
const trouble = () => { // raiders, a death, people hurt, a squad out, and two levels changing places
  const rooms = Object.values(state.silo.rooms), all = Object.values(state.people), k = Math.floor(ts / 1000), go = (a) => game.store.dispatch(a);
  go({ type: 'ROOM', id: rooms[(k % (rooms.length - 1)) + 1].id, patch: { wrecked: true } });
  go({ type: 'HURT', who: all[k % all.length].id, days: 1 });
  if (k % 2) go({ type: 'DIE', who: all[(k * 7) % all.length].id, cause: 'It was their time.' });
  const squad = squadsHome(state)[0];
  if (squad) game.choose(send(state, [squad.id], { place: 'near' }));
  const [a, b] = rooms.filter((r) => inUse(state, r) && r.type !== 'airlock');
  if (a && b) game.choose(swap(state, a.floor, b.floor));
  if (k % 3 === 0) for (const r of rooms) if (r.wrecked) go({ type: 'ROOM', id: r.id, patch: { wrecked: false } });
};
for (const [name, speed, seconds, each] of [
  ['a whole day at the speed people live at', 1, 240, busy], ['half a minute at three times that', 3, 30, busy], ['and at eight', 8, 40, busy],
  ['back to one', 1, 30, null], ['a pause', 0, 1, null], ['and on, with people moving house', 1, 60, homes], ['quickly', 8, 40, homes],
  ['levels being cut open', 1, 100, dig], ['and more of them, quickly', 8, 30, dig],
  ['a bad day', 1, 90, trouble], ['and a bad one that goes by quickly', 8, 30, trouble],
]) {
  const limit = watch(speed, seconds, each);
  none(jumps, `${name}: nobody goes further than ${limit.toFixed(1)} in a frame (the most was ${most.toFixed(2)}, and a step is ${(C.stride / 2).toFixed(1)})`);
  none([...wrong], '  and nobody stands in the dark, in the air, in the stair or in somebody else');
}
for (const [p, d] of diary) console.log(`\n${p.firstName}, ${Math.floor(p.age)}\n  ${d.map(([t, w]) => `${t} ${w}`).join('\n  ')}`);

// ---- and it is a life -----------------------------------------------------------------
ok(seen.talk > seen.still * 0.1, 'people do things together', `${seen.talk} of ${seen.still}`);
ok(seen.stair / seen.frames * 24 > Object.keys(state.people).length * 0.04, 'and there are always some on the stair', (seen.stair / seen.frames * 24).toFixed(1));

ok(seen.cut, 'the crew goes down into the levels it is cutting', `${seen.cut}`);

// ---- the places of the raids update --------------------------------------------------------
{
  cam = glass(); last = new Map();
  const rooms = Object.values(state.silo.rooms), used = rooms.filter((r) => !['residences', 'airlock', 'cafeteria', 'park', 'generator_hall'].includes(r.type) && inUse(state, r)).slice(-7).sort((a, b) => b.staff.length - a.staff.length), at = {};
  ['station', 'pool', 'barracks', 'orchard', 'armory', 'laboratory', 'sheriff'].forEach((type, i) => { if (used[i]) Object.assign(used[i], { type, rank: 3, name: null }), (at[type] = used[i].floor); });
  rooms[0].rank = 4; // the best door, and one of each thing beside it
  state.gate.spots = ['turret', 'trap', 'bags'].map((what) => ({ what, broken: false, ready: 0 })); state.raids.coming = null;
  state.won = { ...state.won, orchard: 1, station: 1, laboratory: 1, pool: 1 }; state.group = null; state.rev++;
  for (const r of rooms) if (r.wrecked) game.store.dispatch({ type: 'ROOM', id: r.id, patch: { wrecked: false } });
  frame(Infinity);
  const poses = new Set(), inTheWay = new Set(), guards = new Set(), clothed = new Set(); let armed = 0, small = 0;
  const look = () => { for (const it of cam.people) { if (it.w?.n === at.pool || it.w?.goal?.why === 'patrol') poses.add(it.pose); if (it.w?.n === at.pool && it.w.still && it.w.place?.small) small++; if (it.w?.n === at.pool && it.w.steps == null && !it.behind && it.w.goal?.why === 'visit' && it.role !== 'swimmer' && it.x > WATER.from && it.x < WATER.to) clothed.add(say(it)); if (it.w?.goal?.why === 'guard' && it.w.still && it.w.n === 1) { guards.add(it.c.id); if (it.gun) armed++; } if (it.w?.still && it.w.n === 1 && Object.values(RINGS).some((x) => Math.abs(it.x - x) < 9)) inTheWay.add(say(it)); } };
  game.setSpeed(1); jumps = []; wrong.clear(); const slides = [];
  for (let i = 0; i < 9000; i++) { frame(4); if (i % 24 === 0) look(); }
  none(jumps.filter((j) => !/, (swim|climb|cheer|splash)/.test(j) || slides.push(j) > 1e9), 'in the Pool, the Orchard, the Station and the rest nobody jumps either');
  none([...wrong], '  or stands in the dark, in the air, in the stair or in somebody else');
  ok(poses.has('swim') && (poses.has('splash') || !small), `  there is somebody swimming${small ? ', and somebody small splashing about' : ''}`, [...poses].join(', '));
  none([...clothed], '  and nobody goes into the water in their clothes');
  none([...inTheWay], '  nobody stands in front of the Turret, the Shock trap or the Sandbags');
  ok(guards.size > 0 && armed > 0, '  a squad keeps watch beside them, with what it carries', `${guards.size} of them, armed ${armed} times`);

  // A train that brings some.
  const people = makeGroup(state, streamFor(state.meta.seed, 'group', 5), 5, { talentOf: () => 'growing', starsOf: () => 2, came: state.clock.day }), ids = new Set(people.map((p) => p.id)), first = new Map();
  game.store.dispatch({ type: 'GROUP', group: { id: 5, from: 'train', floor: 0, silo: 8, since: state.clock.cycle + 9, until: state.clock.cycle + 9, people } }); // `since` later on: with beds for them they would walk in by themselves before anybody has looked
  jumps = [];
  for (let i = 0; i < 4200; i++) { frame(4); for (const it of cam.people) if (ids.has(it.c.id) && !first.has(it.c.id) && it.alpha > 0.1) first.set(it.c.id, [it.w.n, it.x, i * FRAME]); }
  ok(first.size === 5 && [...first.values()].every(([n, x]) => n === at.station && x > MID), 'whoever comes by train gets off it at the Station', JSON.stringify([...first.values()]));
  ok(new Set([...first.values()].map((f) => f[2])).size === 5 && Math.min(...[...first.values()].map((f) => f[2])) > 4000, '  one after another, when it stands still');
  none(jumps.filter((j) => people.some((p) => j.startsWith(p.firstName))), '  and walks up to the Gate like anybody else');
  ok(cam.people.filter((p) => ids.has(p.c.id) && (p.w.n === 1 || p.w.steps != null)).length === 5, '  to be let in there');
  state.group = null; state.rev++;

  // Raiders inside. The state says wrecked before the first of them is through the door.
  for (let i = 0; i < 300; i++) frame(Infinity);
  const there = (n) => cam.people.filter((p) => p.w && p.w.steps == null && p.w.n === n && p.alpha > 0.5 && !p.c.hurt && p.c.age >= R.growing.stands).length;
  const floors = Object.values(state.silo.rooms).filter((r) => r.floor > 2 && r.floor < 13 && inUse(state, r)).map((r) => r.floor).sort((a, b) => there(b) - there(a)).slice(0, 3).sort((a, b) => a - b), late = [], was = floors.map(there);
  for (const n of floors) game.store.dispatch({ type: 'ROOM', id: String(n), patch: { wrecked: true } });
  ok(floors.every((n) => !lampsOn(state, roomOn(state, n))), 'levels they have wrecked are dark');
  let over = 0; startWalk({ who: 'scrappers', count: 9, floors, stop: null, silo: null }, () => over++);
  ok(walkNow()?.floors === floors && floors.every((n) => lampsOn(state, roomOn(state, n))), 'and lit again for as long as they have not been seen to get there');
  const { hits } = timetable(walkNow());
  for (let i = 0; i < 360; i++) { frame(Infinity); for (const [n, when] of hits) if (Math.abs(i * FRAME - when * 1000) < FRAME / 2) late.push(there(n)); }
  ok(was.reduce((a, b) => a + b) > 0 && late.reduce((a, b) => a + b, 0) < was.reduce((a, b) => a + b) * 0.35, 'our people have run before the raiders are there', `${was} on them, then ${late}`);
  stopWalk(); stopWalk();
  ok(over === 1 && !walkNow() && floors.every((n) => !lampsOn(state, roomOn(state, n))), 'it can be ended at any moment, and says so once');
  const odd = [];
  for (const plan of [{ count: 3, floors: [2] }, { count: 12, floors: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13] }, { count: 55, floors: [2, 3, 4, 5, 6, 7] }, { count: 6, floors: [], stop: null }, { count: 6, floors: [], stop: 9 }, { count: 9, floors: [3, 7, 12], stop: 15 }, { count: 2, floors: [20, 30, 45] }, { count: 4, floors: [3], stop: 41 }]) {
    const t = timetable(plan), is = JSON.stringify(plan);
    if (t.end < 6 || t.end > 12) odd.push(`${is} takes ${t.end.toFixed(1)} s`);
    if (plan.floors.some((n) => !(t.hits.get(n) < t.turn))) odd.push(`${is} does not get to them all`);
    for (const f of t.foes) for (let u = 0, had = null; u < t.end; u += 0.02) { const p = foeAt(f, u, t); if (p && had && Math.hypot(p.x - had.x, p.y - had.y) > 6 + Math.max(t.up, t.down) * R.floorHeight * 0.02 * 1.4) odd.push(`${is}: number ${f.i} jumps at ${u.toFixed(2)}`); had = p; }
  }
  none(odd, 'they come in, get to every level, and are gone in six to twelve seconds, however many levels it is');
}

// ---- through a small window ---------------------------------------------------------------
{ // out of sight they hurry, so whoever is on the glass has to be going at their own pace all the same
  cam = glass(4, 12); last = new Map(); frame(Infinity);
  const limit = watch(1, 30, busy);
  none(jumps, `nor through a window of nine levels: ${limit.toFixed(1)}`);
}
{ // and with less motion they are all there, standing still
  state.settings.reducedMotion = true; cam = glass(); last = new Map(); frame(Infinity);
  const before = new Map(cam.people.map((p) => [p.c.id, `${p.x},${p.y}`]));
  for (let i = 0; i < 300; i++) frame(Infinity);
  const moved = cam.people.filter((p) => p.w?.steps != null || (before.has(p.c.id) && before.get(p.c.id) !== `${p.x},${p.y}`)).length;
  const home = Object.values(state.people).filter((p) => p.out == null).length;
  ok(cam.people.length > home * 0.8 && moved < cam.people.length * 0.2, 'with less motion everybody is still there', `${cam.people.length} there of ${home}, ${moved} moved`);
}

// ---- squads that are sent out ------------------------------------------------------------------
{ // seen from the Gate, as somebody does who has just sent them
  state.settings.reducedMotion = false;
  const go = (a) => game.store.dispatch(a), crowd = () => cam.crowd, theirs = () => trip.who.map((id) => crowd().who.get(id)).filter(Boolean), inHall = () => theirs().filter((w) => !w.away && w.steps == null && w.n === 1 && w.alpha > 0.5);
  for (const r of Object.values(state.silo.rooms)) if (r.wrecked) go({ type: 'ROOM', id: r.id, patch: { wrecked: false } });
  for (const t of [...state.trips]) go({ type: 'TRIP_HOME', id: t.id });
  let trip = null; state.raids.coming = null; state.group = null; state.door = null; state.fight = null;
  const barracks = Object.values(state.silo.rooms).filter((r) => r.type !== 'airlock' && r.type !== 'residences' && inUse(state, r)).slice(0, 2), grown = Object.values(state.people).filter((p) => p.age >= 20 && !p.hurt && p.out == null && p.home).sort((a, b) => b.home - a.home).slice(0, 24);
  barracks.forEach((r, i) => { Object.assign(r, { type: 'barracks', rank: 3, name: null }); go({ type: 'SQUAD', id: r.id, patch: {} }); state.squads[r.id] ||= { name: `Squad ${i + 7}`, gun: null, wear: null }; for (const id of [...r.staff]) go({ type: 'UNPLACE', id }); });
  grown.forEach((p, i) => { for (const r of Object.values(state.silo.rooms)) r.staff = r.staff.filter((id) => id !== p.id); const r = barracks[i % 2]; r.staff.push(p.id); p.room = r.id; });
  state.rev++;
  const set = (patch = {}) => { const id = state.nextTrip, who = grown.filter((p) => state.people[p.id] && !p.hurt && barracks.some((r) => r.id === p.room)).map((p) => p.id); trip = { id, squads: barracks.map((r) => r.id), who, silo: 6, take: false, push: 'steady', left: state.clock.day, fightDay: state.clock.day + 500, back: state.clock.day + 500, fought: false, won: false, strength: 1, enemy: 'watchmen', treasure: 'orchard', guests: 0, scrap: 90, ...patch }; go({ type: 'TRIP', trip }); trip = state.trips.at(-1); };
  /** Until it is so, or for so many seconds; and what was seen on the way. */
  const until = (is, most, each) => { let i = 0; for (; i * FRAME < most * 1000 && !is(); i++) { frame(limit); each?.(); } return (i * FRAME) / 1000; };
  const calm = () => jumps.filter((j) => trip.who.some((id) => j.includes(`(${id})`))), upto = (speed) => { game.setSpeed(speed); jumps = []; wrong.clear(); };
  let limit = Infinity; cam = glass(1, 5); last = new Map(); game.setSpeed(1); for (let i = 0; i < 2400; i++) frame(Infinity);
  const limitAt = (speed) => 0.1 + (Math.hypot(R.floorHeight, 2 * Math.PI * Math.max(...C.radius)) / C.quickest) * C.hurry * (FRAME / 1000) * Math.min(speed, BAL.time.lifeSpeed) * 1.6;
  for (const speed of [1, 8]) {
    limit = limitAt(speed); upto(speed); set();
    let most = 0, early = 0, open = false, plain = 0;
    const took = until(() => theirs().every((w) => w.away), 60, () => {
      const here = inHall(), line = here.filter((w) => w.lined).length; most = Math.max(most, line);
      if (atHatch(cam)) open = true;
      if (theirs().some((w) => w.through) && !open) early++;
      for (const it of cam.people) if (it.w && trip.who.includes(it.c.id) && it.w.n === 1 && it.w.steps == null && it.role !== 'militia') plain++;
    });
    ok(theirs().every((w) => w.away) && took < (speed === 1 ? 40 : 25), `squads sent out ${speed === 1 ? 'on a quiet day' : 'when time goes quickly'} are all out in good time`, `${took.toFixed(0)} s for ${trip.who.length}`);
    ok(most >= trip.who.length * 0.7 && open && !early, '  they stand in a line before the big door, and it opens when they are there', `${most} of them in it`);
    ok(!plain, '  in what a squad wears', `${plain}`);
    none(calm(), '  and nobody jumps on the way');
    ok(crowd().outside.some((p) => p.out && p.c.out) && new Set(crowd().outside.map((p) => p.side)).size === 1, '  outside they all go the same way');
    const walk = until(() => !crowd().outside.length, 40); ok(walk > 1 && walk < 12, '  until they are out of sight', `${walk.toFixed(1)} s`); ok(!atHatch(cam), '  and the door is shut behind them');
    // Whoever loads it now finds them gone, and nobody in the hall.
    const other = glass(1, 5), loaded = citizensInView(state, other); ok(!loaded.some((it) => trip.who.includes(it.c.id)) && !other.crowd.outside.length, '  after loading they are out there, and not seen going once more');
    upto(speed); go({ type: 'TRIP_SET', id: trip.id, patch: { fought: true, won: true } }); go({ type: 'TRIP_HOME', id: trip.id });
    const loads = new Map(); let hall = 0;
    const home = until(() => theirs().every((w) => !w.away && !(w.wait > 0) && w.alpha > 0.9), 60, () => { for (const p of crowd().outside) if (!p.out) loads.set(p.c.id, p.holds || p.load); hall = Math.max(hall, inHall().length); });
    ok(theirs().every((w) => !w.away) && home < 30 && hall > 3, '  they come home by the hall', `${home.toFixed(0)} s, ${hall} in it at once`);
    const count = (what) => [...loads.values()].filter((x) => x === what).length; ok(count('tree') === 1 && count('sack') >= trip.who.length * 0.3 && count('bag') > 0, '  with a tree out of the Orchard, and sacks', JSON.stringify([...loads.values()]));
    none(calm(), '  and nobody jumps on the way home');
    for (let i = 0; i < 2400; i++) frame(Infinity);
  }
  // Halfway: it is loaded while they stand in the hall, and somebody of them dies before it is their turn.
  limit = Infinity; upto(1); set(); until(() => inHall().length > 5, 30);
  const [first, second] = [...crowd().marches.values()][0].line; go({ type: 'DIE', who: first.id, cause: 'It was their time.' });
  ok(until(() => theirs().every((w) => w.away || w.id === first.id), 60) < 40 && second.away, 'nobody waits for somebody who has died');
  go({ type: 'TRIP_HOME', id: trip.id }); for (let i = 0; i < 1500; i++) frame(Infinity);
  // Beaten: they bring only what they went with.
  set(); until(() => theirs().every((w) => w.away), 60); go({ type: 'TRIP_SET', id: trip.id, patch: { fought: true, won: false, treasure: null, scrap: 0 } }); go({ type: 'TRIP_HOME', id: trip.id }); frame(Infinity);
  ok(crowd().outside.length && crowd().outside.every((p) => p.load === 'bag' && !p.holds), 'whoever was beaten comes home with nothing but their own bag');
  for (let i = 0; i < 1500; i++) frame(Infinity);
  // With less motion they are gone, and back, and nobody is seen on the way.
  state.settings.reducedMotion = true; set(); for (let i = 0; i < 120; i++) frame(Infinity);
  ok(!cam.people.some((it) => trip.who.includes(it.c.id)) && !crowd().outside.length, 'with less motion they are simply gone');
  go({ type: 'TRIP_HOME', id: trip.id }); for (let i = 0; i < 120; i++) frame(Infinity);
  ok(theirs().every((w) => !w.away) && !crowd().outside.length, '  and simply back'); state.settings.reducedMotion = false;
}
finish();
