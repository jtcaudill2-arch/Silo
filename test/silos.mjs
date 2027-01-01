/**
 * silos.mjs: recruiting. Whoever is asked for by radio, or walks home with a
 * squad, comes as well as the ordinary groups; there is always somebody to ask;
 * what it costs is said first; and what a silo that is ours sends is what arrives.
 * And the way there and back: when they are home, what they bring, and what is
 * said about it on the way.
 *
 *   node test/silos.mjs
 */
import { BAL, TIME } from '../src/config/balance.js';
import { SILOS } from '../src/data/silos.js';
import { apply } from '../src/core/reducers.js';
import { bedsAt, emptyLevels, isRunning, placesIn, reckon, roomOn } from '../src/sim/reckon.js';
import { canWork, everybody, makeGroup } from '../src/sim/people.js';
import { streamFor } from '../src/core/rng.js';
import { groups, turnAway } from '../src/sim/groups.js';
import { nextThings } from '../src/sim/lives.js';
import * as fights from '../src/sim/fights.js';
import * as outside from '../src/sim/outside.js';
import * as thieves from '../src/sim/thieves.js';
import * as treasure from '../src/sim/treasure.js';
import * as build from '../src/sim/build.js';
import * as guests from '../src/sim/guests.js';
import * as helps from '../src/sim/helps.js';
import * as rivals from '../src/sim/rivals.js';
import { allOf, whatHelpsThere } from '../src/sim/helpsThere.js';
import { again, ages, fight } from './sensible.mjs';
import { badWords, touch } from './rules.mjs';
import { ok, none, finish, isMain } from './harness.mjs';

const DAY = TIME.cyclesPerDay, V = BAL.silos;
const rooms = (s, type) => Object.values(s.silo.rooms).filter((r) => r.type === type);
const list = () => { const wrong = []; return { wrong, must: (is, what) => { if (!is) wrong.push(what); return is; } }; };

/** Somebody at work in every place of a room of this kind, wherever there is a level for it. */
function staffed(s, type, rank = 1, on = null) {
  const n = on ?? rooms(s, type)[0]?.floor ?? emptyLevels(s)[0] ?? rooms(s, 'recycling')[0].floor;
  apply(s, [{ type: 'BUILD', floor: n, to: type, until: 0 }, { type: 'ROOM', id: String(n), patch: { busyUntil: 0, was: null, fresh: false, paid: 0, rank } }]);
  for (const p of everybody(s).filter((q) => canWork(q) && !q.out && !q.pin && s.silo.rooms[q.room]?.type !== 'barracks').slice(0, placesIn(roomOn(touch(s), n)))) apply(s, [{ type: 'PLACE', who: p.id, room: String(n), pin: true }]);
  return roomOn(touch(s), n);
}
/** Nobody at the Gate or on the way, no raid, a Radio Room at work, and people who are happy; and the others as they were on the first day, but for `m`. */
function quiet(state, m = {}, radio = 1) {
  const g = again({ ...state, trips: [], fight: null, group: null, guests: [], door: null, line: null, study: null }), s = g.state;
  for (const p of everybody(s)) p.out = null;
  for (const x of SILOS) Object.assign(s.silos[x.id], { met: false, taken: false, liking: x.liking, stance: rivals.stanceFor(x.liking), robbed: 0, raided: 0, beaten: 0, asked: 0, gifted: 0, wins: 0, holds: 0, gone: 0 }, m[x.id]);
  s.raids.coming = null; s.raids.next = 1e6; s.stores.scrap = 1e5;
  if (radio) staffed(s, 'radio_room', radio); else for (const x of rooms(s, 'radio_room')) x.staff = [];
  return [g, still(s)];
}
/** Only what is tried here happens. */
const still = (s) => { s.short = { food: 0, water: 0 }; s.moods = [{ n: 40, text: 'x', until: 1e6 }]; s.raids.coming = null; s.raids.next = 1e6; s.questions.open = null; s.door = null; return touch(s); };

