/**
 * levels26.js: what stands on each level of a silo that had several small rooms
 * on every one. For core/to26.js, which brings the people.
 *
 * A level becomes the one place it mostly was, and is as good as what had been
 * spent on it. Then the living are looked after: power, water, food, beds, a
 * squad and work, for everybody who is there and some who will come. Of every
 * kind of place there was, one is kept. And then the Homes: quiet ones, with
 * somewhere nice near them. It uses no luck, so the same old silo always becomes
 * the same new one.
 */
import { BAL } from '../config/balance.js';
import { getRoom, CHOICES } from '../data/rooms.js';
import { BAL as WAS } from '../old25/config/balance.js';
import { reckon, bedsIn, bedsAt, jobsAt, placesIn, shareOf, starsAt, crewOf, enough, isShort, isNear, niceOf } from '../sim/reckon.js';
import { doorStrength, addsTo } from '../sim/fights.js';
import { nextRaid } from '../sim/raids.js';
import { settle, changeJobs } from '../sim/spots.js';
import { everybody, canWork, isChild } from '../sim/people.js';
import { isOpenTo } from '../sim/build.js';
import { apply } from './reducers.js';
import { arm } from './to27.js';

const C = BAL.carried, LAST = BAL.silo.totalFloors;
const MAKES = { generator_hall: 'power', water_reclaimer: 'water', hydroponics: 'food' };
/** Places people miss least if there are more of them than anybody needs, the highest first. */
const LEAST = { clinic: 6, radio_room: 6, schoolhouse: 5, barracks: 4, residences: 3, cafeteria: 3, recycling: 2 };
/** What makes most difference to the Homes near it. */
export const PLEASANT = ['park', 'cafeteria', 'market'];

/** What an old room counts as now. There is nothing left to put in a Store Room, so it counts as nothing. */
const NOW = { laboratory: 'schoolhouse', armory: 'barracks', sheriffs_office: 'barracks' };
export const nowOf = (type) => { const t = NOW[type] || type; return getRoom(t) && !getRoom(t).fixed ? t : null; };

/** The best rank a silo of this size may have. */
const topRank = (s) => BAL.ranksFrom.filter((n) => s.stats.most >= n).length;
/** What it costs to raise a place to this rank from the first. */
const worth = (type, rank) => getRoom(type).price * BAL.cost.rank.slice(1, rank).reduce((a, b) => a + b, 0);
/** How many bays of the old silo go into a level of this kind. */
const holds = (type, rank) => (type === 'residences' ? bedsAt(type, rank) / WAS.people.bedsPerBay : jobsAt(type, rank) / 2);
const again = (s) => { s.rev = (s.rev || 0) + 1; };

/** What was on every level: Map of level -> {lit: {kind: bays}, dark: {kind: bays}, paid: {kind: scrap}, spent}. */
function look(old) {
  const out = new Map(old.silo.floors.map((f) => [f.n, { lit: {}, dark: {}, paid: {}, spent: 0 }]));
  for (const r of Object.values(old.silo.rooms)) {
    const at = out.get(r.floor), type = nowOf(r.type);
    const paid = r.width * [2, 3].filter((k) => r.rank >= k).reduce((n, k) => n + WAS.cost.rankPerBay[k], 0);
    at.spent += paid;
    if (!type) continue;
    const bays = r.lit ? at.lit : at.dark;
    bays[type] = (bays[type] || 0) + r.width;
    at.paid[type] = (at.paid[type] || 0) + paid;
  }
  return out;
}

export class Levels {
  /** `aim`: for how many people there should be enough of everything. */
  constructor(s, old, aim) {
    Object.assign(this, { s, aim, was: look(old), squads: new Map(), held: [] }); // squads: old Barracks -> the level it has now
    this.spent = [...this.was.values()].map((x) => x.spent); // it goes with a place that moves
    this.bays = {};
    for (const x of this.was.values()) for (const [t, n] of Object.entries(x.lit)) this.bays[t] = (this.bays[t] || 0) + n;
  }

  rooms(type = null) { return Object.values(this.s.silo.rooms).filter((r) => (type ? r.type === type : !getRoom(r.type).fixed)); }
  /** Open levels anything can be done with: not the Gate, and nobody else living there. */
  levels() { return this.s.silo.floors.filter((f) => f.open && !f.lodgers && f.n > 1).map((f) => f.n); }
  empty() { return this.levels().filter((n) => !this.s.silo.rooms[n]); }

  // ------------------------------------------------------------- one level ---

