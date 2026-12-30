/**
 * hud.js: the top of the screen. How many people there are and how many there
 * is room for, the scrap, the day, and a bar for each thing people need.
 *
 * A bar is a length, a line that means "enough for today", and a look for
 * fine, tight and short that does not hang on its colour alone. What is being
 * built shows in it as a paler length, so nothing is an alarm that has been
 * seen to. Numbers run to their new value, so nothing at the top ever jumps.
 */
import { theSilo } from '../data/silos.js';
import { BAL, TIME } from '../config/balance.js';
import { reckon } from '../sim/reckon.js';
import { sends } from '../sim/rivals.js';
import { asks } from '../sim/gate.js';
import { needs, roomFor, comesNext } from '../sim/needs.js';
import { moodOf } from '../sim/comfort.js';
import { started, grandSpot, oneMore } from '../sim/guide.js';
import { whoText } from '../sim/raids.js';
import { getEnemy } from '../data/enemies.js';
import { el, emblem, framed } from './kit.js';
import { bannerPicture } from './pictures.js';
import { ui } from './ctx.js';
import { PICS, TIMES, short, signed, shortSigned } from './words.js';
import { openNeed, openMood, openScrap, openNextUp } from './needPages.js';
import { openToday } from './today.js';
import { openSettings } from './settings.js';
import { openLevel } from './level.js';
import { raidWhen, foePicture, upper } from './squads.js';

const $ = (id) => document.getElementById(id);
const put = (node, text) => { if (node.textContent !== text) node.textContent = text; };
const MOODS = { Happy: 'mood_happy', Fine: 'mood_fine', Unhappy: 'mood_unhappy' };
const LIVE = ['homes', 'food', 'water']; // what sets how many there is room for
const SAYS = { good: 'enough', tight: 'just enough', short: 'not enough' };

const bars = new Map(); // need id -> its nodes
let counted = null, scrap = null; // the two numbers that run

export function mountHud() {
  $('gear').append(emblem('settings', 26));
  $('gear').addEventListener('click', () => openSettings());
  $('day').addEventListener('click', () => openToday());
  $('mood').addEventListener('click', () => openMood());
  $('people').addEventListener('click', () => openNeed('homes'));
  $('scrap').addEventListener('click', () => openScrap());
  $('next').addEventListener('click', () => { const s = ui.state, x = grandSpot(s) || (!comesNext(s) && grandSpot(s, true)); if (raiders(s)) openLevel(1); else if (x) openLevel(x.floor); else openNextUp(); });
  $('people').append(el('span.count-top', el('b'), el('span')), el('span.count-room'));
  $('scrap').append(emblem('scrap', 22), el('span', el('b'), el('small')));
  counted = running($('people').querySelector('b'), String, BAL.screen.rollEachMs);
  scrap = running($('scrap').querySelector('b'), short);
}

/** Everything at the top, as it is now. */
export function drawHud() {
  const s = ui.state, r = reckon(s), list = needs(s), at = roomFor(s), room = roomText(s, list, at);
  drawMood(moodOf(s).word);
  const more = counted.to(at.people);
  if (more > 0) grew(more);
  put($('people').querySelector('.count-top span'), at.people === 1 ? 'person' : 'people');
  put($('people').querySelector('.count-room'), room.text);
  $('people').dataset.room = room.is;
  $('people').setAttribute('aria-label', `${at.people} people. ${room.text}`);
  const day = r.scrap + sends(s).reduce((k, x) => k + x.n, 0);
  scrap.to(Math.floor(s.stores.scrap));
  put($('scrap').querySelector('small'), `${shortSigned(day)} a day`);
  $('scrap').setAttribute('aria-label', `${Math.floor(s.stores.scrap)} scrap, ${signed(day)} a day`);
  drawBars(list, !started(s));
  drawDay(s.clock);
  drawNext(s, r.people);
}

