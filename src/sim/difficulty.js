/**
 * difficulty.js — the one place a difficulty setting reaches the numbers.
 *
 * `dial(state, key)` is a multiplier, 1 on Standard. Multiply by it where the
 * number is used; never branch on the name of the setting.
 */

import { BAL } from '../config/balance.js';

export function difficultyOf(state) {
  return BAL.difficulty[state.meta?.difficulty] ? state.meta.difficulty : 'standard';
}

export function dial(state, key) {
  return BAL.difficulty[difficultyOf(state)][key] ?? 1;
}
