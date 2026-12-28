/**
 * comings.js: what has just happened to somebody, shown for a moment.
 *
 * Newcomers walk in from the Airlock to wherever they are going, whoever has
 * been woken gets up out of their berth, and a star, a heart or a sparkle goes
 * up over a head. Everywhere else in here people are worked out from the clock.
 * This is the one part with a memory, so it is kept on the renderer, never
 * saved, and all of it has an end.
 */
import { BAL } from '../config/balance.js';
import { drawIcon } from '../ui/icons.js';
import { FONTS } from './canvas.js';
import { stairX, berths } from './floors.js';
import { emit } from './fx.js';
import { shine } from './life.js';
import { lookOf } from './look.js';
import { citizenRole } from './roles.js';
import { clearOfStair, FEET } from './spots.js';

const R = BAL.render, C = R.comings, M = R.moments, { slotWidth: SLOT_W, floorHeight: FLOOR_H } = R;
const feetOn = (floor) => (floor - 1) * FLOOR_H + FEET;

/** Somewhere on the stair: `floor` may be between two, and `up` is which way they are going. The steps wind round the pole once a level. */
export function stepsAt(floor, up) {
  const drop = floor * FLOOR_H - (FLOOR_H - FEET), a = -(drop / FLOOR_H) * Math.PI * 2 - Math.PI / 2; // how far down the shaft, and round it
  return { x: stairX() + Math.cos(a) * R.stairRadius, y: drop - Math.sin(a) * 1.5, behind: Math.sin(a) > 0.1, flip: (Math.sin(a) > 0) === up };
}

// ------------------------------------------------------------- walking in ---

/** Somebody has joined. Where they set off from is in the words that say how they came. */
export function joined(cam, { people, how = '' }) {
  if (cam.state.settings.reducedMotion || cam.blackout) return;
  const floor = Number(how.match(/ on level (\d+)/)?.[1]) || 1, woken = how.startsWith('Woken');
  const line = people.filter((p) => p.age >= R.growing.stands).slice(0, Math.max(0, C.atOnce - cam.walks.size)); // a baby is just there
  line.forEach((p, i) => {
    const x = woken ? berths({ asleep: line.length - i }).x0 + 7 : floor > 1 ? 70 + i * 15 : p.legend ? R.door.at : C.from;
    cam.walks.set(p.id, { floor, x, y: feetOn(floor), wait: woken ? i * 0.35 : i * C.apart, rise: woken ? C.riseSeconds : 0, asked: cam.worldTime, spent: 0, shown: 0, along: 0, flip: true });
  });
}

/** One step towards (x, y). True once they are there. */
function towards(w, x, y, far) {
  const dx = x - w.x, left = Math.abs(dx);
  if (left <= far) { w.x = x; w.y = y; return true; }
  w.flip = dx < 0;
  w.x += Math.sign(dx) * far; w.y += (y - w.y) * (far / left); w.along += far;
  return false;
}

/**
 * Everybody still on their way in goes a little further. A step at a time and
 * not worked out from the start, so somebody given another job half way there
 * turns round, and nobody can be left on the stair.
 * @param where  who is in which room: person id -> room
 * @param shown  where each of them would be drawn if they were there already
 */
export function walkIn(state, cam, ms, where, shown) {
  const t = Math.min(ms, 100) / 1000;
  for (const [id, w] of cam.walks) {
    const p = state.people[id], room = where.get(id);
    const late = !w.spent && cam.worldTime - w.asked > C.staleMs; // a sheet was over the glass all that time
    if (!p || p.out || !room || late || cam.carry?.id === id || (w.spent += t) > C.longest) { cam.walks.delete(id); continue; }
    if (w.wait > 0) { w.wait -= t; continue; }
    w.shown += t;
    if (w.rise > 0) { w.rise -= t; continue; }
    if (w.leaving != null) { if ((w.leaving -= t) <= 0) cam.walks.delete(id); continue; }
    const far = C.speed * t;
    if (w.steps != null) {
      const left = room.floor - w.steps, by = t / w.pace;
      w.steps = Math.abs(left) <= by ? room.floor : w.steps + Math.sign(left) * by;
      Object.assign(w, stepsAt(w.steps, left < 0)); w.along += by * R.stairStridesPerFloor * R.strideLength;
      if (w.steps === room.floor) { w.floor = room.floor; w.steps = null; w.behind = false; w.y = feetOn(w.floor); }
    } else if (w.floor !== room.floor) {
      const foot = stepsAt(w.floor, false);
      if (towards(w, foot.x, feetOn(w.floor), far)) { w.steps = w.floor; w.pace = Math.min(C.floorSeconds, C.stairSeconds / Math.abs(room.floor - w.floor)); }
    } else {
      const to = shown.find((q) => q.c.id === id && !q.stair), feet = feetOn(w.floor);
      const there = towards(w, to ? to.x : clearOfStair((room.slot + room.width / 2) * SLOT_W), to && Math.abs(to.y - feet) < 5 ? to.y : feet, far);
      if (there && to) cam.walks.delete(id);
      else if (there) w.leaving = 0.5; // the room is too full to show them in it
    }
  }
}

