/**
 * crowd.js: where everybody has got to.
 *
 * dayplan.js says where somebody would like to be. This walks them there, a
 * step at a time, up and down the stair and across the floor to a place of
 * their own, and remembers it from one frame to the next. That is why nobody
 * ever jumps: whatever changes, they start from where they are.
 *
 * It is a memory of the picture and nothing else. It lives on the camera, is
 * never saved, and is made again from the timetable when a silo is opened.
 */
import { BAL } from '../config/balance.js';
import { everybody, isChild, canWork } from '../sim/people.js';
import { roomOn, isBusy } from '../sim/reckon.js';
import { shiftFraction } from './lit.js';
import { isLoaded } from './art.js';
import { placesIn, FEET, clearOfStair } from './spots.js';
import { planNow, planLeg, bedsOf, litLevel, cutting, own } from './dayplan.js';

const R = BAL.render, C = R.crowd, G = R.growing, FLOOR_H = R.floorHeight, WORLD_W = R.floorWidth, MID = WORLD_W / 2;
const feetOn = (n) => (n - 1) * FLOOR_H + FEET;
const within = ([a, b], k) => a + (b - a) * k;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** This near the pole somebody is in front of the stair rather than behind it. */
const LANDING = R.stairWidth / 2 + 6;
const HOMELY = new Set(['bed', 'home', 'cot']);

/** Somewhere on the stair: `at` may be between two levels, and `up` is which way they are going. The steps wind round the pole once a level. */
function stepsAt(at, up, radius = C.radius[up ? 0 : 1]) {
  const drop = at * FLOOR_H - (FLOOR_H - FEET), a = -(drop / FLOOR_H) * Math.PI * 2 - Math.PI / 2; // how far down the shaft, and round it
  return { x: MID + Math.cos(a) * radius, y: drop - Math.sin(a) * 1.5, behind: Math.sin(a) > 0.1, flip: (Math.sin(a) > 0) === up };
}

/** The crowd on this camera, brought up to now. */
export function follow(state, cam) {
  const crowd = (cam.crowd ||= new Crowd());
  crowd.advance(state, cam);
  return crowd;
}

class Crowd {
  constructor() {
    this.state = null;
    this.starts = new Map(); // person id -> where somebody new will set off from: see comings.js
    this.clear();
  }

  clear() {
    this.who = new Map(); // person id -> how far they have got
    this.held = new Map(); // place -> whoever has it
    this.levels = new Map(); // level -> whoever is on it, or on the way there
    this.steps = { up: [], down: [] }; // where on the stair everybody is, each way
    this.waiting = new Map(); // and who is beside it, waiting to step on
    this.grief = new Map(); // person id -> until when they miss somebody
    this.now = this.ago = 0; // seconds, of the time people live in
    this.fast = false; // the clock runs too fast to walk by, or not at all: everybody goes round their own day
    this.rev = this.tallied = null;
    this.carried = null;
    this.list = null;
  }

  // ------------------------------------------------------------ the time ---

  advance(state, cam) {
    const life = (cam.worldTime ?? cam.time) / 1000, real = cam.time / 1000, clock = state.clock.cycle + shiftFraction(state), art = isLoaded();
    const went = Math.min(life - this.life, C.away), passed = real - this.real, leapt = Math.abs(clock - this.clock) > C.leap;
    if (this.state !== state || this.art !== art || !(went >= 0) || leapt) {
      const same = this.state === state;
      this.state = state; this.art = art;
      this.life = life; this.real = real; this.clock = this.ticked = clock; this.tickedAt = life;
      this.seat(state, cam.worldTime == null || (same && this.fast));
      return;
    }
    if (!went && this.rev === state.rev && !cam.carry && !this.carried) return;
    if (clock !== this.ticked) {
      this.ticked = clock; this.tickedAt = life;
      if (this.fast && passed > 0 && went <= passed * 1.01) this.pace(false);
    } else if (!this.fast && life - this.tickedAt > C.heldFor) this.pace(true);
    if (passed > 0 && went > passed * 1.01 && !this.fast) this.pace(true);
    this.life = life; this.real = real; this.clock = clock;
    if (this.rev !== state.rev) this.sync(state);
    this.hand(state, cam);
    const range = cam.visibleFloorRange(), view = { from: range.from - 1, to: range.to + 1 };
    if (state.settings.reducedMotion) { this.now += went; this.stand(state); return; }
    for (let left = went; left > 1e-6; left -= C.step) this.run(state, Math.min(left, C.step), view);
    this.list = null;
  }

  /** From the clock to rounds, or back. Everybody carries on from where they are: nobody sets off because of it. */
  pace(fast) {
    this.fast = fast;
    for (const w of this.who.values()) if (fast) this.legOf(w, own(w.id, 21)); else w.next = this.now + own(w.id, 22) * C.catchUp;
  }
  /** Which part of their round this is, and how much of it is left. */
  legOf(w, k) {
    w.leg = w.goal?.why === 'work' || w.goal?.why === 'school' ? 1 : w.goal?.why === 'visit' || w.goal?.why === 'friend' ? 2 : 0;
    w.legEnds = this.now + within(C.legs[w.leg], own(w.id, 23)) * k;
  }

