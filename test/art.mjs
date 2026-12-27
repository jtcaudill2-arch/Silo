/**
 * art.mjs - everything the game can ask to be drawn exists, and is drawn where
 * the game says it is.
 *
 * A room type, a gun or an action added without a picture fails quietly: a
 * plain wall, a dot, a person standing still. Nothing in play reports it, so it
 * is checked here against the game's own tables.
 *
 * Run: node test/art.mjs
 */
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { registerCoreReducers } from '../src/core/reducers.js';
import { createNewGame } from '../src/core/newgame.js';
import { Store } from '../src/core/store.js';
import { Game } from '../src/core/game.js';
import { autoAssign } from '../src/sim/jobs.js';
import { getRoom, ROOM_LIST } from '../src/data/rooms.js';
import { ITEM_LIST } from '../src/data/items.js';
import { ENEMIES } from '../src/data/encounters.js';
import { BAL } from '../src/config/balance.js';
import { staffSlots } from '../src/sim/economy.js';
import { drawCitizens, citizensInView, deathMarks, deathMarkAt, citizenAt } from '../src/render/citizens.js';
import { POSES, OUTFITS, GUNS, drawFigure } from '../src/render/person.js';
import { adopt as adoptArt } from '../src/render/art.js';
import { lookOf } from '../src/render/look.js';
import { citizenRole } from '../src/render/roles.js';
import { CREATURES, drawCreature } from '../src/render/creatures.js';
import { mix } from '../src/render/colour.js';
import { ICONS, hasIcon } from '../src/ui/icons.js';

