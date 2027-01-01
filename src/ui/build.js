/**
 * build.js: what to put on a floor, and on which.
 *
 * First a list of what there is, with one line each. Then, with one picked, a
 * small sheet, so that the silo stays in sight above it: the place stands there
 * as a ghost (renderer.plan), little lamps beside every floor say how many nice
 * places reach it, and a tap on another empty floor, up there or on its number,
 * moves it. Nothing is called the best, but the first floor offered is a good one.
 */
import { BAL } from '../config/balance.js';
import { catalogue, build, nextFloor, undo, floorFor, spareFloor, bestFloors, nextOpening, wouldReach } from '../sim/build.js';
import { emptyFloors, roomOn, coilsIn, isNear } from '../sim/reckon.js';
import { wouldGrow } from '../sim/places.js';
import { firstCard } from '../sim/guide.js';
import { needs, mostWanted } from '../sim/needs.js';
import { getRoom, aRoom } from '../data/rooms.js';
import { getTreasure } from '../data/treasures.js';
import { theSilo } from '../data/silos.js';
import { registerPanel, openPanel } from './nav.js';
import { el, closeSheets, topSheet, act, head, price, emblem, note } from './kit.js';
import { ui, choose } from './ctx.js';
import { PICS, many, names } from './words.js';
import { soonText } from './today.js';
import { strip, above, plate } from './strip.js';
import { gives, where, noWorkers } from './where.js';
import { bannerOf } from './otherSilo.js';

const NEW_DAYS = 3; // days in which a place that was won stands near the top
const FEW = 4; // floors to choose from: any other is tapped in the silo
const cap = (t) => t[0].toUpperCase() + t.slice(1);
/** What each kind of place helps with: the bar it belongs to. */
const NEED = { residences: 'homes', hydroponics: 'food', water_reclaimer: 'water', generator_hall: 'power', barracks: 'safety' };

/** Every floor something can go on now: the empty ones, and the next sealed one, which is opened for it. */
export const freeFloors = (s) => [...emptyFloors(s), ...(s.silo.digging || !nextFloor(s) ? [] : [nextFloor(s)])];

/** There is no floor left to open, once the crew is done with the one it is at. */
const allOpen = (s) => { const n = nextFloor(s); return !n || (n === BAL.silo.totalFloors && !!s.silo.digging); };
/** The floor it is offered on first. In a silo where every one has something on it that is the one that would be missed the least, or null when none should go. */
export const offer = (s, type) => floorFor(s, type) ?? (allOpen(s) ? spareFloor(s, type) : null);

/** `floor`: which one, or else one that suits what is picked. `type`: picked already. `helps`: kinds to mark, for the bar `need`. */
export const openBuild = (opts = {}) => openPanel('build', opts);

registerPanel('build', (sheet, opts) => {
  const s = ui.state, room = opts.floor && roomOn(s, opts.floor);
  opts.at ??= opts.floor || 0; // where they came from
  sheet.node.classList.toggle('picked', !!opts.type);
  if (room && opts.type === room.type) opts.type = null;
  if (opts.type && !room && !freeFloors(s).includes(opts.floor)) opts.floor = offer(s, opts.type);
  show(sheet, opts);
  return opts.type ? whereTo(s, sheet, opts, opts.floor && roomOn(s, opts.floor)) : what(s, sheet, opts, room);
}, {
  label: 'Build', full: false,
  // Tapping the silo behind it puts the choice there: an empty floor, or one that would become something else.
  through: (n, opts) => { const s = ui.state, r = roomOn(s, n); if (freeFloors(s).includes(n) || (r && opts.type && r.type !== opts.type && !getRoom(r.type).fixed)) { opts.floor = n; topSheet().refresh(); } else if (!opts.type) closeSheets(); },
  onClose: () => { ui.renderer.plan = null; },
});

/** What would help the bar that is red: not when it is on its way, or when nobody could work in one more. */
const lacking = (s) => mostWanted(s, needs(s).filter((n) => ['food', 'water', 'power', 'homes'].includes(n.id) && n.level === 'short' && !n.soon && !n.hands))?.build || [];

