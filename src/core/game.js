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
import { count, named, nameOf } from '../sim/people.js';
import { settle } from '../sim/spots.js';
import { findHomes } from '../sim/homes.js';
import { levelCost } from '../sim/build.js';
import { DAY, PART } from '../sim/index.js';
import { overBy } from '../sim/outside.js';
import { autoFight, resolve, settle as settleFight, upper } from '../sim/fights.js';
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
    this.leaping = false; // time is being pushed on by hand, and nobody sees it go by
    this.faced = { id: null, ms: 0 }; // the fight far away that waits, and how long somebody could have gone to watch it
    this.unstick();
  }

  get state() { return this.store.state; }
  get day() { return this.state.clock.day; }
  start() { this.loop.start(); this.holdIfWaiting(); }
  stop() { this.loop.stop(); }
  setSpeed(m) { this.loop.setSpeed(m); }

  /** Put a different silo in the slot. The clock goes with it, and nobody has waited for a fight in this one yet: its numbers begin at 1 as well. */
  reset(state) {
    this.faced = { id: null, ms: 0 };
    this.store.replace(state);
    this.loop.setTick(state.clock.tick);
    this.loop.accumulator = 0;
    this.unstick();
    this.holdIfWaiting();
  }

  /** A silo may have been saved half way through anything. The clock only waits for what is still there to wait for. */
  unstick() {
    const { wait, fight } = this.state, is = fight && !fight.quiet ? 'fight' : wait === 'start' && !started(this.state) ? 'start' : null;
    if (is !== wait && !(this.auto && fight)) this.store.dispatch({ type: 'WAIT', for: is });
  }

  tick(t) {
    this.state.clock.tick = t;
    this.state.clock.tickOfCycle = t % TIME.ticksPerCycle;
    this.store.dirty = true;
    const { fight } = this.state;
    if (!fight?.quiet) return;
    if (t >= (this.leaping ? fight.until : overBy(this.state))) this.farAway();
    else this.holdForFar();
  }

  /** It waits in real time: at eight times the speed half a part of a day is over before a thumb gets there. While a page is open, or the clock stands, it does not count. */
  wait(dt) {
    const { fight } = this.state;
    this.holdForFar();
    if (!fight?.quiet) return;
    if (this.faced.id !== fight.id) this.faced = { id: fight.id, ms: 0 };
    if (this.loop.speed && [...this.loop.holders].every((who) => who === 'far') && (this.faced.ms += dt) >= BAL.fight.waitsMs) this.farAway();
  }

  /** With a train they have to be home the same evening, which at that speed is sooner. So in the last moment before that the clock stands until the time to come and watch is over. */
  holdForFar() { this.loop.hold('far', !this.leaping && !!this.state.fight?.quiet && this.loop.tick >= overBy(this.state) - 1); }

  /** Nobody came to watch: a fight outside goes on by itself, as hard as they were told to push, and comes as news. */
  farAway() {
    const { state } = this, { fight } = state, out = settleFight(state, fight, resolve(state, fight, fight.push));
    const trip = state.trips.find((t) => t.id === fight.trip), ours = this.keepTaken(out.actions);
    this.store.dispatchAll(out.actions);
    this.holdForFar();
    if (!ours) emit('news', { ...out.news, silo: fight.from ?? null, treasure: (out.news.tone === 'good' && trip?.treasure) || null }); // a silo that is ours now says so itself
    this.settle();
  }

  /** A silo is taken: nothing here is bigger, so it waits at the edge of the screen until it has been looked at (ui/brought.js), and whatever waited there comes after it. True if that is what happened. */
  keepTaken(actions) {
    const won = actions.find((a) => a.type === 'SILO' && a.patch.taken), trip = won && this.state.trips.find((t) => t.silo === won.id);
    if (won) this.store.dispatch({ type: 'FLAG', flags: { brought: { taken: true, silo: won.id, treasure: null, who: trip?.who || [], squads: trip?.squads || [], day: this.day, then: this.state.flags.brought || null } } });
    return !!won;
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
    let scrap = 0, back = 0; const lived = [];
    for (let n = floor; n <= to; n++) {
      const plan = plans[n], lodgers = lodgersOn(state, n), asleep = lodgers ? 0 : asleepOn(n, seed, count(state));
      store.dispatch({ type: 'LEVEL', floor: n, asleep, lodgers });
      if (!lodgers && !asleep) scrap += findOn(n, seed, levelCost(floor));
      if (lodgers) { lived.push(n); back += plan?.paid || 0; }
      else if (plan) store.dispatch({ type: 'BUILD', floor: n, to: plan.to, paid: plan.paid, until: state.clock.cycle + BAL.silo.buildParts });
    }
    store.dispatch({ type: 'DUG' });
    if (lived.length) more.push(`Somebody lives on level${lived.length > 1 ? 's' : ''} ${named(lived, 9)}.`);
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
    const who = [...(had?.who || []), ...(more ? more.who(item.who) : item.who)], they = who.map((id) => people[id]).filter(Boolean);
    const names = they.map((p) => (they.some((q) => q !== p && q.firstName === p.firstName) ? nameOf(p) : p.firstName)); // two of a name in one line: which of them?
    return had && names.length > 1 ? { ...item, who, instead: true, text: more.text(named(names), who.length) } : { ...item, who };
  }

  /** The player has chosen something. `answer` is what sim/build.js and the others gave back. */
  choose(answer) {
    if (!answer?.ok) return false;
    this.keepTaken(answer.actions);
    this.store.dispatchAll(answer.actions);
    this.settle();
    if (this.state.wait === 'start' && started(this.state)) { this.store.dispatch({ type: 'WAIT', for: null }); this.holdIfWaiting(); emit('started'); }
    return true;
  }

  /** A fight stops the clock until it has been watched. One far away does not: it waits a little (farAway). */
  checkFight() {
    if (!this.state.fight || this.state.wait === 'fight') return;
    if (this.auto) { while (this.state.fight) this.store.dispatchAll(autoFight(this.state)); return; }
    if (this.state.fight.quiet) return;
    this.store.dispatch({ type: 'WAIT', for: 'fight' });
    this.holdIfWaiting();
    emit('fight', this.state.fight);
  }

  frame(dt, simDt = dt) {
    this.store.dispatch({ type: 'PLAYED_MS', ms: dt, emit: false, quiet: true });
    this.wait(dt);
    this.holdIfWaiting();
    // Trouble in the picture must not take the numbers and the buttons with it.
    for (const fn of this.frameHooks) try { fn(dt, simDt); } catch (err) { console.error('[frame]', err); }
    this.store.flush();
  }

  onFrame(fn) { this.frameHooks.add(fn); return () => this.frameHooks.delete(fn); }

  /** Run whole parts, or days, with nothing on the screen. */
  runParts(n) {
    this.leaping = true;
    try { for (let i = 0; i < n; i++) { this.loop.tick += TIME.ticksPerCycle - 1 - (this.loop.tick % TIME.ticksPerCycle); this.loop.stepOneTick(); } } finally { this.leaping = false; }
  }
  runDays(n) { this.runParts(n * TIME.cyclesPerDay); }
}
