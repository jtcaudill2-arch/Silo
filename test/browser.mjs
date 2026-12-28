/**
 * browser.mjs: the game on a phone, played with a finger. The first day step by
 * step, then a silo of every age on three sizes of phone, following the orange
 * card wherever it points.
 *
 *   node test/browser.mjs                 everything
 *   node test/browser.mjs --only=first    one part: first, taps, tiny, small, usual, big, odd, clock, fight, save
 *   node test/browser.mjs --shots         and a picture of each step in .shots
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { BAL } from '../src/config/balance.js';
import { ok, none, finish } from './harness.mjs';
import { start, phone, enter, show, silos, tapPlace, followCard, faults, ROOT } from './page.mjs';

const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
const SHOTS = process.argv.includes('--shots') ? join(ROOT, '.shots') : null;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const host = await start();
const shot = (p, name) => (SHOTS ? p.page.screenshot({ path: join(SHOTS, `${name}.png`) }) : null);
const card = (p) => p.do(() => document.getElementById('card-row').innerText.replace(/\s+/g, ' ').trim());
const chip = (p, key) => p.do((k) => document.querySelector(`.chip[data-key=${k}]`)?.innerText.replace(/\s+/g, ' ') || '', key);
const act = async (p, id) => { await p.page.tap(`.sheet:last-child [data-act=${id}]:not([aria-disabled])`); await p.page.waitForTimeout(450); };
const day = (p) => p.do(() => ({ ...DEEPWATER.store.state.clock, wait: DEEPWATER.store.state.wait }));
const AGES = silos([2, 5, 8, 12, 20, 30, 45, 60]);

/** A new silo, from the title to the second morning. */
async function first() {
  const p = await phone(host), bad = [];
  const look = async (where) => { for (const f of await faults(p)) bad.push(`${where}: ${f}`); await shot(p, `first-${where}`); };
  await enter(p); await look('start');
  ok(/Food is falling/.test(await card(p)) && /Show me/.test(await card(p)), 'the first card says what is needed and offers to show where', await card(p));
  ok((await p.do(() => document.querySelectorAll('.chip').length)) === 1, 'one number at the top on the first day');
  ok(await p.do(() => document.getElementById('nav').hidden), 'no row of buttons yet');
  ok((await p.page.locator('#go').count()) === 0, 'and the day cannot be started before the first two jobs');
  const dark = await p.do(() => Object.values(DEEPWATER.store.state.silo.rooms).find((r) => r.type === 'hydroponics' && !r.lit).id);
  const to = await followCard(p);
  ok(to?.room === dark && await p.do(() => !!document.querySelector('.sheet [data-act=light]')), 'the card points at the dark Farm, and a tap on it opens it', JSON.stringify(to));
  await look('farm');
  await act(p, 'light');
  ok(await p.do((id) => DEEPWATER.store.state.silo.rooms[id].lit && !DEEPWATER.store.state.silo.rooms[id].staff.length, dark), 'lit, and nobody sent in for the player');
  await act(p, 'pick'); await look('people');
  for (let i = 0; i < 4; i++) await p.page.locator('.person-row').nth(i).tap();
  const told = (await p.do(() => document.querySelector('[data-act=send]').innerText)).match(/Food .8 → (\+\d+) a day/)?.[1]; // somebody good at it is worth more
  ok(told && Number(told) >= 16, 'the button says what sending them would do', told);
  await act(p, 'send');
  ok((await card(p)).includes(`→ ${told} a day`), 'and the card says what it did', await card(p));
  await p.page.waitForTimeout(BAL.screen.rollMs + 200);
  ok((await chip(p, 'food')).includes(told), 'and the number at the top agrees', await chip(p, 'food'));
  await look('sent');
  await p.do(() => DEEPWATER.closeSheets(true)); await p.page.waitForTimeout(200);
  await p.page.tap('#go'); await p.page.waitForTimeout(300);
  ok((await day(p)).wait === null, 'then the day starts when the player says so');
  await p.do(() => DEEPWATER.game.loop.setSpeed = ((set) => (n) => set.call(DEEPWATER.game.loop, n ? 60 : 0))(DEEPWATER.game.loop.setSpeed));
  await p.page.waitForSelector('.s-morning', { timeout: 12000 });
  ok((await day(p)).day === 2 && (await p.page.locator('.morn-new').count()) === 1, 'the second morning brings one new thing', await p.do(() => document.querySelector('.s-morning').innerText));
  await look('morning');
  await p.page.waitForTimeout(BAL.feel.strayMs); // it opened by itself, so it is deaf at first
  await act(p, 'show');
  ok(await p.do(() => !!DEEPWATER.renderer.pointed?.door && DEEPWATER.store.state.wait === 'morning'), 'which "Show me" points at, with the clock still stopped');
  none(bad, 'everything on the first day fits, reads and can be pressed');
  none([...new Set(p.errors)], 'without an error');
  await p.ctx.close();
}

