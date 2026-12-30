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
import { theSilo } from '../data/silos.js';
import { squads } from '../sim/fights.js';
import { hold } from '../sim/gate.js';
import { raidToday } from '../sim/raids.js';
import { el, emblem, same, takeOver, sheetOpen, closeSheets, faceOf, turns } from './kit.js';
import { ui, whenSaid } from './ctx.js';
import { BUTTONS, openPanel, panelOpen } from './nav.js';
import { mountHud, drawHud, resetHud } from './hud.js';
import { hear, newsNow, newsRead, pressing, resetNews } from './news.js';
import { mountSpeeds, drawSpeeds, watchNeeds, runClock, resetSpeeds, knowNeeds, setSpeed, speedNow, slowFor, goOn, touch } from './speeds.js';
import { openNeed, openMood } from './needPages.js';
import { openWhatsNew, pictureFor } from './today.js';
import { homeCall, keepBrought } from './brought.js';
import { openGate } from './gate.js';
import { openLevel } from './level.js';
import { openPerson } from './people.js';
import { openQuestion } from './question.js';
import { openFight, watchFar, unread, openReport } from './fightView.js';
import { squadName, upper, openGets } from './squads.js';
import { walkNow } from '../render/walk.js';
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
  const news = playing ? newsNow(!said && !unread(s) && !sheetOpen() && !(s.fight && !s.fight.quiet) && !s.meta.gameOver) : null, a = playing && !s.meta.gameOver ? firstCard(s) : null;
  row.classList.toggle('over', !a);
  const node = said ? saidCard(said) : news ? newsCard(s, news) : a ? helpCard(a) : null;
  if (!node) { if (row.firstChild) row.replaceChildren(); return; }
  if (row.firstChild && same(row.firstChild, node)) takeOver(row.firstChild, node); else row.replaceChildren(node); // two of them may be told in the same words, and Undo is for the last
}

