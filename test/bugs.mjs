#!/usr/bin/env node
/**
 * bugs.mjs — one check for every bug that has been fixed here, each of which
 * fails if the fix is taken out. No browser. Run: node test/bugs.mjs
 */

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { Store } from '../src/core/store.js';
import { registerCoreReducers } from '../src/core/reducers.js';
import { createNewGame, rehydrate } from '../src/core/newgame.js';
import { MIGRATIONS } from '../src/core/migrations.js';
import { Autosave, exportSave, importSave } from '../src/core/save.js';
import { Game } from '../src/core/game.js';
import { BAL, TIME } from '../src/config/balance.js';
import { CRISIS_LIST, FLAVOUR } from '../src/data/events.js';
import { manifestFor } from '../src/data/sections.js';
import { autoAssign } from '../src/sim/jobs.js';
import * as build from '../src/sim/build.js';
import * as economy from '../src/sim/economy.js';
import * as order from '../src/sim/order.js';
import * as decisions from '../src/sim/decisions.js';
import { directives, topDirective } from '../src/sim/directives.js';
import * as people from '../src/sim/people.js';
import { resolveExpedition, riskPreview } from '../src/sim/expedition.js';
import { checkEndings } from '../src/sim/events.js';
import { makeCitizen, fullName, readEnvironment, simulateDay as peopleDay } from '../src/sim/population.js';
import { streamFor } from '../src/core/rng.js';
import { citizensInView } from '../src/render/citizens.js';
import { readable } from '../src/ui/panels/log.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let failed = 0;
const ok = (m) => console.log(`  ok   ${m}`);
const fail = (m) => { failed++; console.log(`  FAIL ${m}`); };
const check = (name, pass, why = '') => (pass ? ok(name) : fail(why ? `${name}: ${why}` : name));
/** A check that throws is a check that failed, and the rest still run. */
function group(name, fn) {
  try {
    fn();
  } catch (err) {
    fail(`${name}: ${err.message}`);
  }
}

registerCoreReducers();
const fresh = (seed = 0xb065) => {
  const store = new Store(createNewGame({ seed, now: 1_700_000_000_000 }));
  store.silent = true;
  // Level 4, unsealed: the first floor whose rooms all come dark.
  store.dispatch({ type: 'EXCAVATION_COMPLETE', floor: 4, manifest: manifestFor(4) });
  const game = new Game(store);
  return { store, game, get s() { return store.state; } };
};
const crewed = (seed) => {
  const g = fresh(seed);
  g.store.dispatchAll(autoAssign(g.s));
  return g;
};
const all = (s) => s.citizenIds.map((id) => s.citizens[id]);
const adults = (s) => all(s).filter((c) => c.age >= BAL.citizens.workingAgeMin);
const roomsOf = (s) => Object.values(s.silo.rooms);
/** The first sealed level with one of these on it. */
const floorWith = (type) => {
  for (let n = 5; n <= BAL.silo.totalFloors; n++) if (manifestFor(n).some((r) => r.type === type)) return n;
  throw new Error(`no level has a ${type}`);
};
const open = (g, floor) => g.store.dispatch({ type: 'EXCAVATION_COMPLETE', floor, manifest: manifestFor(floor) });
const darkRoom = (s) => roomsOf(s).find((r) => r.found);
const openCase = (g, extra = {}) => {
  const [victim, a, b, c] = adults(g.s);
  g.store.dispatch({ type: 'CITIZEN_DIE', id: victim.id, cause: 'murder', text: 'Found on the stairs.' });
  const inv = {
    id: 900, victimId: victim.id, culpritId: a.id, suspects: [a.id, b.id, c.id],
    evidence: { [a.id]: 9, [b.id]: 5, [c.id]: 2 }, openedDay: g.s.clock.day, resolvesDay: g.s.clock.day + 2,
    verdict: null, ...extra,
  };
  g.store.dispatch({ type: 'INVESTIGATION_OPEN', investigation: inv });
  return { inv, victim, a, b, c };
};
const caseOf = (g) => g.s.order.investigations.find((i) => i.id === 900);

console.log('\nLAW');

group('closing a case unsolved', () => {
  const g = fresh();
  const { inv, victim } = openCase(g);
  g.store.dispatchAll(order.deliverVerdict(g.s, inv.id, null, 'unsolved'));
  check('a murder case can be closed unsolved', caseOf(g).verdict?.sentence === 'unsolved');
  check('closing it says whose case it was', g.s.log.at(-1).text.includes(victim.lastName));
});

