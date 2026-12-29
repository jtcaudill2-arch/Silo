#!/usr/bin/env node
/**
 * playthrough.mjs: somebody plays the game (test/sensible.mjs), and this says
 * how it went. No browser.
 *
 *   node tools/playthrough.mjs                      one silo for 30 days, to be read like a book
 *   node tools/playthrough.mjs 60 --seed=7 --kind=plain
 *   node tools/playthrough.mjs 60 --table           how fast silos grow, for every kind of player
 *   node tools/playthrough.mjs 60 --table --kind=sensible,none --silos=12
 */
import { TIME } from '../src/config/balance.js';
import { titleOf } from '../src/data/rooms.js';
import { reckon, emptyLevels } from '../src/sim/reckon.js';
import { needs } from '../src/sim/needs.js';
import { moodOf, wants } from '../src/sim/comfort.js';
import { newSilo, play, measure, KINDS } from '../test/sensible.mjs';

const args = process.argv.slice(2), flag = (name, or) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? or;
const DAYS = Number(args.find((a) => /^\d+$/.test(a)) || 30), P = TIME.cyclesPerDay, PARTS = ['morning  ', 'midday   ', 'evening  ', 'night    '];

// --------------------------------------------------------------- one silo ---

function book(seed, kind) {
  const game = newSilo({ seed }), kinds = {};
  const head = (s) => {
    const r = reckon(s), m = moodOf(s);
    console.log(`\nDay ${s.clock.day}. ${r.people} people, room for ${r.room}. ${m.word} (${m.value}: ${m.why.slice(0, 4).map((w) => `${w.n > 0 ? '+' : ''}${w.n} ${w.text}`).join(', ')}). ${Math.floor(s.stores.scrap)} scrap, ${Math.round(r.scrap)} a day. ${s.silo.floors.filter((f) => f.open).length} levels, ${emptyLevels(s).length} empty.`);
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

const SEE = [3, 5, 10, 15, 22, 30, 45, 60, 90, 120].filter((d) => d <= DAYS);
const at = (list, q) => { const l = [...list].sort((a, b) => a - b); return l[Math.min(l.length - 1, Math.floor(q * l.length))] ?? 0; };
const mean = (list) => list.reduce((a, b) => a + b, 0) / Math.max(1, list.length);

function table(kinds, silos) {
  console.log(`${silos} silos of each kind, ${DAYS} days. People on day ...`);
  console.log(`${''.padEnd(10)}${SEE.map((d) => String(d).padStart(5)).join('')} | mood ${SEE.map((d) => String(d).padStart(3)).join('')} low | buys a day, longest wait | raids     | left  died born | levels, scrap in days`);
  for (const kind of kinds) {
    const began = Date.now(), all = Array.from({ length: silos }, (_, i) => measure(1 + i * 7, kind, DAYS)), f = (g) => mean(all.map(g));
    const row = (q, name) => console.log(`${name.padEnd(10)}${SEE.map((d) => String(at(all.map((x) => x.people[d] ?? 0), q)).padStart(5)).join('')} |      ${SEE.map((d) => String(at(all.map((x) => x.mood[d] ?? 0), q)).padStart(3)).join('')} ${String(at(all.map((x) => x.low), q)).padStart(3)}${q === 0.5 ? ` | ${[[0, 10], [10, 25], [25, 45], [45, 999]].filter(([a]) => a < DAYS).map(([a, b]) => (f((x) => x.did.filter((d) => d.cycle >= a * P && d.cycle < b * P).length) / (Math.min(b, DAYS) - a)).toFixed(1)).join(' ')}, ${f((x) => x.gap).toFixed(1)} days | ${f((x) => x.state.raids.won).toFixed(1)} of ${f((x) => x.state.raids.count).toFixed(1)} | ${f((x) => x.state.stats.left).toFixed(0).padStart(4)} ${f((x) => x.state.stats.deaths).toFixed(1)} ${f((x) => x.state.stats.families).toFixed(0)} | ${f((x) => x.state.silo.floors.filter((y) => y.open).length).toFixed(0)}, ${f((x) => at(x.heap, 0.5)).toFixed(1)} | ${((Date.now() - began) / 1000).toFixed(0)}s` : ''}`);
    if (silos > 3) row(0.1, '');
    row(0.5, kind);
    if (silos > 3) row(0.9, '');
  }
}

const kind = flag('kind', null);
if (args.includes('--table')) table(kind ? kind.split(',') : Object.keys(KINDS), Number(flag('silos', 6)));
else book(Number(flag('seed', 3)), kind || 'sensible');
