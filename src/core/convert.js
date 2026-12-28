/**
 * convert.js: an old silo (schema 23 and before) made again by the new rules.
 *
 * Nothing is patched. A blank silo is laid out from what the old one says, and
 * then made to stand up by itself: enough power, water, food and beds for
 * everybody in it. It uses no luck, so the same save always gives the same silo.
 * The old state is only read, and an old state may be missing anything.
 */
import { BAL, TIME } from '../config/balance.js';
import { STORED, getRoom } from '../data/rooms.js';
import { SILOS } from '../data/silos.js';
import { ENEMIES, MET } from '../data/enemies.js';
import { LINES, RESEARCH } from '../data/research.js';
import { LESSONS } from '../data/lessons.js';
import { levelPlan } from '../data/levels.js';
import { streamFor } from './rng.js';
import { blankState, freshSilo } from './newgame.js';
import { addRoom, apply } from './reducers.js';
import { oldScrap, lightHomes, standFirm, welcome } from './to25.js';
import { reckon, placesIn, extraFrom } from '../sim/reckon.js';
import { makePerson, canWork, freePeople, isChild } from '../sim/people.js';
import { squads, strengthOf, headcount } from '../sim/fights.js';
import { forgive } from '../sim/raids.js';
import { stanceFor } from '../sim/rivals.js';

// ------------------------------------------------ what the old words mean now ---

const ROOM_NOW = {
  reactor: 'generator_hall', heat_exchange: 'generator_hall', protein_vats: 'hydroponics', air_filtration: 'hydroponics',
  chem_lab: 'clinic', workshop: 'recycling', foundry: 'recycling', deep_mine: 'recycling', munitions: 'armory',
  training_yard: 'barracks', holding_cells: 'sheriffs_office', archive: 'laboratory', schoolhouse: 'residences',
  suit_bay: 'storage_depot', maintenance_bay: 'storage_depot', airlock: 'storage_depot',
};
const rankNow = (level) => (level >= 5 ? 3 : level >= 3 ? 2 : 1);

const GOOD_AT = {
  farming: 'growing', mechanics: 'machines', engineering: 'machines', medicine: 'medicine',
  science: 'science', admin: 'science', combat: 'fighting',
};

const RESEARCH_NOW = {
  deep_excavation_1: 'dig_2', deep_excavation_2: 'dig_3', deep_excavation_3: 'dig_4', deep_excavation_4: 'dig_4', shaft_seals: 'dig_4',
  firearms_2: 'fight_1', env_suit_2: 'fight_2', breaching_charges: 'fight_3', env_suit_4: 'fight_4', firearms_4: 'fight_5',
  hydroponic_yield_1: 'home_1', power_efficiency: 'home_3', reactor_tech: 'home_3', origin_record: 'record',
};
const ENDING_NOW = { compact: 'friends', dominion: 'taken', surface: 'record' };

/** What the old stores that are gone are worth in scrap. */
const IN_SCRAP = { scrap: 1, parts: 1, alloy: 2 };

const STARS = [0, 15, 30, 55]; // the old skill, out of 100, that is worth one star, two, three and four
const CLOSE = 60; // how well two people had to get on to be close
const HURT_BELOW = 45; // old health
const FRIENDS = 2; // close friends each person brings along, at most

/** How much is left over once everybody has eaten, so a few newcomers do not tip it. */
const SPARE = { power: 4, each: 0.06, more: 2 };

// ---------------------------------------------------------------- the whole ---

