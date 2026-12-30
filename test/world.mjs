/**
 * world.mjs: the other silos. A squad that goes to one brings home what their page
 * says, nothing else and nothing less; what it is good for here; the people who
 * would rather live here, by squad, by radio and by train; and being liked.
 *
 *   node test/world.mjs
 *
 * And then players who do whatever comes to mind out there, for weeks, on several
 * silos, with every rule about it looked at after each part of each day.
 */
import { BAL, TIME } from '../src/config/balance.js';
import { Rng } from '../src/core/rng.js';
import { getRoom, CHOICES } from '../src/data/rooms.js';
import { PUSH, guardsFor } from '../src/data/enemies.js';
import { TREASURES, getTreasure, SETS } from '../src/data/treasures.js';
import { SILOS } from '../src/data/silos.js';
import { apply } from '../src/core/reducers.js';
import { on } from '../src/core/events.js';
import { reckon, roomOn, canCome, emptyLevels, placesIn, isRunning } from '../src/sim/reckon.js';
import { everybody, canWork, makeGroup } from '../src/sim/people.js';
import { streamFor } from '../src/core/rng.js';
import { findHomes } from '../src/sim/homes.js';
import { waiting, welcome, turnAway, groups, nobodyComes } from '../src/sim/groups.js';
import { comforts, wants } from '../src/sim/comfort.js';
import * as build from '../src/sim/build.js';
import * as fights from '../src/sim/fights.js';
import * as outside from '../src/sim/outside.js';
import * as treasure from '../src/sim/treasure.js';
import * as guests from '../src/sim/guests.js';
import * as rivals from '../src/sim/rivals.js';
import * as gate from '../src/sim/gate.js';
import * as gear from '../src/sim/gear.js';
import * as thieves from '../src/sim/thieves.js';
import { carryOut } from '../src/sim/helps.js';
import { placing, wouldGuard } from '../src/sim/placing.js';
import { opened } from '../src/sim/guide.js';
import { says, everywhere } from '../src/sim/talk.js';
import { nextThings } from '../src/sim/lives.js';
import { KINDS, newSilo, begin, play, again, ages, fight } from './sensible.mjs';
import { checkState, badWords, touch } from './rules.mjs';
import { ok, none, finish, isMain } from './harness.mjs';

const DAY = TIME.cyclesPerDay, O = BAL.outside, V = BAL.silos;
const rooms = (s, type = null) => Object.values(s.silo.rooms).filter((r) => !type || r.type === type);
const count = (s) => Object.keys(s.people).length;
const list = () => { const wrong = []; return { wrong, must: (is, what) => { if (!is) wrong.push(what); return is; } }; };
/** Nobody at the Gate, nothing asked, and no raid: only what is tried here. */
const calm = (s) => { if (s.group) apply(s, [{ type: 'GROUP', group: null }]); s.raids.coming = null; s.raids.next = 1e6; s.door = null; s.questions.open = null; s.flags.groupAt = s.clock.day; return touch(s); };
const run = (g, parts) => { for (let i = 0; i < parts; i++) { g.runParts(1); if (g.state.fight && !g.state.fight.quiet) fight(g); calm(g.state); } return g; };
function put(s, n, type, rank = 1) { apply(s, [{ type: 'BUILD', floor: n, to: type, until: 0 }, { type: 'ROOM', id: String(n), patch: { busyUntil: 0, was: null, fresh: false, paid: 0, rank } }]); return roomOn(touch(s), n); }
/** A place with somebody in every job. */
function staffed(s, n, type, rank = 1) { const x = put(s, n, type, rank); for (const p of everybody(s).filter((q) => canWork(q) && !q.out && !q.pin && s.silo.rooms[q.room]?.type !== 'barracks').slice(0, placesIn(x))) apply(s, [{ type: 'PLACE', who: p.id, room: x.id, pin: true }]); return roomOn(touch(s), n); }
/** A silo that everybody is known to and nobody was robbed by, with a squad that is as strong as it is told. */
function ready(state, stars = 5) {
  const g = again(state), s = calm(g.state);
  for (const p of everybody(s)) p.out = null; // whoever was on their way is back
  for (const x of rooms(s)) if (getRoom(x.type).opens) put(s, x.floor, 'park');
  while (rooms(s, 'barracks').length < 2) put(s, emptyLevels(s)[0] ?? rooms(s, 'recycling')[0].floor, 'barracks', 3);
  for (const x of rooms(s, 'barracks').slice(0, 2)) { staffed(s, x.floor, 'barracks', 3); for (const id of roomOn(s, x.floor).staff) if (!s.people[id].legend) Object.assign(s.people[id], { stars, learned: 0 }); }
  for (const m of SILOS) Object.assign(s.silos[m.id], { met: true, taken: false, stance: 'wary', liking: 0, robbed: 0, beaten: 0, wins: 0, gifted: 0, asked: 0, holds: 0, gone: 0 });
  for (const q of Object.values(s.squads)) Object.assign(q, { gun: null, wear: null });
  Object.assign(s, { won: {}, sets: Object.fromEntries(SETS.map((x) => [x, 0])), making: null, trips: [], guests: [], line: null, study: null, pages: 0 }); s.stores.scrap = 1e5; s.questions.later = []; // and nobody's cousin is on the way
  return [g, touch(s)];
}
/** Enough to eat and drink, so that somebody comes at all: three Farms and two Water Plants of the best kind, deep down where nobody has been yet. */
function feed(s) {
  for (const [i, type] of ['hydroponics', 'hydroponics', 'hydroponics', 'water_reclaimer', 'water_reclaimer', 'generator_hall'].entries()) { for (const f of s.silo.floors) if (f.n <= 96) Object.assign(f, { open: true, asleep: 0, lodgers: null, thief: null }); staffed(s, 91 + i, type, 3); }
  s.short = { food: 0, water: 0 }; return touch(s);
}
const home = (s) => fights.squadsHome(s).map((q) => q.id);
/** Days pass until everybody is home. What they were seen doing on the way. */
function away(g, days = 5) {
  const s = g.state, seen = { stopped: false, quiet: 0, back: null };
  for (let i = 0; i < days * DAY && !seen.back; i++) { run(g, 1); if (s.fight) seen.quiet++; if (s.wait) seen.stopped = true; if (!s.trips.length) seen.back = [s.clock.day, s.clock.shift]; }
  return seen;
}

// ------------------------------------------------------------------- a trip ---