  /** Everybody where the timetable has them a little while ago, and then that while walked through, so some are on their way. */
  seat(state, fast) {
    this.clear();
    this.fast = fast;
    this.sync(state, true);
    const all = [...this.who.values()], ago = state.settings.reducedMotion ? 0 : C.warmUp;
    for (const w of all) {
      const p = state.people[w.id];
      if (!p || w.waits) { this.put(state, w, w.goal); continue; }
      if (fast) w.leg = Math.floor(own(w.id, 24) * 3);
      this.put(state, w, fast ? planLeg(state, p, w.leg) : planNow(state, p, this.when(state, ago)));
      if (fast) w.legEnds = own(w.id, 25) * within(C.legs[w.leg], own(w.id, 23));
    }
    for (let left = ago; left > 1e-6; left -= C.warmStep) { this.ago = left; this.run(state, C.warmStep, null); }
    this.ago = 0;
    this.list = null;
  }
  /** The part of the day and how far through it, `ago` seconds back. */
  when(state, ago = 0) {
    const k = shiftFraction(state) - ago / C.partSeconds;
    return k >= 0 ? { shift: state.clock.shift, k } : { shift: (state.clock.shift + 3) % 4, k: k + 1 };
  }

  // ---------------------------------------------------------- who there is ---

  /** The silo has changed: somebody new, somebody gone, somebody moved. */
  sync(state, seating = false) {
    this.rev = state.rev;
    let back = 0;
    const group = state.group, waiting = new Map((group?.people || []).map((p) => [p.id, p])), start = this.starts;
    for (const p of everybody(state)) {
      const w = this.who.get(p.id);
      if (!w) { this.add(p, start.get(p.id) || (seating ? null : { n: 1, x: C.gate.door, fade: true, load: 'bag' })); continue; }
      w.c = p;
      if (w.waits) { w.waits = false; w.newcomer = true; w.next = this.now + w.turn * C.gate.apart; w.goal = { ...w.goal, over: true }; } // let in: off they go, one after another
      if (w.home !== p.home) { if (w.home != null && p.home != null && !w.load && p.age >= C.movers.age) w.move = { from: w.home, to: p.home }; w.home = p.home; }
      if (w.away && !p.out) { w.away = false; w.wait = back++ * C.gate.apart; w.x = C.gate.door; w.y = feetOn(1); w.goal = { ...w.goal, over: true }; } // home again, one after another
    }
    let i = 0;
    for (const p of waiting.values()) {
      const at = group.from === 'asleep' ? group.floor : 1;
      let w = this.who.get(p.id);
      if (!w) w = this.add({ ...p, door: true }, seating ? null : { n: at, x: at > 1 ? WORLD_W - 20 - i * 6 : C.gate.door, fade: true, wait: (i * C.gate.apart) / 2 });
      w.waits = true; w.turn = i++; w.load = group.from === 'asleep' ? null : 'bag'; w.goal ||= { n: at, why: 'gate' };
    }
    for (const w of this.who.values()) {
      if (state.people[w.id] || waiting.has(w.id) || w.over) continue;
      w.over = true;
      if (!state.graves.some((g) => g.id === w.id)) { this.send(state, w, { n: 1, why: 'out' }); w.load = 'bag'; continue; }
      this.leave(w); w.dead = true;
      for (const id of Object.keys(w.c.bonds || {})) this.grief.set(Number(id), this.now + C.griefFor);
    }
    start.clear();
    if (!seating) this.resettle(state);
  }
  /** A level that has been built or made better has new places. Whoever was there keeps the one that is where theirs was, or finds another. */
  resettle(state) {
    const lost = [];
    for (const w of this.who.values()) {
      if (w.stop && w.stop.place.all !== this.spots(state, w.stop.n)) { this.held.delete(w.stop.place); w.stop = null; w.still = false; }
      if (w.place && w.place.all !== this.spots(state, w.goal.n)) lost.push([w, w.place, w.still]);
    }
    for (const [w] of lost) this.take(w, null);
    for (const [w, old, still] of lost) {
      const all = this.spots(state, w.goal.n), kind = ['work', 'visit', 'beds', 'line'].find((k) => old.all[k].includes(old));
      const same = [...all[kind], ...all.visit].find((p) => Math.abs(p.x - old.x) < 0.5 && Math.abs(p.y - old.y) < 0.5 && !this.held.has(p));
      if (same) this.take(w, same, still);
    }
    for (const [w] of lost) if (!w.place && w.steps == null && w.n === w.goal.n) this.arrive(state, w);
  }

  add(p, from) {
    const w = {
      id: p.id, c: p, home: p.home, n: from?.n ?? 1, x: from?.x ?? MID, y: feetOn(from?.n ?? 1), s: 1, alpha: from?.fade ? 0 : 1, steps: null, up: false,
      lane: (own(p.id, 31) - 0.3) * C.lanes, pace: 1 + (own(p.id, 32) - 0.5) * 2 * C.own,
      goal: null, place: null, still: false, since: this.now, until: 0, next: this.now + (from?.wait || 0), wait: from?.wait || 0, rise: from?.rise || 0, along: own(p.id, 33) * C.stride, flip: false, load: from?.load || null, newcomer: !!from && p.age >= G.stands, turns: 0, leg: 0, legEnds: 0,
    };
    this.who.set(p.id, w);
    return w;
  }