/** So many days, with everybody who comes to the Gate counted and sent on: beds decide nothing then. */
function days(g, n, each = () => {}) {
  const s = g.state, came = [];
  for (let i = 0; i < n * DAY; i++) {
    if (s.group) { if (s.group.from !== 'asleep') came.push({ day: s.clock.day, from: s.group.from, n: s.group.people.length }); g.choose(turnAway(s)); }
    each(s); g.runParts(1); if (s.fight) fight(g); still(s);
  }
  return came;
}
const sum = (came, from) => came.filter((x) => !from || x.from === from).reduce((k, x) => k + x.n, 0);
/** The best call there is, and a present first for whoever would listen after one. */
function ask(g) {
  const s = g.state, best = rivals.known(s).map((x) => guests.invite(s, x.id)).filter((a) => a.ok).sort((a, b) => b.count - a.count)[0];
  if (best) return g.choose(best);
  const x = rivals.known(s).find((k) => /gift would help/.test(guests.invite(s, k.id).why) && rivals.gift(s, k.id).ok);
  return x && g.choose(rivals.gift(s, x.id));
}

function asking(olds) {
  const { wrong, must } = list(), out = [];
  for (const { seed, state } of olds) {
    const [a] = quiet(state), [b] = quiet(state), [c] = quiet(state), alone = days(a, 20), asked = days(b, 20, () => ask(b));
    const raided = days(c, 20, (s) => { if (s.clock.cycle % (8 * DAY) === 5) { const x = rivals.known(s)[0]; if (x) g2(c, guests.setOut(s, 'raid', x.id, guests.wouldCome(s, x.id), 1)); } });
    out.push([sum(alone), sum(asked), sum(raided)]);
    must(sum(asked, 'radio') >= 3 * V.guests.least, `${seed}: ${sum(asked, 'radio')} came because they were asked`);
    // Two groups cannot stand at the Gate at once, so now and then one of the ordinary ones comes a little later.
    for (const [what, x] of [['asked', asked], ['raided', raided]]) must(x.filter((y) => y.from === 'outside').length >= alone.filter((y) => y.from === 'outside').length - 1, `${seed}, ${what}: ${x.filter((y) => y.from === 'outside').length} ordinary groups, and ${alone.filter((y) => y.from === 'outside').length} without`);
  }
  none(wrong, 'whoever is asked by radio or comes with a squad takes nobody else’s turn at the Gate');
  // How big a group is, is a matter of luck: each silo has more with them than without, and all of them together have clearly more.
  const all = [0, 1, 2].map((i) => out.reduce((n, x) => n + x[i], 0)); ok(out.every(([a, b, c]) => b >= a * 1.3 && c > a) && all[2] >= all[0] * 1.2, `inviting brings more people than not inviting, in every silo: ${out.map((x) => x.join(', ')).join(' and ')} in twenty days, left alone, asked and raided`, JSON.stringify(out));
}
const g2 = (g, action) => g.choose({ ok: true, actions: [action] });

function whoCanBeAsked(olds) {
  const { wrong, must } = list(), names = (s) => rivals.reached(s), sad = SILOS.filter((x) => x.mood === 'Unhappy').map((x) => x.id);
  const [, s] = quiet(olds[0].state); must(isRunning(s, rooms(s, 'radio_room')[0]) && names(s).length === BAL.work.radio[0], `the first Radio Room reaches ${names(s)}`);
  const some = () => names(s).some((id) => guests.invite(s, id).ok); must(some(), 'nobody could be asked with the first Radio Room');
  // One after another is robbed: there is always one more who was not, and nobody is lost again.
  let had = names(s);
  for (const id of sad.slice(0, -1)) {
    Object.assign(s.silos[id], { robbed: s.clock.day, stance: 'enemy', liking: -70 }); touch(s); const now = names(s);
    must(had.every((x) => now.includes(x)), `${had.filter((x) => !now.includes(x))} are not reached any more`); had = now;
    must(some(), `robbed up to ${id}, and nobody could be asked: ${now.map((x) => guests.invite(s, x).why)}`);
  }
  const [, none_] = quiet(olds[0].state, {}, 0); must(!names(none_).length && !guests.invite(none_, 17).ok, 'they are asked without a Radio Room');
  // Whoever was robbed listens after a present, once.
  const [g, t] = quiet(olds[0].state, { 17: { robbed: olds[0].state.clock.day - 1, stance: 'enemy', liking: -90, met: true } }), no = guests.invite(t, 17);
  must(!no.ok && no.why === 'They are too angry to listen. A gift would help.', no.why); g.choose(rivals.gift(t, 17)); touch(t); must(t.silos[17].stance === 'enemy' && guests.invite(t, 17).ok, `after a present: ${guests.invite(t, 17).why}`);
  g.choose(guests.invite(t, 17)); t.clock.cycle += (V.invite.again + 1) * DAY; t.clock.day += V.invite.again + 1; apply(t, [{ type: 'GUESTS', remove: t.guests[0]?.id }]); t.guests = []; touch(t);
  must(!guests.invite(t, 17).ok, 'one present is good for two calls'); g.choose(rivals.gift(t, 17)); touch(t); must(guests.invite(t, 17).ok, `after the second: ${guests.invite(t, 17).why}`);
  Object.assign(t.silos[17], { robbed: t.clock.day + 1 }); touch(t); must(!guests.invite(t, 17).ok, 'they listen to whoever robbed them since');
  none(wrong, 'the first Radio Room reaches an unhappy silo that was not robbed, however many were; and one that was robbed listens after a present, once');
}