function trips(olds) {
  const { wrong, must } = list(); let won = 0, lost = 0;
  for (const { state, seed, day } of olds) for (const [k, silo] of SILOS.entries()) for (const stars of [1, 5]) {
    const [g, s] = ready(state, stars), name = `seed ${seed} day ${day}, ${silo.name} with ${stars} stars`; s.nextTrip = 50 + k * 7; s.silos[silo.id].holds = k * 10; s.stats.most = Math.max(120, s.stats.most); touch(s);
    if (stars === 5) s.silos[silo.id].beaten = s.clock.day; // they lost at our Gate today, so half of their guards are left
    const ids = home(s), says = treasure.brings(s, silo.id), a = outside.send(s, ids, { silo: silo.id }), trip = a.actions[0]?.trip;
    if (!must(a.ok && a.days === O.days && a.cost === 0, `${name}: ${a.why}`)) continue;
    must(says.treasure === silo.treasure && says.scrap >= O.haul * count(s) - 3 + k * 10 && says.guests >= V.guests.least && says.guests <= V.guests.most, `${name}: ${JSON.stringify(says)}`);
    must(['treasure', 'scrap', 'guests'].every((x) => trip[x] === says[x]), `${name}: it goes out with ${trip.treasure} ${trip.scrap} ${trip.guests}, and the page says ${says.words}`);
    const from = s.clock.day; g.choose(a);
    must(trip.who.every((id) => s.people[id].out === trip.id) && s.silos[silo.id].robbed === trip.left && s.silos[silo.id].stance === 'enemy', `${name}: they set out, and are at home`);
    must(!outside.send(s, home(s), { silo: SILOS[(k + 1) % SILOS.length].id }).ok, `${name}: a second raid outside at once`);
    must(ids.every((id) => trip.squads.includes(id) ? !build.build(s, Number(s.people[fights.squads(s).find((q) => q.id === id).who[0]]?.room ?? 0), 'park').ok : true), `${name}: their Barracks could be taken away`);
    let paid = 0, prize = null, group = null;
    const real = g.store.dispatch.bind(g.store); g.store.dispatch = (x) => { if (x.type === 'STORES' && x.add?.scrap === trip.scrap) paid++; if (x.type === 'WON') prize = x.id; if (x.type === 'GROUP' && x.group?.from === 'raid') group = x.group; return real(x); };
    const t = away(g), beat = s.silos[silo.id].wins > 0;
    must(!t.stopped, `${name}: the clock stood still for a fight far away`); must(t.back?.[0] === trip.back && trip.back - from <= O.days + 1, `${name}: home on day ${t.back}, and it was to be day ${trip.back}`);
    must(everybody(s).every((p) => p.out == null), `${name}: somebody is still outside`);
    if (beat) {
      won++; run(g, 1); must(paid === 1 && prize === trip.treasure && s.won[silo.treasure] && s.silos[silo.id].holds === 0, `${name}: won, and home came ${prize}, ${paid} times the scrap`);
      for (let i = 0; i < 2 * DAY && !group; i++) { g.runParts(1); if (s.fight) fight(g); s.raids.coming = null; s.questions.open = null; touch(s); }
      must(group?.silo === silo.id && group.people.length === Math.min(trip.guests, BAL.people.full - count(s)) && group.people.every((p) => p.came === silo.id), `${name}: ${group?.people.length} came with them, and it was to be ${trip.guests}`);
      must(silo.shows.every((id) => s.silos[id].met), `${name}: nobody was shown the way`);
      must(s.pages === (silo.treasure.startsWith('page') ? 1 : 0), `${name}: ${s.pages} pages`);
    } else { lost++; must(!paid && !prize && !group, `${name}: lost, and home came ${prize}`); }
    must(outside.watching(s, silo.id) === trip.left + O.wary && !outside.send(s, home(s), { silo: silo.id }).ok, `${name}: they do not watch their door`);
    for (const x of checkState(s).filter((y) => !/nothing to do, and jobs open/.test(y))) must(false, `${name}: ${x}`);
  }
  ok(won > 5 && lost > 5, 'some trips are won and some are lost', `${won} and ${lost}`);
  none(wrong, 'a trip takes two days and brings home what their page says: the treasure, the scrap and the people, or nothing at all; and the clock never waits for it');

  // As often as the bar says.
  const often = list(), { state } = olds.at(-1);
  for (const push of ['hard', 'steady', 'cover']) for (const silo of [2, 9, 5]) {
    const [, s] = ready(state, 3), ids = home(s), o = outside.odds(s, ids, silo, false, push), a = outside.send(s, ids, { silo, push }), trip = a.actions[0].trip; let n = 0;
    for (let i = 0; i < 300; i++) n += fights.resolve(s, { id: 9000 + i, where: 'silo', place: 'silo', who: trip.who, trip: trip.id, from: silo, take: false, enemy: { id: trip.enemy, count: 9, strength: trip.strength } }, push).won;
    often.must(Math.abs(n / 300 - o.share) < 0.09, `${push} at ${silo}: ${n} of 300 won, and the bar says ${o.share.toFixed(2)}`);
    often.must(o.words && o.why.length <= 4 && trip.push === push, `${push} at ${silo}: ${o.words} ${JSON.stringify(o.why)}`);
  }
  none(often.wrong, 'and it is won as often as the bar says, however hard they push');
}

/** Saved at every step, and opened again, a trip goes on where it was. Whoever wants to watch the fight can. */
function onTheWay(olds) {
  const { wrong, must } = list(), [g, s] = ready(olds.at(-1).state); s.silos[17].beaten = s.clock.day; let two = again(touch(s));
  for (const x of [g, two]) x.choose(outside.send(x.state, home(x.state), { silo: 17 }));
  for (let i = 0; i < 4 * DAY; i++) {
    run(g, 1); run(two, 1); two = again(two.state); calm(two.state);
    if (s.fight) must(s.fight.quiet && s.fight.until > s.clock.tick && s.fight.push === PUSH, 'the fight far away does not wait to be watched');
    const [a, b] = [g, two].map((x) => { const { rev, ...rest } = JSON.parse(JSON.stringify(x.state)); return JSON.stringify(rest); });
    if (!must(a === b, `part ${i}: it is another silo after a save`)) break;
  }
  must(!s.trips.length && s.won.rifles, 'they did not come home');
  // Watched, it is the same fight, with the same end.
  const [h, t] = ready(olds.at(-1).state); h.choose(outside.send(t, home(t), { silo: 17, push: 'hard' })); while (!t.fight) h.runParts(1);
  const f = structuredClone(t.fight), alone = fights.resolve(t, f, f.push); h.choose({ ok: true, actions: [{ type: 'WAIT', for: 'fight' }, { type: 'FIGHT', fight: { ...t.fight, quiet: false } }] });
  must(f.push === 'hard' && JSON.stringify(fights.resolve(t, t.fight, 'hard')) === JSON.stringify(alone), 'watched, it is another fight');
  none(wrong, 'saved anywhere on the way it is the same trip, and the same fight watched or not');
}

/** No more go than can fight, whichever are asked, and whoever does not go is at the Gate. */
function whoGoes(olds) {
  const { wrong, must } = list(), [, s] = ready(olds.at(-1).state, 3), most = BAL.fight.most;
  while (rooms(s, 'barracks').length < 4) staffed(s, emptyLevels(s)[0] ?? rooms(s, 'recycling')[0].floor, 'barracks', 3);
  const all = fights.squads(touch(s)), ids = all.map((q) => q.id), size = (list) => list.reduce((n, id) => n + all.find((q) => q.id === id).who.length, 0); must(size(ids) > most, `only ${size(ids)} fighters, so nothing is tried here`);
  for (let i = 1; i < 2 ** ids.length; i++) {
    const asked = ids.filter((_, k) => i & (2 ** k)), a = outside.send(s, asked, { silo: 17 }), { trip } = a.actions[0], left = ids.filter((id) => !trip.squads.includes(id)), at = `${asked.join()} asked`;
    must(trip.who.length <= most && trip.squads.every((id) => asked.includes(id)) && trip.who.every((id) => trip.squads.includes(s.people[id].room)), `${at}: ${trip.who.length} of ${trip.squads} go`);
    must(size(asked) > most || trip.who.length === size(asked), `${at}: ${trip.who.length} go, and there is room for all`);
    const t = again(s).state; apply(t, a.actions); must(left.every((id) => fights.squadsHome(touch(t)).some((q) => q.id === id && q.who.length === size([id]))), `${at}: ${left} should be at the Gate`);
    const o = outside.odds(s, asked, 17), f = fights.forecast(t, { where: 'silo', from: 17, who: trip.who, enemy: { id: trip.enemy, strength: trip.strength } }); must(o.share === f.share && o.words === f.words && o.hurt.join() === f.hurt.join(), `${at}: the page says ${o.words} ${o.hurt}, and it is ${f.words} ${f.hurt}`);
  }
  // Picked one after the other, as on the page: whoever is let in there goes.
  const picked = []; for (const id of ids) if (outside.fits(size(picked), all.find((q) => q.id === id))) picked.push(id);
  must(outside.send(s, picked, { silo: 17 }).actions[0].trip.squads.length === picked.length && picked.length < ids.length, `${picked} picked, and ${outside.send(s, picked, { silo: 17 }).actions[0].trip.squads} go`);
  none(wrong, 'no more than can fight go outside, whichever squads are asked: whole ones, and the others are at the Gate; and the page says what would come of just those');
}

/** When they are home is said before they go, and it is true: with a train and without, sent at any time, and with raiders on their way. */
function homeAsSaid(olds) {
  const { wrong, must } = list(), { state } = olds.at(-1); let met = 0, late = 0;
  for (const train of [false, true]) for (let shift = 0; shift < DAY; shift++) for (const raid of [null, 0, 1]) {
    const [g, s] = ready(state); if (train) { feed(s); staffed(s, 90, 'station'); } run(g, shift); if (raid != null) s.raids.coming = { day: s.clock.day + raid, enemy: 'scrappers', strength: 5, count: 3, from: null }; touch(s);
    const at = `${train ? 'by train' : 'on foot'}, sent in part ${shift}${raid == null ? '' : `, raiders ${raid ? 'tomorrow' : 'today'}`}`, evening = raid == null ? 0 : (s.raids.coming.day - 1) * DAY + 2; if (raid != null && evening <= s.clock.cycle) continue;
    const a = outside.send(s, home(s), { silo: 17 }); if (!must(a.ok && guests.trainRuns(s) === train, `${at}: ${a.why}`)) continue;
    g.choose(a); const said = a.home, who = a.actions[0].trip.who; let there = null;
    for (let i = 0; i < 5 * DAY && s.trips.length; i++) {
      must(outside.homeAt(s, s.trips[0]) === said, `${at}: ${outside.homeAt(s, s.trips[0])} in part ${s.clock.cycle}, and ${said} was said`);
      g.runParts(1); if (s.fight && !s.fight.quiet) { there = fights.ourSide(s).who.some((id) => who.includes(id)); fight(g); } if (s.group) apply(s, [{ type: 'GROUP', group: null }]); s.questions.open = null; touch(s);
    }
    must(s.clock.cycle === said, `${at}: home in part ${s.clock.cycle}, and ${said} was said`);
    if (there != null) { must(there === said <= evening, `${at}: home in ${said}, the raid in ${evening}, and they ${there ? 'were' : 'were not'} at the Gate`); if (there) met++; else late++; }
  }
  ok(met && late, 'some are home before the raiders, and some are not', `${met} and ${late}`);
  none(wrong, 'they are home when it was said, by train and on foot, whenever they were sent; and whoever is back by train in the evening stands at the Gate when raiders come');
}