  // --------------------------------------------------------------- places ---

  leave(w) {
    if (w.place) { if (this.held.get(w.place) === w) this.held.delete(w.place); w.place = null; }
    if (w.stop) { if (this.held.get(w.stop.place) === w) this.held.delete(w.stop.place); w.stop = null; }
    if (w.held) { this.waiting.get(w.held)?.delete(w); w.held = null; }
  }
  take(w, place, still = false) {
    if (w.place && this.held.get(w.place) === w) this.held.delete(w.place);
    w.place = place; w.still = still && !!place;
    if (place) this.held.set(place, w);
    return place;
  }
  /** Whoever is in the same group as somebody, and there. */
  with(w) {
    const group = (w.stop?.place || w.place)?.group;
    return group && group.length > 1 ? group.map((p) => this.held.get(p)).filter((q) => q && q !== w && q.still) : [];
  }

  /** The places on this level as things are. A level with nothing on it, or being built, is bare floor. */
  spots(state, n) {
    const room = roomOn(state, n);
    if (!room) return placesIn({ type: 'empty', rank: state.silo.floors[n - 1]?.open ? 1 : 2, floor: n });
    return isBusy(state, room) && room.fresh ? placesIn({ type: 'empty', rank: 2, floor: n }) : placesIn(room);
  }

  /** A place of their own where they have just got to, for what they came for. Null if it is full. */
  choose(state, w) {
    const { why, n } = w.goal, room = roomOn(state, n), all = this.spots(state, n), free = (p) => p && (!this.held.has(p) || this.held.get(p) === w);
    if (why === 'work') { const i = room ? room.staff.indexOf(w.id) : -1; return free(all.work[i]) ? all.work[i] : all.work.find(free) || this.pick(state, w, all.visit); }
    if (why === 'crew') return this.pick(state, w, this.buildersAt(state, all, w.goal));
    if (why === 'tend') return this.pick(state, w, all.work);
    if (why === 'bed' || why === 'clinic') {
      const i = bedsOf(state).get(w.id) ?? w.id, bed = why === 'bed' && free(all.beds[i]) ? all.beds[i] : all.beds.find(free);
      if (bed) return bed;
    }
    if (why === 'cot') return all.visit.filter((p) => p.extra && free(p))[w.id % 5] || this.pick(state, w, all.visit);
    if (all.line.length && !w.served && w.c.age >= G.teen / 2) { const i = all.line.findIndex((p, k) => all.line.slice(k).every(free)); if (i >= 0) return all.line[i]; }
    return this.pick(state, w, all.visit);
  }
  /** Where a crew stands: the posts of a building site, the open floor of a level being made better, round the top of the next cut, or between its doors. */
  buildersAt(state, all, { at }) {
    const floor = all.visit.filter((p) => p.extra), off = (p) => Math.abs(p.x - MID);
    if (at === 'site' && all.work.length) return all.work;
    if (at === 'stair') return floor.sort((a, b) => off(a) - off(b)).slice(0, 7);
    if (at === 'cut') { const far = (cutting(state)?.wide ?? MID) - C.crew.clear; return [...all.work, ...floor].filter((p) => off(p) < far); }
    return floor;
  }

  /** The best of these for them: beside somebody they know, or somebody on their own, and never where anybody is. */
  pick(state, w, places) {
    const p = w.c, child = isChild(p), here = this.levels.get(w.goal.n) || [], love = Object.keys(p.bonds || {}).find((id) => p.bonds[id] === 'partner');
    const coming = love && here.some((q) => q.id === Number(love) && q.goal?.n === w.goal.n);
    let best = null, most = -Infinity;
    for (let i = 0; i < places.length; i++) {
      const at = places[i];
      if (this.held.has(at) || at === w.place) continue;
      if ((child && at.a === 'dance' && p.age < G.teen) || this.asleepBy(at)) continue;
      let v = own(w.id * 13 + w.turns, i) * 26 - Math.abs(at.x - w.x) * 0.03, others = 0;
      for (const q of at.group) {
        const them = q !== at && this.held.get(q);
        if (!them) continue;
        others++;
        v += p.bonds?.[them.id] ? 90 : isChild(them.c) === child ? 15 : -25;
      }
      if (!others && at.group.length === 2) v += coming ? 30 : at.a === 'dance' ? -22 : 0;
      if (at.a === 'sit') v += w.load === 'tray' ? 34 : 9;
      if (at.chore) v += child ? -40 : 9;
      if (child && at.extra) v += 14;
      if (v > most) { most = v; best = at; }
    }
    return best;
  }

  /** Is there somebody in the bed this is in front of? */
  asleepBy(place) { return !!place.bedside?.some((bed) => this.held.has(bed)); }

