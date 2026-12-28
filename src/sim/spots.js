/**
 * spots.js: "Best spots", one press that puts everybody where they do the most
 * good, and where somebody new, or somebody with nothing to do, goes by themselves.
 *
 * Everybody starts where they are, and is moved only for one of these, in order:
 *   1  power, then water, then food, until each makes what is used and a little more
 *   2  the door: the first Barracks is filled, and with raiders on the way the
 *      others too, until we are a match for them
 *   3  one person in every other lit room that has nobody
 *   4  whoever is in the wrong job goes where they are good, the most stars
 *      first, and changes places with whoever is in the way
 *   5  where there is plenty of food, water or power, whoever can be spared goes
 *      to another room of their trade, or changes places with somebody there who
 *      is no good at it
 *   6  whoever is still free takes any empty place, and when there is none, the
 *      place of somebody who does the same work with fewer stars
 * Never moved: anybody the player placed, children, the hurt, people outside or
 * at home, and the squads once raiders have been seen.
 */
import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { reckon, placesIn, inUse, shareOf, starsAt, working } from './reckon.js';
import { everybody, canWork, freePeople } from './people.js';
import { squadsHome, doorStrength } from './fights.js';

const SPOTS = BAL.spots, FIRST = SPOTS.first;
/** What nobody can do without, in the order it is seen to, and what it makes. */
const NEEDED = { generator_hall: 'power', water_reclaimer: 'water', hydroponics: 'food' };
const ONE_EACH = ['recycling', 'clinic', 'radio_room', 'cafeteria', 'laboratory', 'armory', 'sheriffs_office'];
/** Where each trade is most use, once there is enough of what is needed. */
const TRADES = {
  growing: ['cafeteria', 'hydroponics'], machines: ['recycling', 'armory', 'generator_hall', 'water_reclaimer'],
  medicine: ['clinic'], science: ['laboratory', 'radio_room'], fighting: ['barracks', 'sheriffs_office'],
};
/** And anybody at all. */
const ANYWHERE = ['recycling', 'barracks', 'cafeteria', 'laboratory', 'clinic', 'armory', 'radio_room', 'sheriffs_office', 'hydroponics', 'water_reclaimer', 'generator_hall'];

const staffed = (state, r) => getRoom(r.type).crew > 0 && inUse(state, r);

/** Who is where, on paper: everything below moves names about on it and nothing else. */
class Board {
  constructor(state) {
    this.state = state;
    this.now = reckon(state);
    this.raid = state.raids.coming;
    this.rooms = Object.values(state.silo.rooms).filter((r) => staffed(state, r)).sort((a, b) => a.floor - b.floor || a.slot - b.slot);
    this.crew = new Map(this.rooms.map((r) => [r.id, r.staff.map((id) => state.people[id]).filter(Boolean)]));
    this.at = new Map(); // person id -> room
    for (const r of this.rooms) for (const p of this.crew.get(r.id)) this.at.set(p.id, r);
    this.free = everybody(state).filter((p) => canWork(p) && !this.stays(p) && (p.room == null || this.at.has(p.id)));
  }
  typeOf(p) { return this.at.get(p.id)?.type; }
  stays(p) { return p.pin || (this.raid && this.typeOf(p) === 'barracks'); }
  ofType(type) { return this.rooms.filter((r) => r.type === type); }
  gap(r) { return placesIn(r) - this.crew.get(r.id).length; }
  open(type) { return this.ofType(type).find((r) => this.gap(r) > 0); }
  makes(type) { return this.ofType(type).reduce((n, r) => n + working(this.state, r, this.crew.get(r.id).filter(canWork)).all, 0); }
  need(type) { return this.now[NEEDED[type]].used + SPOTS.spare + Math.floor(this.now.people / SPOTS.perPeople); }
  plenty(type) { return !!NEEDED[type] && this.makes(type) > this.need(type) + SPOTS.plenty; }
  /** In no room, or in one that is not what they are good at. */
  wasted(p) { return !starsAt(p, this.typeOf(p) || 'airlock'); }
  /** Nothing anybody needs would run short without them. */
  spared(p) {
    const r = this.at.get(p.id);
    if (!r) return true;
    return NEEDED[r.type] ? this.makes(r.type) - shareOf(this.state, r, p) >= this.need(r.type) : this.crew.get(r.id).length > 1;
  }
  leave(p) { const r = this.at.get(p.id); if (r) this.crew.set(r.id, this.crew.get(r.id).filter((x) => x !== p)); this.at.delete(p.id); }
  go(p, r) { this.leave(p); this.crew.get(r.id).push(p); this.at.set(p.id, r); }
  /** `p` takes the place of `q`, who goes where `p` was. */
  swap(p, q) { const to = this.at.get(q.id), was = this.at.get(p.id); this.leave(q); this.go(p, to); if (was) this.go(q, was); }

