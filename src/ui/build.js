/**
 * build.js: what to put on a level, and on which.
 *
 * It covers the lower half of the screen, so the silo stays in sight above it.
 * Whatever is picked stands there as a ghost (renderer.plan), and tapping
 * another empty level, up there or on its button, moves it. Each place says the
 * one thing that depends on where it goes. None of them is called the best.
 */
import { BAL } from '../config/balance.js';
import { catalogue, build, open as openMore, nextLevels, undo, bestLevels } from '../sim/build.js';
import { emptyLevels, roomOn } from '../sim/reckon.js';
import { firstCard } from '../sim/guide.js';
import { getRoom, aRoom } from '../data/rooms.js';
import { registerPanel, openPanel } from './nav.js';
import { el, closeSheets, topSheet, act, turns, price, emblem, note } from './kit.js';
import { ui, choose, would } from './ctx.js';
import { PICS, mainNumber } from './words.js';
import { soonText } from './today.js';
import { strip, above } from './strip.js';
import { gives, where, noWorkers } from './where.js';

const FEW = 5; // levels to choose from, before "All 12"
const cap = (t) => t[0].toUpperCase() + t.slice(1);
/** What each kind of place helps with: the bar it belongs to. */
const NEED = { residences: 'homes', hydroponics: 'food', water_reclaimer: 'water', generator_hall: 'power', barracks: 'safety' };

/** Every level something can go on now: the empty ones, and those being opened that nobody has chosen for yet. */
export function freeLevels(s) {
  const dig = s.silo.digging, cut = [];
  for (let n = dig?.floor; n <= dig?.to; n++) if (!dig.plans[n]) cut.push(n);
  return [...emptyLevels(s), ...cut];
}
const isCut = (s, n) => !!s.silo.digging && n >= s.silo.digging.floor && n <= s.silo.digging.to;
/** The level in the middle of what the player is looking at. */
const lookingAt = () => { const { from, to } = ui.renderer.visibleFloorRange(); return (from + to) / 2; };

/** `floor`: which level, or the nearest one to where they are looking. `type`: picked already, and then on a level that suits it: nobody would move into Homes next to a Generator. `helps`: kinds to mark, for the bar `need`. */
export const openBuild = (opts = {}) => openPanel('build', opts);

registerPanel('build', (sheet, opts) => {
  const s = ui.state, free = freeLevels(s), room = opts.floor && roomOn(s, opts.floor);
  if (!room && !free.includes(opts.floor)) { const at = opts.floor || lookingAt(); opts.floor = (opts.type ? bestLevels(s, opts.type) : [...free].sort((a, b) => Math.abs(a - at) - Math.abs(b - at) || a - b))[0] ?? null; }
  if (room && opts.type === room.type) opts.type = null;
  show(sheet, opts);
  const helps = opts.helps || firstCard(s)?.build || [], list = catalogue(s).filter((c) => !room || c.type !== room.type);
  // What would help comes first, then whatever can be built, then what is still to come.
  const order = (c) => (!c.open ? 2 : helps.includes(c.type) ? 0 : 1);
  return [
    top(s, sheet, opts, free, room),
    room ? note(`${room.name || `The ${getRoom(room.type).name}`} would go, and everything you put into ${getRoom(room.type).many ? 'them' : 'it'}.`, 'close') : null,
    ...list.sort((a, b) => order(a) - order(b)).map((c) => card(s, sheet, opts, c, helps.includes(c.type))),
    opts.floor ? foot(s, opts) : nowhere(s, sheet, opts),
  ];
}, {
  label: 'Build', full: false,
  // Tapping the silo behind it puts the choice there: an empty level, or one that would become something else.
  through: (n, opts) => { const s = ui.state, r = roomOn(s, n); if (freeLevels(s).includes(n) || (r && !getRoom(r.type).fixed)) pick(topSheet(), opts, { floor: n, x: null }); else closeSheets(); },
  onClose: () => { ui.renderer.plan = null; },
});

