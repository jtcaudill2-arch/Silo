/**
 * cityParts.js — the pieces the room card, the refit sheet and the Levels
 * panel share: a floor drawn as six bays, what a change does, and a dialog
 * that keeps up with the silo while it is open.
 */

import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { on } from '../core/events.js';
import { underWork } from '../sim/economy.js';
import { some } from '../sim/build.js';
import { links } from '../sim/layout.js';
import { USES, headline } from '../sim/forecast.js';
import * as sprites from '../render/sprites.js';
import { el, modal, fmt, humanise } from './dom.js';

/** A piece of atlas art as a node, or nothing if the atlas never loaded. */
export function art(name, cls = '') {
  const c = sprites.frameCanvas(name, 1);
  if (!c) return null;
  c.className = 'city-art' + (cls ? ' ' + cls : '');
  c.setAttribute('aria-hidden', 'true');
  return c;
}

/**
 * One floor as the silo draws it. `mark` rings the bays in question; `ghost`
 * puts a room there that is not built yet: { type, slot, width, joins }.
 */
export function floorStrip(state, floorN, { mark, ghost, rooms, onpick } = {}) {
  const standing = rooms || roomsOn(state, floorN);
  const cells = [];
  for (let slot = 0; slot < BAL.silo.slotsPerFloor; slot++) {
    const g = ghost && slot >= ghost.slot && slot < ghost.slot + ghost.width ? ghost : null;
    const room = g || standing.find((r) => slot >= r.slot && slot < r.slot + r.width);
    const dark = !g && room && (room.found || !room.powered);
    const seam = room && slot > room.slot; // the same room carrying on
    const cell = el(
      'span.city-bay' + (room ? '' : '.bare') + (dark ? '.dark' : '') + (g ? '.ghost' : '') + (seam ? '.seam' : ''),
      room ? art(`room_${room.type}`) : null
    );
    if (mark && slot >= mark.slot && slot < mark.slot + mark.width) {
      cell.classList.add('mark');
      if (slot === mark.slot) cell.classList.add('mark-l');
      if (slot === mark.slot + mark.width - 1) cell.classList.add('mark-r');
    }
    cells.push(cell);
  }
  // The links the new room would make show with it, so the reason is visible.
  for (const l of ghost ? ghost.links || [] : rooms ? [] : links(state, floorN)) {
    cells[l.slot].appendChild(el('i.city-link' + (l.good ? '' : '.bad')));
  }
  return el('div.city-strip', { role: 'img', 'aria-label': stripLabel(floorN, standing), onclick: onpick }, cells);
}

function stripLabel(floorN, rooms) {
  return `Level ${floorN}: ` + (rooms.map((r) => getRoom(r.type)?.name).join(', ') || 'empty');
}

export function roomsOn(state, floorN) {
  const ids = [...new Set((state.silo.floors[floorN - 1]?.slots || []).filter((x) => x != null))];
  return ids.map((id) => state.silo.rooms[id]).filter(Boolean);
}

export const bays = (n) => `${n} bay${n === 1 ? '' : 's'}`;
export const people = (n) => (n === 1 ? '1 person' : `${n} people`);
export const shifts = (n) => `${n} shift${n === 1 ? '' : 's'}`;