/** Put everybody on their way in where they have got to, and have whoever has just earned something jump for it. */
export function withComings(list, state, cam) {
  const jumping = new Set(state.settings.reducedMotion ? [] : cam.moments.filter((m) => m.at != null && cam.time - m.at < M.jumpMs && m.kind !== 'born').flatMap((m) => m.ids));
  const out = [], range = cam.visibleFloorRange();
  for (const p of list) {
    if (cam.walks.has(p.c.id)) continue;
    if (jumping.has(p.c.id) && !p.stair && !['sleep', 'injured', 'walk', 'carry'].includes(p.pose)) { p.pose = 'cheer'; p.gun = undefined; }
    out.push(p);
  }
  for (const [id, w] of cam.walks) {
    const c = state.people[id], floor = w.steps ?? w.floor;
    if (!c || w.wait > 0 || floor < range.from - 1 || floor > range.to + 1) continue;
    out.push({
      c, x: w.x, y: w.y, s: w.steps != null ? 0.92 : 1, pose: w.rise > 0 ? 'stretch' : 'walk', phase: w.rise > 0 ? undefined : (w.along / R.strideLength) % 1, flip: w.flip,
      behind: w.behind, stair: w.steps != null, alpha: Math.min(1, w.shown / 0.5, w.leaving == null ? 1 : w.leaving / 0.5), role: citizenRole(c),
    });
  }
  return out;
}

// ---------------------------------------------------------- over their heads ---

const KINDS = { star: M.starMs, pair: M.heartMs, born: M.heartMs, grown: M.heartMs };

/** Something in the news that is worth showing over a head. It waits a while for them to be on the glass. */
export function happened(cam, item) {
  if (!KINDS[item.kind] || !item.who?.length) return;
  cam.moments.push({ kind: item.kind, ids: [...item.who], stars: item.stars || 0, asked: cam.time, at: null, spots: new Map() });
  if (cam.moments.length > M.waiting) cam.moments.splice(cam.moments.findIndex((m) => m.at == null), 1);
}

/** Over somebody's head, or over the middle of a room too full to show them. Null if they are not on the glass. */
function headOf(id, state, cam, where) {
  const p = cam.people.find((q) => q.c.id === id && !q.c.door), room = where.get(id);
  if (!p && !(room && state.people[id] && !cam.walks.has(id))) return null;
  const x = p ? p.x : clearOfStair((room.slot + room.width / 2) * SLOT_W), y = p ? p.y : feetOn(room.floor);
  const tall = !p ? R.personHeight : p.pose === 'sleep' ? 11 : R.personHeight * p.s * (lookOf(p.c).high || 1);
  const sx = cam.screenX(x), sy = cam.screenY(y - tall);
  return sx < 22 || sx > cam.w - 22 || sy < 6 || sy > cam.h - 20 ? null : { x, y: y - tall, tall };
}

/** Start whatever has its turn, and forget what is over. A few at a time: they are for noticing one by one. */
export function stepMoments(state, cam, where) {
  const now = cam.time;
  cam.moments = cam.moments.filter((m) => (m.at == null ? now - m.asked < M.waitMs : now - m.at < KINDS[m.kind]));
  let up = 0, last = -Infinity;
  // Two over the same spot would be neither.
  const busy = (a) => cam.moments.some((m) => m.at != null && [...m.spots.values()].some((b) => Math.abs(a.y - b.y) < 14 && Math.abs(a.x - b.x) * cam.scale < 90));
  for (const m of cam.moments) if (m.at != null) { up++; last = Math.max(last, m.at); }
  for (const m of cam.moments) {
    if (m.at == null) {
      if (up >= M.atOnce || now - last < M.gapMs || cam.carry) continue;
      if (m.kind === 'born' && m.ids.length === 1) m.ids.push(...Object.entries(state.people[m.ids[0]]?.bonds || {}).filter(([, tie]) => tie === 'parent').map(([id]) => Number(id)));
      const at = m.ids.map((id) => headOf(id, state, cam, where)).filter(Boolean);
      if (!at.length || at.some((a) => busy(a))) continue;
      m.at = now; up++; last = now;
    }
    if (m.at != null) for (const id of m.ids) { const at = headOf(id, state, cam, where); if (at) m.spots.set(id, at); else if (state.people[id]) m.spots.delete(id); }
  }
}

const twinkle = (ctx, x, y, r, turn = 0) => { // four points of light
  ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = turn + (i * Math.PI) / 4, q = i % 2 ? r * 0.26 : r; ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } ctx.closePath(); ctx.fill();
};

