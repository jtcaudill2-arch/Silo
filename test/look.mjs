/**
 * look.mjs: whether what is written on the levels is true. The signs, the strip
 * and the plan are held against the rules, in a silo played for some weeks. Then
 * that whatever a squad carries, whoever comes, every silo and every sign has a
 * look of its own, and that the dogs get about like dogs. What it all looks like
 * is for a person to judge. No browser.
 */
import { createStore } from '../src/core/store.js';
import { registerCoreReducers } from '../src/core/reducers.js';
import { createNewGame } from '../src/core/newgame.js';
import { Game } from '../src/core/game.js';
import { CHOICES, getRoom, titleOf } from '../src/data/rooms.js';
import { build, open, bestLevels, raise, isOpenTo, wouldReach } from '../src/sim/build.js';
import { waiting, welcome } from '../src/sim/groups.js';
import { letIn } from '../src/sim/lives.js';
import { needs } from '../src/sim/needs.js';
import { reckon, emptyLevels, bedsIn, inUse, isBusy, jobsAt } from '../src/sim/reckon.js';
import { comforts, homeWord } from '../src/sim/comfort.js';
import { said, FACES } from '../src/render/said.js';
import { stepPlan } from '../src/render/plan.js';
import { drawFigure, drawBust, OUTFITS, GUNS, POSES } from '../src/render/person.js';
import { foeLook, drawFoe } from '../src/render/foes.js';
import { bannerColour, drawBanner } from '../src/render/banners.js';
import { wishes, HOOKS, CLOTH } from '../src/render/gateHall.js';
import { placesIn } from '../src/render/spots.js';
import { drawFace } from '../src/render/portraits.js';
import { drawDogs, dogAt, DOGS } from '../src/render/pets.js';
import { CREATURES } from '../src/render/creatures.js';
import { citizensInView } from '../src/render/citizens.js';
import { adopt } from '../src/render/art.js';
import { lookOf } from '../src/render/look.js';
import { spotPrice, spotsOf } from '../src/sim/gate.js';
import { hasIcon, ICONS } from '../src/ui/icons.js';
import { ENEMIES, KINDS, kindOf } from '../src/data/enemies.js';
import { TREASURES, DOORS, SPOTS, GEAR, SETS, gunOf } from '../src/data/treasures.js';
import { SILOS } from '../src/data/silos.js';
import { BAL } from '../src/config/balance.js';
import { readFileSync } from 'node:fs';
import { ok, none, finish } from './harness.mjs';

registerCoreReducers();
const game = new Game(createStore(createNewGame({ seed: 7, now: 1 })), { auto: true }), s = () => game.state;
const wrong = { sign: [], strip: [], plan: [], faces: [] }, seen = new Set();

/** What is short first, then one of everything, then more homes. */
function play() {
  if (s().door) game.choose(letIn(s()));
  if (s().group && waiting(s()).now > 0) game.choose(welcome(s()));
  const have = (t) => Object.values(s().silo.rooms).some((r) => r.type === t);
  for (const type of [...needs(s()).filter((n) => n.level !== 'good').map((n) => n.build[0]), ...CHOICES.filter((t) => isOpenTo(s(), t) && !have(t)), 'residences'].slice(0, 3)) {
    const n = bestLevels(s(), type)[0];
    if (n) game.choose(build(s(), n, type));
  }
  if (!emptyLevels(s()).length && !s().silo.digging) game.choose(open(s()));
  const plain = Object.values(s().silo.rooms).find((r) => inUse(s(), r) && raise(s(), r.floor).ok);
  if (plain) game.choose(raise(s(), plain.floor));
}

