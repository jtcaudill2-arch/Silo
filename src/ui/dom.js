/**
 * dom.js — the only DOM helpers. No framework, no virtual DOM.
 *
 * Panels are rebuilt wholesale on state change rather than diffed. At this
 * scale (a few hundred rows worst case) that is faster than any diffing we'd
 * write, and it removes an entire category of stale-view bug.
 */

import { BAL } from '../config/balance.js';
import { icon } from './icons.js';

/** el('div.row.tappable', {onclick}, children...) */
export function el(spec, props, ...children) {
  const [tagPart, ...classes] = String(spec).split('.');
  const tag = tagPart || 'div';
  const node = document.createElement(tag);
  if (classes.length) node.className = classes.join(' ');

  if (props && typeof props === 'object' && !(props instanceof Node) && !Array.isArray(props)) {
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class' || k === 'className') node.className = [node.className, v].filter(Boolean).join(' ');
      else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
      else if (k === 'dataset') Object.assign(node.dataset, v);
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
      else if (k === 'html') node.innerHTML = v;
      else if (k === 'text') node.textContent = v;
      else if (k in node && k !== 'list') node[k] = v;
      else node.setAttribute(k, v === true ? '' : v);
    }
  } else if (props !== undefined && props !== null) {
    children.unshift(props);
  }

  append(node, children);
  return node;
}

