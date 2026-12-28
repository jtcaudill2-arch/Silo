/**
 * convert.mjs: silos from the old rules, opened in the new ones. Everybody has
 * to be there, nothing may be broken, and nobody may go hungry for it.
 *
 *   node test/convert.mjs                     the ones in test/saves
 *   node test/convert.mjs --from=DIR --table  every save-*.json in DIR, and what became of each
 */
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BAL } from '../src/config/balance.js';
import { convert } from '../src/core/convert.js';
import { migrate, exportSave, importSave, summarise } from '../src/core/save.js';
import { createStore } from '../src/core/store.js';
import { registerCoreReducers } from '../src/core/reducers.js';
import { Game } from '../src/core/game.js';
import { reckon } from '../src/sim/reckon.js';
import { freePeople } from '../src/sim/people.js';
import { squads, strengthOf } from '../src/sim/fights.js';
import { raidStrength } from '../src/sim/raids.js';
import { checkState, checkStores, checkCard, storesOf, watchStores } from './rules.mjs';
import { playMorning, playDay } from './sensible.mjs';
import { ok, none, finish } from './harness.mjs';
import { advice } from '../src/sim/advice.js';

registerCoreReducers();
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const DIR = arg('from') || fileURLToPath(new URL('./saves/', import.meta.url));

/** Each file is a state as it was stored: save-SEED-DAY for schema 23, and vNN-... for one before that. */
const files = readdirSync(DIR).filter((f) => /^(save|v\d+)-.*\.json(\.gz)?$/.test(f)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
const saves = files.map((f) => {
  const raw = readFileSync(join(DIR, f)), text = (f.endsWith('.gz') ? gunzipSync(raw) : raw).toString();
  return { name: f.replace(/\.json(\.gz)?$/, ''), version: Number(f.match(/^v(\d+)/)?.[1] || 23), text, read: () => JSON.parse(text) };
});
const alive = (old) => Object.values(old.citizens).filter((c) => c.status !== 'dead');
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
  return { lit: now.filter((r) => !at(r) || at(r).found).length, of: now.length, dark: Object.values(s.silo.rooms).filter((r) => !r.lit).length };
}

