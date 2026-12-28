/**
 * convert.mjs: silos from older versions, opened in this one. Everybody has to
 * be there, nothing may be broken, and nobody may be worse off for it. Up to
 * schema 23 the whole silo is built again; 24 is the one people play now, and
 * is only added to.
 *
 *   node test/convert.mjs                     the ones in test/saves
 *   node test/convert.mjs --from=DIR --table  every save-*.json in DIR, and what became of each
 */
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BAL, TIME } from '../src/config/balance.js';
import { convert } from '../src/core/convert.js';
import { migrate, exportSave, importSave, summarise } from '../src/core/save.js';
import { createStore } from '../src/core/store.js';
import { registerCoreReducers } from '../src/core/reducers.js';
import { Game } from '../src/core/game.js';
import { reckon, moodOf, starsAt } from '../src/sim/reckon.js';
import { freePeople, isChild } from '../src/sim/people.js';
import { oldScrap, practised } from '../src/core/to25.js';
import { related } from '../src/sim/lives.js';
import { bestTactic, resolve, settle } from '../src/sim/fights.js';
import { createNewGame } from '../src/core/newgame.js';
import { squads, strengthOf } from '../src/sim/fights.js';
import { raidStrength } from '../src/sim/raids.js';
import { checkState, checkStores, checkCard, storesOf, watchStores } from './rules.mjs';
import { playMorning, playDay } from './sensible.mjs';
import { ok, none, finish } from './harness.mjs';
import { advice } from '../src/sim/advice.js';

registerCoreReducers();
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const DIR = arg('from') || fileURLToPath(new URL('./saves/', import.meta.url));

