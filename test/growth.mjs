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
 *
 * How many people there should be, and how many with only every second group, is
 * the table of the design: nothing grows that the player has not said yes to.
 */
import { BAL, TIME } from '../src/config/balance.js';
import { getRoom, CHOICES } from '../src/data/rooms.js';
import { LEGENDS } from '../src/data/legends.js';
import { apply, addRoom } from '../src/core/reducers.js';
import { reckon } from '../src/sim/reckon.js';
import { needs } from '../src/sim/needs.js';
import { wants } from '../src/sim/comfort.js';
import { everybody } from '../src/sim/people.js';
import * as build from '../src/sim/build.js';
import * as gate from '../src/sim/gate.js';
import { newSilo, begin, again, play, fight, measure } from './sensible.mjs';
import { touch } from './rules.mjs';
import { ok, none, finish, isMain } from './harness.mjs';

const DAY = TIME.cyclesPerDay, LONG = 90;
/** How many people, for whoever opens the doors whenever there is room, for every second group, and when they are shut from 150 on. */
const AIM = { sensible: { 5: 31, 15: 48, 30: 80, 60: 160, 90: 320 }, half: { 5: 25, 15: 37, 30: 50, 60: 100, 90: 147 }, shut: { 60: 158, 90: 181 } };
const mid = (list) => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) / 2)];

/** Different things worth having that two days of scrap would pay for. */
function worthHaving(s) {
  const r = reckon(s), reach = s.stores.scrap + r.scrap * 2, out = new Set();
  for (const n of needs(s)) if (n.level !== 'good' && n.build[0] && build.priceOf(s, n.build[0]) <= reach) out.add(n.build[0]);
  for (const w of wants(s)) if (w.kind === 'near' && w.n >= r.people * 0.1 && build.priceOf(s, w.type) <= reach) out.add(w.type);
  for (const t of CHOICES) if (build.isOpenTo(s, t) && !Object.values(s.silo.rooms).some((x) => x.type === t) && build.priceOf(s, t) <= reach) out.add(t);
  if (Object.values(s.silo.rooms).some((x) => { const a = build.raise(s, x.floor); return (a.ok || a.short) && a.cost <= reach && a.coils <= s.stores.coils + 2; })) out.add('better');
  if (build.nextFloor(s) && build.floorCost(build.nextFloor(s), s) <= reach) out.add('floors');
  if (r.openJobs < 4) out.add('recycling');
  if (s.moods.some((m) => m.text === 'Raiders got in')) { out.add('mend'); out.add('beds'); } // nobody shops in the days after that: most of the squads are in bed, and what is broken comes first
  const spot = gate.spotsOf(s).find((x) => x.open && !x.what), next = gate.door(s).next;
  if (Object.values(s.squads).length && gate.hold(s).share < BAL.fight.words.sure) { if (spot && gate.spotPrice(s) <= reach) out.add('spot'); if (next && next.cost <= reach) out.add('door'); }
  return out.size;
}

const SEEDS = { sensible: [21, 22, 23, 24, 25, 26, 27, 28], half: [21, 22, 23], shut: [21, 22, 23], careless: [21, 22, 23, 24], none: [21, 22, 23], joyless: [21, 22], helped: [21, 22], plain: [21, 23], best: [21, 23], nice: [22], scrap: [22], inside: [21, 22], blind: [21, 22, 23, 24], pretty: [22], 'sensible.calm': [21, 22], 'sensible.hard': [21, 22] };

