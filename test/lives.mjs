/**
 * lives.mjs: what happens to people, and whether it is what the player was
 * told. Homes and jobs, families, groups at the Gate, stars, the twelve
 * everybody has heard of, hunger, raids, trips, thieves, questions and endings.
 *
 *   node test/lives.mjs
 */
import { BAL, TIME } from '../src/config/balance.js';
import { getRoom, CHOICES } from '../src/data/rooms.js';
import { LEGENDS, getLegend, legendName } from '../src/data/legends.js';
import { QUESTIONS, getQuestion } from '../src/data/questions.js';
import { SILOS } from '../src/data/silos.js';
import { streamFor } from '../src/core/rng.js';
import { apply } from '../src/core/reducers.js';
import { reckon, roomOn, placesIn, bedsIn, inUse, isBusy, starsAt, goShort, bedDays, emptyLevels, canCome } from '../src/sim/reckon.js';
import { comforts, moodOf } from '../src/sim/comfort.js';
import { everybody, isChild, canWork, makePerson, makeGroup, partnerOf, childrenOf, related } from '../src/sim/people.js';
import { needs } from '../src/sim/needs.js';
import { findHomes, households } from '../src/sim/homes.js';
import { changeJobs, place, unpin, settle } from '../src/sim/spots.js';
import { waiting as atGate, welcome, turnAway, groups, walkIns, nobodyComes, groupNext } from '../src/sim/groups.js';
import * as lives from '../src/sim/lives.js';
import * as build from '../src/sim/build.js';
import * as daily from '../src/sim/daily.js';
import * as fights from '../src/sim/fights.js';
import * as outside from '../src/sim/outside.js';
import * as rivals from '../src/sim/rivals.js';
import * as raids from '../src/sim/raids.js';
import * as questions from '../src/sim/questions.js';
import * as thieves from '../src/sim/thieves.js';
import * as endings from '../src/sim/endings.js';
import { newSilo, begin, again, ages, play, fight, look } from './sensible.mjs';
import { checkState, badWords, touch } from './rules.mjs';
import { ok, none, finish, isMain } from './harness.mjs';

const DAY = TIME.cyclesPerDay, P = BAL.people;
const rooms = (s, type = null) => Object.values(s.silo.rooms).filter((r) => !type || r.type === type);
const count = (s) => Object.keys(s.people).length;
/** A list of what was wrong, and a way to add to it. */
const list = () => { const wrong = []; return { wrong, must: (is, what) => { if (!is) wrong.push(what); return is; } }; };
/** Every action, just before it is done. */
function hear(game, fn) { const { store } = game, dispatch = store.dispatch.bind(store); store.dispatch = (a) => { if (a?.type) fn(a, store.state); dispatch(a); }; return game; }
/** Parts of days with nobody at the screen, fights and all. */
const run = (g, parts, each = null) => { for (let i = 0; i < parts; i++) { g.runParts(1); fight(g); each?.(g.state); } return g; };
/** A place put on a level, finished and at some rank. */
function put(s, n, type, more = {}) { apply(s, [{ type: 'BUILD', floor: n, to: type, until: 0 }, { type: 'ROOM', id: String(n), patch: { busyUntil: 0, was: null, fresh: false, paid: 0, ...more } }]); return roomOn(s, n); }
/** Everything that might interrupt, out of the way. */
const calm = (s) => { s.raids.coming = null; s.raids.next = 1e6; s.group = null; s.door = null; s.questions.open = null; s.flags.groupAt = s.clock.day; return touch(s); };

// ----------------------------------------------------------- homes and jobs ---

/** With nothing else going on, everybody finds where they want to be, and stays there. */
function holdStill(olds) {
  const { wrong, must } = list();
  for (const { state, seed, day } of olds) {
    const s = calm(again(state).state);
    let last = 0, moves = 0;
    for (let i = 1; i <= 240; i++) {
      s.clock.shift = i % DAY; touch(s);
      const a = findHomes(s)?.actions || [], b = (apply(s, a), changeJobs(s)?.actions || []);
      apply(s, b);
      if (a.length || b.length) { last = i; moves += a.length + b.length; }
    }
    must(last < 200, `seed ${seed} day ${day}: people were still moving about after ${last / DAY} days, ${moves} times`);
    const r = reckon(s), idle = everybody(s).filter((p) => canWork(p) && p.room == null).length;
    must(!r.homeless.length || r.homes.every((h) => r.living.get(h.id).length >= bedsIn(h)), `seed ${seed} day ${day}: ${r.homeless.length} have no bed`);
    const jobs = rooms(s).reduce((n, x) => n + (inUse(s, x) ? Math.max(0, placesIn(x) - x.staff.length) : 0), 0); // whoever is in bed or outside keeps theirs
    must(!idle || !jobs, `seed ${seed} day ${day}: ${idle} have nothing to do, and there are ${jobs} jobs`);
    // Whoever is good at something does it, if there is work of that kind and nobody better has it.
    const off = everybody(s).filter((p) => p.room && !p.out && !p.pin && !starsAt(p, s.silo.rooms[p.room].type) && p.stars >= 3 && rooms(s).some((x) => getRoom(x.type).talent === p.talent && x.staff.some((id) => { const q = s.people[id]; return !q.pin && !q.out && !starsAt(q, x.type) && !starsAt(q, s.silo.rooms[p.room].type); })));
    must(!off.length, `seed ${seed} day ${day}: ${off.map((p) => `${p.firstName} (${p.talent}) works in ${s.silo.rooms[p.room].type}`).slice(0, 3)}`);
  }
  none(wrong, 'left alone, everybody finds a bed and a job, does what they are good at, and stays');
}

/** Everybody goes where it is nicest, and nobody new to a Rough home. */
function whereToLive() {
  const { wrong, must } = list(), g = newSilo({ seed: 8 }), s = begin(g).state;
  for (let n = 9; n <= 20; n++) apply(s, [{ type: 'LEVEL', floor: n }]);
  put(s, 14, 'residences'); put(s, 16, 'park'); put(s, 19, 'recycling'); put(s, 20, 'residences'); // nice, and noisy
  calm(s);
  apply(s, [{ type: 'JOIN', people: makeGroup(s, streamFor(1, 'homes'), 10) }]); g.settle();
  const at = (n) => everybody(s).filter((p) => p.home === String(n)).length;
  must(at(14) === 10, `ten came, and ${at(14)} live beside the Park`);
  for (const [n, is] of [[14, 65], [20, 50 + BAL.comfort.noise]]) must(comforts(s).homes.get(String(n)).value === is + 0, `level ${n} is ${comforts(s).homes.get(String(n)).value}, not ${is}`);
  // Full everywhere else, and still nobody goes to the Rough one: it does not count as a bed.
  const free = reckon(s).freeBeds;
  apply(s, [{ type: 'JOIN', people: makeGroup(s, streamFor(2, 'homes'), free) }]); g.settle();
  must(at(20) === 0 && reckon(s).freeBeds === 0, `${at(20)} moved in beside the Scrapyard, with ${reckon(s).freeBeds} beds free`);
  must(/more are in Rough homes/.test(needs(s).find((n) => n.id === 'homes').line), needs(s).find((n) => n.id === 'homes').line);
  // One more has nowhere else to go.
  apply(s, [{ type: 'JOIN', people: makeGroup(s, streamFor(3, 'homes'), 1) }]); g.settle();
  must(at(20) === 1, 'somebody with nowhere to go does take a bed in a Rough home');
  // Homes that have become Rough lose a household a day, as long as there is somewhere better.
  const t = again(s).state;
  put(t, 13, 'recycling'); put(t, 15, 'generator_hall'); put(t, 16, 'hydroponics'); put(t, 10, 'residences'); put(t, 11, 'residences');
  const live = () => new Set(households(t).filter((who) => who.some((p) => p.home === '14')).map((who) => who[0].id)).size, was = live();
  for (let d = 1; d <= 3; d++) for (let i = 0; i < DAY; i++) { t.clock.shift = i; touch(t); apply(t, findHomes(t)?.actions); if (i === 3) must(live() === was - d, `after ${d} days ${was - live()} households have left a Rough home`); }
  // Families stay together.
  must(households(s).every((who) => new Set(who.map((p) => p.home)).size === 1), 'a family lives on two levels');
  none(wrong, 'people live where it is nicest, families together; nobody new goes to a Rough home, and a household a day leaves one');
}

/** Somebody the player put somewhere stays there, whatever happens. */
function whereToWork(olds) {
  const { wrong, must } = list();
  for (const { state, seed, day } of olds) {
    const g = again(state), s = calm(g.state), who = everybody(s).filter((p) => canWork(p) && !p.pin).slice(0, 8), yards = rooms(s).filter((x) => placesIn(x) && inUse(s, x) && x.type !== 'barracks');
    const at = new Map();
    for (const [i, p] of who.entries()) { const x = yards[i % yards.length], a = place(s, p.id, x.id); if (!a.ok) continue; g.choose(a); if (must(s.people[p.id].room === x.id, `${p.firstName} did not go to ${x.type}`)) at.set(p.id, x.id); for (const [id, room] of at) if (s.people[id].room !== room) at.delete(id); }
    const [hurt] = at.keys();
    apply(s, [{ type: 'HURT', who: hurt, days: 2 }]);
    run(g, 4 * DAY);
    for (const [id, room] of at) if (s.people[id] && s.silo.rooms[room] && !s.people[id].hurt) must(s.people[id].room === room && s.people[id].pin, `seed ${seed} day ${day}: ${s.people[id].firstName} was put on level ${room}${id === hurt ? ', was hurt,' : ''} and is on ${s.people[id].room}`);
    const kid = everybody(s).find(isChild);
    if (kid) must(!place(s, kid.id, yards[0].id).ok && kid.room == null, 'a child was put to work');
    const [one] = [...at.keys()].filter((id) => s.people[id]);
    g.choose(unpin(s, one)); must(!s.people[one].pin, 'nobody can be let go');
    // Once raiders are seen, the squads stay where they are.
    s.raids.coming = { from: 17, day: s.clock.day + 5, enemy: 'scrappers', count: 9, strength: 50 }; touch(s);
    const squad = everybody(s).filter((p) => s.silo.rooms[p.room]?.type === 'barracks').map((p) => p.id);
    for (let i = 0; i < 12; i++) apply(touch(s), changeJobs(s)?.actions);
    must(squad.every((id) => s.silo.rooms[s.people[id].room]?.type === 'barracks'), `seed ${seed} day ${day}: somebody left their squad with raiders on the way`);
  }
  none(wrong, 'whoever the player puts somewhere stays, also after a day in bed, and squads stand by when raiders are seen');
}

