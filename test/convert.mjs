/**
 * convert.mjs: silos from older versions, opened in this one. Everybody has to
 * be there, what was paid for has to be worth something still, and the first
 * mornings have to be good ones, also for somebody who only looks. The ones in
 * test/saves are of schema 21 to 26. 25 is the last one before every level was
 * one place; 26 is the last one before raids could be lost, and so what most
 * people have on their phones.
 *
 *   node test/convert.mjs                     the ones in test/saves
 *   node test/convert.mjs --from=DIR --table  every save in DIR, and what became of each
 */
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BAL, TIME } from '../src/config/balance.js';
import { BAL as WAS } from '../src/old25/config/balance.js';
import { getRoom, CHOICES } from '../src/data/rooms.js';
import { migrate, exportSave, importSave, summarise } from '../src/core/save.js';
import { nowOf } from '../src/core/levels26.js';
import { createStore } from '../src/core/store.js';
import { registerCoreReducers, apply } from '../src/core/reducers.js';
import { createNewGame } from '../src/core/newgame.js';
import { streamFor } from '../src/core/rng.js';
import { Game } from '../src/core/game.js';
import { reckon, placesIn, emptyLevels } from '../src/sim/reckon.js';
import { comforts, moodOf } from '../src/sim/comfort.js';
import { needs } from '../src/sim/needs.js';
import { isOpenTo } from '../src/sim/build.js';
import { everybody, isChild, makeGroup, related } from '../src/sim/people.js';
import { PUSH, kindOf, getEnemy } from '../src/data/enemies.js';
import { SILOS } from '../src/data/silos.js';
import { TREASURES, DOORS, SETS, getTreasure } from '../src/data/treasures.js';
import { squads, doorStrength, ourSide, forecast, resolve, settle } from '../src/sim/fights.js';
import { setOut } from '../src/sim/guests.js';
import * as raids from '../src/sim/raids.js';
import * as outside from '../src/sim/outside.js';
import { newForRaids } from '../src/ui/today.js';
import { ok, none, finish } from './harness.mjs';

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
/** What nobody with a silo of 26 has ever heard of. */
const NEW_PLACES = ['armory', 'sheriff', 'pool', 'orchard', 'laboratory', 'station'];
/** Two silos somebody has all but emptied: nobody can keep every bar full in those. */
const HOPELESS = ['v25-three-people', 'save-42-9'];

// --------------------------------------------------------------- its shape ---

/** A new silo in which one of everything has happened, to hold an old one against. */
function full() {
  const s = createNewGame({ seed: 1, now: 0 }), put = (...actions) => apply(s, actions);
  put({ type: 'JOIN', people: makeGroup(s, streamFor(1, 'more'), 60), how: 'Came along.' });
  for (const [floor, to] of [[5, 'barracks'], [6, 'barracks'], [7, 'clinic']]) put({ type: 'LEVEL', floor }, { type: 'BUILD', floor, to, paid: 40, until: 1 }, { type: 'BUILT', id: String(floor) });
  const crew = everybody(s).filter((p) => !isChild(p)).slice(-10);
  crew.forEach((p, i) => put({ type: 'PLACE', who: p.id, room: i % 2 ? '5' : '6' }));
  put({ type: 'DIE', who: everybody(s)[3].id, cause: 'Killed by a test' }, { type: 'JOT', kind: 'x', text: 'It happened.' });
  s.clock.day = 9;
  put(...raids.day(s).actions, ...outside.send(s, ['6'], { silo: 17 }).actions, setOut(s, 'raid', 17, 9, 1), { type: 'DIG', floor: 9, to: 11, since: 1, until: 2 });
  return s;
}
const NEW = full();
/** What there is any number of, by where it is: every one of them is held against one in the new silo. */
const MANY = ['people', 'silo.rooms', 'silo.floors', 'squads', 'silos', 'graves', 'moods', 'trips', 'guests', 'diary', 'diary.news'];
/** Only names and numbers in these, and any of them. */
const ANY = ['met', 'won', 'gate.spots', 'flags', 'people.bonds', 'questions.asked', 'questions.open', 'questions.later', 'door', 'fight', 'silo.digging.plans', 'silo.floors.lodgers', 'people.history'];
/** These come and go. The four of a trip are of one to the ruins, that was on its way when there were such. */
const SOMETIMES = ['people.grown', 'people.taught', 'people.date', 'moods.death', 'trips.place', 'trips.pages', 'trips.joins', 'trips.story', 'silo.rooms.was', 'silo.rooms.fresh'];
const kind = (v) => (v === null ? 'nothing' : Array.isArray(v) ? 'list' : typeof v);

/** What `a` has that `like` has not ('+'), the other way round ('-'), and what is of another kind. */
function odd(a, like = NEW, at = '', out = new Set()) {
  if (ANY.includes(at)) return out;
  if (MANY.includes(at)) { const one = Object.values(like)[0]; for (const x of Object.values(a)) odd(x, one, `${at} `, out); return out; }
  const path = (k) => (at ? `${at.trim()}.${k}` : k);
  for (const k of new Set([...Object.keys(a), ...Object.keys(like)])) {
    if (SOMETIMES.includes(path(k))) continue;
    if (!(k in like) || !(k in a)) { out.add(`${k in a ? '+' : '-'}${path(k)}`); continue; }
    const [x, y] = [kind(a[k]), kind(like[k])];
    if (x !== y && x !== 'nothing' && y !== 'nothing') out.add(`${path(k)} is ${x} and not ${y}`);
    else if (x === 'object' && y === 'object') odd(a[k], like[k], path(k), out);
  }
  return out;
}

// -------------------------------------------------------- what must be true ---

