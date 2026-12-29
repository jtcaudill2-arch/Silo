/**
 * loop.js: the clock. Fixed ticks, counted out of the time that goes by.
 *
 * A tick only moves the clock on. The expensive work hangs off the part of the
 * day it crosses into. The loop owns none of the silo: it calls out, and the
 * sim decides what a part of the day means. It runs without a screen as well, so
 * that a test can go through a hundred days at once.
 */
import { BAL, TIME } from '../config/balance.js';

export class Loop {
  /** `onTick(tick)`, `onCycle(cycle)` at the end of each part of a day, and `onFrame(dt, simDt)` to draw. */
  constructor({ onTick, onCycle, onFrame }) {
    Object.assign(this, { onTick, onCycle, onFrame });
    this.tickMs = BAL.time.TICK_MS;
    this.accumulator = 0;
    this.lastFrameTs = 0;
    this.running = false;
    this.held = false;
    this.holders = new Set();
    this.speed = 1; // 0 is paused
    this.rafId = null;
    this.tick = 0;
  }

  setTick(t) {
    this.tick = t;
  }

  setSpeed(mult) {
    this.speed = Math.max(0, mult);
  }

  /**
   * Stop the silo's clock from inside a tick, without touching the speed the
   * player chose. A fight or a question holds it, each by its own name, and
   * it runs again when the last of them lets go. The frames keep coming so the
   * screen behind stays drawn.
   */
  hold(who, on) {
    if (on) this.holders.add(who);
    else this.holders.delete(who);
    this.held = this.holders.size > 0;
    if (this.held) this.accumulator = 0;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastFrameTs = performance.now();
    this.accumulator = 0;
    this.schedule();
  }

  stop() {
    this.running = false;
    if (this.rafId != null) cancelAnimationFrame(this.rafId);
    this.rafId = null;
  }

  schedule() {
    if (this.running) this.rafId = requestAnimationFrame((ts) => this.frame(ts));
  }

  frame(ts) {
    if (!this.running) return;
    this.schedule(); // before anything that could go wrong: one bad frame must not be the last
    // Only time that was on the glass counts. A slow phone is late with a frame
    // and all of that was played, so the clock gets it whole. A page coming back
    // from the background hands over one enormous frame, and none of that was.
    const gap = Math.max(0, ts - this.lastFrameTs), dt = Math.min(BAL.time.maxFrameMs, gap);
    this.lastFrameTs = ts;

    // Two clocks, and the renderer needs both.
    //
    // `dt` is real milliseconds and is what the camera runs on: a flick should
    // coast for the same length of time at 4x as at 1x, because it is the
    // player's finger and not the silo's calendar. `simDt` is how much of the
    // silo's time passed, which is what everything happening inside it moves on.
    //
    // While the silo waits for the player the calendar stands still and the
    // people do not: a building full of statues looks broken.
    const running = this.speed > 0 && !this.held;
    if (running) this.advance((gap > BAL.time.lateFrameMs ? dt : gap) * this.speed);
    this.onFrame(dt, this.speed === 0 ? 0 : dt * (running ? Math.min(this.speed, BAL.time.lifeSpeed) : 1));
  }

  /** Drain `ms` of the silo's time in whole ticks. */
  advance(ms) {
    this.accumulator += ms;
    while (!this.held && this.accumulator >= this.tickMs) {
      this.accumulator -= this.tickMs;
      this.stepOneTick();
    }
  }

  /** One tick, and the end of a part of the day if that is what it is. */
  stepOneTick() {
    const t = ++this.tick;
    this.onTick(t);
    if (t % TIME.ticksPerCycle === 0) this.onCycle(t / TIME.ticksPerCycle);
  }
}