// ----------------------------------------------------------------- families ---

const sameBlood = (a, b) => { const x = new Set([a.id, ...a.kin]); return x.has(b.id) || b.kin.some((id) => x.has(id)); };

/** Babies as often as is said: three times as many in Lovely homes, and none in Rough ones, without a bed, or while people go without. */
function babies() {
  const { wrong, must } = list();
  const home = (kind) => {
    const g = newSilo({ seed: 9 }), s = begin(g).state;
    for (let n = 9; n <= 40; n++) apply(s, [{ type: 'LEVEL', floor: n }]);
    for (const p of everybody(s)) apply(s, [{ type: 'LEAVE', who: p.id }]);
    for (const n of [12, 13, 14, 22, 23, 24]) put(s, n, 'residences', { rank: 2 });
    for (const n of [15, 25]) if (kind === 'Lovely') put(s, n, 'park', { rank: 3 });
    const out = [];
    for (let i = 0; i < 90; i++) { const p = makePerson(streamFor(7, kind, i), s.nextPerson + i, { age: 30, lastName: `Name ${i}` }); if (i % 2) { p.bonds[out.at(-1).id] = 'partner'; out.at(-1).bonds[p.id] = 'partner'; } out.push(p); }
    apply(s, [{ type: 'JOIN', people: out }]); g.settle(); calm(s);
    s.short = { food: 0, water: 0 };
    s.stats.families = 1; // the first one of all has been
    return s;
  };
  const born = (s, parts = 1500) => { let n = 0; for (let i = 0; i < parts; i++) { s.clock.cycle = 1000 + i; touch(s); n += (lives.births(s)?.news || []).length; } return n / parts / lives.couples(s).length; };
  const plain = home('Plain'), lovely = home('Lovely');
  const words = (s) => [...new Set(reckon(s).homes.filter((h) => reckon(s).living.get(h.id).length).map((h) => comforts(s).homes.get(h.id).word))].join();
  must(words(plain) === 'Plain' && words(lovely) === 'Lovely', `the homes are ${words(plain)} and ${words(lovely)}`);
  const [a, b] = [born(plain), born(lovely)];
  must(Math.abs(a / P.baby.plain - 1) < 0.15 && Math.abs(b / a - 3) < 0.45, `a baby for ${a.toFixed(4)} of the couples in Plain homes, and ${b.toFixed(4)} in Lovely ones`);
  // What stands in the way.
  const no = (why, change) => { const s = again(plain).state, [x, y] = lives.couples(s)[0]; change(s, x, y); touch(s); const h = lives.hopes(s, s.people[x.id], s.people[y.id]); must(h.chance === 0 && h.why === why, `"${why}" came out as ${h.chance} "${h.why}"`); };
  no('Not in a home like this.', (s, x) => { const n = Number(x.home); for (const k of [n - 1, n + 1]) if (roomOn(s, k)?.type !== 'residences') put(s, k, 'recycling'); s.moods.push({ n: -20, text: 'A bad day', until: 1e6 }); });
  no('Every bed is taken.', (s) => { apply(s, [{ type: 'JOIN', people: makeGroup(s, streamFor(1, 'x'), reckon(s).freeBeds) }]); apply(s, findHomes(s, { only: true })?.actions); });
  no('Not while people go without.', (s) => { s.short.food = 1; });
  no('They need a home together.', (s, x) => { s.people[x.id].home = '3'; });
  const child = (s, x, y, age) => { const c = makePerson(streamFor(2, 'c', age), s.nextPerson, { age, kin: [x.id, y.id] }); c.born = true; apply(s, [{ type: 'JOIN', people: [c] }, { type: 'BOND', a: x.id, b: c.id, kind: 'child', back: 'parent' }, { type: 'BOND', a: y.id, b: c.id, kind: 'child', back: 'parent' }]); };
  no('They have a little one.', (s, x, y) => child(s, x, y, 3));
  no('They have all the children they want.', (s, x, y) => { for (const age of [8, 12, 15]) child(s, x, y, age); });
  must(lives.hopes(plain, ...lives.couples(plain)[0]).chance === P.baby.plain, 'and nothing stands in their way');
  // The first one of all comes by the fourth day, or as soon after as a couple can have one, and not on the same day everywhere.
  const days = new Set();
  for (const kind of ['sensible', 'helped', 'none']) for (let seed = 31; seed < 39; seed++) {
    let could = null, came = null;
    play(newSilo({ seed }), 7, kind, (s, parts) => {
      if (!came && s.stats.families) came = parts;
      if (!could && parts >= P.baby.first[1] && lives.couples(s).some(([a, b]) => lives.hopes(s, a, b).chance)) could = parts;
    });
    if (came) days.add(Math.ceil(came / DAY));
    must(!could || (came && came <= could + 1), `seed ${seed}, ${kind}: the first baby in part ${came}, and there could have been one in part ${could}`);
    must(!came || came > 4, `seed ${seed}, ${kind}: a baby in part ${came}`);
  }
  must(days.size > 1 && days.has(4), `the first babies came on days ${[...days].sort()}`);
  none(wrong, 'a Lovely home has three times as many babies as a Plain one, and a Rough one, a full silo or a hungry one none');
}

/** Growing up, falling in love and getting better at things, watched in silos that are played. */
function families() {
  const { wrong, must } = list(), seen = { born: 0, grown: 0, pairs: 0, quick: 0, died: 0 };
  const lines = { graves: list(), group: list(), thief: list() }, news = { groups: 0, thieves: 0, partly: 0, asleep: 0 };
  for (const [seed, kind, days] of [[14, 'sensible', 52], [15, 'careless', 60], [16, 'onlyHomes', 45], [17, 'sender', 30]]) {
    const born = new Map(), was = new Map(), g = newSilo({ seed }), at = (s) => `${kind} ${seed}, day ${s.clock.day}`;
    let last = null, group = null;
    hear(g, (a, s) => {
      if (a.type === 'BOND' && a.kind === 'partner') {
        const [x, y] = [s.people[a.a], s.people[a.b]]; seen.pairs++;
        must(!sameBlood(x, y) && !partnerOf(s, x) && !partnerOf(s, y) && !isChild(x) && !isChild(y), `${at(s)}: ${x.firstName} and ${y.firstName} fell for each other`);
      }
      if (a.type === 'JOIN') {
        const free = canCome(s), baby = a.people[0]?.born, legend = a.people[0]?.legend;
        must(legend || a.people.length <= free, `${at(s)}: ${a.people.length} came, and there were beds for ${free}`);
        if (baby) { seen.born++; born.set(a.people[0].id, s.clock.cycle); }
      }
      if (a.type === 'PERSON' && a.patch.grown && s.people[a.id]) {
        seen.grown++;
        const p = s.people[a.id], t = was.get(p.id), start = born.get(p.id), parts = s.clock.cycle - start, quick = !!s.flags.legend_own;
        if (start != null) { must(quick ? parts <= P.grownIn : parts === P.grownIn, `${at(s)}: ${p.firstName} grew up in ${parts} parts of a day`); if (parts < P.grownIn) seen.quick++; }
        if (t) must(t.talent === a.patch.talent && Math.abs(t.stars - a.patch.stars) <= 1, `${at(s)}: ${p.firstName} was to be ${t.talent} ${t.stars}, and is ${a.patch.talent} ${a.patch.stars}`);
      }
      if (a.type === 'DIE') { seen.died++; const p = s.people[a.who]; lines.graves.must(p && a.cause && !isChild(p) && !p.legend, `${at(s)}: ${p?.firstName} died of ${a.cause}, at ${Math.floor(p?.age)}`); }
      if (a.type === 'LEAVE') lines.graves.must(!s.people[a.who].legend, `${at(s)}: ${s.people[a.who].firstName} is one of the twelve, and left`);
      if (a.type === 'GROUP' && a.group && a.group.id !== group?.id) {
        const n = a.group.people.length, from = a.group.from; news.groups++;
        lines.group.must(!nobodyComes(s) || from === 'asleep', `${at(s)}: ${n} came, and ${nobodyComes(s)}`);
        lines.group.must(n >= Math.min(P.group.least, P.full - count(s)) && n <= P.group.most, `${at(s)}: ${n} came at once`);
        lines.group.must(a.group.until - s.clock.cycle === 2 * DAY, `${at(s)}: they wait ${(a.group.until - s.clock.cycle) / DAY} days`);
        if (from === 'asleep') news.asleep++;
        else { const every = last == null ? 0 : s.clock.day - last; lines.group.must(last == null || every >= 3, `${at(s)}: a group ${every} days after the last`); last = s.clock.day; }
      }
      if (a.type === 'GROUP') { if (a.group && group && a.group.id === group.id && a.group.people.length < group.people.length) news.partly++; group = a.group; }
      if (a.type === 'FLOOR' && a.patch.thief) { news.thieves++; const f = s.silo.floors[a.floor - 1]; lines.thief.must(emptyLevels(s).includes(a.floor) && s.clock.day - f.opened >= 3 && !s.raids.coming, `${at(s)}: a thief on level ${a.floor}, open since day ${f.opened}`); }
    });
    play(g, days, kind, (s) => { was.clear(); for (const p of everybody(s)) if (isChild(p) && lives.partsToGrow(s, p) <= 1) was.set(p.id, lives.takesAfter(s, p)); });
    for (const [x, y] of lives.couples(g.state)) { const kids = childrenOf(g.state, x).filter((c) => c.born && y.bonds[c.id] === 'child'); must(kids.length <= P.childrenEach, `${x.firstName} and ${y.firstName} have ${kids.length} children`); }
    lines.graves.must(g.state.graves.length === g.state.stats.deaths && g.state.graves.every((x) => x.name.includes(' ') && x.cause && x.day), `${kind} ${seed}: ${g.state.graves.length} graves, and ${g.state.stats.deaths} died`);
  }
  ok(seen.born > 60 && seen.grown > 60 && seen.pairs > 30 && seen.died > 5, 'people are born, grow up, meet and die', JSON.stringify(seen));
  none(wrong, `nobody falls for a relative, a child takes ${P.grownIn} minutes to grow up and takes after a parent, and nobody comes without a bed`);
  none(lines.graves.wrong, `every death has a name and a cause (${seen.died}), and never a child or one of the twelve`);
  ok(news.groups > 20, 'groups come', JSON.stringify(news));
  none(lines.group.wrong, `groups of ${P.group.least} to ${P.group.most} wait two days, days apart, and only come to a silo that is fed and not unhappy (${news.groups})`);
  none(lines.thief.wrong, `thieves hide only on levels three days empty, and never with raiders on the way (${news.thieves})`);
}

