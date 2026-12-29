/** endings.js: the three ways the story ends. You can always play on. */
import { BAL } from '../config/balance.js';

export const ROADS = [
  { id: 'friends', name: 'The Ring', line: 'Eight silos who call you a friend.', have: (s) => Object.values(s.silos).filter((x) => x.stance === 'friend').length, want: BAL.silos.toWin.friends },
  { id: 'taken', name: 'The Fist', line: 'Three silos taken by force.', have: (s) => Object.values(s.silos).filter((x) => x.taken).length, want: BAL.silos.toWin.taken },
  { id: 'record', name: 'The Origin Record', line: 'Three pages from the Scar.', have: (s) => s.research.pages, want: BAL.silos.toWin.pages },
];

export function day(state) {
  if (state.meta.ending || state.meta.gameOver) return null;
  const road = ROADS.find((r) => !state.meta.endings.includes(r.id) && r.have(state) >= r.want);
  return road ? { actions: [{ type: 'GAME_OVER', reason: 'won', ending: road.id }] } : null;
}