/** Fingers that tap twice, or land on something that has only just come up. */
async function taps() {
  const p = await phone(host); await enter(p); await show(p, { ...AGES[8], raids: { ...AGES[8].raids, coming: null } });
  const top = () => p.do(() => [...document.querySelectorAll('.sheet')].at(-1)?.className || ''), box = (sel) => p.page.locator(sel).last().boundingBox();
  const twice = async (sel, gap = 90) => { const b = await box(sel), x = b.x + b.width / 2, y = b.y + b.height / 2; await p.page.touchscreen.tap(x, y); await p.page.waitForTimeout(gap); await p.page.touchscreen.tap(x, y); await p.page.waitForTimeout(400); };
  // The morning comes up by itself, so a tap that was meant for the silo does nothing to it.
  // (Deaf for longer here than in the game: a busy machine can take a second to tap.)
  await p.do(() => { const F = DEEPWATER.BAL.feel, was = F.strayMs; F.strayMs = 4000; DEEPWATER.closeSheets(true); DEEPWATER.store.state.morning = { ...DEEPWATER.store.state.morning }; DEEPWATER.greet(); F.strayMs = was; });
  await p.page.tap('.s-morning .act.main');
  ok(/s-morning/.test(await top()), 'a stray tap does not press the morning card as it opens');
  await p.page.waitForTimeout(4000);
  await twice('.s-morning [data-act=start]');
  ok(await p.do(() => DEEPWATER.store.state.wait === null && !document.querySelector('.sheet') && DEEPWATER.game.loop.speed === 1), 'a double tap on "Start the day" starts it and does nothing else', await top());
  // Starting again is asked twice, and the second time the safe button is under the finger.
  await p.page.tap('#gear'); await p.page.waitForTimeout(500);
  await p.page.locator('.sheet .act', { hasText: 'Start again' }).tap(); await p.page.waitForTimeout(500);
  const at = await box('.s-again [data-act=again]'), days = await p.do(() => DEEPWATER.store.state.clock.day);
  await twice('.s-again [data-act=again]', 450);
  ok(await p.do((d) => DEEPWATER?.store?.state.clock.day === d, days) && !/s-again/.test(await top()), 'two taps on "Start again" keep the silo', `${JSON.stringify(at)} ${await top()}`);
  await p.do(() => DEEPWATER.closeSheets(true)); await p.page.waitForTimeout(500);
  // A tap on the silo behind puts a sheet away.
  await p.page.tap('.chip[data-key=food]'); await p.page.waitForTimeout(500);
  await p.page.touchscreen.tap(195, 170); await p.page.waitForTimeout(300);
  ok(!(await top()), 'a tap outside a sheet closes it', await top());
  // What a good while in between means is what it says.
  await p.page.tap('.chip[data-key=food]'); await p.page.waitForTimeout(500); await p.page.tap('.sheet-shut'); await p.page.waitForTimeout(500);
  ok(!(await top()), 'and so does the cross');
  none([...new Set(p.errors)], 'without an error');
  await p.ctx.close();
}