/** Each file is a silo as it was stored: save-SEED-DAY for schema 23, and vNN-... for any other. Some are what a player gets as a file, with the silo inside. */
const files = readdirSync(DIR).filter((f) => /^(save|v\d+)-.*\.json(\.gz)?$/.test(f)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
const saves = files.map((f) => {
  const raw = readFileSync(join(DIR, f)), text = (f.endsWith('.gz') ? gunzipSync(raw) : raw).toString();
  const read = () => { const o = JSON.parse(text); return o.format ? o.state : o; };
  return { name: f.replace(/\.json(\.gz)?$/, ''), version: Number(f.match(/^v(\d+)/)?.[1] || 23), text: JSON.stringify(read()), read };
});
const alive = (old) => (old.people ? Object.values(old.people) : Object.values(old.citizens).filter((c) => c.status !== 'dead'));

/** What a silo is made of, against a new one: '+' is left over from before, '-' is missing. */
const NEW = createNewGame({ seed: 1 });
function odd(s) {
  const out = new Set(), like = (a, b, at) => { for (const k of Object.keys(a)) if (!(k in b)) out.add(`+${at}.${k}`); for (const k of Object.keys(b)) if (!(k in a)) out.add(`-${at}.${k}`); };
  like(s, NEW, 'state');
  for (const k of ['meta', 'clock', 'stores', 'silo', 'raids', 'questions', 'lessons', 'research', 'goal', 'stats', 'settings']) like(s[k], NEW[k], k);
  for (const x of Object.values(s.people)) like(x, Object.values(NEW.people)[0], 'person');
  for (const x of Object.values(s.silo.rooms)) like(x, Object.values(NEW.silo.rooms)[0], 'room');
  for (const x of s.silo.floors) like(x, NEW.silo.floors[0], 'level');
  return [...out].filter((x) => !['+room.was', '+room.fresh', '+room.thiefSince', '+person.grown'].includes(x)); // those come and go
}

/** A whole day by the real clock, with nobody pressing anything but the end of a fight. */
function aDay(state) {
  const game = new Game(Object.assign(createStore(structuredClone(state)), { silent: true })), s = game.state, from = s.clock.cycle;
  game.holdIfWaiting();
  for (let i = 0; i < TIME.cyclesPerDay * TIME.ticksPerCycle + 5; i++) {
    if (!game.loop.held) game.loop.advance(BAL.time.TICK_MS);
    game.frame(0);
    if (s.fight) { game.choose({ ok: true, actions: settle(s, s.fight, resolve(s, s.fight, bestTactic(s.fight.enemy.id))).actions }); game.holdIfWaiting(); }
  }
  return s.clock.cycle - from;
}
const starved = (s) => s.graves.filter((g) => /Starved|thirst/.test(g.cause)).length;
const OLD_WORDS = /\b(chits?|radiation|rads|morale|coolant|alloy|ammo|doctrine|dissent\w*|near run|deep run|sortie|holding cells?|wasteland)\b|undefined|NaN|\[object/i;

/** Days that go by, sensibly or with nothing pressed, and every rule that breaks in them. */
function live(state, days, sensible) {
  const game = new Game(Object.assign(createStore(state), { silent: true })), bad = [], had = watchStores(game);
  for (let d = 0; d < days && !state.meta.gameOver; d++) {
    if (sensible) { game.learn(); playMorning(game); }
    playDay(game);
    for (const t of [...checkState(state), ...checkStores(state, had.was), ...checkCard(state)]) bad.push(`day ${state.clock.day}: ${t}`);
    had.was = storesOf(state);
  }
  return bad;
}

/** How many rooms were lit for them, and how many are something they were not. */
function changed(before, s) {
  const was = Object.values(before.silo.rooms), at = (r) => was.find((x) => x.floor === r.floor && x.slot === r.slot);
  const now = Object.values(s.silo.rooms).filter((r) => r.floor > 1 && r.lit);
  return { lit: now.filter((r) => !at(r) || at(r).found || at(r).lit === false).length, of: now.length, dark: Object.values(s.silo.rooms).filter((r) => !r.lit).length };
}

const wrong = { rules: [], keys: [], clock: [], gone: [], short: [], raid: [], words: [], twice: [], place: [], hungry: [], played: [], file: [], same: [], less: [], stars: [], news: [] };
const table = [];
let slowest = 0;

/** A silo of schema 24 is the same silo: everything in it that is still a thing is as it was. */
function stays(before, s, say) {
  const same = (what, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) say('same', `${what}: ${JSON.stringify(a)?.slice(0, 120)} became ${JSON.stringify(b)?.slice(0, 120)}`); };
  for (const c of Object.values(before.people)) {
    const p = s.people[c.id];
    if (!p) { say('gone', `${c.firstName} ${c.lastName}`); continue; }
    for (const k of ['firstName', 'lastName', 'gender', 'portraitSeed', 'age', 'about', 'hurt', 'out', 'bonds', 'history', 'joined']) same(`${c.firstName}'s ${k}`, c[k], p[k]);
  }
  // A squad keeps its name and its wins, and whoever was no fighter may have changed places with somebody who is.
  for (const id of Object.keys(before.squads)) {
    const worth = (list) => list.map((x) => s.people[x]).reduce((n, p) => n + BAL.fight.person + BAL.fight.star * starsAt(p, 'barracks'), 0), was = worth(before.silo.rooms[id].staff), now = worth(s.silo.rooms[id].staff);
    if (now < was) say('less', `the squad called ${s.squads[id].name} is worth ${now} in a fight, and was ${was}`);
  }
  if (before.fight && s.fight.enemy.strength > before.fight.enemy.strength) say('same', 'the fight that was on is harder than it was');
  const calm = (f) => f && { ...f, enemy: { ...f.enemy, strength: 0 } }; // it may be easier
  same('fight', calm(before.fight), calm(s.fight));
  for (const k of ['graves', 'squads', 'trips', 'nextTrip', 'silos', 'nextFight', 'questions', 'research', 'moods', 'met', 'nextPerson', 'ui']) same(k, before[k], s[k]);
  for (const [k, v] of Object.entries(before.raids)) same(`raids, ${k}`, v, s.raids[k]);
  for (const k of ['tick', 'cycle', 'day', 'shift']) same(k, before.clock[k], s.clock[k]);
  for (const k of ['food', 'water', 'medicine']) same(k, before.stores[k], s.stores[k]);
  for (const k of ['seed', 'siloName', 'difficulty', 'playedMs', 'createdAt', 'slot', 'gameOver', 'ending', 'endings']) same(k, before.meta[k], s.meta[k]);
  for (const k of ['volume', 'muted', 'largeText', 'reducedMotion']) same(k, before.settings[k], s.settings[k]);
  for (const [k, v] of Object.entries(before.stats)) same(k, v, s.stats[k]);
  same('the diary', before.diary.map((d) => [d.day, [...d.lines, ...d.people]]), s.diary.map((d) => [d.day, d.news.map((n) => n.text)]));
  same('the digging', before.silo.digging, s.silo.digging);
  for (const [id, r] of Object.entries(before.silo.rooms)) for (const k of ['type', 'rank', 'floor', 'slot', 'width', 'wrecked', 'busyUntil']) same(`the ${r.type} on level ${r.floor}, ${k}`, r[k], s.silo.rooms[id]?.[k]);
  for (const [id, r] of Object.entries(before.silo.rooms)) if (r.lit && !s.silo.rooms[id].lit) say('same', `the ${r.type} on level ${r.floor} has gone dark`);
  const done = (x) => Object.keys(x.lessons.done).filter((id) => !['crew', 'friends'].includes(id)).sort();
  same('what has been learned', done(before), done(s).filter((id) => id !== 'family' || before.lessons.done.family)); // the sheet that greets them says it

  const r = reckon(s), scrap = oldScrap(before);
  if (r.scrap.net < scrap - 1e-6) say('less', `${scrap} scrap a day became ${r.scrap.net}`);
  if (r.beds < before.silo.floors.length * 0 + Object.keys(before.people).length && r.freeBeds < 0) say('less', `${r.freeBeds} free beds`);
  if (moodOf(s).word === 'Unhappy') say('less', 'they are unhappy');
  for (const p of Object.values(s.people)) {
    const c = before.people[p.id], at = s.silo.rooms[p.room]?.type, days = Math.max(0, before.clock.day - Math.max(1, c.joined || 1));
    if (p.stars < practised(p, days / 2).stars && p.talent === c.talent) say('stars', `${p.firstName} has ${p.stars} after ${days} days`);
    if (p.stars === 5 && p.born) say('stars', `${p.firstName} was born here, and was given the fifth star`);
    if (p.stars === 5 && !['recycling', 'hydroponics', 'water_reclaimer', 'generator_hall'].includes(at)) say('stars', `${p.firstName} was given five in the ${at}`);
    if (p.pin || p.home || p.after || p.legend) say('stars', `${p.firstName} was put there by nobody`);
  }
}

for (const { name, version, text, read } of saves) {
  const say = (list, t) => wrong[list].push(`${name}: ${t}`);
  const before = read(), began = performance.now(), s = migrate(read(), version), took = performance.now() - began;
  slowest = Math.max(slowest, took);
  for (const t of [...checkState(s), ...checkCard(s)]) say('rules', t);
  if (!advice(s)) say('rules', 'the card has nothing to say'); // the first thing they are told is that it will
  for (const k of odd(s)) say('keys', k);
  if (s.wait !== (s.fight ? 'fight' : null)) say('clock', `it waits for ${s.wait}`);
  if (aDay(s) < TIME.cyclesPerDay) say('clock', `after a day by the clock it is ${aDay(s)} parts later`);

  // Everybody who was alive, by name, with their family.
  const was = alive(before);
  if (was.length !== Object.keys(s.people).length) say('gone', `${was.length} people became ${Object.keys(s.people).length}`);
  if (version === 24) stays(before, s, say);
  else for (const c of was) {
    const p = s.people[c.id];
    if (!p || p.firstName !== c.firstName || p.lastName !== c.lastName || p.age !== c.age || p.portraitSeed !== c.portraitSeed) say('gone', `${c.firstName} ${c.lastName}`);
    else if (s.people[c.partnerId] && before.citizens[c.partnerId].partnerId === c.id && p.bonds[c.partnerId] !== 'partner') say('gone', `${c.firstName} has lost a partner`);
    else if ((c.parents || []).some((id) => s.people[id] && p.bonds[id] !== 'parent')) say('gone', `${c.firstName} has lost a parent`);
  }
  for (const p of Object.values(s.people)) for (const [id, k] of Object.entries(p.bonds)) if (['parent', 'child'].includes(k) && !related(p, s.people[id])) say('gone', `${p.firstName} has forgotten whose family they are`);
  for (const q of Object.values(before.military?.squads || {})) if (q.members?.some((id) => s.people[id]) && !Object.values(s.squads).some((x) => x.name === q.name)) say('gone', `the squad called ${q.name}`);

  // The same levels, with the same bays in use.
  const depth = (floors, key) => floors.filter((f) => f[key]).length;
  if (depth(before.silo.floors, version === 24 ? 'open' : 'excavated') !== depth(s.silo.floors, 'open')) say('place', 'a level has opened or closed');
  for (const r of Object.values(before.silo.rooms)) if (r.floor > 1 && !Object.values(s.silo.rooms).some((x) => x.floor === r.floor && x.slot === r.slot && x.width === r.width)) say('place', `the ${r.type} on level ${r.floor} is not there`);

  // It stands up by itself.
  const r = reckon(s), able = strengthOf(s, squads(s)).strength;
  if (r.food.net < 0 || r.water.net < 0 || r.spare < 0 || r.dark.size || r.freeBeds < (version === 24 ? Math.min(0, r.beds - was.length) : 0)) say('short', `food ${r.food.net}, water ${r.water.net}, power ${r.spare}, free beds ${r.freeBeds}`);
  const next = raidStrength(s.raids.won - s.raids.before);
  if (s.raids.won > s.raids.before && next * BAL.difficulty[s.meta.difficulty].raid > able * (version < 24 ? 0.8 : 1)) say('raid', `${next} against ${able}`);
  if (version < 24 && (s.raids.coming || s.raids.next < s.clock.day + 4)) say('raid', `on day ${s.raids.next}`);
  if (s.meta.gameOver) say('rules', 'it opens on a silo that is gone');
  // The screen says once what is new, which version it was before, and what was found.
  if (version < 24 && !s.flags.simpler) say('news', 'nothing says that the rules are simpler');
  if (version === 24 && (s.flags.simpler || !s.flags.news25)) say('news', `it says ${JSON.stringify(s.flags)}`);
  if (version === 24 && s.flags.news25 !== true && Math.abs(s.stores.scrap - before.stores.scrap - s.flags.news25) > 1e-6) say('news', `${s.flags.news25} scrap was found, and ${before.stores.scrap} became ${s.stores.scrap}`);
  for (const t of [...Object.values(s.people).flatMap((p) => p.history.map((h) => h.text)), ...s.graves.map((g) => g.cause)]) if (OLD_WORDS.test(t)) say('words', t);

  if (JSON.stringify(migrate(read(), version)) !== JSON.stringify(s)) say('twice', 'it is another silo the second time');
  if (version === 23) { const old = read(); convert(old); if (JSON.stringify(old) !== JSON.stringify(JSON.parse(text))) say('twice', 'the old save was changed'); }
  const file = importSave(exportSave(s));
  if (JSON.stringify(file) !== JSON.stringify(s) || summarise(file).people !== was.length) say('file', 'it does not come back out of a file');

  // Ten days of play and ten of nothing; and twenty of nothing at all.
  const free = freePeople(s).length, stores = { ...s.stores }, won = s.raids.won - s.raids.before, fights = { ...s.stats }, dead = s.graves.length, squadsNow = Object.keys(s.squads).length,
    lit = changed(before, s), had = starved(s), idle = structuredClone(s);
  for (const t of live(s, 10, true)) say('played', t);
  const ten = `${Object.keys(s.people).length} people, food ${reckon(s).food.net}`;
  for (const t of live(s, 10, false)) say('played', t);
  if (starved(s) > had) say('hungry', `${starved(s) - had} died with nothing to eat or drink, played`);
  for (const t of live(idle, 20, false)) say('played', t);
  if (starved(idle) > had) say('hungry', `${starved(idle) - had} died with nothing to eat or drink, left alone`);
  table.push({ name, before, r, free, stores, took, able, won, ten, squads: squadsNow, lit, then: `won ${s.stats.won - fights.won}, lost ${s.stats.lost - fights.lost}, ${s.graves.length - dead} dead` });
}

ok(saves.some((x) => x.version === 24) || !!arg('from'), `${saves.length} old silos to open, of schema ${[...new Set(saves.map((x) => x.version))].sort().join(', ')}`);
none(wrong.rules, 'each opens as a sound silo');
none(wrong.keys, 'with nothing left over from before, and nothing missing that a new one has');
none(wrong.clock, 'and the clock runs, whatever it was waiting for');
none(wrong.gone, 'with everybody there, their families and their squads');
none(wrong.place, 'and every level and room where it was');
none(wrong.short, 'with food, water, power and a bed for everybody');
none(wrong.raid, 'and the next raid is one they could beat, and four days off after the old rules');
none(wrong.same, 'from the last version, everybody has the page and the family they had, and raiders, squads, trips, questions and graves are as they were');
none(wrong.less, 'and no less is made of anything than was');
none(wrong.stars, 'they have stars for the days they have been here, and five only where nothing less would do');
none(wrong.news, 'and are told once what is new');
none(wrong.words, 'nothing on anybody\'s page is about something that is gone');
none(wrong.twice, 'the same save always gives the same silo, and is not touched');
none(wrong.file, 'and it goes out to a file and back');
none(wrong.played, 'played for ten days and left for ten, no rule is broken');
none(wrong.hungry, 'and nobody starves or dies of thirst in them');
ok(slowest < 1000, `the slowest took ${Math.round(slowest)} ms`);

// ---- one of everything the old rules had ------------------------------------
{
  const old = saves.find((x) => x.version === 23 && JSON.parse(x.text).clock.day > 15).read(), said = [];
  const rooms = Object.values(old.silo.rooms).filter((r) => r.floor > 1), [a, b, c, d, e] = alive(old).filter((p) => p.age > 20);
  const now = { reactor: 'generator_hall', protein_vats: 'hydroponics', chem_lab: 'clinic', foundry: 'recycling', munitions: 'armory', training_yard: 'barracks', holding_cells: 'sheriffs_office', archive: 'laboratory', schoolhouse: 'residences', suit_bay: 'storage_depot', airlock: 'storage_depot' };
  const made = Object.keys(now).map((type, i) => Object.assign(rooms[i], { type, level: 5, found: undefined, staff: [] }));
  for (const [p, health] of [[a, 40], [b, 20], [c, 5]]) p.health = health;
  Object.assign(d, { status: 'jailed', skills: { combat: 9, farming: 2 } });
  Object.assign(e, { status: 'dead', causeOfDeath: 'a raid', deathDay: 9, deathFloor: 4 });
  Object.assign(old.meta, { ending: 'dominion', difficulty: 'hard', siloName: 'Lowhouse', playedMs: 1234567 });
  Object.assign(old.resources, { scrap: 100, parts: 10, alloy: 5, meds: 7, food: 90, water: 80 });
  const [t, w, f] = [5, 6, 18].map((id) => old.world.silos[id]);
  Object.assign(t, { contact: 'satellite', known: true }); Object.assign(w, { contact: 'war', known: true, reputation: 10 }); Object.assign(f, { contact: 'allied', known: true, reputation: 0 });
  const s = migrate(old, 23), is = (what, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) said.push(`${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`); };
  for (const r of made) { const n = s.silo.rooms[s.silo.floors[r.floor - 1].slots[r.slot]]; is(r.type, [n.type, n.rank, n.lit, n.width], [now[r.type], 3, true, r.width]); }
  is('hurt', [a, b, c].map((p) => s.people[p.id].hurt), [1, 2, 3]);
  is('the prisoner', [s.people[d.id].talent, s.people[d.id].hurt], ['fighting', 0]);
  is('the dead', s.graves.filter((g) => g.id === e.id).map((g) => [g.cause, g.day, g.floor]), [['Killed in a raid', 9, 4]]);
  is('the silo', [s.meta.siloName, s.meta.difficulty, s.meta.playedMs, s.meta.seed, s.meta.endings, s.clock.day], ['Lowhouse', 'hard', 1234567, old.meta.seed, ['taken'], old.clock.day]);
  is('the stores', Object.fromEntries(Object.entries(s.stores).map(([k, v]) => [k, Math.min(v, 120)])), { food: 90, water: 80, scrap: 120, medicine: 7 });
  is('nobody is anybody they were not', Object.values(s.people).filter((p) => p.legend || p.pin || p.home).length, 0);
  is('the others', [5, 6, 18].map((id) => s.silos[id].stance), ['taken', 'enemy', 'friend']);
  for (const x of checkState(s)) said.push(x);
  none(said, 'every kind of old thing becomes the right new one');
}