/** Every rule an opened silo breaks, in words. */
function sound(s) {
  const bad = [], say = (t) => bad.push(t), { floors, rooms } = s.silo, { people } = s, { clock: c } = s;
  const walk = (v, path) => {
    if (typeof v === 'number' && !Number.isFinite(v)) say(`${path} is ${v}`);
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
  };
  walk(s, 'state');
  if (c.day < 1 || c.cycle !== (c.day - 1) * TIME.cyclesPerDay + c.shift || Math.floor(c.tick / TIME.ticksPerCycle) !== c.cycle) say(`the clock says ${JSON.stringify(c)}`);

  if (floors.length !== BAL.silo.totalFloors || floors.some((f, i) => f.n !== i + 1)) say(`there are ${floors.length} levels, or they are not in order`);
  const last = floors.findLastIndex((f) => f.open);
  if (floors.some((f, i) => i < last && !f.open)) say('a door is shut above an open one');
  if (rooms[1]?.type !== 'airlock') say('level 1 is not the Gate');
  for (const [id, r] of Object.entries(rooms)) {
    const at = `the ${r.type} on level ${r.floor}`, f = floors[r.floor - 1];
    if (r.id !== id || String(r.floor) !== id) say(`${at} is number ${id}`);
    if (!f?.open || f.lodgers) say(`${at} is behind a door, or somebody else lives there`);
    if (!getRoom(r.type) || (r.type === 'airlock') !== (r.floor === 1)) say(`${at} cannot be there`);
    if (r.floor === 1 ? !DOORS[r.rank] : !(r.rank >= 1 && r.rank <= BAL.silo.ranks) || (r.rank > 1 && s.stats.most < BAL.ranksFrom[r.rank - 1])) say(`${at} is of rank ${r.rank}`);
    if (r.staff.length > placesIn(r) || new Set(r.staff).size !== r.staff.length) say(`${at} has ${r.staff.length} people in it`);
    for (const p of r.staff) if (people[p]?.room !== id) say(`${at} counts somebody who is not there`);
    if ((r.type === 'barracks') !== !!s.squads[id]) say(`${at} has ${s.squads[id] ? 'a squad' : 'no squad'}`);
  }
  for (const id of Object.keys(s.squads)) if (!rooms[id]) say(`squad ${id} has no Barracks`);

  const r = reckon(s), beds = new Map(), waiting = new Set((s.group?.people || []).map((p) => String(p.id))); // a friend at the Gate
  for (const [id, p] of Object.entries(people)) {
    const who = `${p.firstName} ${p.lastName}`, trip = p.out && s.trips.find((t) => t.id === p.out);
    if (String(p.id) !== id || p.id >= s.nextPerson) say(`${who} is number ${id} of ${s.nextPerson}`);
    if (p.room != null && !rooms[p.room]?.staff.includes(p.id)) say(`${who} thinks they work on level ${p.room}`);
    if (p.room != null && (isChild(p) || p.hurt)) say(`${who} is ${p.hurt ? 'hurt' : 'a child'}, and at work`);
    if (p.last != null && (!rooms[p.last] || (!p.hurt && !rooms[p.last].wrecked))) say(`${who} will go back to level ${p.last}`);
    if (p.pin && p.room == null && p.last == null) say(`${who} is kept nowhere`);
    if (p.home != null) { if (rooms[p.home]?.type !== 'residences') say(`${who} lives in the ${rooms[p.home]?.type}`); beds.set(p.home, (beds.get(p.home) || 0) + 1); }
    if (p.out && (!trip?.who.includes(p.id) || !trip.squads.includes(p.room))) say(`${who} is outside with nobody`);
    for (const [other, k] of Object.entries(p.bonds)) if (!waiting.has(other) && people[other]?.bonds[id] !== { partner: 'partner', friend: 'friend', parent: 'child', child: 'parent' }[k]) say(`${who} is the ${k} of ${other}, who does not know`);
    if (!(p.stars >= 1 && p.stars <= 5) || !(p.learned >= 0)) say(`${who} has ${p.stars} stars and ${p.learned}`);
  }
  for (const p of s.group?.people || []) if (people[p.id] || p.id >= s.nextPerson) say(`${p.firstName}, who is at the Gate, is number ${p.id} of ${s.nextPerson}${people[p.id] ? `, and so is ${people[p.id].firstName}` : ''}`);
  for (const h of r.homes) if ((beds.get(h.id) || 0) > BAL.beds[h.rank - 1]) say(`${beds.get(h.id)} people live on level ${h.floor}`);
  for (const t of s.trips) if (!t.squads.length || !t.who.length || t.squads.some((id) => rooms[id]?.type !== 'barracks')) say(`trip ${t.id} has squads ${t.squads}, people ${t.who}`);
  if (s.fight?.who.some((id) => !people[id])) say('somebody in the fight is not here');
  if (s.fight?.trip && !s.trips.some((t) => t.id === s.fight.trip)) say('there is a fight on a trip that is over');
  if (s.wait !== (s.fight && !s.fight.quiet ? 'fight' : null)) say(`it waits for ${s.wait}`);
  for (const set of SETS) { const n = Object.values(s.squads).filter((q) => q.gun === set || q.wear === set).length; if (n > s.sets[set]) say(`${n} squads carry ${set}, and there are ${s.sets[set]}`); }
  for (const id of Object.keys(s.won)) if (!getTreasure(id)) say(`${id} was won, and there is no such thing`);
  for (const t of TREASURES) if (t.kind === 'set' && s.sets[t.id] && !s.won[t.id]) say(`there are ${t.name}, and nobody ever won them`);
  if (s.gate.spots.length !== 3 || !(s.pages >= 0 && s.pages <= BAL.silos.toWin.pages)) say(`${s.gate.spots.length} spots at the Gate, and ${s.pages} pages`);
  if (s.silo.digging && (s.silo.digging.floor !== last + 2 || s.silo.digging.to < s.silo.digging.floor)) say(`levels ${s.silo.digging.floor} to ${s.silo.digging.to} are being opened`);
  return bad;
}

/** Everything that would worry somebody who looks in, in words. `first`: on the first morning, when nothing may be wrong at all. Not whether the Gate would hold: a door and what stands beside it are for the player to buy now, and `wrong.raid` sees to it that there is time. */
function worries(s, first) {
  const out = needs(s).filter((n) => n.level === 'short' && n.id !== 'safety').map((n) => `${n.id} ${n.have} of ${n.want}`), r = reckon(s), mood = moodOf(s);
  if (mood.word === 'Unhappy') out.push(`the mood is ${mood.value}`);
  if (!first) return out;
  if (r.dark.size) out.push(`${r.dark.size} levels are dark`);
  if (r.idle) out.push(`${r.idle} have nothing to do`);
  const nowhere = everybody(s).filter((p) => p.home == null).length;
  if (nowhere) out.push(`${nowhere} have no home`);
  for (const [n, h] of comforts(s).homes) if (r.reaching(n) && h.why.some((w) => /^Noise/.test(w.text))) out.push(`the Homes on level ${n} are next to a noise`);
  return out;
}

