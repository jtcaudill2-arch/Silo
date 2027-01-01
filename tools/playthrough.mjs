#!/usr/bin/env node
/**
 * playthrough.mjs: somebody plays the game (test/sensible.mjs), and this says
 * how it went. No browser.
 *
 *   node tools/playthrough.mjs                      one silo for 30 days, to be read like a book
 *   node tools/playthrough.mjs 60 --seed=7 --kind=plain
 *   node tools/playthrough.mjs 90 --table           everything there is to say about the numbers, in under a minute
 *   node tools/playthrough.mjs 60 --table --kind=sensible,none --silos=12
 *   node tools/playthrough.mjs 90 --table --kind=sensible,sensible.hard --set=raids.times=0.7,outside.haul=3
 *
 * --set tries other numbers of config/ without writing them down. A kind of
 * player may be followed by .calm or .hard. What moves what stands in
 * o/numbers27.md of the build notes, and beside each number in config/.
 */
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { BAL, TIME } from '../src/config/balance.js';
import { titleOf } from '../src/data/rooms.js';
import { TREASURES } from '../src/data/treasures.js';
import { reckon, emptyLevels } from '../src/sim/reckon.js';
import { needs, roomFor } from '../src/sim/needs.js';
import { moodOf, wants } from '../src/sim/comfort.js';
import { newSilo, play, measure, wasFor, KINDS } from '../test/sensible.mjs';

const args = isMainThread ? process.argv.slice(2) : workerData.args, flag = (name, or) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? or;
const DAYS = Number(args.find((a) => /^\d+$/.test(a)) || 30), P = TIME.cyclesPerDay, PARTS = ['morning  ', 'midday   ', 'evening  ', 'night    '];

/** --set=raids.times=0.7: the rules read BAL each time they are asked, so it counts from now on. (data/ has read its own already.) */
for (const x of (flag('set', '') || '').split(',').filter(Boolean)) {
  const [path, value] = x.split('='), keys = path.split('.'), last = keys.pop(), at = keys.reduce((o, k) => o?.[k], BAL);
  if (!at || !(last in at)) throw new Error(`There is no number called ${path}.`);
  at[last] = JSON.parse(value.replaceAll(';', ','));
}

// --------------------------------------------------------------- one silo ---

