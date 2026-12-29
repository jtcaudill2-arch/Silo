/**
 * growth.mjs: how silos grow, whoever is playing. Whether there is always
 * something to buy and something to want, whether every way of playing works and
 * none is far better, whether a silo can ever be stuck, and whether a part of
 * the day is quick with 500 people in it.
 *
 *   node test/growth.mjs            everything
 *   node test/growth.mjs --report   and the numbers
 *
 * For a table of more silos: node tools/playthrough.mjs --table
 */
import { BAL, TIME } from '../src/config/balance.js';
import { getRoom, CHOICES } from '../src/data/rooms.js';
import { LEGENDS } from '../src/data/legends.js';
import { apply, addRoom } from '../src/core/reducers.js';
import { reckon, emptyLevels } from '../src/sim/reckon.js';
import { needs } from '../src/sim/needs.js';
import { wants } from '../src/sim/comfort.js';
import { everybody } from '../src/sim/people.js';
import * as build from '../src/sim/build.js';
import { newSilo, begin, again, play, fight, measure } from './sensible.mjs';
import { touch } from './rules.mjs';
import { ok, none, finish, isMain } from './harness.mjs';

const DAY = TIME.cyclesPerDay, AIM = { 3: 30, 10: 60, 22: 120, 45: 270, 60: 480 };
const mid = (list) => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) / 2)];

/** Different things worth having that two days of scrap would pay for. */
function worthHaving(s) {
  const r = reckon(s), reach = s.stores.scrap + r.scrap * 2, out = new Set();
  for (const n of needs(s)) if (n.level !== 'good' && n.build[0] && build.priceOf(s, n.build[0]) <= reach) out.add(n.build[0]);
  for (const w of wants(s)) if (w.kind === 'near' && w.n >= r.people * 0.1 && build.priceOf(s, w.type) <= reach) out.add(w.type);
  for (const t of CHOICES) if (build.isOpenTo(s, t) && !Object.values(s.silo.rooms).some((x) => x.type === t) && build.priceOf(s, t) <= reach) out.add(t);
  if (Object.values(s.silo.rooms).some((x) => { const a = build.raise(s, x.floor); return (a.ok || a.short) && a.cost <= reach; })) out.add('better');
  if (build.nextLevel(s) && build.levelCost(build.nextLevel(s), s) <= reach) out.add('levels');
  if (r.openJobs < 4) out.add('recycling');
  return out.size;
}

const SEEDS = { sensible: [21, 22, 23, 24], careless: [21, 22, 23, 24], none: [21, 22, 23], joyless: [21, 22], helped: [21, 22], plain: [21, 23], best: [21, 23], nice: [22], scrap: [22] };

