/**
 * sensible.mjs: people playing the game, with nothing on the screen. The
 * sensible one sees to what is short, builds what has just opened, gives people
 * what they ask for, keeps the Gate strong enough, fetches what other silos have,
 * and spends the rest on making levels better. The others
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
import { clear, clearOdds, invite, catchThief } from '../src/sim/thieves.js';
import { send, odds as oddsAt } from '../src/sim/outside.js';
import { known, talks, gift } from '../src/sim/rivals.js';
import * as gate from '../src/sim/gate.js';
import * as gear from '../src/sim/gear.js';
import { has, study } from '../src/sim/treasure.js';
import { lineTo, invite as ask } from '../src/sim/guests.js';
import { kindOf, getEnemy } from '../src/data/enemies.js';
import { LEGENDS, isMet } from '../src/data/legends.js';
import { raidToday } from '../src/sim/raids.js';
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
/** What does something else than feed people or please them. */
const USEFUL = ['barracks', 'armory', 'clinic', 'radio_room', 'sheriff', 'laboratory', 'station'];

/**
 * The kinds of player. Each says only where they are not like the sensible one:
 *   every    parts of a day between one look at the screen and the next
 *   never    kinds of place they never build
 *   first    what they want before anything that is not needed today
 *   ranks    'late': only when there is nothing else to buy; 'first': before anything new; 'never'
 *   put      where they put a place: (state, type) => level
 *   gate     false: they never let anybody in
 *   trips    'always': every squad, as often as it can; 'never': nobody ever goes outside
 *   guard    false: they never look at the Gate, and spend nothing on it or on what squads carry
 *   asks     false: they never ask people of another silo to come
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
  // Three who leave out a part of the game. It has to be worse for them, and never the end of the silo.
  inside: { trips: 'never' }, // nobody ever goes to another silo
  blind: { guard: false }, // never looks at the Gate
  fort: { fort: true }, // goes on building round the Gate when it would hold already
  pretty: { first: NICE, never: USEFUL }, // builds what is nice to live near, and nothing to defend it with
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
    if (!f.lodgers || raidToday(s)) continue;
    if (!buy(game, invite(s, f.n)) && clearOdds(s, f.n).share >= BAL.fight.words.sure) { buy(game, clear(s, f.n)); fight(game); }
  }
}

const squadsNow = (s) => fights.squads(s).reduce((n, q) => n + q.who.length, 0);
/** The silos worth a visit: whoever still has what we have not, but no friend, the weakest guards first. */
const goals = (s) => known(s).filter((x) => !x.taken && x.stance !== 'friend' && has(s, x.id)).sort((a, b) => a.guard - b.guard);
/** What they would like, the most pressing first: [[how much, kind of place]]. From 1.8 up they save for it. */
function wishes(s, kind) {
  const r = reckon(s), rooms = Object.values(s.silo.rooms), list = [], soon = (type) => rooms.filter((x) => x.type === type && isBusy(s, x)).length + Object.values(s.silo.digging?.plans || {}).filter((p) => p.to === type).length;
  const have = (type) => rooms.filter((x) => x.type === type).length, want = (n, type) => { if (!kind.never?.includes(type)) list.push([n, type]); };
  for (const n of needs(s)) if (n.id !== 'safety' && n.level !== 'good' && !n.hands && !soon(n.build[0])) want(n.level === 'short' ? 3 : 2, n.build[0]); // Safety: defend()
  if (!have('recycling') && !soon('recycling')) want(4, 'recycling');
  const g = waiting(s);
  if (((g && g.now < g.people.length) || r.beds < r.people * 1.12) && soon('residences') < 2) want(1.8, 'residences');
  for (const type of kind.first || []) if (build.isOpenTo(s, type) && have(type) + soon(type) < (kind.many || 1)) want(1.9, type);
  for (const type of CHOICES) if (build.isOpenTo(s, type) && !have(type) && !soon(type)) want(1.6, type);
  // Somebody they know has something they want, and all of them together would not win there.
  if (kind.trips !== 'never' && kind.guard !== false && squadsNow(s) < BAL.fight.most && !soon('barracks') && goals(s).length && !goals(s).some((x) => oddsAt(s, fights.squads(s).map((q) => q.id), x.id).share >= BAL.fight.words.likely)) want(1.7, 'barracks');
  if ((r.idle > 0 || r.openJobs < 4) && !JOBS.some(soon)) want(r.idle > r.workers * 0.1 && !list.some(([n]) => n >= 3) ? 4 : 1.5, 'recycling'); // nobody watches one in ten stand about, unless something is short
  for (const w of wants(s)) if (w.kind === 'near' && w.n >= Math.max(20, r.people * 0.2) && !soon(w.type)) want((kind.first ? 1.6 : 1.3) + w.n / r.people / 10, w.type);
  return list.sort((a, b) => b[0] - a[0]);
}

