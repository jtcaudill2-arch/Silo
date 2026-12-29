/**
 * homeScreen.js: an iPhone clears away what a page has kept when nobody has
 * opened it for about a week. A game on the Home Screen is left alone. It has a
 * storage of its own, so a silo begun in the browser goes there as a file.
 */
const inBrowser = globalThis.navigator?.standalone === false; // only an iPhone or an iPad says, one way or the other

/** What to say about it before a silo is begun, and once there is one. Nothing where it does not matter. */
export const keepNew = inBrowser ? 'Put the game on your Home Screen first, and your silo is safe there. Tap Share, then Add to Home Screen.' : '';
export const keepThis = inBrowser ? 'The browser may forget this silo after a week away. The Home Screen keeps it. Save a copy as a file, tap Share, then Add to Home Screen, and open the file there.' : '';