function kinds(report) {
  const all = {};
  for (const [kind, seeds] of Object.entries(SEEDS)) all[kind] = seeds.map((seed) => measure(seed, kind, 60, kind === 'sensible' ? worthHaving : null));
  const at = (kind, d) => mid(all[kind].map((m) => m.people[d])), { sensible, careless } = all;
  const days = [3, 5, 10, 15, 22, 30, 37, 45, 52, 60];
  if (report) for (const kind of Object.keys(all)) console.log(`${kind.padEnd(9)} ${days.map((d) => String(at(kind, d)).padStart(4)).join(' ')}   mood low ${Math.min(...all[kind].map((m) => m.low))}, longest wait ${Math.max(...all[kind].map((m) => m.gap)).toFixed(1)} days, raids ${all[kind].map((m) => `${m.state.raids.won}/${m.state.raids.count}`).join(' ')}, ${all[kind].map((m) => m.state.graves.length).join(' ')} died`);

  none(Object.entries(AIM).filter(([d, n]) => Math.abs(at('sensible', d) / n - 1) > 0.25).map(([d, n]) => `day ${d}: ${at('sensible', d)}, and it should be about ${n}`), 'a sensible silo grows from 20 people to about 30, 60, 120, 270 and 480 on days 3, 10, 22, 45 and 60');
  ok(at('careless', 60) > at('sensible', 60) * 0.22 && at('careless', 60) < at('sensible', 60) * 0.55, 'a careless player has about a third of that', `${at('careless', 60)} of ${at('sensible', 60)}`);
  none(all.none.filter((m) => m.state.meta.gameOver || m.people[60] < 20 || m.state.graves.length).map((m) => `seed ${m.seed}: ${m.people[60]} people, ${m.state.graves.length} graves`), 'and somebody who does nothing after the first minute still has everybody they began with');

  // Every way of playing works, and none is far better.
  const ways = ['sensible', 'plain', 'best', 'nice', 'scrap'], score = (k) => all[k].reduce((n, m) => n + m.people[30] / AIM[22] + m.people[45] / AIM[45] + m.people[60] / AIM[60], 0) / all[k].length, most = Math.max(...ways.map(score));
  none(ways.filter((k) => score(k) < most * 0.65).map((k) => `${k} is ${Math.round((score(k) / most) * 100)}% of the best`), 'many plain levels, a few good ones, nice places first or scrap first: all of them work, and none is far better');
  ok(at('joyless', 45) < at('sensible', 45) * 0.8 && at('joyless', 60) > at('joyless', 30) * 1.4, 'with nowhere nice to go a silo is clearly behind, but not stuck', `${days.map((d) => at('joyless', d))}`);
  ok(at('helped', 60) > at('careless', 60) && all.helped.every((m) => m.state.graves.every((g) => !/thirst|Starved/.test(g.cause))), 'doing just what the help button says is better than being careless, and nobody goes hungry', `${at('helped', 60)} people`);

  // Something to buy, and to look forward to.
  none(sensible.filter((m) => m.gap > 3).map((m) => `seed ${m.seed}: ${m.gap.toFixed(1)} days`), 'never more than three days without buying something');
  none(sensible.flatMap((m) => m.seen.map((n, i) => [m.seed, i, n]).filter(([, i, n]) => i >= 2 * DAY && n < 2).map(([seed, i, n]) => `seed ${seed} day ${Math.floor(i / DAY) + 1}: ${n} thing${n === 1 ? '' : 's'} worth having`)), 'and always more than one thing worth having within reach');
  none(sensible.filter((m) => mid(m.heap) > 2 || Math.max(...m.heap.slice(3)) > 8).map((m) => `seed ${m.seed}: ${mid(m.heap).toFixed(1)} days of it lying about, and once ${Math.max(...m.heap.slice(3)).toFixed(1)}`), 'and no heap of scrap that nobody needs');
  const early = sensible.map((m) => m.did.filter((d) => d.cycle < 4 * DAY).length);
  ok(mid(early) >= 6, 'and plenty to do in the first quarter of an hour', early.join());

  // People are as happy as the silo is good, and nobody sensible lets them starve.
  none(sensible.filter((m) => m.low < 50).map((m) => `seed ${m.seed}: ${m.low}`), 'in a sensible silo the mood never falls through the floor');
  const happy = (m) => { const l = Object.entries(m.happy).filter(([d]) => d >= 25).map(([, x]) => x); return Math.round((100 * l.reduce((a, b) => a + b, 0)) / l.length); };
  none([['sensible', 60], ['helped', 50]].flatMap(([k, least]) => all[k].map(happy).filter((x) => x < least).map((x) => `${k}: ${x} in 100`)), 'from day 25 on most people in a sensible silo are happy, and more than half where only the help is followed, though a big silo wants more');
  none(sensible.filter((m) => m.state.graves.some((g) => /thirst|Starved/.test(g.cause))).map((m) => `seed ${m.seed}`), 'and nobody in one dies of hunger or thirst');
  const won = (list) => { const [w, n] = list.reduce(([a, b], m) => [a + m.state.raids.won, b + m.state.raids.count], [0, 0]); return [w / n, n]; }, [a, n] = won(sensible), [b] = won(careless), others = won(ways.flatMap((k) => all[k]))[0]; // the first raid is an easy one, so only all of them together tell the two apart
  ok(a > 0.75 && b < others && others < 1 && n >= 28, 'somebody careful wins most raids, and nobody wins them all', `${Math.round(a * 100)}% of ${n}, all the careful ones ${Math.round(others * 100)}%, and the careless ones ${Math.round(b * 100)}%`);
  return sensible;
}

