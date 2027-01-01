/**
 * art.js - the painted pictures: rooms, the stair, the surface, backdrops.
 *
 * Built by tools/art3d (see build.py there). `assets/art.json` lists them all.
 * Rooms come one file per type, `assets/rooms/<type>.pack`: every rank
 * and the dark version, end to end, with the offsets in the index, and those with
 * a sky once more in every rank for the night. Everything else is
 * `assets/pics/<name>.webp`.
 *
 * Ask for a picture every frame; the first ask starts it loading and gets null.
 * The backdrops for fights are large, so they wait for a fight.
 * Nothing here is ever a reason not to draw: callers have a plain shape ready.
 */
import { BAL } from '../config/balance.js';
import { shine } from './life.js';
import { upstairs } from './decks.js';

const WIDE = BAL.render.floorWidth, HIGH = BAL.render.roomHeight;

/** What a dim room is washed with. */
export const SHADE = '#170f1c';

let index = null;
let base = './assets/';
let loading = null;
const pics = new Map(); // name -> image, or null while it loads
const packs = new Map(); // room type -> Promise<Blob>
const rooms = new Map(); // key -> {bg, fg, at, marks, bytes} | null while it loads
let held = 0;
const headless = typeof document === 'undefined';
/** Called when a picture arrives, for anything that only draws when told to. */
const waiting = new Set();
export const onArt = (fn) => { waiting.add(fn); return () => waiting.delete(fn); };
const arrived = () => { for (const fn of waiting) fn(); };

export const isLoaded = () => !!index;
/** Pictures that are only fetched when something wants them: the big ones, and what most silos do not have yet. */
const later = (name) => /^(battle_|brass|hatch_door_|station_front_|rack_|turret|title$|train$|trap$|watch$|bags$)/.test(name);

/** Read the index and every loose picture. Resolves either way. */
export function loadArt(from = base) {
  base = from;
  loading ??= read();
  return loading;
}
async function read(tries = 0) {
  try {
    index = await fetch(`${base}art.json`).then((r) => { if (!r.ok) throw new Error(`art.json: ${r.status}`); return r.json(); });
  } catch (err) {
    console.warn('[art] pictures unavailable, drawing plain shapes:', err);
    again(tries, read);
    return false;
  }
  arrived();
  await Promise.all(Object.keys(index.pics).filter((n) => !later(n)).map((n) => loadPic(n)));
  return true;
}
/** A dropped request is asked for again, waiting longer each time, and then left alone. */
function again(tries, ask) {
  if (!headless && tries < 5) setTimeout(() => ask(tries + 1), BAL.render.artRetryMs * 2 ** tries);
}

/** Install an index and pictures already in hand. For tests. */
export function adopt(table, pictures = {}) {
  index = table;
  for (const [k, v] of Object.entries(pictures)) pics.set(k, v);
}

async function decode(blob) {
  if (typeof createImageBitmap === 'function') return createImageBitmap(blob);
  const img = new Image(), url = URL.createObjectURL(blob);
  await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url; });
  URL.revokeObjectURL(url);
  return img;
}

async function loadPic(name, tries = 0) {
  pics.set(name, null);
  try {
    const blob = await fetch(`${base}pics/${name}.webp`).then((r) => { if (!r.ok) throw new Error(`${name}: ${r.status}`); return r.blob(); });
    pics.set(name, await decode(blob));
    arrived();
  } catch (err) { console.warn('[art] missing picture', name, err); again(tries, (n) => loadPic(name, n)); }
}

/** A loose picture by name, or null. */
export function pic(name) {
  if (!headless && later(name) && !pics.has(name) && index?.pics[name]) loadPic(name);
  return pics.get(name) || null;
}

const fits = new Map(); // key -> canvas: loose pictures at the size they are drawn at, the last used last
/**
 * A loose picture made to fit `w` by `h` world units at `k` dots to a unit, which
 * is sharper and quicker than drawing the big one small every frame. `wash`, if
 * there is one, is a colour laid over whatever is painted on it. Null until it is there.
 */