  /** Every level is what it mostly was. The ones there is no doubt about first, and the others what there are fewest of. */
  lay() {
    const lead = (n) => { const [a = 0, b = 0] = Object.values(this.was.get(n).lit).sort((x, y) => y - x); return a - b; };
    for (const n of this.levels().sort((a, b) => lead(b) - lead(a) || a - b)) {
      const { lit, dark, paid } = this.was.get(n), by = (o, a, b) => (o[b] || 0) - (o[a] || 0);
      const type = Object.keys(lit).sort((a, b) => by(lit, a, b) || by(paid, a, b) || by(dark, a, b) || this.rooms(a).length - this.rooms(b).length || CHOICES.indexOf(a) - CHOICES.indexOf(b))[0];
      if (type) this.turn(n, type);
    }
  }

  /** Something else on level `n`, and as good as what was spent there, or as the rooms that were put together. */
  turn(n, type) {
    apply(this.s, [{ type: 'BUILD', floor: n, to: type, paid: 0, until: 0 }, { type: 'BUILT', id: String(n) }]);
    const room = this.s.silo.rooms[n], bays = this.was.get(n).lit[type] || 0, best = topRank(this.s);
    while (room.rank < best && (this.spent[n - 1] >= worth(type, room.rank + 1) * C.near || bays >= Math.floor(holds(type, room.rank + 1)))) room.rank++;
    if (type === 'barracks') arm(this.s);
    again(this.s);
    return room;
  }
  /** Nothing on it any more. */
  clear(n) {
    const { s } = this, id = String(n);
    apply(s, [{ type: 'ROOM', id, patch: { wrecked: true } }]); // everybody out
    for (const p of everybody(s)) if (p.last === id) Object.assign(p, { last: null, pin: false });
    delete s.silo.rooms[n];
    delete s.squads[n];
    again(s);
  }
  /** What had been spent and no level holds now: all of it that the ranks are not worth. */
  back() {
    return this.spent.reduce((sum, spent, i) => { const r = this.s.silo.rooms[i + 1]; return sum + Math.max(0, spent - (r && i ? worth(r.type, r.rank) : 0)); }, 0);
  }

  // ----------------------------------------------------- enough for the living ---

  /** What one level could make with every job in it taken, and with power. */
  could(r) {
    const crew = crewOf(this.s, r), plain = { stars: 1, talent: getRoom(r.type).talent };
    return crew.reduce((n, p) => n + shareOf(this.s, r, p), 0) + (placesIn(r) - crew.length) * shareOf(this.s, r, plain);
  }
  all(type) { return this.rooms(type).reduce((n, r) => n + this.could(r), 0); }

  /** All of them, even where it is noisy: things will be moved about until it is not. */
  beds() { return this.rooms('residences').reduce((n, h) => n + bedsIn(h), 0); }
  /** Could they do without it, those who are here and those who will come? */
  spare(r) {
    const { s, aim } = this, x = reckon(s);
    if (r.type === 'residences') return this.beds() - bedsIn(r) >= aim;
    if (r.type === 'barracks') return ![...this.squads.values()].includes(r) && !this.weak(r.staff.reduce((n, id) => n + addsTo(s, r.id, s.people[id]), 0));
    const key = MAKES[r.type];
    if (key) return this.all(r.type) - this.could(r) >= (key === 'power' ? this.lights() : aim);
    return this.rooms(r.type).length > Math.ceil(x.people / (C.oneFor[r.type] || Infinity));
  }
  /** Would raiders get in, with this much less at the Gate? Only a silo that is big enough for a Barracks has to ask. */
  weak(less = 0) {
    const { s } = this;
    if (!isOpenTo(s, 'barracks') && !s.raids.count && !this.rooms('barracks').length) return false;
    return doorStrength(s).strength - less < nextRaid(s) * (this.aim / Math.max(1, reckon(s).people));
  }

  /** How much power there should be. */
  lights() { return reckon(this.s).power.used + BAL.needs.powerLow + C.power; }
  /** How many more jobs there are than there will be people for: children grow up. */
  jobs() { const x = reckon(this.s); return x.jobs - x.people * (1 + C.work[0]) - C.work[1]; }
  /** The kind of place there is most need of, or null. */
  lacks() {
    const { s, aim } = this, x = reckon(s);
    if (!x.workers) return null;
    if (this.all('generator_hall') < this.lights()) return 'generator_hall';
    if (this.all('water_reclaimer') < aim) return 'water_reclaimer';
    if (this.all('hydroponics') < aim) return 'hydroponics';
    if (this.beds() < aim) return 'residences';
    if (!this.rooms('recycling').length) return 'recycling';
    if (this.weak() && !this.rooms('barracks').some((r) => r.staff.length < placesIn(r))) return 'barracks';
    return this.jobs() < 0 ? 'work' : null;
  }