group('the case is announced once', () => {
  const g = fresh();
  openCase(g);
  const lines = () => g.s.log.filter((e) => /ready for a verdict/.test(e.text)).length;
  const asked = () => g.s.decisions.open.filter((d) => d.kind === 'verdict').length;
  let most = 0;
  for (let day = 0; day < 4; day++) {
    g.s.clock.day++;
    g.store.dispatchAll(order.simulateDay(g.s, { rng: streamFor(1, 'x', day) }));
    most = Math.max(most, asked());
  }
  check('"ready for a verdict" is logged once, not every day', lines() === 1, `${lines()} times`);
  check('a finished case asks the mayor once', most === 1, `${most} questions open`);
  const d = g.s.decisions.open.find((x) => x.kind === 'verdict');
  g.store.dispatchAll(order.deliverVerdict(g.s, 900, caseOf(g).suspects[1], 'imprison'));
  check('answering on the Order panel takes the question off the desk',
    d && !g.s.decisions.open.some((x) => x.id === d.id));
});

group('prisoners', () => {
  const g = fresh();
  const { a, b } = openCase(g);
  g.store.dispatchAll(order.deliverVerdict(g.s, 900, a.id, 'imprison'));
  check('a verdict puts them in holding with a day to be let out',
    a.status === 'imprisoned' && a.releaseDay === g.s.clock.day + BAL.people.sentenceDays);

  const room = roomsOf(g.s).find((r) => economy.inService(r));
  g.store.dispatch({ type: 'CITIZEN_ASSIGN', citizenId: a.id, roomId: room.id });
  check('a prisoner cannot be posted', a.status === 'imprisoned' && !a.job && !room.staff.includes(a.id));
  g.store.dispatch({ type: 'CITIZEN_ASSIGN', citizenId: a.id, roomId: null });
  check('taking a post off a prisoner does not let them out', a.status === 'imprisoned');
  g.store.dispatch({ type: 'SQUAD_CREATE', name: 'A' });
  const squad = Object.values(g.s.military.squads)[0];
  g.store.dispatch({ type: 'SQUAD_MEMBER', squadId: squad.id, citizenId: a.id, add: true });
  check('a prisoner cannot be put in a squad', !squad.members.includes(a.id));

  g.s.clock.day = a.releaseDay;
  g.store.dispatchAll(order.simulateDay(g.s, { rng: streamFor(1, 'x') }));
  g.store.dispatchAll(order.simulateDay(g.s, { rng: streamFor(1, 'y') }));
  const asked = g.s.decisions.open.filter((d) => d.kind === 'release');
  check('somebody who has served their time comes up for release, once', asked.length === 1, `${asked.length} questions`);
  g.s.clock.day += 10;
  g.store.dispatchAll(decisions.simulateDay(g.s));
  check('if nobody answers they are let out', a.status === 'idle', a.status);

  g.store.dispatch({ type: 'CITIZEN_IMPRISON', id: b.id, untilDay: g.s.clock.day + 5 });
  g.store.dispatchAll(order.prisonerActions(g.s, b.id, 'free'));
  check('a prisoner can be let out early', b.status === 'idle');
});

group('who can be a suspect', () => {
  // Everybody but seven grown people is a child, outside or in a cell, and
  // there is a crime every day: whoever is named has to be one of the seven.
  const g = fresh(5);
  const grown = adults(g.s);
  const free = new Set(grown.slice(0, 7).map((c) => c.id));
  for (const c of grown.slice(7)) c.status = Number(c.id) % 2 ? 'expedition' : 'imprisoned';
  for (const c of grown.slice(7)) c.releaseDay = 1e9;
  for (const c of all(g.s)) if (!grown.includes(c)) c.age = 9;
  g.s.order.value = 5;
  const chance = BAL.order.crime.baseChancePerDay;
  BAL.order.crime.baseChancePerDay = 9;
  let cases = 0;
  const wrong = new Set();
  try {
    for (let day = 1; day < 400; day++) {
      g.s.clock.day = day;
      for (const a of order.simulateDay(g.s, { rng: streamFor(9, 'crime', day) })) {
        if (a.type !== 'INVESTIGATION_OPEN') continue;
        cases++;
        const i = a.investigation;
        for (const id of [i.victimId, i.culpritId, ...i.suspects]) if (!free.has(id)) wrong.add(id);
      }
    }
  } finally {
    BAL.order.crime.baseChancePerDay = chance;
  }
  check('murders name grown people who were in the building', cases > 3 && !wrong.size,
    `${cases} cases, ${wrong.size} people who could not have been there`);
});

