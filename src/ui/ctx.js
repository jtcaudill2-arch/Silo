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
/** The card listens here, so it can say what a choice did. */
export const whenSaid = (fn) => { onSaid = fn; };
let onUndo = () => {};
export const whenUndo = (fn) => { onUndo = fn; };
/** Say something there that is not about a choice: {title, line}. */
export const say = (words) => onSaid(words);

/**
 * The player has chosen `answer` (from sim/build.js and its friends).
 *   title  what happened, in a few words: "A Farm on floor 4."
 *   first  the number to name first
 *   line   words to use when no number moves
 *   sound  which cue
 *   buttons  [[text, what it does]] beside it, for as long as it is up
 *   undo     gives the answer that takes it back. Then Undo stands at the thumb for a while (ui/speeds.js), and `quiet` says no more than that
 */
export function choose(answer, { title = 'Done.', first = null, line = '', sound = 'confirm', quiet = false, buttons = null, undo = null } = {}) {
  if (!answer?.ok) { audio.play('cancel'); return false; }
  const moved = changes(preview(ui.state, answer.actions));
  if (!ui.game.choose(answer)) return false;
  audio.play(sound);
  if (undo) onUndo(undo);
  if (!quiet) onSaid({ title, moved, first, line, buttons });
  ui.game.checkFight();
  return true;
}

/** What a choice would change, for the button that makes it. */
export const would = (answer) => (answer.actions.length ? changes(preview(ui.state, answer.actions)) : []);