function whatItCosts(olds) {
  const { wrong, must } = list();
  for (const [liking, says] of [[60, 'They will like you less.'], [45, 'Hollis will not be your friend any more.'], [0, 'They will like you less.'], [-30, 'They will be your enemy after this.']]) {
    const [g, s] = quiet(olds[0].state, { 17: { liking, stance: rivals.stanceFor(liking), met: true } }), a = guests.invite(s, 17), was = s.silos[17].stance; must(a.ok && a.note === says, `at ${liking}: ${a.why} ${a.note}`); g.choose(a);
    const now = s.silos[17].stance; must((now === was) === /less/.test(says) && (now === 'enemy') === /enemy/.test(says), `at ${liking} they are ${now}, and it said: ${says}`); for (const b of badWords(a.note)) must(false, b);
  }
  none(wrong, 'what asking costs is said before, and it is so: a friend less, or an enemy more');
}

function theTrain(olds) {
  const { wrong, must } = list(), [g, s] = quiet(olds.at(-1).state, { 6: { liking: 90, stance: 'friend', met: true } }); staffed(s, 'station'); must(guests.trainRuns(s), 'no train');
  const news = [], real = g.store.dispatch.bind(g.store); g.store.dispatch = (a) => { if (a?.type === 'JOT' && a.kind === 'train') news.push({ day: s.clock.day, text: a.text, group: s.group?.from, guest: s.guests.map((x) => x.from) }); return real(a); };
  g.choose(guests.lineTo(s, 6)); const due = s.line.next; while (s.clock.day < due - 1) { g.runParts(1); still(s); s.group = null; }
  // Somebody stands there on the morning it is due, and stays for a day.
  const { group } = (() => { for (let k = 0; k < 40; k++) { s.flags.groupAt = -99; const a = groups(touch(s)); if (a) { apply(s, a.actions); break; } s.clock.cycle++; } return s; })(); must(group, 'nobody came to the Gate'); s.clock.cycle = (due - 2) * DAY; s.clock.tick = s.clock.cycle * TIME.ticksPerCycle; group.since = group.until = 1e6; touch(s); // nor may they walk in by themselves
  for (let i = 0; i < 2 * DAY; i++) { g.runParts(1); still(s); } must(!news.length && s.line.next > s.clock.day - 1, `the train was announced while ${s.group?.from} stood at the Gate: ${JSON.stringify(news)}`);
  g.choose(turnAway(s)); for (let i = 0; i < 2 * DAY && !news.length; i++) { g.runParts(1); still(s); }
  must(news.length === 1 && /^The first train from Selby is in\./.test(news[0].text), JSON.stringify(news)); if (!s.group) g.runParts(1); must(s.group?.from === 'train', `it is in, and at the Gate is ${s.group?.from}`);
  none(wrong, 'the train is said to be in when its people are there to be seen, and waits while somebody else stands at the Gate');
}

