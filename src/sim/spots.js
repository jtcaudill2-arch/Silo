/**
 * spots.js: how people find work. Nobody has to be told.
 *
 * Somebody with nothing to do takes the best open job at once. And in each part
 * of the day a few of those who have one change it, for one of these, in order:
 *   1  power, water and food, until there is enough for everybody (and then not a few, but all it takes)
 *   2  the first Barracks, places people go to that have not enough hands to open,
 *      and the other Barracks while the squads are weaker than the next raid
 *   3  somebody in the wrong trade goes where they are good, or changes places
 *   4  where there is plenty of food, water or power, whoever can be spared leaves
 *   5  a legend goes to the place of their story, once there is one, and stays
 * Never moved: anybody the player placed, children, the hurt, people outside,
 * and the squads once raiders have been seen.
 */
import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { reckon, placesIn, inUse, starsAt, shareOf, enough } from './reckon.js';
import { everybody, canWork, freePeople, legendHere } from './people.js';
import { getLegend } from '../data/legends.js';
import { addsTo, best } from './fights.js';
import { adds } from './gate.js';
import { nextRaid } from './raids.js';

const M = BAL.moving, sum = (list) => list.reduce((n, x) => n + x, 0);
/** What nobody can do without, and what it makes. */
export const NEEDED = { generator_hall: 'power', water_reclaimer: 'water', hydroponics: 'food', orchard: 'food' };
/** Where the rest go, the most use first. */
const ORDER = { recycling: 3, barracks: 2.5, radio_room: 2 };

/** Places that are shut without enough hands. */
const closes = (x) => getRoom(x.type).jobs === 'few';

/** Who works where, on paper: everything below moves names about on it and nothing else. */
export class Board {
  constructor(state) {
    this.state = state;
    const r = reckon(state);
    this.rooms = Object.values(state.silo.rooms).filter((x) => placesIn(x) && inUse(state, x)).sort((a, b) => a.floor - b.floor);
    this.crew = new Map(this.rooms.map((x) => [x.id, x.staff.map((id) => state.people[id]).filter(Boolean)]));
    this.at = new Map();
    for (const x of this.rooms) for (const p of this.crew.get(x.id)) this.at.set(p.id, x);
    this.need = { power: r.power.used * M.spare, water: r.water.used * M.spare, food: r.food.used * M.spare };
    this.used = { power: r.power.used, water: r.water.used, food: r.food.used };
    this.made = { power: r.power.made, water: 0, food: 0 };
    // Counted as if every level had power: a dark Farm does not need more people.
    for (const x of this.rooms) if (x.type !== 'generator_hall' && NEEDED[x.type]) this.made[NEEDED[x.type]] += this.crew.get(x.id).filter(canWork).reduce((n, p) => n + this.share(x, p), 0);
    this.raid = !!state.raids.coming;
    this.door = this.rooms.find((x) => x.type === 'barracks'); // the first Barracks, which is always kept full
    this.short = nextRaid(state) * BAL.needs.safe - adds(state).reduce((n, x) => n + x.n, 0); // what the squads have to be worth
    this.spare = null;
    this.moves = new Map(); // person id -> where they were
  }
  /** What somebody adds there. The Stoker does something for every Generator with anybody in it, so that comes and goes with the only one. */
  share(x, p) { return shareOf(this.state, x, p) + (x.type === 'generator_hall' && legendHere(this.state, 'stoker') && this.crew.get(x.id).every((q) => q === p) ? BAL.legends.stoke : 0); }
  /** What somebody adds to the squad in Barracks `x`, with what it carries. */
  fights(p, x) { return addsTo(this.state, x.id, p); }
  /** How much stronger the squads at home are than they have to be, as at the Gate: the best people of all of them, as many as there is room for. */
  get guard() {
    if (this.spare != null) return this.spare;
    const all = this.rooms.filter((x) => x.type === 'barracks').map((x) => [x, this.crew.get(x.id)]).filter(([, who]) => !who.some((p) => p.out)).flatMap(([x, who]) => who.map((p) => this.fights(p, x)));
    return (this.spare = sum(best(all, (n) => n)) - this.short);
  }
  /** How many there are at home to meet raiders. No more than BAL.fight.most of them fight. */
  squads() { return this.rooms.filter((x) => x.type === 'barracks').flatMap((x) => this.crew.get(x.id)).filter((p) => !p.out).length; }
  /** The Stoker at a Generator: that is where they are looked for. */
  athome(p, x = this.at.get(p.id)) { return !!p.legend && !!x && getLegend(p.legend)?.place === x.type; }
  stays(p) { return p.pin || this.athome(p) || p.out || !canWork(p) || (this.raid && this.at.get(p.id)?.type === 'barracks'); }
  gap(x) { return placesIn(x) - this.crew.get(x.id).length; }
  leave(p) {
    const x = this.at.get(p.id);
    if (!this.moves.has(p.id)) this.moves.set(p.id, x?.id ?? null);
    if (!x) return;
    this.crew.set(x.id, this.crew.get(x.id).filter((q) => q !== p));
    this.at.delete(p.id);
    if (NEEDED[x.type]) this.made[NEEDED[x.type]] -= this.share(x, p);
    if (x.type === 'barracks') this.spare = null;
  }
  go(p, x) { this.leave(p); this.crew.get(x.id).push(p); this.at.set(p.id, x); if (NEEDED[x.type]) this.made[NEEDED[x.type]] += this.share(x, p); if (x.type === 'barracks') this.spare = null; }
  swap(p, q) { const to = this.at.get(q.id), was = this.at.get(p.id); this.leave(q); this.go(p, to); if (was) this.go(q, was); }