/** A whole day by the real clock, with nobody pressing anything but the end of a fight. */
function aDay(state) {
  const game = new Game(Object.assign(createStore(structuredClone(state)), { silent: true })), s = game.state, from = s.clock.cycle;
  game.holdIfWaiting();
  for (let i = 0; i < TIME.cyclesPerDay * TIME.ticksPerCycle + 5; i++) {
    if (!game.loop.held) game.loop.advance(BAL.time.TICK_MS);
    game.frame(BAL.time.TICK_MS);
    if (s.fight && !s.fight.quiet) { game.choose({ ok: true, actions: settle(s, s.fight, resolve(s, s.fight, PUSH)).actions }); game.holdIfWaiting(); }
  }
  return s.clock.cycle - from;
}
const starved = (s) => s.graves.filter((g) => /Starved|thirst/.test(g.cause)).length;
const OLD_WORDS = /\b(chits?|radiation|rads|morale|coolant|alloy|ammo|doctrine|dissent\w*|near run|deep run|sortie|holding cells?|wasteland)\b|undefined|\bnan\b|\[object/i;

/** What each level of an old silo mostly was: Map of level -> the kinds with most bays, or nothing. */
function mostly(old) {
  const out = new Map(old.silo.floors.filter((f) => f.open && !f.lodgers && f.n > 1).map((f) => [f.n, {}]));
  for (const r of Object.values(old.silo.rooms)) { const at = out.get(r.floor), t = nowOf(r.type); if (at && r.lit && t) at[t] = (at[t] || 0) + r.width; }
  for (const [n, bays] of out) out.set(n, Object.keys(bays).filter((t) => bays[t] === Math.max(...Object.values(bays))));
  return out;
}
const RANKS = [1, 2, 3], paidFor = (old) => Object.values(old.silo.rooms).reduce((n, r) => n + r.width * RANKS.filter((k) => k <= r.rank).reduce((x, k) => x + WAS.cost.rankPerBay[k], 0), 0);
const worth = (s) => Object.values(s.silo.rooms).reduce((n, r) => n + (r.floor > 1 ? getRoom(r.type).price * RANKS.filter((k) => k > 1 && k <= r.rank).reduce((x, k) => x + BAL.cost.rank[k - 1], 0) : 0), 0);

// ------------------------------------------------------------ all of them ---

const wrong = { rules: [], keys: [], clock: [], gone: [], less: [], first: [], days: [], raid: [], words: [], twice: [], file: [], same: [], news: [], still: [] };
const table = [];
let slowest = 0;

/** How the others feel, and what has been done to them. */
const silosSame = (old, s, same) => { for (const [id, x] of Object.entries(old.silos)) for (const k of ['stance', 'liking', 'met', 'taken', 'robbed']) same(`silo ${id}, ${k}`, x[k], s.silos[id][k]); };

/** How strong a silo of schema 26 was, by the rules it had: a person 5, a star 5, and the guns its Barracks gave. */
function wereStrong(old, ids = null) {
  const list = Object.values(old.silo.rooms).filter((r) => r.type === 'barracks' && !r.wrecked && r.busyUntil <= old.clock.cycle), p = (id) => old.people[id];
  const squad = (r) => (!ids && r.staff.some((id) => p(id)?.out) ? [] : r.staff.map(p).filter((x) => x && !x.hurt && (!ids || ids.includes(x.id)))), one = (r) => squad(r).reduce((n, x) => n + 5 + (x.talent === 'fighting' ? 5 * x.stars : 0) + [0, 5, 10][r.rank - 1] + 5 * (r.rank - 1), 0) + (squad(r).length ? Math.min(5, old.squads[r.id].wins) : 0);
  return list.reduce((n, r) => n + one(r), 0) + (ids ? 0 : [0, 40, 100][old.silo.rooms[1].rank - 1] + (Object.values(old.people).some((x) => x.legend === 'wall' && !x.hurt) ? 40 : 0));
}

/** From 26 nothing moves and nobody goes: everything that is not about raids is as it was, and whoever is on the way here is no harder to beat. */
function unmoved(old, s, say) {
  const same = (what, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) say('still', `${what}: ${JSON.stringify(a)?.slice(0, 120)} became ${JSON.stringify(b)?.slice(0, 120)}`); };
  const bare = (list) => Object.values(list).map(({ came, ...p }) => p), weak = (floors) => floors.map((f) => (f.lodgers ? { ...f, lodgers: { ...f.lodgers, strength: 0 } } : f));
  same('the people', Object.values(old.people), bare(s.people)); same('whoever waits at the Gate', old.group && Object.values(old.group.people), s.group && bare(s.group.people));
  same('the places', old.silo.rooms, s.silo.rooms); same('the levels', weak(old.silo.floors), weak(s.silo.floors)); same('the digging', old.silo.digging, s.silo.digging);
  for (const k of ['stores', 'short', 'clock', 'graves', 'moods', 'door', 'questions', 'guide', 'settings', 'nextPerson', 'nextTrip', 'nextFight']) same(k, old[k], s[k]);
  // Whoever was on the way has turned back, and Today says so.
  const lines = (x) => x.diary.flatMap((d) => d.news.map((n) => `${d.day} ${n.text}`)), turned = old.raids.coming && old.fight?.where !== 'door', told = lines(s);
  same('what happened', lines(old), turned ? told.slice(0, -1) : told);
  if (turned && !/^\d+ \S.* have turned back\.$/.test(told.at(-1))) say('still', `of the raiders on their way it says: ${told.at(-1)}`);
  // What they know: another silo, or how to take one. Whoever has a squad knows the way to somebody who has something: to Hollis, or with rifles to Brackwater.
  const others = SILOS.filter((d) => old.silos[d.id].met || old.silos[d.id].taken), more = s.won.rifles && others.every((d) => d.name === 'Hollis') ? 'Brackwater' : !others.length && Object.keys(s.squads).length ? 'Hollis' : null;
  if (Object.keys(s.squads).length && !SILOS.some((d) => (s.silos[d.id].met || s.silos[d.id].taken))) say('still', 'they have a squad, and nowhere to send it');
  same('what they have heard of', { ...old.met, ...(SILOS.some((d) => s.silos[d.id].met || s.silos[d.id].taken) ? { world: old.met.world ?? old.clock.day } : {}), ...(others.some((d) => old.silos[d.id].taken) ? { take: old.clock.day } : {}) }, s.met);
  // A silo that was taken has given its page now. The last one is for a squad to bring home, as long as there is one to be had.
  const pages = TREASURES.filter((t) => t.kind === 'page'), won = pages.filter((t) => s.won[t.id]).length, W = BAL.silos.toWin.pages, had = old.research.pages;
  same('the pages of the Record', had >= W || won < pages.length ? Math.max(Math.min(had, W), Math.min(had + won, W - 1)) : W, s.pages);
  silosSame({ silos: Object.fromEntries(SILOS.map((d) => [d.id, d.name === more ? { ...old.silos[d.id], met: true } : old.silos[d.id]])) }, s, same);
  for (const [id, q] of Object.entries(old.squads)) {
    const now = s.squads[id], gun = [null, 'rifles', 'magnetic'][old.silo.rooms[id].rank - 1];
    same(`squad ${q.name}`, [q.name, q.wins, gun], now && [now.name, now.wins, now.gun]);
  }
  for (const d of TREASURES) if (old.silos[d.silo].taken && !s.won[d.id]) say('still', `silo ${d.silo} was taken, and its ${d.name} is not here`);
  const over = (t) => (t.silo || t.fought ? [t.fought, t.won] : [true, true]); // nobody fights in the ruins any more: whoever is there comes home with what they found
  same('the trips', old.trips.map((t) => [t.id, t.squads, t.who, t.place, t.silo, t.left, t.fightDay, t.back, ...over(t), t.haul?.scrap || 0]), s.trips.map((t) => [t.id, t.squads, t.who, t.place, t.silo, t.left, t.fightDay, t.back, t.fought, t.won, t.scrap]));
  for (const k of ['count', 'won', 'row']) if (old.raids[k] !== undefined) same(`raids, ${k}`, old.raids[k], s.raids[k]);
  if (old.fight?.where === 'out') { if (s.fight) say('still', 'a fight in the ruins goes on'); return; }
  const harder = (what, theirs, ours, are, we) => { if (ours && are / we > theirs / ours + 0.02 && are > 1) say('still', `${what} were ${theirs} against ${ours}, and are ${are} against ${we}`); };
  same('the fight', old.fight && [old.fight.id, old.fight.where, old.fight.who, old.fight.from, old.fight.enemy.id], s.fight && [s.fight.id, s.fight.where, s.fight.who, s.fight.from, s.fight.enemy.id]);
  if (old.fight?.where === 'door') harder('they', old.fight.enemy.strength, wereStrong(old), s.fight.enemy.strength, ourSide(s, s.fight).strength);
  if (old.fight?.trip) harder('they', old.fight.enemy.strength, wereStrong(old, old.fight.who), s.fight.enemy.strength, ourSide(s, s.fight).strength);
}

