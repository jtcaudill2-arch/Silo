/**
 * sensible.mjs: people playing the game, with nothing on the screen. The
 * sensible one sees to what is short, opens the doors when there is room, puts
 * nice places where they make the most Homes grow, keeps the Gate strong enough,
 * fetches what other silos have, and spends the rest on better places. The
 * others each do one thing oddly, and one does nothing.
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
import { reckon, emptyFloors, inUse, isBusy, placesIn, bedsAt, fullMakes, staysAt, starsAt } from '../src/sim/reckon.js';
import { needs, mostWanted } from '../src/sim/needs.js';
import { comforts, moodOf } from '../src/sim/comfort.js';
import { waiting, welcome, turnAway } from '../src/sim/groups.js';
import { firstCard, suggest } from '../src/sim/guide.js';
import { canFeed } from '../src/sim/hands.js';
import { letIn } from '../src/sim/lives.js';
import { catchThief } from '../src/sim/thieves.js';
import { send, odds as oddsAt } from '../src/sim/outside.js';
import { known, talks, gift } from '../src/sim/rivals.js';
import * as gate from '../src/sim/gate.js';
import * as gear from '../src/sim/gear.js';
import { has, study } from '../src/sim/treasure.js';
import { lineTo, invite as ask } from '../src/sim/guests.js';
import { kindOf, getEnemy } from '../src/data/enemies.js';
import { LEGENDS, isMet } from '../src/data/legends.js';
import { night } from '../src/sim/workshop.js';
import { place } from '../src/sim/spots.js';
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

const NICE = CHOICES.filter((t) => getRoom(t).nice);
/** What does something else than feed people or please them. */
const USEFUL = ['barracks', 'armory', 'clinic', 'radio_room', 'sheriff', 'laboratory', 'station'];

/**
 * The kinds of player. Each says only where they are not like the sensible one:
 *   every    parts of a day between one look at the screen and the next
 *   never    kinds of place they never build
 *   first    what they want before anything that is not needed today
 *   ranks    'late': only when there is no floor left to build on; 'first': before anything new; 'never'
 *   put      where they put a place: (state, type) => floor
 *   gate     whether they let a group in: false, or (state, game) => true or false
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
  plain: { ranks: 'late' }, // many floors, none of the places better than it has to be
  best: { ranks: 'first' }, // few floors, and every place as good as it can be
  nice: { first: NICE }, // somewhere to go for everybody before anything else
  scrap: { first: ['recycling'], many: 3 }, // three Scrapyards before the first Park
  careless: { every: 2, instead: anything }, // looks up now and then, sees to a red bar if they notice it, and builds whatever they feel like
  helped: { instead: helped }, // presses the help button, does that, and thinks of nothing by themselves
  none: { instead: () => {} },
  // Three who leave out a part of the game. It has to be worse for them, and never the end of the silo.
  inside: { trips: 'never' }, // nobody ever goes to another silo
  blind: { guard: false }, // never looks at the Gate
  fort: { fort: true, first: ['barracks', 'armory'] }, // goes on building round the Gate when it would hold already, keeps its squads full, has an Armory as soon as they can, and what suits either kind of raiders for two squads
  pretty: { first: NICE, never: USEFUL, guard: false }, // builds what is nice to live near, and nothing to defend it with
  // Odd ones, to see what breaks.
  joyless: { never: NICE },
  noPark: { never: ['park'] },
  noSchool: { never: ['schoolhouse'] },
  onlyHomes: { instead: (g) => { const n = build.floorFor(g.state, 'residences'); if (n) buy(g, build.build(g.state, n, 'residences'), 'residences'); } },
  noisy: { put: (s, type) => build.bestFloors(s, type).sort((a, b) => nearNoise(s, b) - nearNoise(s, a))[0] ?? build.floorFor(s, type) },
  dearest: { instead: dearest },
  alone: { gate: false }, // they send every group away
  half: { gate: (s, g) => { if (g.seen !== s.group.id) { g.seen = s.group.id; g.yes = !g.yes; } return g.yes; } }, // every second group
  shut: { gate: (s) => reckon(s).people < 150 }, // and nobody after that
  off: { instead: () => {} }, // takes their hands off: whoever is at the Gate goes on again
  changer: { also: change },
  sender: { trips: 'always' },
};
const nearNoise = (s, n) => [n - 1, n + 1].filter((k) => getRoom(s.silo.rooms[k]?.type)?.noisy).length;

/** Do what an answer from src/sim says, and keep what was paid. `opens`: what of it went into opening the floor. */
export function buy(game, a, what) {
  const cost = a?.cost || 0, { cycle } = game.state.clock;
  if (!a?.ok || !game.choose(a)) return false;
  if (cost) game.did?.push({ cycle, what, cost, coils: a.coils || 0, opens: a.opens || 0 });
  return true;
}

