/**
 * memory.mjs: what a phone keeps things in, made up in memory, for suites that
 * open no browser: as much of IndexedDB as core/save.js uses, localStorage, and
 * the events a page gets when it is put away.
 *
 *   const phone = new Phone(); phone.use()   from now on the globals are this phone's
 *   phone.drop()    every connection there is has died, as on an iPhone that has been away; a new one works
 *   phone.close()   what a page is told as it closes, and then nothing it asked for is answered any more
 *   phone.shut      the database will not open; with phone.noDatabase it opens, and refuses whatever is asked of it
 *   phone.thin      the disk is full: what is put in the database is taken, and thrown away as the transaction ends
 *   phone.records() everything in the database, as it was stored; phone.put(record) puts something there
 *
 * Like the real one, a transaction lands when nothing more is asked of it, all of
 * it or nothing, and everything is copied on its way in and out.
 */
const lost = () => new DOMException('Connection to Indexed Database server lost.', 'UnknownError');
const between = ({ from, to }, key) => key >= from && key <= to;

class Transaction {
  constructor(link) {
    Object.assign(this, { link, asked: 0, over: false, staged: new Map() });
    this.turn = link.phone.busy; // one at a time, in the order they were begun
    link.phone.busy = new Promise((done) => { this.done = done; });
    link.open.add(this);
  }
  objectStore(name) {
    const { tables } = this.link.phone, now = (key) => (this.staged.has(key) ? this.staged.get(key) : tables[name].get(key));
    const ask = (work) => {
      if (this.over) throw new DOMException('The transaction has finished.', 'TransactionInactiveError');
      const request = { result: undefined, onsuccess: null, onerror: null };
      this.asked++;
      this.turn.then(() => setImmediate(() => {
        if (this.over) return; // the page has gone, and what it asked for with it
        request.result = structuredClone(work());
        request.onsuccess?.();
        this.asked--;
        setImmediate(() => { if (!this.asked && !this.over) { if (this.link.phone.thin && this.staged.size) this.abort(); else this.land(tables[name]); } });
      }));
      return request;
    };
    return {
      transaction: this,
      get: (key) => ask(() => now(key)),
      put: (record) => { const copy = structuredClone(record); return ask(() => { this.staged.set(copy.key, copy); }); },
      delete: (key) => ask(() => { this.staged.set(key, undefined); }),
      getAll: (range) => ask(() => [...new Set([...tables[name].keys(), ...this.staged.keys()])].filter((k) => now(k) && (!range || between(range, k))).sort().map(now)),
    };
  }
  /** Everything it was asked for, or with no `table` nothing of it. */
  land(table = null) {
    this.over = true;
    if (table) for (const [key, record] of this.staged) if (record) table.set(key, record); else table.delete(key);
    this.link.open.delete(this);
    this.done();
    if (table) this.oncomplete?.();
  }
  /** Every request was answered, and there turned out to be no room. */
  abort() { this.land(); this.error = new DOMException('full', 'QuotaExceededError'); this.onabort?.(); }
}

export class Phone {
  constructor() {
    this.tables = {}; this.links = []; this.kept = new Map(); this.busy = Promise.resolve();
    this.noDatabase = false; this.shut = false; this.full = false; this.thin = false; this.closed = false;
  }

  use() {
    this.closed = false;
    const phone = this, page = () => Object.assign(new EventTarget(), { visibilityState: 'visible' });
    const quick = { getItem: (k) => phone.kept.get(k) ?? null, removeItem: (k) => { phone.kept.delete(k); }, clear: () => phone.kept.clear(), setItem: (k, v) => { if (phone.full || phone.closed) throw new DOMException('full', 'QuotaExceededError'); phone.kept.set(k, String(v)); } };
    const globals = { indexedDB: { open: (name) => this.open(name) }, IDBKeyRange: { bound: (from, to) => ({ from, to }) }, localStorage: quick, document: page(), window: page() };
    for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }

  open() {
    const request = {}, link = { phone: this, dead: false, open: new Set() };
    setImmediate(() => {
      if (this.closed || this.shut) { request.error = lost(); request.onerror?.(); return; }
      const names = { contains: (name) => name in this.tables };
      request.result = {
        objectStoreNames: names, createObjectStore: (name) => { this.tables[name] = new Map(); }, close: () => { link.dead = true; },
        transaction: () => { if (this.noDatabase || link.dead) throw lost(); return new Transaction(link); },
      };
      this.links.push(link);
      if (!('saves' in this.tables)) request.onupgradeneeded?.();
      request.onsuccess?.();
    });
    return request;
  }

  drop() { for (const link of this.links) link.dead = true; }

  close() {
    document.visibilityState = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('pagehide'));
    this.closed = true;
    this.drop();
    for (const link of this.links) for (const t of link.open) t.land();
  }

  /** Once everything asked of it so far has landed. */
  async records() { await this.busy; return structuredClone([...(this.tables.saves?.values() || [])]); }
  async put(record) { await this.busy; this.tables.saves.set(record.key, structuredClone(record)); }
}