/** With a screen a fight far away waits in real time. */
function waits(olds) {
  const { wrong, must } = list(), { waitsMs } = BAL.fight, heard = [];
  const off = on('news', (n) => heard.push(n));
  for (const train of [false, true]) for (const speed of [1, 4, 8]) {
    const [g, s] = ready(olds.at(-1).state); if (train) { feed(s); staffed(s, 90, 'station'); } heard.length = 0; delete s.flags.far;
    g.choose(outside.send(s, home(s), { silo: 17 })); while (!s.fight) g.runParts(1);
    must(heard.find((n) => n.kind === 'far')?.slow === true, 'the first of all does not ask for a slow clock');
    const { loop } = g, at = `${train ? 'by train' : 'on foot'} at speed ${speed}`, by = outside.overBy(s); let ms = 0; loop.running = true; loop.schedule = () => {}; loop.lastFrameTs = 0;
    loop.setSpeed(0); for (let i = 1; i <= 200; i++) loop.frame(i * 100); must(s.fight?.quiet, `${at}: it was over while the clock stood still`);
    loop.setSpeed(speed); while (s.fight && ms < 60000) { ms += 50; loop.frame(20000 + ms); }
    must(Math.abs(ms - waitsMs) <= 100, `${at}: it waited ${ms} ms, tick ${loop.tick} of ${by}`);
    must(s.clock.tick <= by, `${at}: they should have been home by then`);
    loop.running = false; heard.length = 0; s.trips = []; for (const p of everybody(s)) p.out = null; s.silos[8].robbed = 0; const b = outside.send(touch(s), home(s), { silo: 8 }); g.choose(b); while (!s.fight && s.trips.length) g.runParts(1); must(heard.find((n) => n.kind === 'far')?.slow === false, `${at}: the second one asks for a slow clock too`);
  }
  off(); none(wrong, `a fight far away waits ${waitsMs / 1000} seconds at any speed and by train as well, the clock never gets past the time they are on their way in, and it does not count while the clock stands`);
}

/** What the Armory makes for a squad they have in the morning. */
function forThem(olds) {
  const { wrong, must } = list(), at = (n) => { const [g, s] = ready(olds.at(-1).state); staffed(s, emptyLevels(s)[0] ?? rooms(s, 'recycling')[0].floor, 'armory'); s.won.rifles = 1; return [g, touch(s), fights.squads(s).map((q) => q.id), n]; };
  const news = (s) => s.diary.at(-1).news.filter((n) => n.kind === 'gear').map((n) => n.text).join(' ');
  { const [g, s, [a, b]] = at(1); g.choose(gear.make(s, 'armor', b)); must(s.making.for === b, 'nobody knows whom it is for'); run(g, DAY); must(s.squads[b].wear === 'armor' && !s.squads[a].wear && !s.making && !gear.unclaimed(s).length, `${JSON.stringify(s.squads)}`); must(/^The .* have padded armor now\.$/.test(news(s)), news(s)); }
  { const [g, s, [, b]] = at(1); g.choose(carryOut(s, { kind: 'gear', squad: b, set: 'armor', make: true })); run(g, DAY); must(s.squads[b].wear === 'armor', 'what was offered on the page before a raid never reached them'); }
  { const [g, s, [a]] = at(2); g.choose(gear.make(s, 'armor')); run(g, DAY); const [x] = gear.unclaimed(s); must(!s.squads[a].wear && x?.set === 'armor' && x.n === 1 && x.squad && gear.give(s, x.squad, x.set).ok, `made for nobody: ${JSON.stringify(x)}`); s.sets.bag = 1; for (const q of Object.values(s.squads)) q.wear = 'armor'; must(!gear.unclaimed(touch(s)).length, 'everybody has armor, and a bag is said to be waiting'); }
  { const [g, s, [a]] = at(3); g.choose(gear.make(s, 'rifles', a)); g.choose(outside.send(s, [a], { silo: 17 })); let had = false; while (s.trips.length) { must(s.making && !s.squads[a].gun, 'it was given to somebody who is outside'); had = true; run(g, 1); } run(g, DAY); must(had && (s.squads[a].gun === 'rifles' || !s.squads[a]), `home, and they have ${s.squads[a].gun}`); }
  { const [g, s, [a]] = at(4); g.choose(gear.make(s, 'rifles', a)); s.sets.autoguns = 1; g.choose(gear.give(touch(s), a, 'autoguns')); run(g, DAY); must(s.squads[a].gun === 'autoguns' && gear.free(s, 'rifles') === 1, `a better weapon was taken from them: ${s.squads[a].gun}`); }
  { const [g, s, [a]] = at(5); g.choose(gear.make(s, 'armor', a)); delete s.squads[a]; s.making.for = '999'; run(g, DAY); must(!s.making && s.sets.armor === 1, 'it was made for a squad that is gone, and is lost'); }
  { const [, s, [a]] = at(6), scrap = s.stores.scrap, x = gear.make(s, 'bag', a); apply(s, x.actions); must(s.making.paid === x.cost && scrap - s.stores.scrap === x.cost, 'what was paid is not written down'); for (const r of rooms(s, 'armory')) apply(s, [{ type: 'BUILD', floor: r.floor, to: 'park', until: 0 }, { type: 'ROOM', id: r.id, patch: { was: null, busyUntil: 0 } }]); const d = gear.day(touch(s)); must(d?.actions.some((y) => y.type === 'STORES' && y.add.scrap === x.cost), `no Armory, and ${JSON.stringify(d)}`); }
  none(wrong, 'what is made for a squad they have in the morning, or once they are home; if they have something better or are gone it waits, and that is said');
}

// ------------------------------------------------------------- taking a silo ---

function taking(olds) {
  const { wrong, must } = list(), [g, s] = ready(olds.at(-1).state);
  s.stats.most = O.takeFrom - 1; must(outside.takes(touch(s), 17) && !outside.send(s, home(s), { silo: 17, take: true }).ok, 'a silo can be taken before there are enough people');
  s.stats.most = O.takeFrom; must(outside.takes(touch(s), 17) === 'What they have comes first.', 'a silo can be taken that still has its treasure');
  apply(s, treasure.gain(s, 'rifles')); must(!outside.takes(touch(s), 17), outside.takes(s, 17));
  const [weak, strong] = [false, true].map((take) => outside.odds(s, home(s), 17, take).share); must(strong < weak, 'taking one is not harder than raiding it');
  const a = outside.send(s, home(s), { silo: 17, take: true }), { trip } = a.actions[0]; must(a.ok && trip.strength === Math.round(outside.guards(s, 17) * O.take), `${a.why} ${trip?.strength}`);
  s.flags.brought = { treasure: 'rifles', silo: 17, day: s.clock.day }; trip.strength = 1; g.choose(a); while (s.trips[0] && !s.trips[0].fought) run(g, 1); const m = s.silos[17];
  must(s.flags.brought?.taken && s.flags.brought.silo === 17 && s.flags.brought.squads.join() === trip.squads.join() && s.flags.brought.then?.treasure === 'rifles', `it is won, and nothing waits to be looked at: ${JSON.stringify(s.flags.brought)}`);
  away(g); must(s.diary.some((d) => d.news.some((n) => n.text.endsWith(' are home. Hollis is yours.'))) && !s.diary.at(-1).news.some((n) => n.kind === 'home' && /nothing/.test(n.text)), 'they took a whole silo, and came home with nothing');
  must(m.taken && m.stance === 'taken' && !outside.send(s, home(s), { silo: 17 }).ok && !rivals.gift(s, 17).ok, 'they were beaten, and are not yours');
  const daily = rivals.day(s).actions.find((x) => x.type === 'STORES')?.add.scrap; must(daily === Math.round(count(s) * O.takenGives), `it sends ${daily} scrap a day`);
  // Never more guards than half of whoever lives there.
  for (const x of SILOS) { s.trips = [{ ...trip, silo: x.id, enemy: guardsFor(x.kind), strength: 900, fought: false, fightDay: s.clock.day }]; s.clock.shift = 1; const f = outside.part(touch(s)).actions.find((y) => y.type === 'FIGHT').fight; must(f.enemy.count <= Math.max(2, guests.livesIn(s, x.id) / 2) && f.enemy.strength === 900, `${f.enemy.count} guards of ${x.name}, where ${guests.livesIn(s, x.id)} live`); } s.trips = [];
  // Beaten at our Gate, half of the guards are gone for some days.
  s.silos[8].beaten = s.clock.day; must(outside.guards(touch(s), 8) === Math.round(80 * O.half), 'whoever was beaten at the Gate has all their guards'); s.silos[8].beaten = s.clock.day - O.halfFor - 1; must(outside.guards(touch(s), 8) === 80, 'and never gets them back');
  none(wrong, 'a silo can be taken once there are enough people and nothing is left to fetch, and sends scrap from then on');
}