const wrong = { rules: [], gone: [], short: [], raid: [], words: [], twice: [], place: [], hungry: [], played: [], file: [] };
const table = [];
let slowest = 0;
for (const { name, version, text, read } of saves) {
  const say = (list, t) => wrong[list].push(`${name}: ${t}`);
  const before = read(), began = performance.now(), s = migrate(read(), version), took = performance.now() - began;
  slowest = Math.max(slowest, took);
  for (const t of [...checkState(s), ...checkCard(s)]) say('rules', t);
  if (!advice(s)) say('rules', 'the card has nothing to say'); // the first thing they are told is that it will

  // Everybody who was alive, by name, with their family.
  const was = alive(before);
  if (was.length !== Object.keys(s.people).length) say('gone', `${was.length} people became ${Object.keys(s.people).length}`);
  for (const c of was) {
    const p = s.people[c.id];
    if (!p || p.firstName !== c.firstName || p.lastName !== c.lastName || p.age !== c.age || p.portraitSeed !== c.portraitSeed) say('gone', `${c.firstName} ${c.lastName}`);
    else if (s.people[c.partnerId] && before.citizens[c.partnerId].partnerId === c.id && p.bonds[c.partnerId] !== 'partner') say('gone', `${c.firstName} has lost a partner`);
    else if ((c.parents || []).some((id) => s.people[id] && p.bonds[id] !== 'parent')) say('gone', `${c.firstName} has lost a parent`);
  }
  for (const q of Object.values(before.military?.squads || {})) if (q.members?.some((id) => s.people[id]) && !Object.values(s.squads).some((x) => x.name === q.name)) say('gone', `the squad called ${q.name}`);

  // The same levels, with the same bays in use.
  const depth = (floors, key) => floors.filter((f) => f[key]).length;
  if (depth(before.silo.floors, 'excavated') !== depth(s.silo.floors, 'open')) say('place', 'a level has opened or closed');
  for (const r of Object.values(before.silo.rooms)) if (r.floor > 1 && !Object.values(s.silo.rooms).some((x) => x.floor === r.floor && x.slot === r.slot && x.width === r.width)) say('place', `the ${r.type} on level ${r.floor} is not there`);

  // It stands up by itself.
  const r = reckon(s), able = strengthOf(s, squads(s)).strength;
  if (r.food.net < 0 || r.water.net < 0 || r.spare < 0 || r.freeBeds < 0) say('short', `food ${r.food.net}, water ${r.water.net}, power ${r.spare}, free beds ${r.freeBeds}`);
  if (s.raids.won && raidStrength(s.raids.won) * BAL.difficulty[s.meta.difficulty].raid > able * 0.8) say('raid', `${raidStrength(s.raids.won)} against ${able}`);
  if (s.raids.coming || s.raids.next < s.clock.day + 4) say('raid', `on day ${s.raids.next}`);
  if (s.wait !== 'morning' || !s.flags.simpler || s.meta.gameOver) say('rules', 'it does not open in the morning');
  for (const t of [...Object.values(s.people).flatMap((p) => p.history.map((h) => h.text)), ...s.graves.map((g) => g.cause)]) if (OLD_WORDS.test(t)) say('words', t);

  if (JSON.stringify(migrate(read(), version)) !== JSON.stringify(s)) say('twice', 'it is another silo the second time');
  if (version === 23) { const old = read(); convert(old); if (JSON.stringify(old) !== JSON.stringify(JSON.parse(text))) say('twice', 'the old save was changed'); }
  const file = importSave(exportSave(s));
  if (JSON.stringify(file) !== JSON.stringify(s) || summarise(file).people !== was.length) say('file', 'it does not come back out of a file');

  // Ten days of play and ten of nothing; and twenty of nothing at all.
  const free = freePeople(s).length, stores = { ...s.stores }, { won } = s.raids, fights = { ...s.stats }, dead = s.graves.length, squadsNow = Object.keys(s.squads).length,
    lit = changed(before, s), had = starved(s), idle = structuredClone(s);
  for (const t of live(s, 10, true)) say('played', t);
  const ten = `${Object.keys(s.people).length} people, food ${reckon(s).food.net}`;
  for (const t of live(s, 10, false)) say('played', t);
  if (starved(s) > had) say('hungry', `${starved(s) - had} died with nothing to eat or drink, played`);
  for (const t of live(idle, 20, false)) say('played', t);
  if (starved(idle) > had) say('hungry', `${starved(idle) - had} died with nothing to eat or drink, left alone`);
  table.push({ name, before, r, free, stores, took, able, won, ten, squads: squadsNow, lit, then: `won ${s.stats.won - fights.won}, lost ${s.stats.lost - fights.lost}, ${s.graves.length - dead} dead` });
}

ok(saves.length > 0, `${saves.length} old silos to open`);
none(wrong.rules, 'each opens as a sound silo, in the morning');
none(wrong.gone, 'with everybody there, their families and their squads');
none(wrong.place, 'and every level and room where it was');
none(wrong.short, 'with food, water, power and a bed for everybody');
none(wrong.raid, 'and no raid for four days, nor one they could not beat');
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
  is('the stores', s.stores, { food: 90, water: 80, scrap: 120, medicine: 7 });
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
  const pad = (v, n) => String(v).padStart(n), net = (n) => (n >= 0 ? '+' : '') + Math.round(n);
  console.log('\nsave          people  beds (free)  food store/a day  water store/a day  power spare  free  lit for them/all lit/dark  squads/strength/next raid  ms  after ten days, and after ten more of nothing');
  for (const t of table) {
    const o = t.before;
    console.log(`${t.name.padEnd(13)} ${pad(t.r.people, 4)}  ${pad(o.silo.rooms ? t.r.beds : '', 4)} (${pad(t.r.freeBeds, 2)})  ${pad(Math.round(o.resources.food), 6)} -> ${pad(t.stores.food, 4)} ${pad(net(t.r.food.net), 4)}  ${pad(Math.round(o.resources.water), 6)} -> ${pad(t.stores.water, 4)} ${pad(net(t.r.water.net), 4)}  ${pad(net(t.r.spare), 4)}  ${pad(t.free, 3)}  ${t.lit.lit}/${t.lit.of}/${t.lit.dark}  ${t.squads}/${t.able}/${raidStrength(t.won)}  ${pad(Math.round(t.took), 3)}  ${t.ten}; ${t.then}`);
  }
}
finish();