export function convert(old) {
  if (!old?.silo?.rooms || !old.silo.floors || !old.citizens || !old.clock) throw new Error('This is not a whole silo');
  const meta = old.meta || {}, day = Math.max(1, Math.floor(num(old.clock?.day, 1)));
  const state = blankState({
    seed: num(meta.seed, 1), now: num(meta.createdAt, 0), slot: num(meta.slot, 0),
    difficulty: BAL.difficulty[meta.difficulty] ? meta.difficulty : 'standard',
  });
  Object.assign(state.meta, {
    lastSaveTs: num(meta.lastSaveTs, state.meta.createdAt), playedMs: num(meta.playedMs, 0), siloName: meta.siloName || state.meta.siloName,
    endings: [...new Set([...(meta.endings || []), meta.ending].map((id) => ENDING_NOW[id]).filter(Boolean))],
  });
  for (const k of ['reducedMotion', 'muted', 'volume', 'largeText']) if (old.settings?.[k] !== undefined) state.settings[k] = old.settings[k];

  // The same day, in the morning.
  const cycle = (day - 1) * TIME.cyclesPerDay;
  state.clock = { tick: cycle * TIME.ticksPerCycle, cycle, day, shift: 0, tickOfCycle: 0 };
  state.flags.simpler = true; // the screen says so, once
  state.flags.lit = true; // and the dark at the start is not for them

  const was = layRooms(state, old);
  bringPeople(state, old, was);
  buryDead(state, old);
  bringResearch(state, old);
  bringSilos(state, old);
  bringStats(state, old);
  houseSquads(state, old);
  standUp(state);
  fillPlaces(state);
  lightHomes(state);
  standFirm(state, oldScrap(state));
  fillStores(state, old);
  setRaids(state, old);
  setLessons(state, old);
  welcome(state);
  if (!Object.keys(state.people).length) state.meta.gameOver = { day, reason: 'empty', text: `Nobody is left in ${state.meta.siloName}. The lights are still on.` };
  return state;
}

const num = (v, or) => (Number.isFinite(v) ? v : or);
const list = (v) => Object.values(v || {}).filter((x) => x && typeof x === 'object');
const rooms = (state) => Object.values(state.silo.rooms);
const top = (a, b) => a.floor - b.floor || a.slot - b.slot;
const lodged = (state, room) => !!state.silo.floors[room.floor - 1].lodgers;

// ---------------------------------------------------------------- the rooms ---

/** Every open level, with the same rooms in the same places. Gives back old room id -> new. */
function layRooms(state, old) {
  const was = new Map(), { floors } = state.silo, size = BAL.silo.slotsPerFloor;
  for (const f of list(old.silo?.floors)) {
    const floor = floors[f.n - 1];
    if (!floor || !(f.excavated || f.n === 1)) continue;
    const taken = new Array(size).fill(false), plan = [];
    const put = (r) => { for (let i = 0; i < r.width; i++) taken[r.slot + i] = true; plan.push(r); };
    const fits = (r) => r.width > 0 && r.slot >= 0 && r.slot + r.width <= size && !taken.slice(r.slot, r.slot + r.width).includes(true);

    // The one door goes in first, where it is in every silo. What stood there moves over.
    const door = f.n === 1 ? levelPlan(1).find((r) => r.type === 'airlock') : null;
    if (door) put({ ...door });
    const here = Object.entries(old.silo.rooms || {}).filter(([, r]) => r?.floor === f.n).sort(([, a], [, b]) => a.slot - b.slot);
    for (const [id, r] of here) {
      const spec = { from: id, type: ROOM_NOW[r.type] || r.type, slot: r.slot, width: num(r.width, 1), rank: rankNow(num(r.level, 1)), lit: !r.found };
      if (!getRoom(spec.type)) spec.type = 'storage_depot';
      if (door && spec.slot + spec.width > door.slot) spec.width = door.slot - spec.slot;
      if (fits(spec)) put(spec);
    }
    if (!plan.length) for (const r of levelPlan(f.n, state.meta.seed)) put({ ...r, lit: false });
    for (const gap of gaps(taken)) put({ ...gap, type: scarcest(state, plan), lit: false });

    floor.open = true;
    floor.opened = 1;
    floor.asleep = Math.max(0, Math.floor(num(f.sleepers, 0)));
    for (const r of plan.sort((a, b) => a.slot - b.slot)) {
      const room = addRoom(state, f.n, r);
      if (r.from) was.set(r.from, room.id);
    }
    // Whoever is living there stays, unless the player has moved in as well.
    const who = f.occupied?.enemy;
    if (who && !plan.some((r) => r.lit)) {
      const id = ENEMIES[who] ? who : 'squatters', strength = Math.round(BAL.lodgers.strength[0] + f.n * BAL.lodgers.strength[1]);
      const story = Object.values(MET).flat().find(([x]) => x === id)?.[1] || 'They were here before the lights came on.';
      floor.lodgers = { id, story, strength, count: headcount(id, strength) };
    }
    // The kinds of room a new silo would have seen by now can all be built.
    if (f.n <= BAL.silo.depth.start) for (const r of levelPlan(f.n)) state.met[r.type] = true;
  }
  // A door they had already paid for is still being cut.
  const n = old.silo?.excavating?.floor;
  if (n && n === floors.find((f) => !f.open)?.n) state.silo.digging = { floor: n, since: state.clock.cycle, until: state.clock.cycle + BAL.silo.digShifts.find(([to]) => n <= to)[1] };
  return was;
}

