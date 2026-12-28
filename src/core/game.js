/**
 * game.js: what happens as the clock runs.
 *
 * A day is four parts. At the end of each the rooms pay out a quarter of what
 * they make in a day, work finishes and squads move. After the fourth, the
 * clock stops on the morning card and waits for "Start the day".
 */
import { BAL, TIME } from '../config/balance.js';
import { Loop } from './loop.js';
import { emit } from './events.js';
import { streamFor } from './rng.js';
import { STORED, getRoom } from '../data/rooms.js';
import { levelPlan, asleepOn } from '../data/levels.js';
import { reckon } from '../sim/reckon.js';
import { makeGroup } from '../sim/people.js';
import { PART, MORNING } from '../sim/index.js';
import { autoFight } from '../sim/fights.js';
import { lodgersOn } from '../sim/thieves.js';
import { learned, nextLesson, goalMet } from '../sim/advice.js';

export class Game {
  constructor(store, { auto = false } = {}) {
    this.store = store;
    this.auto = auto; // nobody at the screen: tests and the simulated player
    this.loop = new Loop({
      onTick: (t) => this.tick(t),
      onCycle: (c) => this.part(c),
      onFrame: (dt, simDt) => this.frame(dt, simDt),
    });
    this.loop.setTick(store.state.clock.tick);
    this.frameHooks = new Set();
  }

  get state() { return this.store.state; }
  get day() { return this.state.clock.day; }
  start() { this.loop.start(); this.holdIfWaiting(); }
  stop() { this.loop.stop(); }
  setSpeed(m) { this.loop.setSpeed(m); }

  /** Put a different silo in the slot. The clock goes with it. */
  reset(state) {
    this.store.replace(state);
    this.loop.setTick(state.clock.tick);
    this.loop.accumulator = 0;
    this.holdIfWaiting();
  }

  tick(t) {
    this.state.clock.tick = t;
    this.state.clock.tickOfCycle = t % TIME.ticksPerCycle;
    this.store.dirty = true;
  }

  /** The clock stands still while the silo is waiting for an answer. */
  holdIfWaiting() { this.loop.hold('wait', !!this.state.wait || !!this.state.meta.gameOver); }

  /** One part of the day is over. */
  part(cycle) {
    const { store } = this;
    const shift = cycle % TIME.cyclesPerDay;
    store.dispatch({ type: 'CLOCK', emit: false, clock: { cycle, shift, day: Math.floor(cycle / TIME.cyclesPerDay) + 1 } });
    this.pay();
    const news = this.finishWork();
    if (shift === 0) this.morning(news);
    else {
      for (const n of news) store.dispatch({ type: 'JOT', text: n.text });
      for (const step of PART) store.dispatchAll(step(this.state));
    }
    store.dispatchAll(goalMet(this.state));
    this.makePeople();
    this.checkFight();
    emit('part', shift);
    if (this.auto && this.state.wait === 'morning') this.startDay();
    this.holdIfWaiting();
  }

  /** A quarter of a day's work, eaten and stored. */
  pay() {
    const { store, state } = this, r = reckon(state);
    const add = {};
    for (const key of STORED) {
      const n = r[key].net / TIME.cyclesPerDay;
      add[key] = n;
      if (key in state.short) {
        const out = state.stores[key] + n < 0 || (state.stores[key] === 0 && n < 0);
        if (out && !state.short[key]) store.dispatch({ type: 'SHORT', key, since: state.clock.day });
        else if (!out && state.short[key]) store.dispatch({ type: 'SHORT', key, since: 0 });
      }
    }
    store.dispatch({ type: 'STORES', add, emit: false });
    emit('paid', Object.fromEntries([...r.makes].map(([id, n]) => [id, n / TIME.cyclesPerDay])));
  }

  /** Doors that are through, and rooms that have been turned into something else. */
  finishWork() {
    const { store, state } = this, dig = state.silo.digging, news = []; // told in the morning, if it was finished in the night
    if (dig && state.clock.cycle >= dig.until) { this.openLevel(dig.floor); news.push({ icon: 'door', tone: 'good', text: `Level ${dig.floor} is open.` }); }
    for (const room of Object.values(state.silo.rooms)) {
      if (!room.busyUntil || state.clock.cycle < room.busyUntil) continue;
      const def = getRoom(room.type);
      store.dispatch({ type: 'WORK_DONE', id: room.id });
      emit('done', { room: room.id });
      news.push({ icon: 'check', tone: 'good', text: `The ${def.name} on level ${room.floor} ${def.many ? 'are' : 'is'} ready.` });
    }
    return news;
  }