/** The cheapest level that could be made better, of one kind or of any: an answer, or null. */
const better = (s, type = null) => Object.values(s.silo.rooms).filter((x) => inUse(s, x) && x.rank < 3 && x.type !== 'airlock' && (!type || x.type === type)).map((x) => build.raise(s, x.floor)).filter((a) => a.ok || a.short).sort((a, b) => a.cost - b.cost)[0] || null;

/** One thing bought. False when there is nothing more to buy, or they are saving up. `least`: only what is wanted as much as this. */
function spend(game, kind, least = 0) {
  const s = game.state, dig = s.silo.digging, empty = emptyLevels(s).length, next = build.nextLevel(s), put = kind.put || ((x, type) => build.bestLevels(x, type)[0]);
  const near = (x) => build.wouldReach(s, x.floor, x.type, { rank: 3, grand: true }).near, grandest = () => Object.values(s.silo.rooms).filter((y) => { const a = build.makeGrand(s, y.floor); return a.ok || a.short; }).sort((a, b) => near(b) - near(a))[0];
  if (build.grandsLeft(s) > 0) { const x = grandest(); if (x) buy(game, build.makeGrand(s, x.floor), 'grand'); }
  const more = !least && build.grandCost(s) > 0 && grandest(); // one more for scrap: they save up for it before anything that is only nice to have
  let saving = false;
  for (const [much, type] of wishes(s, kind)) {
    if (much < least) return false;
    if (more && much < 1.8) break;
    const best = put(s, type), at = much < 2 && !kind.put && getRoom(type).noisy && best && besideHomes(s, best) ? null : best, up = kind.ranks === 'late' ? null : better(s, type), price = build.priceOf(s, type), door = next ? build.levelCost(next, s) / BAL.silo.atOnce : Infinity;
    if (up && (kind.ranks === 'first' || up.cost < price + (at ? 0 : door))) { if (buy(game, up, `better ${type}`)) return true; } else if (at) { if (buy(game, build.build(s, at, type), type)) return true; } else if (!dig && !empty) {
      if (buy(game, build.open(s), 'level')) return true;
      const old = much >= 3 && ['residences', 'hydroponics', 'water_reclaimer', 'generator_hall', 'recycling'].includes(type) && build.priceOf(s, type) <= s.stores.scrap && build.spareLevel(s, type);
      if (old && !Object.values(s.silo.rooms).some((x) => x.type === type) && buy(game, build.build(s, old, type), type)) return true;
    }
    if (much >= 1.8) { saving = true; break; }
  }
  if (saving || least) return false;
  if (more) return buy(game, build.makeGrand(s, more.floor), 'grand');
  if (kind.ranks === 'first' && buy(game, better(s), 'better')) return true;
  if (!dig && !empty && buy(game, build.open(s), 'level')) return true;
  return kind.ranks !== 'never' && !(kind.ranks === 'late' && next) && s.stores.scrap > 100 && buy(game, better(s), 'better');
}

/** A place to go to that few people live near changes levels with something in the middle of them that could be anywhere. One a day. */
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

