#!/usr/bin/env node
/**
 * playthrough.mjs: play the game by finger, doing only what the orange card
 * says, and print every card with what was done about it. It is meant to be
 * read, start to finish, as the words a new player meets.
 *
 *   node tools/playthrough.mjs                 14 days
 *   node tools/playthrough.mjs 30 --seed=7     thirty, in one particular silo
 *   node tools/playthrough.mjs --shots         and pictures of it, in .shots/
 *
 * Exits with 1 if the page reports an error or a card cannot be reached.
 */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserPath } from './chromium.mjs';
import { freePort } from './port.mjs';
import { takeTheDesk } from '../test/opening.mjs';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..'), SHOTS = join(ROOT, '.shots');
const args = process.argv.slice(2), DAYS = Number(args.find((a) => /^\d+$/.test(a)) || 14);
const seed = Number(args.find((a) => a.startsWith('--seed='))?.slice(7)) || null;
const pictures = args.includes('--shots');
const TAPS = 6; // things to try in one part of a day before letting it go
const TIMES = ['morning  ', 'afternoon', 'evening  ', 'night    '];

const port = Number(process.env.PORT) || await freePort();
const server = spawn(process.execPath, [join(ROOT, 'tools/serve.mjs')], { env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((yes, no) => { server.stdout.once('data', yes); server.once('exit', () => no(new Error('the server did not start'))); });
const browser = await chromium.launch({ executablePath: browserPath(), args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: 'block', reducedMotion: 'reduce' });
const page = await context.newPage(), wrong = [];
page.setDefaultTimeout(8000);
page.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text()); });
page.on('pageerror', (e) => wrong.push(e.message));

const shot = async (name) => { if (pictures) await page.screenshot({ path: join(SHOTS, `${name}.png`) }); };
const seen = (sel) => page.evaluate((s) => [...document.querySelectorAll(s)].some((n) => n.offsetParent), sel);
const tap = async (sel) => { await page.locator(sel).first().tap(); await page.waitForTimeout(60); };
const read = () => page.evaluate(() => {
  const D = window.DEEPWATER, s = D.store.state, card = document.getElementById('card'), chips = [...document.querySelectorAll('.chip')].map((c) => `${c.dataset.key} ${c.innerText.replace(/\s+/g, ' ')}`);
  return { day: s.clock.day, people: Object.keys(s.people).length, scrap: Math.floor(s.stores.scrap), card: card && { id: card.dataset.card, need: card.querySelector('.card-need').textContent.replace(/^New/, 'New: '), why: card.querySelector('.card-why').textContent, can: card.tagName === 'BUTTON' }, chips: chips.join(', '), over: !!s.meta.gameOver, fight: !!s.fight, wait: s.wait };
});

/** The button to press on the sheet that is open: the main one that can be pressed, unless the card means another. */
const mainButton = (first, fresh) => page.evaluate(([want, more]) => {
  const away = ['show', 'back', 'ok']; // these only go somewhere else
  const top = [...document.querySelectorAll('#sheet-root .sheet')].at(-1);
  const list = top ? [...top.querySelectorAll('.act')].filter((b) => b.offsetParent && !b.classList.contains('off')) : [];
  for (const b of document.querySelectorAll('[data-try]')) delete b.dataset.try;
  const off = top?.querySelector('.act.main.off .act-sub')?.textContent;
  const b = list.find((x) => x.dataset.act === want) || list.find((x) => x.classList.contains('main') && !away.includes(x.dataset.act)) || (more && !off && list.find((x) => ['pick', 'raise', 'change'].includes(x.dataset.act))) || (top?.classList.contains('s-question') ? list[0] : null);
  if (b) b.dataset.try = '1';
  return { sheet: top ? [...top.classList].find((c) => c.startsWith('s-'))?.slice(2) : null, text: b?.querySelector('.act-label').textContent || null, off };
}, [first, fresh]);

