/**
 * fight.mjs: a raid on the glass, from the morning it is announced to the card
 * that says what they did. The tap that ends the walk down the stair, by finger,
 * by mouse and as an iPhone sends it. What is still there when the app was closed
 * in the middle. How hard they were told to push. A fight nobody can fight, and
 * one that cannot be drawn. Where they stand once they are in. What it cost, said in
 * full, and a door that is taken back. And the clock, which slows down for it and is
 * as it was afterwards.
 *
 *   node test/fight.mjs            all of it
 *   node test/fight.mjs --only=tap just one of them: tap, closed, plan, nobody, hall, full, clock
 *   node test/fight.mjs --shots    and a picture of each step, in .shots
 */
import { BAL } from '../src/config/balance.js';
import { headcount } from '../src/sim/fights.js';
import { ok, none, finish } from './harness.mjs';
import { start, phone, enter, show, silos, still, touch, press, has, says, open, hurry, atTitle, tap, watcher } from './page.mjs';

const host = await start(), DAY = 22, { [DAY]: AGE, 45: LATE } = silos([DAY, 45]); // the later one has more in its squads than are ever drawn
const copy = (state, change) => { const s = JSON.parse(JSON.stringify(state)); change?.(s); return s; };
/** Raiders so strong at the Gate this very evening, and nothing else going on. */
const raided = (strength, more) => copy(AGE, (s) => {
  s.group = s.door = s.questions.open = null; s.stores.scrap = 5000; s.raids.count = Math.max(1, s.raids.count);
  s.raids.coming = { from: null, day: s.clock.day, enemy: 'scrappers', count: headcount('scrappers', strength), strength };
  more?.(s);
});
const state = (p, fn, arg) => p.do(([fn, arg]) => (0, eval)(`(${fn})`)(DEEPWATER.game.state, arg), [String(fn), arg]);
/** They are at the Gate now, and the page of the fight is open. */
async function attack(p, silo) {
  await show(p, silo);
  await p.do(async () => { const s = DEEPWATER.game.state, { part } = await import('/src/sim/raids.js'); s.clock.shift = 2; DEEPWATER.store.dispatchAll(part(s).actions); DEEPWATER.game.checkFight(); });
  await p.page.waitForSelector('.s-fight'); await p.wait(BAL.feel.strayMs + 60); await still(p);
}
/** All the way to where they are running down the stair. */
async function walk(p, silo) {
  await attack(p, silo); await press(p, 'fight'); await p.page.waitForSelector('.s-fight [data-act=skip]'); await press(p, 'skip');
  await p.page.waitForSelector('.s-fight [data-act=walk]'); await p.wait(BAL.feel.strayMs + 60); await press(p, 'walk'); await p.page.waitForSelector('body.walking'); await p.wait(900);
}
const card = (p) => p.page.waitForSelector('.s-after', { timeout: 30000 }).then(() => p.wait(BAL.feel.strayMs + 120));

/** Each on a phone of its own, so that one that goes wrong is one that goes wrong. */
const jobs = [], only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
const on = (name, size, job) => { if (!only || name.endsWith(only)) jobs.push(() => run(name, size, job)); };
async function run(name, size, job) {
  const p = await phone(host, { size }), { bad, see } = watcher(p, name);
  try { await enter(p); await job(p, see); } catch (e) { ok(false, `${name}: went all the way`, `${e.message.split('\n').slice(0, 4).join('\n       ')}\n       ${e.stack.match(/fight\.mjs:\d+/g)?.join(' ') || ''}`); }
  none([...new Set(bad)], `${name}: everything fits, reads and can be pressed`); none([...new Set(p.errors.filter((e) => !/no picture here/.test(e)))], `${name}: without an error`);
  await p.ctx.close();
}

const LOST = raided(4000), HELD = raided(12);

// ------------------------------------------------- the tap that ends the walk ---

