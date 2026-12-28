/**
 * page.mjs: the game in a browser, held the way a phone holds it. What every
 * suite that opens one shares: starting it, getting past the door, tapping a
 * room on the picture, and what must be true of the screen at any moment.
 */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserPath } from '../tools/chromium.mjs';
import { freePort } from '../tools/port.mjs';
import { takeTheDesk } from './opening.mjs';
import { newSilo, playMorning, playDay } from './sensible.mjs';

export const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
/** `tiny` is the small one with the browser's own bars on. */
export const PHONES = { tiny: [375, 553], small: [375, 667], usual: [390, 844], big: [430, 932] };
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** One server and one browser for a suite. `args` are for tools/serve.mjs. */
export async function start(args = []) {
  const port = Number(process.env.PORT || await freePort());
  const server = spawn(process.execPath, [join(ROOT, 'tools/serve.mjs'), ...args], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, PORT: String(port) } });
  for (let i = 0; i < 50; i++) { if (await fetch(`http://localhost:${port}/`).then(() => true, () => false)) break; await wait(100); }
  const browser = await chromium.launch({ executablePath: browserPath(), args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  return { port, browser, stop: async () => { await browser.close(); server.kill(); } };
}

/** A phone with the game on it, still at the title. Everything that goes wrong is kept in `errors`. */
export async function phone({ browser, port }, { size = 'usual', path = '/', worker = false, context = null } = {}) {
  const [width, height] = PHONES[size];
  const ctx = context || await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: worker ? 'allow' : 'block' });
  const page = await ctx.newPage(), errors = [];
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(`${e.message} ${(e.stack || '').split('\n')[1] || ''}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  await page.goto(`http://localhost:${port}${path}`);
  await page.waitForSelector('#title-primary:not([disabled])', { timeout: 20000 });
  return { page, ctx, errors, width, height, do: (fn, arg) => page.evaluate(fn, arg) };
}

/** In at the door. A new silo also has its opening to go through. */
export async function enter(p) {
  await p.page.tap('#title-primary');
  await p.page.waitForSelector('#title', { state: 'detached', timeout: 10000 });
  if (await p.do(() => { const s = DEEPWATER.store.state; return !s.flags.lit && s.clock.day === 1 && s.clock.cycle === 0; })) await takeTheDesk(p.page, (sel) => p.page.tap(sel));
  await p.page.waitForTimeout(300);
}

/** Put a silo on the screen as if it had just been opened. */
export async function show(p, state) {
  await p.do((s) => { DEEPWATER.closeSheets(true); DEEPWATER.game.reset(s); DEEPWATER.renderer.reset(); DEEPWATER.renderer.frameLit(); DEEPWATER.greet(); DEEPWATER.draw(); }, state);
  await p.page.waitForTimeout(900); // the row of buttons has slid in
}

/** Silos of several ages, played by test/sensible.mjs: {day: state}, each as its day begins. */
export function silos(days, seed = 3) {
  const game = newSilo({ seed }), out = {};
  for (let d = 1; d <= Math.max(...days); d++) {
    if (days.includes(game.state.clock.day)) out[game.state.clock.day] = JSON.parse(JSON.stringify(game.state));
    playMorning(game); playDay(game);
  }
  if (days.includes(game.state.clock.day)) out[game.state.clock.day] = JSON.parse(JSON.stringify(game.state));
  return out;
}

/** Tap the picture where a room is, or a level's door. False when it is not on the glass. */
export async function tapPlace(p, { room, floor }) {
  await p.page.waitForTimeout(500);
  for (let i = 0, was = ''; i < 25; i++) { // until the picture has stopped moving, however busy the machine is
    const now = await p.do(() => { const b = document.getElementById('silo-canvas').getBoundingClientRect(), h = DEEPWATER.renderer.hitTest(b.left + b.width / 2, b.top + b.height / 2); return h ? `${Math.round(h.worldX)},${Math.round(h.worldY)}` : 'none'; });
    if (now === was) break;
    was = now;
    await p.page.waitForTimeout(80);
  }
  const at = await p.do(({ room, floor }) => {
    const r = DEEPWATER.renderer, box = document.getElementById('silo-canvas').getBoundingClientRect();
    const is = (x, y) => { const h = r.hitTest(x, y); return h && (room != null ? h.roomId === String(room) && !h.onStair : h.floor === floor); };
    for (let y = box.top + 4; y < box.bottom - 24; y += 10) for (let x = box.left + 20; x < box.right - 24; x += 12) {
      if (document.elementFromPoint(x + 12, y + 12)?.id === 'silo-canvas' && is(x, y) && is(x + 24, y + 24)) return { x: x + 12, y: y + 12 };
    }
    return null;
  }, { room, floor });
  if (!at) return false;
  await p.page.touchscreen.tap(at.x, at.y);
  await p.page.waitForTimeout(420);
  return true;
}