  // ----------------------------------------------------------- where next ---

  /** Is there still any point in going where they are going? */
  holds(state, w) {
    const g = w.goal, p = state.people[w.id];
    if (!g || g.over) return false;
    if (!p) return true;
    if (p.out && g.why !== 'out') return false;
    if (!litLevel(state, g.n)) return false;
    if (g.why === 'work') return p.room === String(g.n) && canWork(p);
    if (HOMELY.has(g.why)) return p.home === String(g.n);
    if (g.why === 'out') return !!p.out;
    return true;
  }

  /** Ask what they want now, and set them off if it is something else. */
  think(state, w) {
    w.next = this.now + C.thinkEvery * (0.7 + own(w.id, 41) * 0.6);
    const p = state.people[w.id], fine = this.holds(state, w);
    if (!p || w.waits || w.over || w.stop) { if (w.waits && w.c.age < G.stands) this.small(state, w, w.goal); return; }
    if (fine && !w.still) return; // let them finish the walk they are on
    const goal = this.wants(state, p, w, fine);
    if (p.age < G.stands) { this.small(state, w, goal); return; }
    if (!goal) { this.leave(w); w.hidden = true; w.goal = null; return; }
    const same = fine && goal.n === w.goal.n && (goal.why === w.goal.why || (this.fast && HOMELY.has(goal.why) && HOMELY.has(w.goal.why)));
    if (!same) { this.send(state, w, goal); return; }
    if (this.fast && w.legEnds === Infinity) w.legEnds = this.now + within(C.legs[w.leg], own(w.id + w.turns, 23));
    if (w.hidden) { w.hidden = false; this.arrive(state, w); } // is there a place for them yet?
  }
  wants(state, p, w, fine) {
    const move = (w.newcomer && this.settling(state, w)) || (w.move && this.moving(state, w));
    if (move) return move;
    if (this.fast && fine && this.now >= w.legEnds) { w.leg = (w.leg + 1) % 3; w.legEnds = Infinity; } // counted from when they get there
    const goal = this.fast ? planLeg(state, p, w.leg) : planNow(state, p, this.when(state, this.ago));
    // Too many there already, or on the way: home, and somewhere else another day.
    const out = goal && (goal.why === 'visit' || goal.why === 'friend') && goal.n !== w.goal?.n && p.home != null && litLevel(state, Number(p.home));
    return out && this.full(state, goal.n, w) ? { n: Number(p.home), why: 'home' } : goal;
  }
  /** Too small for the stair: somebody carries them, and there they are. */
  small(state, w, goal) {
    if (!goal) { w.hidden = true; return; }
    const by = Object.keys(w.c.bonds || {}).filter((id) => w.c.bonds[id] === 'parent').map((id) => this.who.get(Number(id))).find((q) => q && !q.away && !q.over);
    if (w.waits && by) { by.baby = w.id; w.hidden = true; w.goal = goal; return; }
    if (w.goal && w.steps == null && w.n === goal.n && w.place) { if (goal.why !== w.goal.why) this.send(state, w, goal); return; }
    if (w.alpha > 0 && w.goal && !w.goal.new) { w.hidden = true; if (by) by.baby = w.id; w.goal = { ...goal, new: true }; return; }
    if (by && !(by.n === goal.n && by.still) && (by.goal?.n === goal.n || by.waits)) { by.baby = w.id; w.goal = { ...goal, new: true }; w.hidden = true; return; }
    if (by?.baby === w.id) by.baby = null;
    this.put(state, w, goal); w.alpha = 0;
  }
  full(state, n, w) {
    const here = (this.levels.get(n) || []).filter((q) => q !== w && q.goal?.n === n && q.goal.why !== 'work').length;
    return here >= this.spots(state, n).visit.length - 2;
  }

  send(state, w, goal) {
    this.leave(w);
    if (w.goal?.n !== goal.n) { w.served = false; if (w.load === 'tray' || w.load === 'crate') w.load = null; }
    if (goal.why === 'errand') w.load = 'crate';
    w.goal = goal; w.still = false; w.hidden = false; w.turns++;
    (this.levels.get(goal.n) || this.levels.set(goal.n, []).get(goal.n)).push(w);
    if (w.steps == null && w.n === goal.n && goal.why !== 'out') this.arrive(state, w);
  }
  /** On the level they were going to: a place there. */
  arrive(state, w) {
    if (!this.take(w, this.choose(state, w))) w.hidden = true;
  }