/** From 25 everything about them comes along: who they are, and all that was going on. */
function stays(name, old, s, say) {
  const same = (what, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) say('same', `${what}: ${JSON.stringify(a)?.slice(0, 120)} became ${JSON.stringify(b)?.slice(0, 120)}`); };
  const few = Object.keys(old.people).length / 0.4; // with half of them in bed, some are up
  for (const c of Object.values(old.people)) {
    const p = s.people[c.id];
    if (!p) continue;
    for (const k of ['firstName', 'lastName', 'gender', 'portraitSeed', 'age', 'about', 'out', 'kin', 'joined', 'stars', 'learned', 'legend', 'born', 'grown']) same(`${c.firstName}'s ${k}`, c[k], p[k]);
    same(`${c.firstName}'s bonds`, c.bonds, Object.fromEntries(Object.entries(p.bonds).filter(([id]) => old.people[id])));
    same(`${c.firstName}'s history`, c.history, p.history.slice(0, c.history.length));
    if (p.hurt !== c.hurt && (p.hurt || Object.values(old.people).filter((x) => x.hurt).length < few / 4)) say('same', `${c.firstName} was hurt for ${c.hurt} days, and now ${p.hurt}`);
    if (c.pin && !isChild(p) && p.pin && nowOf(old.silo.rooms[c.room ?? c.last]?.type) !== s.silo.rooms[p.room ?? p.last]?.type) say('same', `${c.firstName} is kept in the ${s.silo.rooms[p.room]?.type}`);
  }
  // The squads, by name, with whoever was in them, as many as so many people can spare.
  const keep = Math.max(1, Math.floor(Object.keys(s.people).length / BAL.carried.squadFor));
  const was = Object.entries(old.squads).map(([id, q]) => ({ ...q, who: Object.values(old.people).filter((p) => (p.room ?? p.last) === id && !p.hurt).map((p) => p.id) })).filter((q) => q.who.length), now = squads(s);
  if (now.length < Math.min(keep, was.length)) say('gone', `${was.length} squads became ${now.length}`);
  for (const q of was) {
    const x = now.find((y) => y.name === q.name && y.who.some((id) => q.who.includes(id))); // a new one may have got the name of one there were too many of
    if (!x) { if (was.length <= keep) say('gone', `the squad called ${q.name}`); continue; }
    same(`the wins of ${q.name}`, q.wins, x.wins);
    if (q.who.filter((id) => x.who.includes(id)).length < Math.min(q.who.length, placesIn(x.room))) say('gone', `${q.name} has lost somebody`);
  }
  for (const k of ['graves', 'nextTrip', 'nextFight', 'door', 'questions']) same(k, old[k], s[k]);
  silosSame(old, s, same);
  same('the trips', old.trips.map((t) => [t.id, t.who, t.place, t.silo, t.fightDay, t.back, ...(t.silo || t.fought ? [t.fought, t.won] : [true, true])]), s.trips.map((t) => [t.id, t.who, t.place, t.silo, t.fightDay, t.back, t.fought, t.won]));
  if (old.fight?.where === 'out' ? s.fight : false) say('same', 'a fight in the ruins goes on');
  else if (!HOPELESS.includes(name) && old.fight?.where !== 'out') same('the fight', old.fight && [old.fight.id, old.fight.where, old.fight.from, old.fight.enemy.id], s.fight && [s.fight.id, s.fight.where, s.fight.from, s.fight.enemy.id]);
  same('the pages of the Record', old.research.pages, s.pages);
  for (const k of ['won', 'count']) same(`raids, ${k}`, old.raids[k], s.raids[k]);
  for (const k of ['tick', 'cycle', 'day', 'shift']) same(k, old.clock[k], s.clock[k]);
  for (const k of ['seed', 'siloName', 'difficulty', 'playedMs', 'createdAt', 'slot', 'gameOver', 'ending', 'endings']) same(k, old.meta[k], s.meta[k]);
  for (const k of ['volume', 'muted', 'largeText', 'reducedMotion']) same(k, old.settings[k], s.settings[k]);
  same('how many have come', old.stats.joined + old.families.length, s.stats.joined);
  for (const k of ['healed', 'won', 'trips', 'raised', 'happyDays']) same(k, old.stats[k], s.stats[k]);
  if (!!old.silo.digging !== !!s.silo.digging || old.silo.digging?.until !== s.silo.digging?.until) say('same', 'the digging has stopped, or takes longer');
  for (const f of old.silo.floors) if (f.lodgers && JSON.stringify([f.lodgers.id, f.lodgers.count]) !== JSON.stringify([s.silo.floors[f.n - 1].lodgers?.id, s.silo.floors[f.n - 1].lodgers?.count])) say('same', `whoever lived on level ${f.n} has gone`);
  if (old.families.filter((f) => old.people[f.a] || old.people[f.b]).length !== Object.keys(s.people).length - Object.keys(old.people).length) say('gone', 'a baby was on the way, and is not here');

  // What was paid for is still worth that, in places or in scrap, and so is what was in the stores.
  const { food = 0, water = 0, medicine = 0 } = old.stores, F = BAL.carried.scrapFor;
  const before = paidFor(old) + food * F.food + water * F.water + medicine * F.medicine + old.stores.scrap;
  if (worth(s) + s.stores.scrap < before * 0.98 - 5) say('less', `what was worth ${Math.round(before)} is worth ${Math.round(worth(s) + s.stores.scrap)}`);
  const open = (x) => x.silo.floors.filter((f) => f.open).length;
  if (open(s) < open(old)) say('less', `${open(old)} levels became ${open(s)}`);
  // Homes nobody needs are an empty level now.
  const levels = [...mostly(old)].filter(([, t]) => t.length), kept = levels.filter(([n, t]) => t.includes(s.silo.rooms[n]?.type ?? 'residences')).length;
  if (levels.length > 5 && kept < levels.length * 0.4) say('less', `only ${kept} of ${levels.length} levels are what they mostly were`);
  if (HOPELESS.includes(name)) return;
  const all = Object.values(s.silo.rooms), had = new Set(Object.values(old.silo.rooms).filter((r) => r.lit && !r.wrecked).map((r) => nowOf(r.type)).filter((t) => t && s.stats.most >= getRoom(t).at));
  for (const t of had) if (!all.some((r) => r.type === t)) say('less', `there was a ${t}, and now there is none`);
  for (const p of Object.values(s.people).filter((x) => x.legend && !x.pin && !x.hurt && !x.out && getRoom(s.silo.rooms[x.room]?.type)?.talent !== x.talent)) {
    if (nowOf(old.silo.rooms[old.people[p.id].room]?.type) !== 'barracks' && all.some((r) => r.type !== 'barracks' && getRoom(r.type).talent === p.talent)) say('first', `${p.firstName} is good at ${p.talent}, and works in the ${s.silo.rooms[p.room]?.type}`);
  }
  const bare = all.filter((r) => placesIn(r) && !r.staff.length); // where half of them are in bed, a few more
  if (bare.length > Math.max(1, all.length / (name === 'v25-nobody-well' ? 6 : 10))) say('first', `nobody works in ${bare.map((r) => `the ${r.type} on level ${r.floor}`).join(', ')}`);
  if (s.diary.at(-1)?.day !== s.clock.day || !s.diary.at(-1).news.some((n) => n.text === 'Every level is one place now.')) say('news', 'Today does not say what was done');
}

