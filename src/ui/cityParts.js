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
import * as art from '../render/art.js';
import { lookOf } from '../render/look.js';
import { drawFigure } from '../render/person.js';
import { CREATURES } from '../render/creatures.js';
import { threatKind } from '../render/battleScene.js';
import { canvas, roomPicture, threatPicture } from './pictures.js';
import { el, modal, fmt, framed, humanise, emblem, same } from './dom.js';

// ------------------------------------------------------------- pictures ---

/** What people wear to work at each trade. */
const WEAR = {
  farming: 'farmer', mechanics: 'mechanic', engineering: 'engineer', medicine: 'medic', admin: 'deputy', combat: 'militia', science: 'scientist',
};
const wear = (type) => WEAR[getRoom(type)?.staff?.skill] || 'resident';

/** Somebody made up, the same every time for the same number. */
const stranger = (n) => lookOf({ portraitSeed: (n * 7919 + 13) >>> 0, age: 24 + ((n * 11) % 34), gender: n % 2 ? 'f' : 'm' });
const sum = (text) => [...text].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7);

/** The inside of a room with its own crew at work, or two strangers if none are given. */
export function roomScene(type, { w = 366, h = 150, width = 2, level = 1, dark = false, crew } = {}) {
  const n = sum(type);
  const there = crew
    ? crew.map((c) => ({ look: lookOf(c), role: wear(type) }))
    : [n, n + 1].map((s) => ({ look: stranger(s), role: wear(type) }));
  return roomPicture(type, { w, h, width, level, dark, crew: dark ? [] : there });
}

/** How tall each stands beside a person. */
const TALL = { alpha: 1.45, broodmother: 1.5, ravager: 1, bloater: 1.1 };

/** Somebody from outside, whole. With `bust`, from the belt up and filling the box. */
function outsider(role, { w, h, seed = 1, flip = false, bust = false }) {
  const look = lookOf({ portraitSeed: (seed * 7919 + sum(role)) >>> 0, age: 26 + ((seed * 9) % 30), gender: seed % 2 ? 'm' : 'f' });
  return canvas(w, h, '', (ctx) => {
    ctx.translate(w / 2, bust ? h * 1.62 : h - 4);
    drawFigure(ctx, { look, role, action: 'idle', t: seed * 1.7, seed, size: h * (bust ? 1.36 : 0.76), flip });
  });
}

/** One of an enemy, for a list. */
export function foe(enemy, size = 60) {
  const kind = threatKind(enemy);
  return CREATURES[kind] ? threatPicture(kind, { size }) : outsider(kind, { w: size, h: size + 4, bust: true });
}

/** `count` of an enemy, standing in a row. */
export function lineUp(enemy, count, size = 84) {
  return Array.from({ length: count }, (_, i) => {
    const kind = threatKind(enemy, i);
    const flip = i >= count / 2;
    return CREATURES[kind]
      ? threatPicture(kind, { size: Math.round(size * (TALL[kind] || 1)), seed: i + 1, flip })
      : outsider(kind, { w: Math.round(size * 0.8), h: Math.round(size * 1.2), seed: i + 1, flip });
  });
}

/** The strips the country is painted in, back to front: [name, height, how far down it sits], in parts of the box. */
const COUNTRY = [['sky_far', 0.5, 0.78], ['sky_mid', 0.66, 0.88], ['sky_near', 0.6, 1.02]];

/**
 * The country above the hatch on a hazy afternoon, from the painted strips the
 * game's own sky is built from.
 */
