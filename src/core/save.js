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
 * open is set aside under a key nothing writes to again, and so is the save a
 * silo had before each time the rules changed.
 */

import { BAL, TIME } from '../config/balance.js';
import { on } from './events.js';
import { haveSilo } from './onePage.js';
import { reckon } from '../sim/reckon.js';
import { MIGRATIONS, REBUILT_FROM, after, latestVersion } from './migrations.js';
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
const beforeKey = (slot, version) => `slot:${slot}:before${version > REBUILT_FROM ? `:${version}` : ''}`; // as it was before the rules changed
const lastKey = (slot) => `deepwater:last:${slot}`; // in localStorage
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
    if (prev && prev.savedAt !== now) store.put({ ...prev, key: backupKey(slot) });
    if (prev && isBefore(prev)) await keepBefore(store, prev, slot); // never the last there is of an old silo
    if (prev?.state && isBlind(slot) && prev.state.meta?.seed !== state.meta.seed) store.put({ ...prev, key: keptKey(slot, prev.savedAt) }); // begun while this one could not be reached: it is set aside, and offered at the title
    store.put(record);
    await done;
  });
  blind(slot, false);
  const last = readLast(slot);
  if (last && last.savedAt < now) dropLast(slot);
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
    const at = Math.max(Number(localStorage.getItem(markKey(slot))), readLast(slot)?.savedAt || 0);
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

function readLast(slot) {
  try {
    const text = localStorage.getItem(lastKey(slot));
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
    return !!(localStorage.getItem(markKey(slot)) || localStorage.getItem(lastKey(slot)));
  } catch {
    return false;
  }
}

function dropLast(slot) {
  try {
    localStorage.removeItem(lastKey(slot));
  } catch {
    /* no storage, so nothing in it */
  }
}

/**
 * Load a slot, migrating forward if it was written by an older build. The copy
 * a closing page left comes first if it is the newest, then the save, then the
 * backup. The newest of them that cannot be opened is set aside, and null means
 * that nothing could be. `usedBackup` is whether something newer was passed over,
 * and `converted` whether this is an old silo made again by the new rules. It throws
 * when the database refuses: then there may be a silo, and nobody can say.
 */
export async function loadGame(slot = 0) {
  const last = readLast(slot);
  let unread = null; // there may be a silo, and the database would not hand it over
  const db = await withDB((open) => open).catch((err) => { unread = err; return null; });
  const read = async (key) => (db ? withDB((open) => wrap(tx(open, STORE, 'readonly').get(key))) : null);
  const primary = await read(primaryKey(slot)).catch((err) => { unread = err; return null; });
  newest = Math.max(newest, last?.savedAt || 0, primary?.savedAt || 0);

  const tries = [() => read(primaryKey(slot)), () => read(backupKey(slot))];
  if (last && !(primary?.savedAt >= last.savedAt)) tries.unshift(async () => ({ ...decode(last.text), slot, savedAt: last.savedAt }));
  const [front, ...others] = await Promise.all(tries.map((get) => get().catch(() => null)));
  const further = others.findIndex((r) => leftBehind(front, r));
  if (further >= 0) tries.unshift(...tries.splice(further + 1, 1));

  let failed = false;
  for (const get of tries) {
    try {
      const record = await get();
      if (!record?.state) continue;
      const state = openRecord(record);
      // Set aside by an earlier version, and it opens after all.
      if (db) await withDB((open) => wrap(tx(open, STORE, 'readwrite').delete(keptKey(slot, record.savedAt)))).catch(() => {});
      const converted = isBefore(record);
      if (converted) {
        const raw = await get(); // afresh: opening it has changed the one that was opened
        await withDB((open) => keepBefore(tx(open, STORE, 'readwrite'), raw, slot)).catch((e) => console.error('[save] no copy from before the change:', e));
      }
      if (primary?.state?.meta?.seed === state.meta.seed) blind(slot, false);
      return { state, savedAt: record.savedAt, usedBackup: failed, converted };
    } catch (err) {
      console.error('[save] could not be opened:', err);
      if (!failed && db) await setAside(slot, get).catch((e) => console.error('[save] nor set aside:', e));
      failed = true;
    }
  }
  if (unread) { blind(slot, true); throw unread; }
  return null;
}