/** The ghost, and the silo moved so that its floor is in sight. */
function show(sheet, opts) {
  const { floor, type } = opts;
  ui.renderer.plan = floor && type ? { type, floor } : null;
  queueMicrotask(() => { // once the sheet is on the page and has its height
    if (topSheet() !== sheet || !type || !floor || opts.seen === `${floor} ${type}`) return;
    opts.seen = `${floor} ${type}`; above(floor, { whole: true });
  });
}

// ---------------------------------------------------------------- first: what ---

function what(s, sheet, opts, room) {
  const helps = opts.helps || firstCard(s)?.build || lacking(s), next = nextOpening(s), list = catalogue(s).filter((c) => c.open && !(room && c.type === room.type) && !(getRoom(c.type).one && c.have));
  // What would help comes first, then something just won and what Homes would grow for, then the rest.
  const at = new Map(list.map((c) => [c.type, opts.floor || offer(s, c.type)])), grows = new Set(list.filter((c) => at.get(c.type) && wouldGrow(s, at.get(c.type), c.type).length).map((c) => c.type)); // found once: in a full silo it takes a while
  const order = (c) => (c.type === opts.first ? 0 : helps.includes(c.type) ? 1 : justWon(s, c) ? 2 : grows.has(c.type) ? 3 : 4);
  const gone = room && coilsIn(room);
  return [
    head(room ? `Turn floor ${opts.floor} into` : opts.floor ? `Build on floor ${opts.floor}` : 'Build', room ? `${room.name || `The ${getRoom(room.type).name}`} would go.${gone ? ` You get ${many(gone, 'coil')} back.` : ''}` : dug(s, opts.floor)),
    el('div.kinds', list.sort((a, b) => order(a) - order(b)).map((c) => card(s, sheet, opts, c, at.get(c.type), helps.includes(c.type), grows.has(c.type)))),
    next ? el('p.kind-next', emblem('lock', 20), `At ${next.at} people: ${aRoom(next.type)}.`) : null,
  ];
}

/** Where they would all go, if that has to be dug first, or if there is nowhere left. */
const dug = (s, n = s.silo.digging ? null : nextFloor(s)) => (allOpen(s) && !emptyFloors(s).length ? 'Every floor has something on it, so it goes in place of something else.' : n && !emptyFloors(s).length && n === nextFloor(s) ? `Floor ${n} is opened for it. That is in the price.` : '');
/** Won a few days ago, and not built yet. */
const justWon = (s, { type, have }) => !have && s.clock.day - s.won[getRoom(type).opens] <= NEW_DAYS;
/** Whose drawings a place that was won is built from, beside their banner. */
function wonFrom(type, from) {
  const t = getTreasure(getRoom(type).opens);
  return t ? el('span.kind-from', bannerOf(t.silo, 20, 26), el('span', from || `From ${theSilo(t.silo)}.`)) : null;
}

/** One kind of place: a picture of it, what it does in one line, and what it costs. */
function card(s, sheet, opts, { type, price: own, from, have }, at, helps, grows) {
  const cost = at ? build(s, at, type).cost : own; // with every open floor taken it is for the next one as well
  const need = helps && !(isNear(type) && at && !wouldReach(s, at, type).near) && (NEED[type] || opts.need), idle = noWorkers(s, at || 0, type);
  return el(`button.kind${helps ? '.helps' : ''}`, { type: 'button', dataset: { type }, onclick: () => { opts.type = type; sheet.refresh(); } },
    strip(type),
    el('span.kind-name', el('b', getRoom(type).name), need ? el('small.kind-helps', emblem(PICS[need], 20), 'Needed') : grows ? el('small.kind-helps.good', emblem('bed', 20), 'Homes would grow') : null, cost ? price(cost) : el('span.price', 'Free')),
    el('span.kind-line', gives(s, type)),
    have ? null : wonFrom(type, from),
    idle ? el('span.kind-idle', emblem('no_crew', 20), idle) : null);
}