/** What the door and what stands beside it would add against either kind, with door `step` and these things beside it. */
const gateAdds = (s, step, spots) => gate.adds({ ...s, silo: { ...s.silo, rooms: { ...s.silo.rooms, 1: { ...s.silo.rooms[1], rank: step } } }, gate: { spots } }).reduce((n, x) => n + x.n, 0);
const SUITS = { many: 'turret', tough: 'trap' }, ARMS = ['magnetic', 'autoguns', 'rifles'], thing = (what) => ({ what, ready: 0, broken: false });
/** What goes on the next empty spot: what suits whoever is on their way, else one of each before a second of anything. */
const nextThing = (s, has) => { const c = s.raids.coming; return (c && !has.includes(SUITS[kindOf(c.enemy)]) && SUITS[kindOf(c.enemy)]) || ['turret', 'trap', 'bags'].find((w) => !has.includes(w)) || 'turret'; };

/**
 * What would make the Gate stronger, what helps most for its scrap first:
 * [{what, a: the answer, adds, cost}]. A door is worth what it adds with the
 * new spots beside it filled, and costs that too. Six more in a Barracks would
 * have made scrap for days, unless they have nothing to do now.
 */
function stronger(s) {
  const list = fights.squadsHome(s), spots = s.gate.spots, open = gate.spotsOpen(s), { step, next } = gate.door(s), now = gateAdds(s, step, spots), out = [], add = (what, a, adds, cost = a.cost) => { if ((a.ok || a.short) && adds > 0) out.push({ what, a, adds, cost }); };
  const full = (n) => spots.reduce((l, x, i) => [...l, x || (i < n ? thing(nextThing(s, l.filter(Boolean).map((y) => y.what))) : null)], []), empty = (n) => spots.filter((x, i) => i < n && !x).length;
  const at = spots.findIndex((x, i) => i < open && !x), free = nextThing(s, spots.filter(Boolean).map((x) => x.what));
  if (at >= 0) add(free, gate.put(s, at, free), gateAdds(s, step, spots.map((x, i) => (i === at ? thing(free) : x))) - now);
  if (next) { const n = BAL.gate.spots[step]; add('door', gate.better(s), gateAdds(s, step + 1, full(n)) - now, next.cost + empty(n) * BAL.gate.spot[step]); }
  const bare = list.filter((q) => !q.gun).length, many = (l) => l.reduce((n, q) => n + q.who.length, 0) / Math.max(1, l.length), gun = ARMS.find((x) => gear.kinds(s).includes(x));
  if (bare && gun) add(gun, gear.make(s, gun), many(list.filter((q) => !q.gun)) * (BAL.gear[gun].many + BAL.gear[gun].tough) / 2);
  const wear = list.length > 1 && !s.sets.bag ? 'bag' : 'armor', without = list.filter((q) => !q.wear);
  if (without.length) add(wear, gear.make(s, wear), many(without) * (wear === 'bag' ? 0.5 : BAL.gear.armor.adds));
  const home = Object.values(s.silo.rooms).filter((x) => x.type === 'barracks'), on = emptyLevels(s)[0], r = reckon(s);
  if (home.reduce((n, x) => n + placesIn(x), 0) < BAL.fight.most && !home.some((x) => isBusy(s, x) || x.staff.length < placesIn(x) - 1)) {
    const work = r.idle >= BAL.work.many[0] ? 0 : BAL.work.many[0] * getRoom('recycling').each * 8, a = on ? build.build(s, on, 'barracks') : build.open(s);
    add('barracks', a, BAL.work.many[0] * 2.5, a.cost + work + (on ? 0 : build.priceOf(s, 'barracks')));
  }
  return out.sort((x, y) => y.adds / (y.cost + 1) - x.adds / (x.cost + 1));
}

/**
 * The Gate and the squads: whatever is won or made is given out, and scrap goes
 * there as long as raiders might get in. True when they are saving for the next
 * thing: while it could go either way or worse, that comes before anything
 * nobody needs today.
 */
