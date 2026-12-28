/**
 * mobile.mjs: the game as a phone gets it. Built, served from a folder of its
 * own as GitHub Pages does (/Silo/, not /), kept by the service worker, opened
 * with no signal, and moved about with one finger and two.
 */
import { spawn } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ok, none, finish } from './harness.mjs';
import { start, phone, enter, show, silos, faults, ROOT } from './page.mjs';

const MOUNT = '/Silo/';
const run = (args) => new Promise((done, no) => {
  const p = spawn(process.execPath, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { out += d; });
  p.on('close', (code) => (code === 0 ? done(out) : no(new Error(out))));
});

await run([join(ROOT, 'tools/build-site.mjs')]);
ok(true, 'it builds, and every file on the offline list is there');

// A change to any one file has to give the worker a new version, or nobody who has the game is ever sent it.
{
  const copy = await mkdtemp(join(tmpdir(), 'deepwater-'));
  for (const f of ['src', 'assets', 'index.html', 'manifest.webmanifest', 'sw.js', 'tools/gen-precache.mjs']) await cp(join(ROOT, f), join(copy, f), { recursive: true });
  const version = async () => (await readFile(join(copy, 'sw.js'), 'utf8')).match(/const VERSION = '([^']*)';/)?.[1];
  const make = () => run([join(copy, 'tools/gen-precache.mjs')]);
  const file = join(copy, 'src/ui/dom.js'), text = await readFile(file, 'utf8'), a = await version();
  await writeFile(file, `${text}\n// touched\n`); await make();
  const b = await version();
  await writeFile(file, text); await make();
  ok(a && b !== a && (await version()) === a, 'one changed file is a new version, and the same files are the same version', `${a}, ${b}, ${await version()}`);
  await rm(copy, { recursive: true, force: true });
}

const host = await start(['--root', 'dist', '--base', MOUNT]);
const p = await phone(host, { path: MOUNT, worker: true });
const cdp = await p.ctx.newCDPSession(p.page);
const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id, radiusX: 12, radiusY: 12, force: 1 })) });
const swipe = async (x, from, to, steps = 8) => { await touch('touchStart', [[x, from]]); for (let i = 1; i <= steps; i++) { await touch('touchMove', [[x, from + ((to - from) * i) / steps]]); await p.page.waitForTimeout(12); } await touch('touchEnd', []); };

const mani = await p.do(async () => { const link = document.querySelector('link[rel=manifest]').href, m = await (await fetch(link)).json(); const at = (u) => new URL(u, link); return { start: at(m.start_url).pathname, scope: at(m.scope || './').pathname, display: m.display, icons: await Promise.all(m.icons.map(async (i) => (await fetch(at(i.src))).status)) }; });
ok(mani.start.startsWith(MOUNT) && mani.scope === MOUNT && mani.display === 'standalone' && mani.icons.length && mani.icons.every((s) => s === 200), 'it can be put on the home screen', JSON.stringify(mani));

await enter(p);
none([...new Set(p.errors)], 'it opens from a folder of its own with nothing missing');

const look = await p.do(() => { const css = (n) => getComputedStyle(document.querySelector(n)); const box = (n) => document.querySelector(n).getBoundingClientRect(); return { over: getComputedStyle(document.documentElement).overscrollBehaviorY + getComputedStyle(document.body).overscrollBehaviorY, canvas: css('#canvas-wrap').touchAction, held: css('#silo-canvas').userSelect, gauge: css('#depth-gauge').touchAction, share: box('#stage').height / innerHeight }; });
ok(/none/.test(look.over) && look.canvas === 'none' && look.gauge === 'none' && look.held === 'none', 'a pull at the top does not start the page again, and drags belong to the game', JSON.stringify(look));
ok(look.share > 0.6, 'the silo has most of the glass', `${Math.round(look.share * 100)}%`);

await show(p, silos([30])[30]); await p.do(() => DEEPWATER.closeSheets(true));
none(await faults(p), 'day 30 fits');
const share = await p.do(() => document.getElementById('stage').getBoundingClientRect().height / innerHeight);
ok(share > 0.55, 'and the silo still has most of the glass with every number and button there', `${Math.round(share * 100)}%`);

// ---- one finger, and two ------------------------------------------------------
const mid = [p.width / 2, p.height * 0.62], cam = () => p.do(() => ({ y: DEEPWATER.renderer.camY, zoom: DEEPWATER.renderer.zoom, scale: DEEPWATER.renderer.scale }));
let was = await cam();
await swipe(mid[0], mid[1], mid[1] - 220);
const let_go = await cam(); await p.page.waitForTimeout(500); let now = await cam();
ok(let_go.y > was.y + 20, 'a finger drags the silo', `${was.y} then ${let_go.y}`);
ok(now.y > let_go.y + 1, 'and a flick runs on after it lets go', `${let_go.y} then ${now.y}`);
ok(await p.do(() => scrollY === 0 && !document.querySelector('.sheet')), 'without moving the page or opening anything');
was = await cam();
await touch('touchStart', [[mid[0] - 40, mid[1]], [mid[0] + 40, mid[1]]]);
for (let i = 1; i <= 8; i++) { await touch('touchMove', [[mid[0] - 40 + i * 4, mid[1]], [mid[0] + 40 - i * 4, mid[1]]]); await p.page.waitForTimeout(16); }
await touch('touchEnd', []); await p.page.waitForTimeout(400); now = await cam();
ok(now.scale !== was.scale, 'two fingers step back from it', `${was.scale} then ${now.scale}`);
const g = await p.do(() => { const r = document.getElementById('depth-gauge').getBoundingClientRect(); return { x: r.x + r.width / 2, top: r.top, bottom: r.bottom }; });
was = await cam(); await swipe(g.x, g.top + 30, g.bottom - 60); await p.page.waitForTimeout(300); now = await cam();
ok(now.y > was.y + 100, 'the strip down the side goes all the way down', `${was.y} then ${now.y}`);

