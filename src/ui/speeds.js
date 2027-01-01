/**
 * speeds.js: how fast the clock runs, and everything that makes it stand still.
 *
 * The four buttons at the thumb are always there and always answer at once.
 * The clock slows down by itself the first time there is not enough of
 * something people live on, but never for that right after a tap; on the
 * morning of a day raiders come whom the Gate might not hold; and for a fight
 * far away that is worth seeing. It says why, and one tap has it as it was. For
 * a raid it stands still, and goes on afterwards as fast as it was.
 *
 * Beside them, for a while after something was built or made better: Undo.
 */
import { BAL } from '../config/balance.js';
import { needs } from '../sim/needs.js';
import { started } from '../sim/guide.js';
import { el, emblem, same, sheetOpen } from './kit.js';
import { ui, choose } from './ctx.js';
import { hear, goneOn } from './news.js';
import { openHelp } from './help.js';
import { openAway } from './today.js';

const SPEEDS = [[0, 'pause', 'Pause'], [1, 'play', 'Usual speed'], [3, 'fast', 'Three times as fast'], [8, 'faster', 'Eight times as fast']];
const STRAY_MS = 500; // how long a button that comes up by itself takes no taps
const JUST_MS = 2000; // so soon after a tap the clock is not taken out of the player's hand
const WHY = { food: () => 'Not enough food.', water: () => 'Not enough water.', power: () => 'Not enough power.' };

let speed = 1, afterSheet = 0;
let back = null; // {to, over}: the speed before it was slowed for something that ends, and whether that is over
let touched = 0; // when the glass was last touched
let look = 0; // the next look at a bar that turned red under a finger
let redraw = () => {};
let undo = null; // {back: gives the answer that takes the last choice back, until}
const seen = new Set(); // bars that have turned red since the game was opened
const old = new Set(); // bars that were red when it was, until they have been right once: in a new silo that is food and water

export const speedNow = () => speed;
export function setSpeed(n) { speed = n; back = null; afterSheet = 0; if (n > 1) goneOn(); redraw(); }
/** One tap back to the speed the player had. `since`: when it came up. A finger that was on its way to something else must not press it. */
export const goOn = (n, since = 0) => el('button.card-act.go-on', { type: 'button', 'aria-label': `Go on. ${SPEEDS.find((x) => x[0] === n)[2]}`, onclick: () => { if (performance.now() - since > STRAY_MS) setSpeed(n); } }, emblem(SPEEDS.find((x) => x[0] === n)[1], 20), 'Go on');
/** In a new silo the clock starts once there will be food and water. */
const notStarted = () => ui.state.wait === 'start' && !started(ui.state);

export function mountSpeeds(draw) {
  redraw = draw;
  touch();
  for (const what of ['pointerdown', 'keydown', 'wheel']) document.addEventListener(what, touch, { capture: true, passive: true });
}
/** The last choice can be taken back: for so long, and for as long as it still can. `back()` is the answer that does it. */
export function offerUndo(back) { undo = { back, until: performance.now() + BAL.screen.undoMs, n: (undo?.n || 0) + 1 }; redraw(); }
function canUndo() {
  if (undo?.back && (performance.now() >= undo.until || !undo.back().ok)) undo = { n: undo.n };
  return !!undo?.back;
}
function takeBack() {
  if (!canUndo()) return;
  const a = undo.back(); undo = { n: undo.n };
  choose(a, { title: 'As it was.', line: a.back ? 'You have all of it back.' : '', sound: 'cancel' });
  redraw();
}
export function touch() { touched = performance.now(); }

export function drawSpeeds(playing) {
  const box = document.getElementById('controls'), s = ui.state;
  if (!playing || s.meta.gameOver) { if (box.firstChild) box.replaceChildren(); return; }
  const next = el('div', notStarted() ? el('span.ctl-hint', 'The clock starts when both are being built.')
    : el('div.speeds', { role: 'group', 'aria-label': 'Speed' }, SPEEDS.map(([n, icon, name]) => el(`button.speed${speed === n ? '.on' : ''}`, { type: 'button', dataset: { speed: String(n) }, 'aria-label': name, 'aria-pressed': speed === n ? 'true' : 'false', onclick: () => setSpeed(n) }, emblem(icon, 22)))),
  canUndo() ? el('button.undo', { type: 'button', id: 'undo', dataset: { n: String(undo.n) }, onclick: takeBack }, 'Undo', el('i', { style: { animationDuration: `${BAL.screen.undoMs}ms` } })) : null,
  s.guide.done ? el('button.ctl', { type: 'button', id: 'help', 'aria-label': 'What could I do?', onclick: () => openHelp() }, emblem('help', 26)) : null);
  // Left alone while nothing about it has changed, so a finger already on a button is never robbed of it.
  if (!same(el('div', [...box.childNodes].map((n) => n.cloneNode(true))), next)) box.replaceChildren(...next.childNodes);
}

/** Bars that are red, and that nothing being built will put right. In a new silo they do not count until the clock has started. */
const red = () => (notStarted() ? [] : needs(ui.state).filter((n) => n.level === 'short' && !n.soon));

/** The first time a bar turns red the clock comes down to where it can be watched, and says why. */
export function watchNeeds(playing) {
  if (!playing) return;
  const now = red(), just = performance.now() - touched < JUST_MS;
  for (const id of old) if (!now.some((n) => n.id === id)) old.delete(id);
  for (const { id, more } of now) {
    if (old.has(id) || seen.has(id) || !WHY[id]) continue; // what anybody would go hungry, cold or in the dark for. Raiders are told of when they set out
    if (just && speed > 1) { clearTimeout(look); look = setTimeout(redraw, JUST_MS); continue; } // in a moment, if it is still so
    seen.add(id);
    if (speed <= 1 || just) continue;
    hear({ kind: 'short', tone: 'bad', who: [], need: id, slowed: speed, text: `${WHY[id](ui.state) || more} The clock slowed down.` });
    speed = 1;
  }
}

/** Down to where it can be watched for this one piece of news, which says so, and by itself back to where it was as soon as it is `over()`, unless somebody has set it since. False if it ran no faster than that anyway. */
export function slowFor(item, over) {
  if (speed <= 1) return false;
  hear({ ...item, slowed: speed, text: `${item.text} The clock slowed down.`.trim() });
  back = { to: speed, over }; speed = 1;
  redraw();
  return true;
}

/** Set the clock as it should be now. */
export function runClock(playing) {
  const { loop } = ui.game, now = performance.now(), open = sheetOpen();
  if (undo?.back && !canUndo()) redraw();
  if (back?.over()) { speed = back.to; back = null; redraw(); }
  loop.setSpeed(speed);
  if (open) afterSheet = now + BAL.time.waitAfterMs;
  loop.hold('sheet', open || now < afterSheet || !!ui.renderer.carry);
  if (playing && !open && speed && !notStarted() && !ui.state.meta.gameOver && now - touched > BAL.time.awayMs) openAway(() => { touch(); redraw(); });
}

/** Another silo, or the same one opened again: what is red now is not news. */
export function resetSpeeds() { speed = 1; back = undo = null; afterSheet = 0; seen.clear(); old.clear(); }
export function knowNeeds() { for (const { id } of red()) old.add(id); }