  /** Are there still rooms of this kind that have no level of their own? `type`: a kind, or all that people work in. */
  loose(type) {
    const kinds = type === 'work' ? Object.keys(this.bays).filter((t) => t !== 'residences') : [type];
    return kinds.reduce((n, t) => n + (this.bays[t] || 0) - this.rooms(t).reduce((k, r) => k + holds(t, r.rank), 0), 0) > 0;
  }
  raise(r) { r.rank++; if (r.type === 'barracks') arm(this.s); again(this.s); return r; }
  /** What was spread over many levels goes together on the ones that are left of its kind, and they get better. */
  together() {
    const at = (r) => this.was.get(r.floor).lit[r.type] || 0;
    for (const type of Object.keys(this.bays)) for (let r; this.loose(type) && (r = this.rooms(type).filter((x) => x.rank < topRank(this.s)).sort((a, b) => at(b) - at(a) || b.rank - a.rank || a.floor - b.floor)[0]);) this.raise(r);
  }
  /** One more of a kind, or room for more in one: a level nobody would miss, or else an empty one, or else the next one down, opened for nothing. */
  more(type) {
    const work = type === 'work', up = this.rooms(work ? null : type).filter((r) => r.rank < topRank(this.s) && (!work || getRoom(r.type).jobs === 'many')).sort((a, b) => a.rank - b.rank || (b.type === 'recycling') - (a.type === 'recycling') || a.floor - b.floor)[0];
    if (up && (this.loose(type) || type === 'barracks')) return this.raise(up); // one good squad, before a second one
    const n = this.pick(type, !(work && up)); // nobody opens a level only for the work in it, when there can be more of it on the ones there are
    return n ? this.turn(n, work ? this.workOn(n) : type) : up ? this.raise(up) : null;
  }
  /** Work that was there before, or a Scrapyard. */
  workOn(n) {
    const { lit, dark } = this.was.get(n), had = CHOICES.filter((t) => getRoom(t).jobs === 'many' && (lit[t] || dark[t]));
    return had.sort((a, b) => (lit[b] || 0) - (lit[a] || 0) || (dark[b] || 0) - (dark[a] || 0))[0] || 'recycling';
  }
  /** The level for it: of those that can be spared, or else the empty ones, the one that was most like it. */
  pick(type, open = true) {
    const { s } = this, fit = (n) => this.fits(n, type) + this.stands(n, type);
    const jobs = type === 'work' ? jobsAt('recycling') : 0;
    const spare = this.rooms().filter((r) => r.type !== type && !(jobs && placesIn(r) >= jobs) && this.spare(r));
    const best = spare.map((r) => ({ n: r.floor, k: fit(r.floor) + (LEAST[r.type] || 0) - 2 * r.rank })).sort((a, b) => b.k - a.k || b.n - a.n)[0]?.n
      ?? this.empty().map((n) => ({ n, k: fit(n) })).sort((a, b) => b.k - a.k || a.n - b.n)[0]?.n;
    return best ?? (open ? this.open() : null);
  }
  /** The next door, for nothing. */
  open() {
    const f = this.s.silo.floors.find((x) => !x.open);
    if (!f) return null;
    f.open = true;
    again(this.s);
    return f.n;
  }

  /** What there only ever was in one small room is easily lost among the others: one level of each kind there was. How many it put back. */
  keep() {
    const { s } = this, gone = Object.keys(this.bays).filter((t) => !this.rooms(t).length && isOpenTo(s, t));
    return gone.filter((t) => { const n = this.pick(t); return n && this.turn(n, t); }).length;
  }

  // ---------------------------------------------------------- where things go ---

  /** How much level `n` was like this before: what was lit there counts twice what was dark. */
  fits(n, type) { const { lit, dark } = this.was.get(n); return C.move.bay * (type ? Math.min(3, lit[type] || 0) + Math.min(3, dark[type] || 0) / 2 : Object.keys(lit).length ? 0 : 1); }

