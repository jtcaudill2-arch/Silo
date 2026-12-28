/**
 * game.js: what happens as the clock runs.
 *
 * A day is four parts, and the next day follows straight on. At the end of each
 * part the rooms pay out a quarter of what they make in a day, work finishes,
 * squads move, and people learn, grow up and arrive. What the player ought to
 * hear about goes out as `news`, one line at a time, and into the diary.
 */
import { BAL, TIME } from '../config/balance.js';
import { Loop } from './loop.js';
import { emit } from './events.js';
import { STORED, SUPPLIES, getRoom } from '../data/rooms.js';
import { levelPlan, asleepOn } from '../data/levels.js';
import { findOn } from '../data/finds.js';
import { reckon, shareOf } from '../sim/reckon.js';
import { wokenOn } from '../sim/people.js';
import { settle } from '../sim/spots.js';
import { DAY, PART } from '../sim/index.js';
import { autoFight, haulWords } from '../sim/fights.js';
import { lodgersOn } from '../sim/thieves.js';
import { learned, nextLesson, started } from '../sim/advice.js';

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
    this.unstick();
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
    this.unstick();
    this.holdIfWaiting();
  }

  /** A silo may have been saved half way through anything. The clock only waits for what is still there to wait for. */
  unstick() {
    const { wait, fight } = this.state, is = fight ? 'fight' : wait === 'start' && !started(this.state) ? 'start' : null;
    if (is !== wait && !(this.auto && fight)) this.store.dispatch({ type: 'WAIT', for: is });
  }

  tick(t) {
    this.state.clock.tick = t;
    this.state.clock.tickOfCycle = t % TIME.ticksPerCycle;
    this.store.dirty = true;
  }

  /** The clock stands still for a fight, for the first two jobs in a new silo, and once it is over. */
  holdIfWaiting() { this.loop.hold('wait', !!this.state.wait || !!this.state.meta.gameOver); }

  /** One part of the day is over. */
  part(cycle) {
    const { store } = this, shift = cycle % TIME.cyclesPerDay;
    store.dispatch({ type: 'CLOCK', emit: false, clock: { cycle, shift, day: Math.floor(cycle / TIME.cyclesPerDay) + 1 } });
    this.pay();
    const news = this.finishWork();
    for (const step of shift === 0 ? [...DAY, ...PART] : PART) {
      const out = step(this.state);
      if (!out) continue;
      store.dispatchAll(out.actions);
      if (out.news) news.push(...out.news);
      if (this.state.meta.gameOver) return this.over();
    }
    this.makePeople();
    this.settle();
    this.tell(news);
    if (!Object.keys(this.state.people).length) {
      store.dispatch({ type: 'GAME_OVER', reason: 'empty', text: `Nobody is left in ${this.state.meta.siloName}. The lights are still on.` });
      return this.over();
    }
    this.learn();
    this.checkFight();
    emit('part', shift);
    return this.holdIfWaiting();
  }

  over() { this.holdIfWaiting(); emit('game-over'); }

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
    const { store, state } = this, dig = state.silo.digging, news = [];
    if (dig && state.clock.cycle >= dig.until) news.push(this.openLevel(dig.floor));
    for (const room of Object.values(state.silo.rooms)) {
      if (!room.busyUntil || state.clock.cycle < room.busyUntil) continue;
      const def = getRoom(room.type);
      store.dispatch({ type: 'WORK_DONE', id: room.id });
      emit('done', { room: room.id });
      news.push({ kind: 'room', tone: 'good', room: room.id, text: `The ${def.name} on level ${room.floor} ${def.many ? 'are' : 'is'} ready.` });
    }
    return news;
  }

  /** What is behind the door is yours at once. */
  openLevel(n) {
    const { seed } = this.state.meta, asleep = asleepOn(n, seed), lodgers = lodgersOn(this.state, n), find = findOn(n, seed);
    this.store.dispatch({ type: 'LEVEL', floor: n, plan: levelPlan(n, seed), asleep, lodgers });
    if (find) this.store.dispatch({ type: 'STORES', add: find, over: true });
    emit('done', { level: n });
    const got = find ? `${haulWords(find)}.` : asleep ? `${asleep} people are asleep there.` : '';
    return { kind: 'door', tone: lodgers ? 'close' : 'good', floor: n, text: `Level ${n} is open. ${[lodgers && 'Somebody lives there.', got].filter(Boolean).join(' ')}`.trim() };
  }

  /** Sleepers who have been woken become people here, because it needs the dice. */
  makePeople() {
    const w = this.state.wakeUp;
    if (!w) return;
    const people = wokenOn(this.state, w);
    delete this.state.wakeUp;
    this.store.dispatch({ type: 'JOIN', people, how: `Woken on level ${w.floor}.` });
    this.tell([{ kind: 'woken', still: true, tone: 'good', who: people.map((p) => p.id), text: `${w.count === 1 ? 'Somebody was' : `${w.count} people were`} woken on level ${w.floor}.` }]);
  }

  /** Nobody stands about while there is a place for them. */
  settle() { settle(this.state, (a) => this.store.dispatch(a)); }

  /** Send the news out, and write it in the diary. The second and third star only float over a head, and `still` is what the card has already said. */
  tell(news) {
    for (const n of news) {
      const item = { who: [], ...n, text: n.goes ? `${n.text} ${this.went(n.who[0])}`.trim() : n.text };
      if (!(n.kind === 'star' && n.stars < 4)) this.store.dispatch({ type: 'JOT', ...item });
      this.log?.push({ cycle: this.state.clock.cycle, ...item });
      if (!n.still) emit('news', item);
    }
  }

  /** "They went to the Scrapyard. Scrap +6." */
  went(id) {
    const p = this.state.people[id], room = p && this.state.silo.rooms[p.room];
    if (!room) return p ? 'They have nothing to do yet.' : '';
    const def = getRoom(room.type);
    return `They went to the ${def.name}.${def.makes ? ` ${SUPPLIES[def.makes].name} +${Math.round(shareOf(this.state, room, p))}.` : ''}`;
  }

  /** The player has chosen something. `answer` is what sim/build.js gave back. */
  choose(answer) {
    if (!answer?.ok) return false;
    this.store.dispatchAll(answer.actions);
    this.makePeople();
    this.settle();
    this.learn();
    return true;
  }

  /**
   * Lessons are ticked off at once, so the card can say it worked. On the first
   * day the next one follows straight on, and once the first two are done the clock starts.
   */
  learn() {
    this.store.dispatchAll(learned(this.state));
    if (this.state.clock.day === 1) {
      const next = nextLesson(this.state);
      if (next) this.store.dispatch({ type: 'LESSON', id: next.id, shows: next.shows });
    }
    if (this.state.wait === 'start' && started(this.state)) { this.store.dispatch({ type: 'WAIT', for: null }); this.holdIfWaiting(); emit('started'); }
  }

  /** A fight stops the clock until it has been watched. */
  checkFight() {
    if (!this.state.fight || this.state.wait === 'fight') return;
    if (this.auto) { while (this.state.fight) this.store.dispatchAll(autoFight(this.state)); return; }
    this.store.dispatch({ type: 'WAIT', for: 'fight' });
    this.holdIfWaiting();
    emit('fight', this.state.fight);
  }

  frame(dt, simDt = dt) {
    this.store.dispatch({ type: 'PLAYED_MS', ms: dt, emit: false, quiet: true });
    this.holdIfWaiting();
    this.makePeople();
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
