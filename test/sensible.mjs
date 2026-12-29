/**
 * sensible.mjs: people playing the game, with nothing on the screen. The
 * sensible one sees to what is short, builds what has just opened, gives people
 * what they ask for, and spends the rest on making levels better. The others
 * each do one thing oddly, and one does nothing.
 *
 *   newSilo({seed})                a new silo, and the clock to run it with
 *   look(game, kind)               what this player does when they look at the screen
 *   playMorning(game), playDay(game)   a day of the sensible one, a look in each part of it
 *   play(game, days, kind, watch)  many days
 *   again(state), ages(seeds, days)    copies of a silo, to try something else with
 *
 * To read what one of them did, or to see how fast silos grow: tools/playthrough.mjs
 */
import { createStore } from '../src/core/store.js';
import { registerCoreReducers } from '../src/core/reducers.js';
import { createNewGame } from '../src/core/newgame.js';
import { Game } from '../src/core/game.js';
import { BAL, TIME } from '../src/config/balance.js';
import { Rng } from '../src/core/rng.js';
import { getRoom, CHOICES } from '../src/data/rooms.js';
import * as build from '../src/sim/build.js';
import * as fights from '../src/sim/fights.js';
import { reckon, emptyLevels, inUse, isBusy, placesIn } from '../src/sim/reckon.js';
import { needs, mostWanted } from '../src/sim/needs.js';
import { comforts, wants, moodOf } from '../src/sim/comfort.js';
import { waiting, welcome, turnAway } from '../src/sim/groups.js';
import { firstCard, suggest } from '../src/sim/guide.js';
import { letIn } from '../src/sim/lives.js';
import { clear, invite, catchThief } from '../src/sim/thieves.js';
import { send, promises, placeNeeds } from '../src/sim/outside.js';
import { reached, gift } from '../src/sim/rivals.js';
import * as questions from '../src/sim/questions.js';

let ready = false;
export function newSilo(opts) {
  if (!ready) { registerCoreReducers(); ready = true; }
  return runs(createNewGame({ now: 0, ...opts }));
}
function runs(state) {
  const store = createStore(state);
  store.silent = true;
  const game = new Game(store);
  game.did = []; // what was bought: {cycle, what, cost}
  return game;
}
/** The same silo again, as it would come out of a save, to do something else with. */
export const again = (state) => runs(JSON.parse(JSON.stringify(state)));
/** One silo at several ages: [{seed, day, state}], each as its day begins. */
export function ages(seeds, days, kind = 'sensible') {
  const out = [];
  for (const seed of seeds) play(newSilo({ seed }), Math.max(...days) - 1, kind, (s, parts) => { if (parts % TIME.cyclesPerDay === 0 && days.includes(s.clock.day)) out.push({ seed, day: s.clock.day, state: JSON.parse(JSON.stringify(s)) }); });
  return out;
}

const NICE = ['park', 'cafeteria', 'market', 'schoolhouse', 'music_hall'];
const JOBS = ['recycling', 'hydroponics', 'water_reclaimer'];

/**
 * The kinds of player. Each says only where they are not like the sensible one:
 *   every    parts of a day between one look at the screen and the next
 *   never    kinds of place they never build
 *   first    what they want before anything that is not needed today
 *   ranks    'late': only when there is nothing else to buy; 'first': before anything new; 'never'
 *   put      where they put a place: (state, type) => level
 *   gate     false: they never let anybody in
 *   trips    'always': every squad, as often as it can
 *   instead  they do this and nothing else
 *   also     they do this as well, each time
 */