/** One tap in the ways it can come. The card comes up under it, and has to be there afterwards. */
const TAPS = {
  'a finger': async (p, x, y) => { p.cdp ??= await p.ctx.newCDPSession(p.page); await p.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await p.wait(60); await p.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); },
  'a quick finger': (p, x, y) => p.page.touchscreen.tap(x, y),
  'a mouse': (p, x, y) => p.page.mouse.click(x, y, { delay: 50 }),
  'an iPhone, its click a moment late': (p, x, y) => made(p, x, y, 90),
  'an iPhone, with no click': (p, x, y) => made(p, x, y, 0),
};
const made = (p, x, y, late) => p.do(([x, y, late]) => new Promise((done) => {
  const send = (type, C, more) => document.elementFromPoint(x, y)?.dispatchEvent(new C(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, ...more })), finger = { pointerId: 7, isPrimary: true, pointerType: 'touch' };
  document.getElementById('silo-canvas').setPointerCapture = () => {}; // one that was made up cannot be captured
  send('pointerdown', PointerEvent, finger);
  setTimeout(() => { send('pointerup', PointerEvent, finger); if (late) setTimeout(() => send('click', MouseEvent, { detail: 1 }), late); setTimeout(done, 200); }, 60);
}), [x, y, late]);

on('the tap', 'usual', async (p, see) => {
  const wrong = [];
  for (const [how, tapAt] of Object.entries(TAPS)) for (const at of [0.3, 0.6, 0.76]) {
    await walk(p, LOST); await tapAt(p, p.width / 2, p.height * at); await p.wait(700);
    const is = await p.do(() => ({ open: [...document.querySelectorAll('#sheet-root .sheet')].map((n) => n.className.match(/s-(\w+)/)?.[1]).join(), walking: document.body.classList.contains('walking') }));
    if (is.open !== 'after' || is.walking) wrong.push(`${how}, at ${at}: ${is.walking ? 'they still walk, ' : ''}${is.open || 'nothing'} is open`);
    else if (at === 0.6) { await see(how); await press(p, 'later'); if (await open(p)) wrong.push(`${how}: the card cannot be shut`); }
  }
  none(wrong, 'the tap: ends the walk, and the card that comes up under it stays');
  // Two buttons further down it is no tap on the silo, and the card comes when they are out again.
  await walk(p, LOST); await tap(p, '.nav-btn[data-panel=people]'); ok(await open(p) === 'people', 'the tap: the five buttons work while they walk');
  await p.do(() => DEEPWATER.closeSheets(true)); await card(p); ok(await open(p) === 'after', 'the tap: and the card comes all the same');
});

// ------------------------------------------------ the app closed in the middle ---

const again = async (p) => { await p.wait(150); await p.page.reload(); await atTitle(p); await tap(p, '#title-primary'); await p.page.waitForSelector('#title', { state: 'detached' }); };
on('closed', 'small', async (p, see) => {
  await walk(p, LOST); const { report, scrap } = await state(p, (s) => ({ report: s.flags.report, scrap: s.stores.scrap }));
  ok(report?.floors.length && report.reason, 'closed: what they did is written down as it happens', JSON.stringify(report)?.slice(0, 300));
  await again(p); await card(p); await see('what they did');
  ok(await open(p) === 'after' && (await says(p)).includes(report.reason) && await state(p, (s) => s.stores.scrap) === scrap, 'closed: while they walked, the card comes when it is opened again', await says(p));
  await press(p, 'later'); await again(p); await p.wait(900);
  ok(!await open(p) && !await state(p, (s) => s.flags.report), 'closed: and once it was read it does not come again', await says(p));

  // Pulled back, and the app closed while they ran.
  await attack(p, LOST); await press(p, 'fight'); await p.wait(2600); await press(p, 'ask'); await see('asked'); await press(p, 'pull');
  const at = await state(p, (s) => s.fight?.pulled); ok(at > 1, 'closed: pulling them back is written down', String(at));
  await again(p); await p.page.waitForSelector('.s-fight [data-act=walk]', { timeout: 20000 });
  ok(await state(p, (s) => /pulled them back/i.test(s.flags.report?.reason || '')), 'closed: they are still pulled back when it is opened again', await state(p, (s) => JSON.stringify(s.flags.report)?.slice(0, 200)));
});