// ---- saves with something missing ------------------------------------------
{
  const bad = [], text = saves.find((x) => x.version === 23 && JSON.parse(x.text).clock.day > 20)?.text || saves[0].text;
  const attempt = (what, spoil) => {
    const old = JSON.parse(text);
    spoil(old);
    let s;
    try { s = migrate(old, 23); } catch { return; } // refused, and set aside whole
    for (const t of checkState(s)) bad.push(`${what}: ${t}`);
  };
  for (const key of Object.keys(JSON.parse(text))) attempt(`no ${key}`, (o) => { delete o[key]; });
  for (const key of ['rooms', 'floors', 'excavating']) attempt(`no silo.${key}`, (o) => { delete o.silo[key]; });
  for (const key of Object.keys(Object.values(JSON.parse(text).citizens)[0])) if (key !== 'id') attempt(`people with no ${key}`, (o) => { for (const c of Object.values(o.citizens)) delete c[key]; });
  for (const key of ['level', 'width', 'staff']) attempt(`rooms with no ${key}`, (o) => { for (const r of Object.values(o.silo.rooms)) delete r[key]; });
  attempt('a room of no kind', (o) => { Object.values(o.silo.rooms)[3].type = 'ballroom'; });
  attempt('two rooms in one place', (o) => { const [, a, b] = Object.values(o.silo.rooms); Object.assign(b, { floor: a.floor, slot: a.slot }); });
  attempt('nobody alive', (o) => { for (const c of Object.values(o.citizens)) c.status = 'dead'; });
  attempt('numbers that are not', (o) => { o.resources.food = NaN; o.clock.day = NaN; o.stats.fightsWon = Infinity; });
  none(bad, 'a damaged save opens as a sound silo, or not at all');
  // Nothing newer than step 10 may be needed to get here from the oldest.
  const steps = [];
  for (let v = 10; v < 23; v++) try { const s = migrate(JSON.parse(text), v); for (const t of checkState(s)) steps.push(`from ${v}: ${t}`); } catch (e) { steps.push(`from ${v}: ${e.message}`); }
  none(steps, 'and every step from schema 10 on still runs');
}

