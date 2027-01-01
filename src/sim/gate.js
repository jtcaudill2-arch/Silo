/**
 * gate.js: the door on level 1, what stands beside it, and whether it would hold.
 *
 *   door(state)            {step: 1..4, name, line, next, needs}
 *                          next: {step, name, line, cost} once it can be bought, or null
 *                          needs: the treasure the one after this still wants, or null. No screen says so
 *   spotsOpen(state)       how many spots there are beside this door
 *   spotsOf(state, day)    [{n, open, what, next, building, broken}], always three, for screens and pictures; as it is, or as it will be on a later day
 *                          what: what stands there, also while something else is made that is to take its place in the morning, and that is `next`
 *                          building: nothing stood there, and `what` is not there until the morning
 *   spotPrice(state, n)    scrap for something on spot n. The first of all is free, and stays free while one changes one's mind about it
 *   put(state, n, what)    something on spot n, or null to clear it: {ok, cost, why, short, actions}. Whatever was ordered for it and is not there yet is taken back first
 *   takeBack(state, n, old)  that order was not meant: the scrap is back, and what stood there, or the order before it, `old`: the same answer
 *   better(state)          the next door: {ok, cost, why, short, actions, next}
 *   adds(state, kind, day) what the door and all of that add against 'many' or 'tough', or on average, now or on the evening of `day`: [{n, text, what}]
 *   mendAll(state)         every wrecked level and broken spot: {ok, cost, why, short, actions, floors, spots, brings}
 *                          brings: what comes back with it, in one or two sentences, for whoever wonders what the scrap is for
 *   hold(state, raid)      THE answer for the Gate, the same everywhere: {share: 0..1 for the bar, tone, words, why}
 *                          why: [{n, text}], at most four, the biggest first; n above 0 helps us, below 0 helps them
 *   asks(state, raid)      what that is the answer to, as one title everywhere: "Raiders from Hollis, this evening", "With everybody home", "With everybody up again", "If raiders came now"
 *   inBed(state)           what is said below it while fighters lie in bed: "Nine of your fighters are in bed, and up again tomorrow.", or ''
 *   asked(state)           both in one line, for the pages that open from it: Why, and what would help
 *   quiet(state)           the line below it while nobody is on the way
 *   nothing(state)         raiders are coming, and nothing that can still be done would help
 *   atWorst(state)         and what comes of it if they do get in
 *   whatHelps, carryOut    what would make it better, and doing it: helps.js
 *   notice(state)          how many days ahead raiders are seen: 0 or 1
 *   standing(state, what, day)  how many of one thing are there and working
 */
import { BAL } from '../config/balance.js';
import { DOORS, SPOTS } from '../data/treasures.js';
import { kindOf } from '../data/enemies.js';
import { getRoom, theRoom } from '../data/rooms.js';
import { getLegend, legendName } from '../data/legends.js';
import { roomOn, reckon } from './reckon.js';
import { answer, mendCost } from './build.js';
import { legendHere, everybody, named } from './people.js';
import { doorStrength, winChance, told, against, squads, NOBODY, upper } from './fights.js';
import { word } from './film.js';
import { usual, isFirst, warning } from './raids.js';

export { whatHelps, carryOut } from './helps.js';

const G = BAL.gate;
const step = (state) => Math.max(1, Math.min(DOORS.length - 1, roomOn(state, 1)?.rank || 1));

export function door(state) {
  const n = step(state), next = DOORS[n + 1] || null, wants = G.opens[n], needs = wants && !state.won[wants] ? wants : null;
  return { step: n, name: DOORS[n].name, line: DOORS[n].line, next: next && !needs ? { step: next.step, name: next.name, line: next.line, cost: G.price[n] } : null, needs };
}
/** The next door. It is there at once. */
export function better(state) {
  const { next } = door(state);
  if (!next) return answer(state, 0, 'There is nothing better to be had.', []);
  return answer(state, next.cost, '', [{ type: 'ROOM', id: '1', patch: { rank: next.step } }], { next });
}

// ------------------------------------------------------- what stands beside it ---