console.log('\nPEOPLE LEAVING');

group('exile', () => {
  const g = crewed();
  const c = adults(g.s).find((x) => x.job);
  g.store.dispatch({ type: 'SQUAD_CREATE', name: 'A' });
  const squad = Object.values(g.s.military.squads)[0];
  g.store.dispatch({ type: 'SQUAD_MEMBER', squadId: squad.id, citizenId: c.id, add: true });
  g.s.military.gear.g9 = { id: 'g9', slot: 'weapon', itemId: 'pipe', assignedTo: c.id };
  c.gear = { ...c.gear, weapon: 'g9' };
  g.store.dispatch({ type: 'CITIZEN_EXILE', id: c.id, text: 'Put outside.' });
  check('an exile leaves the squad', !squad.members.includes(c.id) && squad.leaderId !== c.id && c.squadId == null);
  check('an exile leaves their kit on the rack', g.s.military.gear.g9.assignedTo == null);
  check('an exile leaves their post', !roomsOf(g.s).some((r) => r.staff.includes(c.id)));
});

group('ids of the dead', () => {
  const g = fresh();
  const last = all(g.s).reduce((m, c) => (Number(c.id) > Number(m.id) ? c : m));
  g.store.dispatch({ type: 'CITIZEN_DIE', id: last.id, cause: 'old age', text: `${last.firstName} died.` });
  const back = rehydrate(structuredClone(g.s));
  const child = makeCitizen(streamFor(1, 'birth'), { age: 0 });
  check('a newborn after a reload does not take a dead person\'s number', !back.citizens[child.id],
    `${child.id} is already somebody`);
});

group('people outside', () => {
  const g = crewed();
  const [c] = adults(g.s).filter((x) => x.job);
  g.store.dispatch({ type: 'CITIZEN_ASSIGN', citizenId: c.id, roomId: null });
  c.status = 'expedition';
  const room = roomsOf(g.s).find((r) => economy.inService(r));
  g.store.dispatch({ type: 'CITIZEN_ASSIGN', citizenId: c.id, roomId: room.id });
  check('somebody outside cannot be posted', c.status === 'expedition' && !c.job);
  g.store.dispatch({ type: 'CITIZEN_ASSIGN', citizenId: c.id, roomId: null });
  check('unposting somebody outside does not bring them home', c.status === 'expedition');
  check('somebody outside is offered no posts, and told why',
    !people.openPostsFor(g.s, c).length && /outside/.test(people.canPost(c).reason));

  c.pregnantUntilDay = 0;
  const born = (st) => peopleDay(g.s, { }).filter((a) => a.type === 'CITIZEN_ADD').length;
  const away = born();
  c.status = 'idle';
  check('a birth waits until the mother is home', away === 0 && born() === 1, `${away} born outside`);
});

group('a party nobody came back from', () => {
  const g = crewed(0xdead);
  g.store.dispatch({ type: 'SQUAD_CREATE', name: 'Lost' });
  const squad = Object.values(g.s.military.squads)[0];
  let wiped = 0;
  let carried = 0;
  for (let n = 0; n < 40; n++) {
    const party = adults(g.s).slice(0, 2);
    for (const c of party) { c.health = 1; c.radiation = 95; }
    const exp = {
      id: 5000 + n, squadId: squad.id, band: 'scar', target: null, purpose: 'salvage',
      launchDay: 0, returnDay: 0, roster: party.map((c) => c.id), leaderId: party[0].id, resolved: false,
    };
    const { actions } = resolveExpedition(g.s, exp);
    const done = actions.find((a) => a.type === 'EXPEDITION_RESOLVE');
    if (!done || (done.survivors || []).length) continue;
    wiped++;
    if (Object.values(done.loot || {}).some(Boolean) || Object.keys(done.artifacts || {}).length || (done.recruits || []).length) carried++;
  }
  check('a wiped party brings nothing home', wiped > 0 && carried === 0, `${carried} of ${wiped} wiped parties did`);
});

console.log('\nDARK ROOMS');

