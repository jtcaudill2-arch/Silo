#!/usr/bin/env node
/**
 * gen-precache.mjs: write the list in sw.js of what is kept on the phone, from
 * the files themselves. Run it after any change to the game, or the change does
 * not reach anybody who has it already:  npm run precache
 */

import { readdir, readFile, writeFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');

const INCLUDE_DIRS = ['src', 'assets'];
const ROOT_FILES = ['index.html', 'manifest.webmanifest'];
const EXT = new Set(['.js', '.css', '.png', '.webp', '.pack', '.svg', '.woff2', '.json', '.ogg', '.mp3', '.wav']);
const SKIP = new Set(['node_modules', '.git', 'tools', 'test', 'dist']);

async function walk(dir, out) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    if (SKIP.has(e.name) || e.name.startsWith('.')) continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) await walk(full, out);
    else {
      const dot = e.name.lastIndexOf('.');
      const ext = dot >= 0 ? e.name.slice(dot) : '';
      if (EXT.has(ext)) out.push('./' + relative(ROOT, full).split(sep).join('/'));
    }
  }
  return out;
}

const files = [];
for (const d of INCLUDE_DIRS) await walk(join(ROOT, d), files);
for (const f of ROOT_FILES) {
  try {
    await stat(join(ROOT, f));
    files.push('./' + f);
  } catch {}
}
files.sort();

/**
 * A version that changes when the game does: a hash of everything in the list.
 * Any byte of any file moves it, which moves sw.js, which is how a phone that
 * already has the game finds out there is a new one. Of what is in the files
 * and not when they were written, so running this twice changes nothing.
 */
const digest = createHash('sha1');
const hashes = {};
for (const f of files) {
  const bytes = await readFile(join(ROOT, f.slice(2)));
  digest.update(f);
  digest.update(bytes);
  hashes[f] = 'sha256-' + createHash('sha256').update(bytes).digest('base64');
}
const version = 'deepwater-' + digest.digest('hex').slice(0, 12);

/** Each file with its hash, which the worker checks as it installs. './' is index.html. */
const list = [['./', hashes['./index.html']], ...Object.entries(hashes)];
const block =
  '/* ---- PRECACHE:BEGIN (generated — do not edit by hand) ---- */\n' +
  'const PRECACHE = {\n' +
  list.map(([f, hash]) => `  '${f}': '${hash}',`).join('\n') +
  '\n};\n' +
  '/* ---- PRECACHE:END ---- */';

const swPath = join(ROOT, 'sw.js');
const sw = await readFile(swPath, 'utf8');
// Joining two branches leaves its marks outside the list, where nothing here writes over them, and a worker with those in it never starts.
if (/^(<<<<<<<|=======|>>>>>>>)/m.test(sw)) {
  console.error('gen-precache: sw.js still has the marks of a join in it. Take one side whole, and run this again.');
  process.exit(1);
}
const re = /\/\* ---- PRECACHE:BEGIN[\s\S]*?\/\* ---- PRECACHE:END ---- \*\//;
if (!re.test(sw)) {
  console.error('gen-precache: markers not found in sw.js');
  process.exit(1);
}
const vre = /const VERSION = '[^']*';/;
if (!vre.test(sw)) {
  console.error('gen-precache: no VERSION line in sw.js');
  process.exit(1);
}
const worker = sw.replace(re, block).replace(vre, `const VERSION = '${version}';`);
// The rest of it is written by hand, or put together from branches. One that does not even parse is thrown away by every phone without a word, and nothing works offline.
try { new Script(worker); } catch (err) {
  console.error(`gen-precache: sw.js is no script any more: ${err.message}. Was it joined from two branches?`);
  process.exit(1);
}
await writeFile(swPath, worker, 'utf8');
console.log(`gen-precache: ${list.length} entries written to sw.js (${version})`);

export { version };