// ------------------------------------------------------- the sensible one ---

/** The two places of the first minutes, and the button that says it has been read. */
export function begin(game, put = (s, type) => build.bestFloors(s, type)[0]) {
  for (let card = firstCard(game.state); card; card = firstCard(game.state)) {
    if (card.build) buy(game, build.build(game.state, put(game.state, card.build[0]), card.build[0]), card.build[0]);
    else game.store.dispatch({ type: 'GUIDE_DONE' });
  }
  return game;
}

/** Whoever is at the Gate, at the edge of the screen, or hiding upstairs. They open the doors when there will be enough for all of them to eat and drink. */
function answerThem(game, kind) {
  const s = game.state;
  if (s.group && (kind.gate === false || kind.gate?.(s, game) === false)) buy(game, turnAway(s));
  else {
    if (s.door) buy(game, letIn(s));
    const w = waiting(s);
    if (w?.now && (kind.greedy || canFeed(s) >= Math.min(BAL.people.full, reckon(s).people + w.now))) buy(game, welcome(s));
  }
  if (s.questions.open) { const n = questions.waiting(s).answers.findIndex((a) => a.ok), a = n >= 0 && questions.answer(s, n); if (a?.ok) buy(game, a); }
  for (const f of s.silo.floors) if (f.thief) buy(game, catchThief(s, f.n));
}

const squadsNow = (s) => fights.squads(s).reduce((n, q) => n + q.who.length, 0);
/** The silos worth a visit: whoever still has what we have not, but no friend, the weakest guards first. */
const goals = (s) => known(s).filter((x) => !x.taken && x.stance !== 'friend' && has(s, x.id)).sort((a, b) => a.guard - b.guard);
// Coils are worth scrap to somebody who has to choose: this much.
const COIL = 100, worth = (a) => a.cost + (a.coils || 0) * COIL;
const all = (s, type) => Object.values(s.silo.rooms).filter((x) => x.type === type);
/** One of them is being built, or their floor is being opened. */
const soon = (s, type) => all(s, type).some((x) => isBusy(s, x)) || s.silo.digging?.to === type;
/** All the beds there would be once every one of these Homes has grown as far as these places let it. */
const bedsWith = (s, rooms) => rooms.reduce((n, h) => n + (h.type === 'residences' ? bedsAt(h.type, staysAt(rooms, h.floor, s.clock.cycle)) : 0), 0);
/** The floor for one more of a kind: where the most beds come of it, or else the one Build offers. */
function floorFor(s, type, kind = {}) {
  if (kind.put) return kind.put(s, type);
  const last = build.floorFor(s, type);
  if (last && s.silo.rooms[last]) return last; // in place of something else, or they would be stuck
  const free = emptyFloors(s), rooms = Object.values(s.silo.rooms), list = free.length ? free : s.silo.digging ? [] : [build.nextFloor(s)].filter(Boolean);
  return build.bestFloors(s, type).concat(list).filter((n, i, l) => list.includes(n) && l.indexOf(n) === i).map((n) => ({ n, beds: bedsWith(s, [...rooms, { type, floor: n, rank: 1 }]) })).sort((a, b) => b.beds - a.beds)[0]?.n ?? null;
}
/** One more of a kind, as an answer, or null. */
const more = (s, type, kind) => { const n = floorFor(s, type, kind); return n ? { ...build.build(s, n, type), what: type } : null; };
/** Of these the one that is the cheapest to make better, as an answer, or null. */
const better = (s, list) => list.filter((x) => inUse(s, x) && x.type !== 'airlock' && x.type !== 'residences').map((x) => ({ ...build.raise(s, x.floor), what: `better ${x.type}`, room: x })).filter((a) => a.ok || a.short).sort((a, b) => worth(a) - worth(b))[0] || null;

