/**
 * crowd.mjs: whether people live a day the way people do. It follows everybody
 * in a silo, 16 ms at a time, at every speed, while homes are built and groups
 * come in, and holds that nobody jumps, stands in somebody else, in the wall of
 * the stair, in the air or in the dark. No browser.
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
import { citizensInView, doingNow } from '../src/render/citizens.js';
import { joined } from '../src/render/comings.js';
import { litLevel } from '../src/render/dayplan.js';
import { FEET } from '../src/render/spots.js';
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
    if (!bunk && Math.min(at.alpha, was.alpha) > 0.05) { most = Math.max(most, far); if (far > limit) jumps.push(`${say(it)} went ${far.toFixed(1)} from ${was.x.toFixed(0)}, ${was.y.toFixed(0)} to ${at.x.toFixed(0)}, ${at.y.toFixed(0)}`); }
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
    for (const q of by.get(w.n) || []) if (Math.abs(q.x - it.x) < 6 && Math.abs(q.y - it.y) < 6 && q.pose !== 'sleep') wrong.add(`${say(it)} is inside ${say(q)}`);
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
finish();
