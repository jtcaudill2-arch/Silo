/**
 * dom.js — the only DOM helpers. No framework, no virtual DOM.
 *
 * Sheets are built again when the silo changes and swapped in where they differ
 * (ui/kit.js), so nothing on the screen can be out of date.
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

// ---------------------------------------------------- a line from the game --

const TOAST_MS = 3200;
const TOAST_HURRIED_MS = 1500; // while another is waiting behind it
let toastQueue = [];
let toastTimer = null;
let toastFrom = 0;

/** One line, briefly, about the game itself: a new version, a save that failed. Never about the silo. */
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
