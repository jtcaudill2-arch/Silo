/**
 * crowd.js: where everybody has got to.
 *
 * dayplan.js says where somebody would like to be. This walks them there, a
 * step at a time, up and down the stair and across the floor to a place of
 * their own, and remembers it from one frame to the next. That is why nobody
 * ever jumps: whatever changes, they start from where they are.
 *
 * Here `n` is a storey, because that is what feet and steps are on. A timetable
 * knows floors: `where` makes the one into the other, and a goal keeps the
 * `floor` it came from.
 *
 * It is a memory of the picture and nothing else. It lives on the camera, is
 * never saved, and is made again from the timetable when a silo is opened.
 */
import { BAL } from '../config/balance.js';
import { everybody, isChild, canWork } from '../sim/people.js';
import { roomOn, isBusy } from '../sim/reckon.js';
import { shiftFraction, isLit } from './lit.js';
import { isLoaded, hallOn } from './art.js';
import { floorOf, mainOf, inUseOf, topOf, storeyAt } from './decks.js';
import { placesIn, placesOn, FEET, clearOfStair, waterOn } from './spots.js';
import { TRAIN, nextIn } from './train.js';
import { walkNow, timetable } from './walk.js';
import { waitsOutside } from './yard.js';
import { planNow, planLeg, bedsOf, litFloor, cutting, own } from './dayplan.js';

const R = BAL.render, C = R.crowd, G = R.growing, FLOOR_H = R.floorHeight, WORLD_W = R.floorWidth, MID = WORLD_W / 2;
const feetOn = (n) => topOf(n) + FEET;
const within = ([a, b], k) => a + (b - a) * k;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** This near the pole somebody is in front of the stair rather than behind it. */
const LANDING = R.stairWidth / 2 + 6;
/** Out on the open ground: world units a second, and how far off they are first and last seen. */
export const OUTSIDE = { speed: 34, far: 165 };
const side = (trip) => (Number(trip) % 2 ? 1 : -1); // they go one way, all of them, and come home by it
/**
 * Squads that are sent out go together: up the stair one behind another, into a
 * line two by two before the big door, and through it in turn once all of them
 * are there. How much quicker they walk than on other days; how many storeys a
 * second they climb; how far apart they are on the stair, in storeys; how far one
 * pair is from the next in the line, at the most, and how long all of it may be,
 * in world units, and how far from the door it begins; the longest the first of
 * them waits for the last; and the seconds from one to the next through the door,
 * both ways.
 */
const MARCH = { floor: 1.3, stair: 1.6, behind: 0.4, line: [11, 72], from: 12, waits: 14, apart: 0.42 };
/** What is in somebody's arms when they bring one of these home. Anything else is in a crate. */
const BROUGHT = { orchard: 'tree', station: 'map', pool: 'map', page_1: 'board', page_2: 'board', page_3: 'board' };
const HOMELY = new Set(['bed', 'home', 'cot']);
/** What somebody has come home with, and puts away there. */
const THINGS = new Set(['bag', 'goods', 'sack']);
/** Raiders are inside: how much quicker everybody is across a storey, the least of it on the stair, on how many floors under the last broken one they stop, and after how long they come out again. */
const FLEE = { speed: 4.4, steps: 3, floors: 4, back: 5 };
/** Somebody new on the way to their first bed: how much quicker across a storey, and the seconds the stair takes them at the most. */
const NEW = { speed: 1.5, stair: 8, most: 1.75 };
/** Who carries a crate about, beside those in balance.js. */
const CRATED = new Set([...C.crates, 'orchard', 'armory', 'station']);
/** In the Pool: world units a second swimming, up the ladder and down the slide, how long somebody sits at the top first, how quickly they are in or out of the water, and how long they have to be to stand on its floor. */
const SWIM = { speed: 9, climb: 9, slide: 46, sits: 0.7, dips: 2.2, tall: 13, alone: 7 };

/** Somewhere on the stair: `at` may be between two storeys, and `up` is which way they are going. The steps wind round the pole once a storey. */
export function stepsAt(at, up, radius = C.radius[up ? 0 : 1]) {
  const drop = at * FLOOR_H - (FLOOR_H - FEET), a = -(drop / FLOOR_H) * Math.PI * 2 - Math.PI / 2; // how far down the shaft, and round it
  return { x: MID + Math.cos(a) * radius, y: drop - Math.sin(a) * 1.5, behind: Math.sin(a) > 0.1, flip: (Math.sin(a) > 0) === up };
}

/** The crowd on this camera, brought up to now. */
export function follow(state, cam) {
  const crowd = (cam.crowd ||= new Crowd());
  crowd.advance(state, cam);
  return crowd;
}

/** The storey the train stops on, if it is running and there is light to get off by. */
const trainStops = (state) => { const r = Object.values(state.silo.rooms).find((q) => q.type === 'station'); return r && isLit(state, r) ? mainOf(r.floor) : 0; };
/** The storeys of a floor anybody can be on, the lower one first. */
const decksOf = (state, floor) => { const r = roomOn(state, floor); return r ? inUseOf(r) : [mainOf(floor)]; };
/** So many are drawn on one storey. Whoever would be one too many is at home and not to be seen, as in any big house. */
const MOST = 24;
/** They have to be where they are, however many there are. */
const MUST = new Set(['work', 'gate', 'guard', 'hold', 'out']);

class Crowd {
  constructor() {
    this.state = null;
    this.starts = new Map(); // person id -> where somebody new will set off from: see comings.js
    this.clear();
  }

