/**
 * update.mjs: the game as a phone gets it. Built, served from a folder of its
 * own as it is when it is published (/Silo/, not /), installed, updated, and
 * opened with no signal, by somebody with a silo from the version before.
 *
 * Builds four versions that differ by a line, publishes them one after another
 * and breaks the connection at the worst moments. The first goes about it the way
 * the version before the city update did (test/before): that one is on phones
 * already, and cannot be changed any more. Two things have to hold throughout:
 * the installed game opens offline, and every file a page is served belongs to
 * one version.
 */
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { browserPath } from '../tools/chromium.mjs';
import { freePort } from '../tools/port.mjs';
import { ok, none, finish } from './harness.mjs';
import { ROOT, FAULTS, like, atTitle, enter, tap, says } from './page.mjs';

const MOUNT = '/Silo/', PORT = Number(process.env.PORT || await freePort()), HOME = `http://localhost:${PORT}${MOUNT}`;
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.webp': 'image/webp', '.pack': 'application/octet-stream', '.woff2': 'font/woff2',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- four versions ---------------------------------------------------------

const site = spawnSync(process.execPath, [join(ROOT, 'tools/build-site.mjs')], { encoding: 'utf8' });
ok(site.status === 0, 'the site can be built, and the offline list is of the files that ship', site.stderr);

const temp = mkdtempSync(join(tmpdir(), 'deepwater-'));
const change = (file, how) => { const was = readFileSync(file, 'utf8'), is = how(was); if (is === was) throw new Error(`Nothing to change in ${file}`); writeFileSync(file, is); };

function build(name, before = false) {
  const dir = join(temp, name);
  for (const f of ['src', 'assets', 'index.html', 'manifest.webmanifest', 'sw.js']) cpSync(join(ROOT, f), join(dir, f), { recursive: true });
  mkdirSync(join(dir, 'tools'));
  cpSync(join(ROOT, 'tools/gen-precache.mjs'), join(dir, 'tools/gen-precache.mjs'));
  if (before) {
    const old = (f) => readFileSync(new URL(`./before/${f}`, import.meta.url), 'utf8');
    change(join(dir, 'sw.js'), (text) => text.replace(/(PRECACHE:END ---- \*\/)[\s\S]*/, (_, end) => `${end}\n\n${old('worker.js')}`));
    change(join(dir, 'index.html'), (text) => text.replace(/<script>\n[\s\S]*?<\/script>\n/, ''));
    change(join(dir, 'src/main.js'), (text) => text.replace(/\nfunction registerServiceWorker\([\s\S]*?\n}\n/, () => `\n${old('register.js')}`).replace('registerServiceWorker(() => playing);', 'registerServiceWorker(() => !playing && !sheetOpen());'));
  }
  // Enough to change every kind of file a page asks for early and late.
  for (const f of ['src/main.js', 'src/config/balance.js', 'src/data/briefing.js']) appendFileSync(join(dir, f), `\nglobalThis.BUILD = '${name}';\n`);
  appendFileSync(join(dir, 'src/ui/styles.css'), `\n/* ${name} */\n`);
  const make = () => { const made = spawnSync(process.execPath, [join(dir, 'tools/gen-precache.mjs')], { encoding: 'utf8' }); if (made.status !== 0) throw new Error(made.stderr); return readFileSync(join(dir, 'sw.js'), 'utf8'); };
  const worker = make(), block = worker.match(/PRECACHE:BEGIN[\s\S]*?PRECACHE:END/)[0];
  const files = [...block.matchAll(/'\.\/([^']*)'/g)].map((m) => m[1]);
  const hashes = Object.fromEntries(files.map((f) => [f, createHash('sha256').update(readFileSync(join(dir, f || 'index.html'))).digest('hex')]));
  return { name, dir, files, hashes, version: worker.match(/const VERSION = '([^']*)';/)?.[1], again: make() === worker };
}

const one = build('one', true);
const two = build('two');
const three = build('three');
const four = build('four');
const builds = [one, two, three, four];
// Or nobody who has the game would ever be sent a new one, or everybody would be sent the same one again.
ok(one.version && one.version !== two.version && one.again, 'a changed file is a new version, and the same files are the same one', `${one.version}, ${two.version}`);

// ---- a host that can fail --------------------------------------------------

