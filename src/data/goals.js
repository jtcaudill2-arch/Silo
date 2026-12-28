/**
 * goals.js: one thing to aim for at a time. It is on the orange card when
 * nothing needs putting right. Reaching it pays, and the next one takes over.
 *   how(s)      a line on what brings it closer
 *   targets(s)  where that is. "Show me" goes there, so there is always one.
 *   waits(s)    nothing can be done about it today: another takes its turn
 */
import { reckon, moodOf, helper } from '../sim/reckon.js';
import { count } from '../sim/people.js';
import { nextLevel, levelCost } from '../sim/build.js';
import { roomsOf, darkRooms, spareRoom, shutDoor, fixesFor, RANK } from '../sim/fixes.js';

/** A button is only pointed at once it is there. */
const button = (id, tab = null) => (s) => (s.shown[id] ? [tab ? { button: id, tab } : { button: id }] : []);
const depth = (s) => s.silo.floors.filter((f) => f.open).length;
const lit = (s) => Object.values(s.silo.rooms).filter((r) => r.lit).length;
const down = (n, pay) => ({ id: `level_${n}`, need: `Open level ${n}`, pay, have: depth, want: n, targets: (s) => [{ door: nextLevel(s) }] });
const people = (n, pay) => ({ id: `people_${n}`, need: `${n} people`, pay, have: count, want: n,
  how: (s) => (reckon(s).freeBeds <= 0 ? `The beds are full. ${fixesFor(s, 'residences').why}` : sleepers(s) ? `${sleepers(s).asleep === 1 ? '1 person is' : `${sleepers(s).asleep} people are`} asleep on level ${sleepers(s).n}, and you have beds.` : `More come every few days while beds are free.${deeper(s) ? ' There may be some asleep further down.' : ''}`),
  targets: (s) => (reckon(s).freeBeds <= 0 ? fixesFor(s, 'residences').targets : sleepers(s) ? [{ floor: sleepers(s).n }] : deeper(s) ? [{ door: nextLevel(s) }] : button('people')(s)) });
/** Rooms side by side that help each other, or one the other. Each pair counts once. */
const pairs = (s) => new Set(Object.values(s.silo.rooms).filter((r) => r.lit).map((r) => [r, helper(s, r)]).filter(([, h]) => h).map(([r, h]) => [r.id, h.id].sort().join())).size;
/** Somebody goes without a hot meal, which is the first thing to put right. */
const unfed = (s) => reckon(s).meals < count(s);
/** A level with somebody asleep on it who could be woken. */
const sleepers = (s) => s.silo.floors.find((f) => f.open && f.asleep && !f.lodgers);
/** The next door could be opened, now or when there is the scrap for it. */
const deeper = (s) => !!nextLevel(s) && !s.silo.digging && !shutDoor(s) && levelCost(nextLevel(s)) <= reckon(s).cap;
/** Nobody leaves a job that matters for the sake of a goal. */
const goalFix = (s, type, more = {}) => fixesFor(s, type, { need: RANK.some, ...more });
/** Whatever would give more of what a kind of room does. */
const more = (type) => ({ how: (s) => goalFix(s, type).why, targets: (s) => goalFix(s, type).targets });

export const GOALS = [
  down(5, 30),
  { id: 'lit_12', need: 'Light 12 rooms', pay: 50, have: lit, want: 12, how: () => 'Every lit room does something for you.', targets: (s) => darkRooms(s).slice(0, 2).map((r) => ({ room: r.id })) },
  down(6, 40),
  { id: 'raid_1', need: 'Win a fight at the door', pay: 60, have: (s) => s.raids.won, want: 1, how: () => 'A full squad wins more often.', targets: button('squads'), waits: (s) => !s.raids.coming },
  down(7, 50),
  { id: 'spare_10', need: '10 power to spare', pay: 60, have: (s) => Math.max(0, reckon(s).spare), want: 10, ...more('generator_hall') },
  people(35, 60),
  { id: 'research_1', need: 'Finish a piece of research', pay: 60, have: (s) => s.research.done.length, want: 1, how: () => 'More people in the Laboratory is quicker.', targets: button('research'), waits: (s) => !s.shown.research },
  down(10, 80),
  { id: 'trip_1', need: 'Bring a squad home', pay: 60, have: (s) => s.stats.trips, want: 1, how: () => 'Send one to the near ruins.', targets: button('world'), waits: (s) => !s.shown.world },
  people(50, 80),
  { id: 'happy', need: 'A happy silo', pay: 80, have: (s) => moodOf(s).value, want: 65, how: (s) => (unfed(s) ? `Hot meals for ${Math.round(reckon(s).meals)} of ${count(s)}. ${goalFix(s, 'cafeteria').why}` : 'Tap People to see what they like and what they do not.'), targets: (s) => (unfed(s) ? goalFix(s, 'cafeteria').targets : button('people')(s)) },
  { id: 'links_3', need: '3 pairs of good neighbours', pay: 80, have: pairs, want: 3, how: () => 'Turn a room into one that helps the room next to it.', targets: (s) => { const r = spareRoom(s) || roomsOf(s, 'storage_depot')[0]; return r ? [{ room: r.id }] : button('people')(s); } },
  { id: 'squads_2', need: 'Two squads', pay: 100, have: (s) => Object.keys(s.squads).filter((id) => s.silo.rooms[id].staff.length).length, want: 2, how: (s) => `One can go out while the other guards the door. ${goalFix(s, 'barracks', { another: true }).why}`, targets: (s) => goalFix(s, 'barracks', { another: true }).targets },
  down(15, 120),
  { id: 'friend_1', need: 'Make a friend', pay: 100, have: (s) => Object.values(s.silos).filter((x) => x.stance === 'friend').length, want: 1, how: () => 'Give another silo what it wants.', targets: button('world', 'silos'), waits: (s) => !s.shown.world || !s.silo.floors.some((f) => f.open && f.n > 8) },
  people(75, 150),
  down(20, 150),
  { id: 'research_6', need: 'Finish 6 pieces of research', pay: 150, have: (s) => s.research.done.length, want: 6, how: () => 'More people in the Laboratory is quicker.', targets: button('research') },
  people(100, 200),
  down(30, 200),
  { id: 'won_10', need: 'Win 10 fights', pay: 200, have: (s) => s.stats.won, want: 10, how: () => 'Fights at the door and fights outside both count.', targets: button('squads') },
  people(150, 250),
  down(48, 300),
  { id: 'ending', need: 'Finish the story your way', pay: 0, have: (s) => (s.meta.endings.length ? 1 : 0), want: 1, how: () => 'There are three ways, all listed under Other silos.', targets: button('world', 'silos') },
  down(100, 400),
  down(144, 0),
];

export const getGoal = (id) => GOALS.find((g) => g.id === id) || null;
/** The first one that is not `done`, not met already and can be worked on: {now, done}, with those met already passed over. */
export function nextGoal(state, done = []) {
  const list = [...done], left = [];
  for (const g of GOALS) {
    if (list.includes(g.id)) continue;
    if (g.have(state) >= g.want) { list.push(g.id); continue; }
    left.push(g);
    if (!g.waits?.(state)) break;
  }
  const now = left.find((g) => !g.waits?.(state)) || left[0];
  return { now: now?.id ?? null, done: list };
}