export const spotsOpen = (state) => G.spots[step(state) - 1];
/** An order that is not there yet: {what, ready, was: what stands there until then, or null, worn: and that is broken, paid: scrap}. In a silo from before, the last three are missing. */
const due = (x, day) => !!x && x.ready > day;
export const spotsOf = (state, day = state.clock.day) => state.gate.spots.map((x, n) => {
  const later = due(x, day), was = later && !x.worn && SPOTS[x.was] ? x.was : null;
  return { n, open: n < spotsOpen(state), what: was || x?.what || null, next: was ? x.what : null, building: later && !was, broken: !!x?.broken };
});
export const standing = (state, what, day) => spotsOf(state, day).filter((x) => x.open && x.what === what && !x.building && !x.broken).length;
export const notice = (state) => (standing(state, 'watch') ? G.notice : 0);

export const spotPrice = (state, n = null) => { const x = state.gate.spots[n]; return !state.met.spot || (due(x, state.clock.day) && x.paid === 0) ? 0 : G.spot[step(state) - 1]; };
/** Something else costs as much as something new, and stands there the next morning. Until then what is there stays. */
export function put(state, n, what) {
  const x = spotsOf(state)[n], order = due(state.gate.spots[n], state.clock.day) ? state.gate.spots[n] : null, had = order?.paid || 0, price = spotPrice(state, n), cost = what ? Math.max(0, price - had) : 0, no = (why) => answer(state, cost, why, []);
  if (!x?.open) return no('There is no room for it beside this door.');
  if (!what) return order ? takeBack(state, n) : x.what ? answer(state, 0, '', [{ type: 'SPOT', spot: n, thing: null }]) : no('There is nothing there.');
  if (!SPOTS[what]) return no('Not here.');
  if (x.next === what || (x.building && x.what === what)) return no('It will be ready in the morning.');
  if (x.what === what && !x.broken) return x.next ? takeBack(state, n) : no('It stands there already.');
  const { was, worn } = order || { was: x.what, worn: x.broken };
  return answer(state, cost, '', [{ type: 'SPOT', spot: n, thing: { what, ready: state.clock.day + G.ready, was: was || null, ...(worn ? { worn } : {}), paid: had + cost } }]);
}
/** `old`: another order, in place of which this one was given. `undone`: it was the free one, which is still to be had then. */
export function takeBack(state, n, old = null) {
  const x = state.gate.spots[n], { day } = state.clock, had = due(old, day) ? old : null, back = (x?.paid || 0) - (had?.paid || 0);
  if (!due(x, day)) return answer(state, 0, 'It stands there already.', []);
  return answer(state, 0, '', [...(back ? [{ type: 'STORES', add: { scrap: back } }] : []), { type: 'SPOT', spot: n, thing: had || (SPOTS[x.was] ? { what: x.was, ready: 0, broken: !!x.worn } : null), ...(x.paid === 0 && !had ? { undone: true } : {}) }], { back });
}

export function adds(state, kind = null, day = undefined) {
  const out = [], n = step(state), add = (k, text, what) => { if (k) out.push({ n: Math.round(k), text, what }); };
  const good = (right) => (kind ? (kind === right ? G.right : G.wrong)[n - 1] : (G.right[n - 1] + G.wrong[n - 1]) / 2);
  add(G.door[n - 1], DOORS[n].name, 'door');
  add(standing(state, 'turret', day) * good('many'), SPOTS.turret.name, 'turret');
  add(standing(state, 'trap', day) * good('tough'), SPOTS.trap.name, 'trap');
  add(standing(state, 'bags', day) * G.bags[n - 1], SPOTS.bags.name, 'bags');
  add(standing(state, 'watch', day) * G.watch[n - 1], SPOTS.watch.name, 'watch');
  if (legendHere(state, 'wall')) add(BAL.legends.door, legendName(getLegend('wall')), 'wall');
  return out;
}