/** What they want now, the most pressing first: [{much, a: the answer, what}]. From 2 up they save for it. */
function wishes(s, kind) {
  const r = reckon(s), rooms = Object.values(s.silo.rooms), out = [], g = s.group, will = r.people + Math.max(8 + r.people * 0.04, g ? g.people.length : 0);
  const not = (type) => kind.never?.includes(type), want = (much, a) => { if (a && (a.ok || a.short)) out.push({ much, a, what: a.what }); };
  const makes = (x, rank) => fullMakes(s, x.type, rank);
  /** The best there is for the scrap, of these: whatever `each` says an answer is worth. With a red bar nobody waits for a coil while something else can be paid. */
  const best = (much, list, each) => { const l = list.filter((a) => a && (a.ok || a.short) && each(a) > 0).sort((a, b) => (much >= 4 && !!b.ok - !!a.ok) || each(b) / (worth(b) + 20) - each(a) / (worth(a) + 20)); want(much, l[0]); return l; };
  const ranks = (list) => (kind.ranks === 'late' && build.nextFloor(s) ? [] : list);
  // What people cannot do without, with enough to spare for whoever comes next.
  for (const [id, type, need] of [['food', 'hydroponics', will * 1.1], ['water', 'water_reclaimer', will * 1.1], ['power', 'generator_hall', r.power.used + 5]]) {
    if (r[id].could >= need || soon(s, type)) continue;
    const list = [not(type) ? null : more(s, type, kind), ...ranks(all(s, type)).map((x) => better(s, [x]))], short = r[id].could < r[id].used;
    best(short ? 4 : 3, list, (a) => (a.room ? makes(a.room, a.room.rank + 1) - makes(a.room, a.room.rank) : fullMakes(s, type)));
  }
  if (!all(s, 'recycling').length && !soon(s, 'recycling')) want(5, more(s, 'recycling', kind));
  // Nobody watches people stand about.
  const idle = r.idle - 3 - r.workers * 0.03;
  if (idle > 0 && !soon(s, 'recycling')) best(2.5, [more(s, 'recycling', kind), ...ranks(all(s, 'recycling')).map((x) => better(s, [x]))], (a) => (a.room ? makes(a.room, a.room.rank + 1) - makes(a.room, a.room.rank) : fullMakes(s, 'recycling')));
  if (kind.guard !== false && !not('barracks') && build.isOpenTo(s, 'barracks') && !soon(s, 'barracks') && all(s, 'barracks').length < (r.people > 60 ? 2 : 1)) want(2.4, more(s, 'barracks', kind));
  for (const type of kind.first || []) if (build.isOpenTo(s, type) && all(s, type).length + soon(s, type) < (kind.many || 1)) want(2.2, more(s, type, kind));
  // Beds: a nice place that is missing, one that reaches further, or one more floor of Homes, whichever gives the most for the scrap.
  const now = bedsWith(s, rooms), is = (a) => bedsWith(s, a.room ? rooms.map((x) => (x === a.room ? { ...x, rank: x.rank + 1 } : x)) : [...rooms, { type: a.what, floor: a.actions[0] ? a.actions.find((x) => x.floor)?.floor : floorFor(s, a.what, kind), rank: 1 }]) - now;
  if (r.beds < Math.min(BAL.people.full + 12, r.people * 1.06 + 6) && now - r.beds < 16) best(2.3, [...NICE, 'residences'].filter((t) => !not(t) && build.isOpenTo(s, t) && !soon(s, t)).map((t) => more(s, t, kind)).concat(ranks(rooms.filter((x) => getRoom(x.type).nice)).map((x) => better(s, [x]))), is).slice(1, 3).forEach((a) => want(1.9, a));
  for (const type of CHOICES) if (!not(type) && build.isOpenTo(s, type) && !all(s, type).length && !soon(s, type)) want(1.8, more(s, type, kind));
  // A better place waits for people who went to School: then more children should live near one.
  if (!not('schoolhouse') && build.isOpenTo(s, 'schoolhouse') && !soon(s, 'schoolhouse') && rooms.some((x) => build.raise(s, x.floor).lacks)) best(2, [more(s, 'schoolhouse', kind), ...ranks(all(s, 'schoolhouse')).map((x) => better(s, [x]))], (a) => build.wouldReach(s, a.room?.floor ?? floorFor(s, 'schoolhouse', kind), 'schoolhouse', { rank: (a.room?.rank ?? 0) + 1 }).near);
  // And with no floor left it goes in place of something there is enough of, near Homes that have none.
  if (!not('schoolhouse') && r.educated.have < r.educated.need * 1.1 && !build.nextFloor(s) && !emptyFloors(s).length && !soon(s, 'schoolhouse')) { const n = build.spareFloor(s, 'schoolhouse'); if (n) want(2, { ...build.build(s, n, 'schoolhouse'), what: 'schoolhouse' }); }
  // Somebody they know has something they want, and all of them together would not win there.
  if (kind.trips !== 'never' && kind.guard !== false && squadsNow(s) < BAL.fight.most && !soon(s, 'barracks') && goals(s).length && !goals(s).some((x) => oddsAt(s, fights.squads(s).map((q) => q.id), x.id).share >= BAL.fight.words.likely)) want(1.7, more(s, 'barracks', kind));
  return out.sort((a, b) => b.much - a.much);
}