function whatIsOurs(olds) {
  const { wrong, must } = list(), [g, s] = quiet(olds.at(-1).state, { 4: { taken: true, stance: 'taken', met: true }, 6: { taken: true, stance: 'taken', met: true } }, 0);
  const all = rivals.sends(s); must(all.length === 2 && all.every((x) => x.n > 0 && x.n === rivals.sendsUs(s, x.id)) && rivals.sendsUs(s, 17) === 0, JSON.stringify(all));
  const a = rivals.day(s).actions.filter((x) => x.type === 'STORES').reduce((n, x) => n + x.add.scrap, 0); must(a === all.reduce((n, x) => n + x.n, 0), `${a} came, and their pages say ${JSON.stringify(all)}`);
  // Beds that are ordered count for whoever is asked now.
  const n = emptyLevels(s)[0] ?? rooms(s, 'park')[0].floor, before = guests.bedsFor(s, 400).beds; g.choose(build.build(s, n, 'residences')); touch(s);
  const quietThere = reckon(s).around(n, 1).reduce((k, x) => k + x.n, BAL.comfort.start) >= BAL.comfort.rough; must(guests.bedsFor(s, 400).beds === before + (quietThere ? bedsAt('residences', 1) : 0), `${before} beds, and ${guests.bedsFor(s, 400).beds} with a Home on its way`);
  none(wrong, 'a silo that is ours sends what its page says; and a Home that is being built counts for whoever is on the way');
}

/** One squad, and nobody else is anywhere. */
function withSquad(state, m) {
  const [g, s] = quiet(state, m); staffed(s, 'barracks', 2); for (const p of everybody(s)) Object.assign(p, { hurt: 0, last: null });
  s.stats.most = Math.max(BAL.outside.takeFrom, s.stats.most); return [g, touch(s)];
}
/** They have won there: what is to come home comes home. */
const won = (g) => { const s = g.state; for (let i = 0; i < 4 * DAY && s.trips.length; i++) { if (s.fight?.trip) apply(s, [{ type: 'TRIP_SET', id: s.fight.trip, patch: { fought: true, won: true } }, ...(s.fight.take ? [{ type: 'SILO', id: s.fight.from, patch: { taken: true, stance: 'taken' } }] : []), { type: 'FIGHT', fight: null }]); g.runParts(1); still(s); } return s; };