export function fitted(name, w, h, k, wash = '') {
  const p = pic(name), key = `${name}|${Math.round(w * k)}|${Math.round(h * k)}|${wash}`, had = fits.get(key);
  if (!p || headless) return null;
  if (had?.from === p) { fits.delete(key); fits.set(key, had); return had.c; }
  let from = p, sw = p.width, sh = p.height;
  const c = document.createElement('canvas'), wide = Math.max(1, Math.round(w * k)), high = Math.max(1, Math.round(h * k));
  while (sw > wide * 2) { const half = document.createElement('canvas'); half.width = Math.ceil(sw / 2); half.height = Math.ceil(sh / 2); const q = half.getContext('2d'); q.imageSmoothingQuality = 'high'; q.drawImage(from, 0, 0, sw, sh, 0, 0, half.width, half.height); if (from !== p) letGo(from); from = half; sw = half.width; sh = half.height; }
  c.width = Math.min(wide, p.width); c.height = Math.min(high, p.height); // never more dots than were painted
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(from, 0, 0, sw, sh, 0, 0, c.width, c.height);
  if (from !== p) letGo(from);
  if (wash) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = wash; g.fillRect(0, 0, c.width, c.height); }
  fits.set(key, { c, from: p });
  for (const [old, v] of fits) { if (fits.size <= FITS) break; fits.delete(old); letGo(v.c); }
  return c;
}
const FITS = 48;

/** Which finish a place wears at each level: plain, painted, and the best of them. The Gate has one of its own for each of its four. */
const WEARS = [1, 1, 2, 2, 3, 3];
/** A storey nobody has finished is no place, and is asked for by its finish: waiting, or being built. */
export const finish = (rank, type) => (type === 'airlock' || HALLS.includes(type) ? Math.max(1, Math.min(4, rank || 1)) : WEARS[rank] || 1);
/** There are three of those, with other things standing in each, and a storey always has the same one: nothing is over its own twin. */
export const HALLS = ['empty', 'empty_b', 'empty_c'];
export const hallOn = (storey) => HALLS[storey % 3];

/**
 * How wide the small pictures are, in dots: as wide as a storey is on the glass
 * when the whole of it shows. Then they go down dot for dot, which is sharp, and
 * takes a fraction of the time that drawing a big picture small does.
 */
let farWide = 0;
export const far = (wide) => { farWide = wide; };
const drop = (key, v) => { held -= v.bytes; letGo(v.bg); letGo(v.fg); letGo(v.shade); rooms.delete(key); };
/** Its memory back at once. Safari gives all canvases together only so much, and is slow to notice that one is no longer used. */
function letGo(p) {  if (p?.close) p.close(); else if (p?.getContext) p.width = p.height = 0; }

/**
 * A room's picture: {bg, fg, shade, at, marks}. `bg` goes behind the people, `fg`
 * (may be null) in front, at [x, y, w, h]; `shade` is the shape of `fg` in the
 * colour of a dim room. `marks` are the lamps, posts, beds and moving parts, in
 * world units from the picture's top left corner. `small` asks for one the size
 * of the glass, with the glow of its lamps already on it. Null until it has loaded.
 */
export const roomPic = (type, rank = 1, dark = false, small = false) => picture(type, dark ? 'd' : String(finish(rank, type)), small);
/** The same place by night, for one that has a sky, to be laid over it. Its marks are the lamps that are lit then. */
export const nightPic = (type, rank = 1, small = false) => picture(type, `${finish(rank, type)}n`, small);

function picture(type, which, small) {
  const t = index?.rooms[type];
  if (!t) return null;
  const key = `${type}:${which}${small ? ':s' : ''}`;
  const hit = rooms.get(key), entry = t.pics[which];
  if (hit) { rooms.delete(key); rooms.set(key, hit); } // most recently used last
  if (hit && !(small && farWide && hit.wide !== farWide && !hit.again)) return hit;
  if (!entry || headless) return null;
  if (hit) hit.again = true; // the glass was turned, or draws fewer dots now: this one will do until there is one that fits
  if (hit || hit === undefined) {
    if (!hit) rooms.set(key, null);
    loadRoom(type, key, entry, small).catch((err) => {
      console.warn('[art] room failed', key, err);
      setTimeout(() => { const old = rooms.get(key); if (old) drop(key, old); else rooms.delete(key); packs.delete(type); arrived(); }, BAL.render.artRetryMs); // and try again
    });
  }
  return hit || null;
}