  clear() {
    this.who = new Map(); // person id -> how far they have got
    this.held = new Map(); // place -> whoever has it
    this.decks = new Map(); // storey -> whoever is on it, or on the way there
    this.steps = { up: [], down: [] }; // where on the stair everybody is, each way
    this.fled = { up: [], down: [] }; // and of those, whoever runs from raiders
    this.waiting = new Map(); // and who is beside it, waiting to step on
    this.grief = new Map(); // person id -> until when they miss somebody
    this.now = this.ago = 0; // seconds, of the time people live in
    this.greets = 0; // until when whoever is in the hall waves at somebody new
    this.fast = false; // the clock runs too fast to walk by, or not at all: everybody goes round their own day
    this.rev = this.tallied = null;
    this.carried = null;
    this.list = null;
    this.outside = []; // on the open ground on the way to the big door or from it: {c, out, at, load, holds, side}. `at` is when they went through it, or will
    this.inside = null; // raiders inside, while they are: see walk.js
    this.trips = new Map(); // trip id -> the trip, as long as anybody of it is on the way: what they bring is on it
    this.marches = new Map(); // trip id -> who is still to go through the door: {who, line: whoever stands before it, in that order, opens: when it does whoever is missing, next}
    this.view = null; // the storeys on the glass, and `low`, the last one on it when one looks at the Gate
    this.train = null; // the one that is bringing somebody: {group, at, n, count}: when it is heard, on which storey, and how many get off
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
    const range = cam.visibleFloorRange(), view = this.view = { from: range.first - 1, to: range.last + 1, low: 0 };
    view.low = range.first <= 1 ? view.to : Math.ceil((cam.viewWorldH?.() || 0) / FLOOR_H) + 1;
    if (this.rev !== state.rev) this.sync(state);
    if (walkNow() !== this.inside) this.alarm(state, walkNow());
    this.hand(state, cam);
    if (state.settings.reducedMotion) { this.now += went; this.stand(state); return; }
    for (let left = went; left > 1e-6; left -= C.step) this.run(state, Math.min(left, C.step), view);
    if (this.outside.length) this.outside = this.outside.filter((p) => (p.out ? this.now - p.at < OUTSIDE.far / OUTSIDE.speed : p.at > this.now));
    this.list = null;
  }

  /** Raiders are inside: whoever is on their way goes down and away from it, ahead of them. And when they are gone, out again and on with the day. */
  alarm(state, plan) {
    this.inside = plan;
    const FLED = (w) => w.goal?.why === 'flee' || w.goal?.why === 'hold';
    if (!plan) { for (const w of this.who.values()) if (FLED(w)) { w.goal = { ...w.goal, over: true }; w.next = this.now + own(w.id, 91) * FLEE.back; } return; }
    const { deepest, down, stop } = timetable(plan, state), way = new Set([1, ...plan.floors]), open = state.silo.floors.filter((f) => litFloor(state, f.n) && !way.has(f.n)), under = open.filter((f) => mainOf(f.n) > deepest + 1);
    const safe = (under.length ? under : open).slice(0, FLEE.floors), law = plan.stop && roomOn(state, plan.stop)?.staff;
    this.quick = Math.max(FLEE.steps, down * 0.97); this.deep = deepest;
    let held = 0;
    for (const w of [...this.who.values()]) {
      if (w.over || w.away || w.hidden || w.dead || w.waits || w.c.hurt || w.c.age < G.stands || !safe.length) continue;
      const was = w.goal?.why === 'work';
      if (law?.includes(w.id) && held < 3) this.send(state, w, { n: stop, floor: plan.stop, why: 'hold', i: held++, was: true }); // the Sheriff's people wait for them on the stair
      else if (w.steps != null ? w.steps < deepest + 1 : way.has(floorOf(w.n))) { w.load = null; w.stop = null; this.send(state, w, this.where(state, w, { n: safe[w.id % safe.length].n, why: 'flee', was })); }
      else continue;
      w.next = this.now; if (w.steps != null) { w.floors = this.quick; w.up = w.goal.n < w.steps; }
    }
  }