/** The next star after 2 days of work in their own trade, then 6, 14 and 30; and what a School, the parents and the Teacher give a child. */
function stars() {
  const { wrong, must } = list(), s = begin(newSilo({ seed: 21 })).state;
  const farm = put(s, 6, 'hydroponics'), p = everybody(s).find((x) => canWork(x) && x.talent === 'growing'), q = everybody(s).find((x) => canWork(x) && x.talent === 'machines' && x !== p);
  Object.assign(p, { stars: 1, learned: 0 }); Object.assign(q, { stars: 1, learned: 0 });
  apply(s, [{ type: 'PLACE', who: p.id, room: farm.id }, { type: 'PLACE', who: q.id, room: farm.id }]);
  const at = [];
  for (let i = 1; i <= 60 * DAY; i++) { s.clock.cycle++; touch(s); apply(s, lives.learn(s).actions.filter((a) => [p.id, q.id].includes(a.id))); if (p.stars > at.length + 1) at.push(i / DAY); }
  must(at.join() === '2,8,22,52', `stars after ${at} days`);
  must(q.stars === 1 && !q.learned, 'somebody learned a trade that is not theirs');
  // A child takes after the parent with more stars.
  const kid = everybody(s).find(isChild), [a, b] = Object.keys(kid.bonds).filter((id) => kid.bonds[id] === 'parent').map((id) => s.people[id]);
  Object.assign(a, { talent: 'medicine', stars: 5 }); Object.assign(b, { talent: 'science', stars: 2 }); touch(s);
  const t = () => lives.takesAfter(touch(s), kid), one = t();
  must(one.talent === 'medicine' && one.stars === 3 && one.who === a, `takes after ${one.who?.firstName}: ${one.talent} ${one.stars}`);
  put(s, 5, 'schoolhouse'); must(!lives.atSchool(s, kid) && t().stars === 3, 'a School nobody works in');
  for (const x of everybody(s).filter((x) => canWork(x) && ![p, q].includes(x)).slice(0, 2)) apply(s, [{ type: 'PLACE', who: x.id, room: '5' }]);
  must(lives.atSchool(touch(s), kid) && t().stars === 4, `with a School near home they start with ${t().stars}`);
  s.flags.legend_teacher = 1; must(t().stars === 5, `and with the Teacher with ${t().stars}`);
  none(wrong, 'stars take 2, 6, 14 and 30 days in the right trade; a child takes after a parent, with a star more from a School and from the Teacher');
}

/** Relatives are relatives, whatever they are called: as far as a grandparent they share. */
function relatives() {
  const { wrong, must } = list(), s = calm(begin(newSilo({ seed: 23 })).state); let id = s.nextPerson;
  for (const p of everybody(s)) apply(s, [{ type: 'LEAVE', who: p.id }]);
  // Each with a name of their own, so that only the blood counts. The parents and their parents, as `births` writes them down.
  const one = (name, ...from) => makePerson(streamFor(23, name), id++, { age: 30, lastName: name, kin: from.length ? [from[0].id, from[1].id, ...from[0].kin.slice(0, 2), ...from[1].kin.slice(0, 2)] : [] });
  const [a, b, x, y, z] = ['A', 'B', 'X', 'Y', 'Z'].map((n) => one(n)), c = one('C', a, b), d = one('D', a, b), half = one('H', a, z), e = one('E', c, x), f = one('F', d, y), far = one('G', e, one('Q')), other = one('O', x, z);
  const yes = { 'a parent': [a, c], 'a sister or brother': [c, d], 'a half one': [c, half], 'a grandparent': [a, e], 'an aunt or uncle': [c, f], 'a cousin': [e, f] }, no = { 'somebody else': [x, y], 'a cousin of a parent': [far, y], 'their husbands and wives': [c, y] };
  const all = [a, b, c, d, half, e, f, x, y, z, far, other]; for (const p of all) p.bonds = {};
  for (const [what, [p, q]] of Object.entries(yes)) must(related(p, q) && related(q, p), `${what} is not a relative`);
  for (const [what, [p, q]] of Object.entries(no)) must(!related(p, q) && !related(q, p), `${what} is a relative`);
  // And in the same room, evening after evening, they never fall for each other; two others do.
  const meet = (p, q) => { let n = 0; for (let i = 0; i < 400; i++) { const t = structuredClone(s); apply(t, [{ type: 'JOIN', people: structuredClone([p, q]) }]); for (const k of [p, q]) Object.assign(t.people[k.id], { home: '2', room: null, joined: -99, grown: 0 }); t.clock.day = 50 + i; t.clock.shift = 2; t.clock.cycle = (49 + i) * DAY + 2; n += (lives.pairUp(touch(t))?.news || []).length; } return n; };
  for (const [what, pair] of Object.entries(yes)) must(meet(...pair) === 0, `somebody fell for ${what}`);
  must(meet(x, y) > 5, `and two who are not related met ${meet(x, y)} times in 400 evenings`);
  none(wrong, 'nobody falls for a parent, a grandparent, an aunt, a sister, a half sister or a cousin, whatever they are called');
}

/** Who goes when there is not enough: never a child alone, never anybody outside, never one of the twelve, and a mother or father last. */
function whoGoes(old) {
  const { wrong, must } = list(), s = calm(again(old.state).state); let dead = 0, left = 0;
  apply(s, rooms(s, 'hydroponics').map((x) => ({ type: 'ROOM', id: x.id, patch: { wrecked: true } }))); touch(s);
  const kids = everybody(s).filter(isChild).length, some = everybody(s).filter((p) => canWork(p) && !p.legend); some[0].out = 1; some[1].legend = 'cook';
  must(kids > 5, `only ${kids} children to try it with`);
  for (let i = 0; i < 300; i++) {
    s.clock.day = 60 + i; s.clock.cycle = (59 + i) * DAY; s.short = { food: s.clock.day - 6, water: 0 }; touch(s);
    const out = daily.hunger(s).actions, gone = new Set(out.map((a) => a.who));
    for (const a of out) {
      const p = s.people[a.who]; if (a.type === 'DIE') dead++; else left++;
      must(p.out == null && !p.legend, `${p.firstName} is ${p.legend ? 'one of the twelve' : 'outside'}, and ${a.type}`);
      if (a.type === 'DIE') must(!isChild(p) && !childrenOf(s, p).some(isChild), `${isChild(p) ? 'a child' : 'somebody with a child'} died`);
      else if (isChild(p)) must(households(s).find((who) => who.includes(p)).every((q) => gone.has(q.id)), 'a child left without the others');
    }
  }
  must(dead === 300 && left > 300, `${dead} died and ${left} left in 300 mornings`);
  none(wrong, 'one dies each morning, never a child or somebody with one, and nobody leaves their children behind');
}