/** Whoever has been kept waiting longest is let in first, and when they are at the Gate is said as it will be. */
function whoIsNext(olds) {
  const { wrong, must } = list(), { state } = olds.at(-1), at = (s, from, day, silo) => ({ id: `${from} ${silo} ${day}`, from, silo, count: 8, at: s.clock.day + day });
  { const [, s] = quiet(state), first = (...all) => { s.guests = all; return guests.due(touch(s))?.from; };
    must(first(at(s, 'train', 0, 6), at(s, 'radio', 0, 4), at(s, 'raid', 0, 17)) === 'raid', 'on one day whoever walked home with a squad is not the first');
    must(first(at(s, 'radio', -1, 4), at(s, 'raid', 0, 17)) === 'raid', 'a day late is no reason yet');
    must(first(at(s, 'radio', -2, 4), at(s, 'raid', 0, 17)) === 'radio' && first(at(s, 'radio', -2, 4), at(s, 'raid', -2, 17), at(s, 'train', -3, 6)) === 'train', 'whoever is two days late still waits for others'); }
  // Somebody comes with a squad every day, and there is a call from before all of them.
  { const [g, s] = quiet(state); s.guests = [at(s, 'radio', 1, 4)]; let day = null; const from = s.clock.day;
    for (let i = 0; i < 12 * DAY && !day; i++) { if (s.clock.shift === 3) s.guests.push(at(s, 'raid', 1, 17)); if (s.group && s.clock.cycle >= s.group.since + 3) { g.choose(turnAway(s)); touch(s); } g.runParts(1); still(s); s.flags.groupAt = s.clock.day; if (s.group?.from === 'radio') day = s.clock.day; }
    must(day && day - from <= 5, `whoever was asked by radio stood at the Gate ${day ? `after ${day - from} days` : 'never'}`); }
  // Any mixture, with somebody at the Gate or not, and nobody is let in: a day that is said is the day.
  let said = 0, after = 0;
  for (let k = 0; k < 60; k++) {
    const [g, s] = quiet(state), FROM = ['raid', 'radio', 'train']; for (const x of s.silo.floors) x.asleep = 0; g.runParts(k % DAY); still(s); s.group = null; s.guests = [0, 1, 2].slice(0, 1 + (k % 3)).map((i) => at(s, FROM[(k + i * (1 + (k % 2))) % 3], [-3, 0, 1, 2, 4][(k * 7 + i * 3) % 5], [17, 4, 6][i]));
    s.stores.scrap = 0; for (const x of rooms(s, 'residences')) x.rank = 1; s.flags.groupAt = 1e6; const told = new Map();
    for (let i = 0; i < 12 * DAY && s.guests.length; i++) {
      for (const x of s.guests) { const day = guests.gateOn(touch(s), x); if (day == null) after++; else { said++; if (!told.has(x.id)) told.set(x.id, []); told.get(x.id).push(day); } }
      for (const x of nextThings(s).filter((y) => y.kind === 'group')) { const who = s.guests.find((y) => x.text.includes(rivals.known(s).find((z) => z.id === y.silo)?.name || SILOS.find((z) => z.id === y.silo).name)); if (who) must(guests.gateOn(s, who) === who.at, `${k}: Today says ${x.text}, and others go first`); }
      const had = s.guests.map((x) => x.id); g.runParts(1); still(s); s.flags.groupAt = 1e6;
      const [in_] = had.filter((id) => !s.guests.some((x) => x.id === id)); if (in_) for (const day of told.get(in_) || []) must(day === s.clock.day, `${k}: ${in_} was to be at the Gate on day ${day}, and it is day ${s.clock.day}`);
    }
  }
  must(said > 60 && after > 60, `said ${said} times, and ${after} times not`);
  none(wrong, 'whoever has waited longest goes first once they are more than a day late; and the day that is said is the day they stand there');
}

/** Free beds that are kept for others are not said to be none. */
function whoseBeds(olds) {
  const { wrong, must } = list(), [, s] = quiet(olds.at(-1).state), free = reckon(s).freeBeds + 0, says = () => guests.bedsFor(touch(s), 8); if (!must(free > 12, `only ${free} beds`)) return;
  must(says().beds === 8 && !says().kept && !says().noBeds, JSON.stringify(says()));
  s.guests = [{ id: 'x', from: 'radio', silo: 4, count: guests.bedsFor(s, 1e4).beds, at: s.clock.day + 1 }]; must(!says().beds && says().kept && says().noBeds === 'The free beds are for those who are on their way. These would wait 2 days at the Gate, and then go home.', says().noBeds);
  { const t = again(s).state; delete t.guests[0].at; must(guests.gateOn(t, t.guests[0]) === null, 'without a day there is no answer, but it does answer'); }
  s.guests[0].count -= 5; must(says().beds === 5 && /^There are beds for 5 of them, and the rest are for those who are on their way\. The others would wait 2 days/.test(says().noBeds), says().noBeds);
  s.guests = []; for (const x of rooms(s, 'residences')) x.rank = 1; touch(s); if (reckon(s).freeBeds <= 0 && !emptyLevels(s).length) must(!says().kept && /^There is no free bed for them\. They would wait/.test(says().noBeds), says().noBeds);
  none(wrong, 'where the free beds are for those who are on their way that is said, and not that there are none');
}