/** Every level says what it is, and how it is there. */
function levels(day) {
  const all = said(s()), r = reckon(s());
  if (all.length !== s().silo.floors.length) wrong.sign.push(`day ${day}: ${all.length} levels are spoken for, of ${s().silo.floors.length}`);
  for (const l of all) {
    const floor = s().silo.floors[l.n - 1], room = s().silo.rooms[l.n], at = `day ${day}, level ${l.n}`;
    if (l.note) seen.add(l.note.kind);
    if (!floor.open) { if (!l.shut || l.note) wrong.sign.push(`${at} is shut and says ${JSON.stringify(l.note)}`); continue; }
    const name = !room ? '' : isBusy(s(), room) ? getRoom(room.type).name : titleOf(room);
    if (l.name !== name) wrong.sign.push(`${at} is called ${l.name}, not ${name}`);
    if (room && l.colour !== getRoom(room.type).color) wrong.strip.push(`${at} is ${l.colour} on the strip`);
    if (l.wrong !== !!l.note?.wrong) wrong.strip.push(`${at}: the strip and the sign do not agree`);
    if (l.empty !== (!room && !floor.lodgers)) wrong.sign.push(`${at} has a plus on it when it should not, or none`);
    if (l.note?.kind !== 'homes') continue;
    if (l.note.text !== `${r.living.get(room.id)?.length || 0} of ${bedsIn(room)}`) wrong.sign.push(`${at} says ${l.note.text}`);
    const live = r.living.get(room.id)?.length || 0; // nobody there, nobody to be happy or not
    if (l.note.face !== (live ? FACES[homeWord(comforts(s()).homes.get(room.id)?.value ?? 0)] : null)) wrong.faces.push(`${at} wears ${l.note.face}`);
  }
}

/** The plan marks the Homes the rules say it would reach, and no others, with the number the rules give. */
function plans(day) {
  for (const type of CHOICES) for (const floor of emptyLevels(s()).slice(0, 2)) {
    const cam = { plan: { type, floor }, targetY: 0, viewWorldH: () => 700, focusFloor() {} }, w = wouldReach(s(), floor, type);
    stepPlan(s(), cam, 16);
    const { marks, total, hear } = cam._plan.does, on = marks.map((m) => m.n).sort((a, b) => a - b).join(), by = [...new Set([...w.homes, ...w.noisy])].sort((a, b) => a - b).join();
    if (on !== by) wrong.plan.push(`day ${day}, a ${type} on ${floor}: marks on ${on || 'none'}, and the rules say ${by || 'none'}`);
    if (total !== w.near || hear !== w.hear) wrong.plan.push(`day ${day}, a ${type} on ${floor}: ${total} near and ${hear} hear it, and the rules say ${w.near} and ${w.hear}`);
    const live = marks.filter((m) => w.homes.includes(m.n)).reduce((n, m) => n + m.count, 0);
    if (live !== w.near) wrong.plan.push(`day ${day}, a ${type} on ${floor}: the hearts come to ${live}, and its name says ${w.near}`);
    if (marks.some((m) => m.face && !Object.values(FACES).includes(m.face))) wrong.faces.push(`day ${day}: the plan wears a face there is not`);
  }
}

for (let part = 0; part < 24 * 4; part++) {
  play();
  const day = s().clock.day;
  levels(day); // with what was just ordered still going up
  game.runParts(1);
  levels(day);
  if (part % 5 === 0) plans(day);
}

ok(s().silo.floors.filter((f) => f.open).length > 12, 'the silo grew enough to be worth reading', `${s().silo.floors.filter((f) => f.open).length} levels`);
ok(seen.has('homes') && seen.has('work'), 'homes and building work were both seen', [...seen].join());
none(wrong.sign, 'every level says what is on it');
none(wrong.faces, 'every face is how it is to live there');
none(wrong.strip, 'the strip has the colours of the places, and its dots are the signs that want looking at');
none(wrong.plan, 'the plan marks who the rules say it would reach, and how many');