function kinds(report) {
  const all = {};
  for (const [kind, seeds] of Object.entries(SEEDS)) { const [who, difficulty] = kind.split('.'); all[kind] = seeds.map((seed) => measure(seed, who, AIM[kind]?.[LONG] ? LONG : 60, kind === 'sensible' ? worthHaving : null, { difficulty })); }
  const at = (kind, d) => mid(all[kind].map((m) => m.people[d])), { sensible, careless } = all;
  const days = [3, 5, 10, 15, 20, 30, 37, 45, 52, 60];
  if (report) for (const kind of Object.keys(all)) console.log(`${kind.padEnd(13)} ${days.map((d) => String(at(kind, d)).padStart(4)).join(' ')}   mood low ${Math.min(...all[kind].map((m) => m.low))}, longest wait ${Math.max(...all[kind].map((m) => m.gap)).toFixed(1)} days, raids ${all[kind].map((m) => `${m.state.raids.won}/${m.state.raids.count}`).join(' ')}, ${all[kind].map((m) => m.state.graves.length).join(' ')} died`);

  none(Object.entries(AIM).flatMap(([kind, aim]) => Object.entries(aim).filter(([d, n]) => Math.abs(at(kind, d) / n - 1) > 0.25).map(([d, n]) => `${kind}, day ${d}: ${at(kind, d)}, and it should be about ${n}`)), 'a silo has as many people as the player lets in: about 80 on day 30 and 320 on day 90 with the doors open, half of that with every second group, and fewer still when they are shut from 150 on');
  const M = (d, f) => mid(sensible.map((m) => f(m.silo[d]))), step = (x) => x.steps.reduce((n, k, i) => n + k * (i + 1), 0) / x.steps.reduce((a, b) => a + b, 0);
  if (report) for (const d of [15, 30, 60, 90]) console.log(`day ${d}: ${M(d, (x) => x.floors)} floors, places at level ${M(d, step).toFixed(1)}, ${mid(sensible.map((m) => Math.round(m.scrap[d])))} scrap a day, ${M(d, (x) => x.paid)} spent, ${M(d, (x) => x.coils + x.spent)} coils and ${M(d, (x) => x.spent)} used, educated ${M(d, (x) => x.educated.have)} for ${M(d, (x) => x.educated.need)}, ${M(d, (x) => x.aged)} dead of age, Homes at ${M(d, (x) => x.home).toFixed(1)}`);
  ok(M(30, (x) => x.floors) >= 14 && M(60, (x) => x.floors) >= 20 && M(60, (x) => x.floors) <= 28 && M(90, (x) => x.floors) >= 26 && M(90, (x) => x.floors) < 40, 'floors open all the way, and there is one left to open on day 90', [30, 60, 90].map((d) => M(d, (x) => x.floors)).join());
  ok(M(30, step) < 2.6 && M(60, step) > 2.2 && M(60, step) < 3.4 && M(90, step) > 2.8 && M(90, step) < 4, 'and places get better, but the best are still to come', [30, 60, 90].map((d) => M(d, step).toFixed(1)).join());
  none([30, 60, 90].filter((d) => M(d, (x) => x.coils + x.spent) < d / 8 || M(d, (x) => x.coils + x.spent) > d * 0.8).map((d) => `day ${d}: ${M(d, (x) => x.coils + x.spent)}`), 'coils come in all the time, and are never plenty');
  ok(at('careless', 60) > at('sensible', 60) * 0.2 && at('careless', 60) < at('sensible', 60) * 0.7, 'a careless player has clearly fewer people', `${at('careless', 60)} of ${at('sensible', 60)}`);
  none(all.none.filter((m) => m.state.meta.gameOver || m.people[60] < 14 || m.state.graves.some((g) => !/age/.test(g.cause))).map((m) => `seed ${m.seed}: ${m.people[60]} people, ${m.state.graves.map((g) => g.cause)}`), 'and where nobody does anything after the first minute they live as they did, and only die when they are old');

  // Every way of playing works, and none is far better.
  const ways = ['sensible', 'plain', 'best', 'nice', 'scrap'], score = (k) => all[k].reduce((n, m) => n + m.people[30] / AIM.sensible[30] + m.people[45] / 120 + m.people[60] / AIM.sensible[60], 0) / all[k].length, most = Math.max(...ways.map(score));
  none(ways.filter((k) => score(k) < most * 0.65).map((k) => `${k} is ${Math.round((score(k) / most) * 100)}% of the best`), 'many plain places, a few good ones, nice places first or scrap first: all of them work, and none is far better');
  const later = (kind) => [45, 52, 60].reduce((n, d) => n + at(kind, d), 0); // one day alone is a throw of the dice
  ok(later('joyless') < later('sensible') * 0.9 && at('joyless', 60) > at('joyless', 30) * 1.2, 'with nowhere nice to go a silo is behind, but not stuck', `${days.map((d) => at('joyless', d))}`);
  ok(at('helped', 60) > at('careless', 60) && all.helped.every((m) => m.state.graves.every((g) => !/thirst|Starved/.test(g.cause))), 'doing just what the help button says is better than being careless, and nobody goes hungry', `${at('helped', 60)} people`);

  // Something to buy, and to look forward to.
  none(sensible.filter((m) => m.gap > 5).map((m) => `seed ${m.seed}: ${m.gap.toFixed(1)} days`), 'never more than five days without buying something');
  // Whoever has just spent all they had may have to wait for a part of the day until there is more than one again.
  none(sensible.flatMap((m) => m.seen.map((n, i) => [m.seed, i, Math.max(n, m.seen[i + 1] ?? 2)]).filter(([, i, n]) => i >= 2 * DAY && n < 2).map(([seed, i, n]) => `seed ${seed} day ${Math.floor(i / DAY) + 1}: ${n} thing${n === 1 ? '' : 's'} worth having`)), 'and always more than one thing worth having within reach');
  none(sensible.filter((m) => mid(m.heap) > 3 || Math.max(...m.heap.slice(3)) > 8).map((m) => `seed ${m.seed}: ${mid(m.heap).toFixed(1)} days of it lying about, and once ${Math.max(...m.heap.slice(3)).toFixed(1)}`), 'and no heap of scrap that nobody needs');
  const early = sensible.map((m) => m.did.filter((d) => d.cycle < 4 * DAY).length), small = sensible.map((m) => m.did.filter((d) => d.cycle >= 20 * DAY).length / (LONG - 20));
  ok(mid(early) >= 5 && Math.max(...small) < 2, 'and plenty to do in the first quarter of an hour, and later not more than two things a day', `${early}, and ${small.map((x) => x.toFixed(1))}`);

  // No bar turns red by itself, whatever is let in.
  none(sensible.flatMap((m) => m.red.filter((x) => x.id !== 'safety' && !x.wrecked && !m.raids.some((y) => !y.won && x.day - y.day >= 0 && x.day - y.day < 5)).map((x) => `seed ${m.seed} day ${x.day}: ${x.id}`)), 'food, water and power only turn red after raiders');

  // People are as happy as the silo is good, and nobody sensible lets them starve.
  none(sensible.filter((m) => m.low < 45).map((m) => `seed ${m.seed}: ${m.low}`), 'in a sensible silo the mood never falls through the floor, not even in the days after raiders got in');
  const after = (m, of) => { const l = Object.entries(of).filter(([d]) => d >= 25).map(([, x]) => x); return l.reduce((a, b) => a + b, 0) / l.length; }, happy = (m) => Math.round(100 * after(m, m.happy)), each = sensible.map(happy);
  if (report) console.log(`happy from day 25 on, of 100: sensible ${each}, helped ${all.helped.map(happy)}; the mood ${sensible.map((m) => Math.round(after(m, m.mood)))}`);
  ok(Math.min(...each) >= 60 && all.helped.map(happy).every((x) => x >= 50), 'from day 25 on most people in a sensible silo are happy, and more than half where only the help is followed', `${each}, and ${all.helped.map(happy)}`);
  none(sensible.filter((m) => m.state.graves.some((g) => /thirst|Starved/.test(g.cause))).map((m) => `seed ${m.seed}`), 'and nobody in one dies of hunger or thirst');
  const won = (list) => { const [w, n] = list.reduce(([a, b], m) => [a + m.state.raids.won, b + m.state.raids.count], [0, 0]); return [w / n, n]; }, [a, n] = won(sensible), [b] = won(careless), others = won(ways.flatMap((k) => all[k]))[0]; // the first raid is an easy one, so only all of them together tell the two apart
  ok(a > 0.75 && others < 1 && n >= 28, 'somebody careful wins most raids, and nobody wins them all', `${Math.round(a * 100)}% of ${n}, all the careful ones ${Math.round(others * 100)}%, and the careless ones ${Math.round(b * 100)}%`);
  // Not by counting who won, but by how likely it was: the dice are the same for everybody.
  const risk = (list) => { const l = list.flatMap((m) => m.risk); return l.reduce((x, y) => x + y, 0) / l.length; }, pc = (k) => Math.round(100 * risk(all[k])), careful = risk(sensible), idle = risk(all.blind);
  const same = (k) => all[k].filter((m) => all['sensible.hard'].some((x) => x.seed === m.seed)).map((m) => ({ risk: m.raids.filter((x) => x.day <= 60).map((x) => x.risk) })), dials = ['sensible.calm', 'sensible', 'sensible.hard'].map((k) => risk(same(k))); // the same silos, as far as all of them were played
  if (report) console.log(`of 100 raids get in: ${Object.keys(all).filter((k) => k !== 'none').map((k) => `${k} ${pc(k)}`).join(', ')}`);
  // One in six was asked for, and fewer for whoever builds more: raiders are as strong as the silo, not as its people are many.
  // The first raiders come to everybody now, a Barracks or none, and wreck nothing: for somebody who plays now and then they are left out.
  ok(careful > 0.08 && careful < 0.2 && risk(all.helped) < 0.26 && risk(careless.map((m) => ({ risk: m.risk.slice(1) }))) < 0.4 && idle > careful + 0.1, 'over 90 days about 15 of 100 raids get past somebody careful, not many more past somebody who follows the help or plays now and then, and far more past who never looks at the Gate', `${Math.round(careful * 100)} in 100, and ${Math.round(idle * 100)}`);
  ok(dials[0] < dials[1] - 0.05 && dials[2] > dials[1] + 0.05, 'and Calm, Standard and Hard are clearly apart', dials.map((x) => Math.round(x * 100)).join(', '));
  // How much of the scrap from before they came is made some days after a raid was lost.
  const lost = sensible.flatMap((m) => m.raids.filter((x) => !x.won && x.day > 11 && x.day < LONG - 4).map((x) => (d) => m.scrap[x.day + d] / ((m.scrap[x.day - 2] + m.scrap[x.day - 1]) / 2))), then = (d) => lost.reduce((n, f) => n + f(d), 0) / lost.length;
  ok(then(3) > 0.9, 'a raid that was lost hurts for two or three days, and not for a week', `of 100 scrap ${[0, 1, 2, 3, 4].map((d) => Math.round(100 * then(d))).join(', ')} from that day on, after ${lost.length}`);

  // Whoever leaves out a part of the game is worse off for it, and never at the end.
  const beside = (kind, of) => { const l = all[kind], same = sensible.filter((m) => l.some((x) => x.seed === m.seed)), sum = (x) => x.reduce((n, m) => n + of(m), 0) / x.length; return sum(l) / sum(same); }, on60 = (m) => m.silo[60].steps.reduce((n, k, i) => n + k * (i + 1), 0); // all the levels of all the places
  const share = Object.fromEntries(['inside', 'blind', 'pretty'].map((k) => [k, beside(k, on60)]));
  if (report) console.log(`levels of all places on day 60, for each 100 of somebody sensible: ${Object.entries(share).map(([k, x]) => `${k} ${Math.round(100 * x)}`).join(', ')}`);
  ok(Math.min(...Object.values(share)) > 0.4 && share.inside < 0.97 && share.blind < 0.97 && share.pretty < 0.9, 'never going outside or never looking at the Gate can be done and has its price, having nobody there is worse, and never the end of it', Object.entries(share).map(([k, x]) => `${k} has ${Math.round(100 * x)} levels for each 100`).join(', '));
  ok(all.inside.every((m) => !Object.keys(m.won).length) && sensible.every((m) => Object.keys(m.won).length >= 6) && risk(all.pretty) > 0.8, 'who stays in has no treasures, and who has nobody at the Gate loses every raid', `${sensible.map((m) => Object.keys(m.won).length)} treasures`);
  return sensible;
}

