/**
 * kit.js: the few pieces every sheet is made of, and the one place sheets open.
 *
 * There is only ever one thing on the screen. Opening a sheet from another
 * keeps the first underneath, with an arrow to go back to it. The silo's clock
 * stands still while any of them is open.
 *
 *   openSheet(name, build, {full, onClose, onBack})
 *     build(sheet) gives the nodes to put in it, and is called again whenever
 *     the silo changes. It must not keep anything in the page: put what the
 *     player has picked in a variable outside it and call sheet.refresh().
 */
import { BAL } from '../config/balance.js';
import { el, clear, emblem, framed, same } from './dom.js';
import { face } from './face.js';
import { roomPicture } from './pictures.js';
import { emit } from '../core/events.js';
import { SUPPLIES } from '../data/rooms.js';
import { PICS, move, worthSaying, signed } from './words.js';
import { lookKey } from '../render/look.js';
import { citizenRole, isDead } from '../render/roles.js';
import * as audio from '../audio/audio.js';

let store = null;
let stack = [];
let root = null;

export function mountKit(theStore) {
  store = theStore;
  root = document.getElementById('sheet-root');
  store.subscribe(() => stack.at(-1)?.refresh());
  // A tap on the silo behind a sheet puts the sheet away.
  root.addEventListener('click', (e) => { if (e.target === root) closeSheets(); });
}

export const topSheet = () => stack.at(-1) || null;
export const sheetOpen = (name = null) => (name ? stack.some((s) => s.name === name) : stack.length > 0);

export function openSheet(name, build, { full = false, still = false, onClose = null, label = '' } = {}) {
  const was = stack.length;
  const node = el(`section.sheet${full ? '.full' : ''}.s-${name}`, { role: 'dialog', 'aria-modal': 'true', 'aria-label': label || name, tabindex: -1 });
  const body = el('div.sheet-body');
  // One that opens by itself may come up under a finger that meant something else.
  let deaf = 0;
  node.addEventListener('click', (e) => { if (e.detail && performance.now() < deaf) { e.stopPropagation(); e.preventDefault(); } }, true);
  const back = el('button.sheet-back', { type: 'button', 'aria-label': 'Back', onclick: () => sheet.close() }, emblem('back', 24));
  const shut = el('button.sheet-shut', { type: 'button', 'aria-label': 'Close', onclick: () => closeSheets() }, emblem('close', 24));
  if (was) node.append(back);
  if (!still) node.append(shut);
  node.append(body);

  const sheet = {
    name, node, body, full, still,
    /** Draw it again, keeping the scroll and leaving alone whatever has not changed. */
    refresh() {
      if (!node.isConnected) return;
      const next = el('div.sheet-body', build(sheet));
      if (same(next, body)) return;
      const y = body.scrollTop;
      const a = [...body.childNodes], b = [...next.childNodes];
      if (a.length === b.length) b.forEach((n, i) => { if (!same(n, a[i])) a[i].replaceWith(n); });
      else body.replaceChildren(...b);
      body.scrollTop = y;
    },
    close() {
      const i = stack.indexOf(sheet);
      if (i < 0) return;
      for (const s of stack.splice(i)) { s.node.remove(); s.onClose?.(); }
      const under = stack.at(-1);
      if (under) { under.node.hidden = false; under.refresh(); }
      changed();
    },
    onClose,
    /** Take no taps for a moment. */
    settle() { deaf = performance.now() + BAL.feel.strayMs; },
  };
  if (still) sheet.settle();
  if (stack.length) stack.at(-1).node.hidden = true;
  stack.push(sheet);
  root.append(node);
  sheet.refresh();
  node.focus?.({ preventScroll: true });
  changed();
  return sheet;
}

/** Everything shut, back to the silo. A `still` sheet (a fight, what is new) has to be answered. */
export function closeSheets(force = false) {
  if (!force && stack.at(-1)?.still) return false;
  if (!stack.length) return false;
  stack[0].close();
  return true;
}
export function backOne() { const s = stack.at(-1); if (!s || s.still) return false; s.close(); return true; }

function changed() {
  root.classList.toggle('on', stack.length > 0);
  root.classList.toggle('full', !!stack.at(-1)?.full);
  root.classList.toggle('still', !!stack.at(-1)?.still);
  emit('sheet', stack.at(-1)?.name || null);
}

// ----------------------------------------------------------------- pieces ---

/** The top of a sheet: a name, one line about it, and maybe a picture or a figure. */
export function head(title, line = '', { pic = null, right = null, where = '' } = {}) {
  return el('header.sheet-head', pic, el('div.sheet-title', el('h2', title, where ? el('small', where) : null, right), line ? el('p', line) : null));
}

/** A small picture of a room. */
export const roomThumb = (room, cls = 'thumb', w = 72, h = 54) => framed(`thumb ${room.type} ${room.rank || 1} ${room.lit !== false && !room.wrecked} ${w}`, cls, () => roomPicture(room.type, { w, h, width: Math.min(2, room.width || 1), level: room.rank || 1, dark: room.lit === false || !!room.wrecked }));