/** Some of those who come have got another name since, and it is that one that stands in what was written down. */
const renamed = (text) => text.replace(/Slag Crew(s?)/g, (_, many) => getEnemy('slag_crews')[many ? 'name' : 'one']);

for (const save of saves) {
  const { name, version, text, read } = save, say = (list, t) => wrong[list].push(`${name}: ${t}`);
  const old = JSON.parse(renamed(JSON.stringify(read()))), given = read(), began = process.cpuUsage(), s = migrate(given, version), { user, system } = process.cpuUsage(began), took = (user + system) / 1000; // of the processor's time: others may be busy on the same machine
  slowest = Math.max(slowest, took);
  save.s = s;
  for (const t of sound(s)) say('rules', t);
  for (const k of odd(s)) say('keys', k);
  if (!s.meta.gameOver && aDay(s) < TIME.cyclesPerDay) say('clock', `after a day by the clock it is ${aDay(s)} parts later`);

  // Everybody who was alive, by name, with their family.
  const was = alive(old);
  for (const c of was) {
    const p = s.people[c.id];
    if (!p || p.firstName !== c.firstName || p.lastName !== c.lastName || p.age !== c.age || p.portraitSeed !== c.portraitSeed) say('gone', `${c.firstName} ${c.lastName}`);
    else if (s.people[c.partnerId] && old.citizens[c.partnerId].partnerId === c.id && p.bonds[c.partnerId] !== 'partner') say('gone', `${c.firstName} has lost a partner`);
    else if ((c.parents || []).some((id) => s.people[id] && p.bonds[id] !== 'parent')) say('gone', `${c.firstName} has lost a parent`);
  }
  if (version < 25 && was.length > Object.keys(s.people).length) say('gone', `${was.length} people became ${Object.keys(s.people).length}`);
  for (const p of everybody(s)) for (const [id, k] of Object.entries(p.bonds)) if (['parent', 'child'].includes(k) && !related(p, s.people[id])) say('gone', `${p.firstName} has forgotten whose family they are`);
  if (version === 25) stays(name, old, s, say);
  if (version === 26) unmoved(old, s, say);

  // Nobody comes for some days, and the first who do are soft ones, or those who are at the Gate already.
  const { coming, next } = s.raids, first = version < 26 ? BAL.raids.every : BAL.carried.quiet, due = old.raids?.next ?? (old.met?.barracks ? Math.max(BAL.raids.firstWarning, old.met.barracks + BAL.raids.notice) : null);
  if (coming || (next != null && next < s.clock.day + first)) say('raid', `${JSON.stringify(coming)} on day ${next}, and it is day ${s.clock.day}`);
  if (version === 26 && next !== (due == null ? null : Math.max(due + 1, s.clock.day + first))) say('raid', `on day ${next}, and they were to be heard of on day ${due}`);
  if (s.flags.soft27 !== true || (s.fight?.where === 'door' && !s.fight.soft)) say('raid', 'and they are no soft ones');
  const said = s.fight?.where === 'door' && s.fight.story.match(/\d+/)?.[0]; if (said && +said !== s.fight.enemy.count) say('raid', `${s.fight.enemy.count} are at the Gate, and it reads: ${s.fight.story}`);
  if (s.fight && s.fight.who.length && forecast(s, s.fight, PUSH).chance < 0.5) say('raid', `the fight that is on: ${JSON.stringify(forecast(s, s.fight, PUSH))}`);

  // The first morning, and nothing on the screen that has already been learned.
  if (version < 26 && !HOPELESS.includes(name)) for (const t of worries(s, true)) say('first', t); // one of 26 is as well off as it was yesterday
  if (!s.flags.news27 || !!s.flags.news26 !== version < 26) say('news', JSON.stringify(s.flags));
  if (!s.guide.done || (version < 26 && !s.flags.lit) || s.flags.news25 || s.flags.simpler) say('news', JSON.stringify([s.guide, s.flags]));
  for (const t of CHOICES) if (isOpenTo(s, t) && !s.met[t] && (version < 26 || !NEW_PLACES.includes(t))) say('news', `the ${t} would be announced as something new`);
  for (const t of [...everybody(s).flatMap((p) => p.history.map((h) => h.text)), ...s.graves.map((g) => g.cause), s.fight?.story || '']) if (OLD_WORDS.test(t)) say('words', t);

  if (JSON.stringify(migrate(read(), version)) !== JSON.stringify(s)) say('twice', 'it is another silo the second time');
  if (version >= 25 && JSON.stringify(given) !== text) say('twice', 'the old save was changed');
  const file = importSave(exportSave(s));
  if (JSON.stringify(file) !== JSON.stringify(s) || summarise(file).people !== Object.keys(s.people).length) say('file', 'it does not come back out of a file');

  // Five days of nothing, and then ten more. An ending comes along like a morning: they play on.
  const game = new Game(Object.assign(createStore(structuredClone(s)), { silent: true }), { auto: true }), t = game.state, had = { hungry: starved(t), many: everybody(t).length + t.graves.length - t.stats.joined, lost: t.raids.count - t.raids.won };
  const live = (days) => { for (let d = 0; d < days; d++) { if (t.meta.ending) game.store.dispatch({ type: 'KEEP_PLAYING' }); game.runDays(1); for (const x of sound(t)) say('rules', `day ${t.clock.day}: ${x}`); } };
  live(5);
  const then = `${Object.keys(t.people).length} people, ${Math.round(t.stores.scrap)} scrap, mood ${moodOf(t).value}`;
  if (version < 26 && !HOPELESS.includes(name)) {
    for (const x of worries(t)) say('days', x);
    if (t.raids.count - t.raids.won > had.lost) say('raid', 'they got in, in the first five days');
  }
  if (starved(t) > had.hungry) say('days', `${starved(t) - had.hungry} died with nothing to eat or drink`);
  live(10);
  table.push({ name, s, old, took, then, left: had.many - (everybody(t).length + t.graves.length - t.stats.joined) });
}