/** Runs of bare rock, in rooms no wider than three bays. */
function gaps(taken) {
  const out = [];
  for (let slot = 0; slot < taken.length;) {
    if (taken[slot]) { slot++; continue; }
    let end = slot;
    while (end < taken.length && !taken[end]) end++;
    const run = end - slot, width = run > 3 ? Math.ceil(run / 2) : run;
    out.push({ slot, width });
    slot += width;
  }
  return out;
}

/** The kind of room there is least of, for its share, and not twice on one level if it can be helped. */
function scarcest(state, plan) {
  const share = { residences: 24, recycling: 15, generator_hall: 13, hydroponics: 11, water_reclaimer: 11 }, bays = {};
  for (const r of [...rooms(state), ...plan]) bays[r.type] = (bays[r.type] || 0) + r.width;
  const score = (t) => (bays[t] || 0) / share[t] + (plan.some((r) => r.type === t) ? 100 : 0);
  return Object.keys(share).sort((a, b) => score(a) - score(b))[0];
}

// --------------------------------------------------------------- the people ---

function bringPeople(state, old, was) {
  const all = list(old.citizens), here = all.filter((c) => c.status !== 'dead'), at = new Map();
  for (const c of here) {
    const plain = makePerson(streamFor(state.meta.seed, 'convert', c.id), c.id);
    const best = Object.entries(c.skills || {}).filter(([k, n]) => GOOD_AT[k] && n > 0).sort((a, b) => b[1] - a[1])[0];
    const health = num(c.health, 100), lines = history(c);
    state.people[c.id] = {
      ...plain,
      firstName: c.firstName || plain.firstName, lastName: c.lastName || plain.lastName, gender: c.gender || plain.gender,
      portraitSeed: num(c.portraitSeed, plain.portraitSeed), age: num(c.age, plain.age),
      talent: best ? GOOD_AT[best[0]] : plain.talent,
      hurt: health >= HURT_BELOW ? 0 : health < 15 ? 3 : health < 30 ? 2 : 1,
      history: lines, joined: lines[0]?.day ?? 1, born: /^Born/.test(lines[0]?.text || ''),
      stars: STARS.findLastIndex((n) => (best?.[1] ?? 0) >= n) + 1,
    };
    at.set(c.id, was.get(String(c.job?.roomId)));
  }
  state.nextPerson = Math.max(0, ...all.map((c) => num(c.id, 0))) + 1;
  bringBonds(state, here, Object.fromEntries(all.map((c) => [c.id, c])));
  // Whoever still has a place in the same room is the first to be asked back to it.
  for (const [id, room] of at) if (room) state.people[id].last = room;
}

function bringBonds(state, here, old) {
  const { people } = state, by = new Map(here.map((c) => [c.id, c]));
  const link = (a, b, kind, back = kind) => { if (a !== b && people[a] && people[b] && !people[a].bonds[b]) { people[a].bonds[b] = kind; people[b].bonds[a] = back; } };
  const close = (c) => Object.entries(c.relationships || {}).map(([id, v]) => [Number(id), v]).filter(([id, v]) => by.has(id) && v >= CLOSE).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  const grown = (c) => !isChild(people[c.id]);

  for (const c of here) for (const id of c.parents || []) link(id, c.id, 'child', 'parent');
  const up = (id) => (old[id]?.parents || []).map(Number); // the dead as well
  for (const c of here) people[c.id].kin = [...up(c.id), ...up(c.id).flatMap(up)];
  for (const c of here) if (by.get(c.partnerId)?.partnerId === c.id) link(c.id, c.partnerId, 'partner');
  // The first couples were never written down as one: they are each other's closest.
  const single = (c) => grown(c) && !Object.values(people[c.id].bonds).includes('partner');
  for (const c of here) {
    const other = by.get(close(c)[0]?.[0]);
    if (other && close(other)[0]?.[0] === c.id && single(c) && single(other) && c.lastName !== other.lastName) link(c.id, other.id, 'partner');
  }
  for (const c of here) for (const [id] of close(c).filter(([x]) => !people[c.id].bonds[x]).slice(0, FRIENDS)) link(c.id, id, 'friend');
}

