/** portraits.js: somebody's head and shoulders, the same person as the one walking about. */
import { drawBust } from './person.js';
import { lookOf, lookKey, darker, lighter } from './look.js';
import { citizenRole, condition, isDead } from './roles.js';
import { gearOf } from '../sim/gear.js';

/** What is behind them. Theirs for life, like their face. */
const GROUND = ['#3f8f8a', '#c8743a', '#5a78a8', '#8a5a7c', '#6f8f4a', '#b5853a', '#a8534a', '#4f7f94'];

/** The ones everybody has heard of: a colour that sets off their clothes, with light behind it. */
const RAYS = { tinker: '#3f6f9a', teacher: '#3f8f8a', wall: '#c98a2e', locksmith: '#4f7f94', cook: '#3a7f96', mapmaker: '#9a4f5a', reader: '#3a8a80', surgeon: '#b5853a', envoy: '#c8743a', stoker: '#b8492e', voice: '#5f4a94', own: '#3f6fa8' };
function rays(ctx, px) {
  const x = px * 0.5, y = px * 0.52, n = 12;
  ctx.fillStyle = 'rgba(255,214,112,.24)'; ctx.beginPath();
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 - 0.13, b = a + Math.PI / n; ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * px, y + Math.sin(a) * px); ctx.lineTo(x + Math.cos(b) * px, y + Math.sin(b) * px); }
  ctx.fill();
  const g = ctx.createRadialGradient(x, y * 0.8, px * 0.1, x, y * 0.8, px * 0.6);
  g.addColorStop(0, 'rgba(255,226,140,.6)'); g.addColorStop(1, 'rgba(255,226,140,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, px, px);
}

/** The clothes they are drawn in: what they wear where they work. */
const roleOf = (person, state) => (isDead(person) ? 'resident' : citizenRole(person, state?.silo.rooms[person.room]?.type));

/** And what a squad has over that: their plates and helmets, or a doctor's cap. */
const wornBy = (person, state) => (roleOf(person, state) === 'militia' ? gearOf(state, person.room).shown : null);

/** Paint a face into a square of `px` at the origin. */
export function drawFace(ctx, person, px, state = null) {
  const dead = isDead(person), c = dead ? '#6b6468' : RAYS[person.legend] || GROUND[(person.portraitSeed >>> 0) % GROUND.length];
  const g = ctx.createRadialGradient(px * 0.38, px * 0.3, px * 0.05, px * 0.5, px * 0.55, px * 0.8);
  g.addColorStop(0, lighter(c, 0.3)); g.addColorStop(0.55, c); g.addColorStop(1, darker(c, 0.42));
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, px, px); ctx.clip();
  ctx.fillStyle = g; ctx.fillRect(0, 0, px, px);
  if (person.legend && !dead) rays(ctx, px);
  drawBust(ctx, { look: lookOf(person), role: roleOf(person, state), wear: wornBy(person, state), extra: condition(person), face: dead ? { blink: 1 } : person.hurt ? { sad: true } : {} }, px);
  if (dead) { ctx.globalCompositeOperation = 'saturation'; ctx.fillStyle = 'rgba(128,128,128,.8)'; ctx.fillRect(0, 0, px, px); }
  ctx.restore();
}

/** Faces already painted: a list being scrolled asks for the same twenty over and over. */
const kept = new Map(), KEEP = 120;

/** A canvas of its own, `px` CSS pixels square. */
export function facePortrait(person, px = 48, state = null) {
  const size = Math.round(px * Math.min(3, globalThis.devicePixelRatio || 1));
  const blank = () => { const c = document.createElement('canvas'); c.width = c.height = size; return c; };
  const key = `${lookKey(person)}|${roleOf(person, state)}|${wornBy(person, state) || ''}|${isDead(person) ? 'dead' : person.hurt ? 'hurt' : ''}|${size}`;
  let face = kept.get(key);
  kept.delete(key);
  if (!face) { face = blank(); drawFace(face.getContext('2d'), person, size, state); }
  if (px > 64) return face; // one to a card: not worth keeping
  kept.set(key, face);
  if (kept.size > KEEP) { const [old, c] = kept.entries().next().value; kept.delete(old); c.width = c.height = 0; }
  const out = blank(); out.getContext('2d').drawImage(face, 0, 0);
  return out;
}