/** One household a day leaves a Rough home, also in a silo so big that several others move. */
function slowly(old) {
  const s = calm(again(old.state).state), step = (shift) => { s.clock.shift = shift; return findHomes(touch(s))?.actions || []; };
  for (let i = 0; i < 400; i++) apply(s, step(i % DAY)); // first everybody settles where they want to be
  // Then a Scrapyard on both sides of the fullest homes, and new Homes somewhere quiet with room for many.
  const full = rooms(s, 'residences').sort((a, b) => reckon(s).living.get(b.id).length - reckon(s).living.get(a.id).length).slice(0, 5);
  for (const f of s.silo.floors) if (f.n <= 100) f.open = true;
  for (const x of full) for (const k of [x.floor - 1, x.floor + 1]) if (k > 1 && roomOn(s, k)?.type !== 'residences') put(s, k, 'recycling', { rank: 3 });
  for (const x of rooms(s, 'park')) if (full.some((y) => Math.abs(y.floor - x.floor) <= 6)) apply(s, [{ type: 'ROOM', id: x.id, patch: { wrecked: true } }]);
  s.moods = [{ n: -12, text: 'x', until: 1e6 }];
  for (const n of [97, 98, 99]) put(s, n, 'residences', { rank: 3 });
  put(s, 96, 'park', { rank: 3 }); put(s, 100, 'park', { rank: 3 }); touch(s);
  const { rough } = reckon(s), homes = households(s), inRough = homes.filter((who) => who.some((p) => rough.has(p.home))).length;
  const move = (shift) => { const list = step(shift).map((a) => a.who); return homes.filter((who) => list.includes(who[0].id)).map((who) => rough.has(who[0].home)); };
  const day = move(0), later = move(1), most = 1 + Math.floor(homes.length * BAL.moving.homes[1]);
  ok(inRough > 10 && most > 2 && day.filter(Boolean).length === 1 && !later.some(Boolean) && day.length <= most, 'also in a big silo one household a day leaves a Rough home, in the morning', `${inRough} in Rough homes; ${day.filter(Boolean).length} of them moved in the morning and ${later.filter(Boolean).length} later, of ${day.length} and ${later.length}`);
}

// ------------------------------------------------------------- at the Gate ---

/** What the page of a group says is what comes in. */
function atTheGate(olds) {
  const { wrong, must } = list(); let part = 0, all = 0;
  for (const { state, seed, day } of olds) for (const beds of [0, 1, 3, 7, 40]) {
    const g = again(state), s = calm(g.state);
    delete s.flags.groupAt; s.moods = []; s.short = { food: 0, water: 0 }; s.stats.most = Math.max(s.stats.most, 1);
    // As many beds as we like: people leave, or more of them come, until it is so.
    for (const f of s.silo.floors) f.asleep = 0;
    let free = reckon(touch(s)).freeBeds;
    if (free > beds) { apply(s, [{ type: 'JOIN', people: makeGroup(s, streamFor(seed, 'fill'), free - beds) }]); g.settle(); }
    for (const p of everybody(s).filter((x) => !x.legend && !x.out)) { free = reckon(s).freeBeds; if (free >= beds) break; apply(s, [{ type: 'LEAVE', who: p.id }]); }
    free = reckon(s).freeBeds;
    const people = makeGroup(s, streamFor(seed, 'group', beds), 14);
    apply(s, [{ type: 'GROUP', group: { id: 9e6, from: 'outside', floor: 0, since: s.clock.cycle, until: s.clock.cycle + 8, people } }]);
    const w = atGate(s), n = count(s), a = welcome(s);
    must(w.adults + w.children === 14 && w.beds === canCome(s) && w.now <= Math.max(0, free), `seed ${seed} day ${day}, ${free} beds: says ${w.now} of ${w.people.length} could come in`);
    must(a.ok === w.now > 0 && (a.ok || a.why), `${free} beds: ${a.why}`);
    if (!a.ok) continue;
    g.choose(a);
    must(count(s) === n + w.now && (s.group?.people.length || 0) === 14 - w.now, `${w.now} were to come in, and ${count(s) - n} did; ${s.group?.people.length || 0} still wait`);
    must(!reckon(s).homeless.length, `${reckon(s).homeless.length} of them have no bed`);
    must(free < 14 || !s.group, 'somebody was left outside with beds free');
    // A family is never parted at the Gate.
    for (const p of s.group?.people || []) for (const [id, kind] of Object.entries(p.bonds)) if (kind !== 'friend') must(!s.people[id], `${p.firstName} waits outside, and the ${kind} is in`);
    for (const t of checkState(s)) must(false, t);
    if (s.group) part++; else all++;
    // Then more beds, and the rest come in; or none, and after two days they go on.
    if (s.group && emptyLevels(s)[0]) { put(s, emptyLevels(s)[0], 'residences', { rank: 3 }); g.settle(); if (canCome(s) >= s.group.people.length) { g.choose(welcome(s)); must(!s.group, 'with beds for all of them, some still wait'); } }
  }
  ok(part > 3 && all > 2, 'some groups came in whole, and some in part', `${all} and ${part}`);
  // Nobody at the screen: after two days as many as there are beds for come in by themselves, and the others go on.
  const s = calm(again(olds[1].state).state), n = count(s), many = canCome(s) + 9, people = makeGroup(s, streamFor(3, 'late'), many);
  apply(s, [{ type: 'GROUP', group: { id: 9e6, from: 'outside', floor: 0, since: s.clock.cycle, until: s.clock.cycle + 8, people } }]);
  const now = atGate(s).now;
  s.clock.cycle += 7; must(!groups(touch(s)), 'they did not wait two days'); s.clock.cycle += 1;
  const out = groups(touch(s)); apply(s, out.actions);
  must(count(s) === n + now && !s.group && out.news[0].text.includes(`${many - now} went on`), `${now} could come in, ${count(s) - n} did: ${out.news[0].text}`);
  apply(s, [{ type: 'GROUP', group: { id: 9e6, from: 'outside', floor: 0, since: 0, until: 1e6, people: makeGroup(s, streamFor(4, 'late'), 5) } }]); const m = count(s);
  apply(s, turnAway(s).actions); must(!s.group && count(s) === m, 'they were sent away, and did not go');
  none(wrong, 'a group comes in as far as there are beds, families together, and after two days without the player');
}

/** The people asleep behind a door come like any other group. And who walks in by themselves. */
function sleepers(olds) {
  const { wrong, must } = list(), { state } = olds[1], g = again(state), s = calm(g.state), n = s.silo.floors.filter((f) => f.open).length;
  s.silo.floors[n - 1].asleep = 9; touch(s);
  g.runParts(1);
  must(s.group?.from === 'asleep' && s.group.people.length === 9 && s.group.floor === n && s.silo.floors[n - 1].asleep === 0, `nine were asleep, and the group is ${JSON.stringify([s.group?.from, s.group?.people.length])}`);
  // Walking in: twice as many to a happy silo.
  const t = calm(again(state).state), beds = emptyLevels(t)[0] ?? rooms(t).find((x) => x.type === 'recycling').floor;
  put(t, beds, 'residences', { rank: 3 }); t.short = { food: 0, water: 0 };
  const rate = (mood) => { t.moods = [{ n: mood, text: 'x', until: 1e6 }]; let k = 0; for (let i = 0; i < 2000; i++) { t.clock.cycle = 5000 + i; k += (walkIns(touch(t))?.actions[0].people.length || 0); } return [moodOf(t).word, k / 2000 * DAY]; };
  const { base, happy: more } = BAL.people.walkIn, [[fine, a], [happy, b], [sad, c]] = [rate(60 - moodOf(t).value), rate(30), rate(-90)];
  must(fine === 'Fine' && happy === 'Happy' && sad === 'Unhappy', [fine, happy, sad].join());
  must(Math.abs(a - base) < 0.1 && Math.abs(b - base * more) < 0.15 && c === 0, `${a.toFixed(2)} a day walk into a silo that is fine, ${b.toFixed(2)} into a happy one, ${c} into an unhappy one`);
  none(wrong, 'sleepers wait like any group; about one a day walks in, twice as many when the silo is happy, and nobody when it is not');
}

/** Five hundred is as many as one silo can look after. Only the twelve come on top of that. */
function fiveHundred(old) {
  const { wrong, must } = list(), g = again(old.state), s = calm(g.state);
  s.silo.floors.forEach((f) => { f.open = true; });
  for (let n = 100; n < 126; n++) { const x = roomOn(s, n); if (!x) put(s, n, n < 112 ? 'residences' : n < 119 ? 'hydroponics' : 'water_reclaimer', { rank: 3 }); }
  for (const n of [126, 127, 128]) if (!roomOn(s, n)) put(s, n, 'generator_hall', { rank: 3 });
  touch(s);
  apply(s, [{ type: 'JOIN', people: makeGroup(s, streamFor(5, 'many'), 494 - count(s)) }]); g.settle();
  apply(s, [{ type: 'JOIN', people: makeGroup(s, streamFor(6, 'many'), P.full - 3 - count(s)) }]); g.settle();
  const base = structuredClone(s);
  s.flags.groupAt = 0; s.silo.floors[90].asleep = 12;
  let most = 0, kids = 0, came = 0;
  hear(g, (a, x) => {
    if (a.type === 'JOIN' && a.people[0]?.born) kids++;
    if (a.type === 'GROUP' && a.group && !x.group && a.group.from !== 'asleep') { came++; must(a.group.people.length <= P.full - count(x), `${a.group.people.length} came to a silo with ${count(x)} people`); }
  });
  run(g, 14 * DAY, (x) => { most = Math.max(most, everybody(x).filter((p) => !p.legend).length); });
  must(most <= P.full, `${most} people`);
  // With hardly any room left, no more come to the Gate than could ever live here.
  for (let i = 0; i < 40; i++) { const t = calm(again(base).state); delete t.flags.groupAt; t.short = { food: 0, water: 0 }; t.moods = [{ n: 60, text: 'x', until: 1e6 }]; t.clock.day += i; t.clock.cycle += i * DAY; const a = groups(touch(t))?.actions[0]; if (a?.group) { came++; must(a.group.people.length <= 3, `${a.group.people.length} came for the last 3 places`); } }
  must(came > 0, 'no group came at all');
  must(count(s) >= 480, `and only ${count(s)} at the end`);
  must(nobodyComes(s) === '' || count(s) < P.full || /500/.test(nobodyComes(s)), nobodyComes(s));
  must(reckon(s).freeBeds > 0, 'there were beds left');
  none(wrong, `nobody comes and nobody is born past ${P.full} people`);
}