/** Scrap they took from us comes home once: with whoever takes their silo, or from them once they are friends. */
function whatTheyHold(olds) {
  const { wrong, must } = list(), { state } = olds.at(-1);
  for (const late of [0, 30]) { const [g, s] = withSquad(state, { 16: { met: true, holds: 117 } }); s.won.autoguns = 1; touch(s); const paid = [], news = [], real = g.store.dispatch.bind(g.store); g.store.dispatch = (a) => { if (a.type === 'STORES' && a.add?.scrap >= 100) paid.push(a.add.scrap); if (a.type === 'JOT' && a.kind === 'home') news.push(a.text); return real(a); };
    const a = outside.send(s, fights.squadsHome(s).map((q) => q.id), { silo: 16, take: true }); if (!must(a.ok && a.brings.scrap === 117, `${a.why} ${JSON.stringify(a.brings)}`)) continue;
    g.choose(a); s.silos[16].holds += late; won(g); must(paid.filter((n) => n === 117 + late).length === 1 && s.silos[16].holds === 0 && s.silos[16].taken, `${paid} came home, and they hold ${s.silos[16].holds}`);
    must(news.length === 1 && new RegExp(`home with ${117 + late} scrap\\. Gallow Deep is yours\\.$`).test(news[0]), news.join(' ')); paid.length = 0; g.runParts(2 * DAY); must(!paid.includes(117 + late), 'and it comes a second time'); }
  // Robbed and not taken: they bring what was to be had when they set out, and what was taken from us since is still there.
  { const [g, s] = withSquad(state, { 16: { met: true, holds: 50 } }); s.won.autoguns = 1; touch(s); const a = outside.send(s, fights.squadsHome(s).map((q) => q.id), { silo: 16 }), had = a.brings.scrap; g.choose(a); s.silos[16].holds += 316; won(g); const line = s.diary.flatMap((d) => d.news).findLast((n) => n.kind === 'home').text; must(line.includes(`${had} scrap`) && s.silos[16].holds === 316, `${line} They hold ${s.silos[16].holds}`); }
  { const [g, s] = withSquad(state, { 16: { met: true, wins: 1 } }); s.won.autoguns = 1; touch(s); const a = outside.send(s, fights.squadsHome(s).map((q) => q.id), { silo: 16, take: true }); g.choose(a); won(g); const line = s.diary.flatMap((d) => d.news).findLast((n) => n.kind === 'home').text; must(/ are home\. Gallow Deep is yours\.$/.test(line), line); }
  { const [, s] = quiet(state, { 19: { met: true, holds: 578, liking: 30, stance: 'wary' } }), back = () => rivals.day(touch(s)); must(!back().actions.some((x) => x.id === 19 && 'holds' in x.patch), 'they send it back, and are no friends');
    Object.assign(s.silos[19], { stance: 'friend', liking: 60 }); const a = back(), of = a.actions.filter((x) => x.type === 'STORES' && x.add.scrap === 578); must(of.length === 1 && a.news.filter((n) => n.text === 'Ferrous sent back the 578 scrap they took from you.').length === 1, JSON.stringify(a.news)); apply(s, a.actions); must(s.silos[19].holds === 0 && !back().news.some((n) => /sent back/.test(n.text)), 'and once more'); for (const n of a.news) for (const b of badWords(n.text)) must(false, b); }
  none(wrong, 'scrap others took comes back once, when their silo is taken or when they become friends');
}

/** They come home in a morning, or by train in an evening, and never at an hour at which nobody comes home. */
function homeInTheMorning(olds) {
  const { wrong, must } = list();
  for (let shift = 0; shift < DAY; shift++) for (const late of [0, 1, 2]) {
    const [g, s] = withSquad(olds.at(-1).state, { 17: { met: true } }); for (let i = 0; i < shift; i++) { g.runParts(1); still(s); } if (s.group) g.choose(turnAway(s));
    const [q] = fights.squadsHome(s); if (!must(q, 'no squad')) continue; const { day } = s.clock, trip = { id: 900 + shift, squads: [q.id], who: q.who, silo: null, place: 'near', left: day - 2, fightDay: day - 1 - late, back: day - late, fought: true, won: true, scrap: 10, guests: 0, treasure: null, joins: 0, pages: 0 };
    s.trips = [trip]; for (const id of q.who) s.people[id].out = trip.id; touch(s); const said = outside.homeAt(s, trip); // as one of the last version: its day is today, or was
    for (let i = 0; i < 3 * DAY && s.trips.length; i++) { must(outside.homeAt(s, trip) === said, `in part ${s.clock.shift} it is another hour`); g.runParts(1); still(s); }
    must(s.clock.cycle === said && said % DAY === 0, `${late} days late, asked in part ${shift}: home in ${s.clock.cycle}, and ${said} was said`);
  }
  none(wrong, 'whoever was to be home today and is not comes in the morning, and that is what is said');
}