/** One thing bought. False when there is nothing more to buy, or they are saving up. `least`: only what is wanted as much as this. */
function spend(game, kind, least = 0) {
  const s = game.state, { scrap } = s.stores;
  let first = null;
  if (kind.ranks === 'first' && !least) { const up = better(s, Object.values(s.silo.rooms)); if (up?.ok && buy(game, up, up.what)) return true; }
  for (const { much, a, what } of wishes(s, kind)) {
    if (much < least) break;
    first ||= much >= 2 ? a : null;
    if (much < 2 && first && scrap - a.cost < first.cost * 0.6) continue; // they are saving for something
    if (buy(game, a, what)) return true;
  }
  if (least) return false;
  // Nothing they are short of: then whatever is cheapest to make better, as long as what they save for is not put off by it.
  const income = reckon(s).scrap, spare = first ? Math.max(first.cost, 2 * Math.max(300, income)) : 0;
  if (kind.ranks !== 'never' && !(kind.ranks === 'late' && build.nextFloor(s))) { const up = better(s, Object.values(s.silo.rooms)); if (up?.ok && scrap - up.cost >= spare && buy(game, up, up.what)) return true; }
  if (kind.ranks === 'late') { const a = more(s, 'recycling', kind); if (!first && a && buy(game, a, 'recycling')) return true; }
  if (scrap > 2 * BAL.workshop.night + income && s.stores.coils < 8 && buy(game, night(s), 'night')) return true;
  return false;
}