group('dark rooms', () => {
  const g = crewed();
  const dark = darkRoom(g.s);
  check('there is a dark room to test with', !!dark);
  const c = adults(g.s)[0];
  const before = c.job;
  g.store.dispatch({ type: 'CITIZEN_ASSIGN', citizenId: c.id, roomId: dark.id });
  check('nobody can be posted to a dark room', !dark.staff.includes(c.id) && c.job === before);
  check('runningRooms leaves the dark ones out',
    economy.runningRooms(g.s).length === roomsOf(g.s).filter((r) => !r.found).length && !economy.runningRooms(g.s).includes(dark));

  for (const r of roomsOf(g.s)) if (r.found) r.condition = 5;
  for (const r of roomsOf(g.s)) if (!r.found) r.condition = 100;
  g.game.runDays(1);
  const worn = g.s.log.filter((e) => /wearing out|failing outright/.test(e.text));
  check('no "wearing out" alert for a room that is already dark', !worn.length, worn[0]?.text);
  g.s.log.length = 0;
  dark.condition = 0;
  for (let n = 0; n < 60; n++) g.store.dispatchAll(build.simulateDay(g.s, streamFor(1, 'decay', n)));
  check('a dark room does not fail all over again', !g.s.log.some((e) => /failed completely/.test(e.text)), g.s.log.at(-1)?.text);
});

group('events and dark rooms', () => {
  const g = fresh();
  for (const r of roomsOf(g.s)) { r.found = true; r.powered = false; r.condition = 10; }
  const list = [...CRISIS_LIST, ...FLAVOUR];
  const roomy = list.filter((e) => /runningRooms|working|silo\.rooms/.test(String(e.requires)));
  const open = roomy.filter((e) => e.requires(g.s));
  check('no event happens to a room that is dark', roomy.length >= 4 && !open.length, open.map((e) => e.id).join(', '));
});

group('walking about in dark rooms', () => {
  const g = fresh();
  g.store.dispatchAll(autoAssign(g.s));
  open(g, floorWith('clinic'));
  const dark = roomsOf(g.s).find((r) => r.type === 'clinic');
  for (const c of all(g.s)) c.health = 20;
  g.s.clock.shift = 4;
  g.s.clock.cycle += 777; // the renderer remembers which rooms are where by cycle
  const cam = {
    camY: -20, time: 0, drawn: 0,
    viewWorldH: () => 838, visibleFloorRange: () => ({ from: 1, to: 22 }),
  };
  let toClinic = 0;
  let talking = 0;
  for (let k = 0; k < 400; k++) {
    cam.time = k * 3000;
    cam.drawn = 0;
    for (const p of citizensInView(g.s, cam)) {
      if (p.stair && p.purpose === 'clinic') toClinic++;
    }
  }
  for (const c of all(g.s)) c.health = 100;
  for (let k = 0; k < 40; k++) {
    cam.time = k * 700;
    cam.drawn = 0;
    talking += citizensInView(g.s, cam).filter((p) => p.action === 'talk').length;
  }
  check('nobody walks to a clinic that is dark', dark?.found && toClinic === 0, `${toClinic} did`);
  check('people off shift stand and talk to each other', talking > 0);
});

group('joining a dark room', () => {
  const g = fresh();
  const room = roomsOf(g.s).find((r) => r.type === 'residences' && r.width === 1 && !r.found)
    || Object.assign(roomsOf(g.s).find((r) => !r.found), { type: 'residences', width: 1 });
  const joins = (found) => {
    const s = structuredClone(g.s);
    const beside = { ...structuredClone(room), id: 'next', slot: room.slot + 1, found, powered: !found };
    s.silo.rooms = { [room.id]: { ...s.silo.rooms[room.id], powered: true }, next: beside };
    const slots = Array(BAL.silo.slotsPerFloor).fill(null);
    slots[room.slot] = room.id;
    slots[room.slot + 1] = 'next';
    s.silo.floors[room.floor - 1].slots = slots;
    return build.joinNeighbours(s, room.id).filter((a) => a.type === 'ROOM_JOIN').length;
  };
  check('a room joins its own kind when both run', joins(false) === 1, `${joins(false)} joins`);
  check('a room does not join a dark one', joins(true) === 0, `${joins(true)} joins`);
});

