/**
 * spots.js: how people find work. Nobody has to be told.
 *
 * Somebody with nothing to do takes the best open job at once. And in each part
 * of the day a few of those who have one change it, for one of these, in order:
 *   1  power, water and food, until there is enough for everybody (and then not a few, but all it takes)
 *   2  the Scrapyards, until a few work there (BAL.moving.scrap), from the squads too while they are more than four
 *   3  people who went to School, to a place of the third level or better that has too few of them: two in each such place first, then what the fourth level asks for, and the fifth
 *   4  the first Barracks, places people go to that have not enough hands to open,
 *      and the other Barracks while the squads are weaker than the next raid
 *   5  somebody in the wrong trade goes where they are good, or changes places
 *   6  where there is plenty of food, water or power, whoever can be spared leaves
 *   7  a legend goes to the place of their story, once there is one, and stays
 * And a place that is made better has its new people in the same moment: staffed().
 * Never moved: anybody the player placed, children, the old, the hurt, people outside,
 * and the squads once raiders have been seen.
 */
import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { reckon, placesIn, jobsAt, crewOf, inUse, isBusy, starsAt, shareOf, worksAs, fame, enough, educatedFor } from './reckon.js';
import { everybody, canWork, isOld, freePeople } from './people.js';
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
  /** `better`: {id, rank}, as if that place had been made so good already. */
  constructor(state, better = null) {
    this.state = state;
    const r = reckon(state);
    this.as = r.as; // the level each works at today. Whoever moves on paper changes that only from the next part of the day on
    this.rooms = Object.values(state.silo.rooms).filter((x) => placesIn(x) && inUse(state, x)).map((x) => (x.id === better?.id ? { ...x, rank: better.rank } : x)).sort((a, b) => a.floor - b.floor);
    this.crew = new Map(this.rooms.map((x) => [x.id, x.staff.map((id) => state.people[id]).filter(Boolean)]));
    this.at = new Map();
    for (const x of this.rooms) for (const p of this.crew.get(x.id)) this.at.set(p.id, x);
    this.need = { power: r.power.used * M.spare, water: r.water.used * M.spare, food: r.food.used * M.spare };
    this.used = { power: r.power.used, water: r.water.used, food: r.food.used };
    this.made = { power: r.power.made, water: 0, food: 0 };
    // Counted as if every floor had power: a dark Farm does not need more people.
    for (const x of this.rooms) if (x.type !== 'generator_hall' && NEEDED[x.type]) this.made[NEEDED[x.type]] += this.crew.get(x.id).filter(canWork).reduce((n, p) => n + this.share(x, p), 0);
    this.raid = !!state.raids.coming;
    this.door = this.rooms.find((x) => x.type === 'barracks'); // the first Barracks, which is always kept full
    this.spare = null;
    this.moves = new Map(); // person id -> where they were
  }
  /** What somebody adds there. The Stoker does something for every Generator with anybody in it, so that comes and goes with the only one. */
  share(x, p) { return shareOf(this.state, x, p, this.as.get(x.id)) + (this.crew.get(x.id).every((q) => q === p) ? fame(this.state, x.type) : 0); }
  /** What somebody adds to the squad in Barracks `x`, with what it carries. */
  fights(p, x) { return addsTo(this.state, x.id, p); }
  /** What the squads have to be worth. */
  get short() { return (this.raiders ??= nextRaid(this.state) * BAL.needs.safe - adds(this.state).reduce((n, x) => n + x.n, 0)); }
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
  /** The Scrapyard that needs somebody, while there are too few in all of them together, or undefined. */
  get yard() { return this.yards() < M.scrap ? this.rooms.filter((x) => x.type === 'recycling' && this.gap(x) > 0).sort((x, y) => y.rank - x.rank)[0] : undefined; }
  /** How many work in them. */
  yards() { return sum(this.rooms.filter((x) => x.type === 'recycling').map((x) => this.crew.get(x.id).length)); }
  /** How many of those at work in it went to School. */
  educated(x) { return this.crew.get(x.id).filter((p) => p.educated).length; }
  /** One of them, where they are needed. */
  keeps(p) { const x = p.educated && this.at.get(p.id); return !!x && this.educated(x) <= educatedFor(x.type, x.rank); }
  leave(p) {
    const x = this.at.get(p.id);
    if (!this.moves.has(p.id)) this.moves.set(p.id, x?.id ?? null);
    if (!x) return;
    this.crew.set(x.id, this.crew.get(x.id).filter((q) => q !== p));
    this.at.delete(p.id);
    if (NEEDED[x.type]) this.made[NEEDED[x.type]] -= this.share(x, p);
    if (x.type === 'barracks') this.spare = null;
  }
  go(p, x) { this.leave(p); this.crew.set(x.id, [...this.crew.get(x.id), p]); this.at.set(p.id, x); if (NEEDED[x.type]) this.made[NEEDED[x.type]] += this.share(x, p); if (x.type === 'barracks') this.spare = null; }
  /** As it is now, and as it was then. */
  copy() { return { crew: new Map(this.crew), at: new Map(this.at), moves: new Map(this.moves), made: { ...this.made }, spare: this.spare }; }
  back({ crew, at, moves, made, spare }) { Object.assign(this, { crew, at, moves, made, spare }); }
  swap(p, q) { const to = this.at.get(q.id), was = this.at.get(p.id); this.leave(q); this.go(p, to); if (was) this.go(q, was); }

  /** Would it be missed there? A little under one hand is worth more than no hand at all. */
  spared(p) {
    const x = this.at.get(p.id);
    if (!x) return true;
    if (this.keeps(p)) return false;
    if (NEEDED[x.type]) return this.made[NEEDED[x.type]] - this.share(x, p) >= this.need[NEEDED[x.type]];
    const n = this.crew.get(x.id).length;
    if (x.type === 'recycling') return this.yards() > M.scrap || (!!this.door && this.squads() < 4);
    if (closes(x)) return !enough(x, n) || enough(x, n - 1);
    // Whoever leaves a squad that needs them would only be called back.
    return x.type !== 'barracks' || (x !== this.door && n > 4 && this.guard >= this.fights(p, x));
  }
  /** How much somebody would rather be called to `type` than stay: their stars there, less those where they are. */
  suits(p, type) { return starsAt(p, type) - (this.at.has(p.id) ? starsAt(p, this.at.get(p.id).type) : 0); }
  /** The best person to call to a place of this kind. `must`: from anywhere, if nobody can be spared. `who`: only one of these. */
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