  /** Somebody new goes home first, to put their bag down. */
  settling(state, w) {
    const home = Number(w.c.home);
    if (w.c.home != null && litLevel(state, home) && !w.c.out && !w.c.hurt && !(w.n === home && w.still && w.goal.why === 'home' && this.now > w.since + C.movers.packs)) return { n: home, why: 'home' };
    w.newcomer = false; if (w.load === 'bag') w.load = null;
    return null;
  }
  /** Moving home: back for their things, and up or down the stair with them. */
  moving(state, w) {
    const { from, to } = w.move, old = Number(from), home = Number(to);
    if (w.c.home !== to || !litLevel(state, home) || w.c.out || w.c.hurt || state.silo.rooms[from]?.type !== 'residences' || !litLevel(state, old)) { w.move = null; if (w.load === 'box') w.load = null; return null; }
    if (w.load !== 'box') {
      if (w.n === old && w.still && w.goal.why === 'fetch' && this.now > w.since + C.movers.packs) w.load = 'box'; else return { n: old, why: 'fetch' };
    }
    if (w.n === home && w.still && w.goal.why === 'move' && this.now > w.since + C.movers.packs) { w.load = null; w.move = null; return null; }
    return { n: home, why: 'move' };
  }

  /** Straight there, for whoever has no walk to show. */
  put(state, w, goal) {
    this.leave(w);
    w.goal = goal; w.steps = null; w.hidden = !goal; w.turns++;
    if (!goal) return;
    if (goal.why === 'out') { w.away = true; w.alpha = 0; w.n = 1; w.x = C.gate.door; w.y = feetOn(1); return; }
    w.n = goal.n; w.x = clearOfStair(own(w.id, 34) * WORLD_W);
    (this.levels.get(goal.n) || this.levels.set(goal.n, []).get(goal.n)).push(w);
    this.arrive(state, w);
    if (w.place) { w.x = w.place.x; w.y = w.place.y; w.flip = w.place.flip; w.s = w.place.s; }
    w.alpha = w.hidden ? 0 : 1; w.still = true; w.since = this.now; w.until = this.now + this.stays(w) * own(w.id, 35); w.climbs = false;
  }
  /** Reduced motion: everybody is there, and nobody walks. */
  stand(state) {
    if (this.stood === `${state.rev}` && this.now < this.standAt) return;
    this.stood = `${state.rev}`; this.standAt = this.now + 1;
    for (const w of [...this.who.values()]) {
      const p = state.people[w.id];
      if (w.over) { this.leave(w); this.who.delete(w.id); continue; }
      const goal = p && !w.waits ? planNow(state, p, this.when(state)) : w.goal;
      if (w.waits ? !w.place : !w.goal || !goal || goal.n !== w.goal.n || goal.why !== w.goal.why || w.steps != null || !w.still || !!w.away !== !!p?.out) { w.away = false; this.put(state, w, goal); }
    }
    this.list = null;
  }

  // -------------------------------------------------------- a step further ---

  run(state, t, view) {
    this.now += t;
    this.deep = (cutting(state)?.from ?? Infinity) - 1; // the stair goes no further than this: below it there is a ladder
    if (!(this.now < this.tallied + 1)) this.tally();
    const up = [], down = [], floor = [];
    for (const w of this.who.values()) {
      if (w.steps != null) { (w.up ? up : down).push(w); continue; }
      this.step(state, w, t, view);
      if (view && !w.still && w.n >= view.from && w.n <= view.to && this.free(w)) floor.push(w);
    }
    this.climb(state, up, true, t, view); this.climb(state, down, false, t, view);
    if (view) { this.meet(state, up, down, view); this.cross(state, floor); }
  }

  /** Who is on each level, or on their way to it. */
  tally() {
    this.tallied = this.now;
    this.levels.clear();
    for (const w of this.who.values()) {
      const n = w.goal?.n ?? w.n, list = this.levels.get(n);
      if (list) list.push(w); else this.levels.set(n, [w]);
    }
    for (const [id, until] of this.grief) if (until < this.now) this.grief.delete(id);
  }

  speedOf(w) {
    const p = w.c, base = p.hurt > 0 ? C.hurtSpeed : p.age < G.stands ? G.crawlSpeed : p.age < G.teen ? C.childSpeed : p.age > 64 ? C.speed * 0.8 : C.speed;
    return base * w.pace * (w.goal?.why === 'crew' && this.fast ? C.hurry : 1);
  }

  /** Somebody on a level. */
  step(state, w, t, view) {
    if (w.dead) { if ((w.alpha -= t / C.fade) <= 0) { this.leave(w); this.who.delete(w.id); } return; }
    if (w.wait > 0) { w.wait -= t; return; }
    if (this.carried?.id === w.id) return;
    if (this.now >= w.next) this.think(state, w);
    // They come out of the dark, and go into it.
    const seen = !w.hidden && !w.away && (!w.still || litLevel(state, w.n)) && !w.leaving;
    w.alpha = clamp(w.alpha + (seen ? t : -t) / C.fade, 0, 1);
    if (w.leaving) { if (w.alpha <= 0) { w.leaving = false; if (w.over) { this.leave(w); this.who.delete(w.id); } else w.away = true; } return; }
    if (w.away || w.hidden || !w.goal) { w.still = true; return; }
    if (w.rise > 0) { w.rise -= t; return; }
    if (w.still) { this.live(state, w); return; }
    const quick = !view || (w.n >= view.from && w.n <= view.to) ? 1 : C.unseen, far = this.speedOf(w) * t * quick, stop = w.stop, aim = stop ? stop.n : w.goal.n;
    if (w.n !== aim) {
      const goesUp = aim < w.n, foot = w.n > this.deep ? { x: MID, y: feetOn(w.n) } : stepsAt(w.n, goesUp);
      if (!this.hold(w, far, goesUp) && this.walk(w, foot.x, foot.y, far)) this.onto(w, aim, goesUp);
      return;
    }
    if (w.goal.why === 'out' && !stop) { if (this.walk(w, C.gate.door + ((w.id % 5) - 2) * 6, feetOn(1) - 1, far)) w.leaving = true; return; } // through the big door
    const at = stop?.place || w.place;
    if (!at) { this.arrive(state, w); return; }
    if (this.held.get(at) !== w) { if (stop) w.stop = null; else this.arrive(state, w); return; }
    if (this.walk(w, at.x, at.y, far)) {
      if (this.fast && w.legEnds === Infinity) w.legEnds = this.now + within(C.legs[w.leg], own(w.id + w.turns, 23));
      w.still = true; w.climbs = false; w.since = this.now; w.flip = at.flip; w.until = this.now + (stop ? C.word.waits : this.stays(w));
    }
    w.s += clamp(at.s - w.s, -t, t);
  }