ok(saves.some((x) => x.version === 26) || !!arg('from'), `${saves.length} old silos to open, of schema ${[...new Set(saves.map((x) => x.version))].sort().join(', ')}`);
none(wrong.rules, 'each opens as a sound silo, and is one for fifteen days after');
none(wrong.keys, 'it has exactly the fields a new one has, one by one, and each of the same kind');
none(wrong.clock, 'and the clock runs, whatever it was waiting for');
none(wrong.gone, 'with everybody there, their families, the babies on the way and their squads');
none(wrong.same, 'who they are, trips, fights, raiders, graves, friends, the day and the settings are as they were');
none(wrong.still, 'of the last version nothing moves, squads have their guns, and nobody they were to fight is harder to beat');
none(wrong.less, 'what was paid for is still worth that, and most levels are what they mostly were');
none(wrong.first, 'on the first morning no bar is short, and everybody has a quiet home and work');
none(wrong.days, 'and after five days of nothing it is still so');
none(wrong.raid, 'nobody comes for some days, whoever was on the way has turned back, and a fight that is on can be won');
none(wrong.news, 'they are told once what is new, and nothing they knew already');
none(wrong.words, 'nothing on anybody\'s page is about something that is gone');
none(wrong.twice, 'the same save always gives the same silo, and is not touched');
none(wrong.file, 'and it goes out to a file and back');
ok(slowest < 2000, `the slowest took ${Math.round(slowest)} ms of work`);

// ---- the first evening raiders come ------------------------------------------
{
  const bad = [], wrecked = (s) => Object.values(s.silo.rooms).filter((r) => r.wrecked).length + (s.gate.spots || []).filter((x) => x?.broken).length, raided = (s) => s.graves.filter((g) => /^Killed (by|when) /.test(g.cause) && !/guards of/.test(g.cause)).length;
  let fought = 0;
  for (const { name, s } of saves.filter((x) => x.version > 24 && !x.s.meta.gameOver)) for (const alone of [false, true]) {
    const t = structuredClone(s), what = `${name}${alone ? ', with nobody at the Gate' : ''}`;
    if (alone) for (const room of Object.values(t.silo.rooms)) if (room.type === 'barracks') { for (const id of room.staff) t.people[id].room = null; room.staff = []; }
    const game = new Game(Object.assign(createStore(t), { silent: true }), { auto: true }), from = t.raids.count, at = t.fight?.where === 'door', begun = t.clock.day;
    let was = null, coming = t.raids.coming, scrap = 0;
    for (let i = 0; i < 40 * TIME.cyclesPerDay && t.raids.count === from; i++) { if (t.meta.ending) game.store.dispatch({ type: 'KEEP_PLAYING' }); was = { broken: wrecked(t), dead: raided(t) }; coming = t.raids.coming || coming; scrap = t.stores.scrap; if (t.fight && !t.fight.quiet) game.choose({ ok: true, actions: settle(t, t.fight, resolve(t, t.fight, PUSH)).actions }); else game.runParts(1); }
    if (t.raids.count === from) { if (t.met.barracks) bad.push(`${what}: nobody comes for 40 days`); continue; }
    fought++;
    if (!at && t.clock.day < begun + BAL.carried.quiet) bad.push(`${what}: raiders come on day ${t.clock.day}, and it was updated on day ${begun}`);
    if (raided(t) > was.dead) bad.push(`${what}: ${t.graves.at(-1).name}: ${t.graves.at(-1).cause}`);
    if (wrecked(t) > was.broken) bad.push(`${what}: something was wrecked`);
    if (!at && !getEnemy(coming.enemy).human) bad.push(`${what}: ${coming.enemy} came`);
    if (t.stores.scrap < scrap * (1 - BAL.raids.takeMost) - 1) bad.push(`${what}: ${Math.round(scrap)} scrap became ${Math.round(t.stores.scrap)}`);
    if (t.flags.soft27) bad.push(`${what}: and so would the next one be`);
  }
  none(bad, `the first raid after the update takes scrap and nothing else, whoever is at the Gate (${fought} of them)`);

  // What is new says that, and only what is true for this silo.
  const said = [], words = new Set();
  for (const { name, s, read, version } of saves.filter((x) => x.version > 24 && !x.s.meta.gameOver)) {
    const lines = newForRaids(s), all = lines.map((x) => `${x.first} ${x.rest}`).join(' '), old = read(), has = (id) => lines.some((x) => x.id === id), say = (t) => said.push(`${name}: ${t}`);
    for (const x of lines) words.add(x.id);
    if (lines.length > 4) say(`${lines.length} lines`);
    if ((s.raids.next != null || s.fight?.where === 'door') && !/only want scrap, and nobody can die/.test(all)) say('nothing of the soft ones');
    if (s.raids.next != null && s.fight?.where !== 'door' && !all.includes(`come in ${s.raids.next - s.clock.day} days`)) say('nothing of the day');
    if (s.raids.next != null && !all.includes(`The ${s.raids.count ? 'next' : 'first'} raiders`) && s.fight?.where !== 'door') say(`${s.raids.count} raids so far, and it reads ${all}`);
    if (has('others') && (!SILOS.some((d) => s.silos[d.id].met) || /Squads can/.test(all) !== !!Object.keys(s.squads).length)) say(`there is nobody to send, or nowhere to go, and it reads ${all}`);
    if (has('ruins') !== !!((old.stats.trips || old.trips.some((x) => x.silo == null)) && (Object.keys(s.squads).length || s.raids.count))) say(`it sent squads out ${old.stats.trips} times, and reads ${all}`);
    if (has('others') && s.met.world == null) say('it reads of other silos, and the news would say it once more');
    if (has('yours') !== Object.values(s.silos).some((x) => x.taken)) say('what it has taken');
    if (!s.raids.count && !s.fight && !Object.keys(s.squads).length && lines.length > 1) say('a young one reads of everything at once');
    if (/undefined|null|NaN|!/.test(all) || (version === 26 && /\b(-\d|0|1) days/.test(all))) say(all);
  }
  none(said, 'what is new says how that one will be, and only what is true for this silo');
  ok(['gate', 'raid', 'others', 'yours', 'ruins', 'squads'].every((id) => words.has(id)), 'and each of its lines was said to somebody', [...words].join());
}