/** What is short, or would be: the place where one more pair of hands is needed most, or null. */
function shortNow(b, more = b.need) {
  for (const type of Object.keys(NEEDED)) {
    if (b.made[NEEDED[type]] >= more[NEEDED[type]]) continue;
    const x = b.rooms.filter((y) => y.type === type && b.gap(y) > 0).sort((y, z) => z.rank - y.rank || b.crew.get(z.id).length - b.crew.get(y.id).length)[0];
    if (x) return x;
  }
  return null;
}

/** The best open job for somebody with nothing to do, or null. `not`: anywhere but there. */
export function jobFor(b, p, not = null) {
  let best = null, most = -Infinity;
  const short = shortNow(b), yard = b.yard;
  for (const x of b.rooms) {
    if (b.gap(x) <= 0 || x === not) continue;
    const needed = NEEDED[x.type], n = b.crew.get(x.id).length, closed = closes(x) && !enough(x, n);
    const points = (x === short ? 100 : x === yard ? 50 : needed && b.made[needed] >= b.need[needed] ? -10 : 0)
      + (closed ? 25 : 0) + (p.educated && b.educated(x) < educatedFor(x.type, x.rank) ? 30 : 0) + (x.type === 'barracks' && n < placesIn(x) / 2 ? 12 : 0) + starsAt(p, x.type) * 6 + (ORDER[x.type] || 0) - x.floor * 0.01 + (b.athome(p, x) ? 15 : 0);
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

/** How many of those with nothing to do could go anywhere. Whoever will be wanted in what is being built now is not free: they would only leave again within the day. */
export const toSpare = (state) => Math.max(0, freePeople(state).length - [...Object.values(state.silo.rooms).filter((x) => isBusy(state, x)).map((x) => x.type), state.silo.digging?.to].filter(Boolean).reduce((n, type) => n + jobsAt(type), 0));
/** Whoever has nothing to do, a legend first. */
const inLine = (state) => freePeople(state).sort((x, y) => !!y.legend - !!x.legend || y.stars - x.stars || x.id - y.id);
/** Everybody with nothing to do takes a job, as far as there are any and they can be spared. Food, water and power do not wait. */
export function settle(state) {
  const free = inLine(state);
  if (!free.length) return [];
  const b = new Board(state);
  let spare = toSpare(state);
  for (const p of free) { const x = jobFor(b, p); if (x && (NEEDED[x.type] || spare-- > 0)) b.go(p, x); }
  return actionsFor(b).actions;
}

/**
 * Who is at work in a place from the moment it is at level `rank`, while nobody
 * is at work on it: whoever was, whoever can be spared of those with nothing to do, those who went to School as far
 * as it asks for them and they are not missed where they are, and in a Barracks
 * whoever can be spared anywhere, or a better one would do nothing for the Gate
 * before tomorrow. {crew, moves: [{who, from, to}], actions}
 */
export function staffed(state, room, rank) {
  const free = inLine(state).sort((q, o) => starsAt(o, room.type) - starsAt(q, room.type)).slice(0, toSpare(state)), crew = crewOf(state, room);
  if (!jobsAt(room.type) || (!free.length && room.type !== 'barracks' && crew.filter((p) => p.educated).length >= educatedFor(room.type, rank))) return { crew, moves: [], actions: [] };
  const b = new Board(state, { id: room.id, rank }), x = b.rooms.find((y) => y.id === room.id);
  if (!x) return { crew, moves: [], actions: [] };
  for (const p of free) if (b.gap(x) > 0) b.go(p, x);
  school(b, Infinity, [x]);
  if (x.type === 'barracks') for (let p; b.gap(x) > 0 && (p = b.call(x));) b.go(p, x);
  return { crew: b.crew.get(x.id).filter(canWork), ...actionsFor(b) };
}

/**
 * Those who went to School go where the best places lack them, if they would not
 * be missed, or change places with somebody there who did not: never where that
 * would make less than the practised hands do who are there. What is left of `n`.
 * `only`: no other places than these.
 */
function school(b, n, only = b.rooms) {
  const all = only.filter((x) => educatedFor(x.type, x.rank)).sort((x, y) => !!NEEDED[y.type] - !!NEEDED[x.type] || x.floor - y.floor);
  // Whoever comes instead may be new to it: what nobody can do without must still be enough.
  const does = (q, other) => { const at = b.at.get(q.id), what = at && NEEDED[at.type]; return !what || b.made[what] - b.share(at, q) + b.share(at, other) >= b.need[what]; };
  const makes = (x) => { const who = b.crew.get(x.id).filter(canWork), as = worksAs(b.state, x, x.rank, who); return who.reduce((k, p) => k + shareOf(b.state, x, p, as), 0); };
  /** Somebody for `x`, and who would leave it for them: false where there is a place free. Or null. */
  const next = (x) => {
    const can = everybody(b.state).filter((q) => q.educated && b.at.get(q.id) !== x && !b.stays(q) && !b.keeps(q)).sort((q, o) => b.suits(o, x.type) - b.suits(q, x.type) || q.id - o.id);
    const free = b.gap(x) > 0 && can.find((q) => b.spared(q)), other = !free && b.crew.get(x.id).filter((q) => !q.educated && !b.stays(q)).sort((q, o) => starsAt(q, x.type) - starsAt(o, x.type) || o.id - q.id)[0], p = free || (other && can.find((q) => does(q, other)));
    return p ? { p, other } : null;
  };
  for (const want of [...new Set(BAL.work.educated)].filter(Boolean)) for (const x of all) {
    if (n <= 0 || educatedFor(x.type, x.rank) < want || b.educated(x) >= want) continue;
    const was = b.copy(), made = getRoom(x.type).each ? makes(x) : 0;
    let left = n;
    for (let y; b.educated(x) < want && (y = next(x));) {
      if (y.other) b.swap(y.p, y.other); else b.go(y.p, x);
      left -= y.other ? 2 : 1;
      if (left <= 0 && !made) break;
    }
    if (made && makes(x) < made) { b.back(was); continue; }
    n = left;
  }
  return n;
}

/** A few people change jobs, at most `n` of them. {actions, moves} */
export function changeJobs(state, b = new Board(state), n = M.jobs[0] + Math.floor(everybody(state).length * M.jobs[1])) {
  const call = (x, must) => { const p = (must || n > 0) && b.call(x, must); if (!p) return false; b.go(p, x); n--; return true; };

  // Short today: all hands, however many. A little short: whoever can be spared.
  for (let x = shortNow(b, b.used); x && call(x, true);) x = shortNow(b, b.used);
  for (let x = shortNow(b); x && call(x);) x = shortNow(b);
  const canLeave = (p) => { const x = b.at.get(p.id); return !x || (x.type === 'barracks' ? b.squads() > 4 : x.type !== 'recycling' && b.spared(p)); };
  for (let x = b.yard; x && n > 0; x = b.yard) { const p = b.call(x, true, everybody(state).filter(canLeave)); if (!p) break; b.go(p, x); n--; }
  n = school(b, n);
  if (b.door) while (b.gap(b.door) > 0 && call(b.door));
  for (const x of b.rooms) if (closes(x)) while (!enough(x, b.crew.get(x.id).length) && call(x));
  for (const x of b.rooms) if (x.type === 'barracks') while (b.guard < 0 && b.squads() < BAL.fight.most && b.gap(x) > 0 && call(x));

  // The wrong trade: an open job in the right one, or somebody to change places with.
  const wrong = everybody(state).filter((p) => !b.stays(p) && !b.keeps(p) && b.at.has(p.id) && !starsAt(p, b.at.get(p.id).type)).sort((p, q) => q.stars - p.stars || p.id - q.id);
  for (const p of wrong) {
    if (n <= 0) break;
    const from = b.at.get(p.id);
    if (starsAt(p, from.type)) continue;
    const mine = b.rooms.filter((x) => getRoom(x.type).talent === p.talent);
    const open = mine.find((x) => b.gap(x) > 0 && !(NEEDED[x.type] && b.made[NEEDED[x.type]] >= b.need[NEEDED[x.type]]));
    if (open && b.spared(p)) { b.go(p, open); n--; continue; }
    let q = null, most = 0;
    for (const x of mine) for (const o of b.crew.get(x.id)) {
      if (b.stays(o) || b.keeps(o)) continue;
      const gain = starsAt(p, x.type) - starsAt(o, x.type) + starsAt(o, from.type);
      if (gain >= (starsAt(o, x.type) ? M.swapFor : 1) && gain > most) { most = gain; q = o; }
    }
    if (q) { b.swap(p, q); n -= 2; }
  }

  // Plenty of something, and open jobs elsewhere.
  for (const [type, key] of Object.entries(NEEDED)) {
    for (const x of b.rooms.filter((y) => y.type === type).reverse()) for (const p of [...b.crew.get(x.id)].sort((q, o) => starsAt(q, type) - starsAt(o, type))) {
      if (n <= 0 || b.made[key] - b.share(x, p) < b.used[key] * M.plenty || b.stays(p) || b.keeps(p)) continue;
      const to = b.rooms.filter((y) => !NEEDED[y.type] && b.gap(y) > 0).sort((y, z) => starsAt(p, z.type) - starsAt(p, y.type) || (ORDER[z.type] || 0) - (ORDER[y.type] || 0))[0];
      if (to) { b.go(p, to); n--; }
    }
  }

  // A legend, to the place of their story: an open job there, or somebody to change places with.
  for (const p of everybody(state).filter((x) => x.legend && getLegend(x.legend)?.place && b.at.has(x.id) && !b.stays(x))) {
    if (n <= 0) break;
    const there = b.rooms.filter((x) => b.athome(p, x)), open = there.find((x) => b.gap(x) > 0), q = there.flatMap((x) => b.crew.get(x.id)).find((o) => !o.legend && !b.stays(o) && !b.keeps(o));
    if (open && b.spared(p)) { b.go(p, open); n--; } else if (q) { b.swap(p, q); n -= 2; }
  }
  const out = actionsFor(b);
  return out.moves.length ? out : null;
}

/** Send somebody to a place, in place of whoever does least if it is full. They stay there until the player says otherwise. */
export function place(state, who, id) {
  const p = state.people[who], room = state.silo.rooms[id], no = (why) => ({ ok: false, cost: 0, why, actions: [] });
  if (!p || !room) return no('Not here.');
  if (!canWork(p)) return no(p.hurt ? `${p.firstName} is hurt.` : p.out ? `${p.firstName} is outside.` : isOld(p) ? `${p.firstName} has worked enough, and rests now.` : `${p.firstName} is too young to work.`);
  if (!placesIn(room)) return no('Nobody works here.');
  if (!inUse(state, room)) return no('It is not ready yet.');
  const out = room.staff.filter((x) => x !== who).length >= placesIn(room) ? weakest(state, room) : null;
  if (out && state.people[out.id].out) return no('Everybody in it is outside.');
  return { ok: true, cost: 0, why: '', instead: out, actions: [...(out ? [{ type: 'UNPLACE', who: out.id }] : []), { type: 'PLACE', who, room: room.id, pin: true }] };
}
/** Whoever the player has put somewhere may go where they like again. */
export const unpin = (state, who) => ({ ok: !!state.people[who]?.pin, cost: 0, why: '', actions: [{ type: 'PERSON', id: who, patch: { pin: false } }] });
export const pinned = (state) => everybody(state).filter((p) => p.pin && !isOld(p));

const weakest = (state, room) => room.staff.map((id) => state.people[id]).filter((p) => p && !p.out)
  .sort((a, b) => !!a.pin - !!b.pin || starsAt(a, room.type) - starsAt(b, room.type) || b.id - a.id)[0] || null;