/** Old lines that need other words now, and lines that no longer mean anything. */
const SAID = [
  [/^Came home from a sortie with something/, 'Came home from a fight outside with something'],
  [/^Came home from a sortie that went wrong/, 'Came home from a fight outside that went wrong'],
  [/^Came back from the near run/, 'Came back from the Near ruins'],
  [/^Came back from the mid run/, 'Came back from the Waste'],
  [/^Came back from the (deep|approach) run/, 'Came back from a long way outside'],
  [/^Came back from the scar run/, 'Came back from the Scar'],
  [/^Commended for the run/, 'Thanked in front of everybody'],
  [/^Put in holding for/, 'Locked up for'],
  [/^Let out of holding/, 'Let out again'],
  [/wasteland/, 'Waste'],
  [/ \u2014 /g, ', '],
];
const GONE_WORDS = /\b(chits?|rads?|radiation|dos(e|ed|imeter)|morale|filters?|alloy|ammo|coolant|doctrine|dissent\w*|commendations?|decon\w*|suit bay|vats?)\b/i;

/** How they came here, and the newest things that happened to them. */
function history(c) {
  const lines = [];
  for (const h of Array.isArray(c.history) ? c.history : []) {
    if (!h?.text || GONE_WORDS.test(h.text)) continue;
    const text = SAID.reduce((t, [from, to]) => t.replace(from, to), h.text);
    const same = lines.findIndex((x, i) => i > 0 && x.text === text); // said once, for the last time it was true
    if (same > 0) lines.splice(same, 1);
    if (lines[0]?.text !== text) lines.push({ day: Math.max(1, Math.floor(num(h.day, 1))), text });
  }
  const most = BAL.meta.historyLines;
  return lines.length > most ? [lines[0], ...lines.slice(1 - most)] : lines;
}

/** Somebody sent away for good is not dead, and has no grave here. */
function buryDead(state, old) {
  for (const c of list(old.citizens).filter((x) => x.status === 'dead' && x.causeOfDeath !== 'exiled').sort((a, b) => num(a.deathDay, 0) - num(b.deathDay, 0))) {
    const age = Math.floor(num(c.age, 0)), firstName = c.firstName || 'Somebody';
    state.graves.push({
      id: c.id, name: `${firstName} ${c.lastName || ''}`.trim(), firstName, age, gender: c.gender || 'n', portraitSeed: num(c.portraitSeed, 0),
      day: Math.min(state.clock.day, Math.max(1, num(c.deathDay, 1))), cause: causeNow(c.causeOfDeath, age), floor: num(c.deathFloor, 1), seen: true,
    });
  }
}

function causeNow(cause = '', age = 0) {
  if (/old age/.test(cause)) return `Died of old age at ${age}`;
  if (/starv|hunger/.test(cause)) return 'Starved';
  if (/thirst|dehydrat/.test(cause)) return 'Died of thirst';
  if (/radiation|cancer|illness|sick|infect/.test(cause)) return 'Died of sickness';
  if (/air|suffocat|asphyx/.test(cause)) return 'Died when the air stopped';
  const said = cause.replace(/^killed on a sortie against/, 'killed fighting').replace(/^a (raid|collapse)$/, 'killed in a $1').replace(/^industrial accident$/, 'killed in an accident').replace(/^killed in uprising$/, 'killed in the uprising');
  return said ? said[0].toUpperCase() + said.slice(1) : 'Died';
}

// -------------------------------------------------- research and the others ---

