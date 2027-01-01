/**
 * page.mjs: the game in a browser, held the way a phone holds it. What every
 * suite that opens one shares: starting it, going through the opening, fingers,
 * reading what is on the glass, and what must be true of it at any moment.
 */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BAL, TIME } from '../src/config/balance.js';
import { browserPath } from '../tools/chromium.mjs';
import { freePort } from '../tools/port.mjs';
import { newSilo, look, fight } from './sensible.mjs';

export const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
/** `tiny` is the small one with the browser's own bars on. */
export const PHONES = { tiny: [375, 553], small: [375, 667], usual: [390, 844], big: [430, 932] };

// ------------------------------------------------------------- opening it ---

/** One server and one browser for a suite. */
export async function start() {
  const port = Number(process.env.PORT || await freePort());
  const server = spawn(process.execPath, [join(ROOT, 'tools/serve.mjs')], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, PORT: String(port) } });
  for (let i = 0; i < 100; i++) { if (await fetch(`http://localhost:${port}/`).then(() => true, () => false)) break; await new Promise((r) => setTimeout(r, 100)); }
  const browser = await chromium.launch({ executablePath: browserPath(), args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  return { port, browser, stop: async () => { await browser.close(); server.kill(); } };
}

/** What a phone is, for a browser. */
export const like = (size = 'usual', more = {}) => ({ viewport: { width: PHONES[size][0], height: PHONES[size][1] }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, ...more });

/** A phone with the game on it, still at the title. Everything that goes wrong is kept in `errors`. */
export async function phone({ browser, port }, { size = 'usual', calm = false } = {}) {
  const ctx = await browser.newContext(like(size, { serviceWorkers: 'block', reducedMotion: calm ? 'reduce' : 'no-preference' }));
  const page = await ctx.newPage(), errors = [];
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errors.push(`${e.message} ${(e.stack || '').split('\n')[1] || ''}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  const p = { page, ctx, errors, size, width: PHONES[size][0], height: PHONES[size][1], do: (fn, arg) => page.evaluate(fn, arg), wait: (ms) => page.waitForTimeout(ms) };
  await page.goto(`http://localhost:${port}/`);
  await atTitle(p);
  return p;
}
export const atTitle = (p) => p.page.waitForFunction(() => window.DEEPWATER && document.querySelector('#title-primary:not([disabled])'), null, { timeout: 30000 });

/** In at the door, and through the opening if the silo is a new one. Whoever is told about an old silo first is asked how hard the new one should be on the page after. */
export async function enter(p) {
  const told = await p.do(() => !!document.querySelector('.title-kept') && !document.querySelector('#title-new:not([hidden])'));
  await tap(p, '#title-primary'); if (told) { await p.page.waitForSelector('.title-diff'); await tap(p, '#title-primary'); }
  await p.page.waitForSelector('#title', { state: 'detached' });
  await p.page.waitForFunction(() => document.querySelector('.cold-open') || DEEPWATER.store.state.flags.lit);
  if (await p.page.locator('.cold-open').count()) await lightUp(p);
}
/** The dark, and the lights. `meanwhile` is done with the lights on and Start not pressed yet. */
export async function lightUp(p, meanwhile = null) {
  await p.page.waitForSelector('.cold-go.in');
  await tap(p, '.cold-go');
  await p.page.waitForSelector('.cold-open.lit .cold-go.in');
  await meanwhile?.();
  await tap(p, '.cold-go');
  await p.page.waitForSelector('.cold-open', { state: 'detached' });
}

/** Put a silo on the screen as if it had just been opened. */
export async function show(p, state) {
  await p.do((s) => { const D = DEEPWATER; D.closeSheets(true); D.game.reset(s); D.renderer.reset(); D.setSpeed(1); D.ui.renderer.carry = null; D.greet(); D.draw(); }, state);
  await still(p);
}

// ------------------------------------------------------- silos to look at ---

const copy = (state) => JSON.parse(JSON.stringify(state));

/** One silo at several ages, played by test/sensible.mjs: {day: state}, each as its day begins. */
export function silos(days, seed = 3) {
  const out = {};
  moments({ all: (s) => { if (s.clock.shift === 0 && days.includes(s.clock.day)) out[s.clock.day] = copy(s); return s.clock.day > Math.max(...days); } }, { seed });
  return out;
}

/** The first time something is so in a silo that is being played, before the player has done anything about it: {name: state}. What one silo never has is looked for in the next. */
export function moments(wanted, { seed = 3, days = 90, silos = 6 } = {}) {
  const out = {}, left = new Map(Object.entries(wanted));
  for (let n = 0; n < silos && left.size; n++) {
    const game = newSilo({ seed: seed + n });
    const seen = () => { for (const [name, is] of left) if (is(game.state)) { out[name] = copy(game.state); left.delete(name); } };
    game.state.flags.lit = true; // the lights were turned on long ago
    seen();
    for (let i = 0; i < days * TIME.cyclesPerDay && left.size && !game.state.meta.gameOver; i++) { look(game); game.runParts(1); seen(); fight(game); }
  }
  if (left.size) throw new Error(`In ${silos} silos and ${days} days there was never: ${[...left.keys()].join(', ')}`);
  return out;
}

// --------------------------------------------------------------- fingers ---

/** Until everything that is on its way somewhere has got there. It runs in the page. */
export const STILL = () => Promise.race([
  new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(Promise.all(document.getAnimations().filter((a) => Number.isFinite(a.effect?.getComputedTiming().endTime)).map((a) => a.finished.catch(() => {}))))))),
  new Promise((r) => setTimeout(r, 1500)),
]).then(() => {});
export const still = (p) => p.do(STILL);