export const KINDS = {
  sensible: {},
  daily: { every: 4 },
  lazy: { every: 8 },
  plain: { ranks: 'late' }, // many levels, none of them better than they have to be
  best: { ranks: 'first' }, // few levels, each as good as it can be
  nice: { first: NICE }, // somewhere to go for everybody before anything else
  scrap: { first: ['recycling'], many: 3 }, // three Scrapyards before the first Park
  careless: { every: 2, instead: anything }, // looks up now and then, sees to a red bar if they notice it, and builds whatever they feel like
  helped: { instead: helped }, // presses the help button, does that, and thinks of nothing by themselves
  none: { instead: () => {} },
  // Odd ones, to see what breaks.
  joyless: { never: NICE },
  noPark: { never: ['park'] },
  onlyHomes: { instead: (g) => { const n = emptyLevels(g.state)[0]; if (n) buy(g, build.build(g.state, n, 'residences'), 'residences'); else buy(g, build.open(g.state), 'level'); } },
  noisy: { put: (s, type) => build.bestLevels(s, type).sort((a, b) => nearNoise(s, b) - nearNoise(s, a))[0] },
  dearest: { instead: dearest },
  alone: { gate: false }, // they send every group away
  changer: { also: change },
  sender: { trips: 'always' },
};
const besideHomes = (s, n) => [n - 1, n + 1].some((k) => s.silo.rooms[k]?.type === 'residences');
const nearNoise = (s, n) => [n - 1, n + 1].filter((k) => getRoom(s.silo.rooms[k]?.type)?.noisy).length;

/** Do what an answer from src/sim says, and keep what was paid. */
export function buy(game, a, what) {
  const cost = a?.cost || 0, { cycle } = game.state.clock;
  if (!a?.ok || !game.choose(a)) return false;
  if (cost) game.did?.push({ cycle, what, cost });
  return true;
}

// ------------------------------------------------------- the sensible one ---

/** The two places of the first minutes, and the button that says it has been read. */
export function begin(game, put = (s, type) => build.bestLevels(s, type)[0]) {
  for (let card = firstCard(game.state); card; card = firstCard(game.state)) {
    if (card.build) buy(game, build.build(game.state, put(game.state, card.build[0]), card.build[0]), card.build[0]);
    else game.store.dispatch({ type: 'GUIDE_DONE' });
  }
  return game;
}

/** Whoever is at the Gate, at the edge of the screen, hiding, or living behind a door. */
function answerThem(game, kind) {
  const s = game.state;
  if (kind.gate === false) buy(game, s.group && turnAway(s));
  else {
    if (s.door) buy(game, letIn(s));
    if (s.group) buy(game, welcome(s));
  }
  if (s.questions.open) { const n = questions.waiting(s).answers.findIndex((a) => a.ok), a = n >= 0 && questions.answer(s, n); if (a?.ok) buy(game, a); }
  for (const f of s.silo.floors) {
    if (f.thief) buy(game, catchThief(s, f.n));
    if (!f.lodgers || s.raids.coming) continue;
    if (!buy(game, invite(s, f.n)) && fights.doorStrength(s).strength > f.lodgers.strength * 1.1) { buy(game, clear(s, f.n)); fight(game); }
  }
}

/** What they would like, the most pressing first: [[how much, kind of place]]. From 1.8 up they save for it. */
function wishes(s, kind) {
  const r = reckon(s), rooms = Object.values(s.silo.rooms), list = [], soon = (type) => rooms.filter((x) => x.type === type && isBusy(s, x)).length + Object.values(s.silo.digging?.plans || {}).filter((p) => p.to === type).length;
  const have = (type) => rooms.filter((x) => x.type === type).length, want = (n, type) => { if (!kind.never?.includes(type)) list.push([n, type]); };
  const hands = (n) => n.hands || (n.id === 'safety' && rooms.some((x) => x.type === 'barracks' && x.staff.length < placesIn(x))); // there are places enough, but nobody to do the work
  for (const n of needs(s)) if (n.level !== 'good' && !hands(n) && !soon(n.build[0])) want(n.level === 'short' ? 3 : 2, n.build[0]);
  if (!have('recycling') && !soon('recycling')) want(4, 'recycling');
  const g = waiting(s);
  if (((g && g.now < g.people.length) || r.beds < r.people * 1.12) && soon('residences') < 2) want(1.8, 'residences');
  for (const type of kind.first || []) if (build.isOpenTo(s, type) && have(type) + soon(type) < (kind.many || 1)) want(1.9, type);
  for (const type of CHOICES) if (build.isOpenTo(s, type) && !have(type) && !soon(type)) want(1.6, type);
  if ((r.idle > 0 || r.openJobs < 4) && !JOBS.some(soon)) want(1.5, 'recycling');
  for (const w of wants(s)) if (w.kind === 'near' && w.n >= Math.max(20, r.people * 0.2) && !soon(w.type)) want((kind.first ? 1.6 : 1.3) + w.n / r.people / 10, w.type);
  return list.sort((a, b) => b[0] - a[0]);
}