const listed = (parts) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`);

/** "158 scrap, 12 parts", or what it costs and what comes back, said apart. */
export function costText(cost) {
  const of = (sign) => Object.entries(cost || {}).filter(([, v]) => v * sign > 0).map(([k, v]) => some(v * sign, k));
  const pay = of(1);
  const back = of(-1);
  if (!back.length) return pay.join(', ') || 'Free';
  return `${pay.length ? `Costs ${listed(pay)}, gives` : 'Gives'} back ${listed(back)}`;
}

const PLAIN = new Set(['beds', 'air', 'store', 'research', 'makes']);

/** A number the way the strip at the top would print it. */
export function amount(key, v) {
  if (key === 'store') return fmt(v);
  const s = String(Math.abs(Math.round(v * 10) / 10));
  if (PLAIN.has(key)) return (v < 0 ? '−' : '') + s;
  return s === '0' ? '0' : (v > 0 ? '+' : '−') + s;
}

/** What a change does, gains first and no loss left out: "Food +3.4 → +8.1". */
export function changeLines(changes, most = 3) {
  return headline(changes, most).map((c) =>
    el(
      'div.city-change' + (c.good ? '.good' : '.bad'),
      el('span.city-change-k', c.name),
      el('span.city-change-v', `${amount(c.key, c.from)} → ${amount(c.key, c.to)}`)
    )
  );
}

export const percent = (x) => (x > 0 ? '+' : '−') + Math.round(Math.abs(x) * 100) + '%';

/** The rooms next door that matter: what they do for it, and what it does for them. */
export function neighbourLines(f, short = false) {
  const line = (bad, text) => el('div.city-beside' + (bad ? '.bad' : ''), el('i.city-link' + (bad ? '.bad' : '')), el('span', text));
  return [
    ...f.beside.map((b) => line(b.bad, `Beside ${name(b.room)}: ${percent(b.amount)}${short ? '' : `, ${b.why}`}`)),
    // Two rooms that help each other are one line, not two.
    ...(f.helps || [])
      .filter((h) => !f.beside.some((b) => b.room.id === h.room.id))
      .map((h) => line(h.bad, `${name(h.room)} next door: ${percent(h.amount)}${short ? '' : `, ${h.why}`}`)),
  ];
}

/** What it does to the lights: its own, or somebody else's. `def` is the room going in, if one is. */
export function powerLine(f, def) {
  if (def?.consumes?.power > 0 && !f.lit) {
    const would = f.makes.filter((m) => m.value > 0).map((m) => `${amount('makes', m.value)} ${m.name.toLowerCase()}`).join(', ');
    return el('div.city-why', would ? `Would give ${would}, but there is no power for it.` : 'There is no power to run it.');
  }
  if (!f.darkens.length) return null;
  const first = `The ${name(f.darkens[0])}`;
  const rest = f.darkens.length - 1;
  return el('div.city-why', `${first}${rest ? ` and ${rest} more` : ''} would lose power.`);
}

export const name = (room) => getRoom(room.type)?.name || humanise(room.type);
export const useOf = (type) => USES[type] || null;

/** What state a room is in, in one sentence. */
export function status(state, room, posts) {
  const def = getRoom(room.type);
  if (room.found) return { tone: 'dark', text: room.locked ? 'Dark, and locked. Nobody can hide in it.' : 'Dark. Nobody has switched it on yet.' };
  if (underWork(state, room)) {
    return { tone: 'busy', text: `Being fitted out. Ready in ${shifts(room.buildingUntilCycle - state.clock.cycle)}.` };
  }
  if (room.breached || room.condition <= BAL.silo.condition.failAt) return { tone: 'bad', text: 'Wrecked. It does nothing until it is repaired.' };
  if (!room.powered && (def.consumes?.power || 0) > 0) return { tone: 'bad', text: 'No power reaches it, so it is doing nothing.' };
  if (room.condition < BAL.silo.condition.penaltyBelow) return { tone: 'bad', text: 'Worn out. It gives less the worse it gets.' };
  if (def.staff && !room.staff.length) return { tone: 'bad', text: 'Nobody works here, so it does nothing.' };
  if (def.staff && room.staff.length < posts) return { tone: 'warn', text: `${people(posts - room.staff.length)} short of a full crew.` };
  return { tone: 'good', text: def.staff ? 'Running with a full crew.' : 'In use.' };
}

/**
 * A dialog that redraws itself each shift and after every press, but only when
 * something in it changed, and without losing the reader's place.
 */
export function liveModal({ title, paint, cls, onClose }) {
  const body = el('div.city-body');
  const foot = el('div.city-foot');
  let closed = false;
  const handle = modal({
    title,
    body,
    actions: [foot],
    onClose: () => {
      closed = true;
      off();
      onClose?.();
    },
  });
  if (cls) handle.node.classList.add(...cls.split(' '));
  const redraw = () => {
    if (closed) return;
    const next = paint(api);
    if (!next) {
      handle.close();
      return;
    }
    swap(body, next.body);
    swap(foot, next.foot);
    if (next.title) handle.node.querySelector('.modal-head .panel-title').textContent = next.title;
  };
  const api = { redraw, close: () => handle.close(), node: handle.node };
  const off = on('cycle', redraw);
  redraw();
  return api;
}

function swap(host, children) {
  const next = host.cloneNode(false);
  for (const c of children.flat(3)) if (c) next.appendChild(c);
  if (next.isEqualNode(host)) return;
  const scroller = host.closest('.modal-body');
  const top = scroller?.scrollTop || 0;
  host.replaceChildren(...next.childNodes);
  if (scroller) scroller.scrollTop = top;
}

/**
 * The browser sends a click after a tap on the silo, and it lands on whatever
 * the tap just opened. This eats that one click.
 */
export function swallowNextClick() {
  const stop = (e) => {
    e.stopPropagation();
    e.preventDefault();
    off();
  };
  const off = () => window.removeEventListener('click', stop, true);
  window.addEventListener('click', stop, true);
  setTimeout(off, 350);
}

