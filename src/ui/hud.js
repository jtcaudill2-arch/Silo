/**
 * hud.js: the top of the screen. How many people there are and how many beds,
 * the scrap and the coils, the day, and a bar for each thing people need.
 *
 * A bar is a length, a line that means "enough for today", and a look for
 * fine, tight and short that does not hang on its colour alone. What is being
 * built shows in it as a paler length, so nothing is an alarm that has been
 * seen to. Numbers run to their new value, so nothing at the top ever jumps.
 */
import { theSilo } from '../data/silos.js';
import { BAL, TIME } from '../config/balance.js';
import { reckon } from '../sim/reckon.js';
import { scrapADay } from '../sim/rivals.js';
import { asks } from '../sim/gate.js';
import { needs, bedsLeft } from '../sim/needs.js';
import { coilsKnown } from '../sim/workshop.js';
import { moodOf } from '../sim/comfort.js';
import { started } from '../sim/guide.js';
import { whoText } from '../sim/raids.js';
import { getEnemy } from '../data/enemies.js';
import { el, emblem, framed } from './kit.js';
import { bannerPicture } from './pictures.js';
import { ui } from './ctx.js';
import { PICS, TIMES, many, short, signed, shortSigned } from './words.js';
import { openNeed, openMood, openScrap, openNextUp } from './needPages.js';
import { openToday } from './today.js';
import { openSettings } from './settings.js';
import { openLevel } from './level.js';
import { findWork, withoutWork } from './people.js';
import { raidWhen, foePicture, upper } from './squads.js';

const $ = (id) => document.getElementById(id);
const put = (node, text) => { if (node.textContent !== text) node.textContent = text; };
const MOODS = { Happy: 'mood_happy', Fine: 'mood_fine', Unhappy: 'mood_unhappy' };
const SAYS = { good: 'enough', tight: 'just enough', short: 'not enough' };

const bars = new Map(); // need id -> its nodes
let counted = null, scrap = null, coils = null; // the numbers that run

export function mountHud() {
  $('gear').append(emblem('settings', 26));
  $('gear').addEventListener('click', () => openSettings());
  $('day').addEventListener('click', () => openToday());
  $('mood').addEventListener('click', () => openMood());
  $('people').addEventListener('click', () => (noWork(ui.state) ? findWork() : openNextUp()));
  $('scrap').addEventListener('click', () => openScrap());
  $('next').addEventListener('click', () => openLevel(1));
  $('people').append(el('span.count-top', el('b'), el('span')), el('span.count-room'));
  $('scrap').append(emblem('scrap', 22), el('b.scrap-n'), el('small'), emblem('coil', 22), el('b.coil-n'));
  counted = running($('people').querySelector('b'), String, BAL.screen.rollEachMs);
  scrap = running($('scrap').querySelector('.scrap-n'), short);
  coils = running($('scrap').querySelector('.coil-n'), String, BAL.screen.rollEachMs);
}

/** Everything at the top, as it is now. */
export function drawHud() {
  const s = ui.state, r = reckon(s), list = needs(s), beds = bedsLeft(s), idle = noWork(s), line = idle ? `${idle} without work` : roomLine(s);
  drawMood(moodOf(s).word);
  const more = counted.to(r.people);
  if (more > 0) grew(more);
  put($('people').querySelector('.count-top span'), r.people === 1 ? 'person' : 'people');
  put($('people').querySelector('.count-room'), line);
  $('people').dataset.room = idle ? 'idle' : r.people > beds.beds ? 'over' : beds.free ? 'free' : 'full';
  $('people').setAttribute('aria-label', `${many(r.people, 'person', 'people')}, ${line.toLowerCase()}`);
  drawScrap(s, r);
  drawBars(list, !started(s));
  drawDay(s.clock);
  drawRaiders(s);
}

/** What to look at when many have nothing to do: that, and not the beds, as long as there are some free. */
const noWork = (s) => (bedsLeft(s).free ? withoutWork(s) : 0);
/** "Beds for 120": how many could live here. The same words for another page. */
export const roomLine = (s) => `Beds for ${bedsLeft(s).beds}`;

/** Scrap over coils. Until there is one to be had it is the scrap, and how much of it a day brings. */
function drawScrap(s, r) {
  const node = $('scrap'), day = scrapADay(s), two = coilsKnown(s), have = `${Math.floor(s.stores.scrap)} scrap`;
  node.classList.toggle('coiled', two);
  scrap.to(Math.floor(s.stores.scrap));
  put(node.querySelector('small'), `${shortSigned(day)} a day`);
  if (coils.to(s.stores.coils) > 0) popped(node.querySelector('.coil-n'));
  node.setAttribute('aria-label', two ? `${have}, ${many(s.stores.coils, 'coil')}` : `${have}, ${signed(day)} a day`);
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

/** The line under the bars, and only while they are on their way. */
function drawRaiders(s) {
  const node = $('next'), raid = raiders(s), is = raid && `${raid.from} ${raid.enemy} ${raid.day}`;
  node.hidden = !raid;
  if (!raid) return;
  if (node.dataset.is !== is) {
    node.dataset.is = is;
    node.replaceChildren(...[foePicture(raid.enemy, 34), el('b'), emblem(getEnemy(raid.enemy).kind, 24), raid.from ? framed(`banner ${raid.from} 18`, 'raid-flag', () => bannerPicture(raid.from, { w: 18, h: 25 })) : null].filter(Boolean));
  }
  const full = `${whoText(raid)}, ${raidWhen(s)}`;
  node.setAttribute('aria-label', full);
  // Where there is no room for all of it only their name: the red line and their banner say the rest.
  put(node.querySelector('b'), raid.from && full.length * LETTER > innerWidth - BESIDE ? `${upper(theSilo(raid.from))}, ${raidWhen(s)}` : full);
}

// ------------------------------------------------------ numbers that run ---

/** A small jump, every time anew. */
function popped(node) { node.classList.remove('grew'); void node.offsetWidth; node.classList.add('grew'); }

/** More people than a moment ago: the number jumps, and says how many. */
function grew(n) {
  popped($('people').querySelector('.count-top'));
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
  bars.clear(); counted?.clear(); scrap?.clear(); coils?.clear();
  delete $('mood').dataset.mood; delete $('next').dataset.is;
}