export function outside(w = 366, h = 150) {
  return canvas(w, h, '', (ctx) => {
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.75);
    [['#5f7f8f', 0], ['#c99a72', 0.62], ['#f2c98a', 1]].forEach(([tone, at]) => sky.addColorStop(at, tone));
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    const sun = ctx.createRadialGradient(w * 0.3, h * 0.4, 0, w * 0.3, h * 0.4, h * 0.7);
    [['rgba(255,244,205,.95)', 0], ['rgba(255,236,180,.9)', 0.12], ['rgba(255,214,140,.35)', 0.18], ['rgba(255,200,120,0)', 1]].forEach(([tone, at]) => sun.addColorStop(at, tone));
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);
    let all = true;
    COUNTRY.forEach(([name, tall, foot], i) => {
      const img = art.pic(name);
      if (!img) { all = false; return; }
      const high = h * tall, wide = high * (img.width / img.height);
      for (let x = -wide * [0.3, 0.55, 0.12][i]; x < w; x += wide) ctx.drawImage(img, x, h * foot - high, wide, high);
      if (i < 2) { // air in front of what is far off
        ctx.fillStyle = `rgba(240,196,140,${[0.42, 0.2][i]})`;
        ctx.fillRect(0, 0, w, h);
      }
    });
    return all;
  });
}

/**
 * The picture for a question or an event. The name is the one in its data:
 * `cutaway_<room>`, `skyline`, or `threat_<enemy>`, who stand at the door.
 */
export function sceneFor(name, w = 366, h = 150) {
  if (name === 'skyline') return outside(w, h);
  if (name.startsWith('threat_')) {
    return el('div.scene', outside(w, h),
      el('div.scene-crowd', lineUp(name.slice(7), 3, Math.round(h * 0.62))));
  }
  const type = name.replace(/^(cutaway|room)_/, '');
  return getRoom(type) ? roomScene(type, { w, h }) : null;
}

/** A small picture of a room, for a list. */
export const thumb = (type, dark = false) =>
  el('span.city-thumb' + (dark ? '.dark' : ''), framed(`thumb ${type} ${dark}`, 'fill', () => roomPicture(type, { w: 84, h: 60, dark })));

/** The mark on a wall two rooms share. */
const link = (bad) => el('i.city-link' + (bad ? '.bad' : ''), emblem(bad ? 'link_bad' : 'link_good', 18));

export const joinMark = () => link(false);

/** A weapon, armour or suit. */
export const gearIcon = (id, size = 40) => emblem(`gear_${id}`, size, 'gear-icon');

/** What a room makes, as one of the set. */
const MAKES = { store: 'crate', beds: 'sleep', wear: 'wrench' };
export const resIcon = (key, size = 20) => emblem(MAKES[key] || key, size);

/**
 * One floor as the silo draws it. `mark` rings the bays in question; `ghost`
 * puts a room there that is not built yet: { type, slot, width, joins }.
 */
export function floorStrip(state, floorN, { mark, ghost, rooms, onpick } = {}) {
  const standing = rooms || roomsOn(state, floorN);
  const cells = [];
  const inside = (r, slot) => !!r && slot >= r.slot && slot < r.slot + r.width;
  const at = (slot) => (inside(ghost, slot) ? ghost : standing.find((r) => inside(r, slot)));
  for (let slot = 0; slot < BAL.silo.slotsPerFloor; slot++) {
    const room = at(slot), g = room && room === ghost ? ghost : null;
    const dark = !g && room && (room.found || !room.powered);
    const seam = room && slot > 0 && at(slot - 1) === room; // the same room carrying on
    // One picture for the whole room, or for what the new one leaves of it, hung in its first bay.
    let w = room && !seam ? 1 : 0;
    while (w && slot + w < BAL.silo.slotsPerFloor && at(slot + w) === room) w++;
    const cell = el(
      'span.city-bay' + (room ? '' : '.bare') + (dark ? '.dark' : '') + (g ? '.ghost' : '') + (seam ? '.seam' : ''),
      w ? el('span.city-room', { style: { width: `${w * 100}%` } }, framed(`strip ${room.type} ${w} ${room.level || 1} ${!!dark}`, 'fill',
        () => roomPicture(room.type, { w: 72 * w, h: 50, width: w, level: room.level || 1, dark: !!dark }))) : null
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
    cells[l.slot].appendChild(link(!l.good));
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
  const line = (bad, text) => el('div.city-beside' + (bad ? '.bad' : ''), link(bad), el('span', text));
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
  if (same(next, host)) return;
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