// ------------------------------------------------------------- what it is good for ---

const OPENS = ['orchard', 'pool', 'laboratory', 'station']; // the four that open a place of the same name
const nicest = (s) => [...comforts(s).homes.values()].reduce((n, h) => n + h.value, 0);

function theTreasures(olds) {
  const { wrong, must } = list(), { state } = olds.at(-1);
  must(SILOS.every((x) => getTreasure(x.treasure)?.silo === x.id) && TREASURES.length === SILOS.length, 'two silos have the same, or something is nowhere');
  const [, s] = ready(state); s.stats.most = 500; for (const type of OPENS) delete s.met[type];
  const spare = (x) => emptyLevels(x)[0] ?? rooms(x, 'park')[0].floor; touch(s);
  for (const type of OPENS) { const a = build.build(s, spare(s), type); must(!build.isOpenTo(s, type) && !a.ok && a.why, `${type} can be built, and nobody has won it`); must(!build.catalogue(s).some((x) => x.type === type && x.open), `${type} is on offer`); }
  must(!wants(s).some((w) => OPENS.includes(w.type)), 'somebody wants what nobody knows of');
  for (const { id, kind, silo } of TREASURES) {
    const x = structuredClone(s); touch(x); must(treasure.has(x, silo) === id, `${id} is not where it should be`);
    const had = nicest(x);
    apply(x, treasure.gain(x, id)); touch(x);
    must(!treasure.has(x, silo) && !treasure.gain(x, id).length, `${id} can be won twice`);
    if (OPENS.includes(id)) must(build.isOpenTo(x, id) && build.build(x, spare(x), id).ok, `${id}: ${build.build(x, spare(x), id).why}`);
    else if (kind === 'set') must(gear.free(x, id) === 1 && gear.give(x, home(x)[0], id).ok, `${id}: nobody can carry it`);
    else if (kind === 'page') must(x.pages === 1, `${id}: ${x.pages} pages`);
    else if (id === 'dogs') must(nicest(x) > had, 'the dogs make nothing nicer');
    else if (id === 'heavy' || id === 'blast') { x.silo.rooms[1].rank = id === 'heavy' ? 2 : 3; if (id === 'blast') x.won.heavy = 1; must(gate.better(touch(x)).ok, `${id}: ${gate.better(x).why}`); }
    else if (id === 'plate') { x.sets.armor = 1; apply(touch(x), gear.give(x, home(x)[0], 'armor').actions); must(gear.gearOf(touch(x), home(x)[0]).shown === 'plate', 'Plate is not worn'); }
    else if (id === 'bags') { x.sets.bag = 1; apply(touch(x), gear.give(x, home(x)[0], 'bag').actions); must(gear.gearOf(touch(x), home(x)[0]).bags, 'the better bags are nowhere'); }
    else must(false, `nothing is known of ${id}`);
  }
  none(wrong, 'everything that can be won is good for something, once, and is not wanted, offered or announced before');
}

/** With a friend, a Laboratory works it out in some days and nobody has to fight. */
function studying(olds) {
  const { wrong, must } = list(), [g, s] = ready(olds.at(-1).state), n = rooms(s, 'laboratory')[0]?.floor ?? emptyLevels(s)[0] ?? rooms(s, 'recycling')[0].floor;
  must(!treasure.study(s, 3).ok, 'without a Laboratory'); staffed(s, n, 'laboratory'); must(!treasure.study(s, 3).ok, 'somebody who is no friend lets you look');
  Object.assign(s.silos[3], { liking: 90, stance: 'friend' }); Object.assign(s.silos[14], { liking: 90, stance: 'friend' }); const a = treasure.study(touch(s), 3); must(a.ok && a.days === BAL.places.laboratory.share[0], a.why);
  const from = s.clock.day; g.choose(a); must(!treasure.study(s, 14).ok, 'two at once'); let when = 0;
  for (let i = 0; i < 9 * DAY && !when; i++) { run(g, 1); if (s.won.magnetic) when = s.clock.day; }
  must(when === from + a.days && s.sets.magnetic === 1 && !s.study && s.silos[3].stance === 'friend', `worked out on day ${when}, ${s.sets.magnetic} sets`);
  none(wrong, 'a Laboratory works out what a friend has, in as many days as it says');
}

// ------------------------------------------------------------------ people ---

function whoComes(olds) {
  const { wrong, must } = list(), [g, s] = ready(olds.at(-1).state), word = guests.mood(s, 17); feed(s);
  must(word === 'Unhappy' && guests.wouldCome(s, 17) > guests.wouldCome(s, 6), `${guests.wouldCome(s, 17)} from an unhappy silo, ${guests.wouldCome(s, 6)} from a happy one`);
  must(guests.wouldCome(s, 6, 'radio') === 0, `${guests.wouldCome(s, 6, 'radio')} would come from a happy silo when asked`);
  const radio = rooms(s, 'radio_room')[0]?.floor ?? rooms(s, 'recycling')[0].floor; for (const x of rooms(s, 'radio_room')) for (const id of [...x.staff]) apply(s, [{ type: 'UNPLACE', who: id }]);
  must(!guests.invite(touch(s), 17).ok && !rivals.gift(s, 17).ok, 'people can be asked without a Radio Room'); staffed(s, radio, 'radio_room', 3); must(/Nobody would come/.test(guests.invite(s, 6).why), `Selby: ${guests.invite(s, 6).why}`); must(isRunning(s, roomOn(s, radio)), 'the Radio Room does not run');
  const a = guests.invite(s, 17), n = a.count, gone = s.silos[17].gone; must(a.ok && n >= V.guests.least && n <= V.guests.most, `${a.why} ${n}`); const from = s.clock.day; g.choose(a);
  must(s.silos[17].liking === V.invite.liking && !guests.invite(s, 17).ok && !guests.invite(s, 4).ok, 'they do not mind, or can be asked again at once');
  let group = null; for (let i = 0; i < 4 * DAY && !group; i++) { g.runParts(1); if (s.fight) fight(g); s.raids.coming = null; s.raids.next = 1e6; s.questions.open = null; touch(s); if (s.group?.from === 'radio') group = structuredClone(s.group); else if (s.group) apply(s, [{ type: 'GROUP', group: null }]); }
  must(group?.people.length === n && group.silo === 17 && s.clock.day === from + a.days, `${group?.people.length} came on day ${s.clock.day}, and ${n} were to come on day ${from + a.days}`);
  must(s.silos[17].gone === gone + n && guests.livesIn(s, 17) === 240 - gone - n, `${guests.livesIn(s, 17)} are left there`);
  for (let i = 0; i < 6 && canCome(s) < n; i++) put(s, rooms(s).find((x) => ['recycling', 'park', 'market', 'cafeteria'].includes(x.type)).floor, 'residences', 3);
  const w = welcome(touch(s)), before = count(s); must(w.ok && waiting(s).silo === 17, w.why); g.choose(w); must(count(s) === before + w.who.length && w.who.every((p) => s.people[p.id].came === 17 && /Came from Hollis/.test(s.people[p.id].history.at(-1).text)), 'they are in, and nobody knows from where');
  // The train.
  const st = rooms(s, 'station')[0]?.floor ?? rooms(s, 'recycling')[0]?.floor ?? rooms(s, 'park')[0].floor; apply(s, treasure.gain(s, 'station')); staffed(s, st, 'station'); must(!guests.lineTo(s, 4).ok, 'a train to somebody who is no friend');
  Object.assign(s.silos[4], { liking: 90, stance: 'friend' }); const l = guests.lineTo(touch(s), 4); must(l.ok, l.why); g.choose(l); must(guests.lineRuns(s, 4) && s.line.next === s.clock.day + BAL.places.station.every, JSON.stringify(s.line));
  let came = 0; for (let i = 0; i < 10 * DAY; i++) { s.short = { food: 0, water: 0 }; g.runParts(1); if (s.fight) fight(g); s.raids.coming = null; s.raids.next = 1e6; s.questions.open = null; if (s.group?.from === 'train') { came++; must(s.group.people.length >= BAL.places.station.share[0][0] && s.group.people.length <= BAL.places.station.share[0][1], `${s.group.people.length} got off`); } if (s.group) apply(s, [{ type: 'GROUP', group: null }]); s.flags.groupAt = s.clock.day; touch(s); }
  must(came === 3 || count(s) >= BAL.people.full, `${came} trains in ten days`);
  const t = outside.send(s, home(s), { silo: 4 }); must(t.ok && t.actions[0].trip.back === t.actions[0].trip.left, 'with a train they are not home the same day');
  for (const x of checkState(s).filter((y) => !/nothing to do, and jobs open/.test(y))) must(false, x);
  none(wrong, 'people come from a silo that is less happy, as many as it says and when it says, by radio and by train, and it has so many fewer');
}