  /** What level `n` is to live on, with these places round it: {comfort, noise, nice}. */
  around(n, rank, at = this.s.silo.rooms) {
    const best = {};
    let noise = 0;
    for (let k = Math.max(1, n - BAL.reach.near); k <= Math.min(LAST, n + BAL.reach.near); k++) {
      const r = at[k];
      if (!r || k === n) continue;
      if (Math.abs(k - n) <= BAL.reach.noise && getRoom(r.type).noisy) noise++;
      if (isNear(r.type)) best[r.type] = Math.max(best[r.type] || 0, niceOf(r.type, r.rank));
    }
    return { comfort: BAL.comfort.start + BAL.comfort.rank[rank - 1] + noise * BAL.comfort.noise + Object.values(best).reduce((a, b) => a + b, 0), noise, nice: PLEASANT.some((t) => best[t]) };
  }
  /** How good level `n` is for a kind of place, whatever it was: only Homes, and what bothers them, mind where they are. */
  stands(n, type) {
    if (type === 'residences') { const { comfort, noise, nice } = this.around(n, 1); return (comfort / 10) * C.move.comfort - noise * C.move.noise - (nice ? 0 : C.move.bare); }
    const near = [n - 1, n + 1].filter((k) => this.s.silo.rooms[k]?.type === 'residences').length;
    return getRoom(type)?.noisy ? -near * C.move.noise : 0;
  }
  /** Homes on level `n`, in points. */
  home(n) {
    const r = this.s.silo.rooms[n];
    if (r?.type !== 'residences') return 0;
    const { comfort, noise, nice } = this.around(n, r.rank);
    return (Math.min(100, comfort) / 10) * C.move.comfort - noise * C.move.noise - (nice ? 0 : C.move.bare);
  }

  /** Two levels change places as long as that makes the Homes nicer, and it is worth the finding of things somewhere else. */
  arrange() {
    const { rooms } = this.s.silo, list = this.levels(), R = BAL.reach.near;
    const minds = (n) => { const type = rooms[n]?.type; return type && (type === 'residences' || getRoom(type).noisy || isNear(type)); };
    const flip = (a, b) => { const x = rooms[a], y = rooms[b]; delete rooms[a]; delete rooms[b]; if (y) rooms[a] = y; if (x) rooms[b] = x; };
    const fit = (a, b) => this.fits(a, rooms[a]?.type) + this.fits(b, rooms[b]?.type);
    let home = [];
    const count = () => { home = [...Array(LAST + R + 1).keys()].map((n) => this.home(n)); };
    count();
    /** What the Homes near these two levels gain by how things are now. */
    const gain = (a, b) => {
      let sum = 0;
      const see = (from, to) => { for (let k = from; k <= to; k++) if (home[k] || rooms[k]?.type === 'residences') sum += this.home(k) - home[k]; };
      see(a - R, a + R);
      see(Math.max(a + R + 1, b - R), b + R);
      return sum;
    };
    for (let go = 0, moved = true; moved && go < 8; go++) {
      moved = false;
      for (const a of list) for (const b of list) {
        if (a >= b || (rooms[a]?.type === rooms[b]?.type && rooms[a]?.rank === rooms[b]?.rank)) continue;
        const had = fit(a, b), matters = minds(a) || minds(b);
        flip(a, b);
        const better = fit(a, b) - had + (matters ? gain(a, b) : 0) > 1e-6;
        flip(a, b);
        if (better) { this.swap(a, b); moved = true; count(); }
      }
    }
  }
  swap(a, b) {
    apply(this.s, [{ type: 'SWAP', a, b }]);
    [this.spent[a - 1], this.spent[b - 1]] = [this.spent[b - 1], this.spent[a - 1]];
  }

  /** A Park, or a Canteen if there is none, wherever most Homes have nowhere nice near, as long as there is a level for it. */
  please() {
    const { s } = this, R = BAL.reach.near;
    for (let i = 0; i < 12; i++) {
      const homes = this.rooms('residences'), bare = homes.filter((h) => !this.around(h.floor, h.rank).nice).map((h) => h.floor);
      if (bare.length <= homes.length * C.bare) return;
      const near = (n) => bare.filter((k) => k !== n && Math.abs(k - n) <= R).length;
      const spare = [...this.empty(), ...this.rooms().filter((r) => r.type !== 'residences' && !PLEASANT.includes(r.type) && placesIn(r) <= this.jobs() && this.spare(r)).map((r) => r.floor)];
      let n = spare.sort((a, b) => near(b) - near(a) || a - b)[0];
      if (!n || !near(n)) n = bare.length > homes.length / 2 ? this.open() : null; // that is worth a door
      if (!n) return;
      this.turn(n, isOpenTo(s, 'cafeteria') && !this.rooms('cafeteria').length ? 'cafeteria' : 'park');
      this.arrange();
    }
  }