  /** Across the floor: down from wherever they were first, along the front, and up to the place at the end. True once there. */
  walk(w, x, y, far) {
    const lane = feetOn(w.n) + w.lane, dx = x - w.x, left = Math.abs(dx);
    if (left > 0.01) {
      const high = w.y - lane;
      if (Math.abs(high) > C.steps) { w.climbs = true; w.y -= Math.sign(high) * Math.min(Math.abs(high), far); w.along += far; return false; }
      const go = Math.min(left, far), to = left < C.turnIn && Math.abs(y - lane) <= C.steps ? y : lane;
      w.climbs = false; w.flip = dx < 0; w.x = left <= far ? x : w.x + Math.sign(dx) * go; w.along += go;
      w.y += clamp(to - w.y, -go * 0.5, go * 0.5);
      return false;
    }
    const dy = y - w.y, up = Math.abs(dy);
    if (up <= 0.02) { w.y = y; return true; }
    w.climbs = Math.abs(y - lane) > C.steps; w.y += Math.sign(dy) * Math.min(up, far); w.along += far;
    return up <= far;
  }

  // ------------------------------------------------------------- the stair ---

  /** Somebody going the same way is just where they would step on, or people are waiting for that already: beside the stair, one behind another. */
  hold(w, far, up) {
    const off = Math.abs(w.x - MID), key = `${w.n}${w.x < MID ? '<' : '>'}`;
    let stay = off > LANDING && off - far <= LANDING + 3 && this.steps[up ? 'up' : 'down'].some((s) => Math.abs(s - w.n) < C.gap);
    const line = this.waiting.get(key);
    if (!stay && line && off > LANDING) for (const q of line) { const ahead = off - Math.abs(q.x - MID); if (q !== w && ahead >= 0 && ahead - far < C.lineGap && (ahead > 0 || q.id < w.id)) stay = true; }
    if (stay) { if (line) line.add(w); else this.waiting.set(key, new Set([w])); w.held = key; } else if (w.held) { this.waiting.get(w.held)?.delete(w); w.held = null; }
    return stay;
  }
  onto(w, aim, up) {
    const far = Math.abs(aim - w.n);
    w.steps = w.n; w.up = up; w.still = false; w.climbs = false; w.rope = w.n > this.deep ? 1 : 0;
    w.floors = clamp(far / C.tripSeconds, 1 / (C.floorSeconds / w.pace), 1 / C.quickest) * (this.fast && w.goal.why === 'crew' ? C.hurry : 1); // levels a second
    if (w.c.hurt || w.c.age > 64) w.floors *= 0.8;
    this.steps[up ? 'up' : 'down'].push(w.steps);
  }

  /** Everybody going one way, whoever is furthest along first, so that nobody walks into the back of anybody. */
  climb(state, list, up, t, view) {
    const way = up ? -1 : 1, at = [];
    list.sort((a, b) => (b.steps - a.steps) * way);
    let ahead = null;
    for (const w of list) {
      if (this.now >= w.next) this.think(state, w);
      const aim = w.stop ? w.stop.n : w.goal?.n ?? w.n, seen = !view || (w.steps >= view.from && w.steps <= view.to);
      w.alpha = Math.min(1, w.alpha + t / C.fade);
      if ((aim - w.steps) * way < 0 && Math.abs(aim - w.steps) > 1e-6) { w.up = !up; at.push(w.steps); continue; } // changed their mind: round, from where they are
      const by = Math.min(w.floors * (seen ? 1 : C.unseen), C.fastest) * t, room = ahead == null ? Infinity : (ahead - w.steps) * way - C.gap;
      const go = Math.min(by, Math.abs(aim - w.steps), Math.max(0, room)), was = w.steps;
      w.steps += go * way;
      if (Math.abs(aim - w.steps) < 1e-6) w.steps = aim;
      w.along += go * C.strides * C.stride; w.slow = go < by * 0.2;
      // From one side of the steps to the other after a change of mind, a little at a time.
      const r = C.radius[up ? 0 : 1]; w.round = w.round == null ? r : w.round + clamp(r - w.round, -8 * t, 8 * t);
      w.rope = clamp(w.rope + (w.steps > this.deep ? t : -t) * C.ladder.on, 0, 1); // on the ladder, or on their way to it from the last step
      const to = stepsAt(w.steps, up, w.round);
      w.x = to.x + (MID - to.x) * w.rope; w.y = to.y; w.climbs = w.rope > 0.5; w.behind = to.behind && !w.rope; w.flip = to.flip; w.s += clamp(C.stairSize - w.s, -t, t);
      ahead = w.steps; at.push(w.steps);
      if (w.steps === aim && (go > 0 || was === aim)) { w.n = aim; w.steps = null; w.round = null; w.behind = false; if (!w.stop && w.goal && w.n === w.goal.n && w.goal.why !== 'out') this.arrive(state, w); }
    }
    this.steps[up ? 'up' : 'down'] = at;
  }

