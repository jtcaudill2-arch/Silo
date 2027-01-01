/**
 * save.js: keeping silos on the phone, opening old ones, saving by itself.
 *
 * Silos live in IndexedDB: three slots, and one backup for each. The save before
 * is rolled into the backup in the same transaction as the new one, so a write
 * that goes wrong never costs the player both.
 *
 * A write to IndexedDB dies with the page that started it, so a page on its way
 * out also puts a copy in localStorage, which is done before it returns. The
 * copy only counts while nothing newer has landed. A save this version cannot
 * open is set aside under a key nothing writes to again.
 *
 * A silo from before OLDEST (core/migrations.js) is not played any more. It is
 * copied to a place of its own, exactly as it is, the copy is read back, and only
 * then the slot is free for a new one. Where that cannot be done, on a full phone
 * or one that refuses its database, it stays where it lies, and nothing is ever
 * written over it: it can be had as a file from there, and is copied as soon as
 * that works.
 *
 *   loadGame(slot)         {state, savedAt, usedBackup}, or null when there is no silo to play
 *   beforeTheChange(slot)  the old silos there are, the latest first: [{key, version, savedAt, loose, day, people}]
 *   leftBefore(slot)       likewise, but only what can be had without the database: one, or none
 *   exportBefore(key)      one of them as the text of a file, or null
 *   keptSave(slot)         a silo of today's rules that could not be opened, or null
 */

import { BAL, TIME } from '../config/balance.js';
import { on } from './events.js';
import { haveSilo } from './onePage.js';
import { reckon } from '../sim/reckon.js';
import { MIGRATIONS, OLDEST, latestVersion } from './migrations.js';
import { shaped } from './shape.js';

const DB_NAME = 'deepwater';
const DB_VERSION = 1;
const STORE = 'saves';
const META = 'meta';

let dbPromise = null;

/** Let go of the connection. The next call opens another. */
function forgetDB() {
  dbPromise?.then((db) => db.close()).catch(() => {});
  dbPromise = null;
}

/**
 * Run `work` on the database, and once more on a new connection if it fails or
 * never answers: an iPhone drops the connection of an app that has been away,
 * and nothing done on the old one works again.
 */
async function withDB(work) {
  const go = async () => {
    let timer;
    const late = new Promise((_, no) => { timer = setTimeout(() => no(new Error('The database did not answer')), BAL.meta.saveAnswerMs); });
    try {
      return await Promise.race([openDB().then(work), late]);
    } finally {
      clearTimeout(timer);
    }
  };
  try {
    return await go();
  } catch (err) {
    console.warn('[save] trying again on a new connection:', err);
    forgetDB();
    return go();
  }
}

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'key' });
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: 'key' });
    };
    req.onsuccess = () => {
      const db = req.result, mine = dbPromise;
      db.onclose = () => { if (dbPromise === mine) dbPromise = null; };
      resolve(db);
    };
    req.onerror = () => reject(req.error);
  });
  dbPromise.catch(() => { dbPromise = null; });
  return dbPromise;
}

function tx(db, store, mode) {
  return db.transaction(store, mode).objectStore(store);
}