/** Being liked, and what a present is good for. */
function liked(olds) {
  const { wrong, must } = list(), [g, s] = ready(olds.at(-1).state); staffed(s, rooms(s, 'radio_room')[0]?.floor ?? rooms(s, 'recycling')[0].floor, 'radio_room', 3);
  delete s.flags.legend_envoy; Object.assign(s.silos[8], { liking: -60, stance: 'enemy', robbed: 0 }); const a = rivals.gift(touch(s), 8); must(a.ok && a.cost === rivals.giftCost(s), a.why); g.choose(a);
  must(s.silos[8].liking >= -60 + V.gift && !rivals.gift(s, 8).ok, `a present made it ${s.silos[8].liking}`);
  must([-41, -40, 0, 39, 40].map(rivals.stanceFor).join() === 'enemy,enemy,wary,wary,friend', 'who is a friend');
  const all = rivals.known(s); must(all.length === SILOS.length && all.every((x) => x.guard > 0 && x.stance), 'a silo is missing');
  for (const m of SILOS) s.silos[m.id].met = false; for (const x of rooms(s, 'radio_room')) for (const id of [...x.staff]) apply(s, [{ type: 'UNPLACE', who: id }]); must(rivals.known(touch(s)).length === 0, 'silos nobody has heard of are on the map');
  none(wrong, 'a present helps once a day, and only silos somebody has heard of are on the map');
}

// ------------------------------------------------------- several things at once ---

const friend = (s, ...ids) => { for (const id of ids) Object.assign(s.silos[id], { met: true, liking: 90, stance: 'friend' }); return touch(s); };
/** What is new in the diary since a day began, and who came to live here from where. */
function listen(g) {
  const out = { news: [], came: {}, sent: {}, won: [], sets: 0 }, real = g.store.dispatch.bind(g.store);
  g.store.dispatch = (a) => {
    if (a?.type === 'JOIN') for (const p of a.people) if (p.came) out.came[p.came] = (out.came[p.came] || 0) + 1;
    if (a?.type === 'WON') out.won.push(a.id);
    if (a?.type === 'SETS') out.sets += a.add || 1;
    if (a?.type === 'JOT') out.news.push({ ...a, day: g.state.clock.day });
    return real(a);
  };
  return out;
}

/** Asked by radio, walking home with a squad, off the train and out of nowhere, all on one evening. */
function oneEvening(olds) {
  const { wrong, must } = list(), [g, s] = ready(olds.at(-1).state); feed(s); friend(s, 8);
  for (let i = 0; i < 9 && canCome(s) < 60; i++) put(s, 100 + i, 'residences', 3);
  for (const f of s.silo.floors) if (f.n < 110) f.open = true;
  const heard = listen(g), gone = Object.fromEntries(SILOS.map((m) => [m.id, s.silos[m.id].gone])), seen = [];
  apply(s, [guests.setOut(s, 'train', 8, 5, 0), guests.setOut(s, 'radio', 17, 7, 0), guests.setOut(s, 'raid', 4, 9, 0)]); s.flags.groupAt = s.clock.day - 9; s.questions.later = []; touch(s); // nor anybody who was promised a bed before
  must(s.silos[8].gone === gone[8] + 5, 'whoever sets out is still at home');
  for (let i = 0; i < 2 * DAY; i++) {
    s.short = { food: 0, water: 0 }; s.moods = [{ n: 30, text: 'x', until: 1e6 }]; s.raids.coming = null; s.raids.next = 1e6; s.questions.open = null; s.door = null; touch(s); g.runParts(1);
    if (s.group) { seen.push([s.group.from, s.group.silo, s.group.people.length]); must(!s.group.people.some((p) => s.people[p.id]), 'somebody is in and at the Gate as well'); const w = welcome(touch(s)); must(w.ok && !w.rest, `${s.group.from}: ${w.why} ${w.rest}`); g.choose(w); }
  }
  must(JSON.stringify(seen.slice(0, 3)) === JSON.stringify([['raid', 4, 9], ['radio', 17, 7], ['train', 8, 5]]), `they came as ${JSON.stringify(seen)}`);
  must(heard.came[4] === 9 && heard.came[17] === 7 && heard.came[8] === 5 && !s.guests.length, `in came ${JSON.stringify(heard.came)}`);
  must(new Set(Object.keys(s.people)).size === count(s) && everybody(s).every((p) => String(p.id) in s.people), 'two people are one');
  // Sent away, or no bed for them in two days: they are at home again.
  for (const end of ['away', 'late']) {
    apply(s, [guests.setOut(s, 'radio', 17, 12, 0)]); touch(s); const had = s.silos[17].gone - 12; apply(s, groups(touch(s)).actions);
    if (end === 'away') { const a = turnAway(touch(s)); must(a.ok && a.home, 'nobody says that they go home'); apply(s, a.actions); must(s.silos[17].gone === had, `${s.silos[17].gone - had} of those who were sent home are nowhere`); } else {
      for (const x of rooms(s, 'residences')) x.rank = 1; touch(s); s.clock.cycle = s.group.until; const w = welcome(s), a = groups(s); apply(s, a.actions); const stayed = 12 - (w.ok ? w.who.length : 0);
      must(s.silos[17].gone === had + 12 - stayed && !s.group && (!stayed || /went home again/.test(a.news[0].text)), `${s.silos[17].gone - had} are gone, and ${12 - stayed} came in: ${a.news[0].text}`);
    }
    touch(s);
  }
  none(wrong, 'people who come by squad, by radio and by train on one evening each stand at the Gate once, in turn, and nobody is lost or let in twice');
}

/** Rob them as often as there is a day: there are always people left, and in the end nobody comes. */
function neverEmpty(olds) {
  const { wrong, must } = list(), [, s] = ready(olds.at(-1).state);
  s.moods = [{ n: 60, text: 'x', until: 1e6 }]; for (const p of everybody(s).slice(40)) if (!p.legend) apply(s, [{ type: 'LEAVE', who: p.id }]); touch(s);
  for (const m of SILOS) {
    let k = 0, n = 0; while ((n = treasure.brings(s, m.id).guests) && k++ < 99) { must(n >= Math.min(V.guests.least, guests.couldLeave(s, m.id)), `${m.name}: ${n}`); apply(s, [guests.setOut(s, 'raid', m.id, n, 0)]); s.guests = []; touch(s); }
    const left = guests.livesIn(s, m.id); must(left >= Math.floor(m.people / 3) && left > 0 && !guests.couldLeave(s, m.id), `${m.name}: ${left} of ${m.people} are left after ${k} raids`);
  }
  none(wrong, 'no silo ever runs out of people: a third of them would never leave');
}