/** In screen pixels, over the names of the rooms. One size, or a little bigger up close, so a star is seen from the top of the silo. */
export function drawMoments(ctx, state, cam) {
  const still = state.settings.reducedMotion, px = Math.max(1, Math.min(1.35, cam.scale / 1.8)) * (state.settings.largeText ? 1.15 : 1);
  for (const m of cam.moments) {
    if (m.at == null) continue;
    const ms = KINDS[m.kind], k = (cam.time - m.at) / ms, fade = k > 0.82 ? (1 - k) / 0.18 : still ? 1 : Math.min(1, k * 12);
    let i = 0;
    for (const [id, at] of m.spots) {
      ctx.save(); ctx.translate(cam.screenX(at.x), cam.screenY(at.y)); ctx.scale(px, px); ctx.globalAlpha = fade;
      if (m.kind === 'star') drawStars(ctx, state.people[id]?.firstName || '', m, k, still, fade, cam.screenX(at.x) / px, cam.w / px, () => sparks(at, cam));
      else if (m.kind === 'grown') drawSparkle(ctx, k, still, at.tall * (cam.scale / px), fade);
      else drawHeart(ctx, k, still, i, m.kind === 'born' && id === m.ids[0] ? 17 : 24);
      ctx.restore(); i++;
    }
  }
  ctx.globalAlpha = 1;
}

const pop = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2); // up past its size and back

const sparks = (at, cam) => { for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; emit(at.x, at.y - 22 / cam.scale, Math.cos(a) * (16 + (i % 3) * 8), Math.sin(a) * 18 - 10, 620 + (i % 4) * 120, '#ffd76a', 0.7, 34, 'spark'); } };

/** All the stars they have now, the new one landing last, on a plate with their name. `from` the left of the glass, which is `wide`. */
function drawStars(ctx, name, m, k, still, fade, from, wide, burst) {
  const n = Math.max(1, m.stars), step = 15, big = 34, rise = still ? 1 : 1 - (1 - Math.min(1, k * 4)) ** 3, y = -10 - rise * 12;
  ctx.font = `700 14px ${FONTS.display}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  const words = ctx.measureText(name)?.width || name.length * 8, w = words + 26 + (n - 1) * step + 28, left = Math.max(4 - from, Math.min(wide - from - w - 10, -w / 2));
  ctx.fillStyle = 'rgba(29,18,24,.92)'; ctx.beginPath(); ctx.roundRect(left, y - 12, w, 24, 12); ctx.fill(); ctx.strokeStyle = 'rgba(240,194,74,.85)'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = '#fff1d0'; ctx.fillText(name, left + 11, y + 1);
  const x0 = left + words + 25;
  for (let i = 0; i < n - 1; i++) drawIcon(ctx, 'star', x0 + i * step - 8, y - 8.5, 16);
  const x = x0 + (n - 1) * step + (n > 1 ? 10 : 4), land = still ? 1 : pop((k - 0.08) / 0.16);
  if (land <= 0) return;
  const beat = still ? 0.5 : 0.5 + 0.5 * Math.sin(k * 30), turn = still ? 0 : k * 3;
  shine(ctx, x, y, 34, '#ffc84a', (0.5 + 0.3 * beat) * fade);
  ctx.globalAlpha = fade;
  ctx.fillStyle = `rgba(255,224,130,${0.5 * land})`; ctx.beginPath();
  for (let i = 0; i < 8; i++) { const a = turn + (i * Math.PI) / 4; ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a - 0.12) * 27 * land, y + Math.sin(a - 0.12) * 27 * land); ctx.lineTo(x + Math.cos(a + 0.12) * 27 * land, y + Math.sin(a + 0.12) * 27 * land); } ctx.fill();
  drawIcon(ctx, 'star', x - (big / 2) * land, y - (big / 2) * land, big * land);
  if (!still && !m.burst && k > 0.12) { m.burst = true; burst(); }
}

function drawHeart(ctx, k, still, i, size) {
  const late = still ? 1 : pop((k - i * 0.05) / 0.12), up = still ? 0.6 : k, x = still ? 0 : Math.sin(k * 9 + i * 2) * 4;
  if (late <= 0) return;
  drawIcon(ctx, 'heart', x - (size / 2) * late, -14 - up * 14 - (size / 2) * late, size * late);
}

/** All round them, a few at a time, from their feet to over their head. */
function drawSparkle(ctx, k, still, tall, fade) {
  shine(ctx, 0, tall * 0.5, tall * 0.7, '#ffe9a8', 0.42 * fade);
  ctx.globalAlpha = fade;
  for (let i = 0; i < 9; i++) {
    const at = still ? 0.5 : ((k * 2.4 + i * 0.37) % 1), side = (i % 2 ? 1 : -1) * (0.24 + ((i * 7) % 5) * 0.06) * tall, r = Math.sin(at * Math.PI) * (5 + (i % 3) * 2.4);
    ctx.fillStyle = i % 3 ? '#ffe28a' : '#ffffff'; twinkle(ctx, side, tall * (0.95 - (i / 9) * 1.15) - at * 7, r);
  }
}