// ------------------------------------------------------------------ hunger ---

/** Too little to eat or drink: what the bar says will happen, and when, is what happens. */
function hunger(olds) {
  const { wrong, must } = list();
  for (const [key, type, cause] of [['food', 'hydroponics', 'Starved'], ['water', 'water_reclaimer', 'Died of thirst']]) for (const [difficulty, slow] of [['standard', 1], ['calm', 2]]) {
    const g = again(olds[2].state), s = calm(g.state), first = {}, name = `${key} on ${difficulty}`;
    s.meta.difficulty = difficulty; s.stats.most = 20; // nobody comes in the meantime
    s.short = { food: 0, water: 0 }; s.moods = [];
    for (const x of rooms(s, type).slice(1)) apply(s, [{ type: 'ROOM', id: x.id, patch: { wrecked: true } }]);
    apply(s, [{ type: 'ROOM', id: rooms(s, type)[0].id, patch: { rank: 1 } }]);
    for (const id of rooms(s, type)[0].staff.slice(3)) apply(s, [{ type: 'UNPLACE', who: id }]);
    touch(s);
    const mood = moodOf(s).value;
    let told = '', kids = 0;
    hear(g, (a, x) => { if (a.type === 'LEAVE') first.left ??= x.clock.day; if (a.type === 'DIE') { first.died ??= x.clock.day; if (isChild(x.people[a.who])) kids++; must(a.cause === cause, `${name}: died of ${a.cause}`); } });
    run(g, 9 * slow * DAY, (x) => {
      calm(x);
      const n = needs(x).find((y) => y.id === key), since = x.short[key];
      if (n.level !== 'short' || !since) return;
      first.short ??= since;
      const day = /^(Tomorrow|In (\d+) days) (some will leave|somebody will die)\.$/.exec(n.more.replace('People are leaving. ', ''));
      if (day && x.clock.shift === 3) { const on = x.clock.day + (day[2] ? Number(day[2]) : 1), what = day[3] === 'some will leave' ? 'left' : 'died'; (first.said ??= {})[what] ??= on; if (first.said[what] !== on) told = `${name}: on day ${x.clock.day} "${n.more}", and before that it was to be day ${first.said[what]}`; }
      if (!first.mood && x.clock.day > since) first.mood = moodOf(x).value;
    });
    must(!told, told);
    must(first.mood <= mood - 10, `${name}: the mood went from ${mood} to ${first.mood}`);
    must(first.left - first.short === 3 * slow && first.left === first.said?.left, `${name}: short on day ${first.short}, some left on day ${first.left}, and it was to be day ${first.said?.left}`);
    must(first.died - first.short === 6 * slow && first.died === first.said?.died, `${name}: somebody died on day ${first.died}, and it was to be day ${first.said?.died}`);
    must(!kids && everybody(s).length > 20, `${name}: ${kids} children died, and ${everybody(s).length} are left`);
    // And it is over as soon as there is enough.
    for (const x of rooms(s, type)) apply(s, [{ type: 'ROOM', id: x.id, patch: { wrecked: false, rank: 3 } }]);
    g.settle(); for (let i = 0; i < 6; i++) apply(touch(s), changeJobs(s)?.actions);
    const n = count(s), graves = s.graves.length; run(g, 2 * DAY, calm);
    must(!goShort(s, key) && !s.short[key] && s.graves.length === graves, `${name}: ${s.graves.length - graves} died after there was enough again, and ${n - count(s)} left`);
  }
  none(wrong, 'without enough to eat or drink people leave after 3 days and die after 6, when the bar said so, never children, and it stops at once');
}

// ------------------------------------------------------------------- raids ---

function raiders(olds) {
  const { wrong, must } = list(), { state } = olds[2];
  { // The day before, they are seen; they come in the evening; and it is as strong as was said.
    const g = again(state), s = calm(g.state);
    s.raids.next = s.clock.day + 1;
    const about = raids.nextRaid(s);
    run(g, DAY); const c = s.raids.coming;
    must(c && c.day === s.clock.day + 1 && Math.abs(c.strength / about - 1) < BAL.raids.spread + 0.08, `raiders on day ${c?.day}, seen on day ${s.clock.day}, ${c?.strength} strong and it was to be about ${about}`);
    must(s.diary.at(-1).news.some((n) => /raiders from .* will be at the Gate tomorrow evening/.test(n.text)), 'nobody said so');
    let when = null; for (let i = 0; i < 2 * DAY && !when; i++) { g.runParts(1); if (s.fight) when = [s.clock.day, s.clock.shift]; }
    must(when?.join() === `${c.day},2` && s.wait === 'fight', `they came on ${when}, and the clock waits for ${s.wait}`);
    // It is the same fight after a save.
    const h = again(s); must(h.state.wait === 'fight' && JSON.stringify(h.state.fight) === JSON.stringify(s.fight), 'the fight was lost in a save');
    fight(h); must(!h.state.wait && !h.state.fight && h.state.raids.count === s.raids.count + 1, 'and could not be fought');
  }
  { // Before there can be a Barracks, nobody comes.
    const g = begin(newSilo({ seed: 12 })), s = g.state; run(g, 20 * DAY, (x) => { if (count(x) > 33) for (const p of everybody(x).slice(33)) apply(x, [{ type: 'LEAVE', who: p.id }]); x.stats.most = Math.min(x.stats.most, 34); });
    must(!s.raids.count && !s.raids.coming, `${s.raids.count} raids on a silo that could not have a Barracks`);
    run(g, DAY); s.stats.most = 35; let seen = null; const from = s.clock.day; for (let i = 0; i < 8 * DAY && !seen; i++) { run(g, 1); if (s.raids.coming) seen = s.clock.day; }
    must(seen - from >= BAL.raids.notice, `raiders were seen ${seen - from} days after there could be a Barracks`);
  }
  // When they get in: a quarter of the scrap, one level that is not a home and not the last of what people need, and nobody dies who was not there.
  for (let i = 0; i < 30; i++) {
    const s = calm(again(state).state); s.stores.scrap = 1000; s.raids.count = 3;
    const f = { id: 100 + i, where: 'door', who: [], from: 17, enemy: { id: 'scrappers', count: 20, strength: 200 } };
    s.fight = f; touch(s);
    const res = fights.resolve(s, f, 'hold'), out = fights.settle(s, f, res); apply(s, out.actions);
    const broken = rooms(s).filter((x) => x.wrecked);
    must(!res.won && Math.abs(s.stores.scrap - 750) < 1 && broken.length === 1 && broken[0].type !== 'residences' && rooms(s, broken[0].type).some((x) => inUse(s, x) || !['hydroponics', 'water_reclaimer', 'generator_hall'].includes(x.type)), `they took ${1000 - s.stores.scrap} and wrecked ${broken.map((x) => x.type)}`);
    must(out.lines.some((l) => l.text === 'They took 250 scrap.') && out.lines.some((l) => l.text.includes(`on level ${broken[0]?.floor}`)), out.lines.map((l) => l.text).join(' '));
    must(s.graves.length === state.graves.length, 'somebody died who was not in the fight');
    const m = build.mend(s, broken[0].floor); must(m.ok && m.cost > 0, `it cannot be put right: ${m.why}`); apply(s, m.actions); must(!broken[0].wrecked, 'and was not');
  }
  { // The very first raid only takes scrap. And paying makes any of them go away.
    const s = calm(again(state).state); s.stores.scrap = 400; s.raids.count = 0;
    s.raids.coming = { from: 17, day: s.clock.day, enemy: 'scrappers', count: 9, strength: 300 }; s.clock.shift = 2; touch(s);
    apply(s, raids.part(s).actions);
    const t = again(s).state, low = { ...t.fight, enemy: { ...t.fight.enemy, strength: 5000 } }, n = count(t);
    apply(t, fights.settle(t, low, fights.resolve(t, low, 'hold')).actions);
    must(count(t) === n && !rooms(t).some((x) => x.wrecked) && t.stores.scrap === 300, `the first raid: ${n - count(t)} died, ${rooms(t).filter((x) => x.wrecked).length} wrecked, ${t.stores.scrap} left of 400`);
    const a = fights.payOff(s, s.fight); must(!a.ok && a.cost === 900 && a.why, `paying costs ${a.cost}`);
    s.stores.scrap = 1000; const b = fights.payOff(touch(s), s.fight); apply(s, b.actions); must(b.ok && !s.fight && !s.raids.coming && s.stores.scrap === 100 && count(s) === n, 'they were paid, and did not go');
  }
  none(wrong, 'raiders are seen the day before and come in the evening, never before there can be a Barracks; and what they take is what is said');
}