/** Tap whatever is being pointed at: a place in the silo, a button along the bottom, or the face at the edge. */
async function goThere() {
  await page.waitForTimeout(500); // the picture is on its way there
  const at = await page.evaluate(() => {
    const D = window.DEEPWATER, r = D.renderer, t = r.pointed, s = D.store.state, { slotWidth: w, floorHeight: h } = D.BAL.render;
    if (!t) return null;
    const room = t.room != null ? s.silo.rooms[t.room] : null, box = r.canvas.getBoundingClientRect(), n = room ? room.floor : t.door ?? t.floor;
    // The middle of as much of it as is on the glass.
    const from = Math.max(8, r.screenX(room ? room.slot * w : 0)), to = Math.min(box.width - 8, r.screenX(room ? (room.slot + room.width) * w : 6 * w));
    return { x: box.x + (from + to) / 2, y: box.y + r.screenY((n - 0.5) * h) };
  });
  if (at) await page.touchscreen.tap(at.x, at.y);
  else if (await seen('.nav-btn.pointed')) await tap('.nav-btn.pointed');
  else if (await seen('#caller')) await tap('#caller');
  await page.waitForTimeout(420); // a tap on the picture holds off the next click for a moment
}

/** Do what the card says: tap it, tap what it shows, and press the button that is there. Says what came of it. */
async function obey(card) {
  const into = /into an? ([A-Z][A-Za-z ]+)\./.exec(card.why)?.[1]; // the room it names, if it wants one changed
  const first = { 'lesson-refit': 'change', 'lesson-rank': 'raise' }[card.id] || (into ? 'change' : null);
  await tap('#card');
  if (await seen('.spots-btn.pointed')) { await page.waitForTimeout(400); await tap('#spots'); return (await page.evaluate(() => document.querySelector('.card.said')?.innerText.replace(/\s+/g, ' '))) || 'NOTHING OPENED'; }
  if (!(await seen('.sheet.s-meet'))) await goThere();
  const did = [];
  for (let n = 0; n < 6; n++) {
    let b = await mainButton(first, !did.length);
    if (!b.sheet) break;
    // Faces to pick, or cards: take the first until the button wakes up.
    if (!b.text) {
      for (const sel of [...(into ? [`.choice:has(b:text-is("${into}"))`] : []), '.people-list > *:not(.picked)', '.place:not(.shut)', '.choice:not(.picked):not([disabled]):not([aria-disabled])']) {
        const one = page.locator(`#sheet-root .sheet:last-child ${sel}`).first();
        if (!(await one.count()) || !(await one.isVisible())) continue;
        await one.tap(); await page.waitForTimeout(60);
        b = await mainButton(first, !did.length);
        if (b.text) break;
      }
    }
    if (!b.text && await seen('.sheet [data-act=show]')) { did.push('Show me'); await tap('.sheet [data-act=show]'); await goThere(); continue; }
    if (!b.text) {
      if (b.off) did.push(`cannot: ${b.off}`);
      else if (!did.length) did.push(`nothing to press on "${b.sheet}"`);
      break;
    }
    did.push(b.text);
    await tap('[data-try]');
    if (await page.evaluate(() => !!window.DEEPWATER.store.state.fight)) break;
  }
  if (!did.length) did.push('NOTHING OPENED');
  await page.evaluate(() => window.DEEPWATER.closeSheets());
  await page.waitForTimeout(60);
  return did.join(', ');
}

/** A fight: the first plan there is, and see it through. */
async function fight() {
  await page.waitForSelector('.s-fight, .fight-foot');
  await shot(`day-${(await read()).day}-fight`);
  if (await seen('[data-act=let]')) await tap('[data-act=let]');
  else { await tap('.plan'); await tap('[data-act=fight]'); }
  await page.waitForSelector('[data-act=back]', { timeout: 60000 });
  await shot(`day-${(await read()).day}-after`);
  const said = await page.evaluate(() => ['.fight-out', '.fight-lines'].map((c) => document.querySelector(c)?.innerText.replace(/\s+/g, ' ').trim()).filter(Boolean).join('. '));
  await tap('[data-act=back]');
  return said;
}

