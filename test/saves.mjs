/**
 * saves.mjs: leaving and coming back: closing the page, a phone that drops the
 * database, a save this version cannot open, the game open in two places, and a
 * silo from before each time the rules changed. And a picture that goes wrong
 * for a moment, which must not be the end of the clock.
 *
 * It asks core/save.js itself, on a phone made up in memory (memory.mjs), so it
 * needs no browser. That the screen comes back with the silo is in browser.mjs.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { BAL } from '../src/config/balance.js';
import { getRoom } from '../src/data/rooms.js';
import { registerCoreReducers } from '../src/core/reducers.js';
import { createStore } from '../src/core/store.js';
import { createNewGame } from '../src/core/newgame.js';
import { latestVersion } from '../src/core/migrations.js';
import { migrate } from '../src/core/save.js';
import { Game } from '../src/core/game.js';
import { reckon } from '../src/sim/reckon.js';
import { suggest } from '../src/sim/guide.js';
import { hold } from '../src/sim/gate.js';
import { build, undo } from '../src/sim/build.js';
import { give } from '../src/sim/gear.js';
import { shaped } from '../src/core/shape.js';
import { again, begin, play } from './sensible.mjs';
import { Phone } from './memory.mjs';
import { ok, none, finish } from './harness.mjs';

const read = (name) => { const o = JSON.parse(gunzipSync(readFileSync(new URL(`./saves/${name}.json.gz`, import.meta.url)))); return o.format ? o.state : o; };
/** One from before the rules were made simpler, one from before people had stars, one from before a level was one place, and one from before raids could be lost: the one people have on their phones. */
const BEFORE = [{ version: 23, old: read('save-37-20') }, { version: 24, old: read('v24-day-28') }, { version: 25, old: read('v25-day-20') }, { version: 26, old: read('v26-day-45') }];
const living = (s) => Object.values(s.citizens || s.people).filter((c) => c.status !== 'dead').length;

