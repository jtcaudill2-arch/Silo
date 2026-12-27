/**
 * all.mjs — every suite, a few at a time, with a summary at the end.
 *
 *   node test/all.mjs                 everything
 *   node test/all.mjs --group=sim     the ones that need no browser
 *   node test/all.mjs --group=browser the ones that drive one
 *   node test/all.mjs flow city       just these
 *
 * Only the output of a suite that failed is printed.
 */
import { spawn } from 'node:child_process';
import { cpus } from 'node:os';
import { pathToFileURL } from 'node:url';

export const GROUPS = {
  // Longest first, so the slow ones are not left running alone at the end.
  sim: [
    'campaign', 'harness', 'pacing', 'obedient', 'unlocks', 'wiring', 'flow', 'rivals', 'incidents', 'callers', 'city', 'bugs',
    'battle', 'look', 'hands', 'levels', 'deep', 'expedition', 'conquest', 'world', 'order', 'atlas', 'reachability',
  ],
  browser: ['browser', 'mobile', 'goals', 'saves', 'update'],
};

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main();

async function main() {
  const args = process.argv.slice(2);
  const group = args.find((a) => a.startsWith('--group='))?.slice(8);
  const named = args.filter((a) => !a.startsWith('--'));
  const suites = named.length ? named : group ? GROUPS[group] : [...GROUPS.sim, ...GROUPS.browser];
  // Browser suites each want a machine to themselves.
  const lanes = group === 'browser' ? 1 : Math.max(1, Math.min(4, cpus().length - 1));

  const queue = suites.slice();
  const failed = [];
  const run = (name) => new Promise((done) => {
    const began = Date.now();
    let out = '';
    const child = spawn(process.execPath, [`test/${name}.mjs`], { stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('close', (code) => {
      const took = `${((Date.now() - began) / 1000).toFixed(0)}s`;
      console.log(`${code === 0 ? 'pass' : 'FAIL'}  ${name} (${took})`);
      if (code !== 0) failed.push({ name, out });
      done();
    });
  });
  await Promise.all(Array.from({ length: lanes }, async () => {
    while (queue.length) await run(queue.shift());
  }));
  for (const f of failed) console.log(`\n======== ${f.name} ========\n${f.out}`);
  console.log(failed.length ? `\n${failed.length} of ${suites.length} failed: ${failed.map((f) => f.name).join(', ')}` : `\nAll ${suites.length} suites pass.`);
  process.exit(failed.length ? 1 : 0);
}