const host = { build: one, refuse: () => false, asked: 0, paths: [] };
const server = createServer((req, res) => {
  const path = decodeURIComponent(req.url.split('?')[0]).replace(MOUNT, '') || 'index.html'; // anything asked for outside the folder is not there
  if (path !== 'sw.js') { host.asked++; host.paths.push(path); }
  if (host.hang?.(path)) return; // no answer at all, as on a line that has gone quiet
  if (host.refuse(path)) return req.socket.destroy();
  try {
    const from = host.stale?.(path) || host.build;
    const body = readFileSync(join(from.dir, path));
    res.writeHead(200, { 'Content-Type': TYPES[extname(path)] || 'text/plain', 'Cache-Control': 'no-store' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(PORT, r));

const browser = await chromium.launch({ executablePath: browserPath(), args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const context = await browser.newContext(like());

/**
 * Open the game. `ok` is whether the title came up and offered something.
 * What drives the browser here stops every new worker for a moment as it starts,
 * and a page opened just as one takes over may then never be answered at all.
 * With nothing but the browser's own port that never happened, in 60 tries. So
 * such a page is opened once more, as anybody would.
 */
async function launch() {
  let page = await context.newPage();
  try {
    if (!await page.goto(HOME, { waitUntil: 'commit', timeout: 15000 }).catch(() => null)) {
      console.log('     (a page was never answered, and is opened again)');
      await page.close(); page = await context.newPage();
      await page.goto(HOME, { waitUntil: 'commit', timeout: 15000 });
    }
    await page.waitForSelector('#title-primary:not([disabled])', { timeout: 60000 });
    return { page, ok: true };
  } catch (err) {
    return { page, ok: false, why: `${err.message.split('\n')[0]} At ${page.url()}` };
  }
}

let at = null; // the page that is open

const running = (page) => page.evaluate(() => globalThis.BUILD).catch(() => null);

/**
 * A new version comes in at the title by itself, or at the latest the next time
 * the game is opened: one opened again before the last page of it is quite gone
 * may be kept waiting by this browser, whether or not anybody watches its
 * workers. The start after that always brings the new one.
 */
async function arrives(build) {
  for (const last of [false, true]) {
    if (at.ok && await until(async () => await running(at.page) === build.name, 20000)) break;
    if (last || !at.ok) return false;
    await at.page.close(); at = await launch();
  }
  await at.page.waitForSelector('#title-primary:not([disabled])', { timeout: 60000 });
  return true;
}

/** Which version answers this page for every single file, or a list of the odd ones. */
async function served(page) {
  const all = [...new Set(builds.flatMap((b) => b.files))];
  const got = await page.evaluate(async (list) => {
    const out = {};
    await Promise.all(list.map(async (f) => {
      const res = await fetch(`./${f}`);
      const sum = await crypto.subtle.digest('SHA-256', await res.arrayBuffer());
      out[f] = [...new Uint8Array(sum)].map((b) => b.toString(16).padStart(2, '0')).join('');
    }));
    return out;
  }, all);
  const whole = builds.find((b) => b.files.every((f) => got[f] === b.hashes[f]));
  return whole?.name ?? `mixed: ${builds.map((b) => `${b.files.filter((f) => got[f] === b.hashes[f]).length} of ${b.name}`).join(', ')}`;
}

/** Entries in each cache, by version. */
const kept = (page) => page.evaluate(async () => {
  const out = [];
  for (const k of await caches.keys()) out.push((await (await caches.open(k)).keys()).length);
  return out;
});

/** Wait until this is so, or give up. */
async function until(fn, ms = 60000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) if (await fn().catch(() => false)) return true;
  return false;
}
const settled = (page) => until(() => page.evaluate(async () => {
  const reg = await navigator.serviceWorker.getRegistration();
  return !!reg?.active && !reg.installing;
}));

try {
  // ---- a first visit on a bad line: no copy kept yet, and one picture never comes ----
  const poor = await browser.newContext(like('usual', { serviceWorkers: 'block' }));
  const visit = await poor.newPage();
  host.hang = (path) => path === 'assets/pics/hatch.webp';
  await visit.goto(HOME, { waitUntil: 'domcontentloaded' });
  await visit.waitForSelector('#title-primary:not([disabled])');
  await visit.tap('#title-primary');
  ok(await visit.waitForSelector('#title', { state: 'detached', timeout: 20000 }).then(() => true, () => false), 'a picture that never arrives does not hold the door shut');
  host.hang = null;
  await poor.close();

  // ---- a first visit on which a file is lost: nothing is on the phone yet, and the page has to start itself again ----
  // The first version here is the one from before the page could do that. A browser asks again by itself when it is refused, and not always as often: so the file is lost until the page itself is asked for again.
  host.build = two;
  for (const [what, how] of [['is refused', 'refuse'], ['never comes', 'hang']]) {
    const first = await browser.newContext(like()), page = await first.newPage(), was = host[how];
    let times = 0, pages = 0;
    host[how] = (path) => { pages += path === 'index.html'; return path === 'src/sim/raids.js' && ++times > 0 && pages < 2; };
    await page.goto(HOME, { waitUntil: 'commit' });
    ok(await page.waitForSelector('#title-primary:not([disabled])', { timeout: 150000 }).then(() => true, () => false) && times > 1 && pages > 1, `a first visit on which a file ${what} starts itself again`, `asked ${times} times, of ${pages} pages`);
    host[how] = was;
    await first.close();
  }
  host.build = one;

  // ---- the first launch, and never past the title ---------------------------
  // One file is lost on the way, as happens on a phone.
  let asks = 0; // the page asks for it first, then the worker
  host.refuse = (path) => path === 'src/sim/raids.js' && ++asks === 2;
  at = await launch();
  ok(at.ok && await until(async () => (await kept(at.page))[0] === one.files.length), 'the first launch keeps every file while the title is up', `${await kept(at.page)} of ${one.files.length}`);
  ok(asks === 3, '  and asks again for one that was lost on the way', `asked ${asks} times`);
  await at.page.close();
  host.refuse = () => true;
  at = await launch();
  ok(at.ok && await served(at.page) === 'one', 'and the next one opens with no signal', at.why);
  await at.page.close();

  // ---- a new version, and the signal goes part way --------------------------
  host.build = two;
  // Four files differ, and only those are asked for.
  for (const n of [0, 1, 2]) { // what did arrive is kept, so this is three of the four
    host.asked = 0;
    host.refuse = (path) => host.asked > n || path === 'src/main.js'; // and never the last one, however often a worker asks again
    at = await launch();
    await until(async () => host.asked > n);
    await settled(at.page);
    ok(at.ok && await running(at.page) === 'one' && await served(at.page) === 'one', `an update cut off after ${n} files leaves the old version running, whole`, at.why || await served(at.page));
    await at.page.close();
    host.refuse = () => true;
    at = await launch();
    ok(at.ok && await running(at.page) === 'one' && await served(at.page) === 'one', '  and it opens with no signal', at.why);
    await at.page.close();
  }

  // ---- the signal is back ---------------------------------------------------
  host.asked = 0; host.paths = [];
  host.refuse = () => false;
  at = await launch();
  ok(await arrives(two), 'with the signal back the new version comes in by itself', at.why);
  ok(await served(at.page) === 'two', '  all of it', await served(at.page));
  ok(host.asked <= 4 && !host.paths.some((f) => f.startsWith('assets/')), '  asking only for what changed, and no pictures', `${host.asked} asked for: ${host.paths.slice(0, 8)}`);
  ok(await until(async () => String(await kept(at.page)) === String(two.files.length), 10000), '  and the old copy is gone', String(await kept(at.page)));
  await at.page.close();
  host.refuse = () => true;
  at = await launch();
  ok(at.ok && await running(at.page) === 'two' && await served(at.page) === 'two', '  and it opens with no signal', at.why);

  // ---- a new version while somebody is playing ------------------------------
  await at.page.tap('#title-primary');
  await at.page.waitForSelector('#title', { state: 'detached' });
  host.build = three;
  // The host is half way through a deploy: one file is still the old one.
  host.refuse = () => false;
  host.stale = (path) => (path === 'src/config/balance.js' ? two : null);
  const update = () => at.page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update().catch(() => {}); });
  await update();
  await settled(at.page);
  ok(!await at.page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()).waiting), 'a version with one wrong file in it is refused');
  host.stale = null;
  await update();
  ok(await until(() => at.page.evaluate(() => /new version is ready/.test(document.getElementById('toast-root').textContent))), 'a player in the silo is told about a new version');
  ok(await running(at.page) === 'two' && await served(at.page) === 'two', '  and carries on with all of the old one', await served(at.page));
  await at.page.close();
  host.refuse = () => true;
  at = await launch();
  ok(await arrives(three) && await served(at.page) === 'three', '  and has the new one after closing the game, signal or none', at.why || await served(at.page));
  await at.page.close();

  // ---- a line that has gone quiet --------------------------------------------
  // The version in use cannot go while it is still waiting for an answer, and this one never comes.
  host.refuse = () => false;
  host.hang = (path) => path === 'nothing-of-ours';
  at = await launch();
  await at.page.evaluate(() => { fetch('./nothing-of-ours').catch(() => {}); });
  await until(async () => host.paths.includes('nothing-of-ours'));
  host.build = four;
  await update();
  ok(await until(async () => await running(at.page) === 'four'), 'a request that is never answered does not keep a new version out');
  await at.page.waitForSelector('#title-primary:not([disabled])');
  ok(await served(at.page) === 'four', '  all of it', await served(at.page));
  host.hang = null;
  await at.page.close();

  // ---- a file that is lost ----------------------------------------------------
  // Gone from the phone, and the first time it is asked for there is no answer.
  at = await launch();
  await until(async () => String(await kept(at.page)) === String(four.files.length));
  await at.page.evaluate(async () => { for (const k of await caches.keys()) await (await caches.open(k)).delete('./src/sim/raids.js'); });
  await at.page.close();
  let lost = 0;
  host.hang = (path) => path === 'src/sim/raids.js' && ++lost === 1;
  at = await launch();
  ok(at.ok && lost > 1, 'a page that waits for a file that never comes starts itself again', at.why || `asked ${lost} times`);
  host.hang = null;
  await at.page.close();

  // ---- a silo from the version people play now --------------------------------
  // Left in the phone's own database as that version leaves it, with the game never opened here since.
  {
    host.refuse = () => false;
    const file = JSON.parse(gunzipSync(readFileSync(new URL('./saves/v27-day-45.json.gz', import.meta.url)))), old = file.format ? file.state : file, day = old.clock.day, living = Object.keys(old.people).length;
    /** A phone with this in its database, and nothing else on it yet. */
    const withSilo = async (state) => {
      const ctx = await browser.newContext(like()), page = await ctx.newPage(), p = { page, ctx, do: (fn, arg) => page.evaluate(fn, arg), wait: (ms) => page.waitForTimeout(ms), errors: [] };
      await page.goto(`${HOME}manifest.webmanifest`);
      await p.do((state) => new Promise((yes, no) => {
        const ask = indexedDB.open('deepwater', 1);
        ask.onupgradeneeded = () => { ask.result.createObjectStore('saves', { keyPath: 'key' }); ask.result.createObjectStore('meta', { keyPath: 'key' }); };
        ask.onerror = () => no(ask.error);
        ask.onsuccess = () => {
          const db = ask.result, put = db.transaction('saves', 'readwrite');
          put.objectStore('saves').put({ key: 'slot:0', slot: 0, savedAt: Date.now() - 60000, schemaVersion: 27, summary: { siloName: 'Silo 12', day: 45, people: 1 }, state });
          put.oncomplete = () => { db.close(); yes(); };
        };
      }), state);
      page.on('pageerror', (e) => p.errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') p.errors.push(m.text().slice(0, 300)); });
      return p;
    };
    const began = (p) => p.do(() => { const s = DEEPWATER.store.state; return { day: s.clock.day, people: Object.keys(s.people).length }; });

    const p = await withSilo(old), { page, ctx, errors } = p;
    const mani = await page.evaluate(async () => { const m = await (await fetch(location.href)).json(), to = (u) => new URL(u, location.href).href; return { start: to(m.start_url), scope: to(m.scope || './'), display: m.display, icons: await Promise.all(m.icons.map(async (i) => (await fetch(to(i.src))).status)) }; });
    ok(mani.start.startsWith(HOME) && mani.scope === HOME && mani.display === 'standalone' && mani.icons.length && mani.icons.every((s) => s === 200), 'the game can be put on the home screen', JSON.stringify(mani));
    await page.goto(HOME); await atTitle(p);
    const said = await says(p, '#title'), wrong = await p.do(FAULTS);
    ok(/Your old silo is kept\./.test(said) && said.includes(`Day ${day}, ${living} people.`) && /rebuilt with fewer and bigger floors/.test(said) && /New silo/.test(said) && !/Continue|Difficulty/.test(said), 'a silo from the version before is not played on: the title says that it is kept and why, and offers a new one', said);
    none(wrong, '  and all of that fits and can be pressed');
    const out = await tap(p, '.title-export', 'download'), file_ = JSON.parse(readFileSync(await out.path(), 'utf8'));
    ok(file_.schemaVersion === 27 && JSON.stringify(file_.state) === JSON.stringify(old), '  it can be taken out to a file, just as it was', `${out.suggestedFilename()}, schema ${file_.schemaVersion}`);
    ok(await until(async () => /^Saved/.test(await says(p, '.title-export')), 3000), '  and the button says so', await says(p, '.title-export'));
    // An iPhone has a share sheet, and opens it only straight from a tap.
    await p.do(() => { navigator.canShare = () => true; navigator.share = async ({ files: [f] }) => { window.GOT = `${f.name} ${f.size} ${navigator.userActivation.isActive}`; }; });
    await tap(p, '.title-export'); const got = await p.do(() => window.GOT);
    ok(got === `deepwater-day${day}-before.json ${readFileSync(await out.path()).length} true`, '  or by the share sheet, straight from the tap', got);
    await enter(p); const now = await began(p);
    ok(now.day === 1 && now.people === 20, '  and a new one begins in its place', `day ${now.day}, ${now.people} people`);
    await p.do(() => DEEPWATER.autosave.saveNow('test'));
    await until(async () => String(await kept(page)) === String(four.files.length)); await page.close();

    // And from then on it is there with no signal, and says nothing about it again. Settings still have it.
    await ctx.setOffline(true);
    const q = { page: await ctx.newPage(), ctx }; q.do = (fn, arg) => q.page.evaluate(fn, arg); q.wait = (ms) => q.page.waitForTimeout(ms);
    await q.page.goto(HOME); await atTitle(q); const again = await says(q, '#title');
    await tap(q, '#title-settings'); await q.page.waitForSelector('.s-settings .set-row:last-child .set-said'); const settings = await says(q); await tap(q, '.sheet-shut'); await enter(q);
    ok(!/old silo/.test(again) && await q.do(() => DEEPWATER.store.state.clock.day) === 1, 'the next time it opens with no signal, and the title is about the new one', again);
    ok(settings.includes(`Your old silo, as a file Day ${day}`), '  and the old one can still be had in the settings', settings);
    // A file over a silo that is being played: nothing happens until they have said so.
    const file9 = Buffer.from(await q.do(async () => { const s = structuredClone(DEEPWATER.store.state); Object.assign(s.clock, { day: 9, cycle: 32, tick: 1920 }); return (await import('./src/core/save.js')).exportSave(s); })), on = () => q.do(() => DEEPWATER.store.state.clock.day);
    const pick = async () => { await tap(q, '#gear'); const ask = await tap(q, '.set-row:has-text("Open a silo from a file")', 'filechooser'); await ask.setFiles({ name: 'other.json', mimeType: 'application/json', buffer: file9 }); await q.page.waitForSelector('.s-instead'); };
    await pick(); const asked = await says(q, '.s-instead'), unfit = await q.do(FAULTS); await tap(q, '[data-act=keep]'); const stays = await on(); await q.do(() => DEEPWATER.closeSheets(true));
    await pick(); await Promise.all([q.page.waitForEvent('load'), tap(q, '[data-act=open]')]); await atTitle(q); await enter(q);
    ok(/The one in the file: Day 9, 20 people\./.test(asked) && /The one you have: Day 1, 20 people\. All of it goes for good\./.test(asked) && stays === 1 && await on() === 9, 'a file is only opened over a silo once they have said so', `${asked}; kept: day ${stays}, opened: day ${await on()}`);
    none(unfit, '  and the question fits and can be pressed');
    // Once the new one is given up as well, that is the one they think of: the title does not tell them again about the other.
    await q.do(async () => { DEEPWATER.autosave.stop(); await (await import('./src/core/save.js')).deleteSlot(0); location.reload(); });
    await q.wait(600); await atTitle(q); const third = await says(q, '#title');
    ok(/Difficulty/.test(third) && !/old silo/.test(third), '  and when the new one is given up too, the title offers another and does not bring that up again', third);
    none(errors, 'without an error');
    await ctx.close();

    // Whatever is left of an old silo, nobody stands before a shut door because of it.
    for (const [what, state] of [['empty', {}], ['half copied', { ...old, people: null, silo: { rooms: [null] } }], ['not one at all', 'half a si']]) {
      const b = await withSilo(state); await b.page.goto(HOME); await atTitle(b); await enter(b); const is = await began(b);
      ok(is.day === 1 && is.people === 20 && !b.errors.length, `an old silo that is ${what} does not stand in the way of a new one`, `day ${is.day}, ${is.people} people ${b.errors}`);
      await b.ctx.close();
    }
  }
} finally {
  await browser.close();
  server.closeAllConnections?.();
  server.close();
  rmSync(temp, { recursive: true, force: true });
}
finish();