function wrap(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** A full phone answers every request and then throws the lot away, so only the end of it counts. */
function landed(transaction) {
  const end = new Promise((yes, no) => {
    transaction.oncomplete = yes;
    transaction.onabort = () => no(transaction.error || new Error('The save did not land'));
  });
  end.catch(() => {}); // whoever asked may have given up already
  return end;
}

// ------------------------------------------------------------------ keys ---

const primaryKey = (slot) => `slot:${slot}`;
const backupKey = (slot) => `slot:${slot}:backup`;
const keptKey = (slot, savedAt = '') => `slot:${slot}:kept:${savedAt}`;
const beforeKey = (slot, version = '') => `slot:${slot}:before${version === '' ? '' : `:${version}`}`; // an old silo, as it was. Up to version 23 it was written without the number
const lastKey = (slot) => `deepwater:last:${slot}:${OLDEST}`; // in localStorage. Another one each time old silos cannot go on, so that no new silo is ever written over the last of an old one
const leftKey = (slot) => `deepwater:last:${slot}`; // likewise: where every version before OLDEST put it. Only ever read, and let go once it has been copied
const markKey = (slot) => `deepwater:saved:${slot}`; // likewise: when the save in the database was made
const blindKey = (slot) => `deepwater:blind:${slot}`; // likewise: the database would not open, so whatever is begun now may be over a silo nobody saw
const SETTINGS_KEY = 'deepwater:settings'; // likewise

/**
 * When a save was made, and never earlier than one this page has already seen
 * or written, so the later of two is the later even if the phone's clock has
 * been put back in between.
 */
let newest = 0;
const stamp = () => (newest = Math.max(Date.now(), newest + 1));

// ------------------------------------------------------------------ save ---

/**
 * Write a save. Rolls the previous primary into the backup slot first, so a
 * failed or corrupt write never costs the player both copies.
 */
export async function saveGame(state, slot = state.meta.slot ?? 0) {
  const now = stamp();

  state.meta.lastSaveTs = now;
  state.meta.slot = slot;
  state.meta.schemaVersion = latestVersion();

  const record = {
    key: primaryKey(slot),
    slot,
    savedAt: now,
    schemaVersion: state.meta.schemaVersion,
    summary: summarise(state),
    state: strip(state),
  };

  // Roll the previous save into the backup and write the new one in a single
  // transaction: both land or neither does, and a page being closed only has
  // to get one of them started.
  await withDB(async (db) => {
    const store = tx(db, STORE, 'readwrite'), done = landed(store.transaction);
    const prev = await wrap(store.get(primaryKey(slot)));
    if (prev?.state && isOld(prev)) for (const r of [await wrap(store.get(backupKey(slot))), prev]) if (r?.state && isOld(r)) await keepBefore(store, r, slot); // never over the last there is of an old silo
    if (prev && prev.savedAt !== now) store.put({ ...prev, key: backupKey(slot) });
    if (prev?.state && isBlind(slot) && prev.state.meta?.seed !== state.meta.seed) store.put({ ...prev, key: keptKey(slot, prev.savedAt) }); // begun while this one could not be reached: it is set aside, and offered at the title
    store.put(record);
    await done;
  });
  blind(slot, false);
  if (readLast(lastKey(slot))?.savedAt < now) drop(lastKey(slot));
  try {
    localStorage.setItem(markKey(slot), now);
  } catch {
    /* no storage, and only another page would miss it */
  }
  return record.summary;
}

/** The slot again, if another page has saved it since `savedAt`: a title can be up for days. Otherwise null, at once. */
export async function loadSince(savedAt, slot = 0) {
  try {
    const at = Math.max(Number(localStorage.getItem(markKey(slot))), readLast(lastKey(slot))?.savedAt || 0);
    return at > savedAt ? await loadGame(slot) : null;
  } catch {
    return null;
  }
}

/** The whole silo, written before this returns. For a page about to go away. */
export function saveLast(state, slot = state.meta.slot ?? 0) {
  try {
    state.meta.lastSaveTs = stamp();
    localStorage.setItem(lastKey(slot), `${state.meta.lastSaveTs}\n${exportSave(state)}`);
    return true;
  } catch (err) {
    // No room. An older copy may still be there, and its stamp says so.
    console.warn('[save] no copy left behind:', err);
    return false;
  }
}

function readLast(key) {
  try {
    const text = localStorage.getItem(key);
    const cut = text ? text.indexOf('\n') : -1;
    return cut > 0 ? { savedAt: Number(text.slice(0, cut)), text: text.slice(cut + 1) } : null;
  } catch {
    return null;
  }
}

/** Nobody could say what silo there is here. The first save after it sets that one aside, if it is another. */
function blind(slot, is) {
  try {
    if (is) localStorage.setItem(blindKey(slot), '1');
    else localStorage.removeItem(blindKey(slot));
  } catch {
    /* no storage */
  }
}
function isBlind(slot) {
  try {
    return !!localStorage.getItem(blindKey(slot));
  } catch {
    return false;
  }
}
/** Has a silo ever been kept on this phone? Asked when the database cannot say. */
export function hasBeen(slot = 0) {
  try {
    return [markKey, lastKey, leftKey].some((key) => localStorage.getItem(key(slot)));
  } catch {
    return false;
  }
}

function drop(key) {
  try {
    localStorage.removeItem(key);
  } catch {
    /* no storage, so nothing in it */
  }
}

/**
 * Load a slot, migrating forward if it was written by an older build. The copy
 * a closing page left comes first if it is the newest, then the save, then the
 * backup. Whatever is too old to be played is moved out of the way first, or
 * stays where it is if that cannot be done. The newest that cannot be opened is
 * set aside, and null means that nothing could be. `usedBackup` is whether
 * something newer was passed over. It throws when the database refuses: then
 * there may be a silo, and nobody can say.
 */
export async function loadGame(slot = 0) {
  const last = readLast(lastKey(slot));
  let unread = null; // there may be a silo, and the database would not hand it over
  const db = await withDB((open) => open).catch((err) => { unread = err; return null; });
  const read = async (key) => (db ? withDB((open) => wrap(tx(open, STORE, 'readonly').get(key))) : null);
  const primary = await read(primaryKey(slot)).catch((err) => { unread = err; return null; });
  newest = Math.max(newest, last?.savedAt || 0, primary?.savedAt || 0, readLast(leftKey(slot))?.savedAt || 0);

  const tries = [() => read(primaryKey(slot)), () => read(backupKey(slot))];
  if (last && !(primary?.savedAt >= last.savedAt)) tries.unshift(async () => ({ ...decode(last.text), slot, savedAt: last.savedAt }));
  const old = db && !unread ? await oldOnes(slot, read).catch((err) => { unread = err; return []; }) : [];
  if (old.length) await clearOut(slot, old).catch((err) => console.error('[save] the old silo could not be copied:', err));

  let failed = false;
  for (const get of tries) {
    try {
      const record = await get();
      if (!record?.state || isOld(record)) continue;
      const state = openRecord(record);
      // Set aside by an earlier version, and it opens after all.
      if (db) await withDB((open) => wrap(tx(open, STORE, 'readwrite').delete(keptKey(slot, record.savedAt)))).catch(() => {});
      if (primary?.state?.meta?.seed === state.meta.seed) blind(slot, false);
      return { state, savedAt: record.savedAt, usedBackup: failed };
    } catch (err) {
      console.error('[save] could not be opened:', err);
      if (!failed && db) await setAside(slot, get).catch((e) => console.error('[save] nor set aside:', e));
      failed = true;
    }
  }
  if (unread) { blind(slot, true); throw unread; }
  return null;
}

/** Every old silo that lies where it was left: in the slot, or as the last copy of a page of that time. The earliest first. */
async function oldOnes(slot, read) {
  return [await read(backupKey(slot)), await read(primaryKey(slot)), leftLast(slot)].filter((r) => r?.state && isOld(r)).sort((a, b) => a.savedAt - b.savedAt);
}
function leftLast(slot) {
  const key = leftKey(slot), last = readLast(key);
  try { return last && { ...decode(last.text), key, slot, savedAt: last.savedAt }; } catch { return null; } // nobody can read it
}

/**
 * They make room: each is copied, and once the copies have been read back they
 * all go from where they were. Should any of it fail, nothing has gone. One that
 * is only an earlier day of the same silo is not copied as well; one that nobody
 * can read is, and so is whatever stands behind it: that may be all there is of
 * it. An older version still open in another tab may write one here again: then
 * that goes the same way, and the new silo behind it is the one that is played.
 */
async function clearOut(slot, old) {
  const keep = old.filter((r, i) => !old.slice(i + 1).some((x) => sameSilo(x, r) && tells(x)));
  const copies = await withDB(async (db) => {
    const store = tx(db, STORE, 'readwrite'), done = landed(store.transaction), at = new Map();
    for (const r of keep) at.set(await keepBefore(store, r, slot), r);
    await done;
    return at;
  });
  for (const [key, r] of copies) {
    const copy = await withDB((db) => wrap(tx(db, STORE, 'readonly').get(key)));
    if (!copy || asText(copy.state) !== asText(r.state)) throw new Error('The copy is not what was copied');
  }
  await withDB(async (db) => {
    const store = tx(db, STORE, 'readwrite'), done = landed(store.transaction);
    for (const k of [primaryKey(slot), backupKey(slot)]) { const r = await wrap(store.get(k)); if (r && old.some((x) => x.savedAt === r.savedAt)) store.delete(k); }
    await done;
  });
  if (old.some((r) => r.key === leftKey(slot))) drop(leftKey(slot));
}

/** A stored record as a silo that can be played. Throws if this version cannot. */
function openRecord(record) {
  const state = migrate(record.state, record.schemaVersion ?? 0);
  // Ticks are seconds and everything else is in parts of the day. The part is
  // the one to believe: how many seconds are in it has changed before, and a
  // silo read on the wrong count opens weeks away from where it was left.
  const { clock } = state;
  clock.tickOfCycle = Math.min(clock.tickOfCycle || 0, TIME.ticksPerCycle - 1);
  clock.tick = clock.cycle * TIME.ticksPerCycle + clock.tickOfCycle;
  // The title and the rules read these before anything else does. What they
  // cannot read would stop the game on the title, with no way past it.
  summarise(state);
  reckon(state);
  return state;
}

/** Read afresh: a migration that fails half way has already changed the one it was given. */
async function setAside(slot, get) {
  const record = await get();
  const key = keptKey(slot, record.savedAt);
  await withDB(async (db) => {
    const store = tx(db, STORE, 'readwrite');
    if (!(await wrap(store.get(key)))) await wrap(store.put({ ...record, key }));
  });
}

/** The newest save set aside here that the player has no copy of, or null. */
export async function keptSave(slot = 0) {
  const range = IDBKeyRange.bound(keptKey(slot), keptKey(slot, '\uffff'));
  const kept = await withDB((db) => wrap(tx(db, STORE, 'readonly').getAll(range)));
  return kept.filter((r) => !r.exported).sort((a, b) => b.savedAt - a.savedAt)[0] || null;
}

/** That save as a file, exactly as it was stored. */
export const exportKept = (record) => encode(record);

/** The player has it as a file now, so it is not offered again. */
export const letKeptGo = (record) => withDB((db) => wrap(tx(db, STORE, 'readwrite').put({ ...record, exported: true })));

// --------------------------------------------------- silos of another time ---

const isOld = (record) => (record.schemaVersion ?? 0) < OLDEST;
const sameSilo = (a, b) => a.state?.meta?.seed === b.state?.meta?.seed;
/** How far it had come, as far as anybody can read: {day, people}. They were citizens up to schema 23. */
const howFar = ({ state: { clock, people, citizens } }) => ({ day: clock?.day ?? 0, people: Object.values(people || citizens || {}).filter((c) => c?.status !== 'dead').length });
/** Somebody lives in it, and it knows the day: as far as can be seen it is whole. */
const tells = (record) => { const { day, people } = howFar(record); return day > 0 && people > 0; };

/**
 * The old silo exactly as it was stored: under its version, or, when another one
 * of that version is there already, under the time it was saved as well. The same
 * silo further on takes the place of what there was of it, but one that nobody
 * can read never that of one they can. Answers the key.
 */
async function keepBefore(store, record, slot) {
  const plain = beforeKey(slot, record.schemaVersion ?? 0), had = await wrap(store.get(plain));
  const key = !had || (sameSilo(had, record) && had.savedAt <= record.savedAt && (tells(record) || !tells(had))) ? plain : `${plain}:${record.savedAt}`;
  await wrap(store.put({ ...record, key, slot }));
  return key;
}

/** What can be said of one. `loose`: it still lies where it was left, and has not been copied yet. A day of 0: nobody can say how far it had come. */
const about = (r) => ({ key: r.key, version: r.schemaVersion ?? 0, savedAt: r.savedAt, loose: !r.key.includes(':before'), ...howFar(r) });

/** The old silo that is there even if the database is not: in a list, or an empty one. */
export const leftBefore = (slot = 0) => [leftLast(slot)].filter((r) => r?.state && isOld(r)).map(about);

/** The old silos there are on this phone, the latest first, and after them whatever nobody can read. What lies about of one that has been copied, or that there is a later day of, is not another. */
export async function beforeTheChange(slot = 0) {
  const all = (await withDB((db) => wrap(tx(db, STORE, 'readonly').getAll(IDBKeyRange.bound(primaryKey(slot), `${primaryKey(slot)}:\uffff`))))).filter((r) => r.state);
  const safe = all.filter((r) => r.key.startsWith(beforeKey(slot))), loose = await oldOnes(slot, (key) => all.find((r) => r.key === key));
  const more = loose.filter((r) => !safe.some((x) => sameSilo(x, r) && x.savedAt === r.savedAt) && ![...safe, ...loose].some((x) => sameSilo(x, r) && x.savedAt > r.savedAt && tells(x)));
  return [...safe, ...more].sort((a, b) => tells(b) - tells(a) || b.savedAt - a.savedAt).map(about);
}

/** One of those as a file, exactly as it was stored, or null. It can be exported as often as you like. */
export async function exportBefore(key) {
  const left = readLast(key); // that one is the text of a file already
  if (left) return left.text;
  const record = await withDB((db) => wrap(tx(db, STORE, 'readonly').get(key)));
  return record ? encode(record) : null;
}

/** Given up for good. An old silo that could not be copied yet is not what anybody meant by that, and stays. */
export async function deleteSlot(slot) {
  drop(lastKey(slot));
  await withDB(async (db) => {
    const store = tx(db, STORE, 'readwrite');
    for (const key of [primaryKey(slot), backupKey(slot)]) { const r = await wrap(store.get(key)); if (r && !(r.state && isOld(r))) await wrap(store.delete(key)); }
  });
}

// ------------------------------------------------------------- migration ---

/** Apply every migration between `from` and the current schema version. Throws when what comes out is no whole silo. */
export function migrate(state, from) {
  const target = latestVersion();
  let v = from || 0;
  if (v > target) throw new Error(`save is from a newer build (schema ${v} > ${target})`);
  if (v < OLDEST) throw new Error(`save is from before the new rules (schema ${v} < ${OLDEST})`);
  for (; v < target; v++) state = MIGRATIONS[v]?.(state) || state;
  shaped(state);
  state.meta.schemaVersion = target;
  return state;
}

// ------------------------------------------------------------------ misc ---

/** What the slot list shows without deserialising a whole silo. */
export function summarise(state) {
  return {
    siloName: state.meta.siloName,
    day: state.clock.day,
    people: Object.keys(state.people).length,
    floors: state.silo.floors.filter((f) => f.open).length,
    playedMs: state.meta.playedMs,
    gameOver: state.meta.gameOver,
  };
}

/** Leaves out whatever the picture has scribbled on the state (its names start with two underscores). */
const strip = (state) => Object.fromEntries(Object.entries(state).filter(([k]) => !k.startsWith('__')));

// -------------------------------------------------------------- settings ---

/**
 * Sound, motion and text size belong to the player, so they are kept outside
 * any silo and laid over whichever one is opened.
 */
export function readSettings() {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {};
  } catch {
    return {};
  }
}