/** The same words for another page. */
export const roomLine = (s) => roomText(s, needs(s), roomFor(s)).text;
/** "Room for 64". With more people than that it is what they are short of: "Beds for 48", "No water yet", or "Food coming". */
function roomText(s, list, { people, room }) {
  if (people <= room) return { text: `Room for ${room}`, is: people === room ? 'full' : 'free' };
  const short = list.filter((n) => LIVE.includes(n.id) && n.have < n.want).sort((a, b) => a.soon - b.soon || a.have - b.have)[0];
  const what = short.id === 'homes' ? 'Beds' : short.name;
  if (short.soon) return { text: `${what} coming`, is: 'full' };
  return { text: short.have > 0 ? `${what} for ${short.have}` : `No ${what.toLowerCase()}${s.guide.done ? '' : ' yet'}`, is: started(s) ? 'over' : 'full' };
}

function drawMood(mood) {
  const node = $('mood');
  if (node.dataset.mood === mood) return;
  const first = !node.dataset.mood;
  node.dataset.mood = mood;
  node.replaceChildren(emblem(MOODS[mood], 42, first ? '' : 'popped'));
  node.setAttribute('aria-label', `People are ${mood.toLowerCase()}. What they want`);
}

/** `calm`: the clock of a new silo has not started, so nothing is wrong yet, and the card says what to do. */
function drawBars(list, calm) {
  const box = $('needs');
  box.dataset.n = list.length;
  for (const n of list) {
    let b = bars.get(n.id);
    if (!b) {
      const fill = el('i'), then = el('u'), node = el('button.need', { type: 'button', dataset: { need: n.id }, onclick: () => openNeed(n.id) }, el('span.need-name', emblem(PICS[n.id], 17), el('span', n.name)), el('span.need-bar', then, fill));
      bars.set(n.id, b = { node, fill, then });
    }
    if (b.node.parentNode !== box) box.insertBefore(b.node, box.children[list.indexOf(n)] || null);
    const wide = `${Math.round(Math.max(0.08, n.share) * 100)}%`, then = n.coming.length ? `${Math.round(n.then * 100)}%` : '0', look = n.soon || (calm && n.level === 'short') ? 'soon' : n.level;
    if (b.wide !== wide) b.fill.style.width = b.wide = wide;
    if (b.goes !== then) b.then.style.width = b.goes = then;
    if (b.look !== look) { b.node.classList.remove('good', 'tight', 'short', 'soon'); b.node.classList.add(b.look = look); }
    b.node.setAttribute('aria-label', `${n.name}: ${n.soon ? 'more is on its way' : SAYS[n.level]}. ${n.id === 'safety' ? `${asks(ui.state)}: ` : ''}${n.line}`);
  }
  for (const [id, b] of bars) if (!list.some((n) => n.id === id)) { b.node.remove(); bars.delete(id); }
}

function drawDay({ day, shift, tickOfCycle }) {
  const node = $('day'), mark = shift < 3 ? 'sun' : 'moon';
  if (node.dataset.mark !== mark) { node.dataset.mark = mark; node.replaceChildren(emblem(mark, 21), el('span'), el('span.day-run', el('i'))); }
  put(node.children[1], `Day ${day}`);
  node.setAttribute('aria-label', `Day ${day}, ${TIMES[shift].toLowerCase()}. What happened`);
  node.querySelector('.day-run i').style.width = `${Math.round(((shift + tickOfCycle / TIME.ticksPerCycle) / TIME.cyclesPerDay) * 100)}%`;
}

const LETTER = 7.4, BESIDE = 131; // px: a letter of the raiders' line, and all that stands in it beside the words
/** Who is on the way to the Gate, until they are there. */
const raiders = (s) => (s.fight && !s.fight.quiet ? null : s.raids.coming);