/** A fight far away can be watched for the whole time, also by train and at any speed; and the clock never gets past the hour they have to be home. */
function theWholeWait(olds) {
  const { wrong, must } = list(), { waitsMs } = BAL.fight, STEP = 50;
  for (const train of [false, true]) for (const speed of [1, 3, 8]) for (const how of ['left alone', 'a page is open', 'watched']) {
    const [g, s] = withSquad(olds.at(-1).state, { 17: { met: true } }); if (train) { staffed(s, 'station'); must(guests.trainRuns(s), 'no train'); } const at = `${train ? 'by train' : 'on foot'} at ${speed}, ${how}`;
    g.choose(outside.send(s, fights.squadsHome(s).map((q) => q.id), { silo: 17 })); for (let i = 0; i < 2 * DAY && !s.fight; i++) { g.runParts(1); still(s); } if (!must(s.fight?.quiet, `${at}: no fight`)) continue;
    const { loop } = g, by = outside.overBy(s), { trip } = s.fight, kept = JSON.stringify(s); let ms = 0, now = 0; const go = (n) => { for (let i = 0; i < n && s.fight?.quiet; i++) loop.frame(now += STEP); };
    loop.running = true; loop.schedule = () => {}; loop.lastFrameTs = 0; loop.setSpeed(speed);
    go(40); ms += 40 * STEP; if (how === 'a page is open') { loop.hold('sheet', true); go(600); loop.hold('sheet', false); }
    while (s.fight?.quiet && ms < 3 * waitsMs) { go(1); ms += STEP; must(s.clock.tick < by, `${at}: the clock is at ${s.clock.tick}, and they have to be home at ${by}`); if (how === 'watched' && ms >= waitsMs - 1000) { apply(s, [{ type: 'FIGHT', fight: { quiet: false, until: null }, merge: true }]); g.wait(0); } }
    if (how === 'watched') { must(ms <= waitsMs && !loop.holders.has('far'), `${at}: it is being watched, and the clock is held by ${[...loop.holders]}`); fight(g); g.holdIfWaiting(); } else must(Math.abs(ms - waitsMs) <= 2 * STEP, `${at}: it waited ${ms} ms`);
    must(!loop.held, `${at}: the clock is still held by ${[...loop.holders]}`); for (let i = 0; i < 6000 && s.trips.length; i++) { loop.frame(now += STEP); if (s.fight) { fight(g); g.holdIfWaiting(); } } must(!s.trips.some((t) => t.id === trip), `${at}: they are not home`);
    // Another silo is opened, and by chance the fight that waits there has the same number.
    if (how === 'left alone') { g.reset(JSON.parse(kept)); ms = 0; now += STEP; loop.lastFrameTs = now; while (g.state.fight?.quiet && ms < 3 * waitsMs) { loop.frame(now += STEP); ms += STEP; } must(Math.abs(ms - waitsMs) <= 2 * STEP, `${at}, and another silo is opened: it waited ${ms} ms`); }
    loop.running = false;
  }
  none(wrong, `a fight far away waits the whole ${waitsMs / 1000} seconds at any speed, by train as well, and the clock stands before it gets too late for them`);
}

