/**
 * saves.mjs: leaving and coming back: closing the page, a phone that drops the
 * database, a save this version cannot open, the game open in two places, and a
 * silo from before each time the rules changed. And a picture that goes wrong
 * for a moment, which must not be the end of the clock.
 *
 * It asks core/save.js itself, on a phone made up in memory (memory.mjs), so it
 * needs no browser. That the screen comes back with the silo is in browser.mjs.
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { BAL } from '../src/config/balance.js';
import { registerCoreReducers } from '../src/core/reducers.js';
import { createStore } from '../src/core/store.js';
import { createNewGame } from '../src/core/newgame.js';
import { latestVersion } from '../src/core/migrations.js';
import { Game } from '../src/core/game.js';
import { Phone } from './memory.mjs';
import { ok, finish } from './harness.mjs';

const read = (name) => { const o = JSON.parse(gunzipSync(readFileSync(new URL(`./saves/${name}.json.gz`, import.meta.url)))); return o.format ? o.state : o; };
/** One from before the rules were made simpler, one from before people had stars, and one from before a level was one place: the one people have on their phones. */
const BEFORE = [{ version: 23, old: read('save-37-20') }, { version: 24, old: read('v24-day-28') }, { version: 25, old: read('v25-day-20') }];
const living = (s) => Object.values(s.citizens || s.people).filter((c) => c.status !== 'dead').length;

registerCoreReducers();
BAL.meta.saveAnswerMs = 60; // nobody here is waiting for a real phone
BAL.meta.saveSoonMs = 40;
const wait = (ms) => new Promise((yes) => setTimeout(yes, ms));
const { warn, error } = console;
/** What core/save.js says about the trouble it is given on purpose is not news here. */
const hush = (on) => { console.warn = on ? () => {} : warn; console.error = on ? () => {} : error; };

let pages = 0;
/** The game open on this phone: core/save.js afresh, as after a reload, and a silo to go on with. */
async function open(phone) {
  phone.use();
  const save = await import(`../src/core/save.js?page=${++pages}`);
  const page = {
    save,
    play(state) { page.store = createStore(state); page.game = new Game(page.store, { auto: true }); return state; },
    fresh: (seed = 7) => page.play(createNewGame({ seed })),
    days: (n) => page.game.runDays(n),
    is: () => { const s = page.store.state; return `day ${s.clock.day}, ${Math.round(s.stores.scrap)} scrap, ${Object.keys(s.people).length} people`; },
    async load() { const got = await save.loadGame(0); if (got) page.play(got.state); return got; },
    keep: () => save.saveGame(page.store.state),
    autosave() { page.auto?.stop(); page.auto = new save.Autosave(page.store, { intervalMs: 1e6 }); page.auto.start(); return page.auto; },
    /** Closed, by whoever closes a tab, and gone for good: whatever it was still at comes to nothing. */
    async close() { hush(true); phone.close(); await wait(BAL.meta.saveAnswerMs * 3); page.auto?.stop(); hush(false); },
  };
  await save.beforeTheChange(0); // makes the database
  return page;
}
/** Every record of this phone, after `change` has been at each. */
const spoil = async (phone, change) => { for (const r of await phone.records()) { change(r); await phone.put(r); } };
const slot0 = (phone, change) => spoil(phone, (r) => { if (r.key === 'slot:0') change(r); });
const record = async (phone, key) => (await phone.records()).find((r) => r.key === key);

