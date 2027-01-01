/**
 * kit.js: the few pieces every sheet is made of, and the one place sheets open.
 *
 * There is only ever one thing on the screen. Opening a sheet from another
 * keeps the first underneath, with an arrow to go back to it. The silo's clock
 * stands still while any of them is open.
 *
 *   openSheet(name, build, {full, still, through, onClose, label})
 *     build(sheet) gives the nodes to put in it, and is called again whenever
 *     the silo changes. It must not keep anything in the page: put what the
 *     player has picked in a variable outside it and call sheet.refresh().
 *     `through`: the silo above the sheet can still be moved about, and this is
 *     called with the floor that is tapped (ui/hands.js).
 */
import { BAL } from '../config/balance.js';
import { el, clear, emblem, framed, hears, same, takeOver } from './dom.js';
import { face } from './face.js';
import { roomPicture } from './pictures.js';
import { emit } from '../core/events.js';
import { move, worthSaying } from './words.js';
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
  // A tap on the silo behind a sheet puts the sheet away. One on a bar or a number at the top, which can still be read, goes on to its own page.
  root.addEventListener('click', (e) => {
    if (e.target !== root) return;
    const at = document.elementsFromPoint(e.clientX, e.clientY).map((x) => x.closest('.strip button, .need')).find(Boolean);
    if (closeSheets()) at?.click();
  });
}

export const topSheet = () => stack.at(-1) || null;
export const sheetOpen = (name = null) => (name ? stack.some((s) => s.name === name) : stack.length > 0);

