/** endings.js: the three ways the story ends. You can always play on. */
import { BAL } from '../config/balance.js';

export const ROADS = [
  { id: 'friends', name: 'The Ring', line: 'Eight silos who call you a friend.', have: (s) => Object.values(s.silos).filter((x) => x.stance === 'friend').length, want: BAL.silos.toWin.friends },
  { id: 'taken', name: 'The Fist', line: 'Three silos taken by force.', have: (s) => Object.values(s.silos).filter((x) => x.taken).length, want: BAL.silos.toWin.taken },
  { id: 'record', name: 'The Origin Record', line: 'Two pages from the Scar, and somebody to read them.', have: (s) => (s.research.done.includes('record') ? 3 : Math.min(2, s.research.pages)), want: 3 },
];

export function morning(state) {
  if (state.meta.ending || state.meta.gameOver) return null;
  const road = ROADS.find((r) => !state.meta.endings.includes(r.id) && r.have(state) >= r.want);
  return road ? { actions: [{ type: 'GAME_OVER', reason: 'won', ending: road.id }] } : null;
}
