/** raids.js: how strong the next raiders were, by how many had been beaten. */
import { BAL } from '../config/balance.js';

const R = BAL.raids;

function raidStrength(won) {
  return won < R.strength.length ? R.strength[won] : R.strength.at(-1) + (won - R.strength.length + 1) * R.more;
}

/** Of so many raids beaten by older rules, how many must not count for the next one to be no stronger than `most`. */
export function forgive(won, most) {
  let n = won;
  while (n > 0 && raidStrength(n) > most) n--;
  return won - n;
}