/** Has this been written by an older version still open in another tab, over the same silo further on in this one? */
const leftBehind = (record, by) => !!record?.state && !!by?.state && isBefore(record) && !isBefore(by)
  && record.state.meta?.seed === by.state.meta?.seed && record.state.clock?.cycle < by.state.clock?.cycle;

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

// ----------------------------------------------------- before the change ---

const isBefore = (record) => (record.schemaVersion ?? 0) < latestVersion();

/** The old silo exactly as it was stored. Written once for each change of the rules, before the new one is saved over it. */
async function keepBefore(store, record, slot) {
  const key = beforeKey(slot, record.schemaVersion ?? 0);
  if (!(await wrap(store.get(key)))) await wrap(store.put({ ...record, key, slot }));
}

/** The silo as it was before each time the rules changed, the latest first: [{version, savedAt, day, people}]. */
export async function beforeTheChange(slot = 0) {
  const out = [];
  for (let v = latestVersion() - 1; v >= REBUILT_FROM; v--) {
    const record = await readBefore(slot, v);
    if (!record) continue;
    const { clock, people, citizens } = record.state; // they were citizens up to schema 23
    out.push({ version: v, savedAt: record.savedAt, day: clock?.day ?? 0, people: Object.values(people || citizens || {}).filter((c) => c.status !== 'dead').length });
  }
  return out;
}
const readBefore = (slot, version) => withDB((db) => wrap(tx(db, STORE, 'readonly').get(beforeKey(slot, version))));

/** One of those as a file, exactly as it was stored, or null. It can be exported as often as you like. */
export async function exportBefore(slot = 0, version = REBUILT_FROM) {
  const record = await readBefore(slot, version);
  return record ? encode(record) : null;
}

export async function deleteSlot(slot) {
  dropLast(slot);
  await withDB(async (db) => {
    await wrap(tx(db, STORE, 'readwrite').delete(primaryKey(slot)));
    await wrap(tx(db, STORE, 'readwrite').delete(backupKey(slot)));
  });
}

// ------------------------------------------------------------- migration ---

/** Apply every migration between `from` and the current schema version. Throws when what comes out is no whole silo. */
export function migrate(state, from) {
  let v = from || 0;
  const target = latestVersion();
  if (v > target) {
    throw new Error(`save is from a newer build (schema ${v} > ${target})`);
  }
  while (v < target) {
    const step = MIGRATIONS[v];
    if (!step) {
      // No explicit step: the shape didn't change, just stamp it forward.
      v++;
      continue;
    }
    state = step(state) || state;
    v = after(v);
  }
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
    levels: state.silo.floors.filter((f) => f.open).length,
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
  return JSON.stringify(payload, (key, value) => {
    if (value === Infinity) return INF;
    if (value === -Infinity) return NEG_INF;
    if (typeof value === 'number' && Number.isNaN(value)) return 0;
    return value;
  });
}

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
  try {
    return openRecord(payload);
  } catch (err) {
    return refuse(damaged, err);
  }
}

// ---------------------------------------------------------------- autosave --

/** Something paid for, answered, sent or moved, and somebody new. The daily pay moves the stores too, but does not announce it. */
const WORTH_SAVING = ['STORES', 'ROOM', 'BUILD', 'BUILD_UNDO', 'SWAP', 'DIG', 'PLAN', 'PLACE', 'UNPLACE', 'TRIP', 'ASK', 'JOIN', 'GROUP', 'DOOR', 'SPOT', 'SETS', 'SQUAD', 'WON', 'MAKING', 'STUDY', 'LINE', 'GUESTS', 'RAIDED', 'MENDED', 'GUIDE_DONE', 'GAME_OVER', 'KEEP_PLAYING'];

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