  // ------------------------------------------------------------------- all of it ---

  /** Everybody who can work has work, and the first of them where they are needed most. */
  crew(rounds) {
    const { s } = this;
    apply(s, settle(s));
    for (let i = 0; i < rounds; i++) { const out = changeJobs(s); if (!out) return; apply(s, out.actions); }
  }
  /** Everybody in a squad stays in it for as long as `on`, as if the player had put them there. */
  hold(on) {
    if (on) this.held = this.rooms('barracks').flatMap((r) => r.staff).map((id) => this.s.people[id]).filter((p) => !p.pin);
    for (const p of this.held) p.pin = on;
    again(this.s);
  }
  /** Would the top bar call them too few? */
  thin(safe = BAL.needs.safe) { return doorStrength(this.s).strength < nextRaid(this.s) * safe; }
  /** The best in a fight who can be spared, until every squad is whole. The hurt keep their places, as long as the others are enough without. */
  muster() {
    const { s } = this, abed = (r) => everybody(s).filter((p) => p.last === r.id).length, from = (p) => s.silo.rooms[p.room]?.type;
    const fill = (kept) => {
      for (const r of this.rooms('barracks')) {
        const free = everybody(s).filter((p) => canWork(p) && !p.pin && (!p.legend || p.talent === 'fighting') && from(p) !== 'barracks' && !MAKES[from(p)]);
        free.sort((a, b) => (b.talent === 'fighting') * b.stars - (a.talent === 'fighting') * a.stars || (a.room != null) - (b.room != null) || a.stars - b.stars || a.id - b.id);
        apply(s, free.slice(0, Math.max(0, placesIn(r) - r.staff.length - kept(r))).map((p) => ({ type: 'PLACE', who: p.id, room: r.id })));
      }
    };
    fill(abed);
    if (this.thin()) fill(() => 0);
  }
  /** Still too few at the Gate: whoever can leave the Farms, the water and the power without anything running short. */
  guard() {
    const { s } = this, short = () => ['power', 'water', 'food'].some((k) => reckon(s)[k].made < reckon(s)[k].used);
    if (!this.rooms('barracks').length || short()) return;
    for (const p of everybody(s).filter((x) => canWork(x) && !x.pin && MAKES[s.silo.rooms[x.room]?.type]).sort((a, b) => (b.talent === 'fighting') - (a.talent === 'fighting') || a.stars - b.stars || a.id - b.id)) {
      const to = this.thin() && this.rooms('barracks').find((r) => r.staff.length < placesIn(r)), from = p.room;
      if (!to) return;
      apply(s, [{ type: 'PLACE', who: p.id, room: to.id }]);
      if (short()) apply(s, [{ type: 'PLACE', who: p.id, room: from }]);
    }
  }
  /** A first few for the Scrapyard, if there is nobody in it: from wherever that leaves enough, and whoever the player had in a squad last of all. */
  collect() {
    const { s } = this, yard = this.rooms('recycling').sort((a, b) => b.rank - a.rank || a.floor - b.floor)[0], low = () => ['power', 'water', 'food'].some((k) => reckon(s)[k].made < reckon(s)[k].used * BAL.moving.spare);
    if (!yard || low() || this.rooms('recycling').some((r) => r.staff.length)) return;
    for (const p of everybody(s).filter((x) => canWork(x) && !x.pin && x.room != null).sort((a, b) => this.held.includes(a) - this.held.includes(b) || starsAt(a, s.silo.rooms[a.room].type) - starsAt(b, s.silo.rooms[b.room].type) || a.stars - b.stars || a.id - b.id)) {
      if (yard.staff.length >= C.yard) return;
      const from = s.silo.rooms[p.room], n = from.staff.length;
      if (from.type === 'barracks' ? n <= placesIn(from) / 2 : getRoom(from.type).jobs === 'few' && enough(from, n) && !enough(from, n - 1)) continue;
      apply(s, [{ type: 'PLACE', who: p.id, room: yard.id }]);
      if (low() || (from.type === 'barracks' && this.thin(1))) apply(s, [{ type: 'PLACE', who: p.id, room: from.id }]);
    }
  }