  /** From the clock to rounds, or back. Everybody carries on from where they are: nobody sets off because of it. */
  pace(fast) {
    this.fast = fast;
    for (const w of this.who.values()) if (fast) this.legOf(w, own(w.id, 21)); else w.next = this.now + own(w.id, 22) * C.catchUp;
  }
  /** Which part of their round this is, and how much of it is left. */
  legOf(w, k) {
    w.leg = w.goal?.why === 'work' || w.goal?.why === 'school' ? 1 : ['visit', 'friend', 'bench'].includes(w.goal?.why) ? 2 : 0;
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
      this.put(state, w, this.where(state, w, fast ? planLeg(state, p, w.leg) : planNow(state, p, this.when(state, ago))));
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
    for (const t of state.trips) this.trips.set(t.id, t);
    const group = waitsOutside(state) ? null : state.group, waiting = new Map((group?.people || []).map((p) => [p.id, p])), start = this.starts;
    for (const p of everybody(state)) {
      const w = this.who.get(p.id);
      if (!w) { this.add(p, start.get(p.id) || (seating ? null : { n: 1, x: C.gate.door, fade: true, load: 'bag' })); continue; }
      w.c = p;
      if (w.waits) { w.waits = false; w.newcomer = true; w.next = this.now + w.turn * C.gate.apart; w.goal = { ...w.goal, over: true }; } // let in: off they go, one after another
      if (w.home !== p.home) { if (w.home != null && p.home != null && !w.load && p.age >= C.movers.age) w.move = { from: w.home, to: p.home }; w.home = p.home; }
      if (p.out) w.trip = p.out;
      else if (w.away) { // home again, one after another, with what they have
        w.away = w.through = false; w.back = true; this.loadUp(w, back);
        w.wait = this.nears(state, w, back++ * MARCH.apart, side(w.trip)); w.x = C.gate.door; w.y = feetOn(1); w.goal = { ...w.goal, over: true };
      } else if (w.goal?.why === 'out' && !w.over) { w.load = null; w.through = false; } // they need not go after all
    }
    for (const id of this.trips.keys()) if (!state.trips.some((t) => t.id === id)) this.trips.delete(id);
    this.muster(state, seating);
    let i = 0;
    for (const p of waiting.values()) {
      const train = !seating && group.from === 'train' && trainStops(state);
      let w = this.who.get(p.id);
      if (!w && train) { // off the train, and up the stair to ask
        if (this.train?.group !== group.id) this.train = { group: group.id, at: nextIn(this.now), n: train, count: group.people.length };
        w = this.add({ ...p, door: true }, { n: train, x: TRAIN.doors[i % TRAIN.doors.length], fade: true, wait: Math.max(0, this.train.at + TRAIN.opens - this.now) + i * TRAIN.apart });
      }
      // With a squad, they are behind it.
      if (!w) {
        w = this.add({ ...p, door: true }, seating ? null : { n: 1, x: C.gate.door, fade: true, wait: back * MARCH.apart + (i * C.gate.apart) / 2 });
        if (!seating) w.next = this.now + (w.wait = this.nears(state, w, w.wait, back ? this.outside.at(-1)?.side : 1, 'bag'));
      }
      w.waits = true; w.turn = i++; w.load = 'bag'; w.goal ||= { n: 1, floor: 1, why: 'gate' };
    }
    for (const w of this.who.values()) {
      if (state.people[w.id] || waiting.has(w.id) || w.over) continue;
      w.over = true;
      if (waitsOutside(state)?.people.some((p) => p.id === w.id)) { this.leave(w); w.dead = true; continue; } // out to where yard.js has them
      if (!state.graves.some((g) => g.id === w.id)) { this.send(state, w, { n: 1, floor: 1, why: 'out' }); w.load = 'bag'; continue; }
      this.leave(w); w.dead = true;
      for (const id of Object.keys(w.c.bonds || {})) this.grief.set(Number(id), this.now + C.griefFor);
    }
    start.clear();
    if (!seating) this.resettle(state);
  }
  /** They walk up to the big door over the open ground, and are through it after so many seconds. */
  nears(state, w, wait, side, load = w.load) {
    if (state.settings.reducedMotion) return wait;
    const takes = wait + OUTSIDE.far / OUTSIDE.speed;
    this.outside.push({ c: w.c, out: false, at: this.now + takes, load, holds: w.holds, side });
    return takes;
  }
  /** What the `i`th of them has with them on the way home: the first has what they went for, every other one a sack of scrap, and the rest their own things. */
  loadUp(w, i) {
    const t = this.trips.get(w.trip), won = t?.won && !w.c.hurt;
    w.load = won && t.treasure && !i ? 'goods' : won && t.scrap && i % 2 ? 'sack' : 'bag';
    w.holds = w.load === 'goods' ? BROUGHT[t.treasure] || null : null;
  }
  /** Squads have been sent out: whoever of them has not gone yet sets off now, whatever they were doing. */
  muster(state, seating) {
    for (const t of state.trips) {
      if (this.marches.has(t.id)) continue;
      const who = seating ? [] : t.who.map((id) => this.who.get(id)).filter((w) => w && !w.away);
      this.marches.set(t.id, { who, line: [], opens: Infinity, next: 0 });
      who.forEach((w, i) => {
        if (w.stop) { this.held.delete(w.stop.place); w.stop = null; w.still = false; }
        const small = this.who.get(w.baby); if (small) small.hidden = false; // back in the cot
        w.baby = null; w.rank = i; w.through = false; w.next = this.now;
      });
    }
    for (const id of this.marches.keys()) if (!state.trips.some((t) => t.id === id)) this.marches.delete(id);
  }
  /** Nobody watches them come up through the whole silo: whoever goes out and is not on the glass is on the stair just under what one sees from the Gate, one behind another. */
  nearer(w) {
    const at = w.steps ?? w.n, view = this.view, up = view && view.low + w.rank * MARCH.behind;
    if (!view || w.rank == null || (at >= view.from && at <= view.to) || at <= up) return;
    this.leave(w);
    Object.assign(w, { n: Math.ceil(up), s: C.stairSize, alpha: 1, hidden: false, round: null, wet: false, dip: 0, ride: undefined });
    this.onto(w, 1, true); w.steps = up; const { x, y } = stepsAt(up, true); Object.assign(w, { x, y });
  }
  /** Is the first of a line on the way through the big door, or the next about to be? */
  get leaves() { for (const m of this.marches.values()) if (m.opens === 0 && m.line.some((w) => w.c.out && this.who.get(w.id) === w)) return true; return false; }
  /** Before the big door: is it their turn to go through? */
  turn(w) {
    const m = this.marches.get(w.trip);
    if (!m || w.through) return true;
    while (m.line.length && (!m.line[0].c.out || this.who.get(m.line[0].id) !== m.line[0])) m.line.shift(); // it was over for them before they were through
    if (!m.line.includes(w)) { m.line.push(w); if (m.opens === Infinity) m.opens = this.now + MARCH.waits; }
    if (m.line[0] !== w || this.now < m.next || (this.now < m.opens && m.line.filter((q) => q.lined).length < m.who.filter((q) => !q.away && !q.through && q.c.out && this.who.has(q.id)).length)) return false;
    m.line.shift(); m.next = this.now + MARCH.apart; m.opens = 0;
    return (w.through = true);
  }

  /** A storey that has been built or made better has new places. Whoever was there keeps the one that is where theirs was, or finds another. */
  resettle(state) {
    const lost = [];
    for (const w of this.who.values()) {
      if (w.stop && w.stop.place.all !== this.spots(state, w.stop.n)) { this.held.delete(w.stop.place); w.stop = null; w.still = false; }
      if (w.place && w.place.all !== this.spots(state, w.goal.n)) lost.push([w, w.place, w.still]);
    }
    for (const [w] of lost) this.take(w, null);
    for (const [w, old, still] of lost) {
      const all = this.spots(state, w.goal.n), kind = ['work', 'visit', 'beds', 'line', 'guard'].find((k) => old.all[k].includes(old));
      const same = [...all[kind], ...all.visit].find((p) => Math.abs(p.x - old.x) < 0.5 && Math.abs(p.y - old.y) < 0.5 && !this.held.has(p));
      if (same) this.take(w, same, still);
    }
    for (const [w] of lost) if (!w.place && w.steps == null && w.n === w.goal.n) this.arrive(state, w);
  }