// ---- many who are new on one morning -----------------------------------------
/*
 * People have numbers. Whoever got one that somebody has already would stand
 * where that one stood, and nobody could put that right later. So on one
 * morning come: two squads that bring people home from the ruins, as in the last
 * version, and with them whoever else can be new that day, in every mixture.
 */
{
  const bad = [], base = saves.find((x) => x.name === 'v26-day-45'), { baby } = BAL.people, OTHERS = ['at the Gate', 'babies', 'asleep', 'a cousin']; let most = 0;
  if (base) for (let mix = 0; mix < 2 ** OTHERS.length; mix++) {
    const old = base.read(), has = (k) => !!(mix & (2 ** OTHERS.indexOf(k))), t = old.trips[0], joins = [4, 3], what = `two trips${OTHERS.filter(has).map((k) => `, ${k}`).join('')}`;
    old.trips = t.squads.map((id, i) => ({ ...t, id: t.id + i, squads: [id], who: t.who.filter((p) => old.people[p].room === id), pages: 0, joins: joins[i], fightDay: old.clock.day, back: old.clock.day + 1 })); old.nextTrip = t.id + 2; for (const x of old.trips) for (const p of x.who) old.people[p].out = x.id;
    if (has('at the Gate')) { const people = makeGroup(old, streamFor(9, 'gate'), 5); old.group = { id: 1, from: 'outside', floor: 0, since: old.clock.cycle, until: old.clock.cycle + 40, people }; old.nextPerson += people.length; }
    const s = migrate(old, 26), put = (...actions) => apply(s, actions), bare = Object.values(s.silo.rooms).filter((r) => r.type === 'recycling').slice(-6);
    for (const { floor, id } of bare) put({ type: 'BUILD', floor, to: 'residences', until: 0 }, { type: 'ROOM', id, patch: { busyUntil: 0, was: null, fresh: false, rank: 3 } }); // beds for all of them, and nobody cares how nice those are
    const under = bare.at(-1).floor; if (has('asleep')) delete s.silo.rooms[under];
    if (has('a cousin')) put(setOut(s, 'raid', 17, 7, 1, everybody(s)[0].id));
    const game = new Game(Object.assign(createStore(s), { silent: true }), { auto: true }), real = game.store.dispatch.bind(game.store), were = new Map(everybody(s).map((p) => [p.id, `${p.firstName} ${p.portraitSeed}`])), given = new Map((s.group?.people || []).map((p) => [p.id, `${p.firstName} ${p.portraitSeed}`])); const how = new Set(); let came = 0, today = 0, now = false;
    game.store.dispatch = (a) => {
      if (now && (a.type === 'JOIN' || (a.type === 'GROUP' && a.group))) how.add(a.how?.split(/[ ,]/)[0] || a.group.from);
      for (const p of (a.type === 'JOIN' && a.people) || (a.type === 'GROUP' && a.group?.people) || []) {
        const is = `${p.firstName} ${p.portraitSeed}`, had = were.get(p.id) || given.get(p.id);
        if (had && (had !== is || were.has(p.id))) bad.push(`${what}, day ${s.clock.day}: ${is} (${a.how || 'at the Gate'}) has number ${p.id}, and that is ${had}`);
        if (a.type === 'JOIN') { were.set(p.id, is); came++; if (now) today++; } else given.set(p.id, is);
      }
      return real(a);
    };
    const n = everybody(s).length + s.graves.length, joined = s.stats.joined;
    for (let i = 0; i < 3 * TIME.cyclesPerDay; i++) { now = !how.size && s.clock.shift === TIME.cyclesPerDay - 1; if (now && has('babies')) BAL.people.baby = { ...baby, lovely: 0.1, plain: 0.1 }; if (now && has('asleep')) s.silo.floors[under - 1].asleep = 6; game.runParts(1); BAL.people.baby = baby; for (const x of sound(s)) bad.push(`${what}: ${x}`); }
    most = Math.max(most, today);
    const want = ['Found', has('babies') && 'Born', has('a cousin') && !has('at the Gate') && !has('asleep') && 'raid', has('asleep') && !has('at the Gate') && 'asleep'].filter(Boolean);
    if (today < 7 || want.some((k) => !how.has(k))) bad.push(`${what}: that morning there were ${today} new, ${[...how].join(', ')}, and nothing was tried`);
    if (everybody(s).length + s.graves.length > n + came || s.stats.joined - joined !== came) bad.push(`${what}: ${came} came, and ${n} became ${everybody(s).length + s.graves.length}`);
    for (const [id, is] of were) if (s.people[id] && `${s.people[id].firstName} ${s.people[id].portraitSeed}` !== is) bad.push(`${what}: ${is} is ${s.people[id].firstName} now`);
  }
  none(bad, `two squads bring people home on the morning others come as well, and nobody gets somebody else's number (as many as ${most} at once)`);
}

// ---- one of everything the oldest rules had ---------------------------------
{
  const old = saves.find((x) => x.version === 23 && JSON.parse(x.text).clock.day > 15).read(), said = [];
  const rooms = Object.values(old.silo.rooms).filter((r) => r.floor > 1), [a, b, c, d, e] = alive(old).filter((p) => p.age > 20);
  ['reactor', 'protein_vats', 'chem_lab', 'foundry', 'munitions', 'training_yard', 'holding_cells', 'archive', 'schoolhouse', 'suit_bay', 'airlock'].forEach((type, i) => Object.assign(rooms[i], { type, level: 5, found: undefined, staff: [] }));
  for (const [p, health] of [[a, 40], [b, 20], [c, 5]]) p.health = health;
  Object.assign(d, { status: 'jailed', skills: { combat: 9, farming: 2 } });
  Object.assign(e, { status: 'dead', causeOfDeath: 'a raid', deathDay: 9, deathFloor: 4 });
  Object.assign(old.meta, { ending: 'dominion', difficulty: 'hard', siloName: 'Lowhouse', playedMs: 1234567 });
  Object.assign(old.resources, { scrap: 100, parts: 10, alloy: 5, meds: 7, food: 90, water: 80 });
  const [t, w, f] = [5, 6, 18].map((id) => old.world.silos[id]);
  Object.assign(t, { contact: 'satellite', known: true }); Object.assign(w, { contact: 'war', known: true, reputation: 10 }); Object.assign(f, { contact: 'allied', known: true, reputation: 0 });
  const s = migrate(old, 23), is = (what, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) said.push(`${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`); };
  is('hurt', [a, b, c].map((p) => s.people[p.id].hurt), [1, 2, 3]);
  is('the prisoner', [s.people[d.id].talent, s.people[d.id].hurt], ['fighting', 0]);
  is('the dead', s.graves.filter((g) => g.id === e.id).map((g) => [g.cause, g.day, g.floor]), [['Killed in a raid', 9, 4]]);
  is('the silo', [s.meta.siloName, s.meta.difficulty, s.meta.playedMs, s.meta.seed, s.meta.endings, s.clock.day], ['Lowhouse', 'hard', 1234567, old.meta.seed, ['taken'], old.clock.day]);
  is('the others', [5, 6, 18].map((id) => s.silos[id].stance), ['taken', 'enemy', 'friend']);
  for (const x of [...sound(s), ...odd(s), ...worries(s, true)]) said.push(x);
  none(said, 'every kind of thing from the oldest saves arrives as the right new one');
}

