/**
 * shell.js: what is always on the screen. The day and five numbers, the one
 * card that points, pause and skip, a face at the edge, and five buttons.
 *
 * Nothing here opens by itself but the morning card, a fight and an ending.
 */
import { BAL, TIME } from '../config/balance.js';
import { SUPPLIES, getRoom } from '../data/rooms.js';
import { on } from '../core/events.js';
import { advice } from '../sim/advice.js';
import { reckon } from '../sim/reckon.js';
import { getSilo } from '../data/silos.js';
import { el, emblem, same, sheetOpen, closeSheets, roomThumb, faceOf, turns } from './kit.js';
import { framed } from './dom.js';
import { threatPicture } from './pictures.js';
import { threatKind } from '../render/battleScene.js';
import { ui, whenSaid } from './ctx.js';
import { BUTTONS, openPanel, panelOpen } from './nav.js';
import { PICS, TIMES, signed } from './words.js';
import { openMorning, openDiary, openSimpler } from './morning.js';
import { openQuestion } from './question.js';
import { openSum } from './sums.js';
import { openSettings } from './settings.js';
import { openFight } from './fightView.js';
import * as audio from '../audio/audio.js';

const F = BAL.screen;
const $ = (id) => document.getElementById(id);
const KEYS = Object.keys(SUPPLIES).sort((a, b) => 'power food water scrap medicine'.indexOf(a) - 'power food water scrap medicine'.indexOf(b));

let paused = false, skipping = false, playing = false;
let said = null; // {title, moved, first, line, until}: what the last choice did
let shownFor = ''; // the card on the screen
let greeted = null; // the morning whose card has been up
let onEnd = () => {};
let afterSheet = 0;

// ------------------------------------------------------------- the numbers ---

const chips = new Map(); // key -> {node, top, rate, at}

function chip(key) {
  const top = el('b'), rate = el('span.chip-rate');
  const node = el('button.chip', { type: 'button', dataset: { key }, onclick: () => openSum(key) }, el('span.chip-top', emblem(PICS[key], 21), top), rate);
  const c = { node, top, rate, net: null };
  chips.set(key, c);
  return c;
}

const short = (n) => (n < 1000 ? String(n) : `${(n / 1000).toFixed(1)}k`);

/** What a chip says. Power is what is spare; the rest are what is in the stores. */
function reading(key) {
  const s = ui.state, r = reckon(s), net = Math.round(r[key].net);
  if (key === 'power') return { big: signed(net).replace('+', ''), net, rate: () => (r.spare < 0 ? 'short' : 'spare'), bad: r.spare < 0, out: false };
  const full = s.stores[key] >= r.cap - 0.5 && net >= 0;
  return { big: short(Math.floor(s.stores[key])), net, rate: (n) => (full && n >= 0 ? 'full' : `${signed(n)}${chips.size < 5 && Math.abs(n) < 100 ? ' a day' : ''}`), bad: net < 0 && !(key === 'medicine' && s.stores.medicine > -net * BAL.stores.lowDays), out: s.stores[key] < 1 && net < 0, up: net > 0 && !full };
}

function drawStrip() {
  const s = ui.state, box = $('chips'), keys = KEYS.filter((k) => s.shown[k]);
  for (const key of keys) {
    const c = chips.get(key) || chip(key), r = reading(key);
    if (c.node.parentNode !== box) {
      if (playing && c.net === null) c.node.classList.add('new');
      box.insertBefore(c.node, box.children[keys.indexOf(key)] || null);
    }
    if (c.top.textContent !== r.big) c.top.textContent = r.big;
    c.node.classList.toggle('down', r.bad); c.node.classList.toggle('out', r.out); c.node.classList.toggle('up', !!r.up);
    c.node.setAttribute('aria-label', `${SUPPLIES[key].name}: ${r.big}, ${r.rate(r.net)}. See where it comes from`);
    if (c.net === null || c.net === r.net || !playing) { c.rate.textContent = r.rate(r.net); c.net = r.net; }
    else if (c.to !== r.net) roll(c, r);
  }
  for (const [key, c] of chips) if (!keys.includes(key)) { c.node.remove(); chips.delete(key); }
  box.classList.toggle('few', keys.length < 4); box.classList.toggle('all', keys.length > 4);
  const day = $('day'), mark = s.clock.shift < 3 ? 'sun' : 'moon';
  if (day.dataset.mark !== mark) { day.dataset.mark = mark; day.replaceChildren(emblem(mark, 22), el('span'), el('span.day-run', el('i'))); }
  const words = `Day ${s.clock.day}`;
  if (day.children[1].textContent !== words) day.children[1].textContent = words;
  day.setAttribute('aria-label', `${words}, ${TIMES[s.clock.shift].toLowerCase()}. What happened`);
  day.querySelector('.day-run i').style.width = `${Math.round(((s.clock.shift + s.clock.tickOfCycle / TIME.ticksPerCycle) / TIME.cyclesPerDay) * 100)}%`;
}