function defend(game, kind) {
  const s = game.state, squads = () => [...fights.squadsHome(s)].sort((a, b) => b.strength - a.strength);
  for (const set of ARMS) for (const q of squads()) if (!q.gun && gear.free(s, set)) buy(game, gear.give(s, q.id, set));
  // The bag goes with the good people, and the others have armor.
  for (const [set, list] of [['bag', squads()], ['armor', squads()]]) for (const q of list) if (!q.wear && gear.free(s, set)) buy(game, gear.give(s, q.id, set));
  if (s.raids.coming) { // whoever is best has what suits them
    const best = { many: 'autoguns', tough: 'magnetic' }[kindOf(s.raids.coming.enemy)], q = squads()[0];
    if (q && s.sets[best] && q.gun !== best) buy(game, gear.give(s, q.id, best));
  }
  if (kind.guard === false || !squads().length) return false;
  for (let i = 0; i < 6; i++) {
    const { share } = gate.hold(s), { likely, sure } = BAL.fight.words;
    if (share >= sure && !kind.fort) return false;
    const { what, a } = stronger(s)[0] || {}, most = s.stores.scrap * (share < likely ? 1 : kind.fort ? 0.7 : 0.4);
    if (!a) return false;
    if (a.cost > most || !buy(game, a, what)) return share < likely && s.raids.count > 0;
  }
  return false;
}

/** Squads go out in the morning, if they would win and are back before the next raiders. Whoever has something new comes first. */
function sendOut(game, kind) {
  const s = game.state, list = fights.squadsHome(s), always = kind.trips === 'always';
  if (kind.trips === 'never' || !list.length || s.fight || s.trips.length || (!always && (s.clock.shift !== 0 || s.raids.coming || (s.raids.next ?? 0) - s.clock.day <= BAL.outside.days))) return;
  const all = list.map((q) => q.id), to = known(s).filter((x) => !x.taken && (always || (x.stance !== 'friend' && has(s, x.id)))).sort((x, y) => !!has(s, y.id) - !!has(s, x.id) || x.guard - y.guard);
  const go = to.find((x) => (always || oddsAt(s, all, x.id).share >= BAL.fight.words.likely) && send(s, all, { silo: x.id }).ok);
  if (go) buy(game, send(s, all, { silo: go.id }));
}
/** Friends: something for the Laboratory, and the train. And whoever would come if they were asked by radio, when there are beds for them. */
function friends(game, kind) {
  const s = game.state, list = known(s).filter((x) => x.stance === 'friend' || x.taken);
  for (const x of list) { if (!s.study) buy(game, study(s, x.id)); if (!s.line) buy(game, lineTo(s, x.id)); }
  if (s.stores.scrap > 1000) { const x = known(s).filter((y) => !y.taken && y.stance !== 'friend' && talks(s, y.id) && gift(s, y.id).ok).sort((a, b) => b.liking - a.liking)[0]; if (x) buy(game, gift(s, x.id), 'present'); }
  if (!s.group && kind.asks !== false) { const x = known(s).map((y) => [y, ask(s, y.id)]).filter(([, a]) => a.ok).sort((p, q) => q[1].count - p[1].count)[0]; if (x && reckon(s).freeBeds >= x[1].count) buy(game, x[1], 'invite'); }
}

