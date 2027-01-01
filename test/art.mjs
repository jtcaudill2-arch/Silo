/**
 * art.mjs: whether every picture, icon and name the game asks for is there.
 * No browser: it reads the files. What they look like is for a person to judge.
 *
 *   node test/art.mjs                    the pictures in assets/
 *   node test/art.mjs --assets=FOLDER    or the ones somewhere else, before they are put there
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { BAL } from '../src/config/balance.js';
import { ROOM_LIST, CHOICES } from '../src/data/rooms.js';
import { ENEMIES, KINDS } from '../src/data/enemies.js';
import { GEAR, SPOTS, DOORS, TREASURES } from '../src/data/treasures.js';
import { jobsAt } from '../src/sim/reckon.js';
import { HALLS } from '../src/render/art.js';
import { POSES, OUTFITS, GUNS } from '../src/render/person.js';
import { CREATURES } from '../src/render/creatures.js';
import { citizenRole } from '../src/render/roles.js';
import { PLACES, threatKind } from '../src/render/battleScene.js';
import { ICONS, hasIcon } from '../src/ui/icons.js';
import { PICS } from '../src/ui/words.js';
import { ok, none, finish } from './harness.mjs';

const NIGHTS = ['park', 'orchard'];
const ROOT = new URL('..', import.meta.url), read = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const where = process.argv.find((a) => a.startsWith('--assets='))?.slice(9), ASSETS = where ? pathToFileURL(`${where.replace(/\/$/, '')}/`) : new URL('assets/', ROOT);
const files = readdirSync(new URL('src/', ROOT), { recursive: true }).map((f) => `src/${f}`).filter((f) => /\.(js|css)$/.test(f));
const js = files.filter((f) => f.endsWith('.js')), css = files.filter((f) => f.endsWith('.css'));
const index = JSON.parse(readFileSync(new URL('art.json', ASSETS), 'utf8'));

// ---- the files fit together --------------------------------------------------
{
  // A name that is not exported stops the whole page. One that wants a browser gets as far as it needs to here.
  const bad = [];
  for (const f of js) await import(new URL(f, ROOT)).catch((e) => { if (e instanceof SyntaxError || e.code === 'ERR_MODULE_NOT_FOUND') bad.push(`${f}: ${e.message}`); });
  none(bad, 'every file finds the ones it asks for');
}

// ---- the levels ------------------------------------------------------------------
{
  const missing = [], bad = [], short = [], { floorWidth: wide, roomHeight: high } = BAL.render, levels = [...ROOM_LIST.map((r) => r.id), ...HALLS];
  let count = 0;
  for (const id of levels) {
    let bytes;
    try { bytes = readFileSync(new URL(`rooms/${id}.pack`, ASSETS)); } catch { missing.push(id); continue; }
    for (const v of ['1', '2', ...(HALLS.includes(id) ? [] : ['3']), 'd', ...(id === 'airlock' ? ['4'] : []), ...(NIGHTS.includes(id) ? ['1n', '2n', '3n'] : [])]) { // the Gate has a fourth door, and a Park and an Orchard a night
      const p = index.rooms[id]?.pics[v], is = `${id}, ${v === 'd' ? 'dark' : `rank ${v}`}`;
      if (!p) { missing.push(is); continue; }
      for (const s of [p.bg, p.fg].filter(Boolean)) {
        count++;
        // A WebP begins RIFF, its length, WEBP. One that is off by a byte does not.
        if (bytes.toString('latin1', s[0], s[0] + 4) !== 'RIFF' || bytes.toString('latin1', s[0] + 8, s[0] + 12) !== 'WEBP' || bytes.readUInt32LE(s[0] + 4) + 8 !== s[1] || s[0] + s[1] > bytes.length) bad.push(`${is} will not open`);
      }
      if (p.fg && (p.fg[2] < -2 || p.fg[3] < -2 || p.fg[2] + p.fg[4] > wide + 2 || p.fg[3] + p.fg[5] > high + 4)) bad.push(`${is}: its front hangs over the edge`);
      if (p.marks.some((m) => m.x < -2 || m.x > wide + 2 || m.y < -2 || m.y > high + 2)) bad.push(`${is} has a mark off the picture`);
      for (const m of p.marks) if ((m.k === 'post' || m.k === 'spot') && m.a && !POSES[m.a]) bad.push(`${is} asks somebody to ${m.a}`);
      if (v === 'd' || v.endsWith('n') || HALLS.includes(id)) continue;
      // Counted in the picture itself: render/spots.js makes up a place for anybody there is none for.
      const posts = p.marks.filter((m) => m.k === 'post').length, jobs = jobsAt(id, Number(v));
      if (posts < jobs) short.push(`${is}: ${posts} for ${jobs}`);
      if (id === 'residences' && !p.marks.some((m) => m.k === 'bed')) bad.push(`${is} has no bed in it`);
    }
  }
  none(missing, `${levels.length} kinds of level, at every rank and dark: ${count} pictures`, 20);
  none(bad, 'they open, and everything marked on them is on them');
  none(short, 'with a place in each for everybody who works there');
  none(readdirSync(new URL('rooms/', ASSETS)).map((f) => f.replace('.pack', '')).concat(Object.keys(index.rooms)).filter((id) => !levels.includes(id)), 'and nothing to download for a place that is not in the game');
}

// ---- pictures and icons ----------------------------------------------------------
{
  const text = js.filter((f) => !f.endsWith('icons.js')).map(read).join('\n');
  const pics = new Set([...text.matchAll(/\b(?:art\.)?pic\(\s*'([\w-]+)'/g)].map((m) => m[1]));
  for (const [k, p] of Object.entries(PLACES)) { pics.add(`battle_${p.pic || k}`); pics.add(`battle_front_${p.front}`); }
  BAL.silo.tiers.forEach((_, i) => pics.add(`rock${i}`));
  const there = new Set(readdirSync(new URL('pics/', ASSETS)).map((f) => f.replace('.webp', '')));
  // Those put together from a name and a number, or a name and what is won.
  for (const d of DOORS.filter(Boolean)) for (const n of [`battle_door_${d.step}`, `hatch_door_${d.step}`, `hatch_door_${d.step}_night`]) pics.add(n);
  for (const what of Object.keys(SPOTS)) for (const n of what === 'turret' ? ['turret', 'turret_base', 'turret_head'] : [what]) pics.add(n);
  for (const n of ['rifles', 'magnetic', 'autoguns', 'armor', 'plate', 'bag', 'bags']) pics.add(`rack_${n}`);
  for (const n of ['train', 'station_front_1', 'station_front_2', 'station_front_3']) pics.add(n);
  none([...pics].filter((n) => !there.has(n) || !index.pics[n]), `${pics.size} other pictures, all there`);

  // Those asked for by name, and those a table names: {icon: 'crate'}.
  const icons = new Set([...text.matchAll(/(?<![.\w])(?:emblem|icon|drawIcon)\((?:ctx,\s*|g,\s*)?'(\w+)'/g), ...text.matchAll(/\bicon: '(\w+)'/g)].map((m) => m[1]));
  for (const id of [...Object.values(PICS), ...CHOICES.map((id) => `room_${id}`), ...[...TREASURES, ...Object.values(SPOTS), ...Object.values(GEAR), ...DOORS.filter(Boolean)].map((x) => x.pic), ...Object.keys(KINDS)]) if (id) icons.add(id);
  none([...icons].filter((n) => !hasIcon(n) || !/<(path|circle|rect|ellipse|g|polygon|line)/.test(ICONS[n])), `${icons.size} icons, all drawn`);

  const mb = ['rooms/', 'pics/'].flatMap((d) => readdirSync(new URL(d, ASSETS)).map((f) => statSync(new URL(d + f, ASSETS)).size)).reduce((a, b) => a + b, 0) / 1e6;
  ok(mb < 8, 'and not too much to put on a phone', `${mb.toFixed(1)} MB`);
}

// ---- people, guns and enemies ------------------------------------------------------
{
  const worker = { age: 30, hurt: 0, room: 1, out: null };
  none(ROOM_LIST.filter((r) => r.jobs && !OUTFITS[citizenRole(worker, r.id)]).map((r) => r.name), 'every job has clothes');
  ok(citizenRole(worker) === 'resident' && !OUTFITS.resident, 'and a uniform means somebody is at work');
  none(Object.values(GEAR).filter((x) => x.slot === 'gun' && !GUNS[x.drawn]).map((x) => x.id), 'every gun is drawn in the hand');
  none(Object.keys(ENEMIES).flatMap((id) => [0, 1, 2, 3].map((i) => threatKind(id, i))).filter((k) => !CREATURES[k] && !OUTFITS[k] && k !== 'resident'), 'every enemy looks like something');
}

// ---- style and words -----------------------------------------------------------------
{
  const all = [...css, ...js, 'index.html'].map((f) => read(f)).join('\n'), defined = new Set([...all.matchAll(/(--[\w-]+)['"]?\s*[:,]/g)].map((m) => m[1]));
  none(css.flatMap((f) => [...read(f).matchAll(/var\((--[\w-]+)\s*\)/g)].filter((m) => !defined.has(m[1])).map((m) => `${m[1]} in ${f}`)), 'every style name used is defined');
  const bare = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
  none(js.filter((f) => /\u2014/.test(bare(read(f)))), 'no em dashes in anything the player reads');
}
finish();