/** The rate runs from what it was to what it is, so the eye catches it moving. */
function roll(c, r) {
  const from = c.net, start = performance.now(), ms = ui.state.settings.reducedMotion ? 0 : F.rollMs;
  c.to = r.net;
  c.node.classList.remove('told'); void c.node.offsetWidth; c.node.classList.add('told');
  const step = (t) => {
    if (c.to !== r.net) return;
    const k = ms ? Math.min(1, (t - start) / ms) : 1;
    c.net = Math.round(from + (r.net - from) * k);
    c.rate.textContent = r.rate(c.net);
    if (k < 1) requestAnimationFrame(step); else c.to = undefined;
  };
  requestAnimationFrame(step);
}

// ---------------------------------------------------------------- the card ---

function picture(a) {
  const s = ui.state, t = a.targets[0] || {}, room = t.room != null ? s.silo.rooms[t.room] : null;
  if (a.id === 'raid' && s.raids.coming) return framed(`card ${s.raids.coming.enemy}`, 'card-pic', () => threatPicture(threatKind(s.raids.coming.enemy), { size: 48 }));
  if (room) return roomThumb(room, 'card-pic', 60, 48);
  if (t.button === 'ask') { const p = s.people[s.questions.open?.a]; if (p) return el('span.card-pic', faceOf(p, s)); }
  const icon = t.door ? 'door' : t.floor ? 'bed' : t.button === 'people' ? 'population' : t.button === 'squads' ? 'squad' : t.button ? t.button : PICS[a.watch] || 'goals';
  return el('span.card-pic', emblem(icon === 'ask' ? 'talk' : icon, 38));
}

function drawCard() {
  const row = $('card-row'), s = ui.state;
  let node = null;
  if (said && performance.now() < said.until) {
    const lines = turns(said.moved, said.first, 2);
    node = el('div.card.said.wide', { role: 'status' }, el('span', el('b.card-need', said.title), el('span.card-why', lines.length ? lines.flatMap((x, i) => (i ? ['  ', x] : [x])) : said.line)));
  } else {
    said = null;
    const a = playing && !s.meta.gameOver ? advice(s) : null;
    if (a && a.id !== shownFor) { shownFor = a.id; ui.renderer.point(null); pointAt(null); }
    if (a) {
      const can = a.targets.length > 0;
      node = el(`${can ? 'button' : 'div'}.card.${a.tone}`, { type: can ? 'button' : undefined, id: 'card', onclick: can ? showMe : undefined, dataset: { card: a.id } }, picture(a),
        el('span', el('b.card-need', a.need), el('span.card-why', a.why)), can ? el('span.card-show', 'Show me') : null);
    }
  }
  if (!node) { if (row.firstChild) row.replaceChildren(); return; }
  if (!row.firstChild || !same(row.firstChild, node)) row.replaceChildren(node);
}

/** The card says what has just happened, and then goes back to what is wanted. */
function tell({ title, moved = [], first = null, line = '' }) {
  said = { title, moved, first, line: line || ' ', until: performance.now() + F.saidMs };
  draw();
}

/** Take the player to the place, and leave the rest to them. */
export function showMe() {
  const a = advice(ui.state);
  if (!a?.targets.length) return;
  audio.play('tap');
  goTo(a.targets[0]);
  drawCard();
}