  /** Two people passing each other on the stair: a hand up, or a word on a landing between them. */
  meet(state, up, down, view) {
    for (const a of up) {
      if (a.steps == null || a.steps < view.from || a.steps > view.to) continue;
      for (const b of down) {
        const apart = a.steps == null || b.steps == null ? 9 : a.steps - b.steps;
        if (apart < 0 || apart > C.meet.near || a.met === b.id) continue;
        a.met = b.id; b.met = a.id;
        const n = Math.floor(a.steps), between = n >= b.steps && n >= a.goal?.n && n <= b.goal?.n && n <= this.deep;
        this.greet(a, b, C.meet.stop, () => between && this.aside(state, a, b, n, MID, C.word.near));
      }
    }
  }
  /** Two people coming towards each other along a level: the same, where they are. */
  cross(state, floor) {
    floor.sort((a, b) => a.n - b.n || a.x - b.x);
    for (let i = 0; i < floor.length; i++) {
      const a = floor[i];
      for (let j = i + 1; j < floor.length && floor[j].n === a.n && floor[j].x - a.x < C.meet.across; j++) {
        const b = floor[j];
        if (a.flip || !b.flip || a.stop || b.stop || a.met === b.id) continue;
        a.met = b.id; b.met = a.id;
        this.greet(a, b, C.meet.stopHere, () => this.aside(state, a, b, a.n, (a.x + b.x) / 2, C.word.beside));
      }
    }
  }
  /** On their feet, and with nothing that will not wait. */
  free(w) { return w.alpha === 1 && !w.climbs && !w.held && !w.wait && !w.dead && !w.waits && !w.over && !w.baby && !w.c.hurt && w.c.age >= G.stands && w.goal?.why !== 'crew' && w.goal?.why !== 'out'; }
  /** They stop for a word if `aside` finds them somewhere, or put a hand up, or go on by. */
  greet(a, b, stops, aside) {
    if (this.now < (a.talked || 0) || this.now < (b.talked || 0)) return;
    const known = !!a.c.bonds?.[b.id], luck = own(a.id * 31 + b.id, Math.floor(this.now / 60));
    if (luck < (known ? Math.max(C.meet.friendsStop, stops) : stops) && !a.stop && !b.stop && aside()) return;
    if (luck > 1 - (known ? 1 : C.meet.nod)) { a.hail = this.now + C.meet.hailFor + own(a.id, 5) * 0.3; b.hail = this.now + C.meet.hailFor; }
  }
  /** Out of the way for a word: the two places nearest to x on level n, if its lamps are on. */
  aside(state, a, b, n, x, near) {
    if (!litLevel(state, n)) return false;
    let best = null;
    for (const p of this.spots(state, n).visit) {
      if (p.group.length !== 2 || p !== p.group[0] || p.a !== 'talk' || p.group.some((q) => this.held.has(q))) continue;
      const d = Math.abs((p.x + p.group[1].x) / 2 - x);
      if (d < near) { near = d; best = p.group; }
    }
    if (!best) return false;
    [a, b].forEach((w, i) => { const place = best[i]; w.stop = { n, place, who: (i ? a : b).id }; this.held.set(place, w); w.talked = this.now + C.word.again; });
    return true;
  }

  // ---------------------------------------------------- once they are there ---

  /** Seconds they stay as they are. */
  stays(w) {
    const k = own(w.id + w.turns * 71, 51), why = w.goal?.why;
    if (w.place?.a === 'queue') return C.served * (0.7 + k * 0.6);
    return within(why === 'work' ? (w.off ? C.offPost : C.atPost) : why === 'crew' || why === 'tend' ? C.atPost.map((s) => s * 0.7) : isChild(w.c) && why !== 'bed' ? C.childStays : w.place?.a === 'dance' ? C.dances : C.stayFor, k);
  }