/** Silos of every age on one size of phone: the card, every page, and a room of each sort. */
const onPhone = (size, ages) => async () => {
  const p = await phone(host, { size }), bad = [], lost = [];
  const look = async (where) => { for (const f of await faults(p)) bad.push(`${where}: ${f}`); await shot(p, `${size}-${where}`); };
  await enter(p);
  if (size === 'small') await p.do(() => DEEPWATER.store.dispatch({ type: 'SETTING_SET', settings: { largeText: false } }));
  for (const n of ages) {
    await show(p, AGES[n]); await look(`${n}-morning`);
    await p.do(() => DEEPWATER.closeSheets(true)); await look(`${n}-silo`);
    for (let k = 0; k < 2; k++) {
      if (!(await p.page.locator('#card .card-show').count())) break;
      const said = await card(p), to = await followCard(p);
      if (!to || to.missed || !(await p.page.locator('.sheet').count())) lost.push(`day ${n}, "${said}" led to ${JSON.stringify(to)}`);
      else { await look(`${n}-card${k}`); if (to.room && !(await p.page.locator('.sheet .act, .sheet .gap').count())) lost.push(`day ${n}, "${said}": nothing to do in that room`); }
      await p.do(() => DEEPWATER.closeSheets(true));
    }
    for (const b of await p.do(() => [...document.querySelectorAll('.nav:not([hidden]) .nav-btn')].map((x) => x.dataset.panel))) {
      await p.page.tap(`.nav-btn[data-panel=${b}]`); await p.page.waitForTimeout(280); await look(`${n}-${b}`);
      if (b !== "silo" && !(await p.page.locator(".sheet.full").count())) lost.push(`day ${n}: ${b} did not open`);
    }
    await p.do(() => DEEPWATER.closeSheets(true));
    for (const key of await p.do(() => [...document.querySelectorAll('.chip')].map((c) => c.dataset.key))) {
      await p.page.tap(`.chip[data-key=${key}]`); await p.page.waitForTimeout(200); await look(`${n}-sum-${key}`);
      const adds = await p.do(() => { const r = [...document.querySelectorAll('.sum-row b')].map((b) => parseInt(b.textContent.replace('−', '-'), 10)); return { total: r.pop(), sum: r.reduce((a, b) => a + b, 0) }; });
      if (Math.abs(adds.total - adds.sum) > 1) bad.push(`day ${n}, ${key}: the rows make ${adds.sum} and it says ${adds.total}`);
      await p.do(() => DEEPWATER.closeSheets(true));
    }
    for (const type of ['airlock', 'residences', 'barracks', 'recycling', 'laboratory', 'radio_room']) {
      const id = await p.do((t) => Object.values(DEEPWATER.store.state.silo.rooms).find((r) => r.type === t && r.lit)?.id, type);
      if (!id) continue;
      await p.do((i) => { DEEPWATER.renderer.focusRoom(DEEPWATER.store.state.silo.rooms[i]); }, id);
      if (!(await tapPlace(p, { room: id }))) { lost.push(`day ${n}: ${type} cannot be tapped`); continue; }
      if (!(await p.page.locator('.sheet').count())) lost.push(`day ${n}: ${type} did not open`);
      await look(`${n}-${type}`); await p.do(() => DEEPWATER.closeSheets(true));
    }
    await p.page.tap('#gear'); await p.page.waitForTimeout(250); await look(`${n}-settings`); await p.do(() => DEEPWATER.closeSheets(true));
  }
  // The same again with bigger words, on the busiest one.
  await p.do(() => { DEEPWATER.store.dispatch({ type: 'SETTING_SET', settings: { largeText: true } }); }); await p.page.waitForTimeout(150);
  await look('large-silo');
  for (const b of await p.do(() => [...document.querySelectorAll('.nav:not([hidden]) .nav-btn')].map((x) => x.dataset.panel))) { await p.page.tap(`.nav-btn[data-panel=${b}]`); await p.page.waitForTimeout(250); await look(`large-${b}`); }
  none(lost, `${size} phone: the card always leads somewhere, and everything opens`);
  none([...new Set(bad)], `${size} phone: everything fits, reads and can be pressed`);
  none([...new Set(p.errors)], `${size} phone: without an error`);
  await p.ctx.close();
};

