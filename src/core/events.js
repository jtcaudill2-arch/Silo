/**
 * events.js: how the sim is heard. It never touches the screen: it emits, and
 * the screen listens. Channel names are plain strings.
 */
const listeners = new Map();

export function on(channel, fn) {
  if (!listeners.has(channel)) listeners.set(channel, new Set());
  listeners.get(channel).add(fn);
  return () => listeners.get(channel).delete(fn);
}

export function emit(channel, payload) {
  for (const fn of [...(listeners.get(channel) || [])]) {
    try {
      fn(payload);
    } catch (err) {
      console.error(`[events] listener for "${channel}" threw:`, err);
    }
  }
}