export function append(node, children) {
  for (const c of children.flat(4)) {
    if (c === null || c === undefined || c === false) continue;
    node.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
  return node;
}

// -------------------------------------------------------------- pictures --

const inked = new Set(); // names that already have a rule
let ink = null;

/**
 * One of the set in icons.js, for a menu. Each is written into the page once,
 * as the background of a class, so a copy is a single empty node: a panel full
 * of them is cheap to build twice a second. `shows` is what `same` reads.
 */
export function emblem(name, size = 24, cls = '') {
  const s = el(`i.icon.i-${name}`);
  if (!document.createElementNS) return s; // no page to draw on
  if (!inked.has(name)) {
    inked.add(name);
    ink ||= document.head.appendChild(document.createElement('style'));
    const art = icon(name, { size: 144 });
    art.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    // One rule at a time: adding text would make the browser read every icon again.
    ink.sheet.insertRule(`.i-${name}{background-image:url("data:image/svg+xml,${encodeURIComponent(art.outerHTML)}")}`, ink.sheet.cssRules.length);
  }
  if (cls) s.className += ` ${cls}`;
  s.style.width = `${size}px`;
  s.style.height = `${size}px`;
  s.setAttribute('aria-hidden', 'true');
  s.dataset.shows = `${name} ${size} ${cls}`;
  return s;
}

const drawn = new Map(); // key -> pictures already painted, to be hung again; most recently used last
let sweeping = false;
const canvases = (a) => (a.width ? [a] : [...a.querySelectorAll('canvas')]);
const bytes = (a) => canvases(a).reduce((n, c) => n + c.width * c.height * 4, 0);

/** Let go of the oldest pictures nobody is looking at, once there are more than a phone wants to hold. */
function sweep() {
  sweeping = false;
  let held = 0;
  for (const had of drawn.values()) for (const a of had) held += bytes(a);
  for (const [key, had] of drawn) {
    if (held <= BAL.render.menuPictureBytes) return;
    if (had.some((a) => a.isConnected)) continue;
    for (const a of had) { held -= bytes(a); for (const c of canvases(a)) c.width = c.height = 0; }
    drawn.delete(key);
  }
}

/**
 * A place for a picture that is dear to draw. Panels are built twice a second
 * and mostly thrown away, so nothing is painted until the place is on the page,
 * and a picture that has come off the page is used again. The key must name
 * everything the picture shows; `make()` returns the node.
 */
export function framed(key, cls, make) {
  const node = el('span' + (cls ? '.' + cls : ''));
  node.dataset.shows = key;
  queueMicrotask(() => {
    if (!node.isConnected) return;
    const had = drawn.get(key) || [];
    let art = had.find((a) => !a.isConnected && !canvases(a).some((c) => c.dataset.part));
    if (!art) {
      art = make();
      if (!art) return;
      had.push(art);
    }
    drawn.delete(key);
    drawn.set(key, had);
    if (!sweeping) { sweeping = true; setTimeout(sweep, 0); } // after everything on this panel is hung
    node.replaceChildren(art);
  });
  return node;
}

/**
 * Do two trees show the same thing? As isEqualNode, but a picture is compared
 * by what it is of, because a framed one is not there until it is hung.
 */
export function same(a, b) {
  if (a.nodeName !== b.nodeName) return false;
  if (a.nodeType === 3) return a.data === b.data;
  const shows = a.dataset?.shows;
  if (shows !== undefined && shows === b.dataset.shows) return a.getAttribute('class') === b.getAttribute('class');
  if (a.attributes.length !== b.attributes.length || a.childNodes.length !== b.childNodes.length) return false;
  for (const { name, value } of a.attributes) if (b.getAttribute(name) !== value) return false;
  for (let x = a.firstChild, y = b.firstChild; x; x = x.nextSibling, y = y.nextSibling) if (!same(x, y)) return false;
  return true;
}

export function $(sel, root = document) {
  return root.querySelector(sel);
}

// ------------------------------------------------------------ formatting --

/** Resource counters. Compact but never lossy at the scale it matters. */
export function fmt(n) {
  if (n === Infinity) return '∞';
  if (!Number.isFinite(n)) return '—';
  const a = Math.abs(n);
  if (a >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
  if (a >= 10_000) return Math.round(n / 1000) + 'k';
  if (a >= 1000) return (n / 1000).toFixed(1) + 'k';
  if (a >= 100) return String(Math.round(n));
  if (a >= 10) return n.toFixed(0);
  return n.toFixed(a < 1 && a > 0 ? 1 : 0);
}

/** Signed per-cycle deltas, always with an explicit sign. */
export function fmtDelta(n, digits = 1) {
  if (!Number.isFinite(n)) return '—';
  if (Math.abs(n) < 0.05) return '±0';
  const s = n > 0 ? '+' : '−';
  return s + Math.abs(n).toFixed(digits);
}

export function fmtPct(n) {
  return Math.round(n) + '%';
}

/** "3 days", "2 shifts" — used for build times and travel. */
export function fmtDuration(cycles) {
  if (cycles < 8) return `${Math.max(1, Math.round(cycles))} shift${cycles === 1 ? '' : 's'}`;
  const days = cycles / 8;
  return `${days < 10 ? days.toFixed(1) : Math.round(days)} day${days === 1 ? '' : 's'}`;
}

export function fmtAge(age) {
  return Math.floor(age);
}

/** Title-case a snake_case id for display. */
export function humanise(id) {
  return String(id)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

// -------------------------------------------------------------- fragments --

export function meter(value, max, cls = '') {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return el('div.meter' + (cls ? '.' + cls : ''), el('i', { style: { width: pct + '%' } }));
}

export function chip(text, cls = '') {
  return el('span.chip' + (cls ? '.' + cls : ''), text);
}

export function statTile(k, v, cls = '') {
  return el('div.stat-tile', el('div.k', k), el('div.v' + (cls ? '.' + cls : ''), v));
}

export function sectionLabel(text) {
  return el('div.section-label', text);
}

export function emptyState(text) {
  return el('div.empty', text);
}

/** A tappable list row with title / subtitle / value. */
export function row(opts) {
  const node = el(
    opts.onclick ? 'button.row.tappable' : 'div.row',
    { onclick: opts.onclick, type: opts.onclick ? 'button' : undefined, class: opts.class },
    el('div.row-main', el('div.row-title', opts.title), opts.sub ? el('div.row-sub', opts.sub) : null),
    opts.value !== undefined ? el('div.row-value', opts.value) : null,
    opts.onclick ? el('div.row-chevron', emblem('chevron', 16)) : null
  );
  return node;
}

export function button(label, opts = {}) {
  return el('button.btn' + (opts.class ? '.' + opts.class : ''), {
    type: 'button',
    onclick: opts.onclick,
    disabled: opts.disabled,
    title: opts.title,
  }, label);
}

// ------------------------------------------------------------ interaction --

let modalStack = [];

export function modal({ title, body, actions, onClose, wide }) {
  const root = document.getElementById('modal-root');
  const scrim = el('div.modal-scrim', { onclick: () => close() });
  const box = el(
    'div.modal',
    { style: wide ? { width: 'min(760px, calc(100vw - 24px))' } : null },
    el('div.modal-head', el('div.panel-title', title)),
    el('div.modal-body', body),
    actions && actions.length ? el('div.modal-foot', actions) : null
  );
  const wrap = el('div', scrim, box);
  root.appendChild(wrap);

  function close() {
    wrap.remove();
    modalStack = modalStack.filter((entry) => entry.wrap !== wrap);
    onClose?.();
  }
  // The stack carries the closer, not just the node. Popping the node alone
  // skipped onClose, so a dialog dismissed by key left its caller's cleanup
  // unrun — the crisis dialog, for one, restores the clock speed in there.
  modalStack.push({ wrap, close });
  // Focus the first control so keyboard users land inside the dialog.
  (box.querySelector('button, [tabindex]') || box).focus?.();
  return { close, node: box };
}

export function closeTopModal() {
  const top = modalStack[modalStack.length - 1];
  if (!top) return false;
  top.close();
  return true;
}

const TOAST_MS = 3200;
const TOAST_HURRIED_MS = 1500; // while another is waiting behind it
let toastQueue = [];
let toastTimer = null;
let toastFrom = 0;

/** One line, briefly. One at a time: a second waits its turn, a repeat is dropped. */
export function toast(text, kind = '', ms = TOAST_MS) {
  const root = document.getElementById('toast-root');
  if (root.firstChild?.textContent === text || toastQueue.some((t) => t.text === text)) return;
  toastQueue.push({ text, kind, ms });
  if (toastQueue.length > 3) toastQueue.shift();
  if (!root.firstChild) nextToast(root);
  else {
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => nextToast(root), Math.max(0, toastFrom + TOAST_HURRIED_MS - performance.now()));
  }
}

function nextToast(root) {
  clear(root);
  const t = toastQueue.shift();
  if (!t) return;
  root.append(el('div.toast' + (t.kind ? '.' + t.kind : ''), t.text));
  toastFrom = performance.now();
  toastTimer = setTimeout(() => nextToast(root), toastQueue.length ? TOAST_HURRIED_MS : t.ms);
}

/** Long-press / drag reorder for the power priority list. */
export function makeReorderable(listNode, onReorder) {
  let dragging = null;
  let startY = 0;
  let originIndex = 0;

  const handleDown = (e) => {
    const handle = e.target.closest('[data-reorder-handle]');
    if (!handle) return;
    const item = handle.closest('[data-reorder-item]');
    if (!item) return;
    e.preventDefault();
    dragging = item;
    originIndex = [...listNode.children].indexOf(item);
    startY = pointerY(e);
    item.classList.add('dragging');
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
  };

  const handleMove = (e) => {
    if (!dragging) return;
    e.preventDefault();
    const y = pointerY(e);
    const dy = y - startY;
    dragging.style.transform = `translateY(${dy}px)`;
    const siblings = [...listNode.children].filter((n) => n !== dragging);
    for (const sib of siblings) {
      const r = sib.getBoundingClientRect();
      const mid = r.top + r.height / 2;
      if (y > r.top && y < r.bottom) {
        const before = y < mid;
        listNode.insertBefore(dragging, before ? sib : sib.nextSibling);
        dragging.style.transform = '';
        startY = y;
        break;
      }
    }
  };

  const handleUp = () => {
    if (!dragging) return;
    dragging.style.transform = '';
    dragging.classList.remove('dragging');
    const newIndex = [...listNode.children].indexOf(dragging);
    dragging = null;
    window.removeEventListener('pointermove', handleMove);
    window.removeEventListener('pointerup', handleUp);
    window.removeEventListener('pointercancel', handleUp);
    if (newIndex !== originIndex) {
      onReorder([...listNode.children].map((n) => n.dataset.reorderItem));
    }
  };

  listNode.addEventListener('pointerdown', handleDown);
  return () => listNode.removeEventListener('pointerdown', handleDown);
}

function pointerY(e) {
  return e.touches ? e.touches[0].clientY : e.clientY;
}

export default { el, clear, fmt, fmtDelta, row, button, modal, toast };