/** Two taps in one place count as one if they are quick (ui/twice.js), and a fast machine is quicker than a finger. */
async function apart(p, x, y) {
  const { twiceMs, twicePx } = BAL.feel, left = p.last && Math.hypot(x - p.last.x, y - p.last.y) < twicePx * 2 ? twiceMs + 40 - (Date.now() - p.last.t) : 0;
  if (left > 0) await p.wait(left);
}
/** Tap one place on the glass. */
export async function touch(p, x, y) { await apart(p, x, y); await p.page.touchscreen.tap(x, y); p.last = { x, y, t: Date.now() }; }
/** Tap one thing: a selector. `then`: what to wait for besides, for a tap that starts the page again. */
export async function tap(p, sel, then = null) {
  const it = p.page.locator(sel).first();
  await it.scrollIntoViewIfNeeded();
  const b = await it.boundingBox(), at = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  await apart(p, at.x, at.y);
  const [got] = await Promise.all([then && p.page.waitForEvent(then), it.tap()]);
  p.last = { ...at, t: Date.now() };
  if (then !== 'load') await still(p);
  return got;
}
const TOP = '#sheet-root .sheet:last-child';
/** Press a button of the sheet that is open, by what it does. */
export const press = (p, act) => tap(p, `${TOP} [data-act="${act}"]:not([aria-disabled])`);
/** The sheet that is open: its name, or what it says. */
export const open = (p) => p.do(() => document.querySelector('#sheet-root .sheet:last-child')?.className.match(/s-(\w+)/)[1] || null);
export const says = (p, sel = TOP) => p.do((q) => (document.querySelector(q)?.innerText || '').replace(/\s+/g, ' ').trim(), sel);
/** Is there one like this on the sheet that is open? */
export const has = (p, sel) => p.do((q) => !!document.querySelector(q), `${TOP} ${sel}`);
export const shut = (p) => p.do(() => { DEEPWATER.closeSheets(true); });

/** Where on the glass a floor can be tapped: {x, y}, or null. Never on the strip, a button or the stair, nor so near under a button that a finger is on both. */
const spotOn = (p, n) => p.do((n) => {
  const r = DEEPWATER.renderer, box = document.getElementById('silo-canvas').getBoundingClientRect();
  for (let y = box.top + 6; y < Math.min(innerHeight, box.bottom) - 6; y += 6) for (const at of [0.72, 0.3, 0.6, 0.85]) {
    const x = box.left + box.width * at, h = r.hitTest(x, y), up = r.hitTest(x, y - 8), down = r.hitTest(x, y + 8);
    if (h?.floor === n && up?.floor === n && down?.floor === n && !h.onStair && [0, 12].every((up) => document.elementFromPoint(x, y - up)?.id === 'silo-canvas')) return { x, y };
  }
  return null;
}, n);
/** Until the silo has stopped moving under the glass. */
export const settled = (p) => p.do(() => new Promise((done) => {
  const r = DEEPWATER.renderer, end = performance.now() + 2500;
  let was = null, same = 0;
  (function look() { const is = `${r.camY.toFixed(1)} ${r.scale.toFixed(3)}`; same = is === was ? same + 1 : 0; was = is; if (same > 5 || performance.now() > end) done(); else requestAnimationFrame(look); }());
}));
/** Tap a floor on the picture, the silo moved to it first if it is out of sight. False when it cannot be reached. */
export async function tapLevel(p, n) {
  await settled(p);
  let at = await spotOn(p, n);
  if (!at) { await p.do((n) => DEEPWATER.renderer.focusFloor(n, true, 0.4), n); await settled(p); at = await spotOn(p, n); }
  if (!at) return false;
  await touch(p, at.x, at.y);
  await p.wait(320); // it waits to see whether it was the first of two
  await still(p);
  return true;
}

/** Fingers that move: a list of [x, y] for each finger, a step at a time. `lift`: they rest first, until they have somebody in the hand. */
export async function fingers(p, steps, { each = 14, lift = false } = {}) {
  p.cdp ??= await p.ctx.newCDPSession(p.page);
  const at = (type, points) => p.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id, radiusX: 12, radiusY: 12, force: 1 })) });
  await at('touchStart', steps[0]);
  if (lift) await p.page.waitForFunction(() => DEEPWATER.renderer.carry, null, { timeout: 4000 }).catch(() => {});
  for (const points of steps.slice(1)) { await at('touchMove', points); await p.wait(each); }
  await at('touchEnd', []);
}
/** From one place to another in so many steps. */
export const line = ([x, y], [u, v], n = 8) => Array.from({ length: n + 1 }, (_, i) => [[x + ((u - x) * i) / n, y + ((v - y) * i) / n]]);