function bringResearch(state, old) {
  const did = new Set(old.research?.completed || []), done = new Set();
  for (const [from, to] of Object.entries(RESEARCH_NOW)) if (did.has(from)) done.add(to);
  // Whatever it takes to have opened what is open.
  const deepest = Math.max(state.silo.digging?.floor || 0, ...state.silo.floors.filter((f) => f.open).map((f) => f.n));
  for (const id of LINES.dig.steps) if (deepest > (BAL.silo.depth[LINES.dig.steps[LINES.dig.steps.indexOf(id) - 1]] ?? BAL.silo.depth.start)) done.add(id);
  // And to have rooms as good as theirs.
  const best = Math.max(1, ...rooms(state).map((r) => r.rank));
  for (const r of Object.values(RESEARCH)) if (r.rank && r.rank <= best) done.add(r.id);
  // Nobody digs with the later torches without the earlier ones.
  const last = LINES.dig.steps.findLastIndex((id) => done.has(id));
  for (const id of LINES.dig.steps.slice(0, last + 1)) done.add(id);
  state.research.done = Object.values(LINES).flatMap((l) => l.steps).filter((id) => done.has(id));
  state.research.pages = Math.max(done.has('record') ? RESEARCH.record.pages : 0, num(old.research?.artifacts?.origin_shard, 0));
}

function bringSilos(state, old) {
  const held = new Set(list(old.world?.satellites).map((s) => s.siloId));
  for (const def of SILOS) {
    const silo = freshSilo(def), was = old.world?.silos?.[def.id];
    state.silos[def.id] = silo;
    if (!was) continue;
    const pact = (was.treaties || []).some((t) => t?.kind === 'alliance' && !t.over) || was.contact === 'allied';
    if (was.known) silo.liking = Math.round(Math.max(-100, Math.min(100, num(was.reputation, silo.liking))));
    if (pact) silo.liking = Math.max(silo.liking, BAL.silos.friend);
    else if (was.contact === 'war') silo.liking = Math.min(silo.liking, BAL.silos.enemy);
    silo.met = !!was.known;
    silo.taken = was.contact === 'satellite' || held.has(def.id);
    silo.stance = silo.taken ? 'taken' : was.known ? stanceFor(silo.liking) : silo.stance;
  }
}

function bringStats(state, old) {
  const s = old.stats || {}, many = (...keys) => keys.reduce((n, k) => n + num(s[k], 0), 0);
  Object.assign(state.stats, {
    joined: Object.keys(state.people).length, deaths: state.graves.length, won: Math.max(many('fightsWon'), many('raidsRepelled')), lost: many('raidsLost'),
    most: Math.max(many('peakPopulation'), Object.keys(state.people).length), trades: many('tradesCompleted'),
    raised: list(state.people).filter((p) => p.born && !isChild(p)).length, families: list(state.people).filter((p) => p.born).length,
    trips: many('expeditionsReturned', 'sorties'), taken: Object.values(state.silos).filter((x) => x.taken).length,
  });
}

// --------------------------------------------------------------- standing up ---

/** Everybody who can work, free, has a place going for them: the good ones first, then whoever was there. */
const pick = (state, room, talent = getRoom(room.type).talent) => freePeople(state)
  .sort((a, b) => (b.talent === talent) - (a.talent === talent) || (b.last === room.id) - (a.last === room.id) || a.id - b.id)[0];
const send = (state, room, who = pick(state, room)) => { if (who) apply(state, [{ type: 'PLACE', who: who.id, room: room.id }]); return !!who; };
const openTo = (state, type) => rooms(state).filter((r) => r.type === type && r.lit && r.staff.length < placesIn(r)).sort(top);

