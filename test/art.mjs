/**
 * art.mjs: whether every picture, icon and name the game asks for is there.
 * No browser: it reads the files. What they look like is for a person to judge.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { BAL } from '../src/config/balance.js';
import { ROOM_LIST, CHOICES } from '../src/data/rooms.js';
import { ENEMIES } from '../src/data/enemies.js';
import { RESEARCH } from '../src/data/research.js';
import { LESSONS } from '../src/data/lessons.js';
import { POSES, OUTFITS, GUNS } from '../src/render/person.js';
import { CREATURES } from '../src/render/creatures.js';
import { citizenRole } from '../src/render/roles.js';
import { adopt } from '../src/render/art.js';
import { placesIn } from '../src/render/spots.js';
import { PLACES, OUR_GUNS, threatKind } from '../src/render/battleScene.js';
import { ICONS, hasIcon } from '../src/ui/icons.js';
import { PICS } from '../src/ui/words.js';
import { ok, none, finish } from './harness.mjs';

const ROOT = new URL('..', import.meta.url), read = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const files = readdirSync(new URL('src/', ROOT), { recursive: true }).map((f) => `src/${f}`).filter((f) => /\.(js|css)$/.test(f));
const js = files.filter((f) => f.endsWith('.js')), css = files.filter((f) => f.endsWith('.css'));
const index = JSON.parse(read('assets/art.json'));
adopt(index);

// ---- the files fit together --------------------------------------------------
{
  // A name that is not exported stops the whole page. One that wants a browser gets as far as it needs to here.
  const bad = [];
  for (const f of js) await import(new URL(f, ROOT)).catch((e) => { if (e instanceof SyntaxError || e.code === 'ERR_MODULE_NOT_FOUND') bad.push(`${f}: ${e.message}`); });
  none(bad, 'every file finds the ones it asks for');
}

// ---- rooms ---------------------------------------------------------------------
{
  const bad = [], short = [];
  let count = 0;
  for (const { id, crew } of ROOM_LIST) {
    const pics = index.rooms[id]?.pics || {}, from = id === 'airlock' ? 2 : 1, to = id === 'airlock' ? 2 : 4;
    let bytes;
    try { bytes = readFileSync(new URL(`assets/rooms/${id}.pack`, ROOT)); } catch { bad.push(`${id} has no pictures`); continue; }
    for (let w = from; w <= to; w++) for (const v of ['1', '2', '3', 'd']) {
      const p = pics[`${w}:${v}`], is = `${id}, ${w} wide, ${v === 'd' ? 'dark' : `rank ${v}`}`;
      if (!p) { bad.push(is); continue; }
      for (const s of [p.bg, p.fg].filter(Boolean)) {
        count++;
        // A WebP begins RIFF, its length, WEBP. One that is off by a byte does not.
        if (bytes.toString('latin1', s[0], s[0] + 4) !== 'RIFF' || bytes.toString('latin1', s[0] + 8, s[0] + 12) !== 'WEBP' || s[0] + s[1] > bytes.length) bad.push(`${is} will not open`);
      }
      if (p.marks.some((m) => m.x < -2 || m.x > w * BAL.render.slotWidth + 2 || m.y < -2 || m.y > BAL.render.roomHeight + 2)) bad.push(`${is} has a mark off the picture`);
      for (const m of p.marks) if (m.k === 'post' && m.a && !POSES[m.a]) bad.push(`${is} asks somebody to ${m.a}`);
      if (v === 'd') continue;
      const places = placesIn({ type: id, width: w, rank: Number(v), slot: 0, floor: 1 }).work.length;
      if (places < Math.min(w * crew, BAL.render.maxCitizensPerRoom)) short.push(`${is}: ${places} for ${w * crew}`);
    }
  }
  none(bad, `${ROOM_LIST.length} rooms at every width and rank, lit and dark: ${count} pictures`);
  none(short, 'and a place in each for everybody who works there');
  none(readdirSync(new URL('assets/rooms/', ROOT)).map((f) => f.replace('.pack', '')).concat(Object.keys(index.rooms)).filter((id) => !ROOM_LIST.some((r) => r.id === id)), 'and nothing to download for a room that is not in the game');
}

// ---- pictures and icons ----------------------------------------------------------
{
  const text = js.filter((f) => !f.endsWith('icons.js')).map(read).join('\n');
  const pics = new Set([...text.matchAll(/\bart\.pic\(\s*'([\w-]+)'/g)].map((m) => m[1]));
  for (const [k, p] of Object.entries(PLACES)) { pics.add(`battle_${p.pic || k}`); pics.add(`battle_front_${p.front}`); }
  BAL.silo.tiers.forEach((_, i) => pics.add(`rock${i}`));
  const there = new Set(readdirSync(new URL('assets/pics/', ROOT)).map((f) => f.replace('.webp', '')));
  none([...pics].filter((n) => !there.has(n) || !index.pics[n]), `${pics.size} other pictures, all there`);

  const icons = new Set([...text.matchAll(/(?<![.\w])(?:emblem|icon|drawIcon)\((?:ctx,\s*|g,\s*)?'(\w+)'/g)].map((m) => m[1]));
  for (const id of [...Object.values(PICS), ...CHOICES.map((id) => `room_${id}`), ...Object.values(RESEARCH).map((r) => r.icon), ...LESSONS.map((l) => PICS[l.watch])]) if (id) icons.add(id);
  none([...icons].filter((n) => !hasIcon(n) || !/<(path|circle|rect|ellipse|g|polygon|line)/.test(ICONS[n])), `${icons.size} icons, all drawn`);

  const mb = ['assets/rooms/', 'assets/pics/'].flatMap((d) => readdirSync(new URL(d, ROOT)).map((f) => statSync(new URL(d + f, ROOT)).size)).reduce((a, b) => a + b, 0) / 1e6;
  ok(mb < 8, 'and not too much to put on a phone', `${mb.toFixed(1)} MB`);
}

// ---- people, guns and enemies ------------------------------------------------------
{
  const worker = { age: 30, hurt: 0, room: 1, out: null };
  none(ROOM_LIST.filter((r) => r.crew && !OUTFITS[citizenRole(worker, r.id)]).map((r) => r.name), 'every job has clothes');
  ok(citizenRole(worker) === 'resident' && !OUTFITS.resident, 'and a uniform means somebody is at work');
  none(OUR_GUNS.filter((g) => !GUNS[g]), 'every gun is drawn in the hand');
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
