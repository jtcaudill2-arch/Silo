/**
 * said.js: what there is to say about each level, in as few words as will do.
 * Worked out once for each change to the silo. The signs on the levels and the
 * strip down the side both read it, so they always agree.
 *
 * One entry a level, {n, name, colour, grand, empty, note, wrong}:
 *   short   the same name with no Better or Best in it: the sign has a mark for that, `rank`
 *   colour  of the kind of place, as on the strip
 *   note    the one thing worth a sign: {kind, text, icon, face}, or null
 *   wrong   something here wants looking at
 */
import { getRoom, titleOf } from '../data/rooms.js';
import { getEnemy } from '../data/enemies.js';
import { reckon, bedsIn, isBusy } from '../sim/reckon.js';
import { comforts, homeWord } from '../sim/comfort.js';
import { mendCost } from '../sim/build.js';
import { kept, lampsOn, isLit, isWrecked } from './lit.js';

/** How it is to live somewhere, as a face. */
export const FACES = { Lovely: 'mood_happy', Plain: 'mood_fine', Rough: 'mood_unhappy' };
/** An open level with nothing on it, and one that is still shut. */
const BARE = '#8d7f78';
export const SHUT = '#4d4046';

const says = (count, one, many) => `${count} ${count === 1 ? one : many}`;

function noteFor(state, floor, room) {
  if (floor.lodgers) { const { count, id } = floor.lodgers, who = getEnemy(id); return { kind: 'clear', text: says(count, who.one, who.name), wrong: true }; }
  if (!room) return floor.thief ? { kind: 'thief', text: 'Thief', icon: 'search', wrong: true } : null;
  if (isBusy(state, room)) return { kind: 'work', icon: 'build' };
  if (isWrecked(room)) return { kind: 'mend', text: 'Mend', price: mendCost(room), wrong: true };
  if (!lampsOn(state, room)) return { kind: 'dark', text: 'No power', icon: 'no_power', wrong: true };
  if (room.type === 'residences') {
    const n = reckon(state).living.get(room.id)?.length || 0, face = n ? FACES[homeWord(comforts(state).homes.get(room.id)?.value ?? 0)] : null; // nobody lives there, so nobody is unhappy with it
    return { kind: 'homes', text: `${n} of ${bedsIn(room)}`, face };
  }
  if (room.floor === 1) { const n = reckon(state).homeless.length; return n ? { kind: 'beds', text: `${says(n, 'needs', 'need')} a bed`, icon: 'bed' } : null; }
  if (isLit(state, room)) return null;
  return room.staff.some((id) => state.people[id]?.out) ? { kind: 'out', text: 'Out' } : { kind: 'crew', text: 'Nobody here', icon: 'no_crew' };
}

export const said = kept((state) => state.silo.floors.map((floor) => {
  const { n } = floor, room = state.silo.rooms[n];
  if (!floor.open) { // shut, or being cut open with something to go on it
    const def = getRoom(state.silo.digging?.plans[n]?.to);
    return { n, name: def?.name || '', short: def?.name || '', rank: 1, colour: def?.color || SHUT, shut: true, note: null };
  }
  const def = getRoom(room?.type), note = noteFor(state, floor, room), busy = room && isBusy(state, room);
  return {
    n, name: !room ? '' : busy ? def.name : titleOf(room), short: !room ? '' : room.grand ? titleOf(room) : room.name || def.name, rank: busy || room?.grand ? 1 : room?.rank || 1, colour: def?.color || BARE, grand: !!room?.grand, empty: !room && !floor.lodgers,
    asleep: floor.asleep || 0, note, wrong: !!note?.wrong, unlit: note?.kind === 'dark' || note?.kind === 'mend', busy: !!busy,
  };
}));