/** Nobody touches it for a month: nothing outgrows it, and only raiders can turn a bar red. */
function handsOff(list) {
  const bad = [];
  for (const m of list) {
    const g = again(m.state), before = Object.keys(g.state.people).length; let broken = -9;
    play(g, 30, 'off', (s) => {
      if (Object.values(s.silo.rooms).some((x) => x.wrecked)) broken = s.clock.day;
      for (const n of needs(s)) if (n.level === 'short' && n.id !== 'safety' && s.clock.day - broken > 3) bad.push(`seed ${m.seed} day ${s.clock.day}: ${n.id}`);
    });
    if (broken < 0 && Object.keys(g.state.people).length < before * 0.97) bad.push(`seed ${m.seed}: ${before} people, and then ${Object.keys(g.state.people).length}`);
  }
  none(bad, 'left alone for 30 days nothing turns red but by raiders, and nobody leaves');
}

/** A silo is never stuck for good, whatever has been done to it. */
function stuck() {
  const gone = (s, x) => { for (const p of everybody(s)) for (const k of ['room', 'home', 'last']) if (p[k] === x.id) p[k] = null; delete s.silo.rooms[x.id]; };
  const without = (type) => (s) => { for (const x of Object.values(s.silo.rooms)) if (x.type === type) gone(s, x); };
  const only = (type, full) => (s) => { for (const f of s.silo.floors) if (f.open && f.n > 1) { const x = s.silo.rooms[f.n]; if (x) gone(s, x); if (x || full) addRoom(s, f.n, type); } };
  const setups = {
    'no Scrapyard': without('recycling'), 'no Generator': without('generator_hall'), 'nothing but Homes': only('residences', true), 'nothing but Generators': only('generator_hall', true),
    'nothing but Parks': only('park', true), 'every floor full, and no Farm': (s) => { for (const f of s.silo.floors) if (f.open && !s.silo.rooms[f.n]) addRoom(s, f.n, 'park'); },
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

/** The long run: a full silo, the twelve, an ending, and a part of a day that nobody notices. */
function long(from) {
  const g = again(from.state), s = g.state;
  play(g, 50); const full = Object.keys(s.people).length;
  play(g, 20); const later = Object.keys(s.people).length;
  ok(full > 430 && full <= BAL.people.full && later > 430 && later <= BAL.people.full, 'a silo fills up in half a year, and stays full though people die of age', `${full}, and ${later} on day ${s.clock.day}`);
  const here = LEGENDS.filter((l) => s.flags[`legend_${l.id}`]);
  ok(here.length >= 9, 'most of the twelve have come by then', `${here.length}: not ${LEGENDS.filter((l) => !here.includes(l)).map((l) => l.name)}`);
  ok(s.meta.endings.length > 0, 'and the story can have ended', s.meta.endings.join());
  // The middle one of many, and with room for a slow computer: what this is for is the day on which it takes five times as long.
  const took = []; for (let i = 0; i < 40; i++) { const t = process.cpuUsage(); g.runParts(1); fight(g); const { user, system } = process.cpuUsage(t); took.push((user + system) / 1000); }
  const ms = took.sort((a, b) => a - b)[20];
  ok(ms < 20, 'and a part of a day with 500 people takes less than 20 ms', `${ms.toFixed(1)} ms`);
}

if (isMain(import.meta.url)) {
  const report = process.argv.includes('--report'), sensible = kinds(report);
  stuck();
  handsOff(sensible.slice(0, 3));
  long(sensible[0]);
  finish();
}