/** Shut everything and show one place: {room}, {door}, {floor}, {button} or {person}. */
export function goTo(target) {
  closeSheets(true);
  pointAt(null);
  if (target.button) { ui.renderer.point(null); pointAt(target.button, target.tab); return; }
  if (target.person != null) { const p = ui.state.people[target.person]; if (p?.room != null) ui.renderer.point({ room: p.room }); return; }
  ui.renderer.point(target);
}

let tab = null; // the page of it that is meant, when one has two
function pointAt(button, on = null) {
  tab = on;
  for (const n of document.querySelectorAll('.pointed')) n.classList.remove('pointed');
  if (!button) return;
  if (button === 'ask') { const c = $('caller'); c.classList.remove('calling'); void c.offsetWidth; c.classList.add('calling'); return; }
  document.querySelector(`.nav-btn[data-panel="${button}"]`)?.classList.add('pointed');
}

// ------------------------------------------------------- pause, skip, start ---

const waitingToStart = () => ui.state.wait === 'morning' && playing;
/** On the first day the clock starts once the first two jobs are done. */
const ready = () => ui.state.clock.day > 1 || (ui.state.lessons.done.food && ui.state.lessons.done.crew);

function drawControls() {
  const box = $('controls'), s = ui.state;
  let list = [];
  if (!playing) list = [];
  else if (waitingToStart()) list = ready() ? [el('button.ctl-go.calling', { type: 'button', id: 'go', onclick: startDay }, 'Start the day')] : [];
  else {
    if (s.clock.day > 1 && !paused) list.push(el(`button.ctl-skip${skipping ? '.on' : ''}`, { type: 'button', id: 'skip', 'aria-pressed': skipping ? 'true' : 'false', onclick: () => { skipping = !skipping; draw(); } }, emblem(skipping ? 'pause' : 'fast', 22), skipping ? 'Stop skipping' : 'Skip to morning'));
    list.push(el(`button.ctl${paused ? '.on' : ''}`, { type: 'button', id: 'pause', 'aria-label': paused ? 'Go on' : 'Pause', onclick: () => { paused = !paused; if (paused) skipping = false; draw(); } }, emblem(paused ? 'play' : 'pause', 26)));
  }
  const next = el('div', list);
  if (!same(el('div', [...box.childNodes].map((n) => n.cloneNode(true))), next)) box.replaceChildren(...next.childNodes);
}

export function startDay() {
  closeSheets(true);
  ui.renderer.point(null); pointAt(null);
  ui.game.startDay();
  audio.play('day');
  draw();
}

/** How fast the clock runs, and everything that makes it stand still. */
function clock() {
  const { loop } = ui.game, s = ui.state;
  loop.setSpeed(paused ? 0 : skipping ? BAL.time.skipSpeed : s.clock.day === 1 ? BAL.time.firstDaySpeed : 1);
  const open = sheetOpen();
  if (open) afterSheet = performance.now() + BAL.time.waitAfterMs;
  loop.hold('sheet', open || performance.now() < afterSheet || !!ui.renderer.carry);
}

// ---------------------------------------------------- a face, and the buttons ---

function drawCaller() {
  const box = $('caller'), s = ui.state, q = playing && s.questions.open;
  if (box.hidden !== !q) { box.hidden = !q; if (q) audio.play('decision'); }
  if (!q || box.dataset.id === `${q.id} ${q.day}`) return;
  box.dataset.id = `${q.id} ${q.day}`;
  const p = s.people[q.a];
  box.replaceChildren(p ? faceOf(p, s) : emblem('talk', 46));
  box.setAttribute('aria-label', `${p ? p.firstName : 'Somebody'} wants a word`);
}

