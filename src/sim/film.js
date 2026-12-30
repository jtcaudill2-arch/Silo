/**
 * film.js: a fight as something to watch, for render/battleScene.js.
 *
 * Who won, who is hurt and who died is known before it begins (`resolve` in
 * fights.js). This tells it: the door shaking and giving way, or only a gap;
 * whom the Trap gets, what the Turret does, somebody pulled behind the Sandbags;
 * a close one that turns late. It never says anything that is not so, and the
 * same fight is always the same film.
 *
 *   script(state, fight, res)  {length, foes, count, ours: [ids], door, enters, tide, spots: [{what, broken} | null], beats: [{t, kind, …}]}
 *     door    at the Gate {step, gapAt, opensAt, shutAt}, seconds or null; anywhere else null. It is shut to begin with.
 *             gapAt: open wide enough for one at a time. opensAt: wide open. In an easy win it never is
 *     enters  at the Gate, for each foe the second it comes in, or null for one that stays outside and runs
 *     tide    [{t, at}]: how it stands, from 0 (theirs) to 1 (ours), in straight lines from one to the next
 *     beats   line {text} · shot {side, from, to, hit} · down {id, dead}: exactly those who are hurt or dead · fall {id, up, by, spot}: up again at `up`
 *             foe {i, fled, outside, by, spot} · knock {hard} · door {open: 0 | 0.3 | 1} · gun {spot, to} · trap {spot, foes} · aid {id, by}: the bag is open beside them
 *             broken {spot} · more {n} · end
 *   pulled(state, fight, res, film, t)  the film once they are pulled back at second t. `res` is what pullOut in fights.js said
 *   walkedIn(state, fight)     the same when nobody of ours is there: the door is opened, and they come in
 *   tally(state, fight, res)   how many of them each thing beside the door got: {turret, trap, quick}, for the film and for the report
 */
import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { getEnemy, lineOf } from '../data/enemies.js';
import { DOORS } from '../data/treasures.js';
import { named } from './people.js';
import { door, spotsOf } from './gate.js';
import { gearOf } from './gear.js';
import { ourSide, shown, breaks, squadName, upper } from './fights.js';

const F = BAL.fight;
// To look at, and nothing else hangs on them.
const KNOCKS = 0.75, SHUT = [2.1, 2.7, 3.3, 3.9]; // seconds between two blows on the door, and until it gives way, by its step
const INSIDE = 6.5; // at least so many seconds once it has
const READ = 1.35; // a line stays up at least as long
const GAP = 0.3, FEW = 0.4; // how far open a gap is; and how many of them have a try at it before the rest run
const STEP = [0.85, 2.3]; // seconds from the door onto the Trap
const RUN = 1.3; // seconds we are seen running once they are pulled back
const OPENS = 0.7, WALK_IN = 3; // with nobody there: until the door is open, and until all of them are in
/** What is said when somebody is hit, each of them once in a fight. `by` is somebody still standing. */
const HIT = [(a) => `${a} is hit and off their feet.`, (a) => `${a} is down. Somebody has them by the collar.`, (a, by) => `${by} drags ${a} out of the way.`, (a) => `${a} is down, and angry about it.`, (a) => `They got ${a} in the arm.`, (a, by) => `${a} is down. ${by} steps over them and goes on.`];
const HITS = 4; // so many of them at most
const WORDS = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
export const word = (n) => WORDS[n] || String(n);

/** Did it hardly begin: they saw what stood there, and ran before the door was open. */
export const quickly = (fight, res) => fight.where === 'door' && res.won && res.chance >= F.words.sure && fight.enemy.count > 1; // one alone does not run

export function tally(state, fight, res) {
  const { count } = fight.enemy, side = ourSide(state, fight), human = getEnemy(fight.enemy.id).human, quick = quickly(fight, res);
  const beaten = res.won ? count : Math.max(0, Math.min(count - 1, Math.round(count * 0.5 * Math.min(1, res.us / Math.max(1, res.them)))));
  const run = quick ? Math.min(beaten - 1, Math.round(beaten * (1 - FEW))) : human && res.won ? Math.floor(beaten * F.flee) : 0, got = beaten - run;
  const by = (what) => { const n = side.parts.filter((p) => p.what === what).reduce((k, p) => k + p.n, 0); return n && count > 1 && got ? Math.max(1, Math.round((got * n) / side.strength)) : 0; };
  const trap = Math.min(got, by('trap')), turret = Math.min(got - trap, by('turret'));
  return { beaten, run, got, trap, turret, quick };
}