/** What makes the clock stand still, and what does not. */
async function clock() {
  const p = await phone(host); await enter(p); await show(p, { ...AGES[8], raids: { ...AGES[8].raids, coming: null } });
  const at = () => p.do(() => DEEPWATER.game.loop.tick), runs = async (ms = 1700) => { const a = await at(); await p.page.waitForTimeout(ms); return (await at()) - a; };
  await p.do(() => DEEPWATER.closeSheets(true));
  ok((await runs()) === 0, 'the morning waits for the player');
  await p.do(() => DEEPWATER.startDay());
  ok((await runs()) >= 1, 'the day runs once it is started');
  await p.page.tap('.nav-btn[data-panel=people]'); await p.page.waitForTimeout(200);
  ok((await runs()) === 0, 'nothing happens while a page is open');
  await p.do(() => DEEPWATER.closeSheets(true));
  ok((await runs(BAL.time.waitAfterMs + 1500)) >= 1, 'and it goes on after');
  await p.page.tap('#pause'); ok((await runs()) === 0, 'pause stops it'); await p.page.tap('#pause');
  await p.page.tap('#skip'); await p.page.waitForTimeout(100);
  const quick = await runs(); ok(quick > 6, 'skip hurries it', `${quick} seconds in 1.7`);
  await p.page.waitForSelector('.s-morning', { timeout: 45000 });
  ok(await p.do(() => DEEPWATER.game.loop.speed === 1 || DEEPWATER.game.loop.held), 'and stops at the morning');
  none([...new Set(p.errors)], 'without an error');
  await p.ctx.close();
}

/** A raid, on the screen, from the door to the report. And a question, a change of mind, and somebody carried. */
async function fight() {
  const p = await phone(host), bad = []; const look = async (where) => { for (const f of await faults(p)) bad.push(`${where}: ${f}`); await shot(p, `fight-${where}`); };
  await enter(p);
  const raid = structuredClone(AGES[20]);
  raid.trips = []; for (const x of Object.values(raid.people)) x.out = null;
  raid.raids.coming = { from: 17, enemy: 'scrappers', count: 6, strength: 40, day: 20, ...(AGES[8].raids.coming || {}), day: 20 };
  await show(p, raid); await p.do(() => { DEEPWATER.closeSheets(true); DEEPWATER.startDay(); });
  await p.do(() => DEEPWATER.game.loop.setSpeed = ((set) => (n) => set.call(DEEPWATER.game.loop, n ? 60 : 0))(DEEPWATER.game.loop.setSpeed));
  await p.page.waitForSelector('.s-fight', { timeout: 15000 }); await p.page.waitForTimeout(BAL.feel.strayMs + 100); await look('plan');
  const plans = p.page.locator('.s-fight .choice, .s-fight .plan'); ok((await plans.count()) >= 3, 'a raid stops everything and offers three plans', `${await plans.count()}`);
  await plans.first().tap(); await p.page.waitForTimeout(250); await look('picked');
  await p.page.locator('.s-fight .act.main:not(.off)').tap(); await p.page.waitForTimeout(1500); await look('on');
  await p.page.waitForFunction(() => !DEEPWATER.store.state.fight || [...document.querySelectorAll('.s-fight .act')].some((b) => /back to the silo/i.test(b.innerText)), null, { timeout: 40000 }); await look('over'); await p.page.waitForTimeout(BAL.feel.strayMs);
  await p.page.locator('.s-fight .act', { hasText: /back to the silo/i }).tap(); await p.page.waitForTimeout(500);
  ok(await p.do(() => !DEEPWATER.store.state.fight && DEEPWATER.store.state.raids.count > 0), 'it is fought, reported and over');

  await show(p, AGES[12]); await p.do(() => DEEPWATER.closeSheets(true));
  await p.do(() => DEEPWATER.store.dispatch({ type: 'ASK', question: { id: 'spoon', day: 12, a: +Object.keys(DEEPWATER.store.state.people)[2], b: +Object.keys(DEEPWATER.store.state.people)[3] } }));
  await p.page.tap('#caller'); await p.page.waitForTimeout(350); await look('question');
  await p.page.tap('[data-act=answer-1]'); await p.page.waitForTimeout(450); await look('answered');
  ok(await p.do(() => !!document.querySelector('.s-question .note')), 'and says what the answer did', await p.do(() => document.querySelector('.s-question').innerText)); await act(p, 'ok');
  ok(await p.do(() => !DEEPWATER.store.state.questions.open && document.getElementById('caller').hidden), 'a question is asked, answered and gone');

  await show(p, { ...AGES[20], raids: { ...AGES[20].raids, coming: null } }); await p.do(() => DEEPWATER.closeSheets(true));
  const store = await p.do(() => Object.values(DEEPWATER.store.state.silo.rooms).find((r) => r.type === 'storage_depot' && r.lit).id);
  const before = await p.do(() => ({ ...DEEPWATER.store.state.stores }));
  await p.do(() => DEEPWATER.store.dispatch({ type: 'STORES', add: { scrap: 60 } }));
  await p.do((id) => DEEPWATER.renderer.focusRoom(DEEPWATER.store.state.silo.rooms[id]), store); await tapPlace(p, { room: store });
  await act(p, 'change'); await p.page.locator('.sheet:last-child .choice').first().tap(); await p.page.waitForTimeout(200); await look('change');
  await p.page.locator('.sheet:last-child .act.main:not(.off)').tap(); await p.page.waitForTimeout(400);
  await tapPlace(p, { room: store }); await look('changing'); await act(p, 'undo');
  ok(await p.do(({ id, scrap }) => DEEPWATER.store.state.silo.rooms[id].type === 'storage_depot' && Math.abs(DEEPWATER.store.state.stores.scrap - scrap) < 0.01, { id: store, scrap: before.scrap + 60 }), 'a room can be changed, and changed back for nothing');

  const who = await p.do(() => { DEEPWATER.closeSheets(true); const s = DEEPWATER.store.state; const from = Object.values(s.silo.rooms).find((r) => r.type === 'hydroponics' && r.staff.length > 1); const x = s.people[from.staff[0]]; const to = Object.values(s.silo.rooms).find((r) => r.type === 'water_reclaimer' && r.lit); const d = DEEPWATER.renderer; d.onDrop(x.id, { roomId: to.id }, true); return { ok: s.people[x.id].room === to.id, words: document.getElementById('card-row').innerText }; });
  ok(who.ok, 'somebody dropped on a room works there', JSON.stringify(who));
  none([...new Set(bad)], 'everything on the way fits, reads and can be pressed');
  none([...new Set(p.errors)], 'without an error');
  await p.ctx.close();
}