/** The Station and the Laboratory while they are shut, moved, turned into something else, or no friend is left to use them with. */
function shut(olds) {
  const { wrong, must } = list(), fresh = () => { const [g, s] = ready(olds.at(-1).state); feed(s); s.moods = [{ n: 30, text: 'x', until: 1e6 }]; friend(s, 3, 8); for (const f of s.silo.floors) if (f.n < 104) f.open = true; for (const x of rooms(s, 'armory')) put(s, x.floor, 'park'); for (const [n, type] of [[100, 'station'], [101, 'laboratory'], [102, 'armory']]) { if (getRoom(type).opens) apply(s, treasure.gain(s, type)); staffed(s, n, type); } return [g, touch(s)]; };
  const empty = (s, n) => { for (const id of [...roomOn(s, n).staff]) apply(s, [{ type: 'UNPLACE', who: id }]); for (const p of everybody(s)) if (!p.room) p.pin = true; return touch(s); };
  const morning = (s, ...steps) => { s.clock.day++; s.clock.cycle += DAY; touch(s); return steps.map((f) => { const a = f(s); if (a) apply(s, a.actions); touch(s); return a; }); };
  { // the train
    const [, s] = fresh(); apply(s, guests.lineTo(s, 8).actions); touch(s); const { next } = s.line;
    empty(s, 100); morning(s, guests.day); must(s.line?.next === next + 1 && !guests.lineRuns(s, 8), 'it runs without anybody in the Station'); must(!nextThings(s).some((x) => x.kind === 'train'), 'and is announced');
    staffed(s, 100, 'station'); must(nextThings(s).some((x) => x.kind === 'train'), 'nobody says when it comes'); apply(s, [{ type: 'SWAP', a: 100, b: 99 }]); touch(s); must(guests.lineRuns(s, 8), 'moved, it goes nowhere');
    Object.assign(s.silos[8], { liking: -60, stance: 'enemy' }); const [a] = morning(touch(s), guests.day); must(!s.line && a.news.length === 1 && /no friend/.test(a.news[0].text), 'it goes on to an enemy');
    friend(s, 8); apply(s, guests.lineTo(s, 8).actions); const at = rooms(s, 'station')[0].floor; put(s, at, 'park'); const [b] = morning(s, guests.day); must(!s.line && !b?.news?.length, 'with no Station there is a train');
  }
  { // the first one, and when it is empty
    const [, s] = fresh(); apply(s, guests.lineTo(s, 8).actions); s.line.next = s.clock.day + 1; const [a] = morning(s, guests.day); must(/first train/.test(a.news[0].text) && s.moods.some((m) => m.text === 'The first train') && s.guests.length === 1, a.news[0]?.text);
    must(everybody(s).some((p) => says(s, p).some((t) => /train/.test(t))), 'nobody says a word about it'); s.guests = []; s.silos[8].gone = 1e3; let told = 0; for (let i = 0; i < 9; i++) told += morning(s, guests.day)[0]?.news?.length || 0; must(told === 1, `an empty train is told ${told} times`);
  }
  { // the Laboratory, and a squad that is on its way to fetch the same
    const [g, s] = fresh(), won = listen(g); apply(s, treasure.study(s, 3).actions); touch(s); const { ready: at } = s.study; empty(s, 101); morning(s, treasure.day); must(s.study.ready === at + 1, 'it goes on with nobody there'); staffed(s, 101, 'laboratory');
    s.study.ready = s.clock.day + 1; s.silos[3].beaten = s.clock.day; const a = outside.send(touch(s), home(s), { silo: 3 }); must(/friend any more/.test(a.note) && /Laboratory/.test(a.note), a.note); a.actions[0].trip.strength = 1; g.choose(a); must(s.silos[3].stance === 'enemy', 'robbed, and still a friend');
    for (let i = 0; i < 5 * DAY; i++) { run(g, 1); } must(won.won.filter((x) => x === 'magnetic').length === 1 && s.sets.magnetic === 1 && !s.study, `the same thing came ${won.won.filter((x) => x === 'magnetic').length} times, ${s.sets.magnetic} sets, ${JSON.stringify(s.study)}`);
  }
  { // robbed, given presents, a friend again: the Laboratory may look at nothing, as nothing is left
    const [, s] = fresh(); apply(s, treasure.gain(s, 'magnetic')); friend(s, 3); must(!treasure.study(s, 3).ok && treasure.brings(s, 3).treasure === null, 'what is yours already is found out once more');
    Object.assign(s.silos[3], { liking: -60, stance: 'enemy', robbed: s.clock.day - 9 }); const by = rivals.gift(touch(s), 3); staffed(s, 103, 'radio_room', 3); must(!by.ok || by.ok, ''); let n = 0; while (s.silos[3].stance !== 'friend' && n++ < 30) { const a = rivals.gift(touch(s), 3); if (!must(a.ok, a.why)) break; apply(s, a.actions); s.clock.day++; } must(n < 12 && guests.lineTo(touch(s), 3).ok, `a friend again after ${n} gifts: ${guests.lineTo(s, 3).why}`);
  }
  { // the Armory's order
    const [, s] = fresh(), had = () => s.stores.scrap; apply(s, gear.make(s, 'armor').actions); s.making = { set: 'armor', ready: s.clock.day + 1 }; apply(s, [{ type: 'ROOM', id: '102', patch: { wrecked: true } }]); touch(s);
    morning(s, gear.day); must(s.making && !s.sets.armor, 'a wrecked Armory makes armor'); apply(s, [{ type: 'ROOM', id: '102', patch: { wrecked: false } }]); staffed(s, 102, 'armory'); morning(s, gear.day); must(!s.making && s.sets.armor === 1, 'mended, it does not go on');
    apply(s, gear.make(s, 'bag').actions); put(s, 102, 'park'); const before = had(), [a] = morning(s, gear.day); must(!s.making && had() === before + BAL.gear.bag.price && /came back/.test(a.news[0].text), 'an order that nobody will make is not paid back');
  }
  none(wrong, 'a train, a Laboratory and an Armory wait while they are shut, go on when they are open, and end well when they are gone or no friend is left');
}

/** One of them is somebody, now and then, and a cousin comes when they were asked to. */
function whoTheyAre(olds) {
  const { wrong, must } = list(), [, s] = ready(olds.at(-1).state), n = { somebody: 0, all: 0, big: 0 };
  must(everywhere, 'there is a silo nobody can tell of');
  for (let i = 0; i < 60; i++) { const t = structuredClone(s); t.clock.cycle += i * DAY; t.flags.somebody = 1; apply(t, [guests.setOut(t, 'raid', 17, 9, 0)]); const a = groups(touch(t)), g = a.actions.find((x) => x.type === 'GROUP').group; n.all++; if (g.somebody) { n.somebody++; const p = g.people.find((x) => x.id === g.somebody.id); must(p && a.news[0].text.includes(g.somebody.text) && (/all \d+ of them/.test(g.somebody.text) ? ++n.big : p.stars >= 3 && g.somebody.text.includes(p.lastName)), a.news[0].text); } for (const x of badWords(a.news[0].text)) must(false, x); }
  must(n.somebody > 15 && n.somebody < 45 && n.big, JSON.stringify(n));
  { const t = structuredClone(s); delete t.flags.somebody; apply(t, [guests.setOut(t, 'radio', 6, 5, 0)]); must(groups(touch(t)).actions.find((x) => x.type === 'GROUP').group.somebody, 'the first who come are nobody in particular'); }
  // Fetched by a squad: said on the page before it goes, and there when it is home.
  const who = everybody(s).find((p) => canWork(p) && !p.legend), t = structuredClone(s); t.people[who.id].came = 17; t.flags.cousin = { silo: 17, of: who.id, day: t.clock.day }; touch(t);
  const says_ = treasure.brings(t, 17), a = outside.send(t, home(t), { silo: 17 }); must(says_.kin === who.id && /cousin/.test(says_.cousin) && a.actions[0].trip.kin === who.id, JSON.stringify(says_)); must(!treasure.brings(t, 6).cousin, 'their cousin is everywhere');
  apply(t, a.actions); const trip = t.trips[0]; trip.fought = trip.won = true; t.clock.day = trip.back; apply(t, treasure.bringHome(touch(t), trip).actions); must(!t.flags.cousin, 'the cousin comes, and is still asked for'); apply(t, groups(touch(t)).actions); const one = t.group.people.find((p) => p.id === t.group.kin?.id);
  must(one && one.lastName === who.lastName && t.group.people.length === says_.guests, `${JSON.stringify(t.group.kin)}, ${t.group.people.length} of ${says_.guests}`); put(t, 99, 'residences', 3); t.silo.floors[98].open = true; const w = welcome(touch(t)); apply(t, w.actions); must(t.people[one.id]?.bonds[who.id] === 'friend' && t.people[who.id].history.at(-1).text.includes(one.firstName), 'they do not know each other');
  { const u = structuredClone(s); u.people[who.id].came = 17; u.flags.cousin = { silo: 17, of: who.id }; u.stats.most = 500; u.won.rifles = 1; touch(u); const b = outside.send(u, home(u), { silo: 17, take: true }); must(b.ok && b.actions[0].trip.guests === 1 && b.actions[0].trip.kin === who.id, `taken, and the cousin stays there: ${b.why} ${b.actions[0]?.trip.guests}`); }
  // And the Gate says no when there is no bed, before anybody goes.
  const full = structuredClone(s); for (const x of rooms(full, 'residences')) x.rank = 1; touch(full); const beds = treasure.brings(full, 17); must(beds.beds === Math.max(0, Math.min(beds.guests, canCome(full))) && (beds.beds < beds.guests) === !!beds.noBeds && !badWords(beds.noBeds).length, JSON.stringify(beds));
  none(wrong, `one of them is somebody now and then (${n.somebody} times of ${n.all}, ${n.big} of them a family), and a cousin who is asked for comes`);
}