/** Something else is picked, or the same thing somewhere else. */
function pick(sheet, opts, what, say = '') { Object.assign(opts, what, { say }); sheet.refresh(); }

/** The ghost, the silo moved so that its level is in sight, and a place that came picked brought into view. */
function show(sheet, opts) {
  const { floor, type } = opts, at = floor || nextLevels(ui.state)[0];
  ui.renderer.plan = floor && type ? { type, floor } : null;
  queueMicrotask(() => { // once the sheet is on the page and has its height
    if (topSheet() !== sheet) return;
    if (at && opts.seen !== at) { opts.seen = at; above(at, { whole: true }); }
    if (type && opts.found !== type) sheet.node.querySelector('.kind.on')?.scrollIntoView({ block: 'nearest' });
    opts.found = type;
  });
}

// -------------------------------------------------------------- which level ---

/** The levels to choose from. With a level that has something on it, it is about that one first. */
function top(s, sheet, opts, free, room) {
  const at = opts.floor ?? 0, near = [...free].sort((a, b) => Math.abs(a - at) - Math.abs(b - at) || a - b), all = opts.all || free.length <= FEW + 1;
  const some = (all ? free : near.slice(0, FEW)).sort((a, b) => a - b);
  const one = (n) => el(`button.lvl-btn${isCut(s, n) ? '.cut' : ''}${opts.floor === n ? '.on' : ''}`, { type: 'button', dataset: { floor: String(n) }, 'aria-label': `Level ${n}${isCut(s, n) ? ', being opened' : ''}`, 'aria-pressed': opts.floor === n ? 'true' : 'false', onclick: () => pick(sheet, opts, { floor: n }) }, isCut(s, n) ? emblem('dig', 18) : null, el('span', String(n)));
  const row = el('div.lvl-row', { role: 'group', 'aria-label': 'Which level', onscroll: () => { opts.x = row.scrollLeft; } },
    room ? one(opts.floor) : null, some.map(one),
    all ? null : el('button.lvl-btn.more', { type: 'button', dataset: { act: 'all-levels' }, onclick: () => pick(sheet, opts, { all: true }) }, el('span', `All ${free.length}`)),
    opts.floor && !room ? moreButton(s, sheet, opts) : null);
  queueMicrotask(() => {
    if (!row.isConnected) return;
    if (opts.x == null) { const on = row.querySelector('.on'); opts.x = on ? Math.max(0, on.offsetLeft + on.offsetWidth - row.clientWidth) : 0; }
    row.scrollLeft = opts.x;
  });
  const cut = opts.floor && !room && isCut(s, opts.floor);
  return el('header.build-top', el('h2', !opts.floor ? 'Build' : room ? `Change level ${opts.floor}` : `Build on level ${opts.floor}`, cut ? el('small', 'being opened') : null), opts.floor ? (free.length || !room ? row : null) : note('Every level is in use. Tap one up there to change it, or open some more.'), opts.say ? note(opts.say, 'close') : null);
}

/** Three more, whenever the player likes. */
function moreButton(s, sheet, opts) {
  const a = openMore(s);
  if (!nextLevels(s).length) return null;
  return el(`button.lvl-btn.open${a.ok ? '' : '.off'}`, { type: 'button', dataset: { act: 'open-levels' }, 'aria-label': `Open ${nextLevels(s).length} more levels, for ${a.cost} scrap`, onclick: () => (a.ok ? more(sheet, opts) : pick(sheet, opts, {}, a.why)) },
    el('span', `${nextLevels(s).length} more`), price(a.cost));
}

/** The crew starts on the next levels, and there is something to choose for at once. */
function more(sheet, opts) {
  const s = ui.state, a = openMore(s), list = nextLevels(s);
  if (choose(a, { title: `Levels ${list[0]} to ${list.at(-1)} are being opened.`, line: `Open ${soonText(s.clock, BAL.silo.digParts)}.`, sound: 'excavate' })) pick(sheet, opts, { floor: opts.type ? null : list[0], x: null });
}