// ---- a look of its own ------------------------------------------------------------
/** A canvas that only writes down what it was asked to do: enough to tell two drawings apart, or to see that there was one. */
function sheet() {
  const did = [], soft = { addColorStop() {} };
  const g = new Proxy({ did, canvas: { width: 800, height: 800 } }, {
    get: (o, k) => (k in o ? o[k] : k === 'getTransform' ? () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) : /^create/.test(String(k)) ? () => soft : k === 'measureText' ? () => ({ width: 10 }) : (...a) => { did.push(`${String(k)} ${a.map((x) => (typeof x === 'number' ? x.toFixed(2) : typeof x)).join()}`); }),
    set: (o, k, v) => { if (typeof v !== 'object') did.push(`${String(k)}=${v}`); return true; },
  });
  return g;
}
const drawing = (make) => { const g = sheet(); make(g); return g.did.join('\n'); };
const alike = (list) => list.filter(([, d], i) => list.findIndex((x) => x[1] === d) !== i).map(([id]) => id);
const grown = lookOf({ portraitSeed: 5, age: 34, gender: 'f' }), kid = lookOf({ portraitSeed: 5, age: 8, gender: 'f' }), WEARS = [null, 'armor', 'plate', 'bag', 'bags'], bad = [];
{
  const dressed = (look, wear, gun = null, action = 'idle') => drawing((g) => drawFigure(g, { look, role: 'militia', action, t: 1, seed: 1, size: 40, wear, gun }));
  none(alike(WEARS.map((w) => [w, dressed(grown, w)])), 'armor, plate, a bag and a doctor’s bag are four different drawings');
  none(alike(WEARS.map((w) => [w, drawing((g) => drawBust(g, { look: grown, role: 'militia', wear: w, size: 40 }, 40))])), 'and so they are on a face in a list');
  none(alike(['pipe', ...SETS].filter((x) => GEAR[x].slot === 'gun').map((x) => [x, dressed(grown, null, gunOf(x), 'fight')])), 'every gun is a drawing of its own, in the hand');
  none(WEARS.slice(1).filter((w) => dressed(kid, w) !== dressed(kid, null)), 'no child ever carries any of it');
  for (const action of Object.keys(POSES)) for (const w of WEARS) { const d = dressed(grown, w, 'service_rifle', action); if (/NaN|undefined/.test(d)) bad.push(`${action}, ${w}`); }
  none(bad, `it is all there in every one of ${Object.keys(POSES).length} poses`);

  const foes = Object.keys(ENEMIES), of = (id, silo) => [0, 1, 2, 3].map((i) => foeLook(id, i, { silo }));
  none(foes.filter((id) => of(id).some((f) => (f.beast ? !CREATURES[f.beast] : !(OUTFITS[f.role] || f.role === 'resident') || !GUNS[f.gun]))), 'everybody who comes is dressed and holds something, or is a creature');
  none(foes.filter((id) => of(id, 17).some((f) => !f.beast && f.band !== bannerColour(17)) || of(id, null).some((f) => f.band)), 'whoever a silo sent wears its color, and nobody else does');
  none(foes.filter((id) => of(id).some((f) => !f.beast && (kindOf(id) === 'tough' ? f.big <= 1.1 : f.big > 1))), 'Tough ones are bigger than ours, and Many are not');
  none(foes.filter((id) => drawing((g) => drawFoe(g, id, 0, { silo: 8, t: 1 })) === ''), 'and all of them can be drawn');

  const all = [...SILOS, { id: 'ours', name: 'ours' }];
  none(alike(all.map((x) => [x.name, bannerColour(x.id)])).concat(all.filter((x) => !bannerColour(x.id)).map((x) => x.name)), `${SILOS.length} silos and ours, ${all.length} colors`);
  const sign = (id) => drawing((g) => drawBanner(g, id, 0, 0, 24, 32)).replace(/(fill|stroke)Style=.*/g, '');
  none(alike(all.map((x) => [x.name, sign(x.id)])), 'and as many signs');
  none(all.filter((x) => /NaN/.test(drawing((g) => drawBanner(g, x.id, 0, 0, 24, 32, 1)).replace(/globalAlpha=.*/g, ''))).map((x) => x.name), '  that swing in the wind');

  // In the hall: one each, side by side, with nothing of the wall behind them and nothing in front.
  const [wide, high] = CLOTH, keep = { 'the big door': [70, 122, 0, 44], 'a lamp': [160, 170, 0, 9], 'the stair': [172, 212, 0, 44], 'the word WELCOME': [217, 249, 0, 13], 'the round window': [298, 326, 0, 26] };
  const hung = HOOKS.map(([x, y]) => [x - wide / 2, x + wide / 2, y, y + high]), meet = (a, b) => a[0] < b[1] && b[0] < a[1] && a[2] < b[3] && b[2] < a[3];
  ok(HOOKS.length >= SILOS.length, 'there is a hook at the Gate for every one of them');
  none(hung.flatMap((a, i) => [...hung.slice(i + 1).filter((b) => meet(a, b)).map((b) => `${a} and ${b}`), ...Object.entries(keep).filter(([, b]) => meet(a, b)).map(([name]) => `number ${i + 1} and ${name}`)]), '  and none of them hangs over another, or over what is on the wall');

  const icons = [...TREASURES, ...DOORS.filter(Boolean), ...Object.values(SPOTS), ...Object.values(GEAR)].map((x) => x.pic).concat(Object.keys(KINDS), CHOICES.map((t) => `room_${t}`));
  none(icons.filter((id) => !hasIcon(id)), 'everything that can be won, bought, carried or built has an icon');
  const takes = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 }, broken = [];
  for (const [id, svg] of Object.entries(ICONS)) for (const [, d] of svg.matchAll(/ d="([^"]*)"/g)) for (const [, k, rest] of d.matchAll(/([a-z])([^a-z]*)/gi)) { const n = (rest.match(/-?\d*\.?\d+/g) || []).length, w = takes[k.toUpperCase()]; if (w == null || (w ? !n || n % w : n)) broken.push(`${id}: ${k}${rest}`); }
  none(broken, 'no line of an icon breaks off half way');
  none(alike(['armor', 'plate', 'bag', 'bags', 'bags_sand', 'turret', 'trap', 'watch', 'many', 'tough', 'door_1', 'door_2', 'door_3', 'door_4', 'pipe', 'rifles', 'magnetic', 'autoguns'].map((id) => [id, ICONS[id]])), 'and no two of the raids share one');
}

