/**
 * levelActs.js: what can be done with a floor that has something on it: make it
 * a level better, from its page or with the arrow on the silo, turn it into
 * something else, let it change places with another one, and give it a name.
 */
import { BAL } from '../config/balance.js';
import { getRoom, titleOf, theRoom } from '../data/rooms.js';
import { NICE_NAMES } from '../data/levelNames.js';
import { crewOf, placesIn, roomOn, reckon } from '../sim/reckon.js';
import { raise, lower, raiseWords, swap, swapBack, swapBrings, swapsFor, rename } from '../sim/build.js';
import { helps } from '../sim/guide.js';
import { middleOf } from '../render/decks.js';
import { float } from '../render/fx.js';
import { el, openSheet, topSheet, closeSheets, head, act, emblem, note, way } from './kit.js';
import { ui, choose } from './ctx.js';
import { openLevel } from './level.js';
import { openBuild } from './build.js';
import { openCoils } from './needPages.js';
import { many, names } from './words.js';
import { strip, plate, above } from './strip.js';

const S = BAL.silo;

// ------------------------------------------------------- a level better ---

const RISES = { food: 'Feeds', water: 'Water for', power: 'Power', scrap: 'Scrap' };
/** One level better, at once. The floor itself shows what has come of it, and for a while it can be taken back. */
export function raiseNow(n) {
  const look = () => { const room = roomOn(ui.state, n), { makes, each } = getRoom(room.type); return { what: RISES[makes], makes: each ? Math.floor(reckon(ui.state).makes.get(room.id) || 0) : 0, free: placesIn(room) - crewOf(ui.state, room).length }; };
  const was = look(), a = raise(ui.state, n);
  if (!choose(a, { sound: 'upgrade', quiet: true, undo: () => lower(ui.state, a.raised) })) return false;
  closeSheets(true);
  const now = look(), { free } = now; // as it is, and not as it was promised: a place that stays dark has nothing to say
  if (now.makes > was.makes) float(BAL.render.floorWidth / 2, middleOf(n), `${now.what} ${was.makes} → ${now.makes}${free > was.free ? `\nand room for ${free === 1 ? 'one' : free} more at work` : ''}`, null, 'good', BAL.render.works.thanksAfter);
  return true;
}

/** Where more people who went to School come from: the School there is, or one to build. */
export function toSchool(s) {
  const at = Object.values(s.silo.rooms).find((x) => x.type === 'schoolhouse');
  return way('book', 'Children who live near a School grow up educated.', () => (at ? openLevel(at.floor) : openBuild({ type: 'schoolhouse' })));
}
/** What is missing, and the way to it, when that is not only some scrap. */
const wayTo = (s, a) => (a.coils > s.stores.coils ? way('coil', 'Coils come from raids you win and from the Workshop.', openCoils) : a.lacks ? toSchool(s) : null);

/** The button for the next level, and nothing at the last one. Gold only when it does something for somebody as things are now, and nobody has to be shown out first. */
export function better(s, room) {
  if (getRoom(room.type).fixed || room.type === 'residences' || room.rank >= S.ranks) return null;
  const a = raise(s, room.floor);
  return [act(raiseWords(room), { id: 'raise', cost: a.cost, coils: a.coils, educated: a.educated, kind: helps(s, room) && !s.silo.floors[room.floor - 1].thief ? 'main' : 'plain', off: a.ok ? '' : a.why, onclick: () => { const n = room.floor; if (raiseNow(n)) ui.renderer.focusFloor(n, false, BAL.feel.levelAt); } }), a.ok ? null : wayTo(s, a)];
}

// ------------------------------------------------------------ the small things ---

export function smallActs(room) {
  const one = (id, icon, text, onclick) => el('button.small-one', { type: 'button', dataset: { act: id }, onclick }, emblem(icon, 26), text);
  return el('div.small-acts', one('swap', 'swap', 'Swap places', () => openSwap(room.floor)), one('turn', 'refit', 'Turn into something else', () => openBuild({ floor: room.floor })), one('rename', 'pencil', 'Give it a name', () => openRename(room.floor)));
}

// -------------------------------------------------------------------- swapping ---

