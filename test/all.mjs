/**
 * all.mjs: every suite, a few at a time. Only what a failing one said is printed.
 *
 *   node test/all.mjs                  everything
 *   node test/all.mjs --group=sim      the ones that need no browser
 *   node test/all.mjs --group=browser  the ones that open one
 *   node test/all.mjs rules saves      just these
 */
import { spawn } from 'node:child_process';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';

const GROUPS = {
  sim: ['rules', 'convert', 'lives', 'art'], // the longest first
  browser: ['browser', 'update', 'mobile', 'saves'],
};

const args = process.argv.slice(2), named = args.filter((a) => !a.startsWith('--'));
const group = args.find((a) => a.startsWith('--group='))?.slice(8);
if (group && !GROUPS[group]) { console.error(`There is no group called ${group}. There are: ${Object.keys(GROUPS).join(', ')}.`); process.exit(1); }
const suites = named.length ? named : group ? GROUPS[group] : Object.values(GROUPS).flat();
const queue = [...suites], failed = [];

const run = (name) => new Promise((done) => {
  const began = Date.now();
  let out = '';
  const child = spawn(process.execPath, [fileURLToPath(new URL(`${name}.mjs`, import.meta.url))], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: '' } });
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  child.on('close', (code) => {
    console.log(`${code === 0 ? 'pass' : 'FAIL'}  ${name} (${((Date.now() - began) / 1000).toFixed(0)}s)`);
    if (code !== 0) failed.push({ name, out });
    done();
  });
});

// The ones with a browser go by the clock, and are only fair on a machine that is not flat out.
const lanes = Math.max(1, Math.min(suites.some((x) => GROUPS.browser.includes(x)) ? 2 : 4, cpus().length - 1));
await Promise.all(Array.from({ length: lanes }, async () => { while (queue.length) await run(queue.shift()); }));
for (const f of failed) console.log(`\n======== ${f.name} ========\n${f.out}`);
console.log(failed.length ? `\n${failed.length} of ${suites.length} failed: ${failed.map((f) => f.name).join(', ')}` : `\nAll ${suites.length} pass.`);
process.exitCode = failed.length ? 1 : 0;
