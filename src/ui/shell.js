/**
 * shell.js: what is always on the screen besides the top (ui/hud.js): the one
 * line under it, the speeds (ui/speeds.js), a face at the edge, and the
 * buttons along the bottom.
 *
 * Nothing here opens by itself but a fight, an ending and, after some minutes
 * with nobody touching the glass, the card that waits for them.
 */
import { BAL } from '../config/balance.js';
import { on } from '../core/events.js';
import { firstCard } from '../sim/guide.js';
import { anyRunning } from '../sim/reckon.js';
import { atDoor } from '../sim/lives.js';
import { el, emblem, same, sheetOpen, closeSheets, faceOf, turns } from './kit.js';
import { ui, whenSaid } from './ctx.js';
import { BUTTONS, openPanel, panelOpen } from './nav.js';
import { mountHud, drawHud, resetHud } from './hud.js';
import { hear, newsNow, newsRead, pressing, resetNews } from './news.js';
import { mountSpeeds, drawSpeeds, watchNeeds, runClock, resetSpeeds, knowNeeds, setSpeed, speedNow, goOn, touch } from './speeds.js';
import { openNeed, openMood } from './needPages.js';
import { openWhatsNew, pictureFor } from './today.js';
import { openGate } from './gate.js';
import { openPerson } from './people.js';
import { openQuestion } from './question.js';
import { openFight } from './fightView.js';
import * as audio from '../audio/audio.js';

export { setSpeed, speedNow };

const F = BAL.screen;
const $ = (id) => document.getElementById(id);

let playing = false;
let said = null; // {title, moved, first, line, buttons, still, until}: what the last choice did
let onEnd = () => {};

// ------------------------------------------------------------ the one line ---

/** What a choice did, the news, or the card of the first minutes. Usually there is none. */
function drawCard() {
  const row = $('card-row'), s = ui.state;
  if (said && (performance.now() >= said.until || said.still?.() === false || pressing())) said = null;
  const news = playing ? newsNow(!said && !sheetOpen() && !s.fight && !s.meta.gameOver) : null, a = playing && !s.meta.gameOver ? firstCard(s) : null;
  row.classList.toggle('over', !a);
  const node = said ? saidCard(said) : news ? newsCard(s, news) : a ? helpCard(a) : null;
  if (!node) { if (row.firstChild) row.replaceChildren(); return; }
  if (!row.firstChild || !same(row.firstChild, node)) row.replaceChildren(node);
}

function saidCard({ title, moved, first, line, buttons }) {
  const why = line || turns(moved, first, 2).flatMap((x, i) => (i ? ['  ', x] : [x]));
  return el('div.card.said', { role: 'status' }, el('span', el('b.card-need', title), el('span.card-why', why)),
    buttons ? el('span.card-acts', buttons.map(([text, go]) => el('button.card-act', { type: 'button', onclick: () => { audio.play('tap'); said = null; go(); draw(); } }, text))) : null);
}
function newsCard(s, line) {
  const to = newsTarget(s, line), go = () => { newsRead(); to(); draw(); };
  if (line.slowed) return el('div.card.news.bad.slowed', { role: 'status' }, el('span.card-pic', pictureFor(s, line)), el('button.card-why', { type: 'button', onclick: go }, line.text), goOn(line.slowed));
  return el(to ? 'button.card.news' : 'div.card.news', { type: to ? 'button' : undefined, role: to ? undefined : 'status', class: line.tone === 'bad' ? 'bad' : undefined, onclick: to ? go : undefined }, el('span.card-pic', pictureFor(s, line)), el('span.card-why', line.text));
}
const helpCard = (a) => el('div.card.first', { id: 'card', dataset: { card: a.id } }, el('span', el('b.card-need', a.title), el('span.card-why', a.line)),
  el('button.card-show', { type: 'button', id: 'card-go', onclick: () => (a.ok ? ui.store.dispatch({ type: 'GUIDE_DONE' }) : openPanel('build', { helps: a.build })) }, a.ok ? 'All right' : 'Build'));

/** The card says what has just happened, and then goes. */
function tell({ title, moved = [], first = null, line = '', buttons = null, still = null }) {
  said = { title, moved, first, line, buttons, still, until: performance.now() + (buttons ? F.undoMs : F.saidMs) };
  draw();
}

/** What a tap on a line of news opens, or null. */
function newsTarget(s, { kind, who, floor, build, need }) {
  const person = who.find((id) => s.people[id]);
  switch (kind) {
    case 'group': case 'legend': if (s.door || s.group) return () => openGate(); break;
    case 'raid': return s.met.barracks ? () => openPanel('squads') : () => openNeed('safety');
    case 'short': return need ? () => openNeed(need) : null;
    case 'left': return s.short.food ? () => openNeed('food') : s.short.water ? () => openNeed('water') : () => openMood();
    case 'opens': return build ? () => openPanel('build', { type: build }) : null;
    case 'wish': return () => openMood();
    case 'gift': return () => openPanel('world');
    case 'room': case 'door': case 'thief': case 'moved': return floor ? () => goTo({ floor }) : null;
  }
  return person != null ? () => openPerson(person) : null;
}

/** Shut everything and show one place: {floor}, {room} or {person}. */
export function goTo(target) {
  closeSheets(true);
  const p = target.person != null ? ui.state.people[target.person] : null, n = target.floor ?? ui.state.silo.rooms[target.room ?? p?.room ?? p?.home]?.floor;
  if (n) ui.renderer.focusFloor(n, false, BAL.feel.levelAt);
}