// ---- what is drawn is what the rules say -----------------------------------------------
{
  const state = structuredClone(s()), dressed = (p) => drawing((g) => drawFace(g, p, 48, state));
  state.guide.done = true; state.raids.coming = null; state.raids.count = 0; state.met.spots = state.met.spot = false; state.gate.spots = state.gate.spots.map(() => ({ what: null })); state.silo.rooms[1].rank = 4; state.stores.scrap = 9999;
  ok(!wishes(state).length, 'until somebody has heard of raiders, a ring at the Gate is only paint');
  state.met.spots = true;
  const free = spotsOf(state).filter((x) => x.open && !x.what).length;
  ok(free > 0 && wishes(state).length === free, '  and once it has been said what can stand there, each empty one asks for it', `${wishes(state).length} of ${free}`);
  state.stores.scrap = spotPrice(state) - 1; ok(!wishes(state).length, '  but only when it can be paid for');
  const p = Object.values(state.people).find((x) => x.age > 20 && !x.legend), r = Object.values(state.silo.rooms).find((x) => x.type !== 'airlock');
  Object.assign(r, { type: 'barracks', staff: [p.id] }); Object.assign(p, { room: r.id, hurt: 0, out: null }); state.squads[r.id] = { name: 'x', gun: null, wear: null }; state.gear = { ...state.gear }; state.rev++;
  const plain = dressed(p); state.gear.plate = 1; state.squads[r.id].wear = 'plate'; state.rev++;
  ok(dressed(p) !== plain, 'a face in a squad wears what the squad wears');
}