group('repair', () => {
  const g = fresh();
  for (const k of Object.keys(g.s.resources)) g.s.resources[k] = 1e5;
  const room = roomsOf(g.s).find((r) => economy.inService(r));
  room.condition = 63.4;
  g.store.dispatchAll(build.repair(g.s, room.id));
  check('a full repair ends at 100, not 99', room.condition === 100, String(room.condition));

  const dark = darkRoom(g.s);
  dark.condition = 99.4;
  const can = build.canRepair(g.s, dark.id);
  if (can.ok) g.store.dispatchAll(build.repair(g.s, dark.id));
  check('a dark room at 99 can still be put back into service', can.ok && !dark.found, can.reason);
});

group('the school order', () => {
  const g = fresh();
  g.s.research.completed.push('deep_excavation_1');
  for (const k of ['scrap', 'parts', 'alloy']) g.s.resources[k] = 5000;
  g.store.dispatchAll(autoAssign(g.s));
  roomsOf(g.s).find((r) => r.type === 'generator_hall').level = 4; // lights to spare
  adults(g.s)[0].age = BAL.citizens.schoolMinAge + 1;
  open(g, floorWith('schoolhouse'));
  const school = roomsOf(g.s).find((r) => r.type === 'schoolhouse');
  const asked = directives(g.s).find((d) => d.id === 'schoolhouse');
  check('children with a dark Schoolhouse standing there get an order to restore it',
    school && asked?.roomId === school.id, asked?.text || 'no order');
});

console.log('\nTHE LOG');

group('numbering', () => {
  const g = fresh();
  for (let i = 0; i < 900; i++) g.store.dispatch({ type: 'LOG', entry: { kind: 'plain', text: `line ${i}` } });
  const mark = g.s.stats.logSeq;
  const length = g.s.log.length;
  const c = adults(g.s)[0];
  g.store.dispatch({ type: 'CITIZEN_DIE', id: c.id, cause: 'old age', text: 'The one that matters.' });
  const missed = g.s.log.slice(length);
  const seen = g.s.log.filter((e) => e.seq > mark);
  check('a death is still new when the log is full',
    !missed.length && seen.some((e) => e.text === 'The one that matters.'));
  check('the shift report counts by number, not by length', /e\.seq \|\| 0\) > prev\.logSeq/.test(src('src/ui/shell.js')));
});

group('reading the log', () => {
  const e = (day, kind, text) => ({ day, kind, text });
  const blocks = readable([
    e(1, 'plain', 'a'), e(1, 'alert', 'Seven at the airlock.'), e(1, 'combat', 'r1'), e(1, 'combat', 'r2'),
    e(1, 'death', 'd'), e(2, 'combat', 'r3'),
  ]);
  check('a fight is one block with its rounds folded under it',
    blocks.length === 4 && blocks[1].group === 'fight' && blocks[1].rounds.length === 2 && blocks[2].group === 'death');
});

group('an uprising is told once', () => {
  const g = crewed();
  for (const c of adults(g.s)) { c.morale = 1; c.traits = ['dissident']; }
  for (const c of adults(g.s).slice(0, 4)) { c.morale = 90; c.traits = ['loyalist']; }
  g.s.order.value = 1;
  g.s.order.daysBelowThreshold = 99;
  let actions = [];
  for (let n = 0; n < 200 && !actions.some((a) => a.type === 'LOG_MANY'); n++) {
    g.s.clock.day++;
    actions = order.simulateDay(g.s, { rng: streamFor(3, 'rise', n) });
  }
  const lines = actions.filter((a) => a.type === 'LOG_MANY').flatMap((a) => a.entries);
  const seen = new Set(lines.map((l) => l.text));
  check('an uprising writes its fight into the log once, as a fight',
    lines.length > 0 && seen.size === lines.length && lines.every((l) => l.kind === 'combat'),
    `${lines.length} lines, ${seen.size} different`);
});

console.log('\nWHO SOMEBODY IS');

group('couples', () => {
  const g = fresh();
  const [a, b, c] = adults(g.s);
  for (const x of [a, b, c]) { x.age = 25; x.health = 100; x.relationships = {}; x.squadId = null; x.lastName = `Name${x.id}`; }
  a.partnerId = b.id; b.partnerId = a.id;
  a.relationships = { [b.id]: 65, [c.id]: 99 }; b.relationships = { [a.id]: 65 }; c.relationships = { [a.id]: 99 };
  for (const x of all(g.s)) if (![a, b, c].includes(x)) x.age = 60;
  g.s.resources.food = 1e6;
  const chance = BAL.citizens.birth.chancePerDayPerCouple;
  BAL.citizens.birth.chancePerDayPerCouple = 1e6;
  let pair = null;
  try {
    g.store.dispatchAll(peopleDay(g.s, {}));
    pair = [a.partnerId, b.partnerId, c.partnerId];
  } finally {
    BAL.citizens.birth.chancePerDayPerCouple = chance;
  }
  check('a couple stays a couple', pair[0] === b.id && pair[1] === a.id && pair[2] == null, JSON.stringify(pair));
  check('and is expecting', a.pregnantUntilDay != null || b.pregnantUntilDay != null);
  check('the card names the partner on both of them',
    people.partnerOf(g.s, a) === b && people.partnerOf(g.s, b) === a && people.partnerOf(g.s, c) === null);
});

