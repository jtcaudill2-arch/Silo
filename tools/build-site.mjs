#!/usr/bin/env node
/**
 * build-site.mjs: put the files that ship into dist/. Nothing is bundled or
 * changed: tools/, test/ and the pictures' sources are left behind, that is all.
 *
 * Then it checks what would only show on a player's phone: a file in the
 * offline list that is not there stops the game from installing or updating.
 *
 * Usage: node tools/build-site.mjs [--out dist]
 */

import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir, rm, readdir, stat, cp } from 'node:fs/promises';
import { join, relative, sep, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');

const arg = (name, fallback) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  if (hit) return hit.slice(name.length + 3);
  const idx = process.argv.indexOf(`--${name}`);
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback;
};

const OUT = join(ROOT, arg('out', 'dist'));

/* What ships. Directories are copied whole; anything not listed stays home. */
const DIRS = ['src', 'assets'];
const FILES = ['index.html', 'manifest.webmanifest', 'sw.js'];

async function walk(dir, out = []) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    if (e.name.startsWith('.')) continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) await walk(full, out);
    else out.push(full);
  }
  return out;
}

/* ---------------------------------------------------------------- assemble */

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

let copied = 0;
let bytes = 0;

for (const d of DIRS) {
  const src = join(ROOT, d);
  for (const full of await walk(src)) {
    const rel = relative(ROOT, full);
    const dest = join(OUT, rel);
    await mkdir(dirname(dest), { recursive: true });
    await cp(full, dest);
    copied += 1;
    bytes += (await stat(full)).size;
  }
}

for (const f of FILES) {
  const src = join(ROOT, f);
  const info = await stat(src).catch(() => null);
  if (!info) {
    console.error(`build-site: missing required file ${f}`);
    process.exit(1);
  }
  await cp(src, join(OUT, f));
  copied += 1;
  bytes += info.size;
}

/* Without this, Pages leaves out any file whose name starts with an underscore. */
await writeFile(join(OUT, '.nojekyll'), '', 'utf8');

/* ------------------------------------------------------------------ verify */

const sw = await readFile(join(ROOT, 'sw.js'), 'utf8');
try { new Script(sw); } catch (err) {
  console.error(`build-site: sw.js is no script: ${err.message}. No phone would keep the game, or be told of a new one.`);
  process.exit(1);
}
const block = sw.match(/PRECACHE:BEGIN[\s\S]*?PRECACHE:END/);
if (!block) {
  console.error('build-site: no PRECACHE block in sw.js — run `npm run precache`');
  process.exit(1);
}
const precache = [...block[0].matchAll(/'(\.\/[^']*)'/g)].map((m) => m[1]);

const missing = [];
for (const entry of precache) {
  // './' is the directory index — served as index.html.
  const rel = entry === './' ? 'index.html' : entry.replace(/^\.\//, '');
  const info = await stat(join(OUT, rel.split('/').join(sep))).catch(() => null);
  if (!info || !info.isFile()) missing.push(entry);
}
if (missing.length) {
  console.error('build-site: precached paths absent from the shipped tree:');
  for (const m of missing) console.error(`  ${m}`);
  console.error('Run `npm run precache` after adding or removing assets.');
  process.exit(1);
}

/* And the other way: a file that ships but is not listed is not there with no signal. */
const shipped = (await walk(OUT))
  .map((f) => './' + relative(OUT, f).split(sep).join('/'))
  .filter((f) => !/\/\.nojekyll$|\.txt$/.test(f))
  .filter((f) => f !== './sw.js'); // the worker is fetched by the browser, never by itself

const unlisted = shipped.filter((f) => !precache.includes(f));
if (unlisted.length) {
  console.error('build-site: shipped files missing from PRECACHE (offline would 503):');
  for (const m of unlisted) console.error(`  ${m}`);
  console.error('Run `npm run precache`.');
  process.exit(1);
}

/* And the version has to be of these very files, or no phone that has the game
   is told of the new one. Worked out as gen-precache.mjs does. */
const swVersion = sw.match(/const VERSION = '([^']*)';/)?.[1];
const digest = createHash('sha1');
for (const entry of precache.filter((f) => f !== './')) {
  digest.update(entry);
  digest.update(await readFile(join(ROOT, entry.slice(2))));
}
const want = 'deepwater-' + digest.digest('hex').slice(0, 12);
if (swVersion !== want) {
  console.error(`build-site: sw.js is versioned ${swVersion} and its contents hash to ${want}.`);
  console.error('Anybody who has the game already would keep the old one. Run `npm run precache`.');
  process.exit(1);
}

/* The game is served from a folder, where a path from the root is not found. */
const absolute = [];
for (const f of ['index.html', 'manifest.webmanifest', 'sw.js']) {
  const text = await readFile(join(OUT, f), 'utf8');
  for (const m of text.matchAll(/(?:src|href|start_url|scope)\s*[=:]\s*["'](\/[^/"'][^"']*)["']/g)) {
    absolute.push(`${f}: ${m[1]}`);
  }
}
if (absolute.length) {
  console.error('build-site: root-absolute paths would 404 under a subpath deploy:');
  for (const a of absolute) console.error(`  ${a}`);
  process.exit(1);
}

const kb = (bytes / 1024).toFixed(1);
console.log(`build-site: ${copied} files, ${kb} KB → ${relative(ROOT, OUT)}/`);
console.log(`build-site: ${precache.length} precache entries verified present`);