// ---- four dogs ----------------------------------------------------------------------
{
  adopt(JSON.parse(readFileSync(new URL('../assets/art.json', import.meta.url))));
  const FRAME = 33, H = BAL.render.floorHeight, state = s(), jumps = [], air = [], did = new Set(), levels = new Set();
  none(alike(DOGS.map((d, i) => [d.name, i])).concat(DOGS.length === 4 && new Set(DOGS.map((d) => d.name)).size === 4 ? [] : ['their names']), 'four dogs, four names');
  const cam = { time: 0, worldTime: 0, drawn: 0, moments: [], people: [], camY: 0, scale: 2, dpr: 2, viewWorldH: () => 144 * H, visibleFloorRange: () => ({ from: 1, to: 144 }) };
  /** Where the four of them are drawn: what is moved to first after each `save` that is not inside another. */
  const where = () => {
    const at = []; let deep = 0, next = false;
    const does = { save() { next = ++deep === 1; }, restore() { deep--; }, translate(x, y) { if (next) at.push([x, y]); next = false; } }, soft = { addColorStop() {} };
    drawDogs(new Proxy({}, { get: (_, k) => does[k] || (/^create/.test(String(k)) ? () => soft : () => { next = false; }), set: () => true }), state, cam);
    return at;
  };
  ok(!where().length, 'nobody has a dog before they are won');
  state.won.dogs = state.clock.day;
  citizensInView(state, cam);
  let was = where(), text = JSON.stringify(state), most = 0;
  ok(was.length === 4 && was.every(([, y]) => y < H), 'on the day they come, they are at the Gate', JSON.stringify(was));
  for (let i = 0; i < 9000; i++) {
    if (i && i % 1500 === 0) { game.runParts(1); text = JSON.stringify(state); }
    cam.time += FRAME; cam.worldTime += FRAME; citizensInView(state, cam);
    const now = where();
    now.forEach(([x, y], d) => { const far = Math.hypot(x - was[d][0], y - was[d][1]); most = Math.max(most, far); if (far > 3.4) jumps.push(`${DOGS[d].name} went ${far.toFixed(1)} at once, from ${was[d].map((v) => v.toFixed(0))} to ${x.toFixed(0)}, ${y.toFixed(0)}, frame ${i}`); levels.add(Math.ceil(y / H)); if (x < 4 || x > 380) air.push(`${DOGS[d].name} at ${x}`); });
    if (i % 40 === 0) for (const [x, y] of now) { const at = dogAt(state, x, y - 4, cam); if (at) did.add(at.line); }
    was = now;
  }
  none(jumps, `in five minutes no dog is ever suddenly somewhere else (${most.toFixed(1)} at the most in a frame)`);
  none(air, 'or in the rock');
  ok(levels.size > 6 && did.size > 3, 'they get about, and do different things', `${levels.size} levels, ${[...did].join(' / ')}`);
  ok(JSON.stringify(state) === text, 'and the silo is not written to for any of it');
}
// ---- places to be ------------------------------------------------------------------
{ // whoever swims goes to and fro, and is under water when they pass somebody
  const both = [], near = (a, b) => Math.abs(a.x - b.x) < 6 && Math.abs(a.y - b.y) < 6;
  for (const type of ['airlock', ...CHOICES]) for (const rank of [1, 2, 3, 4]) {
    if (rank === 4 && type !== 'airlock') continue;
    const { work, visit, line, guard } = placesIn({ type, rank, floor: 1, stands: 'turret,trap,bags' }), all = [...(jobsAt(type, rank) ? work : []), ...visit, ...line, ...guard].filter((p) => p.a !== 'swim');
    all.forEach((a, i) => { for (const b of all.slice(i + 1)) if (near(a, b)) both.push(`${type} ${rank}: ${a.a} at ${a.x.toFixed(1)} and ${b.a} at ${b.x.toFixed(1)}`); });
  }
  none(both, 'no two places on a level are in the same spot');
}
finish();