// --------------------------------------------------------------- which place ---

/** One kind of place: the whole of it as it would look, what it does, and what this level means for it. */
function card(s, sheet, opts, { type, open, at, price: cost, have }, helps) {
  const def = getRoom(type), w = open && opts.floor ? where(s, opts.floor, type) : null, on = open && opts.type === type, need = NEED[type] || opts.need, idle = open ? noWorkers(s, opts.floor || 0, type) : '';
  const inside = [
    strip(type),
    el('span.kind-name', el('b', def.name), have ? el('small', `You have ${have}`) : null, open ? cost ? price(cost) : el('span.price', 'Free') : el('span.kind-at', emblem('lock', 18), `At ${at} people`)),
    el('span.kind-line', gives(s, type)),
    w ? el(`span.kind-where${w.tone ? `.${w.tone}` : ''}`, emblem(w.icon, 20), el('span', w.text)) : null,
    idle ? el('span.kind-where', emblem('no_crew', 20), el('span', idle)) : null,
    helps && need ? el('span.kind-helps', { 'aria-label': 'This helps' }, emblem(PICS[need], 24)) : null,
  ];
  if (!open) return el('div.kind.shut', { dataset: { type } }, inside);
  return el(`button.kind${on ? '.on' : ''}${helps ? '.helps' : ''}`, { type: 'button', dataset: { type }, 'aria-pressed': on ? 'true' : 'false', onclick: () => pick(sheet, opts, { type: on ? null : type }) }, inside);
}

// ------------------------------------------------------------- the one button ---

function foot(s, opts) {
  const { floor, type } = opts;
  if (!type) return el('p.build-hint', 'Tap a place to see it there.');
  const a = build(s, floor, type), here = roomOn(s, floor), cut = isCut(s, floor);
  // In place of something else, what is lost by it is said as well as what is won.
  const about = [mainNumber(type), here && mainNumber(here.type)], moved = a.ok && !cut ? turns(would(a).filter((c) => about.includes(c.key)), mainNumber(type), 2) : [];
  return el('div.sheet-foot', act(here ? `Turn level ${floor} into ${aRoom(type)}` : `Build ${aRoom(type)} on level ${floor}`, {
    id: 'build', cost: a.cost, off: a.ok ? '' : a.why, sub: moved.length ? moved : cut ? 'They start as soon as the level is open.' : `Ready ${soonText(s.clock, BAL.silo.buildParts)}.`,
    onclick: () => {
      const now = ui.state, first = !now.guide.done; // the first minutes say what is next instead
      if (!choose(build(now, floor, type), { title: `${cap(aRoom(type))} on level ${floor}.`, line: cut ? 'They start as soon as the level is open.' : `Ready ${soonText(now.clock, BAL.silo.buildParts)}.`, sound: 'build', quiet: first, buttons: [['Undo', () => takeBack(floor)]], still: () => undo(ui.state, floor).ok })) return;
      closeSheets(true);
      ui.renderer.focusFloor(floor, false, BAL.feel.levelAt);
    },
  }));
}
/** Changed your mind: it is as it was, and the scrap is back. */
export const takeBack = (n) => { const a = undo(ui.state, n); return choose(a, { title: 'As it was.', line: a.back ? 'You have all the scrap back.' : '', sound: 'cancel' }); };

/** Every level is in use, so the thing to do is to open some more. */
function nowhere(s, sheet, opts) {
  const list = nextLevels(s), a = openMore(s);
  if (!list.length) return note('Every level of the silo has something on it. You can still turn one into something else.');
  return el('div.sheet-foot', act(`Open levels ${list[0]} to ${list.at(-1)}`, { id: 'open-levels', cost: a.cost, off: a.ok ? '' : a.why, sub: 'Then choose what goes on them.', onclick: () => more(sheet, opts) }));
}
