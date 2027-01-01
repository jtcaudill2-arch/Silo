/**
 * thoughts.js: small bubbles over a few heads, now and then.
 *
 * Every one of them is true: a heart is for somebody with the one they love, a
 * little house for somebody with no bed. Three at once at the most, so each is
 * noticed. Drawn in screen pixels, over everything on the floors.
 */
import { BAL } from '../config/balance.js';
import { drawIcon } from '../ui/icons.js';
import { reckon } from '../sim/reckon.js';
import { lookOf } from './look.js';
import { floorOf } from './decks.js';
import { kept } from './lit.js';
import { own } from './dayplan.js';
import { clearOfSigns } from './tags.js';

const T = BAL.render.thoughts, INK = '#2b1a24';

/** Homes next to something noisy, and people with no bed. */
const troubles = kept((state) => {
  const r = reckon(state);
  return { loud: new Set(r.homes.filter((h) => r.around(h.floor).some((x) => x.n < 0)).map((h) => h.floor)), homeless: new Set(r.homeless.map((p) => p.id)) };
});

/** What is on somebody's mind that anybody could see, or null. The second is how much it wants saying. */
function onTheirMind(state, crowd, it) {
  const w = it.w, p = it.c;
  if (!w || p.door || it.alpha < 0.9) return null;
  if (crowd.grief.has(p.id)) return ['broken', 3];
  if (it.pose === 'sleep') return null;
  const { loud, homeless } = troubles(state);
  if (homeless.has(p.id)) return ['house', 2];
  const mate = w.still && crowd.with(w)[0], love = mate && p.bonds[mate.id] === 'partner';
  if (love) return ['heart', p.date?.cycle === state.clock.cycle ? 4 : 1.2];
  if (['dance', 'sway', 'strum', 'sing', 'drum'].includes(it.pose)) return ['note', 0.9];
  if (it.pose === 'yawn') return ['sleepy', 1];
  if (w.still && w.goal?.why === 'home' && loud.has(floorOf(w.n))) return ['noise', 1];
  if (it.pose === 'cradle') return ['heart', 0.6];
  return null;
}

/** Start one if it is time for one, and draw what is up. */
export function drawThoughts(ctx, state, cam) {
  const crowd = cam.crowd, now = cam.time, still = state.settings.reducedMotion;
  if (!crowd) return;
  const mind = (crowd.mind ||= { up: [], next: 0, had: new Map() });
  mind.up = mind.up.filter((b) => now - b.at < T.lastsMs && now >= b.at);
  if (now >= mind.next && mind.up.length < T.atOnce && !cam.carry) {
    const turn = Math.floor(now / 100);
    mind.next = now + T.everyMs * (0.6 + own(turn, 71) * 0.8);
    let best = null, most = 0;
    for (const it of cam.people) {
      const what = onTheirMind(state, crowd, it);
      if (!what || mind.had.get(it.c.id) > now) continue;
      const x = cam.screenX(it.x), y = cam.screenY(it.y);
      if (x < 40 || x > cam.w - 30 || y < 90 || y > cam.h - 30 || mind.up.some((b) => Math.abs(b.x - x) < 60 && Math.abs(b.y - y) < 40) || !clearOfSigns(state, cam, it.w.steps ?? it.w.n, x, 16)) continue;
      const v = what[1] * (0.3 + own(it.c.id, turn));
      if (v > most) { most = v; best = { id: it.c.id, what: what[0], at: now, x, y }; }
    }
    if (best) { mind.up.push(best); mind.had.set(best.id, now + T.againMs); }
  }
  const size = Math.max(1, Math.min(1.5, cam.scale / 1.5)) * (state.settings.largeText ? 1.2 : 1);
  for (const b of mind.up) {
    const it = cam.people.find((q) => q.c.id === b.id);
    if (!it) { b.at = -Infinity; continue; }
    const k = (now - b.at) / T.lastsMs, grow = still ? 1 : Math.min(1, k * 9, (1 - k) * 9);
    b.x = cam.screenX(it.x + (it.flip ? -3 : 3)); b.y = cam.screenY(it.y - (it.pose === 'sleep' ? 10 : BAL.render.personHeight * it.s * lookOf(it.c).tall * (lookOf(it.c).high || 1)) - 1);
    ctx.save(); ctx.translate(b.x, b.y); ctx.scale(size * grow, size * grow);
    bubble(ctx); ctx.translate(0, -13 + (still ? 0 : Math.sin(now / 380) * 0.6));
    DRAW[b.what](ctx);
    ctx.restore();
  }
}

function bubble(ctx) {
  const path = () => { ctx.beginPath(); ctx.moveTo(-2.6, -4.6); ctx.lineTo(0, 0); ctx.lineTo(3, -4.8); ctx.arc(0, -13, 9, 1.2, Math.PI - 1.2, true); ctx.closePath(); };
  ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(43,26,36,.85)'; ctx.lineWidth = 2.4; path(); ctx.stroke(); ctx.fillStyle = '#fff8e8'; ctx.fill();
}

const icon = (id, size) => (ctx) => drawIcon(ctx, id, -size / 2, -size / 2, size);
const DRAW = {
  heart: icon('heart', 13), house: icon('room_residences', 13.5), noise: icon('sound', 12.5), sleepy: icon('sleep', 13),
  note(ctx) {
    ctx.fillStyle = '#6a3f86'; ctx.strokeStyle = '#6a3f86'; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.ellipse(-2.6, 3.4, 2.1, 1.6, -0.4, 0, 7); ctx.ellipse(3, 2.4, 2.1, 1.6, -0.4, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-0.8, 3); ctx.lineTo(-0.8, -4.4); ctx.lineTo(4.8, -5.4); ctx.lineTo(4.8, 2); ctx.moveTo(-0.8, -3.2); ctx.lineTo(4.8, -4.2); ctx.stroke();
  },
  broken(ctx) {
    const half = (s) => { ctx.beginPath(); ctx.moveTo(0, -2.4); ctx.bezierCurveTo(s * 1, -6.2, s * 6.4, -5.6, s * 5.8, -1.2); ctx.bezierCurveTo(s * 5.2, 2, s * 2, 4, 0, 5.8); ctx.lineTo(1.4, 2.8); ctx.lineTo(-1.2, 0.8); ctx.lineTo(1.2, -0.8); ctx.closePath(); };
    for (const s of [-1, 1]) { ctx.save(); ctx.translate(s * 0.9, 0); ctx.rotate(s * 0.12); half(s); ctx.strokeStyle = INK; ctx.lineWidth = 1.3; ctx.lineJoin = 'round'; ctx.stroke(); ctx.fillStyle = s < 0 ? '#c8553d' : '#a8483f'; ctx.fill(); ctx.restore(); }
  },
};