/** Each old squad gets a Barracks and keeps its name. The rooms for it are found if they have to be. */
function houseSquads(state, old) {
  const names = new Map(), taken = new Set();
  for (const squad of list(old.military?.squads)) {
    const skill = (id) => num(old.citizens?.[id]?.skills?.combat, 0);
    const who = (squad.members || []).map((id) => state.people[id]).filter((p) => p && !isChild(p)).sort((a, b) => skill(b.id) - skill(a.id));
    if (!who.length) continue;
    const enough = (r) => placesIn(r) >= Math.min(4, who.length);
    const own = rooms(state).filter((r) => r.type === 'barracks' && !taken.has(r.id) && !lodged(state, r)).sort((a, b) => b.lit - a.lit || top(a, b));
    const room = own.find(enough) || turn(state, 'barracks', 2) || own[0];
    if (!room) continue;
    taken.add(room.id);
    names.set(room.id, squad.name);
    apply(state, [{ type: 'ROOM', id: room.id, patch: { lit: true } }]);
    for (const p of who.slice(0, placesIn(room))) {
      if (canWork(p)) send(state, room, p);
      else p.last = room.id; // hurt, and back with them when well
    }
  }
  const wins = Math.min(BAL.fight.mostWins, Math.floor(state.stats.won / Math.max(1, names.size)));
  state.squads = {};
  for (const [id, name] of names) state.squads[id] = { name: name || `Squad ${id}`, wins };
  const any = rooms(state)[0];
  if (any) apply(state, [{ type: 'ROOM', id: any.id, patch: {} }]); // any other Barracks gets a name of its own
}

/** Until there is power, water and food for everybody and a bed each, put one more person in, or light one more room. */
function standUp(state) {
  const people = Object.keys(state.people).length, over = Math.ceil(people * SPARE.each) + SPARE.more, stuck = new Set();
  for (;;) {
    const r = reckon(state);
    const short = { generator_hall: r.spare < SPARE.power, water_reclaimer: r.water.net < over, hydroponics: r.food.net < over, residences: r.freeBeds < 0 };
    const type = Object.keys(short).find((t) => short[t] && !stuck.has(t));
    if (!type) return;
    const crew = getRoom(type).crew, places = openTo(state, type).sort((a, b) => first(state, b) - first(state, a));
    if (crew && places.length && send(state, places[0])) continue;
    // Nobody is left to send, so better machines have to do it. Otherwise it is rooms there are too few of.
    if (crew && !freePeople(state).length ? better(state, type) : another(state, type)) continue;
    stuck.add(type);
  }
}

/** What the next person into a room adds: the first one also starts what its rank gives. */
function first(state, room) {
  const def = getRoom(room.type), each = def.rate + extraFrom(state, room.type);
  return each * (1 + (room.staff.length ? 0 : room.width * (room.rank - 1)));
}

function better(state, type) {
  const room = rooms(state).filter((r) => r.type === type && r.staff.length && r.rank < 3).sort((a, b) => b.width - a.width || top(a, b))[0];
  if (room) apply(state, [{ type: 'ROOM', id: room.id, patch: { rank: room.rank + 1 } }]);
  return !!room;
}

/** One more room of this kind, lit: a dark one nearest the top, or something that will be missed less. */
function another(state, type) {
  const dark = rooms(state).filter((r) => r.type === type && !r.lit && !lodged(state, r)).sort(top)[0];
  if (dark) apply(state, [{ type: 'ROOM', id: dark.id, patch: { lit: true } }]);
  return dark || turn(state, type);
}

const LIFE = ['generator_hall', 'water_reclaimer', 'hydroponics', 'residences'];
const KEEP = { storage_depot: 2, recycling: 2 }; // rooms of a kind that are left alone, lit; one of anything else

/** Turn the room that will be missed least into this. Dark ones first, then Store Rooms, then spare Scrapyards. */
function turn(state, type, width = 1) {
  const all = rooms(state), count = (r) => all.filter((x) => x.type === r.type && x.lit === r.lit).length;
  const score = (r) => {
    const spare = count(r) > (r.lit ? KEEP[r.type] ?? 1 : all.some((x) => x.type === r.type && x.lit) ? 0 : 1);
    if (!r.lit) return r.type === 'storage_depot' ? 0 : LIFE.includes(r.type) ? 5 : spare ? 1 : 6;
    if (r.type === 'storage_depot') return spare ? 2 : 7;
    return r.type === 'recycling' && spare ? 3 : Infinity;
  };
  const room = all.filter((r) => r.type !== type && !getRoom(r.type).fixed && r.width >= width && !lodged(state, r) && !r.staff.length && score(r) < Infinity)
    .sort((a, b) => score(a) - score(b) || (width > 1 ? a.width - b.width : 0) || top(a, b))[0];
  if (!room) return null;
  state.met[type] = true;
  apply(state, [{ type: 'ROOM', id: room.id, patch: { type, rank: 1, lit: true } }]);
  return room;
}