const FEW = 4;
/** Two floors change places at once, and the silo goes to where the first one is now. For a while it can be taken back. */
export function swapNow(n, k) {
  if (!choose(swap(ui.state, n, k), { sound: 'lift', quiet: true, undo: () => swapBack(ui.state, n, k) })) return;
  closeSheets(true); ui.renderer.focusFloor(k, false, BAL.feel.levelAt);
}
/** Which floor it changes places with: one of those that would help most, or any that is tapped in the silo. `to`: the one that comes picked. */
export function openSwap(n, to = null) {
  const opts = { to };
  const pick = (k) => { opts.to = k; above(k, { whole: true }); topSheet().refresh(); };
  const sheet = openSheet('swap', () => {
    const s = ui.state, room = roomOn(s, n);
    if (!room) return [head('It is gone')];
    const list = swapsFor(s, n), shown = list.slice(0, FEW), other = opts.to && !shown.some((x) => x.with === opts.to) ? list.find((x) => x.with === opts.to) || { with: opts.to, beds: 0 } : null;
    if (other) shown.splice(FEW - 1, 1, other);
    const a = opts.to && swap(s, n, opts.to);
    return [
      head(`Swap ${room.name || (getRoom(room.type).many ? 'these Homes' : theRoom(room))}`, opts.to ? '' : 'With which floor? Tap one, here or in the silo.'),
      el('div', shown.map(({ with: k, beds }) => { const x = roomOn(s, k); return el(`button.swap-row${opts.to === k ? '.on' : ''}`, { type: 'button', dataset: { floor: String(k) }, 'aria-pressed': opts.to === k ? 'true' : 'false', onclick: () => pick(k) }, plate(k), x ? strip(x.type, { rank: x.rank }) : strip('empty'), el('b', x ? titleOf(x) : 'Empty'), beds > 0 ? el('i.more-beds', `+${beds}`, emblem('bed', 18)) : null); })),
      a ? el('div.sheet-foot', brings(s, n, opts.to, a), act(`Swap floors ${Math.min(n, opts.to)} and ${Math.max(n, opts.to)}`, { id: 'swap', cost: a.cost, off: a.ok ? '' : a.why, onclick: () => swapNow(n, opts.to) })) : null,
    ];
  }, { label: 'Swap places', through: (k) => { if (swapsFor(ui.state, n).some((x) => x.with === k)) pick(k); }, onClose: () => { ui.renderer.choosing = false; } });
  ui.renderer.choosing = true; // the lamps of every floor: how many nice places reach it
  queueMicrotask(() => above(to || n, { whole: true }));
  return sheet;
}
/** What comes of it at home: Homes that would grow, and Homes that would go back. */
function brings(s, n, k, a) {
  const { homes, beds } = swapBrings(s, n, k), list = [...homes].sort((x, y) => x - y);
  if (a.warn) return note(a.warn, 'close');
  return list.length ? note(`The Homes on ${list.length > 1 ? 'floors' : 'floor'} ${names(list.map(String))} would grow${beds > 0 ? `: ${many(beds, 'more bed')}` : ''}.`.replace('bed.', 'beds.'), 'good') : note('It is all the same to the people at home.');
}

// ---------------------------------------------------------------------- a name ---

/** Small, and at the top, so the phone's keyboard does not cover it. */
export function openRename(n) {
  const room = roomOn(ui.state, n), was = room.name || '', kind = getRoom(room.type).name;
  let text = was;
  const save = () => { choose(rename(ui.state, n, text), { quiet: true }); topSheet()?.close(); };
  const field = el('input.name-field', { type: 'text', id: 'level-name', maxLength: BAL.meta.nameLength, value: was, placeholder: kind, autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'done', 'aria-label': 'Its name', oninput: () => { text = field.value; }, onkeydown: (e) => { if (e.key === 'Enter') save(); } });
  const ideas = NICE_NAMES[room.type] || [], some = Array.from({ length: Math.min(3, ideas.length) }, (_, i) => ideas[(n + i) % ideas.length]);
  const sheet = openSheet('rename', () => [
    head('What is it called?', `Floor ${n}`), field,
    some.length ? el('div.ideas', some.map((t) => el('button.idea', { type: 'button', onclick: () => { text = field.value = t; } }, t))) : null,
    el('div.level-pair', was ? act(`Just ${kind}`, { id: 'plain-name', kind: 'plain', onclick: () => { text = ''; save(); } }) : null, act('Call it that', { id: 'save-name', onclick: save })),
  ], { label: 'A name for it' });
  field.focus();
  return sheet;
}