/** Better Clinics, and the Surgeon: up a day sooner for each. */
function hurt(olds) {
  const { wrong, must } = list();
  for (const [rank, surgeon, days] of [[0, 0, 4], [1, 0, 3], [2, 0, 2], [3, 0, 1], [0, 1, 3], [2, 1, 1]]) {
    const g = again(olds[2].state), s = calm(g.state);
    for (const x of rooms(s, 'clinic')) { for (const p of everybody(s)) if (p.room === x.id || p.last === x.id) Object.assign(p, { room: null, last: null, pin: false }); delete s.silo.rooms[x.id]; }
    for (const p of everybody(s)) if (p.hurt) p.hurt = 0;
    if (surgeon) s.flags.legend_surgeon = 1; else delete s.flags.legend_surgeon;
    if (rank) { const x = put(s, emptyLevels(touch(s))[0] ?? rooms(s, 'recycling')[0].floor, 'clinic', { rank }); g.settle(); while (x.staff.length < placesIn(x)) { const p = everybody(s).find((q) => canWork(q) && s.silo.rooms[q.room]?.type === 'recycling') || everybody(s).find((q) => canWork(q) && q.room !== x.id && s.silo.rooms[q.room]?.type !== 'generator_hall'); apply(s, [{ type: 'PLACE', who: p.id, room: x.id, pin: true }]); } }
    touch(s);
    must(bedDays(s) === days, `a Clinic of rank ${rank}${surgeon ? ' and the Surgeon' : ''}: ${bedDays(s)} days, not ${days}`);
    const p = everybody(s).find((q) => canWork(q) && !q.pin && s.silo.rooms[q.room]?.type !== 'clinic'); apply(s, [{ type: 'HURT', who: p.id, days: bedDays(s) }]);
    const from = s.clock.day; let up = null; run(g, 6 * DAY, (x) => { calm(x); if (up == null && x.people[p.id] && !x.people[p.id].hurt) up = x.clock.day; });
    must(up - from === days, `with a Clinic of rank ${rank}, up after ${up - from} days, not ${days}`);
  }
  none(wrong, 'hurt people are up after 4 days, and a day sooner for each rank of a Clinic and with the Surgeon');
}

// -------------------------------------------------------------- outside ---

function trips(olds) {
  const { wrong, must } = list(); let won = 0, lost = 0;
  for (const { state, seed } of olds.slice(1)) for (const where of ['near', 'waste', 'scar']) for (let k = 0; k < 4; k++) {
    const g = again(state), s = calm(g.state);
    s.stats.most = 500; s.nextTrip = 50 + k * 7;
    let q = fights.squadsHome(touch(s))[0];
    if (!q) { put(s, emptyLevels(s)[0] ?? 4, 'barracks'); g.settle(); for (const p of everybody(s).filter((x) => canWork(x) && !x.pin).slice(0, 6)) apply(s, [{ type: 'PLACE', who: p.id, room: String(rooms(s, 'barracks')[0].id) }]); q = fights.squadsHome(touch(s))[0]; }
    if (q && k === 3) { for (const id of q.who.slice(BAL.work.many[0])) apply(s, [{ type: 'UNPLACE', who: id }]); q.room.rank = 1; for (const id of q.who) if (!s.people[id].legend) Object.assign(s.people[id], { stars: 1, learned: 0 }); q = fights.squadsHome(touch(s)).find((x) => x.id === q.id); } // a poor squad now and then
    if (!must(q, 'no squad')) continue;
    const says = outside.promises(s, where), a = outside.send(s, [q.id], { place: where }), trip = a.actions[0]?.trip, day = s.clock.day;
    if (!must(a.ok, `${where}: ${a.why}`)) continue;
    must(trip.haul.scrap >= says.haul[0] && trip.haul.scrap <= says.haul[1] && trip.strength >= says.strength[0] && trip.strength <= says.strength[1], `${where}: ${trip.haul.scrap} scrap and ${trip.strength}, and it said ${JSON.stringify(says)}`);
    must(a.days === BAL.outside.places[where].days, `${where} is ${a.days} days`);
    g.choose(a);
    must(q.who.every((id) => s.people[id].out === trip.id) && !fights.squadsHome(s).some((x) => x.id === q.id), 'they set out, and are at home');
    must(!build.build(s, q.room.floor, 'park').ok, 'their Barracks could be taken away');
    // Until they come home.
    let fought = null, got = null; hear(g, (x) => { if (x.type === 'TRIP_SET' && x.id === trip.id && x.patch.fought) fought = !!x.patch.won; if (x.type === 'TRIP_HOME') got = [s.clock.day, s.stores.scrap]; });
    for (let i = 0; i < 6 * DAY && !got; i++) { run(g, 1); calm(s); }
    must(got?.[0] === day + a.days, `${where}: home on day ${got?.[0]}, and it was to be day ${day + a.days}`);
    must(!s.trips.length && everybody(s).every((p) => p.out == null), 'somebody is still outside');
    if (fought) won++; else lost++;
    must(s.stats.trips === state.stats.trips + 1 && s.research.pages === state.research.pages + (where === 'scar' && fought ? 1 : 0), `${where}: ${s.research.pages} pages`);
    for (const t of checkState(s)) must(false, `seed ${seed}, ${where}: ${t}`);
  }
  ok(won > 5 && lost > 0, 'some trips are won and some are lost', `${won} and ${lost}`);
  none(wrong, 'a trip takes as long, meets as much and brings as much as it says, and a page from the Scar');
}

// ----------------------------------------------------------------- the twelve ---

/** What makes each of them come. */
const COME = {
  tinker: (s) => { while (count(s) < 30) apply(s, [{ type: 'JOIN', people: makeGroup(s, streamFor(1, 'm', count(s)), 30 - count(s)) }]); },
  teacher: (s) => { s.stats.raised = 5; }, wall: (s) => { s.raids.won = 3; },
  locksmith: (s) => { for (const f of s.silo.floors) if (f.n <= 10) f.open = true; },
  cook: (s) => { s.stats.happyDays = 10; }, mapmaker: (s) => { s.stats.trips = 8; },
  reader: (s) => { for (const x of rooms(s).slice(0, 5)) x.rank = 3; }, surgeon: (s) => { s.stats.healed = 15; },
  envoy: (s) => { Object.assign(s.silos[6], { stance: 'friend', liking: 60 }); },
  stoker: (s) => { for (const f of s.silo.floors) if (f.n <= 34) { f.open = true; if (!roomOn(s, f.n)) put(s, f.n, 'park'); } },
  voice: (s) => { apply(s, [{ type: 'JOIN', people: makeGroup(s, streamFor(1, 'v'), 150 - count(s)) }]); },
};

function theTwelve(olds) {
  const { wrong, must } = list(), base = calm(again(olds[0].state).state);
  for (const l of LEGENDS) { delete base.flags[`legend_${l.id}`]; for (const p of everybody(base)) if (p.legend === l.id) { p.legend = null; } }
  base.flags.legendAt = -9; for (const l of LEGENDS) if (!l.own) { base.stats.raised = 0; base.stats.happyDays = 0; }
  /** Everything about how the silo is now, for one of them to change. */
  for (const l of LEGENDS.filter((x) => !x.own)) {
    const s = again(base).state;
    for (const o of LEGENDS) if (o !== l) s.flags[`legend_${o.id}`] = 1; // the others are all here already
    COME[l.id](s);
    if (reckon(touch(s)).freeBeds <= 0) { const n = emptyLevels(s)[0] ?? s.silo.floors.findIndex((f) => !f.open) + 1; s.silo.floors[n - 1].open = true; put(s, n, 'residences', { rank: 3 }); }
    if (reckon(touch(s)).freeBeds <= 0) for (const n of [40, 41, 42, 43, 44, 45]) { for (const f of s.silo.floors) if (f.n <= n) f.open = true; put(s, n, 'residences', { rank: 3 }); }
    s.clock.shift = 1; touch(s);
    must(l.have(s) >= l.want, `${l.name}: ${l.goal} is ${l.have(s)} of ${l.want}`);
    const a = lives.legends(s);
    if (!must(a?.actions[0].door?.id === l.id, `${l.name} did not come for ${l.goal}`)) continue;
    apply(s, a.actions);
    const d = lives.atDoor(s), n = count(s), let_ = lives.letIn(s);
    must(d.person.stars === 5 && d.person.talent === l.talent && let_.ok, `${l.name} is ${d.person.talent} ${d.person.stars}`);
    // Met or not, they come in.
    const t = again(s).state; t.clock.cycle = t.door.until; const by = lives.legends(touch(t)); apply(t, by.actions); must(count(t) === n + 1 && !t.door && by.news[0].text.startsWith(legendName(l)), `${l.name} waited, and did not come in`);
    apply(s, let_.actions); must(count(s) === n + 1 && !s.door && s.flags[`legend_${l.id}`], `${l.name} was let in, and is not here`);
    must(!lives.legends(touch(s)), 'and another came the same day');
  }
  const s = again(base).state; for (const f of Object.values(COME)) f(s); s.raids.coming = { from: 17, day: 99, enemy: 'scrappers', count: 9, strength: 50 }; s.clock.shift = 1;
  must(!lives.legends(touch(s)), 'one came with raiders on the way');
  none(wrong, 'each of the eleven comes when their time has come, one at a time, and comes in met or not');

  // What each of them says they change is what changes.
  const power = list(), say = (id, is, what) => power.must(is, `${getLegend(id).name}, "${getLegend(id).power}": ${what}`);
  const both = (id, prepare = () => {}) => [false, true].map((on) => { const x = again(olds[2].state).state; calm(x); prepare(x); if (on) x.flags[`legend_${id}`] = 1; else delete x.flags[`legend_${id}`]; return touch(x); });
  const open = (x, type) => rooms(x, type).filter((y) => inUse(x, y) && y.staff.length).length;
  { const [a, b] = both('tinker'), d = reckon(b).scrap - reckon(a).scrap; say('tinker', Math.abs(d - 30 * open(a, 'recycling')) < 1e-6 && open(a, 'recycling'), `${d} more from ${open(a, 'recycling')}`); }
  { const [a, b] = both('stoker'), d = reckon(b).power.made - reckon(a).power.made; say('stoker', d === 10 * open(a, 'generator_hall'), `${d} more from ${open(a, 'generator_hall')}`); }
  { const [a, b] = both('wall'), d = fights.doorStrength(b).strength - fights.doorStrength(a).strength; say('wall', d === 40, d); }
  { const [a, b] = both('locksmith'), d = build.levelCost(build.nextLevel(a), a) - build.levelCost(build.nextLevel(b), b); say('locksmith', d === 40, d); }
  { const [a, b] = both('cook'), d = [...comforts(a).homes].map(([id, h]) => comforts(b).homes.get(id).value - h.value); say('cook', d.every((x) => x === 5 || x < 5 && x >= 0), d); }
  { const [a, b] = both('mapmaker'), trip = { haul: { scrap: 100 }, take: false }, d = fights.haulOf(b, trip).scrap - fights.haulOf(a, trip).scrap; say('mapmaker', d === 100, d); }
  { const [a, b] = both('reader'), d = reckon(b).food.made - reckon(a).food.made; say('reader', d > 0, d); }
  { const [a, b] = both('surgeon', (x) => { for (const y of rooms(x, 'clinic')) y.wrecked = true; }), d = bedDays(a) - bedDays(b); say('surgeon', d === 1, d); }
  { const [a, b] = both('envoy', (x) => { x.stores.scrap = 1e4; }), d = [a, b].map((x) => rivals.gift(x, 19).by); say('envoy', d[1] === 2 * d[0], d); }
  { const [a, b] = both('own'), d = [a, b].map((x) => lives.partsToGrow(x, { age: 0 })); say('own', d[0] - d[1] === DAY, d); }
  { const many = (x) => { x.stats.most = 60; delete x.flags.groupAt; x.moods = [{ n: 40, text: 'x', until: 1e6 }]; x.short = { food: 0, water: 0 }; let sum = 0, n = 0; for (let i = 0; i < 40; i++) { x.clock.cycle = 400 + i * DAY; const a = groups(touch(x)); for (const p of a?.actions[0].group.people || []) if (!isChild(p)) { sum += p.stars; n++; } } return sum / n; }, [a, b] = both('voice').map(many); say('voice', Math.abs(b - a - 1) < 0.1, `${a.toFixed(2)} and ${b.toFixed(2)} stars`); }
  none(power.wrong, 'and what each of them says they change is what changes');
}