/** The Bells; the Bells and the Lanterns; your squads. */
const teamOf = (side) => (side.squads.length > 2 ? 'your squads' : named(side.squads.map((s) => squadName(s.name))) || 'your people');

export function script(state, fight, res) {
  const rng = streamFor(state.meta.seed, 'watch', fight.id), enemy = getEnemy(fight.enemy.id), { count } = fight.enemy, foes = Math.min(F.mostShown, count), here = fight.where === 'door';
  const side = ourSide(state, fight), ours = shown(state, fight), team = teamOf(side), all = tally(state, fight, res), { quick } = all, step = here ? door(state).step : 0;
  const doubt = 1 - Math.abs(res.chance - 0.5) * 2, close = res.won ? res.chance < F.words.likely : res.how === 'little', theDoor = here ? `the ${DOORS[step].name}` : '';
  const spots = here ? spotsOf(state).map((x) => (x.open && x.what && !x.building ? { what: x.what, broken: x.broken } : null)) : [null, null, null];

  // When the door gives way, and so when it begins in earnest.
  const start = here ? SHUT[step - 1] : 0.6, length = Math.max(start + INSIDE, F.seconds.easy + (F.seconds.close - F.seconds.easy) * doubt), left = length - start, at = (k) => start + left * k;
  const beats = [], said = [], add = (t, kind, data = {}) => beats.push({ t: Math.max(0, Math.min(t, length)), kind, ...data }), say = (t, text, weight = 1) => said.push({ t, text, weight });
  if (here) {
    for (let t = start, hard = 1; t > 0.6; t -= KNOCKS, hard *= 0.7) add(t, 'knock', { hard });
    add(start, 'door', { open: quick ? GAP : 1 });
    if (quick) add(length - 0.9, 'door', { open: 0 });
  }

  // ---- how many of them go down, to whom, and when
  const drawn = (n) => (n ? Math.max(1, Math.round((n * foes) / count)) : 0), beaten = res.won ? foes : Math.min(foes - 1, drawn(all.beaten));
  const traps = spots.flatMap((x, n) => (x?.what === 'trap' && !x.broken ? [n] : [])), guns = spots.flatMap((x, n) => (x?.what === 'turret' && !x.broken ? [n] : []));
  const run = Math.min(beaten, drawn(all.run)), got = beaten - run, inTrap = Math.min(got, drawn(all.trap)), byGun = Math.min(got - inTrap, drawn(all.turret));
  const fall = new Map(), enters = here ? Array(foes).fill(null) : null, inside = quick ? got : foes; // fall: number of one of theirs -> {t, by, spot, fled, outside}
  for (let i = 0; i < inside; i++) if (here) enters[i] = start + (quick ? 0.35 + i * 0.6 : 0.15 + (i / foes) * 1.7 + rng.next() * 0.15);
  // The first ones in are the ones in the Trap. With two of them the second gets whoever comes later.
  const sprung = traps.map((spot, k) => ({ spot, t: start + 1.5 + k * Math.min(2.4, left * 0.25), foes: [] }));
  for (let i = 0; i < inTrap; i++) { const x = sprung[Math.min(sprung.length - 1, Math.floor((i * sprung.length) / inTrap))]; x.foes.push(i); }
  for (const x of sprung) {
    if (!x.foes.length) for (let i = inTrap; i < Math.min(inTrap + 2, inside); i++) x.foes.push(i); // it scares them at least
    if (!x.foes.length) continue;
    x.t = Math.max(x.t, Math.min(...x.foes.map((i) => enters[i])) + STEP[1]); // they walk onto it, and it goes off once all of them stand there
    for (const i of x.foes) enters[i] = Math.max(x.t - STEP[1], Math.min(x.t - STEP[0], enters[i]));
    x.foes.forEach((i, k) => { if (i < inTrap) fall.set(i, { t: x.t + 0.05 * k, by: 'trap', spot: x.spot }); });
  }
  // A close one turns late: most of theirs fall after that. In one that is lost they fall early, and then no more.
  const pace = (k) => (quick ? 0.2 + k * 0.5 : res.won ? (close ? (k < 0.3 ? 0.12 + k * 1.2 : 0.62 + (k - 0.3) * 0.42) : 0.14 + k * 0.7) : close ? 0.12 + k * 0.42 : 0.12 + k * 0.6);
  const rest = got - inTrap, turns = rng.shuffle(Array.from({ length: rest }, (_, k) => k < byGun));
  for (let k = 0; k < rest; k++) {
    const i = inTrap + k, last = res.won && !quick && k === rest - 1, by = rng.next() * 0.8, t = Math.max(at(pace(last ? 0.96 : (k + by) / rest)), here ? enters[i] + 0.5 : 0); // the last one stands until the end, also where there was only one
    fall.set(i, turns[k] && guns.length ? { t, by: 'gun', spot: rng.pick(guns) } : { t, by: null, spot: null });
  }
  for (let k = 0; k < run; k++) fall.set(got + k, quick ? { t: at(0.45) + left * 0.3 * ((k + rng.next()) / run), fled: true, outside: true } : { t: at(0.8) + left * 0.17 * ((k + rng.next()) / run), fled: true });

  // ---- who of ours goes down, and when
  const outAt = new Map(), first = here ? Math.min(...enters.filter((t) => t != null), length) + 0.3 : start;
  const when = (k) => (quick ? 0.16 + k * 0.5 : res.won ? (close ? 0.12 + k * 0.5 : 0.12 + k * 0.62) : close ? 0.34 + k * 0.46 : 0.1 + k * 0.66);
  // When it is lost, whoever died held out the longest, one after the other, so that each of them is seen and named.
  const last = res.won ? [] : res.dead, order = res.hurt.filter((id) => !last.includes(id)), till = length - 0.9 - (READ + 0.1) * (last.length + 0.3);
  const over = res.won ? Math.max(0, ...[...fall.values()].map((x) => x.t)) - 0.2 : length; // nobody goes down when there is nobody left who could have done it
  order.forEach((id, k) => outAt.set(id, Math.max(first, Math.min(last.length ? till : over, at(when((k + rng.next() * 0.8) / order.length))))));
  last.forEach((id, k) => outAt.set(id, Math.max(first, till + (READ + 0.1) * k)));

  const isUp = (id, t) => (outAt.get(id) ?? Infinity) > t && !off.some((x) => x.id === id && x.t - 0.1 <= t && t <= x.up), inNow = (t) => Array.from({ length: foes }, (_, i) => i).filter((i) => (here ? enters[i] != null && enters[i] + 0.2 <= t : true) && (fall.get(i)?.t ?? Infinity) > t);
  // What spared somebody is seen: knocked over and up again, and pulled behind the Sandbags where there are any.
  const off = [], bags = spots.flatMap((x, n) => (x?.what === 'bags' && !x.broken ? [n] : [])), padded = (id) => { const s = side.squads.find((q) => q.who.includes(id)); return s && gearOf(state, s.id).wear === 'armor'; };
  const lucky = rng.shuffle(ours.filter((id) => !outAt.has(id)));
  for (const spot of bags.slice(0, 2)) { const id = lucky.shift(), by = lucky.at(-1); if (id != null && by != null) off.push({ id, by, spot, t: Math.max(first, at(0.3 + off.length * 0.22)) }); }
  const armored = lucky.findIndex(padded); if (armored >= 0 && lucky.length > 1) off.push({ id: lucky.splice(armored, 1)[0], by: null, spot: null, t: Math.max(first, at(0.42)) });
  for (const x of off) { x.up = Math.min(length - 0.6, x.t + (x.by == null ? 1.1 : 2)); add(x.t, 'fall', { id: x.id, up: x.up, by: x.by, spot: x.spot }); }

  const hits = rng.shuffle([...HIT]).slice(0, HITS);
  for (const [id, t] of outAt) {
    const dead = res.dead.includes(id), p = state.people[id], doctor = !dead && t < length - 1.6 && side.squads.find((s) => s.who.includes(id) && gearOf(state, s.id).wear === 'bag')?.who.find((x) => x !== id && ours.includes(x) && isUp(x, t + 1.4));
    add(t, 'down', { id, dead });
    if (dead) say(t + 0.1, rng.pick([`${p.firstName} ${p.lastName} went down and stayed down.`, `They could not reach ${p.firstName} ${p.lastName}. They tried twice.`]), 9);
    else { const by = rng.pick(ours.filter((x) => x !== id && isUp(x, t + 0.5))), how = doctor ? null : hits.find((f) => f.length < 2 || by != null); if (how) { hits.splice(hits.indexOf(how), 1); say(t, how(p.firstName, by != null ? state.people[by].firstName : ''), 2); } }
    if (doctor) { add(t + 0.7, 'aid', { id, by: doctor }); say(t + 0.7, `${state.people[doctor].firstName} has the bag open beside ${p.firstName} already.`, 3); }
  }
  // ---- the shots. Each one of theirs or ours who goes down was hit by somebody; the others go wide more often than not
  const shot = (t, us, from, to, hit) => { if (from != null && to != null) add(t, 'shot', { side: us ? 'us' : 'them', from: `${us ? 'u' : 'f'}${from}`, to: `${us ? 'f' : 'u'}${to}`, hit }); };
  for (const [i, x] of fall) {
    if (x.by === null && !x.fled) { x.by = rng.pick(ours.filter((id) => isUp(id, x.t))) ?? null; shot(x.t - 0.08, true, x.by, i, true); }
    add(x.t, 'foe', { i, fled: !!x.fled, outside: !!x.outside, by: x.by ?? null, spot: x.spot ?? null });
  }
  for (const [id, t] of [...outAt, ...off.map((x) => [x.id, x.t])]) if (ours.includes(id)) shot(t - 0.08, false, rng.pick(inNow(t - 0.08)), id, true);
  for (let t = first; t < length - 0.5; t += rng.float(...F.shotEvery)) {
    const us = ours.filter((id) => isUp(id, t)), them = inNow(t), we = rng.chance(us.length / (us.length + them.length * 0.7 || 1));
    if (us.length && them.length) shot(t, we, rng.pick(we ? us : them), rng.pick(we ? them : us), rng.chance(0.3));
  }
  // ---- what stands beside the door
  for (const x of sprung) if (x.foes.length) { add(x.t, 'trap', { spot: x.spot, foes: x.foes }); const n = Math.round((x.foes.filter((i) => i < inTrap).length * all.trap) / (inTrap || 1)); if (n) say(x.t, n === 1 ? 'One of them steps into the Trap.' : `The Trap goes off under ${word(n)} of them.`, 6); }
  for (const spot of guns) {
    const mine = [...fall].filter(([, x]) => x.by === 'gun' && x.spot === spot).map(([i, x]) => [x.t - 0.25, i]);
    for (let t = first + 0.1; t < length - 0.8; t += rng.float(1.1, 1.9)) if (!mine.some(([k]) => Math.abs(k - t) < 0.6)) { const to = rng.pick(inNow(t)); if (to != null) mine.push([t, to]); }
    for (const [t, to] of mine) add(t, 'gun', { spot, to });
    if (mine.length) say(Math.min(...mine.map(([t]) => t)), 'The Turret has them in the doorway.', 5);
  }
  if (count > foes) add(0.3, 'more', { n: count - foes });
  const lost = here && !res.won ? breaks(state, fight) : null;
  if (lost != null) add(at(0.82), 'broken', { spot: lost });

  // ---- what is said about it
  say(0.2, fight.story || lineOf(enemy.id), 9);
  for (const x of off) say(x.t, x.by == null ? `${state.people[x.id].firstName} is hit, and gets up again.` : `${state.people[x.by].firstName} pulls ${state.people[x.id].firstName} behind the Sandbags.`, 4);
  if (here) {
    if (start > 2.4) say(start - 1.4, `${upper(theDoor)} shakes.`, 3);
    say(start, quick ? 'They have it open, but only a gap.' : `${upper(theDoor)} gives way.`, 8);
  }
  if (res.won && close) { say(at(0.4), `They are pushing ${team} back.`, 5); say(at(0.62), `${upper(team)} stop them there. Now it turns.`, 7); }
  if (!res.won && close) say(at(0.42), 'It was going well. Then there are more of them.', 6);
  if (quick) say(at(0.55), enemy.human ? 'The rest have seen enough. They run.' : 'The others will not come in. They turn away.', 7);
  say(length - 0.9, quick ? 'And the door is shut again.' : res.won ? (enemy.human ? 'They break and run.' : 'Nothing is moving any more.') : `There are too many. ${upper(team)} fall back.`, 10);
  for (const x of quiet(said, length)) add(x.t, 'line', { text: x.text });
  add(length, 'end');
  beats.sort((a, b) => a.t - b.t || (a.kind === 'end') - (b.kind === 'end'));

  const c = Math.max(0.08, Math.min(0.92, res.chance)), low = (k) => Math.max(0.1, c - k);
  const tide = [[0, c], [start, c], ...(quick ? [[at(0.5), Math.max(c, 0.9)], [length, 1]] : res.won ? (close ? [[at(0.45), low(0.3)], [at(0.62), low(0.34)], [length, 1]] : [[at(0.4), low(0.1)], [length, 1]])
    : close ? [[at(0.4), Math.min(0.85, c + 0.2)], [at(0.62), low(0.1)], [length, 0]] : [[at(0.55), low(0.3)], [length, 0]])].map(([t, k]) => ({ t, at: k }));
  return { length, foes, count, ours, door: here ? { step, gapAt: quick ? start : null, opensAt: quick ? null : start, shutAt: quick ? length - 0.9 : null } : null, enters, tide, spots, beats };
}