export function keepSettings({ speed, ...settings }) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...readSettings(), ...settings }));
  } catch {
    /* no storage; the save still has them */
  }
}

// -------------------------------------------------------- export / import --

const INF = '__Infinity__';
const NEG_INF = '__-Infinity__';

/** A save as portable JSON text. */
export function exportSave(state) {
  return encode({ schemaVersion: latestVersion(), state: strip(state) });
}

/** Infinity is encoded, not lost. */
function encode({ schemaVersion, state }) {
  const payload = {
    format: 'deepwater-save',
    schemaVersion,
    exportedAt: Date.now(),
    state,
  };
  return asText(payload);
}
const asText = (payload) => JSON.stringify(payload, (key, value) => {
  if (value === Infinity) return INF;
  if (value === -Infinity) return NEG_INF;
  if (typeof value === 'number' && Number.isNaN(value)) return 0;
  return value;
});

function decode(text) {
  return JSON.parse(text, (key, value) => {
    if (value === INF) return Infinity;
    if (value === NEG_INF) return -Infinity;
    return value;
  });
}

/** Throws a sentence for the player. What really went wrong is its `cause`. */
export function importSave(text) {
  const refuse = (words, cause) => {
    throw new Error(words, { cause });
  };
  const damaged = 'That save is damaged.';
  const stranger = 'That is not a Deepwater save.';
  let payload;
  try {
    payload = decode(text);
  } catch (err) {
    refuse(text.includes('"deepwater-save"') ? damaged : stranger, err);
  }
  if (payload?.format !== 'deepwater-save') refuse(stranger);
  if (payload.schemaVersion > latestVersion()) refuse('That save is from a newer version. Update the game first.');
  if (isOld(payload)) refuse('That silo is from before the new rules. It is safe in its file, but it cannot be played any more.');
  try {
    return openRecord(payload);
  } catch (err) {
    return refuse(damaged, err);
  }
}