if (process.argv.includes('--table')) {
  const kept = (o, k) => Math.round((o.resources || o.stores)[k]);
  const pad = (v, n) => String(v).padStart(n), net = (n) => (n >= 0 ? '+' : '') + Math.round(n);
  console.log('\nsave          people  beds (free)  food store/a day  water store/a day  power spare  free  lit for them/all lit/dark  squads/strength/next raid  ms  after ten days, and after ten more of nothing');
  for (const t of table) {
    const o = t.before;
    console.log(`${t.name.padEnd(13)} ${pad(t.r.people, 4)}  ${pad(o.silo.rooms ? t.r.beds : '', 4)} (${pad(t.r.freeBeds, 2)})  ${pad(kept(o, 'food'), 6)} -> ${pad(t.stores.food, 4)} ${pad(net(t.r.food.net), 4)}  ${pad(kept(o, 'water'), 6)} -> ${pad(t.stores.water, 4)} ${pad(net(t.r.water.net), 4)}  ${pad(net(t.r.spare), 4)}  ${pad(t.free, 3)}  ${t.lit.lit}/${t.lit.of}/${t.lit.dark}  ${t.squads}/${t.able}/${raidStrength(t.won)}  ${pad(Math.round(t.took), 3)}  ${t.ten}; ${t.then}`);
  }
}
finish();