/** The cheapest level that could be made better, of one kind or of any: an answer, or null. */
const better = (s, type = null) => Object.values(s.silo.rooms).filter((x) => inUse(s, x) && x.rank < 3 && (!type || x.type === type)).map((x) => build.raise(s, x.floor)).filter((a) => a.ok || a.short).sort((a, b) => a.cost - b.cost)[0] || null;

/** One thing bought. False when there is nothing more to buy, or they are saving up. */
function spend(game, kind) {
  const s = game.state, dig = s.silo.digging, empty = emptyLevels(s).length, next = build.nextLevel(s), put = kind.put || ((x, type) => build.bestLevels(x, type)[0]);
  if (build.grandsLeft(s) > 0) {
    const near = (x) => build.wouldReach(s, x.floor, x.type, { rank: 3, grand: true }).near, x = Object.values(s.silo.rooms).filter((y) => build.makeGrand(s, y.floor).ok).sort((a, b) => near(b) - near(a))[0];
    if (x) buy(game, build.makeGrand(s, x.floor), 'grand');
  }
  let saving = false;
  for (const [much, type] of wishes(s, kind)) {
    const best = put(s, type), at = much < 2 && !kind.put && getRoom(type).noisy && best && besideHomes(s, best) ? null : best, up = kind.ranks === 'late' ? null : better(s, type), price = build.priceOf(s, type), door = next ? build.levelCost(next, s) / BAL.silo.atOnce : Infinity;
    // One better Barracks holds the Gate like two or three plain ones.
    if (up && (kind.ranks === 'first' || (type === 'barracks' && !s.raids.coming) || up.cost < price + (at ? 0 : door))) { if (buy(game, up, `better ${type}`)) return true; } else if (at) { if (buy(game, build.build(s, at, type), type)) return true; } else if (!dig && !empty) {
      if (buy(game, build.open(s), 'level')) return true;
      const old = much >= 3 && ['residences', 'hydroponics', 'water_reclaimer', 'generator_hall', 'recycling'].includes(type) && build.priceOf(s, type) <= s.stores.scrap && build.spareLevel(s, type);
      if (old && !Object.values(s.silo.rooms).some((x) => x.type === type) && buy(game, build.build(s, old, type), type)) return true;
    }
    if (much >= 1.8) { saving = true; break; }
  }
  if (saving) return false;
  if (kind.ranks === 'first' && buy(game, better(s), 'better')) return true;
  if (!dig && !empty && buy(game, build.open(s), 'level')) return true;
  return kind.ranks !== 'never' && !(kind.ranks === 'late' && next) && s.stores.scrap > 100 && buy(game, better(s), 'better');
}

/** A place to go to that few people live near changes levels with something in the middle of them that could be anywhere. One in each look. */
function arrange(game) {
  const s = game.state, r = reckon(s), rooms = Object.values(s.silo.rooms), least = Math.max(20, r.people * 0.15);
  const movable = s.silo.floors.filter((f) => f.open && !NICE.includes(s.silo.rooms[f.n]?.type) && s.silo.rooms[f.n]?.type !== 'residences').map((f) => f.n);
  for (const x of rooms.filter((y) => NICE.includes(y.type) && inUse(s, y))) {
    const now = r.homes.reduce((n, h) => n + (r.reaching(h.floor)[x.type] === x ? r.living.get(h.id).length : 0), 0), would = (n) => build.wouldReach(s, n, x.type, x).near;
    const to = movable.filter((n) => build.swap(s, x.floor, n).ok).sort((a, b) => would(b) - would(a))[0];
    if (to && would(to) > now + least) return buy(game, build.swap(s, x.floor, to), 'swap');
  }
  return false;
}

