/**
 * hands.js: how far food, water and power go with the people there are.
 *
 * An empty job is worth something only if there is somebody to take it. So this
 * counts what is made now, and what those would add who go there by themselves
 * when it is needed (spots.js): whoever has nothing to do, and whoever can be
 * spared where they are. Nobody is counted twice, and nobody as better at it
 * than anybody is, so there is always at least as much as it says.
 */
import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { reckon, roomOn, isBusy, isNear, jobsAt, toOpen } from './reckon.js';
import { everybody, canWork } from './people.js';
import { Board, NEEDED, jobFor, changeJobs } from './spots.js';

const KEYS = ['food', 'water', 'power'];
/** Everybody who could be sent to one of the three: nobody leaves one of them for another. */
const others = (b) => new Set(everybody(b.state).filter((p) => !b.stays(p) && !NEEDED[b.at.get(p.id)?.type]));
/** The best of them who would not be missed goes to work on level `x`: who it was, or null. */
const send = (b, x, who) => { const p = b.call(x, false, who); if (p) { b.go(p, x); who.delete(p); } return p; };

/** The three, and the open jobs that would make more of them. A level with no power makes nothing, whoever goes there. */
class Hands {
  constructor(state) {
    const r = reckon(state);
    this.b = new Board(state);
    this.can = { food: r.food.made, water: r.water.made, power: r.power.made };
    this.jobs = { food: [], water: [], power: [] };
    for (const x of this.b.rooms) if (NEEDED[x.type] && !r.dark.has(x.id)) this.jobs[NEEDED[x.type]].push(x);
    this.who = others(this.b);
    this.come = 0; // hands of people who are not here yet
  }
  /** One more pair of hands, from here or from outside. False when there is no job for them, or nobody. */
  add(key) {
    const x = this.jobs[key].find((y) => this.b.gap(y) > 0);
    if (!x) return false;
    if (!send(this.b, x, this.who)) {
      if (this.come < 1) return false;
      this.come -= 1;
      this.b.crew.get(x.id).push({ id: null }); // the job is taken
    }
    this.can[key] += this.b.share(x, { stars: 0 });
    return true;
  }
}

const memo = new WeakMap();
const once = (state, key, work) => {
  let had = memo.get(state);
  if (!had || state.rev == null || had.rev !== state.rev) memo.set(state, had = { rev: state.rev });
  return (had[key] ??= work());
};

/** {food, water, power}: how many could eat and drink, and how many levels be lit, by the hands that are here. Whatever is nearest to running short gets them first. */
export const canDo = (state) => once(state, 'can', () => {
  const r = reckon(state), h = new Hands(state), left = new Set(KEYS), share = (key) => h.can[key] / Math.max(1, r[key].used);
  while (left.size) {
    const key = [...left].sort((a, b) => share(a) - share(b))[0];
    if (!h.add(key)) left.delete(key);
  }
  return h.can;
});

/** How many people could live here and still eat and drink. Those who come take open jobs too, as many of them as are old enough. */
export const canFeed = (state) => once(state, 'feed', () => {
  const h = new Hands(state), all = (n) => ['food', 'water'].every((key) => { while (h.can[key] < n) if (!h.add(key)) return false; return true; });
  let n = reckon(state).people;
  if (!all(n)) return Math.floor(Math.min(h.can.food, h.can.water));
  for (; n < BAL.people.full; n++) { h.come += BAL.needs.hands; if (!all(n + 1)) break; }
  return n;
});

/** How many would go to work in one more place of this kind on level `n`, by themselves, once everything that is being built is ready. 0: no level is empty, so it is the next to be opened. Null when nobody has to. */
export function wouldWork(state, type, n) {
  return jobsAt(type) ? once(state, `${type} ${roomOn(state, n) ? n : ''}`, () => workersIn(state, type, n || (state.silo.floors.find((f) => !f.open)?.n ?? 0))) : null; // on any empty level it is the same
}
/** Would they be enough for it to open? */
export const findsHands = (state, type, n) => { const k = wouldWork(state, type, n); return k == null || k >= (getRoom(type).jobs === 'few' ? toOpen(type) : 1); };
function workersIn(state, type, n) {
  const rooms = {}, put = (floor, kind, x = {}) => { rooms[floor] = { staff: [], rank: 1, ...x, id: String(floor), floor, type: kind, busyUntil: 0 }; };
  for (const x of Object.values(state.silo.rooms)) if (isBusy(state, x)) put(x.floor, x.type, x); else rooms[x.id] = x;
  for (const [floor, p] of Object.entries(state.silo.digging?.plans || {})) put(Number(floor), p.to);
  put(n, type);
  const then = { ...state, silo: { ...state.silo, rooms } }, b = new Board(then), x = b.rooms.find((y) => y.floor === n), here = () => b.crew.get(x.id).length;
  for (const p of everybody(then)) if (canWork(p) && !b.at.has(p.id)) { const y = jobFor(b, p); if (y) b.go(p, y); }
  changeJobs(then, b, Infinity);
  // There may be enough of what it makes for now. Then it is whoever would go when there is not, and the open jobs there are already come first. An Orchard is for the Homes near it as well, and does nothing for them while it is shut.
  if (NEEDED[type] && !isNear(type) && !here()) { const who = others(b); for (const y of [...b.rooms.filter((z) => z.type === type && z !== x), x]) while (b.gap(y) > 0 && send(b, y, who)); }
  return here();
}