registerCoreReducers();
BAL.meta.saveAnswerMs = 180; // nobody here is waiting for a real phone, but the machine may be busy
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
  if (!phone.shut && !phone.noDatabase) await save.beforeTheChange(0); // makes the database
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
    for (const action of [{ type: 'UNPLACE', who: room.staff[0] }, { type: 'BUILD', floor: 7, to: 'park', paid: 0, until: 0 }, { type: 'SWAP', a: 6, b: 7 }, { type: 'SPOT', spot: 0, thing: { what: 'trap', ready: 1 } }, { type: 'SQUAD', id: '9', patch: { gun: 'rifles' } }, { type: 'WON', id: 'rifles' }, { type: 'MAKING', order: null }, { type: 'LINE', line: null }, { type: 'FIGHT', fight: null }]) soon.push(await when(action));
    ok(soon.join() === `${'soon,'.repeat(8)}fight`, 'whatever is chosen or built is saved soon after, and a fight at once', soon.join());
  }

  // ---- a phone that will not say what silo there is ----------------------------
  {
    const phone = new Phone();
    let page = await open(phone);
    page.fresh(7); page.days(4); await page.keep();
    const was = JSON.stringify(page.store.state);
    for (const how of ['with a database that will not open', 'with one that opens and hands nothing over']) {
      await page.close();
      hush(true);
      if (how.includes('will not open')) phone.shut = true; else phone.noDatabase = true;
      page = await open(phone);
      const said = await page.load().then(() => 'opened', () => 'threw');
      ok(said === 'threw' && page.save.hasBeen(0), `${how} it is said that a silo may be there, not that there is none`, said);
      phone.noDatabase = phone.shut = false;
      hush(false);
      const back = await page.load();
      ok(back && JSON.stringify(back.state) === was, 'and the next time it opens as it was left');
    }
    // A new one is begun all the same, and the database comes back under it.
    await page.close(); hush(true); phone.shut = true;
    page = await open(phone); await page.load().catch(() => {}); page.fresh(8); await page.keep().catch(() => {});
    phone.shut = false; hush(false);
    for (let i = 0; i < 4; i++) { page.days(1); await page.keep(); }
    let kept = await page.save.keptSave(0);
    ok(kept?.state.meta.seed === 7 && kept.state.clock.day === 5, 'a new silo begun meanwhile is not saved over it: it is set aside, and offered', `${kept && kept.state.clock.day}`);
    ok((await page.load()).state.meta.seed === 8 && !!(await page.save.keptSave(0)), 'the new one goes on, and the old one waits');
    // The same with a copy left on the way out that cannot be read: it is no answer either.
    const other = new Phone(); page = await open(other); page.fresh(7); page.days(4); await page.keep(); await page.close();
    other.kept.set('deepwater:last:0', `${Date.now() + 5000}\nnonsense`); hush(true); other.shut = true;
    page = await open(other); const none_ = await page.load().then((x) => (x ? 'opened' : 'none'), () => 'threw'); page.fresh(8);
    other.shut = false; for (let i = 0; i < 3; i++) { page.days(1); await page.keep(); } hush(false);
    ok(none_ === 'threw' && (await page.save.keptSave(0))?.state.meta.seed === 7, 'nor one whose last copy is damaged on such a day', none_);
    phone.use(); page = await open(phone); await page.load(); kept = await page.save.keptSave(0);
    // One that is given up on purpose is not kept.
    await page.save.letKeptGo(kept); page.fresh(9); await page.keep(); await page.keep();
    kept = await page.save.keptSave(0);
    ok(!kept, 'and one that was given up for a new one is not offered again');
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
    ok(l.converted && !l.usedBackup && l.state.flags.news27 && !!l.state.flags.news26 === version < 26 && opened.people >= alive && opened.day === old.clock.day, of + 'an old silo opens in the new rules, with everybody in it', JSON.stringify(opened));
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

  // ---- the silos people have now, played on ------------------------------------------
  // Ten days, out to a file and back, and three more from either: they have to be the same silo.
  const { save } = await open(new Phone()), strip = (s) => JSON.stringify(s, (k, v) => (k === 'rev' || k === 'lastSaveTs' ? undefined : v)), names = readdirSync(new URL('./saves/', import.meta.url)).filter((f) => f.startsWith('v26')).map((f) => f.replace('.json.gz', ''));
  {
    const bad = [], ways = [['as it was', () => {}], ['on Calm', (o) => { o.meta.difficulty = 'calm'; }], ['on Hard', (o) => { o.meta.difficulty = 'hard'; }], ['while an ending is being read', (o) => { o.meta.ending = 'record'; o.meta.gameOver = { day: o.clock.day, reason: 'won', text: '' }; }]];
    for (const [i, name] of names.entries()) for (const [way, change] of [ways[i % 4], ways[(i + 2) % 4]]) {
      const old = read(name); change(old);
      const g = again(save.importSave(JSON.stringify({ format: 'deepwater-save', schemaVersion: 26, state: old })));
      if (old.meta.ending) { if (g.state.meta.ending !== old.meta.ending) bad.push(`${name} ${way}: it is not there any more`); g.store.dispatch({ type: 'KEEP_PLAYING' }); g.holdIfWaiting(); old.meta.endings = [...old.meta.endings, old.meta.ending]; }
      play(g, 10, 'daily');
      const back = save.importSave(save.exportSave(g.state));
      if (strip(back) !== strip(g.state)) bad.push(`${name} ${way}: it is another silo when it comes back`);
      const h = again(back); play(g, 3, 'daily'); play(h, 3, 'daily');
      if (strip(h.state) !== strip(g.state)) bad.push(`${name} ${way}: three days later it is another silo`);
      if (g.state.meta.gameOver || g.state.meta.difficulty !== old.meta.difficulty || !old.meta.endings.every((e) => g.state.meta.endings.includes(e))) bad.push(`${name} ${way}: ${JSON.stringify(g.state.meta)}`);
    }
    none(bad, `the ${names.length} silos of the last version go on for ten days, in and out of a file, on Calm and Hard and past an ending`);
  }

  // Nor is a silo that somebody plays ever refused, or changed by being looked at: in any part of a day, and while a fight waits.
  {
    const bad = [];
    for (const [kind, difficulty] of [['sender', 'standard'], ['changer', 'hard']]) {
      const g = begin(again(createNewGame({ seed: 31, difficulty }))), look = () => { const was = JSON.stringify(g.state); try { shaped(g.state); if (JSON.stringify(g.state) !== was) bad.push(`${kind}, day ${g.state.clock.day}: it was changed`); } catch (e) { bad.push(`${kind}, day ${g.state.clock.day}: ${e.message}`); } };
      play(g, 45, kind, look, look);
    }
    none(bad, 'and no silo that is played is ever taken for a damaged one');
  }

  // ---- damaged as a phone damages them -------------------------------------------------
  {
    const bad = [], said = new Set(), young = play(again(createNewGame({ seed: 5 })), 17).state;
    const cut = save.exportSave(young);
    for (let i = 1; i < 60; i++) try { save.importSave(cut.slice(0, Math.floor((cut.length * i) / 60))); bad.push(`cut off after ${i} of 60 it opens`); } catch (e) { said.add(e.message); }
    // Each kind of field once: gone, and something else than it was. What opens has to live through a day.
    const each = (state, version) => {
      const text = JSON.stringify(state), seen = new Set(), paths = [];
      (function walk(v, path) { const shape = path.map((k) => (/^\d+$/.test(k) ? '#' : k)).join('.'); if (seen.has(shape)) return; seen.add(shape); if (path.length) paths.push(path); if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, [...path, k]); })(state, []);
      let opened = 0;
      for (const path of paths) for (const [how, change] of [['gone', (o, k) => { if (Array.isArray(o)) o.splice(k, 1); else delete o[k]; }], ['nothing', (o, k) => { o[k] = null; }], ['nonsense', (o, k) => { o[k] = typeof o[k] === 'string' ? 5 : 'nonsense'; }]]) {
        const o = JSON.parse(text), at = path.slice(0, -1).reduce((x, k) => x[k], o);
        change(at, path.at(-1));
        let s;
        try { s = save.importSave(JSON.stringify({ format: 'deepwater-save', schemaVersion: version, state: o })); } catch (e) { said.add(e.message); continue; }
        opened++;
        try { suggest(s); hold(s); const g = again(s); play(g, 1, 'daily'); if (!(g.state.stores.scrap >= 0) || !(reckon(g.state).people > 0)) throw new Error('nothing in it'); } catch (e) { bad.push(`${version}, ${path.join('.')} ${how}: ${e.message}`); }
      }
      return `${opened} of ${paths.length * 3}`;
    };
    const many = [each(young, latestVersion()), each(read('v26-early'), 26)];
    none(bad, 'a save that is cut off, or has something missing or wrong in it, opens as a silo that lives, or not at all');
    ok([...said].join() === 'That save is damaged.', 'and is refused in the same few words', [...said].join(' '));
    console.log(`     (${many.join(' and ')} opened)`);
    // The copy a closing page left, cut off: what is in the database opens instead.
    const phone = new Phone(), page = await open(phone);
    page.fresh(); page.days(1); await page.keep(); page.save.saveLast(page.store.state);
    const last = localStorage.getItem('deepwater:last:0');
    localStorage.setItem('deepwater:last:0', `${Date.now() + 5000}\n${last.slice(last.indexOf('\n') + 1, last.length / 2)}`);
    hush(true); const got = await page.load(); hush(false);
    ok(got?.state.clock.day === 2, 'a last copy that was cut off is passed over, and the one before it opens');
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

  // ---- what one thinks better of ---------------------------------------------------
  {
    const old = read('v26-taken-and-robbed'), guard = (s) => Object.keys(s.squads), twice = (s) => Object.keys(s.sets).filter((x) => Object.values(s.squads).filter((q) => q.gun === x || q.wear === x).length > s.sets[x]);
    const bad = [];
    for (const [gun, wear] of [['rifles', 'armor'], ['magnetic', 'bag'], ['autoguns', null]]) {
      const store = createStore(migrate(structuredClone(old), 26)), s = store.state, [a, b] = guard(s), go = (r) => (r.ok ? r.actions.forEach((x) => store.dispatch(x)) : bad.push(`${gun}: ${r.why}`));
      Object.assign(s.stores, { scrap: 5000 }); Object.assign(s.sets, { rifles: 0, armor: 0, bag: 0, [gun]: 1, ...(wear && { [wear]: 1 }) });
      for (const q of Object.values(s.squads)) Object.assign(q, { gun: null, wear: null });
      Object.assign(s.squads[a], { gun, wear });
      const same = () => JSON.stringify([s.squads[a]?.gun, s.squads[a]?.wear]);
      go(build(s, +a, 'park')); go(undo(s, +a));
      if (same() !== JSON.stringify([gun, wear])) bad.push(`${gun}: put back at once, and they have ${same()}`);
      go(build(s, +a, 'park')); go(give(s, b, gun)); if (wear) go(give(s, b, wear)); go(undo(s, +a));
      if (s.squads[b].gun !== gun || s.squads[b].wear !== wear) bad.push(`${gun}: taken from whoever was given it`);
      if (same() !== '[null,null]' || twice(s).length) bad.push(`${gun}: one set, and two squads have it: ${twice(s)}`);
    }
    none(bad, 'changing a Barracks and changing it back never makes two sets of one, and a squad has its own again if nobody else took it');

    const two = [];
    for (const type of ['armory', 'laboratory', 'station']) {
      const store = createStore(migrate(structuredClone(old), 26)), s = store.state, [a, b] = guard(s), at = (n, to) => { store.dispatch({ type: 'BUILD', floor: +n, to, until: 0 }); store.dispatch({ type: 'ROOM', id: n, patch: { busyUntil: 0, was: null, fresh: false } }); };
      Object.assign(s.stores, { scrap: 9000 }); s.stats.most = 200; if (getRoom(type).opens) s.won[getRoom(type).opens] = 1; s.silo.digging = null; for (const p of Object.values(s.people)) p.out = null;
      for (const r of Object.values(s.silo.rooms)) if (r.type === type) at(r.id, 'park'); at(a, 'park'); at(b, 'park');
      if (!build(s, +a, type).ok) two.push(`${type}: ${build(s, +a, type).why}`); at(a, type);
      const park = build(s, +a, 'park'); if (!park.ok) two.push(`${type}: ${park.why}`); park.actions.forEach((x) => store.dispatch(x));
      const n = s.silo.floors.find((f) => !f.open).n, more = () => [+b, n].map((k) => build(s, k, type)).filter((x) => x.ok).length; store.dispatch({ type: 'DIG', floor: n, to: n, since: 0, until: 9e9 });
      if (more()) two.push(`${type}: one more while the first is being changed`);
      undo(s, +a).actions.forEach((x) => store.dispatch(x)); if (s.silo.rooms[a].type !== type || more()) two.push(`${type}: put back, it is ${s.silo.rooms[a].type}`);
      at(a, 'park'); build(s, n, type).actions.forEach((x) => store.dispatch(x)); if (s.silo.digging.plans[n]?.to !== type || build(s, +b, type).ok) two.push(`${type}: one more while the first is only a plan`);
    }
    none(two, 'there is never a second Armory, Laboratory or Station, whatever one thinks better of');

    const s = migrate(structuredClone(old), 26), [a, b] = guard(s), ammo = { rifles: 1, armor: 1 };
    Object.assign(s.sets, ammo); for (const q of Object.values(s.squads)) Object.assign(q, { gun: 'rifles', wear: 'armor' });
    s.making = { set: 'bag', ready: s.clock.cycle + 4, for: '143' };
    s.gate.spots[0] = { what: 'trap', ready: s.clock.day + 1, was: 'nonsense' }; s.flags.report = 'nonsense';
    const l = shaped(s);
    ok(!twice(l).length && l.squads[a].gun === 'rifles' && l.squads[b].gun === null && l.making.for === null && !l.gate.spots[0].was && !l.flags.report, 'a silo in which two squads had one set opens with one of them, and what makes no sense is let go');

    const store = createStore(migrate(structuredClone(old), 26)), at = +guard(store.state)[0], free = store.state.silo.floors.find((f) => f.open && f.n > 1 && !store.state.silo.rooms[f.n])?.n ?? Object.values(store.state.silo.rooms).find((r) => r.type === 'park').floor;
    store.dispatch({ type: 'MAKING', order: { set: 'rifles', ready: store.state.clock.cycle + 4, for: String(at) } });
    store.dispatch({ type: 'SWAP', a: at, b: free });
    ok(store.state.making.for === String(free), 'what is made for a squad finds it after its level has changed places', `${at}, ${free}, ${store.state.making.for}`);
    delete store.state.met.spot;
    store.dispatch({ type: 'SPOT', spot: 1, thing: { what: 'trap', ready: 99, was: null, paid: 0 } }); const used = store.state.met.spot;
    store.dispatch({ type: 'SPOT', spot: 1, thing: null, undone: true });
    ok(used && !store.state.met.spot, 'the free thing beside the door is still to be had if it was taken back at once');
    store.state.flags.soft27 = true;
    store.dispatch({ type: 'RAIDS', patch: { next: 99 } }); const still = store.state.flags.soft27;
    store.dispatch({ type: 'RAIDS', patch: { count: store.state.raids.count + 1 } });
    ok(still === true && !store.state.flags.soft27, 'the raid after the update is over once it has been fought, and not before');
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