/** Press the orange card and follow where it points. Returns what it pointed at: "spots" is pressed there and then, the rest opens a sheet. */
export async function followCard(p) {
  await p.page.tap('#card');
  await p.page.waitForTimeout(350);
  // Somebody famous at the door is met at once; everything else is pointed at.
  if (await p.do(() => !!document.querySelector('.sheet.s-meet'))) return { button: 'door' };
  const to = await p.do(() => { const t = DEEPWATER.renderer.pointed, b = document.querySelector('.nav-btn.pointed, .caller.calling, .spots-btn.pointed'); return t ? { ...t } : b ? { button: { caller: 'ask', spots: 'spots' }[b.id] || b.dataset.panel } : null; });
  if (!to) return null;
  if (to.button) await p.page.tap({ ask: '#caller', spots: '#spots' }[to.button] || `.nav-btn[data-panel=${to.button}]`);
  else if (!(await tapPlace(p, to.room != null ? { room: to.room } : { floor: to.door || to.floor }))) return { ...to, missed: true };
  await p.page.waitForTimeout(300);
  return to;
}

/** Everything wrong with the screen as it stands: words, edges, and buttons too small for a thumb. */
export const faults = (p) => p.do(() => {
  const out = [], W = innerWidth, H = innerHeight, name = (n) => `${n.className || n.id || n.tagName}: ${n.textContent.trim().slice(0, 40)}`;
  const words = document.body.innerText;
  for (const bad of ['undefined', 'NaN', '[object', 'Infinity', 'null']) if (words.includes(bad)) out.push(`the screen says ${bad}`);
  if (document.documentElement.scrollWidth > W + 1) out.push(`the page is ${document.documentElement.scrollWidth} wide on a ${W} phone`);
  const seen = (n) => { const r = n.getBoundingClientRect(); if (!r.width || !r.height) return null; const top = document.elementFromPoint(Math.min(W - 2, Math.max(1, r.x + r.width / 2)), Math.min(H - 2, Math.max(1, r.y + r.height / 2))); return top && (n === top || n.contains(top)) ? r : null; };
  for (const b of document.querySelectorAll('button')) {
    const r = seen(b);
    if (!r) continue;
    if (Math.min(r.width, r.height) < 32 || Math.max(r.width, r.height) < 40) out.push(`too small to press, ${Math.round(r.width)}x${Math.round(r.height)}: ${name(b)}`);
    if ((r.left < -1 || r.right > W + 1) && !b.closest('.kin')) out.push(`off the side: ${name(b)}`);
    if (!b.textContent.trim() && !b.getAttribute('aria-label')) out.push(`a button with no name: ${name(b)}`);
  }
  for (const n of document.querySelectorAll('.sheet *, .strip *, .card *')) {
    if (n.children.length || !n.textContent.trim() || !seen(n)) continue;
    if (n.scrollWidth > n.clientWidth + 2 && n.clientWidth && getComputedStyle(n).display !== 'inline' && getComputedStyle(n).overflow !== 'visible') out.push(`words cut off: ${name(n)}`);
    const r = n.getBoundingClientRect();
    if (r.right > W + 1 && !n.closest('.kin')) out.push(`words off the side: ${name(n)}`);
    if (parseFloat(getComputedStyle(n).fontSize) < 12) out.push(`words under 12px: ${name(n)}`);
  }
  for (const c of document.querySelectorAll('.chip')) if (c.scrollWidth > c.clientWidth + 1) out.push(`a number does not fit: ${name(c)}`);
  return [...new Set(out)];
});