  openLevel(n) {
    const seed = this.state.meta.seed;
    this.store.dispatch({ type: 'LEVEL', floor: n, plan: levelPlan(n, seed), asleep: asleepOn(n, seed), lodgers: lodgersOn(this.state, n) });
    emit('done', { level: n });
  }

  /** Sleepers who have been woken become people here, because it needs the dice. */
  makePeople() {
    const w = this.state.wakeUp;
    if (!w) return;
    const rng = streamFor(this.state.meta.seed, 'woken', w.floor, w.count, this.state.nextPerson);
    delete this.state.wakeUp;
    this.store.dispatch({ type: 'JOIN', people: makeGroup(this.state, rng, w.count), how: `Woken on level ${w.floor}.` });
    this.store.dispatch({ type: 'JOT', text: w.count === 1 ? `Somebody was woken on level ${w.floor}.` : `${w.count} people were woken on level ${w.floor}.` });
  }

  morning(news = []) {
    const { store } = this;
    const report = { day: this.state.clock.day, lines: news, people: [], warn: null, lesson: null };
    for (const step of MORNING) {
      const out = step(this.state, report);
      if (!out) continue;
      store.dispatchAll(out.actions);
      report.lines.push(...(out.lines || []));
      report.people.push(...(out.people || []));
      if (out.warn) report.warn = out.warn;
      if (out.lesson) report.lesson = out.lesson;
    }
    store.dispatch({ type: 'MORNING', report });
    if (!Object.keys(this.state.people).length) {
      store.dispatch({ type: 'GAME_OVER', reason: 'empty', text: 'Nobody is left in Silo 12. The lights are still on.' });
      emit('game-over');
      return;
    }
    store.dispatch({ type: 'WAIT', for: 'morning' });
    emit('morning', report);
  }

  startDay() {
    if (this.state.wait !== 'morning') return;
    this.store.dispatch({ type: 'START_DAY' });
    this.holdIfWaiting();
    emit('day', this.state.clock.day);
  }

  /**
   * The player has chosen something. `answer` is what sim/build.js gave back.
   * Lessons are ticked off at once, so the card can say it worked; on the first
   * day the next one follows straight on.
   */
  choose(answer) {
    if (!answer?.ok) return false;
    this.store.dispatchAll(answer.actions);
    if (this.state.wakeUp) this.makePeople();
    this.learn();
    return true;
  }

  learn() {
    this.store.dispatchAll([...learned(this.state), ...goalMet(this.state)]);
    if (this.state.clock.day > 1) return;
    const next = nextLesson(this.state);
    if (next) this.store.dispatch({ type: 'LESSON', id: next.id, shows: next.shows });
  }

  /** A fight stops the clock until it has been watched. */
  checkFight() {
    if (!this.state.fight || this.state.wait === 'fight') return;
    if (this.auto) { while (this.state.fight) this.store.dispatchAll(autoFight(this.state)); return; }
    this.store.dispatch({ type: 'WAIT', for: this.state.wait === 'morning' ? 'morning' : 'fight' });
    this.holdIfWaiting();
    emit('fight', this.state.fight);
  }

  frame(dt, simDt = dt) {
    this.store.dispatch({ type: 'PLAYED_MS', ms: dt, emit: false, quiet: true });
    this.holdIfWaiting();
    if (this.state.wakeUp) this.makePeople();
    for (const fn of this.frameHooks) fn(dt, simDt);
    this.store.flush();
  }

  onFrame(fn) { this.frameHooks.add(fn); return () => this.frameHooks.delete(fn); }

  /** Run whole parts, or days, with nothing on the screen. */
  runParts(n) { for (let i = 0; i < n; i++) { this.loop.tick += TIME.ticksPerCycle - 1 - (this.loop.tick % TIME.ticksPerCycle); this.loop.stepOneTick(); } }
  runDays(n) { this.runParts(n * TIME.cyclesPerDay); }
}

export { BAL };
export default Game;