  /** Would it be missed there? A little under one hand is worth more than no hand at all. */
  spared(p) {
    const x = this.at.get(p.id);
    if (!x) return true;
    if (NEEDED[x.type]) return this.made[NEEDED[x.type]] - this.share(x, p) >= this.need[NEEDED[x.type]];
    const n = this.crew.get(x.id).length;
    if (closes(x)) return !enough(x, n) || enough(x, n - 1);
    // Whoever leaves a squad that needs them would only be called back.
    return x.type !== 'barracks' || (x !== this.door && n > 4 && this.guard >= this.fights(p, x));
  }
  /** How much somebody would rather be called to `type` than stay: their stars there, less those where they are. */
  suits(p, type) { return starsAt(p, type) - (this.at.has(p.id) ? starsAt(p, this.at.get(p.id).type) : 0); }
  /** The best person to call to a level of this kind. `must`: from anywhere, if nobody can be spared. `who`: only one of these. */
  call(x, must = false, who = everybody(this.state)) {
    let best = null, most = -Infinity;
    for (const p of who) {
      if (this.stays(p) || this.at.get(p.id) === x) continue;
      const from = this.at.get(p.id);
      if (from && !this.spared(p) && !(must && !NEEDED[from.type])) continue;
      const n = (from ? 0 : 20) + (from && !this.spared(p) ? -30 : 0) + this.suits(p, x.type) * 4 - (from ? ORDER[from.type] || 0 : 0) + p.id * -1e-4;
      if (n > most) { most = n; best = p; }
    }
    return best;
  }
}

/** What is short, or would be: the levels where one more pair of hands is needed most, or null. */
function shortNow(b, more = b.need) {
  for (const type of Object.keys(NEEDED)) {
    if (b.made[NEEDED[type]] >= more[NEEDED[type]]) continue;
    const x = b.rooms.filter((y) => y.type === type && b.gap(y) > 0).sort((y, z) => z.rank - y.rank || b.crew.get(z.id).length - b.crew.get(y.id).length)[0];
    if (x) return x;
  }
  return null;
}

/** The best open job for somebody with nothing to do, or null. */
export function jobFor(b, p) {
  let best = null, most = -Infinity;
  const short = shortNow(b);
  for (const x of b.rooms) {
    if (b.gap(x) <= 0) continue;
    const needed = NEEDED[x.type], n = b.crew.get(x.id).length, closed = closes(x) && !enough(x, n);
    const points = (x === short ? 100 : needed && b.made[needed] >= b.need[needed] ? -10 : 0)
      + (closed ? 25 : 0) + (x.type === 'barracks' && n < placesIn(x) / 2 ? 12 : 0) + starsAt(p, x.type) * 6 + (ORDER[x.type] || 0) - x.floor * 0.01 + (b.athome(p, x) ? 15 : 0);
    if (points > most) { most = points; best = x; }
  }
  return best;
}

const actionsFor = (b) => {
  const out = [], went = [...b.moves].map(([id, from]) => ({ who: id, from, to: b.at.get(id)?.id ?? null })).filter((m) => m.from !== m.to);
  for (const m of went) if (m.from != null) out.push({ type: 'UNPLACE', who: m.who });
  for (const m of went) if (m.to != null) out.push({ type: 'PLACE', who: m.who, room: m.to });
  return { actions: out, moves: went };
};

/** Everybody with nothing to do takes a job, as far as there are any, a legend first. */
export function settle(state) {
  const free = freePeople(state);
  if (!free.length) return [];
  const b = new Board(state);
  for (const p of free.sort((x, y) => !!y.legend - !!x.legend || y.stars - x.stars || x.id - y.id)) { const x = jobFor(b, p); if (x) b.go(p, x); }
  return actionsFor(b).actions;
}