/** The rest go where they are most use, and a few are left free for whatever the player does first. */
function fillPlaces(state) {
  const able = Object.values(state.people).filter(canWork).length, keep = Math.max(3, Math.round(able * 0.1));
  const fill = (type, most = Infinity) => {
    for (const room of openTo(state, type)) {
      while (most > 0 && room.staff.length < placesIn(room) && freePeople(state).length > keep && send(state, room)) most--;
    }
  };
  fill('recycling', 4);
  fill('clinic', Object.values(state.people).some((p) => p.hurt) ? 4 : 2);
  fill('armory', Object.keys(state.squads).length);
  fill('laboratory', 4);
  fill('barracks');
  fill('radio_room', 2);
  fill('sheriffs_office', 2);
  fill('cafeteria');
  fill('recycling');
  fill('laboratory');
  for (const p of Object.values(state.people)) if (!p.hurt) p.last = null;
}

function fillStores(state, old) {
  const had = old.resources || {}, { cap } = reckon(state);
  const worth = Object.entries(IN_SCRAP).reduce((n, [k, each]) => n + num(had[k], 0) * each, 0);
  const kept = { food: num(had.food, 0), water: num(had.water, 0), scrap: worth, medicine: num(had.meds, 0) };
  for (const k of STORED) state.stores[k] = Math.max(0, Math.min(cap, Math.floor(kept[k])));
  if (STORED.some((k) => kept[k] > cap * 1.1)) state.flags.lessRoom = true; // said on the first morning
}

// ----------------------------------------------------- what happens from here ---

/** The next raid is four days off, and no stronger than they can beat. */
function setRaids(state, old) {
  const all = squads(state), { strength } = strengthOf(state, all), dial = BAL.difficulty[state.meta.difficulty].raid;
  const won = num(old.stats?.raidsRepelled, 0), lost = num(old.stats?.raidsLost, 0);
  state.raids = { coming: null, next: state.clock.day + 4, count: won + lost, won, lost, before: forgive(won, strength * 0.8 / dial) };
  // Each trip out makes the ruins a little harder, so those count only as far as the best squad could go.
  const { strength: near, eachTrip } = BAL.outside.places.near, best = Math.max(0, ...all.map((s) => s.strength));
  state.stats.trips = Math.min(state.stats.trips, Math.max(state.stats.trips ? 1 : 0, Math.floor((best * 0.8 - near[1]) / eachTrip)));
}

/** Nothing they already know is taught again. */
function setLessons(state, old) {
  const { day } = state.clock, open = (n) => state.silo.floors[n - 1].open, lit = (type) => rooms(state).some((r) => r.type === type && r.lit);
  const known = {
    food: true, power: true, water: true, refit: true, dig: open(4), beds: open(4), ask: true,
    raid: Object.keys(state.squads).length > 0 || state.raids.count > 0, medicine: lit('clinic') || day > 9,
    research: lit('laboratory') || state.research.done.length > 0, outside: state.stats.trips > 0,
    guns: lit('armory'), radio: lit('radio_room'), mood: lit('cafeteria'),
    lodgers: !!old.flags?.metOccupants || num(old.stats?.levelsCleared, 0) > 0,
  };
  for (const l of LESSONS) {
    if (!known[l.id]) continue;
    state.lessons.done[l.id] = day;
    for (const k of l.shows || []) state.shown[k] = true;
  }
  if (known.lodgers) state.flags.metLodgers = true;
  state.shown.medicine = state.shown.people = state.shown.spots = true; // they were always on the screen
  if (known.radio || Object.values(state.silos).some((s) => s.taken)) state.shown.world = true;
  state.lessons.last = state.lessons.since = day; // nothing new today: today is new enough
  if (!known.dig) { state.lessons.now = 'dig'; state.shown.scrap = true; } // or the card would have nothing to say
  state.questions.last = day;
}

export default convert;
