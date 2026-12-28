/**
 * shell.js: what is always on the screen. The day and five numbers, the one
 * card that points, Best spots, skip and pause, a face at the edge, and five
 * buttons. News goes over the card, one line at a time.
 *
 * Nothing here opens by itself but a fight, an ending and, after six minutes
 * with nobody touching the glass, the card that waits for them.
 */
import { BAL, TIME } from '../config/balance.js';
import { SUPPLIES } from '../data/rooms.js';
import { asleepOn } from '../data/levels.js';
import { on } from '../core/events.js';
import { advice } from '../sim/advice.js';
import { reckon } from '../sim/reckon.js';
import { el, emblem, same, sheetOpen, closeSheets, roomThumb, faceOf, turns } from './kit.js';
import { framed } from './dom.js';
import { threatPicture } from './pictures.js';
import { threatKind } from '../render/battleScene.js';
import { ui, whenSaid } from './ctx.js';
import { BUTTONS, openPanel, panelOpen } from './nav.js';
import { PICS, TIMES, signed } from './words.js';
import { nextThings, atDoor } from '../sim/lives.js';
import { openToday, openWhatsNew, openAway, pictureFor } from './today.js';
import { spotsButton } from './bestSpots.js';
import { openMeet } from './legends.js';
import { openPerson } from './people.js';
import { openQuestion } from './question.js';
import { openSum } from './sums.js';
import { openSettings } from './settings.js';
import { openFight } from './fightView.js';
import * as audio from '../audio/audio.js';

const F = BAL.screen;
const $ = (id) => document.getElementById(id);
const KEYS = Object.keys(SUPPLIES).sort((a, b) => 'power food water scrap medicine'.indexOf(a) - 'power food water scrap medicine'.indexOf(b));

let paused = false, playing = false;
let skip = null; // {kind, who, text, to, falling}: running fast to the next thing that is certain
let said = null; // {title, moved, first, line, buttons, until}: what the last choice did
let shownFor = ''; // the card on the screen
let looked = ''; // the new thing whose "Show me" has been pressed
let onEnd = () => {};
let afterSheet = 0;
let touched = 0; // when the glass was last touched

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
  if (a.id.startsWith('raid') && s.raids.coming) return framed(`card ${s.raids.coming.enemy}`, 'card-pic', () => threatPicture(threatKind(s.raids.coming.enemy), { size: 48 }));
  if (t.button === 'door' && s.door) return el('span.card-pic', faceOf(atDoor(s).person, s));
  if (room) return roomThumb(room, 'card-pic', 60, 48);
  if (t.button === 'ask') { const p = s.people[s.questions.open?.a]; if (p) return el('span.card-pic', faceOf(p, s)); }
  const icon = t.door ? 'door' : t.floor ? 'bed' : t.button ? BUTTON_PICS[t.button] || t.button : PICS[a.watch] || 'goals';
  return el('span.card-pic', emblem(icon, 38));
}
const BUTTON_PICS = { people: 'population', squads: 'squad', ask: 'talk', spots: 'star', door: 'door' };

function drawCard() {
  const row = $('card-row'), s = ui.state, now = performance.now();
  let node = null;
  if (said && now < said.until) {
    const lines = turns(said.moved, said.first, 2);
    node = el('div.card.said.wide', { role: 'status' }, el('span', el('b.card-need', said.title), el('span.card-why', !said.buttons && lines.length ? lines.flatMap((x, i) => (i ? ['  ', x] : [x])) : said.line)),
      said.buttons ? el('span.card-acts', said.buttons.map(([text, go]) => el('button.card-act', { type: 'button', onclick: () => { audio.play('tap'); go(); } }, text))) : null);
  } else if (line && now < line.until) {
    const to = newsTarget(line);
    node = el(to ? 'button.card.news' : 'div.card.news', { type: to ? 'button' : undefined, role: 'status', class: line.tone === 'bad' ? 'bad' : undefined, onclick: to || undefined }, el('span.card-pic', pictureFor(s, line)), el('span.card-why', line.text));
  } else {
    said = null;
    const a = playing && !s.meta.gameOver ? advice(s) : null;
    if (a && a.id !== shownFor) { shownFor = a.id; cardSince = now; ui.renderer.point(null); pointAt(null); }
    if (a) {
      const can = a.targets.length > 0, fresh = a.title && looked !== a.id;
      node = el(`${can ? 'button' : 'div'}.card.${a.tone}`, { type: can ? 'button' : undefined, id: 'card', onclick: can ? showMe : undefined, dataset: { card: a.id } }, picture(a),
        el('span', el('b.card-need', fresh ? el('i.card-new', 'New') : null, fresh ? a.title : a.need), el('span.card-why', fresh ? a.text : a.why)), can ? el('span.card-show', a.id === 'legend' ? 'Meet them' : 'Show me') : null);
    }
  }
  if (!node) { if (row.firstChild) row.replaceChildren(); return; }
  if (!row.firstChild || !same(row.firstChild, node)) row.replaceChildren(node);
}