try {
  // ---- closing the page loses nothing ---------------------------------------
  {
    const phone = new Phone();
    let page = await open(phone);
    page.fresh(); page.autosave(); page.days(2);
    for (const how of ['closing', 'closing it again']) {
      page.store.dispatch({ type: 'STORES', add: { scrap: -7 } });
      const left = page.is();
      await page.close();
      page = await open(phone);
      const got = await page.load(), back = page.is();
      page.autosave();
      ok(back === left && !got.usedBackup && !got.converted, `${how} straight after spending something keeps it`, `left at ${left}, back at ${back}`);
    }
    page.auto.stop();
    page.save.saveLast(page.store.state);
    const old = localStorage.getItem('deepwater:last:0');
    page.days(1);
    await page.keep();
    const dropped = !localStorage.getItem('deepwater:last:0'), is = page.is();
    localStorage.setItem('deepwater:last:0', old);
    await page.load();
    ok(page.is() === is && dropped, 'an old copy never wins over a newer save, and is thrown away', `${is}, back at ${page.is()}`);

    const s = page.store.state;
    s.__drawn = { from: 'the picture' };
    await page.keep();
    const kept = await record(phone, 'slot:0');
    delete s.__drawn;
    ok(!('__drawn' in kept.state) && JSON.stringify(kept.state) === JSON.stringify(s), 'what is saved is the silo, and nothing the picture left on it');

    // What the player does is written down soon after, and a fight at once.
    const when = async (action) => {
      const auto = page.autosave(), said = new Promise((yes) => { auto.onSaved = (_, why) => yes(why); setTimeout(() => yes('never'), 1000); });
      page.store.dispatch(action);
      const why = await said;
      auto.stop();
      return why;
    };
    const room = Object.values(page.store.state.silo.rooms).find((r) => r.staff.length), soon = [];
    for (const action of [{ type: 'UNPLACE', who: room.staff[0] }, { type: 'BUILD', floor: 7, to: 'park', paid: 0, until: 0 }, { type: 'SWAP', a: 6, b: 7 }, { type: 'FIGHT', fight: null }]) soon.push(await when(action));
    ok(soon.join() === 'soon,soon,soon,fight', 'whatever is chosen or built is saved soon after, and a fight at once', soon.join());
  }

  // ---- a save that will not open ----------------------------------------------
  {
    const phone = new Phone(), page = await open(phone), good = latestVersion();
    hush(true);
    page.fresh(); page.days(3); await page.keep(); page.days(1); await page.keep();
    await slot0(phone, (r) => { r.schemaVersion = 99; });
    let l = await page.load();
    ok(l?.usedBackup && l.state.clock.day === 4 && !!(await page.save.keptSave(0)), 'the save before a bad one is played on, and the bad one is set aside');
    await slot0(phone, (r) => { r.schemaVersion = good; });
    l = await page.load();
    ok(!l.usedBackup && l.state.clock.day === 5 && !(await page.save.keptSave(0)), 'and is let go again once it opens after all');
    const { rooms } = (await record(phone, 'slot:0')).state.silo, one = Object.keys(rooms)[2], { type } = rooms[one];
    await slot0(phone, (r) => { r.state.silo.rooms[one].type = 'nonsense'; });
    l = await page.load();
    ok(l?.usedBackup, 'one the rules cannot make sense of is a bad one too: it would stop the game on the title');
    await slot0(phone, (r) => { r.state.silo.rooms[one].type = type; });
    await page.load();
    await slot0(phone, (r) => { r.schemaVersion = 99; });
    await spoil(phone, (r) => { if (r.key === 'slot:0:backup') r.state = { spoiled: true }; });
    ok((await page.load()) === null, 'when nothing opens, it says so');
    page.fresh(8);
    for (let i = 0; i < 3; i++) await page.keep();
    const kept = await page.save.keptSave(0);
    ok(kept?.schemaVersion === 99 && kept.state.clock.day === 5, 'and what would not open is still there after a new silo has been saved over it');
    const file = JSON.parse(page.save.exportKept(kept));
    await page.save.letKeptGo(kept);
    ok(file.schemaVersion === 99 && file.state.clock.day === 5 && (await page.save.keptSave(0)) === null, 'it goes out to a file as it was, and is not offered again');
    const said = ['{', '{"format":"deepwater-save"', '{"format":"deepwater-save","schemaVersion":99,"state":{}}', '{"format":"deepwater-save","schemaVersion":25,"state":{"meta":{}}}'].map((t) => { try { page.save.importSave(t); return 'opened'; } catch (e) { return e.message; } });
    ok(said.join('|') === 'That is not a Deepwater save.|That save is damaged.|That save is from a newer version. Update the game first.|That save is damaged.', 'a file that is no silo is refused in plain words', said.join(' | '));
    hush(false);
  }

  // ---- a silo from before a change -----------------------------------------------
  for (const { version, old } of BEFORE) {
    const phone = new Phone(), page = await open(phone), text = JSON.stringify(old), alive = living(old), of = `schema ${version}: `;
    const stored = (over) => ({ key: 'slot:0', slot: 0, savedAt: Date.now() - 5000, schemaVersion: version, summary: { siloName: 'Silo 12', day: old.clock.day, [version === 23 ? 'population' : 'people']: 77 }, state: JSON.parse(text), ...over });
    await phone.put(stored());
    ok(!(await page.save.beforeTheChange(0)).length, of + 'nothing is kept until it is opened');
    const l = await page.load(), opened = page.save.summarise(l.state);
    ok(l.converted && !l.usedBackup && l.state.flags.news26 && opened.people >= alive && opened.day === old.clock.day, of + 'an old silo opens in the new rules, with everybody in it', JSON.stringify(opened));
    const [before] = await page.save.beforeTheChange(0);
    ok(before?.day === old.clock.day && before.people === alive && before.version === version, of + 'and as it was before, it is kept', JSON.stringify(before));
    for (let i = 0; i < 3; i++) { page.days(1); await page.keep(); }
    const second = await page.load();
    ok(!second.converted && second.state.clock.day === old.clock.day + 3, of + 'once saved it is a new one, and is not made again');
    const file = await page.save.exportBefore(0, version), out = JSON.parse(file);
    ok(out.schemaVersion === version && JSON.stringify(out.state) === text && (await page.save.exportBefore(0, version)) !== null, of + 'the old one goes out to a file just as it was, as often as you like');
    const s = page.save.importSave(file);
    ok(s.clock.day === old.clock.day && Object.keys(s.people).length === opened.people && s.meta.schemaVersion === latestVersion(), of + 'and can be opened again');
    // Another old one, saved over without being opened first; and starting again.
    await phone.put(stored({ state: { ...JSON.parse(text), clock: { ...old.clock, day: 99 } } }));
    await page.keep();
    await page.save.deleteSlot(0);
    const first = (await page.save.beforeTheChange(0))[0];
    ok(first?.day === old.clock.day && (await page.load()) === null && (await page.save.keptSave(0)) === null, of + 'it is written once, and starting again does not take it away', JSON.stringify(first));

    // The last thing the old game did may have been to leave a copy on the way out.
    const other = new Phone(), last = await open(other);
    localStorage.setItem('deepwater:last:0', `${Date.now()}\n${JSON.stringify({ format: 'deepwater-save', schemaVersion: version, state: old })}`);
    const got = await last.load(), [b] = await last.save.beforeTheChange(0);
    ok(got.converted && b?.day === old.clock.day && b.version === version, of + 'an old copy left on the way out opens too, and is kept');
    const third = new Phone(), over = await open(third);
    await third.put(stored());
    over.fresh(); await over.keep();
    ok((await over.save.beforeTheChange(0))[0]?.day === old.clock.day, of + 'and one that a new silo is saved over is kept, opened or not');
  }

  // A phone that has been through every change has a copy from before each, and none is written over.
  {
    const phone = new Phone(), page = await open(phone);
    for (const { version, old } of BEFORE) {
      await phone.put({ key: 'slot:0', slot: 0, savedAt: Date.now() + version, schemaVersion: version, summary: {}, state: old });
      localStorage.clear();
      await page.load();
      page.days(1); await page.keep();
    }
    const kept = (await page.save.beforeTheChange(0)).map((b) => `${b.version} day ${b.day} people ${b.people}`), want = [...BEFORE].reverse().map(({ version, old }) => `${version} day ${old.clock.day} people ${living(old)}`);
    const same = await Promise.all(BEFORE.map(async ({ version, old }) => { const f = JSON.parse(await page.save.exportBefore(0, version)); return f?.format === 'deepwater-save' && f.schemaVersion === version && JSON.stringify(f.state) === JSON.stringify(old); }));
    ok(kept.join() === want.join() && same.every(Boolean), 'after all the changes there is a copy from before each, and each goes out as its own file', kept.join());
  }

  // ---- the game open in two places --------------------------------------------------
  {
    const phone = new Phone(), one = await open(phone);
    one.fresh(); one.days(1); await one.keep();
    const two = await open(phone);
    await two.load();
    two.days(3); await two.keep();
    one.days(1); await one.keep(); // what was written last is what opens, and what it was written over is behind it
    const l = await (await open(phone)).load(), behind = (await record(phone, 'slot:0:backup')).state.clock.day;
    ok(l.state.clock.day === 3 && behind === 5, 'with the game open twice the last one saved is what opens, and the other is the backup', `day ${l.state.clock.day}, and ${behind} behind it`);

    // And the one that was left cannot write over the one that was played on: whoever was entered last has the silo.
    const mine = await import('../src/core/onePage.js?page=a'), other = await import('../src/core/onePage.js?page=b');
    let told = 0;
    mine.takeSilo(() => told++);
    const alone = mine.haveSilo();
    other.takeSilo(() => {});
    window.dispatchEvent(new Event('storage')); window.dispatchEvent(new Event('storage'));
    ok(alone && !mine.haveSilo() && other.haveSilo() && told === 1, 'the page entered last has the silo, and the other is told so once');
    const left = await one.save.loadSince(Date.now() + 1), since = await one.save.loadSince(l.savedAt - 1);
    ok(left === null && since?.state.clock.day === 3, 'a title that was left open opens what has been saved since');

    // The version from before the change, still open in another tab, knows nothing of the new one and writes over it.
    const { version, old } = BEFORE.at(-1), third = new Phone(), now = await open(third), stale = (at) => ({ key: 'slot:0', slot: 0, savedAt: Date.now() + at, schemaVersion: version, summary: {}, state: old });
    await third.put(stale(-5000));
    await now.load(); now.days(2); await now.keep();
    await third.put({ ...await record(third, 'slot:0'), key: 'slot:0:backup' });
    await third.put(stale(1000));
    const back = await now.load();
    ok(!back.converted && !back.usedBackup && back.state.clock.day === old.clock.day + 2, 'an old version left open somewhere does not take back what was played in this one', `day ${back.state.clock.day}, left at ${old.clock.day + 2}`);
    await third.put({ ...stale(2000), state: { ...old, clock: { ...old.clock, day: old.clock.day + 5, cycle: old.clock.cycle + 20 } } });
    ok((await now.load()).converted, 'unless it has got further');
  }

  // ---- what an iPhone does --------------------------------------------------------
  {
    const phone = new Phone(), page = await open(phone), said = [];
    hush(true);
    page.fresh();
    const auto = new page.save.Autosave(page.store);
    auto.onFailed = () => said.push('failed');
    const first = !!(await auto.saveNow('test'));
    phone.drop();
    const back = !!(await auto.saveNow('test')) && (await page.save.loadGame(0)).savedAt === page.store.state.meta.lastSaveTs;
    phone.drop();
    ok(first && back && !!(await page.save.loadGame(0)), 'a silo is still saved after the app has been away');
    phone.thin = true;
    page.store.state.stores.scrap = 11;
    const thin = (await auto.saveNow('test')) === null && !said.length;
    phone.thin = false;
    ok(thin && (await page.save.loadGame(0))?.state.stores.scrap === 11, 'a save thrown away for want of room is not taken for one, and the other copy is kept');
    phone.noDatabase = true;
    page.store.state.stores.scrap = 12;
    const without = (await auto.saveNow('test')) === null && !said.length;
    ok(without && (await page.save.loadGame(0))?.state.stores.scrap === 12, 'with no database the other copy is kept, is what opens, and nobody is bothered');
    phone.full = true;
    await auto.saveNow('test');
    ok(said.join() === 'failed', 'and if that fails too, the screen is told', said.join());
    hush(false);
  }

  // ---- settings belong to the player ----------------------------------------------
  {
    const phone = new Phone(), page = await open(phone);
    page.save.keepSettings({ largeText: true, speed: 4 }); page.save.keepSettings({ muted: true });
    const kept = (await open(phone)).save.readSettings();
    ok(kept.largeText && kept.muted && !('speed' in kept), 'settings are there next time, whatever became of the silo', JSON.stringify(kept));
  }

  // ---- one bad frame is not the last ---------------------------------------------------
  {
    hush(true);
    globalThis.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 16); globalThis.cancelAnimationFrame = clearTimeout;
    const store = createStore(createNewGame({ seed: 7 })), game = new Game(store);
    let frames = 0, told = 0;
    game.onFrame(() => { throw new Error('a picture that is not there'); });
    game.onFrame(() => { frames++; });
    store.subscribe(() => told++);
    game.start(); await wait(60); store.dirty = true; await wait(60); game.stop();
    const at = frames;
    await wait(60);
    hush(false);
    ok(at > 2 && told > 0 && frames === at, 'one bad frame is not the last, and the numbers go on without the picture', `${at} frames, told ${told} times, ${frames - at} after it was stopped`);
  }
} catch (err) {
  hush(false);
  ok(false, 'it got to the end', err.stack);
}
finish();