/** Things people playing it have tripped over: long rows, short screens, big words, and a card that has to land on the right page. */
async function odd() {
  const p = await phone(host, { size: 'tiny' }), bad = []; await enter(p);
  const look = async (where) => { for (const f of await faults(p)) bad.push(`${where}: ${f}`); await shot(p, `odd-${where}`); };
  const inside = (sel) => p.do((q) => { const n = [...document.querySelectorAll(q)].at(-1); if (!n) return false; const b = n.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight; }, sel);
  await p.do(() => DEEPWATER.store.dispatch({ type: 'SETTING_SET', settings: { largeText: true } }));
  // A silo from before, opened for the first time.
  await show(p, { ...AGES[20], settings: { ...AGES[20].settings, largeText: true }, flags: { ...AGES[20].flags, simpler: true, lessRoom: true } });
  await p.do(() => { DEEPWATER.closeSheets(true); DEEPWATER.greet(); }); await p.page.waitForTimeout(BAL.feel.strayMs + 100); await look('simpler');
  ok(await inside('.s-simpler [data-act=ok]'), 'the way on from the first page is on the screen, on a short phone with big words');
  await act(p, 'ok'); await p.do(() => DEEPWATER.closeSheets(true));
  // Somebody everybody is related to.
  await p.do(() => { const s = DEEPWATER.store.state, list = Object.values(s.people).filter((x) => x.age > 18), one = list[0]; for (const x of list.slice(1, 10)) { one.bonds[x.id] = 'friend'; x.bonds[one.id] = 'friend'; } });
  await p.page.tap('.nav-btn[data-panel=people]'); await p.page.waitForTimeout(400);
  await p.do(async () => { const { openPerson } = await import('/src/ui/people.js'); openPerson(Object.values(DEEPWATER.store.state.people).find((x) => Object.keys(x.bonds).length > 8).id); });
  await p.page.waitForTimeout(400); await look('person');
  const wide = await p.do(() => ({ sheet: document.querySelector('.s-person').getBoundingClientRect().width, kin: document.querySelectorAll('.s-person .kin-one').length, screen: innerWidth }));
  ok(wide.kin === 6 && wide.sheet <= wide.screen && await inside('.s-person .sheet-shut'), 'a sheet is never wider than the phone, however many friends somebody has', JSON.stringify(wide));
  ok(await p.do(() => { const a = document.querySelector('.s-person .sheet-back')?.getBoundingClientRect(), b = document.querySelector('.s-person .who > :first-child').getBoundingClientRect(); return !a || a.right <= b.left || a.bottom <= b.top; }), 'and the way back is not drawn over their face');
  // "Make a friend" is on the second page of World.
  await show(p, { ...AGES[45], goal: { now: 'friend_1', since: 44, met: false, done: [] }, lessons: { ...AGES[45].lessons, now: null }, questions: { ...AGES[45].questions, open: null }, raids: { ...AGES[45].raids, coming: null } });
  await p.do(async () => { DEEPWATER.closeSheets(true); (await import('/src/ui/shell.js')).goTo((await import('/src/data/goals.js')).getGoal('friend_1').targets(DEEPWATER.store.state)[0]); }); await p.page.waitForTimeout(250);
  await p.page.tap('.nav-btn[data-panel=world]'); await p.page.waitForTimeout(400); await look('friend');
  ok(/Other silos/.test(await p.do(() => document.querySelector('.s-world .tab.on')?.innerText || '')), 'a card about other silos opens the page about them');
  // Two quick presses on one button are two presses.
  await p.do(() => { DEEPWATER.closeSheets(true); if (DEEPWATER.store.state.wait) DEEPWATER.startDay(); }); await p.page.waitForTimeout(500);
  const speeds = [await p.do(() => DEEPWATER.game.loop.speed)], b = await p.page.locator('#pause').boundingBox();
  for (let i = 0; i < 2; i++) { await p.page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await p.page.waitForTimeout(150); speeds.push(await p.do(() => DEEPWATER.game.loop.speed)); }
  ok(speeds[1] === 0 && speeds[2] === 1, 'pause, pressed twice quickly, stops it and starts it again', speeds.join());
  none([...new Set(bad)], 'everything on the way fits, reads and can be pressed');
  none([...new Set(p.errors)], 'without an error');
  await p.ctx.close();
}