/** Somebody born here with five stars is the twelfth. */
function ofOurs(olds) {
  const s = calm(again(olds[2].state).state); delete s.flags.legend_own;
  const p = everybody(s).find((x) => canWork(x) && !x.legend && x.room && getRoom(s.silo.rooms[x.room].type).talent === x.talent);
  Object.assign(p, { born: true, stars: 4, learned: 30 - 1 / DAY });
  const out = lives.learn(touch(s)); apply(s, out.actions);
  ok(p.stars === 5 && p.legend === 'own' && s.flags.legend_own && out.news.some((n) => n.kind === 'legend'), 'somebody born here with 5 stars is the First of Ours', JSON.stringify([p.stars, p.legend]));
}

// ---------------------------------------------------------------- questions ---

/** What an answer says it did, in words, against what it did. */
function told(before, after, did, open) {
  const off = [], sum = (re) => [...did.matchAll(re)].reduce((n, m) => n + Number(m[1]), 0);
  const is = (what, a, b) => { if (Math.abs(a - b) > 1e-6) off.push(`${what}: said ${a}, and it was ${b}`); };
  is('scrap', sum(/\+(\d+) scrap/g) - sum(/−(\d+) scrap/g), after.stores.scrap - before.stores.scrap);
  const more = /(\d+) more people live here/.exec(did), one = /One more person lives here/.test(did), gone = /leaves\./.test(did) ? 1 : 0;
  is('people', (more ? Number(more[1]) : one ? 1 : 0) - gone, count(after) - count(before));
  const moods = after.moods.slice(before.moods.length), said = /People are (happier|less happy) for (\d+) days?/.exec(did);
  if (!!said !== !!moods.length || (said && ((said[1] === 'happier') !== moods[0].n > 0 || Number(said[2]) !== moods[0].until - after.clock.day))) off.push(`the mood: said "${said?.[0]}", and it was ${JSON.stringify(moods)}`);
  const hurtNow = everybody(after).filter((p) => p.hurt && !before.people[p.id]?.hurt), h = /is hurt for (\d+) days?/.exec(did);
  if (!!h !== !!hurtNow.length || (h && hurtNow[0].hurt !== Number(h[1]))) off.push(`hurt: said "${h?.[0]}", and it was ${hurtNow.map((p) => p.hurt)}`);
  const well = everybody(before).filter((p) => p.hurt && after.people[p.id] && !after.people[p.id].hurt).length;
  if (well !== (/is well again/.test(did) ? 1 : 0) || (after.stats.healed || 0) - (before.stats.healed || 0) !== well || everybody(after).some((p) => !p.hurt && p.last)) off.push(`${well} are well again, and back at work: ${did}`);
  const trade = everybody(before).filter((p) => after.people[p.id] && after.people[p.id].talent !== p.talent).length;
  if (trade > (/ now\./.test(did) ? 1 : 0)) off.push(`somebody learned a trade: ${did}`);
  for (const m of SILOS) { const d = after.silos[m.id].liking - before.silos[m.id].liking; if (d && !did.includes(`${m.name} likes you ${d > 0 ? 'more' : 'less'}`)) off.push(`${m.name} likes you by ${d}: ${did}`); }
  return off;
}

function asking(olds) {
  const { wrong, must } = list(), seen = new Set(), ways = { risk: 0, later: 0, answers: 0 };
  /** The same silo with everything a question might want: beds, a couple, somebody hurt, a radio that hears everybody. */
  const ready = ({ state }) => {
    const g = again(state), s = calm(g.state);
    s.stats.most = 500; s.silo.floors.forEach((f) => { if (f.n <= 90) f.open = true; f.asleep = 0; f.lodgers = null; });
    for (const [i, type] of ['radio_room', 'clinic', 'cafeteria', 'residences', 'residences', 'hydroponics', 'water_reclaimer', 'generator_hall'].entries()) put(s, 80 + i, type, { rank: 3 });
    touch(s); g.settle();
    for (const n of ['80', '81', '82', '87']) { const x = s.silo.rooms[n]; for (const p of everybody(s).filter((q) => canWork(q) && !q.pin && !['80', '81', '82', '87'].includes(q.room)).slice(0, placesIn(x) - x.staff.length)) apply(s, [{ type: 'PLACE', who: p.id, room: n, pin: true }]); }
    const p = everybody(s).find((q) => canWork(q) && !q.pin); apply(s, [{ type: 'HURT', who: p.id }]);
    everybody(s).filter((q) => canWork(q) && !q.pin)[1].age = 66;
    s.clock.day = Math.max(30, s.clock.day); s.clock.cycle = (s.clock.day - 1) * DAY + 1; s.clock.shift = 1; s.stores.scrap = 5000; s.questions.last = 0;
    for (const m of SILOS) Object.assign(s.silos[m.id], { met: true });
    return touch(s);
  };
  const states = olds.slice(1).map(ready);
  { const s = states[0]; everybody(s).filter(isChild).slice(0, 2).forEach((p) => { p.age = 9; }); apply(s, rooms(s, 'schoolhouse').map((x) => ({ type: 'ROOM', id: x.id, patch: { wrecked: true } }))); everybody(s).filter((p) => !p.born && !p.legend).slice(0, 3).forEach((p) => { p.joined = s.clock.day - 2; }); s.silos[6].stance = 'wary'; touch(s); }
  for (const q of QUESTIONS) for (const base of states) {
    // Every other question has been asked today, so it is this one or none.
    const s = structuredClone(base); s.questions.asked = Object.fromEntries(QUESTIONS.filter((x) => x !== q).map((x) => [x.id, s.clock.day])); touch(s);
    const asks = questions.part(s);
    if (!asks) continue;
    must(asks.actions[0].question.id === q.id, `${q.id} came out as ${asks.actions[0].question.id}`);
    seen.add(q.id);
    apply(s, asks.actions);
    const w = questions.waiting(s);
    for (const t of badWords(w.text)) must(false, `${q.id}: ${t}`);
    must(!/[{}]/.test(w.text) && w.answers.length >= 2 && w.answers.some((a) => a.ok), `${q.id}: ${w.text} ${w.answers.map((a) => a.why)}`);
    for (const id of [w.a, w.b]) if (s.people[id]) {
      const t = structuredClone(s); apply(t, [{ type: 'DIE', who: id, cause: 'Old age' }]);
      must(!questions.waiting(t), `${q.id} is still asked with one of them dead`);
    }
    for (const [n, shown] of w.answers.entries()) {
      for (const t of [shown.label, shown.does, shown.why].filter(Boolean).flatMap(badWords)) must(false, `${q.id}, answer ${n + 1}: ${t}`);
      if (!shown.ok) { must(shown.why && !questions.answer(s, n).ok, `${q.id}, answer ${n + 1} is off without a reason`); continue; }
      const went = new Set();
      for (let day = 0; day < 40 && went.size < (shown.risk ? 2 : 1); day++) {
        const t = structuredClone(s); t.questions.open.day = s.clock.day - day; touch(t);
        const before = structuredClone(t), a = questions.answer(t, n);
        if (went.has(a.went)) continue;
        went.add(a.went); ways.answers++; if (a.went === 'bad') ways.risk++;
        apply(t, a.actions);
        const off = told(before, t, a.did, before.questions.open);
        apply(t, findHomes(t, { only: true })?.actions); apply(t, settle(t)); // as the game does after every choice
        for (const x of [...off, ...[a.say, a.did].flatMap(badWords), ...checkState(t)]) must(false, `${q.id}, answer ${n + 1}, ${a.went}: ${x}`);
        must(!/[{}]/.test(a.say) && a.say && !t.questions.open, `${q.id}, answer ${n + 1}: ${a.say}`);
        if (a.went === 'good') { const cost = Object.entries(shown.cost || {}).map(([k, v]) => `−${v} ${k}.`).join(' '); must(a.did.replace('You will hear more about it.', '').trim() === [cost, shown.does].filter(Boolean).join(' '), `${q.id}, answer ${n + 1}: the button said "${cost} ${shown.does}", and it was "${a.did}"`); }
        // And what comes of it later.
        const later = t.questions.later.at(-1);
        must(!!later === !!(getQuestion(q.id).answers[n].later && a.went === 'good') && (!later || /You will hear more/.test(a.did)), `${q.id}, answer ${n + 1}: ${a.did}`);
        if (later) {
          ways.later++; t.clock.day = later.day; t.moods = []; touch(t);
          const was = structuredClone(t), out = questions.day(t); apply(t, out.actions);
          must(out.news.length === 1 && !t.questions.later.length, `${q.id}: nothing came of it`);
          for (const x of [...told(was, t, out.news[0].text, later), ...badWords(out.news[0].text)]) must(false, `${q.id}, later: ${x}`);
        }
      }
      must(went.size === (shown.risk ? 2 : 1), `${q.id}, answer ${n + 1}: ${shown.risk} in 10 for something else, and it never came`);
    }
    break;
  }
  none(QUESTIONS.filter((q) => !seen.has(q.id)).map((q) => q.id), `each of the ${QUESTIONS.length} questions can come`);
  none(wrong, `and each answer does what it says, in words and in numbers (${ways.answers} ways, ${ways.risk} of them bad luck, and ${ways.later} with more to come)`);
}