const met = new Set();
function drawNav() {
  const nav = $('nav'), s = ui.state, list = BUTTONS.filter((b) => b.id === 'silo' || s.shown[b.id]), now = panelOpen();
  nav.hidden = list.length < 2 || !playing;
  if (nav.dataset.has !== list.map((b) => b.id).join()) {
    nav.dataset.has = list.map((b) => b.id).join();
    nav.replaceChildren(...list.map((b) => {
      const n = el('button.nav-btn', { type: 'button', dataset: { panel: b.id }, onclick: () => { const on = n.classList.contains('pointed') ? tab : null; pointAt(null); if (b.id === 'silo') closeSheets(true); else openPanel(b.id, on ? { tab: on } : {}); } }, emblem(b.icon, 32), b.name);
      if (playing && met.size && !met.has(b.id)) n.classList.add('new');
      return n;
    }));
    for (const b of list) met.add(b.id);
    window.dispatchEvent(new Event('resize')); // the silo has a little less room
  }
  for (const n of nav.children) { const is = n.dataset.panel === now; if (n.classList.contains('on') !== is) { n.classList.toggle('on', is); n.setAttribute('aria-current', is ? 'page' : 'false'); } }
}

// -------------------------------------------------------------- the running ---

export function draw() {
  if (!ui.store) return;
  drawStrip(); drawCard(); drawControls(); drawCaller(); drawNav(); clock();
}

/** The morning card, or whatever has to come before it. */
export async function greet() {
  const s = ui.state;
  if (s.meta.gameOver) { await onEnd(); return; }
  if (s.fight) { await fight(); return; }
  if (s.flags.simpler) { openSimpler(() => { ui.store.dispatch({ type: 'FLAG', flags: { simpler: false } }); greet(); }); return; }
  if (s.wait !== 'morning' || !s.morning) return;
  if (greeted === s.morning) { draw(); return; } // a fight for a level, before the day began
  greeted = s.morning;
  openMorning({ show: () => { closeSheets(true); showMe(); }, start: startDay, stay: () => { closeSheets(true); draw(); } });
}

let fighting = false;
async function fight() {
  if (fighting || !ui.state.fight) return;
  fighting = true; skipping = false;
  closeSheets(true);
  ui.renderer.point(null);
  await openFight();
  fighting = false;
  ui.game.holdIfWaiting();
  greet();
}

export function mountShell({ ended }) {
  onEnd = ended;
  $('gear').append(emblem('settings', 28));
  $('gear').addEventListener('click', () => openSettings());
  $('day').addEventListener('click', () => openDiary());
  $('caller').addEventListener('click', () => openQuestion());
  ui.store.subscribe(draw);
  whenSaid((x) => { ui.renderer.point(null); pointAt(null); tell(x); });
  // What the crew finishes is said too, or a door would open with nobody the wiser.
  on('done', ({ level, room }) => {
    if (!playing) return;
    if (level) { const f = ui.state.silo.floors[level - 1]; tell({ title: `Level ${level} is open.`, line: f.lodgers ? 'Somebody is already living there.' : f.asleep ? `${f.asleep === 1 ? '1 person is' : `${f.asleep} people are`} asleep there.` : 'Its rooms are dark. Light what you need.' }); }
    else { const def = getRoom(ui.state.silo.rooms[room].type); tell({ title: `The ${def.name} ${def.many ? 'are' : 'is'} ready.`, line: def.crew && !ui.state.silo.rooms[room].staff.length ? 'Now it needs people.' : 'The crew has finished.' }); }
  });
  on('sheet', () => { if (sheetOpen()) pointAt(null); draw(); });
  on('morning', () => { skipping = false; if (playing) greet(); });
  on('game-over', () => { if (playing) greet(); });
  on('fight', () => fight());
  on('action:SHORT', (a) => { if (a.since) skipping = false; });
  on('action:SHOW', draw);
  // The clock and the card have their own times to keep.
  let last = 0;
  ui.game.onFrame(() => { const t = performance.now(); if (t - last > F.shellMs) { last = t; if (said && t >= said.until) draw(); else clock(); } });
}

/** The player is through the door, or back at it. */
export function play(yes) { playing = yes; if (yes) for (const b of BUTTONS) if (b.id === 'silo' || ui.state.shown[b.id]) met.add(b.id); draw(); }
export function resetShell() { paused = skipping = false; said = null; shownFor = ''; greeted = null; met.clear(); for (const c of chips.values()) c.node.remove(); chips.clear(); $('nav').dataset.has = ''; delete $('caller').dataset.id; }
export const speedNow = () => ({ paused, skipping });

export { getRoom, getSilo };