/** A silo is never stuck for good, whatever has been done to it. */
function stuck() {
  const gone = (s, x) => { for (const p of everybody(s)) for (const k of ['room', 'home', 'last']) if (p[k] === x.id) p[k] = null; delete s.silo.rooms[x.id]; };
  const without = (type) => (s) => { for (const x of Object.values(s.silo.rooms)) if (x.type === type) gone(s, x); };
  const only = (type, full) => (s) => { for (const f of s.silo.floors) if (f.open && f.n > 1) { const x = s.silo.rooms[f.n]; if (x) gone(s, x); if (x || full) addRoom(s, f.n, type); } };
  const setups = {
    'no Scrapyard': without('recycling'), 'no Generator': without('generator_hall'), 'nothing but Homes': only('residences', true), 'nothing but Generators': only('generator_hall', true),
    'nothing but Parks': only('park', true), 'every level full, and no Farm': (s) => { for (const n of [4, 5, 6]) addRoom(s, n, 'park'); },
  };
  const bad = [];
  for (const kind of ['sensible', 'helped']) for (const [name, make] of Object.entries(setups)) {
    const g = newSilo({ seed: 51 }), s = g.state;
    make(s); s.stores.scrap = 0; s.wait = null; s.guide.done = true; touch(s); g.holdIfWaiting();
    play(g, 34, kind);
    if (s.meta.gameOver || Object.keys(s.people).length < 40) bad.push(`${name}, ${kind}: ${Object.keys(s.people).length} people on day 35, and ${Math.floor(s.stores.scrap)} scrap`);
  }
  // And after the worst that can happen: raiders have wrecked whatever they can, half the people have gone, and there is no scrap.
  const g = newSilo({ seed: 52 }); play(g, 30); const s = g.state;
  for (const x of Object.values(s.silo.rooms)) if (!['airlock', 'residences'].includes(x.type) && x.floor % 2) apply(s, [{ type: 'ROOM', id: x.id, patch: { wrecked: true } }]);
  for (const p of everybody(s).filter((q, i) => i % 2 && !q.legend && !q.out)) apply(s, [{ type: 'LEAVE', who: p.id }]);
  s.stores.scrap = 0; touch(s); const left = Object.keys(s.people).length; play(g, 30);
  if (Object.keys(s.people).length < left * 1.5) bad.push(`after a disaster: ${left} people, and 30 days later ${Object.keys(s.people).length}`);
  none(bad, `a silo is never stuck, tried from ${Object.keys(setups).length} bad beginnings and a disaster, with no scrap`);
}

/** The long run: 500 people, the twelve, an ending, and a part of a day that nobody notices. */
function long(from) {
  const g = again(from.state), s = g.state;
  play(g, 25);
  ok(Object.keys(s.people).length > 470, 'a silo that is full stays full', Object.keys(s.people).length);
  const here = LEGENDS.filter((l) => s.flags[`legend_${l.id}`]);
  ok(here.length >= 9, 'most of the twelve have come by day 85', `${here.length}: not ${LEGENDS.filter((l) => !here.includes(l)).map((l) => l.name)}`);
  ok(s.meta.endings.length > 0, 'and the story can have ended', s.meta.endings.join());
  const parts = 40, t = process.cpuUsage();
  for (let i = 0; i < parts; i++) { g.runParts(1); fight(g); }
  const { user, system } = process.cpuUsage(t), ms = (user + system) / 1000 / parts;
  ok(ms < 10, 'and a part of a day with 500 people takes less than 10 ms', `${ms.toFixed(1)} ms`);
}

if (isMain(import.meta.url)) {
  const report = process.argv.includes('--report'), sensible = kinds(report);
  stuck();
  long(sensible[0]);
  finish();
}
