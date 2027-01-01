/**
 * moment.js: the four seconds in which a place gets better.
 *
 * The lamps go down, four people run out from the stair and hammer, and light
 * goes out from the stair both ways and leaves the better picture behind it.
 * Upstairs in a place that has only now been finished the dust sheets come off
 * and the lamps catch, one after another; round one that is as good as it gets
 * the brass goes up bar by bar, and lights run along it. Last of all the sign
 * changes (tags.js). Nobody hammers in Homes, which grow by themselves: there a
 * scaffold comes down, and it is hearts that come first (works.js).
 *
 * All of it is drawn from `ms`, the time since it began, and nothing is kept.
 * `done` is what works.js says is being shown: {from, to, grows}.
 */
import { BAL } from '../config/balance.js';
import { storeysOf, mainOf, topOf, yOf, heightOf } from './decks.js';
import { emit, rnd } from './fx.js';
import { shine } from './life.js';
import { withAlpha } from './colour.js';
import { paintPerson } from './people.js';
import { lookOf } from './look.js';
import { frontAt } from './frames.js';

const M = BAL.render.works.better, { floorWidth: WIDE, floorHeight: FLOOR_H, roomTop: TOP, roomHeight: ROOM_H, personHeight: TALL } = BAL.render, MID = WIDE / 2, INK = '#2b1a24';
const part = (ms, [from, to]) => Math.max(0, Math.min(1, (ms - from) / (to - from)));

// ------------------------------------------------------------- the light ---

/** How far from the stair the light has got: slow, fast, and slow again at the walls. */
export function lightAt(ms) { const q = part(ms, M.light); return (MID + M.band) * (q < 0.5 ? 2 * q * q : 1 - 2 * (1 - q) ** 2); }
/** And when it gets so far. */
const reaches = (far) => { const f = far / (MID + M.band); return M.light[0] + (M.light[1] - M.light[0]) * (f < 0.5 ? Math.sqrt(f / 2) : 1 - Math.sqrt((1 - f) / 2)); };
/** How far down the lamps are where it has not been yet. */
export const dipAt = (ms) => M.low * Math.min(1, ms / M.dips);
/** Only where the light has been, or only where it has not been yet. */
export function within(ctx, y, h, ms, been, draw) {
  const far = Math.min(MID, lightAt(ms));
  if (been ? far <= 0 : far >= MID) return;
  ctx.save(); ctx.beginPath();
  if (been) ctx.rect(MID - far, y, far * 2, h); else { ctx.rect(0, y, MID - far, h); ctx.rect(MID + far, y, MID - far, h); }
  ctx.clip(); draw(); ctx.restore();
}

function drawLight(ctx, y, h, ms) {
  const far = lightAt(ms);
  if (!far || far >= MID + M.band) return;
  ctx.globalCompositeOperation = 'lighter';
  for (const s of [-1, 1]) {
    const x = MID + s * far, a = x - s * M.band, b = x + s * M.band * 0.4, g = ctx.createLinearGradient(a, 0, b, 0);
    g.addColorStop(0, 'rgba(255,206,120,0)'); g.addColorStop(0.45, 'rgba(255,206,120,.24)'); g.addColorStop(0.7, 'rgba(255,236,190,.7)'); g.addColorStop(0.77, 'rgba(255,255,246,1)'); g.addColorStop(0.84, 'rgba(255,240,200,.5)'); g.addColorStop(1, 'rgba(255,240,200,0)');
    const from = Math.max(s < 0 ? 0 : MID, Math.min(a, b)), to = Math.min(s < 0 ? MID : WIDE, Math.max(a, b));
    ctx.fillStyle = g; if (to > from) ctx.fillRect(from, y, to - from, h);
  }
  ctx.globalCompositeOperation = 'source-over';
}