/** Something to show until roomPic has the right one: the same place at another size or finish. */
export function standIn(type, rank, dark, small) {
  const t = index?.rooms[type], f = dark ? 'd' : finish(rank, type);
  if (t) for (const k of [f, ...[4, 3, 2, 1, 'd'].filter((q) => q !== f)]) for (const s of small ? [':s', ''] : ['', ':s']) { const hit = rooms.get(`${type}:${k}${s}`); if (hit) return hit; }
  return null;
}

/** Where people stand, lie and sit in a room, whether or not its picture has loaded. `up`: on the upper storey of it. */
export function roomMarks(type, rank = 1, up = false) {
  const marks = index?.rooms[type]?.pics[finish(rank, type)]?.marks || [];
  return up ? upstairs(marks) : marks;
}

async function loadRoom(type, key, entry, small) {
  if (!packs.has(type)) packs.set(type, fetch(`${base}rooms/${type}.pack`).then((r) => { if (!r.ok) throw new Error(`${type}: ${r.status}`); return r.blob(); }));
  const pack = await packs.get(type), cut = async (span) => (span ? decode(pack.slice(span[0], span[0] + span[1], 'image/webp')) : null);
  let [bg, fg] = await Promise.all([cut(entry.bg), cut(entry.fg)]), at = entry.fg?.slice(2);
  const wide = small ? farWide || bg.width / 2 : 0;
  if (small) {
    const k = wide / WIDE; // dots to a world unit
    bg = shrink(bg, [0, 0, WIDE, HIGH], k);
    if (!key.includes(':d')) { const g = bg.p.getContext('2d'); g.scale(k, k); for (const m of entry.marks) if (m.k === 'lamp') shine(g, m.x, m.y, 9 + (m.r || 3) * 0.9, m.c || '#ffd9a0', 0.3); }
    if (fg) { fg = shrink(fg, at, k); at = fg.at; }
    bg = bg.p; fg = fg?.p || null;
  }
  const size = (p) => (p ? p.width * p.height * 4 : 0), bytes = size(bg) + size(fg) * 2;
  const old = rooms.get(key);
  if (old) drop(key, old);
  rooms.set(key, { bg, fg, shade: fg && shadeOf(fg), at, marks: entry.marks, bytes, wide });
  held += bytes;
  for (const [k, v] of rooms) { if (held <= BAL.render.roomPictureBytes) break; if (v && k !== key) drop(k, v); }
  arrived();
}

/** The outline of a picture filled with the colour a dim room is washed with. */
function shadeOf(p) {
  const c = document.createElement('canvas'); c.width = p.width; c.height = p.height;
  const g = c.getContext('2d'); g.drawImage(p, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = SHADE; g.fillRect(0, 0, c.width, c.height);
  return c;
}

/**
 * A picture that covers [x, y, w, h] of a storey, at `k` dots to a world unit and
 * on whole dots. All the smoothing is done once, here, instead of every frame.
 */
function shrink(img, [x, y, w, h], k) {
  const x0 = Math.floor(x * k + 0.01), y0 = Math.floor(y * k + 0.01), c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil((x + w) * k - 0.01) - x0); c.height = Math.max(1, Math.ceil((y + h) * k - 0.3) - y0);
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
  let from = img, sw = img.width, sh = img.height;
  while (sw > w * k * 2) { // by halves first: no browser looks at every dot in one go
    const half = document.createElement('canvas'); half.width = Math.ceil(sw / 2); half.height = Math.ceil(sh / 2);
    const q = half.getContext('2d'); q.imageSmoothingQuality = 'high'; q.drawImage(from, 0, 0, sw / 2, sh / 2);
    letGo(from); from = half; sw /= 2; sh /= 2;
  }
  g.drawImage(from, 0, 0, sw, sh, x * k - x0, y * k - y0, w * k, h * k);
  letGo(from);
  return { p: c, at: [x0 / k, y0 / k, c.width / k, c.height / k] };
}