export function openSheet(name, build, { full = false, still = false, through = null, onClose = null, label = '' } = {}) {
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
    name, node, body, full, still, through,
    /**
     * Draw it again, keeping the scroll and leaving alone whatever looks the same.
     * What is left alone does what a new one would do. So nothing that is pressed
     * may count on being the node it was made for: that is `e.currentTarget`.
     * One that cannot be drawn is shut: an empty page would hold the clock, with
     * nothing on it to press. Only one that has to be answered stays as it was.
     */
    refresh() {
      if (!node.isConnected) return;
      let next;
      try { next = el('div.sheet-body', build(sheet)); } catch (err) {
        console.error(`[page] ${name} could not be drawn:`, err);
        if (!still || !body.firstChild) sheet.close();
        return;
      }
      if (same(next, body)) { takeOver(body, next); return; }
      const y = body.scrollTop;
      const a = [...body.childNodes], b = [...next.childNodes];
      if (a.length === b.length) b.forEach((n, i) => { if (same(n, a[i])) takeOver(a[i], n); else a[i].replaceWith(n); });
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

/** Everything shut, back to the silo. A `still` sheet (a fight, what is new) has to be answered: what lies on it is shut, and it stays. */
export function closeSheets(force = false) {
  const first = force ? 0 : stack.findLastIndex((s) => s.still) + 1;
  if (first >= stack.length) return false;
  stack[first].close();
  return true;
}

function changed() {
  root.classList.toggle('on', stack.length > 0);
  root.classList.toggle('full', !!stack.at(-1)?.full);
  root.classList.toggle('still', !!stack.at(-1)?.still);
  root.classList.toggle('through', !!stack.at(-1)?.through);
  emit('sheet', stack.at(-1)?.name || null);
}

// ----------------------------------------------------------------- pieces ---

/** The top of a sheet: a name, one line about it, and maybe a picture or a figure. */
export function head(title, line = '', { pic = null, right = null, where = '' } = {}) {
  return el('header.sheet-head', pic, el('div.sheet-title', el('h2', title, where ? el('small', where) : null, right), line ? el('p', line) : null));
}

/** A small picture of a place: {type, rank, wrecked}. */
export const roomThumb = (room, cls = 'thumb', w = 72, h = 54) => framed(`thumb ${room.type} ${room.rank || 1} ${!!room.wrecked} ${w}`, cls, () => roomPicture(room.type, { w, h, level: room.rank || 1, dark: !!room.wrecked }));

/** What it costs: scrap, and coils where it takes any. */
export const price = (n, coils = 0, educated = 0) => (n || coils ? el('span.price', [['scrap', n], ['coil', coils], ['book', educated]].map(([icon, k]) => (k ? el('span', emblem(icon, 20), el('b', String(k))) : null))) : null);

/** "Food 36 → 66 people", in green or red. `changes` is from core/preview.js. */
export function turns(changes, first = null, n = 2) {
  return worthSaying(changes, first, n).map((c) => {
    const m = move(c);
    return m.word ? el(`span.turn${m.up ? '.up' : '.down'}`, m.word) : el(`span.turn${m.up ? '.up' : m.bad ? '.down' : ''}`, `${m.name} `, el('i', m.from), ' → ', el('b', m.to), m.unit);
  });
}

/**
 * The button that does something. One main one to a sheet.
 *   sub    a line under the label: what it will change, or what it costs
 *   cost, coils, educated   its price, and how many people who went to School it takes, each with its picture
 *   off    why it cannot be pressed. It is said on the button, and a tap only nods.
 */
export function act(text, { sub = null, off = '', cost = null, coils = 0, educated = 0, kind = 'main', onclick, id } = {}) {
  const b = el(`button.act.${kind}${off ? '.off' : ''}`, { type: 'button', dataset: id ? { act: id } : undefined, 'aria-disabled': off ? 'true' : undefined },
    el('span.act-top', el('span.act-label', text), price(cost, coils, educated)),
    off ? el('span.act-sub', off) : sub ? el('span.act-sub', sub) : null);
  hears(b, 'click', (e) => {
    if (off) { const at = e.currentTarget; at.classList.remove('nod'); void at.offsetWidth; at.classList.add('nod'); audio.play('cancel'); return; }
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
    faceOf(p, state, { small: true }), el('span.person-words', el('b', `${p.firstName} ${p.lastName}`, p.educated ? emblem('book', 17) : null), line ? el('span', line) : null),
    lit || value ? el('span.person-side', lit ? stars(p.stars) : null, value ? el(`span.person-value${good ? '.good' : ''}`, value) : null) : null);
}


/** Something more about it, and a tap on it leads there. */
export const way = (icon, text, go, id = icon) => el('button.way', { type: 'button', dataset: { act: id }, onclick: go }, emblem(icon, 28), el('span', text), emblem('chevron', 18));
/** The small things of a page, out of the way until somebody asks for them. `opts.more` is kept by the page. */
export const more = (sheet, opts, inside) => [el(`button.more-of${opts.more ? '.open' : ''}`, { type: 'button', dataset: { act: 'more' }, 'aria-expanded': opts.more ? 'true' : 'false', onclick: () => { opts.more = !opts.more; sheet.refresh(); if (opts.more) queueMicrotask(() => sheet.node.querySelector('.more-in')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })); } }, opts.more ? 'Less' : 'More', emblem('chevron', 16)), opts.more ? el('div.more-in', inside()) : null];

export const note = (text, tone = '') => el(`p.note${tone ? `.${tone}` : ''}`, text);
export const label = (text) => el('h3.label', text);
export const bar = (share, cls = '') => el(`div.bar${cls ? `.${cls}` : ''}`, { role: 'presentation' }, el('i', { style: { width: `${Math.round(Math.max(0, Math.min(1, share)) * 100)}%` } }));

/** How good somebody is at their one thing: five stars, some of them lit. `big` on a page of their own. */
export const stars = (n, { big = false } = {}) => el(`span.stars${big ? '.big' : ''}`, { role: 'img', 'aria-label': `${n} ${n === 1 ? 'star' : 'stars'}` }, Array.from({ length: 5 }, (_, i) => el(`i${i < n ? '.on' : ''}`)));

export { el, clear, emblem, framed, same, takeOver };