  live(state, w) {
    if (w.stop) { this.word(w); return; }
    const place = w.place;
    if (!place) return;
    if (this.held.get(place) !== w) { w.still = false; w.place = null; return; }
    if (place.a === 'queue') { this.wait(state, w); return; }
    if (this.now < w.until && !this.asleepBy(place)) return;
    const why = w.goal.why, all = place.all;
    w.turns++;
    w.until = this.now + this.stays(w);
    if (why === 'work') { this.about(state, w, all); return; }
    if (why === 'bed' || why === 'cot' || why === 'clinic' || w.waits) return;
    if (why === 'home' && this.nurse(w)) return;
    if (w.load === 'tray' || w.load === 'crate' || (w.load === 'bag' && why === 'home')) w.load = null; // finished, or put away
    if (why === 'crew' || why === 'tend') { const next = this.pick(state, w, why === 'tend' ? all.work : this.buildersAt(state, all, w.goal)); if (next) this.go(w, next); return; }
    const mates = this.with(w), child = isChild(w.c);
    if (!child && mates.length && own(w.id + w.turns, 52) < C.linger) return; // good company
    const next = this.pick(state, w, all.visit);
    if (!next) return;
    this.go(w, next);
    // One of them runs and another is after them.
    if (child && w.c.age >= G.stands) {
      const other = (this.levels.get(w.n) || []).find((q) => q !== w && q.still && q.n === w.n && q.goal?.why !== 'bed' && q.place?.extra && isChild(q.c) && q.c.age >= G.stands);
      const beside = other && all.visit.filter((p) => !this.held.has(p)).sort((a, b) => Math.abs(a.x - next.x) - Math.abs(b.x - next.x))[0];
      if (beside) this.go(other, beside);
    }
  }
  /** At home with somebody new: up out of the cot for a while, and back. */
  nurse(w) {
    const small = this.who.get(w.baby);
    if (small) { w.baby = null; small.hidden = false; return false; }
    if (own(w.id + w.turns, 57) > C.nurses) return false;
    const mine = (this.levels.get(w.n) || []).find((q) => q.goal?.why === 'cot' && q.still && !q.hidden && w.c.bonds[q.id] === 'child');
    if (!mine || w.place?.a === 'sit') return false;
    w.baby = mine.id; mine.hidden = true;
    return true;
  }
  go(w, place) { this.take(w, place); w.turns++; }

  /** At work they get up now and then: across to another bench, or with a crate, and back to their own. */
  about(state, w, all) {
    const room = roomOn(state, w.n), mine = all.work[room?.staff.indexOf(w.id) ?? -1];
    if (w.off || (mine && w.place !== mine && !this.held.has(mine))) { w.off = false; if (w.load === 'crate') w.load = null; if (mine && !this.held.has(mine)) this.go(w, mine); return; }
    if (own(w.id + w.turns, 53) > C.getUp || this.held.get(mine) !== w) return;
    const open = [...all.work.slice(room.staff.length), ...all.visit.filter((p) => p.extra)].filter((p) => !this.held.has(p) && Math.abs(p.y - feetOn(w.n)) < C.steps);
    if (!open.length) return;
    w.off = true;
    if (C.crates.includes(room.type) && own(w.id + w.turns, 54) < C.crated) w.load = 'crate';
    this.go(w, open[Math.floor(own(w.id + w.turns, 55) * open.length)]);
  }

  /** In a line: up one when there is room, and away with a tray or a bag from the front of it. */
  wait(state, w) {
    const all = this.spots(state, w.n), i = all.line.indexOf(w.place);
    if (i < 0) { this.leave(w); this.arrive(state, w); return; }
    if (i > 0) { if (!this.held.has(all.line[i - 1])) this.go(w, all.line[i - 1]); return; }
    if (this.now < w.since + C.served) return;
    w.served = true; w.load = roomOn(state, w.n)?.type === 'market' ? 'bag' : 'tray';
    const next = this.pick(state, w, all.visit);
    if (next) this.go(w, next); else w.load = null;
  }

  /** A word on the landing: until both have had it, or the other is not coming. */
  word(w) {
    const other = this.who.get(w.stop.who);
    if (other?.stop?.n === w.stop.n && other.stop.who === w.id && other.still && !w.stop.met) { w.stop.met = other.stop.met = true; w.until = other.until = this.now + within(C.word.lasts, own(w.id + other.id, 56)); }
    if (this.now < w.until) return;
    this.held.delete(w.stop.place); w.stop = null; w.still = false;
  }

  // ----------------------------------------------------- the player's hand ---

  /** Somebody picked up is nowhere until they are put down, and then they are there. */
  hand(state, cam) {
    if (cam.carry) { this.carried = { id: cam.carry.id, ...cam.worldAt?.(cam.carry.clientX, cam.carry.clientY) }; return; }
    const was = this.carried, w = was && this.who.get(was.id);
    this.carried = null;
    if (!w || was.y == null) return;
    const n = Math.floor(was.y / FLOOR_H) + 1;
    if (w.c.room !== String(n)) return; // back to where they were
    this.leave(w);
    Object.assign(w, { n, steps: null, round: null, x: clamp(clearOfStair(was.x), 8, WORLD_W - 8), y: feetOn(n) + w.lane, still: false, off: false, load: null, goal: { n, why: 'put', over: true }, next: 0, alpha: 1, behind: false, move: null });
  }
}
