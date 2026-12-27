/**
 * update.mjs — installing, updating and opening with no signal, in a browser.
 *
 * Builds three versions of the game that differ by a line, publishes them one
 * after another and breaks the connection at the worst moments. Two things
 * have to hold throughout: the installed game opens offline, and every file a
 * page is served belongs to one version.
 */

import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserPath } from '../tools/chromium.mjs';
import { freePort } from '../tools/port.mjs';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const PORT = Number(process.env.PORT || await freePort());
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.webp': 'image/webp', '.pack': 'application/octet-stream', '.woff2': 'font/woff2',
};

let failed = 0;
const ok = (cond, name, got = '') => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${cond || got === '' ? '' : ` (${got})`}`);
  if (!cond) failed++;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- three versions --------------------------------------------------------

const temp = mkdtempSync(join(tmpdir(), 'deepwater-'));

function build(name) {
  const dir = join(temp, name);
  for (const f of ['src', 'assets', 'index.html', 'manifest.webmanifest', 'sw.js']) cpSync(join(ROOT, f), join(dir, f), { recursive: true });
  mkdirSync(join(dir, 'tools'));
  cpSync(join(ROOT, 'tools/gen-precache.mjs'), join(dir, 'tools/gen-precache.mjs'));
  // Enough to change every kind of file a page asks for early and late.
  for (const f of ['src/main.js', 'src/config/balance.js', 'src/data/briefing.js']) appendFileSync(join(dir, f), `\nglobalThis.BUILD = '${name}';\n`);
  appendFileSync(join(dir, 'src/ui/styles.css'), `\n/* ${name} */\n`);
  const made = spawnSync(process.execPath, [join(dir, 'tools/gen-precache.mjs')], { encoding: 'utf8' });
  if (made.status !== 0) throw new Error(made.stderr);
  const block = readFileSync(join(dir, 'sw.js'), 'utf8').match(/PRECACHE:BEGIN[\s\S]*?PRECACHE:END/)[0];
  const files = [...block.matchAll(/'\.\/([^']*)'/g)].map((m) => m[1]);
  const hashes = Object.fromEntries(files.map((f) => [f, createHash('sha256').update(readFileSync(join(dir, f || 'index.html'))).digest('hex')]));
  return { name, dir, files, hashes };
}

const one = build('one');
const two = build('two');
const three = build('three');
const builds = [one, two, three];

// ---- a host that can fail --------------------------------------------------

const host = { build: one, refuse: () => false, asked: 0, paths: [] };
const server = createServer((req, res) => {
  const path = decodeURIComponent(req.url.split('?')[0]).slice(1) || 'index.html';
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
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

/** Open the game. `ok` is whether the title came up and offered something. */
async function launch() {
  const page = await context.newPage();
  try {
    await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'load', timeout: 10000 });
    await page.waitForSelector('#title-primary:not([disabled])', { timeout: 10000 });
    return { page, ok: true };
  } catch (err) {
    return { page, ok: false, why: err.message.split('\n')[0] };
  }
}

const running = (page) => page.evaluate(() => globalThis.BUILD).catch(() => null);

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
async function until(fn, ms = 20000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) if (await fn().catch(() => false)) return true;
  return false;
}
const settled = (page) => until(() => page.evaluate(async () => {
  const reg = await navigator.serviceWorker.getRegistration();
  return !!reg?.active && !reg.installing;
}));

try {
  // ---- a first visit on a bad line: no copy kept yet, and one picture never comes ----
  const poor = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  const visit = await poor.newPage();
  host.hang = (path) => path === 'assets/pics/hatch.webp';
  await visit.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' });
  await visit.waitForSelector('#title-primary:not([disabled])');
  await visit.tap('#title-primary');
  ok(await visit.waitForSelector('#title', { state: 'detached', timeout: 8000 }).then(() => true, () => false), 'a picture that never arrives does not hold the door shut');
  host.hang = null;
  await poor.close();

  // ---- the first launch, and never past the title ---------------------------
  // One file is lost on the way, as happens on a phone.
  let asks = 0; // the page asks for it first, then the worker
  host.refuse = (path) => path === 'src/sim/goals.js' && ++asks === 2;
  let at = await launch();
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
    host.refuse = () => host.asked > n;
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
  ok(await until(async () => await running(at.page) === 'two'), 'with the signal back the title moves to the new version by itself');
  await at.page.waitForSelector('#title-primary:not([disabled])');
  ok(await served(at.page) === 'two', '  all of it', await served(at.page));
  ok(host.asked <= 4 && !host.paths.some((f) => f.startsWith('assets/')), '  asking only for what changed, and no pictures', `${host.asked} asked for: ${host.paths.slice(0, 8)}`);
  ok(String(await kept(at.page)) === String(two.files.length), '  and the old copy is gone', String(await kept(at.page)));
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
  ok(at.ok && await until(async () => await running(at.page) === 'three') && await served(at.page) === 'three', '  and has the new one on the next launch, signal or none', at.why || await served(at.page));
} finally {
  await browser.close();
  server.closeAllConnections?.();
  server.close();
  rmSync(temp, { recursive: true, force: true });
}

console.log(failed ? `\n${failed} failed` : '\nAll update checks pass.');
process.exit(failed ? 1 : 0);