/** Words that are true: the title, a level where strangers live, and people who slept below. */
function whatIsSaid(olds) {
  const { wrong, must } = list(), [g, s] = withSquad(olds.at(-1).state, { 17: { met: true } }); must(outside.fightNow(s) === null, 'there is no fight');
  g.choose(outside.send(s, fights.squadsHome(s).map((q) => q.id), { silo: 17 })); for (let i = 0; i < 2 * DAY && !s.fight; i++) { g.runParts(1); still(s); } const name = s.squads[s.trips[0].squads[0]].name;
  must(/^(The .*|Your squads) are at Hollis$/.test(outside.fightNow(s)) && (s.trips[0].squads.length > 2 || outside.fightNow(s).includes(name)), outside.fightNow(s)); must(outside.fightNow({ ...s, fight: { ...s.fight, where: 'door', trip: undefined } }) === 'Raiders are at the Gate', 'the title does not say who is at the Gate');
  // A level where strangers live, while everybody looks elsewhere.
  const n = 40; s.silo.floors[n - 1].lodgers = { id: 'squatters', count: 9, strength: 5, story: 'x' }; touch(s); must(thieves.clear(s, n).why === 'Your squads are in a fight. Wait until it is over.', thieves.clear(s, n).why); s.silo.floors[n - 1].lodgers = null; touch(s); must(thieves.clear(s, n).why === 'There is nobody there.', thieves.clear(s, n).why);
  // Where they had been is where they come from.
  for (const [group, says] of [[{ from: 'asleep', floor: 20, silo: null }, 'from level 20'], [{ from: 'radio', floor: 0, silo: 4 }, 'from Brackwater'], [{ from: 'outside', floor: 0, silo: null }, 'at the Gate']]) {
    const [h, t] = quiet(olds.at(-1).state); t.silo.floors.forEach((f) => { f.asleep = 0; }); apply(t, [{ type: 'GROUP', group: { id: 1, ...group, since: t.clock.cycle - 1, until: t.clock.cycle + 8, people: makeGroup(t, streamFor(3, 'x'), 6) } }]); for (const x of rooms(t, 'park').slice(0, 3)) staffed(t, 'residences', 3, x.floor); touch(t);
    const a = groups(t), text = a?.news?.[0]?.text; if (reckon(t).freeBeds >= 6 && /moved in/.test(text || '')) must(text === `The 6 people ${says} have moved in.`, text); else must(false, `they did not move in: ${text}, ${reckon(t).freeBeds} beds`); must(h.state === t);
  }
  // Nobody would get off the train: so it is nothing to wait for.
  { const [, t] = quiet(olds.at(-1).state, { 8: { met: true, stance: 'friend', liking: 60 } }); staffed(t, 'station'); apply(t, guests.lineTo(touch(t), 8).actions); const says = () => nextThings(touch(t)).some((x) => x.kind === 'train'); must(says(), 'nobody says when the train comes');
    t.silos[8].gone = 1e4; must(!says(), 'the train is announced, and nobody there would come'); t.silos[8].gone = 0; t.guests = [{ id: 'x', from: 'raid', silo: 17, count: BAL.people.full, at: t.clock.day + 5 }]; must(!guests.peopleBy(touch(t)) && !says(), 'the train is announced in a silo that is full'); }
  none(wrong, 'the title says where there is a fight now, a level with strangers why it cannot be fought for, people from below are said to come from there, and a train nobody gets off is not announced');
}

function whatWouldHelp(olds) {
  const { wrong, must } = list(); let seen = 0;
  for (const { state } of olds) for (const stock of [0, 1e5]) {
    const [, s] = quiet(state, Object.fromEntries(SILOS.map((x) => [x.id, { met: true }]))); s.stores.scrap = stock; touch(s);
    for (const { id, name } of SILOS) {
      const now = allOf(s, id, false), all = whatHelpsThere(s, id); if (!now) continue; must(now.tone !== 'good' || !all.length, `${name}: it is good already`);
      for (const x of all) { seen++; must(x.share > now.share && x.what && x.text && !['spot', 'door', 'mend'].includes(x.act.kind) && x.short === x.cost > stock, `${name}: ${JSON.stringify(x)}`); for (const b of badWords(`${x.what}. ${x.text}`)) must(false, b); }
    }
  }
  must(seen > 10, `only ${seen} seen`);
  return none(wrong, `what would help at the door of another silo makes the bar fuller, and is nothing that stays at home (${seen} of them)`);
}

if (isMain(import.meta.url)) {
  const olds = ages([5, 6, 7], [32]);
  asking(olds);
  whoCanBeAsked(olds);
  whatItCosts(olds);
  theTrain(olds);
  whatIsOurs(olds);
  whoIsNext(olds);
  whoseBeds(olds);
  whatTheyHold(olds);
  homeInTheMorning(olds);
  theWholeWait(olds);
  whatIsSaid(olds);
  whatWouldHelp(olds);
  finish();
}