// ---------------------------------------------------------------- autosave --

/** Something paid for, answered, sent or moved, and somebody new. The daily pay moves the stores too, but does not announce it. */
const WORTH_SAVING = ['STORES', 'ROOM', 'BUILD', 'BUILD_UNDO', 'SWAP', 'DIG', 'PLACE', 'UNPLACE', 'TRIP', 'ASK', 'JOIN', 'GROUP', 'DOOR', 'SPOT', 'SETS', 'SQUAD', 'WON', 'MAKING', 'STUDY', 'LINE', 'GUESTS', 'RAIDED', 'MENDED', 'GUIDE_DONE', 'GAME_OVER', 'KEEP_PLAYING'];

export class Autosave {
  constructor(store, { intervalMs = BAL.meta.autosaveEveryTicks * BAL.time.TICK_MS } = {}) {
    this.store = store;
    this.intervalMs = intervalMs;
    this.timer = null;
    this.soonTimer = null;
    this.listening = [];
    this.saving = false;
    this.again = false;
    this.onSaved = null;
    this.onFailed = null; // told every time nothing at all could be written
    this._onHide = (e) => {
      // A backgrounded tab may never get another timer, so save now. On
      // pagehide some browsers still report the page as visible.
      if ((e?.type !== 'pagehide' && document.visibilityState !== 'hidden') || !haveSilo()) return;
      saveLast(this.store.state); // done, even if the page is gone before the next line is
      this.saveNow('visibility');
    };
  }