function book(seed, kind) {
  const game = newSilo({ seed, difficulty: flag('dial', 'standard') }), kinds = {};
  const head = (s) => {
    const r = reckon(s), m = moodOf(s);
    console.log(`\nDay ${s.clock.day}. ${r.people} people, room for ${roomFor(s).room}. ${m.word} (${m.value}: ${m.why.slice(0, 4).map((w) => `${w.n > 0 ? '+' : ''}${w.n} ${w.text}`).join(', ')}). ${Math.floor(s.stores.scrap)} scrap, ${Math.round(r.scrap)} a day. ${s.silo.floors.filter((f) => f.open).length} levels, ${emptyLevels(s).length} empty.`);
    console.log(`   ${needs(s).filter((n) => n.level !== 'good').map((n) => `${n.name} ${n.level}: ${n.line} ${n.more}`).join(' | ') || 'Nothing is short.'}${wants(s).length ? `  Wants: ${wants(s).slice(0, 2).map((w) => w.text).join(' ')}` : ''}`);
  };
  head(game.state);
  let did = 0;
  play(game, DAYS, kind, (s) => {
    const part = PARTS[(s.clock.cycle + P - 1) % P];
    const bought = game.did.slice(did).map((d) => `${d.what} ${d.cost}`); did = game.did.length;
    if (bought.length) console.log(`   ${part} BUYS ${bought.join(', ')}`);
    if (s.clock.shift) return;
    // The day as the player can read it: the page called Today.
    for (const n of s.diary.find((d) => d.day === s.clock.day - 1)?.news || []) { kinds[n.kind] = (kinds[n.kind] || 0) + 1; console.log(`   - ${n.text}`); }
    head(s);
  }, (text) => console.log(`   FIGHT ${text}`));
  const s = game.state;
  console.log(`\n${Object.values(s.silo.rooms).sort((a, b) => a.floor - b.floor).map((r) => `${r.floor} ${titleOf(r)}`).join(', ')}`);
  console.log(`\nLines of news a day, by kind: ${Object.entries(kinds).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${(n / DAYS).toFixed(1)}`).join(', ')}`);
}

// ------------------------------------------------------------- many of them ---

const [SHOW, MOST] = [[5, 10, 20, 30, 45, 60, 75, 90, 120], ['sensible', 'sensible.calm', 'sensible.hard', 'plain', 'best', 'nice', 'scrap', 'helped', 'daily', 'careless', 'inside', 'blind', 'pretty', 'none']];
const SEE = SHOW.filter((d) => d <= DAYS), WANTED = { 5: 38, 10: 57, 20: 110, 30: 180, 45: 300, 60: 465 };
const at = (list, q = 0.5) => { const l = [...list].sort((a, b) => a - b); return l[Math.min(l.length - 1, Math.floor(q * l.length))] ?? 0; };
const mean = (list) => list.reduce((a, b) => a + b, 0) / Math.max(1, list.length), sum = (list) => list.reduce((a, b) => a + b, 0);
const pad = (x, n = 5) => String(x).padStart(n), pc = (x) => Math.round(100 * x);

/** Everything the tables need of one silo, and nothing else: it goes from one thread to another. */
function one(name, seed) {
  const [kind, dial = 'standard'] = name.split('.'), m = measure(seed, kind, DAYS, null, { difficulty: dial }), s = m.state, goes = {};
  for (const x of m.did) { const k = wasFor(x.what); goes[k] = (goes[k] || 0) + x.cost; }
  const { state, did, seen, ...rest } = m;
  return { ...rest, name, goes, buys: did.map((d) => d.cycle), died: s.graves.length, over: s.meta.gameOver?.reason || '', levels: s.silo.floors.filter((f) => f.open).length, endings: s.meta.endings, families: s.stats.families, trips: m.trips, told: Object.values(s.met) };
}

/** The silos are played on all the cores there are. */
function many(names, silos) {
  const jobs = names.flatMap((name) => Array.from({ length: name === 'sensible' ? silos : Math.max(1, Math.ceil(silos / 4)) }, (_, i) => [name, 1 + i * 7])), out = [];
  return new Promise((done, fail) => {
    let left = 0;
    for (let i = 0; i < Math.min(jobs.length, availableParallelism()); i++) {
      const w = new Worker(new URL(import.meta.url), { workerData: { args } }), next = () => { const j = jobs.shift(); if (j) w.postMessage(j); else { w.terminate(); if (--left === 0) done(out); } };
      left++;
      w.on('message', (m) => { if (m !== 'ready') out.push(m); next(); });
      w.on('error', fail);
    }
  });
}

/** How much of the scrap from before a raid is made on the days after it: [{day after: share}], for raids that were lost and that were won. */
function sting(all, won) {
  const out = [];
  for (const m of all) for (const [i, r] of m.raids.entries()) {
    if (r.won !== won || r.day < 12 || r.day + 8 > DAYS || (m.raids[i + 1]?.day ?? Infinity) < r.day + 6) continue;
    const was = mean([r.day - 3, r.day - 2, r.day - 1].map((d) => m.scrap[d] || 0));
    if (was) out.push(Array.from({ length: 8 }, (_, d) => m.scrap[r.day + d] / was));
  }
  return out;
}

async function table(names, silos) {
  const began = Date.now(), all = await many(names, silos), of = (name) => all.filter((m) => m.name === name).sort((a, b) => a.seed - b.seed);
  console.log(`${DAYS} days, the middle one of ${silos} silos (of ${Math.max(1, Math.ceil(silos / 4))} for everybody but the sensible one). Wanted: ${Object.entries(WANTED).filter(([d]) => d <= DAYS).map(([d, n]) => `${n} people on day ${d}`).join(', ')}.\n`);
  console.log(`${''.padEnd(14)} people on day ${' '.repeat(Math.max(0, SEE.length * 5 - 15))}| scrap a day${' '.repeat(Math.max(0, SEE.length * 5 - 12))}| mood lowest | of 100 raids get in    | raids, died, families | trips, won | buys a day, longest wait`);
  console.log(`${''.padEnd(14)}${SEE.map((d) => pad(d)).join('')} |${SEE.map((d) => pad(d)).join('')} |             | all  -29 30-59  60-    |`);
  for (const name of names) {
    const l = of(name), f = (g) => mean(l.map(g)), risk = (a, b) => { const r = l.flatMap((m) => m.raids).filter((x) => x.day >= a && x.day < b); return r.length ? pc(mean(r.map((x) => x.risk))) : '-'; };
    const row = (q, title) => `${title.padEnd(14)}${SEE.map((d) => pad(at(l.map((m) => m.people[d] ?? 0), q))).join('')} |${SEE.map((d) => pad(Math.round(at(l.map((m) => m.scrap[d] ?? 0), q)))).join('')} |`;
    if (name === 'sensible' && l.length > 4) console.log(row(0.1, '  one in ten'));
    console.log(`${row(0.5, name)} ${pad(Math.round(f((m) => mean(Object.values(m.mood)))), 4)} ${pad(at(l.map((m) => m.low), 0), 6)} | ${pad(risk(0, 999), 3)} ${pad(risk(0, 30), 4)} ${pad(risk(30, 60), 5)} ${pad(risk(60, 999), 4)}    | ${pad(f((m) => m.raids.length).toFixed(1), 5)} ${pad(f((m) => m.died).toFixed(1), 5)} ${pad(Math.round(f((m) => m.families)), 6)}    | ${pad(f((m) => m.trips.length).toFixed(1), 5)} ${pad(f((m) => m.trips.filter((t) => t.won).length).toFixed(1), 5)} | ${[[0, 10], [10, 25], [25, 45], [45, 999]].filter(([a]) => a < DAYS).map(([a, b]) => f((m) => m.buys.filter((c) => c >= a * P && c < b * P).length / (Math.min(b, DAYS) - a)).toFixed(1)).join(' ')}, ${Math.max(...l.map((m) => m.gap)).toFixed(1)} days${l.some((m) => m.over) ? `  OVER: ${l.map((m) => m.over).filter(Boolean)}` : ''}`);
    if (name === 'sensible' && l.length > 4) console.log(row(0.9, '  one in ten'));
  }
  const s = of(names[0]), title = names[0];
  if (names.length > 1 || s.length > 1) console.log(`\nThe rest is about ${title}.`);
  const spent = sum(s.map((m) => sum(Object.values(m.goes))));
  console.log(`\nOf 100 scrap: ${['levels', 'better', 'places', 'Gate', 'mending', 'presents'].map((k) => `${k} ${pc(sum(s.map((m) => m.goes[k] || 0)) / spent)}`).join(', ')}. In bed, of 100 people: ${[[1, 10], [11, 20], [21, 30], [31, 45], [46, 60], [61, 90]].filter(([a]) => a < DAYS).map(([a, b]) => `day ${a} to ${Math.min(b, DAYS)} ${mean(s.flatMap((m) => Object.entries(m.bed).filter(([d]) => d >= a && d <= b).map(([, x]) => x * 100))).toFixed(1)}`).join(', ')}.`);
  for (const [won, words] of [[false, 'After a raid that was lost'], [true, 'and one that was held']]) { const l = sting(s, won); if (l.length) console.log(`${words} (${l.length}), scrap made on that day and the next seven, of 100 before: ${Array.from({ length: 8 }, (_, d) => pc(mean(l.map((x) => x[d])))).join(' ')}`); }
  const raids = Array.from({ length: Math.max(...s.map((m) => m.raids.length), 0) }, (_, i) => s.map((m) => m.raids[i]).filter(Boolean));
  console.log(`\nRaid by raid: ${raids.map((l, i) => `${i + 1}. day ${at(l.map((r) => r.day))}, ${pc(mean(l.map((r) => r.risk)))} in 100 lost, ${mean(l.map((r) => r.hurt)).toFixed(0)} of ${mean(l.map((r) => r.fought)).toFixed(0)} hurt`).join(' | ')}`);
  const when = (l) => { const n = l.filter(Boolean).length, d = at([...l.filter(Boolean), ...l.filter((x) => !x).map(() => 999)]); return `${d === 999 ? '-' : d}${n < l.length ? ` (${n} of ${l.length})` : ''}`; };
  console.log(`\nTreasures, the middle day: ${TREASURES.map((t) => [t.name, s.map((m) => m.won[t.id])]).filter(([, l]) => l.some(Boolean)).sort((a, b) => at(a[1].map((x) => x || 999)) - at(b[1].map((x) => x || 999))).map(([n, l]) => `${n} ${when(l)}`).join(', ')}`);
  const showing = names.filter((n) => ['sensible', 'plain', 'helped'].includes(n));
  if (showing.length) {
    const news = [...new Set(showing.flatMap((n) => of(n).flatMap((m) => Object.keys(m.first))))], mid = (n, x) => { const l = of(n).map((m) => m.first[x]); return l.filter(Boolean).length * 2 > l.length ? at(l.map((d) => d || 999)) : null; };
    console.log(`\nWhat shows for the first time, and on which day:\n${''.padEnd(26)}${showing.map((n) => n.padStart(10)).join('')}`);
    for (const x of news.sort((a, b) => (mid(showing[0], a) ?? 999) - (mid(showing[0], b) ?? 999))) console.log(`${x.padEnd(26)}${showing.map((n) => pad(mid(n, x) ?? '-', 10)).join('')}`);
    for (const n of showing) {
      const l = of(n), twice = l.flatMap((m) => Object.entries(Object.groupBy(Object.entries(m.first), ([, d]) => d)).filter(([d, x]) => d > 3 && x.length > 1).map(([, x]) => x.map(([k]) => k).sort().join(' + ')));
      const waits = l.flatMap((m) => { const days = [...new Set([...Object.values(m.first), ...Object.values(m.won), ...m.told])].filter((d) => d <= DAYS).sort((a, b) => a - b); return [...days, DAYS].slice(1).map((d, i) => [days[i], d]).filter(([a, b]) => b - a > 6 && a < 70); });
      const often = Object.entries(Object.groupBy(twice, (x) => x)).map(([k, x]) => [k, x.length]).filter(([, k]) => k > 1 || l.length < 3).sort((a, b) => b[1] - a[1]).slice(0, 8);
      console.log(`${n}: ${(twice.length / l.length).toFixed(1)} mornings with two new things${often.length ? `, most often ${often.map(([k, c]) => `${k} (${c} of ${l.length})`).join('; ')}` : ''}. More than six days with nothing new: ${waits.length ? waits.map(([a, b]) => `${a} to ${b}`).join(', ') : 'never'}.`);
    }
  }
  const { user, system } = process.cpuUsage(); // of all the threads together
  console.log(`\n${((Date.now() - began) / 1000).toFixed(0)} seconds; ${((user + system) / 1e6 / availableParallelism()).toFixed(0)} if nobody else is using the machine.`);
}

const kind = flag('kind', null);
if (!isMainThread) {
  parentPort.on('message', ([name, seed]) => parentPort.postMessage(one(name, seed)));
  parentPort.postMessage('ready');
} else if (args.includes('--table')) await table(kind ? kind.split(',') : MOST, Number(flag('silos', 12)));
else book(Number(flag('seed', 3)), kind || 'sensible');