/** Two floors that change places when more Homes would grow for it. */
function arrange(game) {
  const s = game.state, two = s.stores.scrap >= 60 && build.bestSwap(s);
  return !!two && buy(game, build.swap(s, two.floor, two.with), 'swap');
}

/** What the door and what stands beside it would add against either kind, with door `step` and these things beside it. */
const gateAdds = (s, step, spots) => gate.adds({ ...s, silo: { ...s.silo, rooms: { ...s.silo.rooms, 1: { ...s.silo.rooms[1], rank: step } } }, gate: { spots } }).reduce((n, x) => n + x.n, 0);
const SUITS = { many: 'turret', tough: 'trap' }, ARMS = ['magnetic', 'autoguns', 'rifles'], thing = (what) => ({ what, ready: 0, broken: false });
/** What goes on the next empty spot: what suits whoever is on their way, else one of each before a second of anything. */
const nextThing = (s, has) => { const c = s.raids.coming; return (c && !has.includes(SUITS[kindOf(c.enemy)]) && SUITS[kindOf(c.enemy)]) || ['turret', 'trap', 'bags'].find((w) => !has.includes(w)) || 'turret'; };

/**
 * What would make the Gate stronger, what helps most for its scrap first:
 * [{what, a: the answer, adds, cost}]. A door is worth what it adds with the
 * new spots beside it filled, and costs that too. Whoever is in a Barracks would
 * have made scrap for days, unless they have nothing to do now.
 */
function stronger(s, fort = false) {
  const list = fights.squadsHome(s), spots = s.gate.spots, open = gate.spotsOpen(s), { step, next } = gate.door(s), now = gateAdds(s, step, spots), out = [], add = (what, a, adds, cost = a.cost) => { if ((a.ok || a.short) && adds > 0) out.push({ what, a, adds, cost }); };
  const full = (n) => spots.reduce((l, x, i) => [...l, x || (i < n ? thing(nextThing(s, l.filter(Boolean).map((y) => y.what))) : null)], []), empty = (n) => spots.filter((x, i) => i < n && !x).length;
  const at = spots.findIndex((x, i) => i < open && !x), free = nextThing(s, spots.filter(Boolean).map((x) => x.what));
  if (at >= 0) add(free, gate.put(s, at, free), gateAdds(s, step, spots.map((x, i) => (i === at ? thing(free) : x))) - now);
  if (next) { const n = BAL.gate.spots[step]; add('door', gate.better(s), gateAdds(s, step + 1, full(n)) - now, next.cost + empty(n) * BAL.gate.spot[step]); }
  const bare = list.filter((q) => !q.gun).length, many = (l) => l.reduce((n, q) => n + q.who.length, 0) / Math.max(1, l.length), gun = ARMS.find((x) => gear.kinds(s).includes(x));
  if (bare && gun) add(gun, gear.make(s, gun), many(list.filter((q) => !q.gun)) * (BAL.gear[gun].many + BAL.gear[gun].tough) / 2);
  const wear = list.length > 1 && !s.sets.bag ? 'bag' : 'armor', without = list.filter((q) => !q.wear);
  if (without.length) add(wear, gear.make(s, wear), many(without) * (wear === 'bag' ? 0.5 : BAL.gear.armor.adds));
  if (fort) for (const set of ['magnetic', 'autoguns']) if (gear.kinds(s).includes(set) && s.sets[set] < 2) add(set, gear.make(s, set), BAL.fight.most / 2);
  const home = Object.values(s.silo.rooms).filter((x) => x.type === 'barracks'), r = reckon(s);
  if (home.reduce((n, x) => n + placesIn(x), 0) < BAL.fight.most && !soon(s, 'barracks') && !home.some((x) => x.staff.length < placesIn(x) - 1)) {
    const work = (k) => (r.idle >= k ? 0 : k * getRoom('recycling').each * 8), one = more(s, 'barracks', {}), up = better(s, home);
    if (one) add('barracks', one, BAL.work.many[0] * 2.5, one.cost + work(BAL.work.many[0]));
    if (up) { const k = BAL.work.many[up.room.rank] - BAL.work.many[up.room.rank - 1]; add(up.what, up, k * 2.5, worth(up) + work(k)); }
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
    const best = { many: 'autoguns', tough: 'magnetic' }[kindOf(s.raids.coming.enemy)];
    for (const q of squads().slice(0, kind.fort ? 2 : 1)) if (q.gun !== best && gear.free(s, best)) buy(game, gear.give(s, q.id, best));
  }
  if (kind.guard === false || !squads().length) return false;
  if (kind.fort) fill(s).forEach((a) => game.choose(a));
  for (let i = 0; i < 6; i++) {
    const { share } = gate.hold(s), { likely, sure } = BAL.fight.words;
    if (share >= sure && !kind.fort) return false;
    const { what, a } = stronger(s, kind.fort)[0] || {}, most = s.stores.scrap * (share < likely ? 1 : kind.fort ? 0.7 : 0.4);
    if (!a) return false;
    if (a.cost > most || !buy(game, a, what)) return (kind.fort || share < likely) && s.raids.count > 0; // and the scrap is kept for it
  }
  return false;
}