// ------------------------------------------------------------- the clock ---

/** The clock at many times what the buttons say, to get through a day. Whatever makes it stand still or slow down still does. */
export const hurry = (p, times = 30) => p.do((k) => { const { loop } = DEEPWATER.game; delete loop.setSpeed; const set = loop.setSpeed; loop.setSpeed = (n) => set.call(loop, n * k); }, times);

// ------------------------------------------------- what must always be so ---

/** Everything wrong with the screen as it stands: words, edges, and buttons too small for a thumb. It runs in the page. */
export const FAULTS = () => {
  const out = [], W = innerWidth, H = innerHeight, name = (n) => `${n.className?.baseVal ?? (n.className || n.id || n.tagName)}: ${(n.textContent || n.ariaLabel || '').trim().slice(0, 40)}`;
  const words = document.body.innerText;
  for (const bad of ['undefined', 'NaN', '[object', 'Infinity', 'null']) if (words.includes(bad)) out.push(`the screen says ${bad}`);
  if (document.documentElement.scrollWidth > W + 1) out.push(`the page is ${document.documentElement.scrollWidth} wide on a ${W} phone`);
  const seen = (n) => { const r = n.getBoundingClientRect(); if (!r.width || !r.height) return null; const top = document.elementFromPoint(Math.min(W - 2, Math.max(1, r.x + r.width / 2)), Math.min(H - 2, Math.max(1, r.y + r.height / 2))); return top && (n === top || n.contains(top) || (top.tagName === 'BUTTON' && top.contains(n))) ? r : null; }; // a button that is wider to a thumb than to the eye lies over its own words
  const sideways = (n) => n.closest('.kin, .lvl-row, .pills, .workers, .gate-faces'); // rows that are pulled along with a finger
  for (const b of document.querySelectorAll('button')) {
    const r = seen(b);
    if (!r) continue;
    if (Math.min(r.width, r.height) < 32 || Math.max(r.width, r.height) < 40) out.push(`too small to press, ${Math.round(r.width)}x${Math.round(r.height)}: ${name(b)}`);
    if ((r.left < -1 || r.right > W + 1) && !sideways(b)) out.push(`off the side: ${name(b)}`);
    if (!b.textContent.trim() && !b.getAttribute('aria-label')) out.push(`a button with no name: ${name(b)}`);
    if (/\.$/.test(b.querySelector('.act-label')?.textContent.trim())) out.push(`a button with a full stop: ${name(b)}`);
  }
  for (const n of document.querySelectorAll('.top *, .card-row *, .controls *, .nav *, .sheet *, .title-menu *, .title-plate *, .cold-open *, .ending *, .hello *, #toast-root *')) {
    if (n.children.length || !n.textContent.trim() || !seen(n)) continue;
    const css = getComputedStyle(n), r = n.getBoundingClientRect();
    if (n.scrollWidth > n.clientWidth + 2 && n.clientWidth && css.display !== 'inline' && css.overflow !== 'visible') out.push(`words cut off: ${name(n)}`);
    if ((r.right > W + 1 || r.left < -1) && !sideways(n)) out.push(`words off the side: ${name(n)}`);
    if (parseFloat(css.fontSize) < 12) out.push(`words of ${css.fontSize}: ${name(n)}`);
  }
  // What the top of a sheet says is not under its own buttons, and the way on is never below the edge.
  const sheet = document.querySelector('#sheet-root .sheet:last-child');
  for (const b of sheet?.querySelectorAll(':scope > .sheet-shut, :scope > .sheet-back') || []) {
    const r = b.getBoundingClientRect();
    if (r.left < 0 || r.right > W || r.top < 0 || r.bottom > H) out.push(`the way out is off the screen: ${name(b)}`);
    for (const n of sheet.querySelectorAll('.sheet-body h2, .sheet-body h2 ~ p, .sheet-body input')) {
      const range = document.createRange(); range.selectNodeContents(n);
      for (const q of n.tagName === 'INPUT' ? [n.getBoundingClientRect()] : range.getClientRects()) if (q.width && q.left < r.right - 6 && q.right > r.left + 6 && q.top < r.bottom - 6 && q.bottom > r.top + 6) { out.push(`${b.className} is on top of words: ${name(n)}`); break; }
    }
  }
  for (const b of sheet?.querySelectorAll('.sheet-foot .act, .fight-foot .act') || []) { const r = b.getBoundingClientRect(); if (r.bottom > H + 1 || r.top < 0) out.push(`a main button is off the screen: ${name(b)}`); }
  return [...new Set(out)];
};
export const faults = (p) => p.do(FAULTS);

/** Faults found on the way, each with where it was. With --shots a picture of each step too, in .shots. */
const SHOTS = process.argv.includes('--shots') ? join(ROOT, '.shots') : null;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
export function watcher(p, suite) {
  const bad = [];
  return { bad, async see(where, look = true) { if (look) for (const f of await faults(p)) bad.push(`${where}: ${f}`); if (SHOTS) await p.page.screenshot({ path: join(SHOTS, `${suite}-${where}.png`) }); } };
}