/** What somebody does when they look at the screen. */
export function look(game, name = 'sensible') {
  const kind = KINDS[name] || {}, s = game.state;
  if (s.meta.gameOver) return;
  begin(game, kind.put);
  if (name === 'none') return; // whoever is at the Gate comes in without them
  answerThem(game, kind);
  for (const r of Object.values(s.silo.rooms)) if (r.wrecked) buy(game, build.mend(s, r.floor), 'mend');
  buy(game, gate.mendAll(s), 'mend');
  if (kind.instead) { kind.instead(game); return; }
  kind.also?.(game);
  const saving = defend(game, kind);
  for (let i = 0; i < 8 && spend(game, kind, saving ? 3 : 0); i++);
  if (s.clock.shift === 0) arrange(game); // once a day is often enough, and it takes the longest
  friends(game, kind);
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
/** A set nobody carries, to the biggest squad that has none, or else nothing as good. */
const handOut = (s, set) => { const slot = ARMS.includes(set) ? 'gun' : 'wear', q = fights.squadsHome(s).filter((x) => !x[slot] || (slot === 'gun' && x.gun === 'rifles' && set !== 'rifles')).sort((a, b) => !!a[slot] - !!b[slot] || b.who.length - a.who.length)[0]; return q ? gear.give(s, q.id, set) : null; };
/** What it says about the Gate: the thing it has just named, or whatever goes on the free spot. */
function atGate(s, { cost, goes: { floor } }) {
  const named = gate.whatHelps(s).map(({ act }) => gate.carryOut(s, act)).find((a) => a?.ok && a.cost === cost);
  return named || (floor > 1 ? build.raise(s, floor) : gate.better(s).ok ? gate.better(s) : stronger(s).find((x) => x.a.ok && !x.a.cost)?.a);
}
/** What the help button says, as long as there is scrap for it and it says something else each time. */
function helped(game) {
  const said = new Set();
  for (let i = 0; i < 8; i++) {
    const s = game.state, h = suggest(s), { to, type, floor, with: other } = h.goes || {}, what = JSON.stringify(h);
    if (!to || !(to === 'open' ? build.open(s).ok : h.afford) || said.has(what)) return; // the price is for the levels and what goes on them: the levels can be cut before there is enough for both
    said.add(what);
    const a = to === 'open' ? build.open(s) : to === 'swap' ? build.swap(s, floor, other) : to === 'build' ? build.build(s, floor, type || 'recycling') : to === 'gear' ? handOut(s, h.goes.set) : to === 'world' ? send(s, fights.squadsHome(s).map((q) => q.id), { silo: h.goes.silo }) : to !== 'level' ? null : type ? build.build(s, floor, type) : h.id === 'mend' ? (floor === 1 ? gate.mendAll(s) : build.mend(s, floor)) : h.id === 'door' ? atGate(s, h) : h.id === 'grand' ? build.makeGrand(s, floor) : build.raise(s, floor);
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

/** How hard somebody with sense pushes: harder when it is close, and in cover when it is not. */
export const sensibly = (s, f) => { const { share } = fights.forecast(s, f, 'steady'), W = BAL.fight.words; return share >= W.sure ? 'cover' : share < W.likely ? 'hard' : 'steady'; };
/** Fight whatever is waiting. `note` hears how it went. */
export function fight(game, note = null, plan = sensibly) {
  while (game.state.fight) {
    const s = game.state, f = s.fight, push = plan(s, f), odds = fights.forecast(s, f, push), res = fights.resolve(s, f, push), end = fights.settle(s, f, res);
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
 * What a player meets for the first time: {name: did it just happen}. In
 * measure() each of them gets the day it first was so.
 */
const NEWS = {
  'Canteen': (s) => s.met.cafeteria, 'Better levels': (s) => s.met.rank_2, 'Barracks': (s) => s.met.barracks, 'Market': (s) => s.met.market, 'School': (s) => s.met.schoolhouse, 'Music hall': (s) => s.met.music_hall,
  'Armory': (s) => s.met.armory, 'Clinic': (s) => s.met.clinic, 'Radio Room': (s) => s.met.radio_room, 'Best levels': (s) => s.met.rank_3, 'Grand': (s) => s.met.grand_150, 'Sheriff': (s) => s.met.sheriff,
  'a thing beside the door': (s) => s.gate.spots.some(Boolean), 'raiders are heard of': (s) => s.raids.coming, 'first raid': (s) => s.raids.count > 0, 'World': (s) => s.met.world,
  'first trip': (s) => s.trips.some((t) => t.silo) || s.stats.trips, 'first treasure': (s) => Object.keys(s.won).length, 'people from a silo': (s) => s.group?.silo, 'Take': (s) => s.met.take, 'a silo is yours': (s) => known(s).some((x) => x.taken),
  'Steel door': (s) => gate.door(s).step > 1, 'Heavy door': (s) => s.won.heavy, 'Blast door': (s) => s.won.blast, 'creatures': (s) => s.raids.coming && !s.raids.coming.from && !getEnemy(s.raids.coming.enemy).human,
  'raiders get in': (s) => s.raids.count > s.raids.won, 'somebody famous': (s) => LEGENDS.some((l) => isMet(s, l)), 'a question': (s) => s.questions.last, 'lodgers': (s) => s.silo.floors.some((f) => f.lodgers), 'thief': (s) => s.silo.floors.some((f) => f.thief),
};
const GOES = { level: 'levels', mend: 'mending', present: 'presents', swap: 'places' }, GATE = ['turret', 'trap', 'bags', 'watch', 'door', 'rifles', 'magnetic', 'autoguns', 'armor', 'bag', 'train'];
/** What something they bought was for: 'levels', 'better', 'Gate', 'mending', 'presents' or 'places'. */
export const wasFor = (what) => GOES[what] || (/^better|^grand|^best/.test(what) ? 'better' : GATE.includes(what) ? 'Gate' : 'places');

/**
 * One silo in numbers. By day: `people`, `mood`, the share who are `happy`,
 * the `scrap` they make, the share in `bed`, and the rest at `work`. The lowest
 * mood after the first days, what was bought, the longest wait for something to
 * buy (`saving`: for one more Grand place, which is what a full silo saves for), the scrap lying about, in days of making it, and `risk`: how likely each
 * raid was to get in, and `raids`: [{day, risk, won, hurt, dead, who, people}].
 * `first`: the day of each new thing; `won`: of each treasure. `see` says
 * something about the silo after each part, and `seen` is all of it.
 */
export function measure(seed, kind, days, see = null, { difficulty = 'standard' } = {}) {
  const P = TIME.cyclesPerDay, game = newSilo({ seed, difficulty }), out = { seed, people: {}, mood: {}, happy: {}, scrap: {}, bed: {}, low: 100, heap: [], risk: [], raids: [], trips: [], short: {}, seen: [], first: {} };
  play(game, days, kind, (s, parts) => {
    if (see) out.seen.push(see(s));
    for (const [name, is] of Object.entries(NEWS)) if (!out.first[name] && is(s)) out.first[name] = s.clock.day;
    if (parts % P) return;
    const d = parts / P, r = reckon(s);
    out.people[d] = r.people; out.mood[d] = moodOf(s).value; out.happy[d] = comforts(s).happy / r.people; out.scrap[d] = r.scrap; out.bed[d] = Object.values(s.people).filter((p) => p.hurt).length / r.people;
    if (d > 5) out.low = Math.min(out.low, out.mood[d]);
    out.heap.push(s.stores.scrap / Math.max(1, r.scrap));
    for (const n of needs(s)) if (n.level === 'short') out.short[n.id] = (out.short[n.id] || 0) + 1 / days;
  }, (_, x) => {
    const { fight: f, odds, res } = x, s = game.state, it = { day: s.clock.day, risk: 1 - odds.chance, won: res.won, hurt: res.hurt.length, dead: res.dead.length, who: f.enemy.id, from: f.from, fought: f.who.length, people: Object.keys(s.people).length, us: Math.round(odds.us), them: odds.them };
    if (f.where === 'door') { out.risk.push(it.risk); out.raids.push(it); } else if (f.where === 'silo') out.trips.push(it);
  });
  const when = [0, ...game.did.map((d) => d.cycle), game.state.clock.cycle], waits = when.slice(1).map((c, i) => [(c - when[i]) / P, game.did[i] ? game.did[i].what === 'grand' && game.did[i].cost > 0 : build.grandCost(game.state) > 0]), longest = (grand) => Math.max(0, ...waits.filter((w) => w[1] === grand).map((w) => w[0]));
  return { ...out, won: { ...game.state.won }, did: game.did, state: game.state, gap: longest(false), saving: longest(true) };
}
