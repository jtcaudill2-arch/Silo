/**
 * saves.mjs: leaving and coming back, in a real browser: closing the page, a
 * phone that drops the database, a save this version cannot open, and a silo
 * from before each time the rules changed.
 *
 * It asks core/save.js itself, on a page with nothing on it, so it does not
 * depend on the screen.
 */
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserPath } from '../tools/chromium.mjs';
import { freePort } from '../tools/port.mjs';
import { ok, finish } from './harness.mjs';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const PORT = Number(process.env.PORT || await freePort());
const TYPES = { '.js': 'text/javascript', '.json': 'application/json' };
const read = (name) => JSON.parse(gunzipSync(readFileSync(join(ROOT, `test/saves/${name}.json.gz`))));
/** One from before the rules were made simpler, and one from before people had stars: schema 24, the one people have on their phones. */
const BEFORE = [{ version: 23, old: read('save-37-20'), flag: 'simpler' }, { version: 24, old: read('v24-day-28').state, flag: 'news25' }];
const OLD = BEFORE[0].old;
const living = (s) => Object.values(s.citizens || s.people).filter((c) => c.status !== 'dead').length;

const server = createServer((req, res) => {
  const path = req.url.split('?')[0].slice(1);
  if (path === 'blank') return res.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html><title>Nothing</title>');
  let body;
  try { body = readFileSync(join(ROOT, path)); } catch { return res.writeHead(404).end(); }
  return res.writeHead(200, { 'Content-Type': TYPES[extname(path)] || 'text/plain' }).end(body);
});
await new Promise((r) => server.listen(PORT, r));
const browser = await chromium.launch({ executablePath: browserPath(), args: ['--no-sandbox', '--disable-dev-shm-usage'] });

/** Runs in the page: the modules, and a few things to do with them. */
const setUp = async () => {
  const [save, store, reducers, newgame, game] = await Promise.all(['save', 'store', 'reducers', 'newgame', 'game'].map((m) => import(`/src/core/${m}.js`)));
  reducers.registerCoreReducers();
  const T = window.T = { save };
  T.fresh = (seed = 7) => newgame.createNewGame({ seed });
  T.play = (state) => { T.store = store.createStore(state); T.game = new game.Game(T.store); return state; };
  T.days = (n) => { for (let i = 0; i < n; i++) { T.game.runDays(1); } };
  T.is = () => { const s = T.store.state; return `day ${s.clock.day}, ${Math.round(s.stores.scrap)} scrap, ${Object.keys(s.people).length} people`; };
  T.load = async () => { const got = await save.loadGame(0); if (got) T.play(got.state); return got; };
  T.db = () => new Promise((yes) => { const r = indexedDB.open('deepwater', 1); r.onsuccess = () => yes(r.result); });
  /** Every record there is, after `change` has been at each. */
  T.records = async (change) => {
    const db = await T.db(), t = db.transaction('saves', 'readwrite'), all = t.objectStore('saves').getAll();
    all.onsuccess = () => { if (change) for (const r of all.result) { change(r); t.objectStore('saves').put(r); } };
    await new Promise((yes) => { t.oncomplete = yes; });
    db.close();
    return all.result;
  };
  T.put = async (record) => { const db = await T.db(), t = db.transaction('saves', 'readwrite'); t.objectStore('saves').put(record); await new Promise((yes) => { t.oncomplete = yes; }); db.close(); };
  await save.listSlots(); // makes the database
};

/** Somebody with a phone of their own, so nothing carries over from one part to the next. */
async function phone(init) {
  const context = await browser.newContext();
  if (init) await context.addInitScript(init);
  const open = async () => { const page = await context.newPage(); await page.goto(`http://localhost:${PORT}/blank`); await page.evaluate(setUp); return page; };
  return { open, close: () => context.close() };
}
const again = async (page) => { await page.reload(); await page.evaluate(setUp); };