  /** The best person for a room of this kind who can come: wasted now, then to be spared, then anybody wasted at all. */
  somebody(type, anybody = true) {
    const best = (list) => list.sort((a, b) => starsAt(b, type) - starsAt(a, type) || this.at.has(a.id) - this.at.has(b.id) || a.stars - b.stars || a.id - b.id)[0];
    const away = this.free.filter((p) => this.typeOf(p) !== type), good = away.filter((p) => starsAt(p, type));
    return best(good.filter((p) => this.wasted(p)))
      || best(good.filter((p) => !this.wasted(p) && this.spared(p)))
      || (anybody && best(away.filter((p) => !starsAt(p, type) && this.wasted(p) && !NEEDED[this.typeOf(p)] && this.spared(p))))
      || null;
  }
  /** Whoever does least in the rooms of this kind, if that is less than `p` would. */
  weakest(type, p) {
    return this.ofType(type).flatMap((r) => this.crew.get(r.id)).filter((q) => !this.stays(q) && canWork(q) && starsAt(q, type) < starsAt(p, type))
      .sort((a, b) => starsAt(a, type) - starsAt(b, type) || b.id - a.id)[0] || null;
  }
}

function plan(state) {
  const b = new Board(state), short = [];
  for (const type of Object.keys(NEEDED)) {
    for (let i = 0; i < b.free.length && b.makes(type) < b.need(type); i++) {
      const open = b.ofType(type).filter((r) => b.gap(r) > 0).sort((x, y) => b.crew.get(y.id).length - b.crew.get(x.id).length)[0];
      const p = b.somebody(type, !!open);
      if (!p) break;
      if (open) { b.go(p, open); continue; }
      const q = b.weakest(type, p);
      if (!q) break;
      b.swap(p, q);
    }
  }
  const home = squadsHome(state), others = home.reduce((n, s) => n - s.strength, doorStrength(state).strength); // the Wall
  const match = () => home.reduce((n, s) => n + BAL.fight.person * b.crew.get(s.id).length + BAL.fight.star * b.crew.get(s.id).reduce((k, p) => k + starsAt(p, 'barracks'), 0), others) >= b.raid.strength * SPOTS.guards;
  b.ofType('barracks').forEach((door, i) => {
    while (b.gap(door) > 0 && (!i || (b.raid && !match()))) { const p = b.somebody('barracks'); if (!p) break; b.go(p, door); }
  });
  for (const type of ONE_EACH) for (const r of b.ofType(type)) {
    if (b.crew.get(r.id).length) continue;
    const p = b.somebody(type);
    if (p) b.go(p, r); else short.push(r.id);
  }
  for (const p of b.free.filter((x) => b.wasted(x)).sort((x, y) => y.stars - x.stars || x.id - y.id)) {
    if (!b.wasted(p)) continue;
    const held = NEEDED[b.typeOf(p)] && !b.spared(p); // only for somebody who takes over from them
    for (const type of TRADES[p.talent]) {
      if (b.plenty(type)) continue;
      const open = !held && b.open(type), q = !open && b.weakest(type, p);
      if (open) { b.go(p, open); break; }
      if (q && (!starsAt(q, type) || p.stars - q.stars >= SPOTS.swapFor)) { b.swap(p, q); break; }
    }
  }
  for (const p of b.free.filter((x) => NEEDED[b.typeOf(x)] && !b.wasted(x)).sort((x, y) => x.stars - y.stars || x.id - y.id)) {
    if (!b.plenty(b.typeOf(p)) || !b.spared(p)) continue;
    const list = TRADES[p.talent].filter((t) => !NEEDED[t]), to = list.map((t) => b.open(t)).find(Boolean);
    if (to) { b.go(p, to); continue; }
    const q = list.map((t) => b.weakest(t, p)).find((x) => x && !starsAt(x, b.typeOf(x))); // or changes places with somebody who has no stars there
    if (q) b.swap(p, q);
  }
  for (const p of b.free.filter((x) => !b.at.has(x.id))) {
    const open = ANYWHERE.filter((t) => b.open(t)), to = b.open(open.find((t) => !b.plenty(t)) || open[0]); // even where there is plenty: core/game.js would send them there anyway
    if (to) b.go(p, to);
  }
  for (const p of b.free.filter((x) => !b.at.has(x.id)).sort((x, y) => y.stars - x.stars || x.id - y.id)) { // nowhere is empty: more stars take the place of fewer
    const q = TRADES[p.talent].map((t) => b.weakest(t, p)).find(Boolean);
    if (q) b.swap(p, q);
  }
  return { moves: movesFrom(b.free, (p) => b.at.get(p.id)?.id ?? null), short };
}