/** Squads go out in the morning, if they would win and somebody is left to hold the Gate. */
function sendOut(game, kind) {
  const s = game.state, list = fights.squadsHome(s), always = kind.trips === 'always';
  if (!list.length || s.fight || (!always && (s.clock.shift !== 0 || s.raids.coming))) return;
  // For a page of the Record it takes several of them at once, when no raid is due before they are back.
  if (!always && s.research.pages < BAL.silos.toWin.pages && !placeNeeds(s, 'scar') && (s.raids.next ?? 0) - s.clock.day > BAL.outside.places.scar.days && !s.trips.length) {
    const go = [];
    for (const q of [...list].sort((a, b) => b.strength - a.strength)) { go.push(q); if (go.reduce((n, x) => n + x.strength, 0) > promises(s, 'scar').strength[1] * 1.1) { buy(game, send(s, go.map((x) => x.id), { place: 'scar' })); return; } }
  }
  for (const q of list.slice(!always && list.length > 1 ? 1 : 0)) {
    const place = ['scar', 'waste', 'near'].find((p) => !placeNeeds(s, p) && (always || promises(s, p).strength[1] * 1.1 < q.strength));
    if (place && (always || list.length > 1 || (s.raids.next ?? 7) - s.clock.day > 2)) buy(game, send(s, [q.id], { place }));
  }
}

/** What somebody does when they look at the screen. */
export function look(game, name = 'sensible') {
  const kind = KINDS[name] || {}, s = game.state;
  if (s.meta.gameOver) return;
  begin(game, kind.put);
  if (name === 'none') return; // whoever is at the Gate comes in without them
  answerThem(game, kind);
  for (const r of Object.values(s.silo.rooms)) if (r.wrecked) buy(game, build.mend(s, r.floor), 'mend');
  if (kind.instead) { kind.instead(game); return; }
  kind.also?.(game);
  for (let i = 0; i < 8 && spend(game, kind); i++);
  arrange(game);
  if (s.stores.scrap > 1000) { const x = reached(s).filter((y) => !y.taken && y.stance !== 'friend' && gift(s, y.id).ok).sort((a, b) => b.liking - a.liking)[0]; if (x) buy(game, gift(s, x.id), 'present'); }
  sendOut(game, kind);
}

// --------------------------------------------------------------- the odd ones ---

const dice = (game) => new Rng(game.state.meta.seed * 977 + game.state.clock.cycle);
/** Anything, anywhere, now and then; and half the time, something for a red bar. */
function anything(game) {
  const s = game.state, rng = dice(game), n = rng.pick(emptyLevels(s)), red = mostWanted(s);
  const type = red?.level === 'short' && rng.chance(0.5) ? red.build[0] : rng.pick(CHOICES.filter((t) => build.isOpenTo(s, t)));
  if (n) buy(game, build.build(s, n, type), type);
  else if (rng.chance(0.5)) buy(game, build.open(s), 'level');
}
/** What the help button says, as long as there is scrap for it and it says something else each time. */
function helped(game) {
  const said = new Set();
  for (let i = 0; i < 8; i++) {
    const s = game.state, h = suggest(s), { to, type, floor } = h.goes || {}, what = JSON.stringify(h);
    if (!to || !h.afford || said.has(what)) return;
    said.add(what);
    const a = to === 'open' ? build.open(s) : to === 'build' ? build.build(s, floor, type || 'recycling') : to !== 'level' ? null : type ? build.build(s, floor, type) : h.id === 'mend' ? build.mend(s, floor) : h.id === 'grand' ? build.makeGrand(s, floor) : build.raise(s, floor);
    if (!a || !buy(game, a, h.id)) return;
  }
}
/** Whatever costs the most of what can be paid for. */
function dearest(game) {
  const s = game.state, n = build.bestLevels(s, 'park')[0], list = [...Object.values(s.silo.rooms).map((r) => [`better ${r.type}`, build.raise(s, r.floor)]), ...(n ? CHOICES.map((t) => [t, build.build(s, n, t)]) : [['level', build.open(s)]])];
  const [what, a] = list.filter(([, x]) => x.ok).sort((x, y) => y[1].cost - x[1].cost)[0] || [];
  if (a) buy(game, a, what);
}
/** One level a day turned into something else. */
function change(game) {
  const s = game.state, rng = dice(game), room = rng.pick(Object.values(s.silo.rooms)), type = rng.pick(CHOICES);
  if (s.clock.shift === 1) buy(game, build.build(s, room.floor, type), type);
  if (s.clock.shift === 2 && rng.chance(0.3)) { const a = rng.pick(s.silo.floors.filter((f) => f.open)), b = rng.pick(s.silo.floors.filter((f) => f.open)); buy(game, build.swap(s, a.n, b.n), 'swap'); }
}