// ------------------------------------------------------------------- the plan ---

on('the plan', 'tiny', async (p, see) => {
  await attack(p, HELD); const on = () => p.do(() => document.querySelector('.plan.on')?.dataset.plan);
  await tap(p, '[data-plan=hard]'); await tap(p, '.fight-odds'); await see('why'); await p.wait(BAL.feel.strayMs); await tap(p, '#sheet-root .sheet:last-child .sheet-shut'); await p.wait(BAL.feel.strayMs + 60);
  ok(await on() === 'hard', 'the plan: still the one that was picked, after a look at why', String(await on()));
  const box = () => p.do(() => { const r = (q) => document.querySelector(q)?.getBoundingClientRect(), a = r('.fight-stage'), b = r('.fight-line'); return { stage: a.height, under: !b || b.top >= a.bottom - 1 }; });
  await press(p, 'fight'); await p.page.waitForSelector('.s-fight[data-phase=watch]'); await p.wait(500); const all = [await box()];
  while (await p.do(() => document.querySelector('.s-fight')?.dataset.phase === 'watch')) { all.push(await box()); await p.wait(250); if (all.length > 60) break; }
  ok(all.length > 8 && all.every((x) => x.under), 'the plan: once it moves the words are under the picture and never on it', `looked at ${all.length} times`);
  const watched = all.slice(0, -1).map((x) => x.stage); ok(Math.max(...watched) - Math.min(...watched) < 2, 'the plan: and the picture does not move while they come', `between ${Math.min(...watched)} and ${Math.max(...watched)}`);
  if (await has(p, '[data-act=skip]')) await press(p, 'skip'); // on a slow machine it goes on for a good while
  await p.page.waitForSelector('.s-fight :is([data-act=back], [data-act=walk])', { timeout: 60000 }); await still(p); ok(/You held the Gate/.test(await says(p)), 'the plan: and it says how it went', await says(p)); await see('held');
});

// --------------------------------------------------- nobody there, no picture ---

on('nobody', 'usual', async (p, see) => {
  const hurt = raided(300, (s) => { for (const x of Object.values(s.people)) if (x.age >= 18) x.hurt = s.clock.day + 9; });
  await attack(p, hurt); await see('there');
  ok(await has(p, '[data-act=let]') && !await has(p, '[data-act=fight]'), 'nobody: with nobody on their feet they can only be let in, or paid', await says(p));
  const was = await state(p, (s) => s.raids.count);
  await p.do(() => { const b = document.querySelector('[data-act=let]'); b.click(); b.click(); }); await p.wait(1600);
  ok(await p.do(() => document.querySelector('.s-fight')?.dataset.phase) === 'watch', 'nobody: they are seen coming in'); await see('coming in');
  await p.page.waitForSelector('.s-fight [data-act=walk]', { timeout: 12000 }); await p.wait(BAL.feel.strayMs + 60); await press(p, 'walk'); await p.page.waitForSelector('body.walking'); await touch(p, p.width / 2, p.height * 0.6); await card(p); await see('what they did');
  ok(await state(p, (s) => s.raids.count) === was + 1, 'nobody: and it happened once, however often it was pressed');
  await p.do(() => DEEPWATER.closeSheets(true));

  await p.do(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (...a) { if (this.classList.contains('fight-canvas')) throw new Error('no picture here'); return get.apply(this, a); }; });
  await attack(p, HELD); await see('no picture'); await press(p, 'fight'); await p.wait(700); if (await has(p, '[data-act=skip]')) await press(p, 'skip');
  await p.page.waitForSelector('.s-fight [data-act=back]', { timeout: 30000 }); await p.wait(BAL.feel.strayMs + 60); await press(p, 'back');
  ok(!await open(p) && await state(p, (s) => !s.fight && !s.wait), 'nobody: a fight that cannot be drawn is fought all the same', await says(p));
});