/** Nobody can read two lines at once: the ones that matter most stay, and may wait a moment for it. */
function quiet(list, length) {
  const out = [];
  for (const x of list.sort((a, b) => b.weight - a.weight || a.t - b.t)) {
    const free = (t) => t >= 0 && t <= length && out.every((y) => Math.abs(y.t - t) >= READ), t = [0, 0.3, 0.6, 0.9, 1.2, ...(x.weight >= 9 ? [1.6, 2, 2.5] : [-0.3, -0.6])].map((d) => x.t + d).find(free);
    if (t != null) out.push({ ...x, t }); else if (x.weight >= 9) out.push(x); // a death and the end are always said
  }
  return out;
}

export function pulled(state, fight, res, film, t) {
  const now = Math.max(0, Math.min(t, film.length)), seen = film.beats.filter((b) => b.t <= now && b.kind !== 'end'), was = new Set(seen.filter((b) => b.kind === 'down').map((b) => b.id)), late = res.hurt.filter((id) => !was.has(id));
  const wide = !film.door || (film.door.opensAt != null && film.door.opensAt <= now), length = now + RUN + (wide ? 0 : 0.7), spot = film.door ? breaks(state, fight) : null, come = (k) => now + 0.25 + (k / film.foes) * 0.6;
  const beats = [...seen, { t: now + 0.05, kind: 'line', text: 'Back. Everybody back.' }, ...(wide ? [] : [{ t: now + 0.1, kind: 'knock', hard: 1 }, { t: now + 0.1, kind: 'door', open: 1 }]),
    ...late.map((id, k) => ({ t: Math.min(length - 0.2, now + 0.3 + 0.2 * k), kind: 'down', id, dead: res.dead.includes(id) })), ...(spot != null ? [{ t: length - 0.4, kind: 'broken', spot }] : []), { t: length, kind: 'end' }];
  const has = tideAt(film, now);
  return { ...film, length, beats: beats.sort((a, b) => a.t - b.t), tide: [...film.tide.filter((x) => x.t < now), { t: now, at: has }, { t: length, at: 0 }],
    door: film.door && { ...film.door, gapAt: film.door.gapAt != null && film.door.gapAt <= now ? film.door.gapAt : null, opensAt: wide ? film.door.opensAt : now + 0.1, shutAt: null }, enters: film.enters && film.enters.map((e, i) => (e != null && e <= now ? e : come(i))) };
}
/** Nobody to stop them. They need not break anything to get in. */
export function walkedIn(state, fight) {
  const foes = Math.min(F.mostShown, fight.enemy.count), length = OPENS + WALK_IN;
  return { length, foes, count: fight.enemy.count, ours: [], door: { step: door(state).step, gapAt: null, opensAt: OPENS, shutAt: null }, enters: Array.from({ length: foes }, (_, i) => OPENS + 0.15 + (i / foes) * 1.2), tide: [{ t: 0, at: 0 }],
    spots: spotsOf(state).map((x) => (x.open && x.what && !x.building ? { what: x.what, broken: x.broken } : null)), beats: [{ t: 0.05, kind: 'line', text: 'Nobody stands in their way.' }, { t: OPENS, kind: 'door', open: 1 }, { t: length, kind: 'end' }] };
}

/** How it stands at second t. */
export function tideAt(film, t) {
  const next = film.tide.findIndex((x) => x.t >= t), b = film.tide[next < 0 ? film.tide.length - 1 : next], a = film.tide[Math.max(0, (next < 0 ? film.tide.length : next) - 1)];
  return b.t === a.t || t >= b.t ? b.at : a.at + (b.at - a.at) * ((t - a.t) / (b.t - a.t));
}