// ---- and of what the last ones had ------------------------------------------
{
  const said = [], base = saves.find((x) => x.name === 'v25-day-20') || saves.find((x) => x.version === 25);
  const is = (what, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) said.push(`${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`); };
  /** That silo, with something done to it first, and whether what comes out is sound. */
  const open = (what, change) => { const old = base.read(), told = change?.(old); const s = migrate(old, 25); for (const x of [...sound(s), ...odd(s)]) said.push(`${what}: ${x}`); return { s, old, told }; };
  const level = (old, n, ...rooms) => { for (const [i, r] of Object.values(old.silo.rooms).filter((x) => x.floor === n).entries()) Object.assign(r, { type: 'storage_depot', rank: 1, lit: true }, rooms[i]); };

  // A level is what it mostly was, and what it is called now.
  for (const [was, now] of [['laboratory', 'schoolhouse'], ['radio_room', 'radio_room'], ['clinic', 'clinic'], ['cafeteria', 'cafeteria']]) {
    const { s } = open(was, (o) => { for (const r of Object.values(o.silo.rooms)) if (r.type === was) r.type = 'storage_depot'; level(o, 5, { type: was }, { type: was }, { type: was }); });
    if (!Object.values(s.silo.rooms).some((r) => r.type === now)) said.push(`a level of ${was} became ${s.silo.rooms[5]?.type}, and there is no ${now}`);
  }
  // A Workshop nobody ever heard of, and levels nobody ever lit.
  open('a ballroom', (o) => level(o, 5, { type: 'ballroom' }, { type: 'ballroom' }));
  const dark = open('dark', (o) => { for (const r of Object.values(o.silo.rooms)) if (r.floor > 6) r.lit = false; });
  if (worries(dark.s, true).length) said.push(`with half of it dark: ${worries(dark.s, true)}`);

  // Whoever the player had put somewhere stays in that trade, and a child takes after the parent who was picked.
  const pins = open('pinned', (o) => { for (const p of Object.values(o.people)) p.pin = p.room != null; });
  const pinned = Object.values(pins.old.people).filter((p) => p.pin && nowOf(pins.old.silo.rooms[p.room].type)), kept = pinned.filter((p) => pins.s.people[p.id].pin);
  if (kept.length < pinned.length * 0.6) said.push(`${kept.length} of the ${pinned.length} people who were put somewhere are kept there`);
  const child = open('a child', (o) => { const all = Object.values(o.people), [a, b] = all.filter((p) => !isChild(p)), c = all.find(isChild) || Object.assign(all.find((p) => p !== a && p !== b), { age: 8, room: null }); Object.assign(a, { talent: 'medicine', stars: 1 }); c.bonds[a.id] = 'parent'; a.bonds[c.id] = 'child'; a.kin.push(c.id); c.after = a.id; for (const r of Object.values(o.silo.rooms)) r.staff = r.staff.filter((id) => id !== c.id); return c.id; });
  is('takes after the one who was picked', [child.s.people[child.told].talent, child.s.people[child.told].taught], ['medicine', true]);

  // One that was lost, one that was won, and one where everybody has gone.
  const over = { day: 20, reason: 'empty', text: 'Nobody is left.' };
  is('a silo that is over', open('over', (o) => { o.meta.gameOver = over; }).s.meta.gameOver, over);
  is('endings', open('won', (o) => { o.meta.endings = ['friends']; }).s.meta.endings, ['friends']);
  is('nobody there', !!open('nobody', (o) => { o.people = {}; o.trips = []; o.families = []; for (const r of Object.values(o.silo.rooms)) r.staff = []; }).s.meta.gameOver, true);
  // A rank for everything: what no level can hold comes back.
  const rich = open('ranks', (o) => { for (const r of Object.values(o.silo.rooms)) if (r.lit) r.rank = 3; });
  const spent = paidFor(rich.old), got = worth(rich.s) + rich.s.stores.scrap - rich.old.stores.scrap;
  if (got < spent) said.push(`${spent} spent on ranks is worth ${Math.round(got)}`);
  if (typeof rich.s.flags.news26 !== 'number' || Math.abs(rich.s.stores.scrap - rich.old.stores.scrap - rich.s.flags.news26) > 1) said.push(`the page says ${rich.s.flags.news26} scrap was found`);
  none(said, 'and so does everything the last version had');
}

// ---- saves with something missing ------------------------------------------
{
  const bad = [], grown = (version) => saves.filter((x) => x.version === version && x.s.clock.day > 19).sort((a, b) => a.text.length - b.text.length)[0]?.text; // the smallest that has a bit of everything
  for (const version of [23, 25, 26]) {
    const text = grown(version);
    if (!text) continue;
    const people = (o) => Object.values(o.citizens || o.people), attempt = (what, spoil) => {
      const old = JSON.parse(text);
      spoil(old);
      let s;
      try { s = migrate(old, version); } catch { return; } // refused, and set aside whole
      for (const t of sound(s)) bad.push(`${version}, ${what}: ${t}`);
    };
    for (const key of Object.keys(JSON.parse(text))) attempt(`no ${key}`, (o) => { delete o[key]; });
    if (version === 26) attempt('no nextPerson, and people at the Gate', (o) => { o.group = { id: 1, from: 'outside', floor: 0, since: o.clock.cycle, until: o.clock.cycle + 8, people: makeGroup(o, streamFor(9, 'gate'), 5) }; delete o.nextPerson; });
    for (const key of Object.keys(JSON.parse(text).silo)) attempt(`no silo.${key}`, (o) => { delete o.silo[key]; });
    for (const key of Object.keys(people(JSON.parse(text))[0])) if (key !== 'id') attempt(`people with no ${key}`, (o) => { for (const c of people(o)) delete c[key]; });
    for (const key of ['level', 'rank', 'width', 'staff', 'lit']) attempt(`rooms with no ${key}`, (o) => { for (const r of Object.values(o.silo.rooms)) delete r[key]; });
    attempt('a room of no kind', (o) => { Object.values(o.silo.rooms)[3].type = 'ballroom'; });
    attempt('two rooms in one place', (o) => { const [, a, b] = Object.values(o.silo.rooms); Object.assign(b, { floor: a.floor, slot: a.slot }); });
    attempt('nobody alive', (o) => { if (o.citizens) for (const c of people(o)) c.status = 'dead'; else o.people = {}; });
    attempt('numbers that are not', (o) => { (o.resources || o.stores).food = NaN; o.clock.day = NaN; o.stats.fightsWon = o.stats.won = Infinity; });
    attempt('scrap that is not a number', (o) => { (o.resources || o.stores).scrap = NaN; });
  }
  none(bad, 'a damaged save opens as a sound silo, or not at all');
  // Nothing newer than step 10 may be needed to get here from the oldest.
  const steps = [], text = grown(23);
  if (text) for (let v = 10; v < 23; v++) try { const s = migrate(JSON.parse(text), v); for (const t of sound(s)) steps.push(`from ${v}: ${t}`); } catch (e) { steps.push(`from ${v}: ${e.message}`); }
  none(steps, 'and every step from schema 10 on still runs');
}

if (process.argv.includes('--table')) {
  const pad = (v, n) => String(v).padStart(n), open = (x) => (x.silo.floors.filter((f) => f.open ?? f.excavated)).length;
  console.log('\nsave                    day  people  levels     empty  scrap           a day  mood  free beds  jobs  squads/raiders     ms  five idle days later');
  for (const { name, s, old, took, then, left } of table) {
    const r = reckon(s), was = old.stores?.scrap ?? old.resources?.scrap;
    console.log(`${name.padEnd(23)} ${pad(s.clock.day, 3)}  ${pad(r.people, 6)}  ${pad(open(old), 3)} -> ${pad(open(s), 3)}  ${pad(emptyLevels(s).length, 4)}  ${pad(Math.round(was), 5)} -> ${pad(Math.round(s.stores.scrap), 5)}  ${pad(Math.round(r.scrap), 5)}  ${pad(moodOf(s).value, 4)}  ${pad(r.freeBeds, 9)}  ${pad(r.openJobs, 4)}  ${pad(Math.round(doorStrength(s).strength), 6)}/${pad(Math.round(raids.nextRaid(s)), 4)}  ${pad(Math.round(took), 7)}  ${then}${left ? `, ${left} left` : ''}`);
  }
}
finish();