/** Where a Sheriff goes is the whole choice: what is said before is what raiders do then. */
function theSheriff(olds) {
  const { wrong, must } = list(); let better = 0;
  for (const { state } of olds) for (const n of [...new Set(rooms(ready(state)[1]).map((x) => x.floor))].filter((k) => k > 1)) {
    const [, s] = ready(state); for (const x of rooms(s, 'sheriff')) put(s, x.floor, 'park');
    const type = roomOn(s, n).type; if (['residences', 'barracks', 'hydroponics', 'water_reclaimer', 'generator_hall', 'recycling'].includes(type)) continue; // Farms and the like, and a Scrapyard, change what is the last of its kind, and raiders leave the last one alone
    const would = wouldGuard(s, n), text = placing(s, n, 'sheriff'); staffed(s, n, 'sheriff'); if (!isRunning(s, roomOn(s, n))) continue; const p = fights.path(s);
    must(p.stop === n && p.every((k) => k < n), `on level ${n} raiders get to ${p}`); must(p.every((k) => would.front.includes(k)) && !would.behind.some((k) => p.includes(k)), `on level ${n}: ${would.front} was said, and it is ${p}`); for (const x of badWords(text.text)) must(false, x); if (would.behind.length) better++;
  }
  must(better > 1, `${better} levels where one would help`); // raiders only ever get to the first ones, so there are not many
  const [, s] = ready(olds.at(-1).state); for (const x of rooms(s, 'sheriff')) put(s, x.floor, 'park'); for (const f of s.silo.floors) if (f.n < 100) f.open = true; staffed(s, 80, 'sheriff'); const far = BAL.places.sheriff.reach[roomOn(s, 80).rank - 1];
  for (const n of [80 - far, 80 + far, 81 + far]) if (!roomOn(s, n)) Object.assign(s.silo.floors[n - 1], { thief: 5, thiefSince: s.clock.day - 1, opened: 1 }); touch(s);
  const a = thieves.day(s), caught = a.actions.filter((x) => x.type === 'FLOOR' && x.patch.thief === null).map((x) => x.floor); must(caught.length === 2 && caught.every((n) => Math.abs(n - 80) <= far) && a.news.filter((x) => x.tone === 'good').every((x) => x.who.length === 1 && s.people[x.who[0]].room === '80'), JSON.stringify(a.news));
  // And what the others would mean is said for every one of them, in words.
  for (const { state } of olds) for (const type of ['armory', 'laboratory', 'station', 'radio_room', 'clinic']) { const x = placing(touch(structuredClone(state)), 9, type); if (x) for (const t of [...badWords(x.text), ...(/undefined|NaN/.test(x.text) ? [x.text] : [])]) must(false, `${type}: ${t}`); }
  none(wrong, 'where a Sheriff goes decides what raiders get to, as it was said before, and nobody hides near one for long');
}

/** A Pool is nice for twice as many levels as a Park, an Orchard feeds three quarters of what a Farm does, and people move to where they are. */
function thePlaces() {
  const { wrong, must } = list(), s = begin(newSilo({ seed: 8 })).state; calm(s); s.stats.most = 500; for (const f of s.silo.floors) if (f.n <= 60) f.open = true;
  apply(s, [...treasure.gain(s, 'pool'), ...treasure.gain(s, 'orchard')]); const R = BAL.places.pool.reach;
  put(s, 40, 'pool'); for (const n of [40 - R, 40 + R, 41 + R, 40 + 2 * R]) put(s, n, 'residences');
  const nice = (n) => comforts(touch(s)).homes.get(String(n)).value; must(nice(40 - R) > nice(41 + R) && nice(40 + R) === nice(40 - R) && nice(41 + R) === nice(40 + 2 * R), `${[34, 46, 47, 52].map(nice)}`);
  apply(s, [{ type: 'JOIN', people: makeGroup(s, streamFor(1, 'homes'), 12) }]); apply(touch(s), findHomes(s)?.actions); must(everybody(s).filter((p) => [40 - R, 40 + R].includes(Number(p.home))).length >= 12, 'twelve came, and do not live near the Pool');
  Object.assign(s.silo.rooms[40], { rank: 3, grand: true }); must(nice(40 + 2 * R) === nice(40 + R) && nice(40 + 2 * R) > 0, `Grand, it does not reach ${2 * R} levels`);
  // The same six people on a Farm and in an Orchard.
  const six = everybody(s).filter((p) => canWork(p) && !p.out).slice(0, 6), makes = (type) => { put(s, 58, type); apply(s, six.map((p) => ({ type: 'PLACE', who: p.id, room: '58', pin: true }))); return reckon(touch(s)).makes.get('58'); };
  const [farm, orchard] = [makes('hydroponics'), makes('orchard')]; must(farm > 0 && Math.abs(orchard / farm - BAL.places.orchard.share) < 0.02, `a Farm feeds ${farm}, an Orchard ${orchard}`);
  put(s, 59, 'residences'); const with_ = nice(59); put(s, 58, 'hydroponics'); must(with_ > nice(59), 'an Orchard next door is no nicer than a Farm');
  none(wrong, `a Pool is nice for ${R} levels up and down, and ${2 * R} when it is Grand; an Orchard feeds three quarters of a Farm and is nice to live near; and people move there`);
}

/** What is new is told once, one thing a day, and soon. */
function oneNewThing() {
  const { wrong, must } = list(), told = new Set();
  for (const [seed, kind, days] of [[11, 'sensible', 70], [12, 'sender', 60], [13, 'careless', 60], [14, 'nice', 50]]) {
    const g = newSilo({ seed }), late = {}, heard = listen(g); let last = 0;
    play(g, days, kind, (s) => { // everything that has opened has been told of some days later
      for (const t of CHOICES) if (build.isOpenTo(s, t) && !s.met[t]) { late[t] ??= s.clock.day; must(s.clock.day - late[t] <= 12, `${kind} ${seed}: ${t} is open since day ${late[t]}, and on day ${s.clock.day} nobody has said so`); }
      last = s.clock.day;
    });
    const by = {}; for (const x of heard.news) { const is = x.kind === 'opens' || x.kind === 'wish' || (x.kind === 'home' && x.treasure); if (is) (by[x.day] ??= []).push(x); if (x.kind === 'opens') { must(!told.has(`${seed} ${x.text}`) || /better|Grand|kind/.test(x.text), `${kind} ${seed}: twice "${x.text}"`); told.add(`${seed} ${x.text}`); for (const b of badWords(x.text)) must(false, b); } }
    for (const [day, all] of Object.entries(by)) must(all.length < 2 || all.filter((x) => x.kind !== 'home').length === 0 || (all.length === 2 && all[0].kind !== 'home'), `${kind} ${seed}, day ${day}: ${all.map((x) => x.text).join(' + ')}`);
    must(last >= days, `${kind} ${seed} ended on day ${last}`);
  }
  const all = [...told].join(' '); for (const re of [/spot beside the door/, /know where|know the way/, /Somebody at the Gate (says|knew)/, /Radio Room can talk/, /enough of you for/]) must(re.test(all), `nobody ever said ${re}`);
  { const s = touch(structuredClone(newSilo({ seed: 3 }).state)); s.stats.most = 500; let n = 0; for (let i = 0; i < 60; i++) { s.clock.day++; touch(s); const a = opened(s); if (a) { must(a.news.length <= 1, `${a.news.length} at once`); n += a.news.length; apply(s, a.actions); must(!opened(touch(s))?.news.length, 'and another the same day'); } } must(n > 12 && CHOICES.filter((t) => !getRoom(t).opens).every((t) => s.met[t]), `${n} things told to 500 people`); }
  none(wrong, `what is new is told once, one thing a day (${told.size} of them)`);
}