group('the story', () => {
  const g = crewed();
  const c = adults(g.s).find((x) => x.job);
  const room = g.s.silo.rooms[c.job.roomId];
  c.morale = 10;
  g.s.resources.food = 0;
  const kid = makeCitizen(streamFor(1, 'kid'), { age: 3 });
  kid.parents = [c.id];
  g.store.dispatch({ type: 'CITIZEN_ADD', citizen: kid });
  const text = people.storyOf(g.s, c);
  check('it says where they work', text.includes(`level ${room.floor}`), text);
  check('it says who they have', /one child/.test(text), text);
  check('it says how they feel', /Close to breaking: /.test(text), text);
  check('a child belongs to somebody', people.storyOf(g.s, kid).includes(`Child of ${c.firstName}`));
});

group('hunger', () => {
  const g = fresh();
  const n = g.s.citizenIds.length;
  g.s.resources.food = 0;
  const share = (fed) => {
    g.s.flows = { food: { in: (n * fed * BAL.resources.perCitizen.foodPerDay) / BAL.time.CYCLES_PER_DAY, out: 0 } };
    return readEnvironment(g.s).hunger;
  };
  check('nobody fed, everybody loses health', share(0) === 1, String(share(0)));
  check('half of them fed, half as fast', Math.abs(share(0.5) - 0.5) < 1e-9, String(share(0.5)));
  check('nearly all of them fed, slowly but not for nothing', share(0.95) === BAL.resources.shortage.least, String(share(0.95)));
});

group('open posts', () => {
  const g = fresh();
  const c = adults(g.s)[0];
  for (const k of Object.keys(c.skills)) c.skills[k] = 5;
  c.skills.mechanics = 90;
  const posts = people.openPostsFor(g.s, c);
  check('open posts are ranked by how good they would be there',
    posts.length > 2 && posts[0].skill === 'mechanics' && posts.every((p, i) => !i || p.fit <= posts[i - 1].fit));
  check('and none of them is in a dark room', posts.every((p) => economy.inService(g.s.silo.rooms[p.roomId])));
  g.store.dispatch({ type: 'CITIZEN_ASSIGN', citizenId: c.id, roomId: posts[0].roomId });
  check('taking one posts them there', c.job?.roomId === posts[0].roomId && c.status === 'working');
  g.store.dispatch({ type: 'CITIZEN_PIN', id: c.id, on: true });
  check('somebody can be pinned', c.pinned === true && JSON.parse(JSON.stringify(g.s)).citizens[c.id].pinned === true);
});

console.log('\nTHE SCREENS');