const failures = [];
const fail = (m) => failures.push(m);
const ok = (m) => console.log(`  ✓ ${m}`);
const root = new URL('..', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const some = (list) => `${[...list].slice(0, 6).join(', ')}${[...list].length > 6 ? ` and ${[...list].length - 6} more` : ''}`;

registerCoreReducers();
console.log('\n  DEEPWATER - what the player is shown\n');

/** Every source file under src/. */
const files = [];
const walk = (dir) => { for (const f of readdirSync(new URL(dir, root), { withFileTypes: true })) { if (f.isDirectory()) walk(`${dir}${f.name}/`); else files.push(`${dir}${f.name}`); } };
walk('src/');

// ---- 1. every room, at every size it can be, new and worn out and dark --------
const index = JSON.parse(read('assets/art.json'));
adoptArt(index);
const widths = JSON.parse(read('tools/art3d/widths.json'));
{
  const missing = [], broken = [];
  let count = 0;
  for (const { id } of ROOM_LIST) {
    const t = index.rooms[id], span = widths[id];
    if (!t || !span) { missing.push(id); continue; }
    const pack = new URL(`assets/rooms/${id}.pack`, root);
    if (!existsSync(pack)) { missing.push(`${id}.pack`); continue; }
    const bytes = readFileSync(pack);
    for (let w = span.min; w <= span.max; w++) for (const v of ['1', '2', '3', 'd']) {
      const e = t.pics[`${w}:${v}`];
      if (!e) { missing.push(`${id} ${w}:${v}`); continue; }
      for (const s of [e.bg, e.fg]) {
        if (!s) continue;
        count++;
        // A WebP begins RIFF, its length, WEBP: a span that is off by a byte does not.
        if (bytes.toString('latin1', s[0], s[0] + 4) !== 'RIFF' || bytes.toString('latin1', s[0] + 8, s[0] + 12) !== 'WEBP' || s[0] + s[1] > bytes.length) broken.push(`${id} ${w}:${v}`);
      }
      const wide = w * BAL.render.slotWidth, tall = BAL.render.roomHeight;
      for (const m of e.marks) if (m.x < -2 || m.x > wide + 2 || m.y < -2 || m.y > tall + 2) broken.push(`${id} ${w}:${v} has a ${m.k} at ${m.x},${m.y}, off the picture`);
      for (const m of e.marks) if (m.k === 'post' && m.a && !POSES[m.a]) broken.push(`${id} ${w}:${v} asks somebody to ${m.a}`);
    }
  }
  if (missing.length) fail(`rooms with no picture: ${some(missing)}`);
  if (broken.length) fail(`pictures that will not open or do not fit: ${some(broken)}`);
  if (!missing.length && !broken.length) ok(`${ROOM_LIST.length} rooms at every width, finish and in the dark: ${count} pictures`);
}

// ---- 2. a crew has somewhere to stand -----------------------------------------
{
  const short = [];
  for (const { id } of ROOM_LIST) {
    const def = getRoom(id), t = index.rooms[id];
    if (!def.staff || !t) continue;
    for (let w = widths[id].min; w <= widths[id].max; w++) {
      const posts = (t.pics[`${w}:1`]?.marks || []).filter((m) => m.k === 'post').length;
      if (posts < Math.min(staffSlots(def, { type: id, width: w, level: 1 }), BAL.render.maxCitizensPerRoom, w * 2)) short.push(`${id} ${w} wide (${posts})`);
    }
  }
  if (short.length) fail(`rooms with fewer places than crew: ${some(short)}`);
  else ok('every room has a bench, seat or console for its crew');
}

// ---- 3. loose pictures ----------------------------------------------------------
{
  const asked = new Set();
  for (const f of files) for (const m of read(f).matchAll(/\bart\.pic\(\s*'([\w-]+)'/g)) asked.add(m[1]);
  // And the ones whose names are made up from data.
  const { PLACES } = await import('../src/render/battleScene.js');
  for (const [k, p] of Object.entries(PLACES)) { asked.add(`battle_${k}`); asked.add(`battle_front_${p.front}`); }
  BAL.silo.tiers.forEach((_, i) => asked.add(`rock${i}`));
  for (const n of ['sky_far', 'sky_mid', 'sky_near', 'ground', 'title']) asked.add(n);
  const idle = Object.keys(index.pics).filter((n) => !asked.has(n));
  const gone = [...asked].filter((n) => !index.pics[n] || !existsSync(new URL(`assets/pics/${n}.webp`, root)));
  if (gone.length) fail(`pictures the game asks for and does not have: ${some(gone)}`);
  else if (idle.length) fail(`pictures nothing asks for: ${some(idle)}`);
  else ok(`${asked.size} loose pictures asked for, all there`);

  // Anything not on this list is not there with no signal.
  const listed = readFileSync(new URL('sw.js', root), 'utf8').match(/PRECACHE:BEGIN[\s\S]*?PRECACHE:END/)[0];
  const drawn = ['art.json', ...readdirSync(new URL('assets/rooms/', root)).map((f) => `rooms/${f}`), ...readdirSync(new URL('assets/pics/', root)).map((f) => `pics/${f}`)];
  const online = drawn.filter((f) => !listed.includes(`'./assets/${f}'`));
  if (online.length) fail(`pictures missing from the offline copy: ${some(online)}`);
  else ok(`all ${drawn.length} picture files are in the offline copy`);
}

// ---- 4. icons --------------------------------------------------------------------
{
  const asked = new Set();
  for (const f of files) {
    if (f.endsWith('icons.js')) continue;
    for (const m of read(f).matchAll(/(?<![.\w])(?:icon|drawIcon|pic)\((?:ctx,\s*|g,\s*)?'(\w+)'/g)) asked.add(m[1]);
  }
  for (const k of Object.keys(createNewGame({ seed: 1, now: 0 }).resources)) asked.add(k);
  for (const r of ROOM_LIST) { asked.add(`room_${r.id}`); asked.add(`cat_${r.category}`); }
  for (const i of ITEM_LIST) asked.add(`gear_${i.id}`);
  const gone = [...asked].filter((n) => !hasIcon(n));
  const empty = [...asked].filter((n) => hasIcon(n) && !/<(path|circle|rect|ellipse|g|polygon|line)/.test(ICONS[n]));
  if (gone.length) fail(`icons the game asks for and does not have: ${some(gone)}`);
  else if (empty.length) fail(`icons with nothing in them: ${some(empty)}`);
  else ok(`${asked.size} icons asked for, all drawn`);
}

// ---- 5. people -------------------------------------------------------------------
/** A context that swallows everything and notes where each person or grave was put down. */
function recorder() {
  const placed = [];
  let depth = 0;
  const grad = { addColorStop() {} };
  const target = {
    placed, save() { depth++; }, restore() { depth--; },
    translate(x, y) { if (depth === 1) placed.push({ x, y }); },
    createLinearGradient: () => grad, createRadialGradient: () => grad, createPattern: () => null, measureText: (s) => ({ width: s.length * 6 }),
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }), isPointInPath: () => false,
  };
  return new Proxy(target, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
}
{
  const store = new Store(createNewGame({ seed: 0x1234, now: 1_700_000_000_000 }));
  store.silent = true;
  const s = store.state, game = new Game(store);
  store.dispatchAll(autoAssign(s)); game.runDays(4); store.dispatchAll(autoAssign(s));
  const cam = { camY: -20, time: 41_000, drawn: 0, scale: 2, dpr: 1, viewWorldH: () => 1000, visibleFloorRange: () => ({ from: 1, to: 22 }) };
  const victim = s.citizenIds.map((i) => s.citizens[i]).find((c) => c.job && c.status !== 'dead');
  store.dispatch({ type: 'CITIZEN_DIE', id: victim.id, cause: 'a test', text: 'a test death' });

  const poses = new Set(), roles = new Set();
  for (const shift of [2, BAL.render.nightShifts[0]]) for (let k = 0; k < 40; k++) {
    s.clock.shift = shift; cam.time = k * 1500;
    for (const p of citizensInView(s, cam)) { poses.add(p.pose); roles.add(p.role); }
  }
  s.clock.shift = 2; cam.time = 41_000;
  const strange = [...poses].filter((p) => p !== 'sleep' && !POSES[p]);
  if (strange.length) fail(`people are asked to do what nobody has been drawn doing: ${some(strange)}`);
  else ok(`people do ${poses.size} different things over a day: ${[...poses].sort().join(', ')}`);

  const people = [...citizensInView(s, cam)].sort((a, b) => a.y - b.y), marks = deathMarks(s, 1, 22), ctx = recorder();
  cam.drawn = 0;
  drawCitizens(ctx, s, cam);
  const want = [...people, ...marks], off = want.filter((w, i) => Math.abs(ctx.placed[i]?.x - w.x) > 0.01 || Math.abs(ctx.placed[i]?.y - w.y) > 0.01);
  if (!people.length || !marks.length) fail('nobody on screen, or no grave, so nothing here says where they are drawn');
  else if (ctx.placed.length !== want.length || off.length) fail(`${ctx.placed.length} figures drawn for ${want.length} people and graves, ${off.length} of them in the wrong place`);
  else ok(`${people.length} people and ${marks.length} grave drawn where the game says they are`);

  // And a tap finds who it lands on: at the waist of somebody nobody is stood in front of.
  const alone = people.find((p) => !people.some((q) => q !== p && Math.abs(q.x - p.x) < 14 && Math.abs(q.y - p.y) < 24));
  if (alone && citizenAt(s, alone.x, alone.y - 11, cam)?.id !== alone.c.id) fail('a tap on somebody does not find them');
  else if (marks.some((m) => deathMarkAt(s, m.x, m.y - 6)?.c.id !== m.c.id)) fail('a tap on a grave does not find it');
  else ok('a tap finds the person or the grave under it');
}

// ---- 6. what they wear: a job is coloured, and no two jobs alike ------------------
{
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const jobs = ['base', 'farmer', 'mechanic', 'engineer', 'medic', 'scientist', 'deputy', 'militia'];
  // The body and legs are most of a figure; what is worn over the top of them counts too.
  const of = (r) => [OUTFITS[r].bib || OUTFITS[r].vest || OUTFITS[r].top, OUTFITS[r].legs].flatMap(rgb);
  const alike = [];
  for (let i = 0; i < jobs.length; i++) for (let j = i + 1; j < jobs.length; j++) {
    const a = of(jobs[i]), b = of(jobs[j]), d = Math.hypot(...a.map((v, k) => v - b[k]));
    if (d < 40) alike.push(`${jobs[i]} and ${jobs[j]} (${d.toFixed(0)})`);
  }
  if (alike.length) fail(`two jobs dress alike: ${some(alike)}`);
  else ok(`${jobs.length} jobs, each in their own colours`);
  if (['resident', 'child', 'elder'].some((r) => OUTFITS[r])) fail('somebody off shift is in a uniform, so a uniform no longer means at work');
  const c = { id: 1, age: 30, status: 'working', radiation: 0, squadId: null, traits: [], health: 100 };
  const skills = new Set(ROOM_LIST.map((r) => r.staff?.skill).filter(Boolean));
  const plain = [...skills].filter((k) => citizenRole(c, k) === 'base' || !OUTFITS[citizenRole(c, k)]);
  if (plain.length) fail(`jobs with no clothes of their own: ${some(plain)}`);
  else ok(`all ${skills.size} kinds of post have their own clothes`);
}

// ---- 7. guns and enemies ------------------------------------------------------------
{
  const bare = ITEM_LIST.filter((i) => i.kind === 'weapon' && !GUNS[i.id]).map((i) => i.id);
  if (bare.length) fail(`weapons nobody can be seen holding: ${some(bare)}`);
  else ok('every weapon is drawn in the hand');
  const threat = await import('../src/render/battleScene.js');
  if (threat.threatKind) {
    const lost = [];
    for (const id of Object.keys(ENEMIES)) for (let i = 0; i < 4; i++) { const k = threat.threatKind(id, i); if (!CREATURES[k] && !OUTFITS[k] && k !== 'resident') lost.push(`${id}: ${k}`); }
    if (lost.length) fail(`enemies with no picture: ${some(lost)}`);
    else ok(`${Object.keys(ENEMIES).length} enemies, each a creature or somebody in their colours`);
  } else fail('battleScene.js does not say what an enemy looks like');
  // Nothing they draw may throw, whatever moment it is.
  const ctx = recorder();
  for (const k of Object.keys(CREATURES)) for (let t = 0; t < 6; t += 0.37) drawCreature(ctx, k, { size: 40, t, seed: 3 });
  for (const a of Object.keys(POSES)) for (const r of [...Object.keys(OUTFITS), 'resident']) drawFigure(ctx, { look: lookOf({ portraitSeed: 99, age: 40, gender: 'f' }), role: r, action: a, t: 1.3, seed: 5, size: 24 });
}

// ---- 8. nothing is drawn as pixels any more -------------------------------------------
{
  const old = files.filter((f) => /\.(js|css)$/.test(f) && /imageSmoothingEnabled\s*=\s*false|image-rendering:\s*pixelated|Silkscreen|VT323/.test(read(f)));
  if (old.length) fail(`still drawn as pixels: ${some(old)}`);
  else ok('nothing is scaled up as pixels, and no pixel fonts');
}

// ---- 9. every colour name a stylesheet uses is defined -----------------------------------
{
  const css = files.filter((f) => f.endsWith('.css')), all = css.map(read).join('\n') + files.filter((f) => f.endsWith('.js')).map(read).join('\n');
  const defined = new Set([...all.matchAll(/(--[\w-]+)['"]?\s*[:,]/g)].map((m) => m[1]));
  const lost = new Set();
  for (const f of css) for (const m of read(f).matchAll(/var\((--[\w-]+)\s*\)/g)) if (!defined.has(m[1])) lost.add(`${m[1]} in ${f.split('/').pop()}`);
  if (lost.size) fail(`stylesheets use names nobody defines: ${some(lost)}`);
  else ok(`${defined.size} style names, none used before it is defined`);
}

// ---- 10. a mixed colour can be mixed again ------------------------------------------------
{
  const parts = (c) => (/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/.exec(String(c)) || []).slice(1).map(Number);
  const once = mix('#d8c5a0', '#a5492c', 0.34), a = parts(once), b = parts(mix(once, '#1a1d1f', 0.3));
  const want = [0x1a, 0x1d, 0x1f].map((e, i) => Math.round(a[i] + (e - a[i]) * 0.3));
  if (want.some((v, i) => v !== b[i])) fail(`mixing a mixed colour gave ${b} instead of ${want}`);
  else ok('a mixed colour can be mixed again');
}

// ---- 11. what the pictures weigh -------------------------------------------------------------
{
  const size = (dir) => readdirSync(new URL(dir, root)).reduce((n, f) => n + statSync(new URL(dir + f, root)).size, 0);
  const mb = (size('assets/rooms/') + size('assets/pics/')) / 1e6;
  if (mb > 14) fail(`the pictures weigh ${mb.toFixed(1)} MB, which is too much to install on a phone`);
  else ok(`the pictures weigh ${mb.toFixed(1)} MB in all`);
}

console.log('');
if (failures.length) {
  for (const f of failures) console.error(`  FAIL  ${f}`);
  console.error(`\n  ${failures.length} failure(s)\n`);
  process.exit(1);
}
console.log('  PASS\n');