/** Put down and picked up again. */
async function save() {
  const p = await phone(host); await enter(p); await show(p, AGES[20]);
  await p.do(async () => { DEEPWATER.closeSheets(true); DEEPWATER.store.dispatch({ type: 'STORES', add: { food: 7 } }); await DEEPWATER.autosave.saveNow('test'); });
  const was = await p.do(() => JSON.stringify([DEEPWATER.store.state.clock.day, DEEPWATER.store.state.stores, Object.keys(DEEPWATER.store.state.people).length]));
  await p.page.reload(); await p.page.waitForSelector('#title-primary:not([disabled])');
  await enter(p); await p.page.waitForSelector('.s-morning', { timeout: 5000 });
  const now = await p.do(() => JSON.stringify([DEEPWATER.store.state.clock.day, DEEPWATER.store.state.stores, Object.keys(DEEPWATER.store.state.people).length]));
  ok(was === now, 'closed and opened again, it is the same silo on the same morning', `${was} then ${now}`);
  none([...new Set(p.errors)], 'without an error');
  await p.ctx.close();
}

const parts = { first, taps, tiny: onPhone('tiny', [8, 20]), small: onPhone('small', [2, 8, 20, 60]), usual: onPhone('usual', [5, 12, 30, 45]), big: onPhone('big', [45]), odd, clock, fight, save };
const list = Object.entries(parts).filter(([name]) => !only || only.split(',').includes(name));
// Three at a time: more than that and the clock's own timings start to slip.
const queue = [...list];
await Promise.all([1, 2, 3].map(async () => { while (queue.length) { const [name, fn] = queue.shift(); try { await fn(); } catch (e) { ok(false, `${name} could be played to the end`, e.message.split('\n').slice(0, 6).join('\n       ')); } } }));
await host.stop();
finish();