// --------------------------------------------------------------- then: where ---

function whereTo(s, sheet, opts, room) {
  const { floor, type } = opts, a = floor && build(s, floor, type), back = el('button.sheet-back', { type: 'button', 'aria-label': 'Back', dataset: { act: 'kinds' }, onclick: () => { opts.type = null; opts.floor = opts.at || null; sheet.refresh(); } }, emblem('back', 24));
  if (!a) return [head(getRoom(type).name), nowhere(s), back];
  const w = where(s, floor, type), grow = wouldGrow(s, floor, type);
  return [
    head(getRoom(type).name, room ? `In place of ${room.name || `the ${getRoom(room.type).name}`} on floor ${floor}${opts.at === floor ? '' : ', or of any other you tap in the silo'}.` : ''),
    room && (room.rank > 1 || coilsIn(room)) ? note(`${cap(aRoom(type))} starts at level 1, and level ${room.rank} of what is there is gone.${coilsIn(room) ? ` You get ${many(coilsIn(room), 'coil')} back.` : ''}`, 'close') : null,
    room ? null : floors(s, sheet, opts),
    el('div.comes', grow.length ? el('p.good', emblem('bed', 24), el('span', `The Homes on ${grow.length > 1 ? 'floors' : 'floor'} ${names(grow.map(String))} would grow.`)) : null, w ? el(`p${w.tone ? `.${w.tone}` : ''}`, emblem(w.icon, 24), el('span', w.text)) : null),
    a.warn ? note(a.warn, 'bad') : null,
    act(room ? `Turn it into ${aRoom(type)}` : a.opens ? `Open floor ${floor} and build ${aRoom(type)}` : `Build ${aRoom(type)} on floor ${floor}`, { id: 'build', cost: a.cost, kind: a.warn ? 'plain' : 'main', off: a.ok ? '' : a.why, onclick: () => buildNow(floor, type) }),
    back,
  ];
}

/** A few floors to choose from, good ones for this kind of place, and the next one down. */
function floors(s, sheet, opts) {
  const best = [...new Set([opts.floor, ...bestFloors(s, opts.type)])].filter((n) => freeFloors(s).includes(n)), next = s.silo.digging ? null : nextFloor(s), list = best.slice(0, FEW);
  if (next && !list.includes(next)) list.splice(FEW - 1, 1, next);
  return el('div.floors', { role: 'group', 'aria-label': 'Which floor' }, list.sort((a, b) => a - b).map((n) => el(`button.floor-pick${n === opts.floor ? '.on' : ''}`, { type: 'button', dataset: { floor: String(n) }, 'aria-pressed': n === opts.floor ? 'true' : 'false', 'aria-label': `Floor ${n}${n === next ? ', still sealed' : ''}`, onclick: () => { opts.floor = n; sheet.refresh(); } }, n === next ? emblem('dig', 18) : null, plate(n))), el('span', list.length > 1 ? 'or tap one in the silo' : 'or tap another floor in the silo, and it goes in place of that'));
}

/** It is begun at once, and for a while it can be taken back at the thumb, or from its page for as long as they are at it. */
export function buildNow(floor, type) {
  const s = ui.state, first = !s.guide.done; // the first minutes say what is next instead
  if (!choose(build(s, floor, type), { title: `${cap(aRoom(type))} on floor ${floor}.`, line: `Ready ${soonText(s.clock, BAL.silo.buildParts)}.`, sound: 'build', quiet: first, undo: first ? null : () => undo(ui.state, floor) })) return;
  closeSheets(true); ui.renderer.focusFloor(floor, false, BAL.feel.levelAt);
}

/** The crew is at work, and every floor that is open has something on it; or all of them have, and none should go without being asked. */
const nowhere = (s) => note(!allOpen(s) ? `The crew is still at work on floor ${s.silo.digging.floor}. After that there is room.` : 'Tap the floor in the silo that it should go in place of.');