/** Upstairs, where nobody had been before, each lamp catches when the light has passed: half, out, and on. `dark`: the colour it is until then. */
export function drawCatching(ctx, y, ms, dark) {
  const g = ctx.createLinearGradient(0, 0, WIDE, 0), n = M.lamps, each = (M.catches[1] - M.catches[0]) / (n / 2), just = [];
  for (let i = 0; i < n; i++) {
    const at = (i + 0.5) / n, since = (ms - M.catches[0]) / each - Math.floor(Math.abs(i + 0.5 - n / 2)) - (i < n / 2 ? 0 : 0.35);
    g.addColorStop(at, withAlpha(dark, since < 0 ? M.low : since < 0.3 ? M.low * 0.25 : since < 0.5 ? M.low * 0.7 : 0));
    if (since > 0.5 && since < 3.5) just.push([at * WIDE, 1 - (since - 0.5) / 3]);
  }
  ctx.fillStyle = g; ctx.fillRect(0, y, WIDE, ROOM_H);
  for (const [x, fresh] of just) { shine(ctx, x, y + 7, 40, '#ffe2a6', fresh, 30); shine(ctx, x, y + ROOM_H - 3, 46, '#ffc878', 0.7 * fresh, 12); }
}

// -------------------------------------------------------- the dust sheets ---

/** Over what has been carried up: how far from the stair, and how wide and how high. */
const SHEETS = [[62, 42, 20], [103, 27, 27], [152, 50, 19]];
/** One of them, its foot in the middle at 0, 0. `k`: how far it has come off, `s`: the way it goes. */
function sheet(ctx, w, h, k, s, seed) {
  const up = k * k * (3 - 2 * k), lift = 30 * up, tall = h * (1 - 0.45 * up), n = 14, half = w / 2;
  ctx.save(); ctx.translate(s * 26 * up * k, -lift); ctx.rotate(s * 0.5 * up); ctx.globalAlpha = 1 - Math.max(0, k - 0.6) / 0.4;
  const hem = (i) => { const u = i / n; return [-half * (1 - 0.1 * up) + w * (1 - 0.1 * up) * u, Math.sin(u * 19 + seed) * (0.9 + 3 * up) + Math.sin(u * 7 + k * 9 + seed) * 4 * up]; };
  ctx.beginPath(); ctx.moveTo(...hem(0)); for (let i = 1; i <= n; i++) ctx.lineTo(...hem(i));
  ctx.bezierCurveTo(half * 0.94, -tall * 0.7, half * 0.84, -tall, half * 0.5, -tall - 1); ctx.quadraticCurveTo(0, -tall + 1.6 - 5 * up, -half * 0.46, -tall - 0.4); ctx.bezierCurveTo(-half * 0.84, -tall, -half * 0.94, -tall * 0.7, ...hem(0)); ctx.closePath();
  const g = ctx.createLinearGradient(0, -tall, 0, 2); g.addColorStop(0, '#fff6e2'); g.addColorStop(0.5, '#eadbc0'); g.addColorStop(1, '#bda58c');
  ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 0.9; ctx.lineJoin = 'round'; ctx.stroke(); ctx.clip();
  ctx.strokeStyle = 'rgba(110,80,70,.35)'; ctx.lineWidth = 1.1; ctx.beginPath();
  for (let i = 1; i < n; i += 2) { const [x, y] = hem(i); ctx.moveTo(x, y); ctx.quadraticCurveTo(x * 0.92, -tall * 0.5, x * 0.7, -tall * 0.86); }
  ctx.stroke(); ctx.strokeStyle = '#6f93b0'; ctx.lineWidth = 1.2; ctx.beginPath(); for (let i = 0; i <= n; i++) { const [x, y] = hem(i); ctx.lineTo(x, y - 2.6); } ctx.stroke();
  ctx.restore();
}
/** They are there when the light has passed, and come off after it, one after another. */
function drawSheets(ctx, y, ms) {
  within(ctx, y - TOP, FLOOR_H, ms, true, () => {
    for (const [i, [far, w, h]] of SHEETS.entries()) for (const s of [-1, 1]) {
      const k = (ms - reaches(far) - M.sheets[0] - (s > 0 ? 70 : 0)) / M.sheets[1];
      if (k < 1) { ctx.save(); ctx.translate(MID + s * far, y + ROOM_H - 2.5); sheet(ctx, w, h, Math.max(0, k), s, i * 3 + s); ctx.restore(); }
    }
  });
}