// Somebody picked up and carried to another room.
{
  const s = silos([12])[12]; await show(p, s);
  const plan = await p.do(() => {
    DEEPWATER.closeSheets(true); const st = DEEPWATER.store.state, r = DEEPWATER.renderer;
    r.setZoom?.(0);
    return { who: Object.values(st.people).find((x) => x.room && st.silo.rooms[x.room].type === 'hydroponics').id };
  });
  await p.page.waitForTimeout(600);
  const look = () => p.do(async () => {
    const { personAt } = await import(new URL('./src/render/citizens.js', location.href)); const r = DEEPWATER.renderer, s = DEEPWATER.store.state, box = document.getElementById('silo-canvas').getBoundingClientRect();
    // Well clear of the strip down the side, which is wider to a finger than it looks.
    for (let y = box.top + 10; y < box.bottom - 80; y += 5) for (let x = box.left + 50; x < box.right - 60; x += 5) { const h = r.hitTest(x, y); if (!h?.roomId || h.onStair) continue; const who = personAt(s, h.worldX, h.worldY, r); if (who?.room && who.room !== undefined) { // and a lit room with a place in it
      for (let v = box.top + 20; v < box.bottom - 80; v += 12) for (let u = box.left + 20; u < box.right - 70; u += 12) { const k = r.hitTest(u, v), to = k?.roomId && s.silo.rooms[k.roomId]; if (to?.lit && to.id !== who.room && ['water_reclaimer', 'generator_hall', 'recycling', 'hydroponics'].includes(to.type)) {
        // The first point to touch somebody is their very edge, and they may be walking: take the middle of them.
        const all = []; for (let b = y - 40; b <= y + 40; b += 4) for (let a = x - 40; a <= x + 40; a += 4) { const q = r.hitTest(a, b); if (q && personAt(s, q.worldX, q.worldY, r)?.id === who.id) all.push([a, b]); }
        const mid = (i) => all.reduce((n, one) => n + one[i], 0) / all.length;
        return { x: mid(0), y: mid(1), u, v, to: to.id };
      } } } }
    return null;
  });
  let at = await look();
  if (ok(at, 'somebody at work can be found on the picture', JSON.stringify(plan))) {
    // Whoever is there when the finger comes down. On a slow machine they may have walked off by then, so look again.
    for (let n = 0; n < 4 && !at.who; n++) {
      if (n) { await touch('touchEnd', []); await p.page.waitForTimeout(300); await p.do(() => DEEPWATER.closeSheets(true)); at = await look() || at; }
      await touch('touchStart', [[at.x, at.y]]); await p.page.waitForTimeout(450);
      at.who = await p.do(() => DEEPWATER.renderer.carry?.id);
    }
    ok(at.who, 'a finger held on somebody picks them up');
    for (let i = 1; i <= 8; i++) { await touch('touchMove', [[at.x + ((at.u - at.x) * i) / 8, at.y + ((at.v - at.y) * i) / 8]]); await p.page.waitForTimeout(16); }
    await touch('touchEnd', []); await p.page.waitForTimeout(300);
    ok(await p.do(({ who, to }) => DEEPWATER.store.state.people[who]?.room === to, at), 'and they work where they are put down', JSON.stringify({ at, now: await p.do((id) => DEEPWATER.store.state.people[id]?.room, at.who) }));
  }
}
none([...new Set(p.errors)], 'none of it made an error');

// ---- kept, and opened with no signal ---------------------------------------------
await p.do(() => DEEPWATER.autosave.saveNow('test'));
const sw = await p.do(async () => { const reg = await navigator.serviceWorker.ready; const keys = await caches.keys(); return { scope: new URL(reg.scope).pathname, files: (await (await caches.open(keys[0])).keys()).length, caches: keys.length }; });
const listed = [...(await readFile(join(ROOT, 'dist/sw.js'), 'utf8')).match(/PRECACHE:BEGIN[\s\S]*?PRECACHE:END/)[0].matchAll(/'\.\/[^']*'/g)].length;
ok(sw.scope === MOUNT && sw.files === listed && sw.caches === 1, 'the phone keeps every file', `${JSON.stringify(sw)}, ${listed} listed`);
await p.ctx.setOffline(true);
const q = await phone(host, { path: MOUNT, context: p.ctx });
await enter(q);
ok(await q.do(() => DEEPWATER.store.state.clock.day === 12 && Object.keys(DEEPWATER.store.state.people).length > 20), 'and opens with no signal, on the silo it was left with');
await q.page.waitForTimeout(500);
none([...new Set(q.errors)], 'with nothing it could not find');

await host.stop();
finish();