/** The card says what has just happened, and then goes back to what is wanted. */
function tell({ title, moved = [], first = null, line: words = '', buttons = null }) {
  said = { title, moved, first, line: words || ' ', buttons, until: performance.now() + (buttons ? F.undoMs : F.saidMs) };
  draw();
}

// ---------------------------------------------------------------- the news ---

/** The least of them waits longest. What the player is waiting for, or has to know, does not wait at all. */
const ORDER = ['raid', 'legend', 'came', 'died', 'left', 'new', 'home', 'fight', 'door', 'room', 'research', 'woken', 'later', 'gift', 'thief', 'grown', 'born', 'visitor', 'star', 'pair', 'well'];
const AT_ONCE = new Set(['raid', 'legend', 'came', 'died', 'left', 'new', 'home', 'fight', 'door', 'room', 'research']);
const HURRY = new Set(['raid', 'legend', 'died', 'left', 'fight']); // not even until the card has been read
let line = null; // the one on the card: {kind, tone, text, who, floor, room, until}
let waiting = []; // the ones that will be
let quiet = 0; // when the next of the ordinary ones may come
let cardSince = 0; // when the card last began to say something else

/** One line of news from core/game.js. All of it is in Today; only some of it is said. */
function hear(item) {
  const wanted = skip && skip.kind === item.kind && (skip.who == null || item.who.includes(skip.who));
  if (!playing || (item.kind === 'star' && item.stars < 4 && !wanted)) return;
  waiting.push({ ...item, now: !!wanted || AT_ONCE.has(item.kind), hurry: !!wanted || HURRY.has(item.kind) });
  waiting.sort((a, b) => b.hurry - a.hurry || b.now - a.now || ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  waiting.length = Math.min(waiting.length, F.newsWaiting + waiting.filter((x) => x.now).length);
  if (['raid', 'legend', 'died', 'left', 'thief', 'fight'].includes(item.kind)) stopSkipping();
}
/** A door that has had its people woken by now: whoever did that knows, and "asleep there" would be wrong. */
const stale = ({ kind, floor }) => kind === 'door' && !!floor && asleepOn(floor, ui.state.meta.seed) > 0 && !ui.state.silo.floors[floor - 1].asleep;
function nextNews() {
  const now = performance.now();
  waiting = waiting.filter((x) => !stale(x));
  if (line && now >= line.until) { line = null; drawCard(); }
  if (line || said || !waiting.length || sheetOpen() || ui.state.fight) return;
  if ((!waiting[0].now && now < quiet) || (!waiting[0].hurry && now < cardSince + F.readMs)) return; // nobody loses a sentence half way through
  const next = waiting.shift();
  if (!next.now) quiet = now + F.newsGapMs;
  line = { ...next, until: now + F.newsMs };
  drawCard();
}
/** What a tap on a line of news opens. */
function newsTarget({ kind, who, floor, room }) {
  const s = ui.state, go = (fn) => () => { line = null; fn(); };
  if (kind === 'legend' && s.door) return go(openMeet);
  if (floor || room) return go(() => goTo(floor ? { floor } : { room }));
  if (kind === 'raid' && s.shown.squads) return go(() => openPanel('squads'));
  if (who?.length && s.people[who[0]]) return go(() => openPerson(who[0]));
  return null;
}

/** Take the player to the place, and leave the rest to them. */
export function showMe() {
  const a = advice(ui.state);
  if (!a?.targets.length) return;
  audio.play('tap');
  looked = a.id;
  goTo(a.targets[0]);
  drawCard();
}

/** Shut everything and show one place: {room}, {door}, {floor}, {person} or {button}, which may have a page of it in {tab}. */
export function goTo(target) {
  closeSheets(true);
  pointAt(null);
  if (target.button === 'door') { openMeet(); return; }
  if (target.button) { ui.renderer.point(null); pointAt(target.button, target.tab); return; }
  if (target.person != null) { const p = ui.state.people[target.person]; if (p?.room != null) ui.renderer.point({ room: p.room }); return; }
  ui.renderer.point(target);
}

let tab = null; // the page of it that is meant, when one has two
function pointAt(button, on = null) {
  tab = on;
  for (const n of document.querySelectorAll('.pointed')) n.classList.remove('pointed');
  if (!button) return;
  if (button === 'spots') { $('spots')?.classList.add('pointed'); return; }
  if (button === 'ask') { const c = $('caller'); c.classList.remove('calling'); void c.offsetWidth; c.classList.add('calling'); return; }
  document.querySelector(`.nav-btn[data-panel="${button}"]`)?.classList.add('pointed');
}

// ----------------------------------------------- best spots, skip and pause ---

/** In a new silo the clock starts once the first two jobs are done. */
const notStarted = () => ui.state.wait === 'start';

function drawControls() {
  const box = $('controls'), s = ui.state, pointed = !!box.querySelector('.pointed');
  let list = [];
  if (playing && !s.meta.gameOver) {
    if (s.shown.spots) list.push(spotsButton());
    if (notStarted()) list.push(el('span.ctl-hint', s.lessons.done.food ? 'Then the clock starts.' : 'The clock starts after two small jobs.'));
    else {
      const next = skip || (!paused && nextThings(s)[0]);
      if (next) list.push(el(`button.ctl-skip${skip ? '.on' : ''}`, { type: 'button', id: 'skip', 'aria-pressed': skip ? 'true' : 'false', onclick: () => { if (skip) stopSkipping(); else startSkipping(); draw(); } },
        emblem(skip ? 'pause' : 'fast', 22), el('span', el('b', skip ? 'Stop' : 'Skip ahead'), el('small', next.text))));
      list.push(el(`button.ctl${paused ? '.on' : ''}`, { type: 'button', id: 'pause', 'aria-label': paused ? 'Go on' : 'Pause', onclick: () => { paused = !paused; stopSkipping(); draw(); } }, emblem(paused ? 'play' : 'pause', 26)));
    }
  }
  const next = el('div', list);
  if (!same(el('div', [...box.childNodes].map((n) => { const c = n.cloneNode(true); c.classList?.remove('pointed'); return c; })), next)) {
    box.replaceChildren(...next.childNodes);
    if (pointed) $('spots')?.classList.add('pointed');
  }
}

const falling = (s) => { const r = reckon(s); return ['food', 'water'].filter((k) => r[k].net < 0).concat(r.spare < 0 ? ['power'] : []); };

const empty = (s) => ['food', 'water'].filter((k) => s.stores[k] <= 0);

function startSkipping() {
  const s = ui.state, next = nextThings(s)[0];
  if (!next) return;
  skip = { kind: next.kind, who: next.who, text: next.text, to: s.clock.cycle + next.parts, falling: falling(s), empty: empty(s), asked: s.questions.open?.id, door: s.door?.id }; // what was there already does not stop it
  waiting = waiting.filter((x) => x.now); // this is what they want to hear about
}
function stopSkipping() { skip = null; }

/** Skipping stops at what was promised, and at anything that wants looking at first. */
function checkSkip() {
  if (!skip) return;
  const s = ui.state;
  if (s.clock.cycle >= skip.to || (s.questions.open && s.questions.open.id !== skip.asked) || (s.door && s.door.id !== skip.door) || s.fight
    || falling(s).some((k) => !skip.falling.includes(k)) || empty(s).some((k) => !skip.empty.includes(k))) { stopSkipping(); draw(); }
}

/** How fast the clock runs, and everything that makes it stand still. */
function clock() {
  const { loop } = ui.game, now = performance.now();
  loop.setSpeed(paused ? 0 : skip ? BAL.time.skipSpeed : 1);
  const open = sheetOpen();
  if (open) afterSheet = now + BAL.time.waitAfterMs;
  loop.hold('sheet', open || now < afterSheet || !!ui.renderer.carry);
  if (playing && !open && !paused && !notStarted() && !ui.state.meta.gameOver && now - touched > BAL.time.awayMs) { stopSkipping(); openAway(() => { touched = performance.now(); draw(); }); }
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

/** Whatever has to be seen first: the end, a fight, or what is new in an old silo. */
export async function greet() {
  const s = ui.state;
  if (s.meta.gameOver) { await onEnd(); return; }
  if (s.fight) { await fight(); return; }
  if (s.flags.simpler || s.flags.news25) openWhatsNew(() => { ui.store.dispatch({ type: 'FLAG', flags: { simpler: false, news25: false } }); draw(); });
  else draw();
}

let fighting = false;
async function fight() {
  if (fighting || !ui.state.fight) return;
  fighting = true; stopSkipping();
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
  $('day').addEventListener('click', () => openToday());
  $('caller').addEventListener('click', () => openQuestion());
  ui.store.subscribe(draw);
  whenSaid((x) => { ui.renderer.point(null); pointAt(null); tell(x); });
  on('news', hear);
  on('part', checkSkip);
  on('started', () => { if (playing) audio.play('day'); });
  touched = performance.now();
  for (const what of ['pointerdown', 'keydown', 'wheel']) document.addEventListener(what, () => { touched = performance.now(); }, { capture: true, passive: true });
  on('sheet', () => { if (sheetOpen()) pointAt(null); draw(); });
  on('game-over', () => { if (playing) greet(); });
  on('fight', () => fight());
  on('action:SHOW', draw);
  // The clock and the card have their own times to keep.
  let last = 0;
  ui.game.onFrame(() => { const t = performance.now(); if (t - last > F.shellMs) { last = t; if (said && t >= said.until) { said = null; draw(); } else clock(); nextNews(); } });
}

/** The player is through the door, or back at it. */
export function play(yes) { playing = yes; touched = performance.now(); if (yes) for (const b of BUTTONS) if (b.id === 'silo' || ui.state.shown[b.id]) met.add(b.id); draw(); }
export function resetShell() { paused = false; skip = null; said = null; line = null; waiting = []; quiet = 0; shownFor = looked = ''; met.clear(); for (const c of chips.values()) c.node.remove(); chips.clear(); $('nav').dataset.has = ''; delete $('caller').dataset.id; }
export const speedNow = () => ({ paused, skipping: !!skip });