export function mendAll(state) {
  const rooms = Object.values(state.silo.rooms).filter((r) => r.wrecked), spots = spotsOf(state).filter((x) => x.broken).map((x) => x.n), floors = rooms.map((r) => r.floor);
  const cost = rooms.reduce((n, r) => n + mendCost(r), 0) + spots.length * Math.round(G.spot[step(state) - 1] * G.mend);
  return answer(state, cost, floors.length || spots.length ? '' : 'There is nothing broken.', [{ type: 'MENDED', floors, spots }], { floors, spots, brings: brings(state, rooms, spots) });
}
/** "The Market and the Cinema open again, and 9 people go back to work. The Homes by the Scrapyard will be noisy again." */
function brings(state, rooms, spots) {
  const last = new Set(rooms.map((r) => r.id)), n = everybody(state).filter((p) => last.has(p.last)).length, many = rooms.length > 1 || (rooms[0] && getRoom(rooms[0].type).many), out = [];
  const back = n ? `${n === 1 ? 'one person goes' : `${n} people go`} back to work` : '';
  if (rooms.length) out.push(`${upper(named(rooms.map(theRoom), 3))} ${many ? 'open' : 'opens'} again${back ? `, and ${back}` : ''}.`);
  if (spots.length) { const things = spots.map((k) => SPOTS[spotsOf(state)[k].what]); out.push(`The ${named(things.map((x) => x.name), 3)} ${things.length > 1 || things[0].many ? 'work' : 'works'} again.`); }
  // Quiet is all that was good about it, and mending ends that: better said here than as beds that go away.
  if (rooms.some((r) => getRoom(r.type).noisy)) {
    const then = reckon({ ...state, rev: null, silo: { ...state.silo, rooms: { ...state.silo.rooms, ...Object.fromEntries(rooms.map((r) => [r.id, { ...r, wrecked: false }])) } } }), was = reckon(state);
    const loud = rooms.filter((r) => getRoom(r.type).noisy && then.homes.some((h) => then.rough.has(h.id) && !was.rough.has(h.id) && Math.abs(h.floor - r.floor) <= BAL.reach.noise));
    if (loud.length) out.push(`The Homes beside ${named(loud.map(theRoom), 2)} will be noisy again.`);
  }
  return out.slice(0, 2).join(' ');
}

// ------------------------------------------------------------- would it hold ---

/**
 * Whoever is out there and home again before raiders can come is counted, whoever
 * is up from bed by then, and what is ready beside the door by then: it would be
 * wrong to say that they get in. `from` is for helps.js: the squads who would be
 * there, if it is not those.
 */
export function hold(state, raid = state.raids.coming, from = undefined) {
  const them = raid ? raid.strength : usual(state, from), by = Math.max(state.clock.day, raid ? raid.day : state.raids.next ?? Infinity), side = (kind) => doorStrength(state, kind, by, from), chance = (us, k = 1) => winChance(us.who.length ? us.strength : 0, them * k);
  const foes = raid ? against('door', raid.enemy, raid.from, them) : { n: -Math.round(them), text: 'Raiders, as they usually are' }, say = (k, us) => told(k, 'door', us.who.length ? [...us.parts, foes] : [{ ...foes, text: NOBODY }]);
  if (raid) { const us = side(kindOf(raid.enemy)); return say(chance(us), us); }
  // Before anybody knows who comes it is the middle of all who may: either kind, and some more or some fewer than usual. So the bar is only full when none of them would get in.
  const { spread } = BAL.raids, all = [side('many'), side('tough')].flatMap((us) => (isFirst(state) ? [1] : [1 - spread, 1, 1 + spread]).map((k) => chance(us, k)));
  return say(all.reduce((n, k) => n + k, 0) / all.length, side(null));
}

const hurtFighters = (state) => everybody(state).filter((p) => p.hurt && state.silo.rooms[p.last]?.type === 'barracks');
/** With squads outside, or fighters in bed, the answer is about the day they are back: it says so. */
export function asks(state, raid = state.raids.coming) {
  if (raid) { const { who, when } = warning(state, raid); return `${who}, ${when}`; }
  const back = [squads(state).some((s) => s.away) && 'home', hurtFighters(state).length && 'up again'].filter(Boolean);
  return back.length ? `With everybody ${back.join(' and ')}` : 'If raiders came now';
}
/** How many of them, and until when. Without it nothing on the page would say why it is not about now. */
export function inBed(state) {
  const days = hurtFighters(state).map((p) => Math.ceil(p.hurt)), n = days.length, last = Math.max(...days);
  return n ? `${upper(word(n))} of your fighters ${n === 1 ? 'is' : 'are'} in bed, and ${days.some((d) => d < last) ? 'all ' : ''}up again ${last === 1 ? 'tomorrow' : `in ${last} days`}.` : '';
}
export const asked = (state) => [`${asks(state)}.`, inBed(state)].filter(Boolean).join(' ');
/** The first ones of all, and the first after the update, wreck nothing and nobody dies: the bar counts on that, so it is said. */
export const quiet = (state) => (isFirst(state) ? `The ${state.raids.count ? 'next' : 'first'} ones only want scrap.` : 'Nobody is on the way.');
export const atWorst = (state) => (isFirst(state) ? 'They only want scrap.' : 'What they wreck can be mended.');
export const nothing = (state) => `There is nothing more you can do before then. ${atWorst(state)}`;