const movesFrom = (list, where) => list.filter((p) => where(p) !== (p.room ?? null)).map((p) => ({ who: p.id, from: p.room ?? null, to: where(p) }));

/** The silo with those people moved, to look at and not to keep. */
function moved(state, moves) {
  const rooms = { ...state.silo.rooms }, people = { ...state.people };
  for (const m of moves) if (m.from != null) rooms[m.from] = { ...rooms[m.from], staff: rooms[m.from].staff.filter((id) => id !== m.who) };
  for (const m of moves) { if (m.to != null) rooms[m.to] = { ...rooms[m.to], staff: [...rooms[m.to].staff, m.who] }; people[m.who] = { ...people[m.who], room: m.to }; }
  return { ...state, rev: undefined, silo: { ...state.silo, rooms }, people };
}
/** Is any one of food, water and power further below nothing than it was? */
const worse = (now, was) => { const [a, b] = [now, was].map(reckon); return [[a.food.net, b.food.net], [a.water.net, b.water.net], [a.spare, b.spare]].some(([n, w]) => n < Math.min(0, w)); };

const memo = new WeakMap();
/**
 * What the button would do: {moves: [{who, from, to}], after, short, worth}.
 *   after  food, water, power and scrap a day once they have moved, and strength at the door, or null
 *   short  lit rooms nobody could be found for
 *   worth  how much better it is, in stars and people put to use
 * It looks again until nobody would move, so a second press never does anything,
 * and it never leaves food, water or power worse off.
 */
export function spotsFor(state) {
  const had = memo.get(state);
  if (had && state.rev != null && had.rev === state.rev) return had.out;
  let now = state, short = [];
  for (let i = 0; i < SPOTS.looks; i++) {
    const p = plan(now);
    short = p.short;
    if (!p.moves.length) break;
    now = moved(now, p.moves);
  }
  let moves = movesFrom(everybody(state), (p) => now.people[p.id].room ?? null);
  if (moves.length && worse(now, state)) moves = [];
  const use = (m, id) => (id == null ? 0 : 2 + starsAt(state.people[m.who], state.silo.rooms[id].type));
  const r = moves.length ? reckon(now) : null;
  const out = { moves, short, after: r && { food: r.food.net, water: r.water.net, power: r.spare, scrap: r.scrap.net, door: doorStrength(now).strength }, worth: moves.reduce((n, m) => n + use(m, m.to) - use(m, m.from), 0) };
  if (state.rev != null) memo.set(state, { rev: state.rev, out });
  return out;
}