// ---------------------------------------------------- a face, and the buttons ---

/** Whoever would like a word: somebody at the Gate first, then a question. */
function wantsWord(s) {
  const q = s.questions.open, n = s.group?.people.length;
  if (s.door) return { id: `door ${s.door.id}`, p: atDoor(s).person, name: 'Somebody everybody has heard of is at the Gate', mark: '★' };
  if (s.group) return { id: `group ${s.group.id}`, p: s.group.people[0], name: `${n} ${n === 1 ? 'person is' : 'people are'} at the Gate`, mark: n };
  return q ? { id: `ask ${q.id} ${q.day}`, p: s.people[q.a], name: 'Somebody wants a word', mark: '?' } : null;
}
function drawCaller() {
  const box = $('caller'), who = playing ? wantsWord(ui.state) : null;
  if (box.hidden !== !who) { box.hidden = !who; if (who) audio.play('decision'); else delete box.dataset.id; }
  if (!who || box.dataset.id === `${who.id} ${who.mark}`) return;
  box.dataset.id = `${who.id} ${who.mark}`; box.dataset.n = who.mark;
  box.replaceChildren(who.p ? faceOf(who.p, ui.state) : emblem('talk', 46));
  box.setAttribute('aria-label', who.name);
}
const openCaller = () => (ui.state.door || ui.state.group ? openGate() : openQuestion());

/** Squads once there is a Barracks, and the world once there is a Radio Room to hear it on. */
const HAS = { squads: (s) => Object.values(s.silo.rooms).some((r) => r.type === 'barracks'), world: (s) => anyRunning(s, 'radio_room') || Object.values(s.silos).some((x) => x.met) };
const met = new Set();
function drawNav() {
  const nav = $('nav'), s = ui.state, list = BUTTONS.filter((b) => !HAS[b.id] || HAS[b.id](s)), now = panelOpen();
  nav.hidden = !playing;
  if (nav.dataset.has !== list.map((b) => b.id).join()) {
    nav.dataset.has = list.map((b) => b.id).join();
    nav.replaceChildren(...list.map((b) => {
      const n = el('button.nav-btn', { type: 'button', dataset: { panel: b.id }, onclick: () => { if (b.id === 'silo') closeSheets(true); else openPanel(b.id); } }, emblem(b.icon, 32), b.name);
      if (playing && met.size && !met.has(b.id)) n.classList.add('new');
      return n;
    }));
    for (const b of list) met.add(b.id);
  }
  for (const n of nav.children) { const is = n.dataset.panel === now; if (n.classList.contains('on') !== is) { n.classList.toggle('on', is); n.setAttribute('aria-current', is ? 'page' : 'false'); } }
}

// -------------------------------------------------------------- the running ---

export function draw() {
  if (!ui.store) return;
  drawHud(); watchNeeds(playing); drawCard(); drawSpeeds(playing); drawCaller(); drawNav(); runClock(playing); layOver();
}

/** Tell the picture what lies on the glass, so that no sign is left half under it. */
function layOver() {
  const { offsetLeft, offsetTop } = $('controls'), box = (n, x = 0, y = 0) => ({ x: n.offsetLeft + x, y: n.offsetTop + y, w: n.offsetWidth, h: n.offsetHeight });
  ui.renderer.over = sheetOpen() ? [] : [...[...$('controls').children].map((n) => box(n, offsetLeft, offsetTop)), ...($('caller').hidden ? [] : [box($('caller'), -8)])];
}

/** Whatever has to be seen first: the end, what is new in an old silo, or a fight. */
export async function greet() {
  const s = ui.state;
  if (s.meta.gameOver) { await onEnd(); return; }
  if (s.flags.news26) openWhatsNew(() => { ui.store.dispatch({ type: 'FLAG', flags: { news26: false } }); greet(); });
  else if (s.fight) await fight();
  else draw();
}

let fighting = false;
async function fight() {
  if (fighting || !ui.state.fight) return;
  fighting = true;
  closeSheets(true);
  if (speedNow() > 1 && ui.state.fight.where === 'door') setSpeed(1); // a raid. After a fight anywhere else the clock goes on as it was
  await openFight();
  fighting = false;
  ui.game.holdIfWaiting();
  greet();
}

export function mountShell({ ended }) {
  onEnd = ended;
  mountHud();
  mountSpeeds(draw);
  $('caller').addEventListener('click', openCaller);
  ui.store.subscribe(draw);
  whenSaid(tell);
  on('news', (item) => { if (playing) hear(item); });
  on('started', () => { if (playing) audio.play('day'); });
  on('sheet', draw);
  on('game-over', () => { if (playing) greet(); });
  on('fight', () => fight());
  // The clock and the card have their own times to keep.
  let last = 0;
  ui.game.onFrame(() => { const t = performance.now(); if (t - last > F.shellMs) { last = t; runClock(playing); drawCard(); layOver(); } });
}

/** The player is through the door, or back at it. */
export function play(yes) { playing = yes; touch(); if (yes) knowNeeds(); draw(); }
export function resetShell() { said = null; resetNews(); resetSpeeds(); met.clear(); resetHud(); $('nav').dataset.has = ''; delete $('caller').dataset.id; }