/** The best of those who make scrap or do nothing, sent to a Barracks that is not full, as long as there is room for them in a fight. */
function fill(s) {
  const home = Object.values(s.silo.rooms).filter((x) => x.type === 'barracks' && inUse(s, x)), gaps = home.flatMap((x) => Array(placesIn(x) - x.staff.length).fill(x.id)), full = BAL.fight.most - home.reduce((n, x) => n + x.staff.length, 0);
  const who = Object.values(s.people).filter((p) => !p.pin && (p.room == null || s.silo.rooms[p.room].type === 'recycling') && gaps.length && place(s, p.id, gaps[0]).ok).sort((a, b) => starsAt(b, 'barracks') - starsAt(a, 'barracks'));
  return gaps.slice(0, Math.max(0, full)).map((id, i) => who[i] && place(s, who[i].id, id)).filter(Boolean);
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
  if (name === 'none' || name === 'off') return; // and nobody comes in
  answerThem(game, kind);
  for (const r of Object.values(s.silo.rooms)) if (r.wrecked) buy(game, build.mend(s, r.floor), 'mend');
  buy(game, gate.mendAll(s), 'mend');
  if (kind.instead) { kind.instead(game); return; }
  kind.also?.(game);
  const saving = defend(game, kind);
  for (let i = 0; i < 8 && spend(game, kind, saving ? 2.5 : 0); i++);
  if (!kind.put && s.clock.shift < 2) arrange(game); // it takes the longest
  friends(game, kind);
  sendOut(game, kind);
}

// --------------------------------------------------------------- the odd ones ---

