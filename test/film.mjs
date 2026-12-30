/**
 * film.mjs: the parts of a fight to watch that test/raids.mjs does not go into:
 * raiders who walk in because nobody is there, a fight that was pulled back and
 * opened again, and what is written down for the card that says what they did.
 */
import { BAL } from '../src/config/balance.js';
import { ENEMIES } from '../src/data/enemies.js';
import * as fights from '../src/sim/fights.js';
import { walkedIn } from '../src/sim/film.js';
import { apply } from '../src/core/reducers.js';
import { ages, again } from './sensible.mjs';
import { badWords } from './rules.mjs';
import { ok, none, finish } from './harness.mjs';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), wrong = [], must = (is, what) => { if (!is) wrong.push(what); };
const s = ages([3], [22])[0].state, atGate = (enemy, strength, who = fights.doorStrength(s, 'many').who) => ({ id: 77, where: 'door', place: 'airlock', who, from: null, push: null, enemy: { id: enemy, count: fights.headcount(enemy, strength), strength } });

for (const { id } of Object.values(ENEMIES).filter((e) => !e.lodger)) for (const strength of [8, 60, 900]) {
  const f = atGate(id, strength, []), film = walkedIn(s, f), { enters, door, beats, length } = film, lines = beats.filter((b) => b.kind === 'line');
  must(film.foes === Math.min(BAL.fight.mostShown, f.enemy.count) && enters.length === film.foes && enters.every((t) => t > door.opensAt && t < length - 1), `${id}: they do not all come in through an open door`);
  must(!film.ours.length && !beats.some((b) => ['shot', 'down', 'foe', 'gun', 'trap'].includes(b.kind)) && beats.at(-1).kind === 'end' && beats.at(-1).t === length && length < 5, `${id}: something else happens in it, or it takes ${length} seconds`);
  must(lines.length === 1 && !badWords(lines[0].text).length && same(film, walkedIn(s, f)), `${id}: ${lines.map((l) => l.text)}`);
}
none(wrong, 'nobody there: the door opens, all of them walk in, and nobody is shot at');

wrong.length = 0; let won = 0;
for (const { id } of Object.values(ENEMIES).filter((e) => !e.lodger)) for (let i = 0; i < 12; i++) {
  const f = { ...atGate(id, fights.doorStrength(s, 'many').strength * (0.2 + i / 12)), id: 200 + i }, res = fights.resolve(s, f, 'steady'), film = fights.script(s, f, res), at = (kind) => film.beats.filter((b) => b.kind === kind).map((b) => b.t);
  if (!res.won) continue; won++;
  const last = Math.max(...at('foe')); must(at('down').every((t) => t < last), `${id}: somebody goes down ${(Math.max(...at('down')) - last).toFixed(1)} seconds after the last of them has`);
  if (f.enemy.count === 1) must(last > film.length * 0.6, `${id}: the only one there falls after ${last.toFixed(1)} of ${film.length.toFixed(1)} seconds`);
}
ok(won > 30 && !wrong.length, 'a fight that is won: nobody goes down when none of them is left, and one alone stands until the end', `${won} won\n       ${wrong.slice(0, 5).join('\n       ')}`);

wrong.length = 0;
for (let i = 0; i < 12; i++) {
  const g = again(s), f = { ...atGate('scrappers', fights.doorStrength(s, 'many').strength * (0.6 + i / 8)), id: 80 + i, push: 'steady' };
  apply(g.state, [{ type: 'FIGHT', fight: f }, { type: 'WAIT', for: 'fight' }]);
  const run = (state, t) => { const res = fights.resolve(state, state.fight, 'steady'), film = fights.script(state, state.fight, res), out = fights.pullOut(state, state.fight, res, film, t); return [out, fights.pulled(state, state.fight, out, film, t), fights.settle(state, state.fight, out)]; };
  const t = 1.5 + i * 0.45, now = run(g.state, t); apply(g.state, [{ type: 'FIGHT', fight: { pulled: t }, merge: true }]);
  const later = again(g.state).state; must(later.fight?.pulled === t, `the second in which they were pulled back is ${later.fight?.pulled} after a save, and was ${t}`);
  must(same(run(later, later.fight.pulled), now), `pulled back at ${t}, it ends another way when it is opened again`);
}
none(wrong, 'pulled back: closed and opened again it is the same second, the same end and the same people hurt');

const g = again(s), report = { enemy: { id: 'scrappers', count: 9, strength: 30 }, floors: [2], lines: [], reason: 'Somebody was in bed.', dead: [], hurt: [] };
apply(g.state, [{ type: 'FLAG', flags: { report } }]);
ok(same(again(g.state).state.flags.report, report), 'what they did: is there after a save, until it has been read'); apply(g.state, [{ type: 'FLAG', flags: { report: null } }]); ok(!again(g.state).state.flags.report, 'what they did: and gone when it has');
finish();
