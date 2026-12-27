/** portraits.js - somebody's head and shoulders, the same person as the one walking about. */
import { getRoom } from '../data/rooms.js';
import { drawBust } from './person.js';
import { lookOf, lookKey, darker, lighter } from './look.js';
import { citizenRole, condition } from './roles.js';

/** What is behind them. Theirs for life, like their face. */
const GROUND = ['#3f8f8a', '#c8743a', '#5a78a8', '#8a5a7c', '#6f8f4a', '#b5853a', '#a8534a', '#4f7f94'];

/** The clothes they are drawn in: what they wear at the post they hold. */
export function roleOf(citizen, state) {
  const room = state && citizen.job ? state.silo.rooms[citizen.job.roomId] : null;
  return citizenRole(citizen, getRoom(room?.type)?.staff?.skill || null);
}

const moodOf = (c) => (c.status === 'dead' ? 'dead' : c.morale < 30 ? 'sad' : c.morale > 72 ? 'happy' : '');

/** Paint a face into a square of `px` at the origin. */
export function drawFace(ctx, citizen, px, state = null) {
  const dead = citizen.status === 'dead', c = dead ? '#6b6468' : GROUND[(citizen.portraitSeed >>> 0) % GROUND.length];
  const g = ctx.createRadialGradient(px * 0.38, px * 0.3, px * 0.05, px * 0.5, px * 0.55, px * 0.8);
  g.addColorStop(0, lighter(c, 0.3)); g.addColorStop(0.55, c); g.addColorStop(1, darker(c, 0.42));
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, px, px); ctx.clip();
  ctx.fillStyle = g; ctx.fillRect(0, 0, px, px);
  const mood = { dead: { blink: 1 }, sad: { sad: true }, happy: { happy: true } }[moodOf(citizen)] || {};
  drawBust(ctx, { look: lookOf(citizen), role: roleOf(citizen, state), extra: condition(citizen), face: mood }, px);
  if (dead) { ctx.globalCompositeOperation = 'saturation'; ctx.fillStyle = 'rgba(128,128,128,.8)'; ctx.fillRect(0, 0, px, px); }
  ctx.restore();
}

/** Faces already painted: a list being scrolled asks for the same twenty over and over. */
const kept = new Map(), KEEP = 120;

/** A canvas of its own, `px` CSS pixels square. */
export function facePortrait(citizen, px = 48, state = null) {
  const size = Math.round(px * Math.min(3, globalThis.devicePixelRatio || 1));
  const blank = () => { const c = document.createElement('canvas'); c.width = c.height = size; return c; };
  const x = condition(citizen), key = `${lookKey(citizen)}|${roleOf(citizen, state)}|${moodOf(citizen)}|${x.sick ? 1 : 0}${x.bandage ? 1 : 0}${x.scar ? 1 : 0}|${size}`;
  let face = kept.get(key);
  kept.delete(key);
  if (!face) { face = blank(); drawFace(face.getContext('2d'), citizen, size, state); }
  if (px > 64) return face; // one to a card: not worth keeping
  kept.set(key, face);
  if (kept.size > KEEP) { const [old, c] = kept.entries().next().value; kept.delete(old); c.width = c.height = 0; }
  const out = blank(); out.getContext('2d').drawImage(face, 0, 0);
  return out;
}