/** Everything that can be done out there, by somebody who does not think: [what, answer]. */
function anything(s, rng) {
  const ids = home(s), silo = rng.pick(SILOS).id, near = rng.pick([6, 17, 4, 18, 8]), list = Object.values(s.silo.rooms), out = [];
  const add = (what, a) => out.push([what, a]);
  if (ids.length) { const some = rng.sample(ids, rng.int(1, ids.length)); add('raid', outside.send(s, some, { silo: near, push: rng.pick(['hard', 'steady', 'cover']) })); add('raid far', outside.send(s, some, { silo })); add('take', outside.send(s, some, { silo: near, take: true })); add('give', gear.give(s, rng.pick(ids), rng.pick(SETS))); }
  for (const id of [near, silo]) { add('ask', guests.invite(s, id)); add('gift', rivals.gift(s, id)); add('line', guests.lineTo(s, id)); add('study', treasure.study(s, id)); }
  for (const m of SILOS) if (s.silos[m.id].stance === 'friend') add('study', treasure.study(s, m.id));
  add('make', gear.make(s, rng.pick(SETS)));
  if (s.group) add(...(rng.chance(0.75) ? ['welcome', welcome(s)] : ['away', turnAway(s)]));
  const x = rng.pick(list.filter((r) => ['station', 'laboratory', 'armory', 'radio_room', 'sheriff'].includes(r.type)));
  if (x && rng.chance(0.15)) add('other', rng.chance(0.5) ? build.build(s, x.floor, rng.pick(['park', 'market', 'recycling'])) : { ok: true, actions: [{ type: 'ROOM', id: x.id, patch: { wrecked: !x.wrecked } }] });
  if (x && rng.chance(0.2)) add('move', build.swap(s, x.floor, rng.pick(s.silo.floors.filter((f) => f.open && f.n > 1)).n));
  for (const type of ['station', 'laboratory', 'armory', 'radio_room', 'sheriff', 'pool', 'orchard']) if (!list.some((r) => r.type === type) && emptyLevels(s).length) add('build', build.build(s, rng.pick(emptyLevels(s)), type));
  return out;
}
KINDS.outward = { asks: false, also: (g) => { const rng = new Rng(g.state.meta.seed * 131 + g.state.clock.cycle); for (let i = 0; i < 6; i++) { const [what, a] = rng.pick(anything(g.state, rng)) || []; if (a?.ok && g.choose(a)) { g.done[what] = (g.done[what] || 0) + 1; g.pressed?.(what, a); } } } };

function weeks() {
  const { wrong, must } = list(), done = {}; let raided = 0, parts = 0, came = 0;
  for (const [seed, days, rich] of [[21, 60, 0], [22, 60, 1], [23, 45, 1], [24, 80, 1], [25, 45, 0]]) {
    const g = newSilo({ seed }), at = () => `${seed}, day ${g.state.clock.day}.${g.state.clock.shift}`, heard = listen(g), promised = new Map(), had = new Set(); g.done = {};
    g.pressed = (what, a) => { const t = a.actions.find((x) => x.type === 'TRIP')?.trip; if (t) { promised.set(t.id, { ...t, says: a.brings }); must(g.state.trips.length === 1, `${at()}: ${g.state.trips.length} raids outside at once`); } };
    const real = g.store.dispatch.bind(g.store); g.store.dispatch = (a) => {
      const s = g.state;
      if (a?.type === 'TRIP_HOME') { const t = s.trips.find((x) => x.id === a.id), p = promised.get(a.id); if (p && t?.won && !t.take) { raided++; must(t.guests === p.says.guests && t.scrap === p.says.scrap && t.treasure === p.says.treasure, `${at()}: promised ${p.says.words}, and home came ${t.treasure} ${t.scrap} ${t.guests}`); } }
      if (a?.type === 'WON') { must(!had.has(a.id), `${at()}: ${a.id} won twice`); had.add(a.id); }
      if (a?.type === 'JOIN') for (const p of a.people) must(!s.people[p.id], `${at()}: ${p.firstName} is let in twice`);
      return real(a);
    };
    play(g, days, 'outward', (s) => {
      parts++; if (rich && s.clock.shift === 0) apply(s, [{ type: 'STORES', add: { scrap: 60 + s.clock.day * 8 } }]);
      if (rich && s.clock.day === 25 && s.clock.shift === 0) { for (const id of ['laboratory', 'station']) if (!s.won[id]) apply(s, treasure.gain(s, id)); friend(s, 8, 14, 3); if (!rooms(s, 'laboratory').length) staffed(s, emptyLevels(s)[0] ?? rooms(s, 'recycling')[0].floor, 'laboratory'); }
      if (wrong.length > 30) return;
      for (const x of checkState(s)) must(rich && s.clock.day === 25 && /nothing to do, and jobs open/.test(x), `${at()}: ${x}`); // they were sent into a Laboratory a moment ago
      for (const m of SILOS) { // everybody who left there is here, at the Gate or on the way
        const here = (heard.came[m.id] || 0) + (s.group?.silo === m.id ? s.group.people.length : 0) + s.guests.filter((x) => x.silo === m.id).reduce((n, x) => n + x.count, 0), { gone } = s.silos[m.id];
        must(gone === here, `${at()}: ${gone} left ${m.name}, and ${here} are accounted for`); must(guests.livesIn(s, m.id) >= Math.floor(m.people / 3), `${at()}: ${guests.livesIn(s, m.id)} are left in ${m.name}`);
      }
      must(s.trips.length <= 1 && s.trips.every((t) => t.who.every((id) => !s.people[id] || s.people[id].out === t.id || (t.fought && s.people[id].hurt))) && everybody(s).every((p) => !p.out || s.trips.some((t) => t.id === p.out)), `${at()}: somebody is outside, or not`);
      must(!s.group || s.group.people.every((p) => !s.people[p.id]) && s.group.until > s.clock.cycle - 1, `${at()}: at the Gate and in`); must(count(s) <= BAL.people.full, `${at()}: ${count(s)} people`);
      must(!s.line || (s.silos[s.line.silo].taken || s.silos[s.line.silo].stance === 'friend') || s.clock.shift > 0 || true, ''); if (s.clock.shift === 0) must(!s.line || s.silos[s.line.silo].taken || s.silos[s.line.silo].stance === 'friend', `${at()}: the train goes to ${s.line?.silo}, who are no friends`);
      if (s.clock.shift === 0) { must(!s.study || s.silos[s.study.silo].taken || s.silos[s.study.silo].stance === 'friend', `${at()}: the Laboratory looks at what no friend has`); must(!s.making || rooms(s, 'armory').length || rooms(s).some((r) => r.was?.type === 'armory'), `${at()}: an order, and no Armory`); }
      for (const p of everybody(s)) for (const t of says(s, p)) for (const b of badWords(t)) must(false, `${at()}: ${b}`);
      for (const x of nextThings(s)) must(x.parts > 0 && x.text && !/undefined|null/.test(x.text), `${at()}: ${JSON.stringify(x)}`);
    });
    for (const x of heard.news) for (const b of [...badWords(x.text), ...(/undefined|null|NaN/.test(x.text) ? [x.text] : [])]) must(false, `${seed}, day ${x.day}: ${b}`);
    for (const [k, n] of Object.entries(g.done)) done[k] = (done[k] || 0) + n; came += Object.values(heard.came).reduce((a, b) => a + b, 0);
  }
  ok(raided > 15 && came > 150 && ['raid', 'ask', 'gift', 'line', 'study', 'make', 'give', 'away', 'other', 'move'].every((k) => done[k]), 'players who do whatever comes to mind out there do all of it', JSON.stringify({ raided, came, ...done }));
  none(wrong, `five of them for weeks, looked at after each of ${parts} parts of days: one raid at a time, what was promised is what comes home, everybody who left a silo is here, on the way or at home again, and nobody twice`);
}

/** Levels are opened, and somebody lives on some of them: one sentence, however many they are. */
function saidOnce(olds) {
  const wrong = [], seen = { one: 0, more: 0 };
  for (const { state } of olds) for (let a = 60; a < 130; a += 3) {
    const [g, s] = ready(state), who = []; s.clock.day = Math.max(s.clock.day, 60);
    for (let n = a; n < a + 3; n++) if (thieves.lodgersOn(s, n)) who.push(n);
    const { text } = g.openLevels({ floor: a, to: a + 2, plans: {} }), said = text.match(/Somebody lives on [^.]*\./g) || [];
    const want = !who.length ? [] : [`Somebody lives on ${who.length === 1 ? `level ${who[0]}` : `levels ${who.slice(0, -1).join(', ')} and ${who.at(-1)}`}.`];
    if (who.length) seen[who.length > 1 ? 'more' : 'one']++;
    if (said.join() !== want.join()) wrong.push(`levels ${a} to ${a + 2}: ${text}`);
  }
  ok(seen.one && seen.more, 'somebody lived on one of the levels opened, and on more than one', JSON.stringify(seen));
  none(wrong, 'the levels somebody lives on are named in one sentence');
}

if (isMain(import.meta.url)) {
  const olds = ages([5, 6], [40]);
  trips(olds);
  onTheWay(olds);
  whoGoes(olds);
  homeAsSaid(olds);
  waits(olds);
  forThem(olds);
  saidOnce(olds);
  taking(olds);
  theTreasures(olds);
  studying(olds);
  whoComes(olds);
  liked(olds);
  oneEvening(olds);
  neverEmpty(olds);
  shut(olds);
  whoTheyAre(olds);
  theSheriff([...olds, ...ages([7, 8], [40])]); // in two silos raiders may get to hardly any level where one would help
  thePlaces();
  oneNewThing();
  weeks();
  ok(CHOICES.every((t) => !!getRoom(t).opens === !Number.isFinite(getRoom(t).at)), 'every place opens by people or by what was won, never both', CHOICES.filter((t) => !!getRoom(t).opens === Number.isFinite(getRoom(t).at)).join());
  finish();
}
