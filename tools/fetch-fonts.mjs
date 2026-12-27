#!/usr/bin/env node
/**
 * fetch-fonts.mjs - vendor the two typefaces the game is set in.
 *
 * The game must run with the network off, so it cannot link a font CDN. This
 * fetches the latin woff2 files once from the Fontsource packages on npm and
 * writes them, with their licences, to assets/fonts, where the service worker
 * precaches them like any other asset.
 *
 *   Concert One        headings, buttons and numbers: round, and as chunky as
 *                      the lettering on an enamel sign
 *   Nunito 600, 800    everything that is read as a sentence
 *
 * Run:  node tools/fetch-fonts.mjs
 * Safe to skip: styles.css falls back to system fonts if the files are absent.
 */

import { execFile } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const OUT = join(fileURLToPath(new URL('.', import.meta.url)), '../assets/fonts');

const WANTED = [
  { pkg: '@fontsource/concert-one@6.0.0', name: 'Concert One', files: { 'concert-one-latin-400-normal': 'ConcertOne-Regular' } },
  { pkg: '@fontsource/nunito@6.0.1', name: 'Nunito', files: { 'nunito-latin-600-normal': 'Nunito-SemiBold', 'nunito-latin-800-normal': 'Nunito-ExtraBold' } },
];

await mkdir(OUT, { recursive: true });
const licences = [];
for (const { pkg, name, files } of WANTED) {
  const dir = await mkdtemp(join(tmpdir(), 'fonts-'));
  try {
    const { stdout } = await run('npm', ['pack', pkg, '--silent', '--pack-destination', dir]);
    await run('tar', ['xzf', join(dir, stdout.trim().split('\n').pop()), '-C', dir]);
    for (const [from, to] of Object.entries(files)) {
      const at = join(OUT, `${to}.woff2`);
      await copyFile(join(dir, 'package/files', `${from}.woff2`), at);
      console.log(`fetch-fonts: ${to}.woff2 (${((await stat(at)).size / 1024).toFixed(1)} KB)`);
    }
    licences.push(`${name}\n${'='.repeat(name.length)}\n\n${(await readFile(join(dir, 'package/LICENSE'), 'utf8')).trim()}\n`);
  } catch (err) {
    console.warn(`fetch-fonts: skipped ${name}: ${err.message}`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

if (licences.length === WANTED.length) {
  await writeFile(join(OUT, 'LICENCE.txt'),
    `Fonts bundled with Deepwater\n\nRedistributed unmodified, so the game can run with no network.\n\n\n${licences.join('\n\n')}`);
}