  add(p, from) {
    const w = {
      id: p.id, c: p, home: p.home, n: from?.n ?? 1, x: from?.x ?? MID, y: feetOn(from?.n ?? 1), s: 1, alpha: from?.fade ? 0 : 1, steps: null, up: false,
      lane: (own(p.id, 31) - 0.3) * C.lanes, pace: 1 + (own(p.id, 32) - 0.5) * 2 * C.own,
      goal: null, place: null, still: false, since: this.now, until: 0, next: this.now + (from?.wait || 0), wait: from?.wait || 0, along: own(p.id, 33) * C.stride, flip: false, load: from?.load || null, newcomer: !!from && p.age >= G.stands, turns: 0, leg: 0, legEnds: 0,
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

  /** The places on this storey as things are. One with nothing on it, or being built, is bare floor. */
  spots(state, n) {
    const room = roomOn(state, floorOf(n));
    if (!room) return placesIn({ type: hallOn(n), rank: state.silo.floors[floorOf(n) - 1]?.open ? 1 : 2, storey: n });
    return isBusy(state, room) && room.fresh ? placesIn({ type: hallOn(n), rank: 2, storey: n }) : placesOn(state, room, n);
  }

  /**
   * A goal with the floor of the timetable made into a storey of it. Beds are
   * where they are. A crew is half of it upstairs, and stays where it is unless
   * there are two fewer on the other storey. Everybody else goes where whoever
   * they are out with goes, or to either of the two that has room.
   */
  where(state, w, goal) {
    if (!goal) return goal;
    const floor = goal.n, { why, who } = goal, decks = decksOf(state, floor), on = (n) => ({ ...goal, floor, n }), now = w.goal?.floor === floor && decks.includes(w.goal.n) ? w.goal : null;
    if (decks.length < 2 || why === 'fetch' || (why === 'crew' && goal.at !== 'room')) return on(decks[0]);
    if (HOMELY.has(why) || why === 'move') return on(decks[bedsOf(state).get(w.id)?.up ? 1 : 0]);
    if (why === 'crew') return on(decks[goal.i % 2]);
    if (why === 'work') {
      const here = decks.map((n) => roomOn(state, floor).staff.filter((id) => id !== w.id && this.who.get(id)?.goal?.why === 'work' && this.who.get(id).goal.n === n).length), i = now?.why === 'work' ? decks.indexOf(now.n) : 0;
      return on(here[i] > here[1 - i] + (now ? 1 : 0) ? decks[1 - i] : decks[i]);
    }
    if (now?.why === why) return on(now.n);
    const them = who != null && this.who.get(who)?.goal, n = them?.floor === floor && decks.includes(them.n) ? them.n : decks[own(who == null ? w.id : Math.min(w.id, who), 37) < 0.5 ? 0 : 1];
    return on(this.full(state, n, w) ? decks.find((q) => q !== n) : n);
  }

  /** A place of their own where they have just got to, for what they came for. Null if it is full. */
  choose(state, w) {
    const { why, n } = w.goal, all = this.spots(state, n), free = (p) => p && (!this.held.has(p) || this.held.get(p) === w);
    if (why === 'work') { if (w.post?.all !== all || !free(w.post)) w.post = all.work.find(free); return w.post || this.pick(state, w, all.visit); }
    if (!MUST.has(why) && !w.waits && (this.decks.get(n) || []).filter((q) => q !== w && q.place && q.goal?.n === n).length >= MOST) return null;
    if (why === 'crew') return this.pick(state, w, this.buildersAt(state, all, w.goal));
    if (why === 'tend') return this.pick(state, w, all.work);
    if (why === 'bench') return this.pick(state, w, all.visit.filter((p) => p.a === 'sit' && !p.extra)) || this.pick(state, w, all.visit);
    if (why === 'flee') return this.pick(state, w, all.visit);
    if (why === 'hold') { const side = [1, -1, 1][w.goal.i], p = { x: MID + side * (w.goal.i > 1 ? 34 : 23), y: feetOn(n), s: 1, a: 'hold', flip: side > 0, all }; p.group = [p]; return p; }
    if (why === 'guard') return free(all.guard[w.goal.i]) ? all.guard[w.goal.i] : all.guard.find(free) || this.pick(state, w, all.visit);
    if (why === 'bed' || why === 'clinic') {
      const i = bedsOf(state).get(w.id)?.i, bed = why === 'bed' && free(all.beds[i]) ? all.beds[i] : all.beds.find(free);
      if (bed) return bed;
    }
    if (why === 'cot') return all.visit.filter((p) => p.extra && free(p))[w.id % 5] || this.pick(state, w, all.visit);
    if (all.line.length && !w.served && w.c.age >= G.teen / 2) { const i = all.line.findIndex((p, k) => all.line.slice(k).every(free)); if (i >= 0) return all.line[i]; }
    return this.pick(state, w, all.visit);
  }
  /** Where a crew stands: the posts of a building site, the open floor of a place being made better, round the top of the next cut, or between its doors. */
  buildersAt(state, all, { at }) {
    const floor = all.visit.filter((p) => p.extra), off = (p) => Math.abs(p.x - MID);
    if (at === 'site' && all.work.length) return all.work;
    if (at === 'stair') return floor.sort((a, b) => off(a) - off(b)).slice(0, 7);
    if (at === 'cut') { const far = (cutting(state)?.wide ?? MID) - C.crew.clear; return [...all.work, ...floor].filter((p) => off(p) < far); }
    return floor;
  }

  /** The best of these for them: beside somebody they know, or somebody on their own, and never where anybody is. */
  pick(state, w, places) {
    const p = w.c, child = isChild(p), here = this.decks.get(w.goal.n) || [], love = Object.keys(p.bonds || {}).find((id) => p.bonds[id] === 'partner');
    const coming = love && here.some((q) => q.id === Number(love) && q.goal?.n === w.goal.n);
    let best = null, most = -Infinity;
    for (let i = 0; i < places.length; i++) {
      const at = places[i];
      if (this.held.has(at) || at === w.place) continue;
      if ((child && at.a === 'dance' && p.age < G.teen) || this.asleepBy(at)) continue;
      if (at.small ? p.age >= G.teen || p.age < G.stands : at.deep && p.age < (at.a === 'swim' || at.a === 'slide' ? SWIM.alone : G.teen)) continue; // nobody is out of their depth
      let v = own(w.id * 13 + w.turns, i) * 26 - Math.abs(at.x - w.x) * 0.03, others = 0;
      for (const q of at.group) {
        const them = q !== at && this.held.get(q);
        if (!them) continue;
        others++;
        v += p.bonds?.[them.id] ? 90 : isChild(them.c) === child ? 15 : -25;
      }
      if (!others && at.group.length === 2) v += coming ? 30 : at.a === 'dance' ? -22 : 0;
      if (at.a === 'sit') v += w.load === 'tray' ? 34 : 9;
      if (at.wet) v += at.small || at.a === 'slide' ? 40 : 24; // what they came for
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
    if (!litFloor(state, g.floor) || !decksOf(state, g.floor).includes(g.n)) return false;
    if (g.why === 'work') return p.room === String(g.floor) && canWork(p);
    if (HOMELY.has(g.why)) return p.home === String(g.floor);
    if (g.why === 'out') return !!p.out;
    if (g.why === 'flee' || g.why === 'hold') return !!this.inside;
    if (g.why === 'guard') return state.silo.rooms[p.room]?.type === 'barracks' && canWork(p);
    return true;
  }

  /** Ask what they want now, and set them off if it is something else. */
  think(state, w) {
    w.next = this.now + C.thinkEvery * (0.7 + own(w.id, 41) * 0.6);
    const p = state.people[w.id], fine = this.holds(state, w);
    if (p?.out && !w.away && !w.leaving && !w.through) this.nearer(w);
    if (!p || w.waits || w.over || w.stop) { if (w.waits && w.c.age < G.stands) this.small(state, w, w.goal); return; }
    if (fine && (!w.still || w.goal.why === 'flee' || w.goal.why === 'hold')) return; // let them finish the walk they are on, and stay where it is safe
    const goal = this.wants(state, p, w, fine);
    if (p.age < G.stands) { this.small(state, w, goal); return; }
    if (!goal) { this.leave(w); w.hidden = true; w.goal = null; return; }
    const same = fine && goal.n === w.goal.n && (goal.why === w.goal.why || (this.fast && HOMELY.has(goal.why) && HOMELY.has(w.goal.why)));
    if (!same) { this.send(state, w, goal); return; }
    if (this.fast && w.legEnds === Infinity) w.legEnds = this.now + within(C.legs[w.leg], own(w.id + w.turns, 23));
    if (w.hidden) { w.hidden = false; this.arrive(state, w); } // is there a place for them yet?
  }
  wants(state, p, w, fine) {
    const move = ((w.newcomer || w.back) && this.settling(state, w)) || (w.move && this.moving(state, w));
    if (move) return this.where(state, w, move);
    if (this.fast && fine && this.now >= w.legEnds) { w.leg = (w.leg + 1) % 3; w.legEnds = Infinity; } // counted from when they get there
    const goal = this.fast ? planLeg(state, p, w.leg) : planNow(state, p, this.when(state, this.ago));
    // Too many there already, or on the way: home, and somewhere else another day.
    const to = this.where(state, w, goal), out = to && (to.why === 'visit' || to.why === 'friend') && to.n !== w.goal?.n && p.home != null && litFloor(state, Number(p.home));
    return out && this.full(state, to.n, w) ? this.where(state, w, { n: Number(p.home), why: 'home' }) : to;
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
    const here = (this.decks.get(n) || []).filter((q) => q !== w && q.goal?.n === n);
    return here.length >= MOST || here.filter((q) => q.goal.why !== 'work').length >= this.spots(state, n).visit.length - 2;
  }

  send(state, w, goal) {
    this.leave(w);
    if (w.goal?.floor !== goal.floor) { w.served = false; if (w.load === 'tray' || w.load === 'crate') w.load = null; }
    if (goal.why === 'errand') w.load = 'crate';
    if (goal.why === 'out' && !w.over) w.load = 'bag'; // a squad takes what it needs for some days
    if (goal.why === 'work' && w.n === goal.n) w.wet = false; // else whoever has swum keeps their swimming things on as far as the stair
    w.ride = undefined;
    w.goal = goal; w.still = false; w.hidden = false; w.turns++;
    (this.decks.get(goal.n) || this.decks.set(goal.n, []).get(goal.n)).push(w);
    if (w.steps == null && w.n === goal.n && goal.why !== 'out') this.arrive(state, w);
  }
  /** On the storey they were going to: a place there. */
  arrive(state, w) {
    if (!this.take(w, this.choose(state, w))) w.hidden = true;
  }

  /** Somebody new goes home first, to put their bag down. */
  settling(state, w) {
    const home = Number(w.c.home);
    if (w.c.home != null && litFloor(state, home) && !w.c.out && !w.c.hurt && !(floorOf(w.n) === home && w.still && w.goal.why === 'home' && this.now > w.since + C.movers.packs)) return { n: home, why: 'home' };
    w.newcomer = w.back = false; if (THINGS.has(w.load)) w.load = null;
    return null;
  }
  /** Moving home: back for their things, and up or down the stair with them. */
  moving(state, w) {
    const { from, to } = w.move, old = Number(from), home = Number(to);
    if (w.c.home !== to || !litFloor(state, home) || w.c.out || w.c.hurt || state.silo.rooms[from]?.type !== 'residences' || !litFloor(state, old)) { w.move = null; if (w.load === 'box') w.load = null; return null; }
    if (w.load !== 'box') {
      if (floorOf(w.n) === old && w.still && w.goal.why === 'fetch' && this.now > w.since + C.movers.packs) w.load = 'box'; else return { n: old, why: 'fetch' };
    }
    if (floorOf(w.n) === home && w.still && w.goal.why === 'move' && this.now > w.since + C.movers.packs) { w.load = null; w.move = null; return null; }
    return { n: home, why: 'move' };
  }

  /** Straight there, for whoever has no walk to show. */
  put(state, w, goal) {
    this.leave(w);
    w.goal = goal; w.steps = null; w.hidden = !goal; w.turns++;
    if (!goal) return;
    if (goal.why === 'out') { w.away = true; w.alpha = 0; w.n = 1; w.x = C.gate.door; w.y = feetOn(1); return; }
    w.n = goal.n; w.x = clearOfStair(own(w.id, 34) * WORLD_W); w.y = feetOn(w.n) + w.lane; // there may be no place for them yet
    (this.decks.get(goal.n) || this.decks.set(goal.n, []).get(goal.n)).push(w);
    this.arrive(state, w);
    if (w.place) { w.x = w.place.x; w.y = w.place.y; w.flip = w.place.flip; w.s = w.place.s; }
    w.wet = !!w.place?.wet; w.alpha = w.hidden ? 0 : 1; w.still = true; w.since = this.now; w.until = this.now + this.stays(w) * own(w.id, 35); w.climbs = false;
  }
  /** Reduced motion: everybody is there, and nobody walks. */
  stand(state) {
    if (this.stood === `${state.rev}` && this.now < this.standAt) return;
    this.stood = `${state.rev}`; this.standAt = this.now + 1;
    for (const w of [...this.who.values()]) {
      const p = state.people[w.id];
      if (w.over) { this.leave(w); this.who.delete(w.id); continue; }
      const goal = p && !w.waits ? this.where(state, w, planNow(state, p, this.when(state))) : w.goal;
      if (w.waits ? !w.place : !w.goal || !goal || goal.n !== w.goal.n || goal.why !== w.goal.why || w.steps != null || !w.still || !!w.away !== !!p?.out) { w.away = false; this.put(state, w, goal); }
    }
    this.list = null;
  }

  // -------------------------------------------------------- a step further ---

  run(state, t, view) {
    this.now += t;
    const cut = cutting(state); this.deep = cut ? mainOf(cut.floor - 1) : Infinity; // the stair goes no further than this: below it there is a ladder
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

  /** Who is on each storey, or on their way to it. */
  tally() {
    this.tallied = this.now;
    this.decks.clear();
    for (const w of this.who.values()) {
      const n = w.goal?.n ?? w.n, list = this.decks.get(n);
      if (list) list.push(w); else this.decks.set(n, [w]);
    }
    for (const [id, until] of this.grief) if (until < this.now) this.grief.delete(id);
  }

  speedOf(w) {
    const p = w.c, base = p.hurt > 0 ? C.hurtSpeed : p.age < G.stands ? G.crawlSpeed : p.age < G.teen ? C.childSpeed : p.age > 64 ? C.speed * 0.8 : C.speed;
    return base * w.pace * (w.goal?.why === 'flee' || (w.goal?.why === 'hold' && this.inside) ? FLEE.speed : w.goal?.why === 'crew' && this.fast ? C.hurry : w.goal?.why === 'out' && !w.over ? MARCH.floor : w.newcomer ? NEW.speed : 1);
  }

  /** Somebody on a storey. */
  step(state, w, t, view) {
    if (w.dead) { if ((w.alpha -= t / C.fade) <= 0) { this.leave(w); this.who.delete(w.id); } return; }
    if (w.wait > 0) { w.wait -= t; return; }
    if (this.carried?.id === w.id) return;
    if (this.now >= w.next) this.think(state, w);
    // They come out of the dark, and go into it.
    const seen = !w.hidden && !w.away && (!w.still || litFloor(state, floorOf(w.n))) && !w.leaving;
    w.alpha = clamp(w.alpha + (seen ? t : -t) / C.fade, 0, 1);
    if (w.leaving) { if (w.alpha <= 0) { w.leaving = false; if (!state.settings.reducedMotion && w.n === 1 && (w.over || w.c.out)) this.outside.push({ c: w.c, out: true, at: this.now, load: w.load, side: side(w.trip) }); if (w.over) { this.leave(w); this.who.delete(w.id); } else w.away = true; } return; }
    if (w.away || w.hidden || !w.goal) { w.still = true; return; }
    if (w.still) { this.live(state, w, t); return; }
    if (w.dip > 0) w.dip = Math.max(0, w.dip - t * SWIM.dips);
    const quick = !view || (w.n >= view.from && w.n <= view.to) ? 1 : C.unseen, far = this.speedOf(w) * t * quick, stop = w.stop, aim = stop ? stop.n : w.goal.n;
    if (w.n !== aim) {
      const goesUp = aim < w.n, foot = w.n > this.deep ? { x: MID, y: feetOn(w.n) } : stepsAt(w.n, goesUp);
      if (((w.goal.why === 'out' && !w.over) || !this.hold(w, far, goesUp)) && this.walk(w, foot.x, foot.y, far)) this.onto(w, aim, goesUp);
      return;
    }
    if (w.goal.why === 'out' && !stop) {
      if (!w.over && !this.turn(w)) { // two by two, and up one when somebody has gone
        const { line, who } = this.marches.get(w.trip), i = line.indexOf(w), next = Math.min(MARCH.line[0], MARCH.line[1] / Math.ceil(who.length / 2)) / 2;
        w.lined = this.walk(w, C.gate.door + MARCH.from + i * next, feetOn(1) - (i % 2) * 2.4, far); if (w.lined) w.flip = true;
        return;
      }
      w.lined = false;
      if (this.walk(w, C.gate.door + ((w.id % 5) - 2) * 6, feetOn(1) - 1, far)) w.leaving = true; // through the big door
      return;
    }
    const at = stop?.place || w.place;
    if (!at) { this.arrive(state, w); return; }
    if (this.held.get(at) !== w) { if (stop) w.stop = null; else this.arrive(state, w); return; }
    if (at.wet || (w.goal.why === 'visit' && state.silo.rooms[w.goal.floor]?.type === 'pool' && Math.min(w.x, at.x) < waterOn(w.n).to && Math.max(w.x, at.x) > waterOn(w.n).from)) w.wet = true; // they change before they wade in, and whoever worked at one end before they cross to the other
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
    let stay = off > LANDING && off - far <= LANDING + 3 && (w.goal?.why === 'flee' ? this.fled : this.steps)[up ? 'up' : 'down'].some((s) => Math.abs(s - w.n) < C.gap);
    const line = this.waiting.get(key);
    if (!stay && line && off > LANDING) for (const q of line) { const ahead = off - Math.abs(q.x - MID); if (q !== w && ahead >= 0 && ahead - far < C.lineGap && (ahead > 0 || q.id < w.id)) stay = true; }
    if (stay) { if (line) line.add(w); else this.waiting.set(key, new Set([w])); w.held = key; } else if (w.held) { this.waiting.get(w.held)?.delete(w); w.held = null; }
    return stay;
  }
  onto(w, aim, up) {
    const far = Math.abs(aim - w.n);
    w.steps = w.n; w.up = up; w.still = false; w.climbs = false; w.wet = false; w.rope = w.n > this.deep ? 1 : 0;
    w.floors = clamp(far / C.tripSeconds, 1 / (C.floorSeconds / w.pace), 1 / C.quickest) * (this.fast && w.goal.why === 'crew' ? C.hurry : 1); // storeys a second
    if (w.c.hurt || w.c.age > 64) w.floors *= 0.8;
    if (w.goal?.why === 'flee') { w.floors = this.quick; this.fled[up ? 'up' : 'down'].push(w.steps); } else if (w.newcomer) w.floors = Math.max(w.floors, Math.min(far / NEW.stair, NEW.most));
    this.steps[up ? 'up' : 'down'].push(w.steps);
  }

  /** Everybody going one way, whoever is furthest along first, so that nobody walks into the back of anybody. */
  climb(state, list, up, t, view) {
    const way = up ? -1 : 1, at = [], ran = [];
    list.sort((a, b) => (b.steps - a.steps) * way);
    let ahead = null, first = null, before = null; // whoever is before them on the steps. A squad on its way out only minds its own, and goes past the rest: `first`; and so does whoever runs from raiders: `before`
    for (const w of list) {
      if (this.now >= w.next) this.think(state, w);
      const aim = w.stop ? w.stop.n : w.goal?.n ?? w.n, seen = !view || (w.steps >= view.from && w.steps <= view.to);
      w.alpha = Math.min(1, w.alpha + t / C.fade);
      if ((aim - w.steps) * way < 0 && Math.abs(aim - w.steps) > 1e-6) { w.up = !up; at.push(w.steps); continue; } // changed their mind: round, from where they are
      const march = w.goal?.why === 'out' && !w.over, flee = w.goal?.why === 'flee', by = (flee ? w.floors : Math.min((march ? MARCH.stair : w.floors) * (seen ? 1 : C.unseen), C.fastest)) * t, next = march ? first : flee ? before : ahead, room = next == null ? Infinity : (next - w.steps) * way - C.gap;
      const go = Math.min(by, Math.abs(aim - w.steps), Math.max(0, room)), was = w.steps;
      w.steps += go * way;
      if (Math.abs(aim - w.steps) < 1e-6) w.steps = aim;
      w.along += go * C.strides * C.stride; w.slow = go < by * 0.2;
      // From one side of the steps to the other after a change of mind, a little at a time.
      const r = C.radius[up ? 0 : 1]; w.round = w.round == null ? r : w.round + clamp(r - w.round, -8 * t, 8 * t);
      w.rope = clamp(w.rope + (w.steps > this.deep ? t : -t) * C.ladder.on, 0, 1); // on the ladder, or on their way to it from the last step
      const to = stepsAt(w.steps, up, w.round);
      w.x = to.x + (MID - to.x) * w.rope; w.y = to.y; w.climbs = w.rope > 0.5; w.behind = to.behind && !w.rope; w.flip = to.flip; w.s += clamp(C.stairSize - w.s, -t, t);
      ahead = w.steps; at.push(w.steps); if (march) first = w.steps; if (flee) ran.push(before = w.steps);
      if (w.steps === aim && (go > 0 || was === aim)) { w.n = aim; w.steps = null; w.round = null; w.behind = false; if (!w.stop && w.goal && w.n === w.goal.n && w.goal.why !== 'out') this.arrive(state, w); }
    }
    this.steps[up ? 'up' : 'down'] = at; this.fled[up ? 'up' : 'down'] = ran;
  }

  /** Two people passing each other on the stair: a hand up, or a word on a landing between them. */
  meet(state, up, down, view) {
    for (const a of up) {
      if (a.steps == null || a.steps < view.from || a.steps > view.to || a.goal?.why === 'out') continue;
      for (const b of down) {
        const apart = a.steps == null || b.steps == null ? 9 : a.steps - b.steps;
        if (apart < 0 || apart > C.meet.near || a.met === b.id) continue;
        a.met = b.id; b.met = a.id;
        const n = Math.floor(a.steps), between = n >= b.steps && n >= a.goal?.n && n <= b.goal?.n && n <= this.deep;
        this.greet(a, b, C.meet.stop, () => between && this.aside(state, a, b, n, MID, C.word.near));
      }
    }
  }
  /** Two people coming towards each other along a storey: the same, where they are. */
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
  /** Out of the way for a word: the two places nearest to x on storey n, if anybody can be on it. */
  aside(state, a, b, n, x, near) {
    if (!litFloor(state, floorOf(n)) || !decksOf(state, floorOf(n)).includes(n)) return false;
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

  live(state, w, t) {
    if (w.stop) { this.word(w); return; }
    const place = w.place;
    if (!place) return;
    if (place.a === 'swim' || place.a === 'slide') { if (this.held.get(place) === w && this.swim(w, place, t)) return; }
    if (this.held.get(place) !== w) { w.still = false; w.place = null; return; }
    if (place.a === 'queue') { this.wait(state, w); return; }
    const wakes = this.asleepBy(place); // somebody has gone to bed right behind them
    if (this.now < w.until && !wakes) return;
    const why = w.goal.why, all = place.all;
    w.turns++;
    w.until = this.now + this.stays(w);
    if (why === 'work') { this.about(state, w, all); return; }
    if ((why === 'bed' && !wakes) || why === 'cot' || why === 'clinic' || w.waits) return;
    if (why === 'guard') { const next = own(w.id + w.turns, 59) < 0.4 && all.guard.find((p) => !this.held.has(p)); if (next) this.go(w, next); return; }
    if (why === 'home' && this.nurse(w)) return;
    if (w.load === 'tray' || w.load === 'crate' || (THINGS.has(w.load) && why === 'home')) w.load = null; // finished, or put away
    if (why === 'crew' || why === 'tend') { const next = this.pick(state, w, why === 'tend' ? all.work : this.buildersAt(state, all, w.goal)); if (next) this.go(w, next); return; }
    const mates = this.with(w), child = isChild(w.c);
    if (!child && !wakes && mates.length && own(w.id + w.turns, 52) < C.linger) return; // good company
    const next = this.pick(state, w, all.visit);
    if (!next) return;
    this.go(w, next);
    // One of them runs and another is after them.
    if (child && w.c.age >= G.stands) {
      const other = (this.decks.get(w.n) || []).find((q) => q !== w && q.still && q.n === w.n && q.goal?.why !== 'bed' && q.place?.extra && isChild(q.c) && q.c.age >= G.stands);
      const beside = other && all.visit.filter((p) => !this.held.has(p)).sort((a, b) => Math.abs(a.x - next.x) - Math.abs(b.x - next.x))[0];
      if (beside) this.go(other, beside);
    }
  }
  /**
   * In the Pool: to and fro, or up the ladder, down the slide and round again. True while it is not the moment to stop.
   * `w.dip` 0..1 is how far down in the water they are.
   */
  swim(w, at, t) {
    const goes = (x, speed) => { const dx = x - w.x, by = Math.min(Math.abs(dx), speed * w.pace * t); w.x += Math.sign(dx) * by; if (Math.abs(dx) > 0.2) w.flip = dx < 0; w.along += by; return Math.abs(dx) <= by; };
    const deeper = (k) => { w.dip = clamp((w.dip || 0) + (k ? t : -t) * SWIM.dips, 0, 1); };
    if (at.a === 'swim') {
      deeper(this.now < w.until);
      if (this.now >= w.until) return w.dip > 0;
      if (goes(w.there ? at.to : at.from, SWIM.speed)) w.there = !w.there;
      return true;
    }
    // `ride`: undefined at the foot of the ladder, then going up it, along the slide from one point to the next, and back through the water.
    const [top] = at.down, last = at.down.length - 1;
    w.ride ??= { on: 'up', i: 0 };
    const ride = w.ride, to = (x, y, speed) => { const dx = x - w.x, dy = y - w.y, far = Math.hypot(dx, dy), by = Math.min(far, speed * t); if (far > 1e-6) { w.x += (dx / far) * by; w.y += (dy / far) * by; } w.along += by; return far <= by; };
    if (ride.on === 'up') { deeper(false); w.flip = true; w.climbs = true; if (to(at.x, top[1], SWIM.climb * w.pace) && to(top[0], top[1], SWIM.climb)) { ride.on = 'top'; ride.until = this.now + SWIM.sits; w.climbs = false; } return true; }
    if (ride.on === 'top') { if (this.now >= ride.until) { ride.on = 'down'; ride.i = 1; ride.quick = 8; } return true; }
    if (ride.on === 'down') {
      ride.quick = Math.min(SWIM.slide, ride.quick + 60 * t);
      if (to(at.down[ride.i][0], at.down[ride.i][1], ride.quick) && ++ride.i > last) { ride.on = 'in'; w.splash = true; }
      return true;
    }
    if (ride.on === 'in') { deeper(true); if (to(w.x - (w.y < at.y ? 6 * t : 0), at.y, 34)) ride.on = 'back'; return true; }
    if (this.now >= w.until) { deeper(false); if (w.dip > 0) return true; w.ride = undefined; return false; }
    if (goes(at.x, SWIM.speed)) w.ride = undefined; else deeper(Math.abs(at.x - w.x) > 6);
    return true;
  }
  /** At home with somebody new: up out of the cot for a while, and back. */
  nurse(w) {
    const small = this.who.get(w.baby);
    if (small) { w.baby = null; small.hidden = false; return false; }
    if (own(w.id + w.turns, 57) > C.nurses) return false;
    const mine = (this.decks.get(w.n) || []).find((q) => q.goal?.why === 'cot' && q.still && !q.hidden && w.c.bonds[q.id] === 'child');
    if (!mine || w.place?.a === 'sit') return false;
    w.baby = mine.id; mine.hidden = true;
    return true;
  }
  go(w, place) { this.take(w, place); w.turns++; }

  /** At work they get up now and then: across to another bench, or with a crate, and back to their own. */
  about(state, w, all) {
    const room = roomOn(state, floorOf(w.n)), mine = w.post?.all === all ? w.post : null;
    if (w.off || (mine && w.place !== mine && !this.held.has(mine))) { w.off = false; if (w.load === 'crate') w.load = null; if (mine && !this.held.has(mine)) this.go(w, mine); return; }
    if (!room || own(w.id + w.turns, 53) > C.getUp || this.held.get(mine) !== w) return;
    const open = [...this.openPosts(state, room, w.n), ...all.visit.filter((p) => p.extra)].filter((p) => !this.held.has(p) && Math.abs(p.y - feetOn(w.n)) < C.steps);
    if (!open.length) return;
    w.off = true;
    if (CRATED.has(room.type) && own(w.id + w.turns, 54) < C.crated) w.load = 'crate';
    this.go(w, open[Math.floor(own(w.id + w.turns, 55) * open.length)]);
  }

  /** The posts on a storey of a place that nobody in its crew has as their own. */
  openPosts(state, room, n) {
    const theirs = new Set(room.staff.map((id) => this.who.get(id)?.post));
    return this.spots(state, n).work.filter((p) => !theirs.has(p));
  }

  /** In a line: up one when there is room, and away with a tray or a bag from the front of it. */
  wait(state, w) {
    const all = this.spots(state, w.n), i = all.line.indexOf(w.place);
    if (i < 0) { this.leave(w); this.arrive(state, w); return; }
    if (i > 0) { if (!this.held.has(all.line[i - 1])) this.go(w, all.line[i - 1]); return; }
    if (this.now < w.since + C.served) return;
    w.served = true; w.load = roomOn(state, floorOf(w.n))?.type === 'market' ? 'bag' : 'tray';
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
    const floor = floorOf(storeyAt(was.y));
    if (w.c.room !== String(floor)) return; // back to where they were
    const decks = decksOf(state, floor), n = decks.includes(storeyAt(was.y)) ? storeyAt(was.y) : decks[0];
    this.leave(w);
    Object.assign(w, { n, steps: null, round: null, x: clamp(clearOfStair(was.x), 8, WORLD_W - 8), y: feetOn(n) + w.lane, still: false, off: false, load: null, goal: { n, floor, why: 'put', over: true }, next: 0, alpha: 1, behind: false, move: null });
  }
}