/** The press itself: {ok, why, moves, actions}. */
export function bestSpots(state) {
  const { moves } = spotsFor(state);
  const actions = [...moves.filter((m) => m.from != null).map((m) => ({ type: 'UNPLACE', who: m.who })), ...moves.filter((m) => m.to != null).map((m) => ({ type: 'PLACE', who: m.who, room: m.to }))];
  return { ok: moves.length > 0, cost: 0, why: moves.length ? '' : 'Everybody is in their best spot.', moves, actions: [...actions, { type: 'STAT', key: 'spots' }] };
}

/** Everybody back where they were before a press, as far as they still can be. */
export function undoSpots(state, moves) {
  const open = (id) => id == null || (state.silo.rooms[id] && staffed(state, state.silo.rooms[id])); // it may be dark by now, or being changed
  const back = moves.filter((m) => { const p = state.people[m.who]; return p && canWork(p) && (p.room ?? null) === m.to && open(m.from); });
  return {
    ok: back.length > 0, cost: 0, why: back.length ? '' : 'Too much has changed since.', moves: back,
    actions: [...back.filter((m) => m.to != null).map((m) => ({ type: 'UNPLACE', who: m.who })), ...back.filter((m) => m.from != null).map((m) => ({ type: 'PLACE', who: m.who, room: m.from }))],
  };
}

/** The best empty place for one person with nothing to do, or null. Nobody else moves. */
export function spotFor(state, p) {
  const r = reckon(state), low = { generator_hall: r.spare < SPOTS.spare, water_reclaimer: r.water.net < SPOTS.spare, hydroponics: r.food.net < SPOTS.spare };
  const score = (x) => {
    const empty = !x.staff.length, needed = NEEDED[x.type] ? (low[x.type] ? FIRST.short : FIRST.enough) : 0;
    return needed + starsAt(p, x.type) * FIRST.star + (empty ? (x.type === 'barracks' ? FIRST.door : FIRST.empty) : 0) - ANYWHERE.indexOf(x.type) * FIRST.order;
  };
  let best = null, most = -Infinity;
  for (const x of Object.values(state.silo.rooms)) {
    if (!staffed(state, x) || x.staff.length >= placesIn(x) || r.dark.has(x.id)) continue;
    const n = score(x);
    if (n > most) { best = x; most = n; }
  }
  return best;
}

/**
 * Everybody with nothing to do takes the best empty place, one after another,
 * a legend first. When there is none left, a legend takes the place of whoever
 * does the same work with the fewest stars. `run` carries out an action on that
 * same state.
 */
export function settle(state, run) {
  for (const p of freePeople(state).sort((x, y) => !!y.legend - !!x.legend)) {
    const room = spotFor(state, p);
    if (room) { run({ type: 'PLACE', who: p.id, room: room.id }); continue; }
    if (!p.legend) return; // no place is left for anybody
    const b = new Board({ ...state, rev: undefined }), q = TRADES[p.talent].map((t) => b.weakest(t, p)).find(Boolean), to = q && b.at.get(q.id);
    if (!to) continue;
    run({ type: 'UNPLACE', who: q.id });
    run({ type: 'PLACE', who: p.id, room: to.id });
  }
}

/**
 * Who would come over to a dark room if it were lit, with nobody free: people
 * who can be spared, everybody who fits where food, water or power is made and
 * one person anywhere else.
 */
export function comeOver(state, room) {
  const b = new Board({ ...state, rev: undefined }), most = NEEDED[room.type] ? placesIn(room) : 1, out = [];
  const could = b.free.filter((p) => b.at.has(p.id) && b.typeOf(p) !== room.type && (b.wasted(p) || starsAt(p, room.type)));
  could.sort((x, y) => starsAt(y, room.type) - starsAt(x, room.type) || b.wasted(y) - b.wasted(x));
  for (const p of could) {
    if (out.length >= most) break;
    if (!b.spared(p)) continue;
    b.leave(p);
    out.push(p);
  }
  return out;
}