  start() {
    this.stop();
    this.timer = setInterval(() => this.saveNow('interval'), this.intervalMs);
    this.listening = WORTH_SAVING.map((type) => on(`action:${type}`, () => this.saveSoon()));
    document.addEventListener('visibilitychange', this._onHide);
    window.addEventListener('pagehide', this._onHide);
    // A fight is written down the moment it is decided: closing the app on a
    // lost one must not bring it back to be fought again.
    this._offFight = on('action:FIGHT', () => this.saveNow('fight'));
  }

  stop() {
    this._offFight?.();
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    clearTimeout(this.soonTimer);
    this.soonTimer = null;
    this.again = false;
    for (const off of this.listening.splice(0)) off();
    document.removeEventListener('visibilitychange', this._onHide);
    window.removeEventListener('pagehide', this._onHide);
  }

  /** In a moment, so everything that goes with it is written too. */
  saveSoon() {
    this.soonTimer ??= setTimeout(() => {
      this.soonTimer = null;
      this.saveNow('soon');
    }, BAL.meta.saveSoonMs);
  }

  async saveNow(reason = 'manual') {
    // One write at a time. A request that arrives during one is run after it,
    // never dropped: it may be the last thing this page gets to do.
    if (this.saving) {
      this.again = true;
      return null;
    }
    if (!haveSilo()) return null;
    this.saving = true;
    try {
      const summary = await saveGame(this.store.state);
      this.onSaved?.(summary, reason);
      return summary;
    } catch (err) {
      // A failed autosave must never interrupt play. Leave the other kind of
      // copy, which is as good, and say so only if that fails as well.
      console.error('[save] autosave failed:', err);
      if (!saveLast(this.store.state)) this.onFailed?.(err);
      return null;
    } finally {
      this.saving = false;
      if (this.again) {
        this.again = false;
        this.saveNow(reason);
      }
    }
  }
}
