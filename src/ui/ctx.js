/**
 * ctx.js: the silo, the clock and the picture, for every part of the screen,
 * and the one way a choice is made.
 */
import { preview, changes } from '../core/preview.js';
import * as audio from '../audio/audio.js';

export const ui = {
  store: null, game: null, renderer: null,
  get state() { return this.store.state; },
};

let onSaid = () => {};
/** The orange card listens here, so it can say what a choice did. */
export const whenSaid = (fn) => { onSaid = fn; };

/**
 * The player has chosen `answer` (from sim/build.js and its friends).
 *   title  what happened, in a few words: "The Farm is lit."
 *   first  the number to name first
 *   line   words to use when no number moves
 *   sound  which cue
 */
export function choose(answer, { title = 'Done.', first = null, line = '', sound = 'confirm', quiet = false } = {}) {
  if (!answer?.ok) { audio.play('cancel'); return false; }
  const moved = changes(preview(ui.state, answer.actions));
  if (!ui.game.choose(answer)) return false;
  audio.play(sound);
  if (!quiet) onSaid({ title, moved, first, line });
  ui.game.checkFight();
  return true;
}

/** What a choice would change, for the button that makes it. */
export const would = (answer) => (answer.actions.length ? changes(preview(ui.state, answer.actions)) : []);