group('panels that exist', () => {
  const files = ['src/main.js', ...walk('src/ui')].filter((f) => f.endsWith('.js'));
  const ids = new Set();
  const asked = [];
  for (const f of files) {
    const text = src(f);
    if (/Panel = \{/.test(text)) for (const m of text.matchAll(/^ {2}id: '([a-z]+)'/gm)) ids.add(m[1]);
    for (const m of text.matchAll(/(?:shell|this)\??\.(?:open|toggle)\('([a-z]+)'/g)) asked.push([f, m[1]]);
  }
  const lost = asked.filter(([, id]) => !ids.has(id));
  check('every button that opens a panel names one that exists', ids.size > 6 && asked.length > 3 && !lost.length,
    lost.map(([f, id]) => `${f} opens "${id}"`).join('; '));
});

group('power priority by touch', () => {
  const css = src('src/ui/people.css');
  check('the row scrolls and only the grip drags',
    /\.priority-row \{[^}]*touch-action: pan-y/.test(css) && /\.priority-row \.grip \{[^}]*touch-action: none/.test(css));
  check('its stylesheet is loaded after the one it corrects',
    src('index.html').indexOf('ui/people.css') > src('index.html').indexOf('ui/styles.css'));
});

console.log('\nSAVES');

group('mending an old save', () => {
  const g = fresh();
  const dark = darkRoom(g.s);
  const [a, b, c] = adults(g.s);
  // Everything the old build could have written.
  a.job = { roomId: dark.id }; a.status = 'working'; dark.staff = [a.id];
  const stuck = roomsOf(g.s).filter((r) => r.found && r !== dark)[0];
  stuck.condition = 99.6;
  g.store.dispatch({ type: 'SQUAD_CREATE', name: 'A' });
  const squad = Object.values(g.s.military.squads)[0];
  b.status = 'dead'; squad.members = [b.id]; squad.leaderId = b.id; b.squadId = squad.id;
  g.s.military.gear.g9 = { id: 'g9', assignedTo: b.id };
  c.status = 'imprisoned'; delete c.releaseDay;
  g.s.order.investigations = [1, 2, 3, 4].map((id) => ({ id, victimId: b.id, suspects: [], evidence: {}, resolvesDay: 0, verdict: null }));
  delete g.s.stats.logSeq;
  for (const e of g.s.log) delete e.seq;
  const s = MIGRATIONS[21](g.s) || g.s;
  check('nobody is left posted to a dark room', !s.citizens[a.id].job && !s.silo.rooms[dark.id].staff.length);
  check('a room stuck at 99 is put into service', !s.silo.rooms[stuck.id].found && s.silo.rooms[stuck.id].condition === 100);
  check('the dead give up their seat and their kit',
    !s.military.squads[squad.id].members.length && s.military.gear.g9.assignedTo == null);
  check('an old prisoner gets a day to be let out', s.citizens[c.id].releaseDay > 0);
  check('at most two old cases are still open', s.order.investigations.filter((i) => !i.verdict).length === 2);
  check('old log entries are numbered', s.log.every((e) => e.seq > 0) && s.stats.logSeq === s.log.length);
});

group('a save as a file', () => {
  const g = crewed();
  g.game.runDays(2);
  const text = exportSave(g.s);
  const back = importSave(text);

  // A save counts time in shifts and in seconds, and the seconds in a shift have
  // changed. One written when there were half as many carries on from its own day.
  {
    const was = crewed();
    was.game.runCycles(41);
    const then = JSON.parse(exportSave(was.s));
    then.state.clock.tick = 41 * TIME.ticksPerCycle / 2 + 7;
    then.state.clock.tickOfCycle = 7;
    const store = new Store(importSave(JSON.stringify(then)));
    store.silent = true;
    new Game(store).runCycles(1);
    check('a save from when a shift was shorter goes on from the same day', store.state.clock.cycle === 42 && store.state.clock.day === 5,
      `shift ${store.state.clock.cycle}, day ${store.state.clock.day}`);
  }
  check('a silo comes back with the stores it was earning', JSON.stringify(back.flows) === JSON.stringify(g.s.flows) && !!back.flows.scrap);
  const old = JSON.parse(text);
  old.state.flows = {};
  check('and one saved without them has them worked out', importSave(JSON.stringify(old)).flows.scrap?.in >= 0);

  const said = (t) => {
    try {
      importSave(t);
      return 'loaded';
    } catch (err) {
      return err.message;
    }
  };
  const with_ = (change) => JSON.stringify({ ...JSON.parse(text), ...change });
  const wrong = [
    ['not json at all', 'That is not a Deepwater save.'],
    ['{"a":1}', 'That is not a Deepwater save.'],
    ['null', 'That is not a Deepwater save.'],
    [text.slice(0, text.length / 2), 'That save is damaged.'],
    [with_({ state: null }), 'That save is damaged.'],
    [with_({ state: { meta: {} } }), 'That save is damaged.'],
    [with_({ schemaVersion: 999 }), 'That save is from a newer version. Update the game first.'],
  ].filter(([t, want]) => said(t) !== want);
  check('a file that will not load says why in words', !wrong.length, wrong.map(([t, want]) => `"${said(t)}" for "${want}"`).join('; '));
});

group('playing on after an ending', () => {
  const g = crewed();
  const s = g.s;
  const won = () => checkEndings(s).map((a) => a.ending);
  s.research.completed.push('origin_record', 'env_suit_4');
  s.map.discovered.push('scar');
  check('the road ends', won()[0] === 'surface');
  g.store.dispatchAll(checkEndings(s));
  check('and nothing is asked for while it is on the screen', !topDirective(s) && !won().length);
  g.store.dispatch({ type: 'KEEP_PLAYING' });
  check('a silo that plays on gets its orders back', !!topDirective(s));
  check('and does not end the same way twice', !won().length);
  s.world.satellites = Array.from({ length: BAL.endings.dominionSilosRequired }, (_, i) => ({ siloId: i + 1 }));
  check('and not another way the next morning', !won().length);
  s.clock.day += BAL.endings.apartDays;
  check('but can still end another way', won()[0] === 'dominion');
});

group('the dose forecast', () => {
  const g = crewed();
  const s = g.s;
  const members = s.citizenIds.slice(0, 4);
  s.military.squads.a = { id: 'a', name: 'A', members, leaderId: members[0] };
  const max = BAL.citizens.radiation.max;
  const seen = BAL.expedition.bands.map((b) => riskPreview(s, 'a', b.key));
  check('never leaves the scale a person is measured on', seen.every((r) => r.radRange[1] <= max && r.radRange[0] <= r.radRange[1]));
  for (const id of members) s.citizens[id].radiation = max;
  g.store.dispatch({ type: 'DECON', members });
  check('and says what decontamination will leave', seen.at(-1).radAfterDecon[1] === Math.round(s.citizens[members[0]].radiation),
    `${seen.at(-1).radAfterDecon[1]} against ${s.citizens[members[0]].radiation}`);
});

group('newborns', () => {
  const g = fresh();
  const s = g.s;
  let shared = 0;
  let born = 0;
  for (let day = 1; day <= 60; day++) {
    s.clock.day = day;
    for (const id of s.citizenIds.slice(0, 20)) s.citizens[id].pregnantUntilDay = day;
    const taken = new Set(s.citizenIds.map((id) => fullName(s.citizens[id])));
    for (const a of peopleDay(s).filter((x) => x.type === 'CITIZEN_ADD' && x.citizen.origin === 'born')) {
      born++;
      if (taken.has(fullName(a.citizen))) shared++;
      taken.add(fullName(a.citizen));
    }
  }
  check('nobody is born with a living person\'s name', born > 500 && !shared, `${shared} of ${born}`);
});

// A save asked for while another is being written. IndexedDB is stood in for
// by the smallest thing that answers in order.
await (async () => {
  const puts = [];
  const later = (result) => {
    const req = { result };
    setTimeout(() => req.onsuccess?.(), 5);
    return req;
  };
  const os = { get: () => later(null), put: (r) => (puts.push(r.state?.clock?.day), later(1)), delete: () => later(1) };
  globalThis.indexedDB = { open: () => later({ transaction: () => ({ objectStore: () => os }), objectStoreNames: { contains: () => true } }) };
  const left = new Map();
  globalThis.localStorage = { getItem: (k) => left.get(k) ?? null, setItem: (k, v) => left.set(k, v), removeItem: (k) => left.delete(k) };
  globalThis.window = { addEventListener() {}, removeEventListener() {} };
  const g = fresh();
  const auto = new Autosave(g.store, { intervalMs: 1e9 });
  const first = auto.saveNow('interval');
  await new Promise((r) => setTimeout(r, 1));
  auto.saveNow('visibility');
  await first;
  await new Promise((r) => setTimeout(r, 60));
  check('a save asked for during another save still happens', puts.length === 2, `${puts.length} writes`);

  globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
  auto._onHide({ type: 'pagehide' });
  check('closing the page leaves a copy before anything is waited for', left.size === 1);
  await new Promise((r) => setTimeout(r, 60));
  check('closing the page saves even if it still counts as visible', puts.length === 3, `${puts.length} writes`);
  check('and the copy goes once the save has landed', left.size === 0);

  g.store.silent = false;
  auto.start();
  g.store.dispatch({ type: 'RESOURCE_DELTA', deltas: { scrap: -1 } });
  await new Promise((r) => setTimeout(r, BAL.meta.saveSoonMs + 100));
  auto.stop();
  check('something paid for is saved within a moment', puts.length === 4, `${puts.length} writes`);
})().catch((err) => fail(`saving: ${err.message}`));

function src(path) {
  return readFileSync(join(ROOT, path), 'utf8');
}
function walk(dir) {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]);
}

console.log(failed ? `\n${failed} failed` : '\nAll good.');
process.exit(failed ? 1 : 0);
