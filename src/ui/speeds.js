/**
 * speeds.js: how fast the clock runs, and everything that makes it stand still.
 *
 * The four buttons at the thumb are always there and always answer at once.
 * The clock slows down by itself for two things only: a raid, and the first
 * time a bar at the top turns red. Then it says why.
 */
import { BAL } from '../config/balance.js';
import { needs } from '../sim/needs.js';
import { noBed } from '../sim/reckon.js';
import { started } from '../sim/guide.js';
import { el, emblem, same, sheetOpen } from './kit.js';
import { ui } from './ctx.js';
import { hear, goneOn } from './news.js';
import { openHelp } from './needPages.js';
import { openAway } from './today.js';

const SPEEDS = [[0, 'pause', 'Pause'], [1, 'play', 'Usual speed'], [3, 'fast', 'Three times as fast'], [8, 'faster', 'Eight times as fast']];
const WHY = { homes: noBed, food: () => 'Not enough food.', water: () => 'Not enough water.', power: () => 'Not enough power.' };

let speed = 1, afterSheet = 0;
let touched = 0; // when the glass was last touched
let redraw = () => {};
const seen = new Set(); // bars that have turned red since the game was opened
const old = new Set(); // bars that were red when it was, until they have been right once: in a new silo that is food and water

export const speedNow = () => speed;
export function setSpeed(n) { speed = n; afterSheet = 0; if (n > 1) goneOn(); redraw(); }
/** One tap back to the speed the player had. */
export const goOn = (n) => el('button.card-act.go-on', { type: 'button', 'aria-label': `Go on. ${SPEEDS.find((x) => x[0] === n)[2]}`, onclick: () => setSpeed(n) }, emblem(SPEEDS.find((x) => x[0] === n)[1], 20), 'Go on');
/** In a new silo the clock starts once there will be food and water. */
const notStarted = () => ui.state.wait === 'start' && !started(ui.state);

export function mountSpeeds(draw) {
  redraw = draw;
  touch();
  for (const what of ['pointerdown', 'keydown', 'wheel']) document.addEventListener(what, touch, { capture: true, passive: true });
}
export function touch() { touched = performance.now(); }

export function drawSpeeds(playing) {
  const box = document.getElementById('controls'), s = ui.state;
  if (!playing || s.meta.gameOver) { if (box.firstChild) box.replaceChildren(); return; }
  const next = el('div', notStarted() ? el('span.ctl-hint', 'The clock starts when both are being built.')
    : el('div.speeds', { role: 'group', 'aria-label': 'Speed' }, SPEEDS.map(([n, icon, name]) => el(`button.speed${speed === n ? '.on' : ''}`, { type: 'button', dataset: { speed: String(n) }, 'aria-label': name, 'aria-pressed': speed === n ? 'true' : 'false', onclick: () => setSpeed(n) }, emblem(icon, 22)))),
  s.guide.done ? el('button.ctl', { type: 'button', id: 'help', 'aria-label': 'What could I do?', onclick: () => openHelp() }, emblem('help', 26)) : null);
  // Left alone while nothing about it has changed, so a finger already on a button is never robbed of it.
  if (!same(el('div', [...box.childNodes].map((n) => n.cloneNode(true))), next)) box.replaceChildren(...next.childNodes);
}

/** Bars that are red, and that nothing being built will put right. In a new silo they do not count until the clock has started. */
const red = () => (notStarted() ? [] : needs(ui.state).filter((n) => n.level === 'short' && !n.soon));

/** The first time a bar turns red the clock comes down to where it can be watched, and says why. */
export function watchNeeds(playing) {
  if (!playing) return;
  const now = red();
  for (const id of old) if (!now.some((n) => n.id === id)) old.delete(id);
  for (const { id, more } of now) {
    if (old.has(id) || seen.has(id) || id === 'work') continue;
    seen.add(id);
    if (speed <= 1) continue;
    hear({ kind: 'short', tone: 'bad', who: [], need: id, slowed: speed, text: `${WHY[id]?.(ui.state) || more} The clock slowed down.` });
    speed = 1;
  }
}

/** Set the clock as it should be now. */
export function runClock(playing) {
  const { loop } = ui.game, now = performance.now(), open = sheetOpen();
  loop.setSpeed(speed);
  if (open) afterSheet = now + BAL.time.waitAfterMs;
  loop.hold('sheet', open || now < afterSheet || !!ui.renderer.carry);
  if (playing && !open && speed && !notStarted() && !ui.state.meta.gameOver && now - touched > BAL.time.awayMs) openAway(() => { touch(); redraw(); });
}

/** Another silo, or the same one opened again: what is red now is not news. */
export function resetSpeeds() { speed = 1; afterSheet = 0; seen.clear(); old.clear(); }
export function knowNeeds() { for (const { id } of red()) old.add(id); }