let bad = 0;
try {
  if (pictures) await mkdir(SHOTS, { recursive: true });
  await page.goto(`http://localhost:${port}/`);
  await page.waitForSelector('#title-primary:not([disabled])', { timeout: 20000 });
  await shot('title');
  await page.evaluate(() => { const { feel } = window.DEEPWATER.BAL; feel.twiceMs = feel.strayMs = 0; }); // it taps faster than a person can
  await tap('#title-primary');
  if (seed) {
    await page.waitForSelector('.cold-open');
    await page.evaluate(async (n) => {
      const { createNewGame } = await import('/src/core/newgame.js'), { game } = window.DEEPWATER, { settings } = game.state;
      game.reset(Object.assign(createNewGame({ seed: n }), { settings }));
    }, seed);
  }
  await takeTheDesk(page, (sel) => page.tap(sel));
  await page.evaluate(() => { Object.assign(window.DEEPWATER.BAL.screen, { saidMs: 300, undoMs: 300, newsMs: 300 }); }); // what the last choice did need not be read here

  await page.evaluate(async () => { window.NEWS = []; (await import('/src/core/events.js')).on('news', (n) => window.NEWS.push(n.text)); });
  const tried = new Map(); // a card -> when it was last tried, so that one nothing can be done about is not pressed all day
  for (let part = 0; part < DAYS * 4; part++) {
    const at = await read();
    if (at.over) { console.log(`\nDay ${at.day}: it is over.`); break; }
    if (part % 4 === 0) { console.log(`\nDay ${at.day}. ${at.people} people. ${at.chips}`); await shot(`day-${at.day}`); }
    let last = '';
    for (let n = 0; n < TAPS; n++) {
      if (await page.evaluate(() => !!document.querySelector('.card.said, .card.news'))) await page.waitForFunction(() => !document.querySelector('.card.said, .card.news'), null, { timeout: 20000 });
      const { card, scrap } = await read();
      if (!card) { if (part % 4 === 0) console.log('   (no card)'); break; }
      const is = `${card.need} ${card.why} ${scrap}`;
      if (is === last || part - (tried.get(card.id) ?? -9) < 4) break; // nothing moved, so there is no more to do about it today
      last = is;
      const did = card.can ? await obey(card) : 'nothing to show';
      if (did === 'NOTHING OPENED') bad++;
      console.log(`   ${TIMES[part % 4]} [${card.need}] ${card.why}\n      ${did}`);
      if ((await read()).fight) console.log(`      ${await fight()}`);
      if (/^(cannot|nothing)/.test(did)) { tried.set(card.id, part); break; }
    }
    if ((await read()).wait === 'start') { console.log('   The clock has not started.'); if (part) { bad++; break; } }
    // The rest of this part at once; a fight stops it.
    await page.evaluate(() => { window.NEWS.length = 0; window.DEEPWATER.game.runParts(1); });
    await page.waitForTimeout(40);
    for (const text of await page.evaluate(() => window.NEWS)) console.log(`   ${TIMES[part % 4]}  - ${text}`);
    if ((await read()).fight) console.log(`   A fight. ${await fight()}`);
  }
  // And every page there is a button for by then.
  if (pictures) {
    await page.evaluate(() => window.DEEPWATER.closeSheets(true));
    for (const id of await page.$$eval('.nav-btn', (all) => all.map((n) => n.dataset.panel))) {
      await tap(`.nav-btn[data-panel="${id}"]`);
      await page.waitForTimeout(400);
      await shot(`page-${id}`);
    }
  }
} catch (err) {
  bad++;
  console.log(`\nStopped: ${err.message}`);
  await page.screenshot({ path: join(SHOTS, 'stopped.png') }).catch(() => {});
} finally {
  await browser.close();
  server.kill();
}
for (const w of [...new Set(wrong)]) console.log(`\nThe page said: ${w}`);
console.log(wrong.length || bad ? `\n${wrong.length} errors, ${bad} cards that went nowhere.` : '\nNo errors, and every card led somewhere.');
process.exitCode = wrong.length || bad ? 1 : 0;
