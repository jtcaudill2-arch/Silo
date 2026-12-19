/**
 * fx.js — the things that happen on the cross-section, as opposed to the things
 * that are there.
 *
 * A room coming back to life, a seal going, a crate being taken: each is a
 * moment, and before this every one of them was a number changing somewhere
 * else on the screen. Nothing here is state. It is fed by the event bus, it
 * lives for about a second, and a silo replayed from a save draws none of it.
 *
 * Reduced motion keeps the information (a room still goes from dark to lit, the
 * figure still appears) and drops the travel, the shake and the sparks.
 */

import { BAL } from '../config/balance.js';

/** The stutter of a tube that has not been asked to light in forty years. */
const STUTTER = [
  [0, 0], [90, 0.7], [140, 0.05], [260, 0.05], [300, 0.9], [350, 0.15],
  [470, 0.1], [520, 1], [600, 0.45], [680, 1.25], [1050, 1],
];
export const WAKE_MS = 1050;
export const OPEN_MS = 1500;

function along(keys, t) {
  if (t >= keys[keys.length - 1][0]) return keys[keys.length - 1][1];
  for (let i = 1; i < keys.length; i++) {
    if (t < keys[i][0]) {
      const [t0, a] = keys[i - 1];
      const [t1, b] = keys[i];
      return a + (b - a) * ((t - t0) / (t1 - t0));
    }
  }
  return 1;
}

export class Fx {
  constructor() {
    this.wakes = new Map(); // roomId -> ms elapsed
    this.opens = new Map(); // floor -> ms elapsed
    this.floats = []; // rising figures
    this.bits = []; // sparks and dust, world units
    this.shake = 0;
    /** floor -> 0..1 while the opening has the building dark. Null in play. */
    this.blackout = null;
    this.reduced = false;
  }

  step(dt) {
    for (const [id, t] of this.wakes) {
      const n = t + dt;
      if (n >= WAKE_MS) this.wakes.delete(id);
      else this.wakes.set(id, n);
    }
    for (const [f, t] of this.opens) {
      const n = t + dt;
      if (n >= OPEN_MS) this.opens.delete(f);
      else this.opens.set(f, n);
    }
    this.shake = this.shake > 0.05 ? this.shake * Math.pow(0.992, dt) : 0;
    for (const f of this.floats) f.t += dt;
    this.floats = this.floats.filter((f) => f.t < f.life);
    for (const b of this.bits) {
      b.t += dt;
      b.x += (b.vx * dt) / 1000;
      b.y += (b.vy * dt) / 1000;
      b.vy += (b.g * dt) / 1000;
    }
    this.bits = this.bits.filter((b) => b.t < b.life);
  }

  /** How lit a room is, or null when it is not in the middle of anything. */
  roomLight(id) {
    const t = this.wakes.get(id);
    if (t == null) return null;
    return this.reduced ? Math.min(1, t / WAKE_MS) : along(STUTTER, t);
  }

  /** 0 shut, 1 gone. Null when that floor's doors are not moving. */
  doorway(floor) {
    const t = this.opens.get(floor);
    if (t == null) return null;
    if (this.reduced) return 1;
    // A shudder, a beat, and then it lets go.
    if (t < 420) return 0.015 * (1 + Math.sin(t / 14));
    const k = Math.min(1, (t - 420) / (OPEN_MS - 420));
    return 0.03 + 0.97 * (1 - Math.pow(1 - k, 3));
  }

  wake(room, slotW, floorH) {
    this.wakes.set(room.id, 0);
    if (this.reduced) return;
    const x0 = room.slot * slotW;
    const y0 = (room.floor - 1) * floorH;
    for (let i = 0; i < 7 * room.width; i++) {
      this.bits.push({
        x: x0 + Math.random() * room.width * slotW, y: y0 + 4,
        vx: (Math.random() - 0.5) * 46, vy: Math.random() * 12, g: 120,
        t: -Math.random() * 420, life: 380 + Math.random() * 300, c: 'spark', s: 1,
      });
    }
  }

  openLevel(floor, worldW, floorH) {
    this.opens.set(floor, 0);
    if (this.reduced) return;
    this.shake = 3.2;
    const y0 = (floor - 1) * floorH;
    for (let i = 0; i < 46; i++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      this.bits.push({
        x: worldW / 2 + (Math.random() - 0.5) * 26, y: y0 + 4 + Math.random() * (floorH - 10),
        vx: side * (14 + Math.random() * 60), vy: -6 + Math.random() * 12, g: 10,
        t: -Math.random() * 500, life: 900 + Math.random() * 900, c: 'dust', s: 1 + Math.random() * 2,
      });
    }
  }

  /** A figure rising off a point in the world: "+12", with its icon. */
  float(x, y, text, icon = null, tone = 'good') {
    this.floats.push({ x, y, text, icon, tone, t: 0, life: BAL.feel.floatMs });
  }
}

export default Fx;