// -------------------------------------------------------------- the crew ---

/** Four of them, who are nobody in the silo: how far from the stair each works, to the right of it or to the left, and who goes up when two do. */
const CREW = [[46, 0], [-120, 1], [119, 1], [-49, 0]], LOOKS = [[11, 'f'], [4, 'm'], [23, 'f'], [37, 'm']].map(([portraitSeed, gender]) => lookOf({ portraitSeed, gender, age: 31 }));
const DOOR = 7, LATE = 55, BACK = 9, HIT = 0.67; // world units from the pole of the stair, ms between one and the next, units they step back, and when in a stroke the hammer comes down
const crewOn = (n, up, { to }) => { const all = storeysOf(n); return all.length < 2 || to < 3 ? mainOf(n) : to === 3 || up ? all[0] : all[1]; };
/** One of them: {x, pose, phase, t, flip, alpha}, or null before and after. */
function crewAt(i, ms) {
  const [at] = CREW[i], s = Math.sign(at), far = Math.abs(at), t = ms - i * LATE, lit = reaches(far), home = ms - M.leaves - i * LATE, runs = (d, way) => ({ x: MID + s * d, pose: 'run', phase: (d / 34) % 1, flip: s * way < 0, alpha: Math.min(1, (d - DOOR) / 9) });
  if (t <= 0 || home >= M.there) return null;
  if (home > 0) return runs(far - BACK - (far - BACK - DOOR) * (home / M.there), -1);
  if (t < M.there) return runs(DOOR + (far - DOOR) * (1 - (1 - t / M.there) ** 1.6), 1);
  const beat = (t - M.there) / M.stroke; // they strike two thirds of the way through each
  if (ms < lit) return { x: MID + at, pose: 'hammer', t: beat * 0.74, flip: s < 0, alpha: 1, hit: beat > HIT ? 1 - ((beat - HIT) % 1) * 4 : 0 };
  const back = Math.min(1, (ms - lit) / 240);
  return { x: MID + s * (far - BACK * back), pose: back < 1 ? 'walk' : 'cheer', phase: back < 1 ? 1 - back * 0.7 : undefined, t: ms / 1000 + i, flip: s < 0, alpha: 1 };
}
function drawCrew(ctx, cam, n, ms, done) {
  for (const i of CREW.keys()) {
    const c = crewAt(i, ms);
    if (!c || c.alpha <= 0) continue;
    ctx.save(); ctx.translate(c.x, topOf(crewOn(n, CREW[i][1], done) + 1) - 3); ctx.globalAlpha = c.alpha;
    if (c.hit > 0) shine(ctx, (c.flip ? -1 : 1) * 11, -8, 17, '#ffe2a0', c.hit);
    paintPerson(ctx, { look: LOOKS[i], role: 'builder', action: c.pose, t: c.t || 0, seed: 0, size: TALL * 1.06, flip: c.flip, phase: c.phase }, cam.scale * (cam.dpr || 1));
    ctx.restore();
  }
}
/** What flies from under the hammers, and the dust the sheets let go of. `dt` ms since the last frame. */
export function stepMoment(n, done, ms, dt) {
  const between = (at) => at > ms - dt && at <= ms;
  for (const [i, [at, up]] of CREW.entries()) {
    if (done.grows) break;
    const from = i * LATE + M.there, hit = Math.floor((ms - from) / M.stroke - HIT), foot = topOf(crewOn(n, up, done) + 1) - 3, x = MID + at + Math.sign(at) * 11;
    if (hit < 0 || ms > reaches(Math.abs(at)) || !between(from + (hit + HIT) * M.stroke)) continue;
    for (let k = 0; k < M.sparks; k++) emit(x, foot - 8, (rnd() - 0.5) * 90, -18 - rnd() * 52, 340 + rnd() * 260, k % 3 ? '#ffd070' : '#fff3c4', 1.3, 170, 'spark');
    for (let k = 0; k < 4; k++) emit(x + (rnd() - 0.5) * 10, foot - 2, (rnd() - 0.5) * 22, -4 - rnd() * 8, 1300, '#e6d6b6', 4.6, 0, 'puff');
  }
  const far = lightAt(ms), y = yOf(n), h = heightOf(n);
  if (far > 0 && far < MID) for (const s of [-1, 1]) if (rnd() < 0.6) emit(MID + s * far, y + 6 + rnd() * (h - 12), -s * (10 + 20 * rnd()), -8 * rnd(), 700, '#ffe9a8', 0.8, 14, 'spark');
  if (done.from < 3 && done.to > 2) for (const [d, w] of SHEETS) for (const s of [-1, 1]) if (between(reaches(d) + M.sheets[0] + 60)) for (let k = 0; k < 5; k++) emit(MID + s * d + (rnd() - 0.5) * w, y + ROOM_H - 4 - rnd() * 14, (rnd() - 0.5) * 16, -3 - rnd() * 8, 1300, '#efe3c8', 3.4, 0, 'puff');
  if (done.to === BAL.silo.ranks && n > 1) for (const [x, v] of frontAt(part(ms, M.front))) if (rnd() < 0.5) emit(x, y + v, (rnd() - 0.5) * 50, -10 - rnd() * 24, 420, '#ffe08a', 0.9, 120, 'spark');
}