/** A few people change jobs, at most `n` of them. {actions, moves} */
export function changeJobs(state, b = new Board(state), n = M.jobs[0] + Math.floor(everybody(state).length * M.jobs[1])) {
  const call = (x, must) => { const p = (must || n > 0) && b.call(x, must); if (!p) return false; b.go(p, x); n--; return true; };

  // Short today: all hands, however many. A little short: whoever can be spared.
  for (let x = shortNow(b, b.used); x && call(x, true);) x = shortNow(b, b.used);
  for (let x = shortNow(b); x && call(x);) x = shortNow(b);
  if (b.door) while (b.gap(b.door) > 0 && call(b.door));
  for (const x of b.rooms) if (closes(x)) while (!enough(x, b.crew.get(x.id).length) && call(x));
  for (const x of b.rooms) if (x.type === 'barracks') while (b.guard < 0 && b.squads() < BAL.fight.most && b.gap(x) > 0 && call(x));

  // The wrong trade: an open job in the right one, or somebody to change places with.
  const wrong = everybody(state).filter((p) => !b.stays(p) && b.at.has(p.id) && !starsAt(p, b.at.get(p.id).type)).sort((p, q) => q.stars - p.stars || p.id - q.id);
  for (const p of wrong) {
    if (n <= 0) break;
    const from = b.at.get(p.id);
    if (starsAt(p, from.type)) continue;
    const mine = b.rooms.filter((x) => getRoom(x.type).talent === p.talent);
    const open = mine.find((x) => b.gap(x) > 0 && !(NEEDED[x.type] && b.made[NEEDED[x.type]] >= b.need[NEEDED[x.type]]));
    if (open && b.spared(p)) { b.go(p, open); n--; continue; }
    let q = null, most = 0;
    for (const x of mine) for (const o of b.crew.get(x.id)) {
      if (b.stays(o)) continue;
      const gain = starsAt(p, x.type) - starsAt(o, x.type) + starsAt(o, from.type);
      if (gain >= (starsAt(o, x.type) ? M.swapFor : 1) && gain > most) { most = gain; q = o; }
    }
    if (q) { b.swap(p, q); n -= 2; }
  }

  // Plenty of something, and open jobs elsewhere.
  for (const [type, key] of Object.entries(NEEDED)) {
    for (const x of b.rooms.filter((y) => y.type === type).reverse()) for (const p of [...b.crew.get(x.id)].sort((q, o) => starsAt(q, type) - starsAt(o, type))) {
      if (n <= 0 || b.made[key] - b.share(x, p) < b.used[key] * M.plenty || b.stays(p)) continue;
      const to = b.rooms.filter((y) => !NEEDED[y.type] && b.gap(y) > 0).sort((y, z) => starsAt(p, z.type) - starsAt(p, y.type) || (ORDER[z.type] || 0) - (ORDER[y.type] || 0))[0];
      if (to) { b.go(p, to); n--; }
    }
  }

  // A legend, to the place of their story: an open job there, or somebody to change places with.
  for (const p of everybody(state).filter((x) => x.legend && getLegend(x.legend)?.place && b.at.has(x.id) && !b.stays(x))) {
    if (n <= 0) break;
    const there = b.rooms.filter((x) => b.athome(p, x)), open = there.find((x) => b.gap(x) > 0), q = there.flatMap((x) => b.crew.get(x.id)).find((o) => !o.legend && !b.stays(o));
    if (open && b.spared(p)) { b.go(p, open); n--; } else if (q) { b.swap(p, q); n -= 2; }
  }
  const out = actionsFor(b);
  return out.moves.length ? out : null;
}

/** Send somebody to a level, in place of whoever does least if it is full. They stay there until the player says otherwise. */
export function place(state, who, id) {
  const p = state.people[who], room = state.silo.rooms[id], no = (why) => ({ ok: false, cost: 0, why, actions: [] });
  if (!p || !room) return no('Not here.');
  if (!canWork(p)) return no(p.hurt ? `${p.firstName} is hurt.` : p.out ? `${p.firstName} is outside.` : `${p.firstName} is too young to work.`);
  if (!placesIn(room)) return no('Nobody works here.');
  if (!inUse(state, room)) return no('It is not ready yet.');
  const out = room.staff.filter((x) => x !== who).length >= placesIn(room) ? weakest(state, room) : null;
  if (out && state.people[out.id].out) return no('Everybody in it is outside.');
  return { ok: true, cost: 0, why: '', instead: out, actions: [...(out ? [{ type: 'UNPLACE', who: out.id }] : []), { type: 'PLACE', who, room: room.id, pin: true }] };
}
/** Whoever the player has put somewhere may go where they like again. */
export const unpin = (state, who) => ({ ok: !!state.people[who]?.pin, cost: 0, why: '', actions: [{ type: 'PERSON', id: who, patch: { pin: false } }] });
export const pinned = (state) => everybody(state).filter((p) => p.pin);

const weakest = (state, room) => room.staff.map((id) => state.people[id]).filter((p) => p && !p.out)
  .sort((a, b) => !!a.pin - !!b.pin || starsAt(a, room.type) - starsAt(b, room.type) || b.id - a.id)[0] || null;
