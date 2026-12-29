/**
 * game.js: what happens as the clock runs.
 *
 * A day is four parts, and the next day follows straight on. At the end of each
 * part the Scrapyards pay out a quarter of a day's scrap, work finishes, squads
 * move, and people learn, meet, grow up, arrive, and find homes and jobs. What the player ought to
 * hear about goes out as `news`, one line at a time, and into the diary.
 */
import { BAL, TIME } from '../config/balance.js';
import { Loop } from './loop.js';
import { emit } from './events.js';
import { theRoom, isOrAre } from '../data/rooms.js';
import { asleepOn, findOn } from '../data/levels.js';
import { reckon, isBusy } from '../sim/reckon.js';
import { count, named } from '../sim/people.js';
import { settle } from '../sim/spots.js';
import { findHomes } from '../sim/homes.js';
import { levelCost } from '../sim/build.js';
import { DAY, PART } from '../sim/index.js';
import { autoFight, upper } from '../sim/fights.js';
import { lodgersOn } from '../sim/thieves.js';
import { started } from '../sim/guide.js';

/** Lines of the diary that are put together: who they are about, and how to say it of several. */
const all = (who) => who, first = (who) => who.slice(0, 1);
const TOGETHER = {
  born: { who: first, text: (names) => `${names} were born.` },
  grown: { who: all, text: (names) => `${names} have grown up.` },
  pair: { who: first, text: (names, n) => `${n} couples met.` },
  visitor: { who: all, text: (names) => `${names} moved in.` },
  star: { who: all, text: (names) => `${names} have 5 stars now.` },
  well: { who: all, text: (names) => `${names} are well again.` },
};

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

  /** The clock stands still for a fight, until there will be food and water in a new silo, and once it is over. */
  holdIfWaiting() { this.loop.hold('wait', !!this.state.wait || !!this.state.meta.gameOver); }

  /** One part of the day is over. */
  part(cycle) {
    const { store } = this, shift = cycle % TIME.cyclesPerDay;
    store.dispatch({ type: 'CLOCK', emit: false, clock: { cycle, shift, day: Math.floor(cycle / TIME.cyclesPerDay) + 1 } });
    this.pay();
    const news = this.finishWork();
    if (news.length) this.settle(); // people go to work in it at once, before anybody counts what there is to eat
    for (const step of shift === 0 ? [...DAY, ...PART] : PART) {
      const out = step(this.state);
      if (!out) continue;
      store.dispatchAll(out.actions);
      if (out.news) news.push(...out.news);
    }
    this.settle();
    this.tell(news);
    if (!count(this.state)) {
      store.dispatch({ type: 'GAME_OVER', reason: 'empty', text: `Nobody is left in ${this.state.meta.siloName}. The lights are still on.` });
      return this.over();
    }
    this.checkFight();
    if (this.state.meta.gameOver) return this.over(); // won: the morning's news comes first, and is in the diary
    emit('part', shift);
    return this.holdIfWaiting();
  }

  over() { this.holdIfWaiting(); if (!this.state.fight) emit('game-over'); } // after a fight the screen looks for itself

  /** A quarter of a day's scrap. */
  pay() {
    const r = reckon(this.state);
    this.store.dispatch({ type: 'STORES', add: { scrap: r.scrap / TIME.cyclesPerDay }, emit: false });
    emit('paid', Object.fromEntries([...r.makes].map(([id, n]) => [id, n / TIME.cyclesPerDay])));
  }

  /** Doors that are through, and places that are built. */
  finishWork() {
    const { store, state } = this, dig = state.silo.digging, news = [];
    for (const room of Object.values(state.silo.rooms)) {
      if (!room.busyUntil || isBusy(state, room)) continue;
      store.dispatch({ type: 'BUILT', id: room.id });
      news.push({ kind: 'room', tone: 'good', who: [], floor: room.floor, text: `${upper(theRoom(room))} on level ${room.floor} ${isOrAre(room)} ready.` });
    }
    if (dig && state.clock.cycle >= dig.until) news.push(this.openLevels(dig));
    return news;
  }

  /** The next levels are open. What is behind the doors is yours at once, and the crew starts on whatever was chosen for them. */
  openLevels({ floor, to, plans }) {
    const { state, store } = this, { seed } = state.meta, more = [];
    let scrap = 0, back = 0;
    for (let n = floor; n <= to; n++) {
      const plan = plans[n], lodgers = lodgersOn(state, n), asleep = lodgers ? 0 : asleepOn(n, seed, count(state));
      store.dispatch({ type: 'LEVEL', floor: n, asleep, lodgers });
      if (!lodgers && !asleep) scrap += findOn(n, seed, levelCost(floor));
      if (lodgers) { more.push(`Somebody lives on level ${n}.`); back += plan?.paid || 0; }
      else if (plan) store.dispatch({ type: 'BUILD', floor: n, to: plan.to, paid: plan.paid, until: state.clock.cycle + BAL.silo.buildParts });
    }
    store.dispatch({ type: 'DUG' });
    if (scrap + back) store.dispatch({ type: 'STORES', add: { scrap: scrap + back } });
    if (back) more.push(`You have back the ${back} scrap for what was going there.`);
    if (scrap) more.push(`There was ${scrap} scrap behind the doors.`);
    return { kind: 'door', tone: more.length && !scrap ? 'close' : 'good', who: [], floor, text: [`Levels ${floor} to ${to} are open.`, ...more].join(' ') };
  }

  /** Nobody stands about while there is a job or a bed for them. */
  settle() {
    this.store.dispatchAll(findHomes(this.state, { only: true })?.actions || []);
    this.store.dispatchAll(settle(this.state));
  }

  /** Send the news out, and write it in the diary. A star only floats over a head, but for the fifth. */
  tell(news) {
    for (const n of news) {
      const item = { who: [], ...n };
      if (item.kind !== 'star' || item.stars > 4) this.store.dispatch({ type: 'JOT', ...this.together(item) });
      emit('news', item);
    }
  }

  /** What happens to many people on one day is one line of the diary: "Ada, Ben and 4 more have grown up." */
  together(item) {
    const more = TOGETHER[item.kind], { diary, clock, people } = this.state, today = diary.at(-1)?.day === clock.day ? diary.at(-1).news : [];
    const had = more && today.findLast((n) => n.kind === item.kind);
    const who = [...(had?.who || []), ...(more ? more.who(item.who) : item.who)], names = who.map((id) => people[id]?.firstName).filter(Boolean);
    return had && names.length > 1 ? { ...item, who, instead: true, text: more.text(named(names), who.length) } : { ...item, who };
  }

  /** The player has chosen something. `answer` is what sim/build.js and the others gave back. */
  choose(answer) {
    if (!answer?.ok) return false;
    this.store.dispatchAll(answer.actions);
    this.settle();
    if (this.state.wait === 'start' && started(this.state)) { this.store.dispatch({ type: 'WAIT', for: null }); this.holdIfWaiting(); emit('started'); }
    return true;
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
    // Trouble in the picture must not take the numbers and the buttons with it.
    for (const fn of this.frameHooks) try { fn(dt, simDt); } catch (err) { console.error('[frame]', err); }
    this.store.flush();
  }

  onFrame(fn) { this.frameHooks.add(fn); return () => this.frameHooks.delete(fn); }

  /** Run whole parts, or days, with nothing on the screen. */
  runParts(n) { for (let i = 0; i < n; i++) { this.loop.tick += TIME.ticksPerCycle - 1 - (this.loop.tick % TIME.ticksPerCycle); this.loop.stepOneTick(); } }
  runDays(n) { this.runParts(n * TIME.cyclesPerDay); }
}