// -------------------------------------------------- round the brass front ---

const BULBS = 15; // from the middle of the top to the middle of the bottom, each way
/** When it is all up, lights run down both sides of it, twice. */
function drawRunning(ctx, n, ms) {
  const k = part(ms, M.runs);
  if (k <= 0 || k >= 1) return;
  const y = yOf(n) + 6, h = heightOf(n) - 12, across = MID - 7, all = across * 2 + h, head = (k * 2.4) % 1.2;
  for (let i = 0; i < BULBS; i++) {
    const u = (i + 0.5) / BULBS, d = u * all, x = d < across ? d : d < across + h ? across : all - d, v = d < across ? 0 : Math.min(h, d - across), behind = head - u, lit = behind > 0 && behind < 0.45 ? 1 - behind / 0.45 : 0;
    for (const s of [-1, 1]) { shine(ctx, MID + s * x, y + v, 9 + 7 * lit, '#ffdf8a', 0.3 * Math.sin(Math.PI * k) + lit, 9 + 7 * lit); if (lit > 0.5) shine(ctx, MID + s * x, y + v, 4, '#fffbe8', lit); }
  }
}

/** All of it that is over the floor and everybody on it. */
export function drawMoment(ctx, cam, n, done, ms) {
  const y = yOf(n), h = heightOf(n);
  ctx.save(); ctx.beginPath(); ctx.rect(0, y, WIDE, h); ctx.clip();
  if (n > 1 && done.from < 3 && done.to > 2) drawSheets(ctx, topOf(storeysOf(n)[0]) + TOP, ms);
  drawLight(ctx, y, h, ms);
  if (!done.grows) drawCrew(ctx, cam, n, ms, done);
  if (done.to === BAL.silo.ranks && n > 1) drawRunning(ctx, n, ms);
  const glow = part(ms, [M.light[0] - 250, M.light[0] + 200]), out = part(ms, [M.light[0] + 200, M.light[1]]); // it gathers in the stair first
  if (glow > 0 && out < 1) shine(ctx, MID, y + h / 2, 30 + 50 * glow, '#ffe0a0', glow * (1 - out), h * 0.7);
  ctx.restore();
}
/** The brass front while it goes up: how much of it there is, 0 to 1. */
export const frontUp = (ms) => part(ms, M.front);
/** The sign: has it changed yet, and how far along is the ring round it? */
export const signAt = (ms) => ({ new: ms >= M.sign, k: part(ms, [M.sign, M.sign + M.ring]) });
