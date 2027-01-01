/**
 * halls.js: a storey nobody has finished yet: over a place, or both of them on
 * a floor with nothing on it. Half of a young silo is one of these, so they are
 * to look like rooms that are waiting for something: swept, with the furniture
 * under sheets and a lantern left on, in the colour of the place below and warm
 * round the stair. At level 2 there is a scaffold, and the lamps are on. Nobody
 * is ever up there.
 */
import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { topOf, isUp, upstairs } from './decks.js';
import { lay, isFar, plainRoom } from './floors.js';
import { mix, withAlpha } from './colour.js';
import { drawLife, shine } from './life.js';
import { drawEyes } from './wrecks.js';
import * as art from './art.js';

const { roomTop: TOP, roomHeight: ROOM_H, floorWidth: WIDE } = BAL.render, MID = WIDE / 2;
const HIDES = '#120c16', WARM = '#ffcf94', DUSK = '#2a1a24';
/** How much of the warm light is on it, and how dusky it gets towards the walls. Over a place more than on a floor with nothing on it: the place is what one looks at. */
const LIGHT = 0.36, FAR = { open: 0.14, over: 0.34 };
/** Which way round it is. Its two halves change over upstairs, and again on every third floor, so that it is a while before one comes again. */
const turned = (storey) => isUp(storey) !== (Math.floor(storey / 6) % 2 === 1);

const made = new Map(); // storey picture, colour and side -> {c, from}, the last used last
const NEAR = 1000, KEEP = { near: 6, far: 40 }; // wider than this it is one from close by: of those not so many are on the glass, and each is ten times as big
/** All of a hall that stands still, in one picture as big as `bare`, the one of an unfinished storey: there are many of them on the glass, and each is some layers deep. */
function hallOf(bare, name, type, over) {
  const own = getRoom(type)?.color, key = `${name}:${own}:${over}`, had = made.get(key);
  made.delete(key);
  if (had?.from === bare.bg) { made.set(key, had); return had.c; }
  if (had) had.c.width = had.c.height = 0;
  const c = document.createElement('canvas'), g = c.getContext('2d'), flat = { scale: 1 }, all = (how, fill) => { g.globalCompositeOperation = how; g.fillStyle = fill; g.fillRect(0, 0, WIDE, ROOM_H); g.globalCompositeOperation = 'source-over'; };
  c.width = bare.bg.width; c.height = bare.bg.height; g.scale(c.width / WIDE, c.width / WIDE);
  lay(g, flat, bare.bg, 0, undefined, over); if (bare.fg) lay(g, flat, bare.fg, 0, bare.at, over);
  if (own) all('multiply', mix('#ffffff', own, 0.45));
  all('soft-light', withAlpha(WARM, LIGHT));
  const fall = g.createLinearGradient(0, 0, WIDE, 0), far = own ? FAR.over : FAR.open;
  for (const [at, k] of [[0, 1], [0.3, 0.6], [0.46, 0], [0.54, 0], [0.7, 0.6], [1, 1]]) fall.addColorStop(at, withAlpha(DUSK, far * k));
  all('source-over', fall);
  shine(g, MID, 20, 120, '#ffbf6a', 0.42, 44); shine(g, MID, ROOM_H - 2, 96, '#ffd79a', 0.4, 8); // what falls in from the stair, on the wall and on the floor
  made.set(key, { c, from: bare.bg });
  for (const [old, x] of made) { if (made.size <= (c.width > NEAR ? KEEP.near : KEEP.far)) break; made.delete(old); x.c.width = x.c.height = 0; }
  return c;
}

/**
 * `type` and `rank` are of the place below, or null on a floor with nothing on
 * it. `dark`: there is no power. `thief`: whoever hides up there.
 */
export function drawHall(ctx, state, cam, storey, { type = null, rank = 1, dark = false, thief = null } = {}) {
  const y = topOf(storey) + TOP, small = isFar(cam), over = turned(storey), still = !!state.settings.reducedMotion, which = rank > 1 && !dark ? 2 : 1;
  const name = art.hallOn(storey), p = art.roomPic(name, which, dark, small) || art.standIn(name, which, dark, small);
  if (!p) plainRoom(ctx, getRoom(type) || { wall: 'storage' }, y, true);
  else if (dark || typeof document === 'undefined') lay(ctx, cam, p.bg, y, undefined, over);
  else lay(ctx, cam, hallOf(p, name, type, over), y);
  if (dark) return;
  if (thief) { ctx.fillStyle = withAlpha(HIDES, 0.5); ctx.fillRect(0, y, WIDE, ROOM_H); drawEyes(ctx, thief, y, cam, still); return; }
  if (p) drawLife(ctx, over ? upstairs(p.marks) : p.marks, 0, y, still ? 0 : cam.time * 0.001, 0.9, storey, small && p.wide > 0);
}
