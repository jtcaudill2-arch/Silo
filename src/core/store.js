/**
 * store.js: one plain object of state, and actions that change it.
 *
 * Reducers change it in place: there is one player and nothing to undo step by
 * step. What matters is the discipline. Nothing outside a reducer writes to the
 * state, and every write is a named action, which is what makes the same save
 * always play out the same way.
 */
import { emit } from './events.js';

const reducers = new Map();

/** Register a { TYPE: fn } map. Two for one name is a mistake, and says so. */
export function registerReducers(map) {
  for (const [type, fn] of Object.entries(map)) {
    if (reducers.has(type)) throw new Error(`[store] duplicate reducer for action type "${type}"`);
    reducers.set(type, fn);
  }
}

class Store {
  constructor(initialState) {
    this.state = initialState;
    this.subscribers = new Set();
    this.dirty = false;
    this.silent = false; // headless runs: apply without notifying the UI
    this.unknownActionTypes = new Set();
  }

  replace(nextState) {
    this.state = nextState;
    this.dirty = true;
    this.flush();
  }

  /** Apply one action. One nobody knows is remembered, not thrown, so that it cannot stop a silo; the tests look for them. */
  dispatch(action) {
    if (!action || !action.type) return;
    const fn = reducers.get(action.type);
    if (!fn) {
      if (!this.unknownActionTypes.has(action.type)) {
        this.unknownActionTypes.add(action.type);
        console.warn(`[store] no reducer for action "${action.type}"`);
      }
      return;
    }
    fn(this.state, action);
    if (!action.quiet) { // `quiet` is for a write that changes nothing on screen
      this.state.rev = (this.state.rev || 0) + 1; // sim/reckon.js keeps its sums until this moves
      this.dirty = true;
    }
    if (!this.silent && action.emit !== false) emit(`action:${action.type}`, action);
  }

  /** Apply a list (or nested lists) of actions in order. */
  dispatchAll(actions) {
    if (!actions) return;
    for (const a of actions) {
      if (!a) continue;
      if (Array.isArray(a)) this.dispatchAll(a);
      else this.dispatch(a);
    }
  }

  subscribe(fn) {
    this.subscribers.add(fn);
    return () => this.subscribers.delete(fn);
  }

  /** Notify subscribers once, if anything changed since the last flush. */
  flush() {
    if (!this.dirty || this.silent) return;
    this.dirty = false;
    for (const fn of Array.from(this.subscribers)) {
      try {
        fn(this.state);
      } catch (err) {
        console.error('[store] subscriber threw:', err);
      }
    }
  }
}

export const createStore = (initialState) => new Store(initialState);
