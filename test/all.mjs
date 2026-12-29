/**
 * all.mjs: every suite, up to three at a time. Only what a failing one said is printed.
 *
 *   node test/all.mjs                  everything
 *   node test/all.mjs --group=sim      the ones that need no browser
 *   node test/all.mjs --group=browser  the ones that open one
 *   node test/all.mjs rules saves      just these
 *
 * A suite is a file here that ends with `finish()` or an exit code of its own,
 * and one that uses page.mjs or chromium opens a browser. So a new one is run
 * from the day it is written.
 */
import { spawn } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';

const HERE = new URL('.', import.meta.url), FIRST = ['growth', 'rules', 'lives']; // the longest first, so that nothing long is left for the end
const GROUPS = { sim: [], browser: [] };
for (const f of readdirSync(HERE).filter((x) => x.endsWith('.mjs') && x !== 'all.mjs' && x !== 'harness.mjs')) {
  const text = readFileSync(new URL(f, HERE), 'utf8');
  if (/^\s*(finish\(\)|process\.exit\()/m.test(text)) GROUPS[/from '[^']*(page|chromium|playwright)[^']*'/.test(text) ? 'browser' : 'sim'].push(f.slice(0, -4));
}
const place = (name) => (FIRST.includes(name) ? FIRST.indexOf(name) : FIRST.length);
for (const list of Object.values(GROUPS)) list.sort((a, b) => place(a) - place(b) || a.localeCompare(b));

const args = process.argv.slice(2), named = args.filter((a) => !a.startsWith('--')), known = Object.values(GROUPS).flat();
const group = args.find((a) => a.startsWith('--group='))?.slice(8), unknown = named.filter((n) => !known.includes(n));
if (group && !GROUPS[group]) { console.error(`There is no group called ${group}. There are: ${Object.keys(GROUPS).join(', ')}.`); process.exit(1); }
if (unknown.length) { console.error(`There is no suite called ${unknown.join(' or ')}. There are: ${known.join(', ')}.`); process.exit(1); }
const suites = named.length ? named : group ? GROUPS[group] : known;
const queue = [...suites], failed = [];

const run = (name) => new Promise((done) => {
  const began = Date.now();
  let out = '';
  const child = spawn(process.execPath, [fileURLToPath(new URL(`${name}.mjs`, HERE))], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: '' } });
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  child.on('close', (code) => {
    console.log(`${code === 0 ? 'pass' : 'FAIL'}  ${name} (${((Date.now() - began) / 1000).toFixed(0)}s)`);
    if (code !== 0) failed.push({ name, out });
    done();
  });
});

const lanes = Math.max(1, Math.min(3, cpus().length - 1));
await Promise.all(Array.from({ length: lanes }, async () => { while (queue.length) await run(queue.shift()); }));
for (const f of failed) console.log(`\n======== ${f.name} ========\n${f.out}`);
console.log(failed.length ? `\n${failed.length} of ${suites.length} failed: ${failed.map((f) => f.name).join(', ')}` : `\nAll ${suites.length} pass.`);
process.exitCode = failed.length ? 1 : 0;
