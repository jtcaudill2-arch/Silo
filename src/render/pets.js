/**
 * pets.js - a cat in the canteen and hens among the crops.
 *
 * Company, and nothing else: they are drawn from the clock and the room's own
 * number, are never saved, and cannot be tapped.
 */
import { BAL } from '../config/balance.js';
import { drawAnimal } from './creatures.js';
import { FEET, clearOfStair } from './spots.js';

const { slotWidth: SLOT_W, floorHeight: FLOOR_H } = BAL.render;
const LIVES = { cafeteria: { kind: 'cat', size: 8.6, each: 9, pace: 5 }, hydroponics: { kind: 'hen', size: 7.6, each: 2, pace: 3.4 } };
const roll = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };

/** Whoever has made a home of this room. `t` in seconds; 0 holds still. */
export function drawPets(ctx, room, t) {
  const pet = LIVES[room.type];
  if (!pet) return;
  const x0 = room.slot * SLOT_W, w = room.width * SLOT_W, y = (room.floor - 1) * FLOOR_H + FEET;
  const count = Math.max(1, Math.floor(room.width / pet.each));
  for (let i = 0; i < count; i++) {
    const seed = room.id * 7 + i * 31, long = 17 + roll(seed) * 9; // a walk to somewhere new, then a good long stay
    const n = Math.floor(t / long), at = (k) => clearOfStair(x0 + 9 + roll(seed + k * 3.7) * (w - 18));
    const from = at(n - 1), to = at(n), took = Math.abs(to - from) / pet.pace, gone = t - n * long, k = t && took ? Math.min(1, gone / took) : 1;
    const act = k < 1 ? 'walk' : pet.kind === 'cat' && roll(seed + n * 5.3) < 0.45 && gone > took + 2 ? 'sleep' : 'idle';
    const x = from + (to - from) * k;
    ctx.save(); ctx.translate(x, y - (i % 2) * 1.2);
    drawAnimal(ctx, pet.kind, { size: pet.size, t: t + seed, seed, flip: to < from, action: act });
    ctx.restore();
  }
}