const dice = (game) => new Rng(game.state.meta.seed * 977 + game.state.clock.cycle);
/** Anything, anywhere, now and then, and sometimes a better one; and half the time, something for a red bar. */
function anything(game) {
  const s = game.state, rng = dice(game), red = mostWanted(s), rooms = Object.values(s.silo.rooms);
  const type = red?.level === 'short' && rng.chance(0.5) ? red.build[0] : rng.pick(CHOICES.filter((t) => build.isOpenTo(s, t))), n = rng.pick(emptyFloors(s)) ?? build.floorFor(s, type);
  if (rng.chance(0.3)) buy(game, build.raise(s, rng.pick(rooms).floor), 'better');
  else if (n) buy(game, build.build(s, n, type), type);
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
    if (!to || !h.afford || said.has(what)) return;
    said.add(what);
    const a = to === 'swap' ? build.swap(s, floor, other) : to === 'build' ? build.build(s, floor, type || 'recycling') : to === 'gear' ? handOut(s, h.goes.set) : to === 'world' ? send(s, fights.squadsHome(s).map((q) => q.id), { silo: h.goes.silo }) : to !== 'level' ? null : h.id === 'night' ? night(s) : h.id === 'mend' ? (floor === 1 ? gate.mendAll(s) : build.mend(s, floor)) : h.id === 'door' ? atGate(s, h) : build.raise(s, floor);
    if (!a || !buy(game, a, h.id)) return;
  }
}
/** Whatever costs the most of what can be paid for. */
function dearest(game) {
  const s = game.state, n = build.floorFor(s, 'park'), list = [...Object.values(s.silo.rooms).map((r) => [`better ${r.type}`, build.raise(s, r.floor)]), ...(n ? CHOICES.map((t) => [t, build.build(s, n, t)]) : [])];
  const [what, a] = list.filter(([, x]) => x.ok).sort((x, y) => y[1].cost - x[1].cost)[0] || [];
  if (a) buy(game, a, what);
}
/** One floor a day turned into something else. */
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
const top = (rank) => (s) => Object.values(s.silo.rooms).some((x) => x.type !== 'residences' && x.rank >= rank);
const NEWS = {
  'Canteen': (s) => s.met.cafeteria, 'Homes grow': (s) => Object.values(s.silo.rooms).some((x) => x.type === 'residences' && x.rank > 1), 'a coil': (s) => s.met.coil, 'Barracks': (s) => s.met.barracks, 'Market': (s) => s.met.market, 'School': (s) => s.met.schoolhouse, 'Music hall': (s) => s.met.music_hall,
  'Armory': (s) => s.met.armory, 'Clinic': (s) => s.met.clinic, 'Workshop': (s) => s.met.workshop, 'Radio Room': (s) => s.met.radio_room, 'level 3': top(3), 'level 4': top(4), 'level 5': top(5), 'Sheriff': (s) => s.met.sheriff,
  'a thing beside the door': (s) => s.gate.spots.some(Boolean), 'raiders are heard of': (s) => s.raids.coming, 'first raid': (s) => s.raids.count > 0, 'World': (s) => s.met.world,
  'first trip': (s) => s.trips.some((t) => t.silo) || s.stats.trips, 'first treasure': (s) => Object.keys(s.won).length, 'people from a silo': (s) => s.group?.silo, 'Take': (s) => s.met.take, 'a silo is yours': (s) => known(s).some((x) => x.taken),
  'Steel door': (s) => gate.door(s).step > 1, 'Heavy door': (s) => s.won.heavy, 'Blast door': (s) => s.won.blast, 'creatures': (s) => s.raids.coming && !s.raids.coming.from && !getEnemy(s.raids.coming.enemy).human,
  'raiders get in': (s) => s.raids.count > s.raids.won, 'somebody famous': (s) => LEGENDS.some((l) => isMet(s, l)), 'a question': (s) => s.questions.last, 'somebody died of old age': (s) => s.stats.aged, 'thief': (s) => s.silo.floors.some((f) => f.thief),
};
const GOES = { mend: 'mending', present: 'presents', swap: 'places', night: 'coils' }, GATE = ['turret', 'trap', 'bags', 'watch', 'door', 'rifles', 'magnetic', 'autoguns', 'armor', 'bag', 'train'];
/** What something they bought was for: 'better', 'Gate', 'mending', 'presents', 'coils' or 'places'. */
export const wasFor = (what) => GOES[what] || (/^better/.test(what) ? 'better' : GATE.includes(what) ? 'Gate' : 'places');

/**
 * One silo in numbers. By day: `people`, `mood`, the share who are `happy`,
 * the `scrap` they make, the share in `bed`, and the rest at `work`. The lowest
 * mood after the first days, what was bought, the longest wait for something to
 * buy, the scrap lying about, in days of making it, and `risk`: how likely each
 * raid was to get in, and `raids`: [{day, risk, won, hurt, dead, who, people}].
 * `silo`, by day: what has been built, what is in it and where the coils came from.
 * `first`: the day of each new thing; `won`: of each treasure. `see` says
 * something about the silo after each part, and `seen` is all of it.
 */