// ----------------------------------------------------- thieves, and the ends ---

function hiding(olds) {
  const { wrong, must } = list(), s = calm(again(olds[1].state).state), n = emptyLevels(s)[0] ?? s.silo.floors.findIndex((f) => !f.open) + 1;
  s.silo.floors[n - 1].open = true; s.silo.floors[n - 1].opened = s.clock.day;
  s.stores.scrap = 500; for (const f of s.silo.floors) f.thief = null;
  const tries = (days) => { let k = 0; for (let i = 0; i < 400; i++) { const t = { ...s, clock: { ...s.clock, day: s.clock.day + days }, meta: { ...s.meta, seed: i } }; t.silo.floors[n - 1].opened = s.clock.day; k += thieves.day(t).actions.some((a) => a.patch?.thief) ? 1 : 0; } return k / 400; };
  s.flags.thiefAt = -9; for (const m of emptyLevels(s)) if (m !== n) put(s, m, 'park');
  touch(s);
  must(tries(2) === 0 && Math.abs(tries(3) - BAL.thieves.chance) < 0.06, `a thief after 2 days ${tries(2)}, after 3 ${tries(3)}`);
  s.silo.floors[n - 1].thief = 5; s.silo.floors[n - 1].thiefSince = s.clock.day; touch(s);
  const out = thieves.day(s), take = Math.round(count(s) / 2); must(out.actions.find((a) => a.type === 'STORES').add.scrap === -take && out.news[0].text.includes(`${take} scrap`), `${take}: ${out.news[0].text}`);
  apply(s, thieves.catchThief(s, n).actions); must(!s.silo.floors[n - 1].thief && !thieves.day(touch(s)).actions.some((a) => a.type === 'STORES'), 'caught, and still stealing');
  // Something built there leaves nowhere to hide.
  s.silo.floors[n - 1].thief = 5; put(s, n, 'park'); must(!s.silo.floors[n - 1].thief && !thieves.quiet(touch(s)).length, 'a thief in a Park');
  none(wrong, 'a thief comes to a level three days empty, takes half a scrap for each person, and is gone when tapped or when something is built');
}

function theEnds(olds) {
  const { wrong, must } = list(), g = again(olds[2].state), s = calm(g.state);
  const over = (id) => { touch(s); const a = endings.day(s); if (!must(a?.actions[0].ending === id, `${id}: ${JSON.stringify(a)}`)) return; apply(s, a.actions); must(s.meta.gameOver.reason === 'won' && !endings.day(s), 'twice'); apply(s, [{ type: 'KEEP_PLAYING' }]); must(!s.meta.gameOver && !endings.day(touch(s)), `${id} ends the game again, after playing on`); };
  must(!endings.day(s), 'over already');
  for (const m of SILOS.slice(0, 7)) apply(s, [{ type: 'SILO', id: m.id, patch: { stance: 'friend', liking: 60 } }]); must(!endings.day(touch(s)), 'seven friends are enough');
  apply(s, [{ type: 'SILO', id: SILOS[7].id, patch: { stance: 'friend', liking: 60 } }]); over('friends');
  for (const m of SILOS.slice(8, 11)) apply(s, [{ type: 'SILO', id: m.id, patch: { stance: 'taken', taken: true } }]); over('taken');
  apply(s, [{ type: 'PAGES', n: 2 }]); must(!endings.day(touch(s)), 'two pages are enough'); apply(s, [{ type: 'PAGES', n: 1 }]); over('record');
  // The day it is won is a day like any other: nobody's news is lost, and nobody misses their morning.
  const won = again(olds[2].state), on = again(olds[2].state);
  for (const c of [won, on]) { for (const m of SILOS) apply(c.state, [{ type: 'SILO', id: m.id, patch: { stance: 'friend', liking: 60 } }]); apply(c.state, [{ type: 'HURT', who: everybody(c.state)[3].id, days: 1 }]); }
  on.state.meta.endings.push('friends');
  for (const c of [won, on]) { touch(c.state); c.runParts(4 - c.state.clock.shift); }
  must(won.state.meta.gameOver?.reason === 'won', 'not won'); must(JSON.stringify([won.state.diary, won.state.people]) === JSON.stringify([on.state.diary, on.state.people]), 'the morning it is won some of the news is lost');
  // Nobody left is the other end.
  for (const p of everybody(s)) apply(s, [{ type: 'LEAVE', who: p.id }]); s.group = null; s.silo.floors.forEach((f) => { f.asleep = 0; }); touch(s);
  g.runParts(1); must(s.meta.gameOver?.reason === 'empty' || count(s) > 0, 'nobody is left, and it goes on');
  // Presents and squads are enough to make friends and to take a silo.
  const t = calm(again(olds[2].state).state); t.stores.scrap = 1e5; let days = 0;
  while (t.silos[6].stance !== 'friend' && days++ < 20) { t.clock.day++; const a = rivals.gift(touch(t), 6); must(a.ok, a.why); apply(t, a.actions); }
  must(days <= 4, `Selby is a friend after ${days} presents`);
  none(wrong, 'each of the three endings comes when it is said to, once, and you can play on');
}

/** One day runs on into the next, and the clock stands still only for a new silo and for a fight. */
function clock(olds) {
  const { wrong, must } = list(), g = newSilo({ seed: 31 }), s = g.state;
  must(s.wait === 'start' && s.clock.day === 1, 'a new silo waits');
  look(g, 'sensible'); must(s.wait === null, `with a Farm and a Water Plant it waits for ${s.wait}`);
  let parts = 0, waits = 0; play(g, 20, 'sensible', (x) => { parts++; must(x.clock.cycle === parts, `part ${x.clock.cycle}, after ${parts}`); if (x.wait) waits++; });
  must(!waits, `the clock was waiting ${waits} times`);
  // Everything that is certain to happen is on time.
  const h = again(olds[2].state), t = calm(h.state), next = lives.nextThings(t).filter((x) => ['grown', 'room', 'door'].includes(x.kind));
  for (const x of next.slice(0, 4)) { const c = again(t); run(c, x.parts); const p = c.state.people[x.who]; must(x.kind === 'grown' ? !p || !isChild(p) : x.kind === 'room' ? !isBusy(c.state, roomOn(c.state, x.floor)) : c.state.silo.floors[x.floor - 1].open, `${x.text} in ${x.parts} parts, and it was not so`); }
  must(groupNext(t) == null || groupNext(t) > 0, `a group in ${groupNext(t)} parts`);
  none(wrong, 'the days run on by themselves, and what is certain to happen happens on time');
}

/** A Market brings half a scrap a day from everybody who lives near one. */
function market() {
  const s = begin(newSilo({ seed: 6 })).state; for (let n = 9; n <= 20; n++) apply(s, [{ type: 'LEVEL', floor: n }]);
  const x = put(s, 5, 'market'); for (const p of everybody(s).filter((q) => canWork(q) && s.silo.rooms[q.room]?.type === 'recycling').slice(0, 2)) apply(s, [{ type: 'PLACE', who: p.id, room: x.id }]);
  touch(s); const near = everybody(s).filter((p) => ['2', '3'].includes(p.home)).length;
  ok(reckon(s).makes.get(x.id) === near / 2 && near === 20, 'a Market brings half a scrap a day from everybody who lives near it', `${reckon(s).makes.get(x.id)} from ${near}`);
}

if (isMain(import.meta.url)) {
  const olds = ages([3, 4], [7, 16, 30, 44]).sort((a, b) => a.day - b.day).filter((x, i) => i % 2 === (i >> 1) % 2 || x.day === 30); // some of one, some of the other
  const trio = [olds[0], olds[1], olds.find((x) => x.day === 30), olds.at(-1)];
  whereToLive();
  holdStill(olds);
  whereToWork(trio);
  babies();
  families();
  relatives();
  whoGoes(trio[3]);
  slowly(trio[3]);
  stars();
  atTheGate(trio);
  sleepers(trio);
  fiveHundred(trio[3]);
  hunger(trio);
  raiders(trio);
  hurt(trio);
  trips(trio);
  theTwelve(trio);
  ofOurs(trio);
  asking(trio);
  hiding(trio);
  theEnds(trio);
  clock(trio);
  market();
  finish();
}