/** What it costs: {scrap: 40, power: 2} as pictures and numbers. */
export const price = (cost) => el('span.price', Object.entries(cost || {}).filter(([, n]) => n).map(([k, n]) => el('span', emblem(PICS[k] || k, 20), el('b', String(n)))));

/** What the player has not met yet is not mentioned, unless it is about to go wrong. */
const NEEDS = { beds: 'people', freeBeds: 'people', strength: 'squads', silos: 'world' };
export const known = (c) => { const k = c.key in PICS ? NEEDS[c.key] || c.key : c.key; return !(k in SUPPLIES || k in KNOWN) || store.state.shown[k] || Math.round(c.to) < 0; };
const KNOWN = { people: 1, squads: 1, world: 1 };

/** "Food −8 → +16 a day", in green or red. `changes` is from core/preview.js. */
export function turns(changes, first = null, n = 2) {
  return worthSaying(changes.filter((c) => c.key === first || known(c)), first, n).map((c) => {
    const m = move(c);
    return el(`span.turn${m.up ? '.up' : m.bad ? '.down' : ''}`, `${m.name} `, el('i', m.from), ' → ', el('b', m.to), m.unit);
  });
}

/**
 * The button that does something. One main one to a sheet.
 *   sub    a line under the label: what it will change, or what it costs
 *   off    why it cannot be pressed. It is said on the button, and a tap only nods.
 */
export function act(text, { sub = null, off = '', cost = null, kind = 'main', onclick, id } = {}) {
  const b = el(`button.act.${kind}${off ? '.off' : ''}`, { type: 'button', dataset: id ? { act: id } : undefined, 'aria-disabled': off ? 'true' : undefined },
    el('span.act-top', el('span.act-label', text), cost ? price(cost) : null),
    off ? el('span.act-sub', off) : sub ? el('span.act-sub', sub) : null);
  b.addEventListener('click', (e) => {
    if (off) { b.classList.remove('nod'); void b.offsetWidth; b.classList.add('nod'); audio.play('cancel'); return; }
    onclick?.(e);
  });
  return b;
}

/** Somebody's face as a button. `small`: one of many in a list, so it is painted no bigger than it is shown. */
export function faceOf(p, state, { cls = '', onclick, title, small = false } = {}) {
  const wears = isDead(p) ? 'dead' : citizenRole(p, state.silo.rooms[p.room]?.type); // a new job is new clothes, and so a new picture
  const pic = framed(`face ${lookKey(p)} ${wears} ${p.hurt ? 'h' : ''} ${small ? 's' : ''}`, 'face-pic', () => face(p, state, small ? 'berth-face' : ''));
  return el(onclick ? `button.face-btn${cls}` : `span.face-btn${cls}`, { type: onclick ? 'button' : undefined, onclick, 'aria-label': title || p.firstName }, pic);
}

/** A row with somebody in it: name and one line, and on the right their stars and what they would do. */
export function personRow(p, state, { line = '', value = null, good = false, onclick, picked = false } = {}) {
  const lit = p.age >= BAL.people.worksFrom && p.stars;
  return el(`button.person-row${picked ? '.picked' : ''}${p.legend ? '.famous' : ''}`, { type: 'button', onclick, 'aria-pressed': picked ? 'true' : undefined },
    faceOf(p, state, { small: true }), el('span.person-words', el('b', `${p.firstName} ${p.lastName}`), line ? el('span', line) : null),
    lit || value ? el('span.person-side', lit ? stars(p.stars) : null, value ? el(`span.person-value${good ? '.good' : ''}`, value) : null) : null);
}

/** A sum anybody can check: [{n, text}] and what it comes to. */
export function sum(parts, total, unit = '') {
  return el('div.sum', parts.map((p) => el('div.sum-row', { onclick: p.onclick, class: p.onclick ? 'tap' : undefined }, el('span', p.text), el(`b${p.n < 0 ? '.down' : ''}`, signed(p.n)))),
    el('div.sum-row.sum-total', el('span', 'So'), el(`b${total < 0 ? '.down' : '.up'}`, `${signed(total)}${unit}`)));
}

export const note = (text, tone = '') => el(`p.note${tone ? `.${tone}` : ''}`, text);
export const label = (text) => el('h3.label', text);
export const bar = (share, cls = '') => el(`div.bar${cls ? `.${cls}` : ''}`, { role: 'presentation' }, el('i', { style: { width: `${Math.round(Math.max(0, Math.min(1, share)) * 100)}%` } }));
/** How far up something is: ● ● ○ */
export const dots = (n, of) => el('span.dots', { 'aria-label': `${n} of ${of}` }, Array.from({ length: of }, (_, i) => el(`i${i < n ? '.on' : ''}`)));

/** How good somebody is at their one thing: five stars, some of them lit. `big` on a page of their own. */
export const stars = (n, { big = false } = {}) => el(`span.stars${big ? '.big' : ''}`, { role: 'img', 'aria-label': `${n} ${n === 1 ? 'star' : 'stars'}` }, Array.from({ length: 5 }, (_, i) => el(`i${i < n ? '.on' : ''}`)));

export { el, clear, emblem, framed, same };