// ----------------------------------------------------------------- the days ---

/** Fight whatever is waiting with the right plan. `note` hears how it went. */
export function fight(game, note = null, plan = (s, f) => fights.bestTactic(f.enemy.id)) {
  while (game.state.fight) {
    const s = game.state, f = s.fight, tactic = plan(s, f), odds = fights.forecast(s, f, tactic), res = fights.resolve(s, f, tactic), end = fights.settle(s, f, res);
    note?.(`${f.where} ${f.enemy.id} us ${odds.us} them ${odds.them} ${Math.round(odds.chance * 100)}% ${res.won ? 'WON' : 'LOST'} ${end.lines.map((l) => l.text).join(' ')}`, { fight: f, odds, res });
    game.choose({ ok: true, actions: end.actions });
  }
}

/** The first look of the day. */
export const playMorning = (game, { kind = 'sensible' } = {}) => look(game, kind);
/** The rest of it, fights and all, with a look in each part. */
export function playDay(game, note = null, { kind = 'sensible' } = {}) {
  for (let i = 0; i < TIME.cyclesPerDay && !game.state.meta.gameOver; i++) {
    if (i && game.state.clock.shift === i) look(game, kind);
    game.runParts(1);
    fight(game, note);
  }
}

/** Many days, a part at a time. `watch` sees the silo after each. An ending is read, and they play on. */
export function play(game, days, kind = 'sensible', watch = null, note = null) {
  const every = KINDS[kind].every || 1;
  for (let i = 0; i < days * TIME.cyclesPerDay; i++) {
    if (i % every === 0) look(game, kind);
    game.runParts(1);
    fight(game, note);
    watch?.(game.state, i + 1);
    if (game.state.meta.gameOver?.reason === 'won') { game.store.dispatch({ type: 'KEEP_PLAYING' }); game.holdIfWaiting(); } else if (game.state.meta.gameOver) break;
  }
  return game;
}

/**
 * One silo in numbers: `people`, `mood` and the share who are `happy` by day, the lowest mood after the
 * first days, what was bought, the longest wait for something to buy, and the
 * scrap lying about, in days of making it. `see` says something about the silo
 * after each part, and `seen` is all of it.
 */
export function measure(seed, kind, days, see = null) {
  const P = TIME.cyclesPerDay, game = newSilo({ seed }), out = { seed, people: {}, mood: {}, happy: {}, low: 100, heap: [], short: {}, seen: [] };
  play(game, days, kind, (s, parts) => {
    if (see) out.seen.push(see(s));
    if (parts % P) return;
    const d = parts / P, r = reckon(s);
    out.people[d] = r.people; out.mood[d] = moodOf(s).value; out.happy[d] = comforts(s).happy / r.people;
    if (d > 5) out.low = Math.min(out.low, out.mood[d]);
    out.heap.push(s.stores.scrap / Math.max(1, r.scrap));
    for (const n of needs(s)) if (n.level === 'short') out.short[n.id] = (out.short[n.id] || 0) + 1 / days;
  });
  const when = [0, ...game.did.map((d) => d.cycle), game.state.clock.cycle];
  return { ...out, did: game.did, state: game.state, gap: Math.max(...when.slice(1).map((c, i) => c - when[i])) / P };
}