try {
  // ---- closing the page loses nothing ---------------------------------------
  {
    const me = await phone();
    let page = await me.open();
    await page.evaluate(() => { T.play(T.fresh()); T.auto = new T.save.Autosave(T.store); T.auto.start(); T.days(2); });
    for (const how of ['reloading', 'closing']) {
      const left = await page.evaluate(() => { T.store.dispatch({ type: 'STORES', add: { scrap: -7 } }); return T.is(); });
      if (how === 'reloading') await again(page);
      else {
        // As a person closes a tab. A plain close() destroys it, and the page is never told.
        const gone = page.waitForEvent('close');
        await page.close({ runBeforeUnload: true });
        await gone;
        page = await me.open();
      }
      const back = await page.evaluate(async () => { const got = await T.load(); T.auto = new T.save.Autosave(T.store); T.auto.start(); return `${T.is()}${got.usedBackup || got.converted ? ', but not the last' : ''}`; });
      ok(back === left, `${how} straight after spending something keeps it`, `left at ${left}, back at ${back}`);
    }
    const now = await page.evaluate(async () => {
      T.auto.stop();
      T.save.saveLast(T.store.state);
      const old = localStorage.getItem('deepwater:last:0');
      T.days(1);
      await T.save.saveGame(T.store.state);
      const dropped = !localStorage.getItem('deepwater:last:0');
      localStorage.setItem('deepwater:last:0', old);
      const is = T.is();
      await T.load();
      return { is, back: T.is(), dropped };
    });
    ok(now.back === now.is && now.dropped, 'an old copy never wins over a newer save, and is thrown away', JSON.stringify(now));
    const same = await page.evaluate(async () => {
      const s = T.store.state;
      s.__drawn = { from: 'the picture' };
      await T.save.saveGame(s);
      const kept = (await T.records()).find((r) => r.key === 'slot:0');
      delete s.__drawn;
      return { drawn: '__drawn' in kept.state, same: JSON.stringify(kept.state) === JSON.stringify(s), slots: await T.save.listSlots(), any: await T.save.hasAnySave() };
    });
    ok(same.same && !same.drawn, 'what is saved is the silo, and nothing the picture left on it');
    ok(same.any && same.slots.length === 3 && same.slots[0].summary.people > 0 && same.slots[0].summary.day > 2 && same.slots[1].empty, 'the list says who is in which', JSON.stringify(same.slots));

    // What the player does is written down soon after, and a fight at once.
    const soon = await page.evaluate(async () => {
      const when = async (action) => {
        const auto = new T.save.Autosave(T.store, { intervalMs: 1e9 }), began = performance.now();
        const saved = new Promise((yes) => { auto.onSaved = (_, why) => yes(`${why} ${performance.now() - began < 3000 ? 'in time' : 'late'}`); setTimeout(() => yes('never'), 4000); });
        auto.start(); T.store.dispatch(action);
        const said = await saved; auto.stop(); return said;
      };
      const room = Object.values(T.store.state.silo.rooms).find((r) => r.staff.length);
      return [await when({ type: 'UNPLACE', who: room.staff[0], own: true }), await when({ type: 'FIGHT', fight: null })];
    });
    ok(soon.join() === 'soon in time,fight in time', 'a choice is saved soon after, and a fight at once', soon.join());
    await me.close();
  }

  // ---- a save that will not open ----------------------------------------------
  {
    const me = await phone(), page = await me.open();
    const got = await page.evaluate(async () => {
      const out = {}, slot0 = async (fn) => T.records((r) => { if (r.key === 'slot:0') fn(r); });
      T.play(T.fresh()); T.days(3);
      await T.save.saveGame(T.store.state); T.days(1); await T.save.saveGame(T.store.state);
      const good = (await T.records()).find((r) => r.key === 'slot:0').schemaVersion;
      await slot0((r) => { r.schemaVersion = 99; });
      let l = await T.load();
      out.passed = l?.usedBackup && l.state.clock.day === 4 && !!(await T.save.keptSave(0));
      await slot0((r) => { r.schemaVersion = good; });
      l = await T.load();
      out.opens = !l.usedBackup && l.state.clock.day === 5 && !(await T.save.keptSave(0));
      await slot0((r) => { r.schemaVersion = 99; }); await T.records((r) => { if (r.key === 'slot:0:backup') { r.state = { spoiled: true }; } });
      out.none = (await T.load()) === null;
      T.play(T.fresh(8));
      for (let i = 0; i < 3; i++) await T.save.saveGame(T.store.state);
      const kept = await T.save.keptSave(0);
      out.kept = kept?.schemaVersion === 99 && kept.state.clock.day === 5;
      const file = JSON.parse(await T.save.exportKept(kept));
      out.file = file.schemaVersion === 99 && file.state.clock.day === 5 && (await T.save.keptSave(0)) === null;
      out.refused = ['{', '{"format":"deepwater-save"', '{"format":"deepwater-save","schemaVersion":99,"state":{}}', '{"format":"deepwater-save","schemaVersion":23,"state":{"meta":{}}}'].map((t) => { try { T.save.importSave(t); return 'opened'; } catch (e) { return e.message; } });
      return out;
    });
    ok(got.passed, 'the save before a bad one is played on, and the bad one is set aside');
    ok(got.opens, 'and is let go again once it opens after all');
    ok(got.none, 'when nothing opens, it says so');
    ok(got.kept, 'and what would not open is still there after a new silo has been saved over it');
    ok(got.file, 'it goes out to a file as it was, and is not offered again');
    ok(got.refused.join('|') === 'That is not a Deepwater save.|That save is damaged.|That save is from a newer version. Update the game first.|That save is damaged.', 'a file that is no silo is refused in plain words', got.refused.join(' | '));
    await me.close();
  }

  // ---- a silo from before a change -----------------------------------------------
  for (const { version, old: OLD, flag } of BEFORE) {
    const me = await phone();
    let page = await me.open();
    const alive = living(OLD), of = `schema ${version}: `;
    const got = await page.evaluate(async ({ old, version, flag }) => {
      const out = {}, text = JSON.stringify(old), record = (over) => ({ key: 'slot:0', slot: 0, savedAt: Date.now() - 5000, schemaVersion: version, summary: { siloName: 'Silo 12', day: old.clock.day, [version === 23 ? 'population' : 'people']: 77 }, state: JSON.parse(text), ...over });
      await T.put(record());
      out.list = (await T.save.listSlots())[0].summary.people === 77;
      out.nothingYet = await T.save.beforeTheChange(0);
      const l = await T.load();
      out.opened = l.converted && !l.usedBackup && l.state.flags[flag] ? T.save.summarise(l.state) : null;
      out.before = (await T.save.beforeTheChange(0))[0];
      for (let i = 0; i < 3; i++) { T.days(1); await T.save.saveGame(T.store.state); }
      const second = await T.load();
      out.then = !second.converted && second.state.clock.day === old.clock.day + 3;
      const file = JSON.parse(await T.save.exportBefore(0, version));
      out.file = file.schemaVersion === version && JSON.stringify(file.state) === text;
      out.twice = (await T.save.exportBefore(0, version)) !== null;
      const s = T.save.importSave(await T.save.exportBefore(0, version));
      out.opens = s.clock.day === old.clock.day && Object.keys(s.people).length === out.opened.people && s.meta.schemaVersion > 24;
      // Another old one, saved over without being opened first; and starting again.
      await T.put(record({ state: { ...JSON.parse(text), clock: { ...old.clock, day: 99 } } }));
      await T.save.saveGame(T.store.state);
      await T.save.deleteSlot(0);
      out.first = (await T.save.beforeTheChange(0))[0];
      out.gone = (await T.load()) === null && (await T.save.keptSave(0)) === null;
      return out;
    }, { old: OLD, version, flag });
    ok(got.list && !got.nothingYet.length, of + 'the list can read an old one');
    ok(got.opened?.people === alive && got.opened.day === OLD.clock.day, of + 'an old silo opens in the new rules, with everybody in it', JSON.stringify(got.opened));
    ok(got.before?.day === OLD.clock.day && got.before.people === alive && got.before.version === version, of + 'and as it was before, it is kept', JSON.stringify(got.before));
    ok(got.then, of + 'once saved it is a new one, and is not made again');
    ok(got.file && got.twice, of + 'the old one goes out to a file just as it was, as often as you like');
    ok(got.opens, of + 'and can be opened again');
    ok(got.first?.day === OLD.clock.day && got.gone, of + 'it is written once, and starting again does not take it away', JSON.stringify(got.first));

    // The last thing the old game did may have been to leave a copy on the way out.
    const other = await phone();
    page = await other.open();
    const last = await page.evaluate(async ({ old, version }) => {
      localStorage.setItem('deepwater:last:0', `${Date.now()}\n${JSON.stringify({ format: 'deepwater-save', schemaVersion: version, state: old })}`);
      const l = await T.load(), [b] = await T.save.beforeTheChange(0);
      return l.converted && b?.day === old.clock.day && b.version === version;
    }, { old: OLD, version });
    ok(last, of + 'an old copy left on the way out opens too, and is kept');
    const over = await page.evaluate(async ({ old, version }) => {
      await T.records((r) => { r.key = 'other'; });
      const db = await T.db(), t = db.transaction('saves', 'readwrite'); t.objectStore('saves').clear(); await new Promise((yes) => { t.oncomplete = yes; }); db.close(); localStorage.clear();
      await T.put({ key: 'slot:0', slot: 0, savedAt: 1, schemaVersion: version, state: old });
      T.play(T.fresh()); await T.save.saveGame(T.store.state);
      return (await T.save.beforeTheChange(0))[0]?.day === old.clock.day;
    }, { old: OLD, version });
    ok(over, of + 'and one that a new silo is saved over is kept, opened or not');
    await Promise.all([me.close(), other.close()]);
  }

  // A phone that has been through both changes has a copy from before each, and neither is written over.
  {
    const me = await phone(), page = await me.open();
    const got = await page.evaluate(async (list) => {
      const out = {};
      for (const { version, old } of list) {
        await T.put({ key: 'slot:0', slot: 0, savedAt: Date.now() + version, schemaVersion: version, summary: {}, state: old });
        localStorage.clear();
        const l = await T.load();
        out[`opened ${version}`] = l.converted && l.state.clock.day;
        T.days(1); await T.save.saveGame(T.store.state);
      }
      out.kept = (await T.save.beforeTheChange(0)).map((b) => `${b.version} day ${b.day} people ${b.people}`);
      out.files = await Promise.all(list.map(async ({ version, old }) => { const f = JSON.parse(await T.save.exportBefore(0, version)); return f.format === 'deepwater-save' && f.schemaVersion === version && JSON.stringify(f.state) === JSON.stringify(old); }));
      return out;
    }, BEFORE);
    const want = [...BEFORE].reverse().map(({ version, old }) => `${version} day ${old.clock.day} people ${living(old)}`);
    ok(got.kept.join() === want.join() && got.files.every(Boolean), 'after both changes there is a copy from before each, and each goes out as its own file', JSON.stringify(got));
    await me.close();
  }

  // ---- what an iPhone does --------------------------------------------------------
  {
    // The connection an app holds when it is put away is dead when it comes back. A new one works.
    const me = await phone(() => {
      const dead = new WeakSet(), live = [], { open } = IDBFactory.prototype, begin = IDBDatabase.prototype.transaction;
      IDBFactory.prototype.open = function (...a) { const r = open.apply(this, a); r.addEventListener('success', () => live.push(r.result)); return r; };
      IDBDatabase.prototype.transaction = function (...a) {
        if (window.noDatabase || dead.has(this)) throw new DOMException('Connection to Indexed Database server lost.', 'UnknownError');
        return begin.apply(this, a);
      };
      window.dropConnections = () => live.forEach((db) => dead.add(db));
    });
    const page = await me.open();
    const got = await page.evaluate(async () => {
      const out = {};
      T.play(T.fresh());
      const auto = new T.save.Autosave(T.store), said = [];
      auto.onFailed = () => said.push('failed');
      out.first = !!(await auto.saveNow('test'));
      dropConnections();
      out.back = !!(await auto.saveNow('test')) && (await T.load()).savedAt === T.store.state.meta.lastSaveTs;
      dropConnections();
      out.read = !!(await T.load());
      window.noDatabase = true;
      T.game.state.stores.scrap = 12;
      auto.store = T.store;
      out.without = (await auto.saveNow('test')) === null && !said.length;
      out.copy = (await T.load())?.state.stores.scrap === 12;
      Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
      await auto.saveNow('test');
      out.says = said.join();
      return out;
    });
    ok(got.first && got.back && got.read, 'a silo is still saved after the app has been away', JSON.stringify(got));
    ok(got.without && got.copy, 'with no database the other copy is kept, is what opens, and nobody is bothered', JSON.stringify(got));
    ok(got.says === 'failed', 'and if that fails too, the screen is told', got.says);
    await me.close();
  }

  // ---- settings belong to the player ----------------------------------------------
  {
    const me = await phone(), page = await me.open();
    await page.evaluate(() => { T.save.keepSettings({ largeText: true, speed: 4 }); T.save.keepSettings({ muted: true }); });
    await again(page);
    const kept = await page.evaluate(() => T.save.readSettings());
    ok(kept.largeText && kept.muted && !('speed' in kept), 'settings are there next time, whatever became of the silo', JSON.stringify(kept));
    await me.close();
  }
} catch (err) {
  ok(false, 'the browser got to the end', err.stack);
} finally {
  await browser.close();
  server.closeAllConnections?.();
  server.close();
}
finish();