/** The line under the bars: raiders on their way, or else, quietly, a Grand place that has been earned, or what growing brings next. */
function drawNext(s, n) {
  const node = $('next'), raid = raiders(s), next = s.guide.done ? comesNext(s) : null, grand = s.guide.done && (grandSpot(s) || (!next && grandSpot(s, true))), price = grand ? oneMore(s) : 0, can = grand && s.stores.scrap >= price, is = raid ? `${raid.from} ${raid.enemy} ${raid.day}` : 'quiet';
  node.hidden = !raid && !next && !grand;
  node.classList.toggle('raiders', !!raid);
  node.classList.toggle('earned', !raid && !!can);
  if (node.hidden) return;
  if (node.dataset.is !== is) {
    node.dataset.is = is;
    node.replaceChildren(...(raid ? [foePicture(raid.enemy, 34), el('b'), emblem(getEnemy(raid.enemy).kind, 24), raid.from ? framed(`banner ${raid.from} 18`, 'raid-flag', () => bannerPicture(raid.from, { w: 18, h: 25 })) : null].filter(Boolean) : [el('span')]));
  }
  if (raid) {
    const full = `${whoText(raid)}, ${raidWhen(s)}`;
    node.setAttribute('aria-label', full);
    // Where there is no room for all of it only their name: the red line and their banner say the rest.
    put(node.querySelector('b'), raid.from && full.length * LETTER > innerWidth - BESIDE ? `${upper(theSilo(raid.from))}, ${raidWhen(s)}` : full);
    return;
  }
  node.removeAttribute('aria-label');
  put(node.firstElementChild, grand ? (price ? 'One more place can be Grand' : 'You may make a place Grand') : `At ${next.at} people: ${next.text[0].toLowerCase()}${next.text.slice(1)}`);
  node.style.setProperty('--k', grand ? `${price ? Math.min(100, Math.round((s.stores.scrap / price) * 100)) : 100}%` : `${Math.min(100, Math.round((n / next.at) * 100))}%`);
}

// ------------------------------------------------------ numbers that run ---

/** More people than a moment ago: the number gives a small jump, and says how many. */
function grew(n) {
  const box = $('people').querySelector('.count-top');
  box.classList.remove('grew'); void box.offsetWidth; box.classList.add('grew');
  $('people').querySelector('.count-plus')?.remove();
  const plus = el('i.count-plus', { 'aria-hidden': 'true' }, `+${n}`);
  plus.addEventListener('animationend', () => plus.remove());
  $('people').append(plus);
}

/**
 * A number that runs to its new value. `each` more milliseconds for every one
 * it has to go, so ten people arriving are counted in and one is only a tick.
 * `to(n)` says how far that is: 0 when it was there already, or had no value yet.
 */
function running(node, say, each = 0) {
  let now = null, goal = null, from = 0, t0 = 0, takes = 0, going = 0;
  const stop = () => { cancelAnimationFrame(going); going = 0; };
  function step() {
    const k = Math.min(1, (performance.now() - t0) / takes), eased = 1 - (1 - k) ** 2;
    now = k < 1 ? Math.round(from + (goal - from) * eased) : goal;
    put(node, say(now));
    going = k < 1 ? requestAnimationFrame(step) : 0;
  }
  function to(n) {
    if (n === goal) return 0;
    const by = goal == null ? 0 : n - goal;
    goal = n;
    if (!by || ui.state.settings.reducedMotion || document.hidden) { stop(); now = n; put(node, say(n)); return by; }
    from = now; t0 = performance.now(); takes = Math.min(BAL.screen.rollMostMs, BAL.screen.rollMs + Math.abs(by) * each);
    if (!going) going = requestAnimationFrame(step);
    return by;
  }
  return { to, clear() { stop(); now = goal = null; } };
}

export function resetHud() {
  for (const b of bars.values()) b.node.remove();
  bars.clear(); counted?.clear(); scrap?.clear();
  delete $('mood').dataset.mood; delete $('next').dataset.is;
}