export function measure(seed, kind, days, see = null, { difficulty = 'standard' } = {}) {
  const P = TIME.cyclesPerDay, game = newSilo({ seed, difficulty }), out = { seed, people: {}, mood: {}, happy: {}, scrap: {}, bed: {}, low: 100, heap: [], risk: [], raids: [], trips: [], short: {}, seen: [], first: {}, silo: {}, red: [] };
  play(game, days, kind, (s, parts) => {
    if (see) out.seen.push(see(s));
    for (const [name, is] of Object.entries(NEWS)) if (!out.first[name] && is(s)) out.first[name] = s.clock.day;
    if (parts % P) return;
    const d = parts / P, r = reckon(s);
    out.people[d] = r.people; out.mood[d] = moodOf(s).value; out.happy[d] = comforts(s).happy / r.people; out.scrap[d] = r.scrap; out.bed[d] = Object.values(s.people).filter((p) => p.hurt).length / r.people;
    if (d > 12) out.low = Math.min(out.low, out.mood[d]); // this one sees to food, water and the Gate before the first nice place
    out.heap.push(s.stores.scrap / Math.max(1, r.scrap));
    for (const n of needs(s)) if (n.level === 'short') { out.short[n.id] = (out.short[n.id] || 0) + 1 / days; if (d > 1) out.red.push({ day: d, id: n.id, after: s.raids.count ? d - (s.raids.next - BAL.raids.every) : null, wrecked: Object.values(s.silo.rooms).filter((x) => x.wrecked).length }); }
    out.silo[d] = census(s, game);
  }, (_, x) => {
    const { fight: f, odds, res } = x, s = game.state, it = { day: s.clock.day, risk: 1 - odds.chance, won: res.won, hurt: res.hurt.length, dead: res.dead.length, who: f.enemy.id, from: f.from, fought: f.who.length, people: Object.keys(s.people).length, us: Math.round(odds.us), them: odds.them };
    if (f.where === 'door') { out.risk.push(it.risk); out.raids.push(it); } else if (f.where === 'silo') out.trips.push(it);
  });
  const when = [0, ...game.did.map((d) => d.cycle), game.state.clock.cycle], waits = when.slice(1).map((c, i) => ({ days: (c - when[i]) / P, at: when[i] / P }));
  return { ...out, won: { ...game.state.won }, did: game.did, state: game.state, gap: Math.max(...waits.map((w) => w.days)), waits };
}

/** How far a silo has come: floors, places by level, beds, coils, who went to School, and what all of it has cost. */
export function census(s, game = null) {
  const r = reckon(s), rooms = Object.values(s.silo.rooms), homes = rooms.filter((x) => x.type === 'residences'), places = rooms.filter((x) => !['residences', 'airlock'].includes(x.type)), did = game?.did || [], sum = (l, f) => l.reduce((n, x) => n + f(x), 0);
  return {
    floors: s.silo.floors.filter((f) => f.open).length, steps: [1, 2, 3, 4, 5].map((k) => places.filter((x) => x.rank === k).length), homes: homes.length, home: sum(homes, (h) => h.rank) / Math.max(1, homes.length), beds: r.beds,
    coils: s.stores.coils, spent: sum(did, (x) => x.coils), scrap: Math.floor(s.stores.scrap), paid: sum(did, (x) => x.cost), bought: did.length, children: r.children, old: r.old, aged: s.stats.aged, born: s.stats.families, educated: r.educated, idle: r.idle,
    makes: { food: Math.round(r.food.could), water: Math.round(r.water.could), power: Math.round(r.power.could), used: r.power.used }, kinds: rooms.reduce((o, x) => ({ ...o, [x.type]: [...(o[x.type] || []), x.rank] }), {}),
  };
}