// ------------------------------------------------------------ the hall is theirs ---

on('the hall', 'usual', async (p) => {
  await show(p, LATE);
  const seen = await p.do(async (sizes) => {
    const { BattleScene } = await import('/src/render/battleScene.js'), F = await import('/src/sim/fights.js'), { getEnemy, ENEMIES } = await import('/src/data/enemies.js');
    const s = structuredClone(DEEPWATER.game.state), wrong = [], ids = Object.keys(ENEMIES).filter((id) => !/watchmen|garrison|broodmother/.test(id)); let n = 0, many = 0, foes = 0; const crowd = []; s.silo.rooms[1].rank = 3; s.trips = []; for (const x of Object.values(s.people)) x.out = null; // whoever is outside is home
    // More of them than are ever in the picture: 24 fight, and somebody with a bag goes to whoever is down.
    const beds = Object.values(s.silo.rooms).filter((r) => r.type === 'barracks'), free = Object.values(s.people).filter((x) => x.age >= 18 && !x.hurt && !x.out && s.silo.rooms[x.room]?.type !== 'barracks'); for (const r of beds) { r.rank = 4; for (const x of free.splice(0, 12 - r.staff.length)) { for (const q of Object.values(s.silo.rooms)) q.staff = q.staff.filter((id) => id !== x.id); r.staff.push(x.id); x.room = r.id; } s.squads[r.id].wear = 'bag'; }
    for (let i = 0; i < 48; i++) for (const [w, h] of sizes) {
      const enemy = ids[i % ids.length], { kind, human } = getEnemy(enemy), what = [['turret', 'bags', 'trap'], ['trap', 'turret', 'bags'], ['bags', 'trap', 'turret'], ['turret', 'turret', 'turret']][i % 4]; s.gate.spots = what.map((x) => ({ what: x, ready: 0, broken: false })); s.rev += 1;
      const us = F.doorStrength(s, kind), strength = Math.round(us.strength * (1.1 + (i % 5) * 0.2)), f = { id: 700 + i, where: 'door', place: 'airlock', who: us.who, from: null, push: 'hard', enemy: { id: enemy, count: F.headcount(enemy, strength), strength } }, res = F.resolve(s, f, 'hard'); if (res.won) continue;
      const canvas = document.createElement('canvas'); canvas.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${h}px`; document.body.append(canvas); const film = F.script(s, f, res), shown = F.shown(s, f), scene = new BattleScene(canvas, { place: 'airlock', memberIds: shown, enemy: { ...f.enemy, human }, battleId: f.id, from: null }, { state: s, plan: { push: 'hard' } }); scene.setScript(film); canvas.remove(); n++; if (us.who.length > shown.length) many++;
      for (const id of shown) for (let t = 0; t < film.length; t += 0.25) if (!Number.isFinite(scene.where(`u${id}`, t).x)) { wrong.push(`${i}: ${s.people[id].firstName} is nowhere at ${t} seconds`); break; }
      const t = film.length + 1.5, guns = scene.things.filter((x) => x.what === 'turret').map((x) => scene.spotOf(x)), lie = shown.filter((id) => scene.out.has(`u${id}`)).map((id) => { const q = scene.where(`u${id}`, t), z = scene.sizeAt(q.y); return { x: Math.min(w - z * 0.6, Math.max(z * 0.8, q.x - z * 0.42)), y: q.y }; }); // on their back, head away from the door
      for (const id of scene.left) { const q = scene.where(`f${id}`, t), z = scene.sizeAt(q.y), near = (x, wide, deep) => Math.abs(x.x - q.x) < z * wide && Math.abs(x.y - q.y) < z * deep;
        if (!(q.x > 0 && q.x < w && q.y <= h)) wrong.push(`${i}: ${enemy} ${id} is out of the picture`); foes++; if (guns.some((x) => near(x, 0.6, 0.3))) crowd.push(`${i}: ${enemy} ${id} stands in the Turret, ${w} by ${h}`); if (lie.some((x) => near(x, 0.5, 0.2))) crowd.push(`${i}: ${enemy} ${id} stands on somebody, ${w} by ${h}`); if (scene.left.some((k) => k !== id && near(scene.where(`f${k}`, t), 0.3, 0.12))) crowd.push(`${i}: ${enemy} ${id} stands in another of them`); }
    }
    if (crowd.length > foes / 50) wrong.push(...crowd); // fourteen big ones in a small picture full of the hurt cannot all be kept apart
    return { wrong, n, many, foes };
  }, [[390, 640], [390, 435], [375, 330]]);
  none(seen.wrong, `the hall: raiders who are in keep clear of the Turret, of whoever lies there and of one another, and nobody of ours is lost from the picture (${seen.n} lost fights, ${seen.foes} of them)`); ok(seen.n > 40 && seen.many > 10, 'the hall: and there were enough of them to look at', JSON.stringify([seen.n, seen.many]));
});

// ---------------------------------------- said in full, taken back, and not cut off ---

on('in full', 'tiny', async (p, see) => {
  const calm = (more) => copy(AGE, (s) => { s.group = s.door = s.questions.open = s.raids.coming = null; s.raids.next = 1e6; s.stores.scrap = 5000; more?.(s); });
  // A door is as dear as anything, and goes back like anything.
  await show(p, calm((s) => { s.silo.rooms[1].rank = 1; s.gate.spots = [null, null, null]; }));
  const door = () => state(p, (s) => `${s.silo.rooms[1].rank}, ${s.silo.rooms[1].rank > 1 ? '' : Math.floor(s.stores.scrap)}`), was = await door();
  await tap(p, '.need[data-need=safety]'); await tap(p, '.hall-door'); await press(p, 'better-door'); const now = await door(); await p.do(() => DEEPWATER.closeSheets(true)); await p.wait(200);
  await tap(p, '#undo'); ok(now.startsWith('2') && await door() === was, 'in full: a new door can be taken back, with all it cost', `${was}, then ${now}, then ${await door()}`);

  // A silo that was taken: what it cost is on its card, those who died first.
  await show(p, calm()); const names = await p.do(() => {
    const s = DEEPWATER.game.state, [a, b] = Object.values(s.people).filter((x) => x.age >= 18 && !x.hurt && !x.legend);
    DEEPWATER.game.choose({ ok: true, actions: [{ type: 'HURT', who: a.id, days: 3, how: 'Hurt.' }, { type: 'DIE', who: b.id, cause: 'Killed' }, { type: 'SILO', id: 17, patch: { met: true, taken: true, stance: 'taken' } }] }); return [a.firstName, `${b.firstName} ${b.lastName}`];
  });
  await tap(p, '#caller'); await see('taken'); const card_ = await says(p); ok(card_.includes(`${names[1]} was killed. ${names[0]} was hurt.`), 'in full: the card of a silo that was taken says who was hurt and who died', `${names}: ${card_}`);
  await p.do(() => DEEPWATER.closeSheets(true));

  // They wrecked what everybody eats from: that is why it cannot wait.
  await show(p, calm((s) => { const floors = Object.values(s.silo.rooms).filter((r) => r.type === 'hydroponics').map((r) => r.floor); for (const n of floors) s.silo.rooms[n].wrecked = true; s.flags.report = { enemy: { id: 'scrappers', count: 5 }, from: null, floors, scrap: 0, lines: [], reason: '', wish: '', dead: [], hurt: [] }; }));
  await card(p); await see('no food'); ok(/Until then there is food for \d+ of \d+\./.test(await says(p)), 'in full: the card after a raid says what is short until it is mended', await says(p)); await press(p, 'later');

  // Something has just been made better as they come: that is seen first, and it is not for long.
  await show(p, raided(12)); const waited = await p.do(async () => {
    const s = DEEPWATER.game.state, { part } = await import('/src/sim/raids.js'), { raise } = await import('/src/sim/build.js'), r = Object.values(s.silo.rooms).find((x) => x.type === 'recycling' && !x.wrecked && !(x.busyUntil > s.clock.cycle)); s.stores.coils = 9; s.stores.scrap = 9000; r.rank = 1; s.rev++;
    DEEPWATER.renderer.focusFloor(r.floor); await new Promise((ok) => setTimeout(ok, 900)); DEEPWATER.game.choose(raise(s, r.floor)); while (!DEEPWATER.renderer.done.size) await new Promise(requestAnimationFrame);
    s.clock.shift = 2; DEEPWATER.store.dispatchAll(part(s).actions); DEEPWATER.game.checkFight(); const t = performance.now(); while (!document.querySelector('.s-fight')) await new Promise(requestAnimationFrame); return performance.now() - t;
  });
  ok(waited > BAL.render.works.fightWaits * 0.7 && waited < BAL.render.works.fightWaits + 700, 'in full: a fight waits until what was just made better has been seen, and not longer than that', `${Math.round(waited)} ms`);
});

// ------------------------------------------------------------------ the clock ---

on('the clock', 'usual', async (p, see) => {
  const eve = (strength) => raided(strength, (s) => { s.raids.coming.day = s.clock.day + 1; }), speed = () => p.do(() => DEEPWATER.speedNow());
  // First, while no bar has been red yet: never out of the player's hand. What turns red right after a tap waits a moment.
  {
    await show(p, copy(AGE, (s) => { s.group = s.door = s.questions.open = s.raids.coming = null; s.raids.next = 1e6; })); await tap(p, '.speed[data-speed="8"]');
    await p.do(() => { for (const r of Object.values(DEEPWATER.game.state.silo.rooms)) if (r.type === 'hydroponics') DEEPWATER.store.dispatch({ type: 'ROOM', id: r.id, patch: { wrecked: true } }); });
    await p.wait(400); const now = await speed(), red = await p.do(() => [...document.querySelectorAll('.need.short')].map((n) => n.dataset.need).join()); await p.wait(3200);
    ok(red && now === 8 && await speed() === 1, 'the clock: right after a tap it is left alone, and slows down a moment later', `${red} red, ${now}, then ${await speed()}`);
  }
  for (const [strength, slow] of [[4000, true], [12, false]]) {
    await show(p, eve(strength)); await p.do(() => { DEEPWATER.setSpeed(8); }); await hurry(p, 3);
    await p.page.waitForFunction((d) => DEEPWATER.game.state.clock.day > d, DAY, { timeout: 30000 }); await p.wait(120);
    ok(await speed() === (slow ? 1 : 8), slow ? 'the clock: slows down on the morning of a day they might get in' : 'the clock: and not for raiders the Gate will stop', `it runs at ${await speed()}, and ${await says(p, '#card-row')}`);
    if (!slow) continue;
    await see('slowed'); ok(/slowed down/.test(await says(p, '#card-row')) && await p.page.locator('.go-on').count() === 1, 'the clock: it says so, with a way on', await says(p, '#card-row'));
    await p.page.waitForSelector('.s-fight', { timeout: 60000 }); await p.wait(BAL.feel.strayMs + 60); await press(p, 'fight'); await p.page.waitForSelector('.s-fight [data-act=skip]'); await press(p, 'skip'); await p.page.waitForSelector('.s-fight [data-act=walk]'); await p.wait(BAL.feel.strayMs + 60); await press(p, 'walk'); await p.page.waitForSelector('body.walking'); await touch(p, p.width / 2, p.height * 0.6); await card(p); await press(p, 'later'); await p.wait(300);
    ok(await speed() === 8, 'the clock: when it is over it runs as fast as before', String(await speed()));
  }
});

await Promise.all([1, 2].map(async () => { while (jobs.length) await jobs.shift()(); })); // two at a time: each of them draws all the while
await host.stop();
finish();