  /** The famous twelve do what they are known for, if there is anywhere to do it: whoever has fewest stars there makes room. */
  famous() {
    const { s } = this, fits = (p, r) => getRoom(r.type).talent === p.talent, squads = new Set(this.held);
    for (const p of everybody(s).filter((x) => x.legend && canWork(x) && !x.pin && !squads.has(x) && !(x.room && fits(x, s.silo.rooms[x.room])))) {
      const rooms = this.rooms().filter((r) => fits(p, r) && r.type !== 'barracks').sort((a, b) => (placesIn(b) > b.staff.length) - (placesIn(a) > a.staff.length) || a.floor - b.floor);
      const from = p.room, r = rooms[0];
      if (!r) continue;
      if (r.staff.length >= placesIn(r)) {
        const q = r.staff.map((id) => s.people[id]).filter((x) => !x.pin && !x.legend && canWork(x)).sort((a, b) => a.stars - b.stars || a.id - b.id)[0];
        if (!q) continue;
        apply(s, [{ type: 'UNPLACE', who: q.id }, { type: 'PLACE', who: p.id, room: r.id }, ...(from ? [{ type: 'PLACE', who: q.id, room: from }] : [])]);
      } else apply(s, [{ type: 'PLACE', who: p.id, room: r.id }]);
    }
  }
  /** A level with nobody in it looks forgotten: some come over from the fullest of its kind, as long as that leaves enough. */
  spread() {
    const { s } = this, made = () => ['power', 'water', 'food'].every((k) => reckon(s)[k].made >= reckon(s)[k].used);
    for (const type of [...Object.keys(MAKES), 'recycling']) {
      for (const r of this.rooms(type).filter((x) => !x.staff.length)) {
        while (r.staff.length < C.yard) {
          const from = this.rooms(type).sort((a, b) => b.staff.length - a.staff.length || b.floor - a.floor)[0], fine = made();
          const p = from.staff.map((id) => s.people[id]).filter((x) => canWork(x) && !x.pin).sort((a, b) => a.stars - b.stars || a.id - b.id)[0];
          if (!p || from.staff.length - r.staff.length < 2) break;
          apply(s, [{ type: 'PLACE', who: p.id, room: r.id }]);
          if (fine && !made()) { apply(s, [{ type: 'PLACE', who: p.id, room: from.id }]); break; }
        }
      }
    }
  }

  standUp() {
    const { s } = this;
    if (!everybody(s).length) return;
    // With too many of them in bed nobody could keep the lights on: whoever has least to go is up again.
    const grown = everybody(s).filter((p) => !isChild(p)), abed = grown.filter((p) => p.hurt).sort((a, b) => b.hurt - a.hurt || b.id - a.id);
    apply(s, abed.slice(Math.floor(grown.length * C.abed)).map((p) => ({ type: 'HEAL', who: p.id, by: p.hurt })));
    while (s.silo.floors.filter((f) => f.open).length < BAL.silo.startOpen) this.open();
    this.hold(true);
    this.together();
    // Homes nobody needs, where nothing else was ever lit: an empty level is worth more to the player.
    for (const r of this.rooms('residences').sort((a, b) => a.rank - b.rank || b.floor - a.floor)) if (Object.keys(this.was.get(r.floor).lit).length === 1 && this.spare(r)) this.clear(r.floor);
    for (let go = 0; go < 4; go++) {
      let done = true;
      for (let i = 0; i < 2 * LAST; i++) {
        this.crew(2);
        if (this.weak()) this.muster();
        const type = this.lacks();
        if (!type) { if (this.keep()) continue; break; } // what it needs to live first
        done = false;
        if (!this.more(type)) break;
      }
      if (done && go) break;
      this.arrange();
      this.please();
    }
    this.crew(60);
    this.hold(false);
    this.mend();
    this.famous();
    this.guard();
    this.collect();
    this.spread();
  }

  /** Still short of something: too many are in bed, or there are too few of them for all these levels. */
  mend() {
    const { s } = this, short = () => ['power', 'water', 'food'].some((k) => isShort(s, k));
    const next = () => { again(s); this.crew(10); return short(); };
    let go = short() && next(); // with whoever can be spared from the squads
    for (const p of everybody(s).filter((x) => x.hurt).sort((a, b) => a.hurt - b.hurt || a.id - b.id)) if (go) { apply(s, [{ type: 'HEAL', who: p.id, by: p.hurt }]); go = next(); }
    for (const r of this.rooms().sort((a, b) => (LEAST[b.type] || 0) - (LEAST[a.type] || 0) || b.floor - a.floor)) {
      const last = (MAKES[r.type] || r.type === 'residences') && this.rooms(r.type).length < 2;
      if (go && !last && !r.staff.some((id) => s.people[id].out)) { this.clear(r.floor); go = next(); }
    }
  }
}
