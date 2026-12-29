/**
 * look.mjs: whether what is written on the levels is true. The signs, the strip
 * and the plan are held against the rules, in a silo played for some weeks. What
 * they look like is for a person to judge. No browser.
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
import { reckon, emptyLevels, bedsIn, inUse, isBusy } from '../src/sim/reckon.js';
import { comforts, homeWord } from '../src/sim/comfort.js';
import { said, FACES } from '../src/render/said.js';
import { stepPlan } from '../src/render/plan.js';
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
    if (l.note.face !== FACES[homeWord(comforts(s()).homes.get(room.id)?.value ?? 0)]) wrong.faces.push(`${at} wears ${l.note.face}`);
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
finish();