function saidCard({ title, moved, first, line, buttons }) {
  const why = line || turns(moved, first, 2).flatMap((x, i) => (i ? ['  ', x] : [x]));
  return el('div.card.said', { role: 'status' }, el('span', el('b.card-need', title), el('span.card-why', why)),
    buttons ? el('span.card-acts', buttons.map(([text, go]) => el('button.card-act', { type: 'button', onclick: () => { audio.play('tap'); said = null; go(); draw(); } }, text))) : null);
}
function newsCard(s, line) {
  const to = newsTarget(s, line), go = () => { newsRead(); to(); draw(); };
  if (line.slowed) return el('div.card.news.bad.slowed', { role: 'status' }, el('span.card-pic', pictureFor(s, line)), el('button.card-why', { type: 'button', onclick: go }, line.text), goOn(line.slowed, line.since));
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
function newsTarget(s, { kind, who, floor, build, need, to, set, tone, silo, squad }) {
  const person = who.find((id) => s.people[id]);
  switch (kind) {
    case 'group': case 'legend': if (s.door || s.group) return () => openGate(); break;
    case 'raid': return () => openLevel(1); // the Gate: how it would go, and what could be done
    case 'short': return need ? () => openNeed(need) : null;
    case 'left': return s.short.food ? () => openNeed('food') : s.short.water ? () => openNeed('water') : () => openMood();
    case 'opens': if (to) return to === 'gate' ? () => openLevel(1) : () => openPanel('world'); return build ? () => openPanel('build', { type: build }) : null;
    case 'wish': return () => openMood();
    case 'train': if (s.group) return () => openGate(); return () => openPanel('world');
    case 'gift': case 'home': return () => openPanel('world');
    case 'gear': return set && tone === 'good' && squad == null ? () => openGets(set) : () => openPanel('squads'); // the Armory is done: who gets them? Unless they have them already
    case 'fight': if (silo) return () => openPanel('squads'); break; // how it went far away stands there until they are home
    case 'later': if (silo) return () => openPanel('world'); break; // the Laboratory has stopped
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

/** Whoever would like a word: a squad that has got somewhere, one that is home with something, somebody at the Gate, then a question. `says` hangs under the face, in place of a line of news. */
function wantsWord(s) {
  const q = s.questions.open, n = s.group?.people.length;
  if (s.fight?.quiet) {
    const who = squads(s).filter((x) => x.away === s.fight.trip), them = who.length === 1 ? squadName(who[0]) : 'your squads', says = `${upper(them)} ${/s$/.test(them) ? 'are' : 'is'} ${s.fight.from ? `at ${theSilo(s.fight.from)}` : 'there'}.`;
    return { id: `far ${s.fight.id}`, p: s.people[s.fight.who[0]], name: `${says} Watch them`, says, mark: '!', go: watchFar };
  }
  const b = homeCall(s);
  if (b) return b;
  if (s.door) return { id: `door ${s.door.id}`, p: atDoor(s).person, name: 'Somebody everybody has heard of is at the Gate', mark: '★' };
  if (s.group) return { id: `group ${s.group.id}`, p: s.group.people[0], name: `${n} ${n === 1 ? 'person is' : 'people are'} at the Gate`, mark: n };
  return q ? { id: `ask ${q.id} ${q.day}`, p: s.people[q.a], name: 'Somebody wants a word', mark: '?' } : null;
}
function drawCaller() {
  const box = $('caller'), who = playing ? wantsWord(ui.state) : null;
  if (box.hidden !== !who) { box.hidden = !who; if (who) audio.play('decision'); else delete box.dataset.id; }
  if (!who || box.dataset.id === `${who.id} ${who.mark}`) return;
  box.dataset.id = `${who.id} ${who.mark}`; box.dataset.n = who.mark;
  box.replaceChildren(who.node || (who.p ? faceOf(who.p, ui.state) : emblem(who.pic || 'talk', 42)), ...(who.says ? [el('span.caller-say', who.says)] : []));
  box.setAttribute('aria-label', who.name);
}
const openCaller = () => { const go = wantsWord(ui.state)?.go; if (go) go(); else if (ui.state.door || ui.state.group) openGate(); else openQuestion(); };
/** What a face at the edge says already is not said once more as news. A squad that came home with something is one of those. */
function told(item) {
  if (item.kind === 'home') keepBrought(item);
  if (item.kind === 'far' && item.slow && playing) slowFor({ ...item, text: '' }, () => !ui.state.fight?.quiet);
  return item.kind === 'far' || (item.kind === 'home' && (!!item.treasure || !!item.taken));
}
/** Raiders come this evening, and it is not sure how that ends: two parts of a day are seconds at full speed. */
const alarming = (item) => item.kind === 'raid' && raidToday(ui.state) && hold(ui.state).chance < BAL.fight.words.sure;
const raidOver = () => { const s = ui.state; return !s.raids.coming && !s.fight && !unread(s); };

/** Squads once there is a Barracks, and the world once anybody in it is known. */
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
  ui.renderer.over = sheetOpen() ? [] : [...[...$('controls').children].map((n) => box(n, offsetLeft, offsetTop)), ...($('caller').hidden ? [] : [box($('caller'), -8), ...[...$('caller').querySelectorAll('.caller-say')].map((n) => box(n, $('caller').offsetLeft, $('caller').offsetTop))])];
}

/** Whatever has to be seen first: the end, what is new in an old silo, what raiders did when nobody was looking any more, or a fight. */
export async function greet() {
  const s = ui.state;
  if (s.meta.gameOver) { await onEnd(); return; }
  const { news26, news27 } = s.flags; // news26 is what the old things came to, in scrap, or true
  if (news26 || news27) openWhatsNew({ city: !!news26, scrap: +news26 }, () => { ui.store.dispatch({ type: 'FLAG', flags: { news26: false, news27: false } }); greet(); });
  else if (unread(s) && !fighting) { await openReport(unread(s)); greet(); }
  else if (s.fight && !s.fight.quiet) await fight();
  else draw();
}

let fighting = false;
async function fight() {
  if (fighting || !ui.state.fight || ui.state.fight.quiet) return;
  fighting = true;
  closeSheets(true);
  try { await openFight(); } finally { fighting = false; }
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
  on('news', (item) => { if (!told(item) && playing && !(alarming(item) && slowFor(item, raidOver))) hear(item); });
  on('started', () => { if (playing) audio.play('day'); });
  on('sheet', draw);
  on('game-over', () => { if (playing) greet(); });
  on('fight', () => fight());
  // The clock and the card have their own times to keep. While raiders run down the stair nothing lies on the glass.
  let last = 0;
  ui.game.onFrame(() => { document.body.classList.toggle('walking', !!walkNow()); const t = performance.now(); if (t - last > F.shellMs) { last = t; runClock(playing); drawCard(); layOver(); } });
}

/** The player is through the door, or back at it. */
export function play(yes) { playing = yes; touch(); if (yes) knowNeeds(); draw(); }
export function resetShell() { said = null; resetNews(); resetSpeeds(); met.clear(); resetHud(); $('nav').dataset.has = ''; delete $('caller').dataset.id; }
